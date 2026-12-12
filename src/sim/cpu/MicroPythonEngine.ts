/**
 * SILICORE LAB — Browser-native MicroPython VM
 */
import type { CompileDiagnostic, McuTelemetry, PinElectricalState, ProjectFile } from '../../types/simulator';
import type { McuSpecs } from '../../types/catalog';
import type { IMcuRuntime, McuBusHooks, McuPinOutput } from './McuRuntimeManager';
import { drawText5x7 } from '../peripherals/DisplayDevices';

interface PyYield { type: string; ms?: number; us?: number; }

function nowMs(): number { return typeof performance !== 'undefined' ? performance.now() : Date.now(); }

interface PyLine { indent: number; text: string; no: number; }

function stripPyComment(raw: string): string {
  let inSingle = false;
  let inDouble = false;
  for (let i = 0; i < raw.length; i++) {
    const c = raw[i];
    if (c === '\\' && (inSingle || inDouble)) { i++; continue; }
    if (c === "'" && !inDouble) { inSingle = !inSingle; continue; }
    if (c === '"' && !inSingle) { inDouble = !inDouble; continue; }
    if (c === '#' && !inSingle && !inDouble) return raw.slice(0, i);
  }
  return raw;
}

function decodePyEscape(ch: string): string {
  switch (ch) {
    case 'n': return '\n';
    case 'r': return '\r';
    case 't': return '\t';
    case '0': return '\0';
    case '\\': return '\\';
    case "'": return "'";
    case '"': return '"';
    default: return ch;
  }
}

function splitLines(src: string): PyLine[] {
  const out: PyLine[] = [];
  const lines = src.split(/\r?\n/);
  for (let i = 0; i < lines.length; i++) {
    const raw = stripPyComment(lines[i]);
    if (raw.trim() === '') continue;
    const indent = raw.match(/^ */)?.[0].length ?? 0;
    out.push({ indent, text: raw.trim(), no: i + 1 });
  }
  return out;
}

function pyTokenize(s: string): { type: string; value: string }[] {
  const toks: { type: string; value: string }[] = [];
  let i = 0;
  while (i < s.length) {
    const c = s[i];
    if (/\s/.test(c)) { i++; continue; }
    if (c === '#') break;
    if ((c === 'f' || c === 'F') && (s[i + 1] === '"' || s[i + 1] === "'")) {
      const quote = s[i + 1];
      let j = i + 2; let str = '';
      while (j < s.length && s[j] !== quote) {
        if (s[j] === '\\' && j + 1 < s.length) { str += decodePyEscape(s[j + 1]); j += 2; } else { str += s[j]; j++; }
      }
      toks.push({ type: 'fstr', value: str });
      i = j + 1;
      continue;
    }
    if ((c === 'b' || c === 'B') && (s[i + 1] === '"' || s[i + 1] === "'")) {
      const quote = s[i + 1];
      let j = i + 2; let str = '';
      while (j < s.length && s[j] !== quote) {
        if (s[j] === '\\' && j + 1 < s.length) {
          if (s[j + 1] === 'x' && j + 3 < s.length) {
            const hexVal = parseInt(s.slice(j + 2, j + 4), 16);
            str += String.fromCharCode(Number.isFinite(hexVal) ? hexVal : 0);
            j += 4;
          } else {
            str += decodePyEscape(s[j + 1]);
            j += 2;
          }
        } else { str += s[j]; j++; }
      }
      toks.push({ type: 'bytes', value: str });
      i = j + 1;
      continue;
    }
    if (c === '"' || c === "'") {
      const quote = c;
      let j = i + 1; let str = '';
      while (j < s.length && s[j] !== quote) {
        if (s[j] === '\\' && j + 1 < s.length) { str += decodePyEscape(s[j + 1]); j += 2; } else { str += s[j]; j++; }
      }
      toks.push({ type: 'str', value: str });
      i = j + 1;
      continue;
    }
    if (/[0-9]/.test(c)) {
      if (c === '0' && i + 1 < s.length && /[xXbBoO]/.test(s[i + 1])) {
        let j = i + 2;
        const baseCh = s[i + 1].toLowerCase();
        const re = baseCh === 'x' ? /[0-9a-fA-F_]/ : baseCh === 'b' ? /[01_]/ : /[0-7_]/;
        while (j < s.length && re.test(s[j])) j++;
        toks.push({ type: 'num', value: s.slice(i, j).replace(/_/g, '') });
        i = j; continue;
      }
      let j = i;
      while (j < s.length && /[0-9._]/.test(s[j])) j++;
      if (j < s.length && (s[j] === 'e' || s[j] === 'E')) {
        j++;
        if (j < s.length && (s[j] === '+' || s[j] === '-')) j++;
        while (j < s.length && /[0-9_]/.test(s[j])) j++;
      }
      toks.push({ type: 'num', value: s.slice(i, j).replace(/_/g, '') });
      i = j; continue;
    }
    if (/[A-Za-z_]/.test(c)) {
      let j = i;
      while (j < s.length && /[A-Za-z0-9_]/.test(s[j])) j++;
      toks.push({ type: 'id', value: s.slice(i, j) });
      i = j; continue;
    }
    const ops = ['//=', '**=', '<<=', '>>=', '**', '//', '==', '!=', '<=', '>=', '<<', '>>', '+=', '-=', '*=', '/=', '%=', '&=', '|=', '^='];
    let matched = false;
    for (const op of ops) {
      if (s.startsWith(op, i)) { toks.push({ type: 'op', value: op }); i += op.length; matched = true; break; }
    }
    if (matched) continue;
    toks.push({ type: 'op', value: c });
    i++;
  }
  return toks;
}

function parsePyNumberLiteral(raw: string): number {
  const s = raw.trim();
  if (/^0[xX]/.test(s)) return parseInt(s.slice(2), 16) || 0;
  if (/^0[bB]/.test(s)) return parseInt(s.slice(2), 2) || 0;
  if (/^0[oO]/.test(s)) return parseInt(s.slice(2), 8) || 0;
  const n = parseFloat(s);
  return Number.isFinite(n) ? n : 0;
}

function formatPyValue(v: any): string {
  if (v === true) return 'True';
  if (v === false) return 'False';
  if (v === null || v === undefined) return 'None';
  if (Array.isArray(v)) return '[' + v.map(formatPyValue).join(', ') + ']';
  if (v instanceof Uint8Array) return '[' + Array.from(v).join(', ') + ']';
  return String(v);
}

function formatPySpec(val: any, spec: string): string {
  const m = /^(?:([<>^])?([0 ]?)(\d*))?(?:\.(\d+))?([dfxXboes])?$/.exec(spec);
  if (!m) return formatPyValue(val);
  const align = m[1] || '';
  const padCh = m[2] === '0' ? '0' : ' ';
  const width = m[3] ? parseInt(m[3], 10) : 0;
  const prec = m[4] !== undefined ? parseInt(m[4], 10) : undefined;
  const type = m[5] || '';
  let out: string;
  const num = Number(val);
  if (type === 'f') {
    out = num.toFixed(prec ?? 6);
  } else if (type === 'd') {
    out = String(Math.trunc(num));
  } else if (type === 'x') {
    out = (num < 0 ? '-' + Math.abs(Math.trunc(num)).toString(16) : (Math.trunc(num) >>> 0).toString(16));
  } else if (type === 'X') {
    out = (num < 0 ? '-' + Math.abs(Math.trunc(num)).toString(16) : (Math.trunc(num) >>> 0).toString(16)).toUpperCase();
  } else if (type === 'b') {
    out = (num < 0 ? '-' + Math.abs(Math.trunc(num)).toString(2) : (Math.trunc(num) >>> 0).toString(2));
  } else if (type === 'o') {
    out = (num < 0 ? '-' + Math.abs(Math.trunc(num)).toString(8) : (Math.trunc(num) >>> 0).toString(8));
  } else if (type === 'e') {
    out = num.toExponential(prec ?? 6);
  } else {
    out = formatPyValue(val);
  }
  if (width > out.length) {
    const padLen = width - out.length;
    if (align === '<') out = out + ' '.repeat(padLen);
    else if (align === '^') {
      const l = Math.floor(padLen / 2);
      out = ' '.repeat(l) + out + ' '.repeat(padLen - l);
    } else if (padCh === '0' && (out.startsWith('-') || out.startsWith('+'))) {
      out = out[0] + '0'.repeat(padLen) + out.slice(1);
    } else {
      out = padCh.repeat(padLen) + out;
    }
  }
  return out;
}

