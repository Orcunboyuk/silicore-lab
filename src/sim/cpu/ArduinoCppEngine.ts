/**
 * SILICORE LAB — Browser-native Arduino C/C++ AST VM
 *
 * Recursive-descent parser + cooperative generator-based interpreter.
 * Implements IMcuRuntime.  Non-blocking: delay()/delayMicroseconds()/
 * vTaskDelay() yield simulated time via generator suspension.
 */
import type { CompileDiagnostic, McuTelemetry, PinElectricalState, ProjectFile } from '../../types/simulator';
import type { McuSpecs } from '../../types/catalog';
import type { IMcuRuntime, McuBusHooks, McuPinOutput } from './McuRuntimeManager';
import { FONT_5X7, drawText5x7 } from '../peripherals/DisplayDevices';

/* ------------------------------------------------------------------ */
/*  Helpers                                                            */
/* ------------------------------------------------------------------ */
interface Token { type: string; value: string; line: number; col: number; }

function nowMs(): number { return typeof performance !== 'undefined' ? performance.now() : Date.now(); }

const TYPE_KW = new Set(['int','long','short','unsigned','signed','uint8_t','int8_t','uint16_t','int16_t','uint32_t','int32_t','float','double','bool','boolean','byte','char','String','void','size_t','auto','const','static','volatile','struct','class','enum','template','typename']);
const CONTROL_KW = new Set(['return','if','else','for','while','do','switch','case','default','break','continue','sizeof','new','delete','true','false','NULL','nullptr']);

function isTypeStart(tok: Token | undefined): boolean {
  if (!tok || tok.type !== 'id') return false;
  if (TYPE_KW.has(tok.value)) return true;
  // struct/class name followed by identifier
  return false;
}

function cstr(v: any): string {
  if (v === null || v === undefined) return '';
  if (typeof v === 'string') return v;
  if (Array.isArray(v) && (v as any).__isCharBuf) {
    let s = '';
    for (let i = 0; i < v.length; i++) {
      const ch = Number(v[i]);
      if (!ch) break;
      s += String.fromCharCode(ch & 0xff);
    }
    return s;
  }
  return String(v);
}

const FLOAT_BUILTINS = new Set([
  'sin', 'cos', 'tan', 'asin', 'acos', 'atan', 'atan2', 'sqrt', 'pow', 'exp', 'log', 'log10',
  'floor', 'ceil', 'fabs', 'round', 'atof', 'strtod', 'parseFloat', 'toFloat',
  'readTemperature', 'readHumidity', 'readPressure', 'readAltitude',
  'getTempCByIndex', 'getTemperature', 'getBusVoltage_V', 'getShuntVoltage_mV',
  'getCurrent_mA', 'getPower_mW', 'lat', 'lng', 'meters', 'kmph',
]);

function isFloatTypeName(t: string): boolean {
  return /\b(float|double)\b/.test(t) && !t.includes('*');
}

function isCharTypeName(t: string): boolean {
  return /\bchar\b/.test(t) && !t.includes('*') && !/\bunsigned\b/.test(t);
}

function isIntTypeName(t: string): boolean {
  return /\b(int|long|short|byte|size_t|uint8_t|int8_t|uint16_t|int16_t|uint32_t|int32_t|unsigned|signed)\b/.test(t) && !t.includes('*');
}

function typeByteSize(t: string): number {
  const clean = t.replace(/\b(const|static|volatile|signed|unsigned)\b/g, '').trim();
  if (t.includes('*')) return 4;
  if (/\b(char|int8_t|uint8_t|byte|bool|boolean)\b/.test(clean)) return 1;
  if (/\b(short|int16_t|uint16_t)\b/.test(clean)) return 2;
  if (/\bdouble\b/.test(clean)) return 8;
  return 4;
}

function coerceValueToType(v: any, t: string): any {
  if (v === null || v === undefined || typeof v === 'object') return v;
  const clean = t.replace(/\b(const|static|volatile)\b/g, '').trim();
  if (clean.includes('*') || clean === 'String' || clean === 'auto' || clean === '') return v;
  if (clean === 'bool' || clean === 'boolean') return Boolean(v);
  if (isFloatTypeName(clean)) return Number(v);
  if (isCharTypeName(clean)) {
    if (typeof v === 'string' && v.length > 0) return v.charCodeAt(0) & 0xff;
    return ((Math.trunc(Number(v)) & 0xff) << 24) >> 24;
  }
  if (typeof v === 'string') {
    if (v.length === 1 && isIntTypeName(clean)) return v.charCodeAt(0);
    return v;
  }
  const n = Math.trunc(Number(v));
  if (!Number.isFinite(n)) return 0;
  if (/\b(uint8_t|byte)\b/.test(clean) || /\bunsigned\s+char\b/.test(clean)) return n & 0xff;
  if (/\bint8_t\b/.test(clean)) return ((n & 0xff) << 24) >> 24;
  if (/\buint16_t\b/.test(clean) || /\bunsigned\s+short\b/.test(clean)) return n & 0xffff;
  if (/\b(int16_t|short)\b/.test(clean)) return ((n & 0xffff) << 16) >> 16;
  if (/\b(uint32_t|size_t)\b/.test(clean) || /\bunsigned\b/.test(clean)) return n >>> 0;
  if (isIntTypeName(clean)) return n;
  return v;
}

function formatSerialVal(v: any, fmtOrDigits?: any, isFloat = false, isChar = false): string {
  if (v === undefined) return '';
  if (Array.isArray(v) && (v as any).__isCharBuf) return cstr(v);
  if (isChar && typeof v === 'number' && Number.isFinite(v)) {
    return String.fromCharCode(v & 0xff);
  }
  if (typeof v === 'number' && Number.isFinite(v)) {
    if (isFloat || !Number.isInteger(v)) {
      const digits =
        typeof fmtOrDigits === 'number' && Number.isFinite(fmtOrDigits)
          ? Math.max(0, Math.min(20, Math.trunc(fmtOrDigits)))
          : 2;
      return v.toFixed(digits);
    }
    if (fmtOrDigits === 16) return (v >>> 0).toString(16).toUpperCase();
    if (fmtOrDigits === 2) return (v >>> 0).toString(2);
    if (fmtOrDigits === 8) return (v >>> 0).toString(8);
    return String(v);
  }
  return String(v ?? '');
}

function formatPrintf(fmt: string, args: any[]): string {
  let out = '';
  let ai = 0;
  let i = 0;
  while (i < fmt.length) {
    if (fmt[i] !== '%') { out += fmt[i]; i++; continue; }
    i++; // skip %
    if (i >= fmt.length) break;
    if (fmt[i] === '%') { out += '%'; i++; continue; }
    let zero = false;
    let left = false;
    let plus = false;
    let space = false;
    while (i < fmt.length && (fmt[i] === '0' || fmt[i] === '-' || fmt[i] === '+' || fmt[i] === ' ' || fmt[i] === '#')) {
      if (fmt[i] === '0') zero = true;
      else if (fmt[i] === '-') left = true;
      else if (fmt[i] === '+') plus = true;
      else if (fmt[i] === ' ') space = true;
      i++;
    }
    let width = 0;
    while (i < fmt.length && /[0-9]/.test(fmt[i])) { width = width * 10 + parseInt(fmt[i], 10); i++; }
    let prec = -1;
    if (i < fmt.length && fmt[i] === '.') {
      i++;
      prec = 0;
      while (i < fmt.length && /[0-9]/.test(fmt[i])) { prec = prec * 10 + parseInt(fmt[i], 10); i++; }
    }
    while (i < fmt.length && (fmt[i] === 'l' || fmt[i] === 'h' || fmt[i] === 'z')) i++;
    const conv = i < fmt.length ? fmt[i] : '';
    i++;
    const arg = args[ai++];
    let val = '';
    let isNumeric = false;
    switch (conv) {
      case 'd':
      case 'i': {
        isNumeric = true;
        const n = Math.trunc(Number(arg));
        val = String(n);
        if (n >= 0 && plus) val = '+' + val;
        else if (n >= 0 && space) val = ' ' + val;
        break;
      }
      case 'u':
        isNumeric = true;
        val = String(Number(arg) >>> 0);
        break;
      case 'o':
        isNumeric = true;
        val = (Number(arg) >>> 0).toString(8);
        break;
      case 'x':
        isNumeric = true;
        val = (Number(arg) >>> 0).toString(16);
        break;
      case 'X':
        isNumeric = true;
        val = (Number(arg) >>> 0).toString(16).toUpperCase();
        break;
      case 'f':
      case 'F': {
        isNumeric = true;
        const p = prec >= 0 ? prec : 6;
        const n = Number(arg);
        val = n.toFixed(p);
        if (n >= 0 && plus) val = '+' + val;
        else if (n >= 0 && space) val = ' ' + val;
        break;
      }
      case 's':
        val = cstr(arg);
        if (prec >= 0) val = val.slice(0, prec);
        break;
      case 'c':
        val = typeof arg === 'number' ? String.fromCharCode(arg & 0xff) : String(arg ?? '').charAt(0);
        break;
      default:
        val = '%' + conv;
        break;
    }
    if (width > val.length) {
      const padLen = width - val.length;
      if (left) {
        val = val + ' '.repeat(padLen);
      } else if (zero && isNumeric) {
        if (val.startsWith('-') || val.startsWith('+') || val.startsWith(' ')) {
          val = val[0] + '0'.repeat(padLen) + val.slice(1);
        } else {
          val = '0'.repeat(padLen) + val;
        }
      } else {
        val = ' '.repeat(padLen) + val;
      }
    }
    out += val;
  }
  return out;
}

function parseNum(s: string): number {
  s = s.trim();
  if (/^0[xX]/.test(s)) return parseInt(s.replace(/[uUlL]+$/, ''), 16) || 0;
  if (/^0[bB]/.test(s)) return parseInt(s.slice(2).replace(/[uUlL]+$/, ''), 2) || 0;
  const cleaned = s.replace(/[fFuUlL]+$/, '');
  if (/^0[0-7]+$/.test(cleaned)) return parseInt(cleaned, 8);
  const n = parseFloat(cleaned);
  return isNaN(n) ? 0 : n;
}

function isFloatLiteralText(raw: string): boolean {
  const s = raw.trim();
  if (/^0[xXbB]/.test(s)) return false;
  return /[.eE]|[fF]$/.test(s);
}

/* ------------------------------------------------------------------ */
/*  Preprocess                                                         */
/* ------------------------------------------------------------------ */
function stripDefineComment(val: string): string {
  let inS = false;
  let inD = false;
  for (let i = 0; i < val.length; i++) {
    const c = val[i];
    if (c === '\\' && (inS || inD)) { i++; continue; }
    if (c === "'" && !inD) { inS = !inS; continue; }
    if (c === '"' && !inS) { inD = !inD; continue; }
    if (!inS && !inD) {
      if (c === '/' && val[i + 1] === '/') return val.slice(0, i).trim();
      if (c === '/' && val[i + 1] === '*') {
        const end = val.indexOf('*/', i + 2);
        if (end >= 0) {
          val = val.slice(0, i) + ' ' + val.slice(end + 2);
          i--;
          continue;
        }
        return val.slice(0, i).trim();
      }
    }
  }
  return val.trim();
}

