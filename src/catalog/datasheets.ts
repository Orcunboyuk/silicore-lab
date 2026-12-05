import type { ComponentDefinition } from '../types/catalog';
import { CATALOG_BY_TYPE } from './index';

export interface DatasheetSpecItem {
  labelTr: string;
  labelEn: string;
  value: string;
}

export interface DatasheetFormula {
  name: string;
  equation: string;
  noteTr: string;
  noteEn: string;
}

export interface DatasheetRegister {
  addr: string;
  name: string;
  access: 'R' | 'W' | 'R/W';
  descTr: string;
  descEn: string;
}

export interface ComponentDatasheet {
  type: string;
  manufacturer: string;
  partNumber: string;
  packageType: string;
  interfaceType: string;
  supplyVoltage: string;
  currentDraw: string;
  operatingTemp: string;
  summaryTr: string;
  summaryEn: string;
  keySpecs: DatasheetSpecItem[];
  formulas?: DatasheetFormula[];
  registers?: DatasheetRegister[];
  wiringTipsTr: string[];
  wiringTipsEn: string[];
  exampleCode?: string;
  officialRefUrl?: string;
}

type CuratedPartial = Omit<ComponentDatasheet, 'type'>;

const CURATED_DATASHEETS: Record<string, CuratedPartial> = {
  /* ======================== MCUs ======================== */
  'arduino-uno': {
    manufacturer: 'Microchip / Arduino',
    partNumber: 'ATmega328P-PU (Uno R3)',
    packageType: 'DIP-28 on Uno R3 PCB',
    interfaceType: 'UART / SPI / I2C (A4=SDA, A5=SCL)',
    supplyVoltage: '5.0 V logic (VIN 7–12 V, abs max 5.5 V I/O)',
    currentDraw: '45 mA active (max 40 mA/pin, 200 mA total VCC/GND)',
    operatingTemp: '-40 °C to +85 °C',
    summaryTr: '8-bit AVR RISC mimarili klasik geliştirme kartı. 16 MHz kristal, 32 KB Flash, 2 KB SRAM, 1 KB EEPROM, 14 dijital (6 PWM) ve 6 adet 10-bit ADC girişi içerir.',
    summaryEn: 'Classic 8-bit AVR RISC development board with 16 MHz crystal, 32 KB Flash, 2 KB SRAM, 1 KB EEPROM, 14 digital I/O (6 PWM) and 6 10-bit ADC channels.',
    keySpecs: [
      { labelTr: 'Mimari & Saat', labelEn: 'Architecture & Clock', value: 'AVR 8-bit · 16 MHz' },
      { labelTr: 'Bellek', labelEn: 'Memory', value: '32 KB Flash / 2 KB SRAM / 1 KB EEPROM' },
      { labelTr: 'ADC Çözünürlüğü', labelEn: 'ADC Resolution', value: '10-bit (0–1023 @ 5.0 V = 4.88 mV/LSB)' },
      { labelTr: 'PWM Pinleri', labelEn: 'PWM Pins', value: 'D3, D5, D6, D9, D10, D11 (490/980 Hz)' },
    ],
    wiringTipsTr: [
      'LED bağlarken her zaman 220–330 Ω seri akım sınırlama direnci kullanın.',
      '3.3 V I2C sensörlerde 5 V çekme direnci yerine 3.3 V lojik seviye kullanın.',
    ],
    wiringTipsEn: [
      'Always place a 220–330 Ω series resistor in line with LEDs.',
      'Use 3.3 V logic level shifting when interfacing non-5V-tolerant modules.',
    ],
    exampleCode: `void setup() {\n  pinMode(13, OUTPUT);\n  Serial.begin(115200);\n}\nvoid loop() {\n  digitalWrite(13, HIGH); delay(500);\n  digitalWrite(13, LOW);  delay(500);\n}`,
    officialRefUrl: 'https://ww1.microchip.com/downloads/en/DeviceDoc/ATmega48A-PA-88A-PA-168A-PA-328-P-DS-DS40002061B.pdf',
  },
  'arduino-mega': {
    manufacturer: 'Microchip / Arduino',
    partNumber: 'ATmega2560-16AU (Mega 2560 R3)',
    packageType: 'TQFP-100 on Mega PCB',
    interfaceType: '4× UART / SPI (D50-D53) / I2C (D20=SDA, D21=SCL)',
    supplyVoltage: '5.0 V logic (VIN 7–12 V)',
    currentDraw: '60 mA active (40 mA/pin, 200 mA/port group)',
    operatingTemp: '-40 °C to +85 °C',
    summaryTr: '54 dijital I/O (15 PWM), 16 analog giriş, 4 donanımsal UART ve 256 KB Flash belleğe sahip yüksek I/O kapasiteli AVR kartı.',
    summaryEn: 'High-I/O AVR board with 54 digital pins (15 PWM), 16 analog inputs, 4 hardware UARTs, and 256 KB Flash.',
    keySpecs: [
      { labelTr: 'Bellek', labelEn: 'Memory', value: '256 KB Flash / 8 KB SRAM / 4 KB EEPROM' },
      { labelTr: 'I2C Pinleri', labelEn: 'I2C Pins', value: 'D20 (SDA), D21 (SCL)' },
      { labelTr: 'SPI Pinleri', labelEn: 'SPI Pins', value: 'D50 (MISO), D51 (MOSI), D52 (SCK), D53 (SS)' },
    ],
    wiringTipsTr: ['I2C hatları Uno’dan farklı olarak D20/D21 pinlerindedir.'],
    wiringTipsEn: ['Unlike Uno, hardware I2C sits on D20 (SDA) and D21 (SCL).'],
    officialRefUrl: 'https://ww1.microchip.com/downloads/en/devicedoc/atmel-2549-8-bit-avr-microcontroller-atmega640-1280-1281-2560-2561_datasheet.pdf',
  },
  'esp32-devkit': {
    manufacturer: 'Espressif Systems',
    partNumber: 'ESP32-WROOM-32 (ESP32-D0WDQ6)',
    packageType: 'SMD Module on 38-pin DevKit',
    interfaceType: 'Wi-Fi 802.11 b/g/n · BT/BLE 4.2 · I2C (GPIO21/22) · SPI · UART',
    supplyVoltage: '3.3 V logic STRICT (abs max 3.6 V on GPIO; 5 V via VIN/USB)',
    currentDraw: '80–240 mA (Wi-Fi TX peak) · 10 µA deep sleep',
    operatingTemp: '-40 °C to +85 °C',
    summaryTr: 'Çift çekirdekli Xtensa LX6 240 MHz işlemci, entegre Wi-Fi/Bluetooth/BLE, 12-bit ADC (0–4095) ve 16 kanal LEDC PWM içeren IoT mikrodenetleyicisi.',
    summaryEn: 'Dual-core 240 MHz Xtensa LX6 IoT MCU with integrated Wi-Fi/BT/BLE, 12-bit ADC (0–4095), and 16-ch LEDC PWM.',
    keySpecs: [
      { labelTr: 'Çekirdek & Saat', labelEn: 'Core & Clock', value: 'Dual Xtensa LX6 · 240 MHz' },
      { labelTr: 'Bellek', labelEn: 'Memory', value: '4 MB Flash / 520 KB SRAM' },
      { labelTr: 'Lojik Seviye', labelEn: 'Logic Level', value: '3.3 V (5 V toleranslı DEĞİLDİR!)' },
      { labelTr: 'ADC', labelEn: 'ADC', value: '12-bit (0–4095 @ 3.3 V)' },
    ],
    wiringTipsTr: [
      'GPIO pinlerine asla doğrudan 5 V uygulamayın (ERC003 hatası / kalıcı hasar).',
      'Varsayılan I2C pinleri GPIO21 (SDA) ve GPIO22 (SCL)’dir.',
    ],
    wiringTipsEn: [
      'Never apply 5 V directly to ESP32 GPIOs (3.6 V absolute max).',
      'Default I2C pins are GPIO21 (SDA) and GPIO22 (SCL).',
    ],
    officialRefUrl: 'https://www.espressif.com/sites/default/files/documentation/esp32_datasheet_en.pdf',
  },
  'rpi-pico': {
    manufacturer: 'Raspberry Pi Ltd',
    partNumber: 'RP2040 (SC0915)',
    packageType: 'QFN-56 on 40-pin Pico PCB',
    interfaceType: '2× I2C (GP0/GP1) · 2× SPI · 2× UART · 8× PIO · 16× PWM',
    supplyVoltage: '3.3 V I/O (VSYS 1.8–5.5 V, VBUS 5 V)',
    currentDraw: '25–90 mA typical (12 mA max/pin)',
    operatingTemp: '-20 °C to +85 °C',
    summaryTr: 'Çift ARM Cortex-M0+ (133 MHz), 264 KB SRAM, 2 MB QSPI Flash ve 8 programlanabilir PIO durum makinesiyle MicroPython ve C/C++ destekli kart.',
    summaryEn: 'Dual ARM Cortex-M0+ (133 MHz) with 264 KB SRAM, 2 MB Flash, and 8 Programmable I/O (PIO) state machines.',
    keySpecs: [
      { labelTr: 'PWM Mimarisi', labelEn: 'PWM Architecture', value: '8 Slice × 2 Kanal (A/B), slice = (GP >> 1) & 7' },
      { labelTr: 'ADC', labelEn: 'ADC', value: '12-bit 500 kSPS (GP26–GP28 = ADC0–2)' },
      { labelTr: 'Lojik Seviye', labelEn: 'Logic Level', value: '3.3 V (abs max 3.6 V)' },
    ],
    wiringTipsTr: ['ADC girişleri yalnızca GP26 (A0), GP27 (A1) ve GP28 (A2) üzerindedir.'],
    wiringTipsEn: ['Analog inputs are exclusively on GP26 (ADC0), GP27 (ADC1), and GP28 (ADC2).'],
    officialRefUrl: 'https://datasheets.raspberrypi.com/rp2040/rp2040-datasheet.pdf',
  },
  'stm32-bluepill': {
    manufacturer: 'STMicroelectronics',
    partNumber: 'STM32F103C8T6',
    packageType: 'LQFP-48 on Blue Pill PCB',
    interfaceType: 'I2C1 (PB7=SDA, PB6=SCL) · SPI1 (PA5-PA7) · 3× USART · CAN',
    supplyVoltage: '3.3 V logic (5 V USB/5V pin -> onboard LDO)',
    currentDraw: '36 mA @ 72 MHz',
    operatingTemp: '-40 °C to +85 °C',
    summaryTr: '72 MHz ARM Cortex-M3 işlemci, 64 KB Flash, 20 KB SRAM, 12-bit 1 µs ADC ve yerleşik CAN 2.0B denetleyici.',
    summaryEn: '72 MHz ARM Cortex-M3 MCU with 64 KB Flash, 20 KB SRAM, 12-bit 1 µs ADC, and built-in CAN 2.0B controller.',
    keySpecs: [
      { labelTr: 'Çekirdek', labelEn: 'Core', value: 'ARM Cortex-M3 · 72 MHz' },
      { labelTr: 'I2C1', labelEn: 'I2C1', value: 'PB7 (SDA), PB6 (SCL)' },
      { labelTr: 'Dahili LED', labelEn: 'Onboard LED', value: 'PC13 (aktif-LOW)' },
    ],
    wiringTipsTr: ['I2C sensörleri PB7 (SDA) ve PB6 (SCL) pinlerine bağlayın; 3.3 V besleme kullanın.'],
    wiringTipsEn: ['Wire I2C peripherals to PB7 (SDA) and PB6 (SCL) on the 3.3 V rail.'],
    officialRefUrl: 'https://www.st.com/resource/en/datasheet/stm32f103c8.pdf',
  },

  /* ======================== SENSORS ======================== */
  dht22: {
    manufacturer: 'Aosong Electronics',
    partNumber: 'AM2302 / DHT22',
    packageType: '4-pin (3-pin breakout module)',
    interfaceType: 'Proprietary Single-Wire 40-bit Digital',
    supplyVoltage: '3.3 V – 6.0 V (typ 5.0 V)',
    currentDraw: '1.5 mA measuring / 50 µA standby',
    operatingTemp: '-40 °C to +80 °C',
    summaryTr: 'Kapasitif nem sensörü ve NTC termistörlü, fabrikada kalibre edilmiş 40-bit tek hatlı dijital sıcaklık/nem sensörü.',
    summaryEn: 'Factory-calibrated capacitive humidity & temperature sensor using a 40-bit single-wire digital frame.',
    keySpecs: [
      { labelTr: 'Sıcaklık Aralığı', labelEn: 'Temperature Range', value: '-40.0 to +80.0 °C (±0.5 °C, 0.1 °C res)' },
      { labelTr: 'Nem Aralığı', labelEn: 'Humidity Range', value: '0.0–100.0 %RH (±2 %RH, 0.1 % res)' },
      { labelTr: 'Örnekleme Hızı', labelEn: 'Sampling Period', value: '0.5 Hz (min 2 s arası)' },
    ],
    formulas: [
      {
        name: '40-Bit Frame Checksum',
        equation: 'Byte4 = (Byte0 + Byte1 + Byte2 + Byte3) & 0xFF',
        noteTr: 'Negatif sıcaklıkta Byte2 bit 7 (0x8000) işaret bitidir (sign-magnitude).',
        noteEn: 'Negative temperatures set bit 15 (0x8000) in sign-magnitude encoding.',
      },
    ],
    wiringTipsTr: ['DATA hattına 4.7 kΩ–10 kΩ pull-up direnci önerilir (modül üzerinde dahili bulunur).'],
    wiringTipsEn: ['A 4.7 kΩ–10 kΩ pull-up resistor on DATA is required (built into breakout PCBs).'],
    exampleCode: `#include <DHT.h>\nDHT dht(2, DHT22);\nvoid setup(){ Serial.begin(115200); dht.begin(); }\nvoid loop(){ Serial.println(dht.readTemperature()); delay(2000); }`,
    officialRefUrl: 'https://www.sparkfun.com/datasheets/Sensors/Temperature/DHT22.pdf',
  },
  dht11: {
    manufacturer: 'Aosong Electronics',
    partNumber: 'DHT11',
    packageType: '4-pin (3-pin breakout module)',
    interfaceType: 'Single-Wire 40-bit Digital',
    supplyVoltage: '3.3 V – 5.5 V',
    currentDraw: '2.5 mA max / 100 µA standby',
    operatingTemp: '0 °C to +50 °C',
    summaryTr: 'Ekonomik dijital sıcaklık ve nem sensörü; 1 °C / %1 RH tam sayı çözünürlüklüdür.',
    summaryEn: 'Low-cost digital temperature & humidity sensor with 1 °C / 1 %RH integer resolution.',
    keySpecs: [
      { labelTr: 'Sıcaklık Aralığı', labelEn: 'Temperature Range', value: '0–50 °C (±2 °C, 1 °C res)' },
      { labelTr: 'Nem Aralığı', labelEn: 'Humidity Range', value: '20–90 %RH (±5 %RH, 1 % res)' },
      { labelTr: 'Örnekleme Hızı', labelEn: 'Sampling Rate', value: '1 Hz (min 1 s)' },
    ],
    wiringTipsTr: ['0 °C altı veya %20 altı nemde ölçüm sınır dışına çıkar (TEMP_RANGE / HUM_RANGE).'],
    wiringTipsEn: ['Readings clamp outside 0–50 °C or 20–90 %RH.'],
    officialRefUrl: 'https://www.mouser.com/datasheet/2/758/DHT11-Technical-Data-Sheet-Translated-Version-1143054.pdf',
  },
  bme280: {
    manufacturer: 'Bosch Sensortec',
    partNumber: 'BME280',
    packageType: '8-pin Metal-Lid LGA (2.5×2.5 mm)',
    interfaceType: 'I2C (0x76 / 0x77) & SPI (up to 10 MHz)',
    supplyVoltage: '1.71 V – 3.6 V (typ 3.3 V)',
    currentDraw: '0.5 mA peak / 3.6 µA @ 1 Hz forced mode',
    operatingTemp: '-40 °C to +85 °C',
    summaryTr: 'Yüksek hassasiyetli barometrik basınç, nem ve sıcaklık MEMS sensörü. 20-bit basınç/sıcaklık, 16-bit nem ADC ve fabrika kalibrasyon EEPROM registerları içerir.',
    summaryEn: 'Precision combined humidity, pressure, and temperature MEMS sensor with 20-bit T/P ADC, 16-bit H ADC, and factory NVM calibration registers.',
    keySpecs: [
      { labelTr: 'Basınç Aralığı', labelEn: 'Pressure Range', value: '300 – 1100 hPa (±1.0 hPa, 0.18 Pa RMS)' },
      { labelTr: 'Sıcaklık / Nem', labelEn: 'Temp / Humidity', value: '-40..+85 °C (±1 °C) / 0–100 %RH (±3 %)' },
      { labelTr: 'Chip ID (0xD0)', labelEn: 'Chip ID (0xD0)', value: '0x60 (BME280) · 0x58 (BMP280)' },
    ],
    formulas: [
      {
        name: 'Barometric Altitude',
        equation: 'h = 44330 * (1 - (P / P0)^0.1903)',
        noteTr: 'P0 = 1013.25 hPa deniz seviyesi referans basıncı.',
        noteEn: 'With sea-level reference pressure P0 = 1013.25 hPa.',
      },
    ],
    registers: [
      { addr: '0x88–0x9F', name: 'calib00..25', access: 'R', descTr: 'dig_T1..3 ve dig_P1..9 (Little-Endian)', descEn: 'dig_T1..3 & dig_P1..9 calibration (Little-Endian)' },
      { addr: '0xD0', name: 'id', access: 'R', descTr: 'Çip kimliği (0x60)', descEn: 'Chip ID (0x60)' },
      { addr: '0xF2', name: 'ctrl_hum', access: 'R/W', descTr: 'Nem örnekleme ayarı', descEn: 'Humidity oversampling control' },
      { addr: '0xF4', name: 'ctrl_meas', access: 'R/W', descTr: 'Sıcaklık/Basınç örnekleme + mod', descEn: 'Temp/Pressure oversampling & mode' },
      { addr: '0xF7–0xF9', name: 'press_msb..xlsb', access: 'R', descTr: '20-bit ham basınç ADC', descEn: '20-bit raw pressure ADC' },
      { addr: '0xFA–0xFC', name: 'temp_msb..xlsb', access: 'R', descTr: '20-bit ham sıcaklık ADC', descEn: '20-bit raw temperature ADC' },
      { addr: '0xFD–0xFE', name: 'hum_msb..lsb', access: 'R', descTr: '16-bit ham nem ADC', descEn: '16-bit raw humidity ADC' },
    ],
    wiringTipsTr: ['SDO pinini GND’ye bağlamak I2C adresini 0x76, VDDIO’ya bağlamak 0x77 yapar.'],
    wiringTipsEn: ['Tie SDO to GND for I2C address 0x76, or VDDIO for 0x77.'],
    exampleCode: `#include <Adafruit_BME280.h>\nAdafruit_BME280 bme;\nvoid setup(){ Serial.begin(115200); bme.begin(0x76); }\nvoid loop(){ Serial.println(bme.readTemperature()); Serial.println(bme.readPressure()/100.0); delay(1000); }`,
    officialRefUrl: 'https://www.bosch-sensortec.com/media/boschsensortec/downloads/datasheets/bst-bme280-ds002.pdf',
  },
  ds18b20: {
    manufacturer: 'Analog Devices / Maxim',
    partNumber: 'DS18B20',
    packageType: 'TO-92 / Waterproof Probe',
    interfaceType: '1-Wire (Family Code 0x28, 64-bit ROM)',
    supplyVoltage: '3.0 V – 5.5 V (parasitic mode supported)',
    currentDraw: '1.5 mA active conversion / 1 µA idle',
    operatingTemp: '-55 °C to +125 °C',
    summaryTr: 'Tek hat 1-Wire protokolü ve benzersiz 64-bit ROM adresiyle aynı hatta onlarca bağlanabilen 12-bit dijital termometre.',
    summaryEn: 'Programmable 9–12-bit 1-Wire digital thermometer with unique 64-bit serial ROM and CRC-8 verification.',
    keySpecs: [
      { labelTr: 'Çözünürlük', labelEn: 'Resolution', value: '12-bit = 0.0625 °C/LSB (750 ms conv)' },
      { labelTr: 'Doğruluk', labelEn: 'Accuracy', value: '±0.5 °C (-10 °C to +85 °C)' },
      { labelTr: 'CRC Polinomu', labelEn: 'CRC Polynomial', value: 'x⁸ + x⁵ + x⁴ + 1 (0x8C reflected)' },
    ],
    formulas: [
      {
        name: '12-bit Signed Temperature',
        equation: 'T(°C) = int16(scratchpad[1]<<8 | scratchpad[0]) * 0.0625',
        noteTr: 'Scratchpad Byte 8, ilk 8 baytın Dallas CRC-8 doğrulamasıdır.',
        noteEn: 'Scratchpad byte 8 holds the Dallas/Maxim CRC-8 over bytes 0..7.',
      },
    ],
    wiringTipsTr: ['DQ (DATA) ile VCC arasına 4.7 kΩ pull-up direnci bağlayın.'],
    wiringTipsEn: ['Install a 4.7 kΩ pull-up resistor between DQ and VCC.'],
    officialRefUrl: 'https://www.analog.com/media/en/technical-documentation/data-sheets/ds18b20.pdf',
  },
  'ntc-thermistor': {
    manufacturer: 'Vishay / Generic',
    partNumber: 'NTC 10kΩ B3950',
    packageType: 'Radial Epoxy Bead (2-pin)',
    interfaceType: 'Passive Analog (Voltage Divider)',
    supplyVoltage: 'Up to 50 V (self-heating limited)',
    currentDraw: '< 0.5 mA recommended',
    operatingTemp: '-40 °C to +125 °C',
    summaryTr: 'Sıcaklık arttıkça direnci üstel olarak azalan negatif sıcaklık katsayılı termistör (25 °C’de 10 kΩ, B = 3950 K).',
    summaryEn: 'Negative Temperature Coefficient thermistor (10 kΩ at 25 °C, Beta = 3950 K) for voltage-divider temperature sensing.',
    keySpecs: [
      { labelTr: 'R₀ (25 °C)', labelEn: 'R₀ (25 °C)', value: '10,000 Ω (±1%)' },
      { labelTr: 'Beta Sabiti', labelEn: 'Beta Constant', value: '3950 K (25/50 °C)' },
    ],
    formulas: [
      {
        name: 'Steinhart-Hart Beta Equation',
        equation: 'R(T) = R0 * exp(B * (1/(T+273.15) - 1/298.15))',
        noteTr: '10 kΩ sabit dirençle gerilim bölücü kurularak ADC’den okunur.',
        noteEn: 'Read via ADC in a voltage divider paired with a fixed 10 kΩ resistor.',
      },
    ],
    wiringTipsTr: ['5V — 10kΩ — (ADC pini) — NTC — GND topolojisi kullanın.'],
    wiringTipsEn: ['Wire as 5V — 10kΩ — (ADC) — NTC — GND voltage divider.'],
  },
  hcsr04: {
    manufacturer: 'Elecfreaks / Generic',
    partNumber: 'HC-SR04',
    packageType: '4-pin 40 kHz Ultrasonic Module',
    interfaceType: 'Digital Pulse (TRIG 10 µs -> ECHO width)',
    supplyVoltage: '5.0 V DC (±0.5 V)',
    currentDraw: '15 mA working / < 2 mA quiescent',
    operatingTemp: '-15 °C to +70 °C',
    summaryTr: '40 kHz ultrasonik darbe gönderip yankı süresini (µs) ölçen temassız mesafe sensörü (2–400 cm).',
    summaryEn: '40 kHz ultrasonic ranging module measuring round-trip echo pulse width across 2–400 cm.',
    keySpecs: [
      { labelTr: 'Ölçüm Aralığı', labelEn: 'Range', value: '2 cm – 400 cm (±3 mm resolution)' },
      { labelTr: 'Tetik Darbesi', labelEn: 'Trigger Pulse', value: '≥ 10 µs HIGH on TRIG' },
      { labelTr: 'Ölçüm Açısı', labelEn: 'Beam Angle', value: '15° cone' },
    ],
    formulas: [
      {
        name: 'Temperature-Compensated Speed of Sound',
        equation: 'c = 331.3 + 0.606 * T_C [m/s] ;  d(cm) = (echo_us * c) / 20000',
        noteTr: '20 °C’de c = 343.4 m/s → 1 cm ≈ 58.24 µs gidiş-dönüş süresi.',
        noteEn: 'At 20 °C, c = 343.4 m/s giving ~58.24 µs per cm round-trip.',
      },
    ],
    wiringTipsTr: ['3.3 V MCU’larda (ESP32/Pico) 5 V ECHO çıkışına 1kΩ/2kΩ gerilim bölücü ekleyin.'],
    wiringTipsEn: ['Use a 1kΩ/2kΩ voltage divider on ECHO when connecting to 3.3 V MCUs.'],
    officialRefUrl: 'https://cdn.sparkfun.com/datasheets/Sensors/Proximity/HCSR04.pdf',
  },
  mpu6050: {
    manufacturer: 'TDK InvenSense',
    partNumber: 'MPU-6050 (GY-521)',
    packageType: 'QFN-24 on GY-521 Breakout',
    interfaceType: 'I2C 400 kHz (0x68 AD0=LOW, 0x69 AD0=HIGH)',
    supplyVoltage: '2.375 V – 3.46 V (GY-521 onboard LDO accepts 5 V)',
    currentDraw: '3.9 mA (all 6 axes + DMP active)',
    operatingTemp: '-40 °C to +85 °C',
    summaryTr: '3 eksenli MEMS ivmeölçer (±2/4/8/16 g), 3 eksenli jiroskop (±250/500/1000/2000 °/s) ve 16-bit ADC içeren 6 eksenli hareket işlemcisi.',
    summaryEn: '6-axis MotionTracking IMU combining 3-axis accelerometer, 3-axis gyroscope, digital temperature sensor, and 16-bit ADCs.',
    keySpecs: [
      { labelTr: 'İvme Hassasiyeti', labelEn: 'Accel Sensitivity', value: '±2g: 16384 · ±4g: 8192 · ±8g: 4096 · ±16g: 2048 LSB/g' },
      { labelTr: 'Jiroskop Hassasiyeti', labelEn: 'Gyro Sensitivity', value: '±250°/s: 131 · ±500: 65.5 · ±1000: 32.8 · ±2000: 16.4 LSB/(°/s)' },
      { labelTr: 'WHO_AM_I (0x75)', labelEn: 'WHO_AM_I (0x75)', value: '0x68' },
    ],
    formulas: [
      {
        name: 'Die Temperature',
        equation: 'T(°C) = int16(TEMP_OUT) / 340.0 + 36.53',
        noteTr: '0x41 (H) ve 0x42 (L) big-endian işaretli 16-bit register.',
        noteEn: 'Signed 16-bit big-endian reading from registers 0x41–0x42.',
      },
      {
        name: 'Acceleration in g (±2g default)',
        equation: 'a_g = int16(ACCEL_OUT) / 16384.0',
        noteTr: 'Düz masada az ≈ +16384 (+1.00 g) okunur.',
        noteEn: 'Resting flat yields az ≈ +16384 (+1.00 g).',
      },
    ],
    registers: [
      { addr: '0x1B', name: 'GYRO_CONFIG', access: 'R/W', descTr: 'FS_SEL[4:3] jiroskop aralığı', descEn: 'Gyro full-scale range FS_SEL[4:3]' },
      { addr: '0x1C', name: 'ACCEL_CONFIG', access: 'R/W', descTr: 'AFS_SEL[4:3] ivmeölçer aralığı', descEn: 'Accel full-scale range AFS_SEL[4:3]' },
      { addr: '0x3B–0x40', name: 'ACCEL_X/Y/ZOUT', access: 'R', descTr: '16-bit BE X/Y/Z ivme', descEn: '16-bit BE X/Y/Z acceleration' },
      { addr: '0x41–0x42', name: 'TEMP_OUT', access: 'R', descTr: '16-bit BE çip sıcaklığı', descEn: '16-bit BE temperature' },
      { addr: '0x43–0x48', name: 'GYRO_X/Y/ZOUT', access: 'R', descTr: '16-bit BE X/Y/Z açısal hız', descEn: '16-bit BE X/Y/Z angular rate' },
      { addr: '0x6B', name: 'PWR_MGMT_1', access: 'R/W', descTr: 'Uyku bitini (0x00) temizleyip uyandırın', descEn: 'Write 0x00 to clear SLEEP bit' },
      { addr: '0x75', name: 'WHO_AM_I', access: 'R', descTr: 'Sabit 0x68', descEn: 'Returns 0x68' },
    ],
    wiringTipsTr: ['İlk açılışta PWR_MGMT_1 (0x6B) registerına 0x00 yazarak uyku modundan çıkarın.'],
    wiringTipsEn: ['Write 0x00 to PWR_MGMT_1 (0x6B) on startup to wake from sleep mode.'],
    officialRefUrl: 'https://invensense.tdk.com/wp-content/uploads/2015/02/MPU-6000-Datasheet1.pdf',
  },
  ina219: {
    manufacturer: 'Texas Instruments',
    partNumber: 'INA219B',
    packageType: 'SOT23-8 / SOIC-8 Breakout (0.1 Ω Shunt)',
    interfaceType: 'I2C (0x40–0x4F, 16-bit Big-Endian Word Registers)',
    supplyVoltage: '3.0 V – 5.5 V (Bus sense 0–26 V)',
    currentDraw: '1.0 mA max',
    operatingTemp: '-40 °C to +125 °C',
    summaryTr: 'Yüksek taraf (high-side) 0–26 V gerilim, şönt akım (±3.2 A @ 0.1 Ω) ve güç ölçen 12-bit I2C güç monitörü.',
    summaryEn: 'Bidirectional high-side current/voltage/power monitor over I2C with 0–26 V bus range and 12-bit ADC.',
    keySpecs: [
      { labelTr: 'Bus Gerilimi', labelEn: 'Bus Voltage', value: '0–26 V · 4 mV/LSB (bits [15:3])' },
      { labelTr: 'Şönt Gerilimi', labelEn: 'Shunt Voltage', value: '±320 mV · 10 µV/LSB (±3.2 A @ 0.1 Ω)' },
      { labelTr: 'Doğruluk', labelEn: 'Accuracy', value: '±0.5% max over temp (INA219B)' },
    ],
    formulas: [
      {
        name: 'Bus Voltage Decode',
        equation: 'V_bus = (reg0x02 >> 3) * 0.004 [V]',
        noteTr: 'Bit 1 = CNVR (Conversion Ready), Bit 0 = OVF (Overflow).',
        noteEn: 'Bit 1 is CNVR (Conversion Ready); bit 0 is Math Overflow.',
      },
    ],
    registers: [
      { addr: '0x00', name: 'CONFIG', access: 'R/W', descTr: 'Ölçüm aralığı ve ortalama (varsayılan 0x399F)', descEn: 'Range, PGA gain, ADC averaging (default 0x399F)' },
      { addr: '0x01', name: 'SHUNT_V', access: 'R', descTr: 'Şönt gerilimi (10 µV/LSB)', descEn: 'Shunt voltage (10 µV/LSB)' },
      { addr: '0x02', name: 'BUS_V', access: 'R', descTr: 'Bus gerilimi [15:3] (4 mV/LSB)', descEn: 'Bus voltage [15:3] (4 mV/LSB)' },
      { addr: '0x03', name: 'POWER', access: 'R', descTr: 'Hesaplanan güç', descEn: 'Computed power register' },
      { addr: '0x04', name: 'CURRENT', access: 'R', descTr: 'Hesaplanan akım', descEn: 'Computed current register' },
      { addr: '0x05', name: 'CALIB', access: 'R/W', descTr: 'Akım kalibrasyon katsayısı', descEn: 'Calibration register' },
    ],
    wiringTipsTr: ['VIN+ kaynağa, VIN- yüke seri bağlanır; GND ölçüm referansı olarak MCU ile ortak olmalıdır.'],
    wiringTipsEn: ['Wire VIN+ to supply and VIN- to load in series; share GND with MCU.'],
    officialRefUrl: 'https://www.ti.com/lit/ds/symlink/ina219.pdf',
  },
  'sht31-temp-hum': {
    manufacturer: 'Sensirion',
    partNumber: 'SHT31-DIS-B',
    packageType: 'DFN-8 (2.5×2.5 mm) Breakout',
    interfaceType: 'I2C up to 1 MHz (0x44 ADR=LOW, 0x45 ADR=HIGH)',
    supplyVoltage: '2.15 V – 5.5 V',
    currentDraw: '0.6 mA measuring / 0.2 µA sleep',
    operatingTemp: '-40 °C to +125 °C',
    summaryTr: '±0.2 °C sıcaklık ve ±2 %RH nem doğruluğuna sahip, CRC-8 korumalı endüstriyel I2C sensörü.',
    summaryEn: 'High-accuracy ±0.2 °C / ±2 %RH digital I2C sensor with 16-bit output and Sensirion CRC-8 checksums.',
    keySpecs: [
      { labelTr: 'Ölçüm Komutu', labelEn: 'Single-Shot Command', value: '0x2C06 (High repeatability, clock stretch)' },
      { labelTr: 'CRC-8', labelEn: 'CRC-8', value: 'Poly 0x31, Init 0xFF (6-byte read: T_H,T_L,CRC,H_H,H_L,CRC)' },
    ],
    formulas: [
      {
        name: 'Temperature & Humidity Conversion',
        equation: 'T = -45 + 175 * (rawT / 65535) ;  RH = 100 * (rawH / 65535)',
        noteTr: 'Sensirion SHT3x Datasheet Bölüm 4.13 dönüşüm formülleri.',
        noteEn: 'Sensirion SHT3x Datasheet Section 4.13 conversion formulas.',
      },
    ],
    wiringTipsTr: ['0x2C06 komutunu gönderip 6 bayt okuyun; 3. ve 6. bayt CRC-8 kontrolüdür.'],
    wiringTipsEn: ['Send 2-byte command 0x2C06 and read 6 bytes including CRC-8 bytes.'],
    officialRefUrl: 'https://sensirion.com/media/documents/213E6A3B/63A5A569/Datasheet_SHT3x_DIS.pdf',
  },
  bh1750: {
    manufacturer: 'ROHM Semiconductor',
    partNumber: 'BH1750FVI',
    packageType: 'WSOF6I Breakout',
    interfaceType: 'I2C (0x23 ADDR=LOW, 0x5C ADDR=HIGH)',
    supplyVoltage: '2.4 V – 3.6 V (module LDO accepts 5 V)',
    currentDraw: '120 µA active / 0.01 µA power-down',
    operatingTemp: '-40 °C to +85 °C',
    summaryTr: 'İnsan gözü spektral tepkisine yakın 16-bit doğrudan Lux çıktılı dijital ortam ışığı sensörü (1–65535 lx).',
    summaryEn: '16-bit digital ambient light sensor with direct lux output (1–65535 lx) matching human eye photopic response.',
    keySpecs: [
      { labelTr: 'Aralık & Çözünürlük', labelEn: 'Range & Res', value: '1 – 65535 lx · 1 lx (H-Res Mode 0x10)' },
    ],
    formulas: [
      {
        name: 'Lux Conversion',
        equation: 'Lux = ((byte0 << 8) | byte1) / 1.2',
        noteTr: 'ROHM BH1750FVI Datasheet: ham 16-bit değer 1.2’ye bölünür.',
        noteEn: 'Divide big-endian 16-bit raw reading by 1.2 per ROHM datasheet.',
      },
    ],
    wiringTipsTr: ['0x10 (Continuous H-Res Mode) komutunu yazıp 120 ms sonra 2 bayt okuyun.'],
    wiringTipsEn: ['Write 0x10 (Continuous H-Res Mode), then read 2 big-endian bytes.'],
    officialRefUrl: 'https://www.mouser.com/datasheet/2/348/bh1750fvi-e-186247.pdf',
  },
  hmc5883l: {
    manufacturer: 'Honeywell',
    partNumber: 'HMC5883L (GY-273)',
    packageType: '16-pin LPCC Breakout',
    interfaceType: 'I2C 400 kHz (0x1E)',
    supplyVoltage: '2.16 V – 3.6 V',
    currentDraw: '100 µA active',
    operatingTemp: '-30 °C to +85 °C',
    summaryTr: '3 eksenli anizotropik manyetorezistif (AMR) dijital pusula / manyetometre.',
    summaryEn: '3-axis anisotropic magnetoresistive (AMR) digital compass IC with 12-bit ADC.',
    keySpecs: [
      { labelTr: 'Veri Sırası', labelEn: 'Output Order', value: 'X (0x03–04), Z (0x05–06), Y (0x07–08) Big-Endian' },
      { labelTr: 'Kimlik (0x0A–0C)', labelEn: 'ID Regs', value: "'H' (0x48), '4' (0x34), '3' (0x33)" },
    ],
    registers: [
      { addr: '0x00', name: 'CRA', access: 'R/W', descTr: 'Konfigürasyon A (örnekleme/ortalama)', descEn: 'Configuration Register A' },
      { addr: '0x01', name: 'CRB', access: 'R/W', descTr: 'Kazanç ayarı (varsayılan ±1.3 Ga)', descEn: 'Gain configuration (±1.3 Ga default)' },
      { addr: '0x02', name: 'MODE', access: 'R/W', descTr: '0x00 Sürekli ölçüm modu', descEn: 'Mode register (0x00 = continuous)' },
      { addr: '0x03–0x08', name: 'DATA_X/Z/Y', access: 'R', descTr: '16-bit BE manyetik alan (X, Z, Y)', descEn: '16-bit BE magnetic output (X, Z, Y order)' },
      { addr: '0x0A–0x0C', name: 'ID_A/B/C', access: 'R', descTr: 'ASCII "H43"', descEn: 'ASCII "H43"' },
    ],
    wiringTipsTr: ['Veri registerları X, Z, Y sırasındadır (X, Y, Z değil!); heading = atan2(y, x).'],
    wiringTipsEn: ['Note output register order is X, Z, Y (not X, Y, Z); heading = atan2(y, x).'],
  },
  'hx711-loadcell': {
    manufacturer: 'Avia Semiconductor',
    partNumber: 'HX711',
    packageType: 'SOP-16 Breakout',
    interfaceType: '2-Wire Serial (DT/DOUT + SCK)',
    supplyVoltage: '2.6 V – 5.5 V',
    currentDraw: '1.6 mA active / < 1 µA power-down',
    operatingTemp: '-40 °C to +85 °C',
    summaryTr: 'Wheatstone köprülü yük hücreleri için dahili 128×/64×/32× kazançlı 24-bit Delta-Sigma ADC.',
    summaryEn: '24-bit precision Delta-Sigma ADC with selectable 128×/64×/32× PGA designed for bridge load cells.',
    keySpecs: [
      { labelTr: 'Çözünürlük', labelEn: 'Resolution', value: '24-bit Two’s Complement (-8,388,608 .. +8,388,607)' },
      { labelTr: 'Veri Hızı', labelEn: 'Output Rate', value: '10 SPS or 80 SPS (RATE pin)' },
    ],
    formulas: [
      {
        name: 'Linear Weight Calibration',
        equation: 'grams = (raw24 - tareOffset) / scaleFactor',
        noteTr: '25., 26. veya 27. SCK darbesi sonraki dönüşüm kazancını (128/32/64) seçer.',
        noteEn: '25, 26, or 27 SCK pulses select gain 128 (Ch A), 32 (Ch B), or 64 (Ch A).',
      },
    ],
    wiringTipsTr: ['SCK pini 60 µs’den uzun HIGH kalırsa çip uyku moduna geçer.'],
    wiringTipsEn: ['Holding SCK HIGH for > 60 µs puts HX711 into power-down mode.'],
  },
  'acs712-current': {
    manufacturer: 'Allegro MicroSystems',
    partNumber: 'ACS712ELC-20A',
    packageType: 'SOIC-8 (2.1 kVRMS Isolation)',
    interfaceType: 'Analog Output (OUT)',
    supplyVoltage: '5.0 V DC (4.5–5.5 V)',
    currentDraw: '10–13 mA',
    operatingTemp: '-40 °C to +85 °C',
    summaryTr: '2.1 kV galvanik izolasyonlu çift yönlü Hall etkili AC/DC akım sensörü (5A / 20A / 30A varyantları).',
    summaryEn: 'Galvanically isolated (2.1 kVRMS) bidirectional Hall-effect AC/DC current sensor.',
    keySpecs: [
      { labelTr: 'Sıfır Akım Çıkışı', labelEn: 'Zero-Current Output', value: 'VCC / 2 (2.50 V @ 5 V)' },
      { labelTr: 'Hassasiyet', labelEn: 'Sensitivity', value: '5A: 185 mV/A · 20A: 100 mV/A · 30A: 66 mV/A' },
    ],
    formulas: [
      {
        name: 'Current Transfer Function',
        equation: 'V_out = VCC/2 + I * S  =>  I(A) = (V_out - 2.5) / 0.100 (20A)',
        noteTr: 'Pozitif ve negatif yönlü akımlar 2.5 V etrafında simetrik ölçülür.',
        noteEn: 'Bidirectional current swings symmetrically around VCC/2.',
      },
    ],
    wiringTipsTr: ['3.3 V MCU ADC’sine bağlarken 5 V çıkışın 3.3 V’u aşmamasına dikkat edin.'],
    wiringTipsEn: ['Scale output voltage before feeding into a 3.3 V ADC input.'],
  },
  'mq2-gas': {
    manufacturer: 'Hanwei Electronics',
    partNumber: 'MQ-2',
    packageType: '4-pin SnO₂ Gas Module (LM393 Comparator)',
    interfaceType: 'Analog (AO) + Threshold Digital (DO, Active-LOW)',
    supplyVoltage: '5.0 V ± 0.1 V (Heater 800 mW)',
    currentDraw: '~160 mA (heating coil)',
    operatingTemp: '-20 °C to +50 °C',
    summaryTr: 'LPG, propan, metan, hidrojen ve duman algılayan SnO₂ yarı iletken gaz sensörü (300–10000 ppm).',
    summaryEn: 'Tin-dioxide (SnO₂) semiconductor gas sensor detecting LPG, propane, methane, H₂, and smoke (300–10000 ppm).',
    keySpecs: [
      { labelTr: 'Algılama Aralığı', labelEn: 'Detection Range', value: '300 – 10,000 ppm' },
      { labelTr: 'DO Çıkışı', labelEn: 'DO Output', value: 'Aktif-LOW (ppm ≥ eşik ise DO = LOW)' },
    ],
    formulas: [
      {
        name: 'Sensor Resistance & Divider',
        equation: 'Rs = R0 * (ppm / 100)^(-0.7) ;  V_AO = VCC * RL / (RL + Rs)',
        noteTr: 'Gaz konsantrasyonu arttıkça Rs düşer, AO gerilimi yükselir.',
        noteEn: 'Higher gas concentration lowers Rs, increasing AO voltage.',
      },
    ],
    wiringTipsTr: ['Isıtıcı akımı ~160 mA olduğundan birden fazla MQ sensörü için harici 5 V güç kaynağı kullanın.'],
    wiringTipsEn: ['Heater draws ~160 mA; power multiple MQ modules from an external 5 V supply.'],
  },
  ldr: {
    manufacturer: 'Generic',
    partNumber: 'GL5528 CdS Photoresistor',
    packageType: '5 mm Radial (2-pin)',
    interfaceType: 'Passive Analog (Voltage Divider)',
    supplyVoltage: 'Up to 150 V DC',
    currentDraw: '< 1 mA typical',
    operatingTemp: '-30 °C to +70 °C',
    summaryTr: 'Işık şiddeti arttıkça direnci düşen kadmiyum sülfür fotodirenç (10 lx’de ~10–12 kΩ, karanlıkta >1 MΩ).',
    summaryEn: 'CdS photoconductive cell whose resistance drops with illuminance (~10–12 kΩ at 10 lux, >1 MΩ dark).',
    keySpecs: [
      { labelTr: 'R₁₀ (10 lux)', labelEn: 'R₁₀ (10 lux)', value: '10–20 kΩ (γ ≈ 0.75)' },
      { labelTr: 'Spektral Tepe', labelEn: 'Peak Wavelength', value: '540 nm (green)' },
    ],
    formulas: [
      {
        name: 'Gamma Law',
        equation: 'R(lux) = R10 * (10 / lux)^0.75',
        noteTr: '10 kΩ sabit dirençle gerilim bölücü kurularak okunur.',
        noteEn: 'Pair with a 10 kΩ fixed resistor to convert resistance into ADC voltage.',
      },
    ],
    wiringTipsTr: ['5V — LDR — (A0) — 10kΩ — GND bağlandığında ışık arttıkça A0 gerilimi artar.'],
    wiringTipsEn: ['Wiring 5V — LDR — A0 — 10kΩ — GND makes ADC voltage increase with brightness.'],
  },

  /* ======================== DISPLAYS / ACTUATORS / COMMS / LOGIC / POWER ======================== */
  'oled-ssd1306': {
    manufacturer: 'Solomon Systech',
    partNumber: 'SSD1306 (0.96" 128×64)',
    packageType: '4-pin I2C OLED Module',
    interfaceType: 'I2C 400 kHz (0x3C / 0x3D)',
    supplyVoltage: '3.3 V – 5.0 V',
    currentDraw: '10–25 mA (depends on lit pixel count)',
    operatingTemp: '-40 °C to +85 °C',
    summaryTr: '128×64 monokrom kendinden ışıklı OLED ekran; 8 sayfa × 128 sütun = 1024 bayt GDDRAM içerir.',
    summaryEn: 'Self-emissive 128×64 monochrome OLED controller with 1024-byte (8 pages × 128 columns) GDDRAM.',
    keySpecs: [
      { labelTr: 'Çözünürlük', labelEn: 'Resolution', value: '128 × 64 px (1-bit/pixel)' },
      { labelTr: 'Kontrol Baytı', labelEn: 'Control Byte', value: '0x00 = Komut · 0x40 = GDDRAM Verisi' },
    ],
    wiringTipsTr: ['Adafruit_SSD1306 başlatılırken 0x3C adresini ve SSD1306_SWITCHCAPVCC modunu kullanın.'],
    wiringTipsEn: ['Initialize with display.begin(SSD1306_SWITCHCAPVCC, 0x3C).'],
  },
  'lcd-1602-i2c': {
    manufacturer: 'Hitachi / NXP',
    partNumber: 'HD44780U + PCF8574T',
    packageType: '16×2 Character LCD + I2C Backpack',
    interfaceType: 'I2C (0x27 / 0x3F) → 4-bit Parallel Expander',
    supplyVoltage: '5.0 V DC',
    currentDraw: '20–30 mA (with LED backlight)',
    operatingTemp: '-20 °C to +70 °C',
    summaryTr: 'PCF8574 I2C genişletici üzerinden 4-bit modda sürülen 16 sütun × 2 satır karakter LCD ekranı.',
    summaryEn: '16×2 character LCD driven in 4-bit mode via a PCF8574 I2C I/O expander.',
    keySpecs: [
      { labelTr: 'PCF8574 Bit Haritası', labelEn: 'PCF8574 Bit Map', value: 'P0=RS, P1=RW, P2=EN, P3=BL, P4..7=D4..D7' },
    ],
    wiringTipsTr: ['5 V besleme gerektirir; kontrast potansiyometresi arka yüzdedir.'],
    wiringTipsEn: ['Requires 5 V supply for legible LCD contrast.'],
  },
  'ds3231-rtc': {
    manufacturer: 'Analog Devices / Maxim',
    partNumber: 'DS3231SN',
    packageType: 'SO-16 Breakout + CR2032 Backup',
    interfaceType: 'I2C 400 kHz (0x68)',
    supplyVoltage: '2.3 V – 5.5 V',
    currentDraw: '200 µA active / 3 µA VBAT backup',
    operatingTemp: '-40 °C to +85 °C',
    summaryTr: 'Dahili sıcaklık kompanzasyonlu kristal osilatörlü (TCXO, ±2 ppm = yılda ±1 dk) hassas gerçek zamanlı saat.',
    summaryEn: 'Extremely accurate I2C RTC with integrated temperature-compensated crystal oscillator (±2 ppm) and 0.25 °C temp sensor.',
    keySpecs: [
      { labelTr: 'Zaman Formatı', labelEn: 'Time Encoding', value: 'BCD (0x00=Sec .. 0x06=Year)' },
      { labelTr: 'TCXO Sıcaklık', labelEn: 'TCXO Temp', value: '0x11–0x12 (10-bit signed, 0.25 °C/LSB)' },
    ],
    registers: [
      { addr: '0x00–0x06', name: 'TIME_BCD', access: 'R/W', descTr: 'Saniye, Dakika, Saat, Gün, Tarih, Ay, Yıl (BCD)', descEn: 'Sec, Min, Hour, Day, Date, Month, Year (BCD)' },
      { addr: '0x0E', name: 'CONTROL', access: 'R/W', descTr: 'OSF, SQW ve alarm kesme kontrolü', descEn: 'Oscillator, SQW, and alarm interrupt control' },
      { addr: '0x11–0x12', name: 'TEMP', access: 'R', descTr: 'Sıcaklık MSB + çeyrek derece [7:6]', descEn: 'Temperature MSB + 0.25 °C fraction [7:6]' },
    ],
    wiringTipsTr: ['MPU-6050 ile aynı I2C hattındaysa MPU-6050 AD0 pinini HIGH yaparak 0x69’a taşıyın (0x68 çakışmasını önler).'],
    wiringTipsEn: ['When sharing I2C with MPU-6050, pull MPU AD0 HIGH (0x69) to avoid 0x68 collision.'],
  },
  'servo-sg90': {
    manufacturer: 'TowerPro',
    partNumber: 'SG90 Micro Servo',
    packageType: '3-wire JST (Brown=GND, Red=5V, Orange=SIG)',
    interfaceType: '50 Hz PWM (1000–2000 µs pulse width)',
    supplyVoltage: '4.8 V – 6.0 V',
    currentDraw: '10 mA idle / 180–250 mA moving / 650 mA stall',
    operatingTemp: '0 °C to +55 °C',
    summaryTr: '180° dönebilen, 1.8 kg·cm torklu, 20 ms periyotlu PWM darbe genişliğiyle konumlanan mikro servo motor.',
    summaryEn: '180° micro RC servo positioned by 50 Hz (20 ms period) PWM pulse widths between 1.0 ms and 2.0 ms.',
    keySpecs: [
      { labelTr: 'Darbe Genişliği', labelEn: 'Pulse Width', value: '1000 µs = 0° · 1500 µs = 90° · 2000 µs = 180°' },
      { labelTr: 'Dönüş Hızı', labelEn: 'Slew Rate', value: '0.12 s / 60° (~500 °/s @ 4.8 V)' },
    ],
    wiringTipsTr: ['Birden fazla servo kullanırken harici 5 V güç kaynağı kullanın ve GND’yi MCU ile birleştirin.'],
    wiringTipsEn: ['Use an external 5 V rail with common GND when driving multiple servos.'],
  },
  'dc-motor-l298n': {
    manufacturer: 'STMicroelectronics',
    partNumber: 'L298N Dual H-Bridge',
    packageType: 'Multiwatt-15 Module',
    interfaceType: 'Digital Direction (IN1/IN2) + PWM Speed (ENA)',
    supplyVoltage: 'Motor 5–35 V · Logic 5 V',
    currentDraw: 'Up to 2 A continuous / 3 A peak per channel',
    operatingTemp: '-25 °C to +130 °C',
    summaryTr: 'Çift tam köprü (H-Bridge) DC ve step motor sürücü; IN1/IN2 yön, ENA ise PWM hız kontrolü sağlar.',
    summaryEn: 'Dual full-bridge high-voltage/high-current motor driver with IN1/IN2 direction and ENA PWM speed control.',
    keySpecs: [
      { labelTr: 'Doğruluk Tablosu', labelEn: 'Truth Table', value: 'IN1=1,IN2=0: İleri · IN1=0,IN2=1: Geri · Aynı: Fren' },
      { labelTr: 'Gerilim Düşümü', labelEn: 'V_CE(sat) Drop', value: '~1.8–3.2 V total (BJT Darlington stage)' },
    ],
    wiringTipsTr: ['L298N GND hattını mutlaka MCU GND hattına bağlayın (ERC005).'],
    wiringTipsEn: ['Always tie L298N GND to the MCU GND (common ground).'],
  },
  'lora-sx1276': {
    manufacturer: 'Semtech',
    partNumber: 'SX1276 / RFM95W',
    packageType: 'QFN-28 on RFM95 Module',
    interfaceType: 'SPI Mode 0 (NSS, SCK, MOSI, MISO) + DIO0 IRQ',
    supplyVoltage: '1.8 V – 3.7 V (STRICT 3.3 V logic!)',
    currentDraw: '10.8 mA RX / 120 mA TX (+20 dBm) / 0.2 µA sleep',
    operatingTemp: '-40 °C to +85 °C',
    summaryTr: '137–1020 MHz alt-GHz uzun menzilli LoRa CSS modülasyonlu telsiz alıcı-verici (-148 dBm hassasiyet).',
    summaryEn: 'Sub-GHz (137–1020 MHz) LoRa Chirp Spread Spectrum transceiver achieving -148 dBm sensitivity and +20 dBm PA.',
    keySpecs: [
      { labelTr: 'Spreading Factor', labelEn: 'Spreading Factor', value: 'SF6 – SF12 · BW 125 / 250 / 500 kHz' },
      { labelTr: 'Link Bütçesi', labelEn: 'Link Budget', value: '168 dB max' },
    ],
    wiringTipsTr: ['Asla 5 V bağlamayın; 5 V Arduino ile kullanırken SPI hatlarında seviye dönüştürücü kullanın.'],
    wiringTipsEn: ['Strict 3.3 V device — use level shifting on SPI pins with 5 V Arduinos.'],
    officialRefUrl: 'https://www.semtech.com/products/wireless-rf/lora-connect/sx1276',
  },
  'can-mcp2515': {
    manufacturer: 'Microchip + NXP',
    partNumber: 'MCP2515 + TJA1050',
    packageType: 'SOIC-18 + SO-8 Module',
    interfaceType: 'SPI (up to 10 MHz) → CAN 2.0B Differential (CANH/CANL)',
    supplyVoltage: '5.0 V (TJA1050 requires 5 V)',
    currentDraw: '5 mA controller + ~70 mA dominant TX',
    operatingTemp: '-40 °C to +125 °C',
    summaryTr: 'Standart (11-bit) ve genişletilmiş (29-bit) çerçeveleri 1 Mbps’ye kadar destekleyen SPI-CAN 2.0B denetleyici.',
    summaryEn: 'Stand-alone CAN 2.0B controller supporting 11-bit/29-bit frames up to 1 Mbps over SPI.',
    keySpecs: [
      { labelTr: 'Hat Sonlandırma', labelEn: 'Bus Termination', value: '120 Ω (CANH–CANL uçlarında)' },
      { labelTr: 'Veri Hızı', labelEn: 'Bitrate', value: '125 / 250 / 500 / 1000 kbps' },
    ],
    wiringTipsTr: ['CANH↔CANH ve CANL↔CANL paralel bağlanır; hattın iki ucunda 120 Ω sonlandırma direnci bulunmalıdır.'],
    wiringTipsEn: ['Wire CANH-to-CANH and CANL-to-CANL with 120 Ω termination at both bus ends.'],
    officialRefUrl: 'https://ww1.microchip.com/downloads/en/DeviceDoc/MCP2515-Stand-Alone-CAN-Controller-with-SPI-20001801J.pdf',
  },
  'rs485-max485': {
    manufacturer: 'Analog Devices / Maxim',
    partNumber: 'MAX485CSA',
    packageType: 'SOIC-8 Module',
    interfaceType: 'Half-Duplex UART (DI/RO) + DE/RE → Differential A/B',
    supplyVoltage: '5.0 V ± 5%',
    currentDraw: '300 µA quiescent / 30–60 mA loaded TX',
    operatingTemp: '-40 °C to +85 °C',
    summaryTr: '1200 metreye kadar gürültüye dayanıklı diferansiyel endüstriyel RS-485 / Modbus RTU alıcı-vericisi.',
    summaryEn: 'Half-duplex differential RS-485 transceiver supporting up to 2.5 Mbps and 1200 m industrial Modbus RTU runs.',
    keySpecs: [
      { labelTr: 'Yön Kontrolü', labelEn: 'Direction Control', value: 'DE=HIGH & RE=HIGH: Gönder · LOW: Al' },
      { labelTr: 'Modbus CRC-16', labelEn: 'Modbus CRC-16', value: 'Poly 0xA001, Init 0xFFFF (Little-Endian)' },
    ],
    wiringTipsTr: ['DE ve RE pinlerini birleştirip tek bir MCU GPIO pininden sürmek standart half-duplex yöntemidir.'],
    wiringTipsEn: ['Tie DE and RE together and drive from one GPIO (HIGH to transmit, LOW to receive).'],
  },
  'ic-555': {
    manufacturer: 'Texas Instruments',
    partNumber: 'NE555P',
    packageType: 'DIP-8',
    interfaceType: 'Analog/Mixed-Signal Timer',
    supplyVoltage: '4.5 V – 16 V (abs max 18 V)',
    currentDraw: '10 mA @ 5 V (200 mA output sink/source)',
    operatingTemp: '0 °C to +70 °C',
    summaryTr: 'İki dahili karşılaştırıcı (1/3 VCC ve 2/3 VCC), SR flip-flop ve deşarj transistörlü evrensel zamanlayıcı entegresi.',
    summaryEn: 'Classic precision timer IC with 1/3 VCC & 2/3 VCC comparators, SR latch, and open-collector discharge stage.',
    keySpecs: [
      { labelTr: 'Eşik Gerilimleri', labelEn: 'Comparator Thresholds', value: 'TRIG < 1/3 VCC (SET) · THR > 2/3 VCC (RESET)' },
      { labelTr: 'Çıkış Akımı', labelEn: 'Output Drive', value: '±200 mA totem-pole' },
    ],
    formulas: [
      {
        name: 'Astable Frequency & Duty',
        equation: 'f = 1.44 / ((R1 + 2*R2) * C) ;  Duty = (R1 + R2) / (R1 + 2*R2)',
        noteTr: 'Monostable darbe süresi: T = 1.1 * R * C.',
        noteEn: 'Monostable pulse width: T = 1.1 * R * C.',
      },
    ],
    wiringTipsTr: ['RESET (pin 4) kullanılmıyorsa VCC’ye bağlayın; CV (pin 5) için 10 nF dekuplaj önerilir.'],
    wiringTipsEn: ['Tie RESET (pin 4) to VCC when unused; bypass CV (pin 5) with 10 nF to GND.'],
    officialRefUrl: 'https://www.ti.com/lit/ds/symlink/ne555.pdf',
  },
  'ic-74hc595': {
    manufacturer: 'Texas Instruments',
    partNumber: 'SN74HC595N',
    packageType: 'DIP-16',
    interfaceType: '3-Wire Synchronous Serial (DS, SHCP, STCP)',
    supplyVoltage: '2.0 V – 6.0 V (typ 5.0 V)',
    currentDraw: '80 µA quiescent / 35 mA max per output (70 mA total)',
    operatingTemp: '-40 °C to +85 °C',
    summaryTr: '3 MCU pini ile 8 (kaskad ile sınırsız) dijital çıkış kontrolü sağlayan 8-bit SIPO kaydırmalı yazmaç.',
    summaryEn: '8-bit serial-in, parallel-out shift register with output storage latch and tri-state outputs.',
    keySpecs: [
      { labelTr: 'Kontrol Pinleri', labelEn: 'Control Pins', value: 'MR=HIGH (normal), OE=LOW (çıkış aktif)' },
    ],
    wiringTipsTr: ['MR (pin 10) VCC’ye, OE (pin 13) GND’ye bağlanmazsa çıkışlar aktif olmaz.'],
    wiringTipsEn: ['Tie MR to VCC and OE to GND for normal shiftOut() operation.'],
    officialRefUrl: 'https://www.ti.com/lit/ds/symlink/sn74hc595.pdf',
  },
  'npn-2n2222': {
    manufacturer: 'ON Semiconductor',
    partNumber: '2N2222A (PN2222A)',
    packageType: 'TO-92 / TO-18',
    interfaceType: 'Bipolar Junction Transistor (NPN)',
    supplyVoltage: 'V_CEO max 40 V · V_BE(on) ≈ 0.7 V',
    currentDraw: 'I_C max 600–800 mA · P_D max 625 mW',
    operatingTemp: '-55 °C to +150 °C',
    summaryTr: 'Röle, LED grubu ve düşük güçlü motor anahtarlamada kullanılan genel amaçlı NPN BJT transistör (hFE ≈ 100–300).',
    summaryEn: 'General-purpose NPN switching/amplifying BJT (hFE ≈ 100–300, V_CE(sat) ≈ 0.2 V).',
    keySpecs: [
      { labelTr: 'Akım Kazancı (hFE)', labelEn: 'DC Gain (hFE)', value: '100 – 300' },
      { labelTr: 'Doyum Gerilimi', labelEn: 'V_CE(sat)', value: '0.2–0.3 V @ I_C=150 mA' },
    ],
    formulas: [
      {
        name: 'Base Resistor Sizing',
        equation: 'R_B = (V_GPIO - 0.7) / (I_load / 10)',
        noteTr: 'Tam doyum (saturation) için I_B ≈ I_C / 10 (zorlanmış β = 10) seçin.',
        noteEn: 'Use forced beta of 10 (I_B ≈ I_C / 10) for reliable saturation.',
      },
    ],
    wiringTipsTr: ['Baz (B) pinine mutlaka 1 kΩ–4.7 kΩ seri direnç bağlayın; endüktif yüklerde serbest geçiş diyodu ekleyin.'],
    wiringTipsEn: ['Always insert a base resistor (1 kΩ–4.7 kΩ) and flyback diode across inductive loads.'],
  },
  'nmos-irf540n': {
    manufacturer: 'Infineon / IR',
    partNumber: 'IRF540N',
    packageType: 'TO-220AB',
    interfaceType: 'N-Channel Power MOSFET',
    supplyVoltage: 'V_DSS max 100 V · V_GS(th) 2.0–4.0 V (abs ±20 V)',
    currentDraw: 'I_D max 33 A · R_DS(on) = 44 mΩ @ V_GS=10 V',
    operatingTemp: '-55 °C to +175 °C',
    summaryTr: 'Yüksek akımlı DC motor, ısıtıcı ve LED şerit PWM anahtarlaması için düşük R_DS(on) değerli N-kanal güç MOSFET’i.',
    summaryEn: '100 V, 33 A, 44 mΩ N-channel HEXFET power MOSFET for high-current PWM switching.',
    keySpecs: [
      { labelTr: 'R_DS(on)', labelEn: 'On-Resistance', value: '44 mΩ (@ V_GS = 10 V)' },
      { labelTr: 'V_GS(th)', labelEn: 'Gate Threshold', value: '2.0 – 4.0 V' },
    ],
    wiringTipsTr: ['Gate–Source arasına 10 kΩ pull-down direnci koyarak MCU açılışında MOSFET’i kapalı tutun.'],
    wiringTipsEn: ['Place a 10 kΩ Gate-to-Source pull-down resistor to prevent floating turn-on at boot.'],
  },
  'battery-18650': {
    manufacturer: 'Samsung / Panasonic',
    partNumber: 'INR18650 (3.7 V Nominal Li-ion)',
    packageType: '18650 Cylindrical Cell',
    interfaceType: 'Rechargeable Electrochemical Power Source',
    supplyVoltage: '3.0 V (0% SoC) – 3.7 V (nom) – 4.20 V (100% SoC)',
    currentDraw: '2600 mAh nominal · ESR ~45–80 mΩ',
    operatingTemp: '0 °C to +45 °C (charge) / -20 °C to +60 °C (discharge)',
    summaryTr: 'Gerçekçi açık devre gerilimi (OCV) eğrisi, coulomb sayımı ve %15 SoC altında artan iç direnç (gerilim çökmesi) modeline sahip Li-ion hücre.',
    summaryEn: 'Li-ion cell modeled with OCV vs. SoC discharge curve, coulomb counting, and internal-resistance sag below 15% SoC.',
    keySpecs: [
      { labelTr: 'Şarj Profili', labelEn: 'Charge Profile', value: 'CC/CV 4.20 V (TP4056 uyumlu)' },
      { labelTr: 'Kesme Gerilimi', labelEn: 'Cutoff Voltage', value: '3.0 V min safe discharge' },
    ],
    wiringTipsTr: ['TP4056 şarj modülü B+/B- uçlarına bağlayıp 6 V güneş paneli veya USB 5 V ile şarj edin.'],
    wiringTipsEn: ['Connect to TP4056 B+/B- terminals for safe 4.20 V CC/CV charging.'],
  },
  'tp4056-charger': {
    manufacturer: 'NanJing Top Power',
    partNumber: 'TP4056 (1A Linear Li-ion Charger)',
    packageType: 'SOP-8 Module (IN+/IN-, B+/B-, OUT+/OUT-)',
    interfaceType: 'CC/CV Battery Charger',
    supplyVoltage: '4.0 V – 8.0 V input (typ 5.0 V USB / 6 V Solar)',
    currentDraw: 'Up to 1000 mA programmable (R_PROG = 1.2 kΩ)',
    operatingTemp: '-40 °C to +85 °C',
    summaryTr: 'Tek hücreli Li-ion / 18650 piller için sabit akım / sabit gerilim (4.20 V ±1.5%) lineer şarj entegresi.',
    summaryEn: 'Complete constant-current / constant-voltage (4.20 V ±1.5%) linear charger for single-cell Li-ion batteries.',
    keySpecs: [
      { labelTr: 'Şarj Gerilimi', labelEn: 'Float Voltage', value: '4.20 V (±1.5%)' },
      { labelTr: 'Şarj Akımı Formülü', labelEn: 'Charge Current', value: 'I_BAT = 1200 / R_PROG (1.2 kΩ = 1 A)' },
    ],
    wiringTipsTr: ['Güneş paneli (+) → IN+, (-) → IN-, 18650 (+) → B+, (-) → B- şeklinde bağlayın.'],
    wiringTipsEn: ['Wire solar/USB to IN+/IN- and single-cell 18650 battery to B+/B-.'],
  },
};

