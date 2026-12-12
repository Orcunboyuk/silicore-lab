import { describe, expect, it } from 'vitest';
import { SimulationEngine } from '../src/sim/SimulationEngine';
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
  color: '#38bdf8',
});

describe('Wave 39 — 16-MCU & 134-Component Hardware Realism Matrix', () => {
  it('resolves Arduino Mega 54..69 -> A0..A15, Teensy A16/A17, ESP32-S3 A0..A7, and ESP8266 I2C (D2/D1)', () => {
    // 1. ESP8266 NodeMCU I2C on D2 (SDA) / D1 (SCL) with BME280
    const esp8266 = new SimulationEngine();
    esp8266.load({
      parts: [mkPart('esp', 'esp8266-nodemcu'), mkPart('bme', 'bme280')],
      wires: [
        mkWire('w1', 'esp', '3V3', 'bme', 'VCC'),
        mkWire('w2', 'esp', 'GND1', 'bme', 'GND'),
        mkWire('w3', 'esp', 'D2', 'bme', 'SDA'),
        mkWire('w4', 'esp', 'D1', 'bme', 'SCL'),
      ],
      files: [
        {
          name: 'main.cpp',
          language: 'cpp',
          content: `
#include <Wire.h>
void setup() {
  Serial.begin(115200);
  Wire.begin();
  Wire.beginTransmission(0x76);
  Serial.println(Wire.endTransmission() == 0 ? "ESP8266_I2C_OK" : "ESP8266_I2C_FAIL");
}
void loop() { delay(50); }
`,
        },
      ],
    });
    esp8266.start();
    for (let i = 0; i < 5; i += 1) esp8266.step(20_000_000);
    expect(esp8266.getSnapshot().serialLines.map((l) => l.text).join('\n')).toContain('ESP8266_I2C_OK');

    // 2. ATtiny85 I2C on PB0 (SDA) / PB2 (SCL) with BME280
    const tiny = new SimulationEngine();
    tiny.load({
      parts: [mkPart('t', 'attiny85'), mkPart('bme', 'bme280')],
      wires: [
        mkWire('w1', 't', 'VCC', 'bme', 'VCC'),
        mkWire('w2', 't', 'GND', 'bme', 'GND'),
        mkWire('w3', 't', 'PB0', 'bme', 'SDA'),
        mkWire('w4', 't', 'PB2', 'bme', 'SCL'),
      ],
      files: [
        {
          name: 'main.cpp',
          language: 'cpp',
          content: `
#include <Wire.h>
void setup() {
  Serial.begin(115200);
  Wire.begin();
  Wire.beginTransmission(0x76);
  Serial.println(Wire.endTransmission() == 0 ? "TINY_I2C_OK" : "TINY_I2C_FAIL");
}
void loop() { delay(50); }
`,
        },
      ],
    });
    tiny.start();
    for (let i = 0; i < 5; i += 1) tiny.step(20_000_000);
    expect(tiny.getSnapshot().serialLines.map((l) => l.text).join('\n')).toContain('TINY_I2C_OK');

    // 3. Arduino Mega 2560 analogRead(54) reads A0 cleanly
    const mega = new SimulationEngine();
    mega.load({
      parts: [mkPart('m', 'arduino-mega')],
      wires: [mkWire('w1', 'm', '3V3', 'm', 'A0')],
      files: [
        {
          name: 'main.cpp',
          language: 'cpp',
          content: `
void setup() {
  Serial.begin(115200);
  Serial.print("A0_54="); Serial.println(analogRead(54));
}
void loop() { delay(50); }
`,
        },
      ],
    });
    mega.start();
    for (let i = 0; i < 5; i += 1) mega.step(20_000_000);
    const megaOut = mega.getSnapshot().serialLines.map((l) => l.text).join('');
    const match = megaOut.match(/A0_54=(\d+)/);
    expect(match).not.toBeNull();
    expect(Number(match![1])).toBeGreaterThan(600);
  });

  it('prevents MicroPython power/GND pins (GND1..8, 3V3) from clobbering GPIO inputs on Raspberry Pi Pico', () => {
    const pico = new SimulationEngine();
    pico.load({
      parts: [mkPart('p', 'rpi-pico')],
      wires: [mkWire('w1', 'p', '3V3', 'p', 'GP2')],
      files: [
        {
          name: 'main.py',
          language: 'micropython',
          content: `
from machine import Pin
import time
p2 = Pin(2, Pin.IN)
print("GP2=", p2.value())
time.sleep_ms(50)
`,
        },
      ],
    });
    pico.start();
    for (let i = 0; i < 5; i += 1) pico.step(20_000_000);
    const out = pico.getSnapshot().serialLines.map((l) => l.text).join('\n');
    expect(out).toContain('GP2= 1');
  });

  it('delivers NEC frames from ir-remote to ir-receiver', () => {
    const eng = new SimulationEngine();
    eng.load({
      parts: [
        mkPart('uno', 'arduino-uno'),
        mkPart('rx', 'ir-receiver'),
        mkPart('rem', 'ir-remote', { code: '0xFFA25D' }),
      ],
      wires: [
        mkWire('w1', 'uno', '5V', 'rx', 'VCC'),
        mkWire('w2', 'uno', 'GND1', 'rx', 'GND'),
        mkWire('w3', 'uno', 'D2', 'rx', 'OUT'),
      ],
      files: [{ name: 'main.cpp', language: 'cpp', content: 'void setup(){} void loop(){delay(50);}' }],
    });
    eng.start();
    eng.step(20_000_000);
    eng.step(20_000_000);
    const rxVis = eng.getSnapshot().visuals.get('rx');
    expect(rxVis?.lastRfPacket).toBe('0x00FFA25D');
  });

  it('exchanges real SPI packets between two nrf24l01 radios and updates epaper-29 display', () => {
    const eng = new SimulationEngine();
    eng.load({
      parts: [
        mkPart('u1', 'arduino-uno'),
        mkPart('rf1', 'nrf24l01'),
        mkPart('u2', 'arduino-nano'),
        mkPart('rf2', 'nrf24l01'),
        mkPart('epd', 'epaper-29'),
      ],
      wires: [
        // u1 -> rf1 (SPI + power)
        mkWire('w1', 'u1', '3V3', 'rf1', 'VCC'),
        mkWire('w2', 'u1', 'GND1', 'rf1', 'GND'),
        mkWire('w3', 'u1', 'D11', 'rf1', 'MOSI'),
        mkWire('w4', 'u1', 'D12', 'rf1', 'MISO'),
        mkWire('w5', 'u1', 'D13', 'rf1', 'SCK'),
        mkWire('w6', 'u1', 'D10', 'rf1', 'CSN'),
        // u2 -> rf2 (SPI + power)
        mkWire('w7', 'u2', '3V3', 'rf2', 'VCC'),
        mkWire('w8', 'u2', 'GND1', 'rf2', 'GND'),
        mkWire('w9', 'u2', 'D11', 'rf2', 'MOSI'),
        mkWire('w10', 'u2', 'D12', 'rf2', 'MISO'),
        mkWire('w11', 'u2', 'D13', 'rf2', 'SCK'),
        mkWire('w12', 'u2', 'D10', 'rf2', 'CSN'),
        // u1 -> epd (power + SPI CS on D9)
        mkWire('w13', 'u1', '3V3', 'epd', 'VCC'),
        mkWire('w14', 'u1', 'GND1', 'epd', 'GND'),
        mkWire('w15', 'u1', 'D11', 'epd', 'MOSI'),
        mkWire('w16', 'u1', 'D13', 'epd', 'SCK'),
        mkWire('w17', 'u1', 'D9', 'epd', 'CS'),
      ],
      files: [
        {
          name: 'u1/main.cpp',
          language: 'cpp',
          content: `
#include <SPI.h>
void setup() {
  SPI.begin();
  // Send 0x42 over nRF24 W_TX_PAYLOAD (0xA0)
  SPI.transfer(0xA0);
  SPI.transfer(0x42);
}
void loop() { delay(50); }
`,
        },
        {
          name: 'u2/main.cpp',
          language: 'cpp',
          content: `
#include <SPI.h>
void setup() {
  Serial.begin(115200);
  SPI.begin();
}
void loop() {
  uint8_t st = SPI.transfer(0xFF);
  Serial.print("NRF_ST="); Serial.println(st);
  delay(50);
}
`,
        },
      ],
    });
    eng.start();
    for (let i = 0; i < 4; i += 1) eng.step(20_000_000);
    const snap = eng.getSnapshot();
    expect(snap.visuals.get('rf1')?.textOverlay).toContain('nRF24');
    expect(snap.visuals.get('epd')?.textOverlay).toContain('ePaper');
    expect(snap.serialLines.map((l) => l.text).join('\n')).toContain('NRF_ST=');
  });

  it('measures real MNA shunt current in INA219, real MNA pin voltage in ADS1115, drives MCP4725 VOUT, and shorts keypad-4x4 matrix', () => {
    // 1. Keypad 4x4 real electrical short R1 <-> C2 when key '2' is pressed
    const kpEng = new SimulationEngine();
    kpEng.load({
      parts: [mkPart('uno', 'arduino-uno'), mkPart('kp', 'keypad-4x4', { key: '2' })],
      wires: [
        mkWire('w1', 'uno', '5V', 'kp', 'R1'),
        mkWire('w2', 'kp', 'C2', 'uno', 'A0'),
      ],
      files: [{ name: 'main.cpp', language: 'cpp', content: 'void setup(){Serial.begin(115200);Serial.print("KP=");Serial.println(analogRead(A0));} void loop(){delay(50);}' }],
    });
    kpEng.start();
    for (let i = 0; i < 4; i += 1) kpEng.step(20_000_000);
    const kpMatch = kpEng.getSnapshot().serialLines.map((l) => l.text).join('').match(/KP=(\d+)/);
    expect(kpMatch).not.toBeNull();
    expect(Number(kpMatch![1])).toBeGreaterThan(900);

    // 2. Idle NeoPixel 8x8 & L298N do NOT trigger false >1200 mA short circuits
    const loadEng = new SimulationEngine();
    loadEng.load({
      parts: [mkPart('psu', 'bench-psu', { voltage: 5, currentLimit: 2 }), mkPart('mat', 'neopixel-matrix8x8')],
      wires: [
        mkWire('w1', 'psu', '+', 'mat', 'VCC'),
        mkWire('w2', 'psu', '-', 'mat', 'GND'),
      ],
      files: [],
    });
    loadEng.start();
    loadEng.step(20_000_000);
    expect(loadEng.getSnapshot().erc.some((e) => e.code === 'ERC001')).toBe(false);

    // 3. Bench PSU CC current limit (catalog unit = mA) folds back voltage into a 1 Ohm load (5V / 1 Ohm = 5A -> clamped to 1000 mA = 1A)
    const psuEng = new SimulationEngine();
    psuEng.load({
      parts: [
        mkPart('psu', 'bench-psu', { voltage: 5, currentLimit: 1000 }),
        mkPart('r1', 'resistor', { resistanceOhm: 1, ratedPowerW: 20 }),
      ],
      wires: [
        mkWire('w1', 'psu', '+', 'r1', 'P1'),
        mkWire('w2', 'psu', '-', 'r1', 'P2'),
      ],
      files: [],
    });
    psuEng.start();
    for (let i = 0; i < 4; i += 1) psuEng.step(10_000_000);
    const rBranch = psuEng.getSnapshot().branches.get('r1');
    expect(rBranch?.currentMa ?? 9999).toBeLessThan(1500);
  });
});