class PyParser {
  toks: { type: string; value: string }[];
  pos = 0;
  constructor(toks: { type: string; value: string }[]) { this.toks = toks; }
  peek(o = 0) { return this.toks[this.pos + o]; }
  next() { return this.toks[this.pos++]; }
  parseExpr(): any { return this.parseOr(); }
  parseOr(): any {
    let left = this.parseAnd();
    while (this.peek() && this.peek().value === 'or') { this.next(); const r = this.parseAnd(); left = { type: 'BinOp', op: 'or', left, right: r }; }
    return left;
  }
  parseAnd(): any {
    let left = this.parseNot();
    while (this.peek() && this.peek().value === 'and') { this.next(); const r = this.parseNot(); left = { type: 'BinOp', op: 'and', left, right: r }; }
    return left;
  }
  parseNot(): any {
    if (this.peek() && this.peek().value === 'not') { this.next(); const o = this.parseNot(); return { type: 'UnaryOp', op: 'not', operand: o }; }
    return this.parseCmp();
  }
  parseCmp(): any {
    let left = this.parseBitOr();
    while (this.peek() && ['==','!=','<','>','<=','>=','in','is'].includes(this.peek().value)) {
      const op = this.next().value; const r = this.parseBitOr(); left = { type: 'BinOp', op, left, right: r };
    }
    return left;
  }
  parseBitOr(): any {
    let left = this.parseBitXor();
    while (this.peek() && this.peek().value === '|') {
      this.next(); const r = this.parseBitXor(); left = { type: 'BinOp', op: '|', left, right: r };
    }
    return left;
  }
  parseBitXor(): any {
    let left = this.parseBitAnd();
    while (this.peek() && this.peek().value === '^') {
      this.next(); const r = this.parseBitAnd(); left = { type: 'BinOp', op: '^', left, right: r };
    }
    return left;
  }
  parseBitAnd(): any {
    let left = this.parseShift();
    while (this.peek() && this.peek().value === '&') {
      this.next(); const r = this.parseShift(); left = { type: 'BinOp', op: '&', left, right: r };
    }
    return left;
  }
  parseShift(): any {
    let left = this.parseAdd();
    while (this.peek() && (this.peek().value === '<<' || this.peek().value === '>>')) {
      const op = this.next().value; const r = this.parseAdd(); left = { type: 'BinOp', op, left, right: r };
    }
    return left;
  }
  parseAdd(): any {
    let left = this.parseMul();
    while (this.peek() && (this.peek().value === '+' || this.peek().value === '-')) {
      const op = this.next().value; const r = this.parseMul(); left = { type: 'BinOp', op, left, right: r };
    }
    return left;
  }
  parseMul(): any {
    let left = this.parsePow();
    while (this.peek() && (this.peek().value === '*' || this.peek().value === '/' || this.peek().value === '%' || this.peek().value === '//')) {
      const op = this.next().value; const r = this.parsePow(); left = { type: 'BinOp', op, left, right: r };
    }
    return left;
  }
  parsePow(): any {
    const base = this.parseUnary();
    if (this.peek() && this.peek().value === '**') {
      this.next(); const exp = this.parseUnary(); return { type: 'BinOp', op: '**', left: base, right: exp };
    }
    return base;
  }
  parseUnary(): any {
    if (this.peek() && (this.peek().value === '-' || this.peek().value === '+' || this.peek().value === '~')) {
      const op = this.next().value; const o = this.parseUnary(); return { type: 'UnaryOp', op, operand: o };
    }
    return this.parsePostfix();
  }
  parsePostfix(): any {
    let expr = this.parsePrimary();
    while (true) {
      if (this.peek() && this.peek().value === '(') {
        this.next(); const args = this.parseArgs(); if (this.peek() && this.peek().value === ')') this.next();
        expr = { type: 'Call', callee: expr, args }; continue;
      }
      if (this.peek() && this.peek().value === '[') {
        this.next();
        let start: any = null;
        if (this.peek() && this.peek().value !== ':' && this.peek().value !== ']') {
          start = this.parseExpr();
        }
        if (this.peek() && this.peek().value === ':') {
          this.next();
          let stop: any = null;
          let step: any = null;
          if (this.peek() && this.peek().value !== ':' && this.peek().value !== ']') {
            stop = this.parseExpr();
          }
          if (this.peek() && this.peek().value === ':') {
            this.next();
            if (this.peek() && this.peek().value !== ']') {
              step = this.parseExpr();
            }
          }
          if (this.peek() && this.peek().value === ']') this.next();
          expr = { type: 'Slice', base: expr, start, stop, step };
          continue;
        }
        if (this.peek() && this.peek().value === ']') this.next();
        expr = { type: 'Index', base: expr, index: start }; continue;
      }
      if (this.peek() && this.peek().value === '.') {
        this.next(); const name = this.peek() ? this.next().value : '';
        expr = { type: 'Member', base: expr, name }; continue;
      }
      break;
    }
    return expr;
  }
  parseArgs(): any[] {
    const args: any[] = [];
    if (!this.peek() || this.peek().value === ')') return args;
    do {
      const e = this.parseExpr();
      if (this.peek() && this.peek().value === '=') {
        this.next(); const v = this.parseExpr();
        args.push({ type: 'KwArg', name: (e as any).name, value: v });
      } else {
        args.push(e);
      }
      if (this.peek() && this.peek().value === ',') this.next(); else break;
    } while (this.peek() && this.peek().value !== ')');
    return args;
  }
  parsePrimary(): any {
    const t = this.peek();
    if (!t) return { type: 'None' };
    if (t.type === 'num') { this.next(); return { type: 'Number', value: t.value }; }
    if (t.type === 'str') { this.next(); return { type: 'String', value: t.value }; }
    if (t.type === 'bytes') { this.next(); return { type: 'Bytes', value: t.value }; }
    if (t.type === 'fstr') { this.next(); return { type: 'FString', value: t.value }; }
    if (t.value === '(') {
      this.next();
      if (this.peek() && this.peek().value === ')') {
        this.next();
        return { type: 'List', items: [] };
      }
      const first = this.parseExpr();
      if (this.peek() && this.peek().value === ',') {
        const items = [first];
        while (this.peek() && this.peek().value === ',') {
          this.next();
          if (this.peek() && this.peek().value === ')') break;
          items.push(this.parseExpr());
        }
        if (this.peek() && this.peek().value === ')') this.next();
        return { type: 'List', items };
      }
      if (this.peek() && this.peek().value === ')') this.next();
      return first;
    }
    if (t.value === '[') {
      this.next();
      const items: any[] = [];
      while (this.peek() && this.peek().value !== ']') {
        items.push(this.parseExpr());
        if (this.peek() && this.peek().value === ',') this.next();
      }
      if (this.peek() && this.peek().value === ']') this.next();
      return { type: 'List', items };
    }
    if (t.value === '{') {
      this.next();
      const pairs: any[] = [];
      while (this.peek() && this.peek().value !== '}') {
        const k = this.parseExpr();
        if (this.peek() && this.peek().value === ':') this.next();
        const v = this.parseExpr();
        pairs.push({ key: k, value: v });
        if (this.peek() && this.peek().value === ',') this.next();
      }
      if (this.peek() && this.peek().value === '}') this.next();
      return { type: 'Dict', pairs };
    }
    if (t.type === 'id') {
      this.next();
      if (t.value === 'True') return { type: 'Bool', value: true };
      if (t.value === 'False') return { type: 'Bool', value: false };
      if (t.value === 'None') return { type: 'None' };
      return { type: 'Identifier', name: t.value };
    }
    this.next();
    return { type: 'Unknown', value: t.value };
  }
}

