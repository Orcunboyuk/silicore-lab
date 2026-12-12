import type {
  DecodedProtocolFrame,
  ElectricalNode,
  LogicSample,
  OscilloscopeSample,
  PlacedComponent,
  WireEndpoint,
} from '../../types/simulator';

/* ============================================================================
 * SILICORE LAB — Shared bus / netlist contracts
 *
 * The circuit solver (Agent 1) produces a `Map<string, ElectricalNode>`.
 * Everything in the bus + peripheral layer consumes that map through the
 * `NetlistIndex` view built here.  This keeps the routers honest: a device only
 * answers when it is *physically* wired to the same SDA/SCL/MOSI/... net and is
 * powered above the logic threshold.
 * ==========================================================================*/

/** A ring buffer with a fixed capacity and O(1) push. */
export class RingBuffer<T> {
  private readonly buf: (T | undefined)[];
  private head = 0;
  private count = 0;

  constructor(public readonly capacity: number) {
    const cap = Math.max(1, Math.floor(capacity));
    this.capacity = cap;
    this.buf = new Array<T | undefined>(cap).fill(undefined);
  }

  push(value: T): void {
    this.buf[this.head] = value;
    this.head = (this.head + 1) % this.capacity;
    if (this.count < this.capacity) this.count += 1;
  }

  get length(): number {
    return this.count;
  }

  /** Oldest -> newest. */
  toArray(): T[] {
    const out: T[] = new Array<T>(this.count);
    const start = (this.head - this.count + this.capacity) % this.capacity;
    for (let i = 0; i < this.count; i += 1) {
      out[i] = this.buf[(start + i) % this.capacity] as T;
    }
    return out;
  }

  clear(): void {
    this.head = 0;
    this.count = 0;
    this.buf.fill(undefined);
  }
}

/** Read-only electrical view over the MNA solver output. */
export interface NetlistIndex {
  readonly nodes: Map<string, ElectricalNode>;
  netOf(partId: string, pinId: string): string | undefined;
  nodeOf(partId: string, pinId: string): ElectricalNode | undefined;
  netVoltage(netId: string): number;
  voltageOf(partId: string, pinId: string): number;
  pinsOnNet(netId: string): WireEndpoint[];
  pinsOfPart(partId: string): WireEndpoint[];
  sameNet(a: WireEndpoint, b: WireEndpoint): boolean;
  hasPin(partId: string, pinId: string): boolean;
}

const PIN_KEY_SEP = '\u0000';

function pinKey(partId: string, pinId: string): string {
  return `${partId}${PIN_KEY_SEP}${pinId}`;
}

function pinKeyLower(partId: string, pinId: string): string {
  return pinKey(partId.toLowerCase(), pinId.toLowerCase());
}

/**
 * Build a pin -> net lookup from the solver's node map.
 * Lookups are exact first, then case-insensitive to survive catalog casing
 * differences ("SDA" vs "sda").
 */
export function buildNetlistIndex(nodes: Map<string, ElectricalNode>): NetlistIndex {
  const exact = new Map<string, string>();
  const lower = new Map<string, string>();
  const partPins = new Map<string, WireEndpoint[]>();

  for (const node of nodes.values()) {
    for (const pin of node.pins) {
      exact.set(pinKey(pin.partId, pin.pinId), node.netId);
      lower.set(pinKeyLower(pin.partId, pin.pinId), node.netId);
      const list = partPins.get(pin.partId);
      if (list) list.push(pin);
      else partPins.set(pin.partId, [pin]);
    }
  }

  const netOf = (partId: string, pinId: string): string | undefined =>
    exact.get(pinKey(partId, pinId)) ?? lower.get(pinKeyLower(partId, pinId));

  return {
    nodes,
    netOf,
    nodeOf(partId, pinId) {
      const net = netOf(partId, pinId);
      return net !== undefined ? nodes.get(net) : undefined;
    },
    netVoltage(netId) {
      return nodes.get(netId)?.voltage ?? 0;
    },
    voltageOf(partId, pinId) {
      const net = netOf(partId, pinId);
      return net !== undefined ? nodes.get(net)?.voltage ?? 0 : 0;
    },
    pinsOnNet(netId) {
      return nodes.get(netId)?.pins ?? [];
    },
    pinsOfPart(partId) {
      return partPins.get(partId) ?? [];
    },
    sameNet(a, b) {
      const na = netOf(a.partId, a.pinId);
      return na !== undefined && na === netOf(b.partId, b.pinId);
    },
    hasPin(partId, pinId) {
      return netOf(partId, pinId) !== undefined;
    },
  };
}

