import type { ComponentRuntimeVisual, PlacedComponent } from '../../types/simulator';
import { CATALOG_MAP } from '../../catalog';
import {
  type BusEnvironment,
  PIN_CANDIDATES,
  boolAttr,
  clamp,
  clampInt,
  isPowered,
  numericAttr,
  resolvePin,
  stringAttr,
} from './ProtocolRecorder';

/* ============================================================================
 * SILICORE LAB — UART bus router + GPS / Bluetooth / GSM modules
 * ==========================================================================*/

export interface UartDeviceContext {
  env: BusEnvironment;
  nowNs: number;
  ambientTempC: number;
}

export interface UartModuleModel {
  readonly partId: string;
  readonly kind: string;
  reachable: boolean;
  /** Feed received bytes/text; return response text to send back. */
  receive(text: string, ctx: UartDeviceContext): string;
  visual(): ComponentRuntimeVisual;
}

/* ----------------------------------------------------------------------------
 * NMEA helpers
 * --------------------------------------------------------------------------*/

function nmeaChecksum(sentence: string): string {
  // sentence without leading $ and trailing checksum
  let c = 0;
  for (let i = 0; i < sentence.length; i += 1) c ^= sentence.charCodeAt(i);
  return c.toString(16).toUpperCase().padStart(2, '0');
}

function buildGpgga(lat: number, lon: number, altM: number, sats = 8): string {
  const latDeg = Math.floor(Math.abs(lat));
  const latMin = (Math.abs(lat) - latDeg) * 60;
  const latStr = `${String(latDeg).padStart(2, '0')}${latMin.toFixed(4).padStart(7, '0')}`;
  const latHem = lat >= 0 ? 'N' : 'S';
  const lonDeg = Math.floor(Math.abs(lon));
  const lonMin = (Math.abs(lon) - lonDeg) * 60;
  const lonStr = `${String(lonDeg).padStart(3, '0')}${lonMin.toFixed(4).padStart(7, '0')}`;
  const lonHem = lon >= 0 ? 'E' : 'W';
  const time = '120000.00';
  const body = `GPGGA,${time},${latStr},${latHem},${lonStr},${lonHem},1,${sats},1.0,${altM.toFixed(1)},M,0.0,M,,`;
  return `$${body}*${nmeaChecksum(body)}`;
}

function buildGprmc(lat: number, lon: number, speedKnots = 0, courseDeg = 0): string {
  const latDeg = Math.floor(Math.abs(lat));
  const latMin = (Math.abs(lat) - latDeg) * 60;
  const latStr = `${String(latDeg).padStart(2, '0')}${latMin.toFixed(4).padStart(7, '0')}`;
  const latHem = lat >= 0 ? 'N' : 'S';
  const lonDeg = Math.floor(Math.abs(lon));
  const lonMin = (Math.abs(lon) - lonDeg) * 60;
  const lonStr = `${String(lonDeg).padStart(3, '0')}${lonMin.toFixed(4).padStart(7, '0')}`;
  const lonHem = lon >= 0 ? 'E' : 'W';
  const time = '120000.00';
  const date = '010126';
  const body = `GPRMC,${time},A,${latStr},${latHem},${lonStr},${lonHem},${speedKnots.toFixed(2)},${courseDeg.toFixed(2)},${date},,`;
  return `$${body}*${nmeaChecksum(body)}`;
}

/* ----------------------------------------------------------------------------
* Module models
* --------------------------------------------------------------------------*/

class BaseUartModule implements UartModuleModel {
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
  receive(_text: string, _ctx: UartDeviceContext): string {
    return '';
  }
  visual(): ComponentRuntimeVisual {
    return { partId: this.part.id };
  }
  protected attrs(): Record<string, string | number | boolean> {
    return this.part.attrs;
  }
}

