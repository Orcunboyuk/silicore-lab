import type { ComponentRuntimeVisual, PlacedComponent } from '../../types/simulator';
import {
  type BusEnvironment,
  PIN_CANDIDATES,
  boolAttr,
  clampInt,
  isPowered,
  numericAttr,
  parseAddress,
  resolvePin,
  stringAttr,
} from './ProtocolRecorder';
import { Hd44780Display, Ssd1306Display } from '../peripherals/DisplayDevices';

/* ============================================================================
 * SILICORE LAB — I2C bus router + slave device models
 *
 * Discovery is physical: a slave answers only when its SDA pin and SCL pin sit
 * on the exact same electrical nets as the MCU's SDA/SCL pins and its VCC net
 * is above 2.0 V.  Every transaction is decoded into a ProtocolRecorder frame.
 * ==========================================================================*/

export interface I2CDeviceContext {
  env: BusEnvironment;
  nowNs: number;
  ambientTempC: number;
}

export interface I2CSlaveModel {
  readonly partId: string;
  readonly address: number;
  readonly kind: string;
  reachable: boolean;
  write(byte: number, ctx: I2CDeviceContext): void;
  read(ctx: I2CDeviceContext): number;
  beginWrite?(ctx: I2CDeviceContext): void;
  beginRead?(ctx: I2CDeviceContext): void;
  endTransaction?(ctx: I2CDeviceContext): void;
  pushText?(line: number, text: string): void;
  visual(): ComponentRuntimeVisual;
}

/* ----------------------------------------------------------------------------
 * Small binary helpers
 * --------------------------------------------------------------------------*/

function u16be(regs: Uint8Array, addr: number, value: number): void {
  const v = value & 0xffff;
  regs[addr & 0xff] = (v >> 8) & 0xff;
  regs[(addr + 1) & 0xff] = v & 0xff;
}

function u16le(regs: Uint8Array, addr: number, value: number): void {
  const v = value & 0xffff;
  regs[addr & 0xff] = v & 0xff;
  regs[(addr + 1) & 0xff] = (v >> 8) & 0xff;
}

function s16le(regs: Uint8Array, addr: number, value: number): void {
  u16le(regs, addr, value & 0xffff);
}

function s16be(regs: Uint8Array, addr: number, value: number): void {
  u16be(regs, addr, value & 0xffff);
}

function bcd(value: number): number {
  return ((Math.floor(value / 10) << 4) | (value % 10)) & 0xff;
}

function fromBcd(value: number): number {
  return ((value >> 4) & 0x0f) * 10 + (value & 0x0f);
}

function crc8Sensirion(data: ArrayLike<number>): number {
  let crc = 0xff;
  for (let i = 0; i < data.length; i += 1) {
    crc ^= data[i] & 0xff;
    for (let bit = 0; bit < 8; bit += 1) {
      crc = (crc & 0x80) !== 0 ? ((crc << 1) ^ 0x31) & 0xff : (crc << 1) & 0xff;
    }
  }
  return crc;
}

/* ----------------------------------------------------------------------------
 * Device base classes
 * --------------------------------------------------------------------------*/

abstract class BaseI2CDevice implements I2CSlaveModel {
  reachable = true;

  constructor(
    public readonly part: PlacedComponent,
    public readonly address: number,
    protected readonly env: BusEnvironment,
  ) {}

  get partId(): string {
    return this.part.id;
  }

  abstract get kind(): string;
  abstract write(byte: number, ctx: I2CDeviceContext): void;
  abstract read(ctx: I2CDeviceContext): number;

  visual(): ComponentRuntimeVisual {
    return { partId: this.part.id };
  }

  protected attrs(): Record<string, string | number | boolean> {
    return this.part.attrs;
  }
}

/** Standard "first write byte = register pointer" device. */
abstract class RegDevice extends BaseI2CDevice {
  protected readonly regs = new Uint8Array(256);
  protected ptr = 0;
  protected firstByte = true;

  beginWrite(): void {
    this.firstByte = true;
  }

  write(byte: number, ctx: I2CDeviceContext): void {
    if (this.firstByte) {
      this.ptr = byte & 0xff;
      this.firstByte = false;
      return;
    }
    this.writeReg(this.ptr, byte & 0xff, ctx);
    this.ptr = (this.ptr + 1) & 0xff;
  }

  read(ctx: I2CDeviceContext): number {
    const value = this.readReg(this.ptr, ctx);
    this.ptr = (this.ptr + 1) & 0xff;
    return value & 0xff;
  }

  protected writeReg(addr: number, value: number, _ctx: I2CDeviceContext): void {
    this.regs[addr & 0xff] = value & 0xff;
  }

  protected readReg(addr: number, _ctx: I2CDeviceContext): number {
    return this.regs[addr & 0xff];
  }
}

/* ----------------------------------------------------------------------------
 * SSD1306 OLED
 * --------------------------------------------------------------------------*/

class Ssd1306Model extends BaseI2CDevice {
  private readonly display = new Ssd1306Display(128, 64);
  private control = 0x40;
  private first = true;

  get kind(): string {
    return 'oled-ssd1306';
  }

  beginWrite(): void {
    this.first = true;
  }

  write(byte: number): void {
    if (this.first) {
      this.control = byte & 0xff;
      this.first = false;
      return;
    }
    if ((this.control & 0x40) !== 0) this.display.data(byte);
    else this.display.command(byte);
  }

  read(): number {
    return 0x00;
  }

  pushText(line: number, text: string): void {
    this.display.pushText(line, text);
  }

  syncGFX(buffer: Uint8Array): void {
    this.display.syncFromGFXBuffer(buffer);
  }

  visual(): ComponentRuntimeVisual {
    return this.display.visual(this.part.id);
  }
}

/* ----------------------------------------------------------------------------
 * HD44780 LCD via PCF8574
 * --------------------------------------------------------------------------*/

class Hd44780Model extends BaseI2CDevice {
  private readonly display: Hd44780Display;

  constructor(part: PlacedComponent, address: number, env: BusEnvironment) {
    super(part, address, env);
    const type = part.type.toLowerCase();
    const fourLine = type.includes('2004') || type.includes('20x4') || type.includes('4x20');
    const rows = fourLine ? 4 : 2;
    const cols = fourLine ? 20 : 16;
    this.display = new Hd44780Display(rows, cols);
  }

  get kind(): string {
    return 'lcd-hd44780';
  }

  write(byte: number): void {
    this.display.writePcf8574(byte);
  }

  read(): number {
    return 0x00;
  }

  pushText(line: number, text: string): void {
    this.display.pushText(line, text);
  }

  visual(): ComponentRuntimeVisual {
    return this.display.visual(this.part.id);
  }
}

/* ----------------------------------------------------------------------------
 * BME280 environmental sensor
 * --------------------------------------------------------------------------*/

const BME_DIG_T1 = 28000;
const BME_DIG_T2 = 26500;
const BME_DIG_T3 = 50;

function bmeTempFromAdc(adc: number): number {
  const var1 = ((((adc >> 3) - (BME_DIG_T1 << 1)) * BME_DIG_T2) >> 11);
  const var2 = (((((adc >> 4) - BME_DIG_T1) * ((adc >> 4) - BME_DIG_T1)) >> 12) * BME_DIG_T3) >> 14;
  const tFine = var1 + var2;
  return ((tFine * 5 + 128) >> 8) / 100;
}

function bmeAdcForTemp(targetC: number): number {
  let lo = 0;
  let hi = 1048575;
  for (let i = 0; i < 32; i += 1) {
    const mid = (lo + hi) >> 1;
    if (bmeTempFromAdc(mid) < targetC) lo = mid + 1;
    else hi = mid;
  }
  return Math.max(0, Math.min(1048575, hi));
}

