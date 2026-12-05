import type { ComponentDefinition } from '../types/catalog';
import { MCUS } from './mcus';
import { SENSORS } from './sensors';
import { DISPLAYS_AND_ACTUATORS } from './displaysAndActuators';

/** Exact mapping from Wokwi / common external diagram.json part types to SILICORE catalog IDs. */
export const WOKWI_PART_TYPE_MAP: Record<string, string> = {
  'wokwi-arduino-uno': 'arduino-uno',
  'wokwi-arduino-nano': 'arduino-nano',
  'wokwi-arduino-mega': 'arduino-mega',
  'wokwi-arduino-leonardo': 'arduino-leonardo',
  'wokwi-arduino-promini': 'arduino-promini',
  'wokwi-attiny85': 'attiny85',
  'wokwi-esp32-devkit-v1': 'esp32-devkit',
  'wokwi-esp32-devkit': 'esp32-devkit',
  'wokwi-esp32-s3': 'esp32-s3',
  'wokwi-esp32-c3': 'esp32-c3',
  'wokwi-esp8266': 'esp8266-nodemcu',
  'wokwi-pi-pico': 'rpi-pico',
  'wokwi-raspberry-pi-pico': 'rpi-pico',
  'raspberry-pi-pico': 'rpi-pico',
  'pico': 'rpi-pico',
  'wokwi-pi-pico-w': 'rpi-pico-w',
  'raspberry-pi-pico-w': 'rpi-pico-w',
  'wokwi-stm32-bluepill': 'stm32-bluepill',
  'wokwi-led': 'led',
  'wokwi-rgb-led': 'led-rgb',
  'wokwi-led-bar-graph': 'led-bargraph',
  'wokwi-resistor': 'resistor',
  'wokwi-pushbutton': 'pushbutton',
  'wokwi-slide-switch': 'slide-switch',
  'wokwi-dip-switch-8': 'dip-switch-4',
  'wokwi-potentiometer': 'potentiometer',
  'wokwi-slide-potentiometer': 'slide-pot',
  'wokwi-servo': 'servo-sg90',
  'wokwi-dht22': 'dht22',
  'wokwi-dht11': 'dht11',
  'wokwi-hc-sr04': 'hcsr04',
  'wokwi-ssd1306': 'oled-ssd1306',
  'wokwi-lcd1602': 'lcd-1602-i2c',
  'wokwi-lcd2004': 'lcd-2004-i2c',
  'wokwi-ili9341': 'tft-ili9341',
  'wokwi-buzzer': 'buzzer-piezo',
  'wokwi-photoresistor-sensor': 'ldr',
  'wokwi-ntc-temperature-sensor': 'ntc-thermistor',
  'wokwi-ds18b20': 'ds18b20',
  'wokwi-neopixel': 'neopixel-single',
  'wokwi-neopixel-ring': 'neopixel-ring16',
  'wokwi-neopixel-matrix': 'neopixel-matrix8x8',
  'wokwi-7segment': 'seven-seg-1',
  'wokwi-tm1637-7segment': 'tm1637',
  'wokwi-membrane-keypad': 'keypad-4x4',
  'wokwi-ky-040': 'rotary-encoder',
  'wokwi-rotary-encoder': 'rotary-encoder',
  'wokwi-analog-joystick': 'joystick-2axis',
  'wokwi-pir-motion-sensor': 'pir-hcsr501',
  'wokwi-flame-sensor': 'flame-sensor',
  'wokwi-mpu6050': 'mpu6050',
  'wokwi-ds1307': 'ds3231-rtc',
  'wokwi-max7219-matrix': 'max7219-matrix',
  'wokwi-relay-module': 'relay-1ch',
  'wokwi-stepper-motor': 'stepper-nema17-a4988',
  'wokwi-a4988': 'stepper-nema17-a4988',
  'wokwi-ir-receiver': 'ir-receiver',
  'wokwi-ir-remote': 'ir-remote',
  'wokwi-hx711': 'hx711-loadcell',
  'wokwi-microsd-card': 'microsd-card',
  'wokwi-breadboard': 'breadboard-830',
  'wokwi-breadboard-half': 'breadboard-400',
};

let defaultCatalogMap: Map<string, ComponentDefinition> | null = null;

function getDefaultCatalogMap(): Map<string, ComponentDefinition> {
  if (!defaultCatalogMap) {
    defaultCatalogMap = new Map<string, ComponentDefinition>();
    for (const def of [...MCUS, ...SENSORS, ...DISPLAYS_AND_ACTUATORS]) {
      defaultCatalogMap.set(def.type, def);
    }
  }
  return defaultCatalogMap;
}

function lookupDef(
  partType: string,
  catalog?: Record<string, ComponentDefinition> | Map<string, ComponentDefinition>
): ComponentDefinition | undefined {
  const norm = normalizeDiagramPartType(partType);
  if (catalog) {
    if (catalog instanceof Map) {
      return catalog.get(partType) ?? catalog.get(norm);
    }
    return catalog[partType] ?? catalog[norm];
  }
  const map = getDefaultCatalogMap();
  return map.get(partType) ?? map.get(norm);
}

