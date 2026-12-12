import type { ComponentRuntimeVisual, PlacedComponent } from '../../types/simulator';
import {
  type BusEnvironment,
  clamp,
  clampInt,
  numericAttr,
  boolAttr,
  stringAttr,
} from '../bus/ProtocolRecorder';

/* ============================================================================
 * SILICORE LAB — Sensor device models & physical output formulas
 *
 * Every reading is derived from a real formula (speed of sound, Steinhart-Hart,
 * Dallas CRC, NEC framing, HX711 24-bit two's complement, ...).  The models are
 * deterministic functions of the component attrs + ambient temperature.
 * ==========================================================================*/

/* ----------------------------------------------------------------------------
 * Acoustics / HC-SR04
 * --------------------------------------------------------------------------*/

/** Speed of sound in air, m/s (temperature dependent). */
export function speedOfSound(ambientTempC: number): number {
  return 331.3 + 0.606 * ambientTempC;
}

/** Round-trip echo pulse width in microseconds. */
export function hcsr04EchoUs(distanceCm: number, ambientTempC: number): number {
  const meters = Math.max(0, distanceCm) / 100;
  return (2 * meters) / speedOfSound(ambientTempC) * 1e6;
}

/** Distance in cm decoded from an echo pulse. */
export function hcsr04DistanceCm(echoUs: number, ambientTempC: number): number {
  return ((echoUs * 1e-6 * speedOfSound(ambientTempC)) / 2) * 100;
}

/* ----------------------------------------------------------------------------
 * DHT11 / DHT22
 * --------------------------------------------------------------------------*/

export interface DhtReading {
  temperatureC: number;
  humidity: number;
  valid: boolean;
  errorFlags: string[];
  heatIndexC: number;
}

/** Rothfusz heat-index regression (returns °C). */
export function heatIndexC(tempC: number, humidity: number): number {
  const t = (tempC * 9) / 5 + 32;
  const r = humidity;
  if (t < 80) return tempC;
  const hi =
    -42.379 +
    2.04901523 * t +
    10.14333127 * r -
    0.22475541 * t * r -
    0.00683783 * t * t -
    0.05481717 * r * r +
    0.00122874 * t * t * r +
    0.00085282 * t * r * r -
    0.00000199 * t * t * r * r;
  return ((hi - 32) * 5) / 9;
}

export function readDht11(temperatureC: number, humidity: number): DhtReading {
  const errors: string[] = [];
  let t = temperatureC;
  let h = humidity;
  if (t < 0 || t > 50) {
    errors.push('TEMP_RANGE');
    t = clamp(t, 0, 50);
  }
  if (h < 20 || h > 90) {
    errors.push('HUM_RANGE');
    h = clamp(h, 20, 90);
  }
  const tq = Math.round(t);
  const hq = Math.round(h);
  return {
    temperatureC: tq,
    humidity: hq,
    valid: errors.length === 0,
    errorFlags: errors,
    heatIndexC: heatIndexC(tq, hq),
  };
}

export function readDht22(temperatureC: number, humidity: number): DhtReading {
  const errors: string[] = [];
  let t = temperatureC;
  let h = humidity;
  if (t < -40 || t > 80) {
    errors.push('TEMP_RANGE');
    t = clamp(t, -40, 80);
  }
  if (h < 0 || h > 100) {
    errors.push('HUM_RANGE');
    h = clamp(h, 0, 100);
  }
  const tq = Math.round(t * 10) / 10;
  const hq = Math.round(h * 10) / 10;
  return {
    temperatureC: tq,
    humidity: hq,
    valid: errors.length === 0,
    errorFlags: errors,
    heatIndexC: heatIndexC(tq, hq),
  };
}

/** 40-bit DHT wire frame (humidity 16, temperature 16, checksum 8).
 *  Per Aosong AM2302/DHT22 datasheet: negative temperature uses bit 15 sign-magnitude. */
export function dhtFrameBytes(temperatureC: number, humidity: number, kind: 'dht11' | 'dht22' = 'dht22'): number[] {
  if (kind === 'dht11') {
    const hInt = clampInt(Math.round(humidity), 0, 100);
    const tInt = clampInt(Math.round(temperatureC), 0, 50);
    const bytes = [hInt & 0xff, 0, tInt & 0xff, 0];
    return [...bytes, (bytes[0] + bytes[1] + bytes[2] + bytes[3]) & 0xff];
  }
  const hRaw = clampInt(Math.round(humidity * 10), 0, 1000);
  const absT = clampInt(Math.round(Math.abs(temperatureC) * 10), 0, 0x7fff);
  const tRaw = temperatureC < 0 ? (0x8000 | absT) : absT;
  const bytes = [(hRaw >> 8) & 0xff, hRaw & 0xff, (tRaw >> 8) & 0xff, tRaw & 0xff];
  const checksum = (bytes[0] + bytes[1] + bytes[2] + bytes[3]) & 0xff;
  return [...bytes, checksum];
}

