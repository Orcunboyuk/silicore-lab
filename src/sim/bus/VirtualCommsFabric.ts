import type { ComponentRuntimeVisual, PlacedComponent, VirtualPacketEvent } from '../../types/simulator';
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
 * SILICORE LAB — VirtualBus + VirtualEther
 * LoRa, CAN, RS-485, ESP-NOW, MQTT broker, virtual HTTP
 * ==========================================================================*/

const MCU_TYPE_HINTS = [
  'atmega', 'attiny', 'arduino', 'uno', 'nano', 'mega', 'esp32', 'esp8266',
  'pico', 'rp2040', 'stm32', 'teensy', 'mcu',
];

function isMcu(type: string): boolean {
  const t = type.toLowerCase();
  return MCU_TYPE_HINTS.some((h) => t.includes(h));
}

function isEsp(type: string): boolean {
  const t = type.toLowerCase();
  return t.includes('esp32') || t.includes('esp8266') || t.includes('pico w') || t.includes('picow');
}

function distBetween(a: PlacedComponent, b: PlacedComponent): number {
  const dx = a.x - b.x;
  const dy = a.y - b.y;
  return Math.sqrt(dx * dx + dy * dy);
}

/* ----------------------------------------------------------------------------
 * Shared state containers
 * --------------------------------------------------------------------------*/

interface LoraModuleInfo {
  part: PlacedComponent;
  mcuId: string | null;
  freqHz: number;
  sf: number;
  bwHz: number;
}

interface CanModuleInfo {
  part: PlacedComponent;
  mcuId: string | null;
  mask: number;
  filter: number;
}

interface Rs485ModuleInfo {
  part: PlacedComponent;
  mcuId: string | null;
}

interface LoraPacket {
  payload: Uint8Array;
  rssi: number;
  snr: number;
  srcMcuId: string;
  freqHz: number;
  sf: number;
  bwHz: number;
}

interface CanFrame {
  id: number;
  extended: boolean;
  data: Uint8Array;
  srcMcuId: string;
}

interface EspNowPacket {
  srcMac: string;
  data: Uint8Array;
}

interface MqttMessage {
  topic: string;
  payload: string;
  srcMcuId: string;
}

/* ----------------------------------------------------------------------------
 * VirtualCommsFabric
 * --------------------------------------------------------------------------*/

export interface VirtualCommsFabricOptions {
  mcuPartIds?: string[];
}

export class VirtualCommsFabric {
  private readonly mcuPartIds: string[];
  private readonly loraModules: LoraModuleInfo[] = [];
  private readonly canModules: CanModuleInfo[] = [];
  private readonly rs485Modules: Rs485ModuleInfo[] = [];
  private readonly espMacs = new Map<string, string>();

  // receive queues
  private readonly loraQueues = new Map<string, LoraPacket[]>();
  private readonly canQueues = new Map<string, CanFrame[]>();
  private readonly rs485Queues = new Map<string, number[]>();
  private readonly espNowQueues = new Map<string, EspNowPacket[]>();
  private readonly mqttQueues = new Map<string, MqttMessage[]>();
  private readonly btQueues = new Map<string, number[]>();

  // Wi-Fi / BLE / HTTP registry
  private readonly wifiState = new Map<string, { ssid: string; ip: string; rssi: number; connected: boolean }>();
  private readonly btNames = new Map<string, string>();
  private readonly btConnectedPeers = new Map<string, string>();
  private readonly btPins = new Map<string, string>();
  private readonly bleServices = new Map<string, { name: string; lastValue: string }>();
  private btModuleProvider?: () => Array<{ partId: string; name: string; powered: boolean; paired: boolean }>;
  private btModuleDeliver?: (hc05PartId: string, text: string) => boolean;

  // mqtt broker retained messages
  private readonly mqttRetained = new Map<string, MqttMessage>();

  private readonly packets: VirtualPacketEvent[] = [];
  private packetSeq = 0;
  private readonly runtimes = new Map<string, { pushSerialRx(text: string): void }>();

