import { describe, expect, it } from 'vitest';
import { SimulationEngine } from '../src/sim/SimulationEngine';
import type { PlacedComponent, ProjectFile, WireConnection } from '../src/types/simulator';

describe('Wave 19 — L298N DC Motor Physics, HX711 Grams, Keypad 4x4 & NEMA17 Stepper', () => {
  it('drives L298N DC motor forward PWM, reverse, and brake via MNA pin voltages', () => {
    const mkMotorSim = (code: string) => {
      const parts: PlacedComponent[] = [
        { id: 'uno', type: 'arduino-uno', x: 0, y: 0, rotation: 0, attrs: {} },
        { id: 'm1', type: 'dc-motor-l298n', x: 640, y: 40, rotation: 0, attrs: {} },
      ];
      const wires: WireConnection[] = [
        { id: 'w1', from: { partId: 'uno', pinId: '5V' }, to: { partId: 'm1', pinId: 'VCC' }, color: '#ef4444' },
        { id: 'w2', from: { partId: 'uno', pinId: 'GND1' }, to: { partId: 'm1', pinId: 'GND' }, color: '#1e293b' },
        { id: 'w3', from: { partId: 'uno', pinId: 'D7' }, to: { partId: 'm1', pinId: 'IN1' }, color: '#22c55e' },
        { id: 'w4', from: { partId: 'uno', pinId: 'D8' }, to: { partId: 'm1', pinId: 'IN2' }, color: '#38bdf8' },
        { id: 'w5', from: { partId: 'uno', pinId: 'D9' }, to: { partId: 'm1', pinId: 'ENA' }, color: '#f59e0b' },
      ];
      const files: ProjectFile[] = [{ name: 'sketch.ino', language: 'cpp', content: code }];
      const engine = new SimulationEngine();
      const diags = engine.load({ parts, wires, files });
      expect(diags.filter((d) => d.severity === 'error')).toEqual([]);
      engine.start();
      for (let i = 0; i < 8; i++) engine.step(5_000_000);
      return engine.getSnapshot().visuals.get('m1');
    };

    const fwdHalf = mkMotorSim(`
      void setup() {
        pinMode(7, OUTPUT); pinMode(8, OUTPUT); pinMode(9, OUTPUT);
        digitalWrite(7, HIGH); digitalWrite(8, LOW); analogWrite(9, 128);
      }
      void loop() { delay(20); }
    `);
    expect(fwdHalf?.motorDir).toBe(1);
    expect(fwdHalf?.motorRpm ?? 0).toBeGreaterThan(400);
    expect(fwdHalf?.motorRpm ?? 0).toBeLessThan(800);

    const revFull = mkMotorSim(`
      void setup() {
        pinMode(7, OUTPUT); pinMode(8, OUTPUT); pinMode(9, OUTPUT);
        digitalWrite(7, LOW); digitalWrite(8, HIGH); analogWrite(9, 255);
      }
      void loop() { delay(20); }
    `);
    expect(revFull?.motorDir).toBe(-1);
    expect(revFull?.motorRpm ?? 0).toBeGreaterThan(1000);

    const braked = mkMotorSim(`
      void setup() {
        pinMode(7, OUTPUT); pinMode(8, OUTPUT); pinMode(9, OUTPUT);
        digitalWrite(7, LOW); digitalWrite(8, LOW); analogWrite(9, 255);
      }
      void loop() { delay(20); }
    `);
    expect(braked?.motorDir).toBe(0);
    expect(braked?.motorRpm).toBe(0);
  });

  it('reads HX711 raw ADC counts directly from catalog grams attribute', () => {
    const parts: PlacedComponent[] = [
      { id: 'uno', type: 'arduino-uno', x: 0, y: 0, rotation: 0, attrs: {} },
      { id: 'lc', type: 'hx711-loadcell', x: 640, y: 40, rotation: 0, attrs: { grams: 1250 } },
    ];
    const wires: WireConnection[] = [
      { id: 'w1', from: { partId: 'uno', pinId: '5V' }, to: { partId: 'lc', pinId: 'VCC' }, color: '#ef4444' },
      { id: 'w2', from: { partId: 'uno', pinId: 'GND1' }, to: { partId: 'lc', pinId: 'GND' }, color: '#1e293b' },
      { id: 'w3', from: { partId: 'uno', pinId: 'D3' }, to: { partId: 'lc', pinId: 'DT' }, color: '#22c55e' },
      { id: 'w4', from: { partId: 'uno', pinId: 'D2' }, to: { partId: 'lc', pinId: 'SCK' }, color: '#38bdf8' },
    ];
    const files: ProjectFile[] = [
      {
        name: 'sketch.ino',
        language: 'cpp',
        content: `
#include <HX711.h>
HX711 scale(3, 2);
void setup() {
  Serial.begin(115200);
  Serial.print("RAW=");
  Serial.println(scale.read());
}
void loop() { delay(20); }
`,
      },
    ];
    const engine = new SimulationEngine();
    expect(engine.load({ parts, wires, files }).filter((d) => d.severity === 'error')).toEqual([]);
    engine.start();
    engine.step(20_000_000);
    const serial = engine.getSnapshot().serialLines.map((l) => l.text).join('');
    const m = serial.match(/RAW=(-?\d+)/);
    expect(m).not.toBeNull();
    expect(Number(m![1])).toBeGreaterThan(500_000);
  });

  it('reads keypad-4x4 key attribute via Keypad.getKey()', () => {
    const parts: PlacedComponent[] = [
      { id: 'uno', type: 'arduino-uno', x: 0, y: 0, rotation: 0, attrs: {} },
      { id: 'kp', type: 'keypad-4x4', x: 640, y: 40, rotation: 0, attrs: { key: '7' } },
    ];
    const files: ProjectFile[] = [
      {
        name: 'sketch.ino',
        language: 'cpp',
        content: `
#include <Keypad.h>
Keypad kp(0, 0, 0, 4, 4);
void setup() {
  Serial.begin(115200);
  char k = kp.getKey();
  if (k == '7') Serial.println("KEY=7");
}
void loop() { delay(20); }
`,
      },
    ];
    const engine = new SimulationEngine();
    expect(engine.load({ parts, wires: [], files }).filter((d) => d.severity === 'error')).toEqual([]);
    engine.start();
    engine.step(20_000_000);
    const serial = engine.getSnapshot().serialLines.map((l) => l.text).join('');
    expect(serial).toContain('KEY=7');
  });

  it('counts rising STEP pulses on stepper-nema17-a4988 and advances stepperAngle', () => {
    const parts: PlacedComponent[] = [
      { id: 'uno', type: 'arduino-uno', x: 0, y: 0, rotation: 0, attrs: {} },
      { id: 'st', type: 'stepper-nema17-a4988', x: 640, y: 40, rotation: 0, attrs: {} },
    ];
    const wires: WireConnection[] = [
      { id: 'w1', from: { partId: 'uno', pinId: '5V' }, to: { partId: 'st', pinId: 'VDD' }, color: '#ef4444' },
      { id: 'w2', from: { partId: 'uno', pinId: 'GND1' }, to: { partId: 'st', pinId: 'GND' }, color: '#1e293b' },
      { id: 'w3', from: { partId: 'uno', pinId: 'GND1' }, to: { partId: 'st', pinId: 'ENABLE' }, color: '#1e293b' },
      { id: 'w4', from: { partId: 'uno', pinId: 'D2' }, to: { partId: 'st', pinId: 'STEP' }, color: '#22c55e' },
      { id: 'w5', from: { partId: 'uno', pinId: 'D3' }, to: { partId: 'st', pinId: 'DIR' }, color: '#38bdf8' },
    ];
    const files: ProjectFile[] = [
      {
        name: 'sketch.ino',
        language: 'cpp',
        content: `
void setup() {
  pinMode(2, OUTPUT);
  pinMode(3, OUTPUT);
  digitalWrite(3, HIGH);
  for (int i = 0; i < 5; i++) {
    digitalWrite(2, HIGH);
    delay(2);
    digitalWrite(2, LOW);
    delay(2);
  }
}
void loop() { delay(20); }
`,
      },
    ];
    const engine = new SimulationEngine();
    expect(engine.load({ parts, wires, files }).filter((d) => d.severity === 'error')).toEqual([]);
    engine.start();
    for (let i = 0; i < 30; i++) engine.step(1_000_000);
    const vis = engine.getSnapshot().visuals.get('st');
    expect(vis?.stepperSteps).toBe(5);
    expect(vis?.stepperAngle ?? 0).toBeGreaterThan(5);
  });
});
