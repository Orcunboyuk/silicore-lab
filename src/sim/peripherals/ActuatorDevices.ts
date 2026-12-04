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
 * SILICORE LAB — Actuator device models
 * ==========================================================================*/

/* ----------------------------------------------------------------------------
 * Servo (SG90 / MG996R)
 * --------------------------------------------------------------------------*/

export interface ServoState {
  partId: string;
  targetDeg: number;
  currentDeg: number;
  slewRateDegPerSec: number;
  idleCurrentMa: number;
  movingCurrentMa: number;
  currentMa: number;
  moving: boolean;
}

export class ServoBank {
  private readonly servos = new Map<string, ServoState>();
  private readonly env: BusEnvironment;

  constructor(env: BusEnvironment) {
    this.env = env;
    this.rebuild();
  }

  rebuild(): void {
    this.servos.clear();
    for (const part of this.env.components) {
      const t = part.type.toLowerCase();
      if (!(t.includes('sg90') || t.includes('mg996') || t.includes('servo'))) continue;
      const slew = t.includes('mg996') ? 300 : 500;
      this.servos.set(part.id, {
        partId: part.id,
        targetDeg: clamp(numericAttr(part.attrs, 'angle', 90), 0, 180),
        currentDeg: clamp(numericAttr(part.attrs, 'angle', 90), 0, 180),
        slewRateDegPerSec: slew,
        idleCurrentMa: 8,
        movingCurrentMa: 180,
        currentMa: 8,
        moving: false,
      });
    }
  }

  write(partId: string, angleOrUs: number): void {
    const s = this.servos.get(partId);
    if (!s) return;
    let angle = angleOrUs;
    if (angleOrUs > 180) {
      // microseconds: 1000..2000 -> 0..180
      angle = ((clamp(angleOrUs, 500, 2500) - 1000) / 1000) * 180;
    }
    s.targetDeg = clamp(angle, 0, 180);
  }

  update(_nowNs: number, dtSec: number): void {
    for (const s of this.servos.values()) {
      const diff = s.targetDeg - s.currentDeg;
      const maxStep = s.slewRateDegPerSec * Math.max(0, dtSec);
      if (Math.abs(diff) <= maxStep) {
        s.currentDeg = s.targetDeg;
        s.moving = false;
      } else {
        s.currentDeg += Math.sign(diff) * maxStep;
        s.moving = true;
      }
      s.currentMa = s.moving ? s.movingCurrentMa : s.idleCurrentMa;
    }
  }

  get(partId: string): ServoState | undefined {
    return this.servos.get(partId);
  }

  visuals(): Map<string, ComponentRuntimeVisual> {
    const out = new Map<string, ComponentRuntimeVisual>();
    for (const s of this.servos.values()) {
      out.set(s.partId, { partId: s.partId, servoAngle: s.currentDeg });
    }
    return out;
  }
}

/* ----------------------------------------------------------------------------
 * Stepper (28BYJ-48, A4988)
 * --------------------------------------------------------------------------*/

export interface StepperState {
  partId: string;
  steps: number;
  angleDeg: number;
  stepsPerRev: number;
  currentMa: number;
}

export class StepperBank {
  private readonly steppers = new Map<string, StepperState>();
  private readonly env: BusEnvironment;

  constructor(env: BusEnvironment) {
    this.env = env;
    this.rebuild();
  }

  rebuild(): void {
    this.steppers.clear();
    for (const part of this.env.components) {
      const t = part.type.toLowerCase();
      if (!(t.includes('28byj') || t.includes('stepper') || t.includes('a4988'))) continue;
      const spr = t.includes('28byj') ? 2048 : 200;
      this.steppers.set(part.id, {
        partId: part.id,
        steps: 0,
        angleDeg: 0,
        stepsPerRev: spr,
        currentMa: 0,
      });
    }
  }

  step(partId: string, steps: number): void {
    const s = this.steppers.get(partId);
    if (!s) return;
    s.steps += steps;
    s.angleDeg = (s.steps / s.stepsPerRev) * 360;
    s.currentMa = steps !== 0 ? 200 : 0;
  }

  setRpm(partId: string, rpm: number): void {
    // store as attr for visual
    const part = this.env.components.find((p) => p.id === partId);
    if (part) part.attrs.rpm = rpm;
  }

  visuals(): Map<string, ComponentRuntimeVisual> {
    const out = new Map<string, ComponentRuntimeVisual>();
    for (const s of this.steppers.values()) {
      out.set(s.partId, { partId: s.partId, stepperAngle: s.angleDeg, stepperSteps: s.steps });
    }
    return out;
  }
}

/* ----------------------------------------------------------------------------
 * DC Motor (L298N)
 * --------------------------------------------------------------------------*/

export interface DcMotorState {
  partId: string;
  rpm: number;
  dir: -1 | 0 | 1;
  currentMa: number;
}

export class DcMotorBank {
  private readonly motors = new Map<string, DcMotorState>();
  private readonly env: BusEnvironment;

  constructor(env: BusEnvironment) {
    this.env = env;
    this.rebuild();
  }

  rebuild(): void {
    this.motors.clear();
    for (const part of this.env.components) {
      const t = part.type.toLowerCase();
      if (!(t.includes('l298') || t.includes('dc-motor') || t.includes('motor'))) continue;
      if (t.includes('servo') || t.includes('stepper')) continue;
      this.motors.set(part.id, {
        partId: part.id,
        rpm: 0,
        dir: 0,
        currentMa: 0,
      });
    }
  }