class Bme280Model extends RegDevice {
  private readonly chipId: number;

  constructor(part: PlacedComponent, address: number, env: BusEnvironment) {
    super(part, address, env);
    this.chipId = part.type.toLowerCase().includes('bmp280') ? 0x58 : 0x60;
    this.regs[0xd0] = this.chipId; // chip id (0x60 BME280, 0x58 BMP280)
    this.regs[0xe0] = 0x00; // reset
    this.regs[0xf2] = 0x01; // ctrl_hum
    this.regs[0xf4] = 0x27; // ctrl_meas
    this.regs[0xf5] = 0xa0; // config
    this.regs[0xf3] = 0x00; // status
    this.writeCalibration();
  }

  get kind(): string {
    return 'bme280';
  }

  private writeCalibration(): void {
    // Bosch BME280 datasheet Table 16: calibration registers are LITTLE-ENDIAN
    u16le(this.regs, 0x88, BME_DIG_T1 & 0xffff);
    s16le(this.regs, 0x8a, BME_DIG_T2);
    s16le(this.regs, 0x8c, BME_DIG_T3);
    u16le(this.regs, 0x8e, 37000);
    s16le(this.regs, 0x90, -10500);
    s16le(this.regs, 0x92, 3024);
    s16le(this.regs, 0x94, 7000);
    s16le(this.regs, 0x96, -150);
    s16le(this.regs, 0x98, -7);
    s16le(this.regs, 0x9a, 9900);
    s16le(this.regs, 0x9c, -10230);
    s16le(this.regs, 0x9e, 4285);
    this.regs[0xa1] = 75; // dig_H1 @ 0xA1
    s16le(this.regs, 0xe1, 360); // dig_H2 @ 0xE1..0xE2 (LE)
    this.regs[0xe3] = 0x00; // dig_H3 @ 0xE3
    this.regs[0xe4] = 0x13; // dig_H4 MSB
    this.regs[0xe5] = 0x24; // dig_H4/H5 shared
    this.regs[0xe6] = 0x03; // dig_H5 MSB
    this.regs[0xe7] = 0x1e; // dig_H6 @ 0xE7
  }

  private readTempAttr(ctx: I2CDeviceContext): number {
    const attrs = this.attrs();
    return attrs.tempC !== undefined
      ? numericAttr(attrs, 'tempC', ctx.ambientTempC)
      : numericAttr(attrs, 'temperature', ctx.ambientTempC);
  }

  private ensureData(ctx: I2CDeviceContext): void {
    const attrs = this.attrs();
    const tempC = this.readTempAttr(ctx);
    const pressureHpa = numericAttr(attrs, 'pressure', numericAttr(attrs, 'pressureHpa', 1013.25));
    const humidity = numericAttr(attrs, 'humidity', 45);

    const adcT = bmeAdcForTemp(tempC);
    const adcP = clampInt(((pressureHpa - 300) / 800) * 1048575, 0, 1048575);
    const adcH = clampInt((humidity / 100) * 65535, 0, 65535);

    // pressure 20-bit @ 0xF7..0xF9
    this.regs[0xf7] = (adcP >> 12) & 0xff;
    this.regs[0xf8] = (adcP >> 4) & 0xff;
    this.regs[0xf9] = (adcP & 0x0f) << 4;
    // temperature 20-bit @ 0xFA..0xFC
    this.regs[0xfa] = (adcT >> 12) & 0xff;
    this.regs[0xfb] = (adcT >> 4) & 0xff;
    this.regs[0xfc] = (adcT & 0x0f) << 4;
    // humidity 16-bit @ 0xFD..0xFE
    this.regs[0xfd] = (adcH >> 8) & 0xff;
    this.regs[0xfe] = adcH & 0xff;
  }

  protected readReg(addr: number, ctx: I2CDeviceContext): number {
    if (addr >= 0xf7 && addr <= 0xfe) this.ensureData(ctx);
    if (addr === 0xd0) return this.chipId;
    return this.regs[addr & 0xff];
  }

  visual(): ComponentRuntimeVisual {
    const attrs = this.attrs();
    const t = attrs.tempC !== undefined
      ? numericAttr(attrs, 'tempC', this.env.ambientTempC())
      : numericAttr(attrs, 'temperature', this.env.ambientTempC());
    return {
      partId: this.part.id,
      tempC: t,
      textOverlay: `${t.toFixed(1)}°C ${numericAttr(attrs, 'pressure', 1013).toFixed(0)}hPa`,
    };
  }
}

/* ----------------------------------------------------------------------------
 * MPU6050 IMU
 * --------------------------------------------------------------------------*/

class Mpu6050Model extends RegDevice {
  constructor(part: PlacedComponent, address: number, env: BusEnvironment) {
    super(part, address, env);
    this.regs[0x75] = 0x68; // WHO_AM_I
    this.regs[0x6b] = 0x00; // PWR_MGMT_1
    this.regs[0x1c] = 0x00; // ACCEL_CONFIG (+-2g)
    this.regs[0x1b] = 0x00; // GYRO_CONFIG (+-250 dps)
    this.regs[0x19] = 0x07; // SMPLRT_DIV
    this.regs[0x1a] = 0x00; // CONFIG
  }

  get kind(): string {
    return 'mpu6050';
  }

  private ensureData(ctx: I2CDeviceContext): void {
    const attrs = this.attrs();
    const ax = numericAttr(attrs, 'ax', 0);
    const ay = numericAttr(attrs, 'ay', 0);
    const az = numericAttr(attrs, 'az', 1);
    const gx = numericAttr(attrs, 'gx', 0);
    const gy = numericAttr(attrs, 'gy', 0);
    const gz = numericAttr(attrs, 'gz', 0);
    const tempC =
      attrs.tempC !== undefined
        ? numericAttr(attrs, 'tempC', ctx.ambientTempC)
        : numericAttr(attrs, 'temperature', ctx.ambientTempC);

    // TDK MPU-6050 datasheet: AFS_SEL [4:3] -> 16384/8192/4096/2048 LSB/g; FS_SEL [4:3] -> 131/65.5/32.8/16.4 LSB/(°/s)
    const afsSel = (this.regs[0x1c] >> 3) & 0x03;
    const fsSel = (this.regs[0x1b] >> 3) & 0x03;
    const accelLsbPerG = [16384, 8192, 4096, 2048][afsSel] ?? 16384;
    const gyroLsbPerDps = [131, 65.5, 32.8, 16.4][fsSel] ?? 131;

    const accelRaw = (g: number) => clampInt(Math.round(g * accelLsbPerG), -32768, 32767);
    const gyroRaw = (dps: number) => clampInt(Math.round(dps * gyroLsbPerDps), -32768, 32767);
    const tempRaw = clampInt(Math.round((tempC - 36.53) * 340), -32768, 32767);

    s16be(this.regs, 0x3b, accelRaw(ax));
    s16be(this.regs, 0x3d, accelRaw(ay));
    s16be(this.regs, 0x3f, accelRaw(az));
    s16be(this.regs, 0x41, tempRaw);
    s16be(this.regs, 0x43, gyroRaw(gx));
    s16be(this.regs, 0x45, gyroRaw(gy));
    s16be(this.regs, 0x47, gyroRaw(gz));
  }

  protected readReg(addr: number, ctx: I2CDeviceContext): number {
    if (addr >= 0x3b && addr <= 0x48) this.ensureData(ctx);
    if (addr === 0x75) return 0x68;
    return this.regs[addr & 0xff];
  }