function inferInterfaceType(def: ComponentDefinition): string {
  const pinTypes = new Set(def.pins.map((p) => p.type));
  const parts: string[] = [];
  if (def.electrical?.i2cDefaultAddr !== undefined || pinTypes.has('i2c_sda')) {
    const addr = def.electrical?.i2cDefaultAddr !== undefined
      ? ` (0x${def.electrical.i2cDefaultAddr.toString(16).toUpperCase()})`
      : '';
    parts.push(`I2C${addr}`);
  }
  if (pinTypes.has('spi_mosi') || pinTypes.has('spi_sck')) parts.push('SPI');
  if (pinTypes.has('uart_tx') || def.electrical?.baudRate) {
    parts.push(`UART${def.electrical?.baudRate ? ` (${def.electrical.baudRate} bps)` : ''}`);
  }
  if (pinTypes.has('onewire')) parts.push('1-Wire');
  if (pinTypes.has('pwm')) parts.push('PWM');
  if (pinTypes.has('analog')) parts.push('Analog');
  if (pinTypes.has('gpio') && parts.length === 0) parts.push('Digital GPIO');
  if (parts.length === 0) {
    if (def.category === 'power') return 'DC Power Rail / Regulation';
    if (def.category === 'passive') return 'Passive 2/3-Terminal';
    return 'Electrical / Mixed-Signal';
  }
  return parts.join(' / ');
}

