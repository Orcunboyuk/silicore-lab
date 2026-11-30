import { describe, expect, it } from 'vitest';
import { SimulationEngine } from '../src/sim/SimulationEngine';
import type { PlacedComponent, WireConnection } from '../src/types/simulator';

function runCircuit(parts: PlacedComponent[], wires: WireConnection[], steps = 10, stepNs = 5_000_000) {
  const engine = new SimulationEngine();
  engine.load({ parts, wires, files: [] });
  engine.start();
  for (let i = 0; i < steps; i++) {
    engine.step(stepNs);
  }
  return engine.getSnapshot();
}

function getPinNode(
  snap: ReturnType<SimulationEngine['getSnapshot']>,
  partId: string,
  pinId: string,
) {
  let found: { voltage: number; isFloating: boolean } | undefined;
  snap.nodes.forEach((node) => {
    if (node.pins.some((ep) => ep.partId === partId && ep.pinId === pinId)) {
      found = { voltage: node.voltage, isFloating: node.isFloating };
    }
  });
  return found;
}

describe('Wave 17 — 7-Segment MNA LEDs, PNP/PMOS High-Side Switching & Relay Routing', () => {
  it('models seven-seg-1 A..G, DP segments independently without A-B cross-shorting', () => {
    const parts: PlacedComponent[] = [
      { id: 'psu', type: 'bench-psu', x: 0, y: 0, rotation: 0, attrs: { voltage: 5 } },
      { id: 'rA', type: 'resistor', x: 120, y: 0, rotation: 0, attrs: { resistanceOhm: 220 } },
      { id: 'seg', type: 'seven-seg-1', x: 240, y: 0, rotation: 0, attrs: {} },
    ];
    const wires: WireConnection[] = [
      { id: 'w1', from: { partId: 'psu', pinId: 'V+' }, to: { partId: 'rA', pinId: 'P1' }, color: '#ef4444' },
      { id: 'w2', from: { partId: 'rA', pinId: 'P2' }, to: { partId: 'seg', pinId: 'A' }, color: '#ef4444' },
      { id: 'w3', from: { partId: 'seg', pinId: 'COM' }, to: { partId: 'psu', pinId: 'GND' }, color: '#1e293b' },
    ];

    const snap = runCircuit(parts, wires, 8);
    const nodeA = getPinNode(snap, 'seg', 'A');
    const nodeB = getPinNode(snap, 'seg', 'B');
    expect(nodeA).toBeDefined();
    expect(nodeA!.isFloating).toBe(false);
    expect(nodeA!.voltage).toBeGreaterThan(1.7);
    expect(nodeA!.voltage).toBeLessThan(2.6);
    expect(nodeB).toBeDefined();
    expect(nodeB!.isFloating).toBe(true);
    expect(snap.branches.get('seg')?.currentMa ?? 0).toBeGreaterThan(8);
  });

  it('switches PNP 2N2907 high-side LED driver cleanly between cutoff and saturation', () => {
    const mkCircuit = (baseHigh: boolean) => {
      const parts: PlacedComponent[] = [
        { id: 'psu', type: 'bench-psu', x: 0, y: 0, rotation: 0, attrs: { voltage: 5 } },
        { id: 'vbase', type: 'bench-psu', x: 0, y: 120, rotation: 0, attrs: { voltage: baseHigh ? 5 : 0 } },
        { id: 'rB', type: 'resistor', x: 120, y: 120, rotation: 0, attrs: { resistanceOhm: 1000 } },
        { id: 'rC', type: 'resistor', x: 340, y: 0, rotation: 0, attrs: { resistanceOhm: 220 } },
        { id: 'q1', type: 'pnp-2n2907', x: 240, y: 0, rotation: 0, attrs: {} },
        { id: 'led1', type: 'led', x: 440, y: 0, rotation: 0, attrs: { color: 'red' } },
      ];
      const wires: WireConnection[] = [
        { id: 'w1', from: { partId: 'psu', pinId: 'V+' }, to: { partId: 'q1', pinId: 'E' }, color: '#ef4444' },
        { id: 'w2', from: { partId: 'q1', pinId: 'C' }, to: { partId: 'rC', pinId: 'P1' }, color: '#22c55e' },
        { id: 'w3', from: { partId: 'rC', pinId: 'P2' }, to: { partId: 'led1', pinId: 'A' }, color: '#f59e0b' },
        { id: 'w4', from: { partId: 'led1', pinId: 'K' }, to: { partId: 'psu', pinId: 'GND' }, color: '#1e293b' },
        { id: 'w5', from: { partId: 'vbase', pinId: 'GND' }, to: { partId: 'psu', pinId: 'GND' }, color: '#1e293b' },
        { id: 'w6', from: { partId: 'vbase', pinId: 'V+' }, to: { partId: 'rB', pinId: 'P1' }, color: '#38bdf8' },
        { id: 'w7', from: { partId: 'rB', pinId: 'P2' }, to: { partId: 'q1', pinId: 'B' }, color: '#38bdf8' },
      ];
      return { parts, wires };
    };

    const offCtx = mkCircuit(true); // B = 5V -> Veb = 0V -> cutoff
    const snapOff = runCircuit(offCtx.parts, offCtx.wires);
    expect(snapOff.branches.get('led1')?.currentMa ?? 0).toBeLessThan(0.5);

    const onCtx = mkCircuit(false); // B pulled toward 0V -> Veb > 0.68V -> saturation
    const snapOn = runCircuit(onCtx.parts, onCtx.wires);
    expect(snapOn.branches.get('led1')?.currentMa ?? 0).toBeGreaterThan(6);
  });

  it('switches P-MOSFET IRF9540 high-side LED driver cleanly between Vg=5V (off) and Vg=0V (on)', () => {
    const mkCircuit = (gateVoltage: number) => {
      const parts: PlacedComponent[] = [
        { id: 'psu', type: 'bench-psu', x: 0, y: 0, rotation: 0, attrs: { voltage: 5 } },
        { id: 'vgate', type: 'bench-psu', x: 0, y: 120, rotation: 0, attrs: { voltage: gateVoltage } },
        { id: 'm1', type: 'pmos-irf9540', x: 220, y: 0, rotation: 0, attrs: {} },
        { id: 'rD', type: 'resistor', x: 320, y: 0, rotation: 0, attrs: { resistanceOhm: 220 } },
        { id: 'led2', type: 'led', x: 420, y: 0, rotation: 0, attrs: { color: 'green' } },
      ];
      const wires: WireConnection[] = [
        { id: 'w1', from: { partId: 'psu', pinId: 'V+' }, to: { partId: 'm1', pinId: 'S' }, color: '#ef4444' },
        { id: 'w2', from: { partId: 'm1', pinId: 'D' }, to: { partId: 'rD', pinId: 'P1' }, color: '#22c55e' },
        { id: 'w3', from: { partId: 'rD', pinId: 'P2' }, to: { partId: 'led2', pinId: 'A' }, color: '#f59e0b' },
        { id: 'w4', from: { partId: 'led2', pinId: 'K' }, to: { partId: 'psu', pinId: 'GND' }, color: '#1e293b' },
        { id: 'w5', from: { partId: 'vgate', pinId: 'GND' }, to: { partId: 'psu', pinId: 'GND' }, color: '#1e293b' },
        { id: 'w6', from: { partId: 'vgate', pinId: 'V+' }, to: { partId: 'm1', pinId: 'G' }, color: '#a855f7' },
      ];
      return { parts, wires };
    };

    const off = mkCircuit(5);
    expect(runCircuit(off.parts, off.wires).branches.get('led2')?.currentMa ?? 0).toBeLessThan(0.2);

    const on = mkCircuit(0);
    expect(runCircuit(on.parts, on.wires).branches.get('led2')?.currentMa ?? 0).toBeGreaterThan(6);
  });

  it('routes relay-1ch COM to NC when de-energized (IN=0V) and COM to NO when energized (IN=5V)', () => {
    const mkRelay = (inVoltage: number) => {
      const parts: PlacedComponent[] = [
        { id: 'psu', type: 'bench-psu', x: 0, y: 0, rotation: 0, attrs: { voltage: 5 } },
        { id: 'ctrl', type: 'bench-psu', x: 0, y: 120, rotation: 0, attrs: { voltage: inVoltage } },
        { id: 'rNo', type: 'resistor', x: 320, y: 0, rotation: 0, attrs: { resistanceOhm: 10000 } },
        { id: 'rNc', type: 'resistor', x: 320, y: 60, rotation: 0, attrs: { resistanceOhm: 10000 } },
        { id: 'k1', type: 'relay-1ch', x: 180, y: 0, rotation: 0, attrs: {} },
      ];
      const wires: WireConnection[] = [
        { id: 'w1', from: { partId: 'psu', pinId: 'V+' }, to: { partId: 'k1', pinId: 'VCC' }, color: '#ef4444' },
        { id: 'w2', from: { partId: 'k1', pinId: 'GND' }, to: { partId: 'psu', pinId: 'GND' }, color: '#1e293b' },
        { id: 'w3', from: { partId: 'ctrl', pinId: 'GND' }, to: { partId: 'psu', pinId: 'GND' }, color: '#1e293b' },
        { id: 'w4', from: { partId: 'ctrl', pinId: 'V+' }, to: { partId: 'k1', pinId: 'IN' }, color: '#38bdf8' },
        { id: 'w5', from: { partId: 'psu', pinId: 'V+' }, to: { partId: 'k1', pinId: 'COM' }, color: '#ef4444' },
        { id: 'w6', from: { partId: 'k1', pinId: 'NO' }, to: { partId: 'rNo', pinId: 'P1' }, color: '#22c55e' },
        { id: 'w7', from: { partId: 'rNo', pinId: 'P2' }, to: { partId: 'psu', pinId: 'GND' }, color: '#1e293b' },
        { id: 'w8', from: { partId: 'k1', pinId: 'NC' }, to: { partId: 'rNc', pinId: 'P1' }, color: '#f59e0b' },
        { id: 'w9', from: { partId: 'rNc', pinId: 'P2' }, to: { partId: 'psu', pinId: 'GND' }, color: '#1e293b' },
      ];
      return runCircuit(parts, wires, 6);
    };

    const snapOff = mkRelay(0);
    expect(getPinNode(snapOff, 'k1', 'NC')?.voltage).toBeGreaterThan(4.5);
    expect(getPinNode(snapOff, 'k1', 'NO')?.voltage).toBeLessThan(0.2);

    const snapOn = mkRelay(5);
    expect(getPinNode(snapOn, 'k1', 'NO')?.voltage).toBeGreaterThan(4.5);
    expect(getPinNode(snapOn, 'k1', 'NC')?.voltage).toBeLessThan(0.2);
  });
});
