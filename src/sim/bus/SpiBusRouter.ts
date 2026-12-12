import type { ComponentRuntimeVisual, PlacedComponent } from '../../types/simulator';
import {
  type BusEnvironment,
  PIN_CANDIDATES,
  boolAttr,
  clampInt,
  isPowered,
  numericAttr,
  resolvePin,
  stringAttr,
} from './ProtocolRecorder';
import { Ili9341Display, Max7219Matrix } from '../peripherals/DisplayDevices';

/* ============================================================================
 * SILICORE LAB — SPI bus router + slave device models
 * ==========================================================================*/

export interface SpiDeviceContext {
  env: BusEnvironment;
  nowNs: number;
  ambientTempC: number;
}

export interface SpiSlaveModel {
  readonly partId: string;
  readonly kind: string;
  reachable: boolean;
  transfer(byte: number, ctx: SpiDeviceContext): number;
  visual(): ComponentRuntimeVisual;
}

/* ----------------------------------------------------------------------------
 * Device models
 * --------------------------------------------------------------------------*/

class BaseSpiDevice implements SpiSlaveModel {
  reachable = true;
  constructor(
    public readonly part: PlacedComponent,
    protected readonly env: BusEnvironment,
  ) {}
  get partId(): string {
    return this.part.id;
  }
  get kind(): string {
    return 'generic';
  }
  transfer(_byte: number, _ctx: SpiDeviceContext): number {
    return 0;
  }
  visual(): ComponentRuntimeVisual {
    return { partId: this.part.id };
  }
  protected attrs(): Record<string, string | number | boolean> {
    return this.part.attrs;
  }
}

class TftModel extends BaseSpiDevice {
  private readonly display: Ili9341Display;
  private dcPin?: string;
  constructor(part: PlacedComponent, env: BusEnvironment, width: number, height: number) {
    super(part, env);
    this.display = new Ili9341Display(width, height);
    this.dcPin = resolvePin(env.netlist, part.id, [...PIN_CANDIDATES.dc]);
  }
  get kind(): string {
    return 'tft';
  }
  transfer(byte: number, ctx: SpiDeviceContext): number {
    const dcHigh =
      this.dcPin !== undefined ? envLevel(this.env, this.part.id, this.dcPin) : false;
    if (dcHigh) this.display.writeData(byte);
    else this.display.writeCommand(byte);
    return 0;
  }
  visual(): ComponentRuntimeVisual {
    return this.display.visual(this.part.id);
  }
}

function envLevel(env: BusEnvironment, partId: string, pinId: string): boolean {
  return env.netlist.voltageOf(partId, pinId) > 1.5;
}

class Max7219Model extends BaseSpiDevice {
  private readonly matrix: Max7219Matrix;
  private pending: number | null = null;
  constructor(part: PlacedComponent, env: BusEnvironment) {
    super(part, env);
    const devices = clampInt(numericAttr(part.attrs, 'devices', 1), 1, 8);
    this.matrix = new Max7219Matrix(devices);
  }
  get kind(): string {
    return 'max7219-matrix';
  }
  transfer(byte: number, _ctx: SpiDeviceContext): number {
    if (this.pending === null) {
      this.pending = byte & 0xff;
      return 0;
    }
    this.matrix.writeWord((this.pending << 8) | (byte & 0xff));
    this.pending = null;
    return 0;
  }
  visual(): ComponentRuntimeVisual {
    return this.matrix.visual(this.part.id);
  }
}

class Mfrc522Model extends BaseSpiDevice {
  private pendingWriteReg: number | null = null;
  private regs = new Uint8Array(64);
  private tagUid = '00000000';
  constructor(part: PlacedComponent, env: BusEnvironment) {
    super(part, env);
    this.regs[0x37] = 0x80; // version
  }
  get kind(): string {
    return 'mfrc522-rfid';
  }
  tapTag(uid: string): void {
    this.tagUid = uid.replace(/\s/g, '').toLowerCase();
  }
  get uid(): string {
    return this.tagUid;
  }
  transfer(byte: number, _ctx: SpiDeviceContext): number {
    const b = byte & 0xff;
    // NXP MFRC522 datasheet §8.1.2.3: address byte has bit7=1 for Read, bit7=0 for Write, bits[6:1]=addr, bit0=0
    if (this.pendingWriteReg !== null) {
      this.regs[this.pendingWriteReg & 0x3f] = b;
      this.pendingWriteReg = null;
      return 0;
    }
    if (b === 0x00) return 0;
    const isRead = (b & 0x80) !== 0;
    const regAddr = (b >> 1) & 0x3f;
    if (isRead) {
      return (regAddr === 0x04 ? 0 : this.regs[regAddr]) & 0xff;
    }
    this.pendingWriteReg = regAddr;
    return 0;
  }
  visual(): ComponentRuntimeVisual {
    return { partId: this.part.id, textOverlay: `RFID ${this.tagUid}` };
  }
}

