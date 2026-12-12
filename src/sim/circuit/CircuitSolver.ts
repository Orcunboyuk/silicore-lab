/**
 * CircuitSolver — Modified Nodal Analysis (MNA) DC solver with Newton-Raphson
 * iterations for non-linear elements (LEDs, diodes, Zener breakdown).
 *
 *   G * V = I      (partial-pivot Gaussian elimination)
 *
 * Every element is reduced to a two-terminal companion model:
 *   resistor     -> conductance
 *   Thevenin src -> conductance + current source (Norton equivalent)
 *   capacitor    -> backward-Euler companion (G = C/dt, I = G * V_prev)
 *   diode / LED  -> piecewise-linear companion (Vf + Rd) re-linearised each
 *                   Newton iteration from the previous node voltages.
 *
 * The solver also performs floating-net detection, deterministic 50 Hz noise
 * injection on floating inputs, short-circuit detection and thermal tracking.
 */

import type { ComponentDefinition } from '../../types/catalog';
import type {
  BranchTelemetry,
  ElectricalNode,
  PlacedComponent,
  WireEndpoint,
} from '../../types/simulator';
import {
  attrBool,
  attrNumber,
  attrString,
  clamp,
  findPin,
  getCatalogDef,
  getPartPins,
  pinKey,
  pickPin,
  type ComponentCatalog,
  type NetlistResult,
  type ResolvedPin,
} from './NetlistBuilder';

/* -------------------------------------------------------------------------- */
/* Public contracts                                                           */
/* -------------------------------------------------------------------------- */

export interface PinDriveSource {
  voltage: number;
  resistanceOhm: number;
  mode: 'voltage' | 'pullup' | 'pulldown' | 'highz' | 'pwm';
  duty?: number;
  freqHz?: number;
  label?: string;
}

export interface SolverPersistentState {
  capVoltages: Map<string, number>;
  capCurrents: Map<string, number>;
  partTempsC: Map<string, number>;
  burnedParts: Set<string>;
  logicStates: Map<string, unknown>;
}

export interface CircuitSolveResult {
  nodes: Map<string, ElectricalNode>;
  branches: Map<string, BranchTelemetry>;
  pinVoltages: Map<string, number>;
  mcuPinCurrentsMa?: Map<string, number>;
  mcuPackageCurrentsMa?: Map<string, number>;
  state: SolverPersistentState;
  totalCurrentMa: number;
  totalPowerMw: number;
}

export interface CircuitSolveOptions {
  ambientTempC?: number;
  strictPhysics?: boolean;
  dtSec?: number;
  simTimeNs?: number;
  pinDrives?: Map<string, PinDriveSource>;
  state?: SolverPersistentState;
  maxIterations?: number;
}

export function createSolverState(): SolverPersistentState {
  return {
    capVoltages: new Map<string, number>(),
    capCurrents: new Map<string, number>(),
    partTempsC: new Map<string, number>(),
    burnedParts: new Set<string>(),
    logicStates: new Map<string, unknown>(),
  };
}

/* -------------------------------------------------------------------------- */
/* Constants                                                                  */
/* -------------------------------------------------------------------------- */

const NODE_V_KEY = '__nodeVoltages';
const GMIN = 1e-9;
const MIN_RESISTANCE = 1e-3;
const SHORT_OHM = 1.0;
const SHORT_CURRENT_MA = 1200;

const LED_FORWARD_VOLTAGE: Record<string, number> = {
  red: 1.85,
  green: 2.15,
  yellow: 2.05,
  amber: 2.0,
  orange: 2.0,
  blue: 3.1,
  white: 3.1,
  ir: 1.25,
  infrared: 1.25,
  uv: 3.4,
  purple: 3.0,
};

const LED_DYNAMIC_RESISTANCE = 12;
const LED_STRESS_MA = 30;
const LED_BURN_MA = 50;
const LED_THERMAL_K_PER_MW = 0.14;

interface BatteryProfile {
  vFull: number;
  vNom: number;
  vCutoff: number;
  rIntOhm: number;
  defaultMah: number;
}

const BATTERY_PROFILES: Record<string, BatteryProfile> = {
  'battery-18650': { vFull: 4.2, vNom: 3.7, vCutoff: 2.9, rIntOhm: 0.06, defaultMah: 2600 },
  'battery-9v': { vFull: 9.2, vNom: 8.4, vCutoff: 6.2, rIntOhm: 1.5, defaultMah: 550 },
  'battery-aa-pack': { vFull: 6.32, vNom: 5.6, vCutoff: 4.2, rIntOhm: 0.6, defaultMah: 2400 },
  'battery-lipo-3s': { vFull: 12.6, vNom: 11.1, vCutoff: 9.3, rIntOhm: 0.08, defaultMah: 2200 },
  'battery-cr2032': { vFull: 3.1, vNom: 2.9, vCutoff: 2.1, rIntOhm: 15.0, defaultMah: 225 },
  'battery-aa': { vFull: 1.58, vNom: 1.4, vCutoff: 1.05, rIntOhm: 0.25, defaultMah: 2400 },
};

export function batteryOcv(profile: BatteryProfile, socPct: number): number {
  const s = clamp(socPct, 0, 100) / 100;
  if (s <= 0.001) return profile.vCutoff * 0.6;
  if (s >= 0.9) {
    const t = (s - 0.9) / 0.1;
    return profile.vNom + (profile.vFull - profile.vNom) * (0.55 + 0.45 * t);
  }
  if (s >= 0.15) {
    const t = (s - 0.15) / 0.75;
    return profile.vCutoff + (profile.vNom - profile.vCutoff) * (0.35 + 0.65 * t) + (profile.vFull - profile.vNom) * 0.55 * t;
  }
  const t = s / 0.15;
  return profile.vCutoff + (profile.vNom - profile.vCutoff) * 0.35 * t;
}

const POWER_DEFAULT_VOLTAGE: Record<string, number> = {
  'usb-5v-rail': 5,
  'vcc-5v': 5,
  'vcc-3v3': 3.3,
  'battery-9v': 9,
  'battery-18650': 3.7,
  'battery-aa': 1.5,
  'battery-aa-pack': 6,
  'battery-lipo-3s': 11.1,
  'battery-cr2032': 3,
  battery: 9,
  'bench-psu': 5,
  'power-supply': 5,
  vcc: 5,
};

const MCU_PATTERN =
  /^(arduino|raspberry-pi|rpi-pico|pico|esp32|esp8266|stm32|teensy|atmega|attiny|pic|mcs51|8051|mcu)/i;

const IC_PATTERN = /^ic-|^74hc|^74ls|^cd40/i;

const RELAY_COIL_OHM = 70;
const BUZZER_OHM = 40;
const MOTOR_OHM = 16;

/* -------------------------------------------------------------------------- */
/* MNA matrix                                                                 */
/* -------------------------------------------------------------------------- */

class MnaSystem {
  private readonly index = new Map<string, number>();
  private readonly size: number;
  private readonly g: Float64Array;
  private readonly b: Float64Array;

  constructor(netIds: string[], private readonly ref: string) {
    let n = 0;
    for (const id of netIds) {
      if (id !== ref) this.index.set(id, n++);
    }
    this.size = n;
    this.g = new Float64Array(n * n);
    this.b = new Float64Array(n);
  }

  private idx(net: string): number {
    if (net === this.ref) return -1;
    return this.index.get(net) ?? -1;
  }

  addConductance(a: string, k: string, value: number): void {
    if (!Number.isFinite(value) || value <= 0) return;
    const ia = this.idx(a);
    const ik = this.idx(k);
    const n = this.size;
    if (ia >= 0) this.g[ia * n + ia] += value;
    if (ik >= 0) this.g[ik * n + ik] += value;
    if (ia >= 0 && ik >= 0) {
      this.g[ia * n + ik] -= value;
      this.g[ik * n + ia] -= value;
    }
  }

  /** Current `value` flows from node a to node k (leaves a, enters k). */
  addCurrent(a: string, k: string, value: number): void {
    if (!Number.isFinite(value) || value === 0) return;
    const ia = this.idx(a);
    const ik = this.idx(k);
    if (ia >= 0) this.b[ia] -= value;
    if (ik >= 0) this.b[ik] += value;
  }

  /** Voltage-controlled current source: current leaving outA toward outK = gm * (VinA - VinK). */
  addVCCS(outA: string, outK: string, inA: string, inK: string, gm: number): void {
    if (!Number.isFinite(gm) || gm === 0) return;
    const io = this.idx(outA);
    const ik = this.idx(outK);
    const ii = this.idx(inA);
    const ikk = this.idx(inK);
    const n = this.size;
    if (io >= 0) {
      if (ii >= 0) this.g[io * n + ii] += gm;
      if (ikk >= 0) this.g[io * n + ikk] -= gm;
    }
    if (ik >= 0) {
      if (ii >= 0) this.g[ik * n + ii] -= gm;
      if (ikk >= 0) this.g[ik * n + ikk] += gm;
    }
  }

  solve(): Map<string, number> {
    const n = this.size;
    const out = new Map<string, number>();
    out.set(this.ref, 0);
    if (n === 0) return out;

    const stride = n + 1;
    const A = new Float64Array(n * stride);
    for (let r = 0; r < n; r++) {
      A[r * stride + n] = this.b[r];
      for (let c = 0; c < n; c++) A[r * stride + c] = this.g[r * n + c];
    }

    for (let col = 0; col < n; col++) {
      let pivot = col;
      let best = Math.abs(A[col * stride + col]);
      for (let r = col + 1; r < n; r++) {
        const v = Math.abs(A[r * stride + col]);
        if (v > best) {
          best = v;
          pivot = r;
        }
      }
      if (best < 1e-18) continue;
      if (pivot !== col) {
        for (let c = col; c <= n; c++) {
          const t = A[col * stride + c];
          A[col * stride + c] = A[pivot * stride + c];
          A[pivot * stride + c] = t;
        }
      }
      const p = A[col * stride + col];
      for (let r = col + 1; r < n; r++) {
        const f = A[r * stride + col] / p;
        if (f === 0) continue;
        for (let c = col; c <= n; c++) A[r * stride + c] -= f * A[col * stride + c];
      }
    }

    const x = new Float64Array(n);
    for (let r = n - 1; r >= 0; r--) {
      const d = A[r * stride + r];
      let s = A[r * stride + n];
      for (let c = r + 1; c < n; c++) s -= A[r * stride + c] * x[c];
      x[r] = Math.abs(d) > 1e-18 ? s / d : 0;
    }

    for (const [net, i] of this.index) out.set(net, x[i]);
    return out;
  }
}

/* -------------------------------------------------------------------------- */
/* Elements                                                                   */
/* -------------------------------------------------------------------------- */

interface ResistorEl {
  kind: 'resistor';
  partId: string;
  a: string;
  k: string;
  r: number;
  label?: string;
}

interface SourceEl {
  kind: 'source';
  partId: string;
  pinId?: string;
  a: string;
  k: string;
  v: number;
  r: number;
  label: string;
  mode: PinDriveSource['mode'];
}

type DiodeKind = 'led' | 'diode' | 'zener-forward' | 'zener-reverse' | 'be' | 'body';

interface DiodeEl {
  kind: 'diode';
  partId: string;
  a: string;
  k: string;
  vf: number;
  rd: number;
  diodeKind: DiodeKind;
  color?: string;
}

interface CapEl {
  kind: 'cap';
  partId: string;
  a: string;
  k: string;
  c: number;
}

interface BjtEl {
  kind: 'bjt';
  partId: string;
  baseNet: string;
  collectorNet: string;
  emitterNet: string;
  type: 'npn' | 'pnp';
}

interface MosfetEl {
  kind: 'mosfet';
  partId: string;
  gateNet: string;
  drainNet: string;
  sourceNet: string;
  type: 'nmos' | 'pmos';
}

