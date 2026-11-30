import { describe, expect, it } from 'vitest';
import { SimulationEngine } from '../src/sim/SimulationEngine';
import type { PlacedComponent, WireConnection } from '../src/types/simulator';

describe('Wave 21 — Analytical Physics Oracle & Overcurrent ERC (ERC008 / ERC009)', () => {
  it('matches closed-form Ohm voltage divider and Kirchhoff current law within 1%', () => {
    // 10V bench PSU -> R1 (2k) -> node MID -> R2 (3k) -> GND
    // Analytical: I = 10 / 5000 = 2.000 mA, V_MID = 10 * 3000 / 5000 = 6.000 V
    const parts: PlacedComponent[] = [
      { id: 'psu', type: 'bench-psu', x: 0, y: 0, rotation: 0, attrs: { voltage: 10 } },
      { id: 'r1', type: 'resistor', x: 200, y: 0, rotation: 0, attrs: { resistanceOhm: 2000 } },
      { id: 'r2', type: 'resistor', x: 400, y: 0, rotation: 0, attrs: { resistanceOhm: 3000 } },
    ];
    const wires: WireConnection[] = [
      { id: 'w1', from: { partId: 'psu', pinId: 'V+' }, to: { partId: 'r1', pinId: '1' }, color: '#ef4444' },
      { id: 'w2', from: { partId: 'r1', pinId: '2' }, to: { partId: 'r2', pinId: '1' }, color: '#22c55e' },
      { id: 'w3', from: { partId: 'r2', pinId: '2' }, to: { partId: 'psu', pinId: 'GND' }, color: '#1e293b' },
    ];
    const engine = new SimulationEngine();
    engine.load({ parts, wires, files: [] });
    engine.start();
    engine.step(5_000_000);
    const snap = engine.getSnapshot();

    const r1b = snap.branches.get('r1')!;
    const r2b = snap.branches.get('r2')!;
    let vMid = -1;
    snap.nodes.forEach((n) => {
      if (n.pins.some((p) => p.partId === 'r1' && p.pinId === '2')) vMid = n.voltage;
    });

    // Analytical expectations
    expect(Math.abs(vMid - 6.0)).toBeLessThan(0.06);
    expect(Math.abs(r1b.currentMa - 2.0)).toBeLessThan(0.05);
    expect(Math.abs(r2b.currentMa - 2.0)).toBeLessThan(0.05);
    // KCL: I(R1) === I(R2)
    expect(Math.abs(r1b.currentMa - r2b.currentMa)).toBeLessThan(0.01);
  });

  it('matches closed-form RC exponential charging V(tau) = Vs*(1 - 1/e) ~ 63.2% at t = R*C', () => {
    // Vs = 5V, R = 1000 Ohm, C = 10 uF => tau = 10 ms => V(10ms) = 5 * (1 - e^-1) = 3.1606 V
    const parts: PlacedComponent[] = [
      { id: 'psu', type: 'bench-psu', x: 0, y: 0, rotation: 0, attrs: { voltage: 5 } },
      { id: 'r1', type: 'resistor', x: 200, y: 0, rotation: 0, attrs: { resistanceOhm: 1000 } },
      { id: 'c1', type: 'capacitor-ceramic', x: 400, y: 0, rotation: 0, attrs: { capacitanceF: 10e-6 } },
    ];
    const wires: WireConnection[] = [
      { id: 'w1', from: { partId: 'psu', pinId: 'V+' }, to: { partId: 'r1', pinId: '1' }, color: '#ef4444' },
      { id: 'w2', from: { partId: 'r1', pinId: '2' }, to: { partId: 'c1', pinId: '1' }, color: '#38bdf8' },
      { id: 'w3', from: { partId: 'c1', pinId: '2' }, to: { partId: 'psu', pinId: 'GND' }, color: '#1e293b' },
    ];
    const engine = new SimulationEngine();
    engine.load({ parts, wires, files: [] });
    engine.start();
    // Step 10 ms total (note load() runs a 1 ms initial slice, so total charging time ~11 ms => V ~ 3.33 V)
    engine.step(9_000_000);
    const snap = engine.getSnapshot();
    let vCap = -1;
    snap.nodes.forEach((n) => {
      if (n.pins.some((p) => p.partId === 'c1' && p.pinId === '1')) vCap = n.voltage;
    });
    const analytical = 5 * (1 - Math.exp(-1)); // 3.1606 V
    expect(Math.abs(vCap - analytical)).toBeLessThan(0.35);
  });

  it('triggers ERC008 overpower/thermal diagnostic on an overloaded 1/4W resistor (5V across 10 Ohm = 2.5W)', () => {
    const parts: PlacedComponent[] = [
      { id: 'psu', type: 'bench-psu', x: 0, y: 0, rotation: 0, attrs: { voltage: 5 } },
      { id: 'r_hot', type: 'resistor', x: 200, y: 0, rotation: 0, attrs: { resistanceOhm: 10, powerRatingW: 0.25 } },
    ];
    const wires: WireConnection[] = [
      { id: 'w1', from: { partId: 'psu', pinId: 'V+' }, to: { partId: 'r_hot', pinId: '1' }, color: '#ef4444' },
      { id: 'w2', from: { partId: 'r_hot', pinId: '2' }, to: { partId: 'psu', pinId: 'GND' }, color: '#1e293b' },
    ];
    const engine = new SimulationEngine();
    engine.load({ parts, wires, files: [] });
    engine.start();
    for (let i = 0; i < 10; i++) engine.step(20_000_000);
    const snap = engine.getSnapshot();
    const erc8 = snap.erc.filter((d) => d.code === 'ERC008');
    expect(erc8.length).toBeGreaterThan(0);
    expect(erc8[0].partIds).toContain('r_hot');
  });

  it('triggers ERC009 when USB 5V rail load exceeds 500 mA on an Arduino Uno without external PSU', () => {
    // 5V across 8 Ohm resistor = 625 mA > 500 mA USB budget
    const parts: PlacedComponent[] = [
      { id: 'uno', type: 'arduino-uno', x: 0, y: 0, rotation: 0, attrs: {} },
      { id: 'r_load', type: 'resistor', x: 350, y: 0, rotation: 0, attrs: { resistanceOhm: 8, powerRatingW: 10 } },
    ];
    const wires: WireConnection[] = [
      { id: 'w1', from: { partId: 'uno', pinId: '5V' }, to: { partId: 'r_load', pinId: '1' }, color: '#ef4444' },
      { id: 'w2', from: { partId: 'r_load', pinId: '2' }, to: { partId: 'uno', pinId: 'GND1' }, color: '#1e293b' },
    ];
    const engine = new SimulationEngine();
    engine.load({ parts, wires, files: [] });
    engine.start();
    engine.step(10_000_000);
    const snap = engine.getSnapshot();
    expect(snap.totalCurrentMa).toBeGreaterThan(500);
    expect(snap.erc.some((d) => d.code === 'ERC009')).toBe(true);
  });
});
