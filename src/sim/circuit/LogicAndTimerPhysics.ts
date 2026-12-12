/**
 * LogicAndTimerPhysics — discrete logic, timers and switch physics.
 *
 * This module is the "digital brain" of the circuit layer. It reads the analog
 * node voltages produced by the MNA solver and returns Thevenin drive sources
 * for every active output pin.
 *
 * Implemented devices
 *   - ic-555            real comparator / flip-flop / open-drain discharge
 *   - ic-74hc08/32/04/86/00   quad/hex gates (AND, OR, NOT, XOR, NAND)
 *   - ic-74hc595        8-bit serial-in parallel-out shift register
 *   - ic-74hc165        8-bit parallel-in serial-out shift register
 *   - npn-2n2222        BJT switch (Vbe > 0.65 V saturation)
 *   - nmos-irf540n      MOSFET switch (Vgs > 2 V, Rds(on) 50 mΩ)
 *   - relay-1ch/4ch     SPDT contact switching from the coil voltage
 *   - level-shifter-4ch bidirectional LV <-> HV translation
 */

import type { ComponentDefinition } from '../../types/catalog';
import type { ComponentCatalog } from './NetlistBuilder';
import type { PlacedComponent } from '../../types/simulator';
import type { PinDriveSource, SolverPersistentState } from './CircuitSolver';
import {
  attrNumber,
  findPin,
  getPartPins,
  pinKey,
  type NetlistResult,
  type ResolvedPin,
} from './NetlistBuilder';

const GATE_VCC = 5;
const GATE_ROUT = 50;
const TIMER_ROUT = 10;
const SHIFT_ROUT = 50;
const NPN_RON = 20;
const NMOS_RON = 0.05;

type Logic = 0 | 1 | 'X';

interface GateChannel {
  a: string[];
  b?: string[];
  y: string[];
  op: 'AND' | 'OR' | 'XOR' | 'NAND' | 'NOR' | 'NOT';
}

const GATE_LAYOUT: Record<string, GateChannel[]> = {
  'ic-74hc08': [
    { a: ['1A', '1'], b: ['1B', '2'], y: ['1Y', '3'], op: 'AND' },
    { a: ['2A', '4'], b: ['2B', '5'], y: ['2Y', '6'], op: 'AND' },
    { a: ['3A', '9'], b: ['3B', '10'], y: ['3Y', '8'], op: 'AND' },
    { a: ['4A', '12'], b: ['4B', '13'], y: ['4Y', '11'], op: 'AND' },
  ],
  'ic-74hc32': [
    { a: ['1A', '1'], b: ['1B', '2'], y: ['1Y', '3'], op: 'OR' },
    { a: ['2A', '4'], b: ['2B', '5'], y: ['2Y', '6'], op: 'OR' },
    { a: ['3A', '9'], b: ['3B', '10'], y: ['3Y', '8'], op: 'OR' },
    { a: ['4A', '12'], b: ['4B', '13'], y: ['4Y', '11'], op: 'OR' },
  ],
  'ic-74hc86': [
    { a: ['1A', '1'], b: ['1B', '2'], y: ['1Y', '3'], op: 'XOR' },
    { a: ['2A', '4'], b: ['2B', '5'], y: ['2Y', '6'], op: 'XOR' },
    { a: ['3A', '9'], b: ['3B', '10'], y: ['3Y', '8'], op: 'XOR' },
    { a: ['4A', '12'], b: ['4B', '13'], y: ['4Y', '11'], op: 'XOR' },
  ],
  'ic-74hc00': [
    { a: ['1A', '1'], b: ['1B', '2'], y: ['1Y', '3'], op: 'NAND' },
    { a: ['2A', '4'], b: ['2B', '5'], y: ['2Y', '6'], op: 'NAND' },
    { a: ['3A', '9'], b: ['3B', '10'], y: ['3Y', '8'], op: 'NAND' },
    { a: ['4A', '12'], b: ['4B', '13'], y: ['4Y', '11'], op: 'NAND' },
  ],
  'ic-74hc02': [
    { a: ['1A', '2'], b: ['1B', '3'], y: ['1Y', '1'], op: 'NOR' },
    { a: ['2A', '5'], b: ['2B', '6'], y: ['2Y', '4'], op: 'NOR' },
    { a: ['3A', '8'], b: ['3B', '9'], y: ['3Y', '10'], op: 'NOR' },
    { a: ['4A', '11'], b: ['4B', '12'], y: ['4Y', '13'], op: 'NOR' },
  ],
  'ic-74hc04': [
    { a: ['1A', 'A1', '1'], y: ['1Y', 'Y1', '2'], op: 'NOT' },
    { a: ['2A', 'A2', '3'], y: ['2Y', 'Y2', '4'], op: 'NOT' },
    { a: ['3A', 'A3', '5'], y: ['3Y', 'Y3', '6'], op: 'NOT' },
    { a: ['4A', 'A4', '9'], y: ['4Y', 'Y4', '8'], op: 'NOT' },
    { a: ['5A', 'A5', '11'], y: ['5Y', 'Y5', '10'], op: 'NOT' },
    { a: ['6A', 'A6', '13'], y: ['6Y', 'Y6', '12'], op: 'NOT' },
  ],
};