  visual(): ComponentRuntimeVisual {
    return {
      partId: this.part.id,
      textOverlay: `a=(${numericAttr(this.attrs(), 'ax', 0).toFixed(1)}, ${numericAttr(this.attrs(), 'ay', 0).toFixed(1)}, ${numericAttr(this.attrs(), 'az', 1).toFixed(1)})g`,
    };
  }
}

/* ----------------------------------------------------------------------------
 * DS3231 real-time clock (live BCD registers)
 * --------------------------------------------------------------------------*/

class Ds3231Model extends RegDevice {
  /** Fixed simulation epoch: 2026-01-01 12:00:00 UTC. */
  private readonly baseEpochMs = Date.UTC(2026, 0, 1, 12, 0, 0);
  private offsetSec = 0;
  private writeBuf = new Map<number, number>();

  constructor(part: PlacedComponent, address: number, env: BusEnvironment) {
    super(part, address, env);
    this.regs[0x0e] = 0x1c; // control
    this.regs[0x0f] = 0x00; // status (OSF clear)
  }

  get kind(): string {
    return 'ds3231';
  }

  private nowParts(ctx: I2CDeviceContext): {
    year: number;
    month: number;
    date: number;
    hours: number;
    minutes: number;
    seconds: number;
    day: number;
  } {
    const nowSec = ctx.nowNs / 1e9 + this.offsetSec;
    const d = new Date(this.baseEpochMs + nowSec * 1000);
    return {
      year: d.getUTCFullYear(),
      month: d.getUTCMonth() + 1,
      date: d.getUTCDate(),
      hours: d.getUTCHours(),
      minutes: d.getUTCMinutes(),
      seconds: d.getUTCSeconds(),
      day: d.getUTCDay() === 0 ? 7 : d.getUTCDay(),
    };
  }

  protected writeReg(addr: number, value: number, _ctx: I2CDeviceContext): void {
    this.regs[addr & 0xff] = value & 0xff;
    if (addr >= 0x00 && addr <= 0x06) {
      this.writeBuf.set(addr, value & 0xff);
    }
  }

  endTransaction(ctx: I2CDeviceContext): void {
    if (this.writeBuf.size > 0) {
      this.applyWrittenTime(ctx);
    }
  }

  private applyWrittenTime(ctx: I2CDeviceContext): void {
    const current = this.nowParts(ctx);
    const get = (reg: number, fallback: number) =>
      this.writeBuf.has(reg) ? fromBcd(this.writeBuf.get(reg) as number) : fallback;
    const seconds = get(0x00, current.seconds);
    const minutes = get(0x01, current.minutes);
    const hours = get(0x02, current.hours);
    const date = get(0x04, current.date);
    const month = get(0x05, current.month) & 0x1f;
    const year = 2000 + get(0x06, current.year % 100);
    const desired = Date.UTC(year, month - 1, date, hours, minutes, seconds);
    const base = this.baseEpochMs + (ctx.nowNs / 1e9) * 1000;
    this.offsetSec = (desired - base) / 1000;
    this.writeBuf.clear();
  }

  private ensureTime(ctx: I2CDeviceContext): void {
    const t = this.nowParts(ctx);
    this.regs[0x00] = bcd(t.seconds);
    this.regs[0x01] = bcd(t.minutes);
    this.regs[0x02] = bcd(t.hours);
    this.regs[0x03] = bcd(t.day);
    this.regs[0x04] = bcd(t.date);
    this.regs[0x05] = bcd(t.month);
    this.regs[0x06] = bcd(t.year % 100);

    const attrs = this.attrs();
    const tempC =
      attrs.tempC !== undefined
        ? numericAttr(attrs, 'tempC', ctx.ambientTempC)
        : numericAttr(attrs, 'temperature', ctx.ambientTempC);
    const raw = clampInt(tempC * 4, -512, 511) & 0x3ff;
    this.regs[0x11] = (raw >> 2) & 0xff;
    this.regs[0x12] = (raw & 0x03) << 6;
  }

  protected readReg(addr: number, ctx: I2CDeviceContext): number {
    if (addr <= 0x12) this.ensureTime(ctx);
    return this.regs[addr & 0xff];
  }

  visual(): ComponentRuntimeVisual {
    const now = this.nowParts({ env: this.env, nowNs: this.env.nowNs(), ambientTempC: this.env.ambientTempC() });
    const pad = (n: number) => String(n).padStart(2, '0');
    return {
      partId: this.part.id,
      textOverlay: `${now.year}-${pad(now.month)}-${pad(now.date)} ${pad(now.hours)}:${pad(now.minutes)}:${pad(now.seconds)}`,
    };
  }
}

/* ----------------------------------------------------------------------------
 * VL53L0X time-of-flight
 * --------------------------------------------------------------------------*/

class Vl53L0xModel extends RegDevice {
  constructor(part: PlacedComponent, address: number, env: BusEnvironment) {
    super(part, address, env);
    this.regs[0xc0] = 0xee;
    this.regs[0xc1] = 0xaa;
    this.regs[0xc2] = 0x10;
    this.regs[0x14] = 0x00; // range status
  }

  get kind(): string {
    return 'vl53l0x';
  }

  protected readReg(addr: number, ctx: I2CDeviceContext): number {
    if (addr === 0x1e || addr === 0x1f || addr === 0x14) {
      const mm = clampInt(numericAttr(this.attrs(), 'distanceMm', 250), 0, 2000);
      this.regs[0x1e] = (mm >> 8) & 0xff;
      this.regs[0x1f] = mm & 0xff;
      this.regs[0x14] = mm > 0 ? 0x00 : 0x04;
    }
    return this.regs[addr & 0xff];
  }

  visual(): ComponentRuntimeVisual {
    const mm = numericAttr(this.attrs(), 'distanceMm', 250);
    return { partId: this.part.id, textOverlay: `${mm.toFixed(0)} mm` };
  }
}

/* ----------------------------------------------------------------------------
 * HMC5883L magnetometer
 * --------------------------------------------------------------------------*/

class Hmc5883lModel extends RegDevice {
  constructor(part: PlacedComponent, address: number, env: BusEnvironment) {
    super(part, address, env);
    this.regs[0x09] = 0x01; // status: data ready
    this.regs[0x0a] = 0x48; // 'H'
    this.regs[0x0b] = 0x34; // '4'
    this.regs[0x0c] = 0x33; // '3'
    this.regs[0x00] = 0x10; // config A
    this.regs[0x01] = 0x20; // config B
    this.regs[0x02] = 0x00; // mode
  }

  get kind(): string {
    return 'hmc5883l';
  }

  private ensureData(): void {
    const attrs = this.attrs();
    const heading = (numericAttr(attrs, 'heading', 0) * Math.PI) / 180;
    const magnitude = numericAttr(attrs, 'magnitude', 300);
    const x = clampInt(Math.cos(heading) * magnitude, -32768, 32767);
    const y = clampInt(Math.sin(heading) * magnitude, -32768, 32767);
    const z = clampInt(numericAttr(attrs, 'mz', 0), -32768, 32767);
    // Honeywell HMC5883L datasheet Table 2: Output data registers are 0x03..0x08 (X, Z, Y big-endian)
    s16be(this.regs, 0x03, x);
    s16be(this.regs, 0x05, z);
    s16be(this.regs, 0x07, y);
  }

  protected readReg(addr: number): number {
    if (addr >= 0x03 && addr <= 0x08) this.ensureData();
    return this.regs[addr & 0xff];
  }

  visual(): ComponentRuntimeVisual {
    return {
      partId: this.part.id,
      textOverlay: `HDG ${numericAttr(this.attrs(), 'heading', 0).toFixed(0)}°`,
    };
  }
}

