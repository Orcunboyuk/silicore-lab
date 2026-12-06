import type { ComponentDefinition, McuSpecs } from '../types/catalog';

type Pin = ComponentDefinition['pins'][number];

interface PinSpec {
  id: string;
  name?: string;
  type: Pin['type'];
  aliases?: string[];
  pwmCapable?: boolean;
  adcChannel?: number;
  maxVoltage?: number;
  maxCurrentMa?: number;
  i2cBus?: number;
  spiBus?: number;
  uartBus?: number;
}

function pin(spec: PinSpec, x: number, y: number): Pin {
  return {
    id: spec.id,
    name: spec.name ?? spec.id,
    label: spec.name ?? spec.id,
    x,
    y,
    type: spec.type,
    aliases: spec.aliases,
    pwmCapable: spec.pwmCapable,
    adcChannel: spec.adcChannel,
    maxVoltage: spec.maxVoltage,
    maxCurrentMa: spec.maxCurrentMa,
    i2cBus: spec.i2cBus,
    spiBus: spec.spiBus,
    uartBus: spec.uartBus,
  };
}

/** Lay pins evenly along a horizontal edge, centred and snapped to a 10px grid. */
function row(specs: PinSpec[], y: number, width: number, spacing = 40): Pin[] {
  const total = (specs.length - 1) * spacing;
  const start = Math.max(10, Math.round((width - total) / 20) * 10);
  return specs.map((spec, i) => pin(spec, start + i * spacing, y));
}

/** Lay pins down a vertical edge, starting at `startY` with a fixed pitch. */
function column(specs: PinSpec[], x: number, startY = 30, spacing = 30): Pin[] {
  return specs.map((spec, i) => pin(spec, x, startY + i * spacing));
}

const gpio = (id: string, extra: Partial<PinSpec> = {}): PinSpec => ({ id, type: 'gpio', ...extra });
const power = (id: string, name?: string): PinSpec => ({ id, name, type: 'power' });
const gnd = (id: string, name = 'GND'): PinSpec => ({ id, name, type: 'gnd' });
const analog = (id: string, ch: number): PinSpec => ({ id, type: 'analog', adcChannel: ch });

function numericAliases(from: number, to: number, prefix: string): Record<string, string> {
  const out: Record<string, string> = {};
  for (let i = from; i <= to; i++) out[String(i)] = `${prefix}${i}`;
  return out;
}

function arduinoUnoAliases(): Record<string, string> {
  return {
    ...numericAliases(0, 13, 'D'),
    '14': 'A0',
    '15': 'A1',
    '16': 'A2',
    '17': 'A3',
    '18': 'A4',
    '19': 'A5',
    'A0': 'A0',
    'A1': 'A1',
    'A2': 'A2',
    'A3': 'A3',
    'A4': 'A4',
    'A5': 'A5',
    'SDA': 'SDA',
    'SCL': 'SCL',
    'GND': 'GND1',
    'GND.1': 'GND1',
    'GND.2': 'GND2',
    '3.3V': '3V3',
    'SS': 'D10',
    'MOSI': 'D11',
    'MISO': 'D12',
    'SCK': 'D13',
    'RX': 'D0',
    'TX': 'D1',
    'LED_BUILTIN': 'D13',
  };
}

const mkMcu = (
  type: string,
  name: string,
  shortName: string,
  descriptionTr: string,
  descriptionEn: string,
  specs: McuSpecs,
  width: number,
  height: number,
  pins: Pin[],
  tags: string[] = []
): ComponentDefinition => ({
  type,
  name,
  shortName,
  category: 'mcu',
  descriptionTr,
  descriptionEn,
  width,
  height,
  pins,
  controls: [
    {
      key: 'powered',
      labelTr: 'Kart Gücü (USB / Vcc)',
      labelEn: 'Board Power (USB / Vcc)',
      kind: 'toggle',
      defaultValue: true,
    },
    {
      key: 'mcuRunning',
      labelTr: 'MCU Çalıştır / Duraklat',
      labelEn: 'MCU Run / Pause',
      kind: 'toggle',
      defaultValue: true,
    },
  ],
  defaultAttrs: { powered: true, mcuRunning: true },
  mcu: specs,
  tags: ['mcu', 'board', ...tags],
  svgKind: `mcu-${type}`,
  datasheetSummary: `${specs.familyLabel} · ${specs.clockHz / 1_000_000} MHz · ${Math.round(
    specs.flashBytes / 1024
  )} KB flash · ${Math.round(specs.sramBytes / 1024)} KB SRAM · ${specs.ioVoltage} V I/O`,
});