/* ============================================================================
 * Shared bus environment + pin helpers
 * ==========================================================================*/

export interface BusEnvironment {
  components: PlacedComponent[];
  netlist: NetlistIndex;
  recorder: ProtocolRecorder;
  /** Current simulation time in nanoseconds. */
  nowNs(): number;
  ambientTempC(): number;
  /** Logic high level for the MCU under test (3.3 or 5.0). */
  ioVoltage: number;
  /** Electrical level at a device pin, derived from the MNA node voltage. */
  pinLevel(partId: string, pinId: string): 0 | 1 | 'Z' | 'X';
}

/** Normalise a pin name for fuzzy matching. */
export function normalizePinName(name: string): string {
  return name.replace(/[\s_\-/]/g, '').toUpperCase();
}

/**
 * Resolve the real pin id of a component from a list of candidate names.
 * First tries the candidate verbatim against the netlist, then a normalised
 * scan of every pin the netlist knows about for that part.
 */
export function resolvePin(
  netlist: NetlistIndex,
  partId: string,
  candidates: string[],
): string | undefined {
  for (const candidate of candidates) {
    if (netlist.netOf(partId, candidate) !== undefined) return candidate;
  }
  const wanted = new Set(candidates.map(normalizePinName));
  for (const pin of netlist.pinsOfPart(partId)) {
    if (wanted.has(normalizePinName(pin.pinId))) return pin.pinId;
  }
  return undefined;
}

export const PIN_CANDIDATES = {
  sda: ['SDA', 'sda', 'SDA1', 'SDI', 'DATA', 'D', 'A4', 'GPIO21', 'GPIO8', 'GP0', 'GP4', 'D2', 'D18', 'D20', 'PB7'],
  scl: ['SCL', 'scl', 'SCL1', 'SCK', 'CLK', 'C', 'A5', 'GPIO22', 'GPIO9', 'GP1', 'GP5', 'D3', 'D19', 'D21', 'PB6'],
  vcc: ['VCC', 'vcc', 'VDD', '3V3', '5V', 'VIN', 'PWR', 'V+', 'VCC_1'],
  gnd: ['GND', 'gnd', 'VSS', '0V', 'GND_1'],
  mosi: ['MOSI', 'mosi', 'SI', 'SDI', 'DIN', 'DATA', 'COPI', 'DI', 'D11', 'D16', 'D51', 'GPIO23', 'GPIO11', 'GPIO7', 'GP3', 'GP19', 'PA7'],
  miso: ['MISO', 'miso', 'SO', 'SDO', 'DOUT', 'CIPO', 'AD0', 'DO', 'D12', 'D14', 'D50', 'GPIO19', 'GPIO13', 'GPIO2', 'GP4', 'GP16', 'PA6'],
  sck: ['SCK', 'sck', 'SCLK', 'CLK', 'SCK1', 'D13', 'D15', 'D52', 'GPIO18', 'GPIO12', 'GPIO6', 'GP2', 'GP18', 'PA5'],
  cs: ['CS', 'cs', 'SS', 'NSS', 'CSN', 'CS1', 'CE', 'D10', 'D17', 'D53', 'GPIO5', 'GPIO10', 'GP5', 'GP17', 'PA4'],
  dc: ['DC', 'dc', 'RS', 'A0', 'D/C', 'D_C'],
  rst: ['RST', 'rst', 'RESET', 'RES', 'RST1'],
  tx: ['TX', 'tx', 'TXD', 'TXD1', 'SOUT', 'DOUT', 'TXD0', 'D1', 'D18', 'GPIO1', 'GPIO17', 'GPIO43', 'GPIO21', 'GP0', 'PA9'],
  rx: ['RX', 'rx', 'RXD', 'RXD1', 'SIN', 'DIN', 'RXD0', 'D0', 'D19', 'GPIO3', 'GPIO16', 'GPIO44', 'GPIO20', 'GP1', 'PA10'],
  onewire: ['DQ', 'DATA', 'OW', '1W', 'ONEWIRE', 'SDA'],
  trig: ['TRIG', 'TRIGGER', 'T', 'TX'],
  echo: ['ECHO', 'E', 'RX'],
  out: ['OUT', 'AO', 'SIG', 'SIGNAL', 'VOUT', 'AOUT'],
} as const;

