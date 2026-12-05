/**
 * NetlistBuilder — Electrical topology extraction.
 *
 * Reduces every wire + every internal breadboard busbar into electrical nodes
 * (`netId`) using a Union-Find (Disjoint Set) structure.
 *
 * Breadboard model (real physics):
 *  - terminal columns a..e are shorted together (one 5-hole group, top half)
 *  - terminal columns f..j are shorted together (one 5-hole group, bottom half)
 *  - the center ravine isolates `e` from `f`
 *  - each power-rail segment is shorted internally (+ rail / - rail)
 *
 * Supported pin naming conventions (case insensitive):
 *  - rails:  `tp-top+`, `tp-top-`, `tp-bot+`, `tp-bot-`, `rail-bottom-`,
 *            `top+`, `bot-`, `+`, `-`, optional `_l` / `_r` half suffix
 *  - cols:   `r1a`..`r1e`, `r1f`..`r1j`, `1a`, `a1`, `row12j`,
 *            `col_3_top`, `col_3_bot`
 */

import type { ComponentDefinition, PinType } from '../../types/catalog';
import type { PlacedComponent, WireConnection, WireEndpoint } from '../../types/simulator';
import { resolveCatalogPinId } from '../../catalog/pinAlias';

/* -------------------------------------------------------------------------- */
/* Public types                                                               */
/* -------------------------------------------------------------------------- */

export interface ResolvedPin {
  id: string;
  name: string;
  type: PinType;
  maxVoltage?: number;
  maxCurrentMa?: number;
}

export interface NetlistResult {
  /** netId -> every pin that belongs to the net */
  nets: Map<string, WireEndpoint[]>;
  /** `${partId}:${pinId}` -> netId */
  pinToNet: Map<string, string>;
  /** netId -> human readable name (GND, VCC_5V, N3 ...) */
  netNames: Map<string, string>;
  /** partId -> pin ids that participate in the netlist */
  pinsByPart: Map<string, string[]>;
  /** placed parts by id */
  parts: Map<string, PlacedComponent>;
  /** pins that form a single-pin net (nothing attached) */
  unconnectedPins: WireEndpoint[];
  /** breadboard internal group id -> pin keys shorted together */
  breadboardGroups: Map<string, string[]>;
}

/* -------------------------------------------------------------------------- */
/* Small helpers                                                              */
/* -------------------------------------------------------------------------- */

export function pinKey(partId: string, pinId: string): string {
  return `${partId}:${pinId}`;
}

export function splitPinKey(key: string): WireEndpoint {
  const i = key.indexOf(':');
  return { partId: key.slice(0, i), pinId: key.slice(i + 1) };
}

export function getPinNet(netlist: NetlistResult, partId: string, pinId: string): string | undefined {
  const direct = netlist.pinToNet.get(pinKey(partId, pinId));
  if (direct !== undefined) return direct;
  const part = netlist.parts.get(partId);
  if (part && !isBreadboardType(part.type)) {
    const resolved = resolveCatalogPinId(part.type, pinId);
    if (resolved !== pinId) return netlist.pinToNet.get(pinKey(partId, resolved));
  }
  return undefined;
}

export function clamp(value: number, lo: number, hi: number): number {
  return value < lo ? lo : value > hi ? hi : value;
}

/** Read a numeric attribute that may be stored as number or string ("4.7k"). */
export function attrNumber(
  attrs: Record<string, string | number | boolean> | undefined,
  key: string,
  fallback: number,
): number {
  if (!attrs) return fallback;
  const raw = attrs[key];
  if (typeof raw === 'number' && Number.isFinite(raw)) return raw;
  if (typeof raw === 'boolean') return raw ? 1 : 0;
  if (typeof raw === 'string') {
    const m = /^\s*([+-]?\d*\.?\d+)\s*([kKmMrR]?)\s*$/.exec(raw);
    if (m) {
      const n = parseFloat(m[1]);
      const suffix = m[2].toLowerCase();
      if (!Number.isFinite(n)) return fallback;
      if (suffix === 'k') return n * 1e3;
      if (suffix === 'm') return n * 1e6;
      if (suffix === 'r') return n;
      return n;
    }
  }
  return fallback;
}