/* ----------------------------------------------------------------------------
 * DS18B20 1-Wire temperature sensor
 * --------------------------------------------------------------------------*/

/** Maxim/Dallas CRC8 (poly 0x8C, reflected). */
export function crc8Dallas(data: ArrayLike<number>): number {
  let crc = 0;
  for (let i = 0; i < data.length; i += 1) {
    let byte = data[i] & 0xff;
    for (let bit = 0; bit < 8; bit += 1) {
      const mix = (crc ^ byte) & 0x01;
      crc >>= 1;
      if (mix) crc ^= 0x8c;
      byte >>= 1;
    }
  }
  return crc & 0xff;
}

/** 12-bit signed raw value, 0.0625 °C per LSB. */
export function ds18b20Raw(temperatureC: number): number {
  const raw = Math.round(temperatureC / 0.0625);
  return clampInt(raw, -2048, 2047) & 0xffff;
}

export function ds18b20FromRaw(raw: number): number {
  const signed = (raw & 0x8000) !== 0 ? raw - 0x10000 : raw;
  return signed * 0.0625;
}

/** 9-byte scratchpad including CRC. */
export function ds18b20Scratchpad(temperatureC: number, th = 0x4b, tl = 0x46): number[] {
  const raw = ds18b20Raw(temperatureC);
  const scratchpad = [
    raw & 0xff,
    (raw >> 8) & 0xff,
    th & 0xff,
    tl & 0xff,
    0x7f, // config: 12-bit
    0xff,
    0x0c,
    0x10,
    0x00,
  ];
  scratchpad[8] = crc8Dallas(scratchpad.slice(0, 8));
  return scratchpad;
}

/** 64-bit ROM: family 0x28 + 48-bit serial + CRC. */
export function ds18b20Rom(serial: number): number[] {
  const rom = [0x28, 0, 0, 0, 0, 0, 0, 0];
  let s = serial >>> 0;
  for (let i = 1; i <= 6; i += 1) {
    rom[i] = s & 0xff;
    s >>>= 8;
  }
  rom[7] = crc8Dallas(rom.slice(0, 7));
  return rom;
}

/* ----------------------------------------------------------------------------
 * HX711 24-bit load-cell amplifier
 * --------------------------------------------------------------------------*/

export function hx711Raw(weightGrams: number, scaleFactor: number, tareOffset = 0): number {
  return clampInt(tareOffset + weightGrams * scaleFactor, -8388608, 8388607);
}

export function hx711Weight(raw: number, scaleFactor: number, tareOffset = 0): number {
  if (scaleFactor === 0) return 0;
  return (raw - tareOffset) / scaleFactor;
}

export function hx711Bytes(raw: number): number[] {
  const v = raw & 0xffffff;
  return [(v >> 16) & 0xff, (v >> 8) & 0xff, v & 0xff];
}

/* ----------------------------------------------------------------------------
 * ACS712 current sensor
 * --------------------------------------------------------------------------*/

export type Acs712Variant = '5A' | '20A' | '30A';

export function acs712Sensitivity(variant: Acs712Variant | string): number {
  switch (variant) {
    case '5A':
      return 0.185;
    case '30A':
      return 0.066;
    case '20A':
    default:
      return 0.1;
  }
}

export function acs712Voltage(
  currentAmps: number,
  variant: Acs712Variant | string = '20A',
  vcc = 5,
): number {
  return clamp(vcc / 2 + currentAmps * acs712Sensitivity(variant), 0, vcc);
}

export function acs712Current(voltage: number, variant: Acs712Variant | string = '20A', vcc = 5): number {
  return (voltage - vcc / 2) / acs712Sensitivity(variant);
}

/* ----------------------------------------------------------------------------
 * Rotary encoder quadrature
 * --------------------------------------------------------------------------*/

/** Gray-code sequence: 00 -> 01 -> 11 -> 10 (CW). */
export const QUADRATURE: ReadonlyArray<readonly [number, number]> = [
  [0, 0],
  [0, 1],
  [1, 1],
  [1, 0],
];

export function quadraturePhase(step: number): { a: 0 | 1; b: 0 | 1 } {
  const idx = ((step % 4) + 4) % 4;
  const [a, b] = QUADRATURE[idx];
  return { a: a as 0 | 1, b: b as 0 | 1 };
}