interface OpAmpEl {
  kind: 'opamp';
  partId: string;
  vpNet: string;
  vmNet: string;
  outNet: string;
  vccNet: string;
  gndNet: string;
  gain: number;
}

type Element = ResistorEl | SourceEl | DiodeEl | CapEl;

interface BuiltElements {
  resistors: ResistorEl[];
  sources: SourceEl[];
  diodes: DiodeEl[];
  capacitors: CapEl[];
  bjts: BjtEl[];
  mosfets: MosfetEl[];
  opamps: OpAmpEl[];
  all: Element[];
  sourcePins: Set<string>;
  directShortNets: Set<string>;
  mcuGndNets: Set<string>;
}

function isDiodeOn(el: DiodeEl, va: number, vk: number): boolean {
  const v = va - vk;
  if (el.diodeKind === 'zener-reverse') return v > el.vf;
  if (el.diodeKind === 'body') return v > el.vf;
  return v > el.vf;
}

function elementCurrent(el: Element, va: number, vk: number, capVoltage: number, dt: number): number {
  const v = va - vk;
  switch (el.kind) {
    case 'resistor':
      return v / Math.max(el.r, MIN_RESISTANCE);
    case 'source':
      return (el.v - v) / Math.max(el.r, MIN_RESISTANCE);
    case 'diode':
      return isDiodeOn(el, va, vk) ? (v - el.vf) / Math.max(el.rd, MIN_RESISTANCE) : 0;
    case 'cap':
      return ((v - capVoltage) * el.c) / dt;
    default:
      return 0;
  }
}

/* -------------------------------------------------------------------------- */
/* Reference / net helpers                                                    */
/* -------------------------------------------------------------------------- */

function netOfPin(netlist: NetlistResult, partId: string, pin: ResolvedPin | undefined): string | undefined {
  if (!pin) return undefined;
  return netlist.pinToNet.get(pinKey(partId, pin.id));
}

function pickReferenceNet(
  netlist: NetlistResult,
  parts: PlacedComponent[],
  catalogMap: ComponentCatalog,
): string {
  const sortedParts = [...parts].sort((a, b) => a.id.localeCompare(b.id));
  for (const part of sortedParts) {
    const pins = getPartPins(part, netlist, catalogMap);
    for (const p of pins) {
      if (p.type !== 'gnd') continue;
      const net = netOfPin(netlist, part.id, p);
      if (net) return net;
    }
  }
  let bestNet = '';
  let bestCount = -1;
  for (const [net, pins] of netlist.nets) {
    if (pins.length > bestCount) {
      bestCount = pins.length;
      bestNet = net;
    }
  }
  return bestNet;
}

function findPowerPin(
  pins: ResolvedPin[],
  positive: boolean,
  allowFallback = true,
): ResolvedPin | undefined {
  if (positive) {
    return (
      findPin(pins, '+', 'vcc', 'v+', 'vin', 'vbus', 'pwr', 'power', 'vdd', '5v', '3v3', 'out', 'pos', 'positive') ??
      pins.find((p) => p.type === 'power') ??
      (allowFallback ? pins[0] : undefined)
    );
  }
  return (
    findPin(pins, '-', 'gnd', 'v-', 'vss', 'ground', 'neg', 'negative', '0v') ??
    pins.find((p) => p.type === 'gnd') ??
    (allowFallback ? pins[1] : undefined)
  );
}

function diodeAnodeCathode(
  pins: ResolvedPin[],
): { anode: ResolvedPin | undefined; cathode: ResolvedPin | undefined } {
  const anode = findPin(pins, 'a', 'anode', '+', 'an');
  const cathode = findPin(pins, 'k', 'cathode', '-', 'cat');
  return {
    anode: anode ?? pins[0],
    cathode: cathode ?? pins[1],
  };
}

function isMcu(part: PlacedComponent, def?: ComponentDefinition): boolean {
  return Boolean(def?.mcu) || MCU_PATTERN.test(part.type);
}

function mcuIoVoltage(part: PlacedComponent, def?: ComponentDefinition): number {
  if (def?.mcu) return def.mcu.ioVoltage;
  if (/pico|esp32|stm32|teensy|3v3/i.test(part.type)) return 3.3;
  return 5;
}

/* -------------------------------------------------------------------------- */
/* Solver                                                                     */
/* -------------------------------------------------------------------------- */

export class CircuitSolver {
  state: SolverPersistentState;

  constructor(state?: SolverPersistentState) {
    this.state = state ?? createSolverState();
  }