const SHIFT_OUT_PINS: string[][] = [
  ['QA', 'Q0', '15'],
  ['QB', 'Q1', '1'],
  ['QC', 'Q2', '2'],
  ['QD', 'Q3', '3'],
  ['QE', 'Q4', '4'],
  ['QF', 'Q5', '5'],
  ['QG', 'Q6', '6'],
  ['QH', 'Q7', '7'],
];

export function stepDiscreteLogicAndTimers(
  parts: PlacedComponent[],
  netlist: NetlistResult,
  pinVoltages: Map<string, number>,
  dtSec: number,
  persistentState: SolverPersistentState,
  simTimeNs: number,
  catalogMap?: ComponentCatalog,
): Map<string, PinDriveSource> {
  const out = new Map<string, PinDriveSource>();
  const state = persistentState;

  const readV = (partId: string, pinId: string | undefined): number => {
    if (!pinId) return 0;
    return pinVoltages.get(pinKey(partId, pinId)) ?? 0;
  };

  const drive = (
    partId: string,
    pin: ResolvedPin | undefined,
    voltage: number,
    resistanceOhm: number,
    mode: PinDriveSource['mode'] = 'voltage',
    label?: string,
  ): void => {
    if (!pin) return;
    out.set(pinKey(partId, pin.id), {
      voltage,
      resistanceOhm,
      mode,
      label: label ?? `${partId}.${pin.id}`,
    });
  };

  const voltageOf = (part: PlacedComponent, pins: ResolvedPin[], names: string[], fallback = 0): number => {
    const p = findPin(pins, ...names);
    if (!p) return fallback;
    return pinVoltages.get(pinKey(part.id, p.id)) ?? fallback;
  };

  const pinOf = (pins: ResolvedPin[], names: string[]): ResolvedPin | undefined => findPin(pins, ...names);

  const numState = (key: string, fallback: number): number => {
    const value = state.logicStates.get(key);
    return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
  };

  void dtSec;
  void simTimeNs;
  void netlist;

  for (const part of parts) {
    const type = part.type.toLowerCase();
    const pins = getPartPins(part, netlist, catalogMap);
    const attrs = part.attrs ?? {};

    /* ------------------------------- 555 -------------------------------- */
    if (type === 'ic-555' || type === 'ne555' || type === 'lm555') {
      step555(part, pins, attrs, netlist, readV, voltageOf, drive, numState, state);
      continue;
    }

    /* ---------------------------- logic gates ---------------------------- */
    if (GATE_LAYOUT[type]) {
      const vcc = voltageOf(part, pins, ['VCC', 'VDD', '14', '8'], attrNumber(attrs, 'vcc', GATE_VCC));
      const vgnd = voltageOf(part, pins, ['GND', 'VSS', '7'], 0);
      if (vcc - vgnd < 1.5) continue;
      for (const channel of GATE_LAYOUT[type]) {
        const aPin = pinOf(pins, channel.a);
        const bPin = channel.b ? pinOf(pins, channel.b) : undefined;
        const yPin = pinOf(pins, channel.y);
        if (!yPin) continue;
        const a = toLogic(readV(part.id, aPin?.id) - vgnd, vcc - vgnd);
        const b = channel.b ? toLogic(readV(part.id, bPin?.id) - vgnd, vcc - vgnd) : undefined;
        const y = evalGate(channel.op, a, b);
        drive(part.id, yPin, y === 1 ? vcc : vgnd, GATE_ROUT, 'voltage', `${part.id}.${yPin.id}`);
      }
      continue;
    }

    /* ------------------------------ 74HC74 Dual D Flip-Flop --------------- */
    if (type === 'ic-74hc74' || type === '74hc74') {
      const vcc = voltageOf(part, pins, ['VCC', '14'], attrNumber(attrs, 'vcc', GATE_VCC));
      const vgnd = voltageOf(part, pins, ['GND', '7'], 0);
      const vSupply = vcc - vgnd;
      if (vSupply < 1.5) continue;
      for (const ch of [1, 2]) {
        const clrPin = pinOf(pins, [`${ch}CLR`]);
        const prePin = pinOf(pins, [`${ch}PRE`]);
        const dPin = pinOf(pins, [`${ch}D`]);
        const clkPin = pinOf(pins, [`${ch}CLK`]);
        const qPin = pinOf(pins, [`${ch}Q`]);
        const qnPin = pinOf(pins, [`${ch}Qn`]);

        const clrWired = Boolean(clrPin && (netlist.nets.get(netlist.pinToNet.get(pinKey(part.id, clrPin.id)) ?? '')?.length ?? 0) > 1);
        const preWired = Boolean(prePin && (netlist.nets.get(netlist.pinToNet.get(pinKey(part.id, prePin.id)) ?? '')?.length ?? 0) > 1);
        const clrLow = clrWired && readV(part.id, clrPin?.id) - vgnd < vSupply * 0.35;
        const preLow = preWired && readV(part.id, prePin?.id) - vgnd < vSupply * 0.35;
        const clk = readV(part.id, clkPin?.id) - vgnd > vSupply * 0.5 ? 1 : 0;
        const lastClk = numState(`${part.id}:clk${ch}`, clk);
        let q = numState(`${part.id}:q${ch}`, 0) ? 1 : 0;
        let qn = q ? 0 : 1;

        if (clrLow && preLow) {
          // Per 74HC74 datasheet: both active-low CLR and PRE asserted forces both Q=HIGH and Qn=HIGH
          q = 1;
          qn = 1;
        } else if (clrLow) {
          q = 0;
          qn = 1;
        } else if (preLow) {
          q = 1;
          qn = 0;
        } else if (lastClk === 0 && clk === 1) {
          q = readV(part.id, dPin?.id) - vgnd > vSupply * 0.5 ? 1 : 0;
          qn = q ? 0 : 1;
        }
        state.logicStates.set(`${part.id}:clk${ch}`, clk);
        state.logicStates.set(`${part.id}:q${ch}`, q);
        drive(part.id, qPin, q ? vcc : vgnd, GATE_ROUT, 'voltage', `${part.id}.${ch}Q`);
        drive(part.id, qnPin, qn ? vcc : vgnd, GATE_ROUT, 'voltage', `${part.id}.${ch}Qn`);
      }
      continue;
    }

    /* ------------------------------ CD4017 Decade Counter ----------------- */
    if (type === 'ic-cd4017' || type === 'cd4017') {
      const vcc = voltageOf(part, pins, ['VCC', '16'], attrNumber(attrs, 'vcc', GATE_VCC));
      const vgnd = voltageOf(part, pins, ['GND', '8'], 0);
      const vSupply = vcc - vgnd;
      if (vSupply < 1.5) continue;
      const rst = readV(part.id, pinOf(pins, ['RST', 'MR', '15'])?.id) - vgnd > vSupply * 0.5;
      const en = readV(part.id, pinOf(pins, ['EN', 'CE', '13'])?.id) - vgnd > vSupply * 0.5;
      const clk = readV(part.id, pinOf(pins, ['CLK', 'CP', '14'])?.id) - vgnd > vSupply * 0.5 ? 1 : 0;
      const lastClk = numState(`${part.id}:clk`, clk);
      let count = numState(`${part.id}:count`, 0) % 10;
      if (rst) {
        count = 0;
      } else if (!en && lastClk === 0 && clk === 1) {
        count = (count + 1) % 10;
      }
      state.logicStates.set(`${part.id}:clk`, clk);
      state.logicStates.set(`${part.id}:count`, count);
      for (let i = 0; i < 10; i++) {
        const qp = pinOf(pins, [`Q${i}`]);
        drive(part.id, qp, i === count ? vcc : vgnd, GATE_ROUT, 'voltage', `${part.id}.Q${i}`);
      }
      const co = pinOf(pins, ['CO', '12']);
      drive(part.id, co, count < 5 ? vcc : vgnd, GATE_ROUT, 'voltage', `${part.id}.CO`);
      continue;
    }

    /* ------------------------------ 74HC138 3-to-8 Decoder ---------------- */
    if (type === 'ic-74hc138' || type === '74hc138') {
      const vcc = voltageOf(part, pins, ['VCC', '16'], attrNumber(attrs, 'vcc', GATE_VCC));
      const vgnd = voltageOf(part, pins, ['GND', '8'], 0);
      const vSupply = vcc - vgnd;
      if (vSupply < 1.5) continue;
      const e1 = readV(part.id, pinOf(pins, ['E1', '4'])?.id) - vgnd > vSupply * 0.5;
      const e2 = readV(part.id, pinOf(pins, ['E2', '5'])?.id) - vgnd > vSupply * 0.5;
      const e3Pin = pinOf(pins, ['E3', '6']);
      const e3Wired = Boolean(e3Pin && (netlist.nets.get(netlist.pinToNet.get(pinKey(part.id, e3Pin.id)) ?? '')?.length ?? 0) > 1);
      const e3 = e3Wired ? readV(part.id, e3Pin?.id) - vgnd > vSupply * 0.5 : true;
      const enabled = !e1 && !e2 && e3;
      const a0 = readV(part.id, pinOf(pins, ['A0', '1'])?.id) - vgnd > vSupply * 0.5 ? 1 : 0;
      const a1 = readV(part.id, pinOf(pins, ['A1', '2'])?.id) - vgnd > vSupply * 0.5 ? 1 : 0;
      const a2 = readV(part.id, pinOf(pins, ['A2', '3'])?.id) - vgnd > vSupply * 0.5 ? 1 : 0;
      const sel = a0 | (a1 << 1) | (a2 << 2);
      for (let i = 0; i < 8; i++) {
        const yp = pinOf(pins, [`Y${i}`]);
        const activeLow = enabled && i === sel;
        drive(part.id, yp, activeLow ? vgnd : vcc, GATE_ROUT, 'voltage', `${part.id}.Y${i}`);
      }
      continue;
    }

    /* ------------------------------ Clock Generator ----------------------- */
    if (type === 'clock-gen') {
      const freqHz = Math.max(0.1, attrNumber(attrs, 'freqHz', 2));
      const amp = Math.max(1.2, attrNumber(attrs, 'voltage', 5));
      const periodNs = 1e9 / freqHz;
      const phase = (((simTimeNs % periodNs) + periodNs) % periodNs) / periodNs;
      const outPin = pinOf(pins, ['OUT', 'CLK']);
      drive(part.id, outPin, phase < 0.5 ? amp : 0, 25, 'voltage', `${part.id}.OUT`);
      continue;
    }

    /* ------------------------------ 74HC595 ------------------------------ */
    if (type === 'ic-74hc595' || type === '74hc595') {
      const vcc = voltageOf(part, pins, ['VCC', '16'], attrNumber(attrs, 'vcc', GATE_VCC));
      if (vcc < 1) continue;

      const ser = readV(part.id, pinOf(pins, ['SER', 'DS', 'SER_IN', '14'])?.id);
      const srclkPin = pinOf(pins, ['SRCLK', 'SHCP', 'SH_CP', '11']);
      const rclkPin = pinOf(pins, ['RCLK', 'STCP', 'ST_CP', '12']);
      const oePin = pinOf(pins, ['OE', 'G', '13']);
      const mrPin = pinOf(pins, ['SRCLR', 'MR', '10']);

      const srclk = readV(part.id, srclkPin?.id) > vcc * 0.5 ? 1 : 0;
      const rclk = readV(part.id, rclkPin?.id) > vcc * 0.5 ? 1 : 0;
      const lastSh = numState(`${part.id}:lastSh`, srclk);
      const lastSt = numState(`${part.id}:lastSt`, rclk);

      let shift = numState(`${part.id}:shift`, 0) & 0xff;
      let latch = numState(`${part.id}:latch`, 0) & 0xff;

      const mrLow = Boolean(mrPin && readV(part.id, mrPin.id) < vcc * 0.3);
      if (mrLow) {
        shift = 0;
      } else if (lastSh === 0 && srclk === 1) {
        shift = ((shift << 1) | (ser > vcc * 0.5 ? 1 : 0)) & 0xff;
      }
      if (lastSt === 0 && rclk === 1) latch = shift;

      state.logicStates.set(`${part.id}:shift`, shift);
      state.logicStates.set(`${part.id}:latch`, latch);
      state.logicStates.set(`${part.id}:lastSh`, srclk);
      state.logicStates.set(`${part.id}:lastSt`, rclk);

      const outputEnabled = !oePin || readV(part.id, oePin.id) < vcc * 0.6;
      for (let i = 0; i < 8; i++) {
        const qPin = pinOf(pins, SHIFT_OUT_PINS[i]);
        if (!qPin) continue;
        const bit = (latch >> i) & 1;
        if (!outputEnabled) {
          drive(part.id, qPin, 0, 1e9, 'highz', `${part.id}.${qPin.id}`);
        } else {
          drive(part.id, qPin, bit ? vcc : 0, SHIFT_ROUT, 'voltage', `${part.id}.${qPin.id}`);
        }
      }
      const qhSerial = pinOf(pins, ['QH_S', "QH'", 'QH_SER', '9']);
      if (qhSerial) {
        drive(part.id, qhSerial, ((shift >> 7) & 1) ? vcc : 0, SHIFT_ROUT, 'voltage');
      }
      continue;
    }

    /* ------------------------------ 74HC165 ------------------------------ */
    if (type === 'ic-74hc165' || type === '74hc165') {
      const vcc = voltageOf(part, pins, ['VCC', '16'], attrNumber(attrs, 'vcc', GATE_VCC));
      if (vcc < 1) continue;

      const shld = readV(part.id, pinOf(pins, ['SH_LD', 'SH/LD', 'PL', '1'])?.id);
      const clkPin = pinOf(pins, ['CLK', 'CP', '2']);
      const inhPin = pinOf(pins, ['CLK_INH', 'CE', '15']);
      const ser = readV(part.id, pinOf(pins, ['SER', 'DS', '10'])?.id);

      const clk = readV(part.id, clkPin?.id) > vcc * 0.5 ? 1 : 0;
      const lastClk = numState(`${part.id}:lastClk165`, clk);
      const inhibited = inhPin ? readV(part.id, inhPin.id) > vcc * 0.5 : false;

      let reg = numState(`${part.id}:reg165`, 0) & 0xff;
      if (shld < vcc * 0.3) {
        let loaded = 0;
        for (let i = 0; i < 8; i++) {
          const dPin = pinOf(pins, [`D${i}`, String([11, 12, 13, 14, 4, 5, 6, 7][i])]);
          if (dPin && readV(part.id, dPin.id) > vcc * 0.5) loaded |= 1 << i;
        }
        reg = loaded;
      } else if (lastClk === 0 && clk === 1 && !inhibited) {
        reg = ((reg << 1) | (ser > vcc * 0.5 ? 1 : 0)) & 0xff;
      }

      state.logicStates.set(`${part.id}:reg165`, reg);
      state.logicStates.set(`${part.id}:lastClk165`, clk);

      const qh = pinOf(pins, ['QH', 'Q7', '9']);
      drive(part.id, qh, ((reg >> 7) & 1) ? vcc : 0, SHIFT_ROUT, 'voltage');
      continue;
    }

    /* ------------------------------ LM358N ------------------------------- */
    // Note: CircuitSolver solves opamp-lm358 directly inside Newton-Raphson for exact closed-loop feedback;
    // we also emit open-loop comparator drives here for standalone LogicAndTimerPhysics unit checks.
    if (type === 'opamp-lm358') {
      const vcc = voltageOf(part, pins, ['VCC', 'V+', '8'], attrNumber(attrs, 'vcc', GATE_VCC));
      const vgnd = voltageOf(part, pins, ['GND', 'V-', '4'], 0);
      if (vcc - vgnd < 2.0) continue;
      const vHigh = Math.max(vgnd, vcc - 1.2);
      for (const ch of [1, 2]) {
        const vpPin = pinOf(pins, [`IN${ch}+`]);
        const vmPin = pinOf(pins, [`IN${ch}-`]);
        const outPin = pinOf(pins, [`OUT${ch}`]);
        if (!outPin) continue;
        const vp = readV(part.id, vpPin?.id);
        const vm = readV(part.id, vmPin?.id);
        const diff = vp - vm;
        const vMid = (vgnd + vHigh) * 0.5;
        const vOut = Math.min(vHigh, Math.max(vgnd, vMid + diff * 200));
        drive(part.id, outPin, vOut, 50, 'voltage', `${part.id}.${outPin.id}`);
      }
      continue;
    }

    /* ----------------------------- transistors --------------------------- */
    // Electrical conduction for BJT/MOSFET is solved inside CircuitSolver's Newton-Raphson loop;
    // here we only record UI/inspector conduction telemetry flags without conflicting PinDriveSource drives.
    if (type === 'npn-2n2222' || type === 'npn-transistor' || type === 'pnp-2n2907' || type === 'pnp-transistor' || type === 'pnp-2n2222') {
      const bPin = pinOf(pins, ['B', 'BASE', '1']);
      const ePin = pinOf(pins, ['E', 'EMITTER', '2']);
      const vbe = readV(part.id, bPin?.id) - readV(part.id, ePin?.id);
      const isPnp = type.startsWith('pnp');
      state.logicStates.set(`${part.id}:on`, isPnp ? vbe < -0.68 : vbe > 0.68);
      continue;
    }

    if (type === 'nmos-irf540n' || type === 'nmos-transistor' || type === 'pmos-irf9540' || type === 'pmos-transistor') {
      const gPin = pinOf(pins, ['G', 'GATE', '1']);
      const sPin = pinOf(pins, ['S', 'SOURCE', '3']);
      const vgs = readV(part.id, gPin?.id) - readV(part.id, sPin?.id);
      const isPmos = type.startsWith('pmos');
      state.logicStates.set(`${part.id}:on`, isPmos ? vgs < -2.2 : vgs > 2.2);
      continue;
    }

    /* -------------------------------- relay ------------------------------ */
    if (type === 'relay-1ch' || type === 'relay-4ch') {
      const vcc = readV(part.id, pinOf(pins, ['VCC', '+'])?.id);
      const gnd = readV(part.id, pinOf(pins, ['GND', '-'])?.id);
      const coil = vcc - gnd;
      const channels = type === 'relay-4ch' ? [1, 2, 3, 4] : [1];
      for (const ch of channels) {
        const suffix = type === 'relay-4ch' ? String(ch) : '';
        const inPin = pinOf(pins, [`IN${suffix}`, 'IN', 'SIG']);
        const inNet = inPin ? netlist.pinToNet.get(pinKey(part.id, inPin.id)) : undefined;
        const inWired = Boolean(inNet && (netlist.nets.get(inNet)?.length ?? 0) > 1);
        const inVoltage = readV(part.id, inPin?.id);
        const activeLow = attrs.activeLow === true || attrs.activeLow === 'true';
        const prevClosed = state.logicStates.get(`${part.id}:relayClosed${suffix}`) === true;
        let inputEnergized = false;
        if (inWired) {
          if (activeLow) {
            inputEnergized = prevClosed ? inVoltage < 1.4 : inVoltage < 0.9;
          } else {
            inputEnergized = prevClosed ? inVoltage > 1.2 : inVoltage > 2.0;
          }
        }
        const coilEnergized = coil > 3.5;
        const manualClosed = attrs.closed === true || attrs.closed === 'true';
        const closed = manualClosed ? true : inPin ? coil > 2.5 && inputEnergized : coilEnergized;
        state.logicStates.set(`${part.id}:relayClosed${suffix}`, closed);
      }
      continue;
    }

    /* --------------------------- rotary encoder -------------------------- */
    if (type === 'rotary-encoder' || type.includes('rotary-encoder')) {
      const vcc = voltageOf(part, pins, ['VCC', '+'], 5);
      const steps = Math.round(attrNumber(attrs, 'position', attrNumber(attrs, 'steps', 0)));
      const phase = ((steps % 4) + 4) % 4;
      const quad: Array<[number, number]> = [
        [1, 1],
        [0, 1],
        [0, 0],
        [1, 0],
      ];
      const [qa, qb] = quad[phase];
      const clkPin = pinOf(pins, ['CLK', 'A']);
      const dtPin = pinOf(pins, ['DT', 'B']);
      const swPin = pinOf(pins, ['SW', 'BTN']);
      drive(part.id, clkPin, qa ? vcc : 0, 500, 'voltage', `${part.id}.CLK`);
      drive(part.id, dtPin, qb ? vcc : 0, 500, 'voltage', `${part.id}.DT`);
      if (swPin) {
        const swPressed = attrs.pressed === true || attrs.pressed === 'true';
        drive(part.id, swPin, swPressed ? 0 : vcc, swPressed ? 10 : 10000, swPressed ? 'pulldown' : 'pullup', `${part.id}.SW`);
      }
      continue;
    }

    /* --------------------------- level shifter --------------------------- */
    if (type === 'level-shifter-4ch') {
      const lvRail = voltageOf(part, pins, ['LV', 'LVCC', 'VCCA'], 3.3);
      const hvRail = voltageOf(part, pins, ['HV', 'HVCC', 'VCCB'], 5);
      for (const ch of [1, 2, 3, 4]) {
        const lv = pinOf(pins, [`LV${ch}`, `A${ch}`]);
        const hv = pinOf(pins, [`HV${ch}`, `B${ch}`]);
        if (!lv || !hv) continue;
        const lvV = readV(part.id, lv.id);
        const hvV = readV(part.id, hv.id);
        const dirKey = `${part.id}:dir${ch}`;
        const prevDir = state.logicStates.get(dirKey) as 'lv2hv' | 'hv2lv' | undefined;
        const lvLow = lvV < lvRail * 0.35;
        const hvLow = hvV < hvRail * 0.35;
        // Real BSS138 bidirectional translator: idle HIGH via 10k pull-ups; LOW propagates across without self-latching
        if (prevDir === 'lv2hv') {
          if (lvLow) {
            drive(part.id, hv, 0.05, 50, 'pulldown', `${part.id}.${hv.id}`);
            state.logicStates.set(`${part.id}:ch${ch}`, 0);
          } else {
            state.logicStates.delete(dirKey);
            state.logicStates.set(`${part.id}:ch${ch}`, 1);
          }
        } else if (prevDir === 'hv2lv') {
          if (hvLow) {
            drive(part.id, lv, 0.05, 50, 'pulldown', `${part.id}.${lv.id}`);
            state.logicStates.set(`${part.id}:ch${ch}`, 0);
          } else {
            state.logicStates.delete(dirKey);
            state.logicStates.set(`${part.id}:ch${ch}`, 1);
          }
        } else if (lvLow && !hvLow) {
          state.logicStates.set(dirKey, 'lv2hv');
          drive(part.id, hv, 0.05, 50, 'pulldown', `${part.id}.${hv.id}`);
          state.logicStates.set(`${part.id}:ch${ch}`, 0);
        } else if (hvLow && !lvLow) {
          state.logicStates.set(dirKey, 'hv2lv');
          drive(part.id, lv, 0.05, 50, 'pulldown', `${part.id}.${lv.id}`);
          state.logicStates.set(`${part.id}:ch${ch}`, 0);
        } else {
          state.logicStates.set(`${part.id}:ch${ch}`, lvLow || hvLow ? 0 : 1);
        }
      }
      continue;
    }
  }

  return out;
}

