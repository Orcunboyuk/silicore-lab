import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { CATALOG_MAP, COMPONENT_CATALOG } from '../src/catalog';
import { SimulationEngine } from '../src/sim/SimulationEngine';
import type { PlacedComponent, ProjectFile, WireConnection } from '../src/types/simulator';

const WAVE11_SVG_COMPONENTS = [
  'dc-motor-l298n',
  'led-rgb',
  'led-bargraph',
  'max7219-matrix',
  'sim800l',
  'dip-switch-4',
  'ntc-thermistor',
  'acs712-current',
  'sound-ky037',
  'rain-sensor',
  'ttp223-touch',
  'pca9685',
  'usb-5v-rail',
] as const;

describe('Wave 11 — Extended Hardware SVGs, MicroPython ADC/PWM & MEB Zero-CDN', () => {
  it('defines valid dimensions and in-bounds pin coordinates across ALL catalog items and Wave 11 SVGs', () => {
    for (const type of WAVE11_SVG_COMPONENTS) {
      expect(CATALOG_MAP[type], `Missing Wave 11 catalog item ${type}`).toBeDefined();
    }
    for (const def of COMPONENT_CATALOG) {
      expect(def.width, `${def.type} width`).toBeGreaterThanOrEqual(20);
      expect(def.height, `${def.type} height`).toBeGreaterThanOrEqual(20);
      for (const pin of def.pins) {
        expect(pin.x, `${def.type}:${pin.id}.x`).toBeGreaterThanOrEqual(0);
        expect(pin.x, `${def.type}:${pin.id}.x <= width(${def.width})`).toBeLessThanOrEqual(def.width);
        expect(pin.y, `${def.type}:${pin.id}.y`).toBeGreaterThanOrEqual(0);
        expect(pin.y, `${def.type}:${pin.id}.y <= height(${def.height})`).toBeLessThanOrEqual(def.height);
      }
    }
  });

  it('runs MicroPython ADC(Pin(26)), PWM(Pin(15)), and time.ticks_ms() on RPi Pico with wired pot', () => {
    const parts: PlacedComponent[] = [
      { id: 'pico', type: 'rpi-pico', x: 0, y: 0, rotation: 0, attrs: {} },
      { id: 'pot', type: 'potentiometer', x: 380, y: 80, rotation: 0, attrs: { position: 75 } },
    ];
    const wires: WireConnection[] = [
      { id: 'w1', from: { partId: 'pico', pinId: '3V3' }, to: { partId: 'pot', pinId: 'VCC' }, color: '#ef4444' },
      { id: 'w2', from: { partId: 'pico', pinId: 'GND1' }, to: { partId: 'pot', pinId: 'GND' }, color: '#1e293b' },
      { id: 'w3', from: { partId: 'pico', pinId: 'GP26' }, to: { partId: 'pot', pinId: 'OUT' }, color: '#38bdf8' },
    ];
    const files: ProjectFile[] = [
      {
        name: 'main.py',
        language: 'micropython',
        content: `
from machine import Pin, ADC, PWM
import time

adc = ADC(Pin(26))
pwm = PWM(Pin(15))
pwm.freq(1000)
pwm.duty_u16(32768)

for _ in range(3):
    raw = adc.read_u16()
    ms = time.ticks_ms()
    print("ADC=", raw, "MS=", ms)
    time.sleep_ms(30)
`,
      },
    ];

    const engine = new SimulationEngine();
    const diags = engine.load({ parts, wires, files });
    expect(diags.filter((d) => d.severity === 'error')).toEqual([]);

    engine.start();
    for (let i = 0; i < 6; i++) engine.step(35_000_000);
    const snap = engine.getSnapshot();
    expect(snap.erc.filter((e) => e.severity === 'error')).toEqual([]);

    const tel = snap.mcuTelemetry.get('pico');
    expect(tel).toBeDefined();
    expect(tel!.pinStates['GP15']?.pwmFreqHz).toBe(1000);
    expect(tel!.pinStates['GP15']?.pwmDuty).toBeCloseTo(0.5, 1);

    const out = snap.serialLines.map((l) => l.text).join('');
    expect(out).toMatch(/ADC=\s*[1-9]\d+/);
    expect(out).toMatch(/MS=\s*\d+/);
  });

  it('guarantees zero external CDN or http/https links in index.html and workbench.css', () => {
    const indexHtml = fs.readFileSync(path.resolve(process.cwd(), 'index.html'), 'utf8');
    const css = fs.readFileSync(path.resolve(process.cwd(), 'src/styles/workbench.css'), 'utf8');
    expect(indexHtml).not.toMatch(/https?:\/\//i);
    expect(css).not.toMatch(/https?:\/\//i);
  });
});
