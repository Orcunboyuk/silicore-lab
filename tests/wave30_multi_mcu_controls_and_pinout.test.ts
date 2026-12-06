import { describe, expect, it } from 'vitest';
import { CATALOG_MAP } from '../src/catalog';
import { getPinBusTag, selectPartsInRect } from '../src/components/canvas/WorkbenchCanvas';
import { pruneFilesForDeletedMcus } from '../src/utils/mcuFileCleanup';
import { SimulationEngine } from '../src/sim/SimulationEngine';
import { PROJECT_TEMPLATES } from '../src/templates/projects';
import type { PlacedComponent } from '../src/types/simulator';

describe('Wave 30 — Per-MCU Power/Run Controls, Multi-MCU Isolation, Bus Pin Labels & Hardware Geometry', () => {
  it('isolates an added 2nd ESP32 on esp32-weather-station (no cloned serial output, 0V GND, 3.3V rail, no false ERC009, no D0..D13)', () => {
    const tpl = PROJECT_TEMPLATES.find((t) => t.id === 'esp32-weather-station')!;
    const secondEsp: PlacedComponent = {
      id: 'esp32d1',
      type: 'esp32-devkit',
      x: 700,
      y: 0,
      rotation: 0,
      attrs: { powered: true, mcuRunning: true },
    };
    const parts = [...tpl.parts.map((p) => ({ ...p, attrs: { ...p.attrs } })), secondEsp];
    const eng = new SimulationEngine();
    const diags = eng.load({ parts, wires: tpl.wires, files: tpl.files });
    expect(diags.filter((d) => d.severity === 'error')).toHaveLength(0);

    eng.start();
    for (let i = 0; i < 6; i++) eng.step(50_000_000);
    const snap = eng.getSnapshot();

    // 1st ESP prints telemetry, 2nd blank ESP must NOT clone MCU #1's firmware or print on Serial
    const esp1Tx = snap.serialLines.filter((l) => l.partId === 'esp' && l.dir === 'tx');
    const esp2Tx = snap.serialLines.filter((l) => l.partId === 'esp32d1' && l.dir === 'tx');
    expect(esp1Tx.length).toBeGreaterThan(0);
    expect(esp2Tx.length).toBe(0);

    // 2nd isolated ESP32 ground must be anchored at ~0V and 3V3 rail at ~3.3V (no negative GMIN drift)
    let esp2GndV: number | undefined;
    let esp2V33: number | undefined;
    snap.nodes.forEach((n) => {
      if (n.pins.some((p) => p.partId === 'esp32d1' && p.pinId === 'GND1')) esp2GndV = n.voltage;
      if (n.pins.some((p) => p.partId === 'esp32d1' && p.pinId === '3V3')) esp2V33 = n.voltage;
    });
    expect(esp2GndV).toBeDefined();
    expect(Math.abs(esp2GndV!)).toBeLessThan(0.05);
    expect(esp2V33).toBeGreaterThan(3.2);
    expect(esp2V33).toBeLessThan(3.4);

    // No false ERC009 USB 500 mA warning for two independent USB-powered ESP32 boards
    expect(snap.erc.some((d) => d.code === 'ERC009')).toBe(false);

    // ESP32 Silicon Inspector must not expose bogus Arduino Uno D0..D13 / A0..A7 pins
    const esp1Pins = Object.keys(snap.mcuTelemetry.get('esp')?.pinStates ?? {});
    expect(esp1Pins).not.toContain('D13');
    expect(esp1Pins).not.toContain('A0');
  });

  it('supports independent per-MCU Power OFF/ON and Run/Pause controls', () => {
    const parts: PlacedComponent[] = [
      { id: 'u1', type: 'arduino-uno', x: 0, y: 0, rotation: 0, attrs: { powered: true, mcuRunning: true } },
      { id: 'u2', type: 'arduino-uno', x: 680, y: 0, rotation: 0, attrs: { powered: true, mcuRunning: true } },
    ];
    const files = [
      {
        name: 'u1/sketch.ino',
        language: 'cpp' as const,
        content: 'void setup(){ Serial.begin(115200); pinMode(13, OUTPUT); digitalWrite(13, HIGH); } void loop(){ Serial.println("U1"); delay(40); }',
      },
      {
        name: 'u2/sketch.ino',
        language: 'cpp' as const,
        content: 'void setup(){ Serial.begin(115200); pinMode(13, OUTPUT); digitalWrite(13, HIGH); } void loop(){ Serial.println("U2"); delay(40); }',
      },
    ];

    const eng = new SimulationEngine();
    eng.load({ parts, wires: [], files });
    eng.start();
    for (let i = 0; i < 4; i++) eng.step(30_000_000);

    // Cut power to u2 -> u2 stops printing, 5V rail & D13 drop to 0V, current drops to 0 mA
    eng.setPartAttrs('u2', { powered: false });
    const beforeU1 = eng.getSnapshot().serialLines.filter((l) => l.partId === 'u1').length;
    const beforeU2 = eng.getSnapshot().serialLines.filter((l) => l.partId === 'u2').length;

    for (let i = 0; i < 4; i++) eng.step(30_000_000);
    const snapOff = eng.getSnapshot();
    const afterU1 = snapOff.serialLines.filter((l) => l.partId === 'u1').length;
    const afterU2 = snapOff.serialLines.filter((l) => l.partId === 'u2').length;

    expect(afterU1).toBeGreaterThan(beforeU1);
    expect(afterU2).toBe(beforeU2);
    expect(snapOff.mcuTelemetry.get('u2')?.running).toBe(false);
    expect(snapOff.mcuTelemetry.get('u2')?.pinStates['D13']?.voltage).toBe(0);
    expect(snapOff.branches.get('u2')?.currentMa ?? 0).toBeLessThan(0.1);

    // Pause u1 independently while keeping its power ON
    eng.setPartAttrs('u1', { mcuRunning: false });
    const pausedCountU1 = eng.getSnapshot().serialLines.filter((l) => l.partId === 'u1').length;
    for (let i = 0; i < 4; i++) eng.step(30_000_000);
    const snapPaused = eng.getSnapshot();
    expect(snapPaused.serialLines.filter((l) => l.partId === 'u1').length).toBe(pausedCountU1);
    expect(snapPaused.mcuTelemetry.get('u1')?.running).toBe(false);
    expect(snapPaused.mcuTelemetry.get('u1')?.pinStates['D13']?.voltage).toBeGreaterThan(4.5);

    // Re-power u2 -> cold boot (POR) resumes printing
    eng.setPartAttrs('u2', { powered: true });
    for (let i = 0; i < 4; i++) eng.step(30_000_000);
    expect(eng.getSnapshot().serialLines.filter((l) => l.partId === 'u2').length).toBeGreaterThan(afterU2);
  });

  it('prevents an unwired 2nd MCU from reading another MCU’s DHT22 sensor', () => {
    const tpl = PROJECT_TEMPLATES.find((t) => t.id === 'esp32-weather-station')!;
    const secondEsp: PlacedComponent = {
      id: 'esp2',
      type: 'esp32-devkit',
      x: 700,
      y: 0,
      rotation: 0,
      attrs: { powered: true, mcuRunning: true },
    };
    const parts = [...tpl.parts.map((p) => ({ ...p, attrs: { ...p.attrs } })), secondEsp];
    const files = [
      ...tpl.files,
      {
        name: 'esp2/main.cpp',
        language: 'cpp' as const,
        content: `
          #include <DHT.h>
          DHT dht(4, DHT22);
          void setup() { Serial.begin(115200); dht.begin(); }
          void loop() { Serial.println(dht.readTemperature()); delay(100); }
        `,
      },
    ];
    const eng = new SimulationEngine();
    eng.load({ parts, wires: tpl.wires, files });
    eng.start();
    for (let i = 0; i < 4; i++) eng.step(50_000_000);
    const esp2Out = eng
      .getSnapshot()
      .serialLines.filter((l) => l.partId === 'esp2' && l.dir === 'tx')
      .map((l) => l.text)
      .join('');
    // Unwired esp2 must NOT receive MCU #1's 25.00°C reading
    expect(esp2Out).not.toContain('25.00');
  });

  it('exposes accurate bus pin function labels (SDA, SCL, TX, RX, MOSI, MISO, SCK) across MCUs and aligned component pins', () => {
    const esp = CATALOG_MAP['esp32-devkit'];
    expect(getPinBusTag(esp, esp.pins.find((p) => p.id === 'GPIO21')!)?.detail).toBe('SDA');
    expect(getPinBusTag(esp, esp.pins.find((p) => p.id === 'GPIO22')!)?.detail).toBe('SCL');
    expect(getPinBusTag(esp, esp.pins.find((p) => p.id === 'GPIO1')!)?.detail).toBe('TX');
    expect(getPinBusTag(esp, esp.pins.find((p) => p.id === 'GPIO3')!)?.detail).toBe('RX');
    expect(getPinBusTag(esp, esp.pins.find((p) => p.id === 'GPIO23')!)?.detail).toBe('MOSI');
    expect(getPinBusTag(esp, esp.pins.find((p) => p.id === 'GPIO19')!)?.detail).toBe('MISO');
    expect(getPinBusTag(esp, esp.pins.find((p) => p.id === 'GPIO18')!)?.detail).toBe('SCK');

    const pico = CATALOG_MAP['rpi-pico'];
    expect(getPinBusTag(pico, pico.pins.find((p) => p.id === 'GP0')!)?.detail).toBe('SDA/TX');
    expect(getPinBusTag(pico, pico.pins.find((p) => p.id === 'GP1')!)?.detail).toBe('SCL/RX');

    const stm = CATALOG_MAP['stm32-bluepill'];
    expect(getPinBusTag(stm, stm.pins.find((p) => p.id === 'PB7')!)?.detail).toBe('SDA');
    expect(getPinBusTag(stm, stm.pins.find((p) => p.id === 'PA9')!)?.detail).toBe('TX');

    // Pin geometry alignments
    expect(CATALOG_MAP['seven-seg-1'].pins.find((p) => p.id === 'COM')?.y).toBe(80);
    expect(CATALOG_MAP['level-shifter-4ch'].pins.find((p) => p.id === 'A1')?.x).toBe(0);
    expect(CATALOG_MAP['level-shifter-4ch'].pins.find((p) => p.id === 'B1')?.x).toBe(100);
    for (const tid of ['npn-2n2222', 'pnp-2n2907', 'nmos-irf540n', 'pmos-irf9540']) {
      for (const pin of CATALOG_MAP[tid].pins) {
        expect(pin.y).toBe(60);
      }
    }
  });

  it('reports 0.50 mA (not double-counted 1.00 mA) on a 10kΩ potentiometer at 5V and omits builtin constants from registers', () => {
    const parts: PlacedComponent[] = [
      { id: 'uno', type: 'arduino-uno', x: 0, y: 0, rotation: 0, attrs: { powered: true, mcuRunning: true } },
      { id: 'pot', type: 'potentiometer', x: 680, y: 0, rotation: 0, attrs: { position: 50, resistanceOhm: 10000 } },
    ];
    const wires = [
      { id: 'w1', from: { partId: 'uno', pinId: '5V' }, to: { partId: 'pot', pinId: 'VCC' }, color: '#ef4444' },
      { id: 'w2', from: { partId: 'uno', pinId: 'GND1' }, to: { partId: 'pot', pinId: 'GND' }, color: '#111111' },
    ];
    const eng = new SimulationEngine();
    eng.load({
      parts,
      wires,
      files: [{ name: 'sketch.ino', language: 'cpp', content: 'int counter = 7; void setup(){} void loop(){ counter++; delay(100); }' }],
    });
    eng.start();
    eng.step(20_000_000);
    const snap = eng.getSnapshot();
    const potBranch = snap.branches.get('pot');
    expect(potBranch?.currentMa).toBeCloseTo(0.5, 1);
    expect(potBranch?.powerMw).toBeCloseTo(2.5, 1);

    const regs = snap.mcuTelemetry.get('uno')?.registers ?? {};
    expect(regs.INPUT).toBeUndefined();
    expect(regs.OUTPUT).toBeUndefined();
    expect(regs.PI).toBeUndefined();
    expect(regs.NEO_GRB).toBeUndefined();
    expect(regs.counter).toBeGreaterThanOrEqual(7);
  });

  it('matches authentic physical pinouts with zero duplicate pin coordinates across all 16 MCU boards', () => {
    const mcus = Object.values(CATALOG_MAP).filter((d) => d.category === 'mcu');
    expect(mcus.length).toBeGreaterThanOrEqual(16);

    for (const mcu of mcus) {
      const coords = new Set<string>();
      for (const p of mcu.pins) {
        const key = `${p.x},${p.y}`;
        expect(coords.has(key), `Duplicate pin coordinate ${key} on ${mcu.type} (${p.id})`).toBe(false);
        coords.add(key);
        expect(p.x).toBeGreaterThanOrEqual(0);
        expect(p.x).toBeLessThanOrEqual(mcu.width);
        expect(p.y).toBeGreaterThanOrEqual(0);
        expect(p.y).toBeLessThanOrEqual(mcu.height);
      }
    }

    // Arduino Uno R3: SCL/SDA top-left, D0 top-right; IOREF..VIN bottom-left, A0..A5 bottom-right
    const uno = CATALOG_MAP['arduino-uno'];
    expect(uno.pins.find((p) => p.id === 'SCL')!.y).toBe(0);
    expect(uno.pins.find((p) => p.id === 'D13')!.x).toBeLessThan(uno.pins.find((p) => p.id === 'D0')!.x);
    expect(uno.pins.find((p) => p.id === '5V')!.x).toBeLessThan(uno.pins.find((p) => p.id === 'A0')!.x);

    // Arduino Nano V3: 2x15 header (D12..D1 top, D13..VIN bottom)
    const nano = CATALOG_MAP['arduino-nano'];
    expect(nano.pins.length).toBe(30);
    expect(nano.pins.find((p) => p.id === 'D12')!.y).toBe(0);
    expect(nano.pins.find((p) => p.id === 'D13')!.y).toBe(nano.height);

    // ATtiny85 DIP-8: right column top-to-bottom is VCC (8), PB2 (7), PB1 (6), PB0 (5)
    const tiny = CATALOG_MAP['attiny85'];
    expect(tiny.pins.find((p) => p.id === 'VCC')!.y).toBeLessThan(tiny.pins.find((p) => p.id === 'PB2')!.y);
    expect(tiny.pins.find((p) => p.id === 'PB2')!.y).toBeLessThan(tiny.pins.find((p) => p.id === 'PB1')!.y);
    expect(tiny.pins.find((p) => p.id === 'PB1')!.y).toBeLessThan(tiny.pins.find((p) => p.id === 'PB0')!.y);

    // ESP32-DevKitC V4: authentic 38 pins (19 left + 19 right), no non-existent GPIO20/24/28..31
    const esp32 = CATALOG_MAP['esp32-devkit'];
    expect(esp32.pins.length).toBe(38);
    expect(esp32.pins.some((p) => p.id === 'GPIO20')).toBe(false);
    expect(esp32.pins.find((p) => p.id === '3V3')!.x).toBe(0);
    expect(esp32.pins.find((p) => p.id === 'GPIO23')!.x).toBe(esp32.width);

    // ESP32-S3 (44 pins), ESP32-C3 SuperMini (16 pins), NodeMCU v3 (30 pins)
    expect(CATALOG_MAP['esp32-s3'].pins.length).toBe(44);
    expect(CATALOG_MAP['esp32-c3'].pins.length).toBe(16);
    expect(CATALOG_MAP['esp8266-nodemcu'].pins.length).toBe(30);

    // Raspberry Pi Pico & Pico W: authentic 40-pin DIP (20 left + 20 right), VBUS top-right
    for (const id of ['rpi-pico', 'rpi-pico-w']) {
      const pico = CATALOG_MAP[id];
      expect(pico.pins.length).toBe(40);
      expect(pico.pins.find((p) => p.id === 'GP0')!.x).toBe(0);
      expect(pico.pins.find((p) => p.id === 'VBUS')!.x).toBe(pico.width);
      expect(pico.pins.find((p) => p.id === 'VBUS')!.y).toBe(35);
    }

    // STM32 Blue Pill & Black Pill: authentic 40-pin layout (20 left + 20 right)
    expect(CATALOG_MAP['stm32-bluepill'].pins.length).toBe(40);
    expect(CATALOG_MAP['stm32-blackpill'].pins.length).toBe(40);
    expect(CATALOG_MAP['stm32-bluepill'].pins.find((p) => p.id === 'PC13')!.x).toBe(0);
    expect(CATALOG_MAP['stm32-bluepill'].pins.find((p) => p.id === 'PB6')!.x).toBe(CATALOG_MAP['stm32-bluepill'].width);

    // Teensy 4.1: authentic 2x24 PJRC layout
    expect(CATALOG_MAP['teensy-41'].pins.length).toBe(48);
  });

  it('selectPartsInRect accurately selects all intersecting components regardless of drag direction', () => {
    const parts: PlacedComponent[] = [
      { id: 'uno', type: 'arduino-uno', x: 0, y: 0, rotation: 0, attrs: {} },
      { id: 'r1', type: 'resistor', x: 700, y: 50, rotation: 0, attrs: {} },
      { id: 'led1', type: 'led', x: 820, y: 120, rotation: 0, attrs: {} },
      { id: 'far', type: 'dht22', x: 1400, y: 800, rotation: 0, attrs: {} },
    ];
    // Drag top-left to bottom-right covering r1 & led1
    const hit1 = selectPartsInRect(parts, { minX: 680, minY: 20, maxX: 900, maxY: 220 });
    expect(hit1).toEqual(['r1', 'led1']);
    // Reverse drag bottom-right to top-left covering uno & r1
    const hit2 = selectPartsInRect(parts, { minX: 730, minY: 100, maxX: 500, maxY: 20 });
    expect(hit2).toEqual(['uno', 'r1']);
    // Empty space drag selects nothing
    expect(selectPartsInRect(parts, { minX: 1000, minY: 400, maxX: 1100, maxY: 500 })).toEqual([]);
  });

  it('pruneFilesForDeletedMcus removes deleted MCU sketches and preserves unrelated or remaining MCU sketches', () => {
    const parts: PlacedComponent[] = [
      { id: 'uno', type: 'arduino-uno', x: 0, y: 0, rotation: 0, attrs: {} },
      { id: 'esp1', type: 'esp32-devkit', x: 700, y: 0, rotation: 0, attrs: {} },
      { id: 'oled', type: 'oled-ssd1306', x: 1100, y: 0, rotation: 0, attrs: {} },
    ];
    const files = [
      { name: 'sketch.ino', language: 'cpp' as const, content: 'void setup(){}' },
      { name: 'esp1/main.cpp', language: 'cpp' as const, content: 'void setup(){}' },
    ];

    // Deleting a non-MCU part touches nothing
    expect(pruneFilesForDeletedMcus(parts, new Set(['oled']), files)).toEqual(files);

    // Deleting secondary MCU removes only esp1/main.cpp
    expect(pruneFilesForDeletedMcus(parts, new Set(['esp1']), files).map((f) => f.name)).toEqual(['sketch.ino']);

    // Deleting primary MCU when secondary has scoped file removes orphaned sketch.ino
    expect(pruneFilesForDeletedMcus(parts, new Set(['uno']), files).map((f) => f.name)).toEqual(['esp1/main.cpp']);

    // Deleting all MCUs removes all MCU sketches
    expect(pruneFilesForDeletedMcus(parts, new Set(['uno', 'esp1']), files)).toEqual([]);
  });

  it('bridges Teensy 4.1 BME280 + Serial1 HC-05 wirelessly to ESP32 BluetoothSerial Master without leaking USB Serial', () => {
    const parts: PlacedComponent[] = [
      { id: 'teensy1', type: 'teensy-41', x: 120, y: 100, rotation: 0, attrs: { powered: true, mcuRunning: true } },
      { id: 'bme2801', type: 'bme280', x: 190, y: -70, rotation: 180, attrs: { tempC: 27.5, humidity: 52.0, pressure: 1012.4 } },
      { id: 'hc051', type: 'hc05-bluetooth', x: 140, y: 430, rotation: 0, attrs: {} },
      { id: 'esp32d1', type: 'esp32-devkit', x: 1080, y: -50, rotation: 0, attrs: { powered: true, mcuRunning: true } },
    ];
    const wires = [
      { id: 'w1', from: { partId: 'teensy1', pinId: '3V3' }, to: { partId: 'bme2801', pinId: 'VCC' }, color: '#22c55e' },
      { id: 'w2', from: { partId: 'teensy1', pinId: 'D19' }, to: { partId: 'bme2801', pinId: 'SCL' }, color: '#22c55e' },
      { id: 'w3', from: { partId: 'teensy1', pinId: 'D18' }, to: { partId: 'bme2801', pinId: 'SDA' }, color: '#22c55e' },
      { id: 'w4', from: { partId: 'teensy1', pinId: 'GND1' }, to: { partId: 'bme2801', pinId: 'GND' }, color: '#22c55e' },
      { id: 'w5', from: { partId: 'hc051', pinId: 'VCC' }, to: { partId: 'teensy1', pinId: 'VIN' }, color: '#22c55e' },
      { id: 'w6', from: { partId: 'hc051', pinId: 'GND' }, to: { partId: 'teensy1', pinId: 'GND2' }, color: '#22c55e' },
      { id: 'w7', from: { partId: 'hc051', pinId: 'TXD' }, to: { partId: 'teensy1', pinId: 'D0' }, color: '#22c55e' },
      { id: 'w8', from: { partId: 'hc051', pinId: 'RXD' }, to: { partId: 'teensy1', pinId: 'D1' }, color: '#22c55e' },
    ];
    const teensyCode = `
#include <Wire.h>
#include <Adafruit_BME280.h>
Adafruit_BME280 bme;
void setup() {
  Serial.begin(115200);
  Serial1.begin(9600);
  Wire.begin();
  bme.begin(0x76);
  Serial.println("[TEENSY-TX] READY");
}
void loop() {
  String payload = "T=" + String(bme.readTemperature(), 1) + "C, H=" + String(bme.readHumidity(), 1) + "%";
  Serial1.println(payload);
  Serial.print("[TEENSY-TX] SENT -> ");
  Serial.println(payload);
  delay(500);
}`;
    const espCode = `
#include "BluetoothSerial.h"
BluetoothSerial SerialBT;
void setup() {
  Serial.begin(115200);
  SerialBT.begin("ESP32_Master", true);
  SerialBT.setPin("1234", 4);
}
void loop() {
  if (!SerialBT.connected()) {
    if (SerialBT.connect("HC-05")) {
      Serial.println("[ESP32-RX] CONNECTED");
    } else {
      delay(500);
      return;
    }
  }
  if (SerialBT.available()) {
    String msg = SerialBT.readStringUntil('\\n');
    msg.trim();
    if (msg.length() > 0) {
      Serial.print("[ESP32-RX] GOT <- ");
      Serial.println(msg);
    }
  }
}`;
    const eng = new SimulationEngine();
    const diags = eng.load({
      parts,
      wires,
      files: [
        { name: 'teensy1/main.cpp', language: 'cpp', content: teensyCode },
        { name: 'esp32d1/main.cpp', language: 'cpp', content: espCode },
      ],
    });
    expect(diags.filter((d) => d.severity === 'error')).toEqual([]);
    eng.start();
    for (let i = 0; i < 30; i++) eng.step(50_000_000);
    const snap = eng.getSnapshot();
    expect(snap.erc.filter((e) => e.severity === 'error')).toEqual([]);
    const espOut = snap.serialLines.filter((l) => l.partId === 'esp32d1').map((l) => l.text).join('');
    expect(espOut).toContain('[ESP32-RX] CONNECTED');
    expect(espOut).toContain('[ESP32-RX] GOT <- T=27.5C, H=52.0%');
    // Teensy USB Serial debug log must NOT leak over Serial1/HC-05 to ESP32
    expect(espOut).not.toContain('[TEENSY-TX]');
  });
});