export function attrBool(
  attrs: Record<string, string | number | boolean> | undefined,
  key: string,
  fallback: boolean,
): boolean {
  if (!attrs) return fallback;
  const raw = attrs[key];
  if (typeof raw === 'boolean') return raw;
  if (typeof raw === 'number') return raw !== 0;
  if (typeof raw === 'string') return /^(1|true|on|yes|closed|pressed|high)$/i.test(raw.trim());
  return fallback;
}

export function attrString(
  attrs: Record<string, string | number | boolean> | undefined,
  key: string,
  fallback: string,
): string {
  if (!attrs) return fallback;
  const raw = attrs[key];
  if (typeof raw === 'string') return raw;
  if (typeof raw === 'number' || typeof raw === 'boolean') return String(raw);
  return fallback;
}

/* -------------------------------------------------------------------------- */
/* Pin catalogue fallbacks (used when the component catalog is not loaded yet) */
/* -------------------------------------------------------------------------- */

const pin = (
  id: string,
  name: string,
  type: PinType = 'passive',
  extra: Partial<ResolvedPin> = {},
): ResolvedPin => ({ id, name, type, ...extra });

const POWER_OUT = [pin('VCC', '+5V', 'power', { maxVoltage: 5.5 }), pin('GND', 'GND', 'gnd')];
const TWO = [pin('P1', 'P1'), pin('P2', 'P2')];
const DIODE_PINS = [pin('A', 'Anode'), pin('K', 'Cathode')];
const CAP_PINS = [pin('P1', '+'), pin('P2', '-')];
const POT_PINS = [pin('VCC', 'VCC', 'power'), pin('OUT', 'OUT', 'analog'), pin('GND', 'GND', 'gnd')];

function dip14(gnd = 7, vcc = 14): ResolvedPin[] {
  const out: ResolvedPin[] = [];
  for (let i = 1; i <= 14; i++) {
    if (i === gnd) out.push(pin(String(i), 'GND', 'gnd'));
    else if (i === vcc) out.push(pin(String(i), 'VCC', 'power'));
    else out.push(pin(String(i), String(i)));
  }
  return out;
}

function gatePins(prefix: string, channels: number, inputsPerGate: number): ResolvedPin[] {
  const pins = dip14();
  for (let ch = 1; ch <= channels; ch++) {
    for (let k = 0; k < inputsPerGate; k++) {
      const idx = (ch - 1) * (inputsPerGate + 1) + k + 1;
      if (idx < 1 || idx > 14) continue;
      const target = pins[idx - 1];
      if (target.type === 'gnd' || target.type === 'power') continue;
      target.name = `${ch}${String.fromCharCode(65 + k)}`;
      target.id = target.name;
    }
    const outIdx = (ch - 1) * (inputsPerGate + 1) + inputsPerGate + 1;
    if (outIdx >= 1 && outIdx <= 14) {
      const target = pins[outIdx - 1];
      if (target.type !== 'gnd' && target.type !== 'power') {
        target.name = `${ch}Y`;
        target.id = target.name;
      }
    }
  }
  void prefix;
  return pins;
}

function ic555Pins(): ResolvedPin[] {
  return [
    pin('1', 'GND', 'gnd'),
    pin('2', 'TRIG', 'gpio'),
    pin('3', 'OUT', 'gpio'),
    pin('4', 'RESET', 'gpio'),
    pin('5', 'CTRL', 'analog'),
    pin('6', 'THRES', 'analog'),
    pin('7', 'DISCH', 'gpio'),
    pin('8', 'VCC', 'power'),
  ];
}

function ic595Pins(): ResolvedPin[] {
  return [
    pin('1', 'QB', 'gpio'),
    pin('2', 'QC', 'gpio'),
    pin('3', 'QD', 'gpio'),
    pin('4', 'QE', 'gpio'),
    pin('5', 'QF', 'gpio'),
    pin('6', 'QG', 'gpio'),
    pin('7', 'QH', 'gpio'),
    pin('8', 'GND', 'gnd'),
    pin('9', 'QH_S', 'gpio'),
    pin('10', 'SRCLR', 'gpio'),
    pin('11', 'SRCLK', 'gpio'),
    pin('12', 'RCLK', 'gpio'),
    pin('13', 'OE', 'gpio'),
    pin('14', 'SER', 'gpio'),
    pin('15', 'QA', 'gpio'),
    pin('16', 'VCC', 'power'),
  ];
}

