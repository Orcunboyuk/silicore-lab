import { CATALOG_BY_TYPE } from '../../catalog';
import type { ComponentRuntimeVisual, PlacedComponent, VirtualPacketEvent } from '../../types/simulator';
import {
  type BusEnvironment,
  buildNetlistIndex,
} from '../bus/ProtocolRecorder';
import { I2CBusRouter } from '../bus/I2CBusRouter';
import { SpiBusRouter } from '../bus/SpiBusRouter';
import { UartBusRouter } from '../bus/UartBusRouter';
import { VirtualCommsFabric } from '../bus/VirtualCommsFabric';
import { SensorBank, classifySensor, ds18b20Rom, ds18b20Scratchpad } from './SensorDevices';
import { ActuatorBank } from './ActuatorDevices';
import { NeoPixelStrip, SevenSegmentDisplay } from './DisplayDevices';

/* ============================================================================
 * SILICORE LAB — PeripheralCoordinator
 * ==========================================================================*/

export interface McuBusHooks {
  onSerialTx(text: string, usbOnly?: boolean): void;
  i2cBeginTransmission(addr: number): boolean;
  i2cWriteByte(addr: number, byte: number): boolean;
  i2cEndTransmission(addr: number): boolean;
  i2cRequestFrom(addr: number, len: number): number[];
  i2cScan(record?: boolean): number[];
  spiTransfer(csPin: string, byte: number): number;
  oneWireReset(pin: string): boolean;
  oneWireTransfer(pin: string, txBytes: number[], rxLen: number): number[];
  dhtRead(pin: string, kind: 'DHT11' | 'DHT22'): { tempC: number; humidity: number; ok: boolean };
  ultrasonicTrigger(trigPin: string, echoPin: string): number;
  hx711Read(doutPin: string, sckPin: string, gain: number): number;
  irReceive(pin: string): { code: number; protocol: string } | null;
  neoPixelShow(pin: string, grbBytes: Uint8Array): void;
  toneChange(pin: string, freqHz: number, active: boolean): void;
  servoWrite(pin: string, angleOrUs: number): void;
  tm1637Show?(clkPin: string, dioPin: string, value: number, colon?: boolean): void;
  stepperStep?(pin: string, steps: number): void;
  keypadRead?(): string;
  rfidRead?(): { present: boolean; uid: number[] };
  gpsRead?(): { fix: boolean; lat: number; lng: number; alt: number; speedKmh: number; sats: number };
  ds18b20Read?(pin: string): number;
  sdWrite?(filename: string, content: string, append?: boolean): void;
  sdRead?(filename: string): string | null;
  loraSend?(freqHz: number, sf: number, bwHz: number, payload: Uint8Array): void;
  loraAvailable?(): number;
  loraRead?(): { payload: Uint8Array; rssi: number; snr: number } | null;
  canSend?(id: number, extended: boolean, data: Uint8Array): boolean;
  canAvailable?(): number;
  canRead?(): { id: number; extended: boolean; data: Uint8Array } | null;
  rs485Send?(dePin: string, data: Uint8Array): void;
  rs485Available?(): number;
  rs485Read?(): number;
  espNowSend?(targetMac: string, data: Uint8Array): boolean;
  espNowRecv?(): { srcMac: string; data: Uint8Array } | null;
  mqttPublish?(topic: string, payload: string): void;
  mqttPoll?(): { topic: string; payload: string } | null;
  wifiConnect?(ssid: string): { connected: boolean; ip: string; rssi: number };
  wifiScan?(): Array<{ ssid: string; rssi: number; channel: number }>;
  httpRequest?(method: string, url: string, body?: string): { status: number; body: string };
  btBegin?(deviceName: string, isMaster?: boolean): void;
  btSetPin?(pin: string): void;
  btConnect?(target?: string): boolean;
  btConnected?(): boolean;
  btDisconnect?(): void;
  btSend?(text: string): void;
  btAvailable?(): number;
  btRead?(): number;
  bleNotify?(name: string, charUuid: string, value: string): void;
  onUartTx?(text: string, port?: number): void;
  onSoftUartTx?(txPin: string, text: string): void;
  registerSoftUartRx?(rxPin: string, onRx: (text: string) => void): void;
}

export interface PeripheralCoordinatorOptions {
  components: PlacedComponent[];
  nodes: Map<string, import('../../types/simulator').ElectricalNode>;
  recorder: import('../bus/ProtocolRecorder').ProtocolRecorder;
  nowNs: () => number;
  ambientTempC: () => number;
  ioVoltage: number;
  mcuPartIds: string[];
  runtimes: Map<string, { pushSerialRx(text: string): void }>;
}

export class PeripheralCoordinator {
  readonly env: BusEnvironment;
  private readonly mcuPartIds: string[];
  private readonly runtimes: Map<string, { pushSerialRx(text: string): void }>;

  readonly i2cRouters = new Map<string, I2CBusRouter>();
  readonly spiRouters = new Map<string, SpiBusRouter>();
  readonly uart: UartBusRouter;
  readonly fabric: VirtualCommsFabric;
  readonly sensors: SensorBank;
  readonly actuators: ActuatorBank;
  readonly neopixels = new Map<string, NeoPixelStrip>();
  readonly sevenSegments = new Map<string, SevenSegmentDisplay>();
  readonly sdFiles = new Map<string, string>();

  private lastTickNs = 0;
  private i2cDiscovered = false;
  private spiDiscovered = false;

  constructor(options: PeripheralCoordinatorOptions) {
    this.mcuPartIds = options.mcuPartIds;
    this.runtimes = options.runtimes;

    const netlist = buildNetlistIndex(options.nodes);
    this.env = {
      components: options.components,
      netlist,
      recorder: options.recorder,
      nowNs: options.nowNs,
      ambientTempC: options.ambientTempC,
      ioVoltage: options.ioVoltage,
      pinLevel: (_partId: string, _pinId: string) => 'Z',
    };

    // per-MCU routers — bind each MCU's authentic catalog default I2C & SPI pins
    for (const mcuId of this.mcuPartIds) {
      const mcuPart = options.components.find((p) => p.id === mcuId);
      const mcuSpecs = mcuPart ? CATALOG_BY_TYPE.get(mcuPart.type)?.mcu : undefined;
      this.i2cRouters.set(
        mcuId,
        new I2CBusRouter(this.env, {
          mcuPartId: mcuId,
          sdaPin: mcuSpecs?.defaultI2c.sda,
          sclPin: mcuSpecs?.defaultI2c.scl,
        }),
      );
      this.spiRouters.set(
        mcuId,
        new SpiBusRouter(this.env, {
          mcuPartId: mcuId,
          mosiPin: mcuSpecs?.defaultSpi.mosi,
          misoPin: mcuSpecs?.defaultSpi.miso,
          sckPin: mcuSpecs?.defaultSpi.sck,
          csPin: mcuSpecs?.defaultSpi.cs,
        }),
      );
    }

    this.uart = new UartBusRouter(this.env, { mcuPartIds: this.mcuPartIds });
    this.fabric = new VirtualCommsFabric(this.env, { mcuPartIds: this.mcuPartIds });
    this.uart.setBluetoothModuleTxHandler((hc05PartId, srcMcuId, text) =>
      this.fabric.btDeliverFromModule(hc05PartId, srcMcuId, text),
    );
    this.fabric.setBluetoothModuleBridge(
      () => this.uart.getBluetoothModules(),
      (hc05PartId, text) => this.uart.deliverFromBluetoothModule(hc05PartId, text),
    );
    this.sensors = new SensorBank(this.env);
    this.actuators = new ActuatorBank(this.env);
    this.rebuildDisplays();

    // register runtimes
    for (const mcuId of this.mcuPartIds) {
      const rt = this.runtimes.get(mcuId);
      if (rt) {
        this.uart.registerRuntime(mcuId, rt);
        this.fabric.registerRuntime(mcuId, rt);
      }
    }
  }

  rebuild(): void {
    this.sdFiles.clear();
    this.i2cDiscovered = this.env.netlist.nodes.size > 0;
    this.spiDiscovered = this.env.netlist.nodes.size > 0;
    for (const r of this.i2cRouters.values()) r.rebuild();
    for (const r of this.spiRouters.values()) r.rebuild();
    this.uart.rebuild();
    this.fabric.rebuild();
    this.sensors.rebuild();
    this.actuators.rebuild();
    this.rebuildDisplays();
  }

  updateNodes(nodes: Map<string, import('../../types/simulator').ElectricalNode>): void {
    this.env.netlist = buildNetlistIndex(nodes);
  }

  private rebuildDisplays(): void {
    this.neopixels.clear();
    this.sevenSegments.clear();
    for (const part of this.env.components) {
      const t = part.type.toLowerCase();
      if (t.startsWith('neopixel-')) {
        let count = 1;
        let layout: 'strip' | 'ring' | 'matrix' = 'strip';
        let matrixCols = 8;
        if (t === 'neopixel-strip8') {
          count = 8;
        } else if (t === 'neopixel-ring16') {
          count = 16;
          layout = 'ring';
        } else if (t === 'neopixel-matrix8x8') {
          count = 64;
          layout = 'matrix';
          matrixCols = 8;
        } else if (t === 'neopixel-single') {
          count = 1;
        }
        this.neopixels.set(part.id, new NeoPixelStrip(count, layout, matrixCols));
      }
      if (t === 'tm1637' || t.startsWith('seven-seg')) {
        let digits = 4;
        if (t === 'seven-seg-1') digits = 1;
        if (t.includes('seven-seg-4')) digits = 4;
        if (t === 'tm1637') digits = 4;
        this.sevenSegments.set(part.id, new SevenSegmentDisplay(digits));
      }
    }
  }

  tick(dtNs: number): void {
    // Lazy (re)discovery: routers built before the first electrical solve may
    // have seen an empty netlist. Rebuild I2C and SPI independently once real nodes exist.
    const nodes = this.env.netlist.nodes;
    if (nodes.size > 0) {
      if (!this.i2cDiscovered) {
        for (const r of this.i2cRouters.values()) r.rebuild();
        this.i2cDiscovered = true;
      }
      if (!this.spiDiscovered) {
        for (const r of this.spiRouters.values()) r.rebuild();
        this.spiDiscovered = true;
      }
    }

    const now = this.env.nowNs();
    if (this.lastTickNs === 0) this.lastTickNs = now;
    const dtSec = Math.max(0, dtNs) / 1e9;
    this.sensors.update(now, dtSec);
    this.actuators.update(now, dtSec);
    this.uart.tick(now, dtNs);
    this.fabric.tick(now, dtNs);
    this.lastTickNs = now;
  }

  hooksFor(mcuPartId: string): McuBusHooks {
    const i2c = this.i2cRouters.get(mcuPartId);
    const spi = this.spiRouters.get(mcuPartId);
    const coord = this;
    const mcuId = mcuPartId;

    const hooks: McuBusHooks = {
      onSerialTx(text: string) {
        coord.uart.sendFromMcu(mcuId, text);
      },
      onUartTx(text: string) {
        coord.uart.sendFromMcu(mcuId, text);
      },
      onSoftUartTx(txPin: string, text: string) {
        coord.uart.sendFromMcuPin(mcuId, txPin, text);
      },
      registerSoftUartRx(rxPin: string, onRx: (text: string) => void) {
        coord.uart.registerSoftUartRx(mcuId, rxPin, onRx);
      },
      i2cBeginTransmission(addr: number) {
        i2c?.beginTransmission(addr);
        return true;
      },
      i2cWriteByte(_addr: number, byte: number) {
        return i2c?.writeByte(byte) ?? false;
      },
      i2cEndTransmission(_addr: number) {
        const rc = i2c?.endTransmission() ?? 0;
        return rc === 0;
      },
      i2cRequestFrom(addr: number, len: number) {
        return i2c?.requestFrom(addr, len) ?? [];
      },
      i2cScan(record = false) {
        return i2c?.scan(record) ?? [];
      },
      spiTransfer(csPin: string, byte: number) {
        return spi?.spiTransfer(csPin, byte) ?? 0;
      },
      oneWireReset(pin: string) {
        const mcuNet = coord.env.netlist.netOf(mcuId, pin);
        for (const part of coord.env.components) {
          if (classifySensor(part.type) !== 'ds18b20') continue;
          if (!mcuNet) return true;
          const dqNet =
            coord.env.netlist.netOf(part.id, 'DATA') ?? coord.env.netlist.netOf(part.id, 'DQ');
          if (!dqNet || dqNet === mcuNet) return true;
        }
        return false;
      },
      oneWireTransfer(pin: string, txBytes: number[], rxLen: number) {
        const mcuNet = coord.env.netlist.netOf(mcuId, pin);
        let target: PlacedComponent | undefined;
        for (const part of coord.env.components) {
          if (classifySensor(part.type) !== 'ds18b20') continue;
          const dqNet =
            coord.env.netlist.netOf(part.id, 'DATA') ?? coord.env.netlist.netOf(part.id, 'DQ');
          if (!mcuNet || !dqNet || dqNet === mcuNet) {
            target = part;
            break;
          }
        }
        if (!target || rxLen <= 0) return new Array<number>(Math.max(0, rxLen)).fill(0xff);
        const cmd = txBytes[txBytes.length - 1] ?? 0;
        if (cmd === 0x33) {
          return ds18b20Rom(0x123456).slice(0, rxLen);
        }
        if (cmd === 0xbe) {
          const r = coord.sensors.get(target.id);
          const tempC = r?.temperatureC ?? coord.env.ambientTempC();
          return ds18b20Scratchpad(tempC).slice(0, rxLen);
        }
        return new Array<number>(rxLen).fill(0xff);
      },
      dhtRead(pin: string, kind: 'DHT11' | 'DHT22') {
        const sensorKind = kind === 'DHT11' ? 'dht11' : 'dht22';
        let partId: string | undefined;
        const mcuNet = coord.env.netlist.netOf(mcuId, pin);
        const allowUnwiredFallback = coord.mcuPartIds.length <= 1;
        if (mcuNet) {
          for (const part of coord.env.components) {
            if (classifySensor(part.type) !== sensorKind) continue;
            const dataNet = coord.env.netlist.netOf(part.id, 'DATA');
            if (dataNet && dataNet === mcuNet) {
              partId = part.id;
              break;
            }
          }
        }
        if (!partId && allowUnwiredFallback) {
          for (const part of coord.env.components) {
            if (classifySensor(part.type) === sensorKind) {
              partId = part.id;
              break;
            }
          }
        }
        if (partId) {
          const r = coord.sensors.get(partId);
          if (r) return { tempC: r.temperatureC ?? 0, humidity: r.humidity ?? 0, ok: true };
        }
        if (allowUnwiredFallback) {
          const reading = coord.sensors.all();
          for (const [, r] of reading) {
            if (r.kind === sensorKind) {
              return { tempC: r.temperatureC ?? 0, humidity: r.humidity ?? 0, ok: true };
            }
          }
        }
        void pin;
        return { tempC: 0, humidity: 0, ok: false };
      },
      ultrasonicTrigger(trigPin: string, _echoPin: string) {
        let partId: string | undefined;
        const trigNet = coord.env.netlist.netOf(mcuId, trigPin);
        const allowUnwiredFallback = coord.mcuPartIds.length <= 1;
        if (trigNet) {
          for (const part of coord.env.components) {
            if (classifySensor(part.type) !== 'hcsr04') continue;
            const partTrigNet = coord.env.netlist.netOf(part.id, 'TRIG');
            if (partTrigNet && partTrigNet === trigNet) {
              partId = part.id;
              break;
            }
          }
        }
        if (!partId && allowUnwiredFallback) {
          for (const part of coord.env.components) {
            if (classifySensor(part.type) === 'hcsr04') {
              partId = part.id;
              break;
            }
          }
        }
        if (partId) {
          const r = coord.sensors.get(partId);
          if (r) return r.echoUs ?? 0;
        }
        if (allowUnwiredFallback) {
          for (const [, r] of coord.sensors.all()) {
            if (r.kind === 'hcsr04') return r.echoUs ?? 0;
          }
        }
        return 0;
      },
      hx711Read(_doutPin: string, _sckPin: string, _gain: number) {
        for (const [, r] of coord.sensors.all()) {
          if (r.kind === 'hx711') return r.raw24 ?? 0;
        }
        return 0;
      },
      irReceive(_pin: string) {
        for (const [, r] of coord.sensors.all()) {
          if (r.kind === 'ir-receiver' || r.kind === 'ir-remote') {
            return { code: r.irFrame ?? 0, protocol: 'NEC' };
          }
        }
        return null;
      },
      neoPixelShow(pin: string, grbBytes: Uint8Array) {
        let targetId: string | undefined;
        const mcuNet = coord.env.netlist.netOf(mcuId, pin);
        if (mcuNet) {
          for (const part of coord.env.components) {
            if (!part.type.toLowerCase().startsWith('neopixel-')) continue;
            const partNet = coord.env.netlist.netOf(part.id, 'DIN');
            if (partNet && partNet === mcuNet) {
              targetId = part.id;
              break;
            }
          }
        }
        if (!targetId) {
          const neoParts = coord.env.components.filter((p) => p.type.toLowerCase().startsWith('neopixel-'));
          if (neoParts.length === 1) targetId = neoParts[0].id;
          else if (coord.neopixels.size === 1) targetId = [...coord.neopixels.keys()][0];
        }
        if (targetId) {
          const strip = coord.neopixels.get(targetId);
          if (strip) strip.writeBytes(grbBytes);
        }
      },
      toneChange(pin: string, freqHz: number, active: boolean) {
        const mcuNet = coord.env.netlist.netOf(mcuId, pin);
        const audioParts = coord.env.components.filter((p) => {
          const t = p.type.toLowerCase();
          return t.includes('buzzer') || t.includes('piezo') || t.includes('speaker');
        });
        let matched = false;
        if (mcuNet) {
          for (const part of audioParts) {
            for (const pName of ['SIG', '+', '1', 'IN', 'A']) {
              if (coord.env.netlist.netOf(part.id, pName) === mcuNet) {
                coord.actuators.buzzers.tone(part.id, freqHz, active);
                matched = true;
                break;
              }
            }
          }
        }
        if (!matched) {
          for (const part of audioParts) {
            coord.actuators.buzzers.tone(part.id, freqHz, active);
          }
        }
      },
      servoWrite(pin: string, angleOrUs: number) {
        const servoParts = coord.env.components.filter((p) => {
          const pt = p.type.toLowerCase();
          return pt.includes('servo') || pt.includes('sg90') || pt.includes('mg996');
        });
        const mcuNet = coord.env.netlist.netOf(mcuId, pin);
        let matched = false;
        if (mcuNet) {
          for (const part of servoParts) {
            for (const pName of ['SIG', 'PWM', 'IN', 'CTRL']) {
              if (coord.env.netlist.netOf(part.id, pName) === mcuNet) {
                coord.actuators.servos.write(part.id, angleOrUs);
                matched = true;
                break;
              }
            }
          }
        }
        if (!matched) {
          for (const part of servoParts) {
            coord.actuators.servos.write(part.id, angleOrUs);
          }
        }
      },
      tm1637Show(clkPin: string, _dioPin: string, value: number, _colon = false) {
        let targetId: string | undefined;
        const mcuNet = coord.env.netlist.netOf(mcuId, clkPin);
        if (mcuNet) {
          for (const part of coord.env.components) {
            if (part.type.toLowerCase() !== 'tm1637') continue;
            if (coord.env.netlist.netOf(part.id, 'CLK') === mcuNet) {
              targetId = part.id;
              break;
            }
          }
        }
        if (!targetId) {
          const disp = coord.env.components.find((p) => p.type.toLowerCase() === 'tm1637' || p.type.toLowerCase().startsWith('seven-seg'));
          if (disp) targetId = disp.id;
        }
        if (targetId) {
          coord.sevenSegments.get(targetId)?.setNumber(value);
        }
      },
      stepperStep(pin: string, steps: number) {
        let targetId: string | undefined;
        const mcuNet = coord.env.netlist.netOf(mcuId, pin);
        if (mcuNet) {
          for (const part of coord.env.components) {
            const pt = part.type.toLowerCase();
            if (!(pt.includes('stepper') || pt.includes('28byj') || pt.includes('a4988'))) continue;
            for (const pName of ['STEP', 'IN1', 'IN2', 'DIR']) {
              if (coord.env.netlist.netOf(part.id, pName) === mcuNet) {
                targetId = part.id;
                break;
              }
            }
            if (targetId) break;
          }
        }
        if (!targetId) {
          const st = coord.env.components.find((p) => p.type.toLowerCase().includes('stepper') || p.type.toLowerCase().includes('28byj'));
          if (st) targetId = st.id;
        }
        if (targetId) coord.actuators.steppers.step(targetId, steps);
      },
      keypadRead() {
        for (const part of coord.env.components) {
          if (!part.type.toLowerCase().includes('keypad')) continue;
          const k = typeof part.attrs.pressedKey === 'string' && part.attrs.pressedKey.length > 0
            ? part.attrs.pressedKey
            : typeof part.attrs.key === 'string' && part.attrs.key.length > 0
              ? part.attrs.key
              : '';
          if (k) {
            part.attrs.pressedKey = '';
            part.attrs.key = '';
            return k[0];
          }
        }
        return '';
      },
      rfidRead() {
        for (const part of coord.env.components) {
          const pt = part.type.toLowerCase();
          if (!(pt.includes('mfrc522') || pt.includes('rfid'))) continue;
          const present = Boolean(part.attrs.cardPresent);
          const rawUid = String(part.attrs.uid ?? 'DE AD BE EF').trim();
          const bytes = rawUid
            .split(/[\s,:-]+/)
            .map((h) => parseInt(h, 16))
            .filter((n) => Number.isFinite(n));
          return { present, uid: bytes.length >= 4 ? bytes.slice(0, 7) : [0xde, 0xad, 0xbe, 0xef] };
        }
        return { present: false, uid: [0xde, 0xad, 0xbe, 0xef] };
      },
      gpsRead() {
        for (const part of coord.env.components) {
          const pt = part.type.toLowerCase();
          if (!(pt.includes('gps') || pt.includes('neo6'))) continue;
          const lat = Number(part.attrs.latitude ?? part.attrs.lat ?? 41.0082);
          const lng = Number(part.attrs.longitude ?? part.attrs.lng ?? 28.9784);
          const alt = Number(part.attrs.altitude ?? part.attrs.alt ?? 42);
          const speedKmh = Number(part.attrs.speedKnots ?? 0) * 1.852;
          return { fix: part.attrs.fix !== false, lat, lng, alt, speedKmh, sats: 8 };
        }
        return { fix: false, lat: 0, lng: 0, alt: 0, speedKmh: 0, sats: 0 };
      },
      ds18b20Read(pin: string) {
        const mcuNet = coord.env.netlist.netOf(mcuId, pin);
        for (const part of coord.env.components) {
          if (!part.type.toLowerCase().includes('ds18b20')) continue;
          const dNet =
            coord.env.netlist.netOf(part.id, 'DATA') ?? coord.env.netlist.netOf(part.id, 'DQ');
          if (!mcuNet || !dNet || dNet === mcuNet) {
            const rawT = part.attrs.tempC !== undefined ? part.attrs.tempC : part.attrs.temperature;
            const n = Number(rawT);
            return Number.isFinite(n) ? n : coord.env.ambientTempC();
          }
        }
        return coord.env.ambientTempC();
      },
      sdWrite(filename: string, content: string, append = true) {
        const key = String(filename || '/log.txt').replace(/^\/+/, '');
        const hasSd = coord.env.components.some((p) => p.type.toLowerCase().includes('microsd') || p.type.toLowerCase().includes('sd'));
        if (!hasSd) return;
        const prev = append ? (coord.sdFiles.get(key) ?? '') : '';
        const next = prev + content;
        // Cap log size per virtual file at 32 KB
        coord.sdFiles.set(key, next.length > 32768 ? next.slice(next.length - 32768) : next);
      },
      sdRead(filename: string) {
        const key = String(filename || '/log.txt').replace(/^\/+/, '');
        return coord.sdFiles.get(key) ?? null;
      },
      // Virtual comms
      loraSend(freqHz: number, sf: number, bwHz: number, payload: Uint8Array) {
        coord.fabric.loraSend(mcuId, freqHz, sf, bwHz, payload);
      },
      loraAvailable() {
        return coord.fabric.loraAvailable(mcuId);
      },
      loraRead() {
        return coord.fabric.loraRead(mcuId);
      },
      canSend(id: number, extended: boolean, data: Uint8Array) {
        return coord.fabric.canSend(mcuId, id, extended, data);
      },
      canAvailable() {
        return coord.fabric.canAvailable(mcuId);
      },
      canRead() {
        return coord.fabric.canRead(mcuId);
      },
      rs485Send(dePin: string, data: Uint8Array) {
        coord.fabric.rs485Send(mcuId, dePin, data);
      },
      rs485Available() {
        return coord.fabric.rs485Available(mcuId);
      },
      rs485Read() {
        return coord.fabric.rs485Read(mcuId);
      },
      espNowSend(targetMac: string, data: Uint8Array) {
        return coord.fabric.espNowSend(mcuId, targetMac, data);
      },
      espNowRecv() {
        return coord.fabric.espNowRecv(mcuId);
      },
      mqttPublish(topic: string, payload: string) {
        coord.fabric.mqttPublish(mcuId, topic, payload);
      },
      mqttPoll() {
        return coord.fabric.mqttPoll(mcuId);
      },
      wifiConnect(ssid: string) {
        return coord.fabric.wifiConnect(mcuId, ssid);
      },
      wifiScan() {
        return coord.fabric.wifiScan(mcuId);
      },
      httpRequest(method: string, url: string, body?: string) {
        return coord.fabric.httpRequest(mcuId, method, url, body);
      },
      btBegin(deviceName: string, isMaster = false) {
        coord.fabric.btBegin(mcuId, deviceName, isMaster);
      },
      btSetPin(pin: string) {
        coord.fabric.btSetPin(mcuId, pin);
      },
      btConnect(target?: string) {
        return coord.fabric.btConnect(mcuId, target);
      },
      btConnected() {
        return coord.fabric.btConnected(mcuId);
      },
      btDisconnect() {
        coord.fabric.btDisconnect(mcuId);
      },
      btSend(text: string) {
        coord.fabric.btSend(mcuId, text);
      },
      btAvailable() {
        return coord.fabric.btAvailable(mcuId);
      },
      btRead() {
        return coord.fabric.btRead(mcuId);
      },
      bleNotify(name: string, charUuid: string, value: string) {
        coord.fabric.bleNotify(mcuId, name, charUuid, value);
      },
    };

    return hooks;
  }

  visuals(): Map<string, ComponentRuntimeVisual> {
    const out = new Map<string, ComponentRuntimeVisual>();
    const merge = (m: Map<string, ComponentRuntimeVisual>) => {
      for (const [k, v] of m) out.set(k, v);
    };
    for (const r of this.i2cRouters.values()) merge(r.visuals());
    for (const r of this.spiRouters.values()) merge(r.visuals());
    merge(this.uart.visuals());
    merge(this.fabric.visuals());
    merge(this.sensors.visuals());
    merge(this.actuators.visuals());
    for (const [id, strip] of this.neopixels) out.set(id, strip.visual(id));
    for (const [id, seg] of this.sevenSegments) out.set(id, seg.visual(id));
    return out;
  }

  packets(): VirtualPacketEvent[] {
    return this.fabric.allPackets();
  }

  listSdFiles(): Array<{ name: string; content: string; size: number }> {
    const out: Array<{ name: string; content: string; size: number }> = [];
    for (const [name, content] of this.sdFiles) {
      out.push({ name, content, size: content.length });
    }
    return out;
  }

  // expose i2c router helpers
  i2c(mcuPartId: string): I2CBusRouter | undefined {
    return this.i2cRouters.get(mcuPartId);
  }
  spi(mcuPartId: string): SpiBusRouter | undefined {
    return this.spiRouters.get(mcuPartId);
  }
  dacVoltage(partId: string): number | undefined {
    for (const r of this.i2cRouters.values()) {
      const v = r.analogOutputs().get(partId);
      if (v !== undefined) return v;
    }
    return undefined;
  }
}

export { I2CBusRouter, SpiBusRouter, UartBusRouter, VirtualCommsFabric, SensorBank, ActuatorBank };
export type { BusEnvironment } from '../bus/ProtocolRecorder';