function inferManufacturer(def: ComponentDefinition): { manufacturer: string; partNumber: string } {
  if (def.sponsor?.vendor && def.sponsor?.partNumber) {
    return { manufacturer: def.sponsor.vendor, partNumber: def.sponsor.partNumber };
  }
  const n = def.name;
  if (/TI |SN74|LM78|LM2596|LM358|INA219|ADS1115|NE555/i.test(n)) {
    return { manufacturer: 'Texas Instruments', partNumber: def.shortName };
  }
  if (/STM32|L298/i.test(n)) return { manufacturer: 'STMicroelectronics', partNumber: def.shortName };
  if (/ESP32|ESP8266/i.test(n)) return { manufacturer: 'Espressif Systems', partNumber: def.shortName };
  if (/Pico|RP2040/i.test(n)) return { manufacturer: 'Raspberry Pi Ltd', partNumber: 'RP2040' };
  if (/Arduino|ATmega|ATtiny|MCP|AT24/i.test(n)) return { manufacturer: 'Microchip / Arduino', partNumber: def.shortName };
  if (/SHARP|PC817/i.test(n)) return { manufacturer: 'Sharp', partNumber: 'PC817X' };
  if (/MAX7219|MAX30102|MAX485|DS3231|DS18B20/i.test(n)) return { manufacturer: 'Analog Devices / Maxim', partNumber: def.shortName };
  if (/VL53/i.test(n)) return { manufacturer: 'STMicroelectronics', partNumber: 'VL53L0X' };
  if (/TCS34725/i.test(n)) return { manufacturer: 'ams-OSRAM', partNumber: 'TCS34725' };
  if (/APDS/i.test(n)) return { manufacturer: 'Broadcom / Avago', partNumber: 'APDS-9960' };
  if (/NEO-6M/i.test(n)) return { manufacturer: 'u-blox', partNumber: 'NEO-6M-0-001' };
  if (/MFRC522/i.test(n)) return { manufacturer: 'NXP Semiconductors', partNumber: 'MFRC522' };
  if (/NRF24/i.test(n)) return { manufacturer: 'Nordic Semiconductor', partNumber: 'nRF24L01+' };
  if (/PCA9685/i.test(n)) return { manufacturer: 'NXP Semiconductors', partNumber: 'PCA9685' };
  if (/HM-10|CC2541/i.test(n)) return { manufacturer: 'Texas Instruments / Jinan Huamao', partNumber: 'HM-10 (CC2541)' };
  if (/SIM800/i.test(n)) return { manufacturer: 'SIMCom', partNumber: 'SIM800L' };
  if (/Teensy/i.test(n)) return { manufacturer: 'NXP / PJRC', partNumber: 'i.MX RT1062 (Teensy 4.1)' };
  return { manufacturer: 'Industry Standard', partNumber: def.name };
}

