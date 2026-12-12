import type { ComponentDefinition } from '../types/catalog';

type Pin = ComponentDefinition['pins'][number];
function pin(id: string, name: string, x: number, y: number, type: Pin['type'], extra: Partial<Pin> = {}): Pin {
  return { id, name, label: name, x, y, type, ...extra };
}
function seq(ids: string[], y: number, x0: number, spacing: number, type: Pin['type']): Pin[] {
  return ids.map((id, i) => pin(id, id, x0 + i * spacing, y, type));
}
const mk = (type: string, name: string, shortName: string, category: ComponentDefinition['category'], width: number, height: number, pins: Pin[], controls: ComponentDefinition['controls'], tags: string[], electrical?: ComponentDefinition['electrical'], svgKind?: string): ComponentDefinition => ({
  type, name, shortName, category,
  descriptionTr: `${name} sensörü`,
  descriptionEn: `${name} sensor`,
  width, height, pins, controls, defaultAttrs: {}, tags, svgKind: svgKind || type, electrical,
});

export const SENSORS: ComponentDefinition[] = [
  mk('dht22', 'DHT22 (AM2302)', 'DHT22', 'sensor', 120, 100, [pin('VCC','VCC',20,0,'power'), pin('DATA','DATA',60,0,'gpio'), pin('GND','GND',100,0,'gnd')], [
    { key: 'tempC', labelTr: 'Sıcaklık', labelEn: 'Temp', kind: 'slider', min: -40, max: 80, step: 0.1, unit: '°C', defaultValue: 25 },
    { key: 'humidity', labelTr: 'Nem', labelEn: 'Humidity', kind: 'slider', min: 0, max: 100, step: 0.1, unit: '%', defaultValue: 50 },
  ], ['sensor', 'temp', 'humidity'], { nominalVoltage: 5, maxVoltage: 6, typicalCurrentMa: 1.5 }),

  mk('dht11', 'DHT11', 'DHT11', 'sensor', 120, 100, [pin('VCC','VCC',20,0,'power'), pin('DATA','DATA',60,0,'gpio'), pin('GND','GND',100,0,'gnd')], [
    { key: 'tempC', labelTr: 'Sıcaklık', labelEn: 'Temp', kind: 'slider', min: 0, max: 50, step: 1, unit: '°C', defaultValue: 25 },
    { key: 'humidity', labelTr: 'Nem', labelEn: 'Humidity', kind: 'slider', min: 20, max: 90, step: 1, unit: '%', defaultValue: 50 },
  ], ['sensor', 'temp', 'humidity'], { nominalVoltage: 5, maxVoltage: 5.5, typicalCurrentMa: 2.5 }),

  mk('bme280', 'BME280', 'BME280', 'sensor', 140, 100, [pin('VCC','VCC',20,0,'power'), pin('GND','GND',50,0,'gnd'), pin('SDA','SDA',80,0,'i2c_sda'), pin('SCL','SCL',110,0,'i2c_scl'), pin('CSB','CSB',20,100,'spi_cs'), pin('SDO','SDO',50,100,'spi_miso')], [
    { key: 'tempC', labelTr: 'Sıcaklık', labelEn: 'Temp', kind: 'slider', min: -40, max: 85, step: 0.1, unit: '°C', defaultValue: 25 },
    { key: 'humidity', labelTr: 'Nem', labelEn: 'Humidity', kind: 'slider', min: 0, max: 100, step: 0.1, unit: '%', defaultValue: 50 },
    { key: 'pressure', labelTr: 'Basınç', labelEn: 'Pressure', kind: 'slider', min: 300, max: 1100, step: 0.1, unit: 'hPa', defaultValue: 1013.25 },
  ], ['sensor', 'i2c', 'bme'], { nominalVoltage: 3.3, maxVoltage: 3.6, typicalCurrentMa: 0.5, i2cDefaultAddr: 0x76 }),

  mk('ds18b20', 'DS18B20', 'DS18B20', 'sensor', 100, 80, [pin('VCC','VCC',20,0,'power'), pin('DATA','DQ',50,0,'onewire'), pin('GND','GND',80,0,'gnd')], [
    { key: 'tempC', labelTr: 'Sıcaklık', labelEn: 'Temp', kind: 'slider', min: -55, max: 125, step: 0.1, unit: '°C', defaultValue: 25 },
  ], ['sensor', 'onewire', 'temp'], { nominalVoltage: 5, maxVoltage: 5.5, typicalCurrentMa: 1.5 }),

  mk('ntc-thermistor', 'NTC Thermistor 10k', 'NTC 10k', 'sensor', 80, 60, [pin('P1','P1',20,60,'passive'), pin('P2','P2',60,60,'passive')], [
    { key: 'tempC', labelTr: 'Sıcaklık', labelEn: 'Temp', kind: 'slider', min: -20, max: 120, step: 0.1, unit: '°C', defaultValue: 25 },
  ], ['passive', 'temp', 'ntc'], { nominalVoltage: 5, maxVoltage: 50, typicalCurrentMa: 0.5, resistanceOhm: 10000 }),

  mk('mq2-gas', 'MQ-2 Gas (LPG/Smoke)', 'MQ-2', 'sensor', 140, 110, [pin('VCC','VCC',20,0,'power'), pin('GND','GND',50,0,'gnd'), pin('AO','AO',80,0,'analog'), pin('DO','DO',110,0,'gpio')], [
    { key: 'ppm', labelTr: 'PPM', labelEn: 'PPM', kind: 'slider', min: 0, max: 10000, step: 10, unit: 'ppm', defaultValue: 400 },
    { key: 'threshold', labelTr: 'Eşik', labelEn: 'Threshold', kind: 'slider', min: 0, max: 10000, step: 10, unit: 'ppm', defaultValue: 1000 },
  ], ['sensor', 'gas'], { nominalVoltage: 5, maxVoltage: 5, typicalCurrentMa: 160 }),

  mk('mq135-air', 'MQ-135 Air Quality', 'MQ-135', 'sensor', 140, 110, [pin('VCC','VCC',20,0,'power'), pin('GND','GND',50,0,'gnd'), pin('AO','AO',80,0,'analog'), pin('DO','DO',110,0,'gpio')], [
    { key: 'ppm', labelTr: 'PPM', labelEn: 'PPM', kind: 'slider', min: 0, max: 2000, step: 1, unit: 'ppm', defaultValue: 400 },
  ], ['sensor', 'air'], { nominalVoltage: 5, maxVoltage: 5, typicalCurrentMa: 150 }),

  mk('soil-moisture', 'Soil Moisture Sensor', 'Soil', 'sensor', 140, 100, [pin('VCC','VCC',20,0,'power'), pin('GND','GND',50,0,'gnd'), pin('AO','AO',80,0,'analog'), pin('DO','DO',110,0,'gpio')], [
    { key: 'moisture', labelTr: 'Nem %', labelEn: 'Moisture %', kind: 'slider', min: 0, max: 100, step: 0.1, unit: '%', defaultValue: 40 },
  ], ['sensor', 'soil'], { nominalVoltage: 5, maxVoltage: 5, typicalCurrentMa: 35 }),

  mk('rain-sensor', 'Rain / Water Level Sensor', 'Rain', 'sensor', 140, 100, [pin('VCC','VCC',20,0,'power'), pin('GND','GND',50,0,'gnd'), pin('AO','AO',80,0,'analog'), pin('DO','DO',110,0,'gpio')], [
    { key: 'level', labelTr: 'Seviye', labelEn: 'Level', kind: 'slider', min: 0, max: 100, step: 0.1, unit: '%', defaultValue: 0 },
  ], ['sensor', 'rain'], { nominalVoltage: 5, maxVoltage: 5, typicalCurrentMa: 15 }),

  mk('hcsr04', 'HC-SR04 Ultrasonic', 'HC-SR04', 'sensor', 160, 80, [pin('VCC','VCC',20,0,'power'), pin('TRIG','TRIG',60,0,'gpio'), pin('ECHO','ECHO',100,0,'gpio'), pin('GND','GND',140,0,'gnd')], [
    { key: 'distanceCm', labelTr: 'Mesafe', labelEn: 'Distance', kind: 'slider', min: 2, max: 400, step: 0.1, unit: 'cm', defaultValue: 20 },
    { key: 'tempC', labelTr: 'Ortam Sıc.', labelEn: 'Ambient', kind: 'slider', min: -20, max: 60, step: 0.1, unit: '°C', defaultValue: 25 },
  ], ['sensor', 'ultrasonic'], { nominalVoltage: 5, maxVoltage: 5.5, typicalCurrentMa: 15 }),

  mk('vl53l0x', 'VL53L0X ToF Laser', 'VL53L0X', 'sensor', 120, 90, [pin('VCC','VCC',20,0,'power'), pin('GND','GND',50,0,'gnd'), pin('SDA','SDA',80,0,'i2c_sda'), pin('SCL','SCL',110,0,'i2c_scl'), pin('XSHUT','XSHUT',20,90,'gpio'), pin('GPIO1','GPIO1',50,90,'gpio')], [
    { key: 'distanceMm', labelTr: 'Mesafe', labelEn: 'Distance', kind: 'slider', min: 30, max: 2000, step: 1, unit: 'mm', defaultValue: 200 },
  ], ['sensor', 'i2c', 'tof'], { nominalVoltage: 3.3, maxVoltage: 3.6, typicalCurrentMa: 19, i2cDefaultAddr: 0x29 }),

  mk('pir-hcsr501', 'PIR HC-SR501', 'PIR', 'sensor', 120, 90, [pin('VCC','VCC',20,0,'power'), pin('OUT','OUT',60,0,'gpio'), pin('GND','GND',100,0,'gnd')], [
    { key: 'motion', labelTr: 'Hareket', labelEn: 'Motion', kind: 'toggle', defaultValue: false },
    { key: 'holdMs', labelTr: 'Tutma', labelEn: 'Hold', kind: 'slider', min: 0, max: 300000, step: 1000, unit: 'ms', defaultValue: 5000 },
  ], ['sensor', 'pir'], { nominalVoltage: 5, maxVoltage: 12, typicalCurrentMa: 65 }),

  mk('mpu6050', 'MPU6050 6-Axis IMU', 'MPU6050', 'sensor', 140, 100, [pin('VCC','VCC',20,0,'power'), pin('GND','GND',50,0,'gnd'), pin('SDA','SDA',80,0,'i2c_sda'), pin('SCL','SCL',110,0,'i2c_scl'), pin('AD0','AD0',20,100,'gpio'), pin('INT','INT',50,100,'gpio')], [
    { key: 'ax', labelTr: 'ax', labelEn: 'ax', kind: 'slider', min: -16, max: 16, step: 0.01, unit: 'g', defaultValue: 0 },
    { key: 'ay', labelTr: 'ay', labelEn: 'ay', kind: 'slider', min: -16, max: 16, step: 0.01, unit: 'g', defaultValue: 0 },
    { key: 'az', labelTr: 'az', labelEn: 'az', kind: 'slider', min: -16, max: 16, step: 0.01, unit: 'g', defaultValue: 1 },
    { key: 'gx', labelTr: 'gx', labelEn: 'gx', kind: 'slider', min: -2000, max: 2000, step: 1, unit: '°/s', defaultValue: 0 },
    { key: 'gy', labelTr: 'gy', labelEn: 'gy', kind: 'slider', min: -2000, max: 2000, step: 1, unit: '°/s', defaultValue: 0 },
    { key: 'gz', labelTr: 'gz', labelEn: 'gz', kind: 'slider', min: -2000, max: 2000, step: 1, unit: '°/s', defaultValue: 0 },
    { key: 'tempC', labelTr: 'Sıcaklık', labelEn: 'Temp', kind: 'slider', min: -40, max: 85, step: 0.1, unit: '°C', defaultValue: 25 },
  ], ['sensor', 'i2c', 'imu'], { nominalVoltage: 3.3, maxVoltage: 3.46, typicalCurrentMa: 3.9, i2cDefaultAddr: 0x68 }),

  mk('hmc5883l', 'HMC5883L Compass', 'HMC5883L', 'sensor', 120, 90, [pin('VCC','VCC',20,0,'power'), pin('GND','GND',50,0,'gnd'), pin('SDA','SDA',80,0,'i2c_sda'), pin('SCL','SCL',110,0,'i2c_scl')], [
    { key: 'heading', labelTr: 'Yön', labelEn: 'Heading', kind: 'slider', min: 0, max: 360, step: 0.1, unit: '°', defaultValue: 0 },
  ], ['sensor', 'i2c', 'compass'], { nominalVoltage: 3.3, maxVoltage: 3.3, typicalCurrentMa: 0.1, i2cDefaultAddr: 0x1E }),

  mk('bh1750', 'BH1750 Lux', 'BH1750', 'sensor', 120, 90, [pin('VCC','VCC',20,0,'power'), pin('GND','GND',50,0,'gnd'), pin('SDA','SDA',80,0,'i2c_sda'), pin('SCL','SCL',110,0,'i2c_scl'), pin('ADDR','ADDR',20,90,'gpio')], [
    { key: 'lux', labelTr: 'Işık', labelEn: 'Lux', kind: 'slider', min: 1, max: 65535, step: 1, unit: 'lx', defaultValue: 500 },
  ], ['sensor', 'i2c', 'light'], { nominalVoltage: 3.3, maxVoltage: 5, typicalCurrentMa: 0.12, i2cDefaultAddr: 0x23 }),

  mk('ldr', 'LDR Photoresistor', 'LDR', 'sensor', 80, 60, [pin('P1','P1',20,60,'passive'), pin('P2','P2',60,60,'passive')], [
    { key: 'lux', labelTr: 'Işık', labelEn: 'Lux', kind: 'slider', min: 0, max: 1000, step: 1, unit: 'lx', defaultValue: 500 },
  ], ['passive', 'light'], { nominalVoltage: 5, maxVoltage: 50, typicalCurrentMa: 1 }),

  mk('apds9960', 'APDS-9960 Gesture & RGB', 'APDS-9960', 'sensor', 120, 90, [pin('VCC','VCC',20,0,'power'), pin('GND','GND',50,0,'gnd'), pin('SDA','SDA',80,0,'i2c_sda'), pin('SCL','SCL',110,0,'i2c_scl'), pin('INT','INT',20,90,'gpio')], [
    { key: 'gesture', labelTr: 'Jest', labelEn: 'Gesture', kind: 'select', defaultValue: 'NONE', options: [{value:'NONE',label:'None'},{value:'UP',label:'Up'},{value:'DOWN',label:'Down'},{value:'LEFT',label:'Left'},{value:'RIGHT',label:'Right'}] },
    { key: 'r', labelTr: 'R', labelEn: 'R', kind: 'slider', min: 0, max: 255, step: 1, defaultValue: 128 },
    { key: 'g', labelTr: 'G', labelEn: 'G', kind: 'slider', min: 0, max: 255, step: 1, defaultValue: 128 },
    { key: 'b', labelTr: 'B', labelEn: 'B', kind: 'slider', min: 0, max: 255, step: 1, defaultValue: 128 },
    { key: 'proximity', labelTr: 'Yakınlık', labelEn: 'Proximity', kind: 'slider', min: 0, max: 255, step: 1, defaultValue: 0 },
  ], ['sensor', 'i2c', 'gesture'], { nominalVoltage: 3.3, maxVoltage: 3.6, typicalCurrentMa: 0.7, i2cDefaultAddr: 0x39 }),

  mk('sound-ky037', 'KY-037 Sound Sensor', 'KY-037', 'sensor', 120, 90, [pin('VCC','VCC',20,0,'power'), pin('GND','GND',50,0,'gnd'), pin('AO','AO',80,0,'analog'), pin('DO','DO',110,0,'gpio')], [
    { key: 'db', labelTr: 'dB', labelEn: 'dB', kind: 'slider', min: 0, max: 120, step: 1, unit: 'dB', defaultValue: 40 },
    { key: 'clap', labelTr: 'Alkış', labelEn: 'Clap', kind: 'toggle', defaultValue: false },
  ], ['sensor', 'sound'], { nominalVoltage: 5, maxVoltage: 5, typicalCurrentMa: 20 }),

  mk('sw420-vibration', 'SW-420 Vibration', 'SW-420', 'sensor', 100, 80, [pin('VCC','VCC',20,0,'power'), pin('GND','GND',50,0,'gnd'), pin('DO','DO',80,0,'gpio')], [
    { key: 'vibration', labelTr: 'Titreşim', labelEn: 'Vibration', kind: 'toggle', defaultValue: false },
  ], ['sensor', 'vibration'], { nominalVoltage: 3.3, maxVoltage: 5, typicalCurrentMa: 15 }),

  mk('hx711-loadcell', 'HX711 Load Cell', 'HX711', 'sensor', 140, 100, [pin('VCC','VCC',20,0,'power'), pin('GND','GND',50,0,'gnd'), pin('DT','DT',80,0,'gpio'), pin('SCK','SCK',110,0,'gpio')], [
    { key: 'grams', labelTr: 'Gram', labelEn: 'Grams', kind: 'slider', min: 0, max: 5000, step: 1, unit: 'g', defaultValue: 0 },
  ], ['sensor', 'loadcell'], { nominalVoltage: 5, maxVoltage: 5, typicalCurrentMa: 1.6 }),

  mk('acs712-current', 'ACS712 Current Sensor', 'ACS712', 'sensor', 120, 90, [pin('VCC','VCC',20,0,'power'), pin('GND','GND',50,0,'gnd'), pin('OUT','OUT',80,0,'analog'), pin('IP+','IP+',30,90,'passive'), pin('IP-','IP-',90,90,'passive')], [
    { key: 'currentA', labelTr: 'Akım', labelEn: 'Current', kind: 'slider', min: -20, max: 20, step: 0.1, unit: 'A', defaultValue: 0 },
  ], ['sensor', 'current'], { nominalVoltage: 5, maxVoltage: 5, typicalCurrentMa: 13 }),

  mk('ina219', 'INA219 Power Monitor', 'INA219', 'sensor', 140, 100, [pin('VCC','VCC',20,0,'power'), pin('GND','GND',50,0,'gnd'), pin('SDA','SDA',80,0,'i2c_sda'), pin('SCL','SCL',110,0,'i2c_scl'), pin('VIN+','VIN+',20,100,'passive'), pin('VIN-','VIN-',50,100,'passive')], [
    { key: 'busVoltage', labelTr: 'Bus V', labelEn: 'Bus V', kind: 'slider', min: 0, max: 26, step: 0.01, unit: 'V', defaultValue: 5 },
    { key: 'currentA', labelTr: 'Akım', labelEn: 'Current', kind: 'slider', min: -3.2, max: 3.2, step: 0.001, unit: 'A', defaultValue: 0.1 },
  ], ['sensor', 'i2c', 'power'], { nominalVoltage: 3.3, maxVoltage: 5.5, typicalCurrentMa: 1, i2cDefaultAddr: 0x40 }),

  mk('max30102', 'MAX30102 Heart Rate', 'MAX30102', 'sensor', 120, 90, [pin('VCC','VCC',20,0,'power'), pin('GND','GND',50,0,'gnd'), pin('SDA','SDA',80,0,'i2c_sda'), pin('SCL','SCL',110,0,'i2c_scl'), pin('INT','INT',20,90,'gpio')], [
    { key: 'bpm', labelTr: 'BPM', labelEn: 'BPM', kind: 'slider', min: 40, max: 200, step: 1, unit: 'bpm', defaultValue: 75 },
    { key: 'spo2', labelTr: 'SpO2', labelEn: 'SpO2', kind: 'slider', min: 70, max: 100, step: 1, unit: '%', defaultValue: 98 },
  ], ['sensor', 'i2c', 'bio'], { nominalVoltage: 3.3, maxVoltage: 5, typicalCurrentMa: 1.2, i2cDefaultAddr: 0x57 }),

  mk('tcs34725', 'TCS34725 RGB Color', 'TCS34725', 'sensor', 140, 100, [pin('VCC','VCC',20,0,'power'), pin('GND','GND',50,0,'gnd'), pin('SDA','SDA',80,0,'i2c_sda'), pin('SCL','SCL',110,0,'i2c_scl'), pin('LED','LED',20,100,'gpio'), pin('INT','INT',50,100,'gpio')], [
    { key: 'color', labelTr: 'Renk', labelEn: 'Color', kind: 'color', defaultValue: '#ff0000' },
    { key: 'clear', labelTr: 'Clear', labelEn: 'Clear', kind: 'slider', min: 0, max: 65535, step: 1, defaultValue: 1000 },
  ], ['sensor', 'i2c', 'color'], { nominalVoltage: 3.3, maxVoltage: 5, typicalCurrentMa: 0.5, i2cDefaultAddr: 0x29 }),

  mk('flame-sensor', 'IR Flame Sensor', 'Flame', 'sensor', 100, 80, [pin('VCC','VCC',20,0,'power'), pin('GND','GND',50,0,'gnd'), pin('AO','AO',80,0,'analog'), pin('DO','DO',100,80,'gpio')], [
    { key: 'flame', labelTr: 'Alev', labelEn: 'Flame', kind: 'toggle', defaultValue: false },
  ], ['sensor', 'flame'], { nominalVoltage: 5, maxVoltage: 5, typicalCurrentMa: 15 }),

  mk('hall-a3144', 'Hall A3144', 'Hall', 'sensor', 100, 80, [pin('VCC','VCC',20,0,'power'), pin('GND','GND',50,0,'gnd'), pin('OUT','OUT',80,0,'gpio')], [
    { key: 'magnetic', labelTr: 'Manyetik', labelEn: 'Magnetic', kind: 'toggle', defaultValue: false },
  ], ['sensor', 'hall'], { nominalVoltage: 5, maxVoltage: 24, typicalCurrentMa: 20 }),

  mk('rotary-encoder', 'KY-040 Rotary Encoder', 'Rotary Enc', 'input', 120, 90, [pin('VCC','VCC',20,0,'power'), pin('GND','GND',50,0,'gnd'), pin('CLK','CLK',80,0,'gpio'), pin('DT','DT',110,0,'gpio'), pin('SW','SW',20,90,'gpio')], [
    { key: 'position', labelTr: 'Pozisyon', labelEn: 'Position', kind: 'slider', min: 0, max: 100, step: 1, defaultValue: 0 },
    { key: 'pressed', labelTr: 'Basılı', labelEn: 'Pressed', kind: 'toggle', defaultValue: false },
  ], ['input', 'encoder'], { nominalVoltage: 5, maxVoltage: 5, typicalCurrentMa: 10 }),

  mk('sht31-temp-hum', 'Sensirion SHT31-D Temp/Humidity (I2C)', 'SHT31-D', 'sensor', 120, 80, [
    pin('VCC','VCC',20,0,'power'), pin('GND','GND',45,0,'gnd'), pin('SCL','SCL',75,0,'i2c_scl'), pin('SDA','SDA',100,0,'i2c_sda'), pin('ADR','ADR',20,80,'gpio'), pin('ALR','ALR',100,80,'gpio'),
  ], [
    { key: 'temperature', labelTr: 'Sıcaklık', labelEn: 'Temperature', kind: 'slider', min: -40, max: 125, step: 0.1, unit: '°C', defaultValue: 24.5 },
    { key: 'humidity', labelTr: 'Nem', labelEn: 'Humidity', kind: 'slider', min: 0, max: 100, step: 0.5, unit: '%', defaultValue: 48 },
  ], ['sensor', 'i2c', 'temperature', 'humidity', 'sht31'], { nominalVoltage: 3.3, maxVoltage: 5.5, typicalCurrentMa: 0.6, i2cDefaultAddr: 0x44 }),

  mk('water-level-sensor', 'HW-038 Water Level Sensor', 'Water Level', 'sensor', 120, 90, [
    pin('VCC','VCC',20,0,'power'), pin('GND','GND',60,0,'gnd'), pin('SIG','SIG',100,0,'analog'),
  ], [
    { key: 'levelPct', labelTr: 'Su Seviyesi', labelEn: 'Water Level', kind: 'slider', min: 0, max: 100, step: 1, unit: '%', defaultValue: 35 },
  ], ['sensor', 'analog', 'water', 'level'], { nominalVoltage: 5, maxVoltage: 5, typicalCurrentMa: 20 }),
];