function ic165Pins(): ResolvedPin[] {
  return [
    pin('1', 'SH_LD', 'gpio'),
    pin('2', 'CLK', 'gpio'),
    pin('3', 'E', 'gpio'),
    pin('4', 'D4', 'gpio'),
    pin('5', 'D5', 'gpio'),
    pin('6', 'D6', 'gpio'),
    pin('7', 'D7', 'gpio'),
    pin('8', 'GND', 'gnd'),
    pin('9', 'QH', 'gpio'),
    pin('10', 'SER', 'gpio'),
    pin('11', 'D0', 'gpio'),
    pin('12', 'D1', 'gpio'),
    pin('13', 'D2', 'gpio'),
    pin('14', 'D3', 'gpio'),
    pin('15', 'CLK_INH', 'gpio'),
    pin('16', 'VCC', 'power'),
  ];
}

function mcuPins(digital: number, analog: number, opts: { three3?: boolean } = {}): ResolvedPin[] {
  const out: ResolvedPin[] = [];
  for (let i = 0; i < digital; i++) out.push(pin(`D${i}`, `D${i}`, 'gpio'));
  for (let i = 0; i < analog; i++) out.push(pin(`A${i}`, `A${i}`, 'analog'));
  out.push(pin('5V', '5V', 'power'));
  out.push(pin('3V3', '3V3', 'power'));
  out.push(pin('VIN', 'VIN', 'power'));
  out.push(pin('GND1', 'GND', 'gnd'));
  out.push(pin('GND2', 'GND', 'gnd'));
  out.push(pin('SDA', 'SDA', 'i2c_sda'));
  out.push(pin('SCL', 'SCL', 'i2c_scl'));
  out.push(pin('RESET', 'RESET', 'gpio'));
  if (opts.three3) out.push(pin('3V3_EN', '3V3_EN', 'gpio'));
  return out;
}