/**
 * Returns a complete offline ComponentDatasheet for EVERY component in the 134-part catalog.
 * Curated silicon datasheets are merged with live catalog electrical/pin/MCU specs.
 */
export function getComponentDatasheet(type: string): ComponentDatasheet | null {
  const def = CATALOG_BY_TYPE.get(type);
  if (!def) return null;

  const curated = CURATED_DATASHEETS[type];
  if (curated) {
    return {
      type,
      ...curated,
      officialRefUrl: curated.officialRefUrl ?? def.sponsor?.datasheetUrl,
    };
  }

  const { manufacturer, partNumber } = inferManufacturer(def);
  const el = def.electrical;
  const mcu = def.mcu;

  const supplyVoltage = mcu
    ? `${mcu.ioVoltage} V I/O (max ${(mcu.ioVoltage * 1.1).toFixed(2)} V)`
    : el
      ? `${el.nominalVoltage} V nominal (abs max ${el.maxVoltage} V)`
      : '3.3 V – 5.0 V';

  const currentDraw = mcu
    ? `${mcu.activeCurrentMa} mA active (max ${mcu.maxPinCurrentMa} mA/pin, ${mcu.maxTotalCurrentMa} mA pkg)`
    : el
      ? `${el.typicalCurrentMa} mA typical`
      : 'See pin ratings';

  const keySpecs: DatasheetSpecItem[] = [];
  if (mcu) {
    keySpecs.push(
      { labelTr: 'Mimari & Saat', labelEn: 'Arch & Clock', value: `${mcu.familyLabel} · ${(mcu.clockHz / 1e6).toFixed(0)} MHz` },
      { labelTr: 'Bellek', labelEn: 'Memory', value: `${Math.round(mcu.flashBytes / 1024)} KB Flash / ${Math.round(mcu.sramBytes / 1024)} KB SRAM` },
      { labelTr: 'ADC', labelEn: 'ADC', value: `${mcu.adcBits}-bit (Vref ${mcu.adcVref} V)` },
      { labelTr: 'Yürütme Motoru', labelEn: 'Engine', value: mcu.executionEngine },
    );
  }
  if (el?.i2cDefaultAddr !== undefined) {
    keySpecs.push({ labelTr: 'Varsayılan I2C Adresi', labelEn: 'Default I2C Addr', value: `0x${el.i2cDefaultAddr.toString(16).toUpperCase()}` });
  }
  if (el?.baudRate !== undefined) {
    keySpecs.push({ labelTr: 'Varsayılan Baud Hızı', labelEn: 'Default Baud Rate', value: `${el.baudRate} bps` });
  }
  if (el?.forwardVoltage !== undefined) {
    keySpecs.push({ labelTr: 'İleri Yön Gerilimi (Vf)', labelEn: 'Forward Voltage (Vf)', value: `${el.forwardVoltage} V` });
  }
  if (el?.resistanceOhm !== undefined) {
    keySpecs.push({ labelTr: 'Nominal Direnç', labelEn: 'Nominal Resistance', value: `${el.resistanceOhm} Ω` });
  }
  if (el?.capacitanceF !== undefined) {
    keySpecs.push({ labelTr: 'Nominal Kapasitans', labelEn: 'Nominal Capacitance', value: `${el.capacitanceF} F` });
  }
  for (const ctrl of def.controls) {
    if (ctrl.kind === 'slider' && ctrl.min !== undefined && ctrl.max !== undefined) {
      keySpecs.push({
        labelTr: ctrl.labelTr,
        labelEn: ctrl.labelEn,
        value: `${ctrl.min} – ${ctrl.max}${ctrl.unit ? ` ${ctrl.unit}` : ''} (varsayılan ${ctrl.defaultValue})`,
      });
    }
  }
  if (keySpecs.length === 0) {
    keySpecs.push({
      labelTr: 'Pin Sayısı',
      labelEn: 'Pin Count',
      value: `${def.pins.length} pin (${def.category})`,
    });
  }

  return {
    type,
    manufacturer,
    partNumber,
    packageType: mcu ? 'Development Board' : def.pins.length <= 3 ? 'Discrete / 3-Pin' : `${def.pins.length}-Pin Module / IC`,
    interfaceType: inferInterfaceType(def),
    supplyVoltage,
    currentDraw,
    operatingTemp: '-20 °C to +85 °C',
    summaryTr: def.sponsor?.noteTr || def.descriptionTr || def.name,
    summaryEn: def.sponsor?.noteEn || def.descriptionEn || def.name,
    keySpecs,
    wiringTipsTr: [
      `Besleme sınırına dikkat edin: maksimum ${el?.maxVoltage ?? (mcu ? Number((mcu.ioVoltage * 1.1).toFixed(2)) : 5.5)} V.`,
      'Tüm modüllerde ortak toprak (GND) bağlantısını sağlayın.',
    ],
    wiringTipsEn: [
      `Respect absolute maximum voltage: ${el?.maxVoltage ?? (mcu ? Number((mcu.ioVoltage * 1.1).toFixed(2)) : 5.5)} V.`,
      'Always connect a common ground (GND) between MCU and peripheral.',
    ],
    officialRefUrl: def.sponsor?.datasheetUrl,
  };
}

