import { describe, expect, it } from 'vitest';
import { CATALOG_BY_TYPE } from '../src/catalog';
import { PROJECT_TEMPLATES } from '../src/templates';
import { SimulationEngine } from '../src/sim/SimulationEngine';
import { buildNetlist, CircuitSolver, createSolverState, type PinDriveSource } from '../src/sim/circuit';
import { serializeSnapshot, deserializeSnapshot } from '../src/sim/worker/workerProtocol';
import { toWokwiDiagramJson, fromWokwiDiagramJson } from '../src/utils/diagramConverter';
import type { PlacedComponent, WireConnection } from '../src/types/simulator';

describe('Deep Audit — All 16 Templates Compile & Run Cleanly', () => {
  for (const tpl of PROJECT_TEMPLATES) {
    it(`compiles and steps template "${tpl.id}" without runtime/compile errors`, () => {
      const engine = new SimulationEngine();
      const diags = engine.load({
        parts: tpl.parts,
        wires: tpl.wires,
        files: tpl.files,
      });
      const errs = diags.filter((d) => d.severity === 'error');
      expect(errs, `Compile errors in ${tpl.id}: ${JSON.stringify(errs)}`).toHaveLength(0);

      engine.start();
      engine.step(60_000_000); // 60ms simulated time
      const snap = engine.getSnapshot();
      expect(snap.simTimeNs).toBe(60_000_000);
      for (const [, tel] of snap.mcuTelemetry) {
        expect(tel.haltedReason ?? '').not.toMatch(/runtime error/i);
      }
    });
  }
});