  solve(
    parts: PlacedComponent[],
    netlist: NetlistResult,
    catalogMap: ComponentCatalog,
    options: CircuitSolveOptions = {},
  ): CircuitSolveResult {
    if (options.state) this.state = options.state;
    const state = this.state;

    const dt = Math.min(Math.max(options.dtSec ?? 1e-3, 1e-7), 0.1);
    const ambient = options.ambientTempC ?? 25;
    const strict = options.strictPhysics ?? true;
    const simTimeNs = options.simTimeNs ?? 0;
    const drives = options.pinDrives ?? new Map<string, PinDriveSource>();
    const maxIterations = clamp(options.maxIterations ?? 16, 1, 30);

    if (!state.capCurrents) state.capCurrents = new Map<string, number>();

    const netIds = Array.from(netlist.nets.keys());
    if (netIds.length === 0) {
      return {
        nodes: new Map(),
        branches: new Map(),
        pinVoltages: new Map(),
        state,
        totalCurrentMa: 0,
        totalPowerMw: 0,
      };
    }

    const refNet = pickReferenceNet(netlist, parts, catalogMap);
    const lastVoltages =
      (state.logicStates.get(NODE_V_KEY) as Map<string, number> | undefined) ?? new Map<string, number>();

    const built = this.buildElements(parts, netlist, catalogMap, drives, lastVoltages, dt, refNet, simTimeNs);

    /* ----------------------------- Newton loop ---------------------------- */
    let nodeVoltages = new Map<string, number>(lastVoltages);
    for (let iter = 0; iter < maxIterations; iter++) {
      const prevVoltages = new Map<string, number>(nodeVoltages);
      const sys = new MnaSystem(netIds, refNet);

      for (const net of netIds) {
        if (net !== refNet) sys.addConductance(net, refNet, GMIN);
      }
      // Anchor isolated MCU board ground planes to 0 V so ungrounded secondary boards
      // read 0 V on GND and +3.3 V / +5 V on rails instead of drifting negative via GMIN.
      for (const gNet of built.mcuGndNets) {
        if (gNet !== refNet) sys.addConductance(gNet, refNet, 1e-4);
      }

      for (const r of built.resistors) {
        sys.addConductance(r.a, r.k, 1 / Math.max(r.r, MIN_RESISTANCE));
      }

      for (const s of built.sources) {
        const g = 1 / Math.max(s.r, MIN_RESISTANCE);
        sys.addConductance(s.a, s.k, g);
        sys.addCurrent(s.a, s.k, -s.v * g);
      }

      for (const c of built.capacitors) {
        const dtSafe = Math.max(dt, 1e-7);
        const G_eq = (2 * c.c) / dtSafe;
        const vPrev = state.capVoltages.get(c.partId) ?? 0;
        const iPrev = (state.capCurrents ?? new Map<string, number>()).get(c.partId) ?? 0;
        const I_hist = G_eq * vPrev + iPrev;
        sys.addConductance(c.a, c.k, G_eq);
        sys.addCurrent(c.a, c.k, -I_hist);
      }

      for (const d of built.diodes) {
        const va = nodeVoltages.get(d.a) ?? 0;
        const vk = nodeVoltages.get(d.k) ?? 0;
        if (!isDiodeOn(d, va, vk)) continue;
        const g = 1 / Math.max(d.rd, MIN_RESISTANCE);
        sys.addConductance(d.a, d.k, g);
        sys.addCurrent(d.a, d.k, -g * d.vf);
      }

      // BJT companion models (NPN / PNP)
      for (const bjt of built.bjts) {
        const vb = nodeVoltages.get(bjt.baseNet) ?? 0;
        const vc = nodeVoltages.get(bjt.collectorNet) ?? 0;
        const ve = nodeVoltages.get(bjt.emitterNet) ?? 0;
        if (bjt.type === 'npn') {
          if (vb - ve > 0.68) {
            const ib = (vb - ve - 0.68) / 25;
            const ic = 120 * ib;
            const vce = vc - ve;
            if (vce < 0.2) {
              sys.addConductance(bjt.collectorNet, bjt.emitterNet, 1 / 2.5);
            } else {
              const gce = GMIN;
              const value = ic - gce * (vc - ve);
              sys.addConductance(bjt.collectorNet, bjt.emitterNet, gce);
              sys.addCurrent(bjt.collectorNet, bjt.emitterNet, value);
            }
          }
        } else {
          if (ve - vb > 0.68) {
            const ib = (ve - vb - 0.68) / 25;
            const ic = 120 * ib;
            if (ve - vc < 0.2) {
              sys.addConductance(bjt.emitterNet, bjt.collectorNet, 1 / 2.5);
            } else {
              const gce = GMIN;
              const value = ic - gce * (ve - vc);
              sys.addConductance(bjt.emitterNet, bjt.collectorNet, gce);
              sys.addCurrent(bjt.emitterNet, bjt.collectorNet, value);
            }
          }
        }
      }

      // MOSFET companion models (NMOS / PMOS)
      for (const m of built.mosfets) {
        const vg = nodeVoltages.get(m.gateNet) ?? 0;
        const vd = nodeVoltages.get(m.drainNet) ?? 0;
        const vs = nodeVoltages.get(m.sourceNet) ?? 0;
        if (m.type === 'nmos') {
          const vgs = vg - vs;
          const vds = vd - vs;
          if (vgs <= 2.2) {
            sys.addConductance(m.drainNet, m.sourceNet, 1 / 1e8);
          } else {
            const vov = vgs - 2.2;
            if (vds < vov) {
              const g = 0.8 * vov;
              if (g > 0) sys.addConductance(m.drainNet, m.sourceNet, g);
            } else {
              const gm = 0.8 * vov;
              const gds = 0.02;
              const id0 = 0.5 * 0.8 * vov * vov;
              sys.addVCCS(m.drainNet, m.sourceNet, m.gateNet, m.sourceNet, gm);
              sys.addConductance(m.drainNet, m.sourceNet, gds);
              const value = id0 - gm * vgs;
              sys.addCurrent(m.drainNet, m.sourceNet, value);
            }
          }
        } else {
          const vsg = vs - vg;
          const vsd = vs - vd;
          if (vsg <= 2.2) {
            sys.addConductance(m.sourceNet, m.drainNet, 1 / 1e8);
          } else {
            const vov = vsg - 2.2;
            if (vsd < vov) {
              const g = 0.8 * vov;
              if (g > 0) sys.addConductance(m.sourceNet, m.drainNet, g);
            } else {
              const gm = 0.8 * vov;
              const gds = 0.02;
              const id0 = 0.5 * 0.8 * vov * vov;
              sys.addVCCS(m.sourceNet, m.drainNet, m.gateNet, m.sourceNet, -gm);
              sys.addConductance(m.sourceNet, m.drainNet, gds);
              const value = id0 - gm * vsg;
              sys.addCurrent(m.sourceNet, m.drainNet, value);
            }
          }
        }
      }

      // Closed-loop Op-Amp companion models (LM358N: VCCS + 50 Ohm output impedance + rail clamp)
      for (const oa of built.opamps) {
        const vcc = nodeVoltages.get(oa.vccNet) ?? 0;
        const vgnd = nodeVoltages.get(oa.gndNet) ?? 0;
        if (iter > 0 && vcc - vgnd < 2.0) {
          sys.addConductance(oa.outNet, oa.gndNet, 1e-6);
          continue;
        }
        const vHigh = Math.max(vgnd, (iter === 0 && vcc <= 0 ? 5 : vcc) - 1.2);
        const vOutCur = nodeVoltages.get(oa.outNet) ?? vgnd;
        const gOut = 1 / 50; // 50 Ohm output resistance
        const vMid = (vgnd + vHigh) * 0.5;
        sys.addConductance(oa.outNet, oa.gndNet, gOut);
        if (iter <= 1) {
          // Always solve the linear closed-loop operating point first (SPICE convergence)
          // addConductance(out, gnd, gOut) enforces gOut*(V_out - V_gnd) = I_src => V_out = V_gnd + I_src/gOut
          sys.addVCCS(oa.gndNet, oa.outNet, oa.vpNet, oa.vmNet, gOut * oa.gain);
          sys.addCurrent(oa.gndNet, oa.outNet, gOut * (vMid - vgnd));
        } else if (vOutCur > vHigh + 0.05) {
          sys.addCurrent(oa.gndNet, oa.outNet, gOut * (vHigh - vgnd));
        } else if (vOutCur < vgnd - 0.05) {
          sys.addCurrent(oa.gndNet, oa.outNet, 0);
        } else {
          // Linear closed-loop region: V_out = vMid + A*(Vp - Vm)
          sys.addVCCS(oa.gndNet, oa.outNet, oa.vpNet, oa.vmNet, gOut * oa.gain);
          sys.addCurrent(oa.gndNet, oa.outNet, gOut * (vMid - vgnd));
        }
      }

      const solution = sys.solve();
      const hasNonlinear =
        built.diodes.length > 0 ||
        built.bjts.length > 0 ||
        built.mosfets.length > 0 ||
        built.opamps.length > 0;
      if (!hasNonlinear) {
        nodeVoltages = solution;
        break;
      }
      let maxDelta = 0;
      for (const net of netIds) {
        const sol = solution.get(net) ?? 0;
        const prev = prevVoltages.get(net) ?? 0;
        maxDelta = Math.max(maxDelta, Math.abs(sol - prev));
      }
      const maxStep = Math.max(0.7, ...built.sources.map((s) => Math.abs(s.v) * 0.25));
      const alpha = maxDelta > maxStep ? maxStep / maxDelta : 1;
      const damped = new Map<string, number>();
      let maxDampedDelta = 0;
      for (const net of netIds) {
        const sol = solution.get(net) ?? 0;
        const prev = prevVoltages.get(net) ?? 0;
        const newVal = prev + alpha * (sol - prev);
        damped.set(net, newVal);
        maxDampedDelta = Math.max(maxDampedDelta, Math.abs(newVal - prev));
      }
      nodeVoltages = damped;
      if (maxDampedDelta < 1e-4) break;
    }

    // Persist the solved node voltages so the next Newton pass starts warm.
    state.logicStates.set(NODE_V_KEY, new Map(nodeVoltages));

    /* --------------------------- Connectivity ---------------------------- */
    const connectivity = buildConnectivity(built, refNet, nodeVoltages, state.capVoltages);
    const floatingNets = new Set<string>();
    const railVoltage = Math.max(5, ...built.sources.map((s) => s.v), 0);
    const timeSec = simTimeNs / 1e9;

    for (const net of netIds) {
      if (net === refNet) continue;
      if (!connectivity.has(net)) floatingNets.add(net);
    }

    for (const net of floatingNets) {
      nodeVoltages.set(net, floatingNoise(timeSec, railVoltage));
    }

    /* ----------------------------- Shorts -------------------------------- */
    const shortNets = detectShorts(built, refNet, nodeVoltages, dt, state);
    for (const sn of built.directShortNets) shortNets.add(sn);

    /* ---------------------------- Currents -------------------------------- */
    const currents: number[] = built.all.map((el) => {
      if (el.kind === 'diode' && (floatingNets.has(el.a) || floatingNets.has(el.k))) {
        return 0;
      }
      if (el.kind === 'resistor' && (floatingNets.has(el.a) || floatingNets.has(el.k))) {
        return 0;
      }
      const va = nodeVoltages.get(el.a) ?? 0;
      const vk = nodeVoltages.get(el.k) ?? 0;
      if (el.kind === 'cap') {
        const vNew = clamp(va - vk, -1000, 1000);
        const vPrev = state.capVoltages.get(el.partId) ?? 0;
        const iPrev = (state.capCurrents ?? new Map<string, number>()).get(el.partId) ?? 0;
        const dtSafe = Math.max(dt, 1e-7);
        const G_eq = (2 * el.c) / dtSafe;
        return G_eq * (vNew - vPrev) - iPrev;
      }
      const capV = 0;
      return elementCurrent(el, va, vk, capV, dt);
    });

    /* ------------------------ Capacitor integration ----------------------- */
    for (const cap of built.capacitors) {
      const va = nodeVoltages.get(cap.a) ?? 0;
      const vk = nodeVoltages.get(cap.k) ?? 0;
      const vNew = clamp(va - vk, -1000, 1000);
      const vPrev = state.capVoltages.get(cap.partId) ?? 0;
      const iPrev = (state.capCurrents ?? new Map<string, number>()).get(cap.partId) ?? 0;
      const dtSafe = Math.max(dt, 1e-7);
      const G_eq = (2 * cap.c) / dtSafe;
      const iNew = G_eq * (vNew - vPrev) - iPrev;
      state.capVoltages.set(cap.partId, vNew);
      state.capCurrents.set(cap.partId, iNew);
    }

    /* --------------------------- Telemetry -------------------------------- */
    const partStats = new Map<string, { currentMa: number; powerMw: number; maxCurrentMa: number; ledMa: number }>();
    let totalCurrentMa = 0;
    let totalPowerMw = 0;

    const mcuIds = new Set(
      parts
        .filter((p) => {
          const d = getCatalogDef(catalogMap, p.type);
          return Boolean(d?.mcu) || MCU_PATTERN.test(p.type);
        })
        .map((p) => p.id),
    );
    const mcuOrPsuIds = new Set(
      parts
        .filter((p) => {
          const d = getCatalogDef(catalogMap, p.type);
          return (
            Boolean(d?.mcu) ||
            MCU_PATTERN.test(p.type) ||
            POWER_DEFAULT_VOLTAGE[p.type.toLowerCase()] !== undefined
          );
        })
        .map((p) => p.id),
    );

    const mcuPinCurrentsMa = new Map<string, number>();
    const mcuGpioTotalMa = new Map<string, number>();

    built.all.forEach((el, i) => {
      const va = nodeVoltages.get(el.a) ?? 0;
      const vk = nodeVoltages.get(el.k) ?? 0;
      const current = currents[i];
      const powerMw = Math.abs((va - vk) * current) * 1000;
      const ma = Math.abs(current) * 1000;

      if (el.kind === 'source' && el.pinId && mcuIds.has(el.partId)) {
        mcuPinCurrentsMa.set(pinKey(el.partId, el.pinId), ma);
        mcuGpioTotalMa.set(el.partId, (mcuGpioTotalMa.get(el.partId) ?? 0) + ma);
      }

      const isInductorCompanion = el.kind === 'source' && el.label === `${el.partId}.L`;
      const isRegulatorOutput =
        el.kind === 'source' && (el.label === `${el.partId}.OUT` || el.label === `${el.partId}.OUT+`);

      if (!(el.kind === 'source' && (mcuOrPsuIds.has(el.partId) || isRegulatorOutput))) {
        let stat = partStats.get(el.partId);
        if (!stat) {
          stat = { currentMa: 0, powerMw: 0, maxCurrentMa: 0, ledMa: 0 };
          partStats.set(el.partId, stat);
        }
        stat.currentMa += ma;
        stat.maxCurrentMa = Math.max(stat.maxCurrentMa, ma);
        stat.powerMw += powerMw;
        if (el.kind === 'diode' && el.diodeKind === 'led') stat.ledMa += ma;
      }

      if (isInductorCompanion) {
        // Persist Backward-Euler inductor branch current I_L = (Vp1 - Vp2 - Vhist) / Req
        const iLNew = clamp((va - vk - el.v) / Math.max(1e-3, el.r), -50, 50);
        this.state.logicStates.set(`${el.partId}:iL`, iLNew);
      }
      if (el.kind === 'source' && el.label === `${el.partId}.PSU`) {
        this.state.logicStates.set(`${el.partId}:psuCurrentA`, Math.abs(current));
        this.state.logicStates.set(`${el.partId}:psuOutV`, Math.max(0, va - vk));
      }
      if (isRegulatorOutput) {
        this.state.logicStates.set(`${el.partId}:regOutA`, Math.max(0, current));
        this.state.logicStates.set(`${el.partId}:regOutV`, Math.max(0, va - vk));
      }

      if (el.kind === 'source' && !isInductorCompanion && !isRegulatorOutput && current > 0) {
        totalCurrentMa += ma;
        totalPowerMw += el.v * current * 1000;
      }
    });

    // Record BJT and MOSFET branch telemetry (collector/drain current & power dissipation)
    const addPartStat = (partId: string, ma: number, mw: number) => {
      let stat = partStats.get(partId);
      if (!stat) {
        stat = { currentMa: 0, powerMw: 0, maxCurrentMa: 0, ledMa: 0 };
        partStats.set(partId, stat);
      }
      stat.currentMa += ma;
      stat.maxCurrentMa = Math.max(stat.maxCurrentMa, ma);
      stat.powerMw += mw;
    };
    for (const bjt of built.bjts) {
      const vb = nodeVoltages.get(bjt.baseNet) ?? 0;
      const vc = nodeVoltages.get(bjt.collectorNet) ?? 0;
      const ve = nodeVoltages.get(bjt.emitterNet) ?? 0;
      let ic = 0;
      let vce = 0;
      if (bjt.type === 'npn' && vb - ve > 0.68) {
        const ib = (vb - ve - 0.68) / 25;
        vce = Math.max(0, vc - ve);
        ic = vce < 0.2 ? vce / 2.5 : 120 * ib;
      } else if (bjt.type === 'pnp' && ve - vb > 0.68) {
        const ib = (ve - vb - 0.68) / 25;
        vce = Math.max(0, ve - vc);
        ic = vce < 0.2 ? vce / 2.5 : 120 * ib;
      }
      addPartStat(bjt.partId, Math.abs(ic) * 1000, Math.abs(ic * vce) * 1000);
    }
    for (const m of built.mosfets) {
      const vg = nodeVoltages.get(m.gateNet) ?? 0;
      const vd = nodeVoltages.get(m.drainNet) ?? 0;
      const vs = nodeVoltages.get(m.sourceNet) ?? 0;
      let id = 0;
      let vds = 0;
      if (m.type === 'nmos' && vg - vs > 2.2) {
        const vov = vg - vs - 2.2;
        vds = Math.max(0, vd - vs);
        id = vds < vov ? 0.8 * vov * vds : 0.5 * 0.8 * vov * vov + 0.02 * vds;
      } else if (m.type === 'pmos' && vs - vg > 2.2) {
        const vov = vs - vg - 2.2;
        vds = Math.max(0, vs - vd);
        id = vds < vov ? 0.8 * vov * vds : 0.5 * 0.8 * vov * vov + 0.02 * vds;
      }
      addPartStat(m.partId, Math.abs(id) * 1000, Math.abs(id * vds) * 1000);
    }

    const mcuPackageCurrentsMa = new Map<string, number>();
    for (const mcuId of mcuIds) {
      const quiescentMa = partStats.get(mcuId)?.currentMa ?? 0;
      const gpioMa = mcuGpioTotalMa.get(mcuId) ?? 0;
      mcuPackageCurrentsMa.set(mcuId, quiescentMa + gpioMa);
    }

    /* --------------------------- Thermal / burn --------------------------- */
    const branchMap = new Map<string, BranchTelemetry>();
    const inertia = clamp(dt / 0.4, 0.02, 1);

    for (const part of parts) {
      const stat = partStats.get(part.id);
      const prevTemp = state.partTempsC.get(part.id) ?? ambient;
      let temp = prevTemp;
      let currentMa = 0;
      let powerMw = 0;
      let maxMa = 0;
      let ledMa = 0;

      if (stat) {
        // Potentiometers are stamped as two series half-resistors (rTop + rBot);
        // the branch current through the series track is max(I_top, I_bot), not I_top + I_bot.
        currentMa = part.type.toLowerCase().includes('pot') ? stat.maxCurrentMa : stat.currentMa;
        powerMw = stat.powerMw;
        maxMa = stat.maxCurrentMa;
        ledMa = stat.ledMa;
        let thermalR = 0.05;
        if (ledMa > 0) {
          thermalR = LED_THERMAL_K_PER_MW;
        } else if (mcuOrPsuIds.has(part.id)) {
          thermalR = 0.015;
        } else if (part.type !== 'resistor') {
          const def = getCatalogDef(catalogMap, part.type);
          const typicalMa = def?.electrical?.typicalCurrentMa ?? 20;
          const ratedV = def?.electrical?.nominalVoltage ?? 5;
          const ratedMw = Math.max(250, typicalMa * ratedV);
          thermalR = Math.min(0.05, 20 / ratedMw);
        }
        const target = ambient + powerMw * thermalR;
        temp = prevTemp + (target - prevTemp) * inertia;
      }

      state.partTempsC.set(part.id, temp);

      // Coulomb-counting battery State-of-Charge tracking (signed: >0 discharges, <0 charges)
      const batProf = BATTERY_PROFILES[part.type.toLowerCase()];
      if (batProf && dt > 0) {
        let signedBatMa = 0;
        for (const s of built.sources) {
          if (s.partId !== part.id) continue;
          const va = nodeVoltages.get(s.a) ?? 0;
          const vk = nodeVoltages.get(s.k) ?? 0;
          signedBatMa += elementCurrent(s, va, vk, 0, dt) * 1000;
        }
        if (Math.abs(signedBatMa) > 1e-6) {
          const capMah = Math.max(10, Number(part.attrs?.capacityMah ?? batProf.defaultMah));
          const attrSoc = Number(part.attrs?.socPct ?? 100);
          const lastAttrKey = `${part.id}:batAttrSoc`;
          const socKey = `${part.id}:batSoc`;
          const prevAttr = state.logicStates.get(lastAttrKey);
          let curSoc =
            prevAttr === attrSoc && typeof state.logicStates.get(socKey) === 'number'
              ? (state.logicStates.get(socKey) as number)
              : clamp(attrSoc, 0, 100);
          const accel = Math.max(1, Number(part.attrs?.dischargeAccel ?? 1));
          const deltaPct = ((signedBatMa * (dt / 3600)) / capMah) * 100 * accel;
          curSoc = clamp(curSoc - deltaPct, 0, 100);
          state.logicStates.set(lastAttrKey, attrSoc);
          state.logicStates.set(socKey, curSoc);
          state.logicStates.set(`${part.id}:batOcv`, batteryOcv(batProf, curSoc));
        }
      }

      const isResistor = /^resistor/.test(part.type);
      const isFuse = part.type === 'fuse-500ma' || part.type === 'fuse';
      const maxResistorMw = isResistor ? Math.max(50, Number(part.attrs?.powerRatingW ?? 0.25) * 1000) : undefined;
      const fuseRatingMa = isFuse ? Math.max(10, Number(part.attrs?.ratingMa ?? 500)) : undefined;

      if (isFuse && !state.burnedParts.has(part.id) && currentMa > fuseRatingMa!) {
        state.burnedParts.add(part.id);
      }

      if (strict && !state.burnedParts.has(part.id)) {
        if (ledMa > LED_BURN_MA) {
          state.burnedParts.add(part.id);
        } else if (maxResistorMw !== undefined && powerMw > maxResistorMw * 4) {
          state.burnedParts.add(part.id);
        }
      }

      const burned = state.burnedParts.has(part.id);
      const resistorOverPower = maxResistorMw !== undefined && powerMw > maxResistorMw;
      const stressed = !burned && (ledMa > LED_STRESS_MA || temp > 85 || resistorOverPower);

      if (!stat && !burned) continue;

      let reason: string | undefined;
      if (burned) {
        reason = isFuse
          ? `fuse blown: > ${fuseRatingMa!.toFixed(0)} mA`
          : ledMa > 0
            ? `burned out: ${ledMa.toFixed(1)} mA > ${LED_BURN_MA} mA`
            : `burned out: ${powerMw.toFixed(0)} mW`;
      } else if (ledMa > LED_STRESS_MA) reason = `overcurrent: ${ledMa.toFixed(1)} mA`;
      else if (resistorOverPower) reason = `power: ${powerMw.toFixed(0)} mW > ${maxResistorMw!.toFixed(0)} mW`;
      else if (temp > 85) reason = `temperature: ${temp.toFixed(0)} C`;

      branchMap.set(part.id, {
        partId: part.id,
        currentMa,
        powerMw,
        tempC: temp,
        stressed,
        burnedOut: burned,
        reason,
      });
      void maxMa;
    }

    /* ----------------------------- Nodes ---------------------------------- */
    const netElements = new Map<string, number[]>();
    built.all.forEach((el, i) => {
      for (const net of [el.a, el.k]) {
        let list = netElements.get(net);
        if (!list) {
          list = [];
          netElements.set(net, list);
        }
        list.push(i);
      }
    });

    const partTypeById = new Map<string, string>(parts.map((p) => [p.id, p.type.toLowerCase()]));
    const isChargerBatteryPair = (partIds: Set<string>): boolean => {
      if (partIds.size < 2) return false;
      let hasCharger = false;
      let hasBattery = false;
      for (const pid of partIds) {
        const pt = partTypeById.get(pid) ?? '';
        if (pt === 'tp4056-charger') hasCharger = true;
        else if (BATTERY_PROFILES[pt] !== undefined || pt === 'battery') hasBattery = true;
        else return false;
      }
      return hasCharger && hasBattery;
    };

    const sourceLabels = new Map<string, string[]>();
    const terminalVoltages = new Map<string, number[]>();
    const terminalPartIds = new Map<string, Set<string>>();
    const pairVoltages = new Map<string, number[]>();
    const pairPartIds = new Map<string, Set<string>>();
    const addTo = (map: Map<string, number[]>, key: string, value: number) => {
      let list = map.get(key);
      if (!list) {
        list = [];
        map.set(key, list);
      }
      list.push(value);
    };
    const addPartId = (map: Map<string, Set<string>>, key: string, pid: string) => {
      let set = map.get(key);
      if (!set) {
        set = new Set<string>();
        map.set(key, set);
      }
      set.add(pid);
    };

    for (const s of built.sources) {
      if (s.label === `${s.partId}.L`) continue; // Inductor companion is not an independent voltage driver
      for (const net of [s.a, s.k]) {
        let labels = sourceLabels.get(net);
        if (!labels) {
          labels = [];
          sourceLabels.set(net, labels);
        }
        if (!labels.includes(s.label)) labels.push(s.label);
      }
      // Only ground-referenced sources can be compared in absolute terms.
      if (s.k === refNet) {
        addTo(terminalVoltages, s.a, s.v);
        addPartId(terminalPartIds, s.a, s.partId);
      }
      if (s.a === refNet) {
        addTo(terminalVoltages, s.k, -s.v);
        addPartId(terminalPartIds, s.k, s.partId);
      }
      const pair = s.a < s.k ? `${s.a}|${s.k}` : `${s.k}|${s.a}`;
      addTo(pairVoltages, pair, s.v);
      addPartId(pairPartIds, pair, s.partId);
    }

    const nodes = new Map<string, ElectricalNode>();
    for (const net of netIds) {
      const pins = netlist.nets.get(net) ?? [];
      const indices = netElements.get(net) ?? [];
      let nodeCurrent = 0;
      for (const i of indices) nodeCurrent = Math.max(nodeCurrent, Math.abs(currents[i]) * 1000);

      const volts = terminalVoltages.get(net) ?? [];
      const termPids = terminalPartIds.get(net) ?? new Set<string>();
      let conflict = false;
      if (volts.length > 1 && !isChargerBatteryPair(termPids)) {
        conflict = Math.max(...volts) - Math.min(...volts) > 0.2;
      }
      if (!conflict) {
        for (const [pair, values] of pairVoltages) {
          const [pa, pk] = pair.split('|');
          if (pa !== net && pk !== net) continue;
          const pPids = pairPartIds.get(pair) ?? new Set<string>();
          if (isChargerBatteryPair(pPids)) continue;
          if (values.length > 1 && Math.max(...values) - Math.min(...values) > 0.2) {
            conflict = true;
            break;
          }
        }
      }

      nodes.set(net, {
        netId: net,
        name: netlist.netNames.get(net) ?? net,
        voltage: nodeVoltages.get(net) ?? 0,
        drivenBy: sourceLabels.get(net) ?? [],
        totalCurrentMa: nodeCurrent,
        isFloating: floatingNets.has(net),
        hasShortCircuit: shortNets.has(net) || nodeCurrent > SHORT_CURRENT_MA,
        hasVoltageConflict: conflict,
        pins,
      });
    }

    /* --------------------------- Pin voltages ----------------------------- */
    const pinVoltages = new Map<string, number>();
    for (const [key, net] of netlist.pinToNet) {
      pinVoltages.set(key, nodeVoltages.get(net) ?? 0);
    }

    return {
      nodes,
      branches: branchMap,
      pinVoltages,
      mcuPinCurrentsMa,
      mcuPackageCurrentsMa,
      state,
      totalCurrentMa,
      totalPowerMw,
    };
  }