/**
 * True when the component is powered from the netlist:
 * - VCC pin (if present) must be > 2.0 V above GND.
 * - GND pin (if present in netlist) must be non-floating (wired to a return path).
 */
export function isPowered(env: BusEnvironment, partId: string): boolean {
  const vcc = resolvePin(env.netlist, partId, [...PIN_CANDIDATES.vcc]);
  if (vcc === undefined) return true; // cannot determine -> do not block
  const vccNet = env.netlist.netOf(partId, vcc);
  const vccNode = vccNet ? env.netlist.nodes.get(vccNet) : undefined;
  if (vccNode?.isFloating) return false;
  const vVcc = env.netlist.voltageOf(partId, vcc);

  const gnd = resolvePin(env.netlist, partId, [...PIN_CANDIDATES.gnd]);
  if (gnd !== undefined) {
    const gndNet = env.netlist.netOf(partId, gnd);
    const gndNode = gndNet ? env.netlist.nodes.get(gndNet) : undefined;
    if (!gndNet || !gndNode || gndNode.isFloating || env.netlist.pinsOnNet(gndNet).length <= 1) {
      return false;
    }
    const vGnd = env.netlist.voltageOf(partId, gnd);
    return vVcc - vGnd > 2.0;
  }
  return vVcc > 2.0;
}

/** Parse a numeric attribute that may be a number, a "0x3C" string, etc. */
export function numericAttr(
  attrs: Record<string, string | number | boolean> | undefined,
  key: string,
  fallback: number,
): number {
  if (!attrs) return fallback;
  const raw = attrs[key];
  if (typeof raw === 'number') return Number.isFinite(raw) ? raw : fallback;
  if (typeof raw === 'string') {
    const trimmed = raw.trim();
    if (trimmed.length === 0) return fallback;
    const parsed = /^0x/i.test(trimmed) ? parseInt(trimmed, 16) : Number(trimmed);
    return Number.isFinite(parsed) ? parsed : fallback;
  }
  if (typeof raw === 'boolean') return raw ? 1 : 0;
  return fallback;
}

export function boolAttr(
  attrs: Record<string, string | number | boolean> | undefined,
  key: string,
  fallback: boolean,
): boolean {
  if (!attrs) return fallback;
  const raw = attrs[key];
  if (typeof raw === 'boolean') return raw;
  if (typeof raw === 'number') return raw !== 0;
  if (typeof raw === 'string') {
    const v = raw.trim().toLowerCase();
    if (v === 'true' || v === '1' || v === 'yes' || v === 'on') return true;
    if (v === 'false' || v === '0' || v === 'no' || v === 'off') return false;
  }
  return fallback;
}

export function stringAttr(
  attrs: Record<string, string | number | boolean> | undefined,
  key: string,
  fallback: string,
): string {
  if (!attrs) return fallback;
  const raw = attrs[key];
  if (typeof raw === 'string') return raw;
  if (typeof raw === 'number') return String(raw);
  if (typeof raw === 'boolean') return raw ? 'true' : 'false';
  return fallback;
}

export function clamp(value: number, min: number, max: number): number {
  return value < min ? min : value > max ? max : value;
}

export function clampInt(value: number, min: number, max: number): number {
  return Math.round(clamp(value, min, max));
}

export function parseAddress(value: unknown, fallback: number): number {
  if (typeof value === 'number' && Number.isFinite(value)) {
    return clampInt(value, 0x08, 0x77);
  }
  if (typeof value === 'string') {
    const trimmed = value.trim();
    const parsed = /^0x/i.test(trimmed) ? parseInt(trimmed, 16) : Number(trimmed);
    if (Number.isFinite(parsed)) return clampInt(parsed, 0x08, 0x77);
  }
  return fallback;
}

/* ============================================================================
 * ProtocolRecorder — ring-buffered logic / scope / protocol capture
 * ==========================================================================*/

export interface ProtocolRecorderOptions {
  logicCapacity?: number;
  scopeCapacity?: number;
  frameCapacity?: number;
}

const DEFAULT_LOGIC_CAPACITY = 4000;
const DEFAULT_SCOPE_CAPACITY = 2000;
const DEFAULT_FRAME_CAPACITY = 500;

function vcdIdentifier(index: number): string {
  // Printable ASCII 33..126 -> 94 distinct identifiers (enough for 16 channels).
  const code = 33 + (index % 94);
  return String.fromCharCode(code);
}

