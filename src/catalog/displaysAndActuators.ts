import type { ComponentDefinition } from '../types/catalog';

type Pin = ComponentDefinition['pins'][number];
function pin(id: string, name: string, x: number, y: number, type: Pin['type'], extra: Partial<Pin> = {}): Pin {
  return { id, name, label: name, x, y, type, ...extra };
}
const mk = (type: string, name: string, shortName: string, category: ComponentDefinition['category'], width: number, height: number, pins: Pin[], controls: ComponentDefinition['controls'], tags: string[], electrical?: ComponentDefinition['electrical'], svgKind?: string, sponsor?: ComponentDefinition['sponsor']): ComponentDefinition => ({
  type, name, shortName, category,
  descriptionTr: `${name}`,
  descriptionEn: `${name}`,
  width, height, pins, controls, defaultAttrs: {}, tags, svgKind: svgKind || type, electrical, sponsor,
});

const sevSegPins = (prefix = ''): Pin[] => [
  pin('A','A', 0, 0, 'gpio'), pin('B','B', 20, 0, 'gpio'), pin('C','C', 40, 0, 'gpio'), pin('D','D', 60, 0, 'gpio'),
  pin('E','E', 80, 0, 'gpio'), pin('F','F', 100, 0, 'gpio'), pin('G','G', 120, 0, 'gpio'), pin('DP','DP', 140, 0, 'gpio'),
  pin('COM','COM', 70, 80, 'power'),
];

const makeBreadboardPins = (cols: number, width: number, height: number): Pin[] => {
  const pins: Pin[] = [];
  const pitch = Math.max(6, Math.floor((width - 20) / cols));
  const startX = 10;
  const topY0 = 10;
  const botY0 = Math.max(topY0 + 60, Math.floor(height / 2) + 10);
  for (let c = 0; c < cols; c++) {
    const x = startX + c * pitch;
    for (let i = 0; i < 5; i++) {
      const letter = String.fromCharCode(97 + i); // a-e
      pins.push(pin(`${c + 1}${letter}`, `${c + 1}${letter}`, x, topY0 + i * 10, 'passive'));
    }
    for (let i = 0; i < 5; i++) {
      const letter = String.fromCharCode(102 + i); // f-j
      pins.push(pin(`${c + 1}${letter}`, `${c + 1}${letter}`, x, botY0 + i * 10, 'passive'));
    }
  }
  pins.push(pin('tp-top+', 'tp-top+', startX, 0, 'power'));
  pins.push(pin('tp-top-', 'tp-top-', startX, height - 5, 'gnd'));
  pins.push(pin('tp-bot+', 'tp-bot+', startX + pitch, 0, 'power'));
  pins.push(pin('tp-bot-', 'tp-bot-', startX + pitch, height - 5, 'gnd'));
  return pins;
};

