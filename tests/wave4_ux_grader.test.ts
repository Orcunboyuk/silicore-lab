import { describe, expect, it } from 'vitest';
import { runAutoGraderScenario } from '../src/sim/grader/AutoGrader';
import { PROJECT_TEMPLATES } from '../src/templates';

describe('Wave 4 — Template AutoGrader Rubrics Verification', () => {
  it('passes sonar-oled-i2c rubric on uno-ultrasonic-oled-buzzer with 100/100', () => {
    const tpl = PROJECT_TEMPLATES.find((t) => t.id === 'uno-ultrasonic-oled-buzzer')!;
    const res = runAutoGraderScenario(tpl.parts, tpl.wires, tpl.files, {
      id: 'sonar-oled-i2c',
      titleTr: 'Sonar + OLED',
      titleEn: 'Sonar + OLED',
      durationMs: 300,
      assertions: [
        { id: 'erc', kind: 'no_erc_errors', descriptionTr: 'ERC', descriptionEn: 'ERC' },
        { id: 'i2c', kind: 'i2c_addr_seen', partId: 'uno', expectedNumber: 0x3c, descriptionTr: '0x3C', descriptionEn: '0x3C' },
      ],
    });
    expect(res.passed).toBe(true);
    expect(res.score).toBe(100);
  });

  it('passes esp32-weather-serial rubric on esp32-weather-station with 100/100', () => {
    const tpl = PROJECT_TEMPLATES.find((t) => t.id === 'esp32-weather-station')!;
    const res = runAutoGraderScenario(tpl.parts, tpl.wires, tpl.files, {
      id: 'esp32-weather-serial',
      titleTr: 'ESP32 Weather',
      titleEn: 'ESP32 Weather',
      durationMs: 250,
      assertions: [
        { id: 'erc', kind: 'no_erc_errors', descriptionTr: 'ERC', descriptionEn: 'ERC' },
        { id: 'ser', kind: 'serial_contains', partId: 'esp', expectedText: 'temp=', descriptionTr: 'temp=', descriptionEn: 'temp=' },
      ],
    });
    expect(res.passed).toBe(true);
    expect(res.score).toBe(100);
  });

  it('passes pico-micropython-i2c rubric on pico-micropython-hub with 100/100', () => {
    const tpl = PROJECT_TEMPLATES.find((t) => t.id === 'pico-micropython-hub')!;
    const res = runAutoGraderScenario(tpl.parts, tpl.wires, tpl.files, {
      id: 'pico-micropython-i2c',
      titleTr: 'Pico I2C',
      titleEn: 'Pico I2C',
      durationMs: 250,
      assertions: [
        { id: 'erc', kind: 'no_erc_errors', descriptionTr: 'ERC', descriptionEn: 'ERC' },
        { id: 'i2c', kind: 'i2c_addr_seen', partId: 'pico', expectedNumber: 0x3c, descriptionTr: '0x3C', descriptionEn: '0x3C' },
      ],
    });
    expect(res.passed).toBe(true);
    expect(res.score).toBe(100);
  });
});