function parsePyBlock(lines: PyLine[], start: number, baseIndent: number): { stmts: any[]; i: number } {
  const stmts: any[] = [];
  let i = start;
  while (i < lines.length && lines[i].indent > baseIndent) {
    const line = lines[i];
    const indent = line.indent;
    const text = line.text;
    if (text.startsWith('def ')) {
      const m = text.match(/^def\s+(\w+)\s*\(([^)]*)\)\s*:/);
      const name = m ? m[1] : 'fn';
      const paramsStr = m ? m[2] : '';
      const params = paramsStr.trim() === '' ? [] : paramsStr.split(',').map((p) => p.trim()).filter(Boolean);
      i++;
      const sub = parsePyBlock(lines, i, indent);
      i = sub.i;
      stmts.push({ type: 'FuncDef', name, params, body: sub.stmts });
      continue;
    }
    if (text.startsWith('class ')) {
      const m = text.match(/^class\s+(\w+)(?:\(([^)]*)\))?\s*:/);
      const name = m ? m[1] : 'Cls';
      i++;
      const sub = parsePyBlock(lines, i, indent);
      i = sub.i;
      stmts.push({ type: 'ClassDef', name, body: sub.stmts });
      continue;
    }
    if (text.startsWith('if ')) {
      const m = text.match(/^if\s+(.+):\s*$/);
      const condStr = m ? m[1] : 'True';
      const cond = new PyParser(pyTokenize(condStr)).parseExpr();
      i++;
      const thenBlock = parsePyBlock(lines, i, indent);
      i = thenBlock.i;
      const branches: any[] = [{ cond, body: thenBlock.stmts }];
      let elseBody: any[] | null = null;
      while (i < lines.length && lines[i].indent === indent && (lines[i].text.startsWith('elif ') || lines[i].text === 'else:')) {
        if (lines[i].text.startsWith('elif ')) {
          const mm = lines[i].text.match(/^elif\s+(.+):\s*$/);
          const cstr = mm ? mm[1] : 'True';
          const cc = new PyParser(pyTokenize(cstr)).parseExpr();
          i++;
          const bb = parsePyBlock(lines, i, indent);
          i = bb.i;
          branches.push({ cond: cc, body: bb.stmts });
        } else if (lines[i].text === 'else:') {
          i++;
          const bb = parsePyBlock(lines, i, indent);
          i = bb.i;
          elseBody = bb.stmts;
          break;
        }
      }
      stmts.push({ type: 'If', branches, else: elseBody });
      continue;
    }
    if (text.startsWith('for ')) {
      const m = text.match(/^for\s+(\w+)\s+in\s+(.+):\s*$/);
      const varName = m ? m[1] : 'i';
      const iterStr = m ? m[2] : 'range(0)';
      const iterExpr = new PyParser(pyTokenize(iterStr)).parseExpr();
      i++;
      const sub = parsePyBlock(lines, i, indent);
      i = sub.i;
      stmts.push({ type: 'For', var: varName, iter: iterExpr, body: sub.stmts });
      continue;
    }
    if (text.startsWith('while ')) {
      const m = text.match(/^while\s+(.+):\s*$/);
      const condStr = m ? m[1] : 'True';
      const cond = new PyParser(pyTokenize(condStr)).parseExpr();
      i++;
      const sub = parsePyBlock(lines, i, indent);
      i = sub.i;
      stmts.push({ type: 'While', cond, body: sub.stmts });
      continue;
    }
    if (text.startsWith('try:')) {
      i++;
      const sub = parsePyBlock(lines, i, indent);
      i = sub.i;
      while (i < lines.length && lines[i].indent === indent && lines[i].text.startsWith('except')) {
        i++;
        const sub2 = parsePyBlock(lines, i, indent);
        i = sub2.i;
      }
      stmts.push({ type: 'Block', stmts: sub.stmts });
      continue;
    }
    if (text.startsWith('with ')) {
      i++;
      const sub = parsePyBlock(lines, i, indent);
      i = sub.i;
      stmts.push({ type: 'Block', stmts: sub.stmts });
      continue;
    }
    if (text.startsWith('import ') || text.startsWith('from ')) { i++; continue; }
    const parts = text.split(';').map((p) => p.trim()).filter(Boolean);
    for (const p of parts) {
      if (p === 'pass' || p === 'break' || p === 'continue') {
        stmts.push({ type: p === 'pass' ? 'Pass' : (p === 'break' ? 'Break' : 'Continue') });
        continue;
      }
      if (p.startsWith('return')) {
        const exprStr = p.slice(6).trim();
        const expr = exprStr ? new PyParser(pyTokenize(exprStr)).parseExpr() : null;
        stmts.push({ type: 'Return', expr });
        continue;
      }
      if (p.startsWith('raise ') || p.startsWith('assert ')) continue;
      const am = p.match(/^([A-Za-z_][\w\.\[\]\-]*)\s*(\+=|-=|\*=|\/\/=|\/=|%=|\*\*=|&=|\|=|\^=|<<=|>>=|=(?!=))\s*(.+)$/);
      if (am) {
        const targetStr = am[1];
        const op = am[2];
        const valStr = am[3];
        const target = new PyParser(pyTokenize(targetStr)).parseExpr();
        const value = new PyParser(pyTokenize(valStr)).parseExpr();
        stmts.push({ type: 'Assign', target, op, value });
        continue;
      }
      const expr = new PyParser(pyTokenize(p)).parseExpr();
      stmts.push({ type: 'ExprStmt', expr });
    }
    i++;
  }
  return { stmts, i };
}

export class MicroPythonEngine implements IMcuRuntime {
  readonly partId: string;
  private specs!: McuSpecs;
  private simTimeNs = 0;
  private loaded = false;
  private running = false;
  private haltedReason?: string;
  private hooks: McuBusHooks | null = null;
  private diagnostics: CompileDiagnostic[] = [];
  private program: any = null;
  private globalEnv: any = {};
  private functions = new Map<string, any>();
  private classes = new Map<string, any>();
  private gen: Generator<PyYield, void, unknown> | null = null;
  private suspended = false;
  private wakeTime = 0;
  private stepDeadline = 0;

  private pinValues = new Map<string, number>();
  private pwmDuty = new Map<string, number>();
  private pwmFreq = new Map<string, number>();
  private pinModes = new Map<string, string>();

  private serialRx: number[] = [];
  private serialTxBuffer = '';

  private flashUsedBytes = 0;
  private cycleCount = 0;
  private measuredIps = 0;
  private lastTelemetryNs = 0;
  private lastCycleCount = 0;

  private externalVoltages = new Map<string, number>();

  constructor(partId = 'mcu') { this.partId = partId; }

  load(files: ProjectFile[], specs: McuSpecs): CompileDiagnostic[] {
    this.specs = specs;
    this.haltedReason = undefined;
    this.diagnostics = [];
    const codeFiles = files.filter((f) => f.language !== 'json');
    const pyFile = codeFiles.find((f) => f.language === 'micropython' || /\.py$/i.test(f.name)) ?? codeFiles[0];
    if (!pyFile) {
      this.loaded = false; this.haltedReason = 'no source';
      return [{ line: 1, column: 1, severity: 'warning', message: 'No Python source found.', file: 'main' }];
    }
    this.functions.clear();
    this.classes.clear();
    const lines = splitLines(pyFile.content);
    const parsed = parsePyBlock(lines, 0, -1);
    this.program = { type: 'Program', stmts: parsed.stmts };
    for (const s of parsed.stmts) {
      if (s.type === 'FuncDef') this.functions.set(s.name, s);
      if (s.type === 'ClassDef') this.classes.set(s.name, s);
    }
    this.globalEnv = {};
    this.setupBuiltins();
    this.flashUsedBytes = pyFile.content.length;
    this.loaded = true;
    this.running = true;
    this.suspended = false;
    this.gen = null;
    this.simTimeNs = 0;
    this.pinValues.clear(); this.pwmDuty.clear(); this.pwmFreq.clear(); this.pinModes.clear();
    return this.diagnostics;
  }