  /* ---------------------------------------------------------------------- */
  /* Element extraction                                                     */
  /* ---------------------------------------------------------------------- */

  private buildElements(
    parts: PlacedComponent[],
    netlist: NetlistResult,
    catalogMap: ComponentCatalog,
    drives: Map<string, PinDriveSource>,
    lastVoltages: Map<string, number>,
    dt: number,
    refNet: string,
    simTimeNs = 0,
  ): BuiltElements {
    const resistors: ResistorEl[] = [];
    const sources: SourceEl[] = [];
    const diodes: DiodeEl[] = [];
    const capacitors: CapEl[] = [];
    const bjts: BjtEl[] = [];
    const mosfets: MosfetEl[] = [];
    const opamps: OpAmpEl[] = [];
    const sourcePins = new Set<string>();
    const directShortNets = new Set<string>();
    const mcuGndByPart = new Map<string, string>();
    const state = this.state;

    const pushResistor = (partId: string, a: string | undefined, k: string | undefined, r: number): void => {
      if (!a || !k || a === k) return;
      if (!Number.isFinite(r) || r <= 0) return;
      resistors.push({ kind: 'resistor', partId, a, k, r: Math.max(r, MIN_RESISTANCE) });
    };

    const pushSource = (
      partId: string,
      a: string | undefined,
      k: string | undefined,
      v: number,
      r: number,
      label: string,
      mode: PinDriveSource['mode'] = 'voltage',
      pinId?: string,
    ): void => {
      if (!a || !k) return;
      if (a === k) {
        if (Math.abs(v) >= 0.5 && r < 50) {
          directShortNets.add(a);
        }
        return;
      }
      sources.push({
        kind: 'source',
        partId,
        pinId,
        a,
        k,
        v,
        r: Math.max(r, MIN_RESISTANCE),
        label,
        mode,
      });
    };

    const pushDiode = (
      partId: string,
      a: string | undefined,
      k: string | undefined,
      vf: number,
      rd: number,
      diodeKind: DiodeKind,
      color?: string,
    ): void => {
      if (!a || !k || a === k) return;
      diodes.push({ kind: 'diode', partId, a, k, vf, rd: Math.max(rd, MIN_RESISTANCE), diodeKind, color });
    };

    const pushCap = (partId: string, a: string | undefined, k: string | undefined, c: number): void => {
      if (!a || !k || a === k) return;
      if (!Number.isFinite(c) || c <= 0) return;
      capacitors.push({ kind: 'cap', partId, a, k, c });
    };

    for (const part of parts) {
      if (state.burnedParts.has(part.id)) continue;

      const def = getCatalogDef(catalogMap, part.type);
      const pins = getPartPins(part, netlist, catalogMap);
      const type = part.type.toLowerCase();
      const attrs = part.attrs ?? {};
      const n = (pin: ResolvedPin | undefined) => netOfPin(netlist, part.id, pin);

      /* ----------------------------- power ------------------------------- */
      if (type === 'solar-panel-6v') {
        const irr = clamp(attrNumber(attrs, 'irradianceWm2', 800), 0, 1200);
        const plus = findPowerPin(pins, true);
        const minus = findPowerPin(pins, false);
        if (irr < 5) {
          pushResistor(part.id, n(plus), n(minus), 1e6);
        } else {
          const norm = irr / 1000;
          const voc = 6.6 * Math.pow(norm, 0.14);
          const rPv = Math.max(6, 36 / Math.max(0.05, norm));
          pushSource(part.id, n(plus), n(minus), voc, rPv, `${part.id}.+`);
        }
        continue;
      }

      const batProf = BATTERY_PROFILES[type];
      if (batProf) {
        const attrSoc = attrNumber(attrs, 'socPct', 100);
        const prevAttr = state.logicStates.get(`${part.id}:batAttrSoc`);
        const soc =
          prevAttr === attrSoc && typeof state.logicStates.get(`${part.id}:batSoc`) === 'number'
            ? (state.logicStates.get(`${part.id}:batSoc`) as number)
            : clamp(attrSoc, 0, 100);
        const vOcv = attrs.voltage !== undefined ? attrNumber(attrs, 'voltage', batProf.vFull) : batteryOcv(batProf, soc);
        const lowSocFactor = soc < 15 ? 1 + (15 - soc) * 0.25 : 1;
        const rInt = attrNumber(attrs, 'internalResistance', batProf.rIntOhm * lowSocFactor);
        const plus = findPowerPin(pins, true);
        const minus = findPowerPin(pins, false);
        state.logicStates.set(`${part.id}:batOcv`, vOcv);
        state.logicStates.set(`${part.id}:batSoc`, soc);
        state.logicStates.set(`${part.id}:batAttrSoc`, attrSoc);
        pushSource(part.id, n(plus), n(minus), vOcv, rInt, `${part.id}.${plus?.id ?? '+'}`);
        continue;
      }

      const powerVoltage = POWER_DEFAULT_VOLTAGE[type];
      if (powerVoltage !== undefined) {
        const v = attrNumber(attrs, 'voltage', powerVoltage);
        const plus = findPowerPin(pins, true);
        const minus = findPowerPin(pins, false);
        let rInt = attrNumber(attrs, 'internalResistance', /battery/i.test(type) ? 0.3 : 0.05);
        let vEff = v;
        if (type === 'bench-psu') {
          // Catalog currentLimit slider is in mA (e.g. 500 = 500 mA = 0.5 A)
          const iLimitMa = attrNumber(attrs, 'currentLimit', 0);
          const iLimitA = iLimitMa > 0 ? iLimitMa / 1000 : 0;
          const prevI = Number(state.logicStates.get(`${part.id}:psuCurrentA`) ?? 0);
          const prevV = Number(state.logicStates.get(`${part.id}:psuOutV`) ?? v);
          if (iLimitA > 0 && prevI > 1e-4) {
            // Smooth CC/CV foldback with constant rInt so it never oscillates between CV and CC
            const rLoad = Math.max(0.05, prevV / prevI);
            const iUnclamped = v / (rLoad + rInt);
            if (iUnclamped > iLimitA) {
              vEff = Math.min(v, iLimitA * (rLoad + rInt));
            }
          }
          pushSource(part.id, n(plus), n(minus), vEff, rInt, `${part.id}.PSU`);
          continue;
        }
        pushSource(part.id, n(plus), n(minus), vEff, rInt, `${part.id}.${plus?.id ?? '+'}`);
        continue;
      }

      /* ------------------------------- MCU -------------------------------- */
      if (isMcu(part, def)) {
        const io = mcuIoVoltage(part, def);
        const gndPinNets: string[] = [];
        for (const p of pins) {
          const net = n(p);
          if (!net) continue;
          const name = `${p.id} ${p.name}`.toLowerCase().replace(/\s+/g, '');
          if (p.type === 'gnd' || /gnd|vss/.test(name)) {
            gndPinNets.push(net);
          }
        }
        // Choose the MCU's own ground plane (prefer refNet if connected, else a wired GND pin, else first GND pin)
        let gndNet: string | undefined = gndPinNets.find((gn) => gn === refNet);
        if (!gndNet) gndNet = gndPinNets.find((gn) => (netlist.nets.get(gn)?.length ?? 0) > 1);
        if (!gndNet) gndNet = gndPinNets[0];
        if (gndNet) mcuGndByPart.set(part.id, gndNet);

        // Internals of the MCU board tie all of its own GND pins together on one ground plane
        // Use a 0V source (not resistor) so PCB ground-plane return current is not double-counted as MCU silicon quiescent load.
        for (const gn of gndPinNets) {
          if (gndNet && gn !== gndNet) {
            pushSource(part.id, gn, gndNet, 0, 0.05, `${part.id}.GND`);
          }
        }

        // If board power is switched OFF, keep GND plane tied but emit no regulated rails or quiescent draw.
        if (attrs.powered === false) {
          continue;
        }

        const mcuRef = gndNet ?? refNet;
        let vccNet: string | undefined;
        let v33Net: string | undefined;
        let v5Net: string | undefined;

        for (const p of pins) {
          const net = n(p);
          if (!net) continue;
          const name = `${p.id} ${p.name}`.toLowerCase().replace(/\s+/g, '');
          if (p.type === 'gnd' || /gnd|vss/.test(name)) continue;
          if (p.type !== 'power') continue;
          if (/5v|vbus/.test(name)) {
            pushSource(part.id, net, mcuRef, 5, 0.05, `${part.id}.${p.id}`);
            if (!v5Net) v5Net = net;
          } else if (/3v3|3\.3/.test(name)) {
            pushSource(part.id, net, mcuRef, 3.3, 0.05, `${part.id}.${p.id}`);
            if (!v33Net) v33Net = net;
          } else if (/vin|vsys|raw/.test(name)) {
            // VIN/VSYS/RAW is a regulator input when driven externally (e.g. 9V battery),
            // or a diode-OR USB 5V breakout (~4.7V) when powering a module without an external supply.
            const netPins = netlist.nets.get(net) ?? [];
            const hasExternalSupply = netPins.some((ep) => {
              if (ep.partId === part.id) return false;
              const other = netlist.parts.get(ep.partId);
              if (!other) return false;
              const ot = other.type.toLowerCase();
              return (
                POWER_DEFAULT_VOLTAGE[ot] !== undefined ||
                BATTERY_PROFILES[ot] !== undefined ||
                ot === 'solar-panel-6v' ||
                ot === 'tp4056-charger' ||
                ot === 'reg-lm7805' ||
                ot === 'reg-ams1117-33' ||
                ot === 'buck-lm2596'
              );
            });
            if (hasExternalSupply) {
              pushResistor(part.id, net, mcuRef, 10000);
            } else if (netPins.length > 1) {
              pushSource(part.id, net, mcuRef, 4.7, 0.5, `${part.id}.${p.id}`);
            } else {
              pushResistor(part.id, net, mcuRef, 10000);
            }
          } else if (/vcc|vdd|pwr|power/.test(name)) {
            pushSource(part.id, net, mcuRef, io, 0.05, `${part.id}.${p.id}`);
            if (!vccNet) vccNet = net;
          }
        }

        const primaryRail = io <= 3.5 ? (v33Net ?? vccNet ?? v5Net) : (v5Net ?? vccNet ?? v33Net);
        const railV = primaryRail === v33Net ? 3.3 : primaryRail === v5Net ? 5 : io;
        const activeMa = def?.mcu?.activeCurrentMa ?? 15;
        if (primaryRail && gndNet && activeMa > 0) {
          pushResistor(part.id, primaryRail, gndNet, Math.max(10, railV / (activeMa / 1000)));
        }
        continue;
      }

      /* ------------------------------ ICs -------------------------------- */
      if (IC_PATTERN.test(type)) {
        const vcc = n(findPin(pins, 'vcc', 'vdd', '8', '16', '14'));
        const gnd = n(findPin(pins, 'gnd', 'vss', '1', '8', '7'));
        pushResistor(part.id, vcc, gnd, 5000);
        continue;
      }

      /* ---------------------------- passives ----------------------------- */
      switch (type) {
        case 'resistor':
        case 'resistor-array': {
          const r = attrNumber(attrs, 'resistanceOhm', attrNumber(attrs, 'resistance', 220));
          if (type === 'resistor-array') {
            for (let i = 0; i + 1 < pins.length; i += 2) {
              pushResistor(part.id, n(pins[i]), n(pins[i + 1]), r);
            }
          } else {
            const a = findPin(pins, '1', 'a', 'in');
            const k = findPin(pins, '2', 'b', 'out');
            pushResistor(part.id, n(a ?? pins[0]), n(k ?? pins[1]), r);
          }
          continue;
        }

        case 'potentiometer':
        case 'slide-pot': {
          const total = attrNumber(attrs, 'resistanceOhm', attrNumber(attrs, 'resistance', 10000));
          const rawPos =
            attrs.position !== undefined
              ? Number(attrs.position)
              : attrs.value !== undefined
                ? Number(attrs.value)
                : 50;
          const norm = !Number.isFinite(rawPos)
            ? 0.5
            : attrs.position !== undefined
              ? (rawPos >= 1 ? rawPos / 100 : rawPos)
              : (rawPos > 1 ? rawPos / 100 : rawPos);
          const alpha = clamp(norm, 0.001, 0.999);
          const p1 = pickPin(pins, ['1', 'vcc', '+', 'top', 'a'], 0);
          const wiper = pickPin(pins, ['2', 'sig', 'wiper', 'w', 'out', 's'], 1);
          const p3 = pickPin(pins, ['3', 'gnd', '-', 'bot', 'b'], 2);
          // alpha=0 => wiper at GND (0V), alpha=1 => wiper at VCC
          pushResistor(part.id, n(p1), n(wiper), Math.max(0.01, (1 - alpha) * total));
          pushResistor(part.id, n(wiper), n(p3), Math.max(0.01, alpha * total));
          continue;
        }

        case 'ldr':
        case 'photoresistor': {
          const lux = attrNumber(attrs, 'lux', 300);
          const r = clamp(12000 * Math.pow(10 / Math.max(0.1, lux), 0.75), 10, 1e7);
          pushResistor(part.id, n(pins[0]), n(pins[1]), r);
          continue;
        }

        case 'ntc-thermistor':
        case 'thermistor': {
          const tempC = attrNumber(attrs, 'tempC', attrNumber(attrs, 'temperature', 25));
          const r = clamp(
            10000 * Math.exp(3950 * (1 / (tempC + 273.15) - 1 / 298.15)),
            10,
            1e7,
          );
          pushResistor(part.id, n(pins[0]), n(pins[1]), r);
          continue;
        }

        case 'led': {
          const color = attrString(attrs, 'color', 'red').toLowerCase();
          const vf = attrNumber(attrs, 'vf', LED_FORWARD_VOLTAGE[color] ?? 1.85);
          const { anode, cathode } = diodeAnodeCathode(pins);
          pushDiode(part.id, n(anode), n(cathode), vf, LED_DYNAMIC_RESISTANCE, 'led', color);
          continue;
        }

        case 'led-rgb': {
          const commonAnode = attrBool(attrs, 'commonAnode', false);
          const common =
            findPin(pins, 'k', 'cathode', 'common', 'com', '-') ?? pins[pins.length - 1];
          const colors: Array<[string, string]> = [
            ['r', 'red'],
            ['g', 'green'],
            ['b', 'blue'],
          ];
          for (const [id, color] of colors) {
            const p = findPin(pins, id, color);
            if (!p) continue;
            const vf = LED_FORWARD_VOLTAGE[color] ?? 3.1;
            if (commonAnode) pushDiode(part.id, n(common), n(p), vf, LED_DYNAMIC_RESISTANCE, 'led', color);
            else pushDiode(part.id, n(p), n(common), vf, LED_DYNAMIC_RESISTANCE, 'led', color);
          }
          continue;
        }

        case 'led-bargraph': {
          const common =
            findPin(pins, 'k', 'cathode', 'common', 'com', '-') ?? pins[pins.length - 1];
          for (let i = 1; i <= 10; i++) {
            const p = findPin(pins, `a${i}`, String(i));
            if (!p) continue;
            const color = i >= 9 ? 'red' : i >= 7 ? 'yellow' : 'green';
            const vf = LED_FORWARD_VOLTAGE[color] ?? 2.0;
            pushDiode(part.id, n(p), n(common), vf, LED_DYNAMIC_RESISTANCE, 'led', color);
          }
          continue;
        }

        case 'seven-seg-1':
        case 'seven-seg-4': {
          const commonAnode = attrBool(attrs, 'commonAnode', false);
          const common =
            findPin(pins, 'com', 'common', 'k', 'cathode') ?? pins[pins.length - 1];
          const segs = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'dp'];
          for (const seg of segs) {
            const p = findPin(pins, seg);
            if (!p) continue;
            const vf = LED_FORWARD_VOLTAGE.red ?? 1.85;
            if (commonAnode) pushDiode(part.id, n(common), n(p), vf, LED_DYNAMIC_RESISTANCE, 'led', 'red');
            else pushDiode(part.id, n(p), n(common), vf, LED_DYNAMIC_RESISTANCE, 'led', 'red');
          }
          continue;
        }

        case 'diode-1n5819': {
          const { anode, cathode } = diodeAnodeCathode(pins);
          pushDiode(part.id, n(anode), n(cathode), attrNumber(attrs, 'vf', 0.32), 0.8, 'diode');
          continue;
        }

        case 'diode-1n4148':
        case 'diode': {
          const { anode, cathode } = diodeAnodeCathode(pins);
          pushDiode(part.id, n(anode), n(cathode), attrNumber(attrs, 'vf', 0.7), 1.5, 'diode');
          continue;
        }

        case 'diode-zener-5v1':
        case 'zener-diode': {
          const { anode, cathode } = diodeAnodeCathode(pins);
          pushDiode(part.id, n(anode), n(cathode), 0.75, 1.5, 'zener-forward');
          pushDiode(part.id, n(cathode), n(anode), attrNumber(attrs, 'vz', 5.1), 8, 'zener-reverse');
          continue;
        }

        case 'fuse-500ma':
        case 'fuse': {
          const p1 = n(findPin(pins, 'p1', '1') ?? pins[0]);
          const p2 = n(findPin(pins, 'p2', '2') ?? pins[1]);
          const blown = state.burnedParts.has(part.id);
          pushResistor(part.id, p1, p2, blown ? 1e8 : 0.2);
          continue;
        }

        case 'inductor-100uh': {
          const p1 = n(findPin(pins, 'p1', '1') ?? pins[0]);
          const p2 = n(findPin(pins, 'p2', '2') ?? pins[1]);
          const lH = Math.max(1e-7, attrNumber(attrs, 'inductanceUh', 100) * 1e-6);
          const dtEff = Math.max(1e-6, dt);
          const rL = lH / dtEff;
          const rEq = 0.35 + rL;
          const iPrev = Number(state.logicStates.get(`${part.id}:iL`) ?? 0);
          // Backward-Euler companion Thevenin model: V_p1 - V_p2 = (R_dc + L/dt)*I_L - (L/dt)*I_prev
          const vHist = -iPrev * rL;
          pushSource(part.id, p1, p2, vHist, rEq, `${part.id}.L`);
          continue;
        }

        case 'ac-source': {
          const plus = n(findPowerPin(pins, true));
          const minus = n(findPowerPin(pins, false));
          const freqHz = Math.max(0.1, attrNumber(attrs, 'freqHz', 10));
          const vPeak = attrNumber(attrs, 'vPeak', 5);
          const dcOffset = attrNumber(attrs, 'dcOffset', 0);
          const wave = String(attrs.waveform ?? 'sine').toLowerCase();
          const tSec = simTimeNs * 1e-9;
          const phase = ((tSec * freqHz) % 1 + 1) % 1;
          let acVal = 0;
          if (wave === 'square') {
            acVal = phase < 0.5 ? vPeak : -vPeak;
          } else if (wave === 'triangle') {
            acVal = vPeak * (1 - 4 * Math.abs(phase - 0.5));
          } else if (wave === 'sawtooth') {
            acVal = vPeak * (2 * phase - 1);
          } else {
            acVal = vPeak * Math.sin(2 * Math.PI * phase);
          }
          pushSource(part.id, plus, minus, dcOffset + acVal, 0.5, `${part.id}.AC`);
          continue;
        }

        case 'acs712-current': {
          const ipP = n(findPin(pins, 'ip+'));
          const ipM = n(findPin(pins, 'ip-'));
          if (ipP && ipM) pushResistor(part.id, ipP, ipM, 0.01);
          const vcc = n(findPin(pins, 'vcc', '+'));
          const gnd = n(findPin(pins, 'gnd', '-'));
          if (vcc && gnd) pushResistor(part.id, vcc, gnd, 385);
          continue;
        }

        case 'ina219': {
          const vinP = n(findPin(pins, 'vin+', 'in+'));
          const vinM = n(findPin(pins, 'vin-', 'in-'));
          const shuntOhm = Math.max(0.01, attrNumber(attrs, 'shuntOhm', 0.1));
          if (vinP && vinM) pushResistor(part.id, vinP, vinM, shuntOhm);
          const vcc = n(findPin(pins, 'vcc', '+'));
          const gnd = n(findPin(pins, 'gnd', '-'));
          if (vcc && gnd) pushResistor(part.id, vcc, gnd, 5000);
          continue;
        }

        case 'keypad-4x4': {
          const key = String(attrs.key ?? '').trim().toUpperCase();
          const layout = [
            ['1', '2', '3', 'A'],
            ['4', '5', '6', 'B'],
            ['7', '8', '9', 'C'],
            ['*', '0', '#', 'D'],
          ];
          if (key) {
            for (let r = 0; r < 4; r += 1) {
              const c = layout[r]!.indexOf(key);
              if (c >= 0) {
                const rNet = n(findPin(pins, `r${r + 1}`));
                const cNet = n(findPin(pins, `c${c + 1}`));
                if (rNet && cNet) pushResistor(part.id, rNet, cNet, 5);
                break;
              }
            }
          }
          continue;
        }

        case 'reg-lm7805':
        case 'reg-ams1117-33': {
          const is33 = type === 'reg-ams1117-33';
          const vTarget = is33 ? 3.3 : 5.0;
          const dropout = is33 ? 1.1 : 1.8;
          const inNet = n(findPin(pins, 'in', 'vin') ?? pins[0]);
          const gndNet = n(findPin(pins, 'gnd', 'adj') ?? pins[1]);
          const outNet = n(findPin(pins, 'out', 'vout') ?? pins[2]);
          let vIn = inNet ? lastVoltages.get(inNet) : undefined;
          let vGnd = gndNet ? lastVoltages.get(gndNet) : undefined;
          if (vIn === undefined && inNet) {
            const src = sources.find((s) => s.a === inNet);
            if (src) vIn = src.v;
          }
          const dv = (vIn ?? 0) - (vGnd ?? 0);
          // Linear LDO current conservation: I_in = I_out + I_q (5 mA)
          const iOutA = Number(state.logicStates.get(`${part.id}:regOutA`) ?? 0);
          const rInEq = dv > 0.5 ? Math.max(1, dv / Math.max(0.005, iOutA + 0.005)) : 1000;
          if (inNet && gndNet) pushResistor(part.id, inNet, gndNet, rInEq);
          if (outNet && gndNet && dv > dropout) {
            const vReg = Math.min(vTarget, dv - dropout);
            pushSource(part.id, outNet, gndNet, vReg, 0.08, `${part.id}.OUT`);
          } else if (outNet && gndNet) {
            pushResistor(part.id, outNet, gndNet, 1e5);
          }
          continue;
        }

        case 'buck-lm2596': {
          const inP = n(findPin(pins, 'in+', 'vin') ?? pins[0]);
          const inM = n(findPin(pins, 'in-', 'gnd') ?? pins[1]);
          const outP = n(findPin(pins, 'out+', 'vout') ?? pins[2]);
          const outM = n(findPin(pins, 'out-', 'gnd2') ?? pins[3]);
          if (inM && outM) pushResistor(part.id, inM, outM, 0.02);
          let vIn = inP ? lastVoltages.get(inP) : undefined;
          const vInM = inM ? lastVoltages.get(inM) ?? 0 : 0;
          if (vIn === undefined && inP) {
            const src = sources.find((s) => s.a === inP);
            if (src) vIn = src.v;
          }
          const dvIn = Math.max(0, (vIn ?? 0) - vInM);
          const iOutA = Number(state.logicStates.get(`${part.id}:regOutA`) ?? 0);
          const vOutPrev = Number(state.logicStates.get(`${part.id}:regOutV`) ?? attrNumber(attrs, 'vout', 5));
          // Switching buck power conservation (~85% efficiency): I_in = (V_out * I_out) / (0.85 * V_in) + I_q
          const iInA = dvIn > 1.5 ? (vOutPrev * iOutA) / (0.85 * dvIn) + 0.005 : 0.005;
          const rInBuck = dvIn > 0.5 ? Math.max(1, dvIn / Math.max(0.005, iInA)) : 1000;
          if (inP && inM) pushResistor(part.id, inP, inM, rInBuck);
          const dv = (vIn ?? 0) - vInM;
          const vSet = clamp(attrNumber(attrs, 'vout', 5.0), 1.25, 24);
          if (outP && outM && dv > 2.5) {
            pushSource(part.id, outP, outM, Math.min(vSet, dv - 0.5), 0.05, `${part.id}.OUT+`);
          } else if (outP && outM) {
            pushResistor(part.id, outP, outM, 1e5);
          }
          continue;
        }

        case 'optocoupler-pc817': {
          const a = n(findPin(pins, 'a', 'anode', '1') ?? pins[0]);
          const k = n(findPin(pins, 'k', 'cathode', '2') ?? pins[1]);
          const c = n(findPin(pins, 'c', 'collector', '4') ?? pins[2]);
          const e = n(findPin(pins, 'e', 'emitter', '3') ?? pins[3]);
          pushDiode(part.id, a, k, 1.2, 15, 'diode');
          let vA = a ? lastVoltages.get(a) : undefined;
          const vK = k ? lastVoltages.get(k) ?? 0 : 0;
          if (vA === undefined && a) {
            const src = sources.find((s) => s.a === a);
            if (src) vA = src.v;
          }
          const ledOn = (vA ?? 0) - vK > 1.15;
          pushResistor(part.id, c, e, ledOn ? 25 : 1e9);
          continue;
        }

        case 'laser-ky008': {
          const s = n(findPin(pins, 's', 'sig') ?? pins[0]);
          const vcc = n(findPin(pins, 'vcc') ?? pins[1]);
          const gnd = n(findPin(pins, 'gnd') ?? pins[2]);
          pushDiode(part.id, s, gnd, 2.1, 120, 'led', 'red');
          if (vcc && gnd) pushResistor(part.id, vcc, gnd, 1000);
          continue;
        }

        case 'limit-switch': {
          const pressed = attrBool(attrs, 'pressed', false) || attrBool(attrs, 'closed', false);
          const com = n(findPin(pins, 'com', 'c') ?? pins[0]);
          const noPin = n(findPin(pins, 'no') ?? pins[1]);
          const ncPin = n(findPin(pins, 'nc') ?? pins[2]);
          pushResistor(part.id, com, noPin, pressed ? 0.05 : 1e9);
          pushResistor(part.id, com, ncPin, pressed ? 1e9 : 0.05);
          continue;
        }

        case 'pushbutton':
        case 'slide-switch':
        case 'dip-switch':
        case 'dip-switch-4': {
          const closed =
            attrBool(attrs, 'pressed', false) ||
            attrBool(attrs, 'closed', false) ||
            attrBool(attrs, 'on', false);
          if (type === 'slide-switch') {
            const isActive =
              attrs.position !== undefined ? attrNumber(attrs, 'position', 0) !== 0 : closed;
            const common = findPin(pins, 'com', '2') ?? pins[0];
            const others = pins.filter((p) => p !== common);
            const noPin = findPin(others, 'no', '1') ?? others[0];
            const ncPin = findPin(others, 'nc', '3') ?? others[1];
            if (noPin && ncPin) {
              // Resting / Normally-Closed (isActive=false): COM <-> NC closed; Actuated (isActive=true): COM <-> NO closed
              pushResistor(part.id, n(common), n(noPin), isActive ? 0.05 : 1e9);
              pushResistor(part.id, n(common), n(ncPin), isActive ? 1e9 : 0.05);
            }
          } else if (type === 'dip-switch' || type === 'dip-switch-4') {
            let matchedNamed = false;
            for (let k = 1; k <= 4; k++) {
              const pA = findPin(pins, `s${k}a`);
              const pB = findPin(pins, `s${k}b`);
              if (pA && pB) {
                matchedNamed = true;
                const swKey = `sw${k}`;
                const swClosed = attrs[swKey] !== undefined ? attrBool(attrs, swKey, false) : closed;
                pushResistor(part.id, n(pA), n(pB), swClosed ? 0.05 : 1e9);
              }
            }
            if (!matchedNamed) {
              for (let i = 0; i + 1 < pins.length; i += 2) {
                pushResistor(part.id, n(pins[i]), n(pins[i + 1]), closed ? 0.05 : 1e9);
              }
            }
          } else {
            pushResistor(part.id, n(pins[0]), n(pins[1]), closed ? 0.05 : 1e9);
          }
          continue;
        }

        case 'capacitor':
        case 'capacitor-ceramic':
        case 'capacitor-electrolytic': {
          let c = attrNumber(attrs, 'capacitance', NaN);
          if (!Number.isFinite(c)) c = attrNumber(attrs, 'capacitanceF', NaN);
          if (!Number.isFinite(c)) c = attrNumber(attrs, 'capacitanceUf', NaN) * 1e-6;
          if (!Number.isFinite(c)) c = attrNumber(attrs, 'capacitanceNf', NaN) * 1e-9;
          if (!Number.isFinite(c) || c <= 0) c = 1e-6;
          const plus = findPin(pins, '+', '1', 'anode') ?? pins[0];
          const minus = findPin(pins, '-', '2', 'cathode') ?? pins[1];
          pushCap(part.id, n(plus), n(minus), c);
          continue;
        }

        case 'buzzer-piezo':
        case 'piezo-buzzer':
        case 'buzzer': {
          const sigPin = findPin(pins, 'sig', 's', 'in');
          const vccPin = findPin(pins, 'vcc', '+');
          const gndPin = findPin(pins, 'gnd', '-');
          if (sigPin && gndPin && vccPin) {
            // 3-pin active piezo module: SIG drives an internal transistor base (10k high-Z), VCC powers the buzzer (~25mA)
            pushResistor(part.id, n(sigPin), n(gndPin), 10000);
            pushResistor(part.id, n(vccPin), n(gndPin), 200);
          } else {
            pushResistor(part.id, n(pins[0]), n(pins[1]), BUZZER_OHM);
          }
          continue;
        }

        case 'speaker-8ohm': {
          pushResistor(part.id, n(pins[0]), n(pins[1]), 8);
          continue;
        }

        case 'tp4056-charger': {
          const inP = n(findPin(pins, 'in+') ?? pins[0]);
          const inM = n(findPin(pins, 'in-') ?? pins[1]);
          const bP = n(findPin(pins, 'b+') ?? pins[2]);
          const bM = n(findPin(pins, 'b-') ?? pins[3]);
          const outP = n(findPin(pins, 'out+') ?? pins[4]);
          const outM = n(findPin(pins, 'out-') ?? pins[5]);
          if (inM && bM) pushResistor(part.id, inM, bM, 0.02);
          if (bM && outM) pushResistor(part.id, bM, outM, 0.02);
          if (inP && inM) pushResistor(part.id, inP, inM, 1000);
          let vIn = inP ? lastVoltages.get(inP) : undefined;
          const vInM = inM ? lastVoltages.get(inM) ?? 0 : 0;
          if (vIn === undefined && inP) {
            const src = sources.find((s) => s.a === inP);
            if (src) vIn = src.v;
          }
          const dv = (vIn ?? 0) - vInM;
          if (dv > 4.25) {
            if (bP && bM) pushSource(part.id, bP, bM, 4.2, 0.25, `${part.id}.B+`);
            if (outP && outM) pushSource(part.id, outP, outM, 4.2, 0.15, `${part.id}.OUT+`);
          } else {
            if (bP && outP) pushResistor(part.id, bP, outP, 0.12);
          }
          continue;
        }

        case 'dc-motor':
        case 'motor': {
          pushResistor(part.id, n(pins[0]), n(pins[1]), MOTOR_OHM);
          continue;
        }

        case 'relay-1ch':
        case 'relay-4ch': {
          const vcc = n(findPin(pins, 'vcc', '+'));
          const gnd = n(findPin(pins, 'gnd', '-'));
          const vccWired = Boolean(vcc && (netlist.nets.get(vcc)?.length ?? 0) > 1);
          const gndWired = Boolean(gnd && (netlist.nets.get(gnd)?.length ?? 0) > 1);
          const vCoilSupply = vcc && gnd ? (lastVoltages.get(vcc) ?? 0) - (lastVoltages.get(gnd) ?? 0) : 0;
          const relayPowered = vccWired && gndWired && (lastVoltages.size === 0 || vCoilSupply > 2.5);
          const channels = type === 'relay-4ch' ? [1, 2, 3, 4] : [1];
          let energizedCount = 0;
          for (const ch of channels) {
            const suffix = type === 'relay-4ch' ? String(ch) : '';
            const com = n(findPin(pins, `com${suffix}`, 'com', 'common'));
            const no = n(findPin(pins, `no${suffix}`, 'no', 'normallyopen'));
            const nc = n(findPin(pins, `nc${suffix}`, 'nc', 'normallyclosed'));
            const inPin = n(findPin(pins, `in${suffix}`, 'in', 'sig'));
            const inWired = Boolean(inPin && (netlist.nets.get(inPin)?.length ?? 0) > 1);
            const inVoltage = inPin ? lastVoltages.get(inPin) ?? 0 : 0;
            const stored = state.logicStates.get(`${part.id}:relayClosed${suffix}`);
            const rawEnergized =
              typeof stored === 'boolean'
                ? stored
                : inWired
                  ? attrBool(attrs, 'activeLow', false)
                    ? inVoltage < 1.0
                    : inVoltage > 2.0
                  : false;
            const energized = relayPowered && rawEnergized;
            if (energized) energizedCount += 1;
            pushResistor(part.id, com, energized ? no : nc, 0.05);
            pushResistor(part.id, com, energized ? nc : no, 1e9);
          }
          // Only draw coil current (~71 mA per active relay coil) when energized; quiescent logic ~0.5 mA when idle.
          pushResistor(
            part.id,
            vcc,
            gnd,
            energizedCount > 0 ? RELAY_COIL_OHM / energizedCount : 10_000,
          );
          continue;
        }

        case 'npn-2n2222':
        case 'npn-transistor': {
          const b = n(findPin(pins, 'b', 'base') ?? pins[0]);
          const c = n(findPin(pins, 'c', 'collector') ?? pins[1]);
          const e = n(findPin(pins, 'e', 'emitter') ?? pins[2]);
          pushDiode(part.id, b, e, 0.68, 25, 'be');
          if (b && c && e) bjts.push({ kind: 'bjt', partId: part.id, baseNet: b, collectorNet: c, emitterNet: e, type: 'npn' });
          continue;
        }

        case 'pnp-2n2907':
        case 'pnp-transistor': {
          const b = n(findPin(pins, 'b', 'base') ?? pins[0]);
          const c = n(findPin(pins, 'c', 'collector') ?? pins[1]);
          const e = n(findPin(pins, 'e', 'emitter') ?? pins[2]);
          pushDiode(part.id, e, b, 0.68, 25, 'be');
          if (b && c && e) bjts.push({ kind: 'bjt', partId: part.id, baseNet: b, collectorNet: c, emitterNet: e, type: 'pnp' });
          continue;
        }

        case 'nmos-irf540n':
        case 'nmos-transistor': {
          const g = n(findPin(pins, 'g', 'gate') ?? pins[0]);
          const d = n(findPin(pins, 'd', 'drain') ?? pins[1]);
          const s = n(findPin(pins, 's', 'source') ?? pins[2]);
          pushDiode(part.id, s, d, 0.8, 2, 'body');
          if (g && d && s) mosfets.push({ kind: 'mosfet', partId: part.id, gateNet: g, drainNet: d, sourceNet: s, type: 'nmos' });
          continue;
        }

        case 'pmos-irf9540':
        case 'pmos-transistor': {
          const g = n(findPin(pins, 'g', 'gate') ?? pins[0]);
          const d = n(findPin(pins, 'd', 'drain') ?? pins[1]);
          const s = n(findPin(pins, 's', 'source') ?? pins[2]);
          pushDiode(part.id, d, s, 0.8, 2, 'body');
          if (g && d && s) mosfets.push({ kind: 'mosfet', partId: part.id, gateNet: g, drainNet: d, sourceNet: s, type: 'pmos' });
          continue;
        }

        case 'level-shifter-4ch': {
          // Real BSS138 level shifter: 10k pull-ups on LV side to LV rail and HV side to HV rail (no LV-HV resistive short)
          const lvRailNet = n(findPin(pins, 'lv', 'lvcc', 'vcca'));
          const hvRailNet = n(findPin(pins, 'hv', 'hvcc', 'vccb'));
          for (const ch of [1, 2, 3, 4]) {
            const lv = n(findPin(pins, `lv${ch}`, `a${ch}`));
            const hv = n(findPin(pins, `hv${ch}`, `b${ch}`));
            if (lv && lvRailNet) pushResistor(part.id, lv, lvRailNet, 10000);
            if (hv && hvRailNet) pushResistor(part.id, hv, hvRailNet, 10000);
          }
          continue;
        }

        case 'opamp-lm358': {
          const vcc = n(findPin(pins, 'vcc', 'v+', '8'));
          const gnd = n(findPin(pins, 'gnd', 'v-', '4'));
          if (vcc && gnd) {
            pushResistor(part.id, vcc, gnd, 5000);
            for (const ch of [1, 2]) {
              const vp = n(findPin(pins, `in${ch}+`));
              const vm = n(findPin(pins, `in${ch}-`));
              const out = n(findPin(pins, `out${ch}`));
              if (vp && vm && out) {
                opamps.push({
                  kind: 'opamp',
                  partId: part.id,
                  vpNet: vp,
                  vmNet: vm,
                  outNet: out,
                  vccNet: vcc,
                  gndNet: gnd,
                  gain: 1000,
                });
              }
            }
          }
          continue;
        }

        case 'diode-1n4007': {
          const { anode, cathode } = diodeAnodeCathode(pins);
          pushDiode(part.id, n(anode), n(cathode), 0.72, 0.8, 'diode');
          continue;
        }

        case 'bridge-rectifier': {
          const ac1 = n(findPin(pins, 'ac1', '~1'));
          const ac2 = n(findPin(pins, 'ac2', '~2'));
          const pos = n(findPin(pins, '+', 'pos', 'v+'));
          const neg = n(findPin(pins, '-', 'neg', 'v-'));
          // 4-diode full-wave bridge rectifier
          pushDiode(part.id, ac1, pos, 0.7, 0.8, 'diode');
          pushDiode(part.id, ac2, pos, 0.7, 0.8, 'diode');
          pushDiode(part.id, neg, ac1, 0.7, 0.8, 'diode');
          pushDiode(part.id, neg, ac2, 0.7, 0.8, 'diode');
          continue;
        }

        case 'servo-sg90':
        case 'servo-mg996r':
        case 'servo': {
          pushResistor(part.id, n(findPin(pins, 'vcc', '+')), n(findPin(pins, 'gnd', '-')), 625);
          continue;
        }

        default:
          break;
      }

      /* -------------------- generic device quiescent load ---------------- */
      if (def?.electrical && (def.electrical.typicalCurrentMa ?? 0) > 0) {
        const category = def.category;
        if (category === 'sensor' || category === 'display' || category === 'comm' || category === 'actuator') {
          const plus = findPowerPin(pins, true, false);
          const minus = findPowerPin(pins, false, false);
          const v = def.electrical.nominalVoltage || 5;
          // High-peak devices (NeoPixel 8x8, L298N, SIM800L, NEMA17) draw modest quiescent current when idle
          // rather than their stall/full-white peak, preventing false >1200 mA short-circuit flags.
          const rawMa = def.electrical.typicalCurrentMa ?? 1;
          const quiescentMa =
            /^(neopixel-matrix8x8|dc-motor-l298n|sim800l|stepper-nema17-a4988)$/i.test(type)
              ? Math.min(rawMa, 25)
              : rawMa;
          pushResistor(
            part.id,
            n(plus),
            n(minus),
            Math.max(10, v / (quiescentMa / 1000)),
          );
        }
      }
    }

