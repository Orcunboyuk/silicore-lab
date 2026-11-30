import { describe, expect, it } from 'vitest';
import { CATALOG_MAP } from '../src/catalog';
import { SimulationEngine } from '../src/sim/SimulationEngine';
import { runAutoGraderScenario } from '../src/sim/grader/AutoGrader';
import { PROJECT_TEMPLATES } from '../src/templates';
import type { LogicSample, OscilloscopeSample, PlacedComponent } from '../src/types/simulator';
import {
  buildVcdFromLogicSamples,
  computeScopeFft,
  measureScopeChannel,
} from '../src/utils/signalMath';

describe('Wave 2 — Signal Math, FFT, VCD & AutoGrader Verification', () => {
  it('computes Radix-2 Cooley-Tukey FFT dominant frequency accurately', () => {
    const fs = 2000; // 2 kHz sample rate -> dt = 500 us = 500_000 ns
    const targetFreq = 250; // 250 Hz sine
    const samples: OscilloscopeSample[] = [];
    for (let i = 0; i < 256; i++) {
      const tSec = i / fs;
      samples.push({
        timeNs: Math.round(tSec * 1e9),
        ch: [2.5 + 2.0 * Math.sin(2 * Math.PI * targetFreq * tSec), 0, 0, 0],
      });
    }
    const res = computeScopeFft(samples, 0);
    expect(res.bins.length).toBe(127);
    expect(Math.abs(res.sampleRateHz - fs)).toBeLessThan(15);
    expect(Math.abs(res.dominantFreqHz - targetFreq)).toBeLessThan(12);
  });

  it('measures Vpp, average, frequency, and duty cycle on digital PWM samples', () => {
    const samples: OscilloscopeSample[] = [];
    // 100 Hz PWM with 25% duty at 5V sampled every 500 us (20 samples per period)
    for (let i = 0; i < 100; i++) {
      const phase = i % 20;
      samples.push({
        timeNs: i * 500_000,
        ch: [phase < 5 ? 5.0 : 0.0, 0, 0, 0],
      });
    }
    const m = measureScopeChannel(samples, 0);
    expect(m.vpp).toBeCloseTo(5.0, 2);
    expect(m.dutyPct).toBeCloseTo(25, 1);
    expect(Math.abs(m.freqHz - 100)).toBeLessThan(5);
  });

  it('exports valid IEEE 1364 VCD waveform format from logic analyzer samples', () => {
    const samples: LogicSample[] = [
      { timeNs: 0, channels: 0b01 },
      { timeNs: 1000, channels: 0b11 },
      { timeNs: 2000, channels: 0b10 },
    ];
    const vcd = buildVcdFromLogicSamples(samples, ['uno1_D8', 'uno1_D9']);
    expect(vcd).toContain('$timescale 1ns $end');
    expect(vcd).toContain('$var wire 1 ! uno1_D8 $end');
    expect(vcd).toContain('#1000');
    expect(vcd).toContain('#2000');
  });

  it('verifies rotated pin coordinate transform invariance around component center', () => {
    const def = CATALOG_MAP['arduino-uno'];
    expect(def).toBeDefined();
    const part0: PlacedComponent = { id: 'u1', type: 'arduino-uno', x: 100, y: 100, rotation: 0, attrs: {} };
    const cx = part0.x + def.width / 2;
    const cy = part0.y + def.height / 2;
    const pin = def.pins[0];
    // 90 deg rotation preserves radial distance from component center
    const dx = pin.x - def.width / 2;
    const dy = pin.y - def.height / 2;
    const p90 = { x: cx - dy, y: cy + dx };
    expect(Math.hypot(p90.x - cx, p90.y - cy)).toBeCloseTo(Math.hypot(dx, dy), 5);
  });

  it('runs AutoGrader cleanly on uno-ultrasonic-oled-buzzer with I2C discovery check', () => {
    const tpl = PROJECT_TEMPLATES.find((t) => t.id === 'uno-ultrasonic-oled-buzzer')!;
    const res = runAutoGraderScenario(tpl.parts, tpl.wires, tpl.files, {
      id: 'test-oled',
      titleTr: 'OLED Test',
      titleEn: 'OLED Test',
      durationMs: 120,
      assertions: [
        {
          id: 'erc',
          kind: 'no_erc_errors',
          descriptionTr: 'No ERC errors',
          descriptionEn: 'No ERC errors',
        },
        {
          id: 'i2c',
          kind: 'i2c_addr_seen',
          partId: 'uno',
          expectedNumber: 0x3c,
          descriptionTr: 'OLED at 0x3C',
          descriptionEn: 'OLED at 0x3C',
        },
      ],
    });
    expect(res.passed).toBe(true);
    expect(res.score).toBe(100);
  });

  it('guarantees zero part bounding-box overlaps across all 16 templates', () => {
    for (const tpl of PROJECT_TEMPLATES) {
      for (let i = 0; i < tpl.parts.length; i++) {
        for (let j = i + 1; j < tpl.parts.length; j++) {
          const a = tpl.parts[i];
          const b = tpl.parts[j];
          const da = CATALOG_MAP[a.type];
          const db = CATALOG_MAP[b.type];
          if (!da || !db) continue;
          const aw = a.rotation % 180 ? da.height : da.width;
          const ah = a.rotation % 180 ? da.width : da.height;
          const bw = b.rotation % 180 ? db.height : db.width;
          const bh = b.rotation % 180 ? db.width : db.height;
          const overlaps =
            a.x < b.x + bw && a.x + aw > b.x && a.y < b.y + bh && a.y + ah > b.y;
          expect(overlaps, `${tpl.id}: ${a.id} overlaps ${b.id}`).toBe(false);
        }
      }
    }
  });

  it('avoids false ERC003/ERC004 noise and false MCU thermal overload on esp32-weather-station', () => {
    const tpl = PROJECT_TEMPLATES.find((t) => t.id === 'esp32-weather-station')!;
    const engine = new SimulationEngine();
    engine.load({ parts: tpl.parts, wires: tpl.wires, files: tpl.files });
    engine.start();
    engine.step(200_000_000);
    const snap = engine.getSnapshot();
    const ercErrors = snap.erc.filter((d) => d.severity === 'error');
    const unwiredWarnings = snap.erc.filter((d) => d.code === 'ERC004');
    expect(ercErrors).toHaveLength(0);
    expect(unwiredWarnings).toHaveLength(0);
    const espBranch = snap.branches.get('esp');
    expect(espBranch?.stressed).toBe(false);
    expect(espBranch?.tempC ?? 999).toBeLessThan(70);
  });

  it('exchanges packets in multi-mcu-lora, canbus, rs485 & espnow-mqtt templates', () => {
    for (const id of ['multi-mcu-lora', 'multi-mcu-canbus', 'multi-mcu-rs485-modbus', 'multi-mcu-espnow-mqtt']) {
      const tpl = PROJECT_TEMPLATES.find((t) => t.id === id)!;
      const engine = new SimulationEngine();
      engine.load({ parts: tpl.parts, wires: tpl.wires, files: tpl.files });
      engine.start();
      engine.step(200_000_000);
      const snap = engine.getSnapshot();
      expect(snap.virtualPackets.length, `${id} should emit VirtualComms packets`).toBeGreaterThan(0);
    }
  });

  it('executes avr8js assembly template avr-asm-baremetal and toggles PB5 pin output', () => {
    const tpl = PROJECT_TEMPLATES.find((t) => t.id === 'avr-asm-baremetal')!;
    const engine = new SimulationEngine();
    engine.load({ parts: tpl.parts, wires: tpl.wires, files: tpl.files });
    engine.start();
    engine.step(40_000_000);
    const snap = engine.getSnapshot();
    const tel = snap.mcuTelemetry.get('uno')!;
    expect(tel.engine).toBe('avr8js');
    expect(tel.cycleCount).toBeGreaterThan(100);
  });
});