class GpsNeo6mModel extends BaseUartModule {
  private lastEmitNs = -1;
  get kind(): string {
    return 'gps-neo6m';
  }
  receive(_text: string, _ctx: UartDeviceContext): string {
    return '';
  }
  emit(ctx: UartDeviceContext): string {
    const attrs = this.attrs();
    const lat = numericAttr(attrs, 'latitude', 41.0082);
    const lon = numericAttr(attrs, 'longitude', 28.9784);
    const alt = numericAttr(attrs, 'altitude', 50);
    const gga = buildGpgga(lat, lon, alt);
    const rmc = buildGprmc(lat, lon, numericAttr(attrs, 'speedKnots', 0), numericAttr(attrs, 'course', 0));
    return `${gga}\r\n${rmc}\r\n`;
  }
  visual(): ComponentRuntimeVisual {
    const attrs = this.attrs();
    return {
      partId: this.part.id,
      textOverlay: `GPS ${numericAttr(attrs, 'latitude', 41).toFixed(4)}, ${numericAttr(attrs, 'longitude', 29).toFixed(4)}`,
    };
  }
}

class Hc05Model extends BaseUartModule {
  private deviceName = 'HC-05';
  private role = 0; // 0 = Slave, 1 = Master
  private baud = 9600;
  get kind(): string {
    return 'hc05-bluetooth';
  }
  getDeviceName(): string {
    const attrName = this.attrs().name ?? this.attrs().deviceName;
    return typeof attrName === 'string' && attrName.trim() ? attrName.trim() : this.deviceName;
  }
  isPaired(): boolean {
    return boolAttr(this.attrs(), 'paired', true);
  }
  receive(text: string, _ctx: UartDeviceContext): string {
    const raw = text.trim();
    if (!raw) return '';
    const t = raw.toUpperCase();
    const attrs = this.attrs();
    const paired = boolAttr(attrs, 'paired', true);
    if (t === 'AT') return 'OK\r\n';
    if (t === 'AT+NAME?') return `+NAME:${this.getDeviceName()}\r\nOK\r\n`;
    if (t.startsWith('AT+NAME=')) {
      this.deviceName = raw.slice(8).trim() || this.deviceName;
      return 'OK\r\n';
    }
    if (t.startsWith('AT+NAME')) return 'OK\r\n';
    if (t === 'AT+ROLE?') return `+ROLE:${this.role}\r\nOK\r\n`;
    if (t.startsWith('AT+ROLE=')) {
      this.role = Number(raw.slice(8)) === 1 ? 1 : 0;
      return 'OK\r\n';
    }
    if (t === 'AT+ADDR?') return '+ADDR:98D3:31:FB2A10\r\nOK\r\n';
    if (t === 'AT+STATE?') return `+STATE:${paired ? 'CONNECTED' : 'INITIALIZED'}\r\nOK\r\n`;
    if (t.startsWith('AT+PSWD')) return 'OK\r\n';
    if (t === 'AT+UART?') return `+UART:${this.baud},0,0\r\nOK\r\n`;
    if (t.startsWith('AT+UART=')) {
      const b = parseInt(raw.slice(8), 10);
      if (Number.isFinite(b) && b > 0) this.baud = b;
      return 'OK\r\n';
    }
    if (t.startsWith('AT+VERSION')) return '+VERSION:2.0-20100601\r\nOK\r\n';
    if (t.startsWith('AT+')) return 'ERROR:(0)\r\n';
    // Paired SPP transparent data bridge: acknowledge framed BT message cleanly when no remote peer intercepts
    return paired ? `[BT-ACK] ${raw}\r\n` : '';
  }
  visual(): ComponentRuntimeVisual {
    const paired = boolAttr(this.attrs(), 'paired', true);
    return { partId: this.part.id, textOverlay: paired ? `HC-05 LINK` : 'HC-05 IDLE' };
  }
}