export function normalizeDiagramPartType(rawType: string): string {
  const trimmed = rawType.trim();
  const mapped = WOKWI_PART_TYPE_MAP[trimmed] ?? WOKWI_PART_TYPE_MAP[trimmed.toLowerCase()];
  if (mapped) return mapped;
  if (trimmed.toLowerCase().startsWith('wokwi-')) {
    return trimmed.slice('wokwi-'.length);
  }
  return trimmed;
}

const GENERIC_PIN_ALIASES: Record<string, string[]> = {
  'GND': ['GND', 'GND1', 'VSS', '-'],
  'GND.1': ['GND1', 'GND'],
  'GND.2': ['GND2', 'GND'],
  'GND.3': ['GND3', 'GND'],
  'GND.4': ['GND4', 'GND'],
  'GND1': ['GND1', 'GND'],
  'GND2': ['GND2', 'GND'],
  'GND3': ['GND3', 'GND'],
  'GND4': ['GND4', 'GND'],
  '3.3V': ['3V3', '3.3V', 'VCC'],
  '3V3': ['3V3', '3.3V'],
  'VCC': ['VCC', 'VDD', '5V', 'VIN'],
  '5V': ['5V', 'VCC'],
  'A': ['A', '+', 'ANODE', 'P1', '1'],
  'ANODE': ['A', '+', 'P1', '1'],
  'C': ['K', 'C', '-', 'CATHODE', 'P2', '2'],
  'K': ['K', 'C', '-', 'CATHODE', 'P2', '2'],
  'CATHODE': ['K', 'C', '-', 'P2', '2'],
  '+': ['+', 'A', 'P1', 'VCC', '1'],
  '-': ['-', 'K', 'C', 'P2', 'GND', '2'],
  '1': ['1', 'P1', 'A', 'VCC', 'IN'],
  '2': ['2', 'P2', 'B', 'K', 'OUT', 'SIG'],
  '3': ['3', 'GND', 'NC'],
  '1.L': ['A', '1', 'P1'],
  '1.R': ['A', '1', 'P1'],
  '2.L': ['B', '2', 'P2'],
  '2.R': ['B', '2', 'P2'],
  'SIG': ['SIG', 'OUT', 'PWM', 'DATA', 'IO', 'S'],
  'PWM': ['PWM', 'SIG', 'OUT'],
  'V+': ['V+', 'VCC', '5V'],
  'WIPER': ['OUT', 'SIG', 'WIPER', '2'],
  'CW': ['VCC', '1'],
  'CCW': ['GND', '3'],
  'THRES': ['THR', 'THRES'],
  'TRIG': ['TRIG', 'TRG'],
  'DQ': ['DATA', 'DQ'],
};

export function resolveCatalogPinId(
  partType: string,
  rawPinId: string,
  catalog?: Record<string, ComponentDefinition> | Map<string, ComponentDefinition>
): string {
  if (!rawPinId) return rawPinId;
  const def = lookupDef(partType, catalog);
  if (!def) {
    if (rawPinId === 'GND.1') return 'GND1';
    if (rawPinId === 'GND.2') return 'GND2';
    if (rawPinId === 'GND.3') return 'GND3';
    if (rawPinId === 'GND.4') return 'GND4';
    if (rawPinId === '3.3V') return '3V3';
    return rawPinId;
  }

  const pinIds = new Set(def.pins.map((p) => p.id));

  // 1. Exact pin ID match
  if (pinIds.has(rawPinId)) return rawPinId;

  // 2. MCU pinAliases (exact, then case-insensitive)
  const upper = rawPinId.toUpperCase();
  const aliases = def.mcu?.pinAliases;
  if (aliases) {
    const directAlias = aliases[rawPinId] ?? aliases[upper];
    if (directAlias && pinIds.has(directAlias)) return directAlias;
    for (const [k, v] of Object.entries(aliases)) {
      if (k.toUpperCase() === upper && pinIds.has(v)) {
        return v;
      }
    }
  }

  // 3. Case-insensitive direct pin ID or pin.name / pin.aliases match
  for (const p of def.pins) {
    if (p.id.toUpperCase() === upper) return p.id;
  }
  for (const p of def.pins) {
    if (p.aliases?.some((a) => a.toUpperCase() === upper)) return p.id;
  }
  for (const p of def.pins) {
    if (p.name.toUpperCase() === upper) return p.id;
  }

  // 4. Common dotted GND / numbered GND / Wokwi pin conventions
  if (/^GND\.\d+$/i.test(rawPinId)) {
    const numGnd = rawPinId.replace('.', '').toUpperCase();
    if (pinIds.has(numGnd)) return numGnd;
    if (pinIds.has('GND')) return 'GND';
    if (pinIds.has('GND1')) return 'GND1';
  }
  if (/^GND\d+$/i.test(rawPinId) && pinIds.has('GND')) {
    return 'GND';
  }

  const candidates = GENERIC_PIN_ALIASES[upper];
  if (candidates) {
    for (const c of candidates) {
      if (pinIds.has(c)) return c;
    }
  }

  // 5. Numeric digital pin fallback on MCU boards
  if (/^\d+$/.test(rawPinId)) {
    const dPin = `D${rawPinId}`;
    if (pinIds.has(dPin)) return dPin;
    const gpPin = `GP${rawPinId}`;
    if (pinIds.has(gpPin)) return gpPin;
    const gpioPin = `GPIO${rawPinId}`;
    if (pinIds.has(gpioPin)) return gpioPin;
  }

  return rawPinId;
}