/* ----------------------------------------------------------------------------
 * 4x4 matrix keypad
 * --------------------------------------------------------------------------*/

export class Keypad4x4 {
  readonly rows: number;
  readonly cols: number;
  readonly layout: string[][];
  pressed: { row: number; col: number } | null = null;

  constructor(
    rows = 4,
    cols = 4,
    layout: string[][] = [
      ['1', '2', '3', 'A'],
      ['4', '5', '6', 'B'],
      ['7', '8', '9', 'C'],
      ['*', '0', '#', 'D'],
    ],
  ) {
    this.rows = rows;
    this.cols = cols;
    this.layout = layout;
  }

  press(key: string): boolean {
    for (let r = 0; r < this.layout.length; r += 1) {
      const c = this.layout[r].indexOf(key);
      if (c >= 0) {
        this.pressed = { row: r, col: c };
        return true;
      }
    }
    return false;
  }

  pressAt(row: number, col: number): void {
    if (row < 0 || row >= this.rows || col < 0 || col >= this.cols) return;
    this.pressed = { row, col };
  }

  release(): void {
    this.pressed = null;
  }

  get key(): string | null {
    if (!this.pressed) return null;
    return this.layout[this.pressed.row]?.[this.pressed.col] ?? null;
  }

  /** Columns electrically shorted to `row` while a key is pressed. */
  columnMask(row: number): number {
    if (!this.pressed || this.pressed.row !== row) return 0;
    return 1 << this.pressed.col;
  }

  /** Rows electrically shorted to `col` while a key is pressed. */
  rowMask(col: number): number {
    if (!this.pressed || this.pressed.col !== col) return 0;
    return 1 << this.pressed.row;
  }
}

/* ----------------------------------------------------------------------------
 * NEC infrared
 * --------------------------------------------------------------------------*/

/** Build a 32-bit NEC frame: address, ~address, command, ~command (LSB first). */
export function necFrame(address: number, command: number): number {
  const a = address & 0xff;
  const c = command & 0xff;
  return (
    (a | ((~a & 0xff) << 8) | (c << 16) | ((~c & 0xff) << 24)) >>> 0
  );
}

export function necDecode(raw: number): { address: number; command: number; valid: boolean } {
  const a = raw & 0xff;
  const na = (raw >>> 8) & 0xff;
  const c = (raw >>> 16) & 0xff;
  const nc = (raw >>> 24) & 0xff;
  return {
    address: a,
    command: c,
    valid: ((a ^ na) & 0xff) === 0xff && ((c ^ nc) & 0xff) === 0xff,
  };
}

export const NEC_REMOTE_CODES: Readonly<Record<string, number>> = {
  power: 0x45,
  menu: 0x46,
  test: 0x47,
  up: 0x09,
  down: 0x19,
  left: 0x44,
  right: 0x43,
  ok: 0x40,
  play: 0x40,
  volup: 0x15,
  voldown: 0x07,
  '0': 0x16,
  '1': 0x0c,
  '2': 0x18,
  '3': 0x5e,
  '4': 0x08,
  '5': 0x1c,
  '6': 0x5a,
  '7': 0x42,
  '8': 0x52,
  '9': 0x4a,
};

export class IrReceiver {
  readonly queue: number[] = [];
  lastFrame = 0;
  lastAtNs = 0;

  push(raw: number, nowNs = 0): void {
    this.queue.push(raw >>> 0);
    if (this.queue.length > 16) this.queue.shift();
    this.lastFrame = raw >>> 0;
    this.lastAtNs = nowNs;
  }

  pop(): number | undefined {
    return this.queue.shift();
  }

  get available(): number {
    return this.queue.length;
  }
}

/* ----------------------------------------------------------------------------
 * Analog sensor transfer functions
 * --------------------------------------------------------------------------*/

export type AnalogSensorKind =
  | 'mq2'
  | 'mq135'
  | 'soil-moisture'
  | 'rain-sensor'
  | 'water-level-sensor'
  | 'sound-ky037'
  | 'joystick'
  | 'pir-hcsr501'
  | 'flame-sensor'
  | 'hall-a3144'
  | 'sw420-vibration'
  | 'ttp223-touch'
  | 'ldr'
  | 'ntc'
  | 'potentiometer'
  | 'acs712';