  reset(): void {
    if (!this.loaded) return;
    this.simTimeNs = 0;
    this.suspended = false;
    this.gen = null;
    this.running = true;
    this.pinValues.clear(); this.pwmDuty.clear(); this.pwmFreq.clear(); this.pinModes.clear();
    this.serialRx = []; this.serialTxBuffer = '';
    this.cycleCount = 0; this.measuredIps = 0; this.lastTelemetryNs = 0; this.lastCycleCount = 0;
  }

  setupBuiltins(): void {
    const self = this;
    const g = this.globalEnv;
    const resolvePin = (raw: any) => self.resolvePin(raw);

    const makePin = (pin: any, mode?: any, pull?: any) => {
      const resolved = resolvePin(pin);
      if (mode === Pin.OUT) {
        self.pwmDuty.delete(resolved);
        self.pinModes.set(resolved, 'OUTPUT');
        if (!self.pinValues.has(resolved)) self.pinValues.set(resolved, 0);
      } else if (mode === Pin.IN) {
        self.pinValues.delete(resolved);
        self.pwmDuty.delete(resolved);
        self.pinModes.set(resolved, pull === Pin.PULL_UP ? 'INPUT_PULLUP' : 'INPUT');
      }
      const obj: any = { pin: resolved, mode, pull, _value: 0 };
      obj.value = (v?: any) => {
        if (v === undefined) {
          const ext = self.externalVoltages.get(obj.pin);
          if (ext !== undefined) return ext > self.specs.ioVoltage * 0.45 ? 1 : 0;
          if (self.pinModes.get(obj.pin) === 'INPUT_PULLUP') return 1;
          return self.pinValues.get(obj.pin) ?? 0;
        }
        self.pwmDuty.delete(obj.pin);
        self.pinValues.set(obj.pin, v ? 1 : 0);
        self.pinModes.set(obj.pin, 'OUTPUT');
        return v ? 1 : 0;
      };
      obj.on = () => obj.value(1);
      obj.off = () => obj.value(0);
      obj.toggle = () => obj.value(!(self.pinValues.get(obj.pin) ?? 0));
      obj.irq = (handler: any, trigger: any) => {};
      return obj;
    };
    const Pin: any = (pin: any, mode?: any, pull?: any) => makePin(pin, mode, pull);
    Pin.OUT = 1; Pin.IN = 0; Pin.PULL_UP = 2; Pin.PULL_DOWN = 3; Pin.OPEN_DRAIN = 4;
    g['Pin'] = Pin;

    const ADC = (pin: any) => {
      let resolved: string;
      if (typeof pin === 'number' && pin >= 0 && pin <= 3) {
        const aAlias = self.specs?.pinAliases?.[`A${pin}`];
        resolved = aAlias ? resolvePin(aAlias) : resolvePin(pin);
      } else {
        resolved = resolvePin(pin);
      }
      const obj: any = { pin: resolved };
      obj.read = () => {
        const ext = self.externalVoltages.get(obj.pin);
        const v = ext !== undefined ? ext : 0;
        const max = (1 << self.specs.adcBits) - 1;
        return Math.max(0, Math.min(max, Math.round((v / self.specs.adcVref) * max)));
      };
      obj.read_u16 = () => {
        const ext = self.externalVoltages.get(obj.pin);
        const v = ext !== undefined ? ext : 0;
        return Math.max(0, Math.min(65535, Math.round((v / self.specs.adcVref) * 65535)));
      };
      return obj;
    };
    g['ADC'] = ADC;

    const PWM = (pin: any, freq?: any, duty?: any) => {
      const obj: any = { pin: resolvePin(pin), _freq: freq ?? 1000 };
      obj.duty_u16 = (d: any) => {
        self.pwmDuty.set(obj.pin, Math.min(1, Math.max(0, d / 65535)));
        self.pwmFreq.set(obj.pin, obj._freq);
        self.pinModes.set(obj.pin, 'PWM');
      };
      obj.duty = (d: any) => obj.duty_u16((d / 1023) * 65535);
      obj.freq = (f?: any) => {
        if (f !== undefined) {
          obj._freq = Number(f) || 1000;
          self.pwmFreq.set(obj.pin, obj._freq);
        }
        return obj._freq;
      };
      obj.deinit = () => {
        self.pwmDuty.delete(obj.pin);
        self.pwmFreq.delete(obj.pin);
        self.pinModes.set(obj.pin, 'INPUT');
      };
      if (duty !== undefined) obj.duty(duty);
      return obj;
    };

    const I2C = (id: any, scl?: any, sda?: any, freq?: any) => {
      const obj: any = { id, scl, sda, freq: freq ?? 400000 };
      obj.scan = () => self.hooks?.i2cScan?.(true) ?? [];
      obj.writeto = (addr: any, data: any) => {
        const h = self.hooks; if (!h) return;
        h.i2cBeginTransmission(addr & 0x7f);
        for (const b of data) h.i2cWriteByte(addr & 0x7f, b & 0xff);
        h.i2cEndTransmission(addr & 0x7f);
      };
      obj.readfrom = (addr: any, n: any) => self.hooks?.i2cRequestFrom(addr & 0x7f, n) ?? [];
      obj.writeto_mem = (addr: any, memaddr: any, data: any) => {
        const h = self.hooks; if (!h) return;
        h.i2cBeginTransmission(addr & 0x7f);
        h.i2cWriteByte(addr & 0x7f, memaddr & 0xff);
        for (const b of data) h.i2cWriteByte(addr & 0x7f, b & 0xff);
        h.i2cEndTransmission(addr & 0x7f);
      };
      obj.readfrom_mem = (addr: any, memaddr: any, n: any) => {
        const h = self.hooks; if (!h) return [];
        h.i2cBeginTransmission(addr & 0x7f);
        h.i2cWriteByte(addr & 0x7f, memaddr & 0xff);
        h.i2cEndTransmission(addr & 0x7f);
        return h.i2cRequestFrom(addr & 0x7f, n) ?? [];
      };
      return obj;
    };
    const SPI = (id: any, baudrate?: any, polarity?: any, phase?: any, sck?: any, mosi?: any, miso?: any) => {
      const csPin = self.specs.defaultSpi?.cs ?? 'GP5';
      const obj: any = { id, baudrate, polarity, phase, sck, mosi, miso };
      obj.write = (buf: any) => {
        if (typeof buf === 'number') return self.hooks?.spiTransfer(csPin, buf & 0xff) ?? 0xff;
        if (typeof buf === 'string') {
          for (let i = 0; i < buf.length; i++) self.hooks?.spiTransfer(csPin, buf.charCodeAt(i) & 0xff);
          return buf.length;
        }
        if (Array.isArray(buf) || buf instanceof Uint8Array) {
          for (let i = 0; i < buf.length; i++) self.hooks?.spiTransfer(csPin, Number(buf[i]) & 0xff);
          return buf.length;
        }
        return 0;
      };
      obj.read = (n?: any, writeByte = 0) => {
        if (n === undefined) return self.hooks?.spiTransfer(csPin, writeByte & 0xff) ?? 0xff;
        const count = Math.max(0, Math.trunc(Number(n) || 0));
        const res: number[] = [];
        for (let i = 0; i < count; i++) res.push(self.hooks?.spiTransfer(csPin, writeByte & 0xff) ?? 0xff);
        return res;
      };
      obj.write_readinto = (tx: any, rx: any) => {
        const len = Math.min(tx?.length ?? 0, rx?.length ?? 0);
        for (let i = 0; i < len; i++) {
          const b = typeof tx === 'string' ? tx.charCodeAt(i) : Number(tx[i]);
          rx[i] = self.hooks?.spiTransfer(csPin, b & 0xff) ?? 0xff;
        }
      };
      return obj;
    };
    const UART = (id: any, baudrate?: any, tx?: any, rx?: any) => {
      const obj: any = { id, baud: baudrate ?? 9600, tx, rx };
      obj.write = (data: any) => {
        let s = '';
        if (typeof data === 'string') s = data;
        else if (Array.isArray(data) || data instanceof Uint8Array) {
          for (let i = 0; i < data.length; i++) s += String.fromCharCode(Number(data[i]) & 0xff);
        } else s = String.fromCharCode(Number(data) & 0xff);
        self.serialTxBuffer += s; self.flushSerial();
        return s.length;
      };
      obj.read = (n?: any) => {
        if (n === undefined) return self.serialRx.length ? self.serialRx.shift()! : -1;
        const count = Math.max(0, Math.trunc(Number(n) || 0));
        let out = '';
        for (let i = 0; i < count && self.serialRx.length; i++) out += String.fromCharCode(self.serialRx.shift()!);
        return out;
      };
      obj.any = () => self.serialRx.length;
      obj.readline = () => {
        if (!self.serialRx.length) return '';
        let out = '';
        while (self.serialRx.length) {
          const b = self.serialRx.shift()!;
          out += String.fromCharCode(b);
          if (b === 10) break;
        }
        return out;
      };
      return obj;
    };

    const machine: any = {
      Pin: Pin,
      ADC: ADC,
      PWM: PWM,
      I2C: I2C,
      SPI: SPI,
      UART: UART,
      unique_id: () => new Uint8Array([0xde, 0xad, 0xbe, 0xef]),
      reset: () => {},
      freq: () => self.specs.clockHz,
      idle: () => {},
      disable_irq: () => {},
      enable_irq: () => {},
    };
    g['machine'] = machine;

    const time: any = {
      sleep: (s: any) => {},
      sleep_ms: (ms: any) => {},
      sleep_us: (us: any) => {},
      ticks_ms: () => Math.floor(self.simTimeNs / 1e6),
      ticks_us: () => Math.floor(self.simTimeNs / 1e3),
      ticks_diff: (a: any, b: any) => a - b,
      time: () => Math.floor(self.simTimeNs / 1e9),
    };
    g['time'] = time;
    g['utime'] = time;

    // print
    g['print'] = (...args: any[]) => {
      const line = args.map(formatPyValue).join(' ') + '\n';
      self.serialTxBuffer += line;
      self.flushSerial();
    };

    g['len'] = (x: any) => (x && typeof x.length === 'number') ? x.length : 0;
    g['range'] = (...args: any[]) => {
      let start = 0, stop = 0, step = 1;
      if (args.length === 1) { stop = args[0]; }
      else if (args.length === 2) { start = args[0]; stop = args[1]; }
      else if (args.length >= 3) { start = args[0]; stop = args[1]; step = args[2]; }
      if (step === 0 || !Number.isFinite(step)) return [];
      const arr: number[] = [];
      if (step > 0) for (let i = start; i < stop && arr.length < 100000; i += step) arr.push(i);
      else for (let i = start; i > stop && arr.length < 100000; i += step) arr.push(i);
      return arr;
    };
    g['int'] = (x: any, base?: any) => {
      if (typeof x === 'boolean') return x ? 1 : 0;
      if (typeof x === 'number') return Math.trunc(x);
      return parseInt(String(x), base ?? 10) || 0;
    };
    g['float'] = (x: any) => parseFloat(x) || 0;
    g['str'] = (x: any) => formatPyValue(x);
    g['bool'] = (x: any) => !!x;
    g['list'] = (x: any) => Array.isArray(x) ? [...x] : (typeof x === 'string' ? [...x] : []);
    g['bytes'] = (x: any) => {
      if (Array.isArray(x) || x instanceof Uint8Array) return new Uint8Array(x);
      if (typeof x === 'string') return new Uint8Array(Array.from(x, (c) => c.charCodeAt(0) & 0xff));
      if (typeof x === 'number') return new Uint8Array(Math.max(0, Math.trunc(x)));
      return new Uint8Array(0);
    };
    g['bytearray'] = g['bytes'];
    g['dict'] = () => ({});
    g['min'] = (...a: any[]) => (a.length === 1 && Array.isArray(a[0]) ? Math.min(...a[0]) : Math.min(...a));
    g['max'] = (...a: any[]) => (a.length === 1 && Array.isArray(a[0]) ? Math.max(...a[0]) : Math.max(...a));
    g['abs'] = (x: any) => Math.abs(x);
    g['round'] = (x: any, n?: any) => {
      const f = n ? Math.pow(10, n) : 1;
      return Math.round(x * f) / f;
    };
    g['sum'] = (x: any) => Array.isArray(x) ? x.reduce((a: any, b: any) => a + b, 0) : 0;
    g['sorted'] = (x: any) => Array.isArray(x)
      ? [...x].sort((a, b) => (typeof a === 'number' && typeof b === 'number' ? a - b : String(a).localeCompare(String(b))))
      : [];
    g['enumerate'] = (x: any) => Array.isArray(x) ? x.map((v: any, i: number) => [i, v]) : [];
    g['map'] = (fn: any, it: any) => Array.isArray(it) ? it.map((v: any) => self.callPyCallable(fn, [v])) : [];
    g['filter'] = (fn: any, it: any) => Array.isArray(it) ? it.filter((v: any) => self.callPyCallable(fn, [v])) : [];
    g['True'] = true; g['False'] = false; g['None'] = null;

    // neopixel
    const NeoPixel = (pin: any, n: any) => {
      const obj: any = { pin: resolvePin(pin), n, buf: new Uint8Array(n * 3) };
      obj.__setitem__ = (i: any, c: any) => {
        const r = Array.isArray(c) ? c[0] : (c >> 16) & 0xff;
        const gg = Array.isArray(c) ? c[1] : (c >> 8) & 0xff;
        const b = Array.isArray(c) ? c[2] : c & 0xff;
        if (i >= 0 && i < obj.n) { obj.buf[i*3] = gg; obj.buf[i*3+1] = r; obj.buf[i*3+2] = b; }
      };
      obj.fill = (c: any) => { for (let i = 0; i < obj.n; i++) obj.__setitem__(i, c); };
      obj.write = () => self.hooks?.neoPixelShow(obj.pin, obj.buf);
      return obj;
    };
    // support np[0] = (r,g,b) via proxy? Python __setitem__; our evaluator handles Index assignment by calling base[idx]=value, not __setitem__. 
    // We'll wrap arrays? For neopixel, base is object not array. Index assignment to object property numeric won't trigger. 
    // To support, make neopixel object an array-like Proxy.
    const makeNeo = (pin: any, n: any) => {
      const buf = new Uint8Array(n * 3);
      const obj: any = { pin: resolvePin(pin), n, buf };
      const proxy = new Proxy(obj, {
        set(target, prop, value) {
          if (typeof prop === 'string' && /^\d+$/.test(prop)) {
            const i = parseInt(prop, 10);
            const r = Array.isArray(value) ? value[0] : (value >> 16) & 0xff;
            const gg = Array.isArray(value) ? value[1] : (value >> 8) & 0xff;
            const b = Array.isArray(value) ? value[2] : value & 0xff;
            if (i >= 0 && i < n) { buf[i*3] = gg; buf[i*3+1] = r; buf[i*3+2] = b; }
            return true;
          }
          target[prop as any] = value;
          return true;
        },
        get(target, prop) {
          if (prop === 'write') return () => self.hooks?.neoPixelShow(resolvePin(pin), buf);
          if (prop === 'fill') return (c: any) => { for (let i = 0; i < n; i++) (proxy as any)[i] = c; };
          if (prop === 'buf') return buf;
          return target[prop as any];
        },
      });
      return proxy;
    };
    const neopixel: any = { NeoPixel: makeNeo };
    g['neopixel'] = neopixel;

    // dht
    const DHT22 = (pin: any) => {
      const obj: any = { pin: resolvePin(pin) };
      obj.measure = () => {};
      obj.temperature = () => { const r = self.hooks?.dhtRead(obj.pin, 'DHT22'); return r && r.ok ? r.tempC : 0; };
      obj.humidity = () => { const r = self.hooks?.dhtRead(obj.pin, 'DHT22'); return r && r.ok ? r.humidity : 0; };
      return obj;
    };
    const DHT11 = (pin: any) => {
      const obj: any = { pin: resolvePin(pin) };
      obj.measure = () => {};
      obj.temperature = () => { const r = self.hooks?.dhtRead(obj.pin, 'DHT11'); return r && r.ok ? r.tempC : 0; };
      obj.humidity = () => { const r = self.hooks?.dhtRead(obj.pin, 'DHT11'); return r && r.ok ? r.humidity : 0; };
      return obj;
    };
    const dht: any = { DHT22, DHT11 };
    g['dht'] = dht;

    // machine module exports also exposed directly for `from machine import ...`
    g['ADC'] = ADC;
    g['PWM'] = PWM;
    g['I2C'] = I2C;
    g['SPI'] = SPI;
    g['UART'] = UART;
    g['sleep'] = time.sleep;
    g['sleep_ms'] = time.sleep_ms;
    g['sleep_us'] = time.sleep_us;

    const SSD1306_I2C = (width: any, height: any, i2c: any, addr?: any) => {
      const w = width || 128; const h = height || 64;
      const a = (addr ?? 0x3c) & 0x7f;
      const buf = new Uint8Array(w * h / 8);
      const obj: any = { width: w, height: h, i2c, addr: a, buf };
      obj.fill = (c: any) => { buf.fill(c ? 0xff : 0); };
      obj.pixel = (x: any, y: any, c?: any) => {
        x = x | 0; y = y | 0;
        if (x < 0 || y < 0 || x >= w || y >= h) return;
        const idx = (y >> 3) * w + x;
        const bit = 1 << (y & 7);
        if (c) buf[idx] |= bit; else buf[idx] &= ~bit;
      };
      obj.text = (s: any, x: any, y: any) => {
        drawText5x7(String(s ?? ''), x | 0, y | 0, (px, py, on) => {
          if (px < 0 || py < 0 || px >= w || py >= h) return;
          const idx = (py >> 3) * w + px;
          const bit = 1 << (py & 7);
          if (on) buf[idx] |= bit;
        });
      };
      obj.show = () => {
        if (!i2c) return;
        i2c.writeto(a, [0x00, 0x20, 0x00, 0x21, 0, w - 1, 0x22, 0, (h >> 3) - 1, 0xaf]);
        let offset = 0;
        const chunk = 16;
        while (offset < buf.length) {
          const slice = [0x40];
          for (let j = 0; j < chunk && offset + j < buf.length; j++) slice.push(buf[offset + j]);
          i2c.writeto(a, slice);
          offset += chunk;
        }
      };
      return obj;
    };
    g['SSD1306_I2C'] = SSD1306_I2C;

    // ssd1306 module
    g['ssd1306'] = { SSD1306_I2C };
  }