export const DISPLAYS_AND_ACTUATORS: ComponentDefinition[] = [
  // LEDs
  mk('led', 'LED (Red)', 'LED', 'display', 60, 40, [pin('A','A', 10, 0, 'passive'), pin('K','K', 50, 0, 'passive')], [
    { key: 'color', labelTr: 'Renk', labelEn: 'Color', kind: 'select', defaultValue: 'red', options: [{value:'red',label:'Red'},{value:'green',label:'Green'},{value:'blue',label:'Blue'},{value:'yellow',label:'Yellow'},{value:'white',label:'White'}] },
  ], ['led', 'display'], { nominalVoltage: 5, maxVoltage: 5, typicalCurrentMa: 20, forwardVoltage: 1.85 }),

  mk('led-rgb', 'RGB LED (Common Cathode)', 'RGB LED', 'display', 80, 50, [pin('R','R', 10, 0, 'passive'), pin('G','G', 30, 0, 'passive'), pin('B','B', 50, 0, 'passive'), pin('COM','COM', 70, 0, 'gnd')], [
    { key: 'color', labelTr: 'Renk', labelEn: 'Color', kind: 'color', defaultValue: '#ff0000' },
  ], ['led', 'rgb'], { nominalVoltage: 5, maxVoltage: 5, typicalCurrentMa: 60 }),

  mk('led-bargraph', 'LED Bargraph 10', 'Bargraph', 'display', 160, 40, [...Array.from({length:10},(_,i)=>pin(`A${i+1}`, `A${i+1}`, 10 + i*14, 0, 'passive')), pin('COM','COM', 80, 40, 'gnd')], [], ['led', 'bargraph'], { nominalVoltage: 5, maxVoltage: 5, typicalCurrentMa: 200 }),

  mk('seven-seg-1', '7-Segment (1 digit)', '7-Seg', 'display', 150, 80, sevSegPins(), [], ['display', '7seg'], { nominalVoltage: 5, maxVoltage: 5, typicalCurrentMa: 20 }),

  mk('seven-seg-4', '7-Segment 4-digit', '7-Seg 4', 'display', 280, 80, [...Array.from({length:4},(_,i)=>pin(`D${i+1}`, `D${i+1}`, 10 + i*30, 0, 'gpio')), pin('A','A', 130, 0, 'gpio'), pin('B','B', 150, 0, 'gpio'), pin('C','C', 170, 0, 'gpio'), pin('D','D', 190, 0, 'gpio'), pin('E','E', 210, 0, 'gpio'), pin('F','F', 230, 0, 'gpio'), pin('G','G', 250, 0, 'gpio'), pin('DP','DP', 270, 0, 'gpio'), pin('COM','COM', 140, 80, 'power')], [], ['display', '7seg'], { nominalVoltage: 5, maxVoltage: 5, typicalCurrentMa: 80 }),

  mk('tm1637', 'TM1637 4-Digit Module', 'TM1637', 'display', 140, 60, [pin('CLK','CLK', 20, 0, 'gpio'), pin('DIO','DIO', 50, 0, 'gpio'), pin('VCC','VCC', 80, 0, 'power'), pin('GND','GND', 110, 0, 'gnd')], [], ['display', 'tm1637'], { nominalVoltage: 5, maxVoltage: 5, typicalCurrentMa: 80 }),

  mk('neopixel-single', 'NeoPixel Single', 'NeoPixel', 'display', 60, 40, [pin('DIN','DIN', 10, 0, 'gpio'), pin('VCC','VCC', 30, 0, 'power'), pin('GND','GND', 50, 0, 'gnd')], [
    { key: 'color', labelTr: 'Renk', labelEn: 'Color', kind: 'color', defaultValue: '#00ff00' },
  ], ['led', 'neopixel'], { nominalVoltage: 5, maxVoltage: 5, typicalCurrentMa: 60 }),

  mk('neopixel-strip8', 'NeoPixel Strip x8', 'NeoPixel x8', 'display', 160, 40, [pin('DIN','DIN', 10, 0, 'gpio'), pin('VCC','VCC', 30, 0, 'power'), pin('GND','GND', 50, 0, 'gnd'), pin('DOUT','DOUT', 150, 0, 'gpio')], [], ['led', 'neopixel'], { nominalVoltage: 5, maxVoltage: 5, typicalCurrentMa: 480 }),

  mk('neopixel-ring16', 'NeoPixel Ring 16', 'NeoPixel Ring', 'display', 120, 120, [pin('DIN','DIN', 10, 0, 'gpio'), pin('VCC','VCC', 40, 0, 'power'), pin('GND','GND', 70, 0, 'gnd')], [], ['led', 'neopixel'], { nominalVoltage: 5, maxVoltage: 5, typicalCurrentMa: 960 }),

  mk('neopixel-matrix8x8', 'NeoPixel Matrix 8x8', 'NeoPixel 8x8', 'display', 120, 120, [pin('DIN','DIN', 10, 0, 'gpio'), pin('VCC','VCC', 40, 0, 'power'), pin('GND','GND', 70, 0, 'gnd')], [], ['led', 'neopixel'], { nominalVoltage: 5, maxVoltage: 5, typicalCurrentMa: 1920 }),

  mk('lcd-1602-i2c', 'LCD 16x2 I2C', 'LCD 1602', 'display', 180, 60, [pin('VCC','VCC', 20, 0, 'power'), pin('GND','GND', 50, 0, 'gnd'), pin('SDA','SDA', 80, 0, 'i2c_sda'), pin('SCL','SCL', 110, 0, 'i2c_scl')], [], ['display', 'lcd', 'i2c'], { nominalVoltage: 5, maxVoltage: 5, typicalCurrentMa: 25, i2cDefaultAddr: 0x27 }),

  mk('lcd-2004-i2c', 'LCD 20x4 I2C', 'LCD 2004', 'display', 220, 80, [pin('VCC','VCC', 20, 0, 'power'), pin('GND','GND', 50, 0, 'gnd'), pin('SDA','SDA', 80, 0, 'i2c_sda'), pin('SCL','SCL', 110, 0, 'i2c_scl')], [], ['display', 'lcd', 'i2c'], { nominalVoltage: 5, maxVoltage: 5, typicalCurrentMa: 30, i2cDefaultAddr: 0x27 }),

  mk('oled-ssd1306', 'OLED SSD1306 128x64', 'OLED', 'display', 140, 80, [pin('VCC','VCC', 20, 0, 'power'), pin('GND','GND', 50, 0, 'gnd'), pin('SDA','SDA', 80, 0, 'i2c_sda'), pin('SCL','SCL', 110, 0, 'i2c_scl')], [], ['display', 'oled', 'i2c'], { nominalVoltage: 3.3, maxVoltage: 5, typicalCurrentMa: 20, i2cDefaultAddr: 0x3C }),

  mk('tft-ili9341', 'TFT ILI9341 2.4"', 'TFT', 'display', 280, 160, [pin('VCC','VCC', 20, 0, 'power'), pin('GND','GND', 50, 0, 'gnd'), pin('CS','CS', 80, 0, 'spi_cs'), pin('RESET','RESET', 110, 0, 'gpio'), pin('DC','DC', 140, 0, 'gpio'), pin('MOSI','MOSI', 170, 0, 'spi_mosi'), pin('SCK','SCK', 200, 0, 'spi_sck'), pin('MISO','MISO', 230, 0, 'spi_miso'), pin('LED','LED', 260, 0, 'gpio')], [], ['display', 'tft', 'spi'], { nominalVoltage: 3.3, maxVoltage: 5, typicalCurrentMa: 80 }),

  mk('max7219-matrix', 'MAX7219 Matrix 8x8', 'MAX7219', 'display', 160, 80, [pin('VCC','VCC', 20, 0, 'power'), pin('GND','GND', 50, 0, 'gnd'), pin('DIN','DIN', 80, 0, 'spi_mosi'), pin('CS','CS', 110, 0, 'spi_cs'), pin('CLK','CLK', 140, 0, 'spi_sck')], [], ['display', 'matrix', 'spi'], { nominalVoltage: 5, maxVoltage: 5, typicalCurrentMa: 300 }),

  mk('epaper-29', 'E-Paper 2.9"', 'E-Paper', 'display', 250, 120, [pin('VCC','VCC', 20, 0, 'power'), pin('GND','GND', 50, 0, 'gnd'), pin('CS','CS', 80, 0, 'spi_cs'), pin('DC','DC', 110, 0, 'gpio'), pin('RESET','RESET', 140, 0, 'gpio'), pin('BUSY','BUSY', 170, 0, 'gpio'), pin('SCK','SCK', 200, 0, 'spi_sck'), pin('MOSI','MOSI', 230, 0, 'spi_mosi')], [], ['display', 'epaper', 'spi'], { nominalVoltage: 3.3, maxVoltage: 3.6, typicalCurrentMa: 8 }),

  // Inputs
  mk('pushbutton', 'Push Button', 'Button', 'input', 60, 40, [pin('A','A', 10, 0, 'passive'), pin('B','B', 50, 0, 'passive')], [], ['input', 'button'], { nominalVoltage: 5, maxVoltage: 5, typicalCurrentMa: 0 }),

  mk('slide-switch', 'Slide Switch', 'Switch', 'input', 60, 30, [pin('COM','COM', 10, 0, 'passive'), pin('NO','NO', 30, 0, 'passive'), pin('NC','NC', 50, 0, 'passive')], [], ['input', 'switch'], { nominalVoltage: 5, maxVoltage: 5, typicalCurrentMa: 0 }),

  mk('dip-switch-4', 'DIP Switch 4', 'DIP 4', 'input', 80, 40, [...Array.from({length:4},(_,i)=>pin(`S${i+1}A`, `S${i+1}A`, 10 + i*18, 0, 'passive')), ...Array.from({length:4},(_,i)=>pin(`S${i+1}B`, `S${i+1}B`, 10 + i*18, 40, 'passive'))], [], ['input', 'dip'], { nominalVoltage: 5, maxVoltage: 5, typicalCurrentMa: 0 }),

  mk('potentiometer', 'Potentiometer 10k', 'Pot 10k', 'input', 80, 60, [pin('VCC','VCC', 10, 0, 'power'), pin('OUT','OUT', 40, 0, 'analog'), pin('GND','GND', 70, 0, 'gnd')], [
    { key: 'position', labelTr: 'Pozisyon', labelEn: 'Position', kind: 'slider', min: 0, max: 100, step: 0.1, unit: '%', defaultValue: 50 },
  ], ['input', 'pot'], { nominalVoltage: 5, maxVoltage: 5, typicalCurrentMa: 0.5, resistanceOhm: 10000 }),

  mk('slide-pot', 'Slide Potentiometer', 'Slide Pot', 'input', 120, 40, [pin('VCC','VCC', 20, 0, 'power'), pin('OUT','OUT', 60, 0, 'analog'), pin('GND','GND', 100, 0, 'gnd')], [
    { key: 'position', labelTr: 'Pozisyon', labelEn: 'Position', kind: 'slider', min: 0, max: 100, step: 0.1, unit: '%', defaultValue: 50 },
  ], ['input', 'pot'], { nominalVoltage: 5, maxVoltage: 5, typicalCurrentMa: 0.5 }),

  mk('joystick-2axis', 'Joystick 2-Axis', 'Joystick', 'input', 100, 80, [pin('VCC','VCC', 10, 0, 'power'), pin('GND','GND', 30, 0, 'gnd'), pin('VRX','VRX', 50, 0, 'analog'), pin('VRY','VRY', 70, 0, 'analog'), pin('SW','SW', 90, 0, 'gpio')], [
    { key: 'x', labelTr: 'X', labelEn: 'X', kind: 'slider', min: 0, max: 1023, step: 1, defaultValue: 512 },
    { key: 'y', labelTr: 'Y', labelEn: 'Y', kind: 'slider', min: 0, max: 1023, step: 1, defaultValue: 512 },
    { key: 'pressed', labelTr: 'Basılı', labelEn: 'Pressed', kind: 'toggle', defaultValue: false },
  ], ['input', 'joystick'], { nominalVoltage: 5, maxVoltage: 5, typicalCurrentMa: 10 }),

  mk('keypad-4x4', 'Keypad 4x4', 'Keypad', 'input', 120, 100, [...Array.from({length:4},(_,i)=>pin(`R${i+1}`, `R${i+1}`, 10 + i*25, 0, 'gpio')), ...Array.from({length:4},(_,i)=>pin(`C${i+1}`, `C${i+1}`, 10 + i*25, 100, 'gpio'))], [
    { key: 'key', labelTr: 'Tuş', labelEn: 'Key', kind: 'text', defaultValue: '' },
  ], ['input', 'keypad'], { nominalVoltage: 5, maxVoltage: 5, typicalCurrentMa: 0 }),

  mk('ir-receiver', 'IR Receiver (VS1838B)', 'IR Rx', 'input', 80, 60, [pin('VCC','VCC', 10, 0, 'power'), pin('GND','GND', 30, 0, 'gnd'), pin('OUT','OUT', 50, 0, 'gpio')], [], ['input', 'ir'], { nominalVoltage: 5, maxVoltage: 5, typicalCurrentMa: 0.4 }),

  mk('ir-remote', 'IR Remote Control', 'IR Remote', 'input', 100, 60, [], [
    { key: 'code', labelTr: 'Kod', labelEn: 'Code', kind: 'text', defaultValue: '0xFFA25D' },
  ], ['input', 'ir'], { nominalVoltage: 3, maxVoltage: 3, typicalCurrentMa: 1 }),

  mk('ttp223-touch', 'TTP223 Touch Sensor', 'Touch', 'input', 80, 60, [pin('VCC','VCC', 10, 0, 'power'), pin('GND','GND', 30, 0, 'gnd'), pin('OUT','OUT', 50, 0, 'gpio')], [
    { key: 'touched', labelTr: 'Temas', labelEn: 'Touched', kind: 'toggle', defaultValue: false },
  ], ['input', 'touch'], { nominalVoltage: 3.3, maxVoltage: 5.5, typicalCurrentMa: 2 }),

  mk('ds3231-rtc', 'DS3231 RTC', 'DS3231', 'input', 120, 80, [pin('VCC','VCC', 20, 0, 'power'), pin('GND','GND', 50, 0, 'gnd'), pin('SDA','SDA', 80, 0, 'i2c_sda'), pin('SCL','SCL', 110, 0, 'i2c_scl')], [], ['input', 'rtc', 'i2c'], { nominalVoltage: 3.3, maxVoltage: 5.5, typicalCurrentMa: 0.2, i2cDefaultAddr: 0x68 }),

  // Actuators
  mk('servo-sg90', 'Servo SG90', 'SG90', 'actuator', 80, 60, [pin('VCC','VCC', 10, 0, 'power'), pin('GND','GND', 30, 0, 'gnd'), pin('SIG','SIG', 50, 0, 'pwm')], [
    { key: 'angle', labelTr: 'Açı', labelEn: 'Angle', kind: 'slider', min: 0, max: 180, step: 1, unit: '°', defaultValue: 90 },
  ], ['actuator', 'servo'], { nominalVoltage: 5, maxVoltage: 6, typicalCurrentMa: 180 }),

  mk('servo-mg996r', 'Servo MG996R', 'MG996R', 'actuator', 100, 70, [pin('VCC','VCC', 10, 0, 'power'), pin('GND','GND', 40, 0, 'gnd'), pin('SIG','SIG', 70, 0, 'pwm')], [
    { key: 'angle', labelTr: 'Açı', labelEn: 'Angle', kind: 'slider', min: 0, max: 180, step: 1, unit: '°', defaultValue: 90 },
  ], ['actuator', 'servo'], { nominalVoltage: 5, maxVoltage: 6, typicalCurrentMa: 500 }),

  mk('stepper-28byj', 'Stepper 28BYJ-48 (ULN2003)', '28BYJ-48', 'actuator', 140, 80, [pin('VCC','VCC', 10, 0, 'power'), pin('GND','GND', 40, 0, 'gnd'), pin('IN1','IN1', 70, 0, 'gpio'), pin('IN2','IN2', 90, 0, 'gpio'), pin('IN3','IN3', 110, 0, 'gpio'), pin('IN4','IN4', 130, 0, 'gpio')], [], ['actuator', 'stepper'], { nominalVoltage: 5, maxVoltage: 12, typicalCurrentMa: 240 }),

  mk('stepper-nema17-a4988', 'NEMA17 + A4988', 'NEMA17', 'actuator', 140, 100, [pin('VMOT','VMOT', 10, 0, 'power'), pin('GNDM','GNDM', 40, 0, 'gnd'), pin('VDD','VDD', 70, 0, 'power'), pin('GND','GND', 100, 0, 'gnd'), pin('STEP','STEP', 10, 100, 'gpio'), pin('DIR','DIR', 40, 100, 'gpio'), pin('ENABLE','ENABLE', 70, 100, 'gpio'), pin('MS1','MS1', 100, 100, 'gpio'), pin('MS2','MS2', 130, 100, 'gpio')], [
    { key: 'microstep', labelTr: 'Mikro adım', labelEn: 'Microstep', kind: 'select', defaultValue: '1', options: [{value:'1',label:'1'},{value:'2',label:'1/2'},{value:'4',label:'1/4'},{value:'8',label:'1/8'},{value:'16',label:'1/16'}] },
  ], ['actuator', 'stepper'], { nominalVoltage: 12, maxVoltage: 35, typicalCurrentMa: 1000 }),

  mk('dc-motor-l298n', 'DC Motor (L298N)', 'DC Motor', 'actuator', 140, 100, [pin('VCC','VCC', 10, 0, 'power'), pin('GND','GND', 40, 0, 'gnd'), pin('IN1','IN1', 70, 0, 'gpio'), pin('IN2','IN2', 100, 0, 'gpio'), pin('ENA','ENA', 130, 0, 'pwm')], [
    { key: 'speed', labelTr: 'Hız', labelEn: 'Speed', kind: 'slider', min: 0, max: 255, step: 1, defaultValue: 0 },
    { key: 'direction', labelTr: 'Yön', labelEn: 'Direction', kind: 'select', defaultValue: 'fwd', options: [{value:'fwd',label:'Forward'},{value:'rev',label:'Reverse'}] },
  ], ['actuator', 'motor'], { nominalVoltage: 12, maxVoltage: 46, typicalCurrentMa: 2000 }),

  mk('buzzer-piezo', 'Piezo Buzzer', 'Buzzer', 'actuator', 60, 60, [pin('VCC','VCC', 10, 0, 'power'), pin('GND','GND', 30, 0, 'gnd'), pin('SIG','SIG', 50, 0, 'gpio')], [
    { key: 'freqHz', labelTr: 'Frekans', labelEn: 'Freq', kind: 'slider', min: 0, max: 4000, step: 1, unit: 'Hz', defaultValue: 1000 },
  ], ['actuator', 'buzzer'], { nominalVoltage: 5, maxVoltage: 5, typicalCurrentMa: 30 }),

  mk('relay-1ch', 'Relay 1-Channel', 'Relay 1ch', 'actuator', 120, 70, [pin('VCC','VCC', 10, 0, 'power'), pin('GND','GND', 30, 0, 'gnd'), pin('IN','IN', 50, 0, 'gpio'), pin('COM','COM', 70, 70, 'passive'), pin('NO','NO', 90, 70, 'passive'), pin('NC','NC', 110, 70, 'passive')], [
    { key: 'closed', labelTr: 'Kapalı', labelEn: 'Closed', kind: 'toggle', defaultValue: false },
  ], ['actuator', 'relay'], { nominalVoltage: 5, maxVoltage: 5, typicalCurrentMa: 70 }),

  mk('relay-4ch', 'Relay 4-Channel', 'Relay 4ch', 'actuator', 240, 80, [
    pin('VCC','VCC', 20, 0, 'power'), pin('GND','GND', 60, 0, 'gnd'),
    pin('IN1','IN1', 100, 0, 'gpio'), pin('IN2','IN2', 140, 0, 'gpio'),
    pin('IN3','IN3', 180, 0, 'gpio'), pin('IN4','IN4', 220, 0, 'gpio'),
    pin('COM1','COM1', 12, 80, 'passive'), pin('NO1','NO1', 30, 80, 'passive'), pin('NC1','NC1', 48, 80, 'passive'),
    pin('COM2','COM2', 72, 80, 'passive'), pin('NO2','NO2', 90, 80, 'passive'), pin('NC2','NC2', 108, 80, 'passive'),
    pin('COM3','COM3', 132, 80, 'passive'), pin('NO3','NO3', 150, 80, 'passive'), pin('NC3','NC3', 168, 80, 'passive'),
    pin('COM4','COM4', 192, 80, 'passive'), pin('NO4','NO4', 210, 80, 'passive'), pin('NC4','NC4', 228, 80, 'passive'),
  ], [], ['actuator', 'relay'], { nominalVoltage: 5, maxVoltage: 5, typicalCurrentMa: 280 }),

  // Comms
  mk('gps-neo6m', 'NEO-6M GPS', 'GPS', 'comm', 120, 80, [pin('VCC','VCC', 20, 0, 'power'), pin('GND','GND', 50, 0, 'gnd'), pin('TX','TX', 80, 0, 'uart_tx'), pin('RX','RX', 110, 0, 'uart_rx'), pin('PPS','PPS', 20, 80, 'gpio')], [
    { key: 'fix', labelTr: 'Uydu Kilidi (Fix)', labelEn: 'GPS Fix', kind: 'toggle', defaultValue: true },
    { key: 'latitude', labelTr: 'Enlem', labelEn: 'Latitude', kind: 'slider', min: -90, max: 90, step: 0.01, defaultValue: 41.0082 },
    { key: 'longitude', labelTr: 'Boylam', labelEn: 'Longitude', kind: 'slider', min: -180, max: 180, step: 0.01, defaultValue: 28.9784 },
    { key: 'altitude', labelTr: 'İrtifa (m)', labelEn: 'Altitude (m)', kind: 'slider', min: 0, max: 5000, step: 10, defaultValue: 42 },
  ], ['comm', 'gps', 'uart'], { nominalVoltage: 3.3, maxVoltage: 5, typicalCurrentMa: 45, baudRate: 9600 }),

  mk('hc05-bluetooth', 'HC-05 Bluetooth', 'HC-05', 'comm', 120, 80, [pin('VCC','VCC', 20, 0, 'power'), pin('GND','GND', 50, 0, 'gnd'), pin('TXD','TXD', 80, 0, 'uart_tx'), pin('RXD','RXD', 110, 0, 'uart_rx'), pin('STATE','STATE', 20, 80, 'gpio'), pin('EN','EN', 50, 80, 'gpio')], [
    { key: 'paired', labelTr: 'Eşleştirilmiş (Link)', labelEn: 'Paired (Link)', kind: 'toggle', defaultValue: true },
  ], ['comm', 'bluetooth', 'uart'], { nominalVoltage: 3.3, maxVoltage: 6, typicalCurrentMa: 40, baudRate: 9600 }),

  mk('sim800l', 'SIM800L GSM', 'SIM800L', 'comm', 120, 90, [pin('VCC','VCC', 20, 0, 'power'), pin('GND','GND', 50, 0, 'gnd'), pin('TXD','TXD', 80, 0, 'uart_tx'), pin('RXD','RXD', 110, 0, 'uart_rx'), pin('RST','RST', 20, 90, 'gpio')], [], ['comm', 'gsm', 'uart'], { nominalVoltage: 4.0, maxVoltage: 4.4, typicalCurrentMa: 2000, baudRate: 9600 }),

  mk('mfrc522-rfid', 'MFRC522 RFID', 'MFRC522', 'comm', 140, 100, [pin('3V3','3V3', 20, 0, 'power'), pin('GND','GND', 50, 0, 'gnd'), pin('RST','RST', 80, 0, 'gpio'), pin('SDA','SDA', 110, 0, 'spi_cs'), pin('SCK','SCK', 20, 100, 'spi_sck'), pin('MOSI','MOSI', 50, 100, 'spi_mosi'), pin('MISO','MISO', 80, 100, 'spi_miso'), pin('IRQ','IRQ', 110, 100, 'gpio')], [
    { key: 'cardPresent', labelTr: 'Kart Yakın', labelEn: 'Card Present', kind: 'toggle', defaultValue: false },
    { key: 'uid', labelTr: 'Kart UID', labelEn: 'Card UID', kind: 'select', defaultValue: 'DE AD BE EF', options: [{ value: 'DE AD BE EF', label: 'DE AD BE EF' }, { value: 'A1 B2 C3 D4', label: 'A1 B2 C3 D4' }, { value: '04 52 A9 1C', label: '04 52 A9 1C' }] },
  ], ['comm', 'rfid', 'spi'], { nominalVoltage: 3.3, maxVoltage: 3.3, typicalCurrentMa: 26, spiMode: 0 }),

  mk('microsd-card', 'MicroSD Card Module', 'MicroSD', 'comm', 120, 80, [pin('VCC','VCC', 20, 0, 'power'), pin('GND','GND', 50, 0, 'gnd'), pin('CS','CS', 80, 0, 'spi_cs'), pin('SCK','SCK', 110, 0, 'spi_sck'), pin('MOSI','MOSI', 20, 80, 'spi_mosi'), pin('MISO','MISO', 50, 80, 'spi_miso')], [], ['comm', 'sd', 'spi'], { nominalVoltage: 3.3, maxVoltage: 5, typicalCurrentMa: 100, spiMode: 0 }),

  mk('nrf24l01', 'NRF24L01+ (2.4GHz)', 'NRF24', 'comm', 100, 80, [pin('VCC','VCC', 10, 0, 'power'), pin('GND','GND', 30, 0, 'gnd'), pin('CE','CE', 50, 0, 'gpio'), pin('CSN','CSN', 70, 0, 'spi_cs'), pin('SCK','SCK', 90, 0, 'spi_sck'), pin('MOSI','MOSI', 10, 80, 'spi_mosi'), pin('MISO','MISO', 30, 80, 'spi_miso'), pin('IRQ','IRQ', 50, 80, 'gpio')], [], ['comm', 'radio', 'spi'], { nominalVoltage: 3.3, maxVoltage: 3.6, typicalCurrentMa: 14 }),

  mk('at24c256-eeprom', 'AT24C256 EEPROM', 'EEPROM', 'comm', 120, 80, [pin('VCC','VCC', 20, 0, 'power'), pin('GND','GND', 50, 0, 'gnd'), pin('SDA','SDA', 80, 0, 'i2c_sda'), pin('SCL','SCL', 110, 0, 'i2c_scl'), pin('WP','WP', 20, 80, 'gpio'), pin('A0','A0', 50, 80, 'gpio'), pin('A1','A1', 80, 80, 'gpio'), pin('A2','A2', 110, 80, 'gpio')], [], ['comm', 'eeprom', 'i2c'], { nominalVoltage: 5, maxVoltage: 5.5, typicalCurrentMa: 3, i2cDefaultAddr: 0x50 }),

  mk('ads1115', 'ADS1115 16-bit ADC', 'ADS1115', 'comm', 190, 90, [pin('VCC','VCC', 20, 0, 'power'), pin('GND','GND', 50, 0, 'gnd'), pin('SDA','SDA', 80, 0, 'i2c_sda'), pin('SCL','SCL', 110, 0, 'i2c_scl'), pin('ADDR','ADDR', 20, 90, 'gpio'), pin('ALRT','ALRT', 50, 90, 'gpio'), pin('A0','A0', 80, 90, 'analog'), pin('A1','A1', 110, 90, 'analog'), pin('A2','A2', 140, 90, 'analog'), pin('A3','A3', 170, 90, 'analog')], [], ['comm', 'adc', 'i2c'], { nominalVoltage: 3.3, maxVoltage: 5.5, typicalCurrentMa: 0.2, i2cDefaultAddr: 0x48 }),

  mk('mcp4725', 'MCP4725 DAC', 'MCP4725', 'comm', 130, 70, [pin('VCC','VCC', 20, 0, 'power'), pin('GND','GND', 50, 0, 'gnd'), pin('SDA','SDA', 80, 0, 'i2c_sda'), pin('SCL','SCL', 110, 0, 'i2c_scl'), pin('VOUT','VOUT', 65, 70, 'analog')], [], ['comm', 'dac', 'i2c'], { nominalVoltage: 3.3, maxVoltage: 5.5, typicalCurrentMa: 0.4, i2cDefaultAddr: 0x62 }),

  mk('pca9685', 'PCA9685 16-ch PWM', 'PCA9685', 'comm', 220, 80, [
    pin('VCC','VCC', 20, 0, 'power'), pin('GND','GND', 55, 0, 'gnd'), pin('SDA','SDA', 90, 0, 'i2c_sda'),
    pin('SCL','SCL', 125, 0, 'i2c_scl'), pin('V+','V+', 160, 0, 'power'), pin('OE','OE', 195, 0, 'gpio'),
    pin('CH0','CH0', 18, 80, 'pwm'), pin('CH1','CH1', 44, 80, 'pwm'), pin('CH2','CH2', 70, 80, 'pwm'), pin('CH3','CH3', 96, 80, 'pwm'),
    pin('CH4','CH4', 122, 80, 'pwm'), pin('CH5','CH5', 148, 80, 'pwm'), pin('CH6','CH6', 174, 80, 'pwm'), pin('CH7','CH7', 200, 80, 'pwm'),
  ], [], ['comm', 'pwm', 'i2c'], { nominalVoltage: 3.3, maxVoltage: 5.5, typicalCurrentMa: 10, i2cDefaultAddr: 0x40 }),

  // Logic / Passives / Power
  mk('breadboard-400', 'Breadboard 400', 'Breadboard 400', 'passive', 320, 120, makeBreadboardPins(30, 320, 120), [], ['passive', 'breadboard'], { nominalVoltage: 5, maxVoltage: 50, typicalCurrentMa: 0 }),

  mk('breadboard-830', 'Breadboard 830', 'Breadboard 830', 'passive', 560, 120, makeBreadboardPins(63, 560, 120), [], ['passive', 'breadboard'], { nominalVoltage: 5, maxVoltage: 50, typicalCurrentMa: 0 }),

  mk('resistor', 'Resistor', 'Resistor', 'passive', 80, 30, [pin('P1','P1', 10, 15, 'passive'), pin('P2','P2', 70, 15, 'passive')], [
    { key: 'resistanceOhm', labelTr: 'Direnc', labelEn: 'Resistance', kind: 'slider', min: 1, max: 1000000, step: 1, unit: 'Ω', defaultValue: 1000 },
  ], ['passive', 'resistor'], { nominalVoltage: 5, maxVoltage: 50, typicalCurrentMa: 0, resistanceOhm: 1000 }),

  mk('capacitor', 'Capacitor (Ceramic)', 'Capacitor', 'passive', 60, 40, [pin('P1','P1', 10, 20, 'passive'), pin('P2','P2', 50, 20, 'passive')], [
    { key: 'capacitanceF', labelTr: 'Kapasitans', labelEn: 'Capacitance', kind: 'slider', min: 1e-12, max: 1e-3, step: 1e-12, unit: 'F', defaultValue: 1e-7 },
  ], ['passive', 'capacitor'], { nominalVoltage: 5, maxVoltage: 50, typicalCurrentMa: 0, capacitanceF: 1e-7 }),

  mk('capacitor-electrolytic', 'Electrolytic Capacitor', 'E-Cap', 'passive', 60, 60, [pin('P1','+', 10, 30, 'passive'), pin('P2','-', 50, 30, 'passive')], [
    { key: 'capacitanceF', labelTr: 'Kapasitans', labelEn: 'Capacitance', kind: 'slider', min: 1e-6, max: 1e-2, step: 1e-6, unit: 'F', defaultValue: 1e-4 },
  ], ['passive', 'capacitor'], { nominalVoltage: 16, maxVoltage: 25, typicalCurrentMa: 0, capacitanceF: 1e-4 }),

  mk('diode-1n4148', 'Diode 1N4148', '1N4148', 'passive', 60, 30, [pin('A','A', 10, 15, 'passive'), pin('K','K', 50, 15, 'passive')], [], ['passive', 'diode'], { nominalVoltage: 5, maxVoltage: 100, typicalCurrentMa: 0, forwardVoltage: 0.7 }),

  mk('npn-2n2222', 'NPN 2N2222', '2N2222', 'passive', 60, 60, [pin('E','E', 12, 60, 'passive'), pin('B','B', 30, 60, 'passive'), pin('C','C', 48, 60, 'passive')], [], ['passive', 'transistor'], { nominalVoltage: 5, maxVoltage: 40, typicalCurrentMa: 0 }),

  mk('nmos-irf540n', 'N-MOSFET IRF540N', 'IRF540N', 'passive', 60, 60, [pin('G','G', 12, 60, 'passive'), pin('D','D', 30, 60, 'passive'), pin('S','S', 48, 60, 'passive')], [], ['passive', 'mosfet'], { nominalVoltage: 5, maxVoltage: 100, typicalCurrentMa: 0 }),

  mk('ic-555', '555 Timer IC', '555', 'logic', 100, 120, [pin('GND','GND', 0, 20, 'gnd'), pin('TRIG','TRIG', 0, 40, 'gpio'), pin('OUT','OUT', 0, 60, 'gpio'), pin('RESET','RESET', 0, 80, 'gpio'), pin('VCC','VCC', 100, 20, 'power'), pin('DIS','DIS', 100, 40, 'passive'), pin('THR','THR', 100, 60, 'passive'), pin('CV','CV', 100, 80, 'passive')], [], ['logic', 'timer', '555'], { nominalVoltage: 5, maxVoltage: 18, typicalCurrentMa: 10 }),

  mk('ic-74hc595', '74HC595 Shift Register', '74HC595', 'logic', 120, 140, [pin('VCC','VCC', 0, 20, 'power'), pin('GND','GND', 0, 40, 'gnd'), pin('DS','DS', 0, 60, 'gpio'), pin('SHCP','SHCP', 0, 80, 'gpio'), pin('STCP','STCP', 0, 100, 'gpio'), pin('OE','OE', 0, 120, 'gpio'), pin('MR','MR', 0, 140, 'gpio'), ...Array.from({length:8},(_,i)=>pin(`Q${i}`, `Q${i}`, 120, 20 + i*16, 'gpio'))], [], ['logic', 'shift'], { nominalVoltage: 5, maxVoltage: 6, typicalCurrentMa: 8 }),

  mk('ic-74hc08', '74HC08 Quad AND', '74HC08', 'logic', 120, 140, [pin('1A','1A', 0, 20, 'gpio'), pin('1B','1B', 0, 40, 'gpio'), pin('1Y','1Y', 0, 60, 'gpio'), pin('2A','2A', 0, 80, 'gpio'), pin('2B','2B', 0, 100, 'gpio'), pin('2Y','2Y', 0, 120, 'gpio'), pin('GND','GND', 0, 140, 'gnd'), pin('3Y','3Y', 120, 20, 'gpio'), pin('3A','3A', 120, 40, 'gpio'), pin('3B','3B', 120, 60, 'gpio'), pin('4Y','4Y', 120, 80, 'gpio'), pin('4A','4A', 120, 100, 'gpio'), pin('4B','4B', 120, 120, 'gpio'), pin('VCC','VCC', 120, 140, 'power')], [], ['logic', 'gate'], { nominalVoltage: 5, maxVoltage: 6, typicalCurrentMa: 4 }),

  mk('ic-74hc04', '74HC04 Hex Inverter', '74HC04', 'logic', 120, 140, [...Array.from({length:6},(_,i)=>pin(`A${i+1}`, `A${i+1}`, 0, 20 + i*20, 'gpio')), pin('GND','GND', 0, 140, 'gnd'), ...Array.from({length:6},(_,i)=>pin(`Y${i+1}`, `Y${i+1}`, 120, 20 + i*20, 'gpio')), pin('VCC','VCC', 120, 140, 'power')], [], ['logic', 'inverter'], { nominalVoltage: 5, maxVoltage: 6, typicalCurrentMa: 4 }),

  mk('level-shifter-4ch', 'Level Shifter 4-ch', 'Level Shift', 'logic', 100, 80, [pin('LV','LV', 25, 0, 'power'), pin('GND','GND', 50, 0, 'gnd'), pin('HV','HV', 75, 0, 'power'), pin('A1','LV1', 0, 16, 'gpio'), pin('A2','LV2', 0, 32, 'gpio'), pin('A3','LV3', 0, 48, 'gpio'), pin('A4','LV4', 0, 64, 'gpio'), pin('B1','HV1', 100, 16, 'gpio'), pin('B2','HV2', 100, 32, 'gpio'), pin('B3','HV3', 100, 48, 'gpio'), pin('B4','HV4', 100, 64, 'gpio')], [], ['logic', 'level'], { nominalVoltage: 3.3, maxVoltage: 5, typicalCurrentMa: 1 }),

  mk('bench-psu', 'Bench Power Supply', 'Bench PSU', 'power', 120, 80, [pin('V+','V+', 20, 0, 'power'), pin('GND','GND', 50, 0, 'gnd')], [
    { key: 'voltage', labelTr: 'Gerilim', labelEn: 'Voltage', kind: 'slider', min: 0, max: 24, step: 0.1, unit: 'V', defaultValue: 5 },
    { key: 'currentLimit', labelTr: 'Akım Limiti', labelEn: 'Current Limit', kind: 'slider', min: 0, max: 3000, step: 10, unit: 'mA', defaultValue: 500 },
  ], ['power', 'psu'], { nominalVoltage: 5, maxVoltage: 24, typicalCurrentMa: 0 }),

  mk('battery-9v', '9V Alkaline Battery', '9V', 'power', 80, 60, [pin('+','+', 20, 0, 'power'), pin('-','-', 60, 0, 'gnd')], [
    { key: 'socPct', labelTr: 'Şarj Durumu (SoC)', labelEn: 'State of Charge (SoC)', kind: 'slider', min: 0, max: 100, step: 1, unit: '%', defaultValue: 100 },
    { key: 'capacityMah', labelTr: 'Kapasite', labelEn: 'Capacity', kind: 'slider', min: 100, max: 1200, step: 50, unit: 'mAh', defaultValue: 550 },
  ], ['power', 'battery'], { nominalVoltage: 9, maxVoltage: 9.2, typicalCurrentMa: 500 }),

  mk('battery-18650', '18650 Li-ion Cell (3.7V)', '18650', 'power', 80, 60, [pin('+','+', 20, 0, 'power'), pin('-','-', 60, 0, 'gnd')], [
    { key: 'socPct', labelTr: 'Şarj Durumu (SoC)', labelEn: 'State of Charge (SoC)', kind: 'slider', min: 0, max: 100, step: 1, unit: '%', defaultValue: 100 },
    { key: 'capacityMah', labelTr: 'Kapasite', labelEn: 'Capacity', kind: 'slider', min: 500, max: 3500, step: 100, unit: 'mAh', defaultValue: 2600 },
  ], ['power', 'battery', 'li-ion'], { nominalVoltage: 3.7, maxVoltage: 4.2, typicalCurrentMa: 2600 }),

  mk('usb-5v-rail', 'USB 5V Rail', 'USB 5V', 'power', 80, 40, [pin('5V','5V', 20, 0, 'power'), pin('GND','GND', 60, 0, 'gnd')], [], ['power', 'usb'], { nominalVoltage: 5, maxVoltage: 5, typicalCurrentMa: 500 }),

  // Comms modules
  mk('lora-sx1276', 'LoRa SX1276 / RFM95 Transceiver', 'LoRa SX1276', 'comm', 120, 80, [
    pin('VCC','VCC', 10, 0, 'power'),
    pin('GND','GND', 30, 0, 'gnd'),
    pin('SCK','SCK', 50, 0, 'spi_sck'),
    pin('MISO','MISO', 70, 0, 'spi_miso'),
    pin('MOSI','MOSI', 90, 0, 'spi_mosi'),
    pin('NSS','NSS', 110, 0, 'spi_cs'),
    pin('RST','RST', 30, 80, 'gpio'),
    pin('DIO0','DIO0', 60, 80, 'gpio'),
  ], [
    { key: 'frequencyMhz', labelTr: 'Frekans', labelEn: 'Frequency', kind: 'select', defaultValue: '868', options: [{value:'433',label:'433 MHz'},{value:'868',label:'868 MHz'},{value:'915',label:'915 MHz'}] },
    { key: 'sf', labelTr: 'Spreading Factor', labelEn: 'SF', kind: 'select', defaultValue: '9', options: [{value:'7',label:'SF7'},{value:'8',label:'SF8'},{value:'9',label:'SF9'},{value:'10',label:'SF10'},{value:'11',label:'SF11'},{value:'12',label:'SF12'}] },
    { key: 'bwKhz', labelTr: 'Bant Genişliği', labelEn: 'Bandwidth', kind: 'select', defaultValue: '125', options: [{value:'125',label:'125 kHz'},{value:'250',label:'250 kHz'},{value:'500',label:'500 kHz'}] },
    { key: 'txPowerDbm', labelTr: 'TX Gücü', labelEn: 'TX Power', kind: 'slider', min: 2, max: 20, step: 1, unit: 'dBm', defaultValue: 14 },
  ], ['comm', 'lora', 'radio', 'spi'], { nominalVoltage: 3.3, maxVoltage: 3.6, typicalCurrentMa: 120 }, undefined, { vendor: 'Semtech', partNumber: 'SX1276', datasheetUrl: 'https://www.semtech.com/products/wireless-rf/lora-connect/sx1276', noteTr: 'LoRa transceiver 137-1020 MHz.', noteEn: 'LoRa transceiver 137-1020 MHz.' }),

  mk('can-mcp2515', 'MCP2515 + TJA1050 CAN-Bus Module', 'CAN MCP2515', 'comm', 140, 90, [
    pin('VCC','VCC', 10, 0, 'power'),
    pin('GND','GND', 30, 0, 'gnd'),
    pin('CS','CS', 50, 0, 'spi_cs'),
    pin('SO','SO', 70, 0, 'spi_miso'),
    pin('SI','SI', 90, 0, 'spi_mosi'),
    pin('SCK','SCK', 110, 0, 'spi_sck'),
    pin('INT','INT', 130, 0, 'gpio'),
    pin('CANH','CANH', 40, 90, 'passive'),
    pin('CANL','CANL', 80, 90, 'passive'),
  ], [
    { key: 'baudKbps', labelTr: 'Baud', labelEn: 'Baud', kind: 'select', defaultValue: '500', options: [{value:'125',label:'125 kbps'},{value:'250',label:'250 kbps'},{value:'500',label:'500 kbps'},{value:'1000',label:'1000 kbps'}] },
    { key: 'filterIdHex', labelTr: 'Filtre ID', labelEn: 'Filter ID', kind: 'text', defaultValue: '0x000' },
  ], ['comm', 'can', 'spi'], { nominalVoltage: 5, maxVoltage: 5, typicalCurrentMa: 75 }, undefined, { vendor: 'Microchip', partNumber: 'MCP2515', datasheetUrl: 'https://www.microchip.com/en-us/product/mcp2515', noteTr: 'Stand-alone CAN 2.0B controller.', noteEn: 'Stand-alone CAN 2.0B controller.' }),

  mk('rs485-max485', 'MAX485 RS-485 Transceiver', 'RS485 MAX485', 'comm', 120, 80, [
    pin('VCC','VCC', 10, 0, 'power'),
    pin('GND','GND', 30, 0, 'gnd'),
    pin('RO','RO', 50, 0, 'uart_rx'),
    pin('RE','RE', 70, 0, 'gpio'),
    pin('DE','DE', 90, 0, 'gpio'),
    pin('DI','DI', 110, 0, 'uart_tx'),
    pin('A','A', 40, 80, 'passive'),
    pin('B','B', 80, 80, 'passive'),
  ], [
    { key: 'modbusAddr', labelTr: 'Modbus Adres', labelEn: 'Modbus Addr', kind: 'slider', min: 1, max: 247, step: 1, defaultValue: 1 },
    { key: 'baudRate', labelTr: 'Baud', labelEn: 'Baud', kind: 'select', defaultValue: '9600', options: [{value:'9600',label:'9600'},{value:'19200',label:'19200'},{value:'38400',label:'38400'},{value:'57600',label:'57600'},{value:'115200',label:'115200'}] },
  ], ['comm', 'rs485', 'modbus', 'uart'], { nominalVoltage: 5, maxVoltage: 5, typicalCurrentMa: 0.5 }, undefined, { vendor: 'Maxim Integrated', partNumber: 'MAX485', datasheetUrl: 'https://www.analog.com/en/products/max485.html', noteTr: 'Low-power RS-485 transceiver.', noteEn: 'Low-power RS-485 transceiver.' }),

  mk('pnp-2n2907', 'PNP Transistor 2N2907', '2N2907', 'passive', 60, 60, [
    pin('E','E', 12, 60, 'passive'),
    pin('B','B', 30, 60, 'passive'),
    pin('C','C', 48, 60, 'passive'),
  ], [], ['passive', 'transistor', 'pnp'], { nominalVoltage: 5, maxVoltage: 40, typicalCurrentMa: 0 }),

  mk('pmos-irf9540', 'P-Channel MOSFET IRF9540', 'IRF9540', 'passive', 60, 60, [
    pin('G','G', 12, 60, 'passive'),
    pin('D','D', 30, 60, 'passive'),
    pin('S','S', 48, 60, 'passive'),
  ], [], ['passive', 'mosfet', 'pmos'], { nominalVoltage: 5, maxVoltage: 100, typicalCurrentMa: 0 }),

  // Power Regulation & Protection
  mk('reg-lm7805', 'TI LM7805T 5V Linear Regulator', 'LM7805', 'power', 80, 80, [
    pin('IN','IN', 20, 80, 'power'),
    pin('GND','GND', 40, 80, 'gnd'),
    pin('OUT','OUT', 60, 80, 'power'),
  ], [], ['power', 'regulator', '7805', '5v'], { nominalVoltage: 5, maxVoltage: 35, typicalCurrentMa: 5 }),

  mk('reg-ams1117-33', 'AMS1117-3.3 LDO Regulator', 'AMS1117-3.3', 'power', 80, 70, [
    pin('GND','GND', 20, 70, 'gnd'),
    pin('OUT','OUT', 40, 70, 'power'),
    pin('IN','IN', 60, 70, 'power'),
  ], [], ['power', 'regulator', 'ldo', '3v3'], { nominalVoltage: 3.3, maxVoltage: 15, typicalCurrentMa: 5 }),

  mk('buck-lm2596', 'TI LM2596S DC-DC Buck Converter', 'LM2596 Buck', 'power', 140, 80, [
    pin('IN+','IN+', 0, 20, 'power'),
    pin('IN-','IN-', 0, 60, 'gnd'),
    pin('OUT+','OUT+', 140, 20, 'power'),
    pin('OUT-','OUT-', 140, 60, 'gnd'),
  ], [
    { key: 'vout', labelTr: 'Çıkış Gerilimi', labelEn: 'Output Voltage', kind: 'slider', min: 1.5, max: 24, step: 0.1, unit: 'V', defaultValue: 5.0 },
  ], ['power', 'buck', 'dcdc', 'lm2596'], { nominalVoltage: 5, maxVoltage: 40, typicalCurrentMa: 10 }),

  mk('diode-1n5819', '1N5819 Schottky Diode (40V 1A)', '1N5819', 'passive', 80, 40, [
    pin('A','A', 0, 20, 'passive'),
    pin('K','K', 80, 20, 'passive'),
  ], [], ['passive', 'diode', 'schottky'], { nominalVoltage: 5, maxVoltage: 40, typicalCurrentMa: 0 }),

  mk('diode-zener-5v1', '1N4733A 5.1V Zener Diode', '5.1V Zener', 'passive', 80, 40, [
    pin('A','A', 0, 20, 'passive'),
    pin('K','K', 80, 20, 'passive'),
  ], [
    { key: 'vz', labelTr: 'Zener Gerilimi (Vz)', labelEn: 'Zener Voltage (Vz)', kind: 'slider', min: 2.4, max: 15, step: 0.1, unit: 'V', defaultValue: 5.1 },
  ], ['passive', 'diode', 'zener', 'clamp'], { nominalVoltage: 5.1, maxVoltage: 15, typicalCurrentMa: 0 }),

  mk('fuse-500ma', '500mA Glass Cartridge Fuse', 'Fuse 500mA', 'power', 80, 40, [
    pin('P1','P1', 0, 20, 'passive'),
    pin('P2','P2', 80, 20, 'passive'),
  ], [
    { key: 'ratingMa', labelTr: 'Akım Limiti', labelEn: 'Fuse Rating', kind: 'slider', min: 50, max: 5000, step: 50, unit: 'mA', defaultValue: 500 },
  ], ['power', 'protection', 'fuse'], { nominalVoltage: 5, maxVoltage: 250, typicalCurrentMa: 0 }),

  mk('inductor-100uh', '100uH Power Inductor', '100uH L', 'passive', 80, 40, [
    pin('P1','P1', 0, 20, 'passive'),
    pin('P2','P2', 80, 20, 'passive'),
  ], [
    { key: 'inductanceUh', labelTr: 'Endüktans', labelEn: 'Inductance', kind: 'slider', min: 1, max: 10000, step: 1, unit: 'uH', defaultValue: 100 },
  ], ['passive', 'inductor', 'coil'], { nominalVoltage: 5, maxVoltage: 50, typicalCurrentMa: 0 }),

  // Logic & Analog ICs
  mk('ic-74hc00', 'TI SN74HC00N Quad NAND', '74HC00', 'logic', 120, 140, [
    pin('1A','1A', 0, 20, 'gpio'), pin('1B','1B', 0, 40, 'gpio'), pin('1Y','1Y', 0, 60, 'gpio'),
    pin('2A','2A', 0, 80, 'gpio'), pin('2B','2B', 0, 100, 'gpio'), pin('2Y','2Y', 0, 120, 'gpio'), pin('GND','GND', 0, 140, 'gnd'),
    pin('3Y','3Y', 120, 20, 'gpio'), pin('3A','3A', 120, 40, 'gpio'), pin('3B','3B', 120, 60, 'gpio'),
    pin('4Y','4Y', 120, 80, 'gpio'), pin('4A','4A', 120, 100, 'gpio'), pin('4B','4B', 120, 120, 'gpio'), pin('VCC','VCC', 120, 140, 'power'),
  ], [], ['logic', 'gate', 'nand', '74hc'], { nominalVoltage: 5, maxVoltage: 6, typicalCurrentMa: 4 }),

  mk('ic-74hc32', 'TI SN74HC32N Quad OR', '74HC32', 'logic', 120, 140, [
    pin('1A','1A', 0, 20, 'gpio'), pin('1B','1B', 0, 40, 'gpio'), pin('1Y','1Y', 0, 60, 'gpio'),
    pin('2A','2A', 0, 80, 'gpio'), pin('2B','2B', 0, 100, 'gpio'), pin('2Y','2Y', 0, 120, 'gpio'), pin('GND','GND', 0, 140, 'gnd'),
    pin('3Y','3Y', 120, 20, 'gpio'), pin('3A','3A', 120, 40, 'gpio'), pin('3B','3B', 120, 60, 'gpio'),
    pin('4Y','4Y', 120, 80, 'gpio'), pin('4A','4A', 120, 100, 'gpio'), pin('4B','4B', 120, 120, 'gpio'), pin('VCC','VCC', 120, 140, 'power'),
  ], [], ['logic', 'gate', 'or', '74hc'], { nominalVoltage: 5, maxVoltage: 6, typicalCurrentMa: 4 }),

  mk('ic-74hc86', 'TI SN74HC86N Quad XOR', '74HC86', 'logic', 120, 140, [
    pin('1A','1A', 0, 20, 'gpio'), pin('1B','1B', 0, 40, 'gpio'), pin('1Y','1Y', 0, 60, 'gpio'),
    pin('2A','2A', 0, 80, 'gpio'), pin('2B','2B', 0, 100, 'gpio'), pin('2Y','2Y', 0, 120, 'gpio'), pin('GND','GND', 0, 140, 'gnd'),
    pin('3Y','3Y', 120, 20, 'gpio'), pin('3A','3A', 120, 40, 'gpio'), pin('3B','3B', 120, 60, 'gpio'),
    pin('4Y','4Y', 120, 80, 'gpio'), pin('4A','4A', 120, 100, 'gpio'), pin('4B','4B', 120, 120, 'gpio'), pin('VCC','VCC', 120, 140, 'power'),
  ], [], ['logic', 'gate', 'xor', '74hc'], { nominalVoltage: 5, maxVoltage: 6, typicalCurrentMa: 4 }),

  mk('ic-74hc165', 'TI SN74HC165N 8-bit PISO Shift Reg', '74HC165', 'logic', 120, 160, [
    pin('VCC','VCC', 0, 20, 'power'), pin('GND','GND', 0, 40, 'gnd'), pin('SH_LD','SH_LD', 0, 60, 'gpio'),
    pin('CLK','CLK', 0, 80, 'gpio'), pin('CLK_INH','CLK_INH', 0, 100, 'gpio'), pin('SER','SER', 0, 120, 'gpio'), pin('QH','QH', 0, 140, 'gpio'),
    ...Array.from({ length: 8 }, (_, i) => pin(`D${i}`, `D${i}`, 120, 20 + i * 18, 'gpio')),
  ], [], ['logic', 'shift', 'piso', '74hc'], { nominalVoltage: 5, maxVoltage: 6, typicalCurrentMa: 8 }),

  mk('opamp-lm358', 'TI LM358N Dual Op-Amp', 'LM358N', 'logic', 100, 100, [
    pin('OUT1','OUT1', 0, 20, 'analog'), pin('IN1-','IN1-', 0, 40, 'analog'), pin('IN1+','IN1+', 0, 60, 'analog'), pin('GND','GND', 0, 80, 'gnd'),
    pin('VCC','VCC', 100, 20, 'power'), pin('OUT2','OUT2', 100, 40, 'analog'), pin('IN2-','IN2-', 100, 60, 'analog'), pin('IN2+','IN2+', 100, 80, 'analog'),
  ], [], ['logic', 'analog', 'opamp', 'comparator', 'lm358'], { nominalVoltage: 5, maxVoltage: 32, typicalCurrentMa: 1.5 }),

  mk('optocoupler-pc817', 'SHARP PC817X Optocoupler', 'PC817', 'logic', 80, 70, [
    pin('A','A', 0, 20, 'passive'), pin('K','K', 0, 50, 'passive'),
    pin('C','C', 80, 20, 'passive'), pin('E','E', 80, 50, 'passive'),
  ], [], ['logic', 'isolation', 'optocoupler', 'pc817'], { nominalVoltage: 5, maxVoltage: 35, typicalCurrentMa: 10 }),

  // Additional Actuator & Switch
  mk('laser-ky008', 'KY-008 650nm Laser Diode Module', 'KY-008 Laser', 'actuator', 100, 60, [
    pin('S','S', 20, 60, 'gpio'), pin('VCC','VCC', 50, 60, 'power'), pin('GND','GND', 80, 60, 'gnd'),
  ], [], ['actuator', 'laser', 'optics', 'ky008'], { nominalVoltage: 5, maxVoltage: 5.5, typicalCurrentMa: 25 }),

  mk('limit-switch', 'KW11-3Z Micro Limit Switch', 'Limit Switch', 'input', 90, 70, [
    pin('COM','COM', 20, 70, 'passive'), pin('NO','NO', 50, 70, 'passive'), pin('NC','NC', 80, 70, 'passive'),
  ], [
    { key: 'pressed', labelTr: 'Tetikli (Basılı)', labelEn: 'Actuated (Pressed)', kind: 'toggle', defaultValue: false },
  ], ['input', 'switch', 'limit', 'cnc'], { nominalVoltage: 5, maxVoltage: 125, typicalCurrentMa: 0 }),

  // Battery Packs, Solar PV, Charger, Audio & BLE (Wave 26)
  mk('battery-aa-pack', '4xAA 6V Alkaline Battery Pack', '4xAA 6V', 'power', 100, 70, [
    pin('+','+', 25, 0, 'power'), pin('-','-', 75, 0, 'gnd'),
  ], [
    { key: 'socPct', labelTr: 'Şarj Durumu (SoC)', labelEn: 'State of Charge (SoC)', kind: 'slider', min: 0, max: 100, step: 1, unit: '%', defaultValue: 100 },
    { key: 'capacityMah', labelTr: 'Kapasite', labelEn: 'Capacity', kind: 'slider', min: 500, max: 3000, step: 100, unit: 'mAh', defaultValue: 2400 },
  ], ['power', 'battery', 'aa', '6v'], { nominalVoltage: 6, maxVoltage: 6.32, typicalCurrentMa: 1500 }),

  mk('battery-lipo-3s', '3S 11.1V 2200mAh LiPo Pack', '3S LiPo', 'power', 110, 70, [
    pin('+','+', 25, 0, 'power'), pin('-','-', 85, 0, 'gnd'),
  ], [
    { key: 'socPct', labelTr: 'Şarj Durumu (SoC)', labelEn: 'State of Charge (SoC)', kind: 'slider', min: 0, max: 100, step: 1, unit: '%', defaultValue: 100 },
    { key: 'capacityMah', labelTr: 'Kapasite', labelEn: 'Capacity', kind: 'slider', min: 500, max: 5000, step: 100, unit: 'mAh', defaultValue: 2200 },
  ], ['power', 'battery', 'lipo', '11.1v', '3s'], { nominalVoltage: 11.1, maxVoltage: 12.6, typicalCurrentMa: 5000 }),

  mk('battery-cr2032', 'CR2032 3V Lithium Coin Cell', 'CR2032 3V', 'power', 60, 60, [
    pin('+','+', 15, 0, 'power'), pin('-','-', 45, 0, 'gnd'),
  ], [
    { key: 'socPct', labelTr: 'Şarj Durumu (SoC)', labelEn: 'State of Charge (SoC)', kind: 'slider', min: 0, max: 100, step: 1, unit: '%', defaultValue: 100 },
  ], ['power', 'battery', 'coin', 'cr2032', '3v'], { nominalVoltage: 3, maxVoltage: 3.1, typicalCurrentMa: 15 }),

  mk('solar-panel-6v', '6V 1W Monocrystalline Solar Panel', 'Solar 6V', 'power', 140, 90, [
    pin('+','+', 35, 90, 'power'), pin('-','-', 105, 90, 'gnd'),
  ], [
    { key: 'irradianceWm2', labelTr: 'Güneş Işınımı', labelEn: 'Solar Irradiance', kind: 'slider', min: 0, max: 1000, step: 25, unit: 'W/m²', defaultValue: 800 },
  ], ['power', 'solar', 'pv', 'renewable'], { nominalVoltage: 6, maxVoltage: 6.6, typicalCurrentMa: 170 }),

  mk('tp4056-charger', 'TP4056 1A Li-ion Charger Module', 'TP4056', 'power', 120, 70, [
    pin('IN+','IN+', 0, 20, 'power'), pin('IN-','IN-', 0, 50, 'gnd'),
    pin('B+','B+', 120, 15, 'power'), pin('B-','B-', 120, 35, 'gnd'),
    pin('OUT+','OUT+', 120, 50, 'power'), pin('OUT-','OUT-', 120, 65, 'gnd'),
  ], [], ['power', 'charger', 'tp4056', 'li-ion'], { nominalVoltage: 5, maxVoltage: 8, typicalCurrentMa: 1000 }),

  mk('speaker-8ohm', '8Ω 0.5W Dynamic Mini Speaker', '8Ω Speaker', 'actuator', 80, 80, [
    pin('+','+', 20, 80, 'gpio'), pin('-','-', 60, 80, 'gnd'),
  ], [], ['actuator', 'audio', 'speaker', 'sound'], { nominalVoltage: 5, maxVoltage: 5, typicalCurrentMa: 120 }),

  mk('ble-hm10', 'HM-10 CC2541 BLE 4.0 Module', 'HM-10 BLE', 'comm', 120, 80, [
    pin('VCC','VCC', 20, 0, 'power'), pin('GND','GND', 45, 0, 'gnd'),
    pin('TXD','TXD', 75, 0, 'uart_tx'), pin('RXD','RXD', 100, 0, 'uart_rx'),
    pin('STATE','STATE', 20, 80, 'gpio'), pin('BRK','BRK', 100, 80, 'gpio'),
  ], [
    { key: 'paired', labelTr: 'BLE Bağlı', labelEn: 'BLE Connected', kind: 'toggle', defaultValue: true },
  ], ['comm', 'ble', 'bluetooth', 'uart', 'hm10'], { nominalVoltage: 3.3, maxVoltage: 6, typicalCurrentMa: 15, baudRate: 9600 }),

  // Wave 40 — Extended Digital Logic & Power Analog Library
  mk('ic-74hc02', '74HC02 Quad 2-Input NOR', '74HC02', 'logic', 140, 70, [
    pin('1Y','1Y', 10, 0, 'gpio'), pin('1A','1A', 30, 0, 'gpio'), pin('1B','1B', 50, 0, 'gpio'),
    pin('2Y','2Y', 70, 0, 'gpio'), pin('2A','2A', 90, 0, 'gpio'), pin('2B','2B', 110, 0, 'gpio'), pin('GND','GND', 130, 0, 'gnd'),
    pin('VCC','VCC', 10, 70, 'power'), pin('4B','4B', 30, 70, 'gpio'), pin('4A','4A', 50, 70, 'gpio'),
    pin('4Y','4Y', 70, 70, 'gpio'), pin('3B','3B', 90, 70, 'gpio'), pin('3A','3A', 110, 70, 'gpio'), pin('3Y','3Y', 130, 70, 'gpio'),
  ], [], ['logic', 'ic', 'nor', 'gate', '74hc02'], { nominalVoltage: 5, maxVoltage: 5.5, typicalCurrentMa: 2 }),

  mk('ic-74hc74', '74HC74 Dual D Flip-Flop', '74HC74', 'logic', 160, 70, [
    pin('1CLR','1CLR', 15, 0, 'gpio'), pin('1D','1D', 38, 0, 'gpio'), pin('1CLK','1CLK', 61, 0, 'gpio'),
    pin('1PRE','1PRE', 84, 0, 'gpio'), pin('1Q','1Q', 107, 0, 'gpio'), pin('1Qn','1Q̄', 130, 0, 'gpio'), pin('GND','GND', 150, 0, 'gnd'),
    pin('VCC','VCC', 15, 70, 'power'), pin('2CLR','2CLR', 38, 70, 'gpio'), pin('2D','2D', 61, 70, 'gpio'),
    pin('2CLK','2CLK', 84, 70, 'gpio'), pin('2PRE','2PRE', 107, 70, 'gpio'), pin('2Q','2Q', 130, 70, 'gpio'), pin('2Qn','2Q̄', 150, 70, 'gpio'),
  ], [], ['logic', 'ic', 'flipflop', 'dff', '74hc74'], { nominalVoltage: 5, maxVoltage: 5.5, typicalCurrentMa: 3 }),

  mk('ic-cd4017', 'CD4017 Decade Counter (1-of-10)', 'CD4017', 'logic', 180, 70, [
    pin('Q0','Q0', 12, 0, 'gpio'), pin('Q1','Q1', 34, 0, 'gpio'), pin('Q2','Q2', 56, 0, 'gpio'), pin('Q3','Q3', 78, 0, 'gpio'),
    pin('Q4','Q4', 100, 0, 'gpio'), pin('Q5','Q5', 122, 0, 'gpio'), pin('Q6','Q6', 144, 0, 'gpio'), pin('GND','GND', 166, 0, 'gnd'),
    pin('VCC','VCC', 12, 70, 'power'), pin('RST','RST', 34, 70, 'gpio'), pin('CLK','CLK', 56, 70, 'gpio'), pin('EN','EN', 78, 70, 'gpio'),
    pin('CO','CO', 100, 70, 'gpio'), pin('Q9','Q9', 122, 70, 'gpio'), pin('Q8','Q8', 144, 70, 'gpio'), pin('Q7','Q7', 166, 70, 'gpio'),
  ], [], ['logic', 'ic', 'counter', 'decade', 'cd4017'], { nominalVoltage: 5, maxVoltage: 15, typicalCurrentMa: 2 }),

  mk('ic-74hc138', '74HC138 3-to-8 Line Decoder', '74HC138', 'logic', 180, 70, [
    pin('A0','A0', 12, 0, 'gpio'), pin('A1','A1', 34, 0, 'gpio'), pin('A2','A2', 56, 0, 'gpio'),
    pin('E1','E1', 78, 0, 'gpio'), pin('E2','E2', 100, 0, 'gpio'), pin('E3','E3', 122, 0, 'gpio'),
    pin('Y7','Y7', 144, 0, 'gpio'), pin('GND','GND', 166, 0, 'gnd'),
    pin('VCC','VCC', 12, 70, 'power'), pin('Y0','Y0', 34, 70, 'gpio'), pin('Y1','Y1', 56, 70, 'gpio'), pin('Y2','Y2', 78, 70, 'gpio'),
    pin('Y3','Y3', 100, 70, 'gpio'), pin('Y4','Y4', 122, 70, 'gpio'), pin('Y5','Y5', 144, 70, 'gpio'), pin('Y6','Y6', 166, 70, 'gpio'),
  ], [], ['logic', 'ic', 'decoder', 'demux', '74hc138'], { nominalVoltage: 5, maxVoltage: 5.5, typicalCurrentMa: 2 }),

  mk('diode-1n4007', '1N4007 1A 1000V Rectifier Diode', '1N4007', 'passive', 80, 30, [
    pin('A','A', 10, 15, 'passive'), pin('K','K', 70, 15, 'passive'),
  ], [], ['passive', 'diode', 'rectifier', '1n4007'], { nominalVoltage: 5, maxVoltage: 1000, typicalCurrentMa: 0 }),

  mk('bridge-rectifier', 'Full-Wave Bridge Rectifier (MB6S)', 'Bridge Rect', 'passive', 100, 60, [
    pin('AC1','~1', 20, 0, 'passive'), pin('AC2','~2', 80, 0, 'passive'),
    pin('+','+', 20, 60, 'power'), pin('-','-', 80, 60, 'gnd'),
  ], [], ['passive', 'diode', 'rectifier', 'bridge'], { nominalVoltage: 12, maxVoltage: 600, typicalCurrentMa: 0 }),

  mk('clock-gen', 'Digital Clock Generator', 'Clock Gen', 'logic', 90, 50, [
    pin('OUT','OUT', 70, 50, 'gpio'), pin('GND','GND', 20, 50, 'gnd'),
  ], [
    { key: 'freqHz', labelTr: 'Frekans', labelEn: 'Frequency', kind: 'slider', min: 0.5, max: 100, step: 0.5, unit: 'Hz', defaultValue: 2 },
    { key: 'voltage', labelTr: 'Genlik', labelEn: 'Amplitude', kind: 'slider', min: 1.8, max: 12, step: 0.1, unit: 'V', defaultValue: 5 },
  ], ['logic', 'clock', 'generator', 'square'], { nominalVoltage: 5, maxVoltage: 12, typicalCurrentMa: 1 }),

  mk('logic-probe', 'Digital Logic Probe (H/L/Z)', 'Logic Probe', 'logic', 80, 50, [
    pin('IN','IN', 20, 50, 'gpio'), pin('GND','GND', 60, 50, 'gnd'),
  ], [], ['logic', 'probe', 'indicator', 'debug'], { nominalVoltage: 5, maxVoltage: 12, typicalCurrentMa: 0.1 }),

  mk('ac-source', 'AC Function Generator (Sine/Sq/Tri)', 'Func Gen', 'power', 130, 70, [
    pin('+','+', 35, 70, 'passive'), pin('-','-', 95, 70, 'passive'),
  ], [
    { key: 'waveform', labelTr: 'Dalga Tipi', labelEn: 'Waveform', kind: 'select', options: [{ label: 'Sine', value: 'sine' }, { label: 'Square', value: 'square' }, { label: 'Triangle', value: 'triangle' }, { label: 'Sawtooth', value: 'sawtooth' }], defaultValue: 'sine' },
    { key: 'freqHz', labelTr: 'Frekans', labelEn: 'Frequency', kind: 'slider', min: 1, max: 500, step: 1, unit: 'Hz', defaultValue: 10 },
    { key: 'vPeak', labelTr: 'Tepe (Vpk)', labelEn: 'Peak (Vpk)', kind: 'slider', min: 0.5, max: 24, step: 0.5, unit: 'V', defaultValue: 5 },
    { key: 'dcOffset', labelTr: 'DC Ofset', labelEn: 'DC Offset', kind: 'slider', min: -12, max: 12, step: 0.5, unit: 'V', defaultValue: 0 },
  ], ['power', 'ac', 'sine', 'function', 'generator'], { nominalVoltage: 5, maxVoltage: 24, typicalCurrentMa: 0 }),
];