export class ProtocolRecorder {
  private readonly logic: RingBuffer<LogicSample>;
  private readonly scope: RingBuffer<OscilloscopeSample>;
  private readonly frames: RingBuffer<DecodedProtocolFrame>;
  private frameSeq = 0;

  constructor(options: ProtocolRecorderOptions = {}) {
    this.logic = new RingBuffer<LogicSample>(options.logicCapacity ?? DEFAULT_LOGIC_CAPACITY);
    this.scope = new RingBuffer<OscilloscopeSample>(options.scopeCapacity ?? DEFAULT_SCOPE_CAPACITY);
    this.frames = new RingBuffer<DecodedProtocolFrame>(options.frameCapacity ?? DEFAULT_FRAME_CAPACITY);
  }

  /* --- capture ------------------------------------------------------- */

  recordLogic(timeNs: number, channels: number): void {
    this.logic.push({ timeNs: Math.max(0, Math.round(timeNs)), channels: channels & 0xffff });
  }

  recordScope(timeNs: number, ch: [number, number, number, number]): void {
    this.scope.push({
      timeNs: Math.max(0, Math.round(timeNs)),
      ch: [ch[0], ch[1], ch[2], ch[3]],
    });
  }

  recordFrame(frame: Omit<DecodedProtocolFrame, 'id'>): DecodedProtocolFrame {
    this.frameSeq += 1;
    const full: DecodedProtocolFrame = {
      ...frame,
      id: `frame-${this.frameSeq}`,
      bytes: frame.bytes ? [...frame.bytes] : undefined,
    };
    this.frames.push(full);
    return full;
  }

  recordI2C(params: {
    startNs: number;
    endNs: number;
    address: number;
    read: boolean;
    bytes: number[];
    ack: boolean;
    register?: number;
  }): DecodedProtocolFrame {
    const dir = params.read ? 'R' : 'W';
    const addrHex = `0x${params.address.toString(16).toUpperCase().padStart(2, '0')}`;
    const ackText = params.ack ? 'ACK' : 'NACK';
    const dataHex = params.bytes.map((b) => `0x${b.toString(16).toUpperCase().padStart(2, '0')}`);
    const summary = `START ${addrHex} ${dir} ${ackText}${dataHex.length ? ' -> ' + dataHex.join(' ') : ''} STOP`;
    return this.recordFrame({
      protocol: 'I2C',
      startNs: params.startNs,
      endNs: params.endNs,
      summary,
      details:
        `I2C ${params.read ? 'read' : 'write'} @ ${addrHex} ${ackText}` +
        (params.register !== undefined
          ? ` reg=0x${params.register.toString(16).toUpperCase().padStart(2, '0')}`
          : '') +
        (params.bytes.length ? ` data=[${dataHex.join(', ')}]` : ''),
      addr: params.address,
      ack: params.ack,
      bytes: params.bytes,
    });
  }

  recordSpi(params: {
    startNs: number;
    endNs: number;
    cs: string;
    mosi: number[];
    miso: number[];
  }): DecodedProtocolFrame {
    const hex = (arr: number[]) => arr.map((b) => b.toString(16).toUpperCase().padStart(2, '0')).join(' ');
    return this.recordFrame({
      protocol: 'SPI',
      startNs: params.startNs,
      endNs: params.endNs,
      summary: `SPI CS=${params.cs} MOSI[${hex(params.mosi)}]`,
      details: `MOSI=[${hex(params.mosi)}] MISO=[${hex(params.miso)}]`,
      bytes: params.mosi,
    });
  }

  recordUart(params: {
    startNs: number;
    endNs: number;
    text: string;
    dir: 'tx' | 'rx';
    baud: number;
  }): DecodedProtocolFrame {
    return this.recordFrame({
      protocol: 'UART',
      startNs: params.startNs,
      endNs: params.endNs,
      summary: `UART ${params.dir.toUpperCase()} @${params.baud} "${params.text.replace(/[\r\n]/g, '\\n')}"`,
      details: `UART ${params.dir} ${params.text.length} bytes @ ${params.baud} baud`,
      bytes: Array.from(params.text).map((c) => c.charCodeAt(0) & 0xff),
    });
  }

