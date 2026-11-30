import { describe, expect, it } from 'vitest';
import { SimulationEngine } from '../src/sim/SimulationEngine';
import type { PlacedComponent, ProjectFile, WireConnection } from '../src/types/simulator';

describe('Wave 20 — Live MNA Sensor Drives (ACS712, PIR, Joystick 2-Axis, Flame)', () => {
  it('reads ACS712 0A (~2.5V -> ~512 ADC) and +10A (~3.5V -> ~716 ADC) via analogRead(A0)', () => {
    const runAcs = (currentA: number) => {
      const parts: PlacedComponent[] = [
        { id: 'uno', type: 'arduino-uno', x: 0, y: 0, rotation: 0, attrs: {} },
        { id: 'acs', type: 'acs712-current', x: 640, y: 40, rotation: 0, attrs: { currentA, variant: '20A' } },
      ];
      const wires: WireConnection[] = [
        { id: 'w1', from: { partId: 'uno', pinId: '5V' }, to: { partId: 'acs', pinId: 'VCC' }, color: '#ef4444' },
        { id: 'w2', from: { partId: 'uno', pinId: 'GND1' }, to: { partId: 'acs', pinId: 'GND' }, color: '#1e293b' },
        { id: 'w3', from: { partId: 'acs', pinId: 'OUT' }, to: { partId: 'uno', pinId: 'A0' }, color: '#22c55e' },
      ];
      const files: ProjectFile[] = [
        {
          name: 'sketch.ino',
          language: 'cpp',
          content: `
void setup() { Serial.begin(115200); }
void loop() {
  Serial.print("ADC=");
  Serial.println(analogRead(A0));
  delay(20);
}
`,
        },
      ];
      const engine = new SimulationEngine();
      engine.load({ parts, wires, files });
      engine.start();
      for (let i = 0; i < 6; i++) engine.step(10_000_000);
      const serial = engine.getSnapshot().serialLines.map((l) => l.text).join('');
      const matches = [...serial.matchAll(/ADC=(\d+)/g)].map((m) => Number(m[1]));
      return matches[matches.length - 1] ?? -1;
    };

    const zeroAdc = runAcs(0);
    expect(zeroAdc).toBeGreaterThan(480);
    expect(zeroAdc).toBeLessThan(545);

    const tenAdc = runAcs(10);
    expect(tenAdc).toBeGreaterThan(680);
    expect(tenAdc).toBeLessThan(760);
  });

  it('drives PIR HC-SR501 OUT pin HIGH when motion is true and LOW when idle', () => {
    const runPir = (motion: boolean) => {
      const parts: PlacedComponent[] = [
        { id: 'uno', type: 'arduino-uno', x: 0, y: 0, rotation: 0, attrs: {} },
        { id: 'pir', type: 'pir-hcsr501', x: 640, y: 40, rotation: 0, attrs: { motion } },
      ];
      const wires: WireConnection[] = [
        { id: 'w1', from: { partId: 'uno', pinId: '5V' }, to: { partId: 'pir', pinId: 'VCC' }, color: '#ef4444' },
        { id: 'w2', from: { partId: 'uno', pinId: 'GND1' }, to: { partId: 'pir', pinId: 'GND' }, color: '#1e293b' },
        { id: 'w3', from: { partId: 'pir', pinId: 'OUT' }, to: { partId: 'uno', pinId: 'D4' }, color: '#f59e0b' },
      ];
      const files: ProjectFile[] = [
        {
          name: 'sketch.ino',
          language: 'cpp',
          content: `
void setup() {
  Serial.begin(115200);
  pinMode(4, INPUT);
}
void loop() {
  Serial.print("PIR=");
  Serial.println(digitalRead(4));
  delay(20);
}
`,
        },
      ];
      const engine = new SimulationEngine();
      engine.load({ parts, wires, files });
      engine.start();
      for (let i = 0; i < 6; i++) engine.step(10_000_000);
      const serial = engine.getSnapshot().serialLines.map((l) => l.text).join('');
      const matches = [...serial.matchAll(/PIR=(\d+)/g)].map((m) => Number(m[1]));
      return matches[matches.length - 1] ?? -1;
    };

    expect(runPir(false)).toBe(0);
    expect(runPir(true)).toBe(1);
  });

  it('drives joystick-2axis VRX, VRY analog channels and active-low SW button into MNA', () => {
    const parts: PlacedComponent[] = [
      { id: 'uno', type: 'arduino-uno', x: 0, y: 0, rotation: 0, attrs: {} },
      { id: 'joy', type: 'joystick-2axis', x: 640, y: 40, rotation: 0, attrs: { x: 1023, y: 0, pressed: true } },
    ];
    const wires: WireConnection[] = [
      { id: 'w1', from: { partId: 'uno', pinId: '5V' }, to: { partId: 'joy', pinId: 'VCC' }, color: '#ef4444' },
      { id: 'w2', from: { partId: 'uno', pinId: 'GND1' }, to: { partId: 'joy', pinId: 'GND' }, color: '#1e293b' },
      { id: 'w3', from: { partId: 'joy', pinId: 'VRX' }, to: { partId: 'uno', pinId: 'A0' }, color: '#22c55e' },
      { id: 'w4', from: { partId: 'joy', pinId: 'VRY' }, to: { partId: 'uno', pinId: 'A1' }, color: '#38bdf8' },
      { id: 'w5', from: { partId: 'joy', pinId: 'SW' }, to: { partId: 'uno', pinId: 'D2' }, color: '#a855f7' },
    ];
    const files: ProjectFile[] = [
      {
        name: 'sketch.ino',
        language: 'cpp',
        content: `
void setup() {
  Serial.begin(115200);
  pinMode(2, INPUT_PULLUP);
}
void loop() {
  Serial.print("JOY=");
  Serial.print(analogRead(A0));
  Serial.print(",");
  Serial.print(analogRead(A1));
  Serial.print(",");
  Serial.println(digitalRead(2));
  delay(20);
}
`,
      },
    ];
    const engine = new SimulationEngine();
    engine.load({ parts, wires, files });
    engine.start();
    for (let i = 0; i < 6; i++) engine.step(10_000_000);
    const serial = engine.getSnapshot().serialLines.map((l) => l.text).join('');
    const matches = [...serial.matchAll(/JOY=(\d+),(\d+),(\d+)/g)];
    expect(matches.length).toBeGreaterThan(0);
    const last = matches[matches.length - 1];
    expect(Number(last[1])).toBeGreaterThan(950);
    expect(Number(last[2])).toBeLessThan(50);
    expect(Number(last[3])).toBe(0);
  });

  it('drives active-low DO logic level on IR flame-sensor based on intensity', () => {
    const measureFlameDo = (flameLevel: number) => {
      const parts: PlacedComponent[] = [
        { id: 'uno', type: 'arduino-uno', x: 0, y: 0, rotation: 0, attrs: {} },
        { id: 'flm', type: 'flame-sensor', x: 640, y: 40, rotation: 0, attrs: { flame: flameLevel } },
      ];
      const wires: WireConnection[] = [
        { id: 'w1', from: { partId: 'uno', pinId: '5V' }, to: { partId: 'flm', pinId: 'VCC' }, color: '#ef4444' },
        { id: 'w2', from: { partId: 'uno', pinId: 'GND1' }, to: { partId: 'flm', pinId: 'GND' }, color: '#1e293b' },
        { id: 'w3', from: { partId: 'flm', pinId: 'DO' }, to: { partId: 'uno', pinId: 'D5' }, color: '#f59e0b' },
      ];
      const engine = new SimulationEngine();
      engine.load({ parts, wires, files: [] });
      engine.start();
      for (let i = 0; i < 4; i++) engine.step(5_000_000);
      let v = -1;
      engine.getSnapshot().nodes.forEach((n) => {
        if (n.pins.some((ep) => ep.partId === 'uno' && ep.pinId === 'D5')) v = n.voltage;
      });
      return v;
    };

    expect(measureFlameDo(0)).toBeGreaterThan(4.5);
    expect(measureFlameDo(80)).toBeLessThan(0.5);
  });
});