const FALLBACK_PINS: Record<string, ResolvedPin[]> = {
  'vcc-5v': POWER_OUT,
  'vcc-3v3': [pin('VCC', '+3V3', 'power', { maxVoltage: 3.6 }), pin('GND', 'GND', 'gnd')],
  'battery-9v': [pin('+', '+', 'power'), pin('-', '-', 'gnd')],
  'battery-18650': [pin('+', '+', 'power'), pin('-', '-', 'gnd')],
  battery: [pin('+', '+', 'power'), pin('-', '-', 'gnd')],
  'bench-psu': [pin('+', '+', 'power'), pin('-', '-', 'gnd')],
  'power-supply': [pin('+', '+', 'power'), pin('-', '-', 'gnd')],

  resistor: TWO,
  'resistor-array': [pin('1', '1'), pin('2', '2'), pin('3', '3'), pin('4', '4')],
  potentiometer: POT_PINS,
  'slide-pot': POT_PINS,
  ldr: TWO,
  photoresistor: TWO,
  'ntc-thermistor': TWO,
  thermistor: TWO,

  led: DIODE_PINS,
  'led-rgb': [pin('R', 'R'), pin('G', 'G'), pin('B', 'B'), pin('K', 'Cathode', 'gnd')],
  'diode-1n4148': DIODE_PINS,
  diode: DIODE_PINS,
  'zener-diode': DIODE_PINS,

  pushbutton: [pin('A', 'A'), pin('B', 'B')],
  'slide-switch': [pin('1', '1'), pin('COM', 'COM'), pin('2', '2')],
  'dip-switch-4': Array.from({ length: 8 }, (_, i) => pin(String(i + 1), String(i + 1))),
  'dip-switch': Array.from({ length: 8 }, (_, i) => pin(String(i + 1), String(i + 1))),

  capacitor: CAP_PINS,
  'capacitor-electrolytic': CAP_PINS,

  'buzzer-piezo': [pin('VCC', 'VCC', 'power'), pin('SIG', 'SIG', 'gpio'), pin('GND', 'GND', 'gnd')],
  'piezo-buzzer': [pin('VCC', 'VCC', 'power'), pin('SIG', 'SIG', 'gpio'), pin('GND', 'GND', 'gnd')],
  buzzer: [pin('VCC', 'VCC', 'power'), pin('SIG', 'SIG', 'gpio'), pin('GND', 'GND', 'gnd')],
  'dc-motor': TWO,
  motor: TWO,
  'servo-sg90': [pin('VCC', '+', 'power'), pin('GND', 'GND', 'gnd'), pin('SIG', 'SIG', 'pwm')],
  'servo-mg996r': [pin('VCC', '+', 'power'), pin('GND', 'GND', 'gnd'), pin('SIG', 'SIG', 'pwm')],
  servo: [pin('VCC', '+', 'power'), pin('GND', 'GND', 'gnd'), pin('SIG', 'SIG', 'pwm')],
  'relay-1ch': [
    pin('VCC', 'VCC', 'power'),
    pin('GND', 'GND', 'gnd'),
    pin('IN', 'IN', 'gpio'),
    pin('COM', 'COM', 'passive'),
    pin('NO', 'NO', 'passive'),
    pin('NC', 'NC', 'passive'),
  ],
  'relay-4ch': [
    pin('VCC', 'VCC', 'power'),
    pin('GND', 'GND', 'gnd'),
    ...[1, 2, 3, 4].flatMap((n) => [
      pin(`IN${n}`, `IN${n}`, 'gpio'),
      pin(`COM${n}`, `COM${n}`, 'passive'),
      pin(`NO${n}`, `NO${n}`, 'passive'),
      pin(`NC${n}`, `NC${n}`, 'passive'),
    ]),
  ],
  'npn-2n2222': [pin('B', 'Base', 'gpio'), pin('C', 'Collector', 'passive'), pin('E', 'Emitter', 'gnd')],
  'pnp-2n2907': [pin('B', 'Base', 'gpio'), pin('C', 'Collector', 'passive'), pin('E', 'Emitter', 'gnd')],
  'nmos-irf540n': [pin('G', 'Gate', 'gpio'), pin('D', 'Drain', 'passive'), pin('S', 'Source', 'gnd')],
  'pmos-irf9540': [pin('G', 'Gate', 'gpio'), pin('D', 'Drain', 'passive'), pin('S', 'Source', 'gnd')],
  'level-shifter-4ch': [
    pin('LV', 'LV', 'power'),
    pin('GND', 'GND', 'gnd'),
    pin('HV', 'HV', 'power'),
    ...[1, 2, 3, 4].flatMap((n) => [pin(`LV${n}`, `LV${n}`, 'gpio'), pin(`HV${n}`, `HV${n}`, 'gpio')]),
  ],

  'ic-555': ic555Pins(),
  'ic-74hc08': gatePins('AND', 4, 2),
  'ic-74hc32': gatePins('OR', 4, 2),
  'ic-74hc86': gatePins('XOR', 4, 2),
  'ic-74hc00': gatePins('NAND', 4, 2),
  'ic-74hc04': gatePins('NOT', 6, 1),
  'ic-74hc595': ic595Pins(),
  'ic-74hc165': ic165Pins(),

  'arduino-uno': mcuPins(14, 6),
  'arduino-nano': mcuPins(14, 8),
  'arduino-mega': mcuPins(54, 16),
  'rpi-pico': mcuPins(29, 3, { three3: true }),
  'rpi-pico-w': mcuPins(29, 3, { three3: true }),
  'raspberry-pi-pico': mcuPins(30, 4, { three3: true }),
  'esp32-devkit': mcuPins(40, 8, { three3: true }),
  'esp32-s3': mcuPins(22, 10, { three3: true }),
  'esp32-s3-devkit': mcuPins(48, 10, { three3: true }),
  'stm32-bluepill': mcuPins(32, 10, { three3: true }),
  'teensy-41': mcuPins(42, 18, { three3: true }),
  'teensy-4.1': mcuPins(42, 18, { three3: true }),
  'atmega328p-dip': mcuPins(24, 8),
  attiny85: mcuPins(6, 4),

  dht22: [pin('VCC', 'VCC', 'power'), pin('DATA', 'DATA', 'gpio'), pin('GND', 'GND', 'gnd')],
  hcsr04: [
    pin('VCC', 'VCC', 'power'),
    pin('TRIG', 'TRIG', 'gpio'),
    pin('ECHO', 'ECHO', 'gpio'),
    pin('GND', 'GND', 'gnd'),
  ],
  'hc-sr04': [
    pin('VCC', 'VCC', 'power'),
    pin('TRIG', 'TRIG', 'gpio'),
    pin('ECHO', 'ECHO', 'gpio'),
    pin('GND', 'GND', 'gnd'),
  ],
  mpu6050: [
    pin('VCC', 'VCC', 'power'),
    pin('GND', 'GND', 'gnd'),
    pin('SDA', 'SDA', 'i2c_sda'),
    pin('SCL', 'SCL', 'i2c_scl'),
  ],
  'lcd-1602-i2c': [
    pin('VCC', 'VCC', 'power'),
    pin('GND', 'GND', 'gnd'),
    pin('SDA', 'SDA', 'i2c_sda'),
    pin('SCL', 'SCL', 'i2c_scl'),
  ],
  'i2c-lcd-1602': [
    pin('VCC', 'VCC', 'power'),
    pin('GND', 'GND', 'gnd'),
    pin('SDA', 'SDA', 'i2c_sda'),
    pin('SCL', 'SCL', 'i2c_scl'),
  ],
  'oled-ssd1306': [
    pin('VCC', 'VCC', 'power'),
    pin('GND', 'GND', 'gnd'),
    pin('SDA', 'SDA', 'i2c_sda'),
    pin('SCL', 'SCL', 'i2c_scl'),
  ],
  ssd1306: [
    pin('VCC', 'VCC', 'power'),
    pin('GND', 'GND', 'gnd'),
    pin('SDA', 'SDA', 'i2c_sda'),
    pin('SCL', 'SCL', 'i2c_scl'),
  ],
};