  recordOneWire(params: {
    startNs: number;
    endNs: number;
    bytes: number[];
    summary?: string;
  }): DecodedProtocolFrame {
    const hex = params.bytes.map((b) => b.toString(16).toUpperCase().padStart(2, '0')).join(' ');
    return this.recordFrame({
      protocol: '1-WIRE',
      startNs: params.startNs,
      endNs: params.endNs,
      summary: params.summary ?? `1-WIRE [${hex}]`,
      details: `1-Wire transaction ${params.bytes.length} bytes: [${hex}]`,
      bytes: params.bytes,
    });
  }

  recordNeoPixel(params: {
    startNs: number;
    endNs: number;
    pixels: number;
    bytes: number[];
  }): DecodedProtocolFrame {
    return this.recordFrame({
      protocol: 'NEOPIXEL',
      startNs: params.startNs,
      endNs: params.endNs,
      summary: `WS2812B ${params.pixels} px (${params.bytes.length} bytes)`,
      details: `NeoPixel frame GRB ${params.bytes.length} bytes`,
      bytes: params.bytes,
    });
  }

  recordPwm(params: {
    startNs: number;
    endNs: number;
    pin: string;
    freqHz: number;
    duty: number;
  }): DecodedProtocolFrame {
    return this.recordFrame({
      protocol: 'PWM',
      startNs: params.startNs,
      endNs: params.endNs,
      summary: `PWM ${params.pin} ${params.freqHz.toFixed(0)}Hz ${(params.duty * 100).toFixed(1)}%`,
      details: `PWM on ${params.pin}: f=${params.freqHz}Hz duty=${params.duty}`,
    });
  }

  recordIr(params: {
    startNs: number;
    endNs: number;
    address: number;
    command: number;
    raw: number;
  }): DecodedProtocolFrame {
    const hex = (v: number) => `0x${(v >>> 0).toString(16).toUpperCase().padStart(8, '0')}`;
    return this.recordFrame({
      protocol: 'IR',
      startNs: params.startNs,
      endNs: params.endNs,
      summary: `NEC ${hex(params.raw)} addr=0x${params.address.toString(16)} cmd=0x${params.command.toString(16)}`,
      details: `NEC infrared frame, 32-bit ${hex(params.raw)}`,
      bytes: [
        (params.raw >>> 24) & 0xff,
        (params.raw >>> 16) & 0xff,
        (params.raw >>> 8) & 0xff,
        params.raw & 0xff,
      ],
    });
  }

  recordLora(params: {
    startNs: number;
    endNs: number;
    sourcePartId: string;
    targetPartId?: string;
    freqHz: number;
    sf: number;
    bwHz: number;
    payload: number[];
    rssiDbm?: number;
    snrDb?: number;
  }): DecodedProtocolFrame {
    return this.recordFrame({
      protocol: 'LORA',
      startNs: params.startNs,
      endNs: params.endNs,
      summary: `LoRa ${params.freqHz / 1e6}MHz SF${params.sf} BW${params.bwHz / 1000}k ${params.payload.length}B`,
      details: `LoRa frame from ${params.sourcePartId} to ${params.targetPartId ?? 'broadcast'} RSSI=${params.rssiDbm ?? 0} SNR=${params.snrDb ?? 0}`,
      bytes: params.payload,
    });
  }

  recordCan(params: {
    startNs: number;
    endNs: number;
    sourcePartId: string;
    targetPartId?: string;
    id: number;
    extended: boolean;
    data: number[];
  }): DecodedProtocolFrame {
    const idHex = `0x${params.id.toString(16).toUpperCase()}`;
    return this.recordFrame({
      protocol: 'CAN',
      startNs: params.startNs,
      endNs: params.endNs,
      summary: `CAN ${params.extended ? 'EXT' : 'STD'} ${idHex} [${params.data.length}]`,
      details: `CAN frame id=${idHex} ext=${params.extended} data=[${params.data.map((b) => b.toString(16).toUpperCase().padStart(2, '0')).join(' ')}]`,
      bytes: params.data,
    });
  }

  recordRs485(params: {
    startNs: number;
    endNs: number;
    sourcePartId: string;
    targetPartId?: string;
    data: number[];
    crc?: number;
  }): DecodedProtocolFrame {
    return this.recordFrame({
      protocol: 'RS485',
      startNs: params.startNs,
      endNs: params.endNs,
      summary: `RS485 ${params.data.length}B CRC=${params.crc ?? 0}`,
      details: `RS-485 half-duplex frame from ${params.sourcePartId}`,
      bytes: params.data,
    });
  }

