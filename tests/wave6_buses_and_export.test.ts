import { describe, expect, it } from 'vitest';
import { SimulationEngine } from '../src/sim/SimulationEngine';
import { PROJECT_TEMPLATES } from '../src/templates';
import { formatDeltaMeasurement } from '../src/components/instruments/LogicAnalyzerPanel';
import { measureScopeChannel } from '../src/utils/signalMath';

describe('Wave 6 — Dual-Cursor Math, Industrial Buses & 555 Oscillation', () => {
  it('formats logic analyzer dual-cursor delta-T and frequency cleanly across scales', () => {
    const zero = formatDeltaMeasurement(1_000_000, 1_000_000);
    expect(zero.deltaNs).toBe(0);
    expect(zero.freqLabel).toBe('—');

    const nsScale = formatDeltaMeasurement(100, 600);
    expect(nsScale.deltaNs).toBe(500);
    expect(nsScale.deltaLabel).toBe('500 ns');
    expect(nsScale.freqLabel).toBe('2.00 MHz');

    const usScale = formatDeltaMeasurement(1_000_000, 1_500_000);
    expect(usScale.deltaLabel).toBe('500.0 µs');
    expect(usScale.freqLabel).toBe('2.00 kHz');

    const msScale = formatDeltaMeasurement(0, 20_000_000);
    expect(msScale.deltaLabel).toBe('20.00 ms');
    expect(msScale.freqLabel).toBe('50.0 Hz');
  });

  it('delivers CAN-Bus frames on multi-mcu-canbus with 0 ERC errors', () => {
    const tpl = PROJECT_TEMPLATES.find((t) => t.id === 'multi-mcu-canbus')!;
    const engine = new SimulationEngine();
    const diags = engine.load({ parts: tpl.parts, wires: tpl.wires, files: tpl.files });
    expect(diags.filter((d) => d.severity === 'error')).toEqual([]);

    engine.start();
    for (let i = 0; i < 8; i++) engine.step(50_000_000);
    const snap = engine.getSnapshot();
    expect(snap.erc.filter((e) => e.severity === 'error')).toEqual([]);
    const canFrames = snap.protocolFrames.filter((f) => f.protocol === 'CAN');
    expect(canFrames.length).toBeGreaterThan(0);
  });

  it('delivers RS-485 Modbus frames on multi-mcu-rs485-modbus with 0 ERC errors', () => {
    const tpl = PROJECT_TEMPLATES.find((t) => t.id === 'multi-mcu-rs485-modbus')!;
    const engine = new SimulationEngine();
    const diags = engine.load({ parts: tpl.parts, wires: tpl.wires, files: tpl.files });
    expect(diags.filter((d) => d.severity === 'error')).toEqual([]);

    engine.start();
    for (let i = 0; i < 8; i++) engine.step(50_000_000);
    const snap = engine.getSnapshot();
    expect(snap.erc.filter((e) => e.severity === 'error')).toEqual([]);
    const rsFrames = snap.protocolFrames.filter((f) => f.protocol === 'RS485');
    expect(rsFrames.length).toBeGreaterThan(0);
  });

  it('produces >1Vpp periodic oscillation on analog-555-astable with 0 ERC errors', () => {
    const tpl = PROJECT_TEMPLATES.find((t) => t.id === 'analog-555-astable')!;
    const engine = new SimulationEngine();
    engine.load({ parts: tpl.parts, wires: tpl.wires, files: tpl.files });
    engine.setProbes([], [
      { partId: 'ic', pinId: 'OUT' },
      { partId: 'ic', pinId: 'THR' },
    ]);

    engine.start();
    for (let i = 0; i < 40; i++) engine.step(40_000_000); // 1.6s total (> 1 period of 0.68 Hz)
    const snap = engine.getSnapshot();
    expect(snap.erc.filter((e) => e.severity === 'error')).toEqual([]);

    const outMetrics = measureScopeChannel(snap.scopeSamples, 0);
    const thrMetrics = measureScopeChannel(snap.scopeSamples, 1);
    expect(outMetrics.vpp).toBeGreaterThan(1.0);
    expect(thrMetrics.vpp).toBeGreaterThan(0.5);
  });
});
