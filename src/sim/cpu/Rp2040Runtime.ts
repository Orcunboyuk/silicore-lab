/**
 * SILICORE LAB — Real RP2040 (Cortex-M0+) execution runtime
 *
 * Uses the real `rp2040js` core.  Accepts Intel HEX, UF2 and raw binary
 * images, executes real ARMv6-M instructions, and bridges GPIO / UART /
 * I2C / SPI / ADC peripherals to `McuBusHooks`.
 */

import { RP2040, I2CMode } from 'rp2040js';

import type { CompileDiagnostic, McuTelemetry, PinElectricalState, ProjectFile } from '../../types/simulator';
import type { McuSpecs } from '../../types/catalog';
import type { IMcuRuntime, McuBusHooks, McuPinOutput } from './McuRuntimeManager';
import { parseIntelHex } from './AvrRuntime';

const FLASH_BASE = 0x10000000;
const FLASH_SIZE = 16 * 1024 * 1024;

interface Uf2Block {
  targetAddr: number;
  payload: Uint8Array;
  blockNo: number;
}

export function parseUf2(buffer: ArrayBuffer | Uint8Array): { blocks: Uf2Block[]; error?: string } {
  const bytes = buffer instanceof Uint8Array ? buffer : new Uint8Array(buffer);
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const blocks: Uf2Block[] = [];
  if (bytes.byteLength < 512) return { blocks, error: 'UF2 file is smaller than one 512-byte block' };
  for (let off = 0; off + 512 <= bytes.byteLength; off += 512) {
    const m0 = view.getUint32(off, true);
    const m1 = view.getUint32(off + 4, true);
    const m2 = view.getUint32(off + 8, true);
    if (m0 !== 0x0a324655 || m1 !== 0x9e5d5157 || m2 !== 0x0ab16f30) {
      return { blocks, error: `Invalid UF2 magic at byte ${off}` };
    }
    const targetAddr = view.getUint32(off + 12, true);
    const payloadSize = view.getUint32(off + 16, true);
    const blockNo = view.getUint32(off + 20, true);
    if (payloadSize > 476) return { blocks, error: `Invalid UF2 payload size at block ${blockNo}` };
    blocks.push({
      targetAddr,
      blockNo,
      payload: bytes.slice(off + 32, off + 32 + payloadSize),
    });
  }
  blocks.sort((a, b) => a.blockNo - b.blockNo);
  return { blocks };
}

export class Rp2040Runtime implements IMcuRuntime {
  readonly partId: string;

  private rp2040!: RP2040;
  private specs!: McuSpecs;
  private simTimeNs = 0;
  private flashUsedBytes = 0;
  private loadedFlashImage: Uint8Array | null = null;
  private loaded = false;
  private running = false;
  private haltedReason?: string;

  private hooks: McuBusHooks | null = null;
  private pendingSerial = '';
  private serialRx: number[] = [];
  private lastInput = new Map<number, boolean>();

  private lastTelemetryNs = 0;
  private lastTelemetryCycles = 0;
  private measuredIps = 0;

  // I2C transaction state per controller
  private i2cState = new Map<number, { addr: number; writing: boolean; rx: number[] }>();

  constructor(partId = 'mcu') {
    this.partId = partId;
  }

