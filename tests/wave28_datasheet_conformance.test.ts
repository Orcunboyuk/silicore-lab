import { describe, expect, it } from 'vitest';
import { COMPONENT_CATALOG } from '../src/catalog';
import { buildDatasheetHtml, getComponentDatasheet } from '../src/catalog/datasheets';
import { SimulationEngine } from '../src/sim/SimulationEngine';
import {
  acs712Voltage,
  analogReading,
  crc8Dallas,
  dhtFrameBytes,
  ds18b20FromRaw,
  hcsr04EchoUs,
  ldrResistance,
  thermistorResistance,
} from '../src/sim/peripherals/SensorDevices';
import { PROJECT_TEMPLATES } from '../src/templates/projects';
import type { PlacedComponent, WireConnection } from '../src/types/simulator';

describe('Wave 28 — Real-World Sensor Datasheet Conformance & Offline Datasheet Library', () => {
  it('provides complete offline datasheets and zero-CDN HTML export for ALL 134 catalog components', () => {
    expect(COMPONENT_CATALOG.length).toBeGreaterThanOrEqual(134);
    for (const def of COMPONENT_CATALOG) {
      const ds = getComponentDatasheet(def.type);
      expect(ds, `Missing datasheet for ${def.type}`).not.toBeNull();
      expect(ds!.manufacturer.length).toBeGreaterThan(1);
      expect(ds!.partNumber.length).toBeGreaterThan(1);
      expect(ds!.supplyVoltage.length).toBeGreaterThan(1);
      expect(ds!.summaryTr.length).toBeGreaterThan(1);
      expect(ds!.summaryEn.length).toBeGreaterThan(1);
      expect(ds!.keySpecs.length).toBeGreaterThan(0);

      const html = buildDatasheetHtml(ds!, def, 'tr');
      expect(html).toContain('<!doctype html>');
      expect(html).toContain(def.name.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;'));
      expect(html).not.toMatch(/<script|<link[^>]+href="https?:/i);
    }
  });

  it('matches real TDK MPU-6050 datasheet (±2g = 16384 LSB/g) and drives STM32 gimbal dual servos independently', () => {
    const tpl = PROJECT_TEMPLATES.find((t) => t.id === 'stm32-imu-gimbal')!;
    const eng = new SimulationEngine();
    const parts = tpl.parts.map((p) =>
      p.id === 'imu' ? { ...p, attrs: { ax: 0.5, ay: -0.5, az: 1.0, tempC: 36.53 } } : { ...p, attrs: { ...p.attrs } },
    );
    const diags = eng.load({ parts, wires: tpl.wires, files: tpl.files });
    expect(diags.filter((d) => d.severity === 'error')).toHaveLength(0);
    eng.start();
    // Run 600 ms so servos slew toward their independent target angles
    for (let i = 0; i < 12; i++) eng.step(50_000_000);

    const snap = eng.getSnapshot();
    const servoX = snap.visuals.get('servoX')?.servoAngle ?? 90;
    const servoY = snap.visuals.get('servoY')?.servoAngle ?? 90;
    // ax=+0.5g -> raw +8192 -> map(-17000..17000 -> 0..180) ≈ 133°; ay=-0.5g -> ≈ 47°
    expect(servoX).toBeGreaterThan(120);
    expect(servoY).toBeLessThan(60);
    expect(Math.abs(servoX - servoY)).toBeGreaterThan(70);
  });

  it('matches real Bosch BME280 datasheet (chip ID 0x60, Little-Endian calibration, tempC slider, altitude)', () => {
    const parts: PlacedComponent[] = [
      { id: 'uno', type: 'arduino-uno', x: 0, y: 0, rotation: 0, attrs: {} },
      { id: 'bme', type: 'bme280', x: 260, y: 0, rotation: 0, attrs: { tempC: 31.4, humidity: 62.5, pressure: 1013.25 } },
    ];
    const wires: WireConnection[] = [
      { id: 'w1', from: { partId: 'uno', pinId: '3V3' }, to: { partId: 'bme', pinId: 'VCC' }, color: '#ef4444' },
      { id: 'w2', from: { partId: 'uno', pinId: 'GND' }, to: { partId: 'bme', pinId: 'GND' }, color: '#64748b' },
      { id: 'w3', from: { partId: 'uno', pinId: 'A4' }, to: { partId: 'bme', pinId: 'SDA' }, color: '#38bdf8' },
      { id: 'w4', from: { partId: 'uno', pinId: 'A5' }, to: { partId: 'bme', pinId: 'SCL' }, color: '#eab308' },
    ];
    const code = `
      #include <Wire.h>
      #include <Adafruit_BME280.h>
      Adafruit_BME280 bme;
      void setup() {
        Serial.begin(115200);
        Wire.begin();
        bme.begin(0x76);
        Wire.beginTransmission(0x76); Wire.write(0xD0); Wire.endTransmission();
        Wire.requestFrom(0x76, 1); int chipId = Wire.read();
        Wire.beginTransmission(0x76); Wire.write(0x88); Wire.endTransmission();
        Wire.requestFrom(0x76, 2); int lo = Wire.read(); int hi = Wire.read();
        int digT1 = (hi << 8) | lo;
        Serial.print("ID="); Serial.print(chipId, HEX);
        Serial.print(" T1="); Serial.print(digT1);
        Serial.print(" T="); Serial.print(bme.readTemperature(), 1);
        Serial.print(" H="); Serial.print(bme.readHumidity(), 1);
        Serial.print(" ALT="); Serial.println(bme.readAltitude(1013.25), 1);
      }
      void loop() {}
    `;
    const eng = new SimulationEngine();
    eng.load({ parts, wires, files: [{ name: 'sketch.ino', language: 'cpp', content: code }] });
    eng.start();
    eng.step(50_000_000);
    const out = eng.getSnapshot().serialLines.map((l) => l.text).join('');
    expect(out).toContain('ID=60');
    expect(out).toContain('T1=28000');
    expect(out).toContain('T=31.4');
    expect(out).toContain('H=62.5');
    expect(out).toContain('ALT=0.0');
  });

  it('matches Honeywell HMC5883L (0x03..0x08 data without clobbering 0x00..0x02 config) & MCP4725 5-byte read', () => {
    const parts: PlacedComponent[] = [
      { id: 'uno', type: 'arduino-uno', x: 0, y: 0, rotation: 0, attrs: {} },
      { id: 'mag', type: 'hmc5883l', x: 260, y: 0, rotation: 0, attrs: { heading: 90 } },
      { id: 'dac', type: 'mcp4725', x: 260, y: 120, rotation: 0, attrs: {} },
    ];
    const wires: WireConnection[] = [
      { id: 'w1', from: { partId: 'uno', pinId: '3V3' }, to: { partId: 'mag', pinId: 'VCC' }, color: '#ef4444' },
      { id: 'w2', from: { partId: 'uno', pinId: 'GND' }, to: { partId: 'mag', pinId: 'GND' }, color: '#64748b' },
      { id: 'w3', from: { partId: 'uno', pinId: 'A4' }, to: { partId: 'mag', pinId: 'SDA' }, color: '#38bdf8' },
      { id: 'w4', from: { partId: 'uno', pinId: 'A5' }, to: { partId: 'mag', pinId: 'SCL' }, color: '#eab308' },
      { id: 'w5', from: { partId: 'uno', pinId: '3V3' }, to: { partId: 'dac', pinId: 'VCC' }, color: '#ef4444' },
      { id: 'w6', from: { partId: 'uno', pinId: 'GND' }, to: { partId: 'dac', pinId: 'GND' }, color: '#64748b' },
      { id: 'w7', from: { partId: 'uno', pinId: 'A4' }, to: { partId: 'dac', pinId: 'SDA' }, color: '#38bdf8' },
      { id: 'w8', from: { partId: 'uno', pinId: 'A5' }, to: { partId: 'dac', pinId: 'SCL' }, color: '#eab308' },
    ];
    const code = `
      #include <Wire.h>
      void setup() {
        Serial.begin(115200);
        Wire.begin();
        Wire.beginTransmission(0x1E); Wire.write(0x03); Wire.endTransmission();
        Wire.requestFrom(0x1E, 6);
        int x = (Wire.read() << 8) | Wire.read();
        int z = (Wire.read() << 8) | Wire.read();
        int y = (Wire.read() << 8) | Wire.read();
        Wire.beginTransmission(0x1E); Wire.write(0x00); Wire.endTransmission();
        Wire.requestFrom(0x1E, 1); int cra = Wire.read();
        // MCP4725 fast-write 0x800 (2048) then read 3 bytes
        Wire.beginTransmission(0x60); Wire.write(0x08); Wire.write(0x00); Wire.endTransmission();
        Wire.requestFrom(0x60, 3);
        int st = Wire.read(); int msb = Wire.read(); int lsb = Wire.read();
        Serial.print("MAG="); Serial.print(x); Serial.print(","); Serial.print(y);
        Serial.print(" CRA="); Serial.print(cra, HEX);
        Serial.print(" DAC="); Serial.print(st, HEX); Serial.print(":"); Serial.print(msb, HEX); Serial.print(":"); Serial.println(lsb, HEX);
      }
      void loop() {}
    `;
    const eng = new SimulationEngine();
    eng.load({ parts, wires, files: [{ name: 'sketch.ino', language: 'cpp', content: code }] });
    eng.start();
    eng.step(50_000_000);
    const out = eng.getSnapshot().serialLines.map((l) => l.text).join('');
    expect(out).toContain('MAG=0,300');
    expect(out).toContain('CRA=10');
    expect(out).toContain('DAC=80:80:0');
  });

  it('verifies DS18B20 1-Wire scratchpad CRC-8, DHT22 negative sign-magnitude frame, and HC-SR04 temp compensation', () => {
    // DHT22 negative temperature -12.3°C -> sign bit 0x8000 | 123
    const dhtBytes = dhtFrameBytes(-12.3, 55.5, 'dht22');
    expect(dhtBytes[2] & 0x80).toBe(0x80);
    const mag = (((dhtBytes[2] & 0x7f) << 8) | dhtBytes[3]) / 10;
    expect(mag).toBeCloseTo(12.3, 1);
    expect(dhtBytes[4]).toBe((dhtBytes[0] + dhtBytes[1] + dhtBytes[2] + dhtBytes[3]) & 0xff);

    // HC-SR04 speed of sound increases with temperature -> shorter echo at 40°C than 0°C
    const echoCold = hcsr04EchoUs(100, 0);
    const echoHot = hcsr04EchoUs(100, 40);
    expect(echoCold).toBeCloseTo(6036.8, 0);
    expect(echoHot).toBeLessThan(echoCold);

    // Real 1-Wire scratchpad & ROM via PeripheralCoordinator
    const parts: PlacedComponent[] = [
      { id: 'uno', type: 'arduino-uno', x: 0, y: 0, rotation: 0, attrs: {} },
      { id: 'ds', type: 'ds18b20', x: 220, y: 0, rotation: 0, attrs: { tempC: -12.5 } },
    ];
    const wires: WireConnection[] = [
      { id: 'w1', from: { partId: 'uno', pinId: '5V' }, to: { partId: 'ds', pinId: 'VCC' }, color: '#ef4444' },
      { id: 'w2', from: { partId: 'uno', pinId: 'GND' }, to: { partId: 'ds', pinId: 'GND' }, color: '#64748b' },
      { id: 'w3', from: { partId: 'uno', pinId: 'D2' }, to: { partId: 'ds', pinId: 'DATA' }, color: '#22c55e' },
    ];
    const eng = new SimulationEngine();
    eng.load({ parts, wires, files: [] });
    const periph = (eng as unknown as { peripherals: any }).peripherals;
    const hooks = periph.hooksFor('uno');
    expect(hooks.oneWireReset('D2')).toBe(true);
    const scratch = hooks.oneWireTransfer('D2', [0xbe], 9);
    expect(scratch).toHaveLength(9);
    expect(crc8Dallas(scratch.slice(0, 8))).toBe(scratch[8]);
    const raw = (scratch[1] << 8) | scratch[0];
    expect(ds18b20FromRaw(raw)).toBeCloseTo(-12.5, 2);
  });

  it('verifies ALL analog/digital sensor catalog sliders match physical transfer functions', () => {
    // NTC 10k B3950 honors tempC slider
    const ntc25 = analogReading('ntc-thermistor', { tempC: 25 }, 25, 5)!;
    const ntc80 = analogReading('ntc-thermistor', { tempC: 80 }, 25, 5)!;
    expect(ntc25.voltage).toBeCloseTo(2.5, 2);
    expect(ntc80.voltage).toBeLessThan(ntc25.voltage);
    expect(thermistorResistance(25)).toBeCloseTo(10000, 0);

    // Rain sensor honors `level` slider
    const rainDry = analogReading('rain-sensor', { level: 0 }, 25, 5)!;
    const rainWet = analogReading('rain-sensor', { level: 90 }, 25, 5)!;
    expect(rainDry.voltage).toBeGreaterThan(4.5);
    expect(rainWet.voltage).toBeLessThan(1.2);
    expect(rainWet.digital).toBe(0);

    // KY-037 sound honors `db` slider and `clap` toggle
    const quiet = analogReading('sound-ky037', { db: 20, clap: false }, 25, 5)!;
    const clap = analogReading('sound-ky037', { db: 20, clap: true }, 25, 5)!;
    expect(quiet.digital).toBe(0);
    expect(clap.digital).toBe(1);
    expect(clap.voltage).toBeGreaterThan(quiet.voltage);

    // IR Flame boolean toggle works properly (active-low DO)
    const noFlame = analogReading('flame-sensor', { flame: false }, 25, 5)!;
    const hasFlame = analogReading('flame-sensor', { flame: true }, 25, 5)!;
    expect(noFlame.digital).toBe(1);
    expect(hasFlame.digital).toBe(0);
    expect(hasFlame.voltage).toBeLessThan(1.0);

    // Hall A3144 `magnetic` toggle works properly (active-low DO)
    expect(analogReading('hall-a3144', { magnetic: false }, 25, 5)!.digital).toBe(1);
    expect(analogReading('hall-a3144', { magnetic: true }, 25, 5)!.digital).toBe(0);

    // MQ-2 `ppm` vs `threshold` comparator DO
    expect(analogReading('mq2-gas', { ppm: 200, threshold: 1000 }, 25, 5)!.digital).toBe(1);
    expect(analogReading('mq2-gas', { ppm: 2500, threshold: 1000 }, 25, 5)!.digital).toBe(0);

    // Joystick 0..1023 catalog slider scale
    const joyCenter = analogReading('joystick-2axis', { x: 512, y: 512, pressed: false }, 25, 5)!;
    const joyLeft = analogReading('joystick-2axis', { x: 0, y: 1023, pressed: true }, 25, 5)!;
    expect(joyCenter.voltage).toBeCloseTo(2.5, 1);
    expect(joyLeft.voltage).toBeCloseTo(0, 1);
    expect(joyLeft.extra?.vy).toBeCloseTo(5, 1);
    expect(joyLeft.digital).toBe(0);

    // ACS712 20A (100 mV/A) & LDR Gamma law
    expect(acs712Voltage(0, '20A', 5)).toBeCloseTo(2.5, 3);
    expect(acs712Voltage(10, '20A', 5)).toBeCloseTo(3.5, 3);
    expect(acs712Voltage(-10, '20A', 5)).toBeCloseTo(1.5, 3);
    expect(ldrResistance(1000)).toBeLessThan(ldrResistance(10));
  });
});
