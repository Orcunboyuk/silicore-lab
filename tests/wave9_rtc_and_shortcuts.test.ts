import { describe, expect, it } from 'vitest';
import { SimulationEngine } from '../src/sim/SimulationEngine';
import type { PlacedComponent, ProjectFile, WireConnection } from '../src/types/simulator';

describe('Wave 9 — RTC_DS3231 Real I2C Driver Verification', () => {
  it('reads live BCD DateTime registers and temperature from DS3231 over I2C 0x68', () => {
    const parts: PlacedComponent[] = [
      { id: 'uno', type: 'arduino-uno', x: 0, y: 0, rotation: 0, attrs: {} },
      { id: 'rtc', type: 'ds3231-rtc', x: 660, y: 40, rotation: 0, attrs: {} },
    ];
    const wires: WireConnection[] = [
      { id: 'w1', from: { partId: 'uno', pinId: '5V' }, to: { partId: 'rtc', pinId: 'VCC' }, color: '#ef4444' },
      { id: 'w2', from: { partId: 'uno', pinId: 'GND' }, to: { partId: 'rtc', pinId: 'GND' }, color: '#1e293b' },
      { id: 'w3', from: { partId: 'uno', pinId: 'A4' }, to: { partId: 'rtc', pinId: 'SDA' }, color: '#38bdf8' },
      { id: 'w4', from: { partId: 'uno', pinId: 'A5' }, to: { partId: 'rtc', pinId: 'SCL' }, color: '#eab308' },
    ];
    const files: ProjectFile[] = [
      {
        name: 'sketch.ino',
        language: 'cpp',
        content: `
#include <Wire.h>
#include <RTClib.h>

RTC_DS3231 rtc;

void setup() {
  Serial.begin(115200);
  rtc.begin();
}

void loop() {
  DateTime now = rtc.now();
  Serial.print("RTC:");
  Serial.print(now.year());
  Serial.print("-");
  Serial.print(now.month());
  Serial.print("-");
  Serial.print(now.day());
  Serial.print(" ");
  Serial.print(now.hour());
  Serial.print(":");
  Serial.print(now.minute());
  Serial.print(":");
  Serial.print(now.second());
  Serial.print(" T=");
  Serial.println(rtc.getTemperature());
  delay(200);
}
`,
      },
    ];

    const engine = new SimulationEngine();
    const diags = engine.load({ parts, wires, files });
    expect(diags.filter((d) => d.severity === 'error')).toEqual([]);

    engine.start();
    for (let i = 0; i < 6; i++) engine.step(50_000_000);
    const snap = engine.getSnapshot();

    expect(snap.erc.filter((e) => e.severity === 'error')).toEqual([]);
    const rtcFrames = snap.protocolFrames.filter((f) => f.protocol === 'I2C' && f.summary.includes('0x68'));
    expect(rtcFrames.length).toBeGreaterThan(0);

    const serialOut = snap.serialLines.map((l) => l.text).join('');
    expect(serialOut).toMatch(/RTC:2026-1-1 12:0:\d+/);
    expect(serialOut).toContain('T=25');
  });

  it('compiles and prints operator-shaped string literals without unary/postfix ambiguity', () => {
    const parts: PlacedComponent[] = [
      { id: 'uno', type: 'arduino-uno', x: 0, y: 0, rotation: 0, attrs: {} },
    ];
    const files: ProjectFile[] = [
      {
        name: 'sketch.ino',
        language: 'cpp',
        content: `
void setup() {
  Serial.begin(115200);
  Serial.print("-");
  Serial.print("+");
  Serial.print("!");
  Serial.print("*");
  Serial.println("=");
}
void loop() {}
`,
      },
    ];
    const engine = new SimulationEngine();
    const diags = engine.load({ parts, wires: [], files });
    expect(diags.filter((d) => d.severity === 'error')).toEqual([]);
    engine.start();
    engine.step(50_000_000);
    const out = engine.getSnapshot().serialLines.map((l) => l.text).join('');
    expect(out).toContain('-+!*=');
  });
});
