import type { PlacedComponent, WireConnection, ProjectFile } from '../types/simulator';
import type { ProjectTemplate } from '../types/diagram';

const W = (id: string, fromPart: string, fromPin: string, toPart: string, toPin: string, color = '#ff4d4d'): WireConnection => ({
  id,
  from: { partId: fromPart, pinId: fromPin },
  to: { partId: toPart, pinId: toPin },
  color,
});

export const PROJECT_TEMPLATES: ProjectTemplate[] = [
  {
    id: 'uno-traffic-blink',
    titleTr: 'Trafik Işığı',
    titleEn: 'Traffic Light',
    categoryTr: 'Başlangıç',
    categoryEn: 'Beginner',
    difficulty: 'beginner',
    descriptionTr: 'Arduino Uno ile 3 LED trafik ışığı ve buton.',
    descriptionEn: 'Traffic light with 3 LEDs and a button on Arduino Uno.',
    mcuType: 'arduino-uno',
    language: 'cpp',
    parts: [
      { id: 'uno', type: 'arduino-uno', x: 0, y: 0, rotation: 0, attrs: {} },
      { id: 'rR', type: 'resistor', x: 720, y: 10, rotation: 0, attrs: { resistanceOhm: 220 } },
      { id: 'rY', type: 'resistor', x: 720, y: 110, rotation: 0, attrs: { resistanceOhm: 220 } },
      { id: 'rG', type: 'resistor', x: 720, y: 210, rotation: 0, attrs: { resistanceOhm: 220 } },
      { id: 'ledR', type: 'led', x: 880, y: 5, rotation: 0, attrs: { color: 'red' } },
      { id: 'ledY', type: 'led', x: 880, y: 105, rotation: 0, attrs: { color: 'yellow' } },
      { id: 'ledG', type: 'led', x: 880, y: 205, rotation: 0, attrs: { color: 'green' } },
      { id: 'btn', type: 'pushbutton', x: 720, y: 310, rotation: 0, attrs: {} },
    ],
    wires: [
      W('w1', 'uno', 'D13', 'rR', 'P1', '#e74c3c'),
      W('w2', 'rR', 'P2', 'ledR', 'A', '#e74c3c'),
      W('w3', 'ledR', 'K', 'uno', 'GND1', '#64748b'),
      W('w4', 'uno', 'D12', 'rY', 'P1', '#f1c40f'),
      W('w5', 'rY', 'P2', 'ledY', 'A', '#f1c40f'),
      W('w6', 'ledY', 'K', 'uno', 'GND1', '#64748b'),
      W('w7', 'uno', 'D11', 'rG', 'P1', '#2ecc71'),
      W('w8', 'rG', 'P2', 'ledG', 'A', '#2ecc71'),
      W('w9', 'ledG', 'K', 'uno', 'GND1', '#64748b'),
      W('w10', 'uno', 'D2', 'btn', 'A', '#3498db'),
      W('w11', 'btn', 'B', 'uno', 'GND2', '#64748b'),
    ],
    files: [
      {
        name: 'sketch.ino',
        language: 'cpp',
        content: `const int LED_RED = 13;
const int LED_YELLOW = 12;
const int LED_GREEN = 11;
const int BUTTON = 2;

void setup() {
  pinMode(LED_RED, OUTPUT);
  pinMode(LED_YELLOW, OUTPUT);
  pinMode(LED_GREEN, OUTPUT);
  pinMode(BUTTON, INPUT_PULLUP);
}

void loop() {
  // Red
  digitalWrite(LED_RED, HIGH);
  delay(3000);
  digitalWrite(LED_RED, LOW);
  // Green
  digitalWrite(LED_GREEN, HIGH);
  delay(3000);
  digitalWrite(LED_GREEN, LOW);
  // Yellow
  digitalWrite(LED_YELLOW, HIGH);
  delay(1000);
  digitalWrite(LED_YELLOW, LOW);
}
`,
      },
    ],
    highlights: ['GPIO', 'LED current', 'Button input'],
  },

  {
    id: 'uno-ultrasonic-oled-buzzer',
    titleTr: 'Sonar + OLED + Buzzer',
    titleEn: 'Sonar + OLED + Buzzer',
    categoryTr: 'Sensör',
    categoryEn: 'Sensor',
    difficulty: 'beginner',
    descriptionTr: 'HC-SR04 ile mesafe, OLED ekranda gösterim, buzzer ile ses.',
    descriptionEn: 'HC-SR04 distance on OLED with buzzer pitch.',
    mcuType: 'arduino-uno',
    language: 'cpp',
    parts: [
      { id: 'uno', type: 'arduino-uno', x: 0, y: 0, rotation: 0, attrs: {} },
      { id: 'sonar', type: 'hcsr04', x: 720, y: 0, rotation: 0, attrs: { distanceCm: 20 } },
      { id: 'oled', type: 'oled-ssd1306', x: 720, y: 150, rotation: 0, attrs: {} },
      { id: 'buzz', type: 'buzzer-piezo', x: 720, y: 300, rotation: 0, attrs: {} },
    ],
    wires: [
      W('w1', 'uno', '5V', 'sonar', 'VCC', '#e74c3c'),
      W('w2', 'sonar', 'GND', 'uno', 'GND1', '#64748b'),
      W('w3', 'uno', 'D9', 'sonar', 'TRIG', '#3498db'),
      W('w4', 'sonar', 'ECHO', 'uno', 'D10', '#3498db'),
      W('w5', 'uno', '5V', 'oled', 'VCC', '#e74c3c'),
      W('w6', 'oled', 'GND', 'uno', 'GND1', '#64748b'),
      W('w7', 'uno', 'A4', 'oled', 'SDA', '#9b59b6'),
      W('w8', 'uno', 'A5', 'oled', 'SCL', '#9b59b6'),
      W('w9', 'uno', '5V', 'buzz', 'VCC', '#e74c3c'),
      W('w10', 'buzz', 'GND', 'uno', 'GND2', '#64748b'),
      W('w11', 'uno', 'D8', 'buzz', 'SIG', '#f39c12'),
    ],
    files: [
      {
        name: 'sketch.ino',
        language: 'cpp',
        content: `#include <Wire.h>
#include <Adafruit_SSD1306.h>

#define TRIG 9
#define ECHO 10
#define BUZZ 8

Adafruit_SSD1306 display(128, 64, &Wire, -1);

void setup() {
  pinMode(TRIG, OUTPUT);
  pinMode(ECHO, INPUT);
  pinMode(BUZZ, OUTPUT);
  display.begin(SSD1306_SWITCHCAPVCC, 0x3C);
  display.clearDisplay();
}

long readDistanceCm() {
  digitalWrite(TRIG, LOW); delayMicroseconds(2);
  digitalWrite(TRIG, HIGH); delayMicroseconds(10);
  digitalWrite(TRIG, LOW);
  long dur = pulseIn(ECHO, HIGH);
  return dur * 0.034 / 2;
}

void loop() {
  long d = readDistanceCm();
  display.clearDisplay();
  display.setTextSize(2);
  display.setTextColor(SSD1306_WHITE);
  display.setCursor(0, 0);
  display.print(d);
  display.print(" cm");
  display.display();
  if (d < 20) { tone(BUZZ, 2000); }
  else { noTone(BUZZ); }
  delay(100);
}
`,
      },
    ],
    highlights: ['Ultrasonic', 'I2C OLED', 'Tone'],
  },

  {
    id: 'esp32-weather-station',
    titleTr: 'ESP32 Hava İstasyonu',
    titleEn: 'ESP32 Weather Station',
    categoryTr: 'IoT',
    categoryEn: 'IoT',
    difficulty: 'intermediate',
    descriptionTr: 'ESP32 + BME280 + DHT22 + LCD 16x2 I2C.',
    descriptionEn: 'ESP32 + BME280 + DHT22 + LCD 16x2 I2C.',
    mcuType: 'esp32-devkit',
    language: 'cpp',
    parts: [
      { id: 'esp', type: 'esp32-devkit', x: 0, y: 0, rotation: 0, attrs: {} },
      { id: 'bme', type: 'bme280', x: 450, y: 30, rotation: 0, attrs: {} },
      { id: 'dht', type: 'dht22', x: 450, y: 220, rotation: 0, attrs: {} },
      { id: 'lcd', type: 'lcd-1602-i2c', x: 450, y: 410, rotation: 0, attrs: {} },
    ],
    wires: [
      W('w1', 'esp', '3V3', 'bme', 'VCC', '#e74c3c'),
      W('w2', 'bme', 'GND', 'esp', 'GND1', '#64748b'),
      W('w3', 'esp', 'GPIO21', 'bme', 'SDA', '#9b59b6'),
      W('w4', 'esp', 'GPIO22', 'bme', 'SCL', '#9b59b6'),
      W('w5', 'esp', '3V3', 'dht', 'VCC', '#e74c3c'),
      W('w6', 'dht', 'GND', 'esp', 'GND2', '#64748b'),
      W('w7', 'esp', 'GPIO4', 'dht', 'DATA', '#3498db'),
      W('w8', 'esp', 'VIN', 'lcd', 'VCC', '#e74c3c'),
      W('w9', 'lcd', 'GND', 'esp', 'GND1', '#64748b'),
      W('w10', 'esp', 'GPIO21', 'lcd', 'SDA', '#9b59b6'),
      W('w11', 'esp', 'GPIO22', 'lcd', 'SCL', '#9b59b6'),
    ],
    files: [
      {
        name: 'main.cpp',
        language: 'cpp',
        content: `#include <Wire.h>
#include <LiquidCrystal_I2C.h>
#include <DHT.h>
#include <Adafruit_BME280.h>

LiquidCrystal_I2C lcd(0x27, 16, 2);
DHT dht(4, DHT22);
Adafruit_BME280 bme;

void setup() {
  Serial.begin(115200);
  Wire.begin(21, 22);
  lcd.init();
  lcd.backlight();
  dht.begin();
  bme.begin(0x76);
}

void loop() {
  float t = dht.readTemperature();
  float h = dht.readHumidity();
  float p = bme.readPressure() / 100.0;
  lcd.setCursor(0, 0);
  lcd.print("T:"); lcd.print(t); lcd.print(" H:"); lcd.print(h);
  lcd.setCursor(0, 1);
  lcd.print("P:"); lcd.print(p);
  Serial.printf("temp=%.2f,hum=%.2f,pres=%.2f\\n", t, h, p);
  delay(2000);
}
`,
      },
    ],
    highlights: ['I2C bus', 'DHT', 'LCD'],
  },

  {
    id: 'uno-neopixel-hsv',
    titleTr: 'NeoPixel HSV',
    titleEn: 'NeoPixel HSV',
    categoryTr: 'LED',
    categoryEn: 'LED',
    difficulty: 'beginner',
    descriptionTr: '16 LED NeoPixel ring, potansiyometre ve buton.',
    descriptionEn: '16-LED NeoPixel ring with potentiometer and button.',
    mcuType: 'arduino-uno',
    language: 'cpp',
    parts: [
      { id: 'uno', type: 'arduino-uno', x: 0, y: 0, rotation: 0, attrs: {} },
      { id: 'ring', type: 'neopixel-ring16', x: 720, y: 0, rotation: 0, attrs: {} },
      { id: 'pot', type: 'potentiometer', x: 720, y: 200, rotation: 0, attrs: {} },
      { id: 'btn', type: 'pushbutton', x: 720, y: 330, rotation: 0, attrs: {} },
    ],
    wires: [
      W('w1', 'uno', 'D6', 'ring', 'DIN', '#3498db'),
      W('w2', 'uno', '5V', 'ring', 'VCC', '#e74c3c'),
      W('w3', 'ring', 'GND', 'uno', 'GND1', '#64748b'),
      W('w4', 'uno', '5V', 'pot', 'VCC', '#e74c3c'),
      W('w5', 'pot', 'GND', 'uno', 'GND2', '#64748b'),
      W('w6', 'pot', 'OUT', 'uno', 'A0', '#f39c12'),
      W('w7', 'uno', 'D2', 'btn', 'A', '#9b59b6'),
      W('w8', 'btn', 'B', 'uno', 'GND1', '#64748b'),
    ],
    files: [
      {
        name: 'sketch.ino',
        language: 'cpp',
        content: `#include <Adafruit_NeoPixel.h>
#define PIN 6
#define N 16
Adafruit_NeoPixel strip(N, PIN, NEO_GRB + NEO_KHZ800);

void setup() {
  strip.begin();
  pinMode(2, INPUT_PULLUP);
}

void loop() {
  int v = analogRead(A0);
  uint8_t hue = map(v, 0, 1023, 0, 255);
  for (int i = 0; i < N; i++) strip.setPixelColor(i, strip.ColorHSV(hue * 256));
  strip.show();
  delay(20);
}
`,
      },
    ],
    highlights: ['NeoPixel', 'ADC', 'HSV'],
  },

  {
    id: 'uno-rfid-smartlock',
    titleTr: 'RFID Akıllı Kilit',
    titleEn: 'RFID Smart Lock',
    categoryTr: 'Güvenlik',
    categoryEn: 'Security',
    difficulty: 'intermediate',
    descriptionTr: 'MFRC522 + Servo + Keypad + LCD + Buzzer.',
    descriptionEn: 'MFRC522 + Servo + Keypad + LCD + Buzzer.',
    mcuType: 'arduino-uno',
    language: 'cpp',
    parts: [
      { id: 'uno', type: 'arduino-uno', x: 0, y: 0, rotation: 0, attrs: {} },
      { id: 'rfid', type: 'mfrc522-rfid', x: 720, y: 0, rotation: 0, attrs: {} },
      { id: 'servo', type: 'servo-sg90', x: 720, y: 180, rotation: 0, attrs: {} },
      { id: 'keypad', type: 'keypad-4x4', x: 720, y: 310, rotation: 0, attrs: {} },
      { id: 'lcd', type: 'lcd-1602-i2c', x: 950, y: 0, rotation: 0, attrs: {} },
      { id: 'buzz', type: 'buzzer-piezo', x: 950, y: 180, rotation: 0, attrs: {} },
    ],
    wires: [
      W('w1', 'uno', '3V3', 'rfid', '3V3', '#e74c3c'),
      W('w2', 'rfid', 'GND', 'uno', 'GND1', '#64748b'),
      W('w3', 'uno', 'D10', 'rfid', 'SDA', '#3498db'),
      W('w4', 'uno', 'D13', 'rfid', 'SCK', '#3498db'),
      W('w5', 'uno', 'D11', 'rfid', 'MOSI', '#3498db'),
      W('w6', 'rfid', 'MISO', 'uno', 'D12', '#3498db'),
      W('w7', 'uno', 'D9', 'rfid', 'RST', '#3498db'),
      W('w8', 'uno', '5V', 'servo', 'VCC', '#e74c3c'),
      W('w9', 'servo', 'GND', 'uno', 'GND2', '#64748b'),
      W('w10', 'uno', 'D3', 'servo', 'SIG', '#f39c12'),
      W('w11', 'uno', 'D4', 'keypad', 'R1', '#9b59b6'),
      W('w12', 'uno', 'D5', 'keypad', 'R2', '#9b59b6'),
      W('w13', 'uno', 'D6', 'keypad', 'R3', '#9b59b6'),
      W('w14', 'uno', 'D7', 'keypad', 'R4', '#9b59b6'),
      W('w15', 'uno', 'A0', 'keypad', 'C1', '#9b59b6'),
      W('w16', 'uno', 'A1', 'keypad', 'C2', '#9b59b6'),
      W('w17', 'uno', 'A2', 'keypad', 'C3', '#9b59b6'),
      W('w18', 'uno', 'A3', 'keypad', 'C4', '#9b59b6'),
      W('w19', 'uno', '5V', 'lcd', 'VCC', '#e74c3c'),
      W('w20', 'lcd', 'GND', 'uno', 'GND1', '#64748b'),
      W('w21', 'uno', 'A4', 'lcd', 'SDA', '#9b59b6'),
      W('w22', 'uno', 'A5', 'lcd', 'SCL', '#9b59b6'),
      W('w23', 'uno', '5V', 'buzz', 'VCC', '#e74c3c'),
      W('w24', 'buzz', 'GND', 'uno', 'GND2', '#64748b'),
      W('w25', 'uno', 'D8', 'buzz', 'SIG', '#f39c12'),
    ],
    files: [
      {
        name: 'sketch.ino',
        language: 'cpp',
        content: `#include <SPI.h>
#include <MFRC522.h>
#include <Servo.h>
#include <LiquidCrystal_I2C.h>
#include <Keypad.h>

MFRC522 rfid(10, 9);
Servo lockServo;
LiquidCrystal_I2C lcd(0x27, 16, 2);
char keys[4][4] = {{'1','2','3','A'},{'4','5','6','B'},{'7','8','9','C'},{'*','0','#','D'}};
byte rowPins[4] = {4,5,6,7};
byte colPins[4] = {A0,A1,A2,A3};
Keypad keypad(makeKeymap(keys), rowPins, colPins, 4, 4);

void setup() {
  SPI.begin();
  rfid.PCD_Init();
  lockServo.attach(3);
  lockServo.write(0);
  lcd.init(); lcd.backlight();
  lcd.setCursor(0, 0); lcd.print("Smart Lock Ready");
  lcd.setCursor(0, 1); lcd.print("Scan RFID / Key");
  pinMode(8, OUTPUT);
}

void loop() {
  if (rfid.PICC_IsNewCardPresent() && rfid.PICC_ReadCardSerial()) {
    lcd.clear(); lcd.print("Access Granted");
    lockServo.write(90);
    delay(3000);
    lockServo.write(0);
    lcd.clear(); lcd.print("Smart Lock Ready");
    rfid.PICC_HaltA();
  }
  char k = keypad.getKey();
  if (k) {
    lcd.setCursor(0, 1);
    lcd.print("Key: ");
    lcd.print(k);
  }
}
`,
      },
    ],
    highlights: ['RFID', 'Servo', 'Keypad', 'I2C'],
  },

  {
    id: 'stm32-imu-gimbal',
    titleTr: 'STM32 IMU Gimbal',
    titleEn: 'STM32 IMU Gimbal',
    categoryTr: 'Robotik',
    categoryEn: 'Robotics',
    difficulty: 'advanced',
    descriptionTr: 'STM32 Blue Pill + MPU6050 + 2 Servo + OLED.',
    descriptionEn: 'STM32 Blue Pill + MPU6050 + 2 Servos + OLED.',
    mcuType: 'stm32-bluepill',
    language: 'cpp',
    parts: [
      { id: 'stm', type: 'stm32-bluepill', x: 0, y: 0, rotation: 0, attrs: {} },
      { id: 'imu', type: 'mpu6050', x: 430, y: 20, rotation: 0, attrs: {} },
      { id: 'servoX', type: 'servo-sg90', x: 430, y: 190, rotation: 0, attrs: {} },
      { id: 'servoY', type: 'servo-sg90', x: 430, y: 320, rotation: 0, attrs: {} },
      { id: 'oled', type: 'oled-ssd1306', x: 430, y: 450, rotation: 0, attrs: {} },
    ],
    wires: [
      W('w1', 'stm', '3V3', 'imu', 'VCC', '#e74c3c'),
      W('w2', 'imu', 'GND', 'stm', 'GND', '#64748b'),
      W('w3', 'stm', 'PB7', 'imu', 'SDA', '#9b59b6'),
      W('w4', 'stm', 'PB6', 'imu', 'SCL', '#9b59b6'),
      W('w5', 'stm', '5V', 'servoX', 'VCC', '#e74c3c'),
      W('w6', 'servoX', 'GND', 'stm', 'GND', '#64748b'),
      W('w7', 'stm', 'PA0', 'servoX', 'SIG', '#f39c12'),
      W('w8', 'stm', '5V', 'servoY', 'VCC', '#e74c3c'),
      W('w9', 'servoY', 'GND', 'stm', 'GND', '#64748b'),
      W('w10', 'stm', 'PA1', 'servoY', 'SIG', '#f39c12'),
      W('w11', 'stm', '3V3', 'oled', 'VCC', '#e74c3c'),
      W('w12', 'oled', 'GND', 'stm', 'GND', '#64748b'),
      W('w13', 'stm', 'PB7', 'oled', 'SDA', '#9b59b6'),
      W('w14', 'stm', 'PB6', 'oled', 'SCL', '#9b59b6'),
    ],
    files: [
      {
        name: 'main.cpp',
        language: 'cpp',
        content: `#include <Wire.h>
#include <Servo.h>
#include <Adafruit_SSD1306.h>
#include <MPU6050.h>

Servo sx, sy;
MPU6050 mpu;
Adafruit_SSD1306 display(128, 64, &Wire, -1);

void setup() {
  Wire.begin();
  mpu.initialize();
  sx.attach(PA0);
  sy.attach(PA1);
  display.begin(SSD1306_SWITCHCAPVCC, 0x3C);
}

void loop() {
  int16_t ax, ay, az, gx, gy, gz;
  mpu.getMotion6(&ax, &ay, &az, &gx, &gy, &gz);
  int x = map(ax, -17000, 17000, 0, 180);
  int y = map(ay, -17000, 17000, 0, 180);
  sx.write(x);
  sy.write(y);
  display.clearDisplay();
  display.setCursor(0, 0);
  display.print("Gimbal");
  display.display();
  delay(20);
}
`,
      },
    ],
    highlights: ['I2C', 'Servo PWM', 'IMU'],
  },

  {
    id: 'mega-stepper-encoder',
    titleTr: 'Mega Step Motor + Encoder',
    titleEn: 'Mega Stepper + Encoder',
    categoryTr: 'Motor',
    categoryEn: 'Motor',
    difficulty: 'intermediate',
    descriptionTr: 'Arduino Mega + NEMA17/A4988 + Rotary Encoder + TM1637.',
    descriptionEn: 'Arduino Mega + NEMA17/A4988 + Rotary Encoder + TM1637.',
    mcuType: 'arduino-mega',
    language: 'cpp',
    parts: [
      { id: 'mega', type: 'arduino-mega', x: 0, y: 0, rotation: 0, attrs: {} },
      { id: 'drv', type: 'stepper-nema17-a4988', x: 950, y: 10, rotation: 0, attrs: {} },
      { id: 'enc', type: 'rotary-encoder', x: 950, y: 190, rotation: 0, attrs: {} },
      { id: 'disp', type: 'tm1637', x: 950, y: 360, rotation: 0, attrs: {} },
    ],
    wires: [
      W('w1', 'mega', '5V', 'drv', 'VDD', '#e74c3c'),
      W('w2', 'drv', 'GND', 'mega', 'GND1', '#64748b'),
      W('w3', 'mega', 'D2', 'drv', 'STEP', '#3498db'),
      W('w4', 'mega', 'D3', 'drv', 'DIR', '#3498db'),
      W('w5', 'mega', 'D4', 'drv', 'ENABLE', '#3498db'),
      W('w6', 'mega', '5V', 'enc', 'VCC', '#e74c3c'),
      W('w7', 'enc', 'GND', 'mega', 'GND2', '#64748b'),
      W('w8', 'mega', 'D5', 'enc', 'CLK', '#9b59b6'),
      W('w9', 'mega', 'D6', 'enc', 'DT', '#9b59b6'),
      W('w10', 'mega', 'D7', 'enc', 'SW', '#9b59b6'),
      W('w11', 'mega', '5V', 'disp', 'VCC', '#e74c3c'),
      W('w12', 'disp', 'GND', 'mega', 'GND1', '#64748b'),
      W('w13', 'mega', 'D8', 'disp', 'CLK', '#f39c12'),
      W('w14', 'mega', 'D9', 'disp', 'DIO', '#f39c12'),
    ],
    files: [
      {
        name: 'sketch.ino',
        language: 'cpp',
        content: `#include <TM1637Display.h>
#define CLK 8
#define DIO 9
TM1637Display display(CLK, DIO);

int steps = 0;
int lastClk = HIGH;

void setup() {
  pinMode(2, OUTPUT);
  pinMode(3, OUTPUT);
  pinMode(4, OUTPUT);
  pinMode(5, INPUT);
  pinMode(6, INPUT);
  pinMode(7, INPUT_PULLUP);
  digitalWrite(4, LOW);
  display.setBrightness(7);
}

void loop() {
  int clk = digitalRead(5);
  if (clk != lastClk && clk == LOW) {
    if (digitalRead(6) != clk) steps++; else steps--;
    display.showNumberDec(steps);
    // step motor
    digitalWrite(3, steps >= 0 ? HIGH : LOW);
    digitalWrite(2, HIGH); delayMicroseconds(500);
    digitalWrite(2, LOW); delayMicroseconds(500);
  }
  lastClk = clk;
}
`,
      },
    ],
    highlights: ['Stepper', 'Encoder', 'TM1637'],
  },

  {
    id: 'esp32-gps-sd-power',
    titleTr: 'ESP32 GPS + SD + Power',
    titleEn: 'ESP32 GPS + SD + Power',
    categoryTr: 'IoT',
    categoryEn: 'IoT',
    difficulty: 'advanced',
    descriptionTr: 'ESP32 + NEO-6M GPS + MicroSD + INA219.',
    descriptionEn: 'ESP32 + NEO-6M GPS + MicroSD + INA219.',
    mcuType: 'esp32-devkit',
    language: 'cpp',
    parts: [
      { id: 'esp', type: 'esp32-devkit', x: 0, y: 0, rotation: 0, attrs: {} },
      { id: 'gps', type: 'gps-neo6m', x: 470, y: 40, rotation: 0, scale: 1.25, attrs: {} },
      { id: 'sd', type: 'microsd-card', x: 470, y: 230, rotation: 0, scale: 1.25, attrs: {} },
      { id: 'ina', type: 'ina219', x: 470, y: 420, rotation: 0, scale: 1.25, attrs: {} },
    ],
    wires: [
      W('w1', 'esp', '3V3', 'gps', 'VCC', '#e74c3c'),
      W('w2', 'gps', 'GND', 'esp', 'GND1', '#64748b'),
      W('w3', 'gps', 'TX', 'esp', 'GPIO16', '#3498db'),
      W('w4', 'esp', 'GPIO17', 'gps', 'RX', '#3498db'),
      W('w5', 'esp', '3V3', 'sd', 'VCC', '#e74c3c'),
      W('w6', 'sd', 'GND', 'esp', 'GND2', '#64748b'),
      W('w7', 'esp', 'GPIO5', 'sd', 'CS', '#9b59b6'),
      W('w8', 'esp', 'GPIO18', 'sd', 'SCK', '#9b59b6'),
      W('w9', 'esp', 'GPIO23', 'sd', 'MOSI', '#9b59b6'),
      W('w10', 'sd', 'MISO', 'esp', 'GPIO19', '#9b59b6'),
      W('w11', 'esp', '3V3', 'ina', 'VCC', '#e74c3c'),
      W('w12', 'ina', 'GND', 'esp', 'GND1', '#64748b'),
      W('w13', 'esp', 'GPIO21', 'ina', 'SDA', '#9b59b6'),
      W('w14', 'esp', 'GPIO22', 'ina', 'SCL', '#9b59b6'),
    ],
    files: [
      {
        name: 'main.cpp',
        language: 'cpp',
        content: `#include <TinyGPS++.h>
#include <SPI.h>
#include <SD.h>
#include <Wire.h>
#include <Adafruit_INA219.h>

TinyGPSPlus gps;
HardwareSerial GPSSerial(2);
Adafruit_INA219 ina;

void setup() {
  Serial.begin(115200);
  GPSSerial.begin(9600, SERIAL_8N1, 16, 17);
  SD.begin(5);
  Wire.begin(21, 22);
  ina.begin();
}

void loop() {
  while (GPSSerial.available()) gps.encode(GPSSerial.read());
  if (gps.location.isValid()) {
    File f = SD.open("/log.txt", FILE_APPEND);
    if (f) {
      f.printf("%.6f,%.6f,%.2fV,%.2fmA\\n", gps.location.lat(), gps.location.lng(), ina.getBusVoltage_V(), ina.getCurrent_mA());
      f.close();
    }
  }
  delay(1000);
}
`,
      },
    ],
    highlights: ['GPS', 'SD', 'Power monitor'],
  },

  {
    id: 'analog-555-astable',
    titleTr: '555 Astable Multivibrator',
    titleEn: '555 Astable Multivibrator',
    categoryTr: 'Donanım',
    categoryEn: 'Hardware',
    difficulty: 'beginner',
    descriptionTr: '555 zamanlayıcı ile RC astable osilatör ve LED.',
    descriptionEn: '555 timer RC astable oscillator with LED.',
    mcuType: 'none',
    language: 'cpp',
    parts: [
      { id: 'psu', type: 'bench-psu', x: 0, y: 40, rotation: 0, attrs: { voltage: 5 } },
      { id: 'ic', type: 'ic-555', x: 230, y: 20, rotation: 0, attrs: {} },
      { id: 'r1', type: 'resistor', x: 200, y: -100, rotation: 0, attrs: { resistanceOhm: 10000 } },
      { id: 'r2', type: 'resistor', x: 370, y: -100, rotation: 0, attrs: { resistanceOhm: 100000 } },
      { id: 'c1', type: 'capacitor-electrolytic', x: 400, y: 220, rotation: 0, attrs: { capacitanceF: 0.00001 } },
      { id: 'rled', type: 'resistor', x: 420, y: 45, rotation: 0, attrs: { resistanceOhm: 220 } },
      { id: 'led', type: 'led', x: 580, y: 40, rotation: 0, attrs: { color: 'red' } },
    ],
    wires: [
      W('w1', 'psu', 'V+', 'ic', 'VCC', '#e74c3c'),
      W('w2', 'psu', 'GND', 'ic', 'GND', '#64748b'),
      W('w3', 'psu', 'V+', 'r1', 'P1', '#e74c3c'),
      W('w4', 'r1', 'P2', 'ic', 'DIS', '#f39c12'),
      W('w5', 'ic', 'DIS', 'r2', 'P1', '#f39c12'),
      W('w6', 'r2', 'P2', 'ic', 'THR', '#3498db'),
      W('w7', 'ic', 'THR', 'ic', 'TRIG', '#3498db'),
      W('w8', 'ic', 'TRIG', 'c1', 'P1', '#3498db'),
      W('w9', 'c1', 'P2', 'psu', 'GND', '#64748b'),
      W('w10', 'ic', 'RESET', 'ic', 'VCC', '#e74c3c'),
      W('w11', 'ic', 'OUT', 'rled', 'P1', '#2ecc71'),
      W('w12', 'rled', 'P2', 'led', 'A', '#2ecc71'),
      W('w13', 'led', 'K', 'psu', 'GND', '#64748b'),
    ],
    files: [
      {
        name: 'README.txt',
        language: 'cpp',
        content: `// 555 astable: f = 1.44 / ((R1 + 2*R2) * C)
// R1=10k, R2=100k, C=10uF => f ~ 0.65 Hz
`,
      },
    ],
    highlights: ['555', 'RC', 'Oscilloscope'],
  },

  {
    id: 'avr-asm-baremetal',
    titleTr: 'AVR Assembly Bare-Metal',
    titleEn: 'AVR Assembly Bare-Metal',
    categoryTr: 'Bare-Metal',
    categoryEn: 'Bare-Metal',
    difficulty: 'bare-metal',
    descriptionTr: 'ATmega328P AVR Assembly ile PORTB toggle.',
    descriptionEn: 'ATmega328P AVR Assembly toggling PORTB.',
    mcuType: 'arduino-uno',
    language: 'avr-asm',
    parts: [
      { id: 'uno', type: 'arduino-uno', x: 0, y: 0, rotation: 0, attrs: {} },
    ],
    wires: [],
    files: [
      {
        name: 'main.asm',
        language: 'avr-asm',
        content: `; ATmega328P blink on PB5 (D13)
.org 0x0000
  rjmp start
start:
  ldi r16, 0x20
  out DDRB, r16
loop:
  out PORTB, r16
  rcall delay
  ldi r16, 0x00
  out PORTB, r16
  rcall delay
  ldi r16, 0x20
  rjmp loop

delay:
  ldi r17, 0xFF
d1:
  ldi r18, 0xFF
d2:
  dec r18
  brne d2
  dec r17
  brne d1
  ret
`,
      },
    ],
    highlights: ['AVR Assembly', 'PORTB', 'avr8js'],
  },

  {
    id: 'pico-micropython-hub',
    titleTr: 'Pico MicroPython Hub',
    titleEn: 'Pico MicroPython Hub',
    categoryTr: 'IoT',
    categoryEn: 'IoT',
    difficulty: 'beginner',
    descriptionTr: 'Raspberry Pi Pico + DHT22 + NeoPixel + OLED (MicroPython).',
    descriptionEn: 'Raspberry Pi Pico + DHT22 + NeoPixel + OLED (MicroPython).',
    mcuType: 'rpi-pico',
    language: 'micropython',
    parts: [
      { id: 'pico', type: 'rpi-pico', x: 0, y: 0, rotation: 0, attrs: {} },
      { id: 'dht', type: 'dht22', x: 430, y: 20, rotation: 0, attrs: {} },
      { id: 'strip', type: 'neopixel-strip8', x: 430, y: 200, rotation: 0, attrs: {} },
      { id: 'oled', type: 'oled-ssd1306', x: 430, y: 320, rotation: 0, attrs: {} },
    ],
    wires: [
      W('w1', 'pico', '3V3', 'dht', 'VCC', '#e74c3c'),
      W('w2', 'dht', 'GND', 'pico', 'GND1', '#64748b'),
      W('w3', 'pico', 'GP2', 'dht', 'DATA', '#3498db'),
      W('w4', 'pico', 'VBUS', 'strip', 'VCC', '#e74c3c'),
      W('w5', 'strip', 'GND', 'pico', 'GND2', '#64748b'),
      W('w6', 'pico', 'GP3', 'strip', 'DIN', '#3498db'),
      W('w7', 'pico', '3V3', 'oled', 'VCC', '#e74c3c'),
      W('w8', 'oled', 'GND', 'pico', 'GND3', '#64748b'),
      W('w9', 'pico', 'GP0', 'oled', 'SDA', '#9b59b6'),
      W('w10', 'pico', 'GP1', 'oled', 'SCL', '#9b59b6'),
    ],
    files: [
      {
        name: 'main.py',
        language: 'micropython',
        content: `from machine import Pin, I2C
import dht, neopixel, time
from ssd1306 import SSD1306_I2C

sensor = dht.DHT22(Pin(2))
np = neopixel.NeoPixel(Pin(3), 8)
i2c = I2C(0, sda=Pin(0), scl=Pin(1))
oled = SSD1306_I2C(128, 64, i2c)

while True:
    sensor.measure()
    t = sensor.temperature()
    h = sensor.humidity()
    oled.fill(0)
    oled.text("T: {} C".format(t), 0, 0)
    oled.text("H: {} %".format(h), 0, 10)
    oled.show()
    for i in range(8):
        np[i] = (0, 50, 0)
    np.write()
    time.sleep(2)
`,
      },
    ],
    highlights: ['MicroPython', 'DHT', 'NeoPixel', 'OLED'],
  },

  {
    id: 'blank-workbench',
    titleTr: 'Boş Çalışma Tezgahı',
    titleEn: 'Blank Workbench',
    categoryTr: 'Başlangıç',
    categoryEn: 'Beginner',
    difficulty: 'beginner',
    descriptionTr: 'Boş Arduino Uno R3.',
    descriptionEn: 'Blank Arduino Uno R3.',
    mcuType: 'arduino-uno',
    language: 'cpp',
    parts: [
      { id: 'uno', type: 'arduino-uno', x: 0, y: 0, rotation: 0, attrs: {} },
    ],
    wires: [],
    files: [
      {
        name: 'sketch.ino',
        language: 'cpp',
        content: `void setup() {
  // put your setup code here
}

void loop() {
  // put your main code here
}
`,
      },
    ],
    highlights: ['Blank'],
  },

  {
    id: 'multi-mcu-lora',
    titleTr: 'Çoklu MCU LoRa Telemetri',
    titleEn: 'Multi-MCU LoRa Telemetry',
    categoryTr: 'Haberleşme',
    categoryEn: 'Communication',
    difficulty: 'advanced',
    descriptionTr: '2x Arduino Nano + 2x LoRa SX1276 ile 868 MHz SF9 canlı sensör telemetrisi.',
    descriptionEn: 'Live sensor telemetry over 868 MHz SF9 with 2x Arduino Nano + 2x LoRa SX1276.',
    mcuType: 'arduino-nano',
    language: 'cpp',
    parts: [
      { id: 'nano1', type: 'arduino-nano', x: 0, y: 0, rotation: 0, attrs: {} },
      { id: 'nano2', type: 'arduino-nano', x: 0, y: 320, rotation: 0, attrs: {} },
      { id: 'lora1', type: 'lora-sx1276', x: 620, y: 0, rotation: 0, attrs: { frequencyMhz: 868, sf: 9, bwKhz: 125, txPowerDbm: 14 } },
      { id: 'lora2', type: 'lora-sx1276', x: 620, y: 320, rotation: 0, attrs: { frequencyMhz: 868, sf: 9, bwKhz: 125, txPowerDbm: 14 } },
    ],
    wires: [
      W('w1', 'nano1', 'D13', 'lora1', 'SCK', '#3498db'),
      W('w2', 'lora1', 'MISO', 'nano1', 'D12', '#3498db'),
      W('w3', 'nano1', 'D11', 'lora1', 'MOSI', '#3498db'),
      W('w4', 'nano1', 'D10', 'lora1', 'NSS', '#3498db'),
      W('w5', 'nano1', 'D2', 'lora1', 'RST', '#9b59b6'),
      W('w6', 'nano1', 'D3', 'lora1', 'DIO0', '#9b59b6'),
      W('w7', 'nano1', '3V3', 'lora1', 'VCC', '#e74c3c'),
      W('w8', 'lora1', 'GND', 'nano1', 'GND1', '#64748b'),
      W('w9', 'nano2', 'D13', 'lora2', 'SCK', '#3498db'),
      W('w10', 'lora2', 'MISO', 'nano2', 'D12', '#3498db'),
      W('w11', 'nano2', 'D11', 'lora2', 'MOSI', '#3498db'),
      W('w12', 'nano2', 'D10', 'lora2', 'NSS', '#3498db'),
      W('w13', 'nano2', 'D2', 'lora2', 'RST', '#9b59b6'),
      W('w14', 'nano2', 'D3', 'lora2', 'DIO0', '#9b59b6'),
      W('w15', 'nano2', '3V3', 'lora2', 'VCC', '#e74c3c'),
      W('w16', 'lora2', 'GND', 'nano2', 'GND1', '#64748b'),
    ],
    files: [
      {
        name: 'nano1/sketch.ino',
        language: 'cpp',
        content: `#include <SPI.h>
#include <LoRa.h>

#define SS 10
#define RST 2
#define DIO0 3

void setup() {
  Serial.begin(9600);
  SPI.begin();
  LoRa.setPins(SS, RST, DIO0);
  LoRa.begin(868E6);
  LoRa.setSpreadingFactor(9);
  LoRa.setSignalBandwidth(125E3);
}

void loop() {
  LoRa.beginPacket();
  LoRa.print("temp=25.0,hum=50.0");
  LoRa.endPacket();
  delay(1000);
}
`,
      },
      {
        name: 'nano2/sketch.ino',
        language: 'cpp',
        content: `#include <SPI.h>
#include <LoRa.h>

#define SS 10
#define RST 2
#define DIO0 3

void setup() {
  Serial.begin(9600);
  SPI.begin();
  LoRa.setPins(SS, RST, DIO0);
  LoRa.begin(868E6);
  LoRa.setSpreadingFactor(9);
  LoRa.setSignalBandwidth(125E3);
}

void loop() {
  int packetSize = LoRa.parsePacket();
  if (packetSize > 0) {
    Serial.println("rx");
  }
  delay(100);
}
`,
      },
    ],
    highlights: ['LoRa', 'SPI', 'Multi-MCU'],
  },

  {
    id: 'multi-mcu-canbus',
    titleTr: 'Çoklu MCU CAN-Bus',
    titleEn: 'Multi-MCU CAN-Bus',
    categoryTr: 'Haberleşme',
    categoryEn: 'Communication',
    difficulty: 'advanced',
    descriptionTr: 'ESP32 DevKit + Arduino Uno + 2x MCP2515 ile 11-bit ve 29-bit CAN frame değişimi.',
    descriptionEn: '11-bit and 29-bit CAN frame exchange with ESP32 DevKit + Arduino Uno + 2x MCP2515.',
    mcuType: 'esp32-devkit',
    language: 'cpp',
    parts: [
      { id: 'esp', type: 'esp32-devkit', x: 0, y: 0, rotation: 0, attrs: {} },
      { id: 'uno', type: 'arduino-uno', x: 0, y: 820, rotation: 0, attrs: {} },
      { id: 'can1', type: 'can-mcp2515', x: 400, y: 0, rotation: 0, attrs: { baudKbps: 500, filterIdHex: '0x100' } },
      { id: 'can2', type: 'can-mcp2515', x: 660, y: 820, rotation: 0, attrs: { baudKbps: 500, filterIdHex: '0x200' } },
    ],
    wires: [
      W('w1', 'esp', 'GPIO18', 'can1', 'SCK', '#3498db'),
      W('w2', 'can1', 'SO', 'esp', 'GPIO19', '#3498db'),
      W('w3', 'esp', 'GPIO23', 'can1', 'SI', '#3498db'),
      W('w4', 'esp', 'GPIO5', 'can1', 'CS', '#3498db'),
      W('w5', 'esp', 'GPIO4', 'can1', 'INT', '#9b59b6'),
      W('w6', 'esp', 'VIN', 'can1', 'VCC', '#e74c3c'),
      W('w7', 'can1', 'GND', 'esp', 'GND1', '#64748b'),
      W('w8', 'uno', 'D13', 'can2', 'SCK', '#3498db'),
      W('w9', 'can2', 'SO', 'uno', 'D12', '#3498db'),
      W('w10', 'uno', 'D11', 'can2', 'SI', '#3498db'),
      W('w11', 'uno', 'D10', 'can2', 'CS', '#3498db'),
      W('w12', 'uno', 'D2', 'can2', 'INT', '#9b59b6'),
      W('w13', 'uno', '5V', 'can2', 'VCC', '#e74c3c'),
      W('w14', 'can2', 'GND', 'uno', 'GND1', '#64748b'),
      W('w15', 'can1', 'CANH', 'can2', 'CANH', '#2ecc71'),
      W('w16', 'can1', 'CANL', 'can2', 'CANL', '#2ecc71'),
    ],
    files: [
      {
        name: 'esp/main.cpp',
        language: 'cpp',
        content: `#include <SPI.h>
#include <mcp2515.h>

MCP2515 mcp2515(5);
struct can_frame txFrame;
struct can_frame rxFrame;

void setup() {
  Serial.begin(115200);
  SPI.begin();
  mcp2515.reset();
  mcp2515.setBitrate(CAN_500KBPS, MCP_8MHZ);
  mcp2515.setNormalMode();
}

void loop() {
  txFrame.can_id = 0x200;
  txFrame.can_dlc = 8;
  for (int i = 0; i < 8; i++) txFrame.data[i] = i;
  mcp2515.sendMessage(&txFrame);
  if (mcp2515.readMessage(&rxFrame) == ERROR_OK) {
    Serial.println("ESP_CAN_RX");
  }
  delay(200);
}
`,
      },
      {
        name: 'uno/main.cpp',
        language: 'cpp',
        content: `#include <SPI.h>
#include <mcp2515.h>

MCP2515 mcp2515(10);
struct can_frame txFrame;
struct can_frame rxFrame;

void setup() {
  Serial.begin(115200);
  SPI.begin();
  mcp2515.reset();
  mcp2515.setBitrate(CAN_500KBPS, MCP_8MHZ);
  mcp2515.setNormalMode();
}

void loop() {
  txFrame.can_id = 0x100;
  txFrame.can_dlc = 8;
  for (int i = 0; i < 8; i++) txFrame.data[i] = 0xA0 + i;
  mcp2515.sendMessage(&txFrame);
  if (mcp2515.readMessage(&rxFrame) == ERROR_OK) {
    Serial.println("UNO_CAN_RX");
  }
  delay(200);
}
`,
      },
    ],
    highlights: ['CAN', 'SPI', 'Multi-MCU'],
  },

  {
    id: 'multi-mcu-rs485-modbus',
    titleTr: 'Çoklu MCU RS-485 Modbus RTU',
    titleEn: 'Multi-MCU RS-485 Modbus RTU',
    categoryTr: 'Haberleşme',
    categoryEn: 'Communication',
    difficulty: 'advanced',
    descriptionTr: 'Arduino Mega Master + Arduino Nano Slave + 2x MAX485 yarım-çift yönlü Modbus RTU.',
    descriptionEn: 'Half-duplex Modbus RTU with Arduino Mega Master + Arduino Nano Slave + 2x MAX485.',
    mcuType: 'arduino-mega',
    language: 'cpp',
    parts: [
      { id: 'mega', type: 'arduino-mega', x: 0, y: 0, rotation: 0, attrs: {} },
      { id: 'nano', type: 'arduino-nano', x: 0, y: 460, rotation: 0, attrs: {} },
      { id: 'rs1', type: 'rs485-max485', x: 900, y: 0, rotation: 0, attrs: { modbusAddr: 1, baudRate: 9600 } },
      { id: 'rs2', type: 'rs485-max485', x: 900, y: 460, rotation: 0, attrs: { modbusAddr: 2, baudRate: 9600 } },
    ],
    wires: [
      W('w1', 'mega', 'D18', 'rs1', 'DI', '#3498db'),
      W('w2', 'rs1', 'RO', 'mega', 'D19', '#3498db'),
      W('w3', 'mega', 'D2', 'rs1', 'DE', '#9b59b6'),
      W('w4', 'mega', 'D2', 'rs1', 'RE', '#9b59b6'),
      W('w5', 'mega', '5V', 'rs1', 'VCC', '#e74c3c'),
      W('w6', 'rs1', 'GND', 'mega', 'GND1', '#64748b'),
      W('w7', 'nano', 'D1', 'rs2', 'DI', '#3498db'),
      W('w8', 'rs2', 'RO', 'nano', 'D0', '#3498db'),
      W('w9', 'nano', 'D2', 'rs2', 'DE', '#9b59b6'),
      W('w10', 'nano', 'D2', 'rs2', 'RE', '#9b59b6'),
      W('w11', 'nano', '5V', 'rs2', 'VCC', '#e74c3c'),
      W('w12', 'rs2', 'GND', 'nano', 'GND1', '#64748b'),
      W('w13', 'rs1', 'A', 'rs2', 'A', '#2ecc71'),
      W('w14', 'rs1', 'B', 'rs2', 'B', '#2ecc71'),
    ],
    files: [
      {
        name: 'sketch.ino',
        language: 'cpp',
        content: `#include <ModbusMaster.h>
ModbusMaster node;

void setup() {
  Serial1.begin(9600);
  node.begin(2, Serial1);
}

void loop() {
  uint8_t result = node.readHoldingRegisters(0, 2);
  if (result == node.ku8MBSuccess) {
    Serial.print("reg0="); Serial.println(node.getResponseBuffer(0));
  }
  delay(1000);
}
`,
      },
    ],
    highlights: ['RS-485', 'Modbus RTU', 'Multi-MCU'],
  },

  {
    id: 'multi-mcu-espnow-mqtt',
    titleTr: 'Çoklu MCU ESP-NOW + MQTT',
    titleEn: 'Multi-MCU ESP-NOW + MQTT',
    categoryTr: 'IoT',
    categoryEn: 'IoT',
    difficulty: 'advanced',
    descriptionTr: '2x ESP32 DevKit ile peer-to-peer ESP-NOW paketleri ve yerel MQTT topic yayını.',
    descriptionEn: 'Peer-to-peer ESP-NOW packets and local MQTT topic publish with 2x ESP32 DevKit.',
    mcuType: 'esp32-devkit',
    language: 'cpp',
    parts: [
      { id: 'esp1', type: 'esp32-devkit', x: 0, y: 0, rotation: 0, attrs: {} },
      { id: 'esp2', type: 'esp32-devkit', x: 0, y: 820, rotation: 0, attrs: {} },
    ],
    wires: [],
    files: [
      {
        name: 'esp1/main.cpp',
        language: 'cpp',
        content: `#include <WiFi.h>
#include <esp_now.h>
#include <PubSubClient.h>

PubSubClient mqtt;

void setup() {
  Serial.begin(115200);
  esp_now.init();
  mqtt.setServer("192.168.1.10", 1883);
  mqtt.connect("esp1");
}

void loop() {
  byte data[3] = { 1, 2, 3 };
  esp_now.send("FF:FF:FF:FF:FF:FF", data, 3);
  mqtt.publish("lab/telemetry", "hello");
  mqtt.loop();
  delay(1000);
}
`,
      },
      {
        name: 'esp2/main.cpp',
        language: 'cpp',
        content: `#include <WiFi.h>
#include <esp_now.h>
#include <PubSubClient.h>

PubSubClient mqtt;

void setup() {
  Serial.begin(115200);
  mqtt.setServer("192.168.1.10", 1883);
  mqtt.connect("esp2");
  mqtt.subscribe("lab/telemetry");
}

void loop() {
  mqtt.loop();
  delay(1000);
}
`,
      },
    ],
    highlights: ['ESP-NOW', 'MQTT', 'Multi-MCU'],
  },
];

export default PROJECT_TEMPLATES;