/** Export a standalone, zero-CDN offline HTML datasheet page for printing or archival. */
export function buildDatasheetHtml(
  ds: ComponentDatasheet,
  def: ComponentDefinition,
  lang: 'tr' | 'en',
): string {
  const esc = (s: string) =>
    s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  const pinRows = def.pins
    .slice(0, 64)
    .map(
      (p, i) =>
        `<tr><td>${i + 1}</td><td><code>${esc(p.id)}</code></td><td>${esc(p.name)}</td><td>${esc(p.type)}</td><td>${p.maxVoltage ? `${p.maxVoltage} V` : '—'}</td></tr>`,
    )
    .join('');
  const specRows = ds.keySpecs
    .map((s) => `<tr><th>${esc(lang === 'tr' ? s.labelTr : s.labelEn)}</th><td>${esc(s.value)}</td></tr>`)
    .join('');
  const regSection = ds.registers?.length
    ? `<h2>${lang === 'tr' ? 'Register Haritası' : 'Register Map'}</h2><table><thead><tr><th>Addr</th><th>Name</th><th>R/W</th><th>${lang === 'tr' ? 'Açıklama' : 'Description'}</th></tr></thead><tbody>${ds.registers
        .map(
          (r) =>
            `<tr><td><code>${esc(r.addr)}</code></td><td><code>${esc(r.name)}</code></td><td>${r.access}</td><td>${esc(lang === 'tr' ? r.descTr : r.descEn)}</td></tr>`,
        )
        .join('')}</tbody></table>`
    : '';
  const formulaSection = ds.formulas?.length
    ? `<h2>${lang === 'tr' ? 'Matematiksel & Fiziksel Modeller' : 'Transfer Equations'}</h2>${ds.formulas
        .map(
          (f) =>
            `<div class="box"><strong>${esc(f.name)}</strong><pre>${esc(f.equation)}</pre><p>${esc(lang === 'tr' ? f.noteTr : f.noteEn)}</p></div>`,
        )
        .join('')}`
    : '';
  return `<!doctype html><html lang="${lang}"><head><meta charset="utf-8"><title>${esc(ds.partNumber)} — SILICORE LAB Datasheet</title><style>body{font-family:system-ui,-apple-system,sans-serif;max-width:860px;margin:24px auto;padding:0 16px;color:#111;line-height:1.45}h1{margin:0 0 4px;font-size:22px}h2{margin:20px 0 8px;font-size:15px;border-bottom:1px solid #ccc;padding-bottom:4px}table{width:100%;border-collapse:collapse;font-size:13px}th,td{border:1px solid #ddd;padding:6px 8px;text-align:left}th{background:#f4f6f8}code,pre{font-family:ui-monospace,monospace;background:#f4f6f8;padding:2px 4px;border-radius:3px}pre{padding:8px;overflow:auto}.meta{color:#555;font-size:13px;margin-bottom:12px}.box{border:1px solid #ddd;padding:10px;border-radius:6px;margin-bottom:8px}</style></head><body><h1>${esc(ds.partNumber)} — ${esc(def.name)}</h1><div class="meta">${esc(ds.manufacturer)} · ${esc(ds.packageType)} · ${esc(ds.interfaceType)} · SILICORE LAB Offline Datasheet</div><p>${esc(lang === 'tr' ? ds.summaryTr : ds.summaryEn)}</p><h2>${lang === 'tr' ? 'Elektriksel Karakteristikler' : 'Electrical Characteristics'}</h2><table><tbody><tr><th>${lang === 'tr' ? 'Besleme' : 'Supply'}</th><td>${esc(ds.supplyVoltage)}</td></tr><tr><th>${lang === 'tr' ? 'Akım' : 'Current'}</th><td>${esc(ds.currentDraw)}</td></tr><tr><th>${lang === 'tr' ? 'Çalışma Sıcaklığı' : 'Operating Temp'}</th><td>${esc(ds.operatingTemp)}</td></tr>${specRows}</tbody></table>${formulaSection}${regSection}<h2>${lang === 'tr' ? 'Pin Dizilimi (Pinout)' : 'Pinout Table'}</h2><table><thead><tr><th>#</th><th>ID</th><th>Name</th><th>Type</th><th>Max V</th></tr></thead><tbody>${pinRows}</tbody></table></body></html>`;
}