const SENSOR_SPONSORS: Record<string, ComponentDefinition['sponsor']> = {
  dht22: { vendor: 'Aosong', partNumber: 'AM2302 (DHT22)', datasheetUrl: 'https://www.sparkfun.com/datasheets/Sensors/Temperature/DHT22.pdf', noteTr: 'Dijital sıcaklık/nem sensörü.', noteEn: 'Digital temperature/humidity sensor.' },
  bme280: { vendor: 'Bosch', partNumber: 'BME280', datasheetUrl: 'https://www.bosch-sensortec.com/media/boschsensortec/downloads/datasheets/bst-bme280-ds002.pdf', noteTr: 'Sıcaklık, nem ve basınç sensörü.', noteEn: 'Temperature, humidity and pressure sensor.' },
  mpu6050: { vendor: 'TDK InvenSense', partNumber: 'MPU-6050', datasheetUrl: 'https://invensense.tdk.com/products/motion-tracking/6-axis/mpu-6050/', noteTr: '6 eksenli IMU.', noteEn: '6-axis IMU.' },
  hcsr04: { vendor: 'Elecfreaks', partNumber: 'HC-SR04', datasheetUrl: 'https://cdn.sparkfun.com/datasheets/Sensors/Proximity/HCSR04.pdf', noteTr: 'Ultrasonik mesafe sensörü.', noteEn: 'Ultrasonic distance sensor.' },
  'sht31-temp-hum': { vendor: 'Sensirion', partNumber: 'SHT31-DIS-B', datasheetUrl: 'https://sensirion.com/products/catalog/SHT31-DIS-B/', noteTr: '±0.2°C hassasiyetli I2C sıcaklık/nem sensörü.', noteEn: '±0.2°C precision I2C temp/humidity sensor.' },
};
for (const c of SENSORS) {
  const s = SENSOR_SPONSORS[c.type];
  if (s) c.sponsor = s;
}

export default SENSORS;