    /* --------------------------- explicit drives -------------------------- */
    const opampPartIds = new Set(opamps.map((o) => o.partId));
    for (const [key, drive] of drives) {
      const i = key.indexOf(':');
      if (i < 0) continue;
      const partId = key.slice(0, i);
      if (opampPartIds.has(partId)) continue;
      const pinId = key.slice(i + 1);
      const net = netlist.pinToNet.get(key);
      if (!net) continue;
      if (drive.mode === 'highz') continue;

      const ref = mcuGndByPart.get(partId) ?? refNet;
      let voltage = drive.voltage;
      if (drive.mode === 'pwm' && typeof drive.duty === 'number') {
        const duty = clamp(drive.duty, 0, 1);
        if (duty <= 0) {
          voltage = 0;
        } else if (duty >= 1) {
          voltage = drive.voltage;
        } else {
          const freqHz = Math.max(1, drive.freqHz ?? 490);
          const periodNs = 1e9 / freqHz;
          // Prevent harmonic aliasing when PWM frequency is an exact multiple of the 1 kHz (1 ms) sim slice
          const sliceAliased = freqHz >= 500 && Math.abs((1_000_000 % periodNs) / periodNs) < 0.02;
          const effNs = sliceAliased ? simTimeNs + Math.round((simTimeNs / 1_000_000) * periodNs * 0.381966) : simTimeNs;
          const phase = (((effNs % periodNs) + periodNs) % periodNs) / periodNs;
          voltage = phase < duty ? drive.voltage : 0;
        }
      }
      pushSource(
        partId,
        net,
        ref,
        voltage,
        Math.max(drive.resistanceOhm, MIN_RESISTANCE),
        drive.label ?? `${partId}.${pinId}`,
        drive.mode,
        pinId,
      );
      sourcePins.add(key);
    }