  callPyCallable(fn: any, args: any[]): any {
    if (fn && fn.__func) {
      // synchronous-ish
      const gen = this.callPyFunction(fn.decl, args, null, {});
      return this.runGeneratorSync(gen);
    }
    if (typeof fn === 'function') return fn.apply(null, args);
    return 0;
  }

  private *callPyFunction(decl: any, args: any[], thisObj: any, kwargs: Record<string, any> = {}): Generator<PyYield, any, unknown> {
    const env: any = Object.create(this.globalEnv);
    if (thisObj && thisObj !== this.globalEnv) env['self'] = thisObj;
    const params = decl.params || [];
    for (let i = 0; i < params.length; i++) {
      const p = (params[i] + '').trim();
      let name = p;
      let defaultVal: any = undefined;
      if (p.includes('=')) {
        const eqIdx = p.indexOf('=');
        name = p.slice(0, eqIdx).trim();
        const defSrc = p.slice(eqIdx + 1).trim();
        try {
          const defAst = new PyParser(pyTokenize(defSrc)).parseExpr();
          defaultVal = yield* this.evalExpr(defAst, this.globalEnv);
        } catch {
          defaultVal = undefined;
        }
      }
      if (kwargs[name] !== undefined) env[name] = kwargs[name];
      else if (i < args.length) env[name] = args[i];
      else env[name] = defaultVal;
    }
    try {
      if (decl.body) yield* this.execBlock(decl.body, env);
    } catch (e: any) {
      if (e && e.__return) return e.value;
      throw e;
    }
    return undefined;
  }