/** MQ-series gas sensor: Rs/R0 = a * ppm^-b, output across RL. */
export function mqVoltage(ppm: number, vcc = 5, rlK = 10, r0K = 10, b = 0.7): number {
  const rs = r0K * Math.pow(Math.max(1, ppm) / 100, -b);
  return clamp((vcc * rlK) / (rlK + rs), 0, vcc);
}

/** Steinhart-Hart / Beta model NTC resistance. */
export function thermistorResistance(
  temperatureC: number,
  r0 = 10000,
  beta = 3950,
  t0 = 25,
): number {
  const t = temperatureC + 273.15;
  const tRef = t0 + 273.15;
  return r0 * Math.exp(beta * (1 / t - 1 / tRef));
}

/** LDR resistance vs illuminance. */
export function ldrResistance(lux: number, r10 = 12000, gamma = 0.75): number {
  return r10 * Math.pow(10 / Math.max(0.1, lux), gamma);
}

/** Potentiometer wiper voltage for a 0..1 alpha. */
export function potentiometerVoltage(alpha: number, vcc = 5): number {
  return clamp(alpha, 0, 1) * vcc;
}

/** Voltage-divider helper for a resistive sensor against a fixed resistor. */
export function dividerVoltage(rTop: number, rBottom: number, vcc = 5): number {
  const total = rTop + rBottom;
  if (total <= 0) return 0;
  return clamp((vcc * rBottom) / total, 0, vcc);
}

export interface AnalogReading {
  voltage: number;
  digital?: 0 | 1;
  extra?: Record<string, number>;
}

/**
 * Compute the analog output of a sensor from its attrs.
 * Returns null when the type is not an analog sensor.
 */