class Hm10BleModel extends BaseUartModule {
  private deviceName = 'SILICORE-BLE';
  get kind(): string {
    return 'ble-hm10';
  }
  receive(text: string, _ctx: UartDeviceContext): string {
    const raw = text.trim();
    if (!raw) return '';
    const t = raw.toUpperCase();
    if (t === 'AT') return 'OK';
    if (t === 'AT+VERS?') return 'HMSoft V540';
    if (t === 'AT+NAME?') return `OK+NAME:${this.deviceName}`;
    if (t.startsWith('AT+NAME')) {
      this.deviceName = raw.slice(7).trim() || this.deviceName;
      return `OK+Set:${this.deviceName}`;
    }
    if (t === 'AT+ADDR?') return 'OK+ADDR:D43639A1B2C3';
    if (t === 'AT+UUID?') return 'OK+Get:0xFFE0';
    if (t === 'AT+CHAR?') return 'OK+Get:0xFFE1';
    if (t === 'AT+ROLE?') return 'OK+Get:0';
    if (t.startsWith('AT+')) return 'OK';
    return `[BLE-ACK] ${raw}\r\n`;
  }
  visual(): ComponentRuntimeVisual {
    return { partId: this.part.id, textOverlay: 'HM-10 BLE' };
  }
}

class Sim800lModel extends BaseUartModule {
  get kind(): string {
    return 'sim800l';
  }
  receive(text: string, _ctx: UartDeviceContext): string {
    const t = text.trim().toUpperCase();
    if (t === 'AT') return 'OK\r\n';
    if (t.startsWith('AT+CSQ')) return '+CSQ: 20,0\r\nOK\r\n';
    if (t.startsWith('AT+CREG')) return '+CREG: 0,1\r\nOK\r\n';
    if (t.startsWith('AT+CGATT')) return '+CGATT: 1\r\nOK\r\n';
    if (t.startsWith('AT+CIPSTATUS')) return 'STATE: IP INITIAL\r\nOK\r\n';
    if (t.startsWith('ATD') || t.startsWith('AT+DIAL')) return 'OK\r\nNO CARRIER\r\n';
    if (t.startsWith('AT+CMGF')) return 'OK\r\n';
    if (t.startsWith('AT+CMGS')) return '> \r\nOK\r\n';
    if (t.startsWith('AT+SAPBR')) return 'OK\r\n';
    if (t.startsWith('AT+HTTPINIT')) return 'OK\r\n';
    if (t.startsWith('AT+HTTPPARA')) return 'OK\r\n';
    if (t.startsWith('AT+HTTPACTION')) return '+HTTPACTION: 0,200,100\r\nOK\r\n';
    if (t.startsWith('AT+HTTPREAD')) return '+HTTPREAD: 100\r\nOK\r\n';
    if (t.startsWith('AT+HTTPTERM')) return 'OK\r\n';
    if (t.length === 0) return '';
    return 'ERROR\r\n';
  }
  visual(): ComponentRuntimeVisual {
    return { partId: this.part.id, textOverlay: 'SIM800L' };
  }
}

class GenericUartModule extends BaseUartModule {
  get kind(): string {
    return 'generic-uart';
  }
  receive(text: string, _ctx: UartDeviceContext): string {
    return text; // echo
  }
}

/* ----------------------------------------------------------------------------
 * Classification
 * --------------------------------------------------------------------------*/

export function classifyUartModule(type: string): string | null {
  const t = type.toLowerCase();
  if (t.includes('gps') || t.includes('neo6') || t.includes('neo-6')) return 'gps-neo6m';
  if (t.includes('hm10') || t.includes('hm-10') || t.includes('ble-')) return 'ble-hm10';
  if (t.includes('hc05') || t.includes('hc-05') || t.includes('bluetooth')) return 'hc05-bluetooth';
  if (t.includes('sim800') || t.includes('gsm')) return 'sim800l';
  if (t.includes('uart') || t.includes('serial')) return 'generic-uart';
  return null;
}

function createModel(kind: string, part: PlacedComponent, env: BusEnvironment): UartModuleModel {
  switch (kind) {
    case 'gps-neo6m':
      return new GpsNeo6mModel(part, env);
    case 'hc05-bluetooth':
      return new Hc05Model(part, env);
    case 'ble-hm10':
      return new Hm10BleModel(part, env);
    case 'sim800l':
      return new Sim800lModel(part, env);
    default:
      return new GenericUartModule(part, env);
  }
}