/* -------------------------------------------------------------------------- */
/* Pin resolution                                                             */
/* -------------------------------------------------------------------------- */

const TYPE_BASE_ALIASES: Record<string, string> = {
  'led-red': 'led',
  'led-green': 'led',
  'led-blue': 'led',
  'led-yellow': 'led',
  'led-white': 'led',
  'led-ir': 'led',
  'resistor-220': 'resistor',
  'resistor-330': 'resistor',
  'resistor-1k': 'resistor',
  'resistor-4k7': 'resistor',
  'resistor-10k': 'resistor',
  'push-button': 'pushbutton',
  'tact-switch': 'pushbutton',
  'electrolytic-capacitor': 'capacitor-electrolytic',
  'ceramic-capacitor': 'capacitor',
  'photo-resistor': 'ldr',
  'buzzer-piezo': 'piezo-buzzer',
  'relay': 'relay-1ch',
  'pico': 'raspberry-pi-pico',
  'uno': 'arduino-uno',
  'mega': 'arduino-mega',
  'nano': 'arduino-nano',
};

function fallbackFor(type: string): ResolvedPin[] | undefined {
  const direct = FALLBACK_PINS[type];
  if (direct) return direct;
  const alias = TYPE_BASE_ALIASES[type];
  if (alias && FALLBACK_PINS[alias]) return FALLBACK_PINS[alias];
  const base = type.replace(/[-_](module|board|sensor|breakout)$/i, '');
  if (FALLBACK_PINS[base]) return FALLBACK_PINS[base];
  return undefined;
}

export function resolvePartPins(
  part: PlacedComponent,
  catalogMap?: ComponentCatalog,
): ResolvedPin[] {
  const def = getCatalogDef(catalogMap, part.type);
  if (def && Array.isArray(def.pins) && def.pins.length > 0) {
    return def.pins.map((p) => ({
      id: p.id,
      name: p.name,
      type: p.type,
      maxVoltage: p.maxVoltage,
      maxCurrentMa: p.maxCurrentMa,
    }));
  }
  const fb = fallbackFor(part.type);
  if (fb) return fb.map((p) => ({ ...p }));
  return [];
}

/**
 * Pin list used by the solver / ERC: catalog pins when available, fallback
 * definitions otherwise, plus any pin that exists only because a wire refers
 * to it.
 */
export function getPartPins(
  part: PlacedComponent,
  netlist: NetlistResult,
  catalogMap?: ComponentCatalog,
): ResolvedPin[] {
  const resolved = resolvePartPins(part, catalogMap);
  const known = new Set(resolved.map((p) => p.id));
  const wired = netlist.pinsByPart.get(part.id) ?? [];
  for (const id of wired) {
    if (!known.has(id)) {
      resolved.push({ id, name: id, type: 'passive' });
      known.add(id);
    }
  }
  return resolved;
}

export function normalizePinName(value: string): string {
  return value.trim().toLowerCase().replace(/[\s_]+/g, '').replace(/[^a-z0-9+.\-]/g, '');
}