    return {
      resistors,
      sources,
      diodes,
      capacitors,
      bjts,
      mosfets,
      opamps,
      all: [...resistors, ...sources, ...diodes, ...capacitors],
      sourcePins,
      directShortNets,
      mcuGndNets: new Set(mcuGndByPart.values()),
    };
  }
}

/* -------------------------------------------------------------------------- */
/* Connectivity, floating nets, shorts                                        */
/* -------------------------------------------------------------------------- */

function buildConnectivity(
  built: BuiltElements,
  refNet: string,
  nodeVoltages: Map<string, number>,
  capVoltages?: Map<string, number>,
): Set<string> {
  const adjacency = new Map<string, string[]>();
  const link = (a: string, b: string) => {
    let la = adjacency.get(a);
    if (!la) {
      la = [];
      adjacency.set(a, la);
    }
    la.push(b);
    let lb = adjacency.get(b);
    if (!lb) {
      lb = [];
      adjacency.set(b, lb);
    }
    lb.push(a);
  };

  for (const r of built.resistors) if (r.r < 1e8) link(r.a, r.k);
  for (const s of built.sources) link(s.a, s.k);
  for (const c of built.capacitors) link(c.a, c.k);
  for (const d of built.diodes) {
    if ((nodeVoltages.get(d.a) ?? 0) - (nodeVoltages.get(d.k) ?? 0) > d.vf * 0.5) {
      link(d.a, d.k);
    }
  }
  for (const bjt of built.bjts) {
    const vb = nodeVoltages.get(bjt.baseNet) ?? 0;
    const ve = nodeVoltages.get(bjt.emitterNet) ?? 0;
    if (bjt.type === 'npn' && vb - ve > 0.68) {
      link(bjt.collectorNet, bjt.emitterNet);
      link(bjt.baseNet, bjt.emitterNet);
    } else if (bjt.type === 'pnp' && ve - vb > 0.68) {
      link(bjt.emitterNet, bjt.collectorNet);
      link(bjt.emitterNet, bjt.baseNet);
    }
  }
  for (const m of built.mosfets) {
    const vg = nodeVoltages.get(m.gateNet) ?? 0;
    const vs = nodeVoltages.get(m.sourceNet) ?? 0;
    if (m.type === 'nmos' && vg - vs > 2.2) {
      link(m.drainNet, m.sourceNet);
    } else if (m.type === 'pmos' && vs - vg > 2.2) {
      link(m.sourceNet, m.drainNet);
    }
  }
  for (const oa of built.opamps) {
    const vcc = nodeVoltages.get(oa.vccNet) ?? 0;
    const vgnd = nodeVoltages.get(oa.gndNet) ?? 0;
    if (vcc - vgnd >= 2.0) {
      link(oa.outNet, oa.gndNet);
    }
  }

  const seen = new Set<string>([refNet]);
  const queue = [refNet];
  // Also preserve powered isolated subcircuits and charged filter capacitors (e.g. bridge rectifier output)
  for (const s of built.sources) {
    if (s.label === `${s.partId}.L`) continue;
    if (Math.abs(s.v) >= 0.5) {
      if (!seen.has(s.a)) { seen.add(s.a); queue.push(s.a); }
      if (!seen.has(s.k)) { seen.add(s.k); queue.push(s.k); }
    }
  }
  if (capVoltages) {
    for (const c of built.capacitors) {
      if (Math.abs(capVoltages.get(c.partId) ?? 0) > 0.05) {
        if (!seen.has(c.a)) { seen.add(c.a); queue.push(c.a); }
        if (!seen.has(c.k)) { seen.add(c.k); queue.push(c.k); }
      }
    }
  }
  while (queue.length > 0) {
    const net = queue.pop()!;
    for (const next of adjacency.get(net) ?? []) {
      if (!seen.has(next)) {
        seen.add(next);
        queue.push(next);
      }
    }
  }
  return seen;
}

