import { describe, expect, it } from 'vitest';
import { SimulationEngine } from '../src/sim/SimulationEngine';
import type { PlacedComponent, ProjectFile, WireConnection } from '../src/types/simulator';

describe('Wave 18 — 7-Segment & Relay Visuals, Servo Slewing & Piezo Tone Control', () => {
  it('computes 7-segment bitmask 0x07 when segments A, B, C are forward-biased', () => {
    const parts: PlacedComponent[] = [
      { id: 'psu', type: 'bench-psu', x: 0, y: 0, rotation: 0, attrs: { voltage: 5 } },
      { id: 'ra', type: 'resistor', x: 100, y: 0, rotation: 0, attrs: { resistanceOhm: 220 } },
      { id: 'rb', type: 'resistor', x: 100, y: 30, rotation: 0, attrs: { resistanceOhm: 220 } },
      { id: 'rc', type: 'resistor', x: 100, y: 60, rotation: 0, attrs: { resistanceOhm: 220 } },
      { id: 'seg', type: 'seven-seg-1', x: 240, y: 0, rotation: 0, attrs: {} },
    ];
    const wires: WireConnection[] = [
      { id: 'w1', from: { partId: 'psu', pinId: 'V+' }, to: { partId: 'ra', pinId: 'P1' }, color: '#ef4444' },
      { id: 'w2', from: { partId: 'ra', pinId: 'P2' }, to: { partId: 'seg', pinId: 'A' }, color: '#ef4444' },
      { id: 'w3', from: { partId: 'psu', pinId: 'V+' }, to: { partId: 'rb', pinId: 'P1' }, color: '#ef4444' },
      { id: 'w4', from: { partId: 'rb', pinId: 'P2' }, to: { partId: 'seg', pinId: 'B' }, color: '#ef4444' },
      { id: 'w5', from: { partId: 'psu', pinId: 'V+' }, to: { partId: 'rc', pinId: 'P1' }, color: '#ef4444' },
      { id: 'w6', from: { partId: 'rc', pinId: 'P2' }, to: { partId: 'seg', pinId: 'C' }, color: '#ef4444' },
      { id: 'w7', from: { partId: 'seg', pinId: 'COM' }, to: { partId: 'psu', pinId: 'GND' }, color: '#1e293b' },
    ];

    const engine = new SimulationEngine();
    engine.load({ parts, wires, files: [] });
    engine.start();
    engine.step(20_000_000);
    expect(engine.getSnapshot().visuals.get('seg')?.segments).toEqual([0x07]);
  });

  it('syncs relay-1ch live relayClosed visual state with IN pin excitation', () => {
    const mkRelay = (inVoltage: number) => {
      const parts: PlacedComponent[] = [
        { id: 'psu', type: 'bench-psu', x: 0, y: 0, rotation: 0, attrs: { voltage: 5 } },
        { id: 'ctrl', type: 'bench-psu', x: 0, y: 120, rotation: 0, attrs: { voltage: inVoltage } },
        { id: 'k1', type: 'relay-1ch', x: 180, y: 0, rotation: 0, attrs: {} },
      ];
      const wires: WireConnection[] = [
        { id: 'w1', from: { partId: 'psu', pinId: 'V+' }, to: { partId: 'k1', pinId: 'VCC' }, color: '#ef4444' },
        { id: 'w2', from: { partId: 'k1', pinId: 'GND' }, to: { partId: 'psu', pinId: 'GND' }, color: '#1e293b' },
        { id: 'w3', from: { partId: 'ctrl', pinId: 'GND' }, to: { partId: 'psu', pinId: 'GND' }, color: '#1e293b' },
        { id: 'w4', from: { partId: 'ctrl', pinId: 'V+' }, to: { partId: 'k1', pinId: 'IN' }, color: '#38bdf8' },
      ];
      const engine = new SimulationEngine();
      engine.load({ parts, wires, files: [] });
      engine.start();
      for (let i = 0; i < 6; i++) engine.step(2_000_000);
      return engine.getSnapshot().visuals.get('k1')?.relayClosed;
    };

    expect(mkRelay(0)).toBe(false);
    expect(mkRelay(5)).toBe(true);
  });

  it('slews Servo SG90 mechanical angle smoothly via Arduino Servo.attach/write', () => {
    const parts: PlacedComponent[] = [
      { id: 'uno', type: 'arduino-uno', x: 0, y: 0, rotation: 0, attrs: {} },
      { id: 'srv', type: 'servo-sg90', x: 640, y: 40, rotation: 0, attrs: { angle: 10 } },
    ];
    const wires: WireConnection[] = [
      { id: 'w1', from: { partId: 'uno', pinId: '5V' }, to: { partId: 'srv', pinId: 'VCC' }, color: '#ef4444' },
      { id: 'w2', from: { partId: 'uno', pinId: 'GND1' }, to: { partId: 'srv', pinId: 'GND' }, color: '#1e293b' },
      { id: 'w3', from: { partId: 'uno', pinId: 'D9' }, to: { partId: 'srv', pinId: 'SIG' }, color: '#f59e0b' },
    ];
    const files: ProjectFile[] = [
      {
        name: 'sketch.ino',
        language: 'cpp',
        content: `
#include <Servo.h>
Servo s;
void setup() {
  s.attach(9);
  s.write(150);
}
void loop() {
  delay(20);
}
`,
      },
    ];

    const engine = new SimulationEngine();
    const diags = engine.load({ parts, wires, files });
    expect(diags.filter((d) => d.severity === 'error')).toEqual([]);
    engine.start();
    for (let i = 0; i < 16; i++) engine.step(25_000_000); // 400 ms total (>280 ms needed for 140° @ 500°/s)
    const angle = engine.getSnapshot().visuals.get('srv')?.servoAngle ?? 0;
    expect(angle).toBeGreaterThan(145);
  });

  it('drives piezo buzzer frequency cleanly via Arduino tone() and silences with noTone()', () => {
    const parts: PlacedComponent[] = [
      { id: 'uno', type: 'arduino-uno', x: 0, y: 0, rotation: 0, attrs: {} },
      { id: 'buz', type: 'buzzer-piezo', x: 640, y: 40, rotation: 0, attrs: {} },
    ];
    const wires: WireConnection[] = [
      { id: 'w1', from: { partId: 'uno', pinId: '5V' }, to: { partId: 'buz', pinId: 'VCC' }, color: '#ef4444' },
      { id: 'w2', from: { partId: 'uno', pinId: 'GND1' }, to: { partId: 'buz', pinId: 'GND' }, color: '#1e293b' },
      { id: 'w3', from: { partId: 'uno', pinId: 'D8' }, to: { partId: 'buz', pinId: 'SIG' }, color: '#f59e0b' },
    ];
    const files: ProjectFile[] = [
      {
        name: 'sketch.ino',
        language: 'cpp',
        content: `
void setup() {
  pinMode(8, OUTPUT);
  tone(8, 1000);
  delay(40);
  noTone(8);
}
void loop() {
  delay(50);
}
`,
      },
    ];

    const engine = new SimulationEngine();
    const diags = engine.load({ parts, wires, files });
    expect(diags.filter((d) => d.severity === 'error')).toEqual([]);
    engine.start();
    engine.step(20_000_000);
    const activeVis = engine.getSnapshot().visuals.get('buz');
    expect(activeVis?.buzzerActive).toBe(true);
    expect(activeVis?.buzzerFreqHz).toBe(1000);

    engine.step(30_000_000);
    const silentVis = engine.getSnapshot().visuals.get('buz');
    expect(silentVis?.buzzerActive).toBe(false);
  });
});