  constructor(
    readonly env: BusEnvironment,
    options: VirtualCommsFabricOptions = {},
  ) {
    this.mcuPartIds = options.mcuPartIds ?? [];
    this.mcuPartIds.forEach((id, idx) => {
      this.loraQueues.set(id, []);
      this.canQueues.set(id, []);
      this.rs485Queues.set(id, []);
      this.espNowQueues.set(id, []);
      this.mqttQueues.set(id, []);
      this.btQueues.set(id, []);
      this.espMacs.set(id, `AA:BB:CC:DD:EE:${((idx + 1) & 0xff).toString(16).toUpperCase().padStart(2, '0')}`);
    });
    this.rebuild();
  }

  rebuild(): void {
    this.loraModules.length = 0;
    this.canModules.length = 0;
    this.rs485Modules.length = 0;
    for (const q of this.loraQueues.values()) q.length = 0;
    for (const q of this.canQueues.values()) q.length = 0;
    for (const q of this.rs485Queues.values()) q.length = 0;
    for (const q of this.espNowQueues.values()) q.length = 0;
    for (const q of this.mqttQueues.values()) q.length = 0;
    for (const q of this.btQueues.values()) q.length = 0;
    this.mqttRetained.clear();
    this.wifiState.clear();
    this.btNames.clear();
    this.btConnectedPeers.clear();
    this.btPins.clear();
    this.bleServices.clear();
    this.packets.length = 0;
    this.packetSeq = 0;

    // LoRa modules
    for (const part of this.env.components) {
      const t = part.type.toLowerCase();
      if (!(t.includes('lora') || t.includes('sx1276') || t.includes('rfm95'))) continue;
      if (isMcu(t)) continue;
      const mcuId = this.findAttachedMcu(part);
      const freqHz =
        part.attrs.frequencyMhz !== undefined
          ? numericAttr(part.attrs, 'frequencyMhz', 868) * 1e6
          : numericAttr(part.attrs, 'frequency', numericAttr(part.attrs, 'freqHz', 868e6));
      const bwHz =
        part.attrs.bwKhz !== undefined
          ? numericAttr(part.attrs, 'bwKhz', 125) * 1e3
          : numericAttr(part.attrs, 'bandwidth', numericAttr(part.attrs, 'bw', 125000));
      this.loraModules.push({
        part,
        mcuId,
        freqHz,
        sf: clampInt(numericAttr(part.attrs, 'sf', numericAttr(part.attrs, 'spreadingFactor', 7)), 7, 12),
        bwHz,
      });
    }

    // CAN modules (mcp2515)
    for (const part of this.env.components) {
      const t = part.type.toLowerCase();
      if (!(t.includes('mcp2515') || t.includes('can'))) continue;
      if (isMcu(t)) continue;
      const mcuId = this.findAttachedMcu(part);
      const rawFilter = part.attrs.filter ?? part.attrs.filterIdHex;
      const hasFilter = rawFilter !== undefined && rawFilter !== '';
      const filterVal = hasFilter
        ? numericAttr(part.attrs, 'filter', numericAttr(part.attrs, 'filterIdHex', 0))
        : 0;
      const maskVal =
        part.attrs.mask !== undefined
          ? numericAttr(part.attrs, 'mask', 0x7ff)
          : hasFilter && filterVal !== 0
            ? 0x7ff
            : 0;
      this.canModules.push({
        part,
        mcuId,
        mask: clampInt(maskVal, 0, 0x1fffffff),
        filter: clampInt(filterVal, 0, 0x1fffffff),
      });
    }

    // RS-485 modules (max485)
    for (const part of this.env.components) {
      const t = part.type.toLowerCase();
      if (!(t.includes('max485') || t.includes('rs485') || t.includes('rs-485'))) continue;
      if (isMcu(t)) continue;
      const mcuId = this.findAttachedMcu(part);
      this.rs485Modules.push({ part, mcuId });
    }
  }

  registerRuntime(mcuPartId: string, runtime: { pushSerialRx(text: string): void }): void {
    this.runtimes.set(mcuPartId, runtime);
  }

