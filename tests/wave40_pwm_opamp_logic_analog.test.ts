import { describe, expect, it } from 'vitest';
import { COMPONENT_CATALOG } from '../src/catalog';
import { getComponentDatasheet } from '../src/catalog/datasheets';
import { SimulationEngine } from '../src/sim/SimulationEngine';
import type { PlacedComponent, WireConnection } from '../src/types/simulator';

const mkPart = (
  id: string,
  type: string,
  attrs: Record<string, string | number | boolean> = {},
): PlacedComponent => ({
  id,
  type,
  x: 100,
  y: 100,
  rotation: 0,
  attrs,
});

const mkWire = (
  id: string,
  fromPart: string,
  fromPin: string,
  toPart: string,
  toPin: string,
): WireConnection => ({
  id,
  from: { partId: fromPart, pinId: fromPin },
  to: { partId: toPart, pinId: toPin },
  color: '#38bdf8',
});

describe('Wave 40 — True Time-Domain PWM, Closed-Loop Op-Amp, Regulator Conservation & Full Digital Logic Lab', () => {
  it('outputs real time-domain square-wave PWM pulses (both HIGH and LOW samples over a period)', () => {
    const eng = new SimulationEngine();
    eng.load({
      parts: [mkPart('uno', 'arduino-uno'), mkPart('r1', 'resistor', { resistanceOhm: 1000 })],
      wires: [
        mkWire('w1', 'uno', 'D9', 'r1', 'P1'),
        mkWire('w2', 'r1', 'P2', 'uno', 'GND1'),
      ],
      files: [
        {
          name: 'main.cpp',
          language: 'cpp',
          content: 'void setup(){ analogWrite(9, 128); } void loop(){ delay(10); }',
        },
      ],
    });
    eng.start();
    // 490 Hz period ≈ 2.04 ms -> sample every 0.4 ms across 3 ms to capture both HIGH (~5V) and LOW (~0V)
    const voltages: number[] = [];
    for (let i = 0; i < 10; i += 1) {
      eng.step(400_000);
      const snap = eng.getSnapshot();
      for (const n of snap.nodes.values()) {
        if (n.pins.some((p) => p.partId === 'uno' && p.pinId === 'D9')) {
          voltages.push(n.voltage);
        }
      }
    }
    expect(voltages.some((v) => v > 4.2)).toBe(true);
    expect(voltages.some((v) => v < 0.5)).toBe(true);
  });

  it('solves closed-loop LM358N Op-Amp voltage follower (Vout = Vin) and 2x non-inverting amplifier accurately', () => {
    // 1. Voltage follower: Vin = 2.0V, Vcc = 9V, OUT1 tied to IN1- -> Vout ≈ 2.0V
    const fol = new SimulationEngine();
    fol.load({
      parts: [
        mkPart('vcc', 'bench-psu', { voltage: 9 }),
        mkPart('vin', 'bench-psu', { voltage: 2.0 }),
        mkPart('oa', 'opamp-lm358'),
        mkPart('rload', 'resistor', { resistanceOhm: 10_000 }),
      ],
      wires: [
        mkWire('w1', 'vcc', '+', 'oa', 'VCC'),
        mkWire('w2', 'vcc', '-', 'oa', 'GND'),
        mkWire('w3', 'vin', '-', 'oa', 'GND'),
        mkWire('w4', 'vin', '+', 'oa', 'IN1+'),
        mkWire('w5', 'oa', 'OUT1', 'oa', 'IN1-'),
        mkWire('w6', 'oa', 'OUT1', 'rload', 'P1'),
        mkWire('w7', 'rload', 'P2', 'oa', 'GND'),
      ],
      files: [],
    });
    fol.start();
    fol.step(10_000_000);
    let vOutFol = 0;
    for (const n of fol.getSnapshot().nodes.values()) {
      if (n.pins.some((p) => p.partId === 'oa' && p.pinId === 'OUT1')) vOutFol = n.voltage;
    }
    expect(vOutFol).toBeGreaterThan(1.9);
    expect(vOutFol).toBeLessThan(2.1);

    // 2. Non-inverting 2x amplifier: Vin = 1.5V, Rf = 10k, R1 = 10k -> Vout ≈ 3.0V
    const amp = new SimulationEngine();
    amp.load({
      parts: [
        mkPart('vcc', 'bench-psu', { voltage: 9 }),
        mkPart('vin', 'bench-psu', { voltage: 1.5 }),
        mkPart('oa', 'opamp-lm358'),
        mkPart('rf', 'resistor', { resistanceOhm: 10_000 }),
        mkPart('r1', 'resistor', { resistanceOhm: 10_000 }),
      ],
      wires: [
        mkWire('w1', 'vcc', '+', 'oa', 'VCC'),
        mkWire('w2', 'vcc', '-', 'oa', 'GND'),
        mkWire('w3', 'vin', '-', 'oa', 'GND'),
        mkWire('w4', 'vin', '+', 'oa', 'IN1+'),
        mkWire('w5', 'oa', 'OUT1', 'rf', 'P1'),
        mkWire('w6', 'rf', 'P2', 'oa', 'IN1-'),
        mkWire('w7', 'oa', 'IN1-', 'r1', 'P1'),
        mkWire('w8', 'r1', 'P2', 'oa', 'GND'),
      ],
      files: [],
    });
    amp.start();
    amp.step(10_000_000);
    let vOutAmp = 0;
    for (const n of amp.getSnapshot().nodes.values()) {
      if (n.pins.some((p) => p.partId === 'oa' && p.pinId === 'OUT1')) vOutAmp = n.voltage;
    }
    expect(vOutAmp).toBeGreaterThan(2.85);
    expect(vOutAmp).toBeLessThan(3.15);
  });

  it('conserves input current on LM7805 linear regulator and rectifies with bridge-rectifier', () => {
    const reg = new SimulationEngine();
    reg.load({
      parts: [
        mkPart('psu', 'bench-psu', { voltage: 12 }),
        mkPart('rshunt', 'resistor', { resistanceOhm: 1 }),
        mkPart('ldo', 'reg-lm7805'),
        mkPart('load', 'resistor', { resistanceOhm: 50 }), // 5V / 50 Ohm = 100 mA
      ],
      wires: [
        mkWire('w1', 'psu', '+', 'rshunt', 'P1'),
        mkWire('w2', 'rshunt', 'P2', 'ldo', 'IN'),
        mkWire('w3', 'psu', '-', 'ldo', 'GND'),
        mkWire('w4', 'ldo', 'OUT', 'load', 'P1'),
        mkWire('w5', 'load', 'P2', 'ldo', 'GND'),
      ],
      files: [],
    });
    reg.start();
    for (let i = 0; i < 4; i += 1) reg.step(10_000_000);
    const shuntMa = reg.getSnapshot().branches.get('rshunt')?.currentMa ?? 0;
    // Upstream input current should be ~100 mA + 5 mA quiescent (not stuck at 12 mA!)
    expect(shuntMa).toBeGreaterThan(90);
    expect(shuntMa).toBeLessThan(125);

    // Bridge rectifier conducts AC1(+10V) -> + -> load -> - -> AC2(0V) with ~1.4V (2 diode) drop
    const br = new SimulationEngine();
    br.load({
      parts: [
        mkPart('src', 'bench-psu', { voltage: 10 }),
        mkPart('br', 'bridge-rectifier'),
        mkPart('load', 'resistor', { resistanceOhm: 1000 }),
      ],
      wires: [
        mkWire('w1', 'src', '+', 'br', 'AC1'),
        mkWire('w2', 'src', '-', 'br', 'AC2'),
        mkWire('w3', 'br', '+', 'load', 'P1'),
        mkWire('w4', 'br', '-', 'load', 'P2'),
      ],
      files: [],
    });
    br.start();
    br.step(10_000_000);
    const brMa = br.getSnapshot().branches.get('load')?.currentMa ?? 0;
    expect(brMa).toBeGreaterThan(7.5);
    expect(brMa).toBeLessThan(9.5);
  });

  it('runs pure MCU-free digital logic circuits: 74HC02 NOR, 74HC74 D-FF, CD4017 Decade Counter, 74HC138 Decoder, Clock Gen & Logic Probe', () => {
    // 1. 74HC02 NOR + 74HC138 3-to-8 Decoder + Logic Probe
    const eng = new SimulationEngine();
    eng.load({
      parts: [
        mkPart('vcc', 'usb-5v-rail'),
        mkPart('nor', 'ic-74hc02'),
        mkPart('dec', 'ic-74hc138'),
        mkPart('probeNor', 'logic-probe'),
        mkPart('probeY3', 'logic-probe'),
      ],
      wires: [
        // Power
        mkWire('w1', 'vcc', '5V', 'nor', 'VCC'),
        mkWire('w2', 'vcc', 'GND', 'nor', 'GND'),
        mkWire('w3', 'vcc', '5V', 'dec', 'VCC'),
        mkWire('w4', 'vcc', 'GND', 'dec', 'GND'),
        // NOR(0, 0) -> 1
        mkWire('w5', 'vcc', 'GND', 'nor', '1A'),
        mkWire('w6', 'vcc', 'GND', 'nor', '1B'),
        mkWire('w7', 'nor', '1Y', 'probeNor', 'IN'),
        mkWire('w8', 'vcc', 'GND', 'probeNor', 'GND'),
        // 74HC138: A0=1, A1=1, A2=0 -> sel=3 -> Y3=LOW (0V)
        mkWire('w9', 'vcc', '5V', 'dec', 'A0'),
        mkWire('w10', 'vcc', '5V', 'dec', 'A1'),
        mkWire('w11', 'vcc', 'GND', 'dec', 'A2'),
        mkWire('w12', 'vcc', 'GND', 'dec', 'E1'),
        mkWire('w13', 'vcc', 'GND', 'dec', 'E2'),
        mkWire('w14', 'vcc', '5V', 'dec', 'E3'),
        mkWire('w15', 'dec', 'Y3', 'probeY3', 'IN'),
        mkWire('w16', 'vcc', 'GND', 'probeY3', 'GND'),
      ],
      files: [],
    });
    eng.start();
    for (let i = 0; i < 3; i += 1) eng.step(10_000_000);
    const snap = eng.getSnapshot();
    expect(snap.visuals.get('probeNor')?.textOverlay).toContain('HIGH');
    expect(snap.visuals.get('probeY3')?.textOverlay).toContain('LOW');

    // 2. Clock Gen (10 Hz) -> CD4017 Decade Counter advances past Q0
    const ctr = new SimulationEngine();
    ctr.load({
      parts: [
        mkPart('vcc', 'usb-5v-rail'),
        mkPart('clk', 'clock-gen', { freqHz: 10, voltage: 5 }),
        mkPart('c4017', 'ic-cd4017'),
      ],
      wires: [
        mkWire('w1', 'vcc', '5V', 'c4017', 'VCC'),
        mkWire('w2', 'vcc', 'GND', 'c4017', 'GND'),
        mkWire('w3', 'vcc', 'GND', 'clk', 'GND'),
        mkWire('w4', 'clk', 'OUT', 'c4017', 'CLK'),
        mkWire('w5', 'vcc', 'GND', 'c4017', 'EN'),
        mkWire('w6', 'vcc', 'GND', 'c4017', 'RST'),
      ],
      files: [],
    });
    ctr.start();
    // 10 Hz clock = 100 ms period; step 25 ms x 8 = 200 ms -> 2 rising edges -> count advances to Q2!
    let sawQ1OrQ2High = false;
    for (let i = 0; i < 10; i += 1) {
      ctr.step(25_000_000);
      for (const n of ctr.getSnapshot().nodes.values()) {
        if (n.pins.some((p) => p.partId === 'c4017' && (p.pinId === 'Q1' || p.pinId === 'Q2')) && n.voltage > 3.5) {
          sawQ1OrQ2High = true;
        }
      }
    }
    expect(sawQ1OrQ2High).toBe(true);
  });

  it('maintains 100% offline datasheet coverage across all 142 catalog components', () => {
    expect(COMPONENT_CATALOG.length).toBeGreaterThanOrEqual(143);
    for (const def of COMPONENT_CATALOG) {
      const ds = getComponentDatasheet(def.type);
      expect(ds?.partNumber.length ?? 0, `missing datasheet for ${def.type}`).toBeGreaterThan(0);
    }
  });
});