  load(files: ProjectFile[], specs: McuSpecs): CompileDiagnostic[] {
    this.specs = specs;
    this.haltedReason = undefined;
    const diagnostics: CompileDiagnostic[] = [];

    if (!this.rp2040) {
      this.rp2040 = new RP2040();
      this.wirePeripherals();
    }
    this.rp2040.reset();
    this.rp2040.flash.fill(0xff);

    const codeFiles = files.filter((f) => f.language !== 'json');
    const hexFile = codeFiles.find((f) => f.language === 'hex' || /\.hex$/i.test(f.name));
    const uf2File = codeFiles.find((f) => /\.uf2$/i.test(f.name));
    const binFile = codeFiles.find((f) => /\.(bin|elf)$/i.test(f.name));

    let used = 0;
    if (uf2File) {
      const parsed = parseUf2(decodeBinary(uf2File.content));
      if (parsed.error) {
        diagnostics.push({ line: 1, column: 1, severity: 'error', message: parsed.error, file: uf2File.name });
      }
      for (const block of parsed.blocks) {
        const offset = (block.targetAddr - FLASH_BASE) & (FLASH_SIZE - 1);
        if (offset < 0 || offset + block.payload.length > FLASH_SIZE) continue;
        this.rp2040.flash.set(block.payload, offset);
        used = Math.max(used, offset + block.payload.length);
      }
    } else if (hexFile) {
      const parsed = parseIntelHex(hexFile.content, FLASH_SIZE);
      if (parsed.error) {
        diagnostics.push({ line: 1, column: 1, severity: 'error', message: parsed.error, file: hexFile.name });
      }
      this.rp2040.flash.set(parsed.bytes.subarray(0, parsed.used), 0);
      used = parsed.used;
    } else if (binFile) {
      const bytes = decodeBinary(binFile.content);
      this.rp2040.flash.set(bytes.subarray(0, FLASH_SIZE), 0);
      used = Math.min(bytes.length, FLASH_SIZE);
      if (/\.elf$/i.test(binFile.name)) {
        diagnostics.push({
          line: 1,
          column: 1,
          severity: 'warning',
          message: 'ELF containers are loaded as a raw image. Export a .uf2 or .hex for accurate section placement.',
          file: binFile.name,
        });
      }
    } else {
      diagnostics.push({
        line: 1,
        column: 1,
        severity: 'warning',
        message: 'No .hex / .uf2 / .bin image found for the RP2040 runtime.',
        file: 'main',
      });
    }

    this.flashUsedBytes = used;
    this.loaded = diagnostics.every((d) => d.severity !== 'error') && used > 0;
    this.loadedFlashImage = this.loaded ? this.rp2040.flash.slice(0, used) : null;
    if (this.loaded) {
      this.seedVectorTable();
      this.running = true;
    } else {
      this.haltedReason = used === 0 ? 'no program' : 'load errors';
    }
    return diagnostics;
  }

  /** Point the core at the ARM vector table at the start of flash. */
  private seedVectorTable(): void {
    const sp = this.rp2040.flashView.getUint32(0, true);
    const pc = this.rp2040.flashView.getUint32(4, true);
    if (sp !== 0xffffffff && sp >= 0x20000000 && sp < 0x20042000) this.rp2040.core.SP = sp;
    if (pc !== 0xffffffff && pc !== 0 && pc < FLASH_SIZE) {
      this.rp2040.core.PC = (FLASH_BASE + pc) | 1;
    } else if (pc >= FLASH_BASE) {
      this.rp2040.core.PC = pc | 1;
    }
  }

  private wirePeripherals(): void {
    const rp = this.rp2040;

    rp.uart[0].onByte = (value) => {
      this.pendingSerial += String.fromCharCode(value & 0xff);
      if (this.pendingSerial.length > 256) this.flushSerial();
    };

    for (let i = 0; i < rp.i2c.length; i++) {
      const bus = rp.i2c[i];
      this.i2cState.set(i, { addr: 0, writing: false, rx: [] });
      bus.onStart = () => bus.completeStart();
      bus.onConnect = (address, mode) => {
        const state = this.i2cState.get(i)!;
        state.addr = address & 0x7f;
        state.writing = mode === I2CMode.Write;
        let ack = false;
        if (this.hooks) {
          if (state.writing) {
            ack = this.hooks.i2cBeginTransmission(state.addr);
          } else {
            state.rx = this.hooks.i2cRequestFrom(state.addr, 32) ?? [];
            ack = state.rx.length > 0;
          }
        }
        bus.completeConnect(ack);
      };
      bus.onWriteByte = (value) => {
        const state = this.i2cState.get(i)!;
        const ack = this.hooks?.i2cWriteByte(state.addr, value & 0xff) ?? false;
        bus.completeWrite(ack);
      };
      bus.onReadByte = () => {
        const state = this.i2cState.get(i)!;
        const value = state.rx.length ? state.rx.shift()! : 0xff;
        bus.completeRead(value & 0xff);
      };
      bus.onStop = () => {
        const state = this.i2cState.get(i)!;
        if (state.writing) this.hooks?.i2cEndTransmission(state.addr);
        state.writing = false;
        state.rx = [];
        bus.completeStop();
      };
    }

    for (let i = 0; i < rp.spi.length; i++) {
      const spi = rp.spi[i];
      spi.onTransmit = (value) => {
        const response = this.hooks?.spiTransfer(this.specs.defaultSpi?.cs ?? 'GP17', value & 0xff) ?? 0xff;
        spi.completeTransmit(response & 0xff);
      };
    }
  }

