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

function splitLines(src: string): PyLine[] {
  const out: PyLine[] = [];
  const lines = src.split(/\r?\n/);
  for (let i = 0; i < lines.length; i++) {
    const raw = lines[i];
    if (raw.trim() === '') continue;
    if (raw.trim().startsWith('#')) continue;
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
    if ((c === 'f' || c === 'F') && (s[i + 1] === '"' || s[i + 1] === "'")) {
      const quote = s[i + 1];
      let j = i + 2; let str = '';
      while (j < s.length && s[j] !== quote) {
        if (s[j] === '\\') { str += s[j + 1]; j += 2; } else { str += s[j]; j++; }
      }
      toks.push({ type: 'fstr', value: str });
      i = j + 1;
      continue;
    }
    if (c === '"' || c === "'") {
      const quote = c;
      let j = i + 1; let str = '';
      while (j < s.length && s[j] !== quote) {
        if (s[j] === '\\') { str += s[j+1]; j += 2; } else { str += s[j]; j++; }
      }
      toks.push({ type: 'str', value: str });
      i = j + 1;
      continue;
    }
    if (/[0-9]/.test(c)) {
      let j = i;
      while (j < s.length && /[0-9.]/.test(s[j])) j++;
      toks.push({ type: 'num', value: s.slice(i, j) });
      i = j; continue;
    }
    if (/[A-Za-z_]/.test(c)) {
      let j = i;
      while (j < s.length && /[A-Za-z0-9_]/.test(s[j])) j++;
      toks.push({ type: 'id', value: s.slice(i, j) });
      i = j; continue;
    }
    const ops = ['**', '//', '==', '!=', '<=', '>=', '<<', '>>', '+=', '-=', '*=', '/=', '%='];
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
    let left = this.parseAdd();
    while (this.peek() && ['==','!=','<','>','<=','>=','in','is'].includes(this.peek().value)) {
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
    if (this.peek() && (this.peek().value === '-' || this.peek().value === '+')) {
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
        this.next(); const idx = this.parseExpr(); if (this.peek() && this.peek().value === ']') this.next();
        expr = { type: 'Index', base: expr, index: idx }; continue;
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
      const am = p.match(/^([A-Za-z_][\w\.\[\]]*)\s*(\+=|-=|\*=|\/=|%=|=)\s*(.+)$/);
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
      const obj: any = { pin: resolvePin(pin), mode, pull, _value: 0 };
      obj.value = (v?: any) => {
        if (v === undefined) {
          const ext = self.externalVoltages.get(obj.pin);
          if (ext !== undefined) return ext > self.specs.ioVoltage * 0.45 ? 1 : 0;
          return self.pinValues.get(obj.pin) ?? 0;
        }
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
      const obj: any = { pin: resolvePin(pin) };
      obj.read = () => {
        const ext = self.externalVoltages.get(obj.pin);
        const v = ext !== undefined ? ext : 0;
        const max = (1 << self.specs.adcBits) - 1;
        return Math.round((v / self.specs.adcVref) * max);
      };
      obj.read_u16 = () => {
        const ext = self.externalVoltages.get(obj.pin);
        const v = ext !== undefined ? ext : 0;
        return Math.round((v / self.specs.adcVref) * 65535);
      };
      return obj;
    };
    g['ADC'] = ADC;

    const PWM = (pin: any, freq?: any, duty?: any) => {
      const obj: any = { pin: resolvePin(pin), freq: freq ?? 1000 };
      obj.duty_u16 = (d: any) => {
        self.pwmDuty.set(obj.pin, Math.min(1, Math.max(0, d / 65535)));
        self.pwmFreq.set(obj.pin, obj.freq);
        self.pinModes.set(obj.pin, 'PWM');
      };
      obj.duty = (d: any) => obj.duty_u16(d * 655.35);
      obj.freq = (f: any) => { obj.freq = f; };
      obj.deinit = () => {};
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
      const obj: any = { id };
      obj.write = (b: any) => self.hooks?.spiTransfer(self.specs.defaultSpi?.cs ?? 'GP17', b & 0xff);
      obj.read = () => self.hooks?.spiTransfer(self.specs.defaultSpi?.cs ?? 'GP17', 0) ?? 0xff;
      obj.write_readinto = () => {};
      return obj;
    };
    const UART = (id: any, baudrate?: any, tx?: any, rx?: any) => {
      const obj: any = { id, baud: baudrate ?? 9600 };
      obj.write = (data: any) => {
        const s = typeof data === 'string' ? data : String.fromCharCode(data);
        self.serialTxBuffer += s; self.flushSerial();
      };
      obj.read = () => self.serialRx.length ? self.serialRx.shift()! : -1;
      obj.any = () => self.serialRx.length;
      obj.readline = () => '';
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
      const line = args.map((a) => (Array.isArray(a) ? '[' + a.join(', ') + ']' : String(a))).join(' ') + '\n';
      self.serialTxBuffer += line;
      self.flushSerial();
    };

    g['len'] = (x: any) => (x && typeof x.length === 'number') ? x.length : 0;
    g['range'] = (...args: any[]) => {
      let start = 0, stop = 0, step = 1;
      if (args.length === 1) { stop = args[0]; }
      else if (args.length === 2) { start = args[0]; stop = args[1]; }
      else if (args.length >= 3) { start = args[0]; stop = args[1]; step = args[2]; }
      const arr: number[] = [];
      if (step > 0) for (let i = start; i < stop; i += step) arr.push(i);
      else for (let i = start; i > stop; i += step) arr.push(i);
      return arr;
    };
    g['int'] = (x: any) => parseInt(x, 10) || 0;
    g['float'] = (x: any) => parseFloat(x) || 0;
    g['str'] = (x: any) => String(x);
    g['bool'] = (x: any) => !!x;
    g['list'] = (x: any) => Array.isArray(x) ? [...x] : [];
    g['dict'] = () => ({});
    g['min'] = (a: any, b: any) => Math.min(a, b);
    g['max'] = (a: any, b: any) => Math.max(a, b);
    g['abs'] = (x: any) => Math.abs(x);
    g['round'] = (x: any, n?: any) => {
      const f = n ? Math.pow(10, n) : 1;
      return Math.round(x * f) / f;
    };
    g['sum'] = (x: any) => Array.isArray(x) ? x.reduce((a: any, b: any) => a + b, 0) : 0;
    g['sorted'] = (x: any) => Array.isArray(x) ? [...x].sort() : [];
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
        const parts = p.split('=');
        name = parts[0].trim();
        try { defaultVal = parseFloat(parts[1]); } catch { defaultVal = undefined; }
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
    const scope = Object.create(env);
    for (const s of stmts || []) yield* this.execStmt(s, scope);
  }

  private *execStmt(node: any, env: any): Generator<PyYield, void, unknown> {
    if (!node) return;
    switch (node.type) {
      case 'Block': {
        const scope = Object.create(env);
        for (const s of node.stmts || []) yield* this.execStmt(s, scope);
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
        const scope = Object.create(env);
        const iter = yield* this.evalExpr(node.iter, scope);
        const arr = Array.isArray(iter) ? iter : (iter && typeof iter[Symbol.iterator] === 'function' ? [...iter] : []);
        for (const val of arr) {
          scope[node.var] = val;
          try {
            yield* this.execBlock(node.body, scope);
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
          const idx = yield* this.evalExpr(t.index, env);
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
    if (op === '%=') return rhs === 0 ? cur : cur % rhs;
    return rhs;
  }

  private *evalExpr(node: any, env: any): Generator<PyYield, any, unknown> {
    if (!node) return undefined;
    switch (node.type) {
      case 'Number': return parseFloat(node.value);
      case 'String': return node.value;
      case 'FString': {
        const tmpl = String(node.value ?? '');
        let out = '';
        let idx = 0;
        while (idx < tmpl.length) {
          if (tmpl[idx] === '{' && tmpl[idx + 1] === '{') { out += '{'; idx += 2; continue; }
          if (tmpl[idx] === '}' && tmpl[idx + 1] === '}') { out += '}'; idx += 2; continue; }
          if (tmpl[idx] === '{') {
            const end = tmpl.indexOf('}', idx + 1);
            if (end > idx) {
              const inner = tmpl.slice(idx + 1, end);
              const colon = inner.indexOf(':');
              const exprSrc = (colon >= 0 ? inner.slice(0, colon) : inner).trim();
              const spec = colon >= 0 ? inner.slice(colon + 1).trim() : '';
              const exprAst = new PyParser(pyTokenize(exprSrc)).parseExpr();
              const val = yield* this.evalExpr(exprAst, env);
              if (spec) {
                const fMatch = spec.match(/\.(\d+)f$/);
                if (fMatch) out += Number(val).toFixed(parseInt(fMatch[1], 10));
                else if (spec.endsWith('d')) out += String(Math.trunc(Number(val)));
                else if (spec.endsWith('x')) out += (Number(val) >>> 0).toString(16);
                else if (spec.endsWith('X')) out += (Number(val) >>> 0).toString(16).toUpperCase();
                else out += String(val ?? '');
              } else {
                out += String(val ?? '');
              }
              idx = end + 1;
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
          case '+': return (typeof l === 'string' || typeof r === 'string') ? String(l) + String(r) : l + r;
          case '-': return l - r;
          case '*': return l * r;
          case '/': return r === 0 ? 0 : l / r;
          case '//': return r === 0 ? 0 : Math.floor(l / r);
          case '%': return r === 0 ? 0 : l % r;
          case '**': return Math.pow(l, r);
          case '==': return l == r;
          case '!=': return l != r;
          case '<': return l < r;
          case '>': return l > r;
          case '<=': return l <= r;
          case '>=': return l >= r;
          case 'in': return Array.isArray(r) ? r.includes(l) : (typeof r === 'string' ? r.includes(l) : false);
        }
        return 0;
      }
      case 'Index': {
        const base = yield* this.evalExpr(node.base, env);
        const idx = yield* this.evalExpr(node.index, env);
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
    for (const [k, v] of externalPinVoltages) norm.set(this.resolvePin(k), v);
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
      const isPwm = this.pwmDuty.has(p);
      const isOutput = this.pinValues.has(p) || isPwm || (this.pinModes.get(p) === 'OUTPUT');
      const duty = isPwm ? (this.pwmDuty.get(p) ?? 0) : (isOutput ? (this.pinValues.get(p) ?? 0) : 0);
      const freq = isPwm ? (this.pwmFreq.get(p) ?? 1000) : 0;
      let mode: PinElectricalState['mode'] = 'INPUT';
      if (isPwm) mode = 'PWM';
      else if (isOutput) mode = 'OUTPUT';
      else if (this.pinModes.get(p) === 'INPUT_PULLUP') mode = 'INPUT_PULLUP';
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
