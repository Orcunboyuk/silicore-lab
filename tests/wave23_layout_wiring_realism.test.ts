import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { CATALOG_MAP } from '../src/catalog';
import { getPartBounds } from '../src/components/canvas/WorkbenchCanvas';
import { HardwareBodySvg } from '../src/components/canvas/HardwareSvgAssets';
import { PROJECT_TEMPLATES } from '../src/templates/projects';

describe('Wave 23 — Board Spacing, Visible Wires & Full Manufacturer Model Numbers', () => {
  it('ensures zero overlapping or crowded component boxes across all 16 templates', () => {
    for (const tpl of PROJECT_TEMPLATES) {
      for (let i = 0; i < tpl.parts.length; i++) {
        const a = tpl.parts[i];
        const da = CATALOG_MAP[a.type];
        expect(da, `Missing catalog def for ${a.type}`).toBeTruthy();
        const ba = getPartBounds(a, da);
        for (let j = i + 1; j < tpl.parts.length; j++) {
          const b = tpl.parts[j];
          const db = CATALOG_MAP[b.type];
          expect(db, `Missing catalog def for ${b.type}`).toBeTruthy();
          const bb = getPartBounds(b, db);
          const gapX = Math.max(bb.minX - ba.maxX, ba.minX - bb.maxX);
          const gapY = Math.max(bb.minY - ba.maxY, ba.minY - bb.maxY);
          expect(
            gapX >= 50 || gapY >= 40,
            `${tpl.id}: ${a.id} and ${b.id} too close gap=(${gapX}, ${gapY})`,
          ).toBe(true);
        }
      }
    }
  });

  it('ensures every template wire resolves valid pins and uses contrast-visible colors', () => {
    for (const tpl of PROJECT_TEMPLATES) {
      const defsByPart = new Map(tpl.parts.map((p) => [p.id, CATALOG_MAP[p.type]]));
      for (const wire of tpl.wires) {
        const fromDef = defsByPart.get(wire.from.partId);
        const toDef = defsByPart.get(wire.to.partId);
        expect(fromDef?.pins.some((p) => p.id === wire.from.pinId), `${tpl.id}:${wire.id} from pin missing`).toBe(true);
        expect(toDef?.pins.some((p) => p.id === wire.to.pinId), `${tpl.id}:${wire.id} to pin missing`).toBe(true);
        expect(['#111111', '#000000']).not.toContain(wire.color.toLowerCase());
      }
    }
  });

  it('renders full manufacturer part numbers across MCU, GPS, MicroSD, INA219, and IC SVGs', () => {
    const expectations: Array<[string, string[]]> = [
      ['esp32-devkit', ['ESP32-WROOM-32', 'ESP32-DevKitC V4', 'CP2102', 'AMS1117-3.3']],
      ['gps-neo6m', ['u-blox NEO-6M-0-001', 'GY-NEO6MV2']],
      ['microsd-card', ['MicroSD SPI · 74LVC125A']],
      ['ina219', ['TI INA219B · 0x40', 'R100']],
      ['arduino-uno', ['ARDUINO UNO R3 · ATmega328P-PU']],
      ['stm32-bluepill', ['STM32F103C8T6']],
      ['rpi-pico', ['RP2040', 'SC0915']],
      ['ic-555', ['TI NE555P']],
      ['ic-74hc595', ['SN74HC595N']],
    ];

    for (const [type, expectedTexts] of expectations) {
      const def = CATALOG_MAP[type];
      expect(def, `Missing catalog def for ${type}`).toBeTruthy();
      const markup = renderToStaticMarkup(
        React.createElement(
          'svg',
          null,
          React.createElement(HardwareBodySvg, {
            part: { id: `test-${type}`, type, x: 0, y: 0, rotation: 0, attrs: {} },
            def,
          }),
        ),
      );
      for (const txt of expectedTexts) {
        expect(markup, `SVG for ${type} missing "${txt}"`).toContain(txt);
      }
    }
  });
});