/* ----------------------------------------------------------------------------
 * UartBusRouter
 * --------------------------------------------------------------------------*/

const MCU_TYPE_HINTS = [
  'atmega', 'attiny', 'arduino', 'uno', 'nano', 'mega', 'esp32', 'esp8266',
  'pico', 'rp2040', 'stm32', 'teensy', 'mcu',
];

export interface UartBusRouterOptions {
  mcuPartIds?: string[];
}

export class UartBusRouter {
  private readonly modules: UartModuleModel[] = [];
  private readonly mcuPartIds: string[];
  private readonly rxBuffers = new Map<string, string>();
  private readonly softRxHandlers = new Map<string, Array<{ rxPin: string; onRx: (text: string) => void }>>();
  private readonly runtimes = new Map<string, { pushSerialRx(text: string): void; getTelemetry?: () => { uartBaud?: number } }>();
  private lastGpsEmitNs = new Map<string, number>();
  private onBluetoothModuleTx?: (hc05PartId: string, srcMcuId: string, text: string) => boolean;

  constructor(
    readonly env: BusEnvironment,
    options: UartBusRouterOptions = {},
  ) {
    this.mcuPartIds = options.mcuPartIds ?? [];
    this.rebuild();
  }

  setBluetoothModuleTxHandler(
    cb: (hc05PartId: string, srcMcuId: string, text: string) => boolean,
  ): void {
    this.onBluetoothModuleTx = cb;
  }

  /** List all Bluetooth UART modules (HC-05 / HM-10) currently in the circuit. */
  getBluetoothModules(): Array<{ partId: string; name: string; powered: boolean; paired: boolean }> {
    const out: Array<{ partId: string; name: string; powered: boolean; paired: boolean }> = [];
    for (const mod of this.modules) {
      if (mod instanceof Hc05Model) {
        out.push({
          partId: mod.partId,
          name: mod.getDeviceName(),
          powered: isPowered(this.env, mod.partId),
          paired: mod.isPaired(),
        });
      } else if (mod instanceof Hm10BleModel) {
        out.push({
          partId: mod.partId,
          name: 'HM-10',
          powered: isPowered(this.env, mod.partId),
          paired: true,
        });
      }
    }
    return out;
  }

  /** Deliver wireless Bluetooth RX data from an HC-05 module into any MCU wired to its TXD pin. */
  deliverFromBluetoothModule(hc05PartId: string, text: string): boolean {
    if (!isPowered(this.env, hc05PartId)) return false;
    const modTxPin = resolvePin(this.env.netlist, hc05PartId, [...PIN_CANDIDATES.tx]);
    const modTxNet = modTxPin !== undefined ? this.env.netlist.netOf(hc05PartId, modTxPin) : undefined;
    if (!modTxNet) return false;
    let delivered = false;
    for (const mcuId of this.mcuPartIds) {
      const rxNets = this.rxNetsOf(mcuId);
      if (rxNets.includes(modTxNet)) {
        const rt = this.runtimes.get(mcuId);
        if (rt) rt.pushSerialRx(text);
        const buf = this.rxBuffers.get(mcuId) ?? '';
        this.rxBuffers.set(mcuId, buf + text);
        delivered = true;
      }
      const soft = this.softRxHandlers.get(mcuId);
      if (soft) {
        for (const h of soft) {
          if (this.mcuRxNet(mcuId, h.rxPin) === modTxNet) {
            h.onRx(text);
            delivered = true;
          }
        }
      }
    }
    return delivered;
  }

  rebuild(): void {
    this.modules.length = 0;
    this.lastGpsEmitNs.clear();
    this.rxBuffers.clear();
    for (const part of this.env.components) {
      const kind = classifyUartModule(part.type);
      if (kind === null) continue;
      if (MCU_TYPE_HINTS.some((h) => part.type.toLowerCase().includes(h))) continue;
      const model = createModel(kind, part, this.env);
      model.reachable = isPowered(this.env, part.id);
      this.modules.push(model);
    }
    for (const id of this.mcuPartIds) {
      this.rxBuffers.set(id, '');
    }
  }

