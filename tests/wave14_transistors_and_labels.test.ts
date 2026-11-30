import { describe, expect, it } from 'vitest';
import { CATALOG_MAP } from '../src/catalog';
import { renderExtendedHardwareSvg } from '../src/components/canvas/ExtendedSensorSvgAssets';
import { SimulationEngine } from '../src/sim/SimulationEngine';
import type { PlacedComponent, WireConnection } from '../src/types/simulator';

function runCircuitSteps(
  parts: PlacedComponent[],
  wires: WireConnection[],
  steps = 10,
  stepNs = 10_000_000,
) {
  const engine = new SimulationEngine();
  engine.load({ parts, wires, files: [] });
  engine.start();
  for (let i = 0; i < steps; i++) {
    engine.step(stepNs);
  }
  return engine.getSnapshot();
}

describe('Wave 14 — Transistor/MOSFET Switching, RC Transient & Extended Hardware SVGs', () => {
  it('switches NPN 2N2222 low-side LED driver cleanly between cutoff and saturation without floating nodes', () => {
    const mkCircuit = (baseHigh: boolean) => {
      const parts: PlacedComponent[] = [
        { id: 'psu', type: 'bench-psu', x: 0, y: 0, rotation: 0, attrs: { voltage: 5 } },
        { id: 'vbase', type: 'bench-psu', x: 0, y: 120, rotation: 0, attrs: { voltage: baseHigh ? 5 : 0 } },
        { id: 'rB', type: 'resistor', x: 120, y: 120, rotation: 0, attrs: { resistanceOhm: 1000 } },
        { id: 'rC', type: 'resistor', x: 160, y: 0, rotation: 0, attrs: { resistanceOhm: 220 } },
        { id: 'led1', type: 'led', x: 260, y: 0, rotation: 0, attrs: { color: 'red' } },
        { id: 'q1', type: 'npn-2n2222', x: 260, y: 100, rotation: 0, attrs: {} },
      ];
      const wires: WireConnection[] = [
        { id: 'w1', from: { partId: 'psu', pinId: 'V+' }, to: { partId: 'led1', pinId: 'A' }, color: '#ef4444' },
        { id: 'w2', from: { partId: 'led1', pinId: 'K' }, to: { partId: 'rC', pinId: 'P1' }, color: '#f59e0b' },
        { id: 'w3', from: { partId: 'rC', pinId: 'P2' }, to: { partId: 'q1', pinId: 'C' }, color: '#22c55e' },
        { id: 'w4', from: { partId: 'q1', pinId: 'E' }, to: { partId: 'psu', pinId: 'GND' }, color: '#1e293b' },
        { id: 'w5', from: { partId: 'vbase', pinId: 'GND' }, to: { partId: 'psu', pinId: 'GND' }, color: '#1e293b' },
        { id: 'w6', from: { partId: 'vbase', pinId: 'V+' }, to: { partId: 'rB', pinId: 'P1' }, color: '#38bdf8' },
        { id: 'w7', from: { partId: 'rB', pinId: 'P2' }, to: { partId: 'q1', pinId: 'B' }, color: '#38bdf8' },
      ];
      return { parts, wires };
    };

    const offCtx = mkCircuit(false);
    const snapOff = runCircuitSteps(offCtx.parts, offCtx.wires, 10, 5_000_000);
    const ledOffMa = snapOff.branches.get('led1')?.currentMa ?? 0;
    expect(ledOffMa).toBeLessThan(0.5);

    const onCtx = mkCircuit(true);
    const snapOn = runCircuitSteps(onCtx.parts, onCtx.wires, 10, 5_000_000);
    const ledOnMa = snapOn.branches.get('led1')?.currentMa ?? 0;
    expect(ledOnMa).toBeGreaterThan(8);
    snapOn.nodes.forEach((node) => {
      if (node.pins.some((ep) => ep.partId === 'q1' && ep.pinId === 'C')) {
        expect(node.isFloating).toBe(false);
        expect(node.voltage).toBeLessThan(0.5);
      }
    });
  });

  it('switches N-MOSFET IRF540N cleanly between cutoff and triode conduction', () => {
    const mkCircuit = (gateVoltage: number) => {
      const parts: PlacedComponent[] = [
        { id: 'psu', type: 'bench-psu', x: 0, y: 0, rotation: 0, attrs: { voltage: 5 } },
        { id: 'vgate', type: 'bench-psu', x: 0, y: 120, rotation: 0, attrs: { voltage: gateVoltage } },
        { id: 'rD', type: 'resistor', x: 160, y: 0, rotation: 0, attrs: { resistanceOhm: 220 } },
        { id: 'led2', type: 'led', x: 260, y: 0, rotation: 0, attrs: { color: 'green' } },
        { id: 'm1', type: 'nmos-irf540n', x: 260, y: 100, rotation: 0, attrs: {} },
      ];
      const wires: WireConnection[] = [
        { id: 'w1', from: { partId: 'psu', pinId: 'V+' }, to: { partId: 'led2', pinId: 'A' }, color: '#ef4444' },
        { id: 'w2', from: { partId: 'led2', pinId: 'K' }, to: { partId: 'rD', pinId: 'P1' }, color: '#f59e0b' },
        { id: 'w3', from: { partId: 'rD', pinId: 'P2' }, to: { partId: 'm1', pinId: 'D' }, color: '#22c55e' },
        { id: 'w4', from: { partId: 'm1', pinId: 'S' }, to: { partId: 'psu', pinId: 'GND' }, color: '#1e293b' },
        { id: 'w5', from: { partId: 'vgate', pinId: 'GND' }, to: { partId: 'psu', pinId: 'GND' }, color: '#1e293b' },
        { id: 'w6', from: { partId: 'vgate', pinId: 'V+' }, to: { partId: 'm1', pinId: 'G' }, color: '#a855f7' },
      ];
      return { parts, wires };
    };

    const off = mkCircuit(0);
    const snapOff = runCircuitSteps(off.parts, off.wires, 10, 5_000_000);
    expect(snapOff.branches.get('led2')?.currentMa ?? 0).toBeLessThan(0.2);

    const on = mkCircuit(5);
    const snapOn = runCircuitSteps(on.parts, on.wires, 10, 5_000_000);
    expect(snapOn.branches.get('led2')?.currentMa ?? 0).toBeGreaterThan(8);
    snapOn.nodes.forEach((node) => {
      if (node.pins.some((ep) => ep.partId === 'm1' && ep.pinId === 'D')) {
        expect(node.isFloating).toBe(false);
        expect(node.voltage).toBeLessThan(0.5);
      }
    });
  });

  it('produces monotonic RC exponential charging curve across 30x10ms steps (1kOhm + 100uF)', () => {
    const parts: PlacedComponent[] = [
      { id: 'psu', type: 'bench-psu', x: 0, y: 0, rotation: 0, attrs: { voltage: 5 } },
      { id: 'r1', type: 'resistor', x: 120, y: 0, rotation: 0, attrs: { resistanceOhm: 1000 } },
      { id: 'c1', type: 'capacitor-electrolytic', x: 240, y: 0, rotation: 0, attrs: { capacitanceF: 100e-6 } },
    ];
    const wires: WireConnection[] = [
      { id: 'w1', from: { partId: 'psu', pinId: 'V+' }, to: { partId: 'r1', pinId: 'P1' }, color: '#ef4444' },
      { id: 'w2', from: { partId: 'r1', pinId: 'P2' }, to: { partId: 'c1', pinId: 'P1' }, color: '#38bdf8' },
      { id: 'w3', from: { partId: 'c1', pinId: 'P2' }, to: { partId: 'psu', pinId: 'GND' }, color: '#1e293b' },
    ];
    const engine = new SimulationEngine();
    engine.load({ parts, wires, files: [] });
    engine.start();

    const samples: number[] = [];
    for (let i = 0; i < 30; i++) {
      engine.step(10_000_000);
      const snap = engine.getSnapshot();
      let capV = 0;
      snap.nodes.forEach((node) => {
        if (node.pins.some((ep) => ep.partId === 'c1' && ep.pinId === 'P1')) {
          capV = node.voltage;
        }
      });
      samples.push(capV);
    }

    for (let i = 1; i < samples.length; i++) {
      expect(samples[i]).toBeGreaterThanOrEqual(samples[i - 1] - 1e-4);
    }
    expect(samples[0]).toBeLessThan(1.0);
    expect(samples[9]).toBeGreaterThan(2.5);
    expect(samples[9]).toBeLessThan(3.8);
    expect(samples[29]).toBeGreaterThan(4.5);
  });

  it('renders hardware-authentic extended SVGs for all 12 Wave 14 breakout modules', () => {
    const wave14Types = [
      'vl53l0x',
      'bh1750',
      'tcs34725',
      'apds9960',
      'hmc5883l',
      'max30102',
      'hall-a3144',
      'sw420-vibration',
      'at24c256-eeprom',
      'ads1115',
      'mcp4725',
      'level-shifter-4ch',
    ];
    for (const type of wave14Types) {
      const def = CATALOG_MAP[type];
      expect(def, `Missing catalog def for ${type}`).toBeTruthy();
      const el = renderExtendedHardwareSvg(
        { id: `p-${type}`, type, x: 0, y: 0, rotation: 0, attrs: {} },
        def,
        def.width,
        def.height,
      );
      expect(el, `Expected extended SVG for ${type}`).not.toBeNull();
    }
  });
});