  private findAttachedMcu(part: PlacedComponent): string | null {
    // find MCU whose SPI CS or RS-485 DE/DI/TX net matches part's control/data net
    const controlPin =
      resolvePin(this.env.netlist, part.id, [...PIN_CANDIDATES.cs]) ??
      resolvePin(this.env.netlist, part.id, ['DE', 'DI', 'RO', 'RE', ...PIN_CANDIDATES.tx]);
    if (controlPin === undefined) return null;
    const partControlNet = this.env.netlist.netOf(part.id, controlPin);
    if (partControlNet === undefined) return null;
    for (const mcuId of this.mcuPartIds) {
      for (const pin of this.env.netlist.pinsOfPart(mcuId)) {
        const n = this.env.netlist.netOf(mcuId, pin.pinId);
        if (n !== undefined && n === partControlNet) return mcuId;
      }
    }
    return null;
  }

  private newPacketId(): string {
    this.packetSeq += 1;
    return `vp-${this.packetSeq}`;
  }

  private pushPacket(p: VirtualPacketEvent): void {
    this.packets.push(p);
    if (this.packets.length > 1000) this.packets.shift();
  }

  /* ---- LoRa ---- */

  loraSend(srcMcuId: string, freqHz: number, sf: number, bwHz: number, payload: Uint8Array): void {
    const srcModule = this.loraModules.find((m) => m.mcuId === srcMcuId) ?? this.loraModules[0];
    if (!srcModule) return;

    const now = this.env.nowNs();
    // find destination modules matching params
    const dests = this.loraModules.filter(
      (m) =>
        m.mcuId !== null &&
        m.mcuId !== srcMcuId &&
        Math.abs(m.freqHz - freqHz) < 1e6 &&
        m.sf === sf &&
        Math.abs(m.bwHz - bwHz) < 1000,
    );

    for (const dst of dests) {
      if (dst.mcuId === null) continue;
      const d = distBetween(srcModule.part, dst.part);
      // distance in canvas units -> meters scale
      const meters = Math.max(1, d * 0.5);
      const rssi = clamp(-40 - 20 * Math.log10(meters / 1), -125, -40);
      const snr = clamp(10 - (meters / 10), -18, 10);
      const pkt: LoraPacket = {
        payload: new Uint8Array(payload),
        rssi: Math.round(rssi),
        snr: Math.round(snr * 10) / 10,
        srcMcuId,
        freqHz,
        sf,
        bwHz,
      };
      this.loraQueues.get(dst.mcuId)?.push(pkt);

      this.pushPacket({
        id: this.newPacketId(),
        medium: 'lora',
        sourcePartId: srcModule.part.id,
        targetPartId: dst.part.id,
        timestampNs: now,
        summary: `LoRa ${freqHz / 1e6}MHz SF${sf} ${payload.length}B`,
        payload: Array.from(payload).map((b) => b.toString(16).padStart(2, '0')).join(' '),
        rssiDbm: pkt.rssi,
        snrDb: pkt.snr,
      });

      this.env.recorder.recordLora({
        startNs: now,
        endNs: now + payload.length * 1000,
        sourcePartId: srcModule.part.id,
        targetPartId: dst.part.id,
        freqHz,
        sf,
        bwHz,
        payload: Array.from(payload),
        rssiDbm: pkt.rssi,
        snrDb: pkt.snr,
      });
    }
  }

  loraAvailable(srcMcuId: string): number {
    return this.loraQueues.get(srcMcuId)?.length ?? 0;
  }

  loraRead(srcMcuId: string): { payload: Uint8Array; rssi: number; snr: number } | null {
    const q = this.loraQueues.get(srcMcuId);
    if (!q || q.length === 0) return null;
    const pkt = q.shift() as LoraPacket;
    return { payload: pkt.payload, rssi: pkt.rssi, snr: pkt.snr };
  }

  /* ---- CAN ---- */

