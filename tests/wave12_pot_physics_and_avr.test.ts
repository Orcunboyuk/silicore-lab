import { describe, expect, it } from 'vitest';
import { analogReading } from '../src/sim/peripherals/SensorDevices';
import { SimulationEngine } from '../src/sim/SimulationEngine';
import { PROJECT_TEMPLATES } from '../src/templates';
import type { PlacedComponent, WireConnection } from '../src/types/simulator';

function measurePotWiperV(attrs: Record<string, number>): number {
  const parts: PlacedComponent[] = [
    { id: 'psu', type: 'bench-psu', x: 0, y: 0, rotation: 0, attrs: { voltage: 5 } },
    { id: 'pot', type: 'potentiometer', x: 200, y: 0, rotation: 0, attrs },
  ];
  const wires: WireConnection[] = [
    { id: 'w1', from: { partId: 'psu', pinId: 'V+' }, to: { partId: 'pot', pinId: 'VCC' }, color: '#ef4444' },
    { id: 'w2', from: { partId: 'psu', pinId: 'GND' }, to: { partId: 'pot', pinId: 'GND' }, color: '#1e293b' },
  ];
  const engine = new SimulationEngine();
  engine.load({ parts, wires, files: [] });
  engine.start();
  engine.step(20_000_000);
  const snap = engine.getSnapshot();
  let wiperV = -1;
  snap.nodes.forEach((node) => {
    if (node.pins.some((ep) => ep.partId === 'pot' && ep.pinId === 'OUT')) {
      wiperV = node.voltage;
    }
  });
  return wiperV;
}

describe('Wave 12 — Potentiometer MNA Voltage Divider & AVR ASM Execution', () => {
  it('solves linear potentiometer wiper voltage across 0..100% and 0..1 inputs', () => {
    expect(measurePotWiperV({ position: 0 })).toBeCloseTo(0.0, 1);
    expect(measurePotWiperV({ position: 25 })).toBeCloseTo(1.25, 1);
    expect(measurePotWiperV({ position: 50 })).toBeCloseTo(2.5, 1);
    expect(measurePotWiperV({ position: 75 })).toBeCloseTo(3.75, 1);
    expect(measurePotWiperV({ position: 100 })).toBeCloseTo(5.0, 1);
    expect(measurePotWiperV({ position: 0.25 })).toBeCloseTo(1.25, 1);

    const reading = analogReading('potentiometer', { position: 25 }, 25, 5);
    expect(reading).not.toBeNull();
    expect(reading!.voltage).toBeCloseTo(1.25, 2);
  });

  it('executes avr-asm-baremetal template on real avr8js with 0 ERC errors and advancing cycles', () => {
    const tpl = PROJECT_TEMPLATES.find((t) => t.id === 'avr-asm-baremetal')!;
    const engine = new SimulationEngine();
    const diags = engine.load({ parts: tpl.parts, wires: tpl.wires, files: tpl.files });
    expect(diags.filter((d) => d.severity === 'error')).toEqual([]);

    engine.start();
    engine.step(100_000_000);
    const snap = engine.getSnapshot();
    expect(snap.erc.filter((e) => e.severity === 'error')).toEqual([]);
    const unoTel = snap.mcuTelemetry.get('uno');
    expect(unoTel).toBeDefined();
    expect(unoTel!.cycleCount).toBeGreaterThan(0);
  });
});
