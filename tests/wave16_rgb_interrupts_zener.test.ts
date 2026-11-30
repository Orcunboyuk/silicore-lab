import { describe, expect, it } from 'vitest';
import { SimulationEngine } from '../src/sim/SimulationEngine';
import type { PlacedComponent, ProjectFile, WireConnection } from '../src/types/simulator';

describe('Wave 16 — RGB LED Channels, Bargraph Live Visuals, attachInterrupt & Zener Clamp', () => {
  it('computes independent R/G/B channel brightness visuals on led-rgb', () => {
    const parts: PlacedComponent[] = [
      { id: 'psu', type: 'bench-psu', x: 0, y: 0, rotation: 0, attrs: { voltage: 5 } },
      { id: 'rg', type: 'resistor', x: 120, y: 0, rotation: 0, attrs: { resistanceOhm: 220 } },
      { id: 'rb', type: 'resistor', x: 120, y: 40, rotation: 0, attrs: { resistanceOhm: 220 } },
      { id: 'rgb1', type: 'led-rgb', x: 240, y: 0, rotation: 0, attrs: {} },
    ];
    const wires: WireConnection[] = [
      { id: 'w1', from: { partId: 'psu', pinId: 'V+' }, to: { partId: 'rg', pinId: 'P1' }, color: '#22c55e' },
      { id: 'w2', from: { partId: 'rg', pinId: 'P2' }, to: { partId: 'rgb1', pinId: 'G' }, color: '#22c55e' },
      { id: 'w3', from: { partId: 'psu', pinId: 'V+' }, to: { partId: 'rb', pinId: 'P1' }, color: '#3b82f6' },
      { id: 'w4', from: { partId: 'rb', pinId: 'P2' }, to: { partId: 'rgb1', pinId: 'B' }, color: '#3b82f6' },
      { id: 'w5', from: { partId: 'rgb1', pinId: 'COM' }, to: { partId: 'psu', pinId: 'GND' }, color: '#1e293b' },
    ];

    const engine = new SimulationEngine();
    engine.load({ parts, wires, files: [] });
    engine.start();
    engine.step(20_000_000);
    const vis = engine.getSnapshot().visuals.get('rgb1');
    expect(vis?.leds).toHaveLength(3);
    expect(vis!.leds![0].brightness).toBeLessThan(0.05); // R unwired
    expect(vis!.leds![1].brightness).toBeGreaterThan(0.35); // G driven
    expect(vis!.leds![2].brightness).toBeGreaterThan(0.35); // B driven
  });

  it('lights only wired segments A1 and A3 on 10-segment led-bargraph', () => {
    const parts: PlacedComponent[] = [
      { id: 'psu', type: 'bench-psu', x: 0, y: 0, rotation: 0, attrs: { voltage: 5 } },
      { id: 'r1', type: 'resistor', x: 120, y: 0, rotation: 0, attrs: { resistanceOhm: 220 } },
      { id: 'r3', type: 'resistor', x: 120, y: 40, rotation: 0, attrs: { resistanceOhm: 220 } },
      { id: 'bar1', type: 'led-bargraph', x: 240, y: 0, rotation: 0, attrs: {} },
    ];
    const wires: WireConnection[] = [
      { id: 'w1', from: { partId: 'psu', pinId: 'V+' }, to: { partId: 'r1', pinId: 'P1' }, color: '#22c55e' },
      { id: 'w2', from: { partId: 'r1', pinId: 'P2' }, to: { partId: 'bar1', pinId: 'A1' }, color: '#22c55e' },
      { id: 'w3', from: { partId: 'psu', pinId: 'V+' }, to: { partId: 'r3', pinId: 'P1' }, color: '#22c55e' },
      { id: 'w4', from: { partId: 'r3', pinId: 'P2' }, to: { partId: 'bar1', pinId: 'A3' }, color: '#22c55e' },
      { id: 'w5', from: { partId: 'bar1', pinId: 'COM' }, to: { partId: 'psu', pinId: 'GND' }, color: '#1e293b' },
    ];

    const engine = new SimulationEngine();
    engine.load({ parts, wires, files: [] });
    engine.start();
    engine.step(20_000_000);
    const vis = engine.getSnapshot().visuals.get('bar1');
    expect(vis?.leds).toHaveLength(10);
    expect(vis!.leds![0].brightness).toBeGreaterThan(0.5);
    expect(vis!.leds![1].brightness).toBeLessThan(0.05);
    expect(vis!.leds![2].brightness).toBeGreaterThan(0.5);
  });

  it('triggers Arduino RISING external interrupt via attachInterrupt without spurious boot firing', () => {
    const parts: PlacedComponent[] = [
      { id: 'uno', type: 'arduino-uno', x: 0, y: 0, rotation: 0, attrs: {} },
    ];
    const wires: WireConnection[] = [
      { id: 'w1', from: { partId: 'uno', pinId: 'D3' }, to: { partId: 'uno', pinId: 'D2' }, color: '#38bdf8' },
    ];
    const files: ProjectFile[] = [
      {
        name: 'sketch.ino',
        language: 'cpp',
        content: `
volatile int irqCount = 0;
void onRisingEdge() {
  irqCount++;
}
void setup() {
  Serial.begin(115200);
  pinMode(3, OUTPUT);
  digitalWrite(3, LOW);
  pinMode(2, INPUT);
  attachInterrupt(digitalPinToInterrupt(2), onRisingEdge, RISING);
  Serial.print("BOOT=");
  Serial.println(irqCount);
}
void loop() {
  digitalWrite(3, HIGH);
  delay(5);
  digitalWrite(3, LOW);
  delay(5);
  Serial.print("IRQ=");
  Serial.println(irqCount);
}
`,
      },
    ];

    const engine = new SimulationEngine();
    const diags = engine.load({ parts, wires, files });
    expect(diags.filter((d) => d.severity === 'error')).toEqual([]);
    engine.start();
    for (let i = 0; i < 40; i++) engine.step(2_000_000);
    const serial = engine.getSnapshot().serialLines.map((l) => l.text).join('');
    expect(serial).toContain('BOOT=0');
    const matches = [...serial.matchAll(/IRQ=(\d+)/g)].map((m) => Number(m[1]));
    expect(matches.length).toBeGreaterThan(0);
    expect(matches[matches.length - 1]).toBeGreaterThanOrEqual(3);
  });

  it('clamps reverse-biased 5.1V zener-diode fed from 9V through 470Ohm', () => {
    const parts: PlacedComponent[] = [
      { id: 'psu', type: 'bench-psu', x: 0, y: 0, rotation: 0, attrs: { voltage: 9 } },
      { id: 'r1', type: 'resistor', x: 120, y: 0, rotation: 0, attrs: { resistanceOhm: 470 } },
      { id: 'zd', type: 'zener-diode', x: 240, y: 0, rotation: 0, attrs: { vz: 5.1 } },
    ];
    const wires: WireConnection[] = [
      { id: 'w1', from: { partId: 'psu', pinId: 'V+' }, to: { partId: 'r1', pinId: 'P1' }, color: '#ef4444' },
      { id: 'w2', from: { partId: 'r1', pinId: 'P2' }, to: { partId: 'zd', pinId: 'K' }, color: '#f59e0b' },
      { id: 'w3', from: { partId: 'zd', pinId: 'A' }, to: { partId: 'psu', pinId: 'GND' }, color: '#1e293b' },
    ];

    const engine = new SimulationEngine();
    engine.load({ parts, wires, files: [] });
    engine.start();
    engine.step(20_000_000);
    const snap = engine.getSnapshot();
    let vClamp = -1;
    snap.nodes.forEach((node) => {
      if (node.pins.some((ep) => ep.partId === 'zd' && ep.pinId === 'K')) {
        vClamp = node.voltage;
      }
    });
    expect(vClamp).toBeGreaterThan(4.9);
    expect(vClamp).toBeLessThan(5.6);
  });
});