  set(partId: string, rpm: number, dir: -1 | 0 | 1): void {
    const m = this.motors.get(partId);
    if (!m) return;
    m.rpm = Math.max(0, rpm);
    m.dir = dir;
    m.currentMa = dir === 0 ? 0 : (m.rpm / 1000) * 500 + 100;
  }

  visuals(): Map<string, ComponentRuntimeVisual> {
    const out = new Map<string, ComponentRuntimeVisual>();
    for (const m of this.motors.values()) {
      out.set(m.partId, { partId: m.partId, motorRpm: m.rpm, motorDir: m.dir });
    }
    return out;
  }
}

/* ----------------------------------------------------------------------------
 * Buzzer
 * --------------------------------------------------------------------------*/

export interface BuzzerState {
  partId: string;
  freqHz: number;
  active: boolean;
  timbre: 'piezo' | 'speaker';
}

export class BuzzerBank {
  private readonly buzzers = new Map<string, BuzzerState>();
  private readonly env: BusEnvironment;

  constructor(env: BusEnvironment) {
    this.env = env;
    this.rebuild();
  }

  rebuild(): void {
    this.buzzers.clear();
    for (const part of this.env.components) {
      const t = part.type.toLowerCase();
      if (!(t.includes('buzzer') || t.includes('piezo') || t.includes('speaker'))) continue;
      this.buzzers.set(part.id, {
        partId: part.id,
        freqHz: 0,
        active: false,
        timbre: t.includes('speaker') ? 'speaker' : 'piezo',
      });
    }
  }

  tone(partId: string, freqHz: number, active: boolean): void {
    const b = this.buzzers.get(partId);
    if (!b) return;
    b.freqHz = Math.max(0, freqHz);
    b.active = active && freqHz > 0;
  }

  visuals(): Map<string, ComponentRuntimeVisual> {
    const out = new Map<string, ComponentRuntimeVisual>();
    for (const b of this.buzzers.values()) {
      out.set(b.partId, {
        partId: b.partId,
        buzzerFreqHz: b.freqHz,
        buzzerActive: b.active,
        textOverlay: b.active ? `${Math.round(b.freqHz)} Hz` : undefined,
      });
    }
    return out;
  }
}

/* ----------------------------------------------------------------------------
 * Relay
 * --------------------------------------------------------------------------*/

export interface RelayState {
  partId: string;
  channels: boolean[];
}

export class RelayBank {
  private readonly relays = new Map<string, RelayState>();
  private readonly env: BusEnvironment;

  constructor(env: BusEnvironment) {
    this.env = env;
    this.rebuild();
  }

  rebuild(): void {
    this.relays.clear();
    for (const part of this.env.components) {
      const t = part.type.toLowerCase();
      if (!t.includes('relay')) continue;
      const channels = t.includes('4ch') || t.includes('4-ch') ? 4 : 1;
      this.relays.set(part.id, { partId: part.id, channels: new Array<boolean>(channels).fill(false) });
    }
  }

  set(partId: string, channel: number, closed: boolean): void {
    const r = this.relays.get(partId);
    if (!r) return;
    const idx = Math.max(0, Math.min(r.channels.length - 1, channel));
    r.channels[idx] = closed;
  }

  visuals(): Map<string, ComponentRuntimeVisual> {
    const out = new Map<string, ComponentRuntimeVisual>();
    for (const r of this.relays.values()) {
      // single-channel visual uses relayClosed
      out.set(r.partId, { partId: r.partId, relayClosed: r.channels[0] ?? false });
    }
    return out;
  }
}

/* ----------------------------------------------------------------------------
 * Actuator coordinator (bank aggregator)
 * --------------------------------------------------------------------------*/

export class ActuatorBank {
  readonly servos: ServoBank;
  readonly steppers: StepperBank;
  readonly motors: DcMotorBank;
  readonly buzzers: BuzzerBank;
  readonly relays: RelayBank;
  private readonly env: BusEnvironment;

  constructor(env: BusEnvironment) {
    this.env = env;
    this.servos = new ServoBank(env);
    this.steppers = new StepperBank(env);
    this.motors = new DcMotorBank(env);
    this.buzzers = new BuzzerBank(env);
    this.relays = new RelayBank(env);
  }

  rebuild(): void {
    this.servos.rebuild();
    this.steppers.rebuild();
    this.motors.rebuild();
    this.buzzers.rebuild();
    this.relays.rebuild();
  }

  update(nowNs: number, dtSec: number): void {
    this.servos.update(nowNs, dtSec);
  }

  visuals(): Map<string, ComponentRuntimeVisual> {
    const out = new Map<string, ComponentRuntimeVisual>();
    const merge = (m: Map<string, ComponentRuntimeVisual>) => {
      for (const [k, v] of m) out.set(k, v);
    };
    merge(this.servos.visuals());
    merge(this.steppers.visuals());
    merge(this.motors.visuals());
    merge(this.buzzers.visuals());
    merge(this.relays.visuals());
    return out;
  }

  setAttribute(partId: string, key: string, value: string | number | boolean): void {
    const part = this.env.components.find((p) => p.id === partId);
    if (part) part.attrs[key] = value;
  }
}