  private *execBlock(stmts: any[], env: any): Generator<PyYield, void, unknown> {
    // Python blocks (if/for/while/try/with) execute in the enclosing scope; only def creates a new scope.
    for (const s of stmts || []) yield* this.execStmt(s, env);
  }

  private *execStmt(node: any, env: any): Generator<PyYield, void, unknown> {
    if (!node) return;
    switch (node.type) {
      case 'Block': {
        for (const s of node.stmts || []) yield* this.execStmt(s, env);
        return;
      }
      case 'FuncDef': {
        const fnObj = { __func: true, decl: node, closure: env };
        env[node.name] = fnObj;
        this.globalEnv[node.name] = fnObj;
        return;
      }
      case 'ClassDef': {
        this.classes.set(node.name, node);
        const cls = function (this: any) { this.__class = node.name; };
        for (const m of node.body) {
          if (m.type === 'FuncDef') {
            cls.prototype[m.name] = function (this: any, ...a: any[]) { return undefined; };
          }
        }
        this.globalEnv[node.name] = cls;
        return;
      }
      case 'If': {
        let done = false;
        for (const b of node.branches) {
          const c = yield* this.evalExpr(b.cond, env);
          if (c) { yield* this.execBlock(b.body, env); done = true; break; }
        }
        if (!done && node.else) yield* this.execBlock(node.else, env);
        return;
      }
      case 'For': {
        const iter = yield* this.evalExpr(node.iter, env);
        const arr = Array.isArray(iter) ? iter : (iter && typeof iter[Symbol.iterator] === 'function' ? [...iter] : []);
        for (const val of arr) {
          env[node.var] = val;
          try {
            yield* this.execBlock(node.body, env);
          } catch (e: any) {
            if (e && e.__break) break;
            if (e && e.__continue) continue;
            throw e;
          }
          if (nowMs() > this.stepDeadline) yield { type: 'budget' };
        }
        return;
      }
      case 'While': {
        while (yield* this.evalExpr(node.cond, env)) {
          try { yield* this.execBlock(node.body, env); }
          catch (e: any) { if (e && e.__break) break; if (e && e.__continue) continue; throw e; }
          if (nowMs() > this.stepDeadline) yield { type: 'budget' };
        }
        return;
      }
      case 'Return': {
        const v = node.expr ? (yield* this.evalExpr(node.expr, env)) : undefined;
        throw { __return: true, value: v };
      }
      case 'Break': throw { __break: true };
      case 'Continue': throw { __continue: true };
      case 'Pass': return;
      case 'Assign': {
        const rhs = yield* this.evalExpr(node.value, env);
        const t = node.target;
        if (t.type === 'Identifier') {
          const cur = env[t.name] ?? 0;
          const val = this.applyAssign(node.op, cur, rhs);
          env[t.name] = val;
          return;
        }
        if (t.type === 'Index') {
          const base = yield* this.evalExpr(t.base, env);
          let idx = yield* this.evalExpr(t.index, env);
          if (typeof idx === 'number' && idx < 0 && base && typeof base.length === 'number') idx += base.length;
          const cur = base ? base[idx] : 0;
          const val = this.applyAssign(node.op, cur, rhs);
          if (base) base[idx] = val;
          return;
        }
        if (t.type === 'Member') {
          const base = yield* this.evalExpr(t.base, env);
          const name = t.name;
          const cur = base ? base[name] : 0;
          const val = this.applyAssign(node.op, cur, rhs);
          if (base) base[name] = val;
          return;
        }
        return;
      }
      case 'ExprStmt': {
        yield* this.evalExpr(node.expr, env);
        return;
      }
      default: return;
    }
  }

  private applyAssign(op: string, cur: any, rhs: any): any {
    if (op === '=') return rhs;
    if (op === '+=') return cur + rhs;
    if (op === '-=') return cur - rhs;
    if (op === '*=') return cur * rhs;
    if (op === '/=') return rhs === 0 ? cur : cur / rhs;
    if (op === '//=') return rhs === 0 ? cur : Math.floor(cur / rhs);
    if (op === '%=') return rhs === 0 ? cur : cur % rhs;
    if (op === '**=') return Math.pow(cur, rhs);
    if (op === '&=') return cur & rhs;
    if (op === '|=') return cur | rhs;
    if (op === '^=') return cur ^ rhs;
    if (op === '<<=') return cur << rhs;
    if (op === '>>=') return cur >> rhs;
    return rhs;
  }