  canSend(srcMcuId: string, id: number, extended: boolean, data: Uint8Array): boolean {
    const srcModule = this.canModules.find((m) => m.mcuId === srcMcuId) ?? this.canModules[0];
    const now = this.env.nowNs();

    // arbitration: lower id wins; here single sender
    const frame: CanFrame = { id: id >>> 0, extended, data: new Uint8Array(data), srcMcuId };

    // deliver to modules whose filter matches
    for (const mod of this.canModules) {
      if (mod.mcuId === null || mod.mcuId === srcMcuId) continue;
      const mask = mod.mask;
      const filter = mod.filter || 0;
      const idMasked = (id >>> 0) & mask;
      const filterMasked = filter & mask;
      if (idMasked !== filterMasked) continue;
      this.canQueues.get(mod.mcuId)?.push(frame);

      this.pushPacket({
        id: this.newPacketId(),
        medium: 'can',
        sourcePartId: srcModule?.part.id ?? srcMcuId,
        targetPartId: mod.part.id,
        timestampNs: now,
        summary: `CAN ${extended ? 'EXT' : 'STD'} 0x${id.toString(16).toUpperCase()}`,
        payload: Array.from(data).map((b) => b.toString(16).padStart(2, '0')).join(' '),
        canId: id >>> 0,
        extendedId: extended,
      });

      this.env.recorder.recordCan({
        startNs: now,
        endNs: now + data.length * 100,
        sourcePartId: srcModule?.part.id ?? srcMcuId,
        targetPartId: mod.part.id,
        id: id >>> 0,
        extended,
        data: Array.from(data),
      });
    }
    return true;
  }

  canAvailable(srcMcuId: string): number {
    return this.canQueues.get(srcMcuId)?.length ?? 0;
  }

  canRead(srcMcuId: string): { id: number; extended: boolean; data: Uint8Array } | null {
    const q = this.canQueues.get(srcMcuId);
    if (!q || q.length === 0) return null;
    const f = q.shift() as CanFrame;
    return { id: f.id, extended: f.extended, data: f.data };
  }

  /* ---- RS-485 ---- */

  rs485Send(srcMcuId: string, dePin: string, data: Uint8Array): void {
    // DE must be high to transmit
    // check any rs485 module attached to srcMcu has DE high? skip; assume caller controls
    const srcModule = this.rs485Modules.find((m) => m.mcuId === srcMcuId) ?? this.rs485Modules[0];
    const now = this.env.nowNs();

    // CRC-16 Modbus
    let crc = 0xffff;
    for (let i = 0; i < data.length; i += 1) {
      crc ^= data[i];
      for (let j = 0; j < 8; j += 1) {
        crc = (crc & 1) !== 0 ? (crc >>> 1) ^ 0xa001 : crc >>> 1;
      }
    }

    const frame = new Uint8Array(data.length + 2);
    frame.set(data);
    frame[data.length] = crc & 0xff;
    frame[data.length + 1] = (crc >>> 8) & 0xff;

    const srcANet = srcModule ? this.env.netlist.netOf(srcModule.part.id, 'A') : undefined;
    const srcBNet = srcModule ? this.env.netlist.netOf(srcModule.part.id, 'B') : undefined;

    // deliver to all other MCUs on same RS-485 A/B bus
    for (const mcuId of this.mcuPartIds) {
      if (mcuId === srcMcuId) continue;
      const dstModule = this.rs485Modules.find((m) => m.mcuId === mcuId);
      if (!dstModule) continue;
      const dstANet = this.env.netlist.netOf(dstModule.part.id, 'A');
      const dstBNet = this.env.netlist.netOf(dstModule.part.id, 'B');
      if (srcANet && dstANet && srcBNet && dstBNet) {
        if (srcANet !== dstANet && srcBNet !== dstBNet) continue;
      }
      // shared bus: deliver
      const q = this.rs485Queues.get(mcuId);
      if (q) for (const b of frame) q.push(b);

      this.pushPacket({
        id: this.newPacketId(),
        medium: 'rs485',
        sourcePartId: srcModule?.part.id ?? srcMcuId,
        targetPartId: dstModule.part.id,
        timestampNs: now,
        summary: `RS-485 ${data.length}B CRC=0x${crc.toString(16).toUpperCase()}`,
        payload: Array.from(data).map((b) => b.toString(16).padStart(2, '0')).join(' '),
      });

      this.env.recorder.recordRs485({
        startNs: now,
        endNs: now + frame.length * 1000,
        sourcePartId: srcModule?.part.id ?? srcMcuId,
        targetPartId: dstModule.part.id,
        data: Array.from(frame),
        crc,
      });
    }
    void dePin;
  }

