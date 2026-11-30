import { describe, expect, it } from 'vitest';
import { CATALOG_MAP } from '../src/catalog';
import { SimulationEngine } from '../src/sim/SimulationEngine';
import { PROJECT_TEMPLATES } from '../src/templates';

const WAVE7_SVG_COMPONENTS = [
  'pir-hcsr501',
  'joystick-2axis',
  'ldr',
  'mq2-gas',
  'mq135-air',
  'ds3231-rtc',
  'ds18b20',
  'ir-receiver',
  'hc05-bluetooth',
  'nrf24l01',
  'soil-moisture',
  'flame-sensor',
  'hx711-loadcell',
] as const;

describe('Wave 7 — Extended Hardware Catalog & Live GPIO Snapshot Verification', () => {
  it('defines valid dimensions and in-bounds pin coordinates for all 13 newly illustrated components', () => {
    for (const type of WAVE7_SVG_COMPONENTS) {
      const def = CATALOG_MAP[type];
      expect(def, `Missing catalog item ${type}`).toBeDefined();
      expect(def.width).toBeGreaterThanOrEqual(40);
      expect(def.height).toBeGreaterThanOrEqual(40);
      expect(def.pins.length).toBeGreaterThanOrEqual(2);
      for (const pin of def.pins) {
        expect(pin.x).toBeGreaterThanOrEqual(0);
        expect(pin.x).toBeLessThanOrEqual(def.width);
        expect(pin.y).toBeGreaterThanOrEqual(0);
        expect(pin.y).toBeLessThanOrEqual(def.height);
      }
    }
  });

  it('populates MCU pinStates and electrical nodes for live GPIO matrix readout', () => {
    const tpl = PROJECT_TEMPLATES.find((t) => t.id === 'uno-ultrasonic-oled-buzzer')!;
    const engine = new SimulationEngine();
    engine.load({ parts: tpl.parts, wires: tpl.wires, files: tpl.files });
    engine.start();
    for (let i = 0; i < 6; i++) engine.step(50_000_000);
    const snap = engine.getSnapshot();

    const unoTel = snap.mcuTelemetry.get('uno');
    expect(unoTel).toBeDefined();
    expect(Object.keys(unoTel!.pinStates).length).toBeGreaterThan(0);

    let mappedPins = 0;
    snap.nodes.forEach((node) => {
      for (const ep of node.pins) {
        if (ep.partId === 'uno' && Number.isFinite(node.voltage)) {
          mappedPins += 1;
        }
      }
    });
    expect(mappedPins).toBeGreaterThanOrEqual(4);
  });
});