  private *evalExpr(node: any, env: any): Generator<PyYield, any, unknown> {
    if (!node) return undefined;
    switch (node.type) {
      case 'Number': return parsePyNumberLiteral(node.value);
      case 'String': return node.value;
      case 'Bytes': return new Uint8Array(Array.from(String(node.value ?? ''), (ch) => ch.charCodeAt(0) & 0xff));
      case 'FString': {
        const tmpl = String(node.value ?? '');
        let out = '';
        let idx = 0;
        while (idx < tmpl.length) {
          if (tmpl[idx] === '{' && tmpl[idx + 1] === '{') { out += '{'; idx += 2; continue; }
          if (tmpl[idx] === '}' && tmpl[idx + 1] === '}') { out += '}'; idx += 2; continue; }
          if (tmpl[idx] === '{') {
            let depth = 1;
            let end = idx + 1;
            let inQ: string | null = null;
            let topColon = -1;
            while (end < tmpl.length && depth > 0) {
              const ch = tmpl[end];
              if (inQ) {
                if (ch === '\\') { end += 2; continue; }
                if (ch === inQ) inQ = null;
              } else {
                if (ch === "'" || ch === '"') inQ = ch;
                else if (ch === '{' || ch === '[' || ch === '(') depth++;
                else if (ch === '}' || ch === ']' || ch === ')') depth--;
                else if (ch === ':' && depth === 1 && topColon < 0) topColon = end;
              }
              end++;
            }
            if (depth === 0) {
              const closeIdx = end - 1;
              const exprSrc = (topColon >= 0 ? tmpl.slice(idx + 1, topColon) : tmpl.slice(idx + 1, closeIdx)).trim();
              const spec = topColon >= 0 ? tmpl.slice(topColon + 1, closeIdx).trim() : '';
              const exprAst = new PyParser(pyTokenize(exprSrc)).parseExpr();
              const val = yield* this.evalExpr(exprAst, env);
              out += spec ? formatPySpec(val, spec) : formatPyValue(val);
              idx = closeIdx + 1;
              continue;
            }
          }
          out += tmpl[idx++];
        }
        return out;
      }
      case 'Bool': return node.value;
      case 'None': return null;
      case 'List': {
        const arr: any[] = [];
        for (const it of node.items) arr.push(yield* this.evalExpr(it, env));
        return arr;
      }
      case 'Dict': {
        const obj: any = {};
        for (const p of node.pairs) {
          const k = yield* this.evalExpr(p.key, env);
          const v = yield* this.evalExpr(p.value, env);
          obj[k] = v;
        }
        return obj;
      }
      case 'Identifier': {
        let cur = env;
        while (cur && cur !== Object.prototype) {
          if (Object.prototype.hasOwnProperty.call(cur, node.name)) return cur[node.name];
          cur = Object.getPrototypeOf(cur);
        }
        if (Object.prototype.hasOwnProperty.call(this.globalEnv, node.name)) return this.globalEnv[node.name];
        return 0;
      }
      case 'UnaryOp': {
        const v = yield* this.evalExpr(node.operand, env);
        if (node.op === '-') return -v;
        if (node.op === '+') return +v;
        if (node.op === '~') return ~v;
        if (node.op === 'not') return !v;
        return v;
      }
      case 'BinOp': {
        const op = node.op;
        if (op === 'and') {
          const l = yield* this.evalExpr(node.left, env);
          if (!l) return l;
          return yield* this.evalExpr(node.right, env);
        }
        if (op === 'or') {
          const l = yield* this.evalExpr(node.left, env);
          if (l) return l;
          return yield* this.evalExpr(node.right, env);
        }
        const l = yield* this.evalExpr(node.left, env);
        const r = yield* this.evalExpr(node.right, env);
        switch (op) {
          case '+': return (typeof l === 'string' || typeof r === 'string') ? String(l) + String(r) : (Array.isArray(l) && Array.isArray(r) ? [...l, ...r] : l + r);
          case '-': return l - r;
          case '*': return typeof l === 'string' && typeof r === 'number' ? l.repeat(Math.max(0, Math.trunc(r))) : l * r;
          case '/': return r === 0 ? 0 : l / r;
          case '//': return r === 0 ? 0 : Math.floor(l / r);
          case '%': return r === 0 ? 0 : ((l % r) + r) % r;
          case '**': return Math.pow(l, r);
          case '&': return l & r;
          case '|': return l | r;
          case '^': return l ^ r;
          case '<<': return l << r;
          case '>>': return l >> r;
          case '==': return l == r;
          case '!=': return l != r;
          case '<': return l < r;
          case '>': return l > r;
          case '<=': return l <= r;
          case '>=': return l >= r;
          case 'is': return l === r;
          case 'in': return Array.isArray(r) ? r.includes(l) : (typeof r === 'string' ? r.includes(String(l)) : (r && typeof r === 'object' ? Object.prototype.hasOwnProperty.call(r, l) : false));
        }
        return 0;
      }
      case 'Slice': {
        const base = yield* this.evalExpr(node.base, env);
        const rawStart = node.start !== null ? (yield* this.evalExpr(node.start, env)) : null;
        const rawStop = node.stop !== null ? (yield* this.evalExpr(node.stop, env)) : null;
        const rawStep = node.step !== null ? (yield* this.evalExpr(node.step, env)) : 1;
        const step = Number(rawStep) || 1;
        if (!base || typeof base.length !== 'number') return [];
        const len = base.length;
        const normIdx = (v: any, def: number) => {
          if (v === null || v === undefined) return def;
          let n = Math.trunc(Number(v));
          if (n < 0) n += len;
          return Math.max(step > 0 ? 0 : -1, Math.min(len, n));
        };
        const start = normIdx(rawStart, step > 0 ? 0 : len - 1);
        const stop = normIdx(rawStop, step > 0 ? len : -1);
        if (typeof base === 'string') {
          let res = '';
          if (step > 0) for (let k = start; k < stop; k += step) res += base[k];
          else for (let k = start; k > stop; k += step) res += base[k];
          return res;
        }
        const res: any[] = [];
        if (step > 0) for (let k = start; k < stop; k += step) res.push(base[k]);
        else for (let k = start; k > stop; k += step) res.push(base[k]);
        return res;
      }
      case 'Index': {
        const base = yield* this.evalExpr(node.base, env);
        let idx = yield* this.evalExpr(node.index, env);
        if (typeof idx === 'number' && idx < 0 && base && typeof base.length === 'number') idx += base.length;
        if (base && base[idx] !== undefined) return base[idx];
        return 0;
      }
      case 'Member': {
        const base = yield* this.evalExpr(node.base, env);
        if (base === null || base === undefined) return 0;
        const name = node.name;
        if (base[name] !== undefined) return base[name];
        return 0;
      }
      case 'Call': {
        const callee = node.callee;
        const args: any[] = [];
        const kwargs: Record<string, any> = {};
        for (const a of node.args) {
          if (a.type === 'KwArg') { kwargs[a.name] = yield* this.evalExpr(a.value, env); }
          else args.push(yield* this.evalExpr(a, env));
        }
        if (callee.type === 'Identifier') {
          const name = callee.name;
          if (name === 'sleep') { const s = args[0] ?? 0; yield { type: 'delay', ms: s * 1000 }; return null; }
          if (name === 'sleep_ms') { const ms = args[0] ?? 0; yield { type: 'delay', ms }; return null; }
          if (name === 'sleep_us') { const us = args[0] ?? 0; yield { type: 'delay', us }; return null; }
          if (name === 'print') {
            const sep = kwargs['sep'] !== undefined ? String(kwargs['sep']) : ' ';
            const end = kwargs['end'] !== undefined ? String(kwargs['end']) : '\n';
            this.serialTxBuffer += args.map(formatPyValue).join(sep) + end;
            this.flushSerial();
            return null;
          }
          if (Object.prototype.hasOwnProperty.call(this.globalEnv, name) && typeof this.globalEnv[name] === 'function') {
            return this.globalEnv[name].apply(null, args);
          }
          const fn = this.globalEnv[name];
          if (fn && fn.__func) {
            return yield* this.callPyFunction(fn.decl, args, null, kwargs);
          }
          if (this.classes.has(name)) {
            const inst = this.createPyInstance(name, args, kwargs);
            return inst;
          }
          return 0;
        }
        if (callee.type === 'Member') {
          const base = yield* this.evalExpr(callee.base, env);
          const name = callee.name;
          // delay handling for time module
          if (base === this.globalEnv['time'] || base === this.globalEnv['utime']) {
            if (name === 'sleep') { const s = args[0] ?? 0; yield { type: 'delay', ms: s * 1000 }; return null; }
            if (name === 'sleep_ms') { const ms = args[0] ?? 0; yield { type: 'delay', ms }; return null; }
            if (name === 'sleep_us') { const us = args[0] ?? 0; yield { type: 'delay', us }; return null; }
          }
          if (typeof base === 'string' && name === 'format') {
            let idx = 0;
            return String(base).replace(/\{\}/g, () => (idx < args.length ? String(args[idx++]) : ''));
          }
          if (base && typeof base[name] === 'function') {
            return base[name].apply(base, args);
          }
          if (base && base[name] && base[name].__func) {
            return yield* this.callPyFunction(base[name].decl, args, base, kwargs);
          }
          return 0;
        }
        const fn = yield* this.evalExpr(callee, env);
        if (fn && fn.__func) return yield* this.callPyFunction(fn.decl, args, env, kwargs);
        if (typeof fn === 'function') return fn.apply(null, args);
        return 0;
      }
      case 'KwArg': {
        return yield* this.evalExpr(node.value, env);
      }
      default: return 0;
    }
  }