const DISPLAY_SPONSORS: Record<string, ComponentDefinition['sponsor']> = {
  led: { vendor: 'Kingbright', partNumber: 'WP7113ID', datasheetUrl: 'https://www.kingbright.com/attachments/file/psearch/00000000000000000000000000000000/WP7113ID.pdf', noteTr: 'Standart 5mm kırmızı LED, 20mA.', noteEn: 'Standard 5mm red LED, 20mA.' },
  'lcd-1602-i2c': { vendor: 'HD44780-compatible', partNumber: 'LCD1602-I2C', datasheetUrl: 'https://www.sparkfun.com/datasheets/LCD/HD44780.pdf', noteTr: '16x2 karakter LCD, PCF8574 I2C arka plan.', noteEn: '16x2 character LCD with PCF8574 I2C backpack.' },
  'oled-ssd1306': { vendor: 'Solomon Systech', partNumber: 'SSD1306', datasheetUrl: 'https://cdn-shop.adafruit.com/datasheets/SSD1306.pdf', noteTr: '128x64 OLED, I2C/SPI.', noteEn: '128x64 OLED, I2C/SPI.' },
  'servo-sg90': { vendor: 'TowerPro', partNumber: 'SG90', datasheetUrl: 'https://www.electronicoscaldas.com/datasheet/MG90S_Tower-Pro.pdf', noteTr: '9g mikro servo, 4.8-6V.', noteEn: '9g micro servo, 4.8-6V.' },
  'lora-sx1276': { vendor: 'Semtech', partNumber: 'SX1276', datasheetUrl: 'https://www.semtech.com/products/wireless-rf/lora-connect/sx1276', noteTr: 'LoRa transceiver 137-1020 MHz.', noteEn: 'LoRa transceiver 137-1020 MHz.' },
  'can-mcp2515': { vendor: 'Microchip', partNumber: 'MCP2515', datasheetUrl: 'https://www.microchip.com/en-us/product/mcp2515', noteTr: 'Stand-alone CAN 2.0B controller.', noteEn: 'Stand-alone CAN 2.0B controller.' },
  'rs485-max485': { vendor: 'Maxim Integrated', partNumber: 'MAX485', datasheetUrl: 'https://www.analog.com/en/products/max485.html', noteTr: 'Low-power RS-485 transceiver.', noteEn: 'Low-power RS-485 transceiver.' },
  'reg-lm7805': { vendor: 'Texas Instruments', partNumber: 'LM7805CT/NOPB', datasheetUrl: 'https://www.ti.com/lit/ds/symlink/lm340.pdf', noteTr: '5V 1.5A lineer voltaj regülatörü.', noteEn: '5V 1.5A linear voltage regulator.' },
  'reg-ams1117-33': { vendor: 'AMS', partNumber: 'AMS1117-3.3', datasheetUrl: 'http://www.advanced-monolithic.com/pdf/ds1117.pdf', noteTr: '3.3V 1A LDO regülatör.', noteEn: '3.3V 1A low-dropout regulator.' },
  'buck-lm2596': { vendor: 'Texas Instruments', partNumber: 'LM2596S-ADJ', datasheetUrl: 'https://www.ti.com/lit/ds/symlink/lm2596.pdf', noteTr: '150kHz 3A ayarlanabilir step-down regülatör.', noteEn: '150kHz 3A adjustable step-down regulator.' },
  'opamp-lm358': { vendor: 'Texas Instruments', partNumber: 'LM358N', datasheetUrl: 'https://www.ti.com/lit/ds/symlink/lm358.pdf', noteTr: 'Çift tek beslemeli işlemsel yükselteç.', noteEn: 'Dual single-supply operational amplifier.' },
  'optocoupler-pc817': { vendor: 'Sharp', partNumber: 'PC817X', datasheetUrl: 'https://global.sharp/products/device/lineup/data/pdf/datasheet/pc817x_e.pdf', noteTr: '5kVrms galvanik izolasyonlu optokuplör.', noteEn: '5kVrms galvanic isolation optocoupler.' },
};
for (const c of DISPLAYS_AND_ACTUATORS) {
  const s = DISPLAY_SPONSORS[c.type];
  if (s) c.sponsor = s;
}

export default DISPLAYS_AND_ACTUATORS;