  registerRuntime(mcuPartId: string, runtime: { pushSerialRx(text: string): void; getTelemetry?: () => { uartBaud?: number } }): void {
    this.runtimes.set(mcuPartId, runtime);
    if (!this.rxBuffers.has(mcuPartId)) this.rxBuffers.set(mcuPartId, '');
  }

  private context(): UartDeviceContext {
    return { env: this.env, nowNs: this.env.nowNs(), ambientTempC: this.env.ambientTempC() };
  }

  private mcuTxNet(mcuPartId: string, txPin: string): string | undefined {
    return this.env.netlist.netOf(mcuPartId, txPin);
  }

  private mcuRxNet(mcuPartId: string, rxPin: string): string | undefined {
    return this.env.netlist.netOf(mcuPartId, rxPin);
  }

  registerSoftUartRx(mcuPartId: string, rxPin: string, onRx: (text: string) => void): void {
    const list = this.softRxHandlers.get(mcuPartId) ?? [];
    const filtered = list.filter((h) => h.rxPin !== rxPin);
    filtered.push({ rxPin, onRx });
    this.softRxHandlers.set(mcuPartId, filtered);
  }

  /** True when two MCUs share at least one GND net (required for real single-ended UART). */
  private shareCommonGround(mcuA: string, mcuB: string): boolean {
    const gndNetsOf = (id: string): Set<string> => {
      const s = new Set<string>();
      const part = this.env.components.find((p) => p.id === id);
      const def = part ? CATALOG_MAP[part.type] : undefined;
      if (def) {
        for (const p of def.pins) {
          if (p.type === 'gnd' || /gnd|vss/i.test(p.id)) {
            const net = this.env.netlist.netOf(id, p.id);
            if (net) s.add(net);
          }
        }
      }
      return s;
    };
    const ga = gndNetsOf(mcuA);
    const gb = gndNetsOf(mcuB);
    if (ga.size === 0 || gb.size === 0) return true;
    for (const n of ga) {
      if (gb.has(n)) return true;
    }
    return false;
  }

  /** Resolve ALL UART RX nets for an MCU (strictly RX pins only, never TX pins). */
  private rxNetsOf(mcuPartId: string): string[] {
    const out: string[] = [];
    const seen = new Set<string>();
    const addPin = (pinId: string | undefined) => {
      if (!pinId) return;
      const net = this.mcuRxNet(mcuPartId, pinId);
      if (net && !seen.has(net)) {
        seen.add(net);
        out.push(net);
      }
    };
    const part = this.env.components.find((p) => p.id === mcuPartId);
    const def = part ? CATALOG_MAP[part.type] : undefined;
    if (def?.mcu?.defaultUart?.rx) addPin(def.mcu.defaultUart.rx);
    if (def) {
      for (const p of def.pins) {
        if (p.type === 'uart_rx' || (p.uartBus !== undefined && /\brx/i.test(`${p.id} ${p.name}`))) {
          addPin(p.id);
        }
      }
    }
    const fallback = resolvePin(this.env.netlist, mcuPartId, [...PIN_CANDIDATES.rx]);
    addPin(fallback);
    return out;
  }

  /** Resolve ALL UART TX nets for an MCU (strictly TX pins only, never RX pins). */
  private txNetsOf(mcuPartId: string): string[] {
    const out: string[] = [];
    const seen = new Set<string>();
    const addPin = (pinId: string | undefined) => {
      if (!pinId) return;
      const net = this.mcuTxNet(mcuPartId, pinId);
      if (net && !seen.has(net)) {
        seen.add(net);
        out.push(net);
      }
    };
    const part = this.env.components.find((p) => p.id === mcuPartId);
    const def = part ? CATALOG_MAP[part.type] : undefined;
    if (def?.mcu?.defaultUart?.tx) addPin(def.mcu.defaultUart.tx);
    if (def) {
      for (const p of def.pins) {
        if (p.type === 'uart_tx' || (p.uartBus !== undefined && /\btx/i.test(`${p.id} ${p.name}`))) {
          addPin(p.id);
        }
      }
    }
    const fallback = resolvePin(this.env.netlist, mcuPartId, [...PIN_CANDIDATES.tx]);
    addPin(fallback);
    return out;
  }

  /** Called when an MCU transmits via SoftwareSerial on a specific TX pin. */
  sendFromMcuPin(mcuPartId: string, txPin: string, text: string): void {
    const txNet = this.mcuTxNet(mcuPartId, txPin);
    if (!txNet) return;
    this.routeUartPayload(mcuPartId, [txNet], text);
  }

  /** Called when an MCU transmits serial text. Routes to connected MCUs/modules. */
  sendFromMcu(mcuPartId: string, text: string): void {
    const txNets = this.txNetsOf(mcuPartId);
    this.routeUartPayload(mcuPartId, txNets, text);
  }

  private routeUartPayload(mcuPartId: string, txNets: string[], text: string): void {
    const now = this.env.nowNs();

    // Log UART frame with actual MCU configured baud rate (10 bits/byte for 8N1)
    const baud = this.runtimes.get(mcuPartId)?.getTelemetry?.().uartBaud || 9600;
    const txDurNs = Math.max(1000, Math.round((text.length * 10 * 1e9) / Math.max(300, baud)));
    this.env.recorder.recordUart({
      startNs: now,
      endNs: now + txDurNs,
      text,
      dir: 'tx',
      baud,
    });

    // Route to other MCUs whose hardware RX or SoftwareSerial RX net matches any txNet (requiring common GND!)
    for (const otherId of this.mcuPartIds) {
      if (otherId === mcuPartId) continue;
      if (!this.shareCommonGround(mcuPartId, otherId)) continue;
      const otherRxNets = this.rxNetsOf(otherId);
      if (txNets.some((n) => otherRxNets.includes(n))) {
        const rt = this.runtimes.get(otherId);
        if (rt) rt.pushSerialRx(text);
        const buf = this.rxBuffers.get(otherId) ?? '';
        this.rxBuffers.set(otherId, buf + text);
      }
      const softHandlers = this.softRxHandlers.get(otherId);
      if (softHandlers) {
        for (const h of softHandlers) {
          const softNet = this.mcuRxNet(otherId, h.rxPin);
          if (softNet && txNets.includes(softNet)) {
            h.onRx(text);
          }
        }
      }
    }

    // Route to modules connected to any txNet (enforce MCU TX -> module RX crossover when module has distinct RX pin)
    for (const mod of this.modules) {
      const modRxPin = resolvePin(this.env.netlist, mod.partId, [...PIN_CANDIDATES.rx]);
      const modTxPin = resolvePin(this.env.netlist, mod.partId, [...PIN_CANDIDATES.tx]);
      const candidates =
        modRxPin !== undefined
          ? [modRxPin]
          : modTxPin !== undefined
            ? [modTxPin]
            : [];
      let connected = false;
      for (const p of candidates) {
        const n = this.env.netlist.netOf(mod.partId, p);
        if (n !== undefined && txNets.includes(n)) {
          connected = true;
          break;
        }
      }
      if (!connected) continue;
      if (!isPowered(this.env, mod.partId)) continue;
      const ctx = this.context();

      // If this is a paired HC-05 receiving transparent (non-AT) data, bridge wirelessly to remote Bluetooth peers (e.g. ESP32 BluetoothSerial)
      if (
        mod instanceof Hc05Model &&
        mod.isPaired() &&
        !/^AT(\b|\+)/i.test(text.trim()) &&
        this.onBluetoothModuleTx
      ) {
        const forwardedToPeer = this.onBluetoothModuleTx(mod.partId, mcuPartId, text);
        if (forwardedToPeer) continue;
      }

      const response = mod.receive(text, ctx);
      if (response.length > 0) {
        // route response back to mcuPartId hardware RX or wired SoftwareSerial RX
        const modTxNet = modTxPin !== undefined ? this.env.netlist.netOf(mod.partId, modTxPin) : undefined;
        let deliveredToSoft = false;
        const soft = this.softRxHandlers.get(mcuPartId);
        if (soft && modTxNet) {
          for (const h of soft) {
            if (this.mcuRxNet(mcuPartId, h.rxPin) === modTxNet) {
              h.onRx(response);
              deliveredToSoft = true;
            }
          }
        }
        if (!deliveredToSoft) {
          const rt = this.runtimes.get(mcuPartId);
          if (rt) rt.pushSerialRx(response);
        }
        const buf = this.rxBuffers.get(mcuPartId) ?? '';
        this.rxBuffers.set(mcuPartId, buf + response);
        const rxDurNs = Math.max(1000, Math.round((response.length * 10 * 1e9) / Math.max(300, baud)));
        this.env.recorder.recordUart({
          startNs: now,
          endNs: now + rxDurNs,
          text: response,
          dir: 'rx',
          baud,
        });
      }
    }
  }

  /** Periodic tick: emit GPS NMEA to connected MCUs. */
  tick(nowNs: number, _dtNs: number): void {
    for (const mod of this.modules) {
      if (!(mod instanceof GpsNeo6mModel)) continue;
      if (!isPowered(this.env, mod.partId)) continue;
      const last = this.lastGpsEmitNs.get(mod.partId) ?? 0;
      // emit every ~1s
      if (nowNs - last < 1e9) continue;
      this.lastGpsEmitNs.set(mod.partId, nowNs);

      // find connected MCUs: module TX net matches MCU RX net
      const modTxPin = resolvePin(this.env.netlist, mod.partId, [...PIN_CANDIDATES.tx]);
      const modTxNet = modTxPin !== undefined ? this.env.netlist.netOf(mod.partId, modTxPin) : undefined;
      const ctx = this.context();
      const sentence = mod.emit(ctx);
      for (const mcuId of this.mcuPartIds) {
        const rxNets = this.rxNetsOf(mcuId);
        if (modTxNet !== undefined && rxNets.includes(modTxNet)) {
          const rt = this.runtimes.get(mcuId);
          if (rt) rt.pushSerialRx(sentence);
          const buf = this.rxBuffers.get(mcuId) ?? '';
          this.rxBuffers.set(mcuId, buf + sentence);
        }
        const soft = this.softRxHandlers.get(mcuId);
        if (soft && modTxNet !== undefined) {
          for (const h of soft) {
            if (this.mcuRxNet(mcuId, h.rxPin) === modTxNet) h.onRx(sentence);
          }
        }
      }
    }
  }

  available(mcuPartId: string): number {
    return (this.rxBuffers.get(mcuPartId) ?? '').length;
  }

  read(mcuPartId: string): number {
    const buf = this.rxBuffers.get(mcuPartId) ?? '';
    if (buf.length === 0) return -1;
    const code = buf.charCodeAt(0);
    this.rxBuffers.set(mcuPartId, buf.slice(1));
    return code;
  }

  get modulesList(): readonly UartModuleModel[] {
    return this.modules;
  }

  visuals(): Map<string, ComponentRuntimeVisual> {
    const out = new Map<string, ComponentRuntimeVisual>();
    for (const mod of this.modules) {
      if (!mod.reachable) continue;
      out.set(mod.partId, mod.visual());
    }
    return out;
  }

  setAttribute(partId: string, key: string, value: string | number | boolean): void {
    const part = this.env.components.find((p) => p.id === partId);
    if (part) part.attrs[key] = value;
  }
}

// expose GpsNeo6mModel for instanceof
export { GpsNeo6mModel };

// helper numericAttr already imported
function numericAttrSafe(env: BusEnvironment, attrs: Record<string, string | number | boolean>, key: string, fallback: number): number {
  return numericAttr(attrs, key, fallback);
}
void numericAttrSafe;