  recordEspNow(params: {
    startNs: number;
    endNs: number;
    sourcePartId: string;
    targetMac: string;
    data: number[];
  }): DecodedProtocolFrame {
    return this.recordFrame({
      protocol: 'ESPNOW',
      startNs: params.startNs,
      endNs: params.endNs,
      summary: `ESP-NOW -> ${params.targetMac} ${params.data.length}B`,
      details: `ESP-NOW P2P from ${params.sourcePartId}`,
      bytes: params.data,
    });
  }

  recordMqtt(params: {
    startNs: number;
    endNs: number;
    sourcePartId: string;
    topic: string;
    payload: string;
  }): DecodedProtocolFrame {
    return this.recordFrame({
      protocol: 'MQTT',
      startNs: params.startNs,
      endNs: params.endNs,
      summary: `MQTT ${params.topic} "${params.payload}"`,
      details: `MQTT publish from ${params.sourcePartId} to ${params.topic}`,
      bytes: Array.from(params.payload).map((c) => c.charCodeAt(0) & 0xff),
    });
  }

  recordHttp(params: {
    startNs: number;
    endNs: number;
    method: string;
    url: string;
    status?: number;
  }): DecodedProtocolFrame {
    return this.recordFrame({
      protocol: 'HTTP',
      startNs: params.startNs,
      endNs: params.endNs,
      summary: `HTTP ${params.method} ${params.url} ${params.status ?? 200}`,
      details: `Virtual HTTP endpoint`,
      bytes: [],
    });
  }

  /* --- accessors ----------------------------------------------------- */

  get logicSamples(): LogicSample[] {
    return this.logic.toArray();
  }

  get scopeSamples(): OscilloscopeSample[] {
    return this.scope.toArray();
  }

  get protocolFrames(): DecodedProtocolFrame[] {
    return this.frames.toArray();
  }

  get logicCount(): number {
    return this.logic.length;
  }

  get scopeCount(): number {
    return this.scope.length;
  }

  get frameCount(): number {
    return this.frames.length;
  }

  clear(): void {
    this.logic.clear();
    this.scope.clear();
    this.frames.clear();
  }

  clearFrames(): void {
    this.frames.clear();
  }

  /* --- VCD export ---------------------------------------------------- */

  /**
   * Build a standard Value Change Dump from captured logic samples.
   * Timescale is 1 ns (samples are timestamped in ns).  Up to 94 channels
   * are supported, addressed with printable identifier codes.
   */
  exportVcd(samples: LogicSample[], channelNames: string[]): string {
    const names =
      channelNames.length > 0
        ? channelNames
        : Array.from({ length: 8 }, (_, i) => `CH${i}`);
    const channelCount = Math.min(names.length, 16);
    const lines: string[] = [];

    lines.push('$date');
    lines.push('  SILICORE LAB capture');
    lines.push('$end');
    lines.push('$version');
    lines.push('  SILICORE LAB ProtocolRecorder 1.0');
    lines.push('$end');
    lines.push('$timescale 1ns $end');
    lines.push('$scope module logic $end');
    for (let i = 0; i < channelCount; i += 1) {
      const safeName = names[i].replace(/[^A-Za-z0-9_]/g, '_') || `CH${i}`;
      lines.push(`$var wire 1 ${vcdIdentifier(i)} ${safeName} $end`);
    }
    lines.push('$upscope $end');
    lines.push('$enddefinitions $end');

    if (samples.length === 0) {
      lines.push('#0');
      for (let i = 0; i < channelCount; i += 1) lines.push(`0${vcdIdentifier(i)}`);
      return lines.join('\n') + '\n';
    }

    let previous = -1;
    let lastTime = -1;
    for (const sample of samples) {
      if (sample.timeNs !== lastTime) {
        lines.push(`#${sample.timeNs}`);
        lastTime = sample.timeNs;
      }
      if (previous < 0) {
        for (let i = 0; i < channelCount; i += 1) {
          const bit = (sample.channels >>> i) & 1;
          lines.push(`${bit}${vcdIdentifier(i)}`);
        }
      } else {
        const changed = sample.channels ^ previous;
        for (let i = 0; i < channelCount; i += 1) {
          if ((changed >>> i) & 1) {
            const bit = (sample.channels >>> i) & 1;
            lines.push(`${bit}${vcdIdentifier(i)}`);
          }
        }
      }
      previous = sample.channels;
    }

    return lines.join('\n') + '\n';
  }
}
