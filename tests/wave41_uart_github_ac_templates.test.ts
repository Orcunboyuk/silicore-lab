import { describe, expect, it } from 'vitest';
import { COMPONENT_CATALOG } from '../src/catalog';
import { getComponentDatasheet } from '../src/catalog/datasheets';
import { SimulationEngine } from '../src/sim/SimulationEngine';
import { PROJECT_TEMPLATES } from '../src/templates/projects';
import type { PlacedComponent, WireConnection } from '../src/types/simulator';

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

describe('Wave 41 — Dual-MCU UART, Real GitHub Sketches, AC Func Gen, ACS712 MNA & 22 Templates', () => {
  it('enforces TX->RX crossover and common GND for hardware MCU-to-MCU UART', () => {
    const txSketch = `
void setup() {
  Serial.begin(115200);
  Serial.println("HELLO_UART");
}
void loop() { delay(50); }
`;
    const rxSketch = `
void setup() { Serial.begin(115200); }
void loop() {
  if (Serial.available()) {
    String s = Serial.readStringUntil('\\n');
    s.trim();
    if (s == "HELLO_UART") Serial.println("GOT_IT");
  }
  delay(10);
}
`;
    const parts = [mkPart('u1', 'arduino-uno'), mkPart('u2', 'arduino-nano')];
    const files = [
      { name: 'u1/main.cpp', language: 'cpp' as const, content: txSketch },
      { name: 'u2/main.cpp', language: 'cpp' as const, content: rxSketch },
    ];

    // 1. Wrong wiring (TX->TX) even with GND -> must NOT deliver
    const engBadPin = new SimulationEngine();
    engBadPin.load({
      parts,
      wires: [mkWire('w1', 'u1', 'D1', 'u2', 'D1'), mkWire('w2', 'u1', 'GND1', 'u2', 'GND1')],
      files,
    });
    engBadPin.start();
    for (let i = 0; i < 6; i++) engBadPin.step(20_000_000);
    expect(engBadPin.getSnapshot().serialLines.map((l) => l.text).join('')).not.toContain('GOT_IT');

    // 2. Missing common GND (TX->RX only) -> must NOT deliver + ERC005
    const engNoGnd = new SimulationEngine();
    engNoGnd.load({
      parts,
      wires: [mkWire('w1', 'u1', 'D1', 'u2', 'D0')],
      files,
    });
    engNoGnd.start();
    for (let i = 0; i < 6; i++) engNoGnd.step(20_000_000);
    const snapNoGnd = engNoGnd.getSnapshot();
    expect(snapNoGnd.serialLines.map((l) => l.text).join('')).not.toContain('GOT_IT');
    expect(snapNoGnd.erc.some((e) => e.code === 'ERC005')).toBe(true);

    // 3. Proper TX->RX + common GND -> MUST deliver cleanly
    const engOk = new SimulationEngine();
    engOk.load({
      parts,
      wires: [mkWire('w1', 'u1', 'D1', 'u2', 'D0'), mkWire('w2', 'u1', 'GND1', 'u2', 'GND1')],
      files,
    });
    engOk.start();
    for (let i = 0; i < 6; i++) engOk.step(20_000_000);
    expect(engOk.getSnapshot().serialLines.map((l) => l.text).join('')).toContain('GOT_IT');
  });

  it('runs real GitHub C++ sketches: AVR direct DDRB/PORTB registers, ESP32 Preferences NVS, EEPROM.put/get', () => {
    // 1. Classic GitHub AVR direct register blink (DDRB |= (1<<5); PORTB |= (1<<5); -> D13 = 5V)
    const avrEng = new SimulationEngine();
    avrEng.load({
      parts: [mkPart('uno', 'arduino-uno'), mkPart('r1', 'resistor', { resistanceOhm: 1000 })],
      wires: [mkWire('w1', 'uno', 'D13', 'r1', 'P1'), mkWire('w2', 'r1', 'P2', 'uno', 'GND1')],
      files: [
        {
          name: 'main.cpp',
          language: 'cpp',
          content: `
void setup() {
  DDRB |= (1 << 5);
  PORTB |= (1 << 5);
}
void loop() { delay(50); }
`,
        },
      ],
    });
    avrEng.start();
    for (let i = 0; i < 3; i++) avrEng.step(10_000_000);
    let vD13 = 0;
    for (const n of avrEng.getSnapshot().nodes.values()) {
      if (n.pins.some((p) => p.partId === 'uno' && p.pinId === 'D13')) vD13 = n.voltage;
    }
    expect(vD13).toBeGreaterThan(4.5);

    // 2. Real GitHub ESP32 Preferences + ESP.getCpuFreqMHz() + EEPROM.put/get
    const espEng = new SimulationEngine();
    espEng.load({
      parts: [mkPart('esp', 'esp32-devkit')],
      wires: [],
      files: [
        {
          name: 'main.cpp',
          language: 'cpp',
          content: `
#include <Preferences.h>
#include <EEPROM.h>
Preferences prefs;
void setup() {
  Serial.begin(115200);
  prefs.begin("lab", false);
  prefs.putInt("bootCount", 42);
  EEPROM.put(0, 99);
  int e = EEPROM.get(0, e);
  Serial.print("NVS="); Serial.print(prefs.getInt("bootCount", 0));
  Serial.print(" EEP="); Serial.print(e);
  Serial.print(" MHZ="); Serial.println(ESP.getCpuFreqMHz());
}
void loop() { delay(50); }
`,
        },
      ],
    });
    espEng.start();
    for (let i = 0; i < 4; i++) espEng.step(20_000_000);
    const out = espEng.getSnapshot().serialLines.map((l) => l.text).join('');
    expect(out).toContain('NVS=42');
    expect(out).toContain('EEP=99');
    expect(out).toContain('MHZ=240');
  });

  it('generates true AC sine wave on ac-source and measures live MNA current on ACS712 IP+/IP-', () => {
    // 1. AC 10Hz ±5V sine wave oscillates positive and negative
    const acEng = new SimulationEngine();
    acEng.load({
      parts: [
        mkPart('ac', 'ac-source', { waveform: 'sine', freqHz: 10, vPeak: 5, dcOffset: 0 }),
        mkPart('r1', 'resistor', { resistanceOhm: 1000 }),
      ],
      wires: [mkWire('w1', 'ac', '+', 'r1', 'P1'), mkWire('w2', 'ac', '-', 'r1', 'P2')],
      files: [],
    });
    acEng.start();
    const samples: number[] = [];
    for (let i = 0; i < 12; i++) {
      acEng.step(10_000_000); // 10ms steps over 100ms (1 full 10Hz cycle)
      for (const n of acEng.getSnapshot().nodes.values()) {
        if (n.pins.some((p) => p.partId === 'ac' && p.pinId === '+')) samples.push(n.voltage);
      }
    }
    expect(Math.max(...samples)).toBeGreaterThan(3.5);
    expect(Math.min(...samples)).toBeLessThan(-3.5);

    // 2. ACS712 wired in series with a 50 Ohm load (5V / 50 Ohm ≈ 0.10 A; safely within resistor thermal rating)
    const acsEng = new SimulationEngine();
    acsEng.load({
      parts: [
        mkPart('psu', 'bench-psu', { voltage: 5 }),
        mkPart('acs', 'acs712-current'),
        mkPart('load', 'resistor', { resistanceOhm: 50, ratedPowerW: 2 }),
      ],
      wires: [
        mkWire('w1', 'psu', 'V+', 'acs', 'VCC'),
        mkWire('w2', 'psu', 'GND', 'acs', 'GND'),
        mkWire('w3', 'psu', 'V+', 'acs', 'IP+'),
        mkWire('w4', 'acs', 'IP-', 'load', 'P1'),
        mkWire('w5', 'load', 'P2', 'psu', 'GND'),
      ],
      files: [],
    });
    acsEng.start();
    for (let i = 0; i < 3; i++) acsEng.step(10_000_000);
    const vis = acsEng.getSnapshot().visuals.get('acs');
    expect(vis?.textOverlay).toContain('0.10');
  });

  it('runs all 3 brand-new showcase templates cleanly (multi-mcu-uart-bridge, analog-opamp-rectifier-lab, digital-logic-counter-lab)', () => {
    expect(PROJECT_TEMPLATES.length).toBeGreaterThanOrEqual(22);
    expect(COMPONENT_CATALOG.length).toBeGreaterThanOrEqual(143);
    for (const def of COMPONENT_CATALOG) {
      expect(getComponentDatasheet(def.type)?.partNumber.length ?? 0).toBeGreaterThan(0);
    }

    // 1. Dual-MCU UART Bridge (SoftwareSerial PING -> PONG)
    const uartTpl = PROJECT_TEMPLATES.find((t) => t.id === 'multi-mcu-uart-bridge')!;
    const uEng = new SimulationEngine();
    const uDiags = uEng.load({ parts: uartTpl.parts, wires: uartTpl.wires, files: uartTpl.files });
    expect(uDiags.filter((d) => d.severity === 'error')).toHaveLength(0);
    uEng.start();
    for (let i = 0; i < 8; i++) uEng.step(25_000_000);
    const uSnap = uEng.getSnapshot();
    const uLog = uSnap.serialLines.map((l) => l.text).join('');
    expect(uLog).toContain('PONG');
    expect(uSnap.erc.filter((e) => e.severity === 'error')).toHaveLength(0);

    // 2. Analog AC Bridge Rectifier + LM358N 2x Amplifier (Vin=1.5V -> Vout≈3.0V)
    const analogTpl = PROJECT_TEMPLATES.find((t) => t.id === 'analog-opamp-rectifier-lab')!;
    const aEng = new SimulationEngine();
    aEng.load({ parts: analogTpl.parts, wires: analogTpl.wires, files: analogTpl.files });
    aEng.start();
    for (let i = 0; i < 4; i++) aEng.step(15_000_000);
    let oaOut = 0;
    for (const n of aEng.getSnapshot().nodes.values()) {
      if (n.pins.some((p) => p.partId === 'oa1' && p.pinId === 'OUT1')) oaOut = n.voltage;
    }
    expect(oaOut).toBeGreaterThan(2.85);
    expect(oaOut).toBeLessThan(3.15);

    // 3. MCU-free Digital Logic Lab (Clock -> 74HC74 -> CD4017 + Logic Probes)
    const logicTpl = PROJECT_TEMPLATES.find((t) => t.id === 'digital-logic-counter-lab')!;
    const lEng = new SimulationEngine();
    lEng.load({ parts: logicTpl.parts, wires: logicTpl.wires, files: logicTpl.files });
    lEng.start();
    for (let i = 0; i < 6; i++) lEng.step(50_000_000);
    const lSnap = lEng.getSnapshot();
    expect(lSnap.visuals.get('p_clk')?.textOverlay).toMatch(/HIGH|LOW/);
    expect(lSnap.erc.filter((e) => e.severity === 'error')).toHaveLength(0);
  });
});