  private *createPyInstance(className: string, args: any[], kwargs: any): Generator<PyYield, any, unknown> {
    const inst: any = { __class: className };
    const cls = this.classes.get(className);
    if (cls) {
      for (const m of cls.body) {
        if (m.type === 'FuncDef') {
          inst[m.name] = { __func: true, decl: m, closure: inst };
        }
      }
    }
    const init = inst['__init__'] || inst['init'];
    if (init && init.__func) {
      yield* this.callPyFunction(init.decl, args, inst, kwargs);
    }
    return inst;
  }

  private runGeneratorSync(gen: Generator<any, any, unknown>): any {
    let result: any;
    while (true) {
      const r = gen.next();
      if (r.done) { result = r.value; break; }
      const y = r.value;
      if (y && (y.type === 'delay' || y.type === 'budget')) break;
    }
    return result;
  }

  resolvePin(raw: any): string {
    if (raw && typeof raw === 'object' && 'pin' in raw) raw = raw.pin;
    const text = String(raw).trim();
    const upper = text.toUpperCase();
    const alias = (this.specs?.pinAliases?.[text] ?? this.specs?.pinAliases?.[upper]) as any;
    if (alias && String(alias).toUpperCase() !== upper) {
      const r = this.resolvePin(alias);
      if (r) return r;
    }
    // extract trailing number
    const m = upper.match(/(\d+)\s*$/);
    if (m) return String(parseInt(m[1], 10));
    return upper;
  }

  flushSerial(): void {
    if (!this.serialTxBuffer) return;
    const text = this.serialTxBuffer;
    this.serialTxBuffer = '';
    this.hooks?.onSerialTx(text);
  }

  stepTimeNs(dtNs: number, externalPinVoltages: Map<string, number>, hooks: McuBusHooks): void {
    this.hooks = hooks;
    const norm = new Map<string, number>();
    for (const [k, v] of externalPinVoltages) {
      // Never let power/ground pins (GND1..GND8, 3V3, 5V, VIN, etc.) clobber numeric GPIO keys!
      if (/^(GND|VSS|3V3|3\.3V|5V|VBUS|VIN|VSYS|VCC|VDD|RAW|EN|RST|RESET|AREF|IOREF|RUN|3V3_EN)/i.test(k)) {
        continue;
      }
      norm.set(this.resolvePin(k), v);
    }
    this.externalVoltages = norm;

    const dt = Math.max(0, Math.min(dtNs, 500_000_000));
    this.simTimeNs += dt;
    this.stepDeadline = nowMs() + 8;

    if (this.suspended) {
      if (this.simTimeNs < this.wakeTime) return;
      this.suspended = false;
    }
    if (!this.loaded) return;

    if (!this.gen) this.gen = this.runProgram();

    while (true) {
      let r: IteratorResult<PyYield, void>;
      try { r = this.gen.next(); }
      catch (err) { this.running = false; this.haltedReason = `runtime error: ${err instanceof Error ? err.message : String(err)}`; this.gen = null; break; }
      if (r.done) { this.gen = null; this.running = false; this.haltedReason = 'program ended'; break; }
      const y = r.value;
      if (y && y.type === 'delay') {
        const ms = y.ms ?? 0; const us = y.us ?? 0;
        this.wakeTime = this.simTimeNs + ms * 1e6 + us * 1e3;
        this.suspended = true;
        break;
      }
      if (y && y.type === 'budget') break;
    }
    this.flushSerial();
    const telDt = this.simTimeNs - this.lastTelemetryNs;
    if (telDt > 50_000_000) {
      const dCycles = this.cycleCount - this.lastCycleCount;
      this.measuredIps = Math.round((dCycles / telDt) * 1e9);
      this.lastTelemetryNs = this.simTimeNs;
      this.lastCycleCount = this.cycleCount;
    }
  }

  private *runProgram(): Generator<PyYield, void, unknown> {
    if (this.program) {
      for (const s of this.program.stmts) yield* this.execStmt(s, this.globalEnv);
    }
    while (true) {
      this.cycleCount++;
      yield { type: 'budget' };
    }
  }

  getPinOutputs(): Map<string, McuPinOutput> {
    const out = new Map<string, McuPinOutput>();
    const pins = new Set<string>();
    for (const p of this.pinValues.keys()) pins.add(p);
    for (const p of this.pwmDuty.keys()) pins.add(p);
    for (let i = 0; i <= 40; i++) pins.add(String(i));
    for (const p of pins) {
      const m = this.pinModes.get(p);
      const isPwm = m === 'PWM' || (m === undefined && this.pwmDuty.has(p));
      const isOutput = isPwm || m === 'OUTPUT' || (m === undefined && this.pinValues.has(p));
      const duty = isPwm ? (this.pwmDuty.get(p) ?? 0) : (isOutput ? (this.pinValues.get(p) ?? 0) : 0);
      const freq = isPwm ? (this.pwmFreq.get(p) ?? 1000) : 0;
      let mode: PinElectricalState['mode'] = 'INPUT';
      if (isPwm) mode = 'PWM';
      else if (isOutput) mode = 'OUTPUT';
      else if (m === 'INPUT_PULLUP') mode = 'INPUT_PULLUP';
      const mo: McuPinOutput = {
        mode,
        voltage: isOutput ? this.specs.ioVoltage * duty : 0,
        pwmDuty: duty,
        pwmFreqHz: freq,
        digitalOut: isOutput && mode !== 'INPUT' && mode !== 'INPUT_PULLUP',
      };
      out.set(p, mo);
      // aliases for compatibility
      out.set('GP' + p, mo);
      out.set('D' + p, mo);
      out.set('GPIO' + p, mo);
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
    return {
      partId: this.partId,
      arch: this.specs?.arch ?? 'riscv32',
      engine: 'micropython-vm',
      clockHz: this.specs?.clockHz ?? 160_000_000,
      simTimeNs: this.simTimeNs,
      cycleCount: this.cycleCount,
      instructionsPerSec: this.measuredIps || this.specs?.clockHz || 0,
      pc: 0,
      sp: 0,
      statusReg: 0,
      registers,
      flashUsedBytes: this.flashUsedBytes,
      flashTotalBytes: this.specs?.flashBytes ?? 0,
      sramUsedBytes: 0,
      sramTotalBytes: this.specs?.sramBytes ?? 0,
      activeInterrupts: [],
      uartBaud: 115200,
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