function floatingNoise(timeSec: number, railVoltage: number): number {
  const centre = railVoltage * 0.5;
  const value =
    centre +
    0.9 * Math.sin(2 * Math.PI * 50 * timeSec) +
    0.25 * Math.sin(2 * Math.PI * 173 * timeSec + 1.1) +
    0.05 * Math.sin(2 * Math.PI * 997 * timeSec + 0.3);
  return clamp(value, 0, railVoltage);
}

function detectShorts(
  built: BuiltElements,
  refNet: string,
  nodeVoltages: Map<string, number>,
  dt: number,
  state: SolverPersistentState,
): Set<string> {
  const adjacency = new Map<string, Array<[string, number]>>();
  const link = (a: string, b: string, r: number) => {
    let la = adjacency.get(a);
    if (!la) {
      la = [];
      adjacency.set(a, la);
    }
    la.push([b, r]);
    let lb = adjacency.get(b);
    if (!lb) {
      lb = [];
      adjacency.set(b, lb);
    }
    lb.push([a, r]);
  };
  for (const r of built.resistors) if (r.r <= 100) link(r.a, r.k, r.r);

  const result = new Set<string>();

  for (const source of built.sources) {
    if (source.v < 0.5) continue;
    if (source.a === refNet || source.k === refNet) {
      if (source.a === source.k) continue;
    }
    const va = nodeVoltages.get(source.a) ?? 0;
    const vk = nodeVoltages.get(source.k) ?? 0;
    const current = ((source.v - (va - vk)) / Math.max(source.r, MIN_RESISTANCE)) * 1000;

    if (current > SHORT_CURRENT_MA) {
      result.add(source.a);
      result.add(source.k);
      continue;
    }

    if (source.k === refNet || source.a === refNet) {
      const start = source.a === refNet ? source.k : source.a;
      const path = shortestResistance(start, refNet, adjacency);
      if (path < SHORT_OHM) {
        result.add(source.a);
        result.add(refNet);
      }
    }
  }

  void dt;
  void state;
  return result;
}

function shortestResistance(
  start: string,
  target: string,
  adjacency: Map<string, Array<[string, number]>>,
): number {
  if (start === target) return 0;
  const dist = new Map<string, number>([[start, 0]]);
  const visited = new Set<string>();

  for (;;) {
    let best: string | undefined;
    let bestDist = Infinity;
    for (const [net, d] of dist) {
      if (!visited.has(net) && d < bestDist) {
        best = net;
        bestDist = d;
      }
    }
    if (!best) break;
    if (best === target) return bestDist;
    visited.add(best);
    for (const [next, r] of adjacency.get(best) ?? []) {
      if (visited.has(next)) continue;
      const candidate = bestDist + r;
      if (candidate < (dist.get(next) ?? Infinity)) dist.set(next, candidate);
    }
  }
  return Infinity;
}

/* -------------------------------------------------------------------------- */
/* Convenience API                                                            */
/* -------------------------------------------------------------------------- */

export function solveCircuit(
  parts: PlacedComponent[],
  netlist: NetlistResult,
  catalogMap: ComponentCatalog,
  options: CircuitSolveOptions = {},
): CircuitSolveResult {
  const solver = new CircuitSolver(options.state);
  return solver.solve(parts, netlist, catalogMap, options);
}