/** Find a pin by id, name or label (normalized comparison). */
export function findPin(pins: ResolvedPin[], ...candidates: string[]): ResolvedPin | undefined {
  for (const candidate of candidates) {
    const needle = normalizePinName(candidate);
    const hit = pins.find(
      (p) => normalizePinName(p.id) === needle || normalizePinName(p.name) === needle,
    );
    if (hit) return hit;
  }
  return undefined;
}

export function pickPin(
  pins: ResolvedPin[],
  candidates: string[],
  fallbackIndex: number,
): ResolvedPin | undefined {
  return findPin(pins, ...candidates) ?? pins[fallbackIndex];
}

/* -------------------------------------------------------------------------- */
/* Breadboard geometry                                                        */
/* -------------------------------------------------------------------------- */

export type ComponentCatalog = Map<string, ComponentDefinition> | Record<string, ComponentDefinition>;

export function getCatalogDef(catalog: ComponentCatalog | undefined, type: string): ComponentDefinition | undefined {
  if (!catalog) return undefined;
  if (catalog instanceof Map) return catalog.get(type);
  return (catalog as Record<string, ComponentDefinition>)[type];
}

export function isBreadboardType(type: string): boolean {
  return /breadboard/i.test(type);
}

export function breadboardPinList(type: string): ResolvedPin[] {
  const is830 = /830/.test(type);
  const cols = is830 ? 63 : 30;
  const out: ResolvedPin[] = [];
  for (let c = 1; c <= cols; c++) {
    for (const letter of 'abcdefghij') {
      out.push(pin(`${c}${letter}`, `${c}${letter}`));
    }
  }
  for (const rail of ['tp-top+', 'tp-top-', 'tp-bot+', 'tp-bot-']) {
    out.push(pin(rail, rail, rail.endsWith('+') ? 'power' : 'gnd'));
  }
  return out;
}

/**
 * Map a breadboard pin id to its internal conductive group.
 * Pins that share the returned group key are electrically shorted.
 */
export function breadboardGroupKey(rawPinId: string): string | null {
  let s = rawPinId.trim().toLowerCase().replace(/\s+/g, '');
  if (!s) return null;

  // Optional half suffix on power rails: `tp-top+_l`, `rail-bot-_r`
  let half = '';
  const halfMatch = /[._-](left|right|l|r)$/.exec(s);
  if (halfMatch && !/^\d/.test(s)) {
    half = halfMatch[1][0];
    s = s.slice(0, halfMatch.index);
  }

  // Power rails -------------------------------------------------------------
  const rail = /^(?:tp|bb|rail|bus|pwr|power)?[._-]?(top|bot|bottom|upper|lower|t|b)?[._-]?([+-])$/.exec(s);
  if (rail) {
    const vertical = rail[1] ?? 'top';
    const polarity = rail[2];
    const v = vertical === 'bot' || vertical === 'bottom' || vertical === 'lower' || vertical === 'b' ? 'bot' : 'top';
    return `rail:${v}${polarity}${half ? `_${half}` : ''}`;
  }

  // Column with a letter (1a..63j / r1a / a1 / row12j) -----------------------
  const letter = /^(?:r|row|col|column)?[._-]?(\d{1,2})[._-]?([a-j])$/.exec(s);
  if (letter) {
    return columnGroup(Number(letter[1]), letter[2]);
  }
  const letterFirst = /^([a-j])[._-]?(\d{1,2})$/.exec(s);
  if (letterFirst) {
    return columnGroup(Number(letterFirst[2]), letterFirst[1]);
  }

  // Column with explicit half (col_3_top / col_3_bot) ------------------------
  const explicit = /^(?:r|row|col|column)?[._-]?(\d{1,2})[._-]?(top|bottom|bot|upper|lower)$/.exec(s);
  if (explicit) {
    const v = explicit[2];
    const isBottom = v === 'bottom' || v === 'bot' || v === 'lower';
    return `col:${Number(explicit[1])}:${isBottom ? 'f' : 'a'}`;
  }

  return null;
}

function columnGroup(col: number, letter: string): string {
  const idx = 'abcdefghij'.indexOf(letter);
  return `col:${col}:${idx >= 0 && idx < 5 ? 'a' : 'f'}`;
}

/* -------------------------------------------------------------------------- */
/* Union-Find                                                                 */
/* -------------------------------------------------------------------------- */