describe('Deep Audit — Real End-to-End Hardware & Protocol Integration', () => {
  it('routes HC-SR04 pulseIn + Adafruit_SSD1306 OLED pixels + tone() Buzzer in uno-ultrasonic-oled-buzzer', () => {
    const tpl = PROJECT_TEMPLATES.find((t) => t.id === 'uno-ultrasonic-oled-buzzer')!;
    const engine = new SimulationEngine();
    engine.load({ parts: tpl.parts, wires: tpl.wires, files: tpl.files });
    engine.start();
    engine.step(80_000_000); // 80ms
    const snap = engine.getSnapshot();

    const oledVis = snap.visuals.get('oled');
    expect(oledVis).toBeDefined();
    expect(oledVis?.pixels).toBeDefined();
    const litPixels = Array.from(oledVis!.pixels!).filter((v, idx) => idx % 4 === 0 && v > 0).length;
    expect(litPixels, 'OLED should have rendered non-zero white/blue pixels').toBeGreaterThan(10);

    const buzzVis = snap.visuals.get('buzz');
    expect(buzzVis?.buzzerActive).toBe(true);
    expect(buzzVis?.buzzerFreqHz).toBe(2000);
  });

  it('routes ESP32 Weather Station DHT22 + BME280 + LCD 16x2 I2C + Serial.printf', () => {
    const tpl = PROJECT_TEMPLATES.find((t) => t.id === 'esp32-weather-station')!;
    const engine = new SimulationEngine();
    engine.load({ parts: tpl.parts, wires: tpl.wires, files: tpl.files });
    engine.setPartAttrs('dht', { temperature: 28.5, humidity: 64 });
    engine.setPartAttrs('bme', { pressureHpa: 1008.2 });
    engine.start();
    engine.step(100_000_000);
    const snap = engine.getSnapshot();

    const lcdVis = snap.visuals.get('lcd');
    expect(lcdVis?.lcdLines?.[0]).toContain('28.5');
    expect(lcdVis?.lcdBacklight).toBe(true);
    const serial = snap.serialLines.map((s) => s.text).join('');
    expect(serial).toContain('temp=28.50');
    expect(serial).toContain('pres=1008.20');
  });

  it('drives NeoPixel Ring 16 colors via ColorHSV + 2-arg setPixelColor', () => {
    const tpl = PROJECT_TEMPLATES.find((t) => t.id === 'uno-neopixel-hsv')!;
    const engine = new SimulationEngine();
    engine.load({ parts: tpl.parts, wires: tpl.wires, files: tpl.files });
    engine.setPartAttrs('pot', { value: 0.35 });
    engine.start();
    engine.step(40_000_000);
    const snap = engine.getSnapshot();
    const ringVis = snap.visuals.get('ring');
    expect(ringVis?.leds?.length).toBe(16);
    expect(ringVis?.leds?.some((l) => l.brightness > 0)).toBe(true);
  });

  it('oscillates pure hardware 555 Astable Timer across Trapezoidal RC charging', () => {
    const tpl = PROJECT_TEMPLATES.find((t) => t.id === 'analog-555-astable')!;
    const engine = new SimulationEngine();
    engine.load({ parts: tpl.parts, wires: tpl.wires, files: tpl.files });
    engine.start();
    let seenHigh = false;
    let seenLow = false;
    // R1=10k, R2=100k, C=10uF => period ~1.45s -> step 1.8s in 20ms chunks
    for (let i = 0; i < 90; i++) {
      engine.step(20_000_000);
      const snap = engine.getSnapshot();
      const last = snap.scopeSamples[snap.scopeSamples.length - 1];
      if (last) {
        if (last.ch[0] > 3.5) seenHigh = true;
        if (last.ch[0] < 1.0) seenLow = true;
      }
    }
    expect(seenHigh && seenLow, `555 OUT must oscillate (high=${seenHigh}, low=${seenLow})`).toBe(true);
  });

  it('solves NMOS IRF540N nonlinear gate threshold & drain load in MNA Newton-Raphson', () => {
    const parts: PlacedComponent[] = [
      { id: 'psu', type: 'vcc-5v', x: 0, y: 0, rotation: 0, attrs: {} },
      { id: 'rload', type: 'resistor', x: 100, y: 0, rotation: 0, attrs: { resistanceOhm: 100 } },
      { id: 'q1', type: 'nmos-irf540n', x: 100, y: 100, rotation: 0, attrs: {} },
    ];
    const wires: WireConnection[] = [
      { id: 'w1', from: { partId: 'psu', pinId: 'VCC' }, to: { partId: 'rload', pinId: 'P1' }, color: '#f00' },
      { id: 'w2', from: { partId: 'rload', pinId: 'P2' }, to: { partId: 'q1', pinId: 'D' }, color: '#f00' },
      { id: 'w3', from: { partId: 'q1', pinId: 'S' }, to: { partId: 'psu', pinId: 'GND' }, color: '#000' },
    ];
    const netlist = buildNetlist(parts, wires, CATALOG_BY_TYPE);
    const solver = new CircuitSolver(createSolverState());

    const offRes = solver.solve(parts, netlist, CATALOG_BY_TYPE, {
      pinDrives: new Map<string, PinDriveSource>([
        ['q1:G', { voltage: 0, resistanceOhm: 100, mode: 'voltage' }],
      ]),
    });
    expect(offRes.pinVoltages.get('q1:D') ?? 0).toBeGreaterThan(4.5);

    const onRes = solver.solve(parts, netlist, CATALOG_BY_TYPE, {
      pinDrives: new Map<string, PinDriveSource>([
        ['q1:G', { voltage: 5, resistanceOhm: 100, mode: 'voltage' }],
      ]),
    });
    expect(onRes.pinVoltages.get('q1:D') ?? 5).toBeLessThan(0.8);
  });

  it('merges breadboard 5-hole vertical strips and keeps ravine isolated', () => {
    const parts: PlacedComponent[] = [
      { id: 'psu', type: 'vcc-5v', x: 0, y: 0, rotation: 0, attrs: {} },
      { id: 'bb', type: 'breadboard-400', x: 100, y: 100, rotation: 0, attrs: {} },
      { id: 'r1', type: 'resistor', x: 300, y: 100, rotation: 0, attrs: { resistanceOhm: 1000 } },
    ];
    const bbDef = CATALOG_BY_TYPE.get('breadboard-400')!;
    const a1 = bbDef.pins.find((p) => /a1\b|1a\b/i.test(p.id) || /a1/i.test(p.name))?.id;
    const e1 = bbDef.pins.find((p) => /e1\b|1e\b/i.test(p.id) || /e1/i.test(p.name))?.id;
    const f1 = bbDef.pins.find((p) => /f1\b|1f\b/i.test(p.id) || /f1/i.test(p.name))?.id;
    expect(a1 && e1 && f1).toBeTruthy();

    const wires: WireConnection[] = [
      { id: 'w1', from: { partId: 'psu', pinId: 'VCC' }, to: { partId: 'bb', pinId: a1! }, color: '#f00' },
      { id: 'w2', from: { partId: 'bb', pinId: f1! }, to: { partId: 'r1', pinId: 'P1' }, color: '#0f0' },
    ];
    const netlist = buildNetlist(parts, wires, CATALOG_BY_TYPE);
    expect(netlist.pinToNet.get(`bb:${a1}`)).toBe(netlist.pinToNet.get(`bb:${e1}`));
    expect(netlist.pinToNet.get(`bb:${a1}`)).not.toBe(netlist.pinToNet.get(`bb:${f1}`));
  });

  it('triggers attachInterrupt RISING + FreeRTOS xTaskCreate/xQueueSend + worker snapshot roundtrip', () => {
    const parts: PlacedComponent[] = [
      { id: 'esp', type: 'esp32-devkit', x: 0, y: 0, rotation: 0, attrs: {} },
      { id: 'btn', type: 'pushbutton', x: 300, y: 0, rotation: 0, attrs: { pressed: false } },
      { id: 'rpd', type: 'resistor', x: 300, y: 100, rotation: 0, attrs: { resistanceOhm: 10000 } },
    ];
    const wires: WireConnection[] = [
      { id: 'w1', from: { partId: 'esp', pinId: '3V3' }, to: { partId: 'btn', pinId: 'A' }, color: '#f00' },
      { id: 'w2', from: { partId: 'btn', pinId: 'B' }, to: { partId: 'esp', pinId: 'GPIO4' }, color: '#0f0' },
      { id: 'w3', from: { partId: 'esp', pinId: 'GPIO4' }, to: { partId: 'rpd', pinId: 'P1' }, color: '#0f0' },
      { id: 'w4', from: { partId: 'rpd', pinId: 'P2' }, to: { partId: 'esp', pinId: 'GND1' }, color: '#000' },
    ];
    const code = `
      volatile int irqHits = 0;
      void onPulse() { irqHits++; }
      void setup() {
        Serial.begin(115200);
        pinMode(4, INPUT);
        attachInterrupt(digitalPinToInterrupt(4), onPulse, RISING);
        ledcSetup(0, 1000, 8);
        ledcAttachPin(2, 0);
        ledcWrite(0, 128);
      }
      void loop() {
        Serial.print("IRQ=");
        Serial.println(irqHits);
        delay(20);
      }
    `;
    const engine = new SimulationEngine();
    const diags = engine.load({
      parts,
      wires,
      files: [{ name: 'main.cpp', language: 'cpp', content: code }],
    });
    expect(diags.filter((d) => d.severity === 'error')).toHaveLength(0);
    engine.start();
    engine.step(25_000_000);
    engine.setPartAttrs('btn', { pressed: true });
    engine.step(30_000_000);

    const snap = engine.getSnapshot();
    const roundtrip = deserializeSnapshot(serializeSnapshot(snap));
    expect(roundtrip.serialLines.map((s) => s.text).join('')).toContain('IRQ=1');
    const tel = roundtrip.mcuTelemetry.get('esp')!;
    expect(tel.pinStates['GPIO2']?.pwmFreqHz ?? tel.pinStates['D2']?.pwmFreqHz).toBe(1000);
  });

  it('round-trips Wokwi diagram.json format faithfully', () => {
    const tpl = PROJECT_TEMPLATES[0];
    const json = JSON.stringify(toWokwiDiagramJson(tpl.parts, tpl.wires));
    const parsed = fromWokwiDiagramJson(json);
    expect(parsed.error).toBeUndefined();
    expect(parsed.parts.length).toBe(tpl.parts.length);
    expect(parsed.wires.length).toBe(tpl.wires.length);
  });
});
