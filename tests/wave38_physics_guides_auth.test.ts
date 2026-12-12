import { describe, expect, it } from 'vitest';
import { SimulationEngine } from '../src/sim/SimulationEngine';
import { PROJECT_TEMPLATES } from '../src/templates/projects';
import type { PlacedComponent, WireConnection } from '../src/types/simulator';
import {
  GUEST_MAX_MCUS,
  GUEST_MAX_PARTS,
  checkCanAddParts,
  checkCanExportOrSave,
} from '../src/utils/authPolicy';
import type { BackendUser } from '../src/utils/backendApi';

const mkPart = (
  id: string,
  type: string,
  attrs: Record<string, string | number | boolean> = {},
): PlacedComponent => ({
  id,
  type,
  x: 100,
  y: 100,
  rotation: 0,
  attrs,
});

const mkWire = (
  id: string,
  fromPart: string,
  fromPin: string,
  toPart: string,
  toPin: string,
): WireConnection => ({
  id,
  from: { partId: fromPart, pinId: fromPin },
  to: { partId: toPart, pinId: toPin },
  color: '#22c55e',
});

describe('Wave 38 — Electrical Physics Realism, 19/19 Guides & Membership Policy', () => {
  it('enforces GND connection for I2C sensors and classifies bmp280 on I2C', () => {
    const sketch = `
#include <Wire.h>
void setup() {
  Serial.begin(115200);
  Wire.begin();
  Wire.beginTransmission(0x76);
  int err = Wire.endTransmission();
  Serial.println(err == 0 ? "BMP_ACK" : "BMP_NACK");
}
void loop() { delay(100); }
`;
    const parts = [mkPart('uno', 'arduino-uno'), mkPart('bmp', 'bme280')];

    // 1. Missing GND wire -> must NOT ACK
    const wiresNoGnd = [
      mkWire('w1', 'uno', '3V3', 'bmp', 'VCC'),
      mkWire('w2', 'uno', 'A4', 'bmp', 'SDA'),
      mkWire('w3', 'uno', 'A5', 'bmp', 'SCL'),
    ];
    const eng1 = new SimulationEngine();
    eng1.load({ parts, wires: wiresNoGnd, files: [{ name: 'main.cpp', language: 'cpp', content: sketch }] });
    eng1.start();
    for (let i = 0; i < 6; i += 1) eng1.step(25_000_000);
    const out1 = eng1.getSnapshot().serialLines.map((s) => s.text).join('\n');
    expect(out1).toContain('BMP_NACK');

    // 2. With GND wire connected -> bmp280 MUST ACK
    const wiresWithGnd = [...wiresNoGnd, mkWire('w4', 'uno', 'GND1', 'bmp', 'GND')];
    const eng2 = new SimulationEngine();
    eng2.load({ parts, wires: wiresWithGnd, files: [{ name: 'main.cpp', language: 'cpp', content: sketch }] });
    eng2.start();
    for (let i = 0; i < 6; i += 1) eng2.step(25_000_000);
    const out2 = eng2.getSnapshot().serialLines.map((s) => s.text).join('\n');
    expect(out2).toContain('BMP_ACK');
  });

  it('triggers ERC003 when 9V is applied to Arduino 5V rail, but allows 9V on VIN', () => {
    const parts = [mkPart('uno', 'arduino-uno', { powered: false }), mkPart('bat', 'battery-9v')];
    const files = [{ name: 'main.cpp', language: 'cpp' as const, content: 'void setup(){} void loop(){delay(50);}' }];

    const engBad = new SimulationEngine();
    engBad.load({
      parts,
      wires: [mkWire('w1', 'bat', '+', 'uno', '5V'), mkWire('w2', 'bat', '-', 'uno', 'GND1')],
      files,
    });
    engBad.start();
    engBad.step(20_000_000);
    expect(engBad.getSnapshot().erc.some((e) => e.code === 'ERC003')).toBe(true);

    const engOk = new SimulationEngine();
    engOk.load({
      parts,
      wires: [mkWire('w1', 'bat', '+', 'uno', 'VIN'), mkWire('w2', 'bat', '-', 'uno', 'GND1')],
      files,
    });
    engOk.start();
    engOk.step(20_000_000);
    expect(engOk.getSnapshot().erc.some((e) => e.code === 'ERC003')).toBe(false);
  });

  it('triggers ERC005 when two MCUs share a direct UART signal wire without common GND', () => {
    const parts = [mkPart('u1', 'arduino-uno'), mkPart('u2', 'arduino-nano')];
    const files = [{ name: 'main.cpp', language: 'cpp' as const, content: 'void setup(){} void loop(){delay(50);}' }];

    const eng1 = new SimulationEngine();
    eng1.load({ parts, wires: [mkWire('w1', 'u1', 'D1', 'u2', 'D0')], files });
    eng1.start();
    eng1.step(20_000_000);
    expect(eng1.getSnapshot().erc.some((e) => e.code === 'ERC005')).toBe(true);

    const eng2 = new SimulationEngine();
    eng2.load({
      parts,
      wires: [mkWire('w1', 'u1', 'D1', 'u2', 'D0'), mkWire('w2', 'u1', 'GND1', 'u2', 'GND1')],
      files,
    });
    eng2.start();
    eng2.step(20_000_000);
    expect(eng2.getSnapshot().erc.some((e) => e.code === 'ERC005')).toBe(false);
  });

  it('draws negligible quiescent current on an idle relay-1ch coil instead of constant 71 mA', () => {
    const parts = [mkPart('uno', 'arduino-uno'), mkPart('rel', 'relay-1ch')];
    const wires = [
      mkWire('w1', 'uno', '5V', 'rel', 'VCC'),
      mkWire('w2', 'uno', 'GND1', 'rel', 'GND'),
      mkWire('w3', 'uno', 'D7', 'rel', 'IN'),
    ];
    const eng = new SimulationEngine();
    eng.load({
      parts,
      wires,
      files: [{ name: 'main.cpp', language: 'cpp', content: 'void setup(){pinMode(7,OUTPUT);digitalWrite(7,LOW);} void loop(){delay(50);}' }],
    });
    eng.start();
    eng.step(20_000_000);
    const relBranchOff = eng.getSnapshot().branches.get('rel');
    expect(relBranchOff?.currentMa ?? 0).toBeLessThan(5);
  });

  it('provides human-friendly engineering theory, code walkthrough & experiments for all 19 templates', () => {
    expect(PROJECT_TEMPLATES.length).toBeGreaterThanOrEqual(22);
    for (const tpl of PROJECT_TEMPLATES) {
      expect(tpl.guide, `missing guide for ${tpl.id}`).toBeDefined();
      expect(tpl.guide?.theoryTr?.length ?? 0, `missing theoryTr for ${tpl.id}`).toBeGreaterThan(30);
      expect(tpl.guide?.theoryEn?.length ?? 0, `missing theoryEn for ${tpl.id}`).toBeGreaterThan(30);
      expect(tpl.guide?.codeWalkthroughTr?.length ?? 0, `missing codeWalkthroughTr for ${tpl.id}`).toBeGreaterThan(0);
      expect(tpl.guide?.experimentsTr?.length ?? 0, `missing experimentsTr for ${tpl.id}`).toBeGreaterThan(0);
    }
  });

  it('enforces guest limits (max 10 parts, max 1 MCU, export/save locked) and unlocks everything for members', () => {
    const tenParts: PlacedComponent[] = [
      mkPart('u1', 'arduino-uno'),
      ...Array.from({ length: GUEST_MAX_PARTS - 1 }, (_, i) => mkPart(`r${i}`, 'resistor')),
    ];

    const add11 = checkCanAddParts(null, tenParts, ['led']);
    expect(add11.allowed).toBe(false);
    expect(add11.reason).toBe('part_limit');

    const oneMcu = [mkPart('u1', 'arduino-uno')];
    const addMcu2 = checkCanAddParts(null, oneMcu, ['esp32-devkit']);
    expect(addMcu2.allowed).toBe(false);
    expect(addMcu2.reason).toBe('mcu_limit');
    expect(GUEST_MAX_MCUS).toBe(1);

    expect(checkCanExportOrSave(null, 'export')).toEqual({ allowed: false, reason: 'export_locked' });
    expect(checkCanExportOrSave(null, 'save')).toEqual({ allowed: false, reason: 'save_locked' });

    const member: BackendUser = {
      id: 1,
      email: 'student@uni.edu.tr',
      full_name: 'Test Student',
      role: 'student',
      institution_type: 'university',
    };
    expect(checkCanAddParts(member, tenParts, ['esp32-devkit'])).toEqual({ allowed: true });
    expect(checkCanExportOrSave(member, 'export')).toEqual({ allowed: true });
    expect(checkCanExportOrSave(member, 'save')).toEqual({ allowed: true });
  });
});
