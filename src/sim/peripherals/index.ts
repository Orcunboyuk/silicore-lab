import type { ComponentRuntimeVisual, PlacedComponent, VirtualPacketEvent } from '../../types/simulator';
import {
  type BusEnvironment,
  buildNetlistIndex,
} from '../bus/ProtocolRecorder';
import { I2CBusRouter } from '../bus/I2CBusRouter';
import { SpiBusRouter } from '../bus/SpiBusRouter';
import { UartBusRouter } from '../bus/UartBusRouter';
import { VirtualCommsFabric } from '../bus/VirtualCommsFabric';
import { SensorBank } from './SensorDevices';
import { ActuatorBank } from './ActuatorDevices';

/* ============================================================================
 * SILICORE LAB — PeripheralCoordinator
 * ==========================================================================*/

export interface McuBusHooks {
  onSerialTx(text: string): void;
  i2cBeginTransmission(addr: number): boolean;
  i2cWriteByte(addr: number, byte: number): boolean;
  i2cEndTransmission(addr: number): boolean;
  i2cRequestFrom(addr: number, len: number): number[];
  i2cScan(): number[];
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

  private lastTickNs = 0;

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

    // per-MCU routers
    for (const mcuId of this.mcuPartIds) {
      this.i2cRouters.set(mcuId, new I2CBusRouter(this.env, { mcuPartId: mcuId }));
      this.spiRouters.set(mcuId, new SpiBusRouter(this.env, { mcuPartId: mcuId }));
    }

    this.uart = new UartBusRouter(this.env, { mcuPartIds: this.mcuPartIds });
    this.fabric = new VirtualCommsFabric(this.env, { mcuPartIds: this.mcuPartIds });
    this.sensors = new SensorBank(this.env);
    this.actuators = new ActuatorBank(this.env);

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
    for (const r of this.i2cRouters.values()) r.rebuild();
    for (const r of this.spiRouters.values()) r.rebuild();
    this.uart.rebuild();
    this.fabric.rebuild();
    this.sensors.rebuild();
    this.actuators.rebuild();
  }

  tick(dtNs: number): void {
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
      i2cScan() {
        return i2c?.scan() ?? [];
      },
      spiTransfer(csPin: string, byte: number) {
        return spi?.spiTransfer(csPin, byte) ?? 0;
      },
      oneWireReset(_pin: string) {
        return false;
      },
      oneWireTransfer(_pin: string, _txBytes: number[], rxLen: number) {
        return new Array<number>(rxLen).fill(0);
      },
      dhtRead(pin: string, kind: 'DHT11' | 'DHT22') {
        // find sensor part by pin? Use first dht sensor
        const reading = coord.sensors.all();
        for (const [, r] of reading) {
          if (r.kind === (kind === 'DHT11' ? 'dht11' : 'dht22')) {
            return { tempC: r.temperatureC ?? 0, humidity: r.humidity ?? 0, ok: true };
          }
        }
        void pin;
        return { tempC: 0, humidity: 0, ok: false };
      },
      ultrasonicTrigger(_trigPin: string, _echoPin: string) {
        // return echo us from first hcsr04
        for (const [, r] of coord.sensors.all()) {
          if (r.kind === 'hcsr04') return r.echoUs ?? 0;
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
      neoPixelShow(_pin: string, grbBytes: Uint8Array) {
        // no-op routing; display handled by SPI/I2C
        void grbBytes;
      },
      toneChange(pin: string, freqHz: number, active: boolean) {
        // route to first buzzer
        for (const part of coord.env.components) {
          if (part.type.toLowerCase().includes('buzzer') || part.type.toLowerCase().includes('piezo')) {
            coord.actuators.buzzers.tone(part.id, freqHz, active);
          }
        }
        void pin;
      },
      servoWrite(pin: string, angleOrUs: number) {
        for (const part of coord.env.components) {
          if (part.type.toLowerCase().includes('servo') || part.type.toLowerCase().includes('sg90') || part.type.toLowerCase().includes('mg996')) {
            coord.actuators.servos.write(part.id, angleOrUs);
          }
        }
        void pin;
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
    return out;
  }

  packets(): VirtualPacketEvent[] {
    return this.fabric.allPackets();
  }

  // expose i2c router helpers
  i2c(mcuPartId: string): I2CBusRouter | undefined {
    return this.i2cRouters.get(mcuPartId);
  }
  spi(mcuPartId: string): SpiBusRouter | undefined {
    return this.spiRouters.get(mcuPartId);
  }
}

export { I2CBusRouter, SpiBusRouter, UartBusRouter, VirtualCommsFabric, SensorBank, ActuatorBank };
export type { BusEnvironment } from '../bus/ProtocolRecorder';