class MicroSdModel extends BaseSpiDevice {
  get kind(): string {
    return 'microsd-card';
  }
  transfer(_byte: number, _ctx: SpiDeviceContext): number {
    return 0;
  }
  visual(): ComponentRuntimeVisual {
    return { partId: this.part.id, textOverlay: 'microSD' };
  }
}

// Shared 2.4 GHz nRF24L01+ air channel queues (channel -> queued payloads)
const nrf24AirChannel = new Map<number, Array<{ senderPartId: string; payload: number[] }>>();

class Nrf24Model extends BaseSpiDevice {
  private readonly regs = new Uint8Array(32);
  private readonly rxQueue: number[][] = [];
  private activeCmd = 0xff;
  private byteIdx = 0;
  private txBuf: number[] = [];
  private lastPacket = '';

  constructor(part: PlacedComponent, env: BusEnvironment) {
    super(part, env);
    this.regs[0x00] = 0x08; // CONFIG
    this.regs[0x05] = 0x02; // RF_CH = 2 (2402 MHz)
    this.regs[0x06] = 0x0f; // RF_SETUP
    this.regs[0x07] = 0x0e; // STATUS (RX_P_NO=7 empty)
  }

  get kind(): string {
    return 'nrf24l01';
  }

  private pullAir(): void {
    const ch = this.regs[0x05] & 0x7f;
    const air = nrf24AirChannel.get(ch);
    if (!air || air.length === 0) return;
    for (let i = air.length - 1; i >= 0; i -= 1) {
      if (air[i]!.senderPartId !== this.part.id) {
        const pkt = air.splice(i, 1)[0]!;
        this.rxQueue.push(pkt.payload);
        this.regs[0x07] = (this.regs[0x07] & 0xf1) | 0x40; // RX_DR=1, pipe 0
        this.lastPacket = `RX ${pkt.payload.length}B ch${ch}`;
      }
    }
  }

  beginTransaction(): void {
    this.activeCmd = 0xff;
    this.byteIdx = 0;
    this.txBuf = [];
    this.pullAir();
  }

  transfer(byte: number, _ctx: SpiDeviceContext): number {
    const b = byte & 0xff;
    if (this.byteIdx === 0) {
      this.activeCmd = b;
      this.byteIdx = 1;
      if (b === 0xe1) {
        this.txBuf = [];
      } else if (b === 0xe2) {
        this.rxQueue.length = 0;
      }
      return this.regs[0x07]; // Always shift out STATUS on command byte
    }
    const idx = this.byteIdx - 1;
    this.byteIdx += 1;
    // R_REGISTER (0x00..0x1F)
    if (this.activeCmd <= 0x1f) {
      return this.regs[this.activeCmd & 0x1f];
    }
    // W_REGISTER (0x20..0x3F)
    if (this.activeCmd >= 0x20 && this.activeCmd <= 0x3f) {
      const reg = this.activeCmd & 0x1f;
      if (reg === 0x07) {
        // Writing 1 clears interrupt flags
        this.regs[0x07] &= ~(b & 0x70);
      } else {
        this.regs[reg] = b;
      }
      return 0;
    }
    // W_TX_PAYLOAD (0xA0)
    if (this.activeCmd === 0xa0) {
      this.txBuf.push(b);
      return 0;
    }
    // R_RX_PAYLOAD (0x61)
    if (this.activeCmd === 0x61) {
      const head = this.rxQueue[0];
      return head && idx < head.length ? head[idx]! : 0;
    }
    return 0;
  }