class UnionFind {
  private readonly parent = new Map<string, string>();
  private readonly rank = new Map<string, number>();

  add(x: string): void {
    if (!this.parent.has(x)) {
      this.parent.set(x, x);
      this.rank.set(x, 0);
    }
  }

  find(x: string): string {
    this.add(x);
    let root = x;
    while (this.parent.get(root) !== root) root = this.parent.get(root)!;
    let cur = x;
    while (cur !== root) {
      const next = this.parent.get(cur)!;
      this.parent.set(cur, root);
      cur = next;
    }
    return root;
  }

  union(a: string, b: string): void {
    const ra = this.find(a);
    const rb = this.find(b);
    if (ra === rb) return;
    const ka = this.rank.get(ra) ?? 0;
    const kb = this.rank.get(rb) ?? 0;
    if (ka < kb) this.parent.set(ra, rb);
    else if (ka > kb) this.parent.set(rb, ra);
    else {
      this.parent.set(rb, ra);
      this.rank.set(ra, ka + 1);
    }
  }

  keys(): string[] {
    return Array.from(this.parent.keys());
  }
}

/* -------------------------------------------------------------------------- */
/* Main builder                                                               */
/* -------------------------------------------------------------------------- */

export function buildNetlist(
  parts: PlacedComponent[],
  wires: WireConnection[],
  catalogMap: ComponentCatalog,
): NetlistResult {
  const partMap = new Map<string, PlacedComponent>();
  for (const part of parts) partMap.set(part.id, part);

  const uf = new UnionFind();
  const pinsByPart = new Map<string, string[]>();
  const pinInfo = new Map<string, { part: PlacedComponent; pin: ResolvedPin }>();

  // 1) every declared pin becomes a node in the union-find
  for (const part of parts) {
    if (isBreadboardType(part.type)) {
      pinsByPart.set(part.id, []);
      continue;
    }
    const pins = resolvePartPins(part, catalogMap);
    const ids: string[] = [];
    for (const p of pins) {
      if (p.type === 'nc') continue;
      const key = pinKey(part.id, p.id);
      uf.add(key);
      pinInfo.set(key, { part, pin: p });
      ids.push(p.id);
    }
    pinsByPart.set(part.id, ids);
  }

  // 2) breadboard pins that are actually referenced by a wire (+ canonicalized endpoints)
  const canonicalPinFor = (ep: WireEndpoint): string => {
    const part = partMap.get(ep.partId);
    if (!part || isBreadboardType(part.type)) return ep.pinId;
    return resolveCatalogPinId(part.type, ep.pinId, catalogMap);
  };

  const breadboardPins = new Map<string, Set<string>>();
  for (const wire of wires) {
    for (const ep of [wire.from, wire.to]) {
      const part = partMap.get(ep.partId);
      if (!part) continue;
      const pinId = canonicalPinFor(ep);
      const key = pinKey(ep.partId, pinId);
      uf.add(key);
      if (isBreadboardType(part.type)) {
        let set = breadboardPins.get(part.id);
        if (!set) {
          set = new Set<string>();
          breadboardPins.set(part.id, set);
        }
        set.add(pinId);
        const list = pinsByPart.get(part.id) ?? [];
        if (!list.includes(pinId)) list.push(pinId);
        pinsByPart.set(part.id, list);
      } else {
        const list = pinsByPart.get(part.id) ?? [];
        if (!list.includes(pinId)) list.push(pinId);
        pinsByPart.set(part.id, list);
        if (!pinInfo.has(key)) {
          pinInfo.set(key, { part, pin: { id: pinId, name: pinId, type: 'passive' } });
        }
        if (ep.pinId !== pinId) {
          const rawKey = pinKey(ep.partId, ep.pinId);
          uf.add(rawKey);
          uf.union(rawKey, key);
          const canonicalInfo = pinInfo.get(key);
          if (canonicalInfo && !pinInfo.has(rawKey)) {
            pinInfo.set(rawKey, canonicalInfo);
          }
        }
      }
    }
  }

  // 3) wires
  for (const wire of wires) {
    const a = pinKey(wire.from.partId, canonicalPinFor(wire.from));
    const b = pinKey(wire.to.partId, canonicalPinFor(wire.to));
    uf.union(a, b);
  }

  // 4) breadboard internal busbars
  const breadboardGroups = new Map<string, string[]>();
  for (const [partId, pinIds] of breadboardPins) {
    const part = partMap.get(partId);
    const activeGroups = new Set<string>();
    for (const pinId of pinIds) {
      const group = breadboardGroupKey(pinId);
      if (group) activeGroups.add(group);
    }
    const grouped = new Map<string, string[]>();
    const addToGroup = (pinId: string) => {
      const group = breadboardGroupKey(pinId);
      if (!group || !activeGroups.has(group)) return;
      const gid = `${partId}::${group}`;
      let list = grouped.get(gid);
      if (!list) {
        list = [];
        grouped.set(gid, list);
      }
      if (!list.includes(pinId)) {
        list.push(pinId);
        uf.add(pinKey(partId, pinId));
      }
    };
    for (const pinId of pinIds) addToGroup(pinId);
    if (part) {
      for (const defPin of resolvePartPins(part, catalogMap)) {
        addToGroup(defPin.id);
      }
    }
    for (const [gid, pinIdsInGroup] of grouped) {
      breadboardGroups.set(gid, pinIdsInGroup.map((p) => pinKey(partId, p)));
      for (let i = 1; i < pinIdsInGroup.length; i++) {
        uf.union(pinKey(partId, pinIdsInGroup[0]), pinKey(partId, pinIdsInGroup[i]));
      }
    }
  }

  // 5) collapse roots into nets (sorted for deterministic ids)
  const groups = new Map<string, string[]>();
  for (const key of uf.keys().sort()) {
    const root = uf.find(key);
    let list = groups.get(root);
    if (!list) {
      list = [];
      groups.set(root, list);
    }
    list.push(key);
  }

  const nets = new Map<string, WireEndpoint[]>();
  const pinToNet = new Map<string, string>();
  const netNames = new Map<string, string>();
  const usedNames = new Map<string, number>();
  const unconnectedPins: WireEndpoint[] = [];
  let netIndex = 0;

  const sortedGroups = Array.from(groups.values()).sort((a, b) => a[0].localeCompare(b[0]));
  for (const keys of sortedGroups) {
    const netId = `net_${netIndex++}`;
    const endpoints: WireEndpoint[] = keys.map((k) => {
      const ep = splitPinKey(k);
      pinToNet.set(k, netId);
      return ep;
    });
    nets.set(netId, endpoints);
    if (endpoints.length === 1) unconnectedPins.push(endpoints[0]);

    const name = classifyNet(endpoints, pinInfo);
    const seen = usedNames.get(name) ?? 0;
    usedNames.set(name, seen + 1);
    netNames.set(netId, seen === 0 ? name : `${name}_${seen + 1}`);
  }

  return {
    nets,
    pinToNet,
    netNames,
    pinsByPart,
    parts: partMap,
    unconnectedPins,
    breadboardGroups,
  };
}

