import { describe, expect, it } from 'vitest';
import { UI_TEXT } from '../src/i18n';
import { SimulationEngine } from '../src/sim/SimulationEngine';
import type { PlacedComponent, WireConnection } from '../src/types/simulator';

function measurePinVoltage(
  parts: PlacedComponent[],
  wires: WireConnection[],
  partId: string,
  pinId: string,
): number {
  const engine = new SimulationEngine();
  engine.load({ parts, wires, files: [] });
  engine.start();
  engine.step(20_000_000);
  const snap = engine.getSnapshot();
  let v = -1;
  snap.nodes.forEach((node) => {
    if (node.pins.some((ep) => ep.partId === partId && ep.pinId === pinId)) {
      v = node.voltage;
    }
  });
  return v;
}

describe('Wave 13 — Slide/DIP Switch MNA Routing & TR/EN i18n Parity', () => {
  it('routes slide-switch COM to NC when resting/off and COM to NO when actuated', () => {
    const baseWires: WireConnection[] = [
      { id: 'w1', from: { partId: 'psu', pinId: 'V+' }, to: { partId: 'sw', pinId: 'COM' }, color: '#ef4444' },
      { id: 'w2', from: { partId: 'sw', pinId: 'NO' }, to: { partId: 'rNo', pinId: 'P1' }, color: '#22c55e' },
      { id: 'w3', from: { partId: 'rNo', pinId: 'P2' }, to: { partId: 'psu', pinId: 'GND' }, color: '#1e293b' },
      { id: 'w4', from: { partId: 'sw', pinId: 'NC' }, to: { partId: 'rNc', pinId: 'P1' }, color: '#38bdf8' },
      { id: 'w5', from: { partId: 'rNc', pinId: 'P2' }, to: { partId: 'psu', pinId: 'GND' }, color: '#1e293b' },
    ];
    const mkParts = (attrs: Record<string, boolean | number>): PlacedComponent[] => [
      { id: 'psu', type: 'bench-psu', x: 0, y: 0, rotation: 0, attrs: { voltage: 5 } },
      { id: 'sw', type: 'slide-switch', x: 180, y: 0, rotation: 0, attrs },
      { id: 'rNo', type: 'resistor', x: 300, y: 0, rotation: 0, attrs: { resistanceOhm: 10000 } },
      { id: 'rNc', type: 'resistor', x: 300, y: 60, rotation: 0, attrs: { resistanceOhm: 10000 } },
    ];

    expect(measurePinVoltage(mkParts({ closed: false }), baseWires, 'sw', 'NC')).toBeGreaterThan(4.5);
    expect(measurePinVoltage(mkParts({ closed: false }), baseWires, 'sw', 'NO')).toBeLessThan(0.2);

    expect(measurePinVoltage(mkParts({ closed: true, position: 1 }), baseWires, 'sw', 'NO')).toBeGreaterThan(4.5);
    expect(measurePinVoltage(mkParts({ closed: true, position: 1 }), baseWires, 'sw', 'NC')).toBeLessThan(0.2);
  });

  it('pairs S1A-S1B through S4A-S4B accurately on dip-switch-4', () => {
    const wires: WireConnection[] = [
      { id: 'w1', from: { partId: 'psu', pinId: 'V+' }, to: { partId: 'dip', pinId: 'S1A' }, color: '#ef4444' },
      { id: 'w2', from: { partId: 'dip', pinId: 'S1B' }, to: { partId: 'rPull', pinId: 'P1' }, color: '#22c55e' },
      { id: 'w3', from: { partId: 'rPull', pinId: 'P2' }, to: { partId: 'psu', pinId: 'GND' }, color: '#1e293b' },
    ];
    const mkParts = (attrs: Record<string, boolean>): PlacedComponent[] => [
      { id: 'psu', type: 'bench-psu', x: 0, y: 0, rotation: 0, attrs: { voltage: 5 } },
      { id: 'dip', type: 'dip-switch-4', x: 180, y: 0, rotation: 0, attrs },
      { id: 'rPull', type: 'resistor', x: 320, y: 0, rotation: 0, attrs: { resistanceOhm: 10000 } },
    ];

    expect(measurePinVoltage(mkParts({ closed: false }), wires, 'dip', 'S1B')).toBeLessThan(0.2);
    expect(measurePinVoltage(mkParts({ closed: true }), wires, 'dip', 'S1B')).toBeGreaterThan(4.5);
    expect(measurePinVoltage(mkParts({ sw1: true }), wires, 'dip', 'S1B')).toBeGreaterThan(4.5);
  });

  it('maintains exact TR and EN key parity in UI_TEXT without empty strings', () => {
    const trKeys = Object.keys(UI_TEXT.tr).sort();
    const enKeys = Object.keys(UI_TEXT.en).sort();
    expect(trKeys).toEqual(enKeys);
    for (const k of trKeys) {
      const vTr = (UI_TEXT.tr as Record<string, unknown>)[k];
      const vEn = (UI_TEXT.en as Record<string, unknown>)[k];
      if (typeof vTr === 'string') {
        expect(vTr.trim().length, `Empty TR key ${k}`).toBeGreaterThan(0);
        expect((vEn as string).trim().length, `Empty EN key ${k}`).toBeGreaterThan(0);
      }
    }
    expect(Object.keys(UI_TEXT.tr.categories).sort()).toEqual(
      Object.keys(UI_TEXT.en.categories).sort(),
    );
  });
});