/* ----------------------------------------------------------------------------
 * BH1750 lux sensor
 * --------------------------------------------------------------------------*/

class Bh1750Model extends BaseI2CDevice {
  private mode = 0x10;
  private readIndex = 0;

  get kind(): string {
    return 'bh1750';
  }

  write(byte: number): void {
    this.mode = byte & 0xff;
    this.readIndex = 0;
  }

  beginRead(): void {
    this.readIndex = 0;
  }

  read(): number {
    const lux = numericAttr(this.attrs(), 'lux', 300);
    const raw = clampInt(lux * 1.2, 0, 65535);
    const value = this.readIndex === 0 ? (raw >> 8) & 0xff : raw & 0xff;
    this.readIndex = (this.readIndex + 1) & 1;
    return value;
  }

  visual(): ComponentRuntimeVisual {
    return {
      partId: this.part.id,
      textOverlay: `${numericAttr(this.attrs(), 'lux', 300).toFixed(0)} lx`,
    };
  }
}

/* ----------------------------------------------------------------------------
 * APDS9960 colour / proximity / gesture
 * --------------------------------------------------------------------------*/

class Apds9960Model extends RegDevice {
  constructor(part: PlacedComponent, address: number, env: BusEnvironment) {
    super(part, address, env);
    this.regs[0x92] = 0xab; // ID
    this.regs[0x80] = 0x01; // ENABLE
    this.regs[0x93] = 0x01; // STATUS: valid
    this.regs[0xae] = 0x01; // GFLVL
    this.regs[0xaf] = 0x01; // GSTATUS
  }

  get kind(): string {
    return 'apds9960';
  }

  private gestureCode(): number {
    const g = stringAttr(this.attrs(), 'gesture', 'none').toLowerCase();
    if (g === 'up') return 1;
    if (g === 'down') return 2;
    if (g === 'left') return 3;
    if (g === 'right') return 4;
    return 0;
  }

  private ensureData(): void {
    const attrs = this.attrs();
    let r = numericAttr(attrs, 'r', 128);
    let g = numericAttr(attrs, 'g', 128);
    let b = numericAttr(attrs, 'b', 128);
    if (typeof attrs.color === 'string') {
      const parsed = /^#?([0-9a-f]{6})$/i.exec(attrs.color.trim());
      if (parsed) {
        const n = parseInt(parsed[1], 16);
        r = (n >> 16) & 0xff;
        g = (n >> 8) & 0xff;
        b = n & 0xff;
      }
    }
    const clear = clampInt(numericAttr(attrs, 'clear', r + g + b), 0, 65535);
    u16le(this.regs, 0x94, clear);
    u16le(this.regs, 0x96, clampInt(r * 256, 0, 65535));
    u16le(this.regs, 0x98, clampInt(g * 256, 0, 65535));
    u16le(this.regs, 0x9a, clampInt(b * 256, 0, 65535));
    this.regs[0x9c] = clampInt(numericAttr(attrs, 'proximity', 120), 0, 255);
    this.regs[0x93] = 0x01;
  }

  protected readReg(addr: number): number {
    if ((addr >= 0x94 && addr <= 0x9c) || addr === 0x93) this.ensureData();
    if (addr >= 0xfc && addr <= 0xff) {
      const code = this.gestureCode();
      return addr === 0xfc ? code : 0;
    }
    return this.regs[addr & 0xff];
  }

  visual(): ComponentRuntimeVisual {
    return {
      partId: this.part.id,
      textOverlay: `G:${stringAttr(this.attrs(), 'gesture', 'none')}`,
    };
  }
}

/* ----------------------------------------------------------------------------
 * INA219 power monitor
 * --------------------------------------------------------------------------*/

class Ina219Model extends BaseI2CDevice {
  private readonly words = new Uint16Array(8);
  private ptr = 0;
  private bytePhase = 0;
  private writeStep = 0;
  private pendingHi = 0;

  constructor(part: PlacedComponent, address: number, env: BusEnvironment) {
    super(part, address, env);
    this.words[0x00] = 0x399f; // config
    this.words[0x05] = 4096; // calibration
  }

  get kind(): string {
    return 'ina219';
  }

  private getCurrentMa(): number {
    const attrs = this.attrs();
    if (attrs.currentA !== undefined) {
      const a = Number(attrs.currentA);
      if (Number.isFinite(a)) return a * 1000;
    }
    return numericAttr(attrs, 'currentMa', 100);
  }

  private ensureData(): void {
    const attrs = this.attrs();
    const shuntOhm = numericAttr(attrs, 'shuntOhm', 0.1);
    const vinPNet = this.env.netlist.netOf(this.part.id, 'VIN+');
    const vinMNet = this.env.netlist.netOf(this.part.id, 'VIN-');
    const shuntWired =
      vinPNet !== undefined &&
      vinMNet !== undefined &&
      this.env.netlist.pinsOnNet(vinPNet).length > 1 &&
      this.env.netlist.pinsOnNet(vinMNet).length > 1;

    let busV = numericAttr(attrs, 'busVoltage', 5);
    let currentMa = this.getCurrentMa();
    if (shuntWired) {
      const vPlus = this.env.netlist.voltageOf(this.part.id, 'VIN+');
      const vMinus = this.env.netlist.voltageOf(this.part.id, 'VIN-');
      const vGnd = this.env.netlist.voltageOf(this.part.id, 'GND');
      busV = Math.max(0, vMinus - vGnd);
      currentMa = ((vPlus - vMinus) / Math.max(0.01, shuntOhm)) * 1000;
    }

    // TI INA219 datasheet: Bus Voltage Register (0x02) holds 13-bit voltage in bits [15:3] (4mV LSB) + CNVR bit1
    const busCounts = clampInt(Math.round(busV / 0.004), 0, 0x1fff);
    const busReg = ((busCounts << 3) | 0x0002) & 0xffff;
    const shuntMv = (currentMa / 1000) * shuntOhm * 1000;
    const shuntRaw = clampInt(Math.round(shuntMv / 0.01), -32768, 32767) & 0xffff;
    const powerRaw = clampInt(Math.round((busV * Math.abs(currentMa)) / 20), 0, 65535);
    const currentRaw = clampInt(Math.round(currentMa), -32768, 32767) & 0xffff;

    this.words[0x01] = shuntRaw;
    this.words[0x02] = busReg;
    this.words[0x03] = powerRaw;
    this.words[0x04] = currentRaw;
  }

  beginWrite(): void {
    this.writeStep = 0;
  }

  write(byte: number): void {
    const b = byte & 0xff;
    if (this.writeStep === 0) {
      this.ptr = b & 0x07;
      this.bytePhase = 0;
      this.writeStep = 1;
    } else if (this.writeStep === 1) {
      this.pendingHi = b;
      this.writeStep = 2;
    } else {
      this.words[this.ptr] = ((this.pendingHi << 8) | b) & 0xffff;
      this.writeStep = 1;
    }
  }

  beginRead(): void {
    this.bytePhase = 0;
    this.ensureData();
  }

  read(): number {
    const w = this.words[this.ptr] ?? 0;
    const out = this.bytePhase === 0 ? (w >> 8) & 0xff : w & 0xff;
    this.bytePhase = (this.bytePhase + 1) & 1;
    return out;
  }

  visual(): ComponentRuntimeVisual {
    const v = numericAttr(this.attrs(), 'busVoltage', 5);
    const i = this.getCurrentMa();
    return { partId: this.part.id, textOverlay: `${v.toFixed(2)}V ${i.toFixed(0)}mA ${(v * i).toFixed(0)}mW` };
  }
}

/* ----------------------------------------------------------------------------
 * PCA9685 16-channel PWM driver
 * --------------------------------------------------------------------------*/