export function analogReading(
  type: string,
  attrs: Record<string, string | number | boolean>,
  ambientTempC: number,
  vcc = 5,
): AnalogReading | null {
  const t = type.toLowerCase();

  if (t.includes('mq2')) {
    const ppm = numericAttr(attrs, 'ppm', 200);
    const threshold = numericAttr(attrs, 'threshold', 1000);
    return { voltage: mqVoltage(ppm, vcc, 10, 10, 0.7), digital: ppm >= threshold ? 0 : 1, extra: { ppm, threshold } };
  }
  if (t.includes('mq135')) {
    const ppm = numericAttr(attrs, 'ppm', 400);
    const threshold = numericAttr(attrs, 'threshold', 1000);
    return { voltage: mqVoltage(ppm, vcc, 10, 20, 0.6), digital: ppm >= threshold ? 0 : 1, extra: { ppm, threshold } };
  }
  if (t.includes('soil')) {
    const moisture = clamp(numericAttr(attrs, 'moisture', 40), 0, 100);
    // capacitive probe: dry ~3.0 V, wet ~1.2 V
    return { voltage: clamp(3.0 - 1.8 * (moisture / 100), 0, vcc), digital: moisture < 30 ? 1 : 0, extra: { moisture } };
  }
  if (t.includes('water-level')) {
    const levelPct = clamp(numericAttr(attrs, 'levelPct', 35), 0, 100);
    // Real HW-038 immersion trace sensor: ~0.1V dry -> ~3.6V submerged at 5V Vcc
    const voltage = clamp(0.1 + (levelPct / 100) * (vcc * 0.72), 0, vcc);
    return { voltage, digital: levelPct >= 50 ? 1 : 0, extra: { levelPct } };
  }
  if (t.includes('rain')) {
    const wetness = clamp(
      attrs.level !== undefined ? numericAttr(attrs, 'level', 0) : numericAttr(attrs, 'wetness', 30),
      0,
      100,
    );
    return {
      voltage: clamp(vcc - (wetness / 100) * (vcc - 0.4), 0, vcc),
      digital: wetness >= 50 ? 0 : 1,
      extra: { wetness, level: wetness },
    };
  }
  if (t.includes('ky037') || t.includes('sound')) {
    const clap = boolAttr(attrs, 'clap', false);
    const db = attrs.db !== undefined ? clamp(numericAttr(attrs, 'db', 40), 0, 120) : undefined;
    const level = clap
      ? 100
      : db !== undefined
        ? clamp((db / 120) * 100, 0, 100)
        : clamp(numericAttr(attrs, 'level', 30), 0, 100);
    const rms = (level / 100) * (vcc / 2);
    return {
      voltage: clamp(vcc / 2 + rms, 0, vcc),
      digital: clap || level >= 62 ? 1 : 0,
      extra: { level, db: db ?? Math.round((level / 100) * 120) },
    };
  }
  if (t.includes('joystick')) {
    const rawX = attrs.x !== undefined ? numericAttr(attrs, 'x', 512) : 512;
    const rawY = attrs.y !== undefined ? numericAttr(attrs, 'y', 512) : 512;
    const isNormalized = Math.abs(rawX) <= 1 && Math.abs(rawY) <= 1;
    const normAxis = (v: number) =>
      isNormalized ? clamp(v, -1, 1) : clamp((v - 511.5) / 511.5, -1, 1);
    const x = normAxis(rawX);
    const y = normAxis(rawY);
    const pressed = boolAttr(attrs, 'pressed', false);
    return {
      voltage: clamp(vcc / 2 + x * (vcc / 2), 0, vcc),
      digital: pressed ? 0 : 1,
      extra: { x, y, vy: clamp(vcc / 2 + y * (vcc / 2), 0, vcc) },
    };
  }
  if (t.includes('flame')) {
    const rawFlame = attrs.flame;
    const flame =
      typeof rawFlame === 'boolean'
        ? (rawFlame ? 100 : 0)
        : clamp(numericAttr(attrs, 'flame', 0), 0, 100);
    return {
      voltage: clamp(4.5 - (flame / 100) * 4.0, 0, vcc),
      digital: flame > 50 ? 0 : 1,
      extra: { flame },
    };
  }
  if (t.includes('hall') || t.includes('a3144')) {
    const magnet =
      attrs.magnetic !== undefined
        ? boolAttr(attrs, 'magnetic', false)
        : boolAttr(attrs, 'magnet', false);
    return { voltage: magnet ? 0.1 : 4.9, digital: magnet ? 0 : 1 };
  }
  if (t.includes('sw420') || t.includes('vibration')) {
    const vibration = boolAttr(attrs, 'vibration', false);
    return { voltage: vibration ? 4.8 : 0.2, digital: vibration ? 1 : 0 };
  }
  if (t.includes('ttp223') || t.includes('touch')) {
    const touched = boolAttr(attrs, 'touched', false);
    return { voltage: touched ? 4.9 : 0.05, digital: touched ? 1 : 0 };
  }
  if (t.includes('pir') || t.includes('hcsr501')) {
    const motion = boolAttr(attrs, 'motion', false);
    return { voltage: motion ? 3.3 : 0.0, digital: motion ? 1 : 0 };
  }
  if (t.includes('ldr')) {
    const lux = numericAttr(attrs, 'lux', 300);
    const rLdr = ldrResistance(lux);
    return {
      voltage: dividerVoltage(rLdr, 10000, vcc),
      extra: { lux, resistance: rLdr },
    };
  }
  if (t.includes('ntc') || t.includes('thermistor')) {
    const temp =
      attrs.tempC !== undefined
        ? numericAttr(attrs, 'tempC', ambientTempC)
        : numericAttr(attrs, 'temperature', ambientTempC);
    const rNtc = thermistorResistance(temp);
    return {
      voltage: dividerVoltage(10000, rNtc, vcc),
      extra: { temperature: temp, tempC: temp, resistance: rNtc },
    };
  }
  if (t.includes('potentiometer') || t.includes('pot')) {
    const raw =
      attrs.position !== undefined
        ? numericAttr(attrs, 'position', 50)
        : numericAttr(attrs, 'value', 50);
    const alpha = clamp(
      attrs.position !== undefined ? (raw >= 1 ? raw / 100 : raw) : raw > 1 ? raw / 100 : raw,
      0,
      1,
    );
    return { voltage: potentiometerVoltage(alpha, vcc), extra: { position: alpha } };
  }
  if (t.includes('acs712')) {
    const current = numericAttr(attrs, 'currentA', numericAttr(attrs, 'currentAmps', 0));
    const variant = stringAttr(attrs, 'variant', '20A');
    return {
      voltage: acs712Voltage(current, variant, vcc),
      extra: { currentA: current, currentAmps: current },
    };
  }
  return null;
}

/* ----------------------------------------------------------------------------
 * Sensor classification + bank
 * --------------------------------------------------------------------------*/

export type SensorKind =
  | 'hcsr04'
  | 'dht11'
  | 'dht22'
  | 'ds18b20'
  | 'hx711'
  | 'acs712'
  | 'rotary-encoder'
  | 'keypad-4x4'
  | 'ir-receiver'
  | 'ir-remote'
  | 'analog';

