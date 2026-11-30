import { describe, expect, it } from 'vitest';
import { SimulationEngine } from '../src/sim/SimulationEngine';
import { PROJECT_TEMPLATES } from '../src/templates';

function litPixels(pixels?: Uint8ClampedArray): number {
  if (!pixels) return 0;
  let count = 0;
  for (let i = 0; i < pixels.length; i += 4) {
    if (pixels[i] > 10 || pixels[i + 1] > 10 || pixels[i + 2] > 10) count += 1;
  }
  return count;
}

describe('Wave 3 — Protocol Hygiene, Thermal Scaling, MicroPython & Real Peripherals', () => {
  it('runs all 16 templates without ERC003 errors, false smoke/burnout, or I2C SCAN frame floods', () => {
    for (const tpl of PROJECT_TEMPLATES) {
      const eng = new SimulationEngine();
      const diags = eng.load({ parts: tpl.parts, wires: tpl.wires, files: tpl.files });
      const errors = diags.filter((d) => d.severity === 'error');
      expect(errors, `Template ${tpl.id} compile errors`).toEqual([]);

      eng.running = true;
      for (let i = 0; i < 6; i++) eng.step(50_000_000); // 300ms total
      const snap = eng.getSnapshot();

      const erc3 = snap.erc.filter((e) => e.code === 'ERC003');
      expect(erc3, `Template ${tpl.id} ERC003`).toEqual([]);

      const smokes = Array.from(snap.visuals.values()).filter((v) => v.smoke);
      expect(smokes, `Template ${tpl.id} unexpected smoke`).toEqual([]);

      const scanFrames = snap.protocolFrames.filter((f) => f.summary.includes('I2C SCAN'));
      expect(scanFrames, `Template ${tpl.id} I2C SCAN flood`).toEqual([]);
    }
  }, 20_000);

  it('lights up NeoPixel strip and OLED display on pico-micropython-hub with zero ERC errors', () => {
    const tpl = PROJECT_TEMPLATES.find((t) => t.id === 'pico-micropython-hub')!;
    const eng = new SimulationEngine();
    eng.load({ parts: tpl.parts, wires: tpl.wires, files: tpl.files });
    eng.running = true;
    eng.step(250_000_000);
    const snap = eng.getSnapshot();

    expect(snap.erc.filter((e) => e.severity === 'error')).toEqual([]);

    const strip = snap.visuals.get('strip');
    expect(strip?.leds?.length).toBe(8);
    expect(strip?.leds?.some((l) => l.brightness > 0 && l.color === 'rgb(0,50,0)')).toBe(true);

    const oled = snap.visuals.get('oled');
    expect(litPixels(oled?.pixels)).toBeGreaterThan(20);
  });

  it('drives TM1637 display and NEMA17 stepper on rotary encoder turns in mega-stepper-encoder', () => {
    const tpl = PROJECT_TEMPLATES.find((t) => t.id === 'mega-stepper-encoder')!;
    const eng = new SimulationEngine();
    eng.load({ parts: tpl.parts, wires: tpl.wires, files: tpl.files });
    eng.running = true;
    eng.step(20_000_000);

    // Simulate rotating the encoder step by step through quadrature phases
    for (let s = 1; s <= 4; s++) {
      eng.setPartAttrs('enc', { steps: s, angle: (s * 18) % 360 });
      eng.step(20_000_000);
    }

    const snap = eng.getSnapshot();
    expect(snap.erc.filter((e) => e.code === 'ERC004')).toEqual([]);

    const disp = snap.visuals.get('disp');
    expect(disp?.segments?.some((m) => m > 0)).toBe(true);

    const drv = snap.visuals.get('drv');
    expect(Math.abs(drv?.stepperSteps ?? 0)).toBeGreaterThan(0);
    expect(drv?.smoke).not.toBe(true);
  });

  it('updates Smart Lock LCD initially and unlocks via Keypad click and RFID card tap', () => {
    const tpl = PROJECT_TEMPLATES.find((t) => t.id === 'uno-rfid-smartlock')!;
    const eng = new SimulationEngine();
    eng.load({ parts: tpl.parts, wires: tpl.wires, files: tpl.files });
    eng.running = true;
    eng.step(50_000_000);

    let snap = eng.getSnapshot();
    expect(snap.erc.filter((e) => e.code === 'ERC004')).toEqual([]);
    const initLines = snap.visuals.get('lcd')?.lcdLines?.join(' ') ?? '';
    expect(initLines).toContain('Smart Lock Ready');

    // Tap Keypad '5' without losing LCD state
    eng.setPartAttrs('keypad', { pressedKey: '5' });
    eng.step(30_000_000);
    snap = eng.getSnapshot();
    const afterKeyLines = snap.visuals.get('lcd')?.lcdLines?.join(' ') ?? '';
    expect(afterKeyLines).toContain('Key: 5');

    // Present RFID card and verify Access Granted + servo rotation to 90 deg
    eng.setPartAttrs('rfid', { cardPresent: true });
    eng.step(200_000_000);
    snap = eng.getSnapshot();
    expect(snap.visuals.get('lcd')?.lcdLines?.join(' ')).toContain('Access Granted');
    expect(snap.visuals.get('servo')?.servoAngle ?? 0).toBeGreaterThan(45);
  });

  it('writes GPS + INA219 telemetry logs to Virtual MicroSD in esp32-gps-sd-power', () => {
    const tpl = PROJECT_TEMPLATES.find((t) => t.id === 'esp32-gps-sd-power')!;
    const eng = new SimulationEngine();
    eng.load({ parts: tpl.parts, wires: tpl.wires, files: tpl.files });
    eng.running = true;
    eng.step(100_000_000);
    const snap = eng.getSnapshot();

    expect(snap.erc.filter((e) => e.code === 'ERC004')).toEqual([]);
    expect(snap.sdFiles?.length ?? 0).toBeGreaterThan(0);
    const log = snap.sdFiles?.[0];
    expect(log?.name).toContain('log.txt');
    expect(log?.content).toContain('41.008200,28.978400');
    expect(log?.content).toContain('V,');
  });

  it('rasterizes Adafruit_SSD1306 drawLine, drawRect, fillRect, and drawCircle primitives', () => {
    const eng = new SimulationEngine();
    eng.load({
      parts: [
        { id: 'uno', type: 'arduino-uno', x: 0, y: 0, rotation: 0, attrs: {} },
        { id: 'oled', type: 'oled-ssd1306', x: 300, y: 0, rotation: 0, attrs: {} },
      ],
      wires: [
        { id: 'w1', from: { partId: 'uno', pinId: '5V' }, to: { partId: 'oled', pinId: 'VCC' }, color: '#ef4444' },
        { id: 'w2', from: { partId: 'uno', pinId: 'GND1' }, to: { partId: 'oled', pinId: 'GND' }, color: '#111111' },
        { id: 'w3', from: { partId: 'uno', pinId: 'A4' }, to: { partId: 'oled', pinId: 'SDA' }, color: '#38bdf8' },
        { id: 'w4', from: { partId: 'uno', pinId: 'A5' }, to: { partId: 'oled', pinId: 'SCL' }, color: '#eab308' },
      ],
      files: [
        {
          name: 'sketch.ino',
          language: 'cpp',
          content: `#include <Wire.h>
#include <Adafruit_SSD1306.h>
Adafruit_SSD1306 display(128, 64, &Wire, -1);
void setup() {
  display.begin(SSD1306_SWITCHCAPVCC, 0x3C);
  display.clearDisplay();
  display.drawLine(0, 0, 40, 20, WHITE);
  display.drawRect(50, 5, 20, 12, WHITE);
  display.fillRect(80, 5, 10, 10, WHITE);
  display.drawCircle(64, 42, 12, WHITE);
  display.display();
}
void loop() {}`,
        },
      ],
    });
    eng.running = true;
    eng.step(20_000_000);
    const snap = eng.getSnapshot();
    const pixels = snap.visuals.get('oled')?.pixels;
    expect(litPixels(pixels)).toBeGreaterThan(220);
  });

  it('supports DallasTemperature DS18B20 custom attribute reading via OneWire hook', () => {
    const eng = new SimulationEngine();
    eng.load({
      parts: [
        { id: 'uno', type: 'arduino-uno', x: 0, y: 0, rotation: 0, attrs: {} },
        { id: 'ds', type: 'ds18b20', x: 300, y: 0, rotation: 0, attrs: { temperature: 37.5 } },
      ],
      wires: [
        { id: 'w1', from: { partId: 'uno', pinId: '5V' }, to: { partId: 'ds', pinId: 'VDD' }, color: '#ef4444' },
        { id: 'w2', from: { partId: 'uno', pinId: 'GND1' }, to: { partId: 'ds', pinId: 'GND' }, color: '#111111' },
        { id: 'w3', from: { partId: 'uno', pinId: 'D2' }, to: { partId: 'ds', pinId: 'DQ' }, color: '#22c55e' },
      ],
      files: [
        {
          name: 'sketch.ino',
          language: 'cpp',
          content: `#include <OneWire.h>
#include <DallasTemperature.h>
OneWire oneWire(2);
DallasTemperature sensors(&oneWire);
void setup() {
  Serial.begin(115200);
  sensors.begin();
}
void loop() {
  sensors.requestTemperatures();
  Serial.println(sensors.getTempCByIndex(0));
  delay(1000);
}`,
        },
      ],
    });
    eng.running = true;
    eng.step(20_000_000);
    const snap = eng.getSnapshot();
    const out = snap.serialLines.map((l) => l.text).join('');
    expect(out).toContain('37.50');
  });
});