  rs485Available(srcMcuId: string): number {
    return this.rs485Queues.get(srcMcuId)?.length ?? 0;
  }

  rs485Read(srcMcuId: string): number {
    const q = this.rs485Queues.get(srcMcuId);
    if (!q || q.length === 0) return -1;
    return q.shift() as number;
  }

  /* ---- ESP-NOW ---- */

  espNowSend(srcMcuId: string, targetMac: string, data: Uint8Array): boolean {
    const now = this.env.nowNs();
    const normMac = targetMac.trim().toUpperCase();
    const isBroadcast = normMac === 'FF:FF:FF:FF:FF:FF' || normMac === 'BROADCAST' || normMac === '*';
    const targets: string[] = isBroadcast
      ? this.mcuPartIds.filter((id) => id !== srcMcuId)
      : Array.from(this.espMacs.entries())
          .filter(([, mac]) => mac.toUpperCase() === normMac)
          .map(([id]) => id);

    if (targets.length === 0) {
      // Still log single-MCU broadcast packet so user sees TX activity in Bus Sniffer
      if (isBroadcast) {
        this.pushPacket({
          id: this.newPacketId(),
          medium: 'espnow',
          sourcePartId: srcMcuId,
          targetPartId: 'FF:FF:FF:FF:FF:FF',
          timestampNs: now,
          summary: `ESP-NOW BCAST ${data.length}B`,
          payload: Array.from(data).map((b) => b.toString(16).padStart(2, '0')).join(' '),
        });
        this.env.recorder.recordEspNow({
          startNs: now,
          endNs: now + data.length * 100,
          sourcePartId: srcMcuId,
          targetMac: normMac,
          data: Array.from(data),
        });
        return true;
      }
      return false;
    }

    const srcMac = this.espMacs.get(srcMcuId) ?? srcMcuId;
    for (const dstMcuId of targets) {
      const pkt: EspNowPacket = { srcMac, data: new Uint8Array(data) };
      this.espNowQueues.get(dstMcuId)?.push(pkt);

      this.pushPacket({
        id: this.newPacketId(),
        medium: 'espnow',
        sourcePartId: srcMcuId,
        targetPartId: dstMcuId,
        timestampNs: now,
        summary: `ESP-NOW ${isBroadcast ? 'BCAST' : '-> ' + normMac} ${data.length}B`,
        payload: Array.from(data).map((b) => b.toString(16).padStart(2, '0')).join(' '),
      });

      this.env.recorder.recordEspNow({
        startNs: now,
        endNs: now + data.length * 100,
        sourcePartId: srcMcuId,
        targetMac: normMac,
        data: Array.from(data),
      });
    }
    return true;
  }

  espNowRecv(srcMcuId: string): { srcMac: string; data: Uint8Array } | null {
    const q = this.espNowQueues.get(srcMcuId);
    if (!q || q.length === 0) return null;
    const pkt = q.shift() as EspNowPacket;
    return { srcMac: pkt.srcMac, data: pkt.data };
  }

  /* ---- MQTT broker ---- */

  mqttPublish(srcMcuId: string, topic: string, payload: string): void {
    const now = this.env.nowNs();
    const msg: MqttMessage = { topic, payload, srcMcuId };
    this.mqttRetained.set(topic, msg);
    for (const mcuId of this.mcuPartIds) {
      if (mcuId === srcMcuId) continue;
      this.mqttQueues.get(mcuId)?.push(msg);
    }
    this.pushPacket({
      id: this.newPacketId(),
      medium: 'mqtt',
      sourcePartId: srcMcuId,
      timestampNs: now,
      summary: `MQTT ${topic} "${payload}"`,
      payload,
      topic,
    });
    this.env.recorder.recordMqtt({
      startNs: now,
      endNs: now + payload.length * 100,
      sourcePartId: srcMcuId,
      topic,
      payload,
    });
  }

