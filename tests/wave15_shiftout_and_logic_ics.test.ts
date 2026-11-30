import { describe, expect, it } from 'vitest';
import { ClassroomGraderModal, buildGraderReportJson } from '../src/components/instruments/ClassroomGraderModal';
import { SimulationEngine } from '../src/sim/SimulationEngine';
import type { AutoGraderResult, PlacedComponent, ProjectFile, WireConnection } from '../src/types/simulator';

function readNodeVoltage(
  snap: ReturnType<SimulationEngine['getSnapshot']>,
  partId: string,
  pinId: string,
): number {
  let v = -1;
  snap.nodes.forEach((node) => {
    if (node.pins.some((ep) => ep.partId === partId && ep.pinId === pinId)) {
      v = node.voltage;
    }
  });
  return v;
}

describe('Wave 15 — Timed shiftOut (74HC595), INPUT_PULLUP, 74HC04/08 & Grader Export', () => {
  it('shifts and latches 0xA5 (0b10100101) via shiftOut() onto 74HC595 Q0..Q7 MNA outputs', () => {
    const parts: PlacedComponent[] = [
      { id: 'uno', type: 'arduino-uno', x: 0, y: 0, rotation: 0, attrs: {} },
      { id: 'sr', type: 'ic-74hc595', x: 660, y: 40, rotation: 0, attrs: {} },
    ];
    const wires: WireConnection[] = [
      { id: 'w1', from: { partId: 'uno', pinId: '5V' }, to: { partId: 'sr', pinId: 'VCC' }, color: '#ef4444' },
      { id: 'w2', from: { partId: 'uno', pinId: '5V' }, to: { partId: 'sr', pinId: 'MR' }, color: '#ef4444' },
      { id: 'w3', from: { partId: 'uno', pinId: 'GND1' }, to: { partId: 'sr', pinId: 'GND' }, color: '#1e293b' },
      { id: 'w4', from: { partId: 'uno', pinId: 'GND1' }, to: { partId: 'sr', pinId: 'OE' }, color: '#1e293b' },
      { id: 'w5', from: { partId: 'uno', pinId: 'D11' }, to: { partId: 'sr', pinId: 'DS' }, color: '#22c55e' },
      { id: 'w6', from: { partId: 'uno', pinId: 'D12' }, to: { partId: 'sr', pinId: 'SHCP' }, color: '#38bdf8' },
      { id: 'w7', from: { partId: 'uno', pinId: 'D8' }, to: { partId: 'sr', pinId: 'STCP' }, color: '#f59e0b' },
    ];
    const files: ProjectFile[] = [
      {
        name: 'sketch.ino',
        language: 'cpp',
        content: `
void setup() {
  pinMode(11, OUTPUT);
  pinMode(12, OUTPUT);
  pinMode(8, OUTPUT);
  delay(2);
  digitalWrite(8, LOW);
  shiftOut(11, 12, MSBFIRST, 0xA5);
  delay(2);
  digitalWrite(8, HIGH);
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
    for (let i = 0; i < 35; i++) {
      engine.step(1_000_000);
    }
    const snap = engine.getSnapshot();
    const expectedBits = [1, 0, 1, 0, 0, 1, 0, 1]; // 0xA5: Q0=LSB=1, Q7=MSB=1
    for (let q = 0; q < 8; q++) {
      const v = readNodeVoltage(snap, 'sr', `Q${q}`);
      if (expectedBits[q] === 1) {
        expect(v, `Expected Q${q} HIGH`).toBeGreaterThan(4.0);
      } else {
        expect(v, `Expected Q${q} LOW`).toBeLessThan(0.5);
      }
    }
  });

  it('activates internal 35k pull-up for pinMode(2, INPUT_PULLUP) and reads LOW when grounded', () => {
    const mkUno = (wireToGnd: boolean) => {
      const parts: PlacedComponent[] = [
        { id: 'uno', type: 'arduino-uno', x: 0, y: 0, rotation: 0, attrs: {} },
      ];
      const wires: WireConnection[] = wireToGnd
        ? [{ id: 'w1', from: { partId: 'uno', pinId: 'D2' }, to: { partId: 'uno', pinId: 'GND1' }, color: '#1e293b' }]
        : [];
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
  Serial.print("D2=");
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
      return engine.getSnapshot();
    };

    const snapOpen = mkUno(false);
    expect(readNodeVoltage(snapOpen, 'uno', 'D2')).toBeGreaterThan(4.5);
    expect(snapOpen.serialLines.map((l) => l.text).join('')).toContain('D2=1');

    const snapGnd = mkUno(true);
    expect(readNodeVoltage(snapGnd, 'uno', 'D2')).toBeLessThan(0.2);
    expect(snapGnd.serialLines.map((l) => l.text).join('')).toContain('D2=0');
  });

  it('evaluates 74HC08 AND and 74HC04 Hex Inverter MNA truth tables accurately', () => {
    const mkLogic = (in1High: boolean, in2High: boolean) => {
      const parts: PlacedComponent[] = [
        { id: 'vcc', type: 'bench-psu', x: 0, y: 0, rotation: 0, attrs: { voltage: 5 } },
        { id: 'in1', type: 'bench-psu', x: 0, y: 100, rotation: 0, attrs: { voltage: in1High ? 5 : 0 } },
        { id: 'in2', type: 'bench-psu', x: 0, y: 200, rotation: 0, attrs: { voltage: in2High ? 5 : 0 } },
        { id: 'and1', type: 'ic-74hc08', x: 180, y: 0, rotation: 0, attrs: {} },
        { id: 'not1', type: 'ic-74hc04', x: 340, y: 0, rotation: 0, attrs: {} },
      ];
      const wires: WireConnection[] = [
        { id: 'w1', from: { partId: 'vcc', pinId: 'V+' }, to: { partId: 'and1', pinId: 'VCC' }, color: '#ef4444' },
        { id: 'w2', from: { partId: 'vcc', pinId: 'GND' }, to: { partId: 'and1', pinId: 'GND' }, color: '#1e293b' },
        { id: 'w3', from: { partId: 'vcc', pinId: 'V+' }, to: { partId: 'not1', pinId: 'VCC' }, color: '#ef4444' },
        { id: 'w4', from: { partId: 'vcc', pinId: 'GND' }, to: { partId: 'not1', pinId: 'GND' }, color: '#1e293b' },
        { id: 'w5', from: { partId: 'in1', pinId: 'GND' }, to: { partId: 'vcc', pinId: 'GND' }, color: '#1e293b' },
        { id: 'w6', from: { partId: 'in2', pinId: 'GND' }, to: { partId: 'vcc', pinId: 'GND' }, color: '#1e293b' },
        { id: 'w7', from: { partId: 'in1', pinId: 'V+' }, to: { partId: 'and1', pinId: '1A' }, color: '#22c55e' },
        { id: 'w8', from: { partId: 'in2', pinId: 'V+' }, to: { partId: 'and1', pinId: '1B' }, color: '#38bdf8' },
        { id: 'w9', from: { partId: 'and1', pinId: '1Y' }, to: { partId: 'not1', pinId: 'A1' }, color: '#f59e0b' },
      ];
      const engine = new SimulationEngine();
      engine.load({ parts, wires, files: [] });
      engine.start();
      for (let i = 0; i < 6; i++) engine.step(2_000_000);
      return engine.getSnapshot();
    };

    // AND(1,0) = 0 -> NOT(0) = 1
    const snap10 = mkLogic(true, false);
    expect(readNodeVoltage(snap10, 'and1', '1Y')).toBeLessThan(0.5);
    expect(readNodeVoltage(snap10, 'not1', 'Y1')).toBeGreaterThan(4.0);

    // AND(1,1) = 1 -> NOT(1) = 0
    const snap11 = mkLogic(true, true);
    expect(readNodeVoltage(snap11, 'and1', '1Y')).toBeGreaterThan(4.0);
    expect(readNodeVoltage(snap11, 'not1', 'Y1')).toBeLessThan(0.5);
  });

  it('formats structured JSON rubric reports with buildGraderReportJson', () => {
    expect(typeof ClassroomGraderModal).toBe('function');
    const mockResult: AutoGraderResult = {
      scenarioId: 'sonar-oled-i2c',
      passed: true,
      score: 100,
      maxScore: 100,
      durationMs: 300,
      checks: [
        {
          assertionId: 'erc-clean',
          passed: true,
          actual: '0 errors',
          expected: '0 errors',
          messageTr: 'ERC hatası yok',
          messageEn: 'Zero ERC errors',
        },
      ],
    };
    const parsed = JSON.parse(buildGraderReportJson(mockResult, 'sonar-oled-i2c', 'Lab 1: Sonar'));
    expect(parsed.rubricId).toBe('sonar-oled-i2c');
    expect(parsed.rubricTitle).toBe('Lab 1: Sonar');
    expect(parsed.passed).toBe(true);
    expect(parsed.score).toBe(100);
    expect(parsed.checks).toHaveLength(1);
    expect(typeof parsed.generatedAt).toBe('string');
  });
});