export function classifySensor(type: string): SensorKind | null {
  const t = type.toLowerCase();
  if (t.includes('hcsr04') || t.includes('hc-sr04') || t.includes('ultrasonic')) return 'hcsr04';
  if (t.includes('dht11')) return 'dht11';
  if (t.includes('dht22') || t.includes('am2302')) return 'dht22';
  if (t.includes('ds18b20')) return 'ds18b20';
  if (t.includes('hx711') || t.includes('load-cell')) return 'hx711';
  if (t.includes('acs712')) return 'acs712';
  if (t.includes('rotary') || t.includes('encoder')) return 'rotary-encoder';
  if (t.includes('keypad')) return 'keypad-4x4';
  if (t.includes('ir-receiver') || t.includes('irrecv') || t.includes('ir-recv')) return 'ir-receiver';
  if (t.includes('ir-remote') || t.includes('remote')) return 'ir-remote';
  if (
    analogReading(type, {}, 25) !== null ||
    /mq2|mq135|soil|rain|water-level|ky037|joystick|pir|flame|hall|a3144|sw420|vibration|ttp223|touch|ldr|ntc|thermistor|potentiometer/.test(
      t,
    )
  ) {
    return 'analog';
  }
  return null;
}

export interface SensorReading {
  partId: string;
  kind: string;
  analogVoltage?: number;
  digitalLevel?: 0 | 1 | 'Z' | 'X';
  temperatureC?: number;
  humidity?: number;
  heatIndexC?: number;
  distanceCm?: number;
  distanceMm?: number;
  echoUs?: number;
  weightGrams?: number;
  raw24?: number;
  currentAmps?: number;
  lux?: number;
  ppm?: number;
  headingDeg?: number;
  key?: string | null;
  encoderStep?: number;
  irFrame?: number;
  errorFlags: string[];
  visual: ComponentRuntimeVisual;
}

export class SensorBank {
  private readonly readings = new Map<string, SensorReading>();
  private readonly encoders = new Map<string, number>();
  private readonly keypads = new Map<string, Keypad4x4>();
  private readonly irReceivers = new Map<string, IrReceiver>();
  private readonly lastRemoteKey = new Map<string, string>();
  private readonly pirHold = new Map<string, number>();
  private elapsedSec = 0;

  constructor(readonly env: BusEnvironment) {
    this.rebuild();
  }

  rebuild(): void {
    this.readings.clear();
    this.encoders.clear();
    this.keypads.clear();
    this.irReceivers.clear();
    this.lastRemoteKey.clear();
    this.pirHold.clear();
    for (const part of this.env.components) {
      const kind = classifySensor(part.type);
      if (kind === null) continue;
      if (kind === 'rotary-encoder') this.encoders.set(part.id, 0);
      if (kind === 'keypad-4x4') this.keypads.set(part.id, new Keypad4x4());
      if (kind === 'ir-receiver' || kind === 'ir-remote') {
        this.irReceivers.set(part.id, new IrReceiver());
      }
    }
    this.update(0, 0);
  }

  update(nowNs: number, dtSec: number): void {
    this.elapsedSec += Math.max(0, dtSec);
    // Process ir-remote transmitters before ir-receiver parts so receivers see frames on the same tick
    for (const part of this.env.components) {
      const kind = classifySensor(part.type);
      if (kind !== 'ir-remote') continue;
      this.readings.set(part.id, this.computeReading(part, kind, nowNs));
    }
    for (const part of this.env.components) {
      const kind = classifySensor(part.type);
      if (kind === null || kind === 'ir-remote') continue;
      const reading = this.computeReading(part, kind, nowNs);
      this.readings.set(part.id, reading);
    }
  }

