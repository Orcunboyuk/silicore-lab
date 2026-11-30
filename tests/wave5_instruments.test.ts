import { describe, expect, it } from 'vitest';
import { COMPONENT_CATALOG } from '../src/catalog';
import { PROJECT_TEMPLATES } from '../src/templates';
import { sliceScopeTriggerWindow } from '../src/components/instruments/OscilloscopePanel';
import { computeScopeFft, measureScopeChannel } from '../src/utils/signalMath';
import type { OscilloscopeSample } from '../src/types/simulator';

function makeSquareSamples(count: number, periodSamples: number, vHigh = 5): OscilloscopeSample[] {
  const out: OscilloscopeSample[] = [];
  for (let i = 0; i < count; i++) {
    const v = (i % periodSamples) < periodSamples / 2 ? vHigh : 0;
    out.push({
      timeNs: i * 1_000_000,
      ch: [v, v * 0.5, 0, 0],
    });
  }
  return out;
}

describe('Wave 5 — Command Palette & Instrument Math Verification', () => {
  it('ensures unique IDs and non-empty titles across PROJECT_TEMPLATES and COMPONENT_CATALOG', () => {
    expect(PROJECT_TEMPLATES.length).toBeGreaterThanOrEqual(16);
    expect(COMPONENT_CATALOG.length).toBeGreaterThanOrEqual(80);

    const paletteIds = new Set<string>();
    for (const tpl of PROJECT_TEMPLATES) {
      expect(tpl.id.trim().length).toBeGreaterThan(0);
      expect(tpl.titleTr.trim().length).toBeGreaterThan(0);
      expect(tpl.titleEn.trim().length).toBeGreaterThan(0);
      const id = `tpl:${tpl.id}`;
      expect(paletteIds.has(id)).toBe(false);
      paletteIds.add(id);
    }

    for (const def of COMPONENT_CATALOG) {
      expect(def.type.trim().length).toBeGreaterThan(0);
      expect(def.shortName.trim().length).toBeGreaterThan(0);
      expect(def.name.trim().length).toBeGreaterThan(0);
      const id = `part:${def.type}`;
      expect(paletteIds.has(id)).toBe(false);
      paletteIds.add(id);
    }

    const dhtMatches = COMPONENT_CATALOG.filter((d) =>
      `${d.shortName} ${d.name} ${d.type}`.toLowerCase().includes('dht22'),
    );
    expect(dhtMatches.length).toBeGreaterThan(0);
  });

  it('slices oscilloscope rising and falling trigger windows accurately with zoom', () => {
    // Low for indices 0..199, rising at 200 (0 -> 5V), falling at 250 (5 -> 0V), total 500
    const samples: OscilloscopeSample[] = [];
    for (let i = 0; i < 500; i++) {
      const v = i >= 200 && i < 250 ? 5 : 0;
      samples.push({ timeNs: i * 100_000, ch: [v, 0, 0, 0] });
    }

    const freeSlice = sliceScopeTriggerWindow(samples, 'free', 0, 2.0, 2);
    expect(freeSlice.length).toBe(200);
    expect(freeSlice[0].timeNs).toBe(300 * 100_000);

    const risingSlice = sliceScopeTriggerWindow(samples, 'rising', 0, 2.0, 2);
    // winLen = 200, triggerIdx = 200 -> start = 200 - 40 = 160
    expect(risingSlice.length).toBe(200);
    expect(risingSlice[40].ch[0]).toBe(5);
    expect(risingSlice[39].ch[0]).toBe(0);

    const fallingSlice = sliceScopeTriggerWindow(samples, 'falling', 0, 2.0, 2);
    // triggerIdx = 250 -> start = 250 - 40 = 210
    expect(fallingSlice.length).toBe(200);
    expect(fallingSlice[40].ch[0]).toBe(0);
    expect(fallingSlice[39].ch[0]).toBe(5);
  });

  it('measures square wave frequency, duty cycle, and dominant FFT bin', () => {
    // 256 samples @ 1kHz, period 16 => 16 full cycles => exact 50% duty and 62.5 Hz (exact bin k=16)
    const samples = makeSquareSamples(256, 16, 5);
    const metrics = measureScopeChannel(samples, 0);
    expect(metrics.vpp).toBeCloseTo(5, 2);
    expect(metrics.dutyPct).toBeCloseTo(50, 1);
    expect(metrics.freqHz).toBeCloseTo(62.5, 1);

    const fft = computeScopeFft(samples, 0);
    expect(fft.bins.length).toBe(127);
    expect(fft.dominantFreqHz).toBeCloseTo(62.5, 1);
  });
});