function replaceMacrosOutsideLiterals(code: string, macros: Map<string, string>): string {
  if (macros.size === 0) return code;
  const keys = [...macros.keys()].sort((a, b) => b.length - a.length);
  const escaped = keys.map((k) => k.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
  const wordRe = new RegExp(`\\b(?:${escaped.join('|')})\\b`, 'g');
  let out = '';
  let i = 0;
  let segStart = 0;
  const flush = (end: number) => {
    if (end > segStart) {
      out += code.slice(segStart, end).replace(wordRe, (m) => macros.get(m) ?? m);
    }
  };
  while (i < code.length) {
    const c = code[i];
    if (c === '/' && code[i + 1] === '/') {
      flush(i);
      const nl = code.indexOf('\n', i);
      const end = nl >= 0 ? nl : code.length;
      out += code.slice(i, end);
      i = end;
      segStart = i;
      continue;
    }
    if (c === '/' && code[i + 1] === '*') {
      flush(i);
      const close = code.indexOf('*/', i + 2);
      const end = close >= 0 ? close + 2 : code.length;
      out += code.slice(i, end);
      i = end;
      segStart = i;
      continue;
    }
    if (c === '"' || c === "'") {
      flush(i);
      const q = c;
      let j = i + 1;
      while (j < code.length && code[j] !== q) {
        if (code[j] === '\\') j += 2;
        else j++;
      }
      const end = Math.min(code.length, j + 1);
      out += code.slice(i, end);
      i = end;
      segStart = i;
      continue;
    }
    i++;
  }
  flush(code.length);
  return out;
}

function preprocess(src: string): string {
  const macros = new Map<string, string>();
  const out: string[] = [];
  const condStack: { parentActive: boolean; active: boolean; matched: boolean }[] = [];
  const isActive = () => condStack.every((s) => s.active);

  for (const raw of src.split(/\r?\n/)) {
    const t = raw.trim();
    if (/^#ifdef\s+(\w+)/.test(t)) {
      const name = t.match(/^#ifdef\s+(\w+)/)![1];
      const pAct = isActive();
      const hit = pAct && macros.has(name);
      condStack.push({ parentActive: pAct, active: hit, matched: hit });
      out.push('');
      continue;
    }
    if (/^#ifndef\s+(\w+)/.test(t)) {
      const name = t.match(/^#ifndef\s+(\w+)/)![1];
      const pAct = isActive();
      const hit = pAct && !macros.has(name);
      condStack.push({ parentActive: pAct, active: hit, matched: hit });
      out.push('');
      continue;
    }
    if (/^#if\b/.test(t)) {
      const expr = stripDefineComment(t.replace(/^#if\b/, '').trim());
      const pAct = isActive();
      let truthy = true;
      if (expr === '0' || expr === 'false') truthy = false;
      else if (expr === '1' || expr === 'true') truthy = true;
      else if (/^defined\s*\(\s*(\w+)\s*\)$/.test(expr)) {
        truthy = macros.has(expr.match(/^defined\s*\(\s*(\w+)\s*\)$/)![1]);
      } else if (/^!\s*defined\s*\(\s*(\w+)\s*\)$/.test(expr)) {
        truthy = !macros.has(expr.match(/^!\s*defined\s*\(\s*(\w+)\s*\)$/)![1]);
      } else if (macros.has(expr)) {
        const mv = macros.get(expr) ?? '0';
        truthy = mv !== '0' && mv !== '' && mv !== 'false';
      }
      const hit = pAct && truthy;
      condStack.push({ parentActive: pAct, active: hit, matched: hit });
      out.push('');
      continue;
    }
    if (/^#elif\b/.test(t)) {
      const top = condStack[condStack.length - 1];
      if (top) {
        const expr = stripDefineComment(t.replace(/^#elif\b/, '').trim());
        const truthy = expr !== '0' && expr !== 'false';
        const hit = top.parentActive && !top.matched && truthy;
        top.active = hit;
        if (hit) top.matched = true;
      }
      out.push('');
      continue;
    }
    if (/^#else\b/.test(t)) {
      const top = condStack[condStack.length - 1];
      if (top) {
        top.active = top.parentActive && !top.matched;
        top.matched = true;
      }
      out.push('');
      continue;
    }
    if (/^#endif\b/.test(t)) {
      condStack.pop();
      out.push('');
      continue;
    }
    if (!isActive()) {
      out.push('');
      continue;
    }
    if (/^#undef\s+(\w+)/.test(t)) {
      macros.delete(t.match(/^#undef\s+(\w+)/)![1]);
      out.push('');
      continue;
    }
    // Skip function-like macros from bare word substitution
    if (/^#define\s+\w+\(/.test(t)) {
      out.push('');
      continue;
    }
    const m = t.match(/^#define\s+(\w+)(?:\s+(.*))?$/);
    if (m) {
      macros.set(m[1], stripDefineComment(m[2] ?? ''));
      out.push('');
      continue;
    }
    if (/^#include/.test(t) || /^#pragma/.test(t)) {
      out.push('');
      continue;
    }
    out.push(raw);
  }
  return replaceMacrosOutsideLiterals(out.join('\n'), macros);
}

/* ------------------------------------------------------------------ */
/*  Tokenizer                                                          */
/* ------------------------------------------------------------------ */
function tokenize(src: string): Token[] {
  const toks: Token[] = [];
  let i = 0; let line = 1; let col = 1;
  while (i < src.length) {
    const c = src[i];
    if (c === '\n') { i++; line++; col = 1; continue; }
    if (/\s/.test(c)) { i++; col++; continue; }
    if (c === '/' && src[i+1] === '/') { while (i < src.length && src[i] !== '\n') i++; continue; }
    if (c === '/' && src[i+1] === '*') {
      i += 2; col += 2;
      while (i < src.length - 1 && !(src[i] === '*' && src[i+1] === '/')) {
        if (src[i] === '\n') { line++; col = 1; } else col++;
        i++;
      }
      i += 2; col += 2; continue;
    }
    if (c === '"') {
      let j = i + 1; let s = '';
      while (j < src.length && src[j] !== '"') {
        if (src[j] === '\\') {
          const e = src[j+1];
          if (e === 'n') s += '\n';
          else if (e === 'r') s += '\r';
          else if (e === 't') s += '\t';
          else if (e === '\\') s += '\\';
          else if (e === '"') s += '"';
          else if (e === "'") s += "'";
          else if (e === '0') s += '\0';
          else s += e ?? '';
          j += 2;
        } else { s += src[j]; j++; }
      }
      toks.push({ type: 'str', value: s, line, col });
      i = j + 1; continue;
    }
    if (c === "'") {
      let j = i + 1; let s = '';
      while (j < src.length && src[j] !== "'") {
        if (src[j] === '\\') {
          const e = src[j+1];
          if (e === 'n') s += '\n';
          else if (e === 'r') s += '\r';
          else if (e === 't') s += '\t';
          else if (e === '\\') s += '\\';
          else if (e === '"') s += '"';
          else if (e === "'") s += "'";
          else if (e === '0') s += '\0';
          else s += e ?? '';
          j += 2;
        } else { s += src[j]; j++; }
      }
      const ch = s.length ? s.charCodeAt(0) : 0;
      toks.push({ type: 'char', value: String(ch), line, col });
      i = j + 1; continue;
    }
    if (/[0-9]/.test(c) || (c === '.' && /[0-9]/.test(src[i+1] || ''))) {
      let j = i;
      if (c === '0' && (src[i + 1] === 'x' || src[i + 1] === 'X')) {
        j = i + 2;
        while (j < src.length && /[0-9a-fA-F]/.test(src[j])) j++;
        while (j < src.length && /[uUlL]/.test(src[j])) j++;
      } else if (c === '0' && (src[i + 1] === 'b' || src[i + 1] === 'B')) {
        j = i + 2;
        while (j < src.length && /[01]/.test(src[j])) j++;
        while (j < src.length && /[uUlL]/.test(src[j])) j++;
      } else {
        while (j < src.length && /[0-9]/.test(src[j])) j++;
        if (j < src.length && src[j] === '.') {
          j++;
          while (j < src.length && /[0-9]/.test(src[j])) j++;
        }
        if (j < src.length && (src[j] === 'e' || src[j] === 'E')) {
          const expStart = j;
          j++;
          if (j < src.length && (src[j] === '+' || src[j] === '-')) j++;
          if (j < src.length && /[0-9]/.test(src[j])) {
            while (j < src.length && /[0-9]/.test(src[j])) j++;
          } else {
            j = expStart;
          }
        }
        while (j < src.length && /[fFuUlL]/.test(src[j])) j++;
      }
      toks.push({ type: 'num', value: src.slice(i, j), line, col });
      i = j; continue;
    }
    if (/[A-Za-z_]/.test(c)) {
      let j = i;
      while (j < src.length && /[A-Za-z0-9_]/.test(src[j])) j++;
      toks.push({ type: 'id', value: src.slice(i, j), line, col });
      i = j; continue;
    }
    const three = src.slice(i, i + 3);
    const two = src.slice(i, i + 2);
    const ops3 = ['<<=', '>>='];
    const ops2 = ['==','!=','<=','>=','&&','||','++','--','+=','-=','*=','/=','%=','&=','|=','^=','<<','>>','->','::'];
    if (ops3.includes(three)) { toks.push({ type: 'op', value: three, line, col }); i += 3; continue; }
    if (ops2.includes(two)) { toks.push({ type: 'op', value: two, line, col }); i += 2; continue; }
    toks.push({ type: 'op', value: c, line, col });
    i++; col++;
  }
  toks.push({ type: 'eof', value: '', line, col });
  return toks;
}

/* ------------------------------------------------------------------ */
/*  AST types (loose)                                                  */
/* ------------------------------------------------------------------ */
type Node = any;

/* ------------------------------------------------------------------ */
/*  Parser                                                             */
/* ------------------------------------------------------------------ */
class Parser {
  toks: Token[];
  pos = 0;
  errors: CompileDiagnostic[] = [];
  file: string;
  structs = new Set<string>();
  classes = new Set<string>();
  typedefs = new Map<string, string>();

  constructor(toks: Token[], file: string) { this.toks = toks; this.file = file; }

  peek(o = 0): Token { return this.toks[this.pos + o] ?? this.toks[this.toks.length - 1]; }
  next(): Token { return this.toks[this.pos++]; }
  check(v: string): boolean {
    const t = this.peek();
    return t.type !== 'str' && t.value === v;
  }
  match(v: string): boolean { if (this.check(v)) { this.pos++; return true; } return false; }
  expect(v: string): Token {
    const t = this.peek();
    if (t.type === 'str' || t.value !== v) this.err(t, `Expected '${v}'`);
    return this.next();
  }
  err(t: Token, msg: string) { this.errors.push({ line: t.line, column: t.col, severity: 'error', message: msg, file: this.file }); }
  isEof(): boolean { return this.peek().type === 'eof'; }

  isTypeStart(): boolean {
    const t = this.peek();
    if (t.type !== 'id' || CONTROL_KW.has(t.value)) return false;
    if (TYPE_KW.has(t.value)) return true;
    if (this.structs.has(t.value) || this.classes.has(t.value) || this.typedefs.has(t.value)) return true;
    const n = this.peek(1);
    if (n.type === 'id' && !CONTROL_KW.has(n.value)) return true;
    return false;
  }

  parseType(): string {
    let q = '';
    while (
      this.check('const') ||
      this.check('static') ||
      this.check('volatile') ||
      this.check('unsigned') ||
      this.check('signed') ||
      ((this.check('long') || this.check('short')) &&
        this.peek(1).type === 'id' &&
        ['int', 'long', 'double'].includes(this.peek(1).value))
    ) {
      q += this.next().value + ' ';
    }
    const t = this.next();
    let type = this.typedefs.get(t.value) ?? t.value;
    // struct/class/enum name
    if ((t.value === 'struct' || t.value === 'class' || t.value === 'enum') && this.peek().type === 'id') {
      type += ' ' + this.next().value;
    }
    while (this.check('*') || this.check('&')) { this.next(); type += '*'; }
    return (q + type).trim();
  }

  parseProgram(): Node {
    const prog: Node = { type: 'Program', stmts: [], funcs: [], structs: [], classes: [] };
    while (!this.isEof()) {
      if (this.check('struct')) {
        // look ahead: only parse struct definition if followed by { or : or <
        let isDef = false;
        if (this.peek(1).type === 'id' && (this.peek(2).value === '{' || this.peek(2).value === ':' || this.peek(2).value === '<')) isDef = true;
        if (this.peek(1).value === '{' || this.peek(1).value === ':' || this.peek(1).value === '<') isDef = true;
        if (isDef) { const s = this.parseStruct(); prog.structs.push(s); this.structs.add(s.name); continue; }
        // otherwise treat as VarDecl
        const vd = this.parseVarDecl();
        prog.stmts.push(vd);
        continue;
      }
      if (this.check('class')) { const c = this.parseClass(); prog.classes.push(c); this.classes.add(c.name); continue; }
      if (this.check('enum')) {
        const isDef = this.peek(1).value === '{' || this.peek(1).value === 'class' || (this.peek(1).type === 'id' && this.peek(2).value === '{');
        if (isDef) {
          const en = this.parseEnum();
          if (en.name) this.structs.add(en.name);
          prog.stmts.push(en);
          continue;
        }
        const vd = this.parseVarDecl();
        prog.stmts.push(vd);
        continue;
      }
      if (this.check('typedef')) {
        const td = this.parseTypedef();
        if (td) {
          if (td.type === 'StructDecl') { prog.structs.push(td); if (td.name) this.structs.add(td.name); }
          else if (td.type === 'EnumDecl') { prog.stmts.push(td); if (td.name) this.structs.add(td.name); }
        }
        continue;
      }
      if (this.isTypeStart()) {
        const saved = this.pos;
        const savedErrors = this.errors.length;
        const type = this.parseType();
        if (this.peek().type === 'id') {
          const name = this.peek().value;
          this.pos++;
          if (this.check('(')) {
            this.next();
            const looksLikeProto = this.check(')') || this.check('...') || this.isTypeStart();
            if (looksLikeProto) {
              const params = this.parseParams();
              if (this.check(')')) {
                this.next();
                if (this.check(';') && !this.classes.has(type)) {
                  this.next();
                  prog.stmts.push({ type: 'FuncDecl', name, params, returnType: type, body: null, forward: true });
                  continue;
                }
                if (this.check('{')) {
                  const body = this.parseBlock();
                  prog.funcs.push({ type: 'FuncDecl', name, params, returnType: type, body });
                  continue;
                }
              }
            }
          }
        }
        this.pos = saved;
        this.errors.length = savedErrors;
        const vd = this.parseVarDecl();
        prog.stmts.push(vd);
        continue;
      }
      const s = this.parseStatement();
      if (s) prog.stmts.push(s);
    }
    return prog;
  }

  parseStruct(): Node {
    this.expect('struct');
    const name = this.peek().type === 'id' ? this.next().value : '';
    if (name) this.structs.add(name);
    // optional template
    if (this.check('<')) { while (!this.check('>')) this.next(); this.expect('>'); }
    if (this.check(':')) { while (this.peek().value !== '{') this.next(); }
    this.expect('{');
    const members: Node[] = [];
    while (!this.check('}')) {
      if (this.check('public') || this.check('private') || this.check('protected')) { this.next(); if (this.check(':')) this.next(); continue; }
      if (this.isEof()) break;
      const saved = this.pos;
      if (this.isTypeStart()) {
        try {
          const vd = this.parseVarDecl();
          members.push(vd);
          continue;
        } catch { this.pos = saved; }
      }
      this.next();
    }
    this.expect('}');
    this.match(';');
    return { type: 'StructDecl', name, members };
  }

  parseClass(): Node {
    this.expect('class');
    const name = this.peek().type === 'id' ? this.next().value : '';
    if (name) this.classes.add(name);
    if (this.check(':')) { while (this.peek().value !== '{') this.next(); }
    this.expect('{');
    const members: Node[] = [];
    let access = 'private';
    while (!this.check('}')) {
      if (this.check('public') || this.check('private') || this.check('protected')) { access = this.next().value; if (this.check(':')) this.next(); continue; }
      if (this.isEof()) break;
      if (this.peek().value === name && this.peek(1).value === '(') {
        const mname = this.next().value;
        this.expect('(');
        const params = this.parseParams();
        this.expect(')');
        let body = null;
        if (this.check(';')) { this.next(); }
        else if (this.check('{')) { body = this.parseBlock(); }
        members.push({ type: 'MethodDecl', name: mname, params, returnType: 'void', body, access });
        continue;
      }
      const saved = this.pos;
      if (this.isTypeStart()) {
        // parse type + name
        const type = this.parseType();
        if (this.peek().type === 'id') {
          const mname = this.peek().value;
          this.pos++;
          if (this.check('(')) {
            this.next();
            const params = this.parseParams();
            this.expect(')');
            let body = null;
            if (this.check(';')) { this.next(); }
            else if (this.check('{')) { body = this.parseBlock(); }
            members.push({ type: 'MethodDecl', name: mname, params, returnType: type, body, access });
            continue;
          } else {
            // field
            // parse rest of var decl (already consumed one name)
            const decls = [{ name: mname, ptr: false, arraySize: null, init: null }];
            // handle array
            // (simplified: no trailing comma fields)
            if (this.check('[')) { this.next(); const sz = this.parseExpr(); this.expect(']'); decls[0].arraySize = sz; }
            if (this.check('=')) { this.next(); decls[0].init = this.parseInitializer(); }
            this.match(';');
            members.push({ type: 'FieldDecl', name: mname, fieldType: type, arraySize: decls[0].arraySize, init: decls[0].init, access });
            continue;
          }
        }
        this.pos = saved;
      }
      this.next();
    }
    this.expect('}');
    this.match(';');
    return { type: 'ClassDecl', name, members };
  }

  parseEnum(): Node {
    this.next(); // enum
    if (this.check('class')) this.next();
    const name = this.peek().type === 'id' ? this.next().value : '';
    const entries: { name: string; valueExpr?: Node }[] = [];
    if (this.check('{')) {
      this.next();
      while (!this.check('}') && !this.isEof()) {
        if (this.peek().type === 'id') {
          const ename = this.next().value;
          let valueExpr: Node | undefined;
          if (this.match('=')) {
            valueExpr = this.parseExpr();
          }
          entries.push({ name: ename, valueExpr });
        } else {
          this.next();
        }
        this.match(',');
      }
      this.expect('}');
    }
    this.match(';');
    return { type: 'EnumDecl', name, entries };
  }
  parseTypedef(): Node | null {
    this.next(); // typedef
    if (this.check('struct') && (this.peek(1).value === '{' || (this.peek(1).type === 'id' && this.peek(2).value === '{'))) {
      this.next(); // struct
      const tagName = this.peek().type === 'id' ? this.next().value : '';
      this.expect('{');
      const members: Node[] = [];
      while (!this.check('}') && !this.isEof()) {
        if (this.isTypeStart()) {
          members.push(this.parseVarDecl());
          continue;
        }
        this.next();
      }
      this.expect('}');
      const aliasName = this.peek().type === 'id' ? this.next().value : tagName;
      this.match(';');
      const finalName = aliasName || tagName;
      if (finalName) this.structs.add(finalName);
      if (tagName && aliasName && tagName !== aliasName) this.typedefs.set(tagName, aliasName);
      return { type: 'StructDecl', name: finalName, members };
    }
    if (this.check('enum') && (this.peek(1).value === '{' || (this.peek(1).type === 'id' && this.peek(2).value === '{'))) {
      const en = this.parseEnum();
      if (this.peek().type === 'id') {
        const aliasName = this.next().value;
        this.typedefs.set(aliasName, 'int');
        en.name = en.name || aliasName;
      }
      this.match(';');
      return en;
    }
    const baseType = this.parseType();
    const aliasName = this.peek().type === 'id' ? this.next().value : '';
    while (!this.check(';') && !this.isEof()) this.next();
    this.match(';');
    if (aliasName) this.typedefs.set(aliasName, baseType);
    return null;
  }

  parseParams(): Node[] {
    const params: Node[] = [];
    if (this.check(')')) return params;
    do {
      if (this.check('...')) { this.next(); break; }
      const type = this.parseType();
      let ptr = false;
      while (this.check('*') || this.check('&')) { ptr = true; this.next(); }
      const name = this.peek().type === 'id' ? this.next().value : '';
      let array = false;
      if (this.check('[')) { while (!this.check(']') && !this.isEof()) this.next(); this.expect(']'); array = true; }
      let defaultExpr: Node | null = null;
      if (this.match('=')) {
        defaultExpr = this.parseExpr();
      }
      params.push({ name, paramType: type, ptr, array, defaultExpr });
    } while (this.match(','));
    return params;
  }

  parseBlock(): Node {
    this.expect('{');
    const stmts: Node[] = [];
    while (!this.check('}') && !this.isEof()) {
      if (this.isTypeStart()) {
        // could be decl or func; handle decl
        const saved = this.pos;
        const type = this.parseType();
        if (this.peek().type === 'id' && this.peek(1).value === '(') {
          // nested func (not standard) - treat as decl? skip
          this.pos = saved;
          // fallthrough to statement
        } else {
          this.pos = saved;
          const vd = this.parseVarDecl();
          stmts.push(vd);
          continue;
        }
      }
      const s = this.parseStatement();
      if (s) stmts.push(s);
    }
    this.expect('}');
    return { type: 'Block', stmts };
  }

  parseVarDecl(): Node {
    const startLine = this.peek().line;
    const type = this.parseType();
    const declarators: any[] = [];
    do {
      let ptr = false;
      while (this.check('*') || this.check('&')) { ptr = true; this.next(); }
      const name = this.expectId();
      const arrayDims: Node[] = [];
      while (this.check('[')) {
        this.next();
        arrayDims.push(this.check(']') ? { type: 'Number', value: '0' } : this.parseExpr());
        this.expect(']');
      }
      const arraySize = arrayDims.length ? arrayDims[0] : null;
      let init: Node | null = null;
      if (this.check('(')) {
        this.next();
        const cargs: Node[] = [];
        if (!this.check(')')) {
          do { cargs.push(this.parseExpr()); } while (this.match(','));
        }
        this.expect(')');
        init = { type: 'Call', callee: { type: 'Identifier', name }, args: cargs };
      } else if (this.check('=')) { this.next(); init = this.parseInitializer(); }
      declarators.push({ name, ptr, arraySize, arrayDims, init });
    } while (this.match(','));
    this.expect(';');
    return { type: 'VarDecl', varType: type, declarators, line: startLine };
  }

  expectId(): string {
    const t = this.peek();
    if (t.type !== 'id') { this.err(t, 'Expected identifier'); this.next(); return ''; }
    return this.next().value;
  }

  parseInitializer(): Node {
    if (this.check('{')) {
      this.next();
      const vals: Node[] = [];
      while (!this.check('}') && !this.isEof()) {
        vals.push(this.parseInitializer());
        if (!this.match(',')) break;
      }
      this.expect('}');
      return { type: 'ArrayInit', values: vals };
    }
    return this.parseExpr();
  }

  parseStatement(): Node | null {
    const t = this.peek();
    if (t.value === 'struct') {
      let isDef = false;
      if (this.peek(1).type === 'id' && (this.peek(2).value === '{' || this.peek(2).value === ':' || this.peek(2).value === '<')) isDef = true;
      if (this.peek(1).value === '{' || this.peek(1).value === ':' || this.peek(1).value === '<') isDef = true;
      if (isDef) {
        const s = this.parseStruct();
        this.structs.add(s.name);
        return s;
      }
    }
    if (t.value === 'enum') {
      const isDef = this.peek(1).value === '{' || this.peek(1).value === 'class' || (this.peek(1).type === 'id' && this.peek(2).value === '{');
      if (isDef) {
        const en = this.parseEnum();
        if (en.name) this.structs.add(en.name);
        return en;
      }
    }
    if (t.value === 'typedef') {
      return this.parseTypedef();
    }
    if (t.type === 'op' && t.value === ';') { this.next(); return null; }
    if (t.value === '{') return this.parseBlock();
    if (t.value === 'if') return this.parseIf();
    if (t.value === 'while') return this.parseWhile();
    if (t.value === 'do') return this.parseDoWhile();
    if (t.value === 'for') return this.parseFor();
    if (t.value === 'switch') return this.parseSwitch();
    if (t.value === 'return') { this.next(); const e = this.check(';') ? null : this.parseExpr(); this.match(';'); return { type: 'Return', expr: e }; }
    if (t.value === 'break') { this.next(); this.match(';'); return { type: 'Break' }; }
    if (t.value === 'continue') { this.next(); this.match(';'); return { type: 'Continue' }; }
    if (t.value === 'case' || t.value === 'default') {
      // handled within switch; but if stray, consume
      this.next(); if (t.value === 'case') this.parseExpr(); this.match(':'); return null;
    }
    if (this.isTypeStart()) {
      const saved = this.pos;
      const type = this.parseType();
      if (this.peek().type === 'id' && this.peek(1).value === '(') {
        this.pos = saved;
        // function decl as statement? parse as expr stmt fallback
      } else {
        this.pos = saved;
        return this.parseVarDecl();
      }
      this.pos = saved;
    }
    const e = this.parseExpr();
    this.match(';');
    return { type: 'ExprStmt', expr: e };
  }

  parseIf(): Node {
    this.expect('if'); this.expect('('); const cond = this.parseExpr(); this.expect(')');
    const then = this.parseStatement()!;
    let els: Node | null = null;
    if (this.check('else')) { this.next(); els = this.parseStatement(); }
    return { type: 'If', cond, then, else: els };
  }
  parseWhile(): Node {
    this.expect('while'); this.expect('('); const cond = this.parseExpr(); this.expect(')');
    const body = this.parseStatement()!;
    return { type: 'While', cond, body };
  }
  parseDoWhile(): Node {
    this.expect('do'); const body = this.parseStatement()!;
    this.expect('while'); this.expect('('); const cond = this.parseExpr(); this.expect(')'); this.match(';');
    return { type: 'DoWhile', body, cond };
  }
  parseFor(): Node {
    this.expect('for'); this.expect('(');
    let init: Node | null = null;
    if (!this.check(';')) {
      if (this.isTypeStart()) init = this.parseVarDecl();
      else { const e = this.parseExpr(); this.match(';'); init = { type: 'ExprStmt', expr: e }; }
    } else this.next();
    let cond: Node | null = null;
    if (!this.check(';')) cond = this.parseExpr();
    this.expect(';');
    let inc: Node | null = null;
    if (!this.check(')')) inc = this.parseExpr();
    this.expect(')');
    const body = this.parseStatement()!;
    return { type: 'For', init, cond, inc, body };
  }
  parseSwitch(): Node {
    this.expect('switch'); this.expect('('); const expr = this.parseExpr(); this.expect(')');
    this.expect('{');
    const cases: { value: Node | null; stmts: Node[] }[] = [];
    let cur: { value: Node | null; stmts: Node[] } | null = null;
    while (!this.check('}') && !this.isEof()) {
      const before = this.pos;
      if (this.check('case')) {
        this.next(); const v = this.parseExpr(); this.expect(':');
        cur = { value: v, stmts: [] }; cases.push(cur);
      } else if (this.check('default')) {
        this.next(); this.expect(':');
        cur = { value: null, stmts: [] }; cases.push(cur);
      } else {
        const s = this.parseStatement();
        if (s && cur) cur.stmts.push(s);
        if (this.pos === before) this.next();
      }
    }
    this.expect('}');
    return { type: 'Switch', expr, cases };
  }

  // ---- expressions ----
  parseExpr(): Node { return this.parseAssign(); }
  parseAssign(): Node {
    const left = this.parseTernary();
    const ops = ['=', '+=', '-=', '*=', '/=', '%=', '&=', '|=', '^=', '<<=', '>>='];
    if (this.peek().type === 'op' && ops.includes(this.peek().value)) {
      const op = this.next().value;
      const right = this.parseAssign();
      return { type: 'Assign', op, left, right };
    }
    return left;
  }
  parseTernary(): Node {
    const c = this.parseOr();
    if (this.check('?')) {
      this.next();
      const t = this.parseExpr();
      this.expect(':');
      const e = this.parseTernary();
      return { type: 'Ternary', cond: c, then: t, else: e };
    }
    return c;
  }
  parseOr(): Node {
    let left = this.parseAnd();
    while (this.check('||')) { this.next(); const r = this.parseAnd(); left = { type: 'BinOp', op: '||', left, right: r }; }
    return left;
  }
  parseAnd(): Node {
    let left = this.parseBitOr();
    while (this.check('&&')) { this.next(); const r = this.parseBitOr(); left = { type: 'BinOp', op: '&&', left, right: r }; }
    return left;
  }
  parseBitOr(): Node {
    let left = this.parseBitXor();
    while (this.check('|') && !this.check('||')) { this.next(); const r = this.parseBitXor(); left = { type: 'BinOp', op: '|', left, right: r }; }
    return left;
  }
  parseBitXor(): Node {
    let left = this.parseBitAnd();
    while (this.check('^')) { this.next(); const r = this.parseBitAnd(); left = { type: 'BinOp', op: '^', left, right: r }; }
    return left;
  }
  parseBitAnd(): Node {
    let left = this.parseEq();
    while (this.check('&') && !this.check('&&')) { this.next(); const r = this.parseEq(); left = { type: 'BinOp', op: '&', left, right: r }; }
    return left;
  }
  parseEq(): Node {
    let left = this.parseRel();
    while (this.check('==') || this.check('!=')) { const op = this.next().value; const r = this.parseRel(); left = { type: 'BinOp', op, left, right: r }; }
    return left;
  }
  parseRel(): Node {
    let left = this.parseShift();
    while (this.check('<') || this.check('>') || this.check('<=') || this.check('>=')) { const op = this.next().value; const r = this.parseShift(); left = { type: 'BinOp', op, left, right: r }; }
    return left;
  }
  parseShift(): Node {
    let left = this.parseAdd();
    while (this.check('<<') || this.check('>>')) { const op = this.next().value; const r = this.parseAdd(); left = { type: 'BinOp', op, left, right: r }; }
    return left;
  }
  parseAdd(): Node {
    let left = this.parseMul();
    while (this.check('+') || this.check('-')) { const op = this.next().value; const r = this.parseMul(); left = { type: 'BinOp', op, left, right: r }; }
    return left;
  }
  parseMul(): Node {
    let left = this.parseUnary();
    while (this.check('*') || this.check('/') || this.check('%')) {
      // careful: '*' here is binary only if not unary context; parser handles unary separately
      const op = this.next().value; const r = this.parseUnary(); left = { type: 'BinOp', op, left, right: r };
    }
    return left;
  }
  parseUnary(): Node {
    // C-style cast: (type)expr
    if (this.check('(')) {
      const saved = this.pos;
      const savedErrors = this.errors.length;
      this.next();
      if (this.isTypeStart()) {
        const castType = this.parseType();
        if (this.check(')')) {
          this.next();
          return { type: 'Cast', castType, expr: this.parseUnary() };
        }
      }
      this.pos = saved;
      this.errors.length = savedErrors;
    }
    if (this.check('!') || this.check('~') || this.check('-') || this.check('+')) {
      const op = this.next().value; const operand = this.parseUnary(); return { type: 'UnaryOp', op, operand };
    }
    if (this.check('*')) { this.next(); const operand = this.parseUnary(); return { type: 'Deref', operand }; }
    if (this.check('&')) { this.next(); const operand = this.parseUnary(); return { type: 'AddrOf', operand }; }
    if (this.check('++') || this.check('--')) {
      const op = this.next().value; const operand = this.parseUnary(); return { type: 'PreInc', op, operand };
    }
    if (this.check('sizeof')) {
      this.next();
      if (this.check('(')) {
        this.next();
        if (this.isTypeStart()) { const t = this.parseType(); this.expect(')'); return { type: 'Sizeof', typeName: t }; }
        const e = this.parseExpr(); this.expect(')'); return { type: 'SizeofExpr', expr: e };
      }
      // sizeof expr
      const e = this.parseUnary(); return { type: 'SizeofExpr', expr: e };
    }
    return this.parsePostfix();
  }
  parsePostfix(): Node {
    let expr = this.parsePrimary();
    while (true) {
      if (this.check('[')) {
        this.next(); const idx = this.parseExpr(); this.expect(']'); expr = { type: 'Index', base: expr, index: idx }; continue;
      }
      if (this.check('(')) {
        this.next(); const args = this.parseCallArgs(); this.expect(')'); expr = { type: 'Call', callee: expr, args }; continue;
      }
      if (this.check('.')) {
        this.next(); const name = this.expectId(); expr = { type: 'Member', base: expr, name, arrow: false }; continue;
      }
      if (this.check('->')) {
        this.next(); const name = this.expectId(); expr = { type: 'Member', base: expr, name, arrow: true }; continue;
      }
      if (this.check('::')) {
        this.next(); const name = this.expectId(); expr = { type: 'Member', base: expr, name, arrow: false }; continue;
      }
      if (this.check('++')) { this.next(); expr = { type: 'PostInc', op: '++', operand: expr }; continue; }
      if (this.check('--')) { this.next(); expr = { type: 'PostDec', op: '--', operand: expr }; continue; }
      break;
    }
    return expr;
  }
  parseCallArgs(): Node[] {
    const args: Node[] = [];
    if (this.check(')')) return args;
    do { args.push(this.parseExpr()); } while (this.match(','));
    return args;
  }
  parsePrimary(): Node {
    const t = this.peek();
    if (t.type === 'num') { this.next(); return { type: 'Number', value: t.value }; }
    if (t.type === 'char') { this.next(); return { type: 'Char', value: t.value }; }
    if (t.type === 'str') { this.next(); return { type: 'String', value: t.value }; }
    if (t.value === '(') {
      this.next(); const e = this.parseExpr(); this.expect(')'); return e;
    }
    if (t.type === 'id') {
      if (t.value === 'new') {
        this.next(); const typeName = this.next().value; 
        let args: Node[] = [];
        if (this.check('(')) { this.next(); args = this.parseCallArgs(); this.expect(')'); }
        return { type: 'New', typeName, args };
      }
      if (t.value === 'true') { this.next(); return { type: 'Bool', value: true }; }
      if (t.value === 'false') { this.next(); return { type: 'Bool', value: false }; }
      if (t.value === 'NULL' || t.value === 'nullptr') { this.next(); return { type: 'Null' }; }
      this.next();
      return { type: 'Identifier', name: t.value };
    }
    // unknown
    this.next();
    return { type: 'Unknown', value: t.value };
  }
}

/* ------------------------------------------------------------------ */
/*  Engine                                                             */
/* ------------------------------------------------------------------ */
interface YieldReq { type: string; ms?: number; us?: number; ticks?: number; }

export { Parser as _Parser, tokenize as _tokenize, preprocess as _preprocess };
export class ArduinoCppEngine implements IMcuRuntime {
  readonly partId: string;
  private specs!: McuSpecs;
  private simTimeNs = 0;
  private loaded = false;
  private running = false;
  private haltedReason?: string;
  private hooks: McuBusHooks | null = null;
  private diagnostics: CompileDiagnostic[] = [];
  private program: Node | null = null;
  private globalEnv: any = {};
  private functions = new Map<string, Node>();
  private functionOverloads = new Map<string, Node[]>();
  private funcReturnTypes = new Map<string, string>();
  private structFieldTypes = new Map<string, Map<string, string>>();
  private structs = new Map<string, Node>();
  private classes = new Map<string, Node>();
  private analogWriteBits = 8;
  private gen: Generator<YieldReq, void, unknown> | null = null;
  private suspended = false;
  private wakeTime = 0;
  private setupDone = false;
  private stepDeadline = 0;

  private pinModes = new Map<string, string>();
  private pinValues = new Map<string, number>();
  private lastOutputPin: string | null = null;
  private pwmDuty = new Map<string, number>();
  private pwmFreq = new Map<string, number>();
  private avrShadow = { DDRB: 0, PORTB: 0, DDRD: 0, PORTD: 0, DDRC: 0, PORTC: 0 };
  private ledcChannels = new Map<number | string, { freq: number; res: number; pin: string | null }>();

  private serialRx: number[] = [];
  private serialTxBuffer = '';
  private hwUartActive = false;
  private uartBaud = 9600;
  private staticLocals = new Map<string, any>();
  private toneOffAtNs = new Map<string, number>();
  private espNowRecvCb: any = null;
  private interrupts: { pin: string; isr: any; mode: string; lastLevel: boolean }[] = [];
  private pendingIsr: any[] = [];
  private externalVoltages = new Map<string, number>();

  private flashUsedBytes = 0;
  private cycleCount = 0;
  private measuredIps = 0;
  private lastTelemetryNs = 0;
  private lastCycleCount = 0;

  private eeprom: number[] = new Array(4096).fill(0);
  private randomSeed = 1;

  // FreeRTOS
  private tasks: any[] = [];
  private queues: any[] = [];

  // I2C state for Wire
  private wireState = { addr: 0, buf: [] as number[], rx: [] as number[] };

  constructor(partId = 'mcu') { this.partId = partId; }

  /* ---------------- load ---------------- */
  load(files: ProjectFile[], specs: McuSpecs): CompileDiagnostic[] {
    this.specs = specs;
    this.haltedReason = undefined;
    this.diagnostics = [];
    const codeFiles = files.filter((f) => f.language !== 'json');
    const cppFile = codeFiles.find((f) => f.language === 'cpp' || /\.(cpp|c|ino|cc|h|hpp)$/i.test(f.name)) ?? codeFiles[0];
    if (!cppFile) {
      this.loaded = false; this.haltedReason = 'no source';
      return [{ line: 1, column: 1, severity: 'warning', message: 'No C/C++ source file found.', file: 'main' }];
    }
    const src = preprocess(cppFile.content);
    const toks = tokenize(src);
    const parser = new Parser(toks, cppFile.name);
    const prog = parser.parseProgram();
    this.diagnostics = parser.errors;
    if (this.diagnostics.some((d) => d.severity === 'error')) {
      this.loaded = false; this.haltedReason = 'parse errors'; return this.diagnostics;
    }
    this.program = prog;
    this.structs.clear();
    this.classes.clear();
    this.functions.clear();
    this.functionOverloads.clear();
    this.funcReturnTypes.clear();
    this.structFieldTypes.clear();
    for (const s of prog.structs) {
      this.structs.set(s.name, s);
      const fmap = new Map<string, string>();
      for (const m of s.members || []) {
        if (m.type === 'VarDecl') {
          for (const d of m.declarators || []) fmap.set(d.name, m.varType);
        }
      }
      if (s.name) this.structFieldTypes.set(s.name, fmap);
    }
    for (const c of prog.classes) {
      this.classes.set(c.name, c);
      const fmap = new Map<string, string>();
      for (const m of c.members || []) {
        if (m.type === 'FieldDecl') fmap.set(m.name, m.fieldType);
        if (m.type === 'MethodDecl') fmap.set(m.name, m.returnType);
      }
      if (c.name) this.structFieldTypes.set(c.name, fmap);
    }
    for (const f of prog.funcs) {
      this.functions.set(f.name, f);
      const list = this.functionOverloads.get(f.name) ?? [];
      list.push(f);
      this.functionOverloads.set(f.name, list);
      if (f.returnType) this.funcReturnTypes.set(f.name, f.returnType);
    }
    this.globalEnv = {};
    this.initScopeTypes(this.globalEnv);
    this.setupBuiltins();
    // execute global var decls + struct/class registration happens in runProgram
    this.flashUsedBytes = src.length;
    this.loaded = true;
    this.running = true;
    this.suspended = false;
    this.gen = null;
    this.setupDone = false;
    this.simTimeNs = 0;
    this.pinModes.clear(); this.pinValues.clear(); this.pwmDuty.clear(); this.pwmFreq.clear();
    this.ledcChannels.clear(); this.lastOutputPin = null; this.analogWriteBits = 8;
    this.tasks = []; this.queues = [];
    this.hwUartActive = false; this.wireState = { addr: 0, buf: [], rx: [] };
    this.interrupts = []; this.pendingIsr = [];
    this.uartBaud = 9600; this.staticLocals.clear(); this.toneOffAtNs.clear(); this.espNowRecvCb = null;
    return this.diagnostics;
  }

  reset(): void {
    if (!this.loaded) return;
    this.simTimeNs = 0;
    this.suspended = false;
    this.gen = null;
    this.setupDone = false;
    this.running = true;
    this.globalEnv = {};
    this.initScopeTypes(this.globalEnv);
    this.setupBuiltins();
    this.pinModes.clear(); this.pinValues.clear(); this.pwmDuty.clear(); this.pwmFreq.clear();
    this.ledcChannels.clear(); this.lastOutputPin = null; this.analogWriteBits = 8;
    this.interrupts = []; this.pendingIsr = [];
    this.serialRx = []; this.serialTxBuffer = '';
    this.uartBaud = 9600; this.staticLocals.clear(); this.toneOffAtNs.clear(); this.espNowRecvCb = null;
    this.eeprom.fill(0);
    this.tasks = []; this.queues = [];
    this.hwUartActive = false;
    this.wireState = { addr: 0, buf: [], rx: [] };
    this.cycleCount = 0; this.measuredIps = 0; this.lastTelemetryNs = 0; this.lastCycleCount = 0;
  }

  private initScopeTypes(scope: any, parent?: any): void {
    const typesObj = parent && parent.__types ? Object.create(parent.__types) : Object.create(null);
    Object.defineProperty(scope, '__types', { value: typesObj, enumerable: false, writable: true, configurable: true });
  }

  private setVarType(env: any, name: string, typeName: string): void {
    if (!env.__types) this.initScopeTypes(env);
    env.__types[name] = typeName;
  }

  private getVarType(env: any, name: string): string | undefined {
    if (env && env.__types && name in env.__types) return env.__types[name];
    if (this.globalEnv && this.globalEnv.__types && name in this.globalEnv.__types) return this.globalEnv.__types[name];
    return undefined;
  }

  private resolveOverload(name: string, argCount: number): Node | undefined {
    const list = this.functionOverloads.get(name);
    if (!list || list.length === 0) return this.functions.get(name);
    if (list.length === 1) return list[0];
    const exact = list.find((f) => (f.params?.length ?? 0) === argCount);
    if (exact) return exact;
    const compat = list.find((f) => {
      const ps = f.params ?? [];
      if (argCount > ps.length) return false;
      const reqCount = ps.filter((p: any) => !p.defaultExpr).length;
      return argCount >= reqCount;
    });
    return compat ?? list[list.length - 1];
  }

  private isCharExpr(node: Node, env: any): boolean {
    if (!node) return false;
    if (node.type === 'Char') return true;
    if (node.type === 'Cast') {
      const ct = String(node.castType || '').replace(/\b(const|unsigned|signed)\b/g, '').trim();
      return ct === 'char' && !String(node.castType || '').includes('*');
    }
    if (node.type === 'Identifier') {
      const t = this.getVarType(env, node.name);
      return t ? isCharTypeName(t) : false;
    }
    return false;
  }

  private isFloatExpr(node: Node, env: any): boolean {
    if (!node) return false;
    switch (node.type) {
      case 'Number': return isFloatLiteralText(String(node.value ?? ''));
      case 'Char':
      case 'String':
      case 'Bool':
      case 'Null':
        return false;
      case 'Identifier': {
        const t = this.getVarType(env, node.name);
        return t ? isFloatTypeName(t) : false;
      }
      case 'Cast':
        return isFloatTypeName(String(node.castType || ''));
      case 'UnaryOp':
        return (node.op === '+' || node.op === '-') && this.isFloatExpr(node.operand, env);
      case 'BinOp':
        if (['+', '-', '*', '/'].includes(node.op)) {
          return this.isFloatExpr(node.left, env) || this.isFloatExpr(node.right, env);
        }
        return false;
      case 'Ternary':
        return this.isFloatExpr(node.then, env) || this.isFloatExpr(node.else, env);
      case 'Index':
        return this.isFloatExpr(node.base, env);
      case 'Member': {
        if (node.base?.type === 'Identifier') {
          const bt = this.getVarType(env, node.base.name);
          const cleanBt = bt ? bt.replace(/\b(const|static|volatile|struct|class)\b/g, '').replace(/\*/g, '').trim() : '';
          const ft = cleanBt ? this.structFieldTypes.get(cleanBt)?.get(node.name) : undefined;
          if (ft) return isFloatTypeName(ft);
        }
        return false;
      }
      case 'Call': {
        const callee = node.callee;
        if (callee?.type === 'Identifier') {
          const rt = this.funcReturnTypes.get(callee.name);
          if (rt) return isFloatTypeName(rt);
          return FLOAT_BUILTINS.has(callee.name);
        }
        if (callee?.type === 'Member') {
          if (FLOAT_BUILTINS.has(callee.name)) return true;
          if (callee.base?.type === 'Identifier') {
            const bt = this.getVarType(env, callee.base.name);
            const cleanBt = bt ? bt.replace(/\b(const|static|volatile|struct|class)\b/g, '').replace(/\*/g, '').trim() : '';
            const rt = cleanBt ? this.structFieldTypes.get(cleanBt)?.get(callee.name) : undefined;
            if (rt) return isFloatTypeName(rt);
          }
        }
        return false;
      }
      default:
        return false;
    }
  }

  /* ---------------- builtins ---------------- */
  private setupBuiltins(): void {
    const self = this;
    const g = this.globalEnv;
    const resolvePin = (raw: any) => self.resolvePin(raw);

    // Helper to mirror Arduino pinMode/digitalWrite into AVR port registers (supports hybrid pinMode + PORTB sketches)
    const mirrorPinToAvrRegs = (pinName: string, mode?: string, val?: number) => {
      const isTiny = /attiny85/i.test(self.specs.familyLabel);
      const portB = isTiny ? ['PB0', 'PB1', 'PB2', 'PB3', 'PB4', 'PB5'] : ['D8', 'D9', 'D10', 'D11', 'D12', 'D13'];
      const portD = ['D0', 'D1', 'D2', 'D3', 'D4', 'D5', 'D6', 'D7'];
      const portC = ['A0', 'A1', 'A2', 'A3', 'A4', 'A5'];
      const updateReg = (list: string[], ddrKey: string, portKey: string) => {
        const idx = list.indexOf(pinName);
        if (idx < 0) return;
        const bit = 1 << idx;
        if (mode !== undefined) {
          const ddr = Number(g[ddrKey] ?? 0);
          const nextDdr = mode === 'OUTPUT' ? (ddr | bit) : (ddr & ~bit);
          g[ddrKey] = nextDdr;
          (self.avrShadow as Record<string, number>)[ddrKey] = nextDdr;
          if (mode === 'INPUT_PULLUP') {
            const nextP = Number(g[portKey] ?? 0) | bit;
            g[portKey] = nextP;
            (self.avrShadow as Record<string, number>)[portKey] = nextP;
          } else if (mode === 'INPUT') {
            const nextP = Number(g[portKey] ?? 0) & ~bit;
            g[portKey] = nextP;
            (self.avrShadow as Record<string, number>)[portKey] = nextP;
          }
        }
        if (val !== undefined) {
          const port = Number(g[portKey] ?? 0);
          const nextP = val ? (port | bit) : (port & ~bit);
          g[portKey] = nextP;
          (self.avrShadow as Record<string, number>)[portKey] = nextP;
        }
      };
      updateReg(portB, 'DDRB', 'PORTB');
      updateReg(portD, 'DDRD', 'PORTD');
      updateReg(portC, 'DDRC', 'PORTC');
    };

    // global functions
    g['pinMode'] = (pin: any, mode: any) => {
      const p = resolvePin(pin);
      const norm =
        mode === 1 || mode === 'OUTPUT'
          ? 'OUTPUT'
          : mode === 2 || mode === 'INPUT_PULLUP'
            ? 'INPUT_PULLUP'
            : mode === 0 || mode === 'INPUT'
              ? 'INPUT'
              : String(mode);
      if (norm === 'INPUT' || norm === 'INPUT_PULLUP') {
        self.pwmDuty.delete(p);
        self.pwmFreq.delete(p);
        self.pinValues.delete(p);
      } else if (norm === 'OUTPUT') {
        self.pwmDuty.delete(p);
      }
      self.pinModes.set(p, norm);
      mirrorPinToAvrRegs(p, norm, undefined);
    };
    g['digitalWrite'] = (pin: any, val: any) => {
      const p = resolvePin(pin);
      self.pwmDuty.delete(p);
      self.pinValues.set(p, val ? 1 : 0);
      self.lastOutputPin = p;
      mirrorPinToAvrRegs(p, undefined, val ? 1 : 0);
    };
    g['digitalRead'] = (pin: any) => {
      const p = resolvePin(pin);
      const ext = self.externalVoltages.get(p);
      if (ext !== undefined) return ext > self.specs.ioVoltage * 0.45 ? 1 : 0;
      const mode = self.pinModes.get(p);
      if (mode === 'INPUT_PULLUP' || mode === '2') return 1;
      return self.pinValues.get(p) ?? 0;
    };
    g['analogReadResolution'] = (bits: any) => {
      const b = Math.trunc(Number(bits));
      if (b >= 1 && b <= 16) self.specs = { ...self.specs, adcBits: b };
    };
    g['analogRead'] = (pin: any) => {
      const p = resolvePin(pin);
      const ext = self.externalVoltages.get(p);
      const v = (ext !== undefined) ? ext : 0;
      const max = (1 << self.specs.adcBits) - 1;
      return Math.max(0, Math.min(max, Math.round((v / self.specs.adcVref) * max)));
    };
    g['analogReadMilliVolts'] = (pin: any) => {
      const p = resolvePin(pin);
      const ext = self.externalVoltages.get(p);
      const v = (ext !== undefined) ? ext : 0;
      return Math.max(0, Math.min(Math.round(self.specs.adcVref * 1000), Math.round(v * 1000)));
    };
    g['analogWriteResolution'] = (bits: any) => {
      const b = Math.trunc(Number(bits));
      if (b >= 1 && b <= 16) self.analogWriteBits = b;
    };
    g['analogWrite'] = (pin: any, val: any) => {
      const p = resolvePin(pin);
      const max = (1 << self.analogWriteBits) - 1;
      const clamped = Math.max(0, Math.min(max, Number(val) || 0));
      const duty = clamped / max;
      self.pwmDuty.set(p, duty);
      self.pwmFreq.set(p, self.pwmFreq.get(p) ?? 490);
      self.pinModes.set(p, 'PWM');
    };
    g['millis'] = () => Math.floor(self.simTimeNs / 1e6);
    g['micros'] = () => Math.floor(self.simTimeNs / 1e3);
    // delay handled in evalExpr
    g['map'] = (x: any, inMin: any, inMax: any, outMin: any, outMax: any) => {
      const denom = Number(inMax) - Number(inMin);
      if (denom === 0) return Math.trunc(Number(outMin));
      return Math.trunc(((Number(x) - Number(inMin)) * (Number(outMax) - Number(outMin))) / denom + Number(outMin));
    };
    g['constrain'] = (x: any, a: any, b: any) => Math.min(Math.max(x, a), b);
    g['min'] = (a: any, b: any) => Math.min(a, b);
    g['max'] = (a: any, b: any) => Math.max(a, b);
    g['abs'] = (x: any) => Math.abs(x);
    g['fabs'] = (x: any) => Math.abs(Number(x));
    g['round'] = (x: any) => Math.round(Number(x));
    g['floor'] = (x: any) => Math.floor(Number(x));
    g['ceil'] = (x: any) => Math.ceil(Number(x));
    g['atoi'] = (s: any) => parseInt(cstr(s), 10) || 0;
    g['atof'] = (s: any) => parseFloat(cstr(s)) || 0;
    g['pow'] = (a: any, b: any) => Math.pow(a, b);
    g['sqrt'] = (x: any) => Math.sqrt(x);
    g['sin'] = (x: any) => Math.sin(x);
    g['cos'] = (x: any) => Math.cos(x);
    g['tan'] = (x: any) => Math.tan(x);
    g['random'] = (...args: any[]) => {
      self.randomSeed = (self.randomSeed * 1103515245 + 12345) & 0x7fffffff;
      if (args.length === 0) return self.randomSeed;
      if (args.length === 1) return self.randomSeed % args[0];
      const lo = args[0], hi = args[1];
      return lo + (self.randomSeed % (hi - lo));
    };
    g['randomSeed'] = (s: any) => { self.randomSeed = s >>> 0; };
    g['tone'] = (pin: any, freq: any, dur?: any) => {
      const p = resolvePin(pin);
      const hz = Math.max(20, Number(freq) || 1000);
      self.pinModes.set(p, 'PWM');
      self.pwmFreq.set(p, hz);
      self.pwmDuty.set(p, 0.5);
      const durMs = Number(dur);
      if (Number.isFinite(durMs) && durMs > 0) {
        self.toneOffAtNs.set(p, self.simTimeNs + durMs * 1e6);
      } else {
        self.toneOffAtNs.delete(p);
      }
      self.hooks?.toneChange(p, hz, true);
    };
    g['noTone'] = (pin: any) => {
      const p = resolvePin(pin);
      self.toneOffAtNs.delete(p);
      self.pwmDuty.set(p, 0);
      self.pinValues.set(p, 0);
      self.hooks?.toneChange(p, 0, false);
    };
    g['pulseIn'] = (pin: any, state: any, timeout?: any) => {
      const echo = resolvePin(pin);
      const trig = self.lastOutputPin ?? echo;
      return self.hooks?.ultrasonicTrigger(trig, echo) ?? 0;
    };
    g['shiftOut'] = (dataPin: any, clockPin: any, bitOrder: any, val: any) => {};
    g['attachInterrupt'] = (pin: any, isr: any, mode: any) => {
      const p = resolvePin(pin);
      const curV =
        self.externalVoltages.get(p) ??
        (self.pinModes.get(p) === 'INPUT_PULLUP' ? self.specs.ioVoltage : 0);
      const initLevel = curV > self.specs.ioVoltage * 0.45;
      const normMode = mode === 0 || mode === '0' ? 'LOW' : String(mode);
      self.interrupts = self.interrupts.filter((it) => it.pin !== p);
      self.interrupts.push({ pin: p, isr, mode: normMode, lastLevel: initLevel });
    };
    g['detachInterrupt'] = (pin: any) => {
      const p = resolvePin(pin);
      self.interrupts = self.interrupts.filter((it) => it.pin !== p);
    };
    g['digitalPinToInterrupt'] = (pin: any) => pin;
    // constants
    g['INPUT'] = 0; g['OUTPUT'] = 1; g['INPUT_PULLUP'] = 2;
    g['LOW'] = 0; g['HIGH'] = 1;
    g['RISING'] = 'RISING'; g['FALLING'] = 'FALLING'; g['CHANGE'] = 'CHANGE';
    g['LSBFIRST'] = 0; g['MSBFIRST'] = 1;
    g['PI'] = Math.PI;
    g['LED_BUILTIN'] = self.specs?.pinAliases?.['LED_BUILTIN'] ?? 13;
    for (let i = 0; i <= 17; i++) g[`A${i}`] = `A${i}`;
    for (let i = 0; i <= 53; i++) g[`D${i}`] = `D${i}`;
    for (let i = 0; i <= 48; i++) g[`GPIO${i}`] = `GPIO${i}`;
    for (let i = 0; i <= 28; i++) g[`GP${i}`] = `GP${i}`;
    for (let i = 0; i <= 3; i++) g[`P${i}`] = `P${i}`;
    g['RA'] = 'RA'; g['RB'] = 'RB'; g['RC'] = 'RC'; g['RD'] = 'RD';
    g['SDA'] = 'SDA'; g['SCL'] = 'SCL';
    g['MOSI'] = 'MOSI'; g['MISO'] = 'MISO'; g['SCK'] = 'SCK'; g['SS'] = 'SS';
    // Direct AVR port registers (DDRB/PORTB/PINB, DDRD/PORTD/PIND, DDRC/PORTC/PINC) for real GitHub sketches
    this.avrShadow = { DDRB: 0, PORTB: 0, DDRD: 0, PORTD: 0, DDRC: 0, PORTC: 0 };
    g['DDRB'] = 0; g['PORTB'] = 0; g['PINB'] = 0;
    g['DDRD'] = 0; g['PORTD'] = 0; g['PIND'] = 0;
    g['DDRC'] = 0; g['PORTC'] = 0; g['PINC'] = 0;

    // LEDC (ESP32 Core v2.x + Core v3.x ledcAttach)
    g['ledcSetup'] = (ch: any, freq: any, res: any) => { self.ledcChannels.set(ch, { freq, res, pin: null }); };
    g['ledcAttachPin'] = (pin: any, ch: any) => {
      const c = self.ledcChannels.get(ch); if (c) c.pin = resolvePin(pin);
    };
    g['ledcAttach'] = (pin: any, freq: any, res: any) => {
      const rp = resolvePin(pin);
      self.ledcChannels.set(rp, { freq: Number(freq) || 5000, res: Number(res) || 8, pin: rp });
      return true;
    };
    g['ledcWrite'] = (chOrPin: any, duty: any) => {
      const c = self.ledcChannels.get(chOrPin) ?? self.ledcChannels.get(resolvePin(chOrPin));
      if (!c || !c.pin) return;
      const max = (1 << c.res) - 1;
      self.pwmDuty.set(c.pin, Math.min(1, Math.max(0, duty / max)));
      self.pwmFreq.set(c.pin, c.freq);
      self.pinModes.set(c.pin, 'PWM');
    };
    g['ledcDetachPin'] = (pin: any) => {
      const rp = resolvePin(pin);
      self.pwmDuty.delete(rp);
    };

    // FreeRTOS
    g['xTaskCreate'] = (fn: any, name: any, stack: any, param: any, prio: any, handle: any) => {
      self.tasks.push({ fn, name, param, handle });
      return 1;
    };
    g['vTaskDelay'] = (ticks: any) => { /* yield handled via pdMS_TO_TICKS? we treat ticks as ms */ };
    g['pdMS_TO_TICKS'] = (ms: any) => ms;
    g['xQueueCreate'] = (len: any, size: any) => { const q = { len, size, buf: [] }; self.queues.push(q); return q; };
    g['xQueueSend'] = (q: any, val: any, wait: any) => { if (q && q.buf.length < q.len) { q.buf.push(val); return 1; } return 0; };
    g['xQueueReceive'] = (q: any, outPtr: any, wait: any) => {
      if (q && q.buf.length) {
        const v = q.buf.shift();
        if (outPtr && outPtr.set) outPtr.set(v);
        return 1;
      }
      return 0;
    };
    g['portTICK_PERIOD_MS'] = 1;

    // EEPROM (with real get/put persistence)
    const eepromObjStore = new Map<number, any>();
    const eeprom = {
      read: (addr: any) => self.eeprom[addr & 0xfff] ?? 0,
      write: (addr: any, val: any) => { self.eeprom[addr & 0xfff] = val & 0xff; },
      update: (addr: any, val: any) => { self.eeprom[addr & 0xfff] = val & 0xff; },
      get: (addr: any, outRef: any) => {
        const a = Number(addr) & 0xfff;
        const stored = eepromObjStore.has(a) ? eepromObjStore.get(a) : (self.eeprom[a] ?? 0);
        if (outRef && typeof outRef === 'object' && typeof outRef.set === 'function') outRef.set(stored);
        return stored;
      },
      put: (addr: any, val: any) => {
        const a = Number(addr) & 0xfff;
        eepromObjStore.set(a, val);
        if (typeof val === 'number') self.eeprom[a] = Math.trunc(val) & 0xff;
      },
      commit: () => true,
      begin: (_size: any) => true,
      length: () => self.eeprom.length,
    };
    g['EEPROM'] = eeprom;

    // ESP32 Preferences (NVS key-value store)
    const nvsStore = new Map<string, Map<string, any>>();
    function Preferences(this: any) { this._ns = 'default'; }
    Preferences.prototype.begin = function(ns?: any) {
      this._ns = String(ns ?? 'default');
      if (!nvsStore.has(this._ns)) nvsStore.set(this._ns, new Map());
      return true;
    };
    Preferences.prototype.end = function() {};
    Preferences.prototype.clear = function() { nvsStore.get(this._ns)?.clear(); return true; };
    Preferences.prototype.remove = function(k: any) { return nvsStore.get(this._ns)?.delete(String(k)) ?? false; };
    Preferences.prototype.putInt = function(k: any, v: any) { nvsStore.get(this._ns)?.set(String(k), Math.trunc(Number(v) || 0)); return 4; };
    Preferences.prototype.getInt = function(k: any, def = 0) { const m = nvsStore.get(this._ns); return m?.has(String(k)) ? m.get(String(k)) : def; };
    Preferences.prototype.putFloat = function(k: any, v: any) { nvsStore.get(this._ns)?.set(String(k), Number(v) || 0); return 4; };
    Preferences.prototype.getFloat = function(k: any, def = 0) { const m = nvsStore.get(this._ns); return m?.has(String(k)) ? m.get(String(k)) : def; };
    Preferences.prototype.putBool = function(k: any, v: any) { nvsStore.get(this._ns)?.set(String(k), Boolean(v)); return 1; };
    Preferences.prototype.getBool = function(k: any, def = false) { const m = nvsStore.get(this._ns); return m?.has(String(k)) ? m.get(String(k)) : def; };
    Preferences.prototype.putString = function(k: any, v: any) { const s = String(v ?? ''); nvsStore.get(this._ns)?.set(String(k), s); return s.length; };
    Preferences.prototype.getString = function(k: any, def = '') { const m = nvsStore.get(this._ns); return m?.has(String(k)) ? m.get(String(k)) : String(def); };
    g['Preferences'] = Preferences;

    // ESP helper object (ESP32 / ESP8266 GitHub sketches)
    g['ESP'] = {
      getFreeHeap: () => self.specs.sramBytes ? Math.round(self.specs.sramBytes * 0.65) : 200000,
      getChipModel: () => self.specs.familyLabel || 'ESP32',
      getCpuFreqMHz: () => Math.round((self.specs.clockHz || 240_000_000) / 1e6),
      getFlashChipSize: () => self.specs.flashBytes || 4_194_304,
      restart: () => { self.setupDone = false; self.gen = null; },
    };

    // ESP8266 / Pico analogWrite frequency & range helpers
    g['analogWriteFreq'] = (hz: any) => {
      const f = Math.max(10, Number(hz) || 1000);
      for (const p of self.pwmFreq.keys()) self.pwmFreq.set(p, f);
    };
    g['analogWriteRange'] = (range: any) => {
      const r = Math.max(2, Number(range) || 255);
      self.analogWriteBits = Math.max(1, Math.min(16, Math.round(Math.log2(r + 1))));
    };

    // Leonardo USB HID (Keyboard / Mouse)
    g['Keyboard'] = {
      begin: () => {},
      end: () => {},
      print: (v: any) => { self.serialTxBuffer += `[HID:KEY] ${String(v ?? '')}`; },
      println: (v?: any) => { self.serialTxBuffer += `[HID:KEY] ${String(v ?? '')}\n`; },
      write: (k: any) => { self.serialTxBuffer += `[HID:KEY] 0x${(Number(k) & 0xff).toString(16)}\n`; return 1; },
      press: (_k: any) => 1,
      release: (_k: any) => 1,
      releaseAll: () => {},
    };
    g['Mouse'] = {
      begin: () => {},
      end: () => {},
      move: (_x: any, _y: any, _w?: any) => {},
      click: (_b?: any) => {},
      press: (_b?: any) => {},
      release: (_b?: any) => {},
    };

    // Wire
    const wire = self.wireState;
    const Wire = {
      begin: (sda?: any, scl?: any) => {
        const sdaPin = sda !== undefined ? resolvePin(sda) : (self.specs.defaultI2c?.sda ?? 'SDA');
        const sclPin = scl !== undefined ? resolvePin(scl) : (self.specs.defaultI2c?.scl ?? 'SCL');
        self.pinModes.set(sdaPin, 'INPUT_PULLUP');
        self.pinModes.set(sclPin, 'INPUT_PULLUP');
      },
      setClock: (hz: any) => {},
      beginTransmission: (addr: any) => { wire.addr = addr & 0x7f; wire.buf = []; },
      write: (v: any, len?: any) => {
        if (typeof v === 'string') {
          const n = len !== undefined ? Math.min(v.length, Number(len)) : v.length;
          for (let i = 0; i < n; i++) wire.buf.push(v.charCodeAt(i) & 0xff);
          return n;
        }
        if (Array.isArray(v) || v instanceof Uint8Array) {
          const n = len !== undefined ? Math.min(v.length, Number(len)) : v.length;
          for (let i = 0; i < n; i++) wire.buf.push(Number(v[i]) & 0xff);
          return n;
        }
        wire.buf.push(Number(v) & 0xff);
        return 1;
      },
      endTransmission: (stop?: any) => {
        const h = self.hooks;
        if (h) {
          h.i2cBeginTransmission(wire.addr);
          for (const b of wire.buf) h.i2cWriteByte(wire.addr, b);
          const ok = h.i2cEndTransmission(wire.addr);
          wire.buf = [];
          return ok ? 0 : 1;
        }
        wire.buf = [];
        return 0;
      },
      requestFrom: (addr: any, len: any) => {
        const data = self.hooks?.i2cRequestFrom(addr & 0x7f, len) ?? [];
        wire.rx = [...data];
        return data.length;
      },
      available: () => wire.rx.length,
      read: () => wire.rx.length ? wire.rx.shift()! : -1,
    };
    g['Wire'] = Wire;
    g['Wire1'] = Wire;

    // SPI
    const SPI = {
      begin: () => {},
      beginTransaction: (s: any) => {},
      transfer: (b: any, count?: any) => {
        const cs = self.specs.defaultSpi?.cs ?? 'D10';
        if ((Array.isArray(b) || b instanceof Uint8Array) && count !== undefined) {
          const n = Math.min(b.length, Math.max(0, Math.trunc(Number(count))));
          for (let i = 0; i < n; i++) {
            b[i] = self.hooks?.spiTransfer(cs, Number(b[i]) & 0xff) ?? 0xff;
          }
          return n;
        }
        return self.hooks?.spiTransfer(cs, Number(b) & 0xff) ?? 0xff;
      },
      endTransaction: () => {},
    };
    g['SPI'] = SPI;

    // Serial objects & C/Arduino string formatting helpers
    g['F'] = (s: any) => s;
    g['DEC'] = 10; g['HEX'] = 16; g['OCT'] = 8; g['BIN'] = 2;
    g['String'] = (v: any = '', base?: any, isFloat = false, isChar = false) => formatSerialVal(v, base, isFloat, isChar);
    g['sprintf'] = (buf: any, fmt: any, ...args: any[]) => {
      const s = formatPrintf(cstr(fmt), args);
      if (Array.isArray(buf)) {
        (buf as any).__isCharBuf = true;
        for (let i = 0; i < s.length; i++) buf[i] = s.charCodeAt(i);
        buf[s.length] = 0;
      }
      return s.length;
    };
    g['snprintf'] = (buf: any, maxLen: any, fmt: any, ...args: any[]) => {
      const full = formatPrintf(cstr(fmt), args);
      const cap = Math.trunc(Number(maxLen));
      if (Array.isArray(buf) && cap > 0) {
        (buf as any).__isCharBuf = true;
        const written = Math.min(full.length, cap - 1);
        for (let i = 0; i < written; i++) buf[i] = full.charCodeAt(i);
        buf[written] = 0;
      }
      return full.length;
    };
    g['strlen'] = (s: any) => cstr(s).length;
    g['strcmp'] = (a: any, b: any) => { const sa = cstr(a), sb = cstr(b); return sa < sb ? -1 : sa > sb ? 1 : 0; };
    g['strcpy'] = (dst: any, src: any) => {
      const s = cstr(src);
      if (Array.isArray(dst)) {
        (dst as any).__isCharBuf = true;
        for (let i = 0; i < s.length; i++) dst[i] = s.charCodeAt(i);
        dst[s.length] = 0;
      }
      return dst;
    };

    const makeSerial = (isPrimary = true, portIndex = 0) => {
      let uartLineBuf = '';
      const emitTx = (text: string) => {
        if (isPrimary) {
          self.serialTxBuffer += text;
          self.flushSerial();
        } else {
          // Hardware UART (Serial1/Serial2): route directly to UART bus (HC-05/GPS/RS-485/peer MCU) without spamming USB Serial Monitor
          uartLineBuf += text;
          if (uartLineBuf.includes('\n') || uartLineBuf.length >= 64) {
            const payload = uartLineBuf;
            uartLineBuf = '';
            self.hooks?.onUartTx?.(payload, portIndex);
          }
        }
      };
      return {
        begin: (baud: any) => {
          if (isPrimary) {
            const b = Number(baud);
            if (Number.isFinite(b) && b > 0) self.uartBaud = b;
          } else {
            self.hwUartActive = true;
          }
        },
        print: (v: any, fmtOrDigits?: any, isFloat = false, isChar = false) => {
          emitTx(formatSerialVal(v, fmtOrDigits, isFloat, isChar));
        },
        println: (v?: any, fmtOrDigits?: any, isFloat = false, isChar = false) => {
          emitTx(formatSerialVal(v, fmtOrDigits, isFloat, isChar) + '\n');
        },
        write: (v: any) => {
          emitTx(typeof v === 'number' ? String.fromCharCode(v) : cstr(v));
        },
        printf: (fmt: any, ...args: any[]) => {
          emitTx(formatPrintf(cstr(fmt), args));
        },
        available: () => self.serialRx.length,
        peek: () => self.serialRx.length ? self.serialRx[0] : -1,
        read: () => self.serialRx.length ? self.serialRx.shift()! : -1,
        readString: () => {
          let s = '';
          while (self.serialRx.length) s += String.fromCharCode(self.serialRx.shift()!);
          return s;
        },
        readStringUntil: (term: any) => {
          const code = typeof term === 'string' ? term.charCodeAt(0) : Number(term);
          let s = '';
          while (self.serialRx.length) {
            const c = self.serialRx.shift()!;
            if (c === code) break;
            s += String.fromCharCode(c);
          }
          return s;
        },
        parseInt: () => {
          let s = '';
          while (self.serialRx.length && !/[-0-9]/.test(String.fromCharCode(self.serialRx[0]))) self.serialRx.shift();
          while (self.serialRx.length && (s === '' ? /[-0-9]/ : /[0-9]/).test(String.fromCharCode(self.serialRx[0]))) {
            s += String.fromCharCode(self.serialRx.shift()!);
          }
          return parseInt(s, 10) || 0;
        },
        parseFloat: () => {
          let s = '';
          while (self.serialRx.length && !/[-0-9.]/.test(String.fromCharCode(self.serialRx[0]))) self.serialRx.shift();
          while (self.serialRx.length && /[-0-9.]/.test(String.fromCharCode(self.serialRx[0]))) {
            s += String.fromCharCode(self.serialRx.shift()!);
          }
          return parseFloat(s) || 0;
        },
        flush: () => {
          if (!isPrimary && uartLineBuf.length > 0) {
            const payload = uartLineBuf;
            uartLineBuf = '';
            self.hooks?.onUartTx?.(payload, portIndex);
          }
        },
      };
    };
    g['Serial'] = makeSerial(true, 0);
    g['Serial1'] = makeSerial(false, 1);
    g['Serial2'] = makeSerial(false, 2);
    g['Serial3'] = makeSerial(false, 3);

    // SoftwareSerial(rxPin, txPin) — real wire-matched pin-level UART for GitHub sketches & MCU-to-MCU links
    function SoftwareSerial(this: any, rxPin: any, txPin: any) {
      this._rxPin = resolvePin(rxPin);
      this._txPin = resolvePin(txPin);
      this._rxBuf = [] as number[];
      this._lineBuf = '';
      this._started = false;
    }
    SoftwareSerial.prototype.begin = function(_baud?: any) {
      this._started = true;
      self.pinModes.set(this._rxPin, 'INPUT');
      self.pinModes.set(this._txPin, 'OUTPUT');
      const rxBuf = this._rxBuf;
      self.hooks?.registerSoftUartRx?.(this._rxPin, (text: string) => {
        for (let i = 0; i < text.length; i += 1) rxBuf.push(text.charCodeAt(i) & 0xff);
      });
    };
    SoftwareSerial.prototype.listen = function() { return true; };
    SoftwareSerial.prototype.isListening = function() { return this._started; };
    SoftwareSerial.prototype.available = function() { return this._rxBuf.length; };
    SoftwareSerial.prototype.read = function() { return this._rxBuf.length ? this._rxBuf.shift()! : -1; };
    SoftwareSerial.prototype.peek = function() { return this._rxBuf.length ? this._rxBuf[0]! : -1; };
    SoftwareSerial.prototype.readStringUntil = function(term: any) {
      const code = typeof term === 'string' ? term.charCodeAt(0) : Number(term);
      let s = '';
      while (this._rxBuf.length) {
        const c = this._rxBuf.shift()!;
        if (c === code) break;
        s += String.fromCharCode(c);
      }
      return s;
    };
    SoftwareSerial.prototype.readString = function() {
      let s = '';
      while (this._rxBuf.length) s += String.fromCharCode(this._rxBuf.shift()!);
      return s;
    };
    const fmtSoftVal = (v: any, fmt?: any): string => {
      if (v === undefined || v === null) return '';
      if (typeof v === 'number' && fmt !== undefined) {
        if (fmt === 16) return Math.trunc(v).toString(16).toUpperCase();
        if (fmt === 2) return Math.trunc(v).toString(2);
        if (fmt === 8) return Math.trunc(v).toString(8);
        if (typeof fmt === 'number' && fmt >= 0 && fmt <= 10 && !Number.isInteger(v)) return v.toFixed(fmt);
      }
      return String(v);
    };
    SoftwareSerial.prototype.print = function(v: any, fmt?: any) {
      const s = fmtSoftVal(v, fmt);
      if (s.length > 0) self.hooks?.onSoftUartTx?.(this._txPin, s);
      return s.length;
    };
    SoftwareSerial.prototype.println = function(v?: any, fmt?: any) {
      const s = v === undefined ? '\n' : `${fmtSoftVal(v, fmt)}\n`;
      self.hooks?.onSoftUartTx?.(this._txPin, s);
      return s.length;
    };
    SoftwareSerial.prototype.write = function(v: any) {
      const s = typeof v === 'number' ? String.fromCharCode(v & 0xff) : String(v ?? '');
      self.hooks?.onSoftUartTx?.(this._txPin, s);
      return s.length;
    };
    g['SoftwareSerial'] = SoftwareSerial;

    // Servo
    function Servo(this: any) { this._pin = null; this._angle = 0; }
    Servo.prototype.attach = function(pin: any, minUs?: any, maxUs?: any) { this._pin = resolvePin(pin); };
    Servo.prototype.write = function(angle: any) { this._angle = angle; if (this._pin) self.hooks?.servoWrite(this._pin, angle); };
    Servo.prototype.writeMicroseconds = function(us: any) { if (this._pin) self.hooks?.servoWrite(this._pin, us); };
    Servo.prototype.read = function() { return this._angle; };
    g['Servo'] = Servo;

    // LiquidCrystal_I2C
    const sendLcdNibble = (self2: any, addr: any, nibble: number, rs: boolean, backlight: boolean) => {
      const base = ((nibble & 0x0f) << 4) | (backlight ? 0x08 : 0) | (rs ? 0x01 : 0);
      self.hooks?.i2cWriteByte(addr, base | 0x04);
      self.hooks?.i2cWriteByte(addr, base);
    };
    const sendLcdByte = (addr: any, value: number, rs: boolean, backlight: boolean) => {
      sendLcdNibble(null, addr, (value >> 4) & 0x0f, rs, backlight);
      sendLcdNibble(null, addr, value & 0x0f, rs, backlight);
    };
    function LiquidCrystal_I2C(this: any, addr: any, cols: any, rows: any) {
      // template may pass (addr, cols, rows) or (addr, rows?); normalize
      this.addr = addr & 0x7f;
      // if cols/rows look swapped (rows small), handle
      this.cols = typeof cols === 'number' ? cols : 16;
      this.rows = typeof rows === 'number' ? rows : 2;
      this._backlight = true;
      this._init = () => {
        const h = self.hooks; if (!h) return;
        // 4-bit init
        const initCmds = [0x33, 0x32, 0x28, 0x0C, 0x06, 0x01];
        for (const cmd of initCmds) {
          h.i2cBeginTransmission(this.addr);
          sendLcdByte(this.addr, cmd, false, this._backlight);
          h.i2cEndTransmission(this.addr);
        }
      };
    }
    LiquidCrystal_I2C.prototype.init = function() { this._init(); };
    LiquidCrystal_I2C.prototype.begin = function() { this._init(); };
    LiquidCrystal_I2C.prototype.backlight = function() {
      this._backlight = true;
      const h = self.hooks; if (!h) return;
      h.i2cBeginTransmission(this.addr);
      h.i2cWriteByte(this.addr, 0x08);
      h.i2cEndTransmission(this.addr);
    };
    LiquidCrystal_I2C.prototype.noBacklight = function() {
      this._backlight = false;
      const h = self.hooks; if (!h) return;
      h.i2cBeginTransmission(this.addr);
      h.i2cWriteByte(this.addr, 0x00);
      h.i2cEndTransmission(this.addr);
    };
    LiquidCrystal_I2C.prototype.clear = function() {
      const h = self.hooks; if (!h) return;
      h.i2cBeginTransmission(this.addr);
      sendLcdByte(this.addr, 0x01, false, this._backlight);
      h.i2cEndTransmission(this.addr);
    };
    LiquidCrystal_I2C.prototype.home = function() {
      const h = self.hooks; if (!h) return;
      h.i2cBeginTransmission(this.addr);
      sendLcdByte(this.addr, 0x02, false, this._backlight);
      h.i2cEndTransmission(this.addr);
    };
    LiquidCrystal_I2C.prototype.setCursor = function(c: any, r: any) {
      const h = self.hooks; if (!h) return;
      const rowOffsets = [0x00, 0x40, 0x14, 0x54];
      const off = rowOffsets[Math.max(0, Math.min(3, r || 0))] ?? 0x00;
      h.i2cBeginTransmission(this.addr);
      sendLcdByte(this.addr, 0x80 | ((off + (c || 0)) & 0x7f), false, this._backlight);
      h.i2cEndTransmission(this.addr);
    };
    LiquidCrystal_I2C.prototype.print = function(v: any, digits?: any, isFloat = false, isChar = false) {
      const h = self.hooks; if (!h) return;
      const s = formatSerialVal(v, digits, isFloat, isChar);
      h.i2cBeginTransmission(this.addr);
      for (let i = 0; i < s.length; i++) sendLcdByte(this.addr, s.charCodeAt(i), true, this._backlight);
      h.i2cEndTransmission(this.addr);
    };
    LiquidCrystal_I2C.prototype.println = function(v?: any, digits?: any, isFloat = false, isChar = false) {
      if (v !== undefined) this.print(v, digits, isFloat, isChar);
    };
    LiquidCrystal_I2C.prototype.createChar = function() {};
    g['LiquidCrystal_I2C'] = LiquidCrystal_I2C;
    g['LiquidCrystal'] = LiquidCrystal_I2C;

    // NeoPixel
    function hsvToRgb(h: number, s: number, v: number) {
      h = h % 65536; s = Math.max(0, Math.min(255, s)); v = Math.max(0, Math.min(255, v));
      if (s === 0) return [v, v, v];
      const region = Math.floor((h / 65536) * 6);
      const rem = (h / 65536) * 6 - region;
      const p = (v * (255 - s)) >> 8;
      const q = (v * (255 - Math.floor(s * rem))) >> 8;
      const t = (v * (255 - Math.floor(s * (1 - rem)))) >> 8;
      switch (region % 6) {
        case 0: return [v, t, p];
        case 1: return [q, v, p];
        case 2: return [p, v, t];
        case 3: return [p, q, v];
        case 4: return [t, p, v];
        default: return [v, p, q];
      }
    }
    function Adafruit_NeoPixel(this: any, n: any, pin: any, t: any) {
      this.n = n; this.pin = resolvePin(pin); this.type = t; this.buf = new Uint8Array(n * 3);
    }
    Adafruit_NeoPixel.prototype.begin = function() {};
    Adafruit_NeoPixel.prototype.setPixelColor = function(i: any, r: any, g?: any, b?: any) {
      if (i < 0 || i >= this.n) return;
      let rr = 0, gg = 0, bb = 0;
      if (g === undefined) {
        const color = (r >>> 0);
        rr = (color >> 16) & 0xff; gg = (color >> 8) & 0xff; bb = color & 0xff;
      } else {
        rr = r & 0xff; gg = g & 0xff; bb = b & 0xff;
      }
      this.buf[i*3] = gg; this.buf[i*3+1] = rr; this.buf[i*3+2] = bb;
    };
    Adafruit_NeoPixel.prototype.setBrightness = function() {};
    Adafruit_NeoPixel.prototype.show = function() { self.hooks?.neoPixelShow(this.pin, this.buf); };
    Adafruit_NeoPixel.prototype.clear = function() { this.buf.fill(0); };
    Adafruit_NeoPixel.prototype.numPixels = function() { return this.n; };
    Adafruit_NeoPixel.prototype.fill = function(c: any, first?: any, count?: any) {
      const start = first ?? 0;
      const cnt = count ?? (this.n - start);
      for (let i = start; i < start + cnt && i < this.n; i++) this.setPixelColor(i, c);
    };
    Adafruit_NeoPixel.prototype.Color = (r: any, g: any, b: any) => (r << 16) | (g << 8) | b;
    Adafruit_NeoPixel.prototype.ColorHSV = function(hue: any, sat?: any, val?: any) {
      const s = sat === undefined ? 255 : sat;
      const v = val === undefined ? 255 : val;
      const rgb = hsvToRgb(Number(hue), Number(s), Number(v));
      return (rgb[0] << 16) | (rgb[1] << 8) | rgb[2];
    };
    g['Adafruit_NeoPixel'] = Adafruit_NeoPixel;
    g['NEO_GRB'] = 0x0601; g['NEO_RGB'] = 0x0600; g['NEO_KHZ800'] = 0x0800;

    // DHT
    function DHT(this: any, pin: any, type: any) { this.pin = resolvePin(pin); this.type = type; }
    DHT.prototype.begin = function() {
      if (this.pin) self.pinModes.set(this.pin, 'INPUT_PULLUP');
    };
    DHT.prototype.readTemperature = function() { const kind = this.type == 11 ? 'DHT11' : 'DHT22'; const r = self.hooks?.dhtRead(this.pin, kind); return r && r.ok ? r.tempC : NaN; };
    DHT.prototype.readHumidity = function() { const kind = this.type == 11 ? 'DHT11' : 'DHT22'; const r = self.hooks?.dhtRead(this.pin, kind); return r && r.ok ? r.humidity : NaN; };
    g['DHT'] = DHT;
    g['DHT11'] = 11; g['DHT22'] = 22;

    // LoRa (matches real sandeepmistry/arduino-LoRa packet queue semantics)
    const LoRaState = {
      freq: 915e6,
      sf: 7,
      bw: 125e3,
      txBuf: [] as number[],
      rxBuf: new Uint8Array(0),
      rxIdx: 0,
      lastRssi: -68,
      lastSnr: 9.5,
    };
    const LoRa = {
      begin: (freq: any) => { LoRaState.freq = freq || 915e6; return 1; },
      setPins: (_ss?: any, _rst?: any, _dio0?: any) => {},
      setSpreadingFactor: (sf: any) => { LoRaState.sf = sf; },
      setSignalBandwidth: (bw: any) => { LoRaState.bw = bw; },
      beginPacket: () => { LoRaState.txBuf = []; },
      print: (v: any, fmt?: any, isFloat = false, isChar = false) => { const s = formatSerialVal(v, fmt, isFloat, isChar); for (let i = 0; i < s.length; i++) LoRaState.txBuf.push(s.charCodeAt(i)); },
      println: (v?: any, fmt?: any, isFloat = false, isChar = false) => { const s = (v === undefined ? '' : formatSerialVal(v, fmt, isFloat, isChar)) + '\n'; for (let i = 0; i < s.length; i++) LoRaState.txBuf.push(s.charCodeAt(i)); },
      write: (b: any) => { LoRaState.txBuf.push(b & 0xff); },
      endPacket: () => { self.hooks?.loraSend?.(LoRaState.freq, LoRaState.sf, LoRaState.bw, new Uint8Array(LoRaState.txBuf)); LoRaState.txBuf = []; return 1; },
      parsePacket: () => {
        const p = self.hooks?.loraRead?.();
        if (!p || !p.payload) return 0;
        LoRaState.rxBuf = new Uint8Array(p.payload);
        LoRaState.rxIdx = 0;
        LoRaState.lastRssi = p.rssi ?? -68;
        LoRaState.lastSnr = p.snr ?? 9.5;
        return LoRaState.rxBuf.length;
      },
      available: () => Math.max(0, LoRaState.rxBuf.length - LoRaState.rxIdx),
      read: () => {
        if (LoRaState.rxIdx < LoRaState.rxBuf.length) {
          return LoRaState.rxBuf[LoRaState.rxIdx++];
        }
        return -1;
      },
      packetRssi: () => LoRaState.lastRssi,
      packetSnr: () => LoRaState.lastSnr,
    };
    g['LoRa'] = LoRa;

    // CAN (MCP_CAN)
    const CANState = { buf: [] as any[] };
    function MCP_CAN(this: any, cs: any) { this.cs = cs; }
    MCP_CAN.prototype.begin = function(speed: any) { return 0; };
    MCP_CAN.prototype.sendMsgBuf = function(id: any, ext: any, len: any, data: any) {
      const arr = new Uint8Array(len);
      for (let i = 0; i < len; i++) arr[i] = (data[i] ?? 0) & 0xff;
      return self.hooks?.canSend?.(id, !!ext, arr) ? 0 : 1;
    };
    MCP_CAN.prototype.readMsgBuf = function(idPtr: any, lenPtr: any, buf: any) {
      const p = self.hooks?.canRead?.();
      if (!p) return 0;
      if (idPtr && idPtr.set) idPtr.set(p.id);
      if (lenPtr && lenPtr.set) lenPtr.set(p.data.length);
      for (let i = 0; i < p.data.length && i < (buf?.length ?? 0); i++) buf[i] = p.data[i];
      return 1;
    };
    MCP_CAN.prototype.checkReceive = function() { return (self.hooks?.canAvailable?.() ?? 0) > 0 ? 3 : 0; };
    g['MCP_CAN'] = MCP_CAN;
    g['CAN'] = MCP_CAN;

    // autowp-mcp2515 library compat (MCP2515 + struct can_frame)
    function can_frame(this: any) {
      this.can_id = 0;
      this.can_dlc = 8;
      this.data = new Uint8Array(8);
    }
    g['can_frame'] = can_frame;
    g['struct can_frame'] = can_frame;
    function MCP2515(this: any, cs: any) { this.cs = resolvePin(cs); }
    MCP2515.prototype.reset = function() { return 0; };
    MCP2515.prototype.setBitrate = function(_bps?: any, _clk?: any) { return 0; };
    MCP2515.prototype.setNormalMode = function() { return 0; };
    MCP2515.prototype.setListenOnlyMode = function() { return 0; };
    MCP2515.prototype.sendMessage = function(frameArg: any) {
      const fr = frameArg && frameArg.__ptr ? frameArg.get() : frameArg;
      if (!fr) return 1;
      const rawId = Number(fr.can_id ?? 0);
      const ext = (rawId & 0x80000000) !== 0 || rawId > 0x7ff;
      const id = rawId & (ext ? 0x1fffffff : 0x7ff);
      const dlc = Math.max(0, Math.min(8, Number(fr.can_dlc ?? 8)));
      const arr = new Uint8Array(dlc);
      for (let i = 0; i < dlc; i++) arr[i] = (fr.data?.[i] ?? 0) & 0xff;
      return self.hooks?.canSend?.(id, ext, arr) ? 0 : 1;
    };
    MCP2515.prototype.readMessage = function(frameArg: any) {
      const p = self.hooks?.canRead?.();
      if (!p) return 5;
      const fr = frameArg && frameArg.__ptr ? frameArg.get() : frameArg;
      if (fr) {
        fr.can_id = p.id;
        fr.can_dlc = p.data.length;
        if (!fr.data) fr.data = new Uint8Array(8);
        for (let i = 0; i < p.data.length && i < 8; i++) fr.data[i] = p.data[i];
      }
      return 0;
    };
    g['MCP2515'] = MCP2515;
    g['CAN_500KBPS'] = 500; g['CAN_250KBPS'] = 250; g['CAN_1000KBPS'] = 1000;
    g['MCP_8MHZ'] = 8; g['MCP_16MHZ'] = 16; g['ERROR_OK'] = 0;

    // RS485
    const RS485 = {
      begin: (baud: any) => {},
      send: (data: any) => {
        const arr = new Uint8Array(Array.isArray(data) ? data : [data]);
        self.hooks?.rs485Send?.('D2', arr);
      },
      available: () => self.hooks?.rs485Available?.() ?? 0,
      read: () => self.hooks?.rs485Read?.() ?? -1,
    };
    g['RS485'] = RS485;

    // esp_now
    const esp_now = {
      init: () => 0,
      send: (mac: any, data: any, len: any) => {
        const arr = new Uint8Array(len);
        for (let i = 0; i < len; i++) arr[i] = (data[i] ?? 0) & 0xff;
        return self.hooks?.espNowSend?.(String(mac), arr) ? 0 : 1;
      },
      register_recv_cb: (cb: any) => {
        self.espNowRecvCb = cb;
      },
    };
    g['esp_now'] = esp_now;

    // WiFi (ESP32 / ESP8266 / Pico W)
    g['WL_CONNECTED'] = 3;
    g['WL_DISCONNECTED'] = 6;
    g['WIFI_STA'] = 1;
    g['WIFI_AP'] = 2;
    g['WIFI_AP_STA'] = 3;
    const wifiCtx = {
      connected: false,
      ssid: '',
      ip: '0.0.0.0',
      rssi: -90,
      mode: 1,
      scanned: [] as Array<{ ssid: string; rssi: number; channel: number }>,
    };
    const WiFi = {
      mode: (m: any) => { wifiCtx.mode = Number(m ?? 1); return true; },
      begin: (ssid: any, _pass?: any) => {
        const name = cstr(ssid) || 'SILICORE-LAB-2.4G';
        const res = self.hooks?.wifiConnect?.(name) ?? { connected: true, ip: '192.168.1.100', rssi: -46 };
        wifiCtx.connected = res.connected;
        wifiCtx.ssid = name;
        wifiCtx.ip = res.ip;
        wifiCtx.rssi = res.rssi;
        return 3;
      },
      softAP: (ssid: any, _pass?: any) => {
        wifiCtx.connected = true;
        wifiCtx.ssid = cstr(ssid) || 'SILICORE-AP';
        wifiCtx.ip = '192.168.4.1';
        wifiCtx.rssi = -30;
        self.hooks?.wifiConnect?.(wifiCtx.ssid);
        return true;
      },
      disconnect: () => { wifiCtx.connected = false; wifiCtx.ip = '0.0.0.0'; return true; },
      status: () => (wifiCtx.connected ? 3 : 6),
      localIP: () => wifiCtx.ip,
      macAddress: () => `AA:BB:CC:DD:EE:${self.partId.charCodeAt(0).toString(16).toUpperCase().padStart(2, '0')}`,
      scanNetworks: () => {
        wifiCtx.scanned = self.hooks?.wifiScan?.() ?? [
          { ssid: 'SILICORE-LAB-2.4G', rssi: -42, channel: 6 },
          { ssid: 'IOT-MESH-GATEWAY', rssi: -61, channel: 1 },
        ];
        return wifiCtx.scanned.length;
      },
      SSID: (idx?: any) => (idx === undefined ? wifiCtx.ssid : (wifiCtx.scanned[Number(idx)]?.ssid ?? '')),
      RSSI: (idx?: any) => (idx === undefined ? wifiCtx.rssi : (wifiCtx.scanned[Number(idx)]?.rssi ?? -90)),
      channel: (idx?: any) => (idx === undefined ? 6 : (wifiCtx.scanned[Number(idx)]?.channel ?? 6)),
    };
    g['WiFi'] = WiFi;

    // HTTPClient
    function HTTPClient(this: any) {
      this.url = '';
      this.lastBody = '';
      this.headers = {} as Record<string, string>;
    }
    HTTPClient.prototype.begin = function(url: any) { this.url = cstr(url); return true; };
    HTTPClient.prototype.addHeader = function(k: any, v: any) { this.headers[cstr(k)] = cstr(v); };
    HTTPClient.prototype.GET = function() {
      const res = self.hooks?.httpRequest?.('GET', this.url) ?? { status: 200, body: '{"ok":true}' };
      this.lastBody = res.body;
      return res.status;
    };
    HTTPClient.prototype.POST = function(payload: any) {
      const res = self.hooks?.httpRequest?.('POST', this.url, cstr(payload)) ?? { status: 200, body: '{"ok":true}' };
      this.lastBody = res.body;
      return res.status;
    };
    HTTPClient.prototype.getString = function() { return this.lastBody; };
    HTTPClient.prototype.end = function() {};
    g['HTTPClient'] = HTTPClient;

    // WebServer
    function WebServer(this: any, port?: any) {
      this.port = Number(port ?? 80);
      this.routes = new Map<string, any>();
      this.lastResponse = { code: 200, mime: 'text/plain', body: '' };
      this._uri = '/';
    }
    WebServer.prototype.on = function(path: any, handler: any) { this.routes.set(cstr(path), handler); };
    WebServer.prototype.begin = function() {};
    WebServer.prototype.handleClient = function() {};
    WebServer.prototype.send = function(code: any, mime: any, body: any) {
      this.lastResponse = { code: Number(code ?? 200), mime: cstr(mime), body: cstr(body) };
    };
    WebServer.prototype.uri = function() { return this._uri; };
    WebServer.prototype.arg = function() { return ''; };
    g['WebServer'] = WebServer;
    g['ESP8266WebServer'] = WebServer;

    // BluetoothSerial (ESP32 Classic SPP — supports both Slave & Master connect/setPin/connected)
    function BluetoothSerial(this: any) {
      this.name = 'SILICORE-BT';
      this.started = false;
      this.isMaster = false;
    }
    BluetoothSerial.prototype.begin = function(name?: any, isMaster?: any) {
      this.name = cstr(name) || 'SILICORE-BT';
      this.isMaster = Boolean(isMaster);
      this.started = true;
      self.hooks?.btBegin?.(this.name, this.isMaster);
      return true;
    };
    BluetoothSerial.prototype.end = function() {
      this.started = false;
      self.hooks?.btDisconnect?.();
    };
    BluetoothSerial.prototype.setPin = function(pin: any, _len?: any) {
      self.hooks?.btSetPin?.(cstr(pin));
      return true;
    };
    BluetoothSerial.prototype.connect = function(target?: any) {
      if (!this.started) return false;
      const targetStr = target !== undefined ? cstr(target) : undefined;
      return Boolean(self.hooks?.btConnect?.(targetStr));
    };
    BluetoothSerial.prototype.connected = function(_timeout?: any) {
      if (!this.started) return false;
      if (this.isMaster) return Boolean(self.hooks?.btConnected?.());
      return Boolean(self.hooks?.btConnected?.()) || this.started;
    };
    BluetoothSerial.prototype.disconnect = function() {
      self.hooks?.btDisconnect?.();
      return true;
    };
    BluetoothSerial.prototype.isReady = function() {
      return this.started;
    };
    BluetoothSerial.prototype.hasClient = function() {
      return this.isMaster ? Boolean(self.hooks?.btConnected?.()) : this.started;
    };
    BluetoothSerial.prototype.available = function() { return self.hooks?.btAvailable?.() ?? 0; };
    BluetoothSerial.prototype.read = function() { return self.hooks?.btRead?.() ?? -1; };
    BluetoothSerial.prototype.readString = function() {
      let s = '';
      while ((self.hooks?.btAvailable?.() ?? 0) > 0) {
        const b = self.hooks?.btRead?.() ?? -1;
        if (b < 0) break;
        s += String.fromCharCode(b & 0xff);
      }
      return s;
    };
    BluetoothSerial.prototype.readStringUntil = function(term: any) {
      const stopCode = typeof term === 'string' && term.length > 0 ? term.charCodeAt(0) : Number(term);
      let s = '';
      while ((self.hooks?.btAvailable?.() ?? 0) > 0) {
        const b = self.hooks?.btRead?.() ?? -1;
        if (b < 0 || b === stopCode) break;
        s += String.fromCharCode(b & 0xff);
      }
      return s;
    };
    BluetoothSerial.prototype.print = function(v: any, fmt?: any, isFloat = false, isChar = false) {
      self.hooks?.btSend?.(formatSerialVal(v, fmt, isFloat, isChar));
    };
    BluetoothSerial.prototype.println = function(v?: any, fmt?: any, isFloat = false, isChar = false) {
      const text = v === undefined ? '\n' : formatSerialVal(v, fmt, isFloat, isChar) + '\n';
      self.hooks?.btSend?.(text);
    };
    BluetoothSerial.prototype.write = function(b: any) {
      self.hooks?.btSend?.(typeof b === 'number' ? String.fromCharCode(b & 0xff) : cstr(b));
      return 1;
    };
    g['BluetoothSerial'] = BluetoothSerial;

    // BLEDevice / BLEServer / BLEService / BLECharacteristic
    let bleDeviceName = 'SILICORE-BLE';
    const makeBleChar = (uuid: string) => {
      const ch: any = {
        uuid,
        value: '',
        setValue: (v: any) => { ch.value = cstr(v); },
        getValue: () => ch.value,
        notify: () => { self.hooks?.bleNotify?.(bleDeviceName, ch.uuid, ch.value); },
      };
      return ch;
    };
    const BLECharacteristic = {
      PROPERTY_READ: 0x02,
      PROPERTY_WRITE: 0x08,
      PROPERTY_NOTIFY: 0x10,
      PROPERTY_INDICATE: 0x20,
    };
    g['BLECharacteristic'] = BLECharacteristic;
    const BLEDevice = {
      init: (name: any) => { bleDeviceName = cstr(name) || 'SILICORE-BLE'; },
      createServer: () => ({
        createService: (svcUuid: any) => ({
          uuid: cstr(svcUuid),
          createCharacteristic: (charUuid: any, _props?: any) => makeBleChar(cstr(charUuid)),
          start: () => {},
        }),
        getAdvertising: () => ({ start: () => {} }),
      }),
      startAdvertising: () => {
        self.hooks?.bleNotify?.(bleDeviceName, 'ADV', `Advertising:${bleDeviceName}`);
      },
    };
    g['BLEDevice'] = BLEDevice;

    // MQTT (PubSubClient)
    function PubSubClient(this: any, client: any) { this.client = client; this.cb = null; }
    PubSubClient.prototype.setServer = function(h: any, p: any) {};
    PubSubClient.prototype.setCallback = function(cb: any) { this.cb = cb; };
    PubSubClient.prototype.connect = function(id: any) { return true; };
    PubSubClient.prototype.publish = function(topic: any, payload: any) { self.hooks?.mqttPublish?.(String(topic), String(payload)); return true; };
    PubSubClient.prototype.subscribe = function(topic: any) { return true; };
    PubSubClient.prototype.loop = function() {
      const m = self.hooks?.mqttPoll?.();
      if (m && this.cb) this.cb(m.topic, new TextEncoder().encode(m.payload));
    };
    PubSubClient.prototype.connected = function() { return true; };
    g['PubSubClient'] = PubSubClient;

    // Stepper
    function Stepper(this: any, steps: any, p1: any, p2: any, p3?: any, p4?: any) {
      this.steps = steps;
      this.pins = [p1, p2, p3, p4].filter((p) => p !== undefined && p !== null).map((p) => resolvePin(p));
      this.pos = 0;
    }
    Stepper.prototype.setSpeed = function(rpm: any) { this.rpm = Number(rpm ?? 60); };
    Stepper.prototype.step = function(n: any) {
      const steps = Math.trunc(Number(n ?? 0));
      this.pos += steps;
      self.hooks?.stepperStep?.(this.pins[0] ?? 'D8', steps);
    };
    g['Stepper'] = Stepper;

    // HX711
    function HX711(this: any, dout: any, sck: any) { this.dout = resolvePin(dout); this.sck = resolvePin(sck); }
    HX711.prototype.begin = function() {};
    HX711.prototype.read = function() { return self.hooks?.hx711Read(this.dout, this.sck, 128) ?? 0; };
    HX711.prototype.tare = function() {};
    HX711.prototype.set_scale = function() {};
    g['HX711'] = HX711;

    // TM1637
    function TM1637Display(this: any, clk: any, dio: any) { this.clk = resolvePin(clk); this.dio = resolvePin(dio); }
    TM1637Display.prototype.setBrightness = function() {};
    TM1637Display.prototype.showNumberDec = function(num: any, leadingZero?: any, _length?: any, _pos?: any) {
      void leadingZero;
      self.hooks?.tm1637Show?.(this.clk, this.dio, Number(num ?? 0), false);
    };
    TM1637Display.prototype.showNumberDecEx = function(num: any, dots?: any) {
      self.hooks?.tm1637Show?.(this.clk, this.dio, Number(num ?? 0), Boolean(dots));
    };
    TM1637Display.prototype.clear = function() {
      self.hooks?.tm1637Show?.(this.clk, this.dio, 0, false);
    };
    g['TM1637Display'] = TM1637Display;

    // MPU6050
    function MPU6050(this: any) { this.addr = 0x68; }
    MPU6050.prototype.initialize = function() {};
    MPU6050.prototype.getMotion6 = function(axPtr: any, ayPtr: any, azPtr: any, gxPtr: any, gyPtr: any, gzPtr: any) {
      const addr = this.addr;
      const h = self.hooks; if (!h) return;
      h.i2cBeginTransmission(addr);
      h.i2cWriteByte(addr, 0x3b);
      h.i2cEndTransmission(addr);
      const data = h.i2cRequestFrom(addr, 14);
      const rd = (i: number) => ((data[i] ?? 0) << 8) | (data[i+1] ?? 0);
      const toSigned = (v: number) => (v & 0x8000) ? v - 0x10000 : v;
      const ax = toSigned(rd(0)); const ay = toSigned(rd(2)); const az = toSigned(rd(4));
      const gx = toSigned(rd(8)); const gy = toSigned(rd(10)); const gz = toSigned(rd(12));
      if (axPtr && axPtr.set) axPtr.set(ax);
      if (ayPtr && ayPtr.set) ayPtr.set(ay);
      if (azPtr && azPtr.set) azPtr.set(az);
      if (gxPtr && gxPtr.set) gxPtr.set(gx);
      if (gyPtr && gyPtr.set) gyPtr.set(gy);
      if (gzPtr && gzPtr.set) gzPtr.set(gz);
    };
    MPU6050.prototype.getTemperature = function() {
      const h = self.hooks; if (!h) return 0;
      h.i2cBeginTransmission(this.addr);
      h.i2cWriteByte(this.addr, 0x41);
      h.i2cEndTransmission(this.addr);
      const data = h.i2cRequestFrom(this.addr, 2);
      const raw = ((data[0] ?? 0) << 8) | (data[1] ?? 0);
      return (raw & 0x8000) ? raw - 0x10000 : raw;
    };
    g['MPU6050'] = MPU6050;

    // Adafruit_BME280
    function bmeTempFromAdc(adc: number) {
      const var1 = ((((adc >> 3) - (28000 << 1)) * 26500) >> 11);
      const var2 = (((((adc >> 4) - 28000) * ((adc >> 4) - 28000)) >> 12) * 50) >> 14;
      const tFine = var1 + var2;
      return ((tFine * 5 + 128) >> 8) / 100;
    }
    function Adafruit_BME280(this: any) { this.addr = 0x76; }
    Adafruit_BME280.prototype.begin = function(addr?: any) { if (addr !== undefined) this.addr = addr & 0x7f; return true; };
    Adafruit_BME280.prototype._readBytes = function() {
      const h = self.hooks; if (!h) return new Array(8).fill(0);
      h.i2cBeginTransmission(this.addr);
      h.i2cWriteByte(this.addr, 0xf7);
      h.i2cEndTransmission(this.addr);
      return h.i2cRequestFrom(this.addr, 8);
    };
    Adafruit_BME280.prototype.readTemperature = function() {
      const data = this._readBytes();
      const adcT = ((data[3] ?? 0) << 12) | ((data[4] ?? 0) << 4) | ((data[5] ?? 0) >> 4);
      return bmeTempFromAdc(adcT);
    };
    Adafruit_BME280.prototype.readPressure = function() {
      const data = this._readBytes();
      const adcP = ((data[0] ?? 0) << 12) | ((data[1] ?? 0) << 4) | ((data[2] ?? 0) >> 4);
      return 30000 + (adcP / 1048575) * 80000;
    };
    Adafruit_BME280.prototype.readHumidity = function() {
      const data = this._readBytes();
      const adcH = ((data[6] ?? 0) << 8) | (data[7] ?? 0);
      return (adcH / 65535) * 100;
    };
    Adafruit_BME280.prototype.readAltitude = function(seaLevelHpa?: any) {
      const p0 = Number(seaLevelHpa ?? 1013.25) || 1013.25;
      const pHpa = this.readPressure() / 100;
      return 44330 * (1 - Math.pow(Math.max(0.01, pHpa / p0), 0.1903));
    };
    g['Adafruit_BME280'] = Adafruit_BME280;
    g['Adafruit_BMP280'] = Adafruit_BME280;
    function MFRC522(this: any, ss?: any, rst?: any) {
      this.ssPin = resolvePin(ss ?? 10);
      this.rstPin = resolvePin(rst ?? 9);
      this.uid = { size: 4, uidByte: [0xde, 0xad, 0xbe, 0xef] };
      this._halted = false;
    }
    MFRC522.prototype.PCD_Init = function() { this._halted = false; };
    MFRC522.prototype.PICC_IsNewCardPresent = function() {
      const r = self.hooks?.rfidRead?.();
      if (!r || !r.present) {
        this._halted = false;
        return false;
      }
      if (this._halted) return false;
      return true;
    };
    MFRC522.prototype.PICC_ReadCardSerial = function() {
      const r = self.hooks?.rfidRead?.();
      if (!r || !r.present) return false;
      this.uid = { size: r.uid.length, uidByte: [...r.uid] };
      return true;
    };
    MFRC522.prototype.PICC_HaltA = function() { this._halted = true; };
    MFRC522.prototype.PCD_StopCrypto1 = function() {};
    g['MFRC522'] = MFRC522;
    g['FILE_READ'] = 0;
    g['FILE_WRITE'] = 1;
    g['FILE_APPEND'] = 2;
    function File(this: any, name: any, mode: any) {
      this.name = String(name ?? '/log.txt');
      this.mode = mode;
      this._readBuf = (mode === 0 ? (self.hooks?.sdRead?.(this.name) ?? '') : '');
      this._pos = 0;
      this._dirty = false;
      if (mode === 1) self.hooks?.sdWrite?.(this.name, '', false);
    }
    File.prototype.print = function(v: any, fmt?: any, isFloat = false, isChar = false) {
      self.hooks?.sdWrite?.(this.name, formatSerialVal(v, fmt, isFloat, isChar), true);
      this._dirty = true;
    };
    File.prototype.println = function(v?: any, fmt?: any, isFloat = false, isChar = false) {
      self.hooks?.sdWrite?.(this.name, (v === undefined ? '' : formatSerialVal(v, fmt, isFloat, isChar)) + '\n', true);
      this._dirty = true;
    };
    File.prototype.printf = function(fmt: any, ...args: any[]) {
      self.hooks?.sdWrite?.(this.name, formatPrintf(cstr(fmt), args), true);
      this._dirty = true;
    };
    File.prototype.write = function(v: any) {
      const s = typeof v === 'number' ? String.fromCharCode(v) : String(v);
      self.hooks?.sdWrite?.(this.name, s, true);
      this._dirty = true;
    };
    File.prototype.available = function() { return Math.max(0, this._readBuf.length - this._pos); };
    File.prototype.read = function() {
      if (this._pos >= this._readBuf.length) return -1;
      return this._readBuf.charCodeAt(this._pos++);
    };
    File.prototype.readString = function() {
      const s = this._readBuf.slice(this._pos);
      this._pos = this._readBuf.length;
      return s;
    };
    File.prototype.close = function() {};
    const SD = {
      begin: (_cs?: any) => true,
      exists: (name: any) => self.hooks?.sdRead?.(String(name)) !== null,
      open: (name: any, mode?: any) => new (File as any)(name, mode ?? 0),
    };
    g['File'] = File;
    g['SD'] = SD;
    function TinyGPSPlus(this: any) {
      const getGps = () => self.hooks?.gpsRead?.() ?? { fix: false, lat: 0, lng: 0, alt: 0, speedKmh: 0, sats: 0 };
      this.location = {
        isValid: () => getGps().fix,
        lat: () => getGps().lat,
        lng: () => getGps().lng,
      };
      this.altitude = { isValid: () => getGps().fix, meters: () => getGps().alt };
      this.satellites = { isValid: () => getGps().fix, value: () => getGps().sats };
      this.speed = { isValid: () => getGps().fix, kmph: () => getGps().speedKmh };
    }
    TinyGPSPlus.prototype.encode = function(_c: any) { return true; };
    g['TinyGPSPlus'] = TinyGPSPlus;
    function OneWire(this: any, pin: any) { this.pin = resolvePin(pin); }
    g['OneWire'] = OneWire;
    function DallasTemperature(this: any, ow: any) { this.ow = ow; }
    DallasTemperature.prototype.begin = function() {};
    DallasTemperature.prototype.requestTemperatures = function() {};
    DallasTemperature.prototype.getTempCByIndex = function() {
      return self.hooks?.ds18b20Read?.(this.ow?.pin ?? 'D2') ?? 25;
    };
    g['DallasTemperature'] = DallasTemperature;

    // RTClib DateTime & RTC_DS3231 over real I2C (0x68 BCD registers)
    const fromBcd = (b: number) => ((b >> 4) & 0x0f) * 10 + (b & 0x0f);
    const toBcd = (n: number) => (((Math.floor(n / 10) % 10) << 4) | (n % 10)) & 0xff;
    function DateTime(
      this: any,
      year = 2026,
      month = 1,
      day = 1,
      hour = 0,
      minute = 0,
      second = 0,
    ) {
      this._y = Number(year);
      this._m = Number(month);
      this._d = Number(day);
      this._hh = Number(hour);
      this._mm = Number(minute);
      this._ss = Number(second);
    }
    DateTime.prototype.year = function() { return this._y; };
    DateTime.prototype.month = function() { return this._m; };
    DateTime.prototype.day = function() { return this._d; };
    DateTime.prototype.hour = function() { return this._hh; };
    DateTime.prototype.minute = function() { return this._mm; };
    DateTime.prototype.second = function() { return this._ss; };
    DateTime.prototype.unixtime = function() {
      return Math.floor(Date.UTC(this._y, this._m - 1, this._d, this._hh, this._mm, this._ss) / 1000);
    };
    g['DateTime'] = DateTime;

    function RTC_DS3231(this: any) { this.addr = 0x68; }
    RTC_DS3231.prototype.begin = function() {
      if (self.specs.defaultI2c) {
        self.pinModes.set(self.specs.defaultI2c.sda, 'INPUT_PULLUP');
        self.pinModes.set(self.specs.defaultI2c.scl, 'INPUT_PULLUP');
      }
      return true;
    };
    RTC_DS3231.prototype.lostPower = function() { return false; };
    RTC_DS3231.prototype.adjust = function(dt: any) {
      const h = self.hooks; if (!h || !dt) return;
      const y = typeof dt.year === 'function' ? dt.year() : 2026;
      const mo = typeof dt.month === 'function' ? dt.month() : 1;
      const d = typeof dt.day === 'function' ? dt.day() : 1;
      const hr = typeof dt.hour === 'function' ? dt.hour() : 0;
      const mi = typeof dt.minute === 'function' ? dt.minute() : 0;
      const s = typeof dt.second === 'function' ? dt.second() : 0;
      h.i2cBeginTransmission(this.addr);
      for (const byte of [0x00, toBcd(s), toBcd(mi), toBcd(hr), 1, toBcd(d), toBcd(mo), toBcd(y % 100)]) {
        h.i2cWriteByte(this.addr, byte);
      }
      h.i2cEndTransmission(this.addr);
    };
    RTC_DS3231.prototype.now = function() {
      const h = self.hooks;
      if (!h) return new (DateTime as any)(2026, 1, 1, 12, 0, 0);
      h.i2cBeginTransmission(this.addr);
      h.i2cWriteByte(this.addr, 0x00);
      h.i2cEndTransmission(this.addr);
      const data = h.i2cRequestFrom(this.addr, 7);
      if (!data || data.length < 7) return new (DateTime as any)(2026, 1, 1, 12, 0, 0);
      return new (DateTime as any)(
        2000 + fromBcd(data[6] ?? 26),
        fromBcd((data[5] ?? 1) & 0x1f),
        fromBcd((data[4] ?? 1) & 0x3f),
        fromBcd((data[2] ?? 0) & 0x3f),
        fromBcd((data[1] ?? 0) & 0x7f),
        fromBcd((data[0] ?? 0) & 0x7f),
      );
    };
    RTC_DS3231.prototype.getTemperature = function() {
      const h = self.hooks; if (!h) return 25;
      h.i2cBeginTransmission(this.addr);
      h.i2cWriteByte(this.addr, 0x11);
      h.i2cEndTransmission(this.addr);
      const data = h.i2cRequestFrom(this.addr, 2);
      if (!data || data.length < 2) return 25;
      let raw = ((data[0] ?? 0) << 8) | (data[1] ?? 0);
      if (raw & 0x8000) raw -= 0x10000;
      return (raw >> 6) * 0.25;
    };
    g['RTC_DS3231'] = RTC_DS3231;

    // Adafruit SSD1306
    function Adafruit_SSD1306(this: any, w: any, h: any, bus: any, reset: any) {
      this.w = w || 128; this.h = h || 64; this.bus = bus; this.reset = reset;
      this.buffer = new Uint8Array(this.w * this.h / 8);
      this.textSize = 1; this.textColor = 1; this.cursorX = 0; this.cursorY = 0;
      this.addr = 0x3C;
    }
    Adafruit_SSD1306.prototype.begin = function(mode?: any, addr?: any) {
      if (addr !== undefined) this.addr = addr & 0x7f;
      if (self.specs.defaultI2c) {
        self.pinModes.set(self.specs.defaultI2c.sda, 'INPUT_PULLUP');
        self.pinModes.set(self.specs.defaultI2c.scl, 'INPUT_PULLUP');
      }
      return true;
    };
    Adafruit_SSD1306.prototype.clearDisplay = function() { this.buffer.fill(0); };
    Adafruit_SSD1306.prototype.display = function() {
      const h = self.hooks; if (!h) return;
      const addr = this.addr;
      h.i2cBeginTransmission(addr);
      h.i2cWriteByte(addr, 0x00);
      for (const b of [0x20, 0x00, 0x21, 0, this.w - 1, 0x22, 0, (this.h >> 3) - 1, 0xaf]) {
        h.i2cWriteByte(addr, b);
      }
      h.i2cEndTransmission(addr);
      let offset = 0;
      const chunk = 16;
      while (offset < this.buffer.length) {
        h.i2cBeginTransmission(addr);
        h.i2cWriteByte(addr, 0x40);
        for (let j = 0; j < chunk && offset + j < this.buffer.length; j++) h.i2cWriteByte(addr, this.buffer[offset + j]);
        h.i2cEndTransmission(addr);
        offset += chunk;
      }
    };
    Adafruit_SSD1306.prototype.drawPixel = function(x: any, y: any, color?: any) {
      x = x | 0; y = y | 0;
      if (x < 0 || y < 0 || x >= this.w || y >= this.h) return;
      const idx = (y >> 3) * this.w + x;
      const bit = 1 << (y & 7);
      if (color) this.buffer[idx] |= bit; else this.buffer[idx] &= ~bit;
    };
    Adafruit_SSD1306.prototype.setTextSize = function(s: any) { this.textSize = s || 1; };
    Adafruit_SSD1306.prototype.setTextColor = function(c: any) { this.textColor = c; };
    Adafruit_SSD1306.prototype.setCursor = function(x: any, y: any) { this.cursorX = x | 0; this.cursorY = y | 0; };
    const ssdSink = (disp: any) => (x: number, y: number, on: boolean) => {
      if (x < 0 || y < 0 || x >= disp.w || y >= disp.h) return;
      const idx = (y >> 3) * disp.w + x;
      const bit = 1 << (y & 7);
      if (on) { if (disp.textColor) disp.buffer[idx] |= bit; }
      else { if (!disp.textColor) disp.buffer[idx] &= ~bit; }
    };
    Adafruit_SSD1306.prototype.print = function(v: any, digits?: any, isFloat = false, isChar = false) {
      const s = formatSerialVal(v, digits, isFloat, isChar);
      const lines = s.split('\n');
      for (let li = 0; li < lines.length; li++) {
        if (li > 0) { this.cursorX = 0; this.cursorY += 8 * this.textSize; }
        const adv = drawText5x7(lines[li], this.cursorX, this.cursorY, ssdSink(this), this.textSize);
        this.cursorX += adv;
      }
    };
    Adafruit_SSD1306.prototype.println = function(v?: any, digits?: any, isFloat = false, isChar = false) {
      if (v !== undefined) this.print(v, digits, isFloat, isChar);
      this.cursorX = 0;
      this.cursorY += 8 * this.textSize;
    };
    Adafruit_SSD1306.prototype.drawLine = function(x0: any, y0: any, x1: any, y1: any, color: any = 1) {
      let ix0 = x0 | 0; let iy0 = y0 | 0; const ix1 = x1 | 0; const iy1 = y1 | 0;
      const dx = Math.abs(ix1 - ix0); const sx = ix0 < ix1 ? 1 : -1;
      const dy = -Math.abs(iy1 - iy0); const sy = iy0 < iy1 ? 1 : -1;
      let err = dx + dy;
      for (;;) {
        this.drawPixel(ix0, iy0, color);
        if (ix0 === ix1 && iy0 === iy1) break;
        const e2 = 2 * err;
        if (e2 >= dy) { err += dy; ix0 += sx; }
        if (e2 <= dx) { err += dx; iy0 += sy; }
      }
    };
    Adafruit_SSD1306.prototype.drawRect = function(x: any, y: any, rw: any, rh: any, color: any = 1) {
      const ix = x | 0; const iy = y | 0; const iw = rw | 0; const ih = rh | 0;
      if (iw <= 0 || ih <= 0) return;
      this.drawLine(ix, iy, ix + iw - 1, iy, color);
      this.drawLine(ix, iy + ih - 1, ix + iw - 1, iy + ih - 1, color);
      this.drawLine(ix, iy, ix, iy + ih - 1, color);
      this.drawLine(ix + iw - 1, iy, ix + iw - 1, iy + ih - 1, color);
    };
    Adafruit_SSD1306.prototype.fillRect = function(x: any, y: any, rw: any, rh: any, color: any = 1) {
      const ix = x | 0; const iy = y | 0; const iw = rw | 0; const ih = rh | 0;
      for (let yy = iy; yy < iy + ih; yy++) {
        for (let xx = ix; xx < ix + iw; xx++) this.drawPixel(xx, yy, color);
      }
    };
    Adafruit_SSD1306.prototype.drawCircle = function(cx: any, cy: any, r: any, color: any = 1) {
      const x0 = cx | 0; const y0 = cy | 0; const ir = r | 0;
      if (ir < 0) return;
      let f = 1 - ir; let ddFx = 1; let ddFy = -2 * ir; let x = 0; let y = ir;
      this.drawPixel(x0, y0 + ir, color); this.drawPixel(x0, y0 - ir, color);
      this.drawPixel(x0 + ir, y0, color); this.drawPixel(x0 - ir, y0, color);
      while (x < y) {
        if (f >= 0) { y--; ddFy += 2; f += ddFy; }
        x++; ddFx += 2; f += ddFx;
        this.drawPixel(x0 + x, y0 + y, color); this.drawPixel(x0 - x, y0 + y, color);
        this.drawPixel(x0 + x, y0 - y, color); this.drawPixel(x0 - x, y0 - y, color);
        this.drawPixel(x0 + y, y0 + x, color); this.drawPixel(x0 - y, y0 + x, color);
        this.drawPixel(x0 + y, y0 - x, color); this.drawPixel(x0 - y, y0 - x, color);
      }
    };
    Adafruit_SSD1306.prototype.fillCircle = function(cx: any, cy: any, r: any, color: any = 1) {
      const x0 = cx | 0; const y0 = cy | 0; const ir = r | 0;
      for (let yy = -ir; yy <= ir; yy++) {
        for (let xx = -ir; xx <= ir; xx++) {
          if (xx * xx + yy * yy <= ir * ir) this.drawPixel(x0 + xx, y0 + yy, color);
        }
      }
    };
    g['Adafruit_SSD1306'] = Adafruit_SSD1306;
    g['Adafruit_ILI9341'] = Adafruit_SSD1306;
    g['TFT_eSPI'] = Adafruit_SSD1306;

    // LiquidCrystal alias already

    // map constants for SSD1306
    g['SSD1306_SWITCHCAPVCC'] = 0x02;
    g['SSD1306_WHITE'] = 1; g['SSD1306_BLACK'] = 0;
    g['WHITE'] = 1; g['BLACK'] = 0;

    // HardwareSerial (only UART0 updates primary USB Serial baud telemetry)
    g['HardwareSerial'] = (port?: any) => makeSerial(Number(port) === 0);
    // makeKeymap
    g['makeKeymap'] = (keys: any) => keys;
    // Keypad
    function Keypad(this: any, keymap: any, rowPins: any, colPins: any, rows: any, cols: any) {
      this.keymap = keymap; this.rowPins = rowPins; this.colPins = colPins; this.rows = rows; this.cols = cols;
    }
    Keypad.prototype.getKey = function() {
      const ch = self.hooks?.keypadRead?.() ?? '';
      return ch ? ch.charCodeAt(0) : 0;
    };
    Keypad.prototype.getKeys = function() { return []; };
    g['Keypad'] = Keypad;
    // ModbusMaster RTU over RS-485
    function modbusCrc16(buf: number[]): number {
      let crc = 0xffff;
      for (const b of buf) {
        crc ^= b & 0xff;
        for (let i = 0; i < 8; i++) {
          crc = (crc & 1) ? ((crc >> 1) ^ 0xa001) : (crc >> 1);
        }
      }
      return crc & 0xffff;
    }
    function ModbusMaster(this: any, id?: any) {
      this.id = Number(id ?? 1);
      this.buf = [0, 0, 0, 0];
      this.ku8MBSuccess = 0;
    }
    ModbusMaster.prototype.begin = function(id: any, _serial?: any) {
      if (id !== undefined) this.id = Number(id);
    };
    ModbusMaster.prototype.preTransmission = function(cb: any) { this._preTx = cb; };
    ModbusMaster.prototype.postTransmission = function(cb: any) { this._postTx = cb; };
    ModbusMaster.prototype.readHoldingRegisters = function(reg: any, count: any) {
      const r = Number(reg ?? 0);
      const c = Number(count ?? 1);
      // Parse any pending RS-485 RTU response bytes from slave into response buffer
      const rxBytes: number[] = [];
      while ((self.hooks?.rs485Available?.() ?? 0) > 0) {
        const b = self.hooks?.rs485Read?.() ?? -1;
        if (b < 0) break;
        rxBytes.push(b & 0xff);
      }
      if (rxBytes.length >= 5 && rxBytes[1] === 0x03) {
        const byteCount = rxBytes[2];
        const regs = Math.floor(byteCount / 2);
        for (let i = 0; i < regs && 3 + i * 2 + 1 < rxBytes.length; i++) {
          this.buf[i] = ((rxBytes[3 + i * 2] << 8) | rxBytes[4 + i * 2]) & 0xffff;
        }
      }
      const pdu = [this.id & 0xff, 0x03, (r >> 8) & 0xff, r & 0xff, (c >> 8) & 0xff, c & 0xff];
      const crc = modbusCrc16(pdu);
      const frame = new Uint8Array([...pdu, crc & 0xff, (crc >> 8) & 0xff]);
      self.hooks?.rs485Send?.('D2', frame);
      return 0;
    };
    ModbusMaster.prototype.sendHoldingResponse = function(...regVals: any[]) {
      const vals = regVals.map((v) => Number(v ?? 0) & 0xffff);
      const pdu: number[] = [this.id & 0xff, 0x03, vals.length * 2];
      for (const v of vals) {
        pdu.push((v >> 8) & 0xff, v & 0xff);
      }
      const crc = modbusCrc16(pdu);
      const frame = new Uint8Array([...pdu, crc & 0xff, (crc >> 8) & 0xff]);
      self.hooks?.rs485Send?.('D2', frame);
      return 0;
    };
    ModbusMaster.prototype.writeSingleRegister = function(reg: any, val: any) {
      const r = Number(reg ?? 0);
      const v = Number(val ?? 0);
      const pdu = [this.id & 0xff, 0x06, (r >> 8) & 0xff, r & 0xff, (v >> 8) & 0xff, v & 0xff];
      const crc = modbusCrc16(pdu);
      const frame = new Uint8Array([...pdu, crc & 0xff, (crc >> 8) & 0xff]);
      self.hooks?.rs485Send?.('D2', frame);
      return 0;
    };
    ModbusMaster.prototype.getResponseBuffer = function(idx: any) { return this.buf[idx] ?? 0; };
    g['ModbusMaster'] = ModbusMaster;
    // IN A219
    function Adafruit_INA219(this: any, addr?: any) { this.addr = addr ?? 0x40; }
    Adafruit_INA219.prototype.begin = function() { return true; };
    Adafruit_INA219.prototype.getBusVoltage_V = function() {
      const h = self.hooks; if (!h) return 5;
      h.i2cBeginTransmission(this.addr); h.i2cWriteByte(this.addr, 0x02); h.i2cEndTransmission(this.addr);
      const data = h.i2cRequestFrom(this.addr, 2);
      const raw = ((data[0] ?? 0) << 8) | (data[1] ?? 0);
      return (raw >> 3) * 0.004;
    };
    Adafruit_INA219.prototype.getCurrent_mA = function() {
      const h = self.hooks; if (!h) return 100;
      h.i2cBeginTransmission(this.addr); h.i2cWriteByte(this.addr, 0x04); h.i2cEndTransmission(this.addr);
      const data = h.i2cRequestFrom(this.addr, 2);
      const raw = ((data[0] ?? 0) << 8) | (data[1] ?? 0);
      return (raw & 0x8000) ? raw - 0x10000 : raw;
    };
    g['Adafruit_INA219'] = Adafruit_INA219;
    // STM32 pin constants
    for (let i = 0; i <= 15; i++) { g['PA' + i] = 'PA' + i; g['PB' + i] = 'PB' + i; }
    g['PC13'] = 'PC13'; g['PC14'] = 'PC14'; g['PC15'] = 'PC15';
  }

  /* ---------------- resolvePin ---------------- */
  resolvePin(raw: any): string {
    const text = String(raw).trim();
    const upper = text.toUpperCase();
    const alias = (this.specs?.pinAliases?.[text] ?? this.specs?.pinAliases?.[upper]) as any;
    if (alias && String(alias).toUpperCase() !== upper) {
      const r = this.resolvePin(alias);
      if (r) return r;
    }
    if (/^\d+$/.test(upper)) return `D${parseInt(upper, 10)}`;
    const m = upper.match(/^A(\d+)$/);
    if (m) return `A${m[1]}`;
    const m2 = upper.match(/^D(\d+)$/);
    if (m2) return `D${m2[1]}`;
    return upper;
  }

  flushSerial(): void {
    if (!this.serialTxBuffer) return;
    const text = this.serialTxBuffer;
    this.serialTxBuffer = '';
    this.hooks?.onSerialTx(text, this.hwUartActive);
  }

  /* ---------------- step ---------------- */
  stepTimeNs(dtNs: number, externalPinVoltages: Map<string, number>, hooks: McuBusHooks): void {
    this.hooks = hooks;
    // normalize external voltages
    const norm = new Map<string, number>();
    for (const [k, v] of externalPinVoltages) {
      const p = this.resolvePin(k);
      norm.set(p, v);
    }
    this.externalVoltages = norm;

    // Sync live external voltages into AVR input registers (PINB/PIND/PINC) before stepping code
    const syncAvrInputs = () => {
      const env = this.globalEnv;
      if (!env) return;
      const thresh = this.specs.ioVoltage * 0.45;
      const isTiny = /attiny85/i.test(this.specs.familyLabel);
      const readBit = (pinName: string): number => {
        const p = this.resolvePin(pinName);
        const v = norm.get(p);
        if (v !== undefined) return v > thresh ? 1 : 0;
        return this.pinValues.get(p) ? 1 : 0;
      };
      let pinb = 0;
      for (let b = 0; b < 6; b++) {
        if (readBit(isTiny ? `PB${b}` : `D${8 + b}`)) pinb |= 1 << b;
      }
      let pind = 0;
      for (let b = 0; b < 8; b++) {
        if (readBit(`D${b}`)) pind |= 1 << b;
      }
      let pinc = 0;
      for (let b = 0; b < 6; b++) {
        if (readBit(`A${b}`)) pinc |= 1 << b;
      }
      env['PINB'] = pinb;
      env['PIND'] = pind;
      env['PINC'] = pinc;
    };
    syncAvrInputs();

    const syncAvrOutputs = () => {
      if (!this.globalEnv) return;
      const isTiny = /attiny85/i.test(this.specs.familyLabel);
      const applyPort = (
        ddrNow: number,
        ddrPrev: number,
        portNow: number,
        portPrev: number,
        pins: string[],
      ) => {
        if (ddrNow === ddrPrev && portNow === portPrev) return;
        for (let b = 0; b < pins.length; b++) {
          const bit = 1 << b;
          const p = this.resolvePin(pins[b]!);
          if ((ddrNow & bit) !== (ddrPrev & bit) || (portNow & bit) !== (portPrev & bit)) {
            this.pwmDuty.delete(p);
            if (ddrNow & bit) {
              this.pinModes.set(p, 'OUTPUT');
              this.pinValues.set(p, (portNow & bit) ? 1 : 0);
            } else {
              this.pinModes.set(p, (portNow & bit) ? 'INPUT_PULLUP' : 'INPUT');
            }
          }
        }
      };
      const curDdrB = Number(this.globalEnv['DDRB'] ?? 0);
      const curPortB = Number(this.globalEnv['PORTB'] ?? 0);
      const curDdrD = Number(this.globalEnv['DDRD'] ?? 0);
      const curPortD = Number(this.globalEnv['PORTD'] ?? 0);
      const curDdrC = Number(this.globalEnv['DDRC'] ?? 0);
      const curPortC = Number(this.globalEnv['PORTC'] ?? 0);
      applyPort(curDdrB, this.avrShadow.DDRB, curPortB, this.avrShadow.PORTB, isTiny ? ['PB0', 'PB1', 'PB2', 'PB3', 'PB4', 'PB5'] : ['D8', 'D9', 'D10', 'D11', 'D12', 'D13']);
      applyPort(curDdrD, this.avrShadow.DDRD, curPortD, this.avrShadow.PORTD, ['D0', 'D1', 'D2', 'D3', 'D4', 'D5', 'D6', 'D7']);
      applyPort(curDdrC, this.avrShadow.DDRC, curPortC, this.avrShadow.PORTC, ['A0', 'A1', 'A2', 'A3', 'A4', 'A5']);
      this.avrShadow.DDRB = curDdrB; this.avrShadow.PORTB = curPortB;
      this.avrShadow.DDRD = curDdrD; this.avrShadow.PORTD = curPortD;
      this.avrShadow.DDRC = curDdrC; this.avrShadow.PORTC = curPortC;
    };

    // interrupt edge detection
    for (const it of this.interrupts) {
      const v = norm.get(it.pin);
      const level = (v !== undefined ? v : 0) > this.specs.ioVoltage * 0.45;
      let trigger = false;
      if (it.mode === 'RISING' && !it.lastLevel && level) trigger = true;
      else if (it.mode === 'FALLING' && it.lastLevel && !level) trigger = true;
      else if (it.mode === 'CHANGE' && it.lastLevel !== level) trigger = true;
      else if (it.mode === 'LOW' && !level) trigger = true;
      it.lastLevel = level;
      if (trigger) this.pendingIsr.push(it);
    }

    const dt = Math.max(0, Math.min(dtNs, 500_000_000));
    this.simTimeNs += dt;

    // Auto-stop timed tone(pin, freq, durationMs) calls
    if (this.toneOffAtNs.size > 0) {
      for (const [pin, offAt] of Array.from(this.toneOffAtNs.entries())) {
        if (this.simTimeNs >= offAt) {
          this.toneOffAtNs.delete(pin);
          this.pwmDuty.set(pin, 0);
          this.pinValues.set(pin, 0);
          this.hooks?.toneChange(pin, 0, false);
        }
      }
    }

    this.stepDeadline = nowMs() + 8;

    // Dispatch triggered interrupts even while main loop is suspended inside delay()
    if (this.loaded && this.setupDone && this.pendingIsr.length > 0) {
      while (this.pendingIsr.length) {
        const it = this.pendingIsr.shift();
        try {
          this.runGeneratorSync(this.invokeCallable(it.isr, [], null));
        } catch {
          /* ignore ISR runtime error */
        }
      }
      syncAvrOutputs();
    this.flushSerial();
    }

    if (this.suspended) {
      if (this.simTimeNs < this.wakeTime) return;
      this.suspended = false;
    }
    if (!this.loaded) return;

    if (!this.gen) {
      this.gen = this.runProgram();
    }

    while (true) {
      let r: IteratorResult<YieldReq, void>;
      try {
        r = this.gen.next();
      } catch (err) {
        this.running = false;
        this.haltedReason = `runtime error: ${err instanceof Error ? err.message : String(err)}`;
        this.gen = null;
        break;
      }
      if (r.done) { this.gen = null; this.running = false; this.haltedReason = 'program ended'; break; }
      const y = r.value;
      if (y && y.type === 'delay') {
        const ms = y.ms ?? 0;
        const us = y.us ?? 0;
        const ticks = y.ticks ?? 0;
        const delayNs = ms * 1e6 + us * 1e3 + ticks * 1e6; // ticks ~1ms
        this.wakeTime = this.simTimeNs + delayNs;
        this.suspended = true;
        break;
      }
      if (y && y.type === 'budget') {
        break;
      }
    }

    syncAvrOutputs();
    this.flushSerial();
    // telemetry ips
    const telDt = this.simTimeNs - this.lastTelemetryNs;
    if (telDt > 50_000_000) {
      const dCycles = this.cycleCount - this.lastCycleCount;
      this.measuredIps = Math.round((dCycles / telDt) * 1e9);
      this.lastTelemetryNs = this.simTimeNs;
      this.lastCycleCount = this.cycleCount;
    }
  }

  /* ---------------- generator program ---------------- */
  private *runProgram(): Generator<YieldReq, void, unknown> {
    // global var decls
    if (this.program) {
      for (const s of this.program.stmts) yield* this.execStmt(s, this.globalEnv);
    }
    // setup
    const setup = this.functions.get('setup');
    if (setup) yield* this.callFunction(setup, [], null);
    this.setupDone = true;
    // tasks from xTaskCreate run cooperatively? We'll run main loop only.
    // main loop
    const loop = this.functions.get('loop');
    while (true) {
      // process pending interrupts
      while (this.pendingIsr.length) {
        const it = this.pendingIsr.shift();
        try {
          if (it.isr && it.isr.type === 'FuncDecl' ? false : false) {}
        } catch {}
        yield* this.invokeCallable(it.isr, [], null);
      }
      // process pending ESP-NOW RX callbacks
      if (this.espNowRecvCb) {
        let pkt = this.hooks?.espNowRecv?.();
        while (pkt) {
          yield* this.invokeCallable(this.espNowRecvCb, [pkt.srcMac, Array.from(pkt.data), pkt.data.length], null);
          pkt = this.hooks?.espNowRecv?.();
        }
      }
      if (loop) yield* this.callFunction(loop, [], null);
      // run xTaskCreate tasks once per iteration (cooperative)
      for (const t of this.tasks) {
        // treat task fn as function; call
        yield* this.invokeCallable(t.fn, [t.param], null);
      }
      this.cycleCount++;
      yield { type: 'budget' };
    }
  }

  private *invokeCallable(fn: any, args: any[], thisObj: any): Generator<YieldReq, any, unknown> {
    if (fn && fn.type === 'FuncDecl') {
      return yield* this.callFunction(fn, args, thisObj);
    }
    if (typeof fn === 'function') {
      return fn.apply(thisObj, args);
    }
    if (fn && fn.__func) {
      const f = this.functions.get(fn.__func);
      if (f) return yield* this.callFunction(f, args, thisObj);
    }
    if (fn && fn.__method) {
      return yield* this.callMethod(fn, args);
    }
    return undefined;
  }

  private *callMethod(m: any, args: any[]): Generator<YieldReq, any, unknown> {
    const decl = m.decl || m;
    const obj = m.obj;
    return yield* this.callFunction(decl, args, obj);
  }

  private *callFunction(fn: Node, args: any[], thisObj: any): Generator<YieldReq, any, unknown> {
    const env: any = Object.create(this.globalEnv);
    this.initScopeTypes(env, this.globalEnv);
    if (thisObj !== null && thisObj !== undefined) env['this'] = thisObj;
    const params = fn.params || [];
    for (let i = 0; i < params.length; i++) {
      const p = params[i];
      const name = p.name || `arg${i}`;
      if (p.paramType) this.setVarType(env, name, p.paramType);
      let val = args[i];
      if (val === undefined && p.defaultExpr) {
        val = yield* this.evalExpr(p.defaultExpr, env);
      }
      if (p.paramType && !p.ptr && !p.array) {
        val = coerceValueToType(val, p.paramType);
      }
      env[name] = val;
    }
    // default this for methods
    if (fn.className && thisObj) env['this'] = thisObj;
    try {
      if (fn.body) yield* this.execStmt(fn.body, env);
    } catch (e: any) {
      if (e && e.__return) return e.value;
      throw e;
    }
    return undefined;
  }

  private newScope(env: any): any {
    const s = Object.create(env);
    this.initScopeTypes(s, env);
    return s;
  }

  private allocateMultiArray(sizes: number[], idx: number, varType: string): any {
    const n = sizes[idx] > 0 ? sizes[idx] : 1;
    const arr: any = new Array(n);
    const cleanType = varType.replace(/\b(static|const|volatile|struct|class)\b/g, '').trim();
    const isComposite = this.structs.has(cleanType) || this.classes.has(cleanType);
    if (idx === sizes.length - 1) {
      for (let i = 0; i < n; i++) {
        arr[i] = isComposite ? this.createInstance(cleanType, []) : this.defaultForType(varType);
      }
      arr.__elemSize = typeByteSize(varType);
    } else {
      for (let i = 0; i < n; i++) arr[i] = this.allocateMultiArray(sizes, idx + 1, varType);
      arr.__elemSize = (arr[0]?.length ?? 1) * (arr[0]?.__elemSize ?? typeByteSize(varType));
    }
    return arr;
  }

  private *evalArrayInit(node: Node, env: any): Generator<any, any, unknown> {
    if (!node) return undefined;
    if (node.type !== 'ArrayInit') {
      return yield* this.evalExpr(node, env);
    }
    const arr: any[] = [];
    for (const v of node.values || []) {
      if (v && v.type === 'ArrayInit') arr.push(yield* this.evalArrayInit(v, env));
      else arr.push(yield* this.evalExpr(v, env));
    }
    return arr;
  }

  private defaultForType(t: string): any {
    if (t.includes('*')) return null;
    if (t.includes('float') || t.includes('double')) return 0;
    if (t === 'bool' || t === 'boolean') return false;
    if (t === 'String') return '';
    return 0;
  }

  private createInstance(className: string, args: any[]): any {
    const cls = this.classes.get(className);
    const st = this.structs.get(className);
    const inst: any = {};
    if (st) {
      const fields: string[] = [];
      for (const m of st.members || []) {
        if (m.type === 'VarDecl') {
          for (const d of m.declarators || []) {
            const dims = d.arrayDims && d.arrayDims.length ? d.arrayDims : (d.arraySize ? [d.arraySize] : []);
            if (dims.length > 0) {
              const sizes = dims.map((dim: Node) => {
                const sz = Number(this.evalExprSync(dim, this.globalEnv));
                return Number.isFinite(sz) && sz > 0 ? sz : 1;
              });
              const arr = this.allocateMultiArray(sizes, 0, m.varType);
              if (dims.length === 1 && /\bchar\b/.test(m.varType)) (arr as any).__isCharBuf = true;
              inst[d.name] = arr;
            } else {
              inst[d.name] = this.defaultForType(m.varType);
            }
            fields.push(d.name);
          }
        }
      }
      if (Array.isArray(args[0])) {
        const vals = args[0];
        for (let i = 0; i < Math.min(fields.length, vals.length); i++) {
          inst[fields[i]] = vals[i];
        }
      }
    }
    if (cls) {
      for (const m of cls.members || []) {
        if (m.type === 'FieldDecl') {
          let v = this.defaultForType(m.fieldType);
          if (m.arraySize) {
            const sz = this.evalExprSync(m.arraySize, {}) ?? 1;
            v = new Array(typeof sz === 'number' ? sz : 1).fill(this.defaultForType(m.fieldType));
          }
          if (m.init) v = this.evalExprSync(m.init, inst);
          inst[m.name] = v;
        }
      }
      // methods
      for (const m of cls.members || []) {
        if (m.type === 'MethodDecl') {
          const decl = { ...m, params: m.params, body: m.body, className };
          inst[m.name] = { __method: true, decl, obj: inst };
        }
      }
      // constructor
      const ctorName = className;
      const ctor = (cls.members || []).find((m: any) => m.type === 'MethodDecl' && (m.name === className || m.name === 'constructor'));
      if (ctor) {
        const decl = { ...ctor, className };
        // call synchronously-ish as generator? We'll invoke via a sync runner
        this.runGeneratorSync(this.callFunction(decl, args, inst));
      }
    }
    return inst;
  }

  private runGeneratorSync(gen: Generator<any, any, unknown>): any {
    let result: any;
    while (true) {
      const r = gen.next();
      if (r.done) { result = r.value; break; }
      const y = r.value;
      if (y && y.type === 'delay') {
        // advance sim time? skip; just continue
        break;
      }
      if (y && y.type === 'budget') break;
    }
    return result;
  }

  private evalExprSync(node: Node, env: any): any {
    // run generator to completion synchronously
    const gen = this.evalExpr(node, env);
    let r: any;
    while (true) {
      const res = gen.next();
      if (res.done) { r = res.value; break; }
      const y = res.value;
      if (y && (y.type === 'delay' || y.type === 'budget')) break;
    }
    return r;
  }

  /* ---------------- execStmt ---------------- */
  private *execStmt(node: Node, env: any): Generator<YieldReq, void, unknown> {
    if (!node) return;
    switch (node.type) {
      case 'Block': {
        const scope = this.newScope(env);
        for (const s of node.stmts || []) yield* this.execStmt(s, scope);
        return;
      }
      case 'EnumDecl': {
        let nextVal = 0;
        for (const e of node.entries || []) {
          const v = e.valueExpr ? Number(yield* this.evalExpr(e.valueExpr, env)) : nextVal;
          this.globalEnv[e.name] = v;
          nextVal = v + 1;
        }
        return;
      }
      case 'VarDecl': {
        const isStaticLocal = env !== this.globalEnv && /\bstatic\b/.test(node.varType);
        const cleanType = node.varType.replace(/\b(static|const|volatile)\b/g, '').trim();
        const bareType = cleanType.replace(/\b(struct|class|enum)\b/g, '').trim();
        const builtinCtor = this.globalEnv[cleanType] ?? this.globalEnv[bareType];
        const isBuiltinClass = typeof builtinCtor === 'function';
        const isStruct = this.structs.has(cleanType) || this.classes.has(cleanType) || this.structs.has(bareType) || this.classes.has(bareType);
        const structName = this.structs.has(cleanType) || this.classes.has(cleanType) ? cleanType : bareType;
        const elemSize = typeByteSize(cleanType);
        for (const d of node.declarators) {
          this.setVarType(env, d.name, d.ptr ? `${cleanType}*` : cleanType);
          if (isStaticLocal) {
            const sKey = `${node.line ?? 0}:${d.name}`;
            if (this.staticLocals.has(sKey)) {
              Object.defineProperty(env, d.name, {
                get: () => this.staticLocals.get(sKey),
                set: (nv) => this.staticLocals.set(sKey, coerceValueToType(nv, cleanType)),
                enumerable: true,
                configurable: true,
              });
              continue;
            }
          }
          let value: any = this.defaultForType(cleanType);
          const dims = d.arrayDims && d.arrayDims.length ? d.arrayDims : (d.arraySize ? [d.arraySize] : []);
          if (dims.length > 0) {
            const sizes = [];
            for (const dim of dims) {
              const sz = (yield* this.evalExpr(dim, env)) as number;
              sizes.push((typeof sz === 'number' && sz > 0) ? sz : 1);
            }
            if (d.init && d.init.type === 'ArrayInit') {
              value = yield* this.evalArrayInit(d.init, env);
              if (Array.isArray(value)) {
                if (isStruct && value.length > 0 && Array.isArray(value[0])) {
                  value = value.map((item: any) => this.createInstance(structName, [item]));
                }
                (value as any).__elemSize = elemSize;
                if (dims.length === 1 && /\bchar\b/.test(cleanType)) {
                  (value as any).__isCharBuf = true;
                }
              }
            } else if (d.init) {
              const initVal = yield* this.evalExpr(d.init, env);
              if (typeof initVal === 'string' && /\bchar\b/.test(cleanType)) {
                const len = Math.max(sizes[0] || 0, initVal.length + 1);
                const buf = new Array(len).fill(0);
                for (let ci = 0; ci < initVal.length; ci++) buf[ci] = initVal.charCodeAt(ci);
                (buf as any).__isCharBuf = true;
                (buf as any).__elemSize = 1;
                value = buf;
              } else {
                value = initVal;
                if (Array.isArray(value)) (value as any).__elemSize = elemSize;
              }
            } else {
              value = this.allocateMultiArray(sizes, 0, isStruct ? structName : cleanType);
              if (dims.length === 1 && /\bchar\b/.test(cleanType) && Array.isArray(value)) {
                (value as any).__isCharBuf = true;
              }
            }
          } else if (isStruct) {
            let args: any[] = [];
            if (d.init && d.init.type === 'Call') {
              args = [];
              for (const a of d.init.args || []) args.push(yield* this.evalExpr(a, env));
            } else if (d.init && d.init.type === 'ArrayInit') {
              const vals: any[] = [];
              for (const v of d.init.values || []) vals.push(yield* this.evalExpr(v, env));
              args = [vals];
            } else if (d.init) {
              value = yield* this.evalExpr(d.init, env);
            }
            if (this.classes.has(structName) || (this.structs.has(structName) && !d.init) || (d.init && (d.init.type === 'Call' || d.init.type === 'ArrayInit'))) {
              value = this.createInstance(structName, args);
            }
          } else if (isBuiltinClass && (!d.init || (d.init.type === 'Call' && d.init.callee?.type === 'Identifier' && d.init.callee.name === d.name))) {
            const cargs: any[] = [];
            if (d.init && d.init.type === 'Call') {
              for (const a of d.init.args || []) cargs.push(yield* this.evalExpr(a, env));
            }
            try { value = new builtinCtor(...cargs); } catch { value = builtinCtor(...cargs); }
          } else if (d.init) {
            if (d.init.type === 'ArrayInit') {
              const arr: any[] = [];
              for (const v of d.init.values) arr.push(yield* this.evalExpr(v, env));
              (arr as any).__elemSize = elemSize;
              value = arr;
            } else {
              value = yield* this.evalExpr(d.init, env);
              if (!d.ptr) value = coerceValueToType(value, cleanType);
            }
          }
          if (isStaticLocal) {
            const sKey = `${node.line ?? 0}:${d.name}`;
            this.staticLocals.set(sKey, value);
            Object.defineProperty(env, d.name, {
              get: () => this.staticLocals.get(sKey),
              set: (nv) => this.staticLocals.set(sKey, coerceValueToType(nv, cleanType)),
              enumerable: true,
              configurable: true,
            });
          } else {
            env[d.name] = value;
          }
        }
        return;
      }
      case 'ExprStmt': {
        yield* this.evalExpr(node.expr, env);
        return;
      }
      case 'If': {
        const c = yield* this.evalExpr(node.cond, env);
        if (c) yield* this.execStmt(node.then, this.newScope(env));
        else if (node.else) yield* this.execStmt(node.else, this.newScope(env));
        return;
      }
      case 'While': {
        while (yield* this.evalExpr(node.cond, env)) {
          try {
            yield* this.execStmt(node.body, this.newScope(env));
          } catch (e: any) {
            if (e && e.__break) break;
            if (e && e.__continue) continue;
            throw e;
          }
          if (nowMs() > this.stepDeadline) yield { type: 'budget' };
        }
        return;
      }
      case 'DoWhile': {
        do {
          try {
            yield* this.execStmt(node.body, this.newScope(env));
          } catch (e: any) {
            if (e && e.__break) break;
            if (e && e.__continue) continue;
            throw e;
          }
          if (nowMs() > this.stepDeadline) yield { type: 'budget' };
        } while (yield* this.evalExpr(node.cond, env));
        return;
      }
      case 'For': {
        const scope = this.newScope(env);
        if (node.init) yield* this.execStmt(node.init, scope);
        while (node.cond ? (yield* this.evalExpr(node.cond, scope)) : true) {
          try {
            yield* this.execStmt(node.body, this.newScope(scope));
          } catch (e: any) {
            if (e && e.__break) break;
            if (e && e.__continue) { /* continue to inc */ }
            else if (e) throw e;
          }
          if (node.inc) yield* this.evalExpr(node.inc, scope);
          if (nowMs() > this.stepDeadline) yield { type: 'budget' };
        }
        return;
      }
      case 'Switch': {
        const disc = yield* this.evalExpr(node.expr, env);
        let startIdx = -1;
        let defaultIdx = -1;
        for (let ci = 0; ci < node.cases.length; ci++) {
          const c = node.cases[ci];
          if (c.value === null) {
            defaultIdx = ci;
          } else {
            const v = yield* this.evalExpr(c.value, env);
            if (v == disc) { startIdx = ci; break; }
          }
        }
        if (startIdx < 0) startIdx = defaultIdx;
        if (startIdx >= 0) {
          const switchScope = this.newScope(env);
          for (let ci = startIdx; ci < node.cases.length; ci++) {
            try {
              for (const s of node.cases[ci].stmts) yield* this.execStmt(s, switchScope);
            } catch (e: any) {
              if (e && e.__break) break;
              throw e;
            }
          }
        }
        return;
      }
      case 'Return': {
        const v = node.expr ? (yield* this.evalExpr(node.expr, env)) : undefined;
        throw { __return: true, value: v };
      }
      case 'Break': throw { __break: true };
      case 'Continue': throw { __continue: true };
      case 'FuncDecl': {
        // nested function decl (not standard) store
        if (node.name) this.functions.set(node.name, node);
        return;
      }
      default: return;
    }
  }

  /* ---------------- evalExpr ---------------- */
  private *evalExpr(node: Node, env: any): Generator<YieldReq, any, unknown> {
    if (!node) return undefined;
    switch (node.type) {
      case 'Number': return parseNum(node.value);
      case 'Char': return parseInt(node.value, 10) || 0;
      case 'String': return node.value;
      case 'Bool': return node.value;
      case 'Null': return null;
      case 'Identifier': {
        const info = this.lookup(env, node.name);
        if (info.found) return info.value;
        // function name
        if (this.functions.has(node.name)) return { __func: node.name };
        // builtin global
        if (node.name in this.globalEnv) return this.globalEnv[node.name];
        return 0;
      }
      case 'Cast': {
        const v = yield* this.evalExpr(node.expr, env);
        const rawCt = String(node.castType || '').trim();
        const isUnsigned = /\bunsigned\b/.test(rawCt);
        const ct = rawCt.replace(/\b(const|unsigned|signed)\b/g, '').trim();
        if (ct === 'char' && !rawCt.includes('*')) {
          if (typeof v === 'string' && v.length > 0) return v.charCodeAt(0) & 0xff;
          const n = Math.trunc(Number(v)) & 0xff;
          return isUnsigned ? n : ((n << 24) >> 24);
        }
        if (ct === 'byte' || ct === 'uint8_t') return Math.trunc(Number(v)) & 0xff;
        if (ct === 'int8_t') return ((Math.trunc(Number(v)) & 0xff) << 24) >> 24;
        if (ct === 'uint16_t' || (isUnsigned && ct === 'short')) return Math.trunc(Number(v)) & 0xffff;
        if (ct === 'int16_t' || ct === 'short') return ((Math.trunc(Number(v)) & 0xffff) << 16) >> 16;
        if (ct === 'uint32_t' || ct === 'size_t' || (isUnsigned && (ct === '' || ct === 'int' || ct === 'long'))) {
          return Math.trunc(Number(v)) >>> 0;
        }
        if (ct === 'int' || ct === 'long' || ct === 'int32_t') {
          if (typeof v === 'string' && v.length === 1) return v.charCodeAt(0);
          return Math.trunc(Number(v));
        }
        if (ct === 'float' || ct === 'double') return Number(v);
        if (ct === 'bool' || ct === 'boolean') return v ? 1 : 0;
        return v;
      }
      case 'UnaryOp': {
        const v = yield* this.evalExpr(node.operand, env);
        switch (node.op) {
          case '-': return -v;
          case '+': return +v;
          case '!': return !v ? 1 : 0;
          case '~': return ~v;
        }
        return v;
      }
      case 'Deref': {
        const p = yield* this.evalExpr(node.operand, env);
        if (p && p.__ptr) return p.get();
        return 0;
      }
      case 'AddrOf': {
        // lvalue handling
        const target = node.operand;
        if (target.type === 'Identifier') {
          const info = this.lookup(env, target.name);
          const scope = info.found ? info.env : env;
          return { __ptr: true, get: () => scope[target.name], set: (v: any) => { scope[target.name] = v; } };
        }
        if (target.type === 'Index') {
          const base = yield* this.evalExpr(target.base, env);
          const idx = yield* this.evalExpr(target.index, env);
          return { __ptr: true, get: () => (base && base[idx]) , set: (v: any) => { if (base) base[idx] = v; } };
        }
        if (target.type === 'Member') {
          const base = yield* this.evalExpr(target.base, env);
          const name = target.name;
          return { __ptr: true, get: () => base ? base[name] : 0, set: (v: any) => { if (base) base[name] = v; } };
        }
        return { __ptr: true, get: () => 0, set: () => {} };
      }
      case 'PreInc':
      case 'PreDec': {
        const delta = node.op === '++' ? 1 : -1;
        const operand = node.operand;
        if (operand.type === 'Identifier') {
          const info = this.lookup(env, operand.name);
          const scope = info.found ? info.env : env;
          const vt = this.getVarType(scope, operand.name);
          const nv = vt ? coerceValueToType((scope[operand.name] ?? 0) + delta, vt) : (scope[operand.name] ?? 0) + delta;
          scope[operand.name] = nv;
          return nv;
        }
        if (operand.type === 'Index') {
          const base = yield* this.evalExpr(operand.base, env);
          const idx = yield* this.evalExpr(operand.index, env);
          if (base) { base[idx] = (base[idx] ?? 0) + delta; return base[idx]; }
          return 0;
        }
        if (operand.type === 'Member') {
          const base = yield* this.evalExpr(operand.base, env);
          if (base) { base[operand.name] = (base[operand.name] ?? 0) + delta; return base[operand.name]; }
          return 0;
        }
        if (operand.type === 'Deref') {
          const ptr = yield* this.evalExpr(operand.operand, env);
          if (ptr && ptr.__ptr) { const nv = (ptr.get() ?? 0) + delta; ptr.set(nv); return nv; }
          return 0;
        }
        return 0;
      }
      case 'PostInc':
      case 'PostDec': {
        const delta = node.op === '++' ? 1 : -1;
        const operand = node.operand;
        if (operand.type === 'Identifier') {
          const info = this.lookup(env, operand.name);
          const scope = info.found ? info.env : env;
          const old = scope[operand.name] ?? 0;
          const vt = this.getVarType(scope, operand.name);
          scope[operand.name] = vt ? coerceValueToType(old + delta, vt) : old + delta;
          return old;
        }
        if (operand.type === 'Index') {
          const base = yield* this.evalExpr(operand.base, env);
          const idx = yield* this.evalExpr(operand.index, env);
          if (base) { const old = base[idx] ?? 0; base[idx] = old + delta; return old; }
          return 0;
        }
        if (operand.type === 'Member') {
          const base = yield* this.evalExpr(operand.base, env);
          if (base) { const old = base[operand.name] ?? 0; base[operand.name] = old + delta; return old; }
          return 0;
        }
        if (operand.type === 'Deref') {
          const ptr = yield* this.evalExpr(operand.operand, env);
          if (ptr && ptr.__ptr) { const old = ptr.get() ?? 0; ptr.set(old + delta); return old; }
          return 0;
        }
        return 0;
      }
      case 'BinOp': {
        const op = node.op;
        if (op === '&&') {
          const l = yield* this.evalExpr(node.left, env);
          if (!l) return 0;
          const r = yield* this.evalExpr(node.right, env);
          return r ? 1 : 0;
        }
        if (op === '||') {
          const l = yield* this.evalExpr(node.left, env);
          if (l) return 1;
          const r = yield* this.evalExpr(node.right, env);
          return r ? 1 : 0;
        }
        let l = yield* this.evalExpr(node.left, env);
        let r = yield* this.evalExpr(node.right, env);
        // Normalize char vs 1-char string comparisons/arithmetic (e.g. s[0] == 'a')
        if (['==', '!=', '<', '>', '<=', '>='].includes(op)) {
          if (typeof l === 'string' && l.length === 1 && typeof r === 'number' && this.isCharExpr(node.right, env)) {
            l = l.charCodeAt(0);
          } else if (typeof r === 'string' && r.length === 1 && typeof l === 'number' && this.isCharExpr(node.left, env)) {
            r = r.charCodeAt(0);
          }
        }
        switch (op) {
          case '+':
            if (typeof l === 'string' || typeof r === 'string') {
              const ls = typeof l === 'number' && this.isCharExpr(node.left, env) ? String.fromCharCode(l & 0xff) : cstr(l);
              const rs = typeof r === 'number' && this.isCharExpr(node.right, env) ? String.fromCharCode(r & 0xff) : cstr(r);
              return ls + rs;
            }
            return l + r;
          case '-': return l - r;
          case '*': return l * r;
          case '/': {
            if (r === 0) return 0;
            if (!this.isFloatExpr(node.left, env) && !this.isFloatExpr(node.right, env)) {
              return Math.trunc(l / r);
            }
            return l / r;
          }
          case '%': return r === 0 ? 0 : l % r;
          case '==': return l == r ? 1 : 0;
          case '!=': return l != r ? 1 : 0;
          case '<': return l < r ? 1 : 0;
          case '>': return l > r ? 1 : 0;
          case '<=': return l <= r ? 1 : 0;
          case '>=': return l >= r ? 1 : 0;
          case '&': return l & r;
          case '|': return l | r;
          case '^': return l ^ r;
          case '<<': return l << r;
          case '>>': return l >> r;
        }
        return 0;
      }
      case 'Ternary': {
        const c = yield* this.evalExpr(node.cond, env);
        if (c) return yield* this.evalExpr(node.then, env);
        return yield* this.evalExpr(node.else, env);
      }
      case 'Index': {
        const base = yield* this.evalExpr(node.base, env);
        const idx = yield* this.evalExpr(node.index, env);
        if (base && typeof base.length === 'number') return base[idx];
        if (base && typeof base === 'object') return base[idx];
        return 0;
      }
      case 'Member': {
        const base = yield* this.evalExpr(node.base, env);
        if (base === null || base === undefined) return 0;
        const name = node.name;
        if (base[name] !== undefined) return base[name];
        // method lookup in classes
        return 0;
      }
      case 'Call': {
        const callee = node.callee;
        // special delay functions
        if (callee.type === 'Identifier' && (callee.name === 'delay' || callee.name === 'delayMicroseconds' || callee.name === 'vTaskDelay')) {
          const args = [];
          for (const a of node.args) args.push(yield* this.evalExpr(a, env));
          if (callee.name === 'delay') yield { type: 'delay', ms: args[0] };
          else if (callee.name === 'delayMicroseconds') yield { type: 'delay', us: args[0] };
          else yield { type: 'delay', ticks: args[0] };
          return 0;
        }
        if (callee.type === 'Identifier' && callee.name === 'shiftOut') {
          const sArgs: any[] = [];
          for (const a of node.args) sArgs.push(yield* this.evalExpr(a, env));
          const dPin = this.resolvePin(sArgs[0]);
          const cPin = this.resolvePin(sArgs[1]);
          const msbFirst = Number(sArgs[2]) !== 0;
          const byteVal = Number(sArgs[3]) & 0xff;
          this.pinModes.set(dPin, 'OUTPUT');
          this.pinModes.set(cPin, 'OUTPUT');
          for (let i = 0; i < 8; i++) {
            const bit = msbFirst ? ((byteVal >> (7 - i)) & 1) : ((byteVal >> i) & 1);
            this.pinValues.set(dPin, bit);
            this.pinValues.set(cPin, 0);
            yield { type: 'delay', ms: 1 };
            this.pinValues.set(cPin, 1);
            yield { type: 'delay', ms: 1 };
          }
          this.pinValues.set(cPin, 0);
          return 0;
        }
        // sizeof? no
        const args: any[] = [];
        for (const a of node.args) args.push(yield* this.evalExpr(a, env));
        // resolve callee
        if (callee.type === 'Identifier') {
          if (callee.name === 'String') {
            const a0 = node.args[0];
            return formatSerialVal(args[0], args[1], this.isFloatExpr(a0, env), this.isCharExpr(a0, env));
          }
          const info = this.lookup(env, callee.name);
          if (info.found) {
            const v = info.value;
            if (v && v.__ptr) { /* calling pointer? no */ }
            if (v && v.__func) {
              const f = this.resolveOverload(v.__func, args.length);
              if (f) return yield* this.callFunction(f, args, null);
            }
            if (typeof v === 'function') return v.apply(null, args);
            // maybe constructor for struct/class
            if (this.classes.has(callee.name) || this.structs.has(callee.name)) {
              return this.createInstance(callee.name, args);
            }
          }
          const ov = this.resolveOverload(callee.name, args.length);
          if (ov) {
            return yield* this.callFunction(ov, args, null);
          }
          if (callee.name in this.globalEnv) {
            const v = this.globalEnv[callee.name];
            if (typeof v === 'function') {
              try { return new (v as any)(...args); } catch { return v.apply(null, args); }
            }
          }
          return 0;
        }
        if (callee.type === 'Member') {
          const base = yield* this.evalExpr(callee.base, env);
          const name = callee.name;
          if (typeof base === 'string') {
            if (name === 'length') return base.length;
            if (name === 'toInt') return parseInt(base, 10) || 0;
            if (name === 'toFloat') return parseFloat(base) || 0;
            if (name === 'equalsIgnoreCase') return base.toLowerCase() === cstr(args[0]).toLowerCase();
            if (name === 'equals') return base === cstr(args[0]);
            if (name === 'c_str') return base;
            if (name === 'charAt') return base.charAt(Number(args[0]) || 0);
            if (name === 'substring') return args.length >= 2 ? base.substring(Number(args[0]) || 0, Number(args[1]) || 0) : base.substring(Number(args[0]) || 0);
            if (name === 'indexOf') {
              const needle = typeof args[0] === 'number' && this.isCharExpr(node.args[0], env) ? String.fromCharCode(args[0] & 0xff) : cstr(args[0]);
              return base.indexOf(needle, args[1] !== undefined ? Number(args[1]) : 0);
            }
            if (name === 'lastIndexOf') {
              const needle = typeof args[0] === 'number' && this.isCharExpr(node.args[0], env) ? String.fromCharCode(args[0] & 0xff) : cstr(args[0]);
              return args[1] !== undefined ? base.lastIndexOf(needle, Number(args[1])) : base.lastIndexOf(needle);
            }
            if (name === 'startsWith') return base.startsWith(cstr(args[0]), args[1] !== undefined ? Number(args[1]) : 0);
            if (name === 'endsWith') return base.endsWith(cstr(args[0]));
            if (name === 'replace') {
              const fromS = cstr(args[0]);
              const toS = cstr(args[1]);
              const replaced = fromS ? base.split(fromS).join(toS) : base;
              if (callee.base.type === 'Identifier') {
                const info = this.lookup(env, callee.base.name);
                if (info.found && info.env) info.env[callee.base.name] = replaced;
              }
              return replaced;
            }
            if (name === 'concat') {
              const a0 = node.args[0];
              const appended = base + formatSerialVal(args[0], undefined, this.isFloatExpr(a0, env), this.isCharExpr(a0, env));
              if (callee.base.type === 'Identifier') {
                const info = this.lookup(env, callee.base.name);
                if (info.found && info.env) info.env[callee.base.name] = appended;
              }
              return true;
            }
            if (name === 'trim') {
              const trimmed = base.trim();
              if (callee.base.type === 'Identifier') {
                const info = this.lookup(env, callee.base.name);
                if (info.found && info.env) info.env[callee.base.name] = trimmed;
              }
              return trimmed;
            }
            if (name === 'toUpperCase') {
              const up = base.toUpperCase();
              if (callee.base.type === 'Identifier') {
                const info = this.lookup(env, callee.base.name);
                if (info.found && info.env) info.env[callee.base.name] = up;
              }
              return up;
            }
            if (name === 'toLowerCase') {
              const lo = base.toLowerCase();
              if (callee.base.type === 'Identifier') {
                const info = this.lookup(env, callee.base.name);
                if (info.found && info.env) info.env[callee.base.name] = lo;
              }
              return lo;
            }
          }
          // method object?
          if (base && base[name] && base[name].__method) {
            const m = base[name];
            const decl = m.decl;
            return yield* this.callFunction(decl, args, base);
          }
          if (base && typeof base[name] === 'function') {
            if ((name === 'print' || name === 'println') && node.args.length >= 1) {
              const isFl = this.isFloatExpr(node.args[0], env);
              const isCh = this.isCharExpr(node.args[0], env);
              return base[name].call(base, args[0], args[1], isFl, isCh);
            }
            return base[name].apply(base, args);
          }
          // handle constructors like Wire? 
          return 0;
        }
        // callee expression general
        const fn = yield* this.evalExpr(callee, env);
        if (fn && fn.__func) {
          const f = this.functions.get(fn.__func);
          if (f) return yield* this.callFunction(f, args, null);
        }
        if (typeof fn === 'function') return fn.apply(null, args);
        return 0;
      }
      case 'Assign': {
        const op = node.op; // '=', '+=', etc.
        const rhs = yield* this.evalExpr(node.right, env);
        // determine lvalue
        const left = node.left;
        if (left.type === 'Identifier') {
          const info = this.lookup(env, left.name);
          const scope = info.found ? info.env : env;
          const cur = scope[left.name] ?? 0;
          const vt = this.getVarType(scope, left.name);
          const isIntDiv = op === '/=' && (!vt || !isFloatTypeName(vt)) && !this.isFloatExpr(node.right, env);
          let val = this.applyAssignOp(op, cur, rhs, isIntDiv);
          if (vt) val = coerceValueToType(val, vt);
          scope[left.name] = val;
          return val;
        }
        if (left.type === 'Index') {
          const base = yield* this.evalExpr(left.base, env);
          const idx = yield* this.evalExpr(left.index, env);
          const cur = base ? base[idx] : 0;
          const val = this.applyAssignOp(op, cur, rhs, false);
          if (base) base[idx] = val;
          return val;
        }
        if (left.type === 'Member') {
          const base = yield* this.evalExpr(left.base, env);
          const name = left.name;
          const cur = base ? base[name] : 0;
          const val = this.applyAssignOp(op, cur, rhs, false);
          if (base) base[name] = val;
          return val;
        }
        if (left.type === 'Deref') {
          const ptr = yield* this.evalExpr(left.operand, env);
          if (ptr && ptr.__ptr) {
            const cur = ptr.get();
            const val = this.applyAssignOp(op, cur, rhs, false);
            ptr.set(val);
            return val;
          }
        }
        if (left.type === 'UnaryOp' && left.op === '*') {
          const ptr = yield* this.evalExpr(left.operand, env);
          if (ptr && ptr.__ptr) {
            const cur = ptr.get();
            const val = this.applyAssignOp(op, cur, rhs, false);
            ptr.set(val);
            return val;
          }
        }
        return rhs;
      }
      case 'Sizeof': {
        return typeByteSize(String(node.typeName || 'int'));
      }
      case 'SizeofExpr': {
        const val = yield* this.evalExpr(node.expr, env);
        if (Array.isArray(val)) {
          const es = typeof (val as any).__elemSize === 'number' ? (val as any).__elemSize : ((val as any).__isCharBuf ? 1 : 4);
          return val.length * es;
        }
        if (val instanceof Uint8Array) return val.byteLength;
        if (typeof val === 'string') return val.length + 1;
        if (node.expr?.type === 'Identifier') {
          const vt = this.getVarType(env, node.expr.name);
          if (vt) return typeByteSize(vt);
        }
        if (node.expr?.type === 'Index' && node.expr.base?.type === 'Identifier') {
          const vt = this.getVarType(env, node.expr.base.name);
          if (vt) return typeByteSize(vt);
        }
        return 4;
      }
      case 'New': {
        return this.createInstance(node.typeName, []);
      }
      case 'ArrayInit': {
        const arr: any[] = [];
        for (const v of node.values) arr.push(yield* this.evalExpr(v, env));
        return arr;
      }
      default: return 0;
    }
  }

  private applyAssignOp(op: string, cur: any, rhs: any, intDiv = false): any {
    if (op === '=') return rhs;
    if (op === '+=') return cur + rhs;
    if (op === '-=') return cur - rhs;
    if (op === '*=') return cur * rhs;
    if (op === '/=') return rhs === 0 ? cur : (intDiv ? Math.trunc(cur / rhs) : cur / rhs);
    if (op === '%=') return rhs === 0 ? cur : cur % rhs;
    if (op === '&=') return cur & rhs;
    if (op === '|=') return cur | rhs;
    if (op === '^=') return cur ^ rhs;
    if (op === '<<=') return cur << rhs;
    if (op === '>>=') return cur >> rhs;
    return rhs;
  }

  private lookup(env: any, name: string): { found: boolean; env: any; value: any } {
    let cur = env;
    while (cur && cur !== Object.prototype) {
      if (Object.prototype.hasOwnProperty.call(cur, name)) return { found: true, env: cur, value: cur[name] };
      if (cur['this'] && Object.prototype.hasOwnProperty.call(cur['this'], name)) {
        return { found: true, env: cur['this'], value: cur['this'][name] };
      }
      cur = Object.getPrototypeOf(cur);
    }
    if (this.globalEnv && Object.prototype.hasOwnProperty.call(this.globalEnv, name)) {
      return { found: true, env: this.globalEnv, value: this.globalEnv[name] };
    }
    return { found: false, env: null, value: undefined };
  }

  /* ---------------- pin outputs / telemetry ---------------- */
  getPinOutputs(): Map<string, McuPinOutput> {
    const out = new Map<string, McuPinOutput>();
    const pins = new Set<string>();
    for (const p of this.pinModes.keys()) pins.add(p);
    for (const p of this.pinValues.keys()) pins.add(p);
    for (const p of this.pwmDuty.keys()) pins.add(p);
    // ensure common pins only if defined on this board's pinout
    const aliases = this.specs?.pinAliases ?? {};
    for (let i = 0; i <= 13; i++) {
      const dn = `D${i}`;
      if (aliases[dn] === dn || aliases[String(i)] === dn) pins.add(dn);
    }
    for (let i = 0; i <= 7; i++) {
      const an = `A${i}`;
      if (aliases[an] === an) pins.add(an);
    }
    for (const p of pins) {
      const modeRaw = this.pinModes.get(p);
      const isExplicitInput = modeRaw === 'INPUT' || modeRaw === '0' || modeRaw === 'INPUT_PULLUP' || modeRaw === '2';
      const isPwm = !isExplicitInput && (modeRaw === 'PWM' || this.pwmDuty.has(p));
      const isOutput = !isExplicitInput && (modeRaw === 'OUTPUT' || modeRaw === '1' || this.pinValues.has(p) || isPwm);
      let mode: PinElectricalState['mode'] = 'INPUT';
      if (modeRaw === 'INPUT_PULLUP' || modeRaw === '2') mode = 'INPUT_PULLUP';
      else if (modeRaw === 'INPUT' || modeRaw === '0') mode = 'INPUT';
      else if (isPwm) mode = 'PWM';
      else if (isOutput) mode = 'OUTPUT';
      const duty = isPwm ? (this.pwmDuty.get(p) ?? 0) : (isOutput ? (this.pinValues.get(p) ?? 0) : 0);
      const freq = isPwm ? (this.pwmFreq.get(p) ?? 490) : 0;
      const mo: McuPinOutput = {
        mode,
        voltage: isOutput ? this.specs.ioVoltage * duty : 0,
        pwmDuty: duty,
        pwmFreqHz: freq,
        digitalOut: isOutput && mode !== 'INPUT' && mode !== 'INPUT_PULLUP',
      };
      out.set(p, mo);
      // numeric alias only (never overwrite A0..A7 with D0..D7)
      const m = p.match(/^D(\d+)$/);
      if (m && !out.has(m[1])) out.set(m[1], mo);
    }
    return out;
  }

  getTelemetry(): McuTelemetry {
    const outputs = this.getPinOutputs();
    const pinStates: Record<string, PinElectricalState> = {};
    for (const [name, out] of outputs) {
      pinStates[name] = {
        mode: out.mode,
        digitalOut: out.digitalOut,
        pwmDuty: out.pwmDuty,
        pwmFreqHz: out.pwmFreqHz,
        voltage: out.voltage,
        currentMa: out.digitalOut && out.voltage > 0 ? 4 : 0,
        logicLevel: out.digitalOut ? (out.voltage > this.specs.ioVoltage * 0.5 ? 1 : 0) : 'Z',
      };
    }
    const registers: Record<string, number> = {};
    // Expose user-defined numeric globals only (skip Arduino/math/NeoPixel builtin constants)
    const BUILTIN_CONSTS = new Set([
      'HIGH', 'LOW', 'INPUT', 'OUTPUT', 'INPUT_PULLUP', 'INPUT_PULLDOWN',
      'CHANGE', 'RISING', 'FALLING', 'DEC', 'HEX', 'OCT', 'BIN', 'BYTE',
      'LSBFIRST', 'MSBFIRST', 'PI', 'HALF_PI', 'TWO_PI', 'DEG_TO_RAD', 'RAD_TO_DEG', 'EULER',
      'LED_BUILTIN', 'NEO_GRB', 'NEO_RGB', 'NEO_RGBW', 'NEO_BRG', 'NEO_KHZ800', 'NEO_KHZ400',
      'SSD1306_SWITCHCAPVCC', 'SSD1306_EXTERNALVCC', 'WHITE', 'BLACK', 'INVERSE', 'DHT11', 'DHT22',
      'ILI9341_BLACK', 'ILI9341_WHITE', 'ILI9341_RED', 'ILI9341_GREEN', 'ILI9341_BLUE', 'ILI9341_YELLOW', 'ILI9341_CYAN',
      'FILE_READ', 'FILE_WRITE', 'WIFI_STA', 'WIFI_AP', 'WL_CONNECTED', 'WL_DISCONNECTED',
      'MS_TO_TICKS', 'portMAX_DELAY', 'pdTRUE', 'pdFALSE',
    ]);
    for (const [k, v] of Object.entries(this.globalEnv)) {
      if (typeof v !== 'number' || !Number.isFinite(v)) continue;
      if (k.startsWith('__') || BUILTIN_CONSTS.has(k) || /^[AD]\d+$/.test(k)) continue;
      registers[k] = v;
    }
    const sramUsed = Object.keys(this.globalEnv).length * 4;
    return {
      partId: this.partId,
      arch: this.specs?.arch ?? 'riscv32',
      engine: 'cpp-vm',
      clockHz: this.specs?.clockHz ?? 80_000_000,
      simTimeNs: this.simTimeNs,
      cycleCount: this.cycleCount,
      instructionsPerSec: this.measuredIps || this.specs?.clockHz || 0,
      pc: 0,
      sp: 0,
      statusReg: 0,
      registers,
      flashUsedBytes: this.flashUsedBytes,
      flashTotalBytes: this.specs?.flashBytes ?? 0,
      sramUsedBytes: sramUsed,
      sramTotalBytes: this.specs?.sramBytes ?? 0,
      activeInterrupts: this.interrupts.map((it) => it.pin),
      uartBaud: this.uartBaud,
      i2cScanAddrs: this.hooks?.i2cScan?.() ?? [],
      running: this.running,
      haltedReason: this.haltedReason,
      pinStates,
    };
  }

  pushSerialRx(text: string): void {
    for (let i = 0; i < text.length; i++) this.serialRx.push(text.charCodeAt(i) & 0xff);
  }
}