  private computeReading(part: PlacedComponent, kind: SensorKind, nowNs: number): SensorReading {
    const attrs = part.attrs;
    const ambient = this.env.ambientTempC();
    const base: SensorReading = {
      partId: part.id,
      kind,
      errorFlags: [],
      visual: { partId: part.id },
    };

    switch (kind) {
      case 'hcsr04': {
        const distanceCm = clamp(numericAttr(attrs, 'distanceCm', 50), 2, 400);
        const localTemp = attrs.tempC !== undefined ? numericAttr(attrs, 'tempC', ambient) : ambient;
        const echoUs = hcsr04EchoUs(distanceCm, localTemp);
        return {
          ...base,
          distanceCm,
          distanceMm: distanceCm * 10,
          echoUs,
          visual: {
            partId: part.id,
            textOverlay: `${distanceCm.toFixed(1)} cm`,
          },
        };
      }
      case 'dht11':
      case 'dht22': {
        const rawT =
          attrs.tempC !== undefined
            ? numericAttr(attrs, 'tempC', ambient)
            : numericAttr(attrs, 'temperature', ambient);
        const rawH = numericAttr(attrs, 'humidity', 45);
        const reading = kind === 'dht11' ? readDht11(rawT, rawH) : readDht22(rawT, rawH);
        return {
          ...base,
          temperatureC: reading.temperatureC,
          humidity: reading.humidity,
          heatIndexC: reading.heatIndexC,
          errorFlags: reading.errorFlags,
          visual: {
            partId: part.id,
            tempC: reading.temperatureC,
            textOverlay: `${reading.temperatureC.toFixed(1)}°C ${reading.humidity.toFixed(0)}%`,
          },
        };
      }
      case 'ds18b20': {
        const temp =
          attrs.tempC !== undefined
            ? numericAttr(attrs, 'tempC', ambient)
            : numericAttr(attrs, 'temperature', ambient);
        const raw = ds18b20Raw(temp);
        return {
          ...base,
          temperatureC: ds18b20FromRaw(raw),
          visual: { partId: part.id, tempC: ds18b20FromRaw(raw), textOverlay: `${ds18b20FromRaw(raw).toFixed(2)}°C` },
        };
      }
      case 'hx711': {
        const weight =
          attrs.grams !== undefined
            ? numericAttr(attrs, 'grams', 0)
            : numericAttr(attrs, 'weightGrams', 0);
        const scale = numericAttr(attrs, 'scaleFactor', 420);
        const tare = numericAttr(attrs, 'tareOffset', 0);
        const raw = hx711Raw(weight, scale, tare);
        return {
          ...base,
          weightGrams: weight,
          raw24: raw,
          visual: { partId: part.id, textOverlay: `${weight.toFixed(1)} g` },
        };
      }
      case 'acs712': {
        const ipPNet = this.env.netlist.netOf(part.id, 'IP+');
        const ipMNet = this.env.netlist.netOf(part.id, 'IP-');
        const senseWired =
          ipPNet !== undefined &&
          ipMNet !== undefined &&
          this.env.netlist.pinsOnNet(ipPNet).length > 1 &&
          this.env.netlist.pinsOnNet(ipMNet).length > 1;
        const current = senseWired
          ? (this.env.netlist.voltageOf(part.id, 'IP+') - this.env.netlist.voltageOf(part.id, 'IP-')) / 0.01
          : attrs.currentA !== undefined
            ? numericAttr(attrs, 'currentA', 0)
            : numericAttr(attrs, 'currentAmps', 0);
        const variant = stringAttr(attrs, 'variant', '20A');
        const vSupply = this.env.netlist.voltageOf(part.id, 'VCC') - this.env.netlist.voltageOf(part.id, 'GND');
        const acsVcc = vSupply > 2.5 ? vSupply : this.env.ioVoltage;
        return {
          ...base,
          currentAmps: current,
          analogVoltage: acs712Voltage(current, variant, acsVcc),
          visual: { partId: part.id, textOverlay: `${current.toFixed(2)} A` },
        };
      }
      case 'rotary-encoder': {
        const step = Number.isFinite(Number(attrs.position))
          ? Math.trunc(Number(attrs.position))
          : Number.isFinite(Number(attrs.steps))
            ? Math.trunc(Number(attrs.steps))
            : (this.encoders.get(part.id) ?? 0);
        const q = quadraturePhase(step);
        return {
          ...base,
          encoderStep: step,
          digitalLevel: q.a as 0 | 1,
          visual: { partId: part.id, textOverlay: `${step} (A=${q.a} B=${q.b})` },
        };
      }
      case 'keypad-4x4': {
        const keypad = this.keypads.get(part.id);
        const attrKey = (
          stringAttr(attrs, 'key', '') || stringAttr(attrs, 'pressedKey', '')
        ).trim();
        if (keypad) {
          if (attrKey.length > 0 && keypad.key !== attrKey[0]) {
            keypad.press(attrKey[0]);
          } else if (
            attrKey.length === 0 &&
            (attrs.key !== undefined || attrs.pressedKey !== undefined) &&
            keypad.key !== null
          ) {
            keypad.release();
          }
        }
        const key = keypad?.key ?? (attrKey ? attrKey[0] : null);
        return {
          ...base,
          key,
          visual: { partId: part.id, textOverlay: key ?? '—' },
        };
      }
      case 'ir-remote': {
        const rawCode = String(attrs.code ?? '').trim();
        const prev = this.lastRemoteKey.get(part.id) ?? '';
        let frame = 0;
        if (rawCode && (rawCode !== prev || Boolean(attrs.send))) {
          this.lastRemoteKey.set(part.id, rawCode);
          const parsed = rawCode.toLowerCase().startsWith('0x')
            ? parseInt(rawCode, 16)
            : (NEC_REMOTE_CODES[rawCode.toLowerCase()] ?? parseInt(rawCode, 16)) || 0;
          frame = parsed > 0xff ? (parsed >>> 0) : necFrame(0x00, parsed & 0xff);
          for (const rx of this.irReceivers.values()) {
            rx.push(frame, nowNs);
          }
        }
        return {
          ...base,
          irFrame: frame,
          visual: {
            partId: part.id,
            textOverlay: rawCode ? `IR TX ${rawCode}` : 'IR Remote',
          },
        };
      }
      case 'ir-receiver': {
        const receiver = this.irReceivers.get(part.id);
        const frame = receiver?.lastFrame ?? 0;
        const decoded = necDecode(frame);
        return {
          ...base,
          irFrame: frame,
          digitalLevel: receiver && receiver.available > 0 ? 0 : 1,
          visual: {
            partId: part.id,
            lastRfPacket: frame !== 0 ? `0x${frame.toString(16).toUpperCase().padStart(8, '0')}` : undefined,
            textOverlay:
              frame !== 0
                ? `NEC 0x${frame.toString(16).toUpperCase().padStart(8, '0')} (cmd 0x${decoded.command.toString(16)})`
                : 'IR idle',
          },
        };
      }
      case 'analog':
      default: {
        const analog = analogReading(part.type, attrs, ambient, this.env.ioVoltage);
        if (!analog) return base;

        // PIR hold timer (honors catalog holdMs slider, default 5000 ms)
        let digital = analog.digital;
        const t = part.type.toLowerCase();
        if (t.includes('pir') || t.includes('hcsr501')) {
          const holdNs = Math.max(0, numericAttr(attrs, 'holdMs', 5000)) * 1e6;
          if (analog.digital === 1) this.pirHold.set(part.id, nowNs + holdNs);
          const holdUntil = this.pirHold.get(part.id) ?? 0;
          digital = analog.digital === 1 || nowNs < holdUntil ? 1 : 0;
        }

        return {
          ...base,
          analogVoltage: analog.voltage,
          digitalLevel: digital,
          ppm: analog.extra?.ppm,
          lux: analog.extra?.lux,
          temperatureC: analog.extra?.temperature,
          currentAmps: analog.extra?.currentAmps,
          visual: {
            partId: part.id,
            textOverlay: `${analog.voltage.toFixed(2)} V`,
            tempC: analog.extra?.temperature,
          },
        };
      }
    }
  }