  endTransaction(): void {
    if (this.activeCmd === 0xa0 && this.txBuf.length > 0) {
      const ch = this.regs[0x05] & 0x7f;
      const list = nrf24AirChannel.get(ch) ?? [];
      list.push({ senderPartId: this.part.id, payload: [...this.txBuf] });
      if (list.length > 32) list.shift();
      nrf24AirChannel.set(ch, list);
      this.regs[0x07] |= 0x20; // TX_DS
      this.lastPacket = `TX ${this.txBuf.length}B ch${ch}`;
    } else if (this.activeCmd === 0x61 && this.rxQueue.length > 0) {
      this.rxQueue.shift();
      if (this.rxQueue.length === 0) {
        this.regs[0x07] = (this.regs[0x07] & 0xbf) | 0x0e;
      }
    }
  }

  visual(): ComponentRuntimeVisual {
    const ch = this.regs[0x05] & 0x7f;
    return {
      partId: this.part.id,
      lastRfPacket: this.lastPacket || undefined,
      textOverlay: this.lastPacket ? `nRF24 ${this.lastPacket}` : `nRF24 ch${ch}`,
    };
  }
}

class EPaperModel extends BaseSpiDevice {
  private readonly fb = new Uint8Array(128 * 8).fill(0xff); // 128x64 monochrome preview RAM
  private writePtr = 0;
  private ramMode = false;
  private refreshCount = 0;

  get kind(): string {
    return 'epaper-29';
  }

  transfer(byte: number, _ctx: SpiDeviceContext): number {
    const b = byte & 0xff;
    if (b === 0x24) {
      // Write RAM (B/W)
      this.ramMode = true;
      this.writePtr = 0;
      return 0;
    }
    if (b === 0x20) {
      // Master Activation (Display Update)
      this.ramMode = false;
      this.refreshCount += 1;
      return 0;
    }
    if (this.ramMode && this.writePtr < this.fb.length) {
      this.fb[this.writePtr] = b;
      this.writePtr += 1;
    }
    return 0;
  }

  visual(): ComponentRuntimeVisual {
    return {
      partId: this.part.id,
      pixelWidth: 128,
      pixelHeight: 64,
      textOverlay: this.refreshCount > 0 ? `ePaper 2.9" (#${this.refreshCount})` : 'ePaper 2.9" Ready',
    };
  }
}

class CanMcp2515Model extends BaseSpiDevice {
  get kind(): string {
    return 'can-mcp2515';
  }
  transfer(_byte: number, _ctx: SpiDeviceContext): number {
    return 0;
  }
  visual(): ComponentRuntimeVisual {
    return { partId: this.part.id, textOverlay: 'MCP2515' };
  }
}

class GenericSpiModel extends BaseSpiDevice {
  get kind(): string {
    return 'generic-spi';
  }
}

/* ----------------------------------------------------------------------------
 * Classification
 * --------------------------------------------------------------------------*/

export function classifySpiDevice(type: string): string | null {
  const t = type.toLowerCase();
  if (t.includes('st7789') || t.includes('ili9341') || t.includes('tft')) return t.includes('st7789') ? 'tft-st7789' : 'tft-ili9341';
  if (t.includes('max7219')) return 'max7219-matrix';
  if (t.includes('mfrc522') || t.includes('rfid')) return 'mfrc522-rfid';
  if (t.includes('epaper') || t.includes('e-paper')) return 'epaper-29';
  if (t.includes('microsd') || t.includes('sd-card') || t.includes('sdcard')) return 'microsd-card';
  if (t.includes('nrf24')) return 'nrf24l01';
  if (t.includes('mcp2515') || t.includes('can')) return 'can-mcp2515';
  return null;
}

function createModel(kind: string, part: PlacedComponent, env: BusEnvironment): SpiSlaveModel {
  switch (kind) {
    case 'tft-st7789':
      return new TftModel(part, env, 240, 240);
    case 'tft-ili9341':
      return new TftModel(part, env, 240, 320);
    case 'max7219-matrix':
      return new Max7219Model(part, env);
    case 'mfrc522-rfid':
      return new Mfrc522Model(part, env);
    case 'microsd-card':
      return new MicroSdModel(part, env);
    case 'nrf24l01':
      return new Nrf24Model(part, env);
    case 'epaper-29':
      return new EPaperModel(part, env);
    case 'can-mcp2515':
      return new CanMcp2515Model(part, env);
    default:
      return new GenericSpiModel(part, env);
  }
}