export const MCUS: ComponentDefinition[] = [
  /* ------------------------------------------------------------------ */
  /* 1. Arduino Uno R3                                                   */
  /* ------------------------------------------------------------------ */
  mkMcu(
    'arduino-uno',
    'Arduino Uno R3',
    'Uno R3',
    'ATmega328P tabanlı klasik Arduino kartı. 14 dijital pin (6 PWM), 6 analog giriş, 5V/3.3V regülatör ve USB-UART köprüsü.',
    'Classic ATmega328P Arduino board. 14 digital pins (6 PWM), 6 analog inputs, 5V/3.3V regulators and a USB-UART bridge.',
    {
      arch: 'avr',
      familyLabel: 'Arduino Uno (ATmega328P)',
      clockHz: 16_000_000,
      flashBytes: 32_768,
      sramBytes: 2_048,
      eepromBytes: 1_024,
      ioVoltage: 5,
      adcBits: 10,
      adcVref: 5,
      pwmBits: 8,
      maxPinCurrentMa: 20,
      maxTotalCurrentMa: 200,
      activeCurrentMa: 45,
      sleepCurrentUa: 15_000,
      executionEngine: 'avr8js',
      supportedLanguages: ['cpp', 'avr-asm', 'hex'],
      defaultI2c: { sda: 'SDA', scl: 'SCL' },
      defaultSpi: { mosi: 'D11', miso: 'D12', sck: 'D13', cs: 'D10' },
      defaultUart: { tx: 'D1', rx: 'D0' },
      pinAliases: arduinoUnoAliases(),
    },
    600,
    300,
    [
      ...row(
        [
          { ...gpio('D0', { uartBus: 0 }), name: 'D0/RX' },
          { ...gpio('D1', { uartBus: 0 }), name: 'D1/TX' },
          gpio('D2'),
          gpio('D3', { pwmCapable: true }),
          gpio('D4'),
          gpio('D5', { pwmCapable: true }),
          gpio('D6', { pwmCapable: true }),
          gpio('D7'),
          gpio('D8'),
          gpio('D9', { pwmCapable: true }),
          gpio('D10', { pwmCapable: true, spiBus: 0 }),
          gpio('D11', { pwmCapable: true, spiBus: 0 }),
          gpio('D12', { spiBus: 0 }),
          gpio('D13', { spiBus: 0 }),
        ],
        0,
        600,
        40
      ),
      ...row(
        [
          analog('A0', 0),
          analog('A1', 1),
          analog('A2', 2),
          analog('A3', 3),
          analog('A4', 4),
          analog('A5', 5),
          power('5V'),
          power('3V3', '3.3V'),
          power('VIN'),
          gnd('GND1'),
          gnd('GND2'),
          gpio('RESET'),
          analog('AREF', 0),
          { id: 'SDA', type: 'i2c_sda', i2cBus: 0 },
          { id: 'SCL', type: 'i2c_scl', i2cBus: 0 },
        ],
        300,
        600,
        40
      ),
    ],
    ['arduino', 'avr', 'atmega328p']
  ),

  /* ------------------------------------------------------------------ */
  /* 2. Arduino Nano V3                                                  */
  /* ------------------------------------------------------------------ */
  mkMcu(
    'arduino-nano',
    'Arduino Nano V3',
    'Nano V3',
    'Breadboard dostu ATmega328P kartı. Uno ile aynı çekirdek, daha kompakt 30 pinli dizilim ve mini-USB bağlantısı.',
    'Breadboard-friendly ATmega328P board. Same core as the Uno in a compact 30-pin layout with mini-USB.',
    {
      arch: 'avr',
      familyLabel: 'Arduino Nano (ATmega328P)',
      clockHz: 16_000_000,
      flashBytes: 32_768,
      sramBytes: 2_048,
      eepromBytes: 1_024,
      ioVoltage: 5,
      adcBits: 10,
      adcVref: 5,
      pwmBits: 8,
      maxPinCurrentMa: 20,
      maxTotalCurrentMa: 200,
      activeCurrentMa: 40,
      sleepCurrentUa: 15_000,
      executionEngine: 'avr8js',
      supportedLanguages: ['cpp', 'avr-asm', 'hex'],
      defaultI2c: { sda: 'A4', scl: 'A5' },
      defaultSpi: { mosi: 'D11', miso: 'D12', sck: 'D13', cs: 'D10' },
      defaultUart: { tx: 'D1', rx: 'D0' },
      pinAliases: {
        ...numericAliases(0, 13, 'D'),
        '14': 'A0',
        '15': 'A1',
        '16': 'A2',
        '17': 'A3',
        '18': 'A4',
        '19': 'A5',
        '20': 'A6',
        '21': 'A7',
        'A0': 'A0',
        'A1': 'A1',
        'A2': 'A2',
        'A3': 'A3',
        'A4': 'A4',
        'A5': 'A5',
        'A6': 'A6',
        'A7': 'A7',
        'SDA': 'A4',
        'SCL': 'A5',
        'SS': 'D10',
        'MOSI': 'D11',
        'MISO': 'D12',
        'SCK': 'D13',
        'RX': 'D0',
        'TX': 'D1',
        'GND': 'GND1',
        'GND.1': 'GND1',
        'GND.2': 'GND2',
        '3.3V': '3V3',
        'LED_BUILTIN': 'D13',
      },
    },
    560,
    240,
    [
      ...row(
        [
          { ...gpio('D0', { uartBus: 0 }), name: 'D0/RX' },
          { ...gpio('D1', { uartBus: 0 }), name: 'D1/TX' },
          gpio('D2'),
          gpio('D3', { pwmCapable: true }),
          gpio('D4'),
          gpio('D5', { pwmCapable: true }),
          gpio('D6', { pwmCapable: true }),
          gpio('D7'),
          gpio('D8'),
          gpio('D9', { pwmCapable: true }),
          gpio('D10', { pwmCapable: true, spiBus: 0 }),
          gpio('D11', { pwmCapable: true, spiBus: 0 }),
          gpio('D12', { spiBus: 0 }),
          gpio('D13', { spiBus: 0 }),
        ],
        0,
        560,
        40
      ),
      ...row(
        [
          analog('A0', 0),
          analog('A1', 1),
          analog('A2', 2),
          analog('A3', 3),
          analog('A4', 4),
          analog('A5', 5),
          analog('A6', 6),
          analog('A7', 7),
          power('5V'),
          power('3V3', '3.3V'),
          power('VIN'),
          gnd('GND1'),
          gnd('GND2'),
        ],
        240,
        560,
        40
      ),
    ],
    ['arduino', 'avr', 'atmega328p']
  ),

  /* ------------------------------------------------------------------ */
  /* 3. Arduino Mega 2560                                                */
  /* ------------------------------------------------------------------ */
  mkMcu(
    'arduino-mega',
    'Arduino Mega 2560',
    'Mega 2560',
    'ATmega2560 ile 54 dijital pin, 16 analog giriş ve 4 donanımsal UART. Büyük projeler ve çoklu çevre birimi için tasarlandı.',
    'ATmega2560 with 54 digital pins, 16 analog inputs and 4 hardware UARTs. Built for large projects and many peripherals.',
    {
      arch: 'avr',
      familyLabel: 'Arduino Mega (ATmega2560)',
      clockHz: 16_000_000,
      flashBytes: 262_144,
      sramBytes: 8_192,
      eepromBytes: 4_096,
      ioVoltage: 5,
      adcBits: 10,
      adcVref: 5,
      pwmBits: 8,
      maxPinCurrentMa: 20,
      maxTotalCurrentMa: 800,
      activeCurrentMa: 120,
      sleepCurrentUa: 20_000,
      executionEngine: 'avr8js',
      supportedLanguages: ['cpp', 'avr-asm', 'hex'],
      defaultI2c: { sda: 'SDA', scl: 'SCL' },
      defaultSpi: { mosi: 'D51', miso: 'D50', sck: 'D52', cs: 'D53' },
      defaultUart: { tx: 'D1', rx: 'D0' },
      pinAliases: {
        ...numericAliases(0, 53, 'D'),
        ...numericAliases(54, 69, 'A'),
        'A0': 'A0',
        'A1': 'A1',
        'A2': 'A2',
        'A3': 'A3',
        'A4': 'A4',
        'A5': 'A5',
        'A6': 'A6',
        'A7': 'A7',
        'A8': 'A8',
        'A9': 'A9',
        'A10': 'A10',
        'A11': 'A11',
        'A12': 'A12',
        'A13': 'A13',
        'A14': 'A14',
        'A15': 'A15',
        'SDA': 'SDA',
        'SCL': 'SCL',
        'SS': 'D53',
        'MOSI': 'D51',
        'MISO': 'D50',
        'SCK': 'D52',
        'RX': 'D0',
        'TX': 'D1',
        'GND': 'GND1',
        'GND.1': 'GND1',
        'GND.2': 'GND2',
        'GND.3': 'GND3',
        'GND.4': 'GND4',
        '3.3V': '3V3',
        'LED_BUILTIN': 'D13',
      },
    },
    820,
    400,
    [
      ...row(
        Array.from({ length: 27 }, (_, i) => {
          const n = i;
          return gpio(`D${n}`, {
            pwmCapable: [2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 44, 45, 46].includes(n),
            spiBus: [50, 51, 52, 53].includes(n) ? 0 : undefined,
            uartBus: [0, 1, 2, 3].includes(n) ? 0 : undefined,
          });
        }),
        0,
        820,
        30
      ),
      ...row(
        Array.from({ length: 27 }, (_, i) => gpio(`D${i + 27}`)),
        400,
        820,
        30
      ),
      ...column(
        [
          power('5V'),
          power('3V3', '3.3V'),
          power('VIN'),
          gnd('GND1'),
          gnd('GND2'),
          gnd('GND3'),
          gnd('GND4'),
          { id: 'SDA', type: 'i2c_sda', i2cBus: 0 },
          { id: 'SCL', type: 'i2c_scl', i2cBus: 0 },
        ],
        0,
        40,
        35
      ),
      ...column(
        Array.from({ length: 16 }, (_, i) => analog(`A${i}`, i)),
        820,
        40,
        20
      ),
    ],
    ['arduino', 'avr', 'atmega2560', 'mega']
  ),

  /* ------------------------------------------------------------------ */
  /* 4. Arduino Pro Mini 3.3V                                            */
  /* ------------------------------------------------------------------ */
  mkMcu(
    'arduino-promini',
    'Arduino Pro Mini 3.3V',
    'Pro Mini 3.3V',
    '8 MHz / 3.3V ATmega328P tabanlı, pil ile çalışan projeler için minimal Arduino kartı. Harici USB-UART gerekir.',
    'Minimal 8 MHz / 3.3V ATmega328P board for battery-powered projects. Requires an external USB-UART adapter.',
    {
      arch: 'avr',
      familyLabel: 'Arduino Pro Mini (ATmega328P @ 8MHz)',
      clockHz: 8_000_000,
      flashBytes: 32_768,
      sramBytes: 2_048,
      eepromBytes: 1_024,
      ioVoltage: 3.3,
      adcBits: 10,
      adcVref: 3.3,
      pwmBits: 8,
      maxPinCurrentMa: 20,
      maxTotalCurrentMa: 150,
      activeCurrentMa: 20,
      sleepCurrentUa: 8_000,
      executionEngine: 'avr8js',
      supportedLanguages: ['cpp', 'avr-asm', 'hex'],
      defaultI2c: { sda: 'A4', scl: 'A5' },
      defaultSpi: { mosi: 'D11', miso: 'D12', sck: 'D13', cs: 'D10' },
      defaultUart: { tx: 'D1', rx: 'D0' },
      pinAliases: {
        ...numericAliases(0, 13, 'D'),
        '14': 'A0',
        '15': 'A1',
        '16': 'A2',
        '17': 'A3',
        '18': 'A4',
        '19': 'A5',
        '20': 'A6',
        '21': 'A7',
        'A0': 'A0',
        'A1': 'A1',
        'A2': 'A2',
        'A3': 'A3',
        'A4': 'A4',
        'A5': 'A5',
        'A6': 'A6',
        'A7': 'A7',
        'SDA': 'A4',
        'SCL': 'A5',
        'RX': 'D0',
        'TX': 'D1',
        'LED_BUILTIN': 'D13',
      },
    },
    480,
    240,
    [
      ...row(
        [
          { ...gpio('D0', { uartBus: 0 }), name: 'D0/RX' },
          { ...gpio('D1', { uartBus: 0 }), name: 'D1/TX' },
          gpio('D2'),
          gpio('D3', { pwmCapable: true }),
          gpio('D4'),
          gpio('D5', { pwmCapable: true }),
          gpio('D6', { pwmCapable: true }),
          gpio('D7'),
          gpio('D8'),
          gpio('D9', { pwmCapable: true }),
          gpio('D10', { pwmCapable: true, spiBus: 0 }),
          gpio('D11', { pwmCapable: true, spiBus: 0 }),
          gpio('D12', { spiBus: 0 }),
          gpio('D13', { spiBus: 0 }),
        ],
        0,
        480,
        30
      ),
      ...row(
        [
          analog('A0', 0),
          analog('A1', 1),
          analog('A2', 2),
          analog('A3', 3),
          analog('A4', 4),
          analog('A5', 5),
          analog('A6', 6),
          analog('A7', 7),
          power('VCC'),
          gnd('GND'),
          power('RAW'),
          gpio('RST'),
        ],
        240,
        480,
        30
      ),
    ],
    ['arduino', 'avr', '3v3', 'low-power']
  ),

  /* ------------------------------------------------------------------ */
  /* 5. Arduino Leonardo                                                 */
  /* ------------------------------------------------------------------ */
  mkMcu(
    'arduino-leonardo',
    'Arduino Leonardo',
    'Leonardo',
    'ATmega32U4 tabanlı, yerleşik USB HID desteği olan Arduino. Klavye/fare gibi doğrudan USB cihazları oluşturabilir.',
    'ATmega32U4-based Arduino with native USB HID support. Can enumerate directly as a keyboard, mouse or MIDI device.',
    {
      arch: 'avr',
      familyLabel: 'Arduino Leonardo (ATmega32U4)',
      clockHz: 16_000_000,
      flashBytes: 32_768,
      sramBytes: 2_560,
      eepromBytes: 1_024,
      ioVoltage: 5,
      adcBits: 10,
      adcVref: 5,
      pwmBits: 8,
      maxPinCurrentMa: 20,
      maxTotalCurrentMa: 200,
      activeCurrentMa: 45,
      sleepCurrentUa: 15_000,
      executionEngine: 'avr8js',
      supportedLanguages: ['cpp', 'avr-asm', 'hex'],
      defaultI2c: { sda: 'SDA', scl: 'SCL' },
      defaultSpi: { mosi: 'D16', miso: 'D14', sck: 'D15', cs: 'D17' },
      defaultUart: { tx: 'D1', rx: 'D0' },
      pinAliases: {
        ...numericAliases(0, 17, 'D'),
        '18': 'A0',
        '19': 'A1',
        '20': 'A2',
        '21': 'A3',
        '22': 'A4',
        '23': 'A5',
        'A0': 'A0',
        'A1': 'A1',
        'A2': 'A2',
        'A3': 'A3',
        'A4': 'A4',
        'A5': 'A5',
        'SDA': 'SDA',
        'SCL': 'SCL',
        'SS': 'D17',
        'MOSI': 'D16',
        'MISO': 'D14',
        'SCK': 'D15',
        'RX': 'D0',
        'TX': 'D1',
        'GND': 'GND1',
        'GND.1': 'GND1',
        'GND.2': 'GND2',
        '3.3V': '3V3',
        'LED_BUILTIN': 'D13',
      },
    },
    600,
    300,
    [
      ...row(
        [
          { ...gpio('D0', { uartBus: 0 }), name: 'D0/RX' },
          { ...gpio('D1', { uartBus: 0 }), name: 'D1/TX' },
          gpio('D2', { i2cBus: 0 }),
          gpio('D3', { pwmCapable: true, i2cBus: 0 }),
          gpio('D4'),
          gpio('D5', { pwmCapable: true }),
          gpio('D6', { pwmCapable: true }),
          gpio('D7'),
          gpio('D8'),
          gpio('D9', { pwmCapable: true }),
          gpio('D10', { pwmCapable: true }),
          gpio('D11', { pwmCapable: true }),
          gpio('D12'),
          gpio('D13', { pwmCapable: true }),
        ],
        0,
        600,
        40
      ),
      ...row(
        [
          analog('A0', 0),
          analog('A1', 1),
          analog('A2', 2),
          analog('A3', 3),
          analog('A4', 4),
          analog('A5', 5),
          power('5V'),
          power('3V3', '3.3V'),
          power('VIN'),
          gnd('GND1'),
          gnd('GND2'),
          gpio('RESET'),
          { id: 'SDA', type: 'i2c_sda', i2cBus: 0 },
          { id: 'SCL', type: 'i2c_scl', i2cBus: 0 },
        ],
        300,
        600,
        40
      ),
      ...column(
        [
          gpio('D14', { name: 'D14/MISO', spiBus: 0 }),
          gpio('D15', { name: 'D15/SCK', spiBus: 0 }),
          gpio('D16', { name: 'D16/MOSI', spiBus: 0 }),
          gpio('D17', { name: 'D17/SS', spiBus: 0 }),
        ],
        600,
        60,
        60
      ),
    ],
    ['arduino', 'avr', 'atmega32u4', 'usb-hid']
  ),

  /* ------------------------------------------------------------------ */
  /* 6. ATtiny85 DIP-8                                                   */
  /* ------------------------------------------------------------------ */
  mkMcu(
    'attiny85',
    'ATtiny85 DIP-8',
    'ATtiny85',
    '8 pinli minik AVR. 8 KB flash, 512 B SRAM ve 6 GPIO ile pil ömrü kritik gömülü işler için idealdir.',
    'Tiny 8-pin AVR. 8 KB flash, 512 B SRAM and 6 GPIO make it ideal for battery-critical embedded tasks.',
    {
      arch: 'avr',
      familyLabel: 'ATtiny85 (8MHz)',
      clockHz: 8_000_000,
      flashBytes: 8_192,
      sramBytes: 512,
      eepromBytes: 512,
      ioVoltage: 5,
      adcBits: 10,
      adcVref: 5,
      pwmBits: 8,
      maxPinCurrentMa: 20,
      maxTotalCurrentMa: 60,
      activeCurrentMa: 10,
      sleepCurrentUa: 1_000,
      executionEngine: 'avr8js',
      supportedLanguages: ['cpp', 'avr-asm', 'hex'],
      defaultI2c: { sda: 'PB0', scl: 'PB2' },
      defaultSpi: { mosi: 'PB0', miso: 'PB1', sck: 'PB2', cs: 'PB3' },
      defaultUart: { tx: 'PB0', rx: 'PB1' },
      pinAliases: {
        '0': 'PB0',
        '1': 'PB1',
        '2': 'PB2',
        '3': 'PB3',
        '4': 'PB4',
        '5': 'PB5',
        'PB0': 'PB0',
        'PB1': 'PB1',
        'PB2': 'PB2',
        'PB3': 'PB3',
        'PB4': 'PB4',
        'PB5': 'PB5',
        'SDA': 'PB0',
        'SCL': 'PB2',
        'MISO': 'PB1',
        'MOSI': 'PB0',
        'SCK': 'PB2',
        'LED_BUILTIN': 'PB5',
      },
    },
    160,
    220,
    [
      ...column(
        [
          gpio('PB5', { pwmCapable: true }),
          gpio('PB3'),
          gpio('PB4'),
          gnd('GND'),
        ],
        0,
        30,
        50
      ),
      ...column(
        [
          power('VCC'),
          gpio('PB0', { pwmCapable: true }),
          gpio('PB1', { pwmCapable: true }),
          gpio('PB2', { pwmCapable: true }),
        ],
        160,
        30,
        50
      ),
    ],
    ['avr', 'tiny', 'dip8']
  ),

  /* ------------------------------------------------------------------ */
  /* 7. ESP32 DevKit V1 38-pin                                           */
  /* ------------------------------------------------------------------ */
  mkMcu(
    'esp32-devkit',
    'ESP32 DevKit V1 38-pin',
    'ESP32 DevKit',
    'Çift çekirdekli Xtensa LX6, 240 MHz, 4 MB flash ve entegre Wi-Fi/BLE. 38 pinli geniş geliştirme kartı.',
    'Dual-core Xtensa LX6 at 240 MHz with 4 MB flash and integrated Wi-Fi/BLE. Broad 38-pin development board.',
    {
      arch: 'xtensa-lx6',
      familyLabel: 'ESP32 (Xtensa LX6 Dual-Core 240MHz)',
      clockHz: 240_000_000,
      flashBytes: 4_194_304,
      sramBytes: 532_480,
      eepromBytes: 0,
      ioVoltage: 3.3,
      adcBits: 12,
      adcVref: 3.3,
      pwmBits: 16,
      maxPinCurrentMa: 20,
      maxTotalCurrentMa: 500,
      activeCurrentMa: 240,
      sleepCurrentUa: 10_000,
      executionEngine: 'cpp-vm',
      supportedLanguages: ['cpp', 'micropython'],
      defaultI2c: { sda: 'GPIO21', scl: 'GPIO22' },
      defaultSpi: { mosi: 'GPIO23', miso: 'GPIO19', sck: 'GPIO18', cs: 'GPIO5' },
      defaultUart: { tx: 'GPIO1', rx: 'GPIO3' },
      pinAliases: {
        ...numericAliases(0, 39, 'GPIO'),
        'SDA': 'GPIO21',
        'SCL': 'GPIO22',
        'TX': 'GPIO1',
        'RX': 'GPIO3',
        'SS': 'GPIO5',
        'MOSI': 'GPIO23',
        'MISO': 'GPIO19',
        'SCK': 'GPIO18',
        'A0': 'GPIO36',
        'A1': 'GPIO39',
        'A2': 'GPIO34',
        'A3': 'GPIO35',
        'A4': 'GPIO32',
        'A5': 'GPIO33',
        'A6': 'GPIO25',
        'A7': 'GPIO26',
        'GND': 'GND1',
        'GND.1': 'GND1',
        'GND.2': 'GND2',
        '3.3V': '3V3',
        'LED_BUILTIN': 'GPIO2',
      },
    },
    320,
    760,
    [
      ...column(
        Array.from({ length: 20 }, (_, i) => gpio(`GPIO${i}`, { pwmCapable: true })),
        0,
        30,
        30
      ),
      ...column(
        Array.from({ length: 20 }, (_, i) => gpio(`GPIO${i + 20}`, { pwmCapable: true })),
        320,
        30,
        30
      ),
      ...row(
        [power('3V3', '3.3V'), gnd('GND1'), gnd('GND2'), power('VIN')],
        760,
        320,
        70
      ),
      pin(gpio('EN'), 160, 0),
    ],
    ['esp32', 'xtensa', 'wifi', 'ble']
  ),

  /* ------------------------------------------------------------------ */
  /* 8. ESP32-S3-DevKitC-1                                               */
  /* ------------------------------------------------------------------ */
  mkMcu(
    'esp32-s3',
    'ESP32-S3-DevKitC-1',
    'ESP32-S3',
    'Xtensa LX7 çift çekirdek, 240 MHz, 8 MB flash, USB-OTG ve kart üzerinde adreslenebilir NeoPixel. Yapay zekâ ve DSP için vektör komutları.',
    'Xtensa LX7 dual-core at 240 MHz, 8 MB flash, USB-OTG and an on-board addressable NeoPixel. Vector instructions for AI/DSP workloads.',
    {
      arch: 'xtensa-lx7',
      familyLabel: 'ESP32-S3 (Xtensa LX7 240MHz)',
      clockHz: 240_000_000,
      flashBytes: 8_388_608,
      sramBytes: 524_288,
      eepromBytes: 0,
      ioVoltage: 3.3,
      adcBits: 12,
      adcVref: 3.3,
      pwmBits: 16,
      maxPinCurrentMa: 20,
      maxTotalCurrentMa: 500,
      activeCurrentMa: 200,
      sleepCurrentUa: 8_000,
      executionEngine: 'cpp-vm',
      supportedLanguages: ['cpp', 'micropython'],
      defaultI2c: { sda: 'GPIO8', scl: 'GPIO9' },
      defaultSpi: { mosi: 'GPIO11', miso: 'GPIO13', sck: 'GPIO12', cs: 'GPIO10' },
      defaultUart: { tx: 'GPIO43', rx: 'GPIO44' },
      pinAliases: {
        ...numericAliases(0, 21, 'GPIO'),
        '43': 'GPIO43',
        '44': 'GPIO44',
        'SDA': 'GPIO8',
        'SCL': 'GPIO9',
        'TX': 'GPIO43',
        'RX': 'GPIO44',
        'SS': 'GPIO10',
        'MOSI': 'GPIO11',
        'MISO': 'GPIO13',
        'SCK': 'GPIO12',
        'NEOPIXEL': 'GPIO48',
        'GND': 'GND1',
        'GND.1': 'GND1',
        'GND.2': 'GND2',
        '3.3V': '3V3',
        'LED_BUILTIN': 'GPIO48',
      },
    },
    360,
    680,
    [
      ...column(
        Array.from({ length: 11 }, (_, i) => gpio(`GPIO${i}`, { pwmCapable: true })),
        0,
        30,
        30
      ),
      ...column(
        [
          ...Array.from({ length: 11 }, (_, i) => gpio(`GPIO${i + 11}`, { pwmCapable: true })),
          gpio('GPIO43', { uartBus: 0 }),
          gpio('GPIO44', { uartBus: 0 }),
          gpio('GPIO48', { name: 'GPIO48/NeoPixel' }),
        ],
        360,
        30,
        30
      ),
      ...row(
        [power('3V3', '3.3V'), gnd('GND1'), gnd('GND2'), power('5V')],
        680,
        360,
        80
      ),
      pin(gpio('EN'), 180, 0),
    ],
    ['esp32', 's3', 'xtensa', 'usb-otg', 'neopixel']
  ),

  /* ------------------------------------------------------------------ */
  /* 9. ESP32-C3 SuperMini                                               */
  /* ------------------------------------------------------------------ */
  mkMcu(
    'esp32-c3',
    'ESP32-C3 SuperMini',
    'ESP32-C3',
    'RISC-V RV32IMC çekirdekli, 160 MHz, 4 MB flash ve Wi-Fi/BLE 5.0. Küçük SuperMini form faktörü.',
    'RISC-V RV32IMC core at 160 MHz with 4 MB flash and Wi-Fi/BLE 5.0 in a tiny SuperMini form factor.',
    {
      arch: 'riscv32',
      familyLabel: 'ESP32-C3 (RISC-V RV32IMC 160MHz)',
      clockHz: 160_000_000,
      flashBytes: 4_194_304,
      sramBytes: 409_600,
      eepromBytes: 0,
      ioVoltage: 3.3,
      adcBits: 12,
      adcVref: 3.3,
      pwmBits: 16,
      maxPinCurrentMa: 20,
      maxTotalCurrentMa: 300,
      activeCurrentMa: 150,
      sleepCurrentUa: 5_000,
      executionEngine: 'cpp-vm',
      supportedLanguages: ['cpp', 'micropython'],
      defaultI2c: { sda: 'GPIO8', scl: 'GPIO9' },
      defaultSpi: { mosi: 'GPIO7', miso: 'GPIO2', sck: 'GPIO6', cs: 'GPIO10' },
      defaultUart: { tx: 'GPIO21', rx: 'GPIO20' },
      pinAliases: {
        ...numericAliases(0, 10, 'GPIO'),
        '20': 'GPIO20',
        '21': 'GPIO21',
        'SDA': 'GPIO8',
        'SCL': 'GPIO9',
        'TX': 'GPIO21',
        'RX': 'GPIO20',
        'SS': 'GPIO10',
        'MOSI': 'GPIO7',
        'MISO': 'GPIO2',
        'SCK': 'GPIO6',
        'A0': 'GPIO0',
        'A1': 'GPIO1',
        'A2': 'GPIO2',
        'A3': 'GPIO3',
        'A4': 'GPIO4',
        'A5': 'GPIO5',
        '3.3V': '3V3',
        'GND.1': 'GND',
        'LED_BUILTIN': 'GPIO8',
      },
    },
    240,
    360,
    [
      ...column(
        Array.from({ length: 11 }, (_, i) => gpio(`GPIO${i}`, { pwmCapable: true })),
        0,
        30,
        30
      ),
      ...column(
        [
          gpio('GPIO18', { pwmCapable: true }),
          gpio('GPIO19', { pwmCapable: true }),
          gpio('GPIO20', { uartBus: 0 }),
          gpio('GPIO21', { uartBus: 0 }),
        ],
        240,
        30,
        30
      ),
      ...row([power('3V3', '3.3V'), gnd('GND'), power('5V')], 360, 240, 70),
      pin(gpio('EN'), 120, 0),
    ],
    ['esp32', 'c3', 'riscv', 'wifi']
  ),

  /* ------------------------------------------------------------------ */
  /* 10. ESP8266 NodeMCU v3                                              */
  /* ------------------------------------------------------------------ */
  mkMcu(
    'esp8266-nodemcu',
    'ESP8266 NodeMCU v3',
    'NodeMCU v3',
    '80 MHz Xtensa L106, 4 MB flash ve Wi-Fi. Ucuz IoT düğümleri ve MicroPython için popüler kart.',
    '80 MHz Xtensa L106 with 4 MB flash and Wi-Fi. A popular board for low-cost IoT nodes and MicroPython.',
    {
      arch: 'xtensa-lx6',
      familyLabel: 'ESP8266 (80MHz)',
      clockHz: 80_000_000,
      flashBytes: 4_194_304,
      sramBytes: 81_920,
      eepromBytes: 0,
      ioVoltage: 3.3,
      adcBits: 10,
      adcVref: 1.0,
      pwmBits: 10,
      maxPinCurrentMa: 12,
      maxTotalCurrentMa: 200,
      activeCurrentMa: 170,
      sleepCurrentUa: 20_000,
      executionEngine: 'cpp-vm',
      supportedLanguages: ['cpp', 'micropython'],
      defaultI2c: { sda: 'D2', scl: 'D1' },
      defaultSpi: { mosi: 'D7', miso: 'D6', sck: 'D5', cs: 'D8' },
      defaultUart: { tx: 'TX', rx: 'RX' },
      pinAliases: {
        ...numericAliases(0, 8, 'D'),
        'A0': 'A0',
        'SDA': 'D2',
        'SCL': 'D1',
        'TX': 'TX',
        'RX': 'RX',
        'SS': 'D8',
        'MOSI': 'D7',
        'MISO': 'D6',
        'SCK': 'D5',
        '3.3V': '3V3',
        'GND.1': 'GND',
        'LED_BUILTIN': 'D4',
      },
    },
    320,
    460,
    [
      ...row(
        Array.from({ length: 9 }, (_, i) => gpio(`D${i}`, { pwmCapable: true })),
        0,
        320,
        30
      ),
      ...row(
        [
          analog('A0', 0),
          { id: 'RX', type: 'uart_rx', uartBus: 0 },
          { id: 'TX', type: 'uart_tx', uartBus: 0 },
          power('3V3', '3.3V'),
          power('VIN'),
          gnd('GND'),
        ],
        460,
        320,
        50
      ),
      pin(gpio('EN'), 160, 0),
    ],
    ['esp8266', 'wifi', 'nodemcu']
  ),

  /* ------------------------------------------------------------------ */
  /* 11. Raspberry Pi Pico                                               */
  /* ------------------------------------------------------------------ */
  mkMcu(
    'rpi-pico',
    'Raspberry Pi Pico',
    'Pico',
    'RP2040 çift Cortex-M0+ 133 MHz, 2 MB flash, 264 KB SRAM ve 26 GPIO. PIO çevre birimleri ile esnek I/O.',
    'RP2040 dual Cortex-M0+ at 133 MHz, 2 MB flash, 264 KB SRAM and 26 GPIO. Flexible I/O via PIO peripherals.',
    {
      arch: 'arm-m0',
      familyLabel: 'RP2040 (Dual Cortex-M0+ 133MHz)',
      clockHz: 133_000_000,
      flashBytes: 2_097_152,
      sramBytes: 270_336,
      eepromBytes: 0,
      ioVoltage: 3.3,
      adcBits: 12,
      adcVref: 3.3,
      pwmBits: 16,
      maxPinCurrentMa: 12,
      maxTotalCurrentMa: 300,
      activeCurrentMa: 90,
      sleepCurrentUa: 1_000,
      executionEngine: 'rp2040js',
      supportedLanguages: ['cpp', 'micropython'],
      defaultI2c: { sda: 'GP0', scl: 'GP1' },
      defaultSpi: { mosi: 'GP3', miso: 'GP4', sck: 'GP2', cs: 'GP5' },
      defaultUart: { tx: 'GP0', rx: 'GP1' },
      pinAliases: {
        ...numericAliases(0, 28, 'GP'),
        'SDA': 'GP0',
        'SCL': 'GP1',
        'TX': 'GP0',
        'RX': 'GP1',
        'SS': 'GP5',
        'MOSI': 'GP3',
        'MISO': 'GP4',
        'SCK': 'GP2',
        'A0': 'GP26',
        'A1': 'GP27',
        'A2': 'GP28',
        'GND': 'GND1',
        'GND.1': 'GND1',
        'GND.2': 'GND2',
        'GND.3': 'GND3',
        'GND.4': 'GND4',
        '3.3V': '3V3',
        'LED_BUILTIN': 'GP25',
      },
    },
    300,
    560,
    [
      ...column(
        Array.from({ length: 15 }, (_, i) => gpio(`GP${i}`, { pwmCapable: true })),
        0,
        30,
        30
      ),
      ...column(
        Array.from({ length: 14 }, (_, i) => gpio(`GP${i + 15}`, { pwmCapable: true })),
        300,
        30,
        30
      ),
      ...row(
        [
          power('3V3', '3.3V'),
          power('VSYS'),
          power('VBUS'),
          gnd('GND1'),
          gnd('GND2'),
          gnd('GND3'),
          gnd('GND4'),
        ],
        560,
        300,
        40
      ),
    ],
    ['rp2040', 'pico', 'arm']
  ),

  /* ------------------------------------------------------------------ */
  /* 12. Raspberry Pi Pico W                                             */
  /* ------------------------------------------------------------------ */
  mkMcu(
    'rpi-pico-w',
    'Raspberry Pi Pico W',
    'Pico W',
    'RP2040 + CYW43439 Wi-Fi/BLE modüllü Pico. Aynı 26 GPIO ve PIO gücü, kablosuz bağlantı eklenmiş hali.',
    'Pico with an RP2040 plus CYW43439 Wi-Fi/BLE module. Same 26 GPIO and PIO capability with wireless connectivity.',
    {
      arch: 'arm-m0',
      familyLabel: 'RP2040 + CYW43439 WiFi',
      clockHz: 133_000_000,
      flashBytes: 2_097_152,
      sramBytes: 270_336,
      eepromBytes: 0,
      ioVoltage: 3.3,
      adcBits: 12,
      adcVref: 3.3,
      pwmBits: 16,
      maxPinCurrentMa: 12,
      maxTotalCurrentMa: 300,
      activeCurrentMa: 120,
      sleepCurrentUa: 2_000,
      executionEngine: 'rp2040js',
      supportedLanguages: ['cpp', 'micropython'],
      defaultI2c: { sda: 'GP0', scl: 'GP1' },
      defaultSpi: { mosi: 'GP3', miso: 'GP4', sck: 'GP2', cs: 'GP5' },
      defaultUart: { tx: 'GP0', rx: 'GP1' },
      pinAliases: {
        ...numericAliases(0, 28, 'GP'),
        'SDA': 'GP0',
        'SCL': 'GP1',
        'TX': 'GP0',
        'RX': 'GP1',
        'SS': 'GP5',
        'MOSI': 'GP3',
        'MISO': 'GP4',
        'SCK': 'GP2',
        'A0': 'GP26',
        'A1': 'GP27',
        'A2': 'GP28',
        'GND': 'GND1',
        'GND.1': 'GND1',
        'GND.2': 'GND2',
        'GND.3': 'GND3',
        'GND.4': 'GND4',
        '3.3V': '3V3',
        'LED_BUILTIN': 'GP25',
      },
    },
    300,
    560,
    [
      ...column(
        Array.from({ length: 15 }, (_, i) => gpio(`GP${i}`, { pwmCapable: true })),
        0,
        30,
        30
      ),
      ...column(
        Array.from({ length: 14 }, (_, i) => gpio(`GP${i + 15}`, { pwmCapable: true })),
        300,
        30,
        30
      ),
      ...row(
        [
          power('3V3', '3.3V'),
          power('VSYS'),
          power('VBUS'),
          gnd('GND1'),
          gnd('GND2'),
          gnd('GND3'),
          gnd('GND4'),
        ],
        560,
        300,
        40
      ),
    ],
    ['rp2040', 'pico', 'wifi', 'arm']
  ),

  /* ------------------------------------------------------------------ */
  /* 13. STM32F103C8T6 Blue Pill                                         */
  /* ------------------------------------------------------------------ */
  mkMcu(
    'stm32-bluepill',
    'STM32F103C8T6 Blue Pill',
    'Blue Pill',
    'Cortex-M3 72 MHz, 64 KB flash, 20 KB SRAM. Ucuz ve güçlü STM32 geliştirme kartı; ST-Link ile programlanır.',
    'Cortex-M3 at 72 MHz with 64 KB flash and 20 KB SRAM. Inexpensive yet capable STM32 board programmed via ST-Link.',
    {
      arch: 'arm-m3',
      familyLabel: 'STM32F103C8T6 (Cortex-M3 72MHz)',
      clockHz: 72_000_000,
      flashBytes: 65_536,
      sramBytes: 20_480,
      eepromBytes: 0,
      ioVoltage: 3.3,
      adcBits: 12,
      adcVref: 3.3,
      pwmBits: 16,
      maxPinCurrentMa: 20,
      maxTotalCurrentMa: 150,
      activeCurrentMa: 80,
      sleepCurrentUa: 5_000,
      executionEngine: 'cpp-vm',
      supportedLanguages: ['cpp'],
      defaultI2c: { sda: 'PB7', scl: 'PB6' },
      defaultSpi: { mosi: 'PA7', miso: 'PA6', sck: 'PA5', cs: 'PA4' },
      defaultUart: { tx: 'PA9', rx: 'PA10' },
      pinAliases: {
        ...numericAliases(0, 15, 'PA'),
        ...Object.fromEntries(Array.from({ length: 16 }, (_, i) => [`PB${i}`, `PB${i}`])),
        'A0': 'PA0',
        'A1': 'PA1',
        'A2': 'PA2',
        'A3': 'PA3',
        'A4': 'PA4',
        'A5': 'PA5',
        'A6': 'PA6',
        'A7': 'PA7',
        'SDA': 'PB7',
        'SCL': 'PB6',
        'TX': 'PA9',
        'RX': 'PA10',
        'SS': 'PA4',
        'MOSI': 'PA7',
        'MISO': 'PA6',
        'SCK': 'PA5',
        '3.3V': '3V3',
        'GND.1': 'GND',
        'LED_BUILTIN': 'PC13',
      },
    },
    300,
    620,
    [
      ...column(
        Array.from({ length: 16 }, (_, i) => gpio(`PA${i}`, { pwmCapable: true })),
        0,
        30,
        30
      ),
      ...column(
        Array.from({ length: 16 }, (_, i) => gpio(`PB${i}`, { pwmCapable: true })),
        300,
        30,
        30
      ),
      ...row(
        [gpio('PC13'), gpio('PC14'), gpio('PC15'), gnd('GND'), power('5V'), power('3V3', '3.3V')],
        620,
        300,
        45
      ),
    ],
    ['stm32', 'arm', 'cortex-m3']
  ),

  /* ------------------------------------------------------------------ */
  /* 14. STM32F411CEU6 Black Pill                                        */
  /* ------------------------------------------------------------------ */
  mkMcu(
    'stm32-blackpill',
    'STM32F411CEU6 Black Pill',
    'Black Pill',
    'Cortex-M4F 100 MHz, 512 KB flash, 128 KB SRAM ve FPU/DSP. Blue Pill pinoutunun çok daha güçlü halefi.',
    'Cortex-M4F at 100 MHz with 512 KB flash, 128 KB SRAM plus FPU/DSP. A much more powerful successor to the Blue Pill pinout.',
    {
      arch: 'arm-m4',
      familyLabel: 'STM32F411CEU6 (Cortex-M4F 100MHz)',
      clockHz: 100_000_000,
      flashBytes: 524_288,
      sramBytes: 131_072,
      eepromBytes: 0,
      ioVoltage: 3.3,
      adcBits: 12,
      adcVref: 3.3,
      pwmBits: 16,
      maxPinCurrentMa: 20,
      maxTotalCurrentMa: 200,
      activeCurrentMa: 100,
      sleepCurrentUa: 4_000,
      executionEngine: 'cpp-vm',
      supportedLanguages: ['cpp'],
      defaultI2c: { sda: 'PB7', scl: 'PB6' },
      defaultSpi: { mosi: 'PA7', miso: 'PA6', sck: 'PA5', cs: 'PA4' },
      defaultUart: { tx: 'PA9', rx: 'PA10' },
      pinAliases: {
        ...numericAliases(0, 15, 'PA'),
        ...Object.fromEntries(Array.from({ length: 16 }, (_, i) => [`PB${i}`, `PB${i}`])),
        'A0': 'PA0',
        'A1': 'PA1',
        'A2': 'PA2',
        'A3': 'PA3',
        'A4': 'PA4',
        'A5': 'PA5',
        'A6': 'PA6',
        'A7': 'PA7',
        'SDA': 'PB7',
        'SCL': 'PB6',
        'TX': 'PA9',
        'RX': 'PA10',
        'SS': 'PA4',
        'MOSI': 'PA7',
        'MISO': 'PA6',
        'SCK': 'PA5',
        '3.3V': '3V3',
        'GND.1': 'GND',
        'LED_BUILTIN': 'PC13',
      },
    },
    300,
    620,
    [
      ...column(
        Array.from({ length: 16 }, (_, i) => gpio(`PA${i}`, { pwmCapable: true })),
        0,
        30,
        30
      ),
      ...column(
        Array.from({ length: 16 }, (_, i) => gpio(`PB${i}`, { pwmCapable: true })),
        300,
        30,
        30
      ),
      ...row(
        [gpio('PC13'), gpio('PC14'), gpio('PC15'), gnd('GND'), power('5V'), power('3V3', '3.3V')],
        620,
        300,
        45
      ),
    ],
    ['stm32', 'arm', 'cortex-m4', 'fpu']
  ),

  /* ------------------------------------------------------------------ */
  /* 15. Teensy 4.1                                                      */
  /* ------------------------------------------------------------------ */
  mkMcu(
    'teensy-41',
    'Teensy 4.1',
    'Teensy 4.1',
    'ARM Cortex-M7 600 MHz, 8 MB flash, 1 MB SRAM ve Ethernet/SD seçenekleri. Ses ve DSP projeleri için üst düzey kart.',
    'ARM Cortex-M7 at 600 MHz with 8 MB flash, 1 MB SRAM and Ethernet/SD options. A high-end board for audio and DSP work.',
    {
      arch: 'arm-m7',
      familyLabel: 'Teensy 4.1 (ARM Cortex-M7 600MHz)',
      clockHz: 600_000_000,
      flashBytes: 8_388_608,
      sramBytes: 1_048_576,
      eepromBytes: 0,
      ioVoltage: 3.3,
      adcBits: 12,
      adcVref: 3.3,
      pwmBits: 16,
      maxPinCurrentMa: 10,
      maxTotalCurrentMa: 200,
      activeCurrentMa: 200,
      sleepCurrentUa: 3_000,
      executionEngine: 'cpp-vm',
      supportedLanguages: ['cpp'],
      defaultI2c: { sda: 'D18', scl: 'D19' },
      defaultSpi: { mosi: 'D11', miso: 'D12', sck: 'D13', cs: 'D10' },
      defaultUart: { tx: 'D1', rx: 'D0' },
      pinAliases: {
        ...numericAliases(0, 41, 'D'),
        'A0': 'D14',
        'A1': 'D15',
        'A2': 'D16',
        'A3': 'D17',
        'A4': 'D18',
        'A5': 'D19',
        'A6': 'D20',
        'A7': 'D21',
        'A8': 'D22',
        'A9': 'D23',
        'A10': 'D24',
        'A11': 'D25',
        'A12': 'D26',
        'A13': 'D27',
        'A14': 'D38',
        'A15': 'D39',
        'A16': 'D40',
        'A17': 'D41',
        'SDA': 'D18',
        'SCL': 'D19',
        'TX': 'D1',
        'RX': 'D0',
        'SS': 'D10',
        'MOSI': 'D11',
        'MISO': 'D12',
        'SCK': 'D13',
        '3.3V': '3V3',
        'GND': 'GND1',
        'GND.1': 'GND1',
        'GND.2': 'GND2',
        'GND.3': 'GND3',
        'LED_BUILTIN': 'D13',
      },
    },
    760,
    230,
    [
      // Official PJRC Teensy 4.1 Top Row (left to right, 24 pins): VIN, GND, 3.3V, 23..13, 41..32
      ...row(
        [
          power('VIN', 'VIN'),
          gnd('GND1', 'GND'),
          power('3V3', '3.3V'),
          { ...gpio('D23', { pwmCapable: true, adcChannel: 9, aliases: ['A9', '23'] }), name: '23/A9' },
          { ...gpio('D22', { pwmCapable: true, adcChannel: 8, aliases: ['A8', '22'] }), name: '22/A8' },
          { ...gpio('D21', { pwmCapable: true, adcChannel: 7, aliases: ['A7', '21'] }), name: '21/A7' },
          { ...gpio('D20', { pwmCapable: true, adcChannel: 6, aliases: ['A6', '20'] }), name: '20/A6' },
          { ...gpio('D19', { pwmCapable: true, adcChannel: 5, i2cBus: 0, aliases: ['A5', '19', 'SCL'] }), name: '19/A5' },
          { ...gpio('D18', { pwmCapable: true, adcChannel: 4, i2cBus: 0, aliases: ['A4', '18', 'SDA'] }), name: '18/A4' },
          { ...gpio('D17', { pwmCapable: true, adcChannel: 3, aliases: ['A3', '17'] }), name: '17/A3' },
          { ...gpio('D16', { pwmCapable: true, adcChannel: 2, aliases: ['A2', '16'] }), name: '16/A2' },
          { ...gpio('D15', { pwmCapable: true, adcChannel: 1, aliases: ['A1', '15'] }), name: '15/A1' },
          { ...gpio('D14', { pwmCapable: true, adcChannel: 0, aliases: ['A0', '14'] }), name: '14/A0' },
          { ...gpio('D13', { pwmCapable: true, spiBus: 0, aliases: ['13', 'SCK'] }), name: '13' },
          { ...gpio('D41', { pwmCapable: true, adcChannel: 17, aliases: ['A17', '41'] }), name: '41/A17' },
          { ...gpio('D40', { pwmCapable: true, adcChannel: 16, aliases: ['A16', '40'] }), name: '40/A16' },
          { ...gpio('D39', { pwmCapable: true, adcChannel: 15, aliases: ['A15', '39'] }), name: '39/A15' },
          { ...gpio('D38', { pwmCapable: true, adcChannel: 14, aliases: ['A14', '38'] }), name: '38/A14' },
          { ...gpio('D37', { pwmCapable: true, aliases: ['37'] }), name: '37' },
          { ...gpio('D36', { pwmCapable: true, aliases: ['36'] }), name: '36' },
          { ...gpio('D35', { pwmCapable: true, aliases: ['35'] }), name: '35' },
          { ...gpio('D34', { pwmCapable: true, aliases: ['34'] }), name: '34' },
          { ...gpio('D33', { pwmCapable: true, aliases: ['33'] }), name: '33' },
          { ...gpio('D32', { pwmCapable: true, aliases: ['32'] }), name: '32' },
        ],
        0,
        760,
        30
      ),
      // Official PJRC Teensy 4.1 Bottom Row (left to right, 24 pins): GND, 0..12, 3.3V, 24..31, GND
      ...row(
        [
          gnd('GND2', 'GND'),
          { ...gpio('D0', { pwmCapable: true, uartBus: 0, aliases: ['0', 'RX'] }), name: '0' },
          { ...gpio('D1', { pwmCapable: true, uartBus: 0, aliases: ['1', 'TX'] }), name: '1' },
          { ...gpio('D2', { pwmCapable: true, aliases: ['2'] }), name: '2' },
          { ...gpio('D3', { pwmCapable: true, aliases: ['3'] }), name: '3' },
          { ...gpio('D4', { pwmCapable: true, aliases: ['4'] }), name: '4' },
          { ...gpio('D5', { pwmCapable: true, aliases: ['5'] }), name: '5' },
          { ...gpio('D6', { pwmCapable: true, aliases: ['6'] }), name: '6' },
          { ...gpio('D7', { pwmCapable: true, aliases: ['7'] }), name: '7' },
          { ...gpio('D8', { pwmCapable: true, aliases: ['8'] }), name: '8' },
          { ...gpio('D9', { pwmCapable: true, aliases: ['9'] }), name: '9' },
          { ...gpio('D10', { pwmCapable: true, spiBus: 0, aliases: ['10', 'CS', 'SS'] }), name: '10' },
          { ...gpio('D11', { pwmCapable: true, spiBus: 0, aliases: ['11', 'MOSI'] }), name: '11' },
          { ...gpio('D12', { pwmCapable: true, spiBus: 0, aliases: ['12', 'MISO'] }), name: '12' },
          power('3V3_2', '3.3V'),
          { ...gpio('D24', { pwmCapable: true, adcChannel: 10, aliases: ['A10', '24'] }), name: '24/A10' },
          { ...gpio('D25', { pwmCapable: true, adcChannel: 11, aliases: ['A11', '25'] }), name: '25/A11' },
          { ...gpio('D26', { pwmCapable: true, adcChannel: 12, aliases: ['A12', '26'] }), name: '26/A12' },
          { ...gpio('D27', { pwmCapable: true, adcChannel: 13, aliases: ['A13', '27'] }), name: '27/A13' },
          { ...gpio('D28', { pwmCapable: true, aliases: ['28'] }), name: '28' },
          { ...gpio('D29', { pwmCapable: true, aliases: ['29'] }), name: '29' },
          { ...gpio('D30', { pwmCapable: true, aliases: ['30'] }), name: '30' },
          { ...gpio('D31', { pwmCapable: true, aliases: ['31'] }), name: '31' },
          gnd('GND3', 'GND'),
        ],
        230,
        760,
        30
      ),
    ],
    ['teensy', 'arm', 'cortex-m7', 'audio']
  ),

  /* ------------------------------------------------------------------ */
  /* 16. AT89C51 / PIC16F877A Classic Lab MCU                            */
  /* ------------------------------------------------------------------ */
  mkMcu(
    'mcs51-at89c51',
    'AT89C51 / PIC16F877A Classic Lab MCU',
    'AT89C51',
    '8051 / PIC16F sınıfı klasik laboratuvar mikrodenetleyicisi. 12 MHz, P0–P3 ve RA–RD portları ile temel gömülü eğitimi.',
    'Classic 8051 / PIC16F-class lab microcontroller. 12 MHz with P0–P3 and RA–RD ports for fundamental embedded training.',
    {
      arch: 'mcs51',
      familyLabel: '8051 / PIC16F (12MHz)',
      clockHz: 12_000_000,
      flashBytes: 8_192,
      sramBytes: 256,
      eepromBytes: 0,
      ioVoltage: 5,
      adcBits: 10,
      adcVref: 5,
      pwmBits: 8,
      maxPinCurrentMa: 20,
      maxTotalCurrentMa: 100,
      activeCurrentMa: 30,
      sleepCurrentUa: 10_000,
      executionEngine: 'cpp-vm',
      supportedLanguages: ['cpp'],
      defaultI2c: { sda: 'P1', scl: 'P2' },
      defaultSpi: { mosi: 'P1', miso: 'P2', sck: 'P3', cs: 'P0' },
      defaultUart: { tx: 'P3', rx: 'P3' },
      pinAliases: {
        'P0': 'P0',
        'P1': 'P1',
        'P2': 'P2',
        'P3': 'P3',
        'RA': 'RA',
        'RB': 'RB',
        'RC': 'RC',
        'RD': 'RD',
        'PORT0': 'P0',
        'PORT1': 'P1',
        'PORT2': 'P2',
        'PORT3': 'P3',
      },
    },
    300,
    300,
    [
      ...column([gpio('P0'), gpio('P1'), gpio('P2'), gpio('P3')], 0, 60, 50),
      ...column([gpio('RA'), gpio('RB'), gpio('RC'), gpio('RD')], 300, 60, 50),
      pin(power('VCC'), 150, 0),
      pin(gnd('GND'), 150, 300),
    ],
    ['8051', 'pic', 'classic', 'education']
  ),
];

const MCU_SPONSORS: Record<string, ComponentDefinition['sponsor']> = {
  'arduino-uno': { vendor: 'Arduino', partNumber: 'A000066 (Uno R3)', datasheetUrl: 'https://docs.arduino.cc/resources/datasheets/A000066-datasheet.pdf', noteTr: 'ATmega328P tabanlı klasik kart.', noteEn: 'Classic ATmega328P board.' },
  'esp32-devkit': { vendor: 'Espressif', partNumber: 'ESP32-DevKitC V4', datasheetUrl: 'https://www.espressif.com/sites/default/files/documentation/esp32_datasheet_en.pdf', noteTr: 'Çift çekirdekli Wi-Fi/BLE MCU.', noteEn: 'Dual-core Wi-Fi/BLE MCU.' },
  'rpi-pico': { vendor: 'Raspberry Pi', partNumber: 'SC0915 (Pico)', datasheetUrl: 'https://datasheets.raspberrypi.com/pico/pico-datasheet.pdf', noteTr: 'RP2040 çift Cortex-M0+.', noteEn: 'RP2040 dual Cortex-M0+.' },
};
for (const c of MCUS) {
  const s = MCU_SPONSORS[c.type];
  if (s) c.sponsor = s;
}

export default MCUS;