  get(partId: string): SensorReading | undefined {
    return this.readings.get(partId);
  }

  all(): Map<string, SensorReading> {
    return this.readings;
  }

  visuals(): Map<string, ComponentRuntimeVisual> {
    const out = new Map<string, ComponentRuntimeVisual>();
    for (const reading of this.readings.values()) out.set(reading.partId, reading.visual);
    return out;
  }

  /** Advance a rotary encoder and return the new quadrature step. */
  encoderStep(partId: string, direction: 1 | -1): number {
    const step = ((this.encoders.get(partId) ?? 0) + direction + 4) % 4;
    this.encoders.set(partId, step);
    return step;
  }

  keypad(partId: string): Keypad4x4 | undefined {
    return this.keypads.get(partId);
  }

  pressKey(partId: string, key: string): boolean {
    return this.keypads.get(partId)?.press(key) ?? false;
  }

  releaseKey(partId: string): void {
    this.keypads.get(partId)?.release();
  }

  irReceiver(partId: string): IrReceiver | undefined {
    return this.irReceivers.get(partId);
  }

  /** Emit a NEC frame from an IR remote and queue it on the receiver. */
  emitIr(remotePartId: string, key: string, nowNs: number): number {
    const code = (NEC_REMOTE_CODES[key.toLowerCase()] ?? parseInt(key, 16)) || 0;
    const frame = necFrame(0x00, code);
    this.irReceivers.get(remotePartId)?.push(frame, nowNs);
    return frame;
  }

  /**
   * Electrical shorts created by pressed matrix keys, for the circuit solver.
   * Row pin = `R<row>`, column pin = `C<col>`.
   */
  keypadShorts(): Array<{ partId: string; pinA: string; pinB: string }> {
    const shorts: Array<{ partId: string; pinA: string; pinB: string }> = [];
    for (const [partId, keypad] of this.keypads) {
      if (keypad.pressed) {
        shorts.push({
          partId,
          pinA: `R${keypad.pressed.row + 1}`,
          pinB: `C${keypad.pressed.col + 1}`,
        });
      }
    }
    return shorts;
  }

  get elapsed(): number {
    return this.elapsedSec;
  }
}