/* ----------------------------------------------------------------------------
 * SpiBusRouter
 * --------------------------------------------------------------------------*/

interface ActiveSpiTx {
  csNet: string;
  bytes: number[];
  miso: number[];
  startNs: number;
  target: SpiSlaveModel | null;
}

const MCU_TYPE_HINTS = [
  'atmega', 'attiny', 'arduino', 'uno', 'nano', 'mega', 'esp32', 'esp8266',
  'pico', 'rp2040', 'stm32', 'teensy', 'mcu',
];

// Shared MicroSD file table
const microSdFiles = new Map<string, Uint8Array>();
// Shared RFID tap state per device part id
const rfidTaps = new Map<string, string>();

export interface SpiBusRouterOptions {
  mcuPartId?: string;
  mosiPin?: string;
  misoPin?: string;
  sckPin?: string;
  csPin?: string;
}

export class SpiBusRouter {
  private readonly models: SpiSlaveModel[] = [];
  private readonly byCsNet = new Map<string, SpiSlaveModel>();
  private mcuPartId?: string;
  private mosiPin?: string;
  private misoPin?: string;
  private sckPin?: string;
  private csPin?: string;
  private mosiNet?: string;
  private misoNet?: string;
  private sckNet?: string;
  private tx: ActiveSpiTx | null = null;
  private readonly clockHz: number;

  constructor(
    readonly env: BusEnvironment,
    options: SpiBusRouterOptions = {},
  ) {
    this.mcuPartId = options.mcuPartId;
    this.mosiPin = options.mosiPin;
    this.misoPin = options.misoPin;
    this.sckPin = options.sckPin;
    this.csPin = options.csPin;
    this.clockHz = 1_000_000;
    this.rebuild();
  }

  rebuild(): void {
    this.models.length = 0;
    this.byCsNet.clear();
    this.tx = null;

    const netlist = this.env.netlist;
    this.mcuPartId = this.mcuPartId ?? this.detectMcu();
    if (this.mcuPartId) {
      this.mosiPin = this.mosiPin ?? resolvePin(netlist, this.mcuPartId, [...PIN_CANDIDATES.mosi]);
      this.misoPin = this.misoPin ?? resolvePin(netlist, this.mcuPartId, [...PIN_CANDIDATES.miso]);
      this.sckPin = this.sckPin ?? resolvePin(netlist, this.mcuPartId, [...PIN_CANDIDATES.sck]);
      this.csPin = this.csPin ?? resolvePin(netlist, this.mcuPartId, [...PIN_CANDIDATES.cs]);
      this.mosiNet = this.mosiPin !== undefined ? netlist.netOf(this.mcuPartId, this.mosiPin) : undefined;
      this.misoNet = this.misoPin !== undefined ? netlist.netOf(this.mcuPartId, this.misoPin) : undefined;
      this.sckNet = this.sckPin !== undefined ? netlist.netOf(this.mcuPartId, this.sckPin) : undefined;
    }

    for (const part of this.env.components) {
      if (part.id === this.mcuPartId) continue;
      const kind = classifySpiDevice(part.type);
      if (kind === null) continue;

      const deviceCsCandidates =
        kind === 'mfrc522-rfid'
          ? ['CS', 'cs', 'SS', 'NSS', 'SDA', 'CSN', 'CS1']
          : kind === 'nrf24l01'
            ? ['CSN', 'CS', 'cs', 'SS', 'NSS', 'CE']
            : [...PIN_CANDIDATES.cs];
      const cs = resolvePin(netlist, part.id, deviceCsCandidates);
      const mosi = resolvePin(netlist, part.id, [...PIN_CANDIDATES.mosi]);
      const miso = resolvePin(netlist, part.id, [...PIN_CANDIDATES.miso]);
      const sck = resolvePin(netlist, part.id, [...PIN_CANDIDATES.sck]);
      if (cs === undefined) continue;

      let connected = true;
      if (this.mosiNet !== undefined && mosi !== undefined) {
        connected = connected && netlist.netOf(part.id, mosi) === this.mosiNet;
      }
      if (this.sckNet !== undefined && sck !== undefined) {
        connected = connected && netlist.netOf(part.id, sck) === this.sckNet;
      }
      const model = createModel(kind, part, this.env);
      model.reachable = connected;
      this.models.push(model);
      const csNet = netlist.netOf(part.id, cs);
      if (csNet !== undefined) this.byCsNet.set(csNet, model);
    }
  }