/* -------------------------------------------------------------------------- */
/* 555 timer                                                                  */
/* -------------------------------------------------------------------------- */

function step555(
  part: PlacedComponent,
  pins: ResolvedPin[],
  attrs: Record<string, string | number | boolean>,
  netlist: NetlistResult,
  readV: (partId: string, pinId: string | undefined) => number,
  voltageOf: (part: PlacedComponent, pins: ResolvedPin[], names: string[], fallback?: number) => number,
  drive: (
    partId: string,
    pin: ResolvedPin | undefined,
    voltage: number,
    resistanceOhm: number,
    mode?: PinDriveSource['mode'],
    label?: string,
  ) => void,
  numState: (key: string, fallback: number) => number,
  state: SolverPersistentState,
): void {
  const vcc = voltageOf(part, pins, ['VCC', '8'], attrNumber(attrs, 'vcc', 5));
  const vgnd = voltageOf(part, pins, ['GND', '1'], 0);
  const vSupply = vcc - vgnd;
  if (vSupply < 1) return;

  const trigPin = findPin(pins, 'TRIG', 'TR', '2');
  const thresPin = findPin(pins, 'THRES', 'THR', '6');
  const resetPin = findPin(pins, 'RESET', 'RST', '4');
  const cvPin = findPin(pins, 'CV', 'CTRL', '5');
  const outPin = findPin(pins, 'OUT', 'Q', '3');
  const dischPin = findPin(pins, 'DISCH', 'DIS', 'DISCHARGE', '7');

  const trig = readV(part.id, trigPin?.id);
  const thres = readV(part.id, thresPin?.id);
  const reset = resetPin ? readV(part.id, resetPin.id) : vcc;

  const cvNet = cvPin ? netlist.pinToNet.get(pinKey(part.id, cvPin.id)) : undefined;
  const cvWired = Boolean(cvNet && (netlist.nets.get(cvNet)?.length ?? 0) > 1);
  const vHighTh = cvWired ? readV(part.id, cvPin!.id) : vgnd + (2 * vSupply) / 3;
  const vLowTh = cvWired ? vgnd + (vHighTh - vgnd) / 2 : vgnd + vSupply / 3;

  let flipFlop = state.logicStates.get(`${part.id}:ff`) === true;
  void numState;

  if (reset - vgnd < 0.7) {
    flipFlop = false;
  } else if (trig < vLowTh) {
    flipFlop = true;
  } else if (thres > vHighTh) {
    flipFlop = false;
  }

  state.logicStates.set(`${part.id}:ff`, flipFlop);

  // Output stage: high = VCC - 0.3 V, low = GND + 0.1 V (push-pull, ~10 ohm)
  drive(part.id, outPin, flipFlop ? Math.max(vgnd, vcc - 0.3) : vgnd + 0.1, TIMER_ROUT, 'voltage', `${part.id}.OUT`);

  // Discharge transistor: open drain, pulls to GND when the flip-flop is low.
  if (dischPin) {
    if (!flipFlop) {
      drive(part.id, dischPin, vgnd + 0.05, TIMER_ROUT, 'pulldown', `${part.id}.DISCH`);
    } else {
      drive(part.id, dischPin, vgnd, 1e9, 'highz', `${part.id}.DISCH`);
    }
  }
}

/* -------------------------------------------------------------------------- */
/* Logic helpers                                                              */
/* -------------------------------------------------------------------------- */

function toLogic(voltage: number, vcc: number): Logic {
  if (voltage > vcc * 0.6) return 1;
  if (voltage < vcc * 0.3) return 0;
  return 'X';
}

function evalGate(op: GateChannel['op'], a: Logic, b?: Logic): Logic {
  const av = a === 'X' ? 0 : a;
  const bv = b === 'X' || b === undefined ? 0 : b;
  switch (op) {
    case 'AND':
      return (av & bv) as Logic;
    case 'OR':
      return (av | bv) as Logic;
    case 'XOR':
      return (av ^ bv) as Logic;
    case 'NAND':
      return ((av & bv) ^ 1) as Logic;
    case 'NOR':
      return ((av | bv) ^ 1) as Logic;
    case 'NOT':
      return (av ^ 1) as Logic;
    default:
      return 0;
  }
}
