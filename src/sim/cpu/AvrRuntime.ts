/**
 * SILICORE LAB — Real AVR8 execution runtime (avr8js)
 *
 * Supports ATmega328P / ATmega2560 / ATtiny85 with the real cycle-accurate
 * AVR instruction set.  Two program sources are accepted:
 *
 *   • Intel HEX  (.hex)  — parsed straight into the flash / progMem arrays
 *   • AVR assembly (.S/.asm) — preprocessed then assembled with avr8js'
 *     built-in assembler (`assemble()` from utils/assembler.js)
 *
 * GPIO, timers, USART, TWI, SPI, ADC, EEPROM and the clock prescaler are all
 * instantiated as real avr8js peripherals and bridged to `McuBusHooks`.
 */

import {
  CPU,
  avrInstruction,
  AVRIOPort,
  PinState,
  portAConfig,
  portBConfig,
  portCConfig,
  portDConfig,
  portEConfig,
  portFConfig,
  portGConfig,
  portHConfig,
  portJConfig,
  portKConfig,
  portLConfig,
  AVRTimer,
  timer0Config,
  timer1Config,
  timer2Config,
  AVRUSART,
  usart0Config,
  AVRADC,
  adcConfig,
  AVRTWI,
  twiConfig,
  AVRSPI,
  spiConfig,
  AVREEPROM,
  EEPROMMemoryBackend,
  eepromConfig,
  AVRClock,
  clockConfig,
} from 'avr8js';
import type { AVRPortConfig, TWIEventHandler } from 'avr8js';
import { assemble } from 'avr8js/dist/esm/utils/assembler.js';

import type { CompileDiagnostic, McuTelemetry, PinElectricalState, ProjectFile } from '../../types/simulator';
import type { McuSpecs } from '../../types/catalog';
import type { IMcuRuntime, McuBusHooks, McuPinOutput } from './McuRuntimeManager';

/* -------------------------------------------------------------------------- */
/*  Intel HEX                                                                  */
/* -------------------------------------------------------------------------- */

interface HexResult {
  bytes: Uint8Array;
  used: number;
  error?: string;
}

export function parseIntelHex(text: string, maxBytes: number): HexResult {
  const bytes = new Uint8Array(maxBytes);
  let used = 0;
  let base = 0;
  const lines = text.split(/\r?\n/);
  for (let ln = 0; ln < lines.length; ln++) {
    const line = lines[ln].trim();
    if (!line) continue;
    if (line[0] !== ':') {
      return { bytes, used, error: `Line ${ln + 1}: Intel HEX record must start with ':'` };
    }
    const hex = line.slice(1);
    if (hex.length < 10 || hex.length % 2 !== 0) {
      return { bytes, used, error: `Line ${ln + 1}: malformed Intel HEX record` };
    }
    const len = parseInt(hex.slice(0, 2), 16);
    const addr = parseInt(hex.slice(2, 6), 16);
    const type = parseInt(hex.slice(6, 8), 16);
    const dataHex = hex.slice(8, 8 + len * 2);
    if (type === 0x00) {
      for (let i = 0; i < len; i++) {
        const b = parseInt(dataHex.slice(i * 2, i * 2 + 2), 16);
        const at = base + addr + i;
        if (at >= 0 && at < maxBytes) {
          bytes[at] = b;
          if (at + 1 > used) used = at + 1;
        }
      }
    } else if (type === 0x01) {
      break;
    } else if (type === 0x02) {
      base = parseInt(hex.slice(8, 12), 16) << 4;
    } else if (type === 0x04) {
      base = parseInt(hex.slice(8, 12), 16) << 16;
    }
    // type 03/05 (start address) are irrelevant for a bare-metal simulator
  }
  return { bytes, used };
}

/* -------------------------------------------------------------------------- */
/*  AVR assembly preprocessor                                                  */
/* -------------------------------------------------------------------------- */

const ASM_SKIP =
  /^\.(?:include|device|list|nolist|listmac|cseg|dseg|eseg|def|undef|macro|endm|if|ifdef|ifndef|else|endif|error|warning|message|func|endfunc)\b/i;