  reset(): void {
    if (!this.rp2040) return;
    this.rp2040.reset();
    if (this.loadedFlashImage) {
      this.rp2040.flash.fill(0xff);
      this.rp2040.flash.set(this.loadedFlashImage, 0);
    }
    if (this.loaded) this.seedVectorTable();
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

  stepTimeNs(dtNs: number, externalPinVoltages: Map<string, number>, hooks: McuBusHooks): void {
    if (!this.loaded || !this.rp2040) return;
    this.hooks = hooks;
    const dt = Math.max(0, Math.min(dtNs, 500_000_000));
    this.simTimeNs += dt;

    this.updateInputs(externalPinVoltages);

    const cyclesTarget = Math.min(200_000, Math.max(16, Math.round((dt * this.rp2040.clkSys) / 1e9)));
    const start = nowMs();
    let executed = 0;
    try {
      while (executed < cyclesTarget) {
        this.rp2040.core.executeInstruction();
        executed++;
        if ((executed & 0x3ff) === 0 && nowMs() - start > 8) break;
      }
    } catch (err) {
      this.running = false;
      this.haltedReason = `ARM fault: ${err instanceof Error ? err.message : String(err)}`;
    }

    // Advance the peripheral clock so timers / UART / PWM alarms fire.
    const clock = this.rp2040.clock as unknown as { tick?: (deltaNanos: number) => void };
    if (typeof clock.tick === 'function') {
      try {
        clock.tick(dt);
      } catch {
        /* peripheral alarm errors must not stop the CPU */
      }
    }

    this.flushSerial();

    const telDt = this.simTimeNs - this.lastTelemetryNs;
    if (telDt > 50_000_000) {
      const dCycles = this.rp2040.core.cycles - this.lastTelemetryCycles;
      this.measuredIps = Math.round((dCycles / telDt) * 1e9);
      this.lastTelemetryNs = this.simTimeNs;
      this.lastTelemetryCycles = this.rp2040.core.cycles;
    }
  }

  private resolveGpio(raw: string | number): number | null {
    const text = String(raw).trim().toUpperCase();
    const alias = this.specs?.pinAliases?.[String(raw)] ?? this.specs?.pinAliases?.[text];
    if (alias) {
      const r = this.resolveGpio(alias);
      if (r !== null) return r;
    }
    let m = /^GP(\d+)$/.exec(text) ?? /^D(\d+)$/.exec(text) ?? /^(\d+)$/.exec(text);
    if (m) {
      const n = parseInt(m[1], 10);
      if (n >= 0 && n <= 29) return n;
    }
    m = /^A(\d+)$/.exec(text);
    if (m) {
      const n = 26 + parseInt(m[1], 10);
      if (n <= 29) return n;
    }
    return null;
  }

  private updateInputs(voltages: Map<string, number>): void {
    const rp = this.rp2040;
    const resolved = new Map<number, number>();
    for (const [key, value] of voltages) {
      const idx = this.resolveGpio(key);
      if (idx !== null) resolved.set(idx, value);
    }

    for (let i = 0; i < rp.gpio.length && i <= 29; i++) {
      const pin = rp.gpio[i];
      const v = resolved.get(i) ?? (pin.pullupEnabled ? this.specs.ioVoltage : 0);
      const high = v > this.specs.ioVoltage * 0.45;
      if (this.lastInput.get(i) !== high) {
        pin.setInputValue(high);
        this.lastInput.set(i, high);
      }
    }

    // ADC channels 0..3 are GPIO 26..29
    for (let ch = 0; ch < 4; ch++) {
      const v = resolved.get(26 + ch) ?? 0;
      rp.adc.channelValues[ch] = v;
    }
  }

  private flushSerial(): void {
    if (!this.pendingSerial) return;
    const text = this.pendingSerial;
    this.pendingSerial = '';
    this.hooks?.onSerialTx(text);
  }

  getPinOutputs(): Map<string, McuPinOutput> {
    const out = new Map<string, McuPinOutput>();
    if (!this.rp2040) return out;
    for (let i = 0; i <= 29; i++) {
      const pin = this.rp2040.gpio[i];
      if (!pin) continue;
      const isOutput = pin.outputEnable;
      const high = pin.outputValue;
      let duty = isOutput ? (high ? 1 : 0) : 0;
      let freq = 0;
      let isPwm = false;
      if (pin.functionSelect === 4) {
        const slice = (i >> 1) & 7;
        const isChannelB = (i & 1) === 1;
        const channel = this.rp2040.pwm.channels[slice];
        if (channel && (channel.csr & 1)) {
          const top = Math.max(1, channel.top || 0xffff);
          const compare = isChannelB ? (channel.cc >>> 16) & 0xffff : channel.cc & 0xffff;
          duty = Math.min(1, Math.max(0, compare / (top + 1)));
          const intDiv = (channel.div >> 4) & 0xff;
          const fracDiv = channel.div & 0xf;
          const prescaler = (intDiv || 256) + fracDiv / 16;
          freq = this.rp2040.clkSys / (prescaler * (top + 1));
          isPwm = true;
        }
      }
      const driven = isPwm || isOutput;
      const mode: PinElectricalState['mode'] = isPwm
        ? 'PWM'
        : isOutput
        ? 'OUTPUT'
        : pin.pullupEnabled
        ? 'INPUT_PULLUP'
        : 'INPUT';
      out.set(`GP${i}`, {
        mode,
        voltage: driven ? this.specs.ioVoltage * duty : 0,
        pwmDuty: duty,
        pwmFreqHz: freq,
        digitalOut: driven,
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
    const core = this.rp2040?.core;
    if (core) {
      for (let i = 0; i < 13; i++) registers[`r${i}`] = core.registers[i] >>> 0;
      registers.SP = core.SP >>> 0;
      registers.LR = core.LR >>> 0;
      registers.PC = core.PC >>> 0;
      registers.xPSR = core.xPSR >>> 0;
    }

    return {
      partId: this.partId,
      arch: this.specs?.arch ?? 'arm-m0',
      engine: 'rp2040js',
      clockHz: this.rp2040?.clkSys ?? this.specs?.clockHz ?? 125_000_000,
      simTimeNs: this.simTimeNs,
      cycleCount: core?.cycles ?? 0,
      instructionsPerSec: this.measuredIps || this.rp2040?.clkSys || 0,
      pc: core?.PC ?? 0,
      sp: core?.SP ?? 0,
      statusReg: core?.xPSR ?? 0,
      registers,
      flashUsedBytes: this.flashUsedBytes,
      flashTotalBytes: this.specs?.flashBytes ?? 2 * 1024 * 1024,
      sramUsedBytes: 0,
      sramTotalBytes: this.specs?.sramBytes ?? 264 * 1024,
      activeInterrupts: [],
      uartBaud: this.rp2040?.uart[0]?.baudRate ?? 115200,
      i2cScanAddrs: [],
      running: this.running,
      haltedReason: this.haltedReason,
      pinStates,
    };
  }

  pushSerialRx(text: string): void {
    for (let i = 0; i < text.length; i++) this.serialRx.push(text.charCodeAt(i) & 0xff);
    while (this.serialRx.length) {
      this.rp2040?.uart[0]?.feedByte(this.serialRx[0]);
      this.serialRx.shift();
    }
  }
}

/* -------------------------------------------------------------------------- */
/*  Helpers                                                                    */
/* -------------------------------------------------------------------------- */

/** Decode a binary project file. Supports hex/base64/plain text contents. */
function decodeBinary(content: string): Uint8Array {
  const trimmed = content.trim();
  if (/^(?:[0-9a-fA-F]{2}\s*)+$/.test(trimmed) && trimmed.length > 64) {
    const clean = trimmed.replace(/\s+/g, '');
    const out = new Uint8Array(clean.length / 2);
    for (let i = 0; i < out.length; i++) out[i] = parseInt(clean.slice(i * 2, i * 2 + 2), 16);
    return out;
  }
  if (trimmed.startsWith('data:') && trimmed.includes(';base64,')) {
    const b64 = trimmed.slice(trimmed.indexOf(';base64,') + 8);
    return base64ToBytes(b64);
  }
  // Raw Latin-1 text fallback (files are stored as strings in the project).
  const out = new Uint8Array(content.length);
  for (let i = 0; i < content.length; i++) out[i] = content.charCodeAt(i) & 0xff;
  return out;
}

function base64ToBytes(b64: string): Uint8Array {
  const clean = b64.replace(/[^A-Za-z0-9+/=]/g, '');
  let binary: string;
  if (typeof atob === 'function') {
    binary = atob(clean);
  } else {
    const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
    let out = '';
    let buffer = 0;
    let bits = 0;
    for (const ch of clean) {
      if (ch === '=') break;
      const value = alphabet.indexOf(ch);
      if (value < 0) continue;
      buffer = (buffer << 6) | value;
      bits += 6;
      if (bits >= 8) {
        bits -= 8;
        out += String.fromCharCode((buffer >> bits) & 0xff);
      }
    }
    binary = out;
  }
  const out = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) out[i] = binary.charCodeAt(i) & 0xff;
  return out;
}

function nowMs(): number {
  return typeof performance !== 'undefined' ? performance.now() : Date.now();
}
