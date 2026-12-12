import type { ProjectGuide } from '../types/diagram';

export type GuideEnrichment = Pick<
  ProjectGuide,
  'theoryTr' | 'theoryEn' | 'codeWalkthroughTr' | 'codeWalkthroughEn' | 'experimentsTr' | 'experimentsEn'
>;

/**
 * Human-friendly engineering theory, code walkthroughs, and hands-on lab experiments
 * for every built-in template in SILICORE LAB (19/19).
 */
export const TEMPLATE_GUIDE_ENRICHMENT: Record<string, GuideEnrichment> = {
  'uno-traffic-blink': {
    theoryTr:
      'Her LED’in seri 220 Ω direnci vardır. Kırmızı LED’in ileri gerilimi Vf ≈ 2.0 V olduğu için Ohm Yasası ile akım I = (5 V − 2.0 V) / 220 Ω ≈ 13.6 mA’de sınırlanır; böylece hem LED hem de Arduino pini (maks 40 mA) güvenle çalışır. Buton INPUT_PULLUP ile bağlandığı için basılmadığında 5 V (HIGH), basıldığında GND’ye çekilerek 0 V (LOW) okunur.',
    theoryEn:
      'Each LED uses a 220 Ω series resistor. With Vf ≈ 2.0 V, Ohm’s law limits current to I = (5 V − 2.0 V) / 220 Ω ≈ 13.6 mA, protecting both the LED and MCU pin (max 40 mA). The button uses internal INPUT_PULLUP (~35 kΩ to 5 V), so idle reads HIGH and pressed pulls LOW to GND.',
    codeWalkthroughTr: [
      'setup(): D13/D12/D11 çıkış (OUTPUT), D2 dahili pull-up’lı giriş (INPUT_PULLUP) olarak ayarlanır ve Seri Monitör 115200 baud’da açılır.',
      'loop(): millis() zamanlayıcısı ile işlemciyi kilitlemeden (blocking delay olmadan) Kırmızı → Sarı → Yeşil durum makinesi döner.',
      'Butona basıldığında veya Seri Monitör’den PED/NEXT gönderildiğinde yaya geçişi öncelikli olarak tetiklenir.',
    ],
    codeWalkthroughEn: [
      'setup(): Configures D13/D12/D11 as OUTPUT, D2 as INPUT_PULLUP, and starts Serial at 115200 baud.',
      'loop(): Advances a non-blocking Red → Yellow → Green state machine.',
      'Pressing the button or sending PED/NEXT over Serial triggers an immediate pedestrian phase.',
    ],
    experimentsTr: [
      'Bir LED’in direncini Inspector’dan 10 Ω yapıp çalıştır: akımın 50 mA’i aşıp LED’in yanmasını ve ERC002/ERC008 uyarısını gözlemle.',
      'Tuvalde V tuşuna basıp Kırmızı LED yanarken anot ve katot pin voltajları arasındaki ~2.0 V farkı ölç.',
    ],
    experimentsEn: [
      'Lower one resistor to 10 Ω in the Inspector and run: watch the LED burn out from overcurrent and trigger ERC warnings.',
      'Press V on the canvas to verify the ~2.0 V forward drop across a lit red LED.',
    ],
  },

  'uno-ultrasonic-oled-buzzer': {
    theoryTr:
      'HC-SR04 ultrasonik sensör 40 kHz ses dalgası gönderip yankının dönüş süresini (ECHO darbe genişliği) ölçer. Ses hızı ≈ 343 m/s (0.0343 cm/µs) olduğundan mesafe d = (süre_µs × 0.0343) / 2 formülüyle hesaplanır (gidiş-geliş olduğu için 2’ye bölünür). SSD1306 OLED ekran ise sadece 2 kablo (SDA/SCL) ile I2C (0x3C) üzerinden pikselleri günceller.',
    theoryEn:
      'The HC-SR04 emits a 40 kHz ultrasonic burst and outputs an ECHO pulse proportional to round-trip time. Using speed of sound ~0.0343 cm/µs, distance is d = (duration_us × 0.0343) / 2. The SSD1306 OLED updates pixels over 2-wire I2C (address 0x3C).',
    codeWalkthroughTr: [
      'TRIG pinine 10 µs’lik bir HIGH darbesi gönderilir ve pulseIn(ECHO, HIGH) ile yankı süresi mikrosaniye cinsinden ölçülür.',
      'Hesaplanan cm değeri OLED ekrana çubuk grafik olarak çizilir ve Seri Monitör’e yazılır.',
      'Mesafe alarm eşiğinin altına inerse tone() ile piezo buzzer’dan yakınlık frekansında ses üretilir.',
    ],
    codeWalkthroughEn: [
      'Sends a 10 µs HIGH pulse on TRIG and measures the returning ECHO pulse width with pulseIn().',
      'Converts microseconds to centimeters, draws a live bar graph on the SSD1306 OLED, and logs telemetry.',
      'Drives the piezo buzzer with tone() at a higher pitch as the obstacle gets closer.',
    ],
    experimentsTr: [
      'Üst çubuktan hoparlör ikonunu aç ve sensör mesafesini 10 cm’nin altına çekerek gerçek zamanlı buzzer uyarısını duy.',
      'I2C/Bus Sniffer sekmesini açıp 0x3C adresine giden SSD1306 komut paketlerini incele.',
    ],
    experimentsEn: [
      'Unmute audio in the top bar and slide distance below 10 cm to hear live proximity pitch changes.',
      'Open Bus Sniffer to inspect I2C frames addressed to 0x3C.',
    ],
  },

  'esp32-weather-station': {
    theoryTr:
      'I2C (Inter-Integrated Circuit) aynı 2 kablo (SDA veri, SCL saat) üzerinde birden fazla cihazın farklı adreslerle haberleşmesini sağlar. Bu devrede ESP32’nin GPIO21/GPIO22 hattına hem BME280 sensörü (0x76) hem de 16×2 LCD (0x27) paralel bağlıdır. ESP32 3.3V mantık seviyesi kullanır.',
    theoryEn:
      'I2C lets multiple slaves share just two wires (SDA data, SCL clock) via unique 7-bit addresses. Here, ESP32 GPIO21/GPIO22 simultaneously talks to the BME280 sensor (0x76) and 16×2 LCD backpack (0x27).',
    codeWalkthroughTr: [
      'Wire.begin(21, 22) ile ESP32 I2C donanım hattı başlatılır; ardından BME280 ve I2C LCD sürücüleri kurulur.',
      'Her döngüde BME280’den sıcaklık (°C), nem (%) ve basınç (hPa) okunup LCD’nin iki satırına yazılır.',
      'Aynı ölçümler Seri Plotter uyumlu formatta UART üzerinden gönderilir.',
    ],
    codeWalkthroughEn: [
      'Initializes ESP32 I2C on GPIO21/GPIO22 and sets up both BME280 and the I2C LCD.',
      'Reads temperature, humidity, and barometric pressure each cycle and refreshes the 16×2 display.',
      'Streams formatted telemetry to Serial Monitor / Plotter.',
    ],
    experimentsTr: [
      'BME280’e tıklayıp sıcaklık ve nem sürgülerini değiştir; LCD’nin ve Seri Plotter grafiğinin anında güncellendiğini gör.',
      'BME280’in GND kablosunu silip tekrar çalıştır: ortak toprak olmadan sensörün neden yanıt vermediğini gözlemle.',
    ],
    experimentsEn: [
      'Sweep BME280 temperature and humidity sliders and watch both the LCD and Serial Plotter react live.',
      'Delete the BME280 GND wire and rerun to verify why ungrounded peripherals stop answering on I2C.',
    ],
  },

  'uno-neopixel-hsv': {
    theoryTr:
      'WS2812B (NeoPixel) adreslenebilir LED’ler tek bir veri hattı (DIN) üzerinden 800 kHz zamanlamalı 24-bit RGB renk verisi alır. 16 LED tam beyazda ~960 mA çekebilir; bu da USB’nin 500 mA sınırını aşar (ERC009 uyarısının gerçek mühendislik sebebi budur). Potansiyometre 0–5 V gerilim bölücü olarak A0’a 10-bit (0–1023) analog değer verir.',
    theoryEn:
      'WS2812B NeoPixels cascade 24-bit RGB color frames over a single 800 kHz data line. 16 LEDs at full white can draw >500 mA, illustrating why USB power budgets (ERC009) matter in real hardware. The potentiometer forms a 0–5 V divider read by A0 (0–1023).',
    codeWalkthroughTr: [
      'analogRead(A0) ile potansiyometre konumu okunur ve animasyon hızı / HSV renk tonu kaymasına dönüştürülür.',
      'Her piksel için ColorHSV() ile gökkuşağı RGB değerleri hesaplanıp strip.show() ile şeride aktarılır.',
    ],
    codeWalkthroughEn: [
      'Reads A0 potentiometer voltage to modulate animation speed and HSV hue offset.',
      'Computes rainbow RGB values per pixel and pushes the frame via strip.show().',
    ],
    experimentsTr: [
      'Güç & ERC sekmesini açıp parlaklık/renk değiştikçe USB 500 mA akım bütçesinin nasıl etkilendiğini incele.',
      'Koddaki parlaklığı (setBrightness) 255’ten 60’a düşürerek akım tasarrufunu gözlemle.',
    ],
    experimentsEn: [
      'Inspect Power & ERC while varying brightness to see USB 500 mA budget behavior.',
      'Reduce setBrightness() in code and compare total current draw.',
    ],
  },

  'uno-rfid-smartlock': {
    theoryTr:
      'MFRC522 RFID okuyucu 13.56 MHz NFC kart UID’lerini SPI veri yolu (MOSI, MISO, SCK, CS/SS) üzerinden Arduino’ya iletir. Servo motor ise 50 Hz (20 ms periyotlu) PWM sinyalinde 1 ms (0°) – 2 ms (180°) darbe genişliğiyle kilit dilini hareket ettirir.',
    theoryEn:
      'The MFRC522 reads 13.56 MHz RFID card UIDs over 4-wire SPI (MOSI/MISO/SCK/SS). The servo motor positions the lock bolt using 50 Hz PWM pulses between 1 ms (0°) and 2 ms (180°).',
    codeWalkthroughTr: [
      'SPI ve MFRC522 başlatılır; servo başlangıçta kilitli (0°) konumuna alınır.',
      'Kart yaklaştırıldığında veya Seri Monitör’den TAP/UNLOCK gönderildiğinde UID yetkili liste ile karşılaştırılır.',
      'Yetkili kartta servo 90°’ye dönerek kilidi açar, yeşil LED yanar; yetkisiz kartta kırmızı LED + uyarı sesi verilir.',
    ],
    codeWalkthroughEn: [
      'Initializes SPI, MFRC522, and parks the servo at 0° (locked).',
      'Checks scanned card UIDs (or Serial TAP/UNLOCK commands) against the authorized UID.',
      'Unlocks to 90° with green LED on match, or rejects with red LED and alarm tone.',
    ],
    experimentsTr: [
      'MFRC522 kartına tıklayıp farklı bir UID yazarak yetkisiz kart reddi senaryosunu test et.',
      'Lojik Analizör’den D13 (SCK) ve D10 (SS) pinlerini izleyip SPI transferini gör.',
    ],
    experimentsEn: [
      'Change the RFID card UID attribute to an unauthorized value and verify access rejection.',
      'Probe D13 (SCK) and D10 (SS) in the Logic Analyzer to observe SPI bursts.',
    ],
  },

  'stm32-imu-gimbal': {
    theoryTr:
      'MPU-6050 6 eksenli MEMS sensörü (3 eksen ivmeölçer + 3 eksen jiroskop) I2C (0x68) üzerinden eğim (pitch/roll) verisi verir. Gimbal denetleyicisi bu açıyı ters yönde servo açısına çevirerek kamerayı yatayda sabit tutar (kapalı çevrim oransal kontrol).',
    theoryEn:
      'The MPU-6050 6-axis IMU (accelerometer + gyroscope) reports tilt over I2C (0x68). The STM32 gimbal controller maps measured pitch/roll into opposing servo commands to stabilize the platform.',
    codeWalkthroughTr: [
      'STM32F103 Blue Pill, PB6/PB7 I2C hattından MPU-6050’yi uyandırır ve ivme/açı kayıtlarını okur.',
      'Okunan açı değerleri servo sınırlarına (0°–180°) haritalanıp iki eksenli servolara yazılır.',
    ],
    codeWalkthroughEn: [
      'Wakes the MPU-6050 on STM32 PB6/PB7 I2C and polls orientation registers.',
      'Maps pitch/roll angles into compensating 0°–180° servo angles.',
    ],
    experimentsTr: [
      'MPU-6050 sensörüne tıklayıp Pitch ve Roll sürgülerini oynat; servoların ters yönde dengeleme yaptığını izle.',
      'Seri Plotter’ı açıp açı değişimini canlı grafik olarak kaydet.',
    ],
    experimentsEn: [
      'Adjust MPU-6050 Pitch/Roll sliders and observe live counter-rotation on both servos.',
      'Open Serial Plotter to graph orientation angles in real time.',
    ],
  },

  'mega-stepper-encoder': {
    theoryTr:
      'A4988 step motor sürücüsü, STEP pinine gelen her yükselen kenarda motoru bir adım (1.8° → tam turda 200 adım) döndürür; DIR pini dönüş yönünü belirler. Döner enkoder (CLK/DT) ise 90° faz farklı iki kare dalga (quadrature) üreterek hem yönü hem adım sayısını bildirir.',
    theoryEn:
      'The A4988 stepper driver advances the NEMA17 motor by one step (1.8°, 200 steps/rev) on every rising edge of STEP, with direction set by DIR. The rotary encoder outputs 90° phase-shifted quadrature signals (CLK/DT) to track rotation.',
    codeWalkthroughTr: [
      'Enkoder veya Seri komutlar (CW, CCW, HOME) hedef adım konumunu günceller.',
      'Mevcut konum hedeften farklıysa DIR pini ayarlanır ve STEP pinine düzenli darbeler gönderilir.',
    ],
    codeWalkthroughEn: [
      'Updates the target step position from encoder turns or Serial commands (CW/CCW/HOME).',
      'Sets DIR and pulses STEP until the stepper reaches the target position.',
    ],
    experimentsTr: [
      'Osiloskop veya Lojik Analizör’ü STEP ve DIR pinlerine bağlayıp adım darbe frekansını ölç.',
      'Seri Monitör’den CW ve CCW komutlarıyla açısal konumlamayı doğrula.',
    ],
    experimentsEn: [
      'Probe STEP and DIR on the Logic Analyzer to measure step pulse frequency.',
      'Use CW/CCW Serial commands and verify motor shaft angle tracking.',
    ],
  },

  'esp32-gps-sd-power': {
    theoryTr:
      'Bu proje üç farklı haberleşme protokolünü aynı anda kullanır: NEO-6M GPS modülü UART üzerinden NMEA-0183 ($GPGGA/$GPRMC) satırları gönderir, TI INA219 akım/gerilim sensörü I2C (0x40) üzerinden güç ölçer, MicroSD kart ise SPI üzerinden kayıt dosyası tutar.',
    theoryEn:
      'Combines three hardware buses simultaneously: NEO-6M GPS streams NMEA-0183 sentences over UART, INA219 measures bus voltage/current over I2C (0x40), and MicroSD logs telemetry over SPI.',
    codeWalkthroughTr: [
      'UART2’den gelen NMEA karakterleri TinyGPSPlus ile enlem/boylam/uydu sayısına ayrıştırılır.',
      'INA219’dan gerilim (V) ve akım (mA) okunup güç (mW = V × mA) hesaplanır.',
      'Birleştirilen kayıt satırı hem Seri Monitör’e yazılır hem de sanal MicroSD kart dosyasına eklenir.',
    ],
    codeWalkthroughEn: [
      'Parses NMEA sentences from UART2 into latitude, longitude, and fix metadata.',
      'Reads voltage and current from INA219 over I2C to compute power.',
      'Appends CSV log rows to the virtual MicroSD card over SPI and prints to Serial.',
    ],
    experimentsTr: [
      'GPS modülüne tıklayıp enlem/boylam veya hız değerini değiştir; Bus Sniffer sekmesinde MicroSD dosya kaydını gör.',
      'INA219 akım sürgüsünü artırıp hesaplanan güç (mW) değerinin doğruluğunu kontrol et.',
    ],
    experimentsEn: [
      'Modify GPS coordinates or INA219 current and inspect the logged MicroSD file in Bus Sniffer.',
    ],
  },

  'analog-555-astable': {
    theoryTr:
      'NE555 entegresi kararsız (astable) multivibratör modunda dışarıdan hiç yazılım olmadan kare dalga üretir. Frekans f = 1.44 / ((R1 + 2·R2) · C) ve görev döngüsü (duty cycle) D = (R1 + R2) / (R1 + 2·R2) formülleriyle belirlenir. Kondansatör Vcc’nin 1/3’ü ile 2/3’ü arasında sürekli dolup boşalır.',
    theoryEn:
      'In astable mode, the NE555 generates a continuous square wave purely via analog RC physics: f = 1.44 / ((R1 + 2·R2) · C) and duty cycle D = (R1 + R2) / (R1 + 2·R2), oscillating the capacitor between 1/3 and 2/3 of Vcc.',
    codeWalkthroughTr: [
      'Bu devre %100 donanımsal (analog) çalışır — mikrodenetleyici veya kod gerektirmez!',
      '555’in OUT (Pin 3) çıkışı LED’i doğrudan periyodik olarak yakıp söndürür.',
    ],
    codeWalkthroughEn: [
      'Pure analog hardware circuit — zero firmware or MCU needed.',
      'NE555 OUT (Pin 3) drives the indicator LED directly with the calculated square wave.',
    ],
    experimentsTr: [
      'R2 direncinin değerini Inspector’dan yarıya indir ve Osiloskop’ta çıkış frekansının yükseldiğini doğrula.',
      'Osiloskop kanalını kondansatör (THR/TRG) pinine bağlayıp 1/3 Vcc – 2/3 Vcc testere dalgasını izle.',
    ],
    experimentsEn: [
      'Halve R2 in the Inspector and verify the frequency increase on the Oscilloscope.',
      'Probe the capacitor node to observe the classic 1/3–2/3 Vcc exponential charge/discharge waveform.',
    ],
  },

  'avr-asm-baremetal': {
    theoryTr:
      'Arduino kütüphaneleri olmadan doğrudan ATmega328P’nin DDRB (yön kayıtçısı) ve PORTB (çıkış kayıtçısı) bellek adreslerine yazarak donanımı saat çevrimi (cycle) hassasiyetinde kontrol eder. Bu şablon gerçek `avr8js` makine kodu simülatörüyle çalışır.',
    theoryEn:
      'Bypasses Arduino libraries to directly manipulate ATmega328P DDRB (direction) and PORTB (output) I/O registers at cycle accuracy on the real `avr8js` AVR instruction-set simulator.',
    codeWalkthroughTr: [
      'SBI DDRB, 5 komutu PB5 (Arduino D13) pinini çıkış yapar.',
      'Ana döngüde PORTB biti terslenerek (toggle) LED yakılıp söndürülür ve iç içe döngüyle donanımsal gecikme sağlanır.',
    ],
    codeWalkthroughEn: [
      'Sets bit 5 of DDRB to configure PB5 (D13) as an output.',
      'Toggles PORTB bit 5 in a tight assembly loop with calibrated delay cycles.',
    ],
    experimentsTr: [
      'CPU/RAM (Silicon Inspector) sekmesini açıp program sayacını (PC) ve R16–R31 / PORTB kayıtçılarını adım adım (Adım butonuyla) izle.',
    ],
    experimentsEn: [
      'Open CPU/RAM (Silicon Inspector) and single-step the CPU to watch PC, DDRB, and PORTB registers change.',
    ],
  },

  'pico-micropython-hub': {
    theoryTr:
      'Raspberry Pi Pico (RP2040, 3.3V) üzerinde C++ yerine etkileşimli MicroPython çalıştırır. `machine.I2C` ile OLED ekrana (GP0/GP1), `machine.Pin` ve `dht` sürücüsüyle dijital sıcaklık sensörüne bağlanır.',
    theoryEn:
      'Runs MicroPython on Raspberry Pi Pico (RP2040, 3.3V logic), using `machine.I2C` on GP0/GP1 for the SSD1306 OLED and `dht` for single-wire temperature/humidity reads.',
    codeWalkthroughTr: [
      'I2C(0, sda=Pin(0), scl=Pin(1)) ile OLED ekran, Pin ile DHT22 sensörü tanımlanır.',
      'Sonsuz while True döngüsünde sensör okunur, OLED ekran temizlenip güncel değerler yazdırılır ve REPL/Seri Monitör’e basılır.',
    ],
    codeWalkthroughEn: [
      'Configures I2C(0) on GP0/GP1 for SSD1306 and initializes the DHT22 sensor pin.',
      'Loops continuously to measure temp/humidity, redraw the OLED, and print telemetry.',
    ],
    experimentsTr: [
      'Python kodundaki OLED başlık metnini değiştirip Ctrl+S ile anında yeniden çalıştır.',
      'DHT22 sıcaklık değerini değiştirerek OLED güncellemesini doğrula.',
    ],
    experimentsEn: [
      'Edit the OLED header string in main.py and press Ctrl+S to hot-reload.',
    ],
  },

  'blank-workbench': {
    theoryTr:
      'Kendi sıfırdan projeni kurman için hazır bir breadboard ve Arduino Uno R3 içerir. Breadboard’da üst/alt yatay şeritler (+/−) güç barası, orta dikey 5’li sütunlar ise birbirine kısa devredir; ortadaki yarık (ravine) iki tarafı izole eder.',
    theoryEn:
      'A clean Arduino Uno R3 + breadboard starter. On a breadboard, horizontal top/bottom rails distribute power, while vertical 5-hole columns connect pins across each side of the center ravine.',
    codeWalkthroughTr: [
      'Varsayılan taslak D13 (dahili LED) pinini yakıp söndürür ve Seri Monitör’e canlı durum mesajı yazar.',
    ],
    codeWalkthroughEn: [
      'Default sketch blinks the onboard LED on D13 and prints heartbeat telemetry to Serial.',
    ],
    experimentsTr: [
      'Sol paletten bir LED + 220 Ω direnç ekleyip D8 → direnç → LED anodu → katot → GND devresini kur.',
    ],
    experimentsEn: [
      'Drag an LED and 220 Ω resistor from the palette and build your own D8 → resistor → LED → GND circuit.',
    ],
  },

  'multi-mcu-lora': {
    theoryTr:
      'LoRa (SX1276, Sub-GHz 868/915 MHz) düşük güçle kilometrelerce menzil sunan chirp spread-spectrum (CSS) kablosuz modülasyondur. İki ayrı MCU (ESP32 verici + Uno alıcı) kendi SPI hatlarıyla SX1276 modüllerine bağlanır ve sanal RF ortamında paket alışverişi yapar.',
    theoryEn:
      'LoRa (SX1276) uses chirp spread-spectrum modulation for long-range, low-power sub-GHz links. Two independent MCUs drive separate SX1276 transceivers over SPI and exchange RF packets wirelessly.',
    codeWalkthroughTr: [
      'Verici MCU (TX) periyodik olarak sensör/sayaç paketini LoRa.beginPacket() / endPacket() ile yayınlar.',
      'Alıcı MCU (RX) LoRa.parsePacket() ile paketi yakalar, RSSI sinyal gücünü okur ve Seri Monitör’de gösterir.',
    ],
    codeWalkthroughEn: [
      'TX MCU formats and transmits packets via LoRa.beginPacket()/endPacket().',
      'RX MCU polls LoRa.parsePacket(), reads RSSI, and logs received payloads.',
    ],
    experimentsTr: [
      'Seri Monitör’de "Tümü" görünümünü seçip iki MCU’nun renkli loglarını yan yana izle; Bus Sniffer’da LoRa paketlerini gör.',
      'Verici kartın PWR düğmesini kapatıp alıcının paket akışının durduğunu doğrula.',
    ],
    experimentsEn: [
      'Select All MCUs in Serial Monitor and inspect live LoRa frames in Bus Sniffer.',
      'Toggle the TX board PWR switch OFF to verify wireless link drop.',
    ],
  },

  'multi-mcu-canbus': {
    theoryTr:
      'CAN-Bus (Controller Area Network), otomotiv ve endüstriyel otomasyonda kullanılan diferansiyel (CANH / CANL) haberleşme protokolüdür. Diferansiyel hat parazite yüksek direnç sağlar; mesajlar düğüm adresine değil, öncelikli 11-bit CAN ID’sine (örn. 0x120) göre yayınlanır.',
    theoryEn:
      'CAN-Bus uses differential signaling (CANH/CANL) for noise-immune automotive and industrial networking. Frames are addressed by priority 11-bit arbitration IDs rather than node addresses.',
    codeWalkthroughTr: [
      'ESP32 ve Uno kendi MCP2515 SPI CAN denetleyicilerini 500 kbps hızda başlatır.',
      'Gönderici düğüm CAN ID + 8 baytlık veri çerçevesini hatta basar; alıcı düğüm kimliği doğrulayıp veriyi işler.',
    ],
    codeWalkthroughEn: [
      'Both MCUs initialize their MCP2515 SPI controllers at 500 kbps.',
      'Sender transmits an 11-bit CAN frame; receiver filters and decodes the payload.',
    ],
    experimentsTr: [
      'Bus Sniffer sekmesinde CAN çerçevelerinin ID ve HEX veri baytlarını incele.',
      'CANH veya CANL kablolarından birini silerek diferansiyel hattın kesildiğini gör.',
    ],
    experimentsEn: [
      'Inspect decoded CAN frame IDs and hex bytes in Bus Sniffer.',
    ],
  },

  'multi-mcu-rs485-modbus': {
    theoryTr:
      'RS-485, uzun mesafeli (1200 m’ye kadar) endüstriyel haberleşme için diferansiyel A/B çiftini kullanır. Yarı çift yönlü (half-duplex) olduğundan MAX485 üzerindeki DE/RE pini gönderirken HIGH, dinlerken LOW yapılır. Modbus RTU protokolü her paketi CRC-16 sağlama toplamıyla doğrular.',
    theoryEn:
      'RS-485 uses a differential A/B twisted pair for long-distance industrial links. Because it is half-duplex, DE/RE is driven HIGH to transmit and LOW to receive. Modbus RTU protects every frame with a CRC-16 checksum.',
    codeWalkthroughTr: [
      'Master (Mega 2560), DE/RE’yi HIGH yapıp Slave #1 için 0x03 (Read Holding Registers) Modbus isteği yollar, ardından LOW yapıp yanıt bekler.',
      'Slave (Nano), isteğin CRC-16 değerini doğrular ve register verilerini yanıt çerçevesi olarak geri gönderir.',
    ],
    codeWalkthroughEn: [
      'Master asserts DE/RE HIGH to send a Modbus 0x03 read request, then switches LOW to listen.',
      'Slave validates CRC-16 and responds with holding register values.',
    ],
    experimentsTr: [
      'Bus Sniffer’da RS-485/Modbus RTU sorgu ve yanıt paketlerinin adres/fonksiyon kodlarını incele.',
      'Lojik Analizör’ü DE/RE pinine bağlayıp gönderme/dinleme yön geçişini gör.',
    ],
    experimentsEn: [
      'Inspect Modbus RTU function code 0x03 request/response pairs in Bus Sniffer.',
    ],
  },

  'multi-mcu-espnow-mqtt': {
    theoryTr:
      'ESP-NOW, Espressif’in Wi-Fi yönlendirici (router) gerektirmeden doğrudan MAC adresi veya yayın (FF:FF:FF:FF:FF:FF) üzerinden milisaniyeler içinde paket gönderen düşük gecikmeli protokolüdür. Ağ geçidi (gateway) ESP32, aldığı ESP-NOW verisini MQTT broker’a yayınlar.',
    theoryEn:
      'ESP-NOW is Espressif’s connectionless, low-latency peer-to-peer Wi-Fi protocol (no router needed). The gateway ESP32 receives ESP-NOW sensor packets and bridges them onto an MQTT topic.',
    codeWalkthroughTr: [
      'Sensör düğümü veriyi esp_now_send() ile yayınlar.',
      'Ağ geçidi düğümü register_recv_cb() geri çağrısında paketi alır ve MQTT publish() ile bulut konusuna aktarır.',
    ],
    codeWalkthroughEn: [
      'Sensor node broadcasts telemetry via esp_now_send().',
      'Gateway node handles packets in register_recv_cb() and publishes them to MQTT.',
    ],
    experimentsTr: [
      'Bus Sniffer’da ESP-NOW ve MQTT paket akışını canlı izle.',
      'İki ESP32 kartını aynı anda Split (Bölünmüş) görünümde incele ve sensör kartını duraklatarak ağ geçidini test et.',
    ],
    experimentsEn: [
      'Watch both ESP-NOW and MQTT traffic in Bus Sniffer while toggling the sensor node.',
    ],
  },

  'esp32-wifi-http-iot': {
    theoryTr:
      'ESP32 dahili 2.4 GHz Wi-Fi radyosu ile yerel ağa bağlanır, DHCP’den IP adresi alır ve HTTP REST API (GET/POST) üzerinden veri gönderip alabilir. IoT sensör düğümlerinin temel mimarisi budur.',
    theoryEn:
      'ESP32 connects to 2.4 GHz Wi-Fi, obtains an IP address, and communicates with RESTful web services over HTTP GET/POST — the core architecture of modern IoT devices.',
    codeWalkthroughTr: [
      'WiFi.scanNetworks() çevredeki ağları listeler; WiFi.begin() ile bağlantı kurulup IP ve RSSI alınır.',
      'HTTPClient ile GET/POST istekleri atılır; Seri Monitör komutlarıyla (SCAN, GET, POST) anlık test yapılabilir.',
    ],
    codeWalkthroughEn: [
      'Scans Wi-Fi networks, connects with WiFi.begin(), and reports IP/RSSI.',
      'Executes HTTP GET/POST requests on demand via Serial commands.',
    ],
    experimentsTr: [
      'Aşağıdaki SCAN, GET ve POST butonlarına tıklayıp Bus Sniffer’da HTTP durum kodlarını (200 OK) incele.',
    ],
    experimentsEn: [
      'Click SCAN, GET, and POST below and inspect HTTP 200 responses in Bus Sniffer.',
    ],
  },

  'esp32-bluetooth-audio-synth': {
    theoryTr:
      'ESP32 Bluetooth Classic (SPP) seri port profili üzerinden kablosuz komut alır ve seçilen müzik notasına göre PWM/kare dalga frekansı (örn. Do=262 Hz, La=440 Hz) üreterek 8 Ω hoparlörü sürer. Web Audio API bu frekansı tarayıcıda gerçek zamanlı sentezler.',
    theoryEn:
      'ESP32 receives wireless commands over Bluetooth Classic SPP and generates square-wave audio frequencies (e.g., C4=262 Hz, A4=440 Hz) synthesized live through Web Audio.',
    codeWalkthroughTr: [
      'BluetoothSerial başlatılır ve gelen karakterler (SCALE, C4..C5, STOP) nota frekans tablosuyla eşleştirilir.',
      'tone() fonksiyonu ilgili frekansı hoparlör pinine uygular ve Seri Monitör’e çalınan notayı yazar.',
    ],
    codeWalkthroughEn: [
      'Initializes BluetoothSerial and maps incoming note commands to frequencies.',
      'Drives the speaker pin with tone() and logs active pitch telemetry.',
    ],
    experimentsTr: [
      'Üst çubuktaki hoparlör (ses) butonunu açıp SCALE veya A4 komutlarına tıklayarak canlı ses sentezini dinle.',
      'Osiloskop + FFT sekmesinde A4 (440 Hz) çalarken frekans spektrumundaki tepe noktasını doğrula.',
    ],
    experimentsEn: [
      'Unmute the top-bar speaker button, click SCALE or A4, and verify the 440 Hz peak on Oscilloscope FFT.',
    ],
  },

  'uno-hc05-solar-battery-lab': {
    theoryTr:
      'Güneş paneli ışınıma (W/m²) bağlı gerilim üretir; TP4056 entegresi 18650 Li-ion pili 4.20 V CC/CV profiliyle şarj eder. Li-ion piller deşarj oldukça açık devre gerilimi (OCV) 4.2 V’tan 3.0 V’a doğrusal olmayan bir eğriyle düşer. Arduino A0’dan hücre voltajını, INA219’dan (I2C) akımı okuyup HC-05 Bluetooth üzerinden iletir.',
    theoryEn:
      'The solar panel generates irradiance-dependent power; TP4056 charges the 18650 Li-ion cell with a 4.20 V CC/CV profile. As SoC drops, real Li-ion OCV sags nonlinearly from 4.2 V to 3.0 V while Arduino measures voltage (A0) and current (INA219) and transmits over HC-05 Bluetooth.',
    codeWalkthroughTr: [
      'analogRead(A0) × (5.0 / 1023.0) ile 18650 hücre gerilimi hesaplanır ve yaklaşık şarj yüzdesi (SoC %) tahmin edilir.',
      'INA219 I2C sensöründen bara gerilimi ve akım okunur; BAT/STATUS/AT komutlarına UART üzerinden yanıt verilir.',
    ],
    codeWalkthroughEn: [
      'Samples cell voltage on A0 ADC and estimates Li-ion State of Charge (SoC %).',
      'Reads bus voltage and current from INA219 over I2C and answers BAT/STATUS/AT commands.',
    ],
    experimentsTr: [
      'Güneş paneli ışınımını 1000 → 0 W/m² yap ve TP4056’nın şarj modundan pil besleme moduna geçişini gözlemle.',
      '18650 pil SoC değerini %10’a düşürüp iç direnç kaynaklı gerilim çökmesini (sag) Seri Plotter’da izle.',
    ],
    experimentsEn: [
      'Drop solar irradiance to 0 W/m² to watch TP4056 switch to battery discharge mode.',
      'Lower 18650 SoC to 10% and observe internal-resistance voltage sag on Serial Plotter.',
    ],
  },

  'multi-mcu-uart-bridge': {
    theoryTr:
      'UART asenkron seri haberleşmede vericinin TX pini alıcının RX pinine (ve tersi) çapraz bağlanır. Tek uçlu (single-ended) bir protokol olduğu için iki kartın GND pinleri mutlaka birleştirilmelidir; aksi halde lojik 1/0 eşiği belirsizleşir ve ERC005 hatası oluşur. SoftwareSerial, USB Seri Monitörü meşgul etmeden herhangi iki dijital pini (D10/D11) UART olarak kullanır.',
    theoryEn:
      'Asynchronous UART requires crossed TX→RX / RX→TX wiring plus a shared common GND reference for single-ended logic thresholds (missing GND triggers ERC005). SoftwareSerial frees hardware USB Serial for debugging while talking over D10/D11.',
    codeWalkthroughTr: [
      'Uno (uno/main.cpp) SoftwareSerial(10, 11) ile D11’den PING/LED_ON/LED_OFF yollar ve D10’dan gelen yanıtları USB Seri Monitör’e basar.',
      'Nano (nano/main.cpp) gelen komutu ayrıştırır, D13 LED’ini sürer ve Uno’ya PONG / ACK yanıtı döner.',
    ],
    codeWalkthroughEn: [
      'Uno transmits commands over SoftwareSerial TX (D11) and logs replies received on D10.',
      'Nano parses incoming commands, drives the D13 LED, and sends back PONG/ACK frames.',
    ],
    experimentsTr: [
      'Ortak GND kablosunu silip çalıştır: ERC005 ortak toprak hatasının çıktığını ve iki MCU arasındaki haberleşmenin koptuğunu doğrula.',
      'Nano’nun kart üstündeki PWR düğmesini kapatıp Uno’nun artık PONG almadığını gör.',
    ],
    experimentsEn: [
      'Delete the shared GND wire and rerun to see ERC005 and link loss.',
      'Toggle Nano PWR OFF to verify Uno stops receiving PONG replies.',
    ],
  },

  'analog-opamp-rectifier-lab': {
    theoryTr:
      'Tam dalga köprü doğrultucu (MB6S), 4 diyot kullanarak AC gerilimin hem pozitif hem negatif yarı dalgasını tek yöne çevirir (her yarı döngüde 2 diyot iletimde olduğu için ≈ 1.4 V düşüm oluşur). Kapalı çevrim evirmeyen Op-Amp (LM358N) negatif geri besleme ile Vout = (1 + Rf / R1) × Vin kazancı sağlar: Rf = R1 = 10 kΩ iken kazanç tam 2.0’dır.',
    theoryEn:
      'A 4-diode full-wave bridge rectifier steers both AC half-cycles in one direction (~1.4 V two-diode drop), smoothed by the 470 µF capacitor. Below it, negative feedback around the LM358N sets non-inverting gain Av = 1 + Rf/R1 = 2.0.',
    codeWalkthroughTr: [
      'Bu devre %100 analog MNA Newton-Raphson fiziğiyle çalışır — mikrodenetleyici veya kod yoktur.',
    ],
    codeWalkthroughEn: [
      'Solved 100% by nonlinear MNA Newton-Raphson physics — zero firmware or MCU.',
    ],
    experimentsTr: [
      'rf direncini 20 kΩ yapıp çalıştır: kazancın Av = 1 + 20k/10k = 3.0 olup OUT1 geriliminin 1.5 V → 4.5 V’a çıktığını V tuşuyla ölç.',
      'vin kaynağını 4.5 V’a çıkar: çıkışın 9 V’a değil, gerçek LM358N üst ray sınırı olan Vcc − 1.2 V ≈ 7.8 V’a kırpıldığını (clipping) gör!',
    ],
    experimentsEn: [
      'Change rf to 20 kΩ and verify Av = 3.0 (OUT1 = 4.5 V) with the V voltage overlay.',
      'Raise vin to 4.5 V and observe real LM358N single-supply rail clipping at Vcc − 1.2 V ≈ 7.8 V.',
    ],
  },

  'digital-logic-counter-lab': {
    theoryTr:
      '74HC74 D Flip-Flop’un evrilmiş çıkışı (1Q̄) kendi D girişine geri bağlandığında her yükselen saat kenarında durum terslenir (Toggle / T Flip-Flop) ve giriş frekansı tam 2’ye bölünür (f/2). CD4017 onluk sayıcı ise her saat darbesinde Q0’dan Q9’a kadar sırayla tek bir çıkışı HIGH yapar.',
    theoryEn:
      'Feeding 1Q̄ back to 1D turns a 74HC74 D flip-flop into a divide-by-2 frequency divider (f_out = f_clk / 2). The CD4017 Johnson decade counter advances one active-HIGH output (Q0→Q9) per rising clock edge.',
    codeWalkthroughTr: [
      'Tamamen donanımsal dijital lojik devresidir — kod yazmadan saat, flip-flop ve sayıcı fiziğini öğretir.',
    ],
    codeWalkthroughEn: [
      'Pure hardware digital logic circuit demonstrating sequential flip-flop and counter behavior without code.',
    ],
    experimentsTr: [
      'Paletten bir 74HC02 (NOR) veya 74HC08 (AND) kapısı ekleyip CD4017 çıkışlarını kendi kombinasyonel lojik devrene bağla.',
      'CD4017 Q3 çıkışını RST pinine bağlayarak 10’luk sayıcıyı Modulo-3 (0-1-2) sayıcıya dönüştür!',
    ],
    experimentsEn: [
      'Wire CD4017 Q3 back into RST to build a Modulo-3 counter (0-1-2 reset loop).',
    ],
  },
};