export function preprocessAvrAsm(source: string): string {
  const equ = new Map<string, string>([
    ['PINB', '0x03'],
    ['DDRB', '0x04'],
    ['PORTB', '0x05'],
    ['PINC', '0x06'],
    ['DDRC', '0x07'],
    ['PORTC', '0x08'],
    ['PIND', '0x09'],
    ['DDRD', '0x0A'],
    ['PORTD', '0x0B'],
    ['TIFR0', '0x15'],
    ['TIFR1', '0x16'],
    ['TIFR2', '0x17'],
    ['PCIFR', '0x1B'],
    ['EIFR', '0x1C'],
    ['EIMSK', '0x1D'],
    ['EECR', '0x1F'],
    ['EEDR', '0x20'],
    ['EEARL', '0x21'],
    ['EEARH', '0x22'],
    ['GTCCR', '0x23'],
    ['TCCR0A', '0x24'],
    ['TCCR0B', '0x25'],
    ['TCNT0', '0x26'],
    ['OCR0A', '0x27'],
    ['OCR0B', '0x28'],
    ['SPCR', '0x2C'],
    ['SPSR', '0x2D'],
    ['SPDR', '0x2E'],
    ['SPL', '0x3D'],
    ['SPH', '0x3E'],
    ['SREG', '0x3F'],
  ]);
  const lines = source.split(/\r?\n/);
  const out: string[] = [];

  for (const raw of lines) {
    const line = raw.replace(/[;#].*$/, '').trim();
    if (!line) {
      out.push('');
      continue;
    }
    const eq = line.match(/^\.(?:equ|set)\s+([A-Za-z_]\w*)\s*(?:=|,)?\s*(.+)$/i);
    if (eq) {
      equ.set(eq[1], eq[2].trim());
      out.push('');
      continue;
    }
    if (ASM_SKIP.test(line)) {
      out.push('');
      continue;
    }
    const org = line.match(/^\.org\s+(.+)$/i);
    if (org) {
      out.push(`_LOC ${org[1]}`);
      continue;
    }
    const db = line.match(/^\.(?:db|byte)\s+(.+)$/i);
    if (db) {
      const vals = db[1].split(',').map((v) => parseInt(v.trim(), 0) & 0xff);
      for (let i = 0; i < vals.length; i += 2) {
        out.push(`_IW ${vals[i] | ((vals[i + 1] ?? 0) << 8)}`);
      }
      continue;
    }
    const dw = line.match(/^\.(?:dw|word)\s+(.+)$/i);
    if (dw) {
      for (const v of dw[1].split(',')) out.push(`_IW ${parseInt(v.trim(), 0) & 0xffff}`);
      continue;
    }
    out.push(line);
  }

  let joined = out.join('\n');
  const names = [...equ.keys()].sort((a, b) => b.length - a.length);
  for (const name of names) {
    const value = equ.get(name)!;
    // Only replace standalone identifiers (registers / labels are untouched).
    joined = joined.replace(new RegExp(`\\b${name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`, 'g'), value);
  }
  return joined;
}

/* -------------------------------------------------------------------------- */
/*  Pin description                                                            */
/* -------------------------------------------------------------------------- */

interface AvrPin {
  name: string;
  port: AVRIOPort | null;
  bit: number;
  adcChannel?: number;
}

interface PwmChannel {
  timer: AVRTimer;
  comReg: number;
  comShift: number;
  ocrReg: number;
  csReg: number;
  bits: 8 | 16;
  top: () => number;
}

/* -------------------------------------------------------------------------- */
/*  Runtime                                                                    */
/* -------------------------------------------------------------------------- */

export class AvrRuntime implements IMcuRuntime {
  readonly partId: string;

  private cpu!: CPU;
  private specs!: McuSpecs;
  private clock!: AVRClock;
  private ports = new Map<string, AVRIOPort>();
  private timers: AVRTimer[] = [];
  private usart!: AVRUSART;
  private twi!: AVRTWI;
  private spi!: AVRSPI;
  private adc!: AVRADC;
  private eeprom!: AVREEPROM;

  private pinMap = new Map<string, AvrPin>();
  private adcPinByChannel: string[] = [];
  private pwmByPin = new Map<string, PwmChannel>();

  private simTimeNs = 0;
  private flashUsedBytes = 0;
  private loaded = false;
  private running = false;
  private haltedReason?: string;

  private hooks: McuBusHooks | null = null;
  private lastInput = new Map<string, boolean>();
  private lastPortValue = new Map<string, number>();
  private pendingSerial = '';
  private serialRx: number[] = [];
  private lastI2cScan: number[] = [];
  private lastTelemetryNs = 0;
  private lastTelemetryCycles = 0;
  private measuredIps = 0;

  private progMem!: Uint16Array;

  constructor(partId = 'mcu') {
    this.partId = partId;
  }

  /* ---------------------------------------------------------------------- */
  /*  Load                                                                   */
  /* ---------------------------------------------------------------------- */

  load(files: ProjectFile[], specs: McuSpecs): CompileDiagnostic[] {
    this.specs = specs;
    this.haltedReason = undefined;
    const diagnostics: CompileDiagnostic[] = [];

    const codeFiles = files.filter((f) => f.language !== 'json');
    const hexFile = codeFiles.find((f) => f.language === 'hex' || /\.(hex|ihex)$/i.test(f.name));
    const asmFile =
      codeFiles.find((f) => f.language === 'avr-asm') ??
      codeFiles.find((f) => /\.(s|asm|inc)$/i.test(f.name));

    this.ensureCpu(specs);

    if (hexFile) {
      const maxBytes = Math.min(specs.flashBytes, this.progMem.length * 2);
      const parsed = parseIntelHex(hexFile.content, maxBytes);
      if (parsed.error) {
        diagnostics.push({
          line: 1,
          column: 1,
          severity: 'error',
          message: parsed.error,
          file: hexFile.name,
        });
      }
      this.progMem.fill(0);
      for (let i = 0; i + 1 < parsed.bytes.length; i += 2) {
        this.progMem[i >> 1] = parsed.bytes[i] | (parsed.bytes[i + 1] << 8);
      }
      this.flashUsedBytes = parsed.used;
      this.loaded = diagnostics.every((d) => d.severity !== 'error') && parsed.used > 0;
      this.running = this.loaded;
      if (!this.loaded) this.haltedReason = parsed.error ? 'hex parse error' : 'empty hex';
    } else if (asmFile) {
      const pre = preprocessAvrAsm(asmFile.content);
      const result = assemble(pre);
      if (result.errors.length) {
        for (const err of result.errors.slice(0, 32)) {
          const m = /^Line\s+(\d+):\s*(.*)$/i.exec(err);
          diagnostics.push({
            line: m ? parseInt(m[1], 10) + 1 : 1,
            column: 1,
            severity: 'error',
            message: m ? m[2] : err,
            file: asmFile.name,
          });
        }
      }
      this.progMem.fill(0);
      const bytes = result.bytes;
      for (let i = 0; i + 1 < bytes.length; i += 2) {
        this.progMem[i >> 1] = bytes[i] | (bytes[i + 1] << 8);
      }
      this.flashUsedBytes = bytes.length;
      this.loaded = diagnostics.every((d) => d.severity !== 'error');
      this.running = this.loaded;
      if (!this.loaded) this.haltedReason = 'assembly errors';
    } else {
      diagnostics.push({
        line: 1,
        column: 1,
        severity: 'warning',
        message: 'No .hex or .S/.asm source file found for the AVR runtime.',
        file: 'main',
      });
      this.loaded = false;
      this.haltedReason = 'no program';
    }

    if (this.loaded) this.cpu.reset();
    return diagnostics;
  }

  /** (Re)build the CPU + peripherals when the target MCU changes. */
  private ensureCpu(specs: McuSpecs): void {
    if (this.cpu && this.progMem && this.progMem.length === Math.max(256, specs.flashBytes >> 1)) {
      return;
    }
    this.progMem = new Uint16Array(Math.max(256, specs.flashBytes >> 1));
    this.cpu = new CPU(this.progMem, specs.sramBytes);
    this.buildPeripherals(specs);
  }

  private buildPeripherals(specs: McuSpecs): void {
    this.ports.clear();
    this.timers = [];
    this.pinMap.clear();
    this.adcPinByChannel = [];
    this.pwmByPin.clear();

    const isMega = /mega|2560/i.test(specs.familyLabel) || specs.flashBytes > 100_000;
    const isTiny = /attiny/i.test(specs.familyLabel) || specs.flashBytes <= 8 * 1024;

    const mkPort = (config: Readonly<AVRPortConfig>): AVRIOPort => {
      const port = new AVRIOPort(this.cpu, config);
      port.addListener((value) => {
        this.lastPortValue.set(String(config.PIN), value);
      });
      return port;
    };

    let portB: AVRIOPort;
    let portC: AVRIOPort | null = null;
    let portD: AVRIOPort | null = null;

    if (isMega) {
      const portA = mkPort(portAConfig);
      portB = mkPort(portBConfig);
      portC = mkPort(portCConfig);
      portD = mkPort(portDConfig);
      const portE = mkPort(portEConfig);
      const portF = mkPort(portFConfig);
      const portG = mkPort(portGConfig);
      const portH = mkPort(portHConfig);
      const portJ = mkPort(portJConfig);
      const portK = mkPort(portKConfig);
      const portL = mkPort(portLConfig);
      this.ports.set('A', portA);
      this.ports.set('B', portB);
      this.ports.set('C', portC);
      this.ports.set('D', portD);
      this.ports.set('E', portE);
      this.ports.set('F', portF);
      this.ports.set('G', portG);
      this.ports.set('H', portH);
      this.ports.set('J', portJ);
      this.ports.set('K', portK);
      this.ports.set('L', portL);

      // Arduino Mega 2560 authentic pin-to-port header mapping
      this.addPin('D0', portE, 0);
      this.addPin('D1', portE, 1);
      this.addPin('D2', portE, 4);
      this.addPin('D3', portE, 5);
      this.addPin('D4', portG, 5);
      this.addPin('D5', portE, 3);
      this.addPin('D6', portH, 3);
      this.addPin('D7', portH, 4);
      this.addPin('D8', portH, 5);
      this.addPin('D9', portH, 6);
      this.addPin('D10', portB, 4);
      this.addPin('D11', portB, 5);
      this.addPin('D12', portB, 6);
      this.addPin('D13', portB, 7);
      this.addPin('D14', portJ, 1);
      this.addPin('D15', portJ, 0);
      this.addPin('D16', portH, 1);
      this.addPin('D17', portH, 0);
      this.addPin('D18', portD, 3);
      this.addPin('D19', portD, 2);
      this.addPin('D20', portD, 1);
      this.addPin('D21', portD, 0);
      for (let i = 0; i < 8; i++) this.addPin(`D${22 + i}`, portA, i);
      for (let i = 0; i < 8; i++) this.addPin(`D${30 + i}`, portC, 7 - i);
      this.addPin('D38', portD, 7);
      this.addPin('D39', portG, 2);
      this.addPin('D40', portG, 1);
      this.addPin('D41', portG, 0);
      for (let i = 0; i < 8; i++) this.addPin(`D${42 + i}`, portL, 7 - i);
      this.addPin('D50', portB, 3);
      this.addPin('D51', portB, 2);
      this.addPin('D52', portB, 1);
      this.addPin('D53', portB, 0);
      for (let i = 0; i < 8; i++) this.addPin(`A${i}`, portF, i, i);
      for (let i = 0; i < 8; i++) this.addPin(`A${8 + i}`, portK, i, i + 8);
    } else if (isTiny) {
      // ATtiny85 PORTB registers live at I/O 0x16/0x17/0x18 (data 0x36/0x37/0x38)
      const tinyPortBConfig: AVRPortConfig = {
        ...portBConfig,
        PIN: 0x36,
        DDR: 0x37,
        PORT: 0x38,
      };
      portB = mkPort(tinyPortBConfig);
      this.ports.set('B', portB);
      // ATtiny85 pins are PB0..PB5; ADC0..ADC3 = PB5, PB2, PB4, PB3
      this.addPin('PB0', portB, 0);
      this.addPin('PB1', portB, 1);
      this.addPin('PB2', portB, 2, 1);
      this.addPin('PB3', portB, 3, 3);
      this.addPin('PB4', portB, 4, 2);
      this.addPin('PB5', portB, 5, 0);
    } else {
      // ATmega328P / Uno / Nano / Pro Mini
      portB = mkPort(portBConfig);
      portC = mkPort(portCConfig);
      portD = mkPort(portDConfig);
      this.ports.set('B', portB);
      this.ports.set('C', portC);
      this.ports.set('D', portD);
      for (let i = 0; i < 8; i++) this.addPin(`D${i}`, portD, i);
      for (let i = 0; i < 6; i++) this.addPin(`D${8 + i}`, portB, i);
      for (let i = 0; i < 6; i++) this.addPin(`A${i}`, portC, i, i);
      this.addPin('A6', null, 0, 6);
      this.addPin('A7', null, 0, 7);
      if (specs.defaultI2c?.sda === 'SDA') this.addPin('SDA', portC, 4);
      if (specs.defaultI2c?.scl === 'SCL') this.addPin('SCL', portC, 5);
    }

    // Timers (real PWM generation + millis())
    // Note: ATmega328P TIFR1 (0x36) / TIFR2 (0x37) collide with ATtiny85 PINB (0x36) / DDRB (0x37).
    this.timers = isTiny
      ? [new AVRTimer(this.cpu, timer0Config)]
      : [
          new AVRTimer(this.cpu, timer0Config),
          new AVRTimer(this.cpu, timer1Config),
          new AVRTimer(this.cpu, timer2Config),
        ];

    this.usart = new AVRUSART(this.cpu, usart0Config, specs.clockHz);
    this.usart.onByteTransmit = (value) => {
      this.pendingSerial += String.fromCharCode(value & 0xff);
      if (this.pendingSerial.length > 256) this.flushSerial();
    };

    this.twi = new AVRTWI(this.cpu, twiConfig, specs.clockHz);
    this.twi.eventHandler = new BusTwiHandler(this.twi, () => this.hooks);

    this.spi = new AVRSPI(this.cpu, spiConfig, specs.clockHz);
    this.spi.onByte = (value) => {
      const response = this.hooks?.spiTransfer(specs.defaultSpi?.cs ?? 'D10', value & 0xff) ?? 0xff;
      this.spi.completeTransfer(response & 0xff);
    };

    this.adc = new AVRADC(this.cpu, adcConfig);
    this.adc.avcc = specs.ioVoltage;
    this.adc.aref = specs.adcVref;

    this.eeprom = new AVREEPROM(
      this.cpu,
      new EEPROMMemoryBackend(Math.max(64, specs.eepromBytes || 1024)),
      eepromConfig,
    );

    this.clock = new AVRClock(this.cpu, specs.clockHz, clockConfig);

    this.buildPwmTable(isMega, isTiny);
  }

  private addPin(name: string, port: AVRIOPort | null, bit: number, adcChannel?: number): void {
    const pin: AvrPin = { name, port, bit, adcChannel };
    this.pinMap.set(name.toUpperCase(), pin);
    if (adcChannel !== undefined) this.adcPinByChannel[adcChannel] = name.toUpperCase();
  }

  private buildPwmTable(isMega: boolean, isTiny: boolean): void {
    const t0 = this.timers[0];
    const t1 = this.timers[1];
    const t2 = this.timers[2];
    const top8 = () => 255;
    const top16 = () => {
      const wgm = this.cpu.data[timer1Config.TCCRA] & 0x03;
      const wgmHi = (this.cpu.data[timer1Config.TCCRB] >> 3) & 0x03;
      const mode = (wgmHi << 2) | wgm;
      if (mode === 4 || mode === 12 || mode === 14) {
        return this.cpu.data[timer1Config.ICR] | (this.cpu.data[timer1Config.ICR + 1] << 8);
      }
      return 0xffff;
    };
    const add = (
      pin: string,
      timer: AVRTimer,
      comReg: number,
      comShift: number,
      ocrReg: number,
      csReg: number,
      bits: 8 | 16,
    ) => {
      this.pwmByPin.set(pin, { timer, comReg, comShift, ocrReg, csReg, bits, top: bits === 8 ? top8 : top16 });
    };
    if (isTiny) {
      add('PB0', t0, timer0Config.TCCRA, 6, timer0Config.OCRA, timer0Config.TCCRB, 8);
      add('PB1', t0, timer0Config.TCCRA, 4, timer0Config.OCRB, timer0Config.TCCRB, 8);
      return;
    }
    if (isMega) {
      // Mega 2560 Timer0/1/2 output compare pins (OC0A=D13, OC0B=D4, OC1A=D11, OC1B=D12, OC2A=D10, OC2B=D9)
      add('D13', t0, timer0Config.TCCRA, 6, timer0Config.OCRA, timer0Config.TCCRB, 8);
      add('D4', t0, timer0Config.TCCRA, 4, timer0Config.OCRB, timer0Config.TCCRB, 8);
      add('D11', t1, timer1Config.TCCRA, 6, timer1Config.OCRA, timer1Config.TCCRB, 16);
      add('D12', t1, timer1Config.TCCRA, 4, timer1Config.OCRB, timer1Config.TCCRB, 16);
      add('D10', t2, timer2Config.TCCRA, 6, timer2Config.OCRA, timer2Config.TCCRB, 8);
      add('D9', t2, timer2Config.TCCRA, 4, timer2Config.OCRB, timer2Config.TCCRB, 8);
      return;
    }
    add('D6', t0, timer0Config.TCCRA, 6, timer0Config.OCRA, timer0Config.TCCRB, 8);
    add('D5', t0, timer0Config.TCCRA, 4, timer0Config.OCRB, timer0Config.TCCRB, 8);
    add('D9', t1, timer1Config.TCCRA, 6, timer1Config.OCRA, timer1Config.TCCRB, 16);
    add('D10', t1, timer1Config.TCCRA, 4, timer1Config.OCRB, timer1Config.TCCRB, 16);
    add('D11', t2, timer2Config.TCCRA, 6, timer2Config.OCRA, timer2Config.TCCRB, 8);
    add('D3', t2, timer2Config.TCCRA, 4, timer2Config.OCRB, timer2Config.TCCRB, 8);
  }

  /* ---------------------------------------------------------------------- */
  /*  Pin helpers                                                            */
  /* ---------------------------------------------------------------------- */

  resolvePin(raw: string | number): string | null {
    const text = String(raw).trim();
    const upper = text.toUpperCase();
    const alias = this.specs?.pinAliases?.[text] ?? this.specs?.pinAliases?.[upper];
    if (alias && alias.toUpperCase() !== upper) {
      const resolved = this.resolvePin(alias);
      if (resolved) return resolved;
    }
    if (/^\d+$/.test(upper)) {
      const n = parseInt(upper, 10);
      if (this.pinMap.has(`D${n}`)) return `D${n}`;
      if (this.pinMap.has(`A${n - 14}`)) return `A${n - 14}`;
    }
    if (this.pinMap.has(upper)) return upper;
    return null;
  }

  private pwmInfo(pinName: string): { duty: number; freq: number } | null {
    const ch = this.pwmByPin.get(pinName);
    if (!ch) return null;
    const com = (this.cpu.data[ch.comReg] >> ch.comShift) & 0x03;
    if (com === 0) return null;
    const top = Math.max(1, ch.top());
    const ocr = ch.bits === 8 ? this.cpu.data[ch.ocrReg] : this.cpu.data[ch.ocrReg] | (this.cpu.data[ch.ocrReg + 1] << 8);
    const duty = Math.min(1, Math.max(0, ocr / top));
    const cs = this.cpu.data[ch.csReg] & 0x07;
    const prescalers = [0, 1, 8, 64, 256, 1024, 0, 0];
    const prescaler = prescalers[cs] || 1;
    const freq = this.specs.clockHz / (prescaler * top);
    return { duty, freq };
  }

  /* ---------------------------------------------------------------------- */
  /*  Reset                                                                  */
  /* ---------------------------------------------------------------------- */

  reset(): void {
    if (!this.cpu) return;
    this.cpu.reset();
    this.usart?.reset();
    for (const timer of this.timers) timer.reset();
    this.simTimeNs = 0;
    this.pendingSerial = '';
    this.serialRx = [];
    this.lastInput.clear();
    this.lastTelemetryNs = 0;
    this.lastTelemetryCycles = 0;
    this.measuredIps = 0;
    this.running = this.loaded;
    this.haltedReason = this.loaded ? undefined : this.haltedReason;
  }

  /* ---------------------------------------------------------------------- */
  /*  Step                                                                   */
  /* ---------------------------------------------------------------------- */

  stepTimeNs(dtNs: number, externalPinVoltages: Map<string, number>, hooks: McuBusHooks): void {
    if (!this.loaded || !this.cpu) return;
    this.hooks = hooks;
    const dt = Math.max(0, Math.min(dtNs, 500_000_000));
    this.simTimeNs += dt;

    const voltages = this.normaliseVoltages(externalPinVoltages);
    this.updateInputs(voltages);
    this.drainSerialRx();

    const cyclesTarget = Math.min(400_000, Math.max(32, Math.round((dt * this.specs.clockHz) / 1e9)));
    const start = nowMs();
    let executed = 0;
    while (executed < cyclesTarget) {
      avrInstruction(this.cpu);
      this.cpu.tick();
      executed++;
      if ((executed & 0x3f) === 0 && this.serialRx.length > 0) this.drainSerialRx();
      if ((executed & 0x3ff) === 0 && nowMs() - start > 8) break;
    }

    this.drainSerialRx();
    this.flushSerial();

    // instructions/sec estimate (real measured, smoothed)
    const telDt = this.simTimeNs - this.lastTelemetryNs;
    if (telDt > 50_000_000) {
      const dCycles = this.cpu.cycles - this.lastTelemetryCycles;
      this.measuredIps = Math.round((dCycles / telDt) * 1e9);
      this.lastTelemetryNs = this.simTimeNs;
      this.lastTelemetryCycles = this.cpu.cycles;
    }
  }

  private normaliseVoltages(input: Map<string, number>): Map<string, number> {
    const out = new Map<string, number>();
    for (const [key, value] of input) {
      const pin = this.resolvePin(key);
      if (pin) out.set(pin, value);
    }
    return out;
  }

  private updateInputs(voltages: Map<string, number>): void {
    for (const pin of this.pinMap.values()) {
      if (!pin.port) continue;
      const ddr = this.cpu.data[pin.port.portConfig.DDR];
      if (ddr & (1 << pin.bit)) continue; // output — driven by the CPU
      const portReg = this.cpu.data[pin.port.portConfig.PORT];
      const hasExternal = voltages.has(pin.name);
      const pullup = (portReg & (1 << pin.bit)) !== 0;
      const voltage = hasExternal ? voltages.get(pin.name)! : pullup ? this.specs.ioVoltage : 0;
      const high = voltage > this.specs.ioVoltage * 0.45;
      if (this.lastInput.get(pin.name) !== high) {
        pin.port.setPin(pin.bit, high);
        this.lastInput.set(pin.name, high);
      }
    }

    // Feed the real ADC with the external node voltages.
    for (let ch = 0; ch < this.adcPinByChannel.length; ch++) {
      const name = this.adcPinByChannel[ch];
      if (!name) continue;
      const pin = this.pinMap.get(name);
      if (!pin) continue;
      const pullup = pin.port ? (this.cpu.data[pin.port.portConfig.PORT] & (1 << pin.bit)) !== 0 : false;
      this.adc.channelValues[ch] = voltages.get(name) ?? (pullup ? this.specs.ioVoltage : 0);
    }
  }

  private flushSerial(): void {
    if (!this.pendingSerial) return;
    const text = this.pendingSerial;
    this.pendingSerial = '';
    this.hooks?.onSerialTx(text);
  }

  /* ---------------------------------------------------------------------- */
  /*  Pin outputs / telemetry                                                */
  /* ---------------------------------------------------------------------- */

  getPinOutputs(): Map<string, McuPinOutput> {
    const out = new Map<string, McuPinOutput>();
    if (!this.cpu) return out;

    for (const [name, pin] of this.pinMap) {
      if (!pin.port) continue;
      const ddr = this.cpu.data[pin.port.portConfig.DDR];
      const portReg = this.cpu.data[pin.port.portConfig.PORT];
      const isOutput = (ddr & (1 << pin.bit)) !== 0;
      const high = (portReg & (1 << pin.bit)) !== 0;
      const pwm = isOutput ? this.pwmInfo(name) : null;
      let mode: PinElectricalState['mode'];
      if (pwm) mode = 'PWM';
      else if (isOutput) mode = 'OUTPUT';
      else if (pin.adcChannel !== undefined) mode = 'ANALOG';
      else if ((portReg & (1 << pin.bit)) !== 0) mode = 'INPUT_PULLUP';
      else mode = 'INPUT';

      const duty = pwm ? pwm.duty : isOutput ? (high ? 1 : 0) : 0;
      out.set(name, {
        mode,
        voltage: isOutput ? this.specs.ioVoltage * duty : 0,
        pwmDuty: duty,
        pwmFreqHz: pwm ? pwm.freq : 0,
        digitalOut: isOutput,
      });
    }
    return out;
  }

  getTelemetry(): McuTelemetry {
    const outputs = this.getPinOutputs();
    const pinStates: Record<string, PinElectricalState> = {};
    for (const [name, out] of outputs) {
      pinStates[name] = {
        mode: out.mode,
        digitalOut: out.digitalOut,
        pwmDuty: out.pwmDuty,
        pwmFreqHz: out.pwmFreqHz,
        voltage: out.voltage,
        currentMa: out.digitalOut && out.voltage > 0 ? 4 : 0,
        logicLevel: out.digitalOut ? (out.voltage > this.specs.ioVoltage * 0.5 ? 1 : 0) : 'Z',
      };
    }

    const registers: Record<string, number> = {};
    if (this.cpu) {
      for (let i = 0; i < 32; i++) registers[`r${i}`] = this.cpu.data[i];
      registers.SREG = this.cpu.SREG;
      registers.SP = this.cpu.SP;
    }

    const sp = this.cpu ? this.cpu.SP : 0;
    const sramUsed = this.cpu
      ? Math.min(this.specs.sramBytes, Math.max(0, this.specs.sramBytes - Math.max(0, sp - 0x100)))
      : 0;

    return {
      partId: this.partId,
      arch: this.specs?.arch ?? 'avr',
      engine: 'avr8js',
      clockHz: this.specs?.clockHz ?? 16_000_000,
      simTimeNs: this.simTimeNs,
      cycleCount: this.cpu?.cycles ?? 0,
      instructionsPerSec: this.measuredIps || this.specs?.clockHz || 0,
      pc: this.cpu?.pc ?? 0,
      sp,
      statusReg: this.cpu?.SREG ?? 0,
      registers,
      flashUsedBytes: this.flashUsedBytes,
      flashTotalBytes: this.specs?.flashBytes ?? 0,
      sramUsedBytes: sramUsed,
      sramTotalBytes: this.specs?.sramBytes ?? 0,
      activeInterrupts: this.cpu?.interruptsEnabled ? ['GLOBAL'] : [],
      uartBaud: this.usart?.baudRate ?? 9600,
      i2cScanAddrs: this.lastI2cScan,
      running: this.running,
      haltedReason: this.haltedReason,
      pinStates,
    };
  }

  pushSerialRx(text: string): void {
    for (let i = 0; i < text.length; i++) this.serialRx.push(text.charCodeAt(i) & 0xff);
    this.drainSerialRx();
  }

  private drainSerialRx(): void {
    if (!this.usart || this.serialRx.length === 0) return;
    // AVR USART pulls bytes from the FIFO as the CPU reads RXC.
    while (this.serialRx.length) {
      const byte = this.serialRx[0];
      if (!this.usart.writeByte(byte)) break;
      this.serialRx.shift();
    }
  }

  /** Used by the UI I2C scanner to remember discovered devices. */
  setI2cScan(addrs: number[]): void {
    this.lastI2cScan = addrs;
  }
}

/* -------------------------------------------------------------------------- */
/*  TWI bridge                                                                 */
/* -------------------------------------------------------------------------- */

class BusTwiHandler implements TWIEventHandler {
  private addr = 0;
  private writing = false;
  private rx: number[] = [];

  constructor(
    private readonly twi: AVRTWI,
    private readonly getHooks: () => McuBusHooks | null,
  ) {}

  start(): void {
    this.twi.completeStart();
  }

  stop(): void {
    if (this.writing) this.getHooks()?.i2cEndTransmission(this.addr);
    this.writing = false;
    this.rx = [];
    this.twi.completeStop();
  }

  connectToSlave(addr: number, write: boolean): void {
    this.addr = addr & 0x7f;
    this.writing = write;
    const hooks = this.getHooks();
    let ack = false;
    if (hooks) {
      if (write) {
        ack = hooks.i2cBeginTransmission(this.addr);
      } else {
        this.rx = hooks.i2cRequestFrom(this.addr, 32) ?? [];
        ack = this.rx.length > 0;
      }
    }
    this.twi.completeConnect(ack);
  }

  writeByte(value: number): void {
    const ack = this.getHooks()?.i2cWriteByte(this.addr, value & 0xff) ?? false;
    this.twi.completeWrite(ack);
  }

  readByte(_ack: boolean): void {
    const value = this.rx.length ? this.rx.shift()! : 0xff;
    this.twi.completeRead(value & 0xff);
  }
}

function nowMs(): number {
  return typeof performance !== 'undefined' ? performance.now() : Date.now();
}