/* -------------------------------------------------------------------------- */
/* Net naming                                                                 */
/* -------------------------------------------------------------------------- */

function classifyNet(
  endpoints: WireEndpoint[],
  pinInfo: Map<string, { part: PlacedComponent; pin: ResolvedPin }>,
): string {
  let hasGnd = false;
  let has5v = false;
  let has33 = false;
  let hasVin = false;

  for (const ep of endpoints) {
    const info = pinInfo.get(pinKey(ep.partId, ep.pinId));
    if (!info) continue;
    const { pin: p, part } = info;
    const idName = normalizePinName(`${p.id} ${p.name}`);

    if (p.type === 'gnd' || /^(gnd|ground|vss|v-|0v|neg|negative|com|-)$/.test(idName)) {
      hasGnd = true;
      continue;
    }
    if (isBreadboardType(part.type)) {
      if (idName.includes('+')) has5v = true;
      if (idName.endsWith('-')) hasGnd = true;
      continue;
    }
    if (/5v|vbus/.test(idName)) has5v = true;
    if (/3v3|3\.3/.test(idName)) has33 = true;
    if (/vin|vsys|vcc|vdd|pwr|\+/.test(idName) && (p.type === 'power' || p.type === 'passive')) {
      if (!has5v && !has33) hasVin = true;
    }
  }

  if (hasGnd) return 'GND';
  if (has5v) return 'VCC_5V';
  if (has33) return 'VCC_3V3';
  if (hasVin) return 'VIN';
  return 'N';
}