  private detectMcu(): string | undefined {
    for (const part of this.env.components) {
      const t = part.type.toLowerCase();
      if (MCU_TYPE_HINTS.some((hint) => t.includes(hint))) return part.id;
    }
    return undefined;
  }

  /* --- transaction API --- */

  private context(): SpiDeviceContext {
    return {
      env: this.env,
      nowNs: this.env.nowNs(),
      ambientTempC: this.env.ambientTempC(),
    };
  }

  private resolveByCsPin(csPin: string): SpiSlaveModel | null {
    const netlist = this.env.netlist;
    let csNet: string | undefined;
    if (this.mcuPartId) {
      csNet = netlist.netOf(this.mcuPartId, csPin);
    }
    if (csNet === undefined) {
      // try device-side resolution: csPin might be a net id
      csNet = csPin;
    }
    const model = csNet !== undefined ? this.byCsNet.get(csNet) : undefined;
    if (!model || !model.reachable) return null;
    if (!isPowered(this.env, model.partId)) return null;
    return model;
  }

  spiTransfer(csPin: string, byte: number): number {
    const target = this.resolveByCsPin(csPin);
    const ctx = this.context();
    const miso = target ? target.transfer(byte & 0xff, ctx) : 0;
    const startNs = this.env.nowNs();
    this.env.recorder.recordSpi({
      startNs,
      endNs: startNs + (1e9 / this.clockHz),
      cs: csPin,
      mosi: [byte & 0xff],
      miso: [miso & 0xff],
    });
    return miso & 0xff;
  }

  /* --- high-level helpers --- */

  get devices(): readonly SpiSlaveModel[] {
    return this.models;
  }

  getModel(partId: string): SpiSlaveModel | undefined {
    return this.models.find((m) => m.partId === partId);
  }

  tapRfidTag(partId: string, uid: string): void {
    const model = this.getModel(partId);
    if (model instanceof Mfrc522Model) model.tapTag(uid);
    rfidTaps.set(partId, uid);
  }

  rfidUid(partId: string): string {
    const model = this.getModel(partId);
    if (model instanceof Mfrc522Model) return model.uid;
    return rfidTaps.get(partId) ?? '';
  }

  readFile(path: string): Uint8Array | null {
    return microSdFiles.get(path) ?? null;
  }

  writeFile(path: string, data: ArrayLike<number> | string): void {
    let bytes: Uint8Array;
    if (typeof data === 'string') {
      bytes = new Uint8Array(data.length);
      for (let i = 0; i < data.length; i += 1) bytes[i] = data.charCodeAt(i) & 0xff;
    } else {
      bytes = new Uint8Array(data.length);
      for (let i = 0; i < data.length; i += 1) bytes[i] = data[i] & 0xff;
    }
    microSdFiles.set(path, bytes);
  }

  listFiles(): string[] {
    return Array.from(microSdFiles.keys());
  }

  deleteFile(path: string): boolean {
    return microSdFiles.delete(path);
  }

  visuals(): Map<string, ComponentRuntimeVisual> {
    const out = new Map<string, ComponentRuntimeVisual>();
    for (const model of this.models) {
      if (!model.reachable) continue;
      out.set(model.partId, model.visual());
    }
    return out;
  }

  setAttribute(partId: string, key: string, value: string | number | boolean): void {
    const part = this.env.components.find((p) => p.id === partId);
    if (part) part.attrs[key] = value;
  }
}

// Expose Mfrc522Model type for instanceof checks
export { Mfrc522Model };

// Re-export envLevel helper not needed
export function _envLevel(env: BusEnvironment, partId: string, pinId: string): boolean {
  return env.netlist.voltageOf(partId, pinId) > 1.5;
}