  mqttPoll(srcMcuId: string): { topic: string; payload: string } | null {
    const q = this.mqttQueues.get(srcMcuId);
    if (!q || q.length === 0) return null;
    const msg = q.shift() as MqttMessage;
    return { topic: msg.topic, payload: msg.payload };
  }

  /* ---- Wi-Fi & HTTP (virtual lab LAN) ---- */

  wifiConnect(srcMcuId: string, ssid: string): { connected: boolean; ip: string; rssi: number } {
    const idx = Math.max(0, this.mcuPartIds.indexOf(srcMcuId));
    const ip = `192.168.1.${100 + idx}`;
    const rssi = -46 - (idx * 5);
    this.wifiState.set(srcMcuId, { ssid, ip, rssi, connected: true });
    this.pushPacket({
      id: this.newPacketId(),
      medium: 'wifi',
      sourcePartId: srcMcuId,
      targetPartId: ssid,
      timestampNs: this.env.nowNs(),
      summary: `WiFi JOIN "${ssid}" -> ${ip}`,
      payload: `DHCP ACK ${ip} RSSI=${rssi}dBm`,
      rssiDbm: rssi,
    });
    return { connected: true, ip, rssi };
  }

  wifiScan(srcMcuId: string): Array<{ ssid: string; rssi: number; channel: number }> {
    const nets = [
      { ssid: 'SILICORE-LAB-2.4G', rssi: -42, channel: 6 },
      { ssid: 'IOT-MESH-GATEWAY', rssi: -61, channel: 1 },
      { ssid: 'BENCH-AP-5G', rssi: -74, channel: 11 },
    ];
    this.pushPacket({
      id: this.newPacketId(),
      medium: 'wifi',
      sourcePartId: srcMcuId,
      targetPartId: 'SCAN',
      timestampNs: this.env.nowNs(),
      summary: `WiFi SCAN (${nets.length} APs)`,
      payload: nets.map((n) => `${n.ssid}(${n.rssi}dBm)`).join(', '),
    });
    return nets;
  }

  httpRequest(srcMcuId: string, method: string, url: string, body = ''): { status: number; body: string } {
    const now = this.env.nowNs();
    const m = method.toUpperCase();
    const simSec = Math.floor(now / 1e9);
    const ambient = this.env.ambientTempC();
    let status = 200;
    let respBody = `{"ok":true,"method":"${m}","url":"${url}","uptime_s":${simSec}}`;
    if (url.includes('/api/time')) {
      respBody = `{"epoch":${1764820800 + simSec},"uptime_s":${simSec},"tz":"UTC+3"}`;
    } else if (url.includes('/api/weather')) {
      respBody = `{"temp_c":${ambient.toFixed(1)},"hum_pct":48,"pressure_hpa":1013.2,"city":"Lab"}`;
    } else if (url.includes('/api/echo')) {
      respBody = `{"echo":${JSON.stringify(body || 'empty')},"len":${body.length}}`;
    } else if (url.includes('/api/status')) {
      const ws = this.wifiState.get(srcMcuId);
      respBody = `{"status":"online","ip":"${ws?.ip ?? '192.168.1.100'}","rssi":${ws?.rssi ?? -46},"uptime_s":${simSec}}`;
    } else if (url.includes('/404')) {
      status = 404;
      respBody = `{"error":"not_found"}`;
    }
    this.pushPacket({
      id: this.newPacketId(),
      medium: 'http',
      sourcePartId: srcMcuId,
      targetPartId: url,
      timestampNs: now,
      summary: `HTTP ${m} ${url} -> ${status}`,
      payload: body ? `REQ:${body} | RES:${respBody}` : respBody,
    });
    this.env.recorder.recordHttp({ startNs: now, endNs: now + 100, method: m, url, status });
    return { status, body: respBody };
  }

  httpGet(url: string): { status: number; body: string } {
    return this.httpRequest('http-client', 'GET', url);
  }

  /* ---- Bluetooth Classic (SPP) & BLE GATT ---- */

  setBluetoothModuleBridge(
    provider: () => Array<{ partId: string; name: string; powered: boolean; paired: boolean }>,
    deliver: (hc05PartId: string, text: string) => boolean,
  ): void {
    this.btModuleProvider = provider;
    this.btModuleDeliver = deliver;
  }

  btBegin(srcMcuId: string, deviceName: string, isMaster = false): void {
    this.btNames.set(srcMcuId, deviceName);
    if (!this.btQueues.has(srcMcuId)) this.btQueues.set(srcMcuId, []);
    this.pushPacket({
      id: this.newPacketId(),
      medium: 'bluetooth',
      sourcePartId: srcMcuId,
      targetPartId: isMaster ? 'SPP-MASTER' : 'SPP-ADV',
      timestampNs: this.env.nowNs(),
      summary: `BT SPP ${isMaster ? 'MASTER' : 'READY'} "${deviceName}"`,
      payload: `MAC=${this.macOf(srcMcuId)}`,
    });
  }

  btSetPin(srcMcuId: string, pin: string): void {
    this.btPins.set(srcMcuId, pin);
  }

  btConnect(srcMcuId: string, remoteTarget?: string): boolean {
    const query = (remoteTarget ?? '').trim().toLowerCase();
    // 1. Check powered HC-05 / HM-10 Bluetooth modules in the circuit
    const mods = this.btModuleProvider?.() ?? [];
    for (const m of mods) {
      if (!m.powered) continue;
      const modName = m.name.toLowerCase();
      const modId = m.partId.toLowerCase();
      const aliases = [modName, modId, 'hc-05', 'hc05', 'silicore-hc05'];
      const matches = !query || aliases.some((a) => a === query || a.includes(query) || query.includes(a));
      if (matches) {
        this.btConnectedPeers.set(srcMcuId, m.partId);
        this.pushPacket({
          id: this.newPacketId(),
          medium: 'bluetooth',
          sourcePartId: srcMcuId,
          targetPartId: m.partId,
          timestampNs: this.env.nowNs(),
          summary: `BT SPP CONNECTED "${m.name}"`,
          payload: `PIN=${this.btPins.get(srcMcuId) ?? '1234'}`,
          rssiDbm: -46,
        });
        return true;
      }
    }
    // 2. Check other MCUs that started BluetoothSerial
    for (const [otherId, otherName] of this.btNames) {
      if (otherId === srcMcuId) continue;
      const lower = otherName.toLowerCase();
      if (!query || lower === query || lower.includes(query) || otherId.toLowerCase() === query) {
        this.btConnectedPeers.set(srcMcuId, otherId);
        this.pushPacket({
          id: this.newPacketId(),
          medium: 'bluetooth',
          sourcePartId: srcMcuId,
          targetPartId: otherId,
          timestampNs: this.env.nowNs(),
          summary: `BT SPP CONNECTED "${otherName}"`,
          payload: `MAC=${this.macOf(otherId)}`,
          rssiDbm: -48,
        });
        return true;
      }
    }
    return false;
  }

  btConnected(srcMcuId: string): boolean {
    const peer = this.btConnectedPeers.get(srcMcuId);
    if (!peer) return false;
    const mods = this.btModuleProvider?.() ?? [];
    const mod = mods.find((m) => m.partId === peer);
    if (mod) return mod.powered;
    return this.btNames.has(peer);
  }

  btDisconnect(srcMcuId: string): void {
    this.btConnectedPeers.delete(srcMcuId);
  }

  /** Deliver wireless Bluetooth payload transmitted by an HC-05 module to remote MCUs running BluetoothSerial. */
  btDeliverFromModule(hc05PartId: string, srcMcuId: string, text: string): boolean {
    const now = this.env.nowNs();
    const bytes = Array.from(text).map((ch) => ch.charCodeAt(0) & 0xff);
    let delivered = false;
    const targets: string[] = [];
    for (const otherId of this.mcuPartIds) {
      if (otherId === srcMcuId) continue;
      if (!this.btNames.has(otherId) && !this.btConnectedPeers.has(otherId)) continue;
      let q = this.btQueues.get(otherId);
      if (!q) {
        q = [];
        this.btQueues.set(otherId, q);
      }
      for (const b of bytes) q.push(b);
      delivered = true;
      targets.push(otherId);
    }
    if (delivered) {
      this.pushPacket({
        id: this.newPacketId(),
        medium: 'bluetooth',
        sourcePartId: hc05PartId,
        targetPartId: targets.join(','),
        timestampNs: now,
        summary: `BT SPP TX (${text.trim().length}B)`,
        payload: text.trim(),
        rssiDbm: -48,
      });
    }
    return delivered;
  }

  btSend(srcMcuId: string, text: string): void {
    const now = this.env.nowNs();
    const bytes = Array.from(text).map((ch) => ch.charCodeAt(0) & 0xff);
    // Deliver wirelessly to all other MCUs in the scene (peer SPP bridge)
    let delivered = false;
    for (const otherId of this.mcuPartIds) {
      if (otherId === srcMcuId) continue;
      let q = this.btQueues.get(otherId);
      if (!q) {
        q = [];
        this.btQueues.set(otherId, q);
      }
      for (const b of bytes) q.push(b);
      delivered = true;
    }
    // Also bridge wirelessly into any connected/powered HC-05 UART module
    const peerId = this.btConnectedPeers.get(srcMcuId);
    const mods = this.btModuleProvider?.() ?? [];
    for (const m of mods) {
      if (!m.powered) continue;
      if (peerId && peerId !== m.partId) continue;
      if (this.btModuleDeliver?.(m.partId, text)) {
        delivered = true;
      }
    }
    this.pushPacket({
      id: this.newPacketId(),
      medium: 'bluetooth',
      sourcePartId: srcMcuId,
      targetPartId: peerId ?? (delivered ? 'BT-PEER' : 'BT-HOST'),
      timestampNs: now,
      summary: `BT TX (${text.trim().length}B)`,
      payload: text.trim(),
    });
  }

  btInjectRx(mcuId: string, text: string): void {
    let q = this.btQueues.get(mcuId);
    if (!q) {
      q = [];
      this.btQueues.set(mcuId, q);
    }
    for (let i = 0; i < text.length; i++) q.push(text.charCodeAt(i) & 0xff);
  }

  btAvailable(mcuId: string): number {
    return this.btQueues.get(mcuId)?.length ?? 0;
  }

  btRead(mcuId: string): number {
    const q = this.btQueues.get(mcuId);
    if (!q || q.length === 0) return -1;
    return q.shift() as number;
  }

  bleNotify(srcMcuId: string, name: string, charUuid: string, value: string): void {
    this.bleServices.set(srcMcuId, { name, lastValue: value });
    this.pushPacket({
      id: this.newPacketId(),
      medium: 'ble',
      sourcePartId: srcMcuId,
      targetPartId: charUuid,
      timestampNs: this.env.nowNs(),
      summary: `BLE NOTIFY ${name} [${charUuid.slice(0, 8)}]`,
      payload: value,
      rssiDbm: -54,
    });
  }

  /* ---- accessors ---- */

  allPackets(): VirtualPacketEvent[] {
    return [...this.packets];
  }

  macOf(mcuPartId: string): string {
    return this.espMacs.get(mcuPartId) ?? mcuPartId;
  }

  visuals(): Map<string, ComponentRuntimeVisual> {
    const out = new Map<string, ComponentRuntimeVisual>();
    for (const m of this.loraModules) out.set(m.part.id, { partId: m.part.id, textOverlay: `LoRa ${m.freqHz / 1e6}MHz SF${m.sf}` });
    for (const m of this.canModules) out.set(m.part.id, { partId: m.part.id, textOverlay: 'CAN' });
    for (const m of this.rs485Modules) out.set(m.part.id, { partId: m.part.id, textOverlay: 'RS-485' });
    return out;
  }

  setAttribute(partId: string, key: string, value: string | number | boolean): void {
    const part = this.env.components.find((p) => p.id === partId);
    if (part) part.attrs[key] = value;
  }

  tick(_nowNs: number, _dtNs: number): void {
    // no periodic work yet
  }
}