class Pca9685Model extends RegDevice {
  constructor(part: PlacedComponent, address: number, env: BusEnvironment) {
    super(part, address, env);
    this.regs[0x00] = 0x00; // MODE1
    this.regs[0x01] = 0x04; // MODE2
    this.regs[0xfe] = 121; // ~50 Hz prescale
    for (let ch = 0; ch < 16; ch += 1) {
      this.regs[0x06 + ch * 4 + 3] = 0x10; // OFF_H default mid
    }
  }

  get kind(): string {
    return 'pca9685';
  }

  get prescale(): number {
    return this.regs[0xfe] || 121;
  }

  /** Pulse width in microseconds for a channel at the configured frequency. */
  pulseUs(channel: number): number {
    const base = 0x06 + (channel & 0x0f) * 4;
    const on = (this.regs[base] | (this.regs[base + 1] << 8)) & 0x0fff;
    const off = (this.regs[base + 2] | (this.regs[base + 3] << 8)) & 0x0fff;
    const freq = 25_000_000 / (4096 * (this.prescale + 1));
    const periodUs = 1e6 / freq;
    let ticks = off - on;
    if (ticks <= 0) ticks += 4096;
    return (ticks / 4096) * periodUs;
  }

  visual(): ComponentRuntimeVisual {
    return {
      partId: this.part.id,
      leds: Array.from({ length: 16 }, (_, ch) => {
        const us = this.pulseUs(ch);
        return { color: '#4ea1ff', brightness: Math.min(1, us / 2000) };
      }),
    };
  }
}

/* ----------------------------------------------------------------------------
 * ADS1115 16-bit ADC
 * --------------------------------------------------------------------------*/

class Ads1115Model extends RegDevice {
  constructor(part: PlacedComponent, address: number, env: BusEnvironment) {
    super(part, address, env);
    u16be(this.regs, 0x01, 0x8583); // config: AIN0, +-4.096V, single-shot
  }

  get kind(): string {
    return 'ads1115';
  }

  private ensureConversion(): void {
    const attrs = this.attrs();
    const config = (this.regs[0x01] << 8) | this.regs[0x02];
    const mux = (config >> 12) & 0x07;
    const gain = (config >> 9) & 0x07;
    const fsr = [6.144, 4.096, 2.048, 1.024, 0.512, 0.256, 0.256, 0.256][gain];
    const channel = mux <= 3 ? mux : mux - 4;
    const chPin = `A${channel}`;
    const chNet = this.env.netlist.netOf(this.part.id, chPin);
    const chWired = chNet !== undefined && this.env.netlist.pinsOnNet(chNet).length > 1;
    const voltage = chWired
      ? this.env.netlist.voltageOf(this.part.id, chPin) - this.env.netlist.voltageOf(this.part.id, 'GND')
      : numericAttr(attrs, `a${channel}`, [1.0, 0.5, 2.0, 3.0][channel] ?? 0);
    const raw = clampInt((voltage / fsr) * 32767, -32768, 32767);
    u16be(this.regs, 0x00, raw & 0xffff);
  }

  protected readReg(addr: number): number {
    if (addr === 0x00 || addr === 0x01) this.ensureConversion();
    return this.regs[addr & 0xff];
  }

  visual(): ComponentRuntimeVisual {
    return {
      partId: this.part.id,
      textOverlay: `A0=${numericAttr(this.attrs(), 'a0', 1).toFixed(2)}V`,
    };
  }
}

/* ----------------------------------------------------------------------------
 * AT24C256 32 KB I2C EEPROM
 * --------------------------------------------------------------------------*/

class At24c256Model extends BaseI2CDevice {
  readonly memory = new Uint8Array(0x8000);
  private addrHi = -1;
  private addrLo = -1;
  private addrPtr = 0;

  get kind(): string {
    return 'at24c256';
  }

  beginWrite(): void {
    this.addrHi = -1;
    this.addrLo = -1;
  }

  write(byte: number): void {
    const b = byte & 0xff;
    if (this.addrHi < 0) {
      this.addrHi = b;
      return;
    }
    if (this.addrLo < 0) {
      this.addrLo = b;
      this.addrPtr = ((this.addrHi << 8) | this.addrLo) & 0x7fff;
      return;
    }
    this.memory[this.addrPtr] = b;
    // page write wraps inside a 64-byte page
    this.addrPtr = (this.addrPtr & ~0x3f) | ((this.addrPtr + 1) & 0x3f);
  }

  read(): number {
    const value = this.memory[this.addrPtr];
    this.addrPtr = (this.addrPtr + 1) & 0x7fff;
    return value;
  }

  readBlock(address: number, length: number): Uint8Array {
    const out = new Uint8Array(length);
    for (let i = 0; i < length; i += 1) out[i] = this.memory[(address + i) & 0x7fff];
    return out;
  }

  writeBlock(address: number, data: ArrayLike<number>): void {
    for (let i = 0; i < data.length; i += 1) {
      this.memory[(address + i) & 0x7fff] = data[i] & 0xff;
    }
  }

  visual(): ComponentRuntimeVisual {
    return { partId: this.part.id, textOverlay: 'AT24C256 32KB' };
  }
}

/* ----------------------------------------------------------------------------
 * MAX30102 heart-rate / SpO2
 * --------------------------------------------------------------------------*/

class Max30102Model extends RegDevice {
  private fifo: number[] = [];
  private sampleIndex = 0;

  constructor(part: PlacedComponent, address: number, env: BusEnvironment) {
    super(part, address, env);
    this.regs[0xff] = 0x15; // part ID
    this.regs[0x06] = 0x03; // FIFO config
    this.regs[0x07] = 0x03; // mode: SpO2
    this.regs[0x08] = 0x27; // SpO2 config
    this.regs[0x09] = 0x24;
    this.regs[0x0a] = 0x24;
  }

  get kind(): string {
    return 'max30102';
  }

  private generateSample(ctx: I2CDeviceContext): void {
    const attrs = this.attrs();
    const bpm = numericAttr(attrs, 'bpm', 72);
    const spo2 = numericAttr(attrs, 'spo2', 98);
    const t = ctx.nowNs / 1e9;
    const phase = Math.sin(t * 2 * Math.PI * (bpm / 60) + this.sampleIndex * 0.1);
    const red = clampInt(50000 + phase * 20000 + (100 - spo2) * 400, 0, 0x3ffff);
    const ir = clampInt(80000 + phase * 30000, 0, 0x3ffff);
    const pack = (v: number) => [(v >> 16) & 0x03, (v >> 8) & 0xff, v & 0xff];
    this.fifo.push(...pack(red), ...pack(ir));
    this.sampleIndex += 1;
    this.regs[0x02] = (this.regs[0x02] + 1) & 0x1f;
  }

  protected readReg(addr: number, ctx: I2CDeviceContext): number {
    if (addr === 0xff) return 0x15;
    if (addr === 0x05) {
      if (this.fifo.length === 0) this.generateSample(ctx);
      const value = this.fifo.shift() ?? 0;
      this.regs[0x04] = (this.regs[0x04] + 1) & 0x1f;
      return value;
    }
    return this.regs[addr & 0xff];
  }

  visual(): ComponentRuntimeVisual {
    return {
      partId: this.part.id,
      textOverlay: `HR ${numericAttr(this.attrs(), 'bpm', 72).toFixed(0)} bpm  SpO2 ${numericAttr(this.attrs(), 'spo2', 98).toFixed(0)}%`,
    };
  }
}

/* ----------------------------------------------------------------------------
 * TCS34725 RGB colour sensor
 * --------------------------------------------------------------------------*/

class Tcs34725Model extends RegDevice {
  constructor(part: PlacedComponent, address: number, env: BusEnvironment) {
    super(part, address, env);
    this.regs[0x12] = 0x44; // ID
    this.regs[0x00] = 0x03; // ENABLE
    this.regs[0x01] = 0xeb; // ATIME
    this.regs[0x0f] = 0x00; // CONTROL
  }

  get kind(): string {
    return 'tcs34725';
  }

  private ensureData(): void {
    const attrs = this.attrs();
    let r = numericAttr(attrs, 'r', 128);
    let g = numericAttr(attrs, 'g', 128);
    let b = numericAttr(attrs, 'b', 128);
    if (typeof attrs.color === 'string') {
      const parsed = /^#?([0-9a-f]{6})$/i.exec(attrs.color.trim());
      if (parsed) {
        const n = parseInt(parsed[1], 16);
        r = (n >> 16) & 0xff;
        g = (n >> 8) & 0xff;
        b = n & 0xff;
      }
    }
    const scale = 256;
    const clear =
      attrs.clear !== undefined
        ? clampInt(numericAttr(attrs, 'clear', 1000), 0, 65535)
        : clampInt((r + g + b) * scale, 0, 65535);
    // TCS34725 data registers are little-endian
    u16le(this.regs, 0x14, clear);
    u16le(this.regs, 0x16, clampInt(r * scale, 0, 65535));
    u16le(this.regs, 0x18, clampInt(g * scale, 0, 65535));
    u16le(this.regs, 0x1a, clampInt(b * scale, 0, 65535));
    this.regs[0x13] = 0x01; // STATUS: valid
  }

  protected readReg(addr: number): number {
    if (addr >= 0x14 && addr <= 0x1b) this.ensureData();
    return this.regs[addr & 0xff];
  }

  visual(): ComponentRuntimeVisual {
    return { partId: this.part.id, textOverlay: stringAttr(this.attrs(), 'color', '#c86432') };
  }
}

/* ----------------------------------------------------------------------------
 * SHT31 temperature / humidity
 * --------------------------------------------------------------------------*/

class Sht31Model extends BaseI2CDevice {
  private cmdHi = -1;
  private readIndex = 0;

  get kind(): string {
    return 'sht31';
  }

  write(byte: number): void {
    const b = byte & 0xff;
    if (this.cmdHi < 0) {
      this.cmdHi = b;
      return;
    }
    const cmd = (this.cmdHi << 8) | b;
    this.cmdHi = -1;
    if (cmd === 0x2c06 || cmd === 0x2400 || cmd === 0x2c10) this.readIndex = 0;
    else if (cmd === 0xe000) this.readIndex = 0;
  }

  beginRead(): void {
    this.readIndex = 0;
  }

  read(ctx: I2CDeviceContext): number {
    const attrs = this.attrs();
    const tempC =
      attrs.tempC !== undefined
        ? numericAttr(attrs, 'tempC', ctx.ambientTempC)
        : numericAttr(attrs, 'temperature', ctx.ambientTempC);
    const humidity = numericAttr(attrs, 'humidity', 45);
    const tRaw = clampInt(((tempC + 45) / 175) * 65535, 0, 65535);
    const hRaw = clampInt((humidity / 100) * 65535, 0, 65535);
    const tBytes = [(tRaw >> 8) & 0xff, tRaw & 0xff];
    const hBytes = [(hRaw >> 8) & 0xff, hRaw & 0xff];
    const data = [tBytes[0], tBytes[1], crc8Sensirion(tBytes), hBytes[0], hBytes[1], crc8Sensirion(hBytes)];
    const value = data[this.readIndex % data.length];
    this.readIndex = (this.readIndex + 1) % data.length;
    return value;
  }

  visual(): ComponentRuntimeVisual {
    return {
      partId: this.part.id,
      textOverlay: `${numericAttr(this.attrs(), 'temperature', 24).toFixed(1)}°C ${numericAttr(this.attrs(), 'humidity', 45).toFixed(0)}%`,
    };
  }
}

/* ----------------------------------------------------------------------------
 * AHT20 temperature / humidity
 * --------------------------------------------------------------------------*/

class Aht20Model extends BaseI2CDevice {
  private cmd: number[] = [];
  private readIndex = 0;

  get kind(): string {
    return 'aht20';
  }

  write(byte: number): void {
    this.cmd.push(byte & 0xff);
    if (this.cmd.length >= 3) {
      if (this.cmd[0] === 0xac) this.readIndex = 0;
      this.cmd = [];
    }
  }

  beginRead(): void {
    this.readIndex = 0;
  }

  read(ctx: I2CDeviceContext): number {
    const attrs = this.attrs();
    const tempC =
      attrs.tempC !== undefined
        ? numericAttr(attrs, 'tempC', ctx.ambientTempC)
        : numericAttr(attrs, 'temperature', ctx.ambientTempC);
    const humidity = numericAttr(attrs, 'humidity', 45);
    const hRaw = clampInt((humidity / 100) * 0x100000, 0, 0xfffff);
    const tRaw = clampInt(((tempC + 50) / 200) * 0x100000, 0, 0xfffff);
    const body = [
      (hRaw >> 12) & 0xff,
      (hRaw >> 4) & 0xff,
      ((hRaw & 0x0f) << 4) | ((tRaw >> 16) & 0x0f),
      (tRaw >> 8) & 0xff,
      tRaw & 0xff,
    ];
    const data = [0x18, ...body, crc8Sensirion(body)];
    const value = data[this.readIndex % data.length];
    this.readIndex = (this.readIndex + 1) % data.length;
    return value;
  }

  visual(): ComponentRuntimeVisual {
    return {
      partId: this.part.id,
      textOverlay: `${numericAttr(this.attrs(), 'temperature', 24).toFixed(1)}°C ${numericAttr(this.attrs(), 'humidity', 45).toFixed(0)}%`,
    };
  }
}

/* ----------------------------------------------------------------------------
 * MCP4725 12-bit DAC
 * --------------------------------------------------------------------------*/

class Mcp4725Model extends BaseI2CDevice {
  private cmd = -1;
  private expect = 0;
  private high = 0;
  private readIdx = 0;
  value = 0;

  get kind(): string {
    return 'mcp4725';
  }

  private get vref(): number {
    return numericAttr(this.attrs(), 'vref', 5.0);
  }

  outputVoltage(): number {
    return (this.value / 4095) * this.vref;
  }

  beginWrite(): void {
    this.cmd = -1;
    this.expect = 0;
  }

  write(byte: number): void {
    const b = byte & 0xff;
    if (this.cmd < 0) {
      if ((b & 0xe0) === 0x40 || (b & 0xe0) === 0x60) {
        this.cmd = b;
        this.expect = 2;
        return;
      }
      // fast write: first byte carries PD + high nibble
      this.cmd = 0x00;
      this.high = b & 0x0f;
      this.expect = 1;
      return;
    }
    if (this.expect === 2) {
      this.high = b & 0x0f;
      this.expect = 1;
      return;
    }
    this.value = ((this.high << 8) | b) & 0x0fff;
    this.expect = 0;
    this.cmd = -1;
  }

  beginRead(): void {
    this.readIdx = 0;
  }

  read(): number {
    // Microchip MCP4725 datasheet Fig 6-3: [status(RDY=1), DAC_MSB(D11..D4), DAC_LSB(D3..D0<<4), EEPROM_MSB, EEPROM_LSB]
    const data = [
      0x80,
      (this.value >> 4) & 0xff,
      (this.value & 0x0f) << 4,
      (this.value >> 8) & 0x0f,
      this.value & 0xff,
    ];
    const out = data[this.readIdx % data.length];
    this.readIdx = (this.readIdx + 1) % data.length;
    return out;
  }

  visual(): ComponentRuntimeVisual {
    return {
      partId: this.part.id,
      textOverlay: `${this.outputVoltage().toFixed(3)} V (${this.value})`,
    };
  }
}

/* ----------------------------------------------------------------------------
 * Device factory / classification
 * --------------------------------------------------------------------------*/

export type I2CDeviceKind =
  | 'oled-ssd1306'
  | 'lcd-hd44780'
  | 'bme280'
  | 'mpu6050'
  | 'ds3231'
  | 'vl53l0x'
  | 'hmc5883l'
  | 'bh1750'
  | 'apds9960'
  | 'ina219'
  | 'pca9685'
  | 'ads1115'
  | 'at24c256'
  | 'max30102'
  | 'tcs34725'
  | 'sht31'
  | 'aht20'
  | 'mcp4725';

export function classifyI2cDevice(type: string): I2CDeviceKind | null {
  const t = type.toLowerCase();
  if (t.includes('ssd1306') || t.includes('oled')) return 'oled-ssd1306';
  if (t.includes('lcd')) return 'lcd-hd44780';
  if (t.includes('bme280') || t.includes('bmp280')) return 'bme280';
  if (t.includes('mpu6050') || t.includes('mpu-6050')) return 'mpu6050';
  if (t.includes('ds3231')) return 'ds3231';
  if (t.includes('vl53l0x') || t.includes('vl53')) return 'vl53l0x';
  if (t.includes('hmc5883')) return 'hmc5883l';
  if (t.includes('bh1750')) return 'bh1750';
  if (t.includes('apds9960')) return 'apds9960';
  if (t.includes('ina219')) return 'ina219';
  if (t.includes('pca9685')) return 'pca9685';
  if (t.includes('ads1115')) return 'ads1115';
  if (t.includes('at24c256') || t.includes('24c256') || t.includes('eeprom')) return 'at24c256';
  if (t.includes('max30102')) return 'max30102';
  if (t.includes('tcs34725') || t.includes('tcs3472')) return 'tcs34725';
  if (t.includes('sht31')) return 'sht31';
  if (t.includes('aht20') || t.includes('aht21')) return 'aht20';
  if (t.includes('mcp4725')) return 'mcp4725';
  return null;
}

function defaultAddresses(kind: I2CDeviceKind): number[] {
  switch (kind) {
    case 'oled-ssd1306':
      return [0x3c, 0x3d];
    case 'lcd-hd44780':
      return [0x27, 0x3f];
    case 'bme280':
      return [0x76, 0x77];
    case 'mpu6050':
      return [0x68, 0x69];
    case 'ds3231':
      return [0x68, 0x69];
    case 'vl53l0x':
      return [0x29];
    case 'hmc5883l':
      return [0x1e, 0x0d];
    case 'bh1750':
      return [0x23];
    case 'apds9960':
      return [0x39];
    case 'ina219':
      return [0x40, 0x41, 0x44, 0x45];
    case 'pca9685':
      return [0x40, 0x41];
    case 'ads1115':
      return [0x48, 0x49, 0x4a, 0x4b];
    case 'at24c256':
      return [0x50, 0x51, 0x52, 0x53];
    case 'max30102':
      return [0x57];
    case 'tcs34725':
      return [0x29, 0x39];
    case 'sht31':
      return [0x44, 0x45];
    case 'aht20':
      return [0x38, 0x39];
    case 'mcp4725':
      return [0x60, 0x61, 0x62];
    default:
      return [];
  }
}

function createModel(
  kind: I2CDeviceKind,
  part: PlacedComponent,
  address: number,
  env: BusEnvironment,
): I2CSlaveModel {
  switch (kind) {
    case 'oled-ssd1306':
      return new Ssd1306Model(part, address, env);
    case 'lcd-hd44780':
      return new Hd44780Model(part, address, env);
    case 'bme280':
      return new Bme280Model(part, address, env);
    case 'mpu6050':
      return new Mpu6050Model(part, address, env);
    case 'ds3231':
      return new Ds3231Model(part, address, env);
    case 'vl53l0x':
      return new Vl53L0xModel(part, address, env);
    case 'hmc5883l':
      return new Hmc5883lModel(part, address, env);
    case 'bh1750':
      return new Bh1750Model(part, address, env);
    case 'apds9960':
      return new Apds9960Model(part, address, env);
    case 'ina219':
      return new Ina219Model(part, address, env);
    case 'pca9685':
      return new Pca9685Model(part, address, env);
    case 'ads1115':
      return new Ads1115Model(part, address, env);
    case 'at24c256':
      return new At24c256Model(part, address, env);
    case 'max30102':
      return new Max30102Model(part, address, env);
    case 'tcs34725':
      return new Tcs34725Model(part, address, env);
    case 'sht31':
      return new Sht31Model(part, address, env);
    case 'aht20':
      return new Aht20Model(part, address, env);
    case 'mcp4725':
      return new Mcp4725Model(part, address, env);
    default:
      return new Bh1750Model(part, address, env);
  }
}

/* ----------------------------------------------------------------------------
 * I2CBusRouter
 * --------------------------------------------------------------------------*/

const MCU_TYPE_HINTS = [
  'atmega',
  'attiny',
  'arduino',
  'uno',
  'nano',
  'mega',
  'esp32',
  'esp8266',
  'pico',
  'rp2040',
  'stm32',
  'teensy',
  'mcu',
];

interface ActiveWrite {
  address: number;
  bytes: number[];
  startNs: number;
  target: I2CSlaveModel | null;
}

export interface I2CBusRouterOptions {
  mcuPartId?: string;
  sdaPin?: string;
  sclPin?: string;
  clockHz?: number;
}

export class I2CBusRouter {
  private readonly models: I2CSlaveModel[] = [];
  private readonly byAddress = new Map<number, I2CSlaveModel>();
  private mcuPartId?: string;
  private readonly explicitSdaPin?: string;
  private readonly explicitSclPin?: string;
  private sdaPin?: string;
  private sclPin?: string;
  private sdaNet?: string;
  private sclNet?: string;
  private tx: ActiveWrite | null = null;
  private readonly clockHz: number;

  constructor(
    readonly env: BusEnvironment,
    options: I2CBusRouterOptions = {},
  ) {
    this.mcuPartId = options.mcuPartId;
    this.explicitSdaPin = options.sdaPin;
    this.explicitSclPin = options.sclPin;
    this.sdaPin = options.sdaPin;
    this.sclPin = options.sclPin;
    this.clockHz = options.clockHz ?? 400_000;
    this.rebuild();
  }

  /* --- discovery ----------------------------------------------------- */

  rebuild(): void {
    this.models.length = 0;
    this.byAddress.clear();
    this.tx = null;

    const netlist = this.env.netlist;
    this.mcuPartId = this.mcuPartId ?? this.detectMcu();
    const mcuSdaNets = new Set<string>();
    const mcuSclNets = new Set<string>();
    if (this.mcuPartId) {
      if (this.explicitSdaPin !== undefined) {
        this.sdaPin = this.explicitSdaPin;
        for (const p of [this.explicitSdaPin, 'SDA', 'A4', 'D20']) {
          const n = netlist.netOf(this.mcuPartId, p);
          if (n) mcuSdaNets.add(n);
        }
      } else {
        this.sdaPin = resolvePin(netlist, this.mcuPartId, [...PIN_CANDIDATES.sda]);
        for (const cand of PIN_CANDIDATES.sda) {
          const n = netlist.netOf(this.mcuPartId, cand);
          if (n) mcuSdaNets.add(n);
        }
      }
      if (this.explicitSclPin !== undefined) {
        this.sclPin = this.explicitSclPin;
        for (const p of [this.explicitSclPin, 'SCL', 'A5', 'D21']) {
          const n = netlist.netOf(this.mcuPartId, p);
          if (n) mcuSclNets.add(n);
        }
      } else {
        this.sclPin = resolvePin(netlist, this.mcuPartId, [...PIN_CANDIDATES.scl]);
        for (const cand of PIN_CANDIDATES.scl) {
          const n = netlist.netOf(this.mcuPartId, cand);
          if (n) mcuSclNets.add(n);
        }
      }
      this.sdaNet =
        this.sdaPin !== undefined ? netlist.netOf(this.mcuPartId, this.sdaPin) : undefined;
      this.sclNet =
        this.sclPin !== undefined ? netlist.netOf(this.mcuPartId, this.sclPin) : undefined;
    }

    for (const part of this.env.components) {
      if (part.id === this.mcuPartId) continue;
      const kind = classifyI2cDevice(part.type);
      if (kind === null) continue;

      const sda = resolvePin(netlist, part.id, [...PIN_CANDIDATES.sda]);
      const scl = resolvePin(netlist, part.id, [...PIN_CANDIDATES.scl]);
      if (sda === undefined || scl === undefined) continue;

      let connected = this.mcuPartId === undefined;
      if (this.mcuPartId !== undefined && mcuSdaNets.size > 0 && mcuSclNets.size > 0) {
        const pSdaNet = netlist.netOf(part.id, sda);
        const pSclNet = netlist.netOf(part.id, scl);
        connected =
          pSdaNet !== undefined &&
          pSclNet !== undefined &&
          mcuSdaNets.has(pSdaNet) &&
          mcuSclNets.has(pSclNet);
      }

      const explicit = parseAddress(part.attrs.address, -1);
      const candidates =
        explicit >= 0 ? [explicit, ...defaultAddresses(kind)] : defaultAddresses(kind);
      let address = candidates[0] ?? defaultAddresses(kind)[0] ?? 0x50;
      for (const candidate of candidates) {
        if (!this.byAddress.has(candidate)) {
          address = candidate;
          break;
        }
      }
      if (this.byAddress.has(address)) {
        // address space exhausted — device cannot coexist on this bus
        continue;
      }

      const model = createModel(kind, part, address, this.env);
      model.reachable = connected;
      this.models.push(model);
      this.byAddress.set(address, model);
    }
  }

  private detectMcu(): string | undefined {
    for (const part of this.env.components) {
      const t = part.type.toLowerCase();
      if (MCU_TYPE_HINTS.some((hint) => t.includes(hint))) return part.id;
    }
    return undefined;
  }

  /* --- transaction API ---------------------------------------------- */

  private context(): I2CDeviceContext {
    return {
      env: this.env,
      nowNs: this.env.nowNs(),
      ambientTempC: this.env.ambientTempC(),
    };
  }

  private resolve(address: number): I2CSlaveModel | null {
    const model = this.byAddress.get(address & 0x7f);
    if (!model || !model.reachable) return null;
    return isPowered(this.env, model.partId) ? model : null;
  }

  beginTransmission(address: number): void {
    if (this.tx) this.endTransmission();
    this.tx = {
      address: address & 0x7f,
      bytes: [],
      startNs: this.env.nowNs(),
      target: this.resolve(address),
    };
    this.tx.target?.beginWrite?.(this.context());
  }

  writeByte(byte: number): boolean {
    if (!this.tx) return false;
    const b = byte & 0xff;
    this.tx.bytes.push(b);
    const target = this.tx.target;
    if (!target) return false;
    target.write(b, this.context());
    return true;
  }

  writeBuffer(bytes: ArrayLike<number>): boolean {
    let ok = true;
    for (let i = 0; i < bytes.length; i += 1) ok = this.writeByte(bytes[i]) && ok;
    return ok;
  }

  endTransmission(): number {
    const tx = this.tx;
    this.tx = null;
    if (!tx) return 0;
    const ack = tx.target !== null;
    const endNs = tx.startNs + Math.max(1, tx.bytes.length * 9) * (1e9 / this.clockHz);
    this.env.recorder.recordI2C({
      startNs: tx.startNs,
      endNs,
      address: tx.address,
      read: false,
      bytes: tx.bytes,
      ack,
      register: tx.bytes.length > 0 ? tx.bytes[0] : undefined,
    });
    tx.target?.endTransaction?.(this.context());
    return ack ? 0 : 2;
  }

  requestFrom(address: number, quantity: number): number[] {
    if (this.tx) this.endTransmission();
    const startNs = this.env.nowNs();
    const target = this.resolve(address);
    const ctx = this.context();
    if (!target) {
      this.env.recorder.recordI2C({
        startNs,
        endNs: startNs + quantity * 9 * (1e9 / this.clockHz),
        address: address & 0x7f,
        read: true,
        bytes: [],
        ack: false,
      });
      return [];
    }
    target.beginRead?.(ctx);
    const out: number[] = [];
    for (let i = 0; i < Math.max(0, quantity); i += 1) out.push(target.read(ctx) & 0xff);
    this.env.recorder.recordI2C({
      startNs,
      endNs: startNs + Math.max(1, quantity * 9) * (1e9 / this.clockHz),
      address: address & 0x7f,
      read: true,
      bytes: out,
      ack: true,
    });
    target.endTransaction?.(ctx);
    return out;
  }

  scan(record = false): number[] {
    const found: number[] = [];
    for (let address = 0x08; address <= 0x77; address += 1) {
      if (this.resolve(address)) found.push(address);
    }
    if (record && found.length > 0) {
      const now = this.env.nowNs();
      this.env.recorder.recordFrame({
        protocol: 'I2C',
        startNs: now,
        endNs: now,
        summary: `I2C SCAN found ${found.map((a) => `0x${a.toString(16).toUpperCase()}`).join(', ')}`,
        details: `I2C bus scan: ${found.length} device(s)`,
        addr: found[0],
        ack: true,
        bytes: found,
      });
    }
    return found;
  }

  /* --- high-level helpers ------------------------------------------- */

  get devices(): readonly I2CSlaveModel[] {
    return this.models;
  }

  getModel(partId: string): I2CSlaveModel | undefined {
    return this.models.find((m) => m.partId === partId);
  }

  addressOf(partId: string): number | undefined {
    return this.models.find((m) => m.partId === partId)?.address;
  }

  pushText(partId: string, line: number, text: string): boolean {
    const model = this.getModel(partId);
    if (!model?.pushText) return false;
    model.pushText(line, text);
    return true;
  }

  eeprom(partId: string): At24c256Model | undefined {
    const model = this.getModel(partId);
    return model instanceof At24c256Model ? model : undefined;
  }

  analogOutputs(): Map<string, number> {
    const out = new Map<string, number>();
    for (const model of this.models) {
      if (model instanceof Mcp4725Model) out.set(model.partId, model.outputVoltage());
    }
    return out;
  }

  pca9685(partId: string): Pca9685Model | undefined {
    const model = this.getModel(partId);
    return model instanceof Pca9685Model ? model : undefined;
  }

  visuals(): Map<string, ComponentRuntimeVisual> {
    const out = new Map<string, ComponentRuntimeVisual>();
    for (const model of this.models) {
      if (!model.reachable) continue;
      out.set(model.partId, model.visual());
    }
    return out;
  }

  /** Force an external control change (e.g. a UI gesture) and refresh. */
  setAttribute(partId: string, key: string, value: string | number | boolean): void {
    const part = this.env.components.find((p) => p.id === partId);
    if (part) part.attrs[key] = value;
  }
}
