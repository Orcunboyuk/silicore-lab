const l={"uno-traffic-blink":{theoryTr:"Her LED’in seri 220 Ω direnci vardır. Kırmızı LED’in ileri gerilimi Vf ≈ 2.0 V olduğu için Ohm Yasası ile akım I = (5 V − 2.0 V) / 220 Ω ≈ 13.6 mA’de sınırlanır; böylece hem LED hem de Arduino pini (maks 40 mA) güvenle çalışır. Buton INPUT_PULLUP ile bağlandığı için basılmadığında 5 V (HIGH), basıldığında GND’ye çekilerek 0 V (LOW) okunur.",theoryEn:"Each LED uses a 220 Ω series resistor. With Vf ≈ 2.0 V, Ohm’s law limits current to I = (5 V − 2.0 V) / 220 Ω ≈ 13.6 mA, protecting both the LED and MCU pin (max 40 mA). The button uses internal INPUT_PULLUP (~35 kΩ to 5 V), so idle reads HIGH and pressed pulls LOW to GND.",codeWalkthroughTr:["setup(): D13/D12/D11 çıkış (OUTPUT), D2 dahili pull-up’lı giriş (INPUT_PULLUP) olarak ayarlanır ve Seri Monitör 115200 baud’da açılır.","loop(): millis() zamanlayıcısı ile işlemciyi kilitlemeden (blocking delay olmadan) Kırmızı → Sarı → Yeşil durum makinesi döner.","Butona basıldığında veya Seri Monitör’den PED/NEXT gönderildiğinde yaya geçişi öncelikli olarak tetiklenir."],codeWalkthroughEn:["setup(): Configures D13/D12/D11 as OUTPUT, D2 as INPUT_PULLUP, and starts Serial at 115200 baud.","loop(): Advances a non-blocking Red → Yellow → Green state machine.","Pressing the button or sending PED/NEXT over Serial triggers an immediate pedestrian phase."],experimentsTr:["Bir LED’in direncini Inspector’dan 10 Ω yapıp çalıştır: akımın 50 mA’i aşıp LED’in yanmasını ve ERC002/ERC008 uyarısını gözlemle.","Tuvalde V tuşuna basıp Kırmızı LED yanarken anot ve katot pin voltajları arasındaki ~2.0 V farkı ölç."],experimentsEn:["Lower one resistor to 10 Ω in the Inspector and run: watch the LED burn out from overcurrent and trigger ERC warnings.","Press V on the canvas to verify the ~2.0 V forward drop across a lit red LED."]},"uno-ultrasonic-oled-buzzer":{theoryTr:"HC-SR04 ultrasonik sensör 40 kHz ses dalgası gönderip yankının dönüş süresini (ECHO darbe genişliği) ölçer. Ses hızı ≈ 343 m/s (0.0343 cm/µs) olduğundan mesafe d = (süre_µs × 0.0343) / 2 formülüyle hesaplanır (gidiş-geliş olduğu için 2’ye bölünür). SSD1306 OLED ekran ise sadece 2 kablo (SDA/SCL) ile I2C (0x3C) üzerinden pikselleri günceller.",theoryEn:"The HC-SR04 emits a 40 kHz ultrasonic burst and outputs an ECHO pulse proportional to round-trip time. Using speed of sound ~0.0343 cm/µs, distance is d = (duration_us × 0.0343) / 2. The SSD1306 OLED updates pixels over 2-wire I2C (address 0x3C).",codeWalkthroughTr:["TRIG pinine 10 µs’lik bir HIGH darbesi gönderilir ve pulseIn(ECHO, HIGH) ile yankı süresi mikrosaniye cinsinden ölçülür.","Hesaplanan cm değeri OLED ekrana çubuk grafik olarak çizilir ve Seri Monitör’e yazılır.","Mesafe alarm eşiğinin altına inerse tone() ile piezo buzzer’dan yakınlık frekansında ses üretilir."],codeWalkthroughEn:["Sends a 10 µs HIGH pulse on TRIG and measures the returning ECHO pulse width with pulseIn().","Converts microseconds to centimeters, draws a live bar graph on the SSD1306 OLED, and logs telemetry.","Drives the piezo buzzer with tone() at a higher pitch as the obstacle gets closer."],experimentsTr:["Üst çubuktan hoparlör ikonunu aç ve sensör mesafesini 10 cm’nin altına çekerek gerçek zamanlı buzzer uyarısını duy.","I2C/Bus Sniffer sekmesini açıp 0x3C adresine giden SSD1306 komut paketlerini incele."],experimentsEn:["Unmute audio in the top bar and slide distance below 10 cm to hear live proximity pitch changes.","Open Bus Sniffer to inspect I2C frames addressed to 0x3C."]},"esp32-weather-station":{theoryTr:"I2C (Inter-Integrated Circuit) aynı 2 kablo (SDA veri, SCL saat) üzerinde birden fazla cihazın farklı adreslerle haberleşmesini sağlar. Bu devrede ESP32’nin GPIO21/GPIO22 hattına hem BME280 sensörü (0x76) hem de 16×2 LCD (0x27) paralel bağlıdır. ESP32 3.3V mantık seviyesi kullanır.",theoryEn:"I2C lets multiple slaves share just two wires (SDA data, SCL clock) via unique 7-bit addresses. Here, ESP32 GPIO21/GPIO22 simultaneously talks to the BME280 sensor (0x76) and 16×2 LCD backpack (0x27).",codeWalkthroughTr:["Wire.begin(21, 22) ile ESP32 I2C donanım hattı başlatılır; ardından BME280 ve I2C LCD sürücüleri kurulur.","Her döngüde BME280’den sıcaklık (°C), nem (%) ve basınç (hPa) okunup LCD’nin iki satırına yazılır.","Aynı ölçümler Seri Plotter uyumlu formatta UART üzerinden gönderilir."],codeWalkthroughEn:["Initializes ESP32 I2C on GPIO21/GPIO22 and sets up both BME280 and the I2C LCD.","Reads temperature, humidity, and barometric pressure each cycle and refreshes the 16×2 display.","Streams formatted telemetry to Serial Monitor / Plotter."],experimentsTr:["BME280’e tıklayıp sıcaklık ve nem sürgülerini değiştir; LCD’nin ve Seri Plotter grafiğinin anında güncellendiğini gör.","BME280’in GND kablosunu silip tekrar çalıştır: ortak toprak olmadan sensörün neden yanıt vermediğini gözlemle."],experimentsEn:["Sweep BME280 temperature and humidity sliders and watch both the LCD and Serial Plotter react live.","Delete the BME280 GND wire and rerun to verify why ungrounded peripherals stop answering on I2C."]},"uno-neopixel-hsv":{theoryTr:"WS2812B (NeoPixel) adreslenebilir LED’ler tek bir veri hattı (DIN) üzerinden 800 kHz zamanlamalı 24-bit RGB renk verisi alır. 16 LED tam beyazda ~960 mA çekebilir; bu da USB’nin 500 mA sınırını aşar (ERC009 uyarısının gerçek mühendislik sebebi budur). Potansiyometre 0–5 V gerilim bölücü olarak A0’a 10-bit (0–1023) analog değer verir.",theoryEn:"WS2812B NeoPixels cascade 24-bit RGB color frames over a single 800 kHz data line. 16 LEDs at full white can draw >500 mA, illustrating why USB power budgets (ERC009) matter in real hardware. The potentiometer forms a 0–5 V divider read by A0 (0–1023).",codeWalkthroughTr:["analogRead(A0) ile potansiyometre konumu okunur ve animasyon hızı / HSV renk tonu kaymasına dönüştürülür.","Her piksel için ColorHSV() ile gökkuşağı RGB değerleri hesaplanıp strip.show() ile şeride aktarılır."],codeWalkthroughEn:["Reads A0 potentiometer voltage to modulate animation speed and HSV hue offset.","Computes rainbow RGB values per pixel and pushes the frame via strip.show()."],experimentsTr:["Güç & ERC sekmesini açıp parlaklık/renk değiştikçe USB 500 mA akım bütçesinin nasıl etkilendiğini incele.","Koddaki parlaklığı (setBrightness) 255’ten 60’a düşürerek akım tasarrufunu gözlemle."],experimentsEn:["Inspect Power & ERC while varying brightness to see USB 500 mA budget behavior.","Reduce setBrightness() in code and compare total current draw."]},"uno-rfid-smartlock":{theoryTr:"MFRC522 RFID okuyucu 13.56 MHz NFC kart UID’lerini SPI veri yolu (MOSI, MISO, SCK, CS/SS) üzerinden Arduino’ya iletir. Servo motor ise 50 Hz (20 ms periyotlu) PWM sinyalinde 1 ms (0°) – 2 ms (180°) darbe genişliğiyle kilit dilini hareket ettirir.",theoryEn:"The MFRC522 reads 13.56 MHz RFID card UIDs over 4-wire SPI (MOSI/MISO/SCK/SS). The servo motor positions the lock bolt using 50 Hz PWM pulses between 1 ms (0°) and 2 ms (180°).",codeWalkthroughTr:["SPI ve MFRC522 başlatılır; servo başlangıçta kilitli (0°) konumuna alınır.","Kart yaklaştırıldığında veya Seri Monitör’den TAP/UNLOCK gönderildiğinde UID yetkili liste ile karşılaştırılır.","Yetkili kartta servo 90°’ye dönerek kilidi açar, yeşil LED yanar; yetkisiz kartta kırmızı LED + uyarı sesi verilir."],codeWalkthroughEn:["Initializes SPI, MFRC522, and parks the servo at 0° (locked).","Checks scanned card UIDs (or Serial TAP/UNLOCK commands) against the authorized UID.","Unlocks to 90° with green LED on match, or rejects with red LED and alarm tone."],experimentsTr:["MFRC522 kartına tıklayıp farklı bir UID yazarak yetkisiz kart reddi senaryosunu test et.","Lojik Analizör’den D13 (SCK) ve D10 (SS) pinlerini izleyip SPI transferini gör."],experimentsEn:["Change the RFID card UID attribute to an unauthorized value and verify access rejection.","Probe D13 (SCK) and D10 (SS) in the Logic Analyzer to observe SPI bursts."]},"stm32-imu-gimbal":{theoryTr:"MPU-6050 6 eksenli MEMS sensörü (3 eksen ivmeölçer + 3 eksen jiroskop) I2C (0x68) üzerinden eğim (pitch/roll) verisi verir. Gimbal denetleyicisi bu açıyı ters yönde servo açısına çevirerek kamerayı yatayda sabit tutar (kapalı çevrim oransal kontrol).",theoryEn:"The MPU-6050 6-axis IMU (accelerometer + gyroscope) reports tilt over I2C (0x68). The STM32 gimbal controller maps measured pitch/roll into opposing servo commands to stabilize the platform.",codeWalkthroughTr:["STM32F103 Blue Pill, PB6/PB7 I2C hattından MPU-6050’yi uyandırır ve ivme/açı kayıtlarını okur.","Okunan açı değerleri servo sınırlarına (0°–180°) haritalanıp iki eksenli servolara yazılır."],codeWalkthroughEn:["Wakes the MPU-6050 on STM32 PB6/PB7 I2C and polls orientation registers.","Maps pitch/roll angles into compensating 0°–180° servo angles."],experimentsTr:["MPU-6050 sensörüne tıklayıp Pitch ve Roll sürgülerini oynat; servoların ters yönde dengeleme yaptığını izle.","Seri Plotter’ı açıp açı değişimini canlı grafik olarak kaydet."],experimentsEn:["Adjust MPU-6050 Pitch/Roll sliders and observe live counter-rotation on both servos.","Open Serial Plotter to graph orientation angles in real time."]},"mega-stepper-encoder":{theoryTr:"A4988 step motor sürücüsü, STEP pinine gelen her yükselen kenarda motoru bir adım (1.8° → tam turda 200 adım) döndürür; DIR pini dönüş yönünü belirler. Döner enkoder (CLK/DT) ise 90° faz farklı iki kare dalga (quadrature) üreterek hem yönü hem adım sayısını bildirir.",theoryEn:"The A4988 stepper driver advances the NEMA17 motor by one step (1.8°, 200 steps/rev) on every rising edge of STEP, with direction set by DIR. The rotary encoder outputs 90° phase-shifted quadrature signals (CLK/DT) to track rotation.",codeWalkthroughTr:["Enkoder veya Seri komutlar (CW, CCW, HOME) hedef adım konumunu günceller.","Mevcut konum hedeften farklıysa DIR pini ayarlanır ve STEP pinine düzenli darbeler gönderilir."],codeWalkthroughEn:["Updates the target step position from encoder turns or Serial commands (CW/CCW/HOME).","Sets DIR and pulses STEP until the stepper reaches the target position."],experimentsTr:["Osiloskop veya Lojik Analizör’ü STEP ve DIR pinlerine bağlayıp adım darbe frekansını ölç.","Seri Monitör’den CW ve CCW komutlarıyla açısal konumlamayı doğrula."],experimentsEn:["Probe STEP and DIR on the Logic Analyzer to measure step pulse frequency.","Use CW/CCW Serial commands and verify motor shaft angle tracking."]},"esp32-gps-sd-power":{theoryTr:"Bu proje üç farklı haberleşme protokolünü aynı anda kullanır: NEO-6M GPS modülü UART üzerinden NMEA-0183 ($GPGGA/$GPRMC) satırları gönderir, TI INA219 akım/gerilim sensörü I2C (0x40) üzerinden güç ölçer, MicroSD kart ise SPI üzerinden kayıt dosyası tutar.",theoryEn:"Combines three hardware buses simultaneously: NEO-6M GPS streams NMEA-0183 sentences over UART, INA219 measures bus voltage/current over I2C (0x40), and MicroSD logs telemetry over SPI.",codeWalkthroughTr:["UART2’den gelen NMEA karakterleri TinyGPSPlus ile enlem/boylam/uydu sayısına ayrıştırılır.","INA219’dan gerilim (V) ve akım (mA) okunup güç (mW = V × mA) hesaplanır.","Birleştirilen kayıt satırı hem Seri Monitör’e yazılır hem de sanal MicroSD kart dosyasına eklenir."],codeWalkthroughEn:["Parses NMEA sentences from UART2 into latitude, longitude, and fix metadata.","Reads voltage and current from INA219 over I2C to compute power.","Appends CSV log rows to the virtual MicroSD card over SPI and prints to Serial."],experimentsTr:["GPS modülüne tıklayıp enlem/boylam veya hız değerini değiştir; Bus Sniffer sekmesinde MicroSD dosya kaydını gör.","INA219 akım sürgüsünü artırıp hesaplanan güç (mW) değerinin doğruluğunu kontrol et."],experimentsEn:["Modify GPS coordinates or INA219 current and inspect the logged MicroSD file in Bus Sniffer."]},"analog-555-astable":{theoryTr:"NE555 entegresi kararsız (astable) multivibratör modunda dışarıdan hiç yazılım olmadan kare dalga üretir. Frekans f = 1.44 / ((R1 + 2·R2) · C) ve görev döngüsü (duty cycle) D = (R1 + R2) / (R1 + 2·R2) formülleriyle belirlenir. Kondansatör Vcc’nin 1/3’ü ile 2/3’ü arasında sürekli dolup boşalır.",theoryEn:"In astable mode, the NE555 generates a continuous square wave purely via analog RC physics: f = 1.44 / ((R1 + 2·R2) · C) and duty cycle D = (R1 + R2) / (R1 + 2·R2), oscillating the capacitor between 1/3 and 2/3 of Vcc.",codeWalkthroughTr:["Bu devre %100 donanımsal (analog) çalışır — mikrodenetleyici veya kod gerektirmez!","555’in OUT (Pin 3) çıkışı LED’i doğrudan periyodik olarak yakıp söndürür."],codeWalkthroughEn:["Pure analog hardware circuit — zero firmware or MCU needed.","NE555 OUT (Pin 3) drives the indicator LED directly with the calculated square wave."],experimentsTr:["R2 direncinin değerini Inspector’dan yarıya indir ve Osiloskop’ta çıkış frekansının yükseldiğini doğrula.","Osiloskop kanalını kondansatör (THR/TRG) pinine bağlayıp 1/3 Vcc – 2/3 Vcc testere dalgasını izle."],experimentsEn:["Halve R2 in the Inspector and verify the frequency increase on the Oscilloscope.","Probe the capacitor node to observe the classic 1/3–2/3 Vcc exponential charge/discharge waveform."]},"avr-asm-baremetal":{theoryTr:"Arduino kütüphaneleri olmadan doğrudan ATmega328P’nin DDRB (yön kayıtçısı) ve PORTB (çıkış kayıtçısı) bellek adreslerine yazarak donanımı saat çevrimi (cycle) hassasiyetinde kontrol eder. Bu şablon gerçek `avr8js` makine kodu simülatörüyle çalışır.",theoryEn:"Bypasses Arduino libraries to directly manipulate ATmega328P DDRB (direction) and PORTB (output) I/O registers at cycle accuracy on the real `avr8js` AVR instruction-set simulator.",codeWalkthroughTr:["SBI DDRB, 5 komutu PB5 (Arduino D13) pinini çıkış yapar.","Ana döngüde PORTB biti terslenerek (toggle) LED yakılıp söndürülür ve iç içe döngüyle donanımsal gecikme sağlanır."],codeWalkthroughEn:["Sets bit 5 of DDRB to configure PB5 (D13) as an output.","Toggles PORTB bit 5 in a tight assembly loop with calibrated delay cycles."],experimentsTr:["CPU/RAM (Silicon Inspector) sekmesini açıp program sayacını (PC) ve R16–R31 / PORTB kayıtçılarını adım adım (Adım butonuyla) izle."],experimentsEn:["Open CPU/RAM (Silicon Inspector) and single-step the CPU to watch PC, DDRB, and PORTB registers change."]},"pico-micropython-hub":{theoryTr:"Raspberry Pi Pico (RP2040, 3.3V) üzerinde C++ yerine etkileşimli MicroPython çalıştırır. `machine.I2C` ile OLED ekrana (GP0/GP1), `machine.Pin` ve `dht` sürücüsüyle dijital sıcaklık sensörüne bağlanır.",theoryEn:"Runs MicroPython on Raspberry Pi Pico (RP2040, 3.3V logic), using `machine.I2C` on GP0/GP1 for the SSD1306 OLED and `dht` for single-wire temperature/humidity reads.",codeWalkthroughTr:["I2C(0, sda=Pin(0), scl=Pin(1)) ile OLED ekran, Pin ile DHT22 sensörü tanımlanır.","Sonsuz while True döngüsünde sensör okunur, OLED ekran temizlenip güncel değerler yazdırılır ve REPL/Seri Monitör’e basılır."],codeWalkthroughEn:["Configures I2C(0) on GP0/GP1 for SSD1306 and initializes the DHT22 sensor pin.","Loops continuously to measure temp/humidity, redraw the OLED, and print telemetry."],experimentsTr:["Python kodundaki OLED başlık metnini değiştirip Ctrl+S ile anında yeniden çalıştır.","DHT22 sıcaklık değerini değiştirerek OLED güncellemesini doğrula."],experimentsEn:["Edit the OLED header string in main.py and press Ctrl+S to hot-reload."]},"blank-workbench":{theoryTr:"Kendi sıfırdan projeni kurman için hazır bir breadboard ve Arduino Uno R3 içerir. Breadboard’da üst/alt yatay şeritler (+/−) güç barası, orta dikey 5’li sütunlar ise birbirine kısa devredir; ortadaki yarık (ravine) iki tarafı izole eder.",theoryEn:"A clean Arduino Uno R3 + breadboard starter. On a breadboard, horizontal top/bottom rails distribute power, while vertical 5-hole columns connect pins across each side of the center ravine.",codeWalkthroughTr:["Varsayılan taslak D13 (dahili LED) pinini yakıp söndürür ve Seri Monitör’e canlı durum mesajı yazar."],codeWalkthroughEn:["Default sketch blinks the onboard LED on D13 and prints heartbeat telemetry to Serial."],experimentsTr:["Sol paletten bir LED + 220 Ω direnç ekleyip D8 → direnç → LED anodu → katot → GND devresini kur."],experimentsEn:["Drag an LED and 220 Ω resistor from the palette and build your own D8 → resistor → LED → GND circuit."]},"multi-mcu-lora":{theoryTr:"LoRa (SX1276, Sub-GHz 868/915 MHz) düşük güçle kilometrelerce menzil sunan chirp spread-spectrum (CSS) kablosuz modülasyondur. İki ayrı MCU (ESP32 verici + Uno alıcı) kendi SPI hatlarıyla SX1276 modüllerine bağlanır ve sanal RF ortamında paket alışverişi yapar.",theoryEn:"LoRa (SX1276) uses chirp spread-spectrum modulation for long-range, low-power sub-GHz links. Two independent MCUs drive separate SX1276 transceivers over SPI and exchange RF packets wirelessly.",codeWalkthroughTr:["Verici MCU (TX) periyodik olarak sensör/sayaç paketini LoRa.beginPacket() / endPacket() ile yayınlar.","Alıcı MCU (RX) LoRa.parsePacket() ile paketi yakalar, RSSI sinyal gücünü okur ve Seri Monitör’de gösterir."],codeWalkthroughEn:["TX MCU formats and transmits packets via LoRa.beginPacket()/endPacket().","RX MCU polls LoRa.parsePacket(), reads RSSI, and logs received payloads."],experimentsTr:['Seri Monitör’de "Tümü" görünümünü seçip iki MCU’nun renkli loglarını yan yana izle; Bus Sniffer’da LoRa paketlerini gör.',"Verici kartın PWR düğmesini kapatıp alıcının paket akışının durduğunu doğrula."],experimentsEn:["Select All MCUs in Serial Monitor and inspect live LoRa frames in Bus Sniffer.","Toggle the TX board PWR switch OFF to verify wireless link drop."]},"multi-mcu-canbus":{theoryTr:"CAN-Bus (Controller Area Network), otomotiv ve endüstriyel otomasyonda kullanılan diferansiyel (CANH / CANL) haberleşme protokolüdür. Diferansiyel hat parazite yüksek direnç sağlar; mesajlar düğüm adresine değil, öncelikli 11-bit CAN ID’sine (örn. 0x120) göre yayınlanır.",theoryEn:"CAN-Bus uses differential signaling (CANH/CANL) for noise-immune automotive and industrial networking. Frames are addressed by priority 11-bit arbitration IDs rather than node addresses.",codeWalkthroughTr:["ESP32 ve Uno kendi MCP2515 SPI CAN denetleyicilerini 500 kbps hızda başlatır.","Gönderici düğüm CAN ID + 8 baytlık veri çerçevesini hatta basar; alıcı düğüm kimliği doğrulayıp veriyi işler."],codeWalkthroughEn:["Both MCUs initialize their MCP2515 SPI controllers at 500 kbps.","Sender transmits an 11-bit CAN frame; receiver filters and decodes the payload."],experimentsTr:["Bus Sniffer sekmesinde CAN çerçevelerinin ID ve HEX veri baytlarını incele.","CANH veya CANL kablolarından birini silerek diferansiyel hattın kesildiğini gör."],experimentsEn:["Inspect decoded CAN frame IDs and hex bytes in Bus Sniffer."]},"multi-mcu-rs485-modbus":{theoryTr:"RS-485, uzun mesafeli (1200 m’ye kadar) endüstriyel haberleşme için diferansiyel A/B çiftini kullanır. Yarı çift yönlü (half-duplex) olduğundan MAX485 üzerindeki DE/RE pini gönderirken HIGH, dinlerken LOW yapılır. Modbus RTU protokolü her paketi CRC-16 sağlama toplamıyla doğrular.",theoryEn:"RS-485 uses a differential A/B twisted pair for long-distance industrial links. Because it is half-duplex, DE/RE is driven HIGH to transmit and LOW to receive. Modbus RTU protects every frame with a CRC-16 checksum.",codeWalkthroughTr:["Master (Mega 2560), DE/RE’yi HIGH yapıp Slave #1 için 0x03 (Read Holding Registers) Modbus isteği yollar, ardından LOW yapıp yanıt bekler.","Slave (Nano), isteğin CRC-16 değerini doğrular ve register verilerini yanıt çerçevesi olarak geri gönderir."],codeWalkthroughEn:["Master asserts DE/RE HIGH to send a Modbus 0x03 read request, then switches LOW to listen.","Slave validates CRC-16 and responds with holding register values."],experimentsTr:["Bus Sniffer’da RS-485/Modbus RTU sorgu ve yanıt paketlerinin adres/fonksiyon kodlarını incele.","Lojik Analizör’ü DE/RE pinine bağlayıp gönderme/dinleme yön geçişini gör."],experimentsEn:["Inspect Modbus RTU function code 0x03 request/response pairs in Bus Sniffer."]},"multi-mcu-espnow-mqtt":{theoryTr:"ESP-NOW, Espressif’in Wi-Fi yönlendirici (router) gerektirmeden doğrudan MAC adresi veya yayın (FF:FF:FF:FF:FF:FF) üzerinden milisaniyeler içinde paket gönderen düşük gecikmeli protokolüdür. Ağ geçidi (gateway) ESP32, aldığı ESP-NOW verisini MQTT broker’a yayınlar.",theoryEn:"ESP-NOW is Espressif’s connectionless, low-latency peer-to-peer Wi-Fi protocol (no router needed). The gateway ESP32 receives ESP-NOW sensor packets and bridges them onto an MQTT topic.",codeWalkthroughTr:["Sensör düğümü veriyi esp_now_send() ile yayınlar.","Ağ geçidi düğümü register_recv_cb() geri çağrısında paketi alır ve MQTT publish() ile bulut konusuna aktarır."],codeWalkthroughEn:["Sensor node broadcasts telemetry via esp_now_send().","Gateway node handles packets in register_recv_cb() and publishes them to MQTT."],experimentsTr:["Bus Sniffer’da ESP-NOW ve MQTT paket akışını canlı izle.","İki ESP32 kartını aynı anda Split (Bölünmüş) görünümde incele ve sensör kartını duraklatarak ağ geçidini test et."],experimentsEn:["Watch both ESP-NOW and MQTT traffic in Bus Sniffer while toggling the sensor node."]},"esp32-wifi-http-iot":{theoryTr:"ESP32 dahili 2.4 GHz Wi-Fi radyosu ile yerel ağa bağlanır, DHCP’den IP adresi alır ve HTTP REST API (GET/POST) üzerinden veri gönderip alabilir. IoT sensör düğümlerinin temel mimarisi budur.",theoryEn:"ESP32 connects to 2.4 GHz Wi-Fi, obtains an IP address, and communicates with RESTful web services over HTTP GET/POST — the core architecture of modern IoT devices.",codeWalkthroughTr:["WiFi.scanNetworks() çevredeki ağları listeler; WiFi.begin() ile bağlantı kurulup IP ve RSSI alınır.","HTTPClient ile GET/POST istekleri atılır; Seri Monitör komutlarıyla (SCAN, GET, POST) anlık test yapılabilir."],codeWalkthroughEn:["Scans Wi-Fi networks, connects with WiFi.begin(), and reports IP/RSSI.","Executes HTTP GET/POST requests on demand via Serial commands."],experimentsTr:["Aşağıdaki SCAN, GET ve POST butonlarına tıklayıp Bus Sniffer’da HTTP durum kodlarını (200 OK) incele."],experimentsEn:["Click SCAN, GET, and POST below and inspect HTTP 200 responses in Bus Sniffer."]},"esp32-bluetooth-audio-synth":{theoryTr:"ESP32 Bluetooth Classic (SPP) seri port profili üzerinden kablosuz komut alır ve seçilen müzik notasına göre PWM/kare dalga frekansı (örn. Do=262 Hz, La=440 Hz) üreterek 8 Ω hoparlörü sürer. Web Audio API bu frekansı tarayıcıda gerçek zamanlı sentezler.",theoryEn:"ESP32 receives wireless commands over Bluetooth Classic SPP and generates square-wave audio frequencies (e.g., C4=262 Hz, A4=440 Hz) synthesized live through Web Audio.",codeWalkthroughTr:["BluetoothSerial başlatılır ve gelen karakterler (SCALE, C4..C5, STOP) nota frekans tablosuyla eşleştirilir.","tone() fonksiyonu ilgili frekansı hoparlör pinine uygular ve Seri Monitör’e çalınan notayı yazar."],codeWalkthroughEn:["Initializes BluetoothSerial and maps incoming note commands to frequencies.","Drives the speaker pin with tone() and logs active pitch telemetry."],experimentsTr:["Üst çubuktaki hoparlör (ses) butonunu açıp SCALE veya A4 komutlarına tıklayarak canlı ses sentezini dinle.","Osiloskop + FFT sekmesinde A4 (440 Hz) çalarken frekans spektrumundaki tepe noktasını doğrula."],experimentsEn:["Unmute the top-bar speaker button, click SCALE or A4, and verify the 440 Hz peak on Oscilloscope FFT."]},"uno-hc05-solar-battery-lab":{theoryTr:"Güneş paneli ışınıma (W/m²) bağlı gerilim üretir; TP4056 entegresi 18650 Li-ion pili 4.20 V CC/CV profiliyle şarj eder. Li-ion piller deşarj oldukça açık devre gerilimi (OCV) 4.2 V’tan 3.0 V’a doğrusal olmayan bir eğriyle düşer. Arduino A0’dan hücre voltajını, INA219’dan (I2C) akımı okuyup HC-05 Bluetooth üzerinden iletir.",theoryEn:"The solar panel generates irradiance-dependent power; TP4056 charges the 18650 Li-ion cell with a 4.20 V CC/CV profile. As SoC drops, real Li-ion OCV sags nonlinearly from 4.2 V to 3.0 V while Arduino measures voltage (A0) and current (INA219) and transmits over HC-05 Bluetooth.",codeWalkthroughTr:["analogRead(A0) × (5.0 / 1023.0) ile 18650 hücre gerilimi hesaplanır ve yaklaşık şarj yüzdesi (SoC %) tahmin edilir.","INA219 I2C sensöründen bara gerilimi ve akım okunur; BAT/STATUS/AT komutlarına UART üzerinden yanıt verilir."],codeWalkthroughEn:["Samples cell voltage on A0 ADC and estimates Li-ion State of Charge (SoC %).","Reads bus voltage and current from INA219 over I2C and answers BAT/STATUS/AT commands."],experimentsTr:["Güneş paneli ışınımını 1000 → 0 W/m² yap ve TP4056’nın şarj modundan pil besleme moduna geçişini gözlemle.","18650 pil SoC değerini %10’a düşürüp iç direnç kaynaklı gerilim çökmesini (sag) Seri Plotter’da izle."],experimentsEn:["Drop solar irradiance to 0 W/m² to watch TP4056 switch to battery discharge mode.","Lower 18650 SoC to 10% and observe internal-resistance voltage sag on Serial Plotter."]},"multi-mcu-uart-bridge":{theoryTr:"UART asenkron seri haberleşmede vericinin TX pini alıcının RX pinine (ve tersi) çapraz bağlanır. Tek uçlu (single-ended) bir protokol olduğu için iki kartın GND pinleri mutlaka birleştirilmelidir; aksi halde lojik 1/0 eşiği belirsizleşir ve ERC005 hatası oluşur. SoftwareSerial, USB Seri Monitörü meşgul etmeden herhangi iki dijital pini (D10/D11) UART olarak kullanır.",theoryEn:"Asynchronous UART requires crossed TX→RX / RX→TX wiring plus a shared common GND reference for single-ended logic thresholds (missing GND triggers ERC005). SoftwareSerial frees hardware USB Serial for debugging while talking over D10/D11.",codeWalkthroughTr:["Uno (uno/main.cpp) SoftwareSerial(10, 11) ile D11’den PING/LED_ON/LED_OFF yollar ve D10’dan gelen yanıtları USB Seri Monitör’e basar.","Nano (nano/main.cpp) gelen komutu ayrıştırır, D13 LED’ini sürer ve Uno’ya PONG / ACK yanıtı döner."],codeWalkthroughEn:["Uno transmits commands over SoftwareSerial TX (D11) and logs replies received on D10.","Nano parses incoming commands, drives the D13 LED, and sends back PONG/ACK frames."],experimentsTr:["Ortak GND kablosunu silip çalıştır: ERC005 ortak toprak hatasının çıktığını ve iki MCU arasındaki haberleşmenin koptuğunu doğrula.","Nano’nun kart üstündeki PWR düğmesini kapatıp Uno’nun artık PONG almadığını gör."],experimentsEn:["Delete the shared GND wire and rerun to see ERC005 and link loss.","Toggle Nano PWR OFF to verify Uno stops receiving PONG replies."]},"analog-opamp-rectifier-lab":{theoryTr:"Tam dalga köprü doğrultucu (MB6S), 4 diyot kullanarak AC gerilimin hem pozitif hem negatif yarı dalgasını tek yöne çevirir (her yarı döngüde 2 diyot iletimde olduğu için ≈ 1.4 V düşüm oluşur). Kapalı çevrim evirmeyen Op-Amp (LM358N) negatif geri besleme ile Vout = (1 + Rf / R1) × Vin kazancı sağlar: Rf = R1 = 10 kΩ iken kazanç tam 2.0’dır.",theoryEn:"A 4-diode full-wave bridge rectifier steers both AC half-cycles in one direction (~1.4 V two-diode drop), smoothed by the 470 µF capacitor. Below it, negative feedback around the LM358N sets non-inverting gain Av = 1 + Rf/R1 = 2.0.",codeWalkthroughTr:["Bu devre %100 analog MNA Newton-Raphson fiziğiyle çalışır — mikrodenetleyici veya kod yoktur."],codeWalkthroughEn:["Solved 100% by nonlinear MNA Newton-Raphson physics — zero firmware or MCU."],experimentsTr:["rf direncini 20 kΩ yapıp çalıştır: kazancın Av = 1 + 20k/10k = 3.0 olup OUT1 geriliminin 1.5 V → 4.5 V’a çıktığını V tuşuyla ölç.","vin kaynağını 4.5 V’a çıkar: çıkışın 9 V’a değil, gerçek LM358N üst ray sınırı olan Vcc − 1.2 V ≈ 7.8 V’a kırpıldığını (clipping) gör!"],experimentsEn:["Change rf to 20 kΩ and verify Av = 3.0 (OUT1 = 4.5 V) with the V voltage overlay.","Raise vin to 4.5 V and observe real LM358N single-supply rail clipping at Vcc − 1.2 V ≈ 7.8 V."]},"digital-logic-counter-lab":{theoryTr:"74HC74 D Flip-Flop’un evrilmiş çıkışı (1Q̄) kendi D girişine geri bağlandığında her yükselen saat kenarında durum terslenir (Toggle / T Flip-Flop) ve giriş frekansı tam 2’ye bölünür (f/2). CD4017 onluk sayıcı ise her saat darbesinde Q0’dan Q9’a kadar sırayla tek bir çıkışı HIGH yapar.",theoryEn:"Feeding 1Q̄ back to 1D turns a 74HC74 D flip-flop into a divide-by-2 frequency divider (f_out = f_clk / 2). The CD4017 Johnson decade counter advances one active-HIGH output (Q0→Q9) per rising clock edge.",codeWalkthroughTr:["Tamamen donanımsal dijital lojik devresidir — kod yazmadan saat, flip-flop ve sayıcı fiziğini öğretir."],codeWalkthroughEn:["Pure hardware digital logic circuit demonstrating sequential flip-flop and counter behavior without code."],experimentsTr:["Paletten bir 74HC02 (NOR) veya 74HC08 (AND) kapısı ekleyip CD4017 çıkışlarını kendi kombinasyonel lojik devrene bağla.","CD4017 Q3 çıkışını RST pinine bağlayarak 10’luk sayıcıyı Modulo-3 (0-1-2) sayıcıya dönüştür!"],experimentsEn:["Wire CD4017 Q3 back into RST to build a Modulo-3 counter (0-1-2 reset loop)."]}},e=(i,r,a,n,t,o="#ff4d4d")=>({id:i,from:{partId:r,pinId:a},to:{partId:n,pinId:t},color:o}),s=[{id:"uno-traffic-blink",titleTr:"Trafik Işığı",titleEn:"Traffic Light",categoryTr:"Başlangıç",categoryEn:"Beginner",difficulty:"beginner",descriptionTr:"Arduino Uno ile 3 LED trafik ışığı ve buton.",descriptionEn:"Traffic light with 3 LEDs and a button on Arduino Uno.",mcuType:"arduino-uno",language:"cpp",parts:[{id:"uno",type:"arduino-uno",x:0,y:0,rotation:0,attrs:{}},{id:"rR",type:"resistor",x:720,y:10,rotation:0,attrs:{resistanceOhm:220}},{id:"rY",type:"resistor",x:720,y:110,rotation:0,attrs:{resistanceOhm:220}},{id:"rG",type:"resistor",x:720,y:210,rotation:0,attrs:{resistanceOhm:220}},{id:"ledR",type:"led",x:880,y:5,rotation:0,attrs:{color:"red"}},{id:"ledY",type:"led",x:880,y:105,rotation:0,attrs:{color:"yellow"}},{id:"ledG",type:"led",x:880,y:205,rotation:0,attrs:{color:"green"}},{id:"btn",type:"pushbutton",x:720,y:310,rotation:0,attrs:{}}],wires:[e("w1","uno","D13","rR","P1","#e74c3c"),e("w2","rR","P2","ledR","A","#e74c3c"),e("w3","ledR","K","uno","GND1","#64748b"),e("w4","uno","D12","rY","P1","#f1c40f"),e("w5","rY","P2","ledY","A","#f1c40f"),e("w6","ledY","K","uno","GND1","#64748b"),e("w7","uno","D11","rG","P1","#2ecc71"),e("w8","rG","P2","ledG","A","#2ecc71"),e("w9","ledG","K","uno","GND1","#64748b"),e("w10","uno","D2","btn","A","#3498db"),e("w11","btn","B","uno","GND2","#64748b")],files:[{name:"sketch.ino",language:"cpp",content:`const int LED_RED = 13;
const int LED_YELLOW = 12;
const int LED_GREEN = 11;
const int BUTTON = 2;

int forceMode = 0; // 0=AUTO, 1=RED, 2=GREEN

void setLights(int r, int y, int g, const char* phase) {
  digitalWrite(LED_RED, r);
  digitalWrite(LED_YELLOW, y);
  digitalWrite(LED_GREEN, g);
  Serial.print("[TRAFFIC] phase=");
  Serial.print(phase);
  Serial.print(" R="); Serial.print(r);
  Serial.print(" Y="); Serial.print(y);
  Serial.print(" G="); Serial.print(g);
  Serial.print(" btn="); Serial.println(digitalRead(BUTTON) == LOW ? "PRESSED" : "IDLE");
}

void checkCommands() {
  if (Serial.available()) {
    String cmd = Serial.readStringUntil('\\n');
    cmd.trim();
    cmd.toUpperCase();
    if (cmd == "RED") { forceMode = 1; Serial.println("[TRAFFIC] Override -> RED"); }
    else if (cmd == "GREEN") { forceMode = 2; Serial.println("[TRAFFIC] Override -> GREEN"); }
    else if (cmd == "AUTO") { forceMode = 0; Serial.println("[TRAFFIC] Mode -> AUTO"); }
    else if (cmd == "STATUS") { Serial.print("[TRAFFIC] uptime_ms="); Serial.println(millis()); }
  }
}

void setup() {
  Serial.begin(115200);
  pinMode(LED_RED, OUTPUT);
  pinMode(LED_YELLOW, OUTPUT);
  pinMode(LED_GREEN, OUTPUT);
  pinMode(BUTTON, INPUT_PULLUP);
  Serial.println("[TRAFFIC] Arduino Uno Traffic Controller Ready (cmds: RED, GREEN, AUTO, STATUS)");
}

void loop() {
  checkCommands();
  if (forceMode == 1) { setLights(1, 0, 0, "HOLD_RED"); delay(250); return; }
  if (forceMode == 2) { setLights(0, 0, 1, "HOLD_GREEN"); delay(250); return; }
  setLights(1, 0, 0, "RED");
  delay(800);
  checkCommands();
  if (forceMode != 0) return;
  setLights(0, 0, 1, "GREEN");
  delay(800);
  checkCommands();
  if (forceMode != 0) return;
  setLights(0, 1, 0, "YELLOW");
  delay(400);
}
`}],highlights:["GPIO","LED current","Button input","UART CLI"],guide:{summaryTr:"Arduino Uno R3, 220 Ω akım sınırlama dirençleri üzerinden Kırmızı (D13), Sarı (D12) ve Yeşil (D11) LED trafik döngüsünü sürer. D2 pini dahili pull-up direnciyle (INPUT_PULLUP) yaya butonunu okur ve Seri Monitör üzerinden anlık durum/komut kabul eder.",summaryEn:"Arduino Uno R3 drives Red (D13), Yellow (D12), and Green (D11) LEDs through 220 Ω current-limiting resistors, reads the pedestrian button on D2 with internal pull-up, and prints live phase telemetry over UART.",howToTestTr:['Üstten "Başlat" düğmesine basın ve LED’lerin sırayla Kırmızı → Yeşil → Sarı yandığını gözlemleyin.','Alt paneldeki "Seri" sekmesinde 115200 baud faz geçişlerini izleyin.',"Seri Monitör’den RED, GREEN veya AUTO komutu göndererek ışıkları manuel kilitleyip tekrar otomatiğe alın.","Bir LED’e tıklayıp akım/güç (mA / mW) değerini ve direnci değiştirmenin etkisini inceleyin."],howToTestEn:['Press "Run" and watch the LEDs cycle Red → Green → Yellow through real 220 Ω resistor current limiting.',"Open the Serial tab to monitor live 115200 baud state transitions.","Send RED, GREEN, or AUTO commands via Serial TX to override or resume the traffic cycle.","Click any LED or resistor to inspect live MNA current (mA) and power dissipation (mW)."],expectedTr:"[TRAFFIC] phase=RED R=1 Y=0 G=0 btn=IDLE (her faz geçişinde güncellenir)",expectedEn:"[TRAFFIC] phase=RED R=1 Y=0 G=0 btn=IDLE (updates on every phase change)",serialCommands:[{cmd:"RED",labelTr:"Kırmızı kilitle",labelEn:"Hold Red"},{cmd:"GREEN",labelTr:"Yeşil kilitle",labelEn:"Hold Green"},{cmd:"AUTO",labelTr:"Otomatik döngü",labelEn:"Auto cycle"},{cmd:"STATUS",labelTr:"Çalışma süresi",labelEn:"Uptime status"}]}},{id:"uno-ultrasonic-oled-buzzer",titleTr:"Sonar + OLED + Buzzer",titleEn:"Sonar + OLED + Buzzer",categoryTr:"Sensör",categoryEn:"Sensor",difficulty:"beginner",descriptionTr:"HC-SR04 ile mesafe, OLED ekranda gösterim, buzzer ile ses.",descriptionEn:"HC-SR04 distance on OLED with buzzer pitch.",mcuType:"arduino-uno",language:"cpp",parts:[{id:"uno",type:"arduino-uno",x:0,y:0,rotation:0,attrs:{}},{id:"sonar",type:"hcsr04",x:720,y:0,rotation:0,attrs:{distanceCm:20}},{id:"oled",type:"oled-ssd1306",x:720,y:150,rotation:0,attrs:{}},{id:"buzz",type:"buzzer-piezo",x:720,y:300,rotation:0,attrs:{}}],wires:[e("w1","uno","5V","sonar","VCC","#e74c3c"),e("w2","sonar","GND","uno","GND1","#64748b"),e("w3","uno","D9","sonar","TRIG","#3498db"),e("w4","sonar","ECHO","uno","D10","#3498db"),e("w5","uno","5V","oled","VCC","#e74c3c"),e("w6","oled","GND","uno","GND1","#64748b"),e("w7","uno","A4","oled","SDA","#9b59b6"),e("w8","uno","A5","oled","SCL","#9b59b6"),e("w9","uno","5V","buzz","VCC","#e74c3c"),e("w10","buzz","GND","uno","GND2","#64748b"),e("w11","uno","D8","buzz","SIG","#f39c12")],files:[{name:"sketch.ino",language:"cpp",content:`#include <Wire.h>
#include <Adafruit_SSD1306.h>

#define TRIG 9
#define ECHO 10
#define BUZZ 8

Adafruit_SSD1306 display(128, 64, &Wire, -1);
int alarmThresholdCm = 20;

void setup() {
  Serial.begin(115200);
  pinMode(TRIG, OUTPUT);
  pinMode(ECHO, INPUT);
  pinMode(BUZZ, OUTPUT);
  display.begin(SSD1306_SWITCHCAPVCC, 0x3C);
  display.clearDisplay();
  Serial.println("[SONAR] HC-SR04 + SSD1306 OLED Ready (send threshold e.g. 30)");
}

float readDistanceCm() {
  digitalWrite(TRIG, LOW); delayMicroseconds(2);
  digitalWrite(TRIG, HIGH); delayMicroseconds(10);
  digitalWrite(TRIG, LOW);
  long dur = pulseIn(ECHO, HIGH);
  return dur * 0.034 / 2.0;
}

void loop() {
  if (Serial.available()) {
    int nextTh = Serial.parseInt();
    if (nextTh >= 5 && nextTh <= 300) {
      alarmThresholdCm = nextTh;
      Serial.print("[SONAR] Threshold updated -> ");
      Serial.print(alarmThresholdCm);
      Serial.println(" cm");
    }
  }
  float d = readDistanceCm();
  bool alarm = d < alarmThresholdCm;
  display.clearDisplay();
  display.setTextSize(2);
  display.setTextColor(SSD1306_WHITE);
  display.setCursor(0, 0);
  display.print(d);
  display.print(" cm");
  display.display();
  if (alarm) { tone(BUZZ, 2000); }
  else { noTone(BUZZ); }
  Serial.print("dist_cm="); Serial.print(d, 1);
  Serial.print(" threshold_cm="); Serial.print(alarmThresholdCm);
  Serial.print(" alarm="); Serial.println(alarm ? "ON" : "OFF");
  delay(150);
}
`}],highlights:["Ultrasonic","I2C OLED","Tone","Serial Plotter"],guide:{summaryTr:"HC-SR04 ultrasonik sensör D9 (TRIG) ile 10 µs darbe gönderir, D10 (ECHO) pininden yankı süresini ölçerek santimetreye çevirir. Mesafe I2C 0x3C SSD1306 OLED ekrana ve Seri Monitör/Plotter’a yazılır; eşik altındaysa D8 piezo buzzer 2 kHz alarm verir.",summaryEn:"HC-SR04 triggers a 10 µs ultrasonic pulse on D9 and measures echo return time on D10. Distance is rendered on the I2C 0x3C SSD1306 OLED and streamed to Serial/Plotter; below threshold, the piezo buzzer sounds a 2 kHz alarm on D8.",howToTestTr:['Devredeki mavi HC-SR04 sensörüne tıklayın, sol Müfettiş panelindeki "Mesafe" sürgüsünü 20 cm altına ve üstüne kaydırın.',"OLED ekranındaki mesafe ölçümünün ve alt paneldeki Seri Monitör / Plotter grafiğinin anlık değiştiğini görün.","I2C/Bus veya Lojik sekmesinde 0x3C SSD1306 ekran paketlerini inceleyin.","Seri Monitör’den yeni eşik değeri (ör. 35) göndererek alarm sınırını canlı değiştirin."],howToTestEn:["Click the HC-SR04 sensor on canvas and drag the Distance slider below/above 20 cm in the Inspector.","Observe live OLED updates, Serial telemetry, and Serial Plotter waveform tracking.","Inspect 0x3C OLED frames in the I2C/Bus or Logic Analyzer tab.","Send a new threshold number (e.g. 35) via Serial TX to update the buzzer alarm distance live."],expectedTr:"dist_cm=19.6 threshold_cm=20 alarm=ON  (OLED: 19.63 CM, I2C: 0x3C)",expectedEn:"dist_cm=19.6 threshold_cm=20 alarm=ON  (OLED: 19.63 CM, I2C: 0x3C)",serialCommands:[{cmd:"35",labelTr:"Eşiği 35 cm yap",labelEn:"Set threshold 35 cm"},{cmd:"15",labelTr:"Eşiği 15 cm yap",labelEn:"Set threshold 15 cm"}]}},{id:"esp32-weather-station",titleTr:"ESP32 Hava İstasyonu",titleEn:"ESP32 Weather Station",categoryTr:"IoT",categoryEn:"IoT",difficulty:"intermediate",descriptionTr:"ESP32 + BME280 + DHT22 + LCD 16x2 I2C.",descriptionEn:"ESP32 + BME280 + DHT22 + LCD 16x2 I2C.",mcuType:"esp32-devkit",language:"cpp",parts:[{id:"esp",type:"esp32-devkit",x:0,y:0,rotation:0,attrs:{}},{id:"bme",type:"bme280",x:450,y:30,rotation:0,attrs:{}},{id:"dht",type:"dht22",x:450,y:220,rotation:0,attrs:{}},{id:"lcd",type:"lcd-1602-i2c",x:450,y:410,rotation:0,attrs:{}}],wires:[e("w1","esp","3V3","bme","VCC","#e74c3c"),e("w2","bme","GND","esp","GND1","#64748b"),e("w3","esp","GPIO21","bme","SDA","#9b59b6"),e("w4","esp","GPIO22","bme","SCL","#9b59b6"),e("w5","esp","3V3","dht","VCC","#e74c3c"),e("w6","dht","GND","esp","GND2","#64748b"),e("w7","esp","GPIO4","dht","DATA","#3498db"),e("w8","esp","VIN","lcd","VCC","#e74c3c"),e("w9","lcd","GND","esp","GND1","#64748b"),e("w10","esp","GPIO21","lcd","SDA","#9b59b6"),e("w11","esp","GPIO22","lcd","SCL","#9b59b6")],files:[{name:"main.cpp",language:"cpp",content:`#include <Wire.h>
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
  delay(500);
}
`}],highlights:["I2C bus","DHT22","BME280","LCD 16x2"],guide:{summaryTr:"ESP32 DevKitC V4, aynı I2C hattından (GPIO21 SDA / GPIO22 SCL) BOSCH BME280 (0x76) basınç sensörü ile LCD 16x2 (0x27) ekranı yönetir; GPIO4 üzerinden DHT22 sıcaklık ve nem değerlerini okuyup 115200 baud Seri Monitör/Plotter’a aktarır.",summaryEn:"ESP32 DevKitC V4 shares I2C (GPIO21/22) between a BOSCH BME280 (0x76) barometer and a 16x2 LCD (0x27), reads DHT22 temperature/humidity on GPIO4, and streams CSV telemetry at 115200 baud.",howToTestTr:["Simülasyonu başlatıp 16x2 LCD ekrandaki T / H / P değerlerini ve Seri Monitör çıktısını izleyin.","Canvas’ta DHT22 veya BME280 modülüne tıklayıp Sıcaklık/Nem/Basınç sürgülerini değiştirin.","Plotter sekmesine geçerek 3 kanallı (sıcaklık, nem, basınç) canlı grafiği takip edin."],howToTestEn:["Start simulation and verify live T / H / P readouts on the 16x2 LCD and Serial Monitor.","Select DHT22 or BME280 on canvas and move Temperature, Humidity, or Pressure sliders.","Switch to the Plotter tab to visualize the 3-channel sensor stream in real time."],expectedTr:"temp=25.00,hum=45.00,pres=1013.25 (115200 baud, LCD 16x2 anlık güncellenir)",expectedEn:"temp=25.00,hum=45.00,pres=1013.25 (115200 baud, live 16x2 LCD readout)"}},{id:"uno-neopixel-hsv",titleTr:"NeoPixel HSV",titleEn:"NeoPixel HSV",categoryTr:"LED",categoryEn:"LED",difficulty:"beginner",descriptionTr:"16 LED NeoPixel ring, potansiyometre ve buton.",descriptionEn:"16-LED NeoPixel ring with potentiometer and button.",mcuType:"arduino-uno",language:"cpp",parts:[{id:"uno",type:"arduino-uno",x:0,y:0,rotation:0,attrs:{}},{id:"ring",type:"neopixel-ring16",x:720,y:0,rotation:0,attrs:{}},{id:"pot",type:"potentiometer",x:720,y:200,rotation:0,attrs:{}},{id:"btn",type:"pushbutton",x:720,y:330,rotation:0,attrs:{}}],wires:[e("w1","uno","D6","ring","DIN","#3498db"),e("w2","uno","5V","ring","VCC","#e74c3c"),e("w3","ring","GND","uno","GND1","#64748b"),e("w4","uno","5V","pot","VCC","#e74c3c"),e("w5","pot","GND","uno","GND2","#64748b"),e("w6","pot","OUT","uno","A0","#f39c12"),e("w7","uno","D2","btn","A","#9b59b6"),e("w8","btn","B","uno","GND1","#64748b")],files:[{name:"sketch.ino",language:"cpp",content:`#include <Adafruit_NeoPixel.h>
#define PIN 6
#define N 16
Adafruit_NeoPixel strip(N, PIN, NEO_GRB + NEO_KHZ800);

void setup() {
  Serial.begin(115200);
  strip.begin();
  pinMode(2, INPUT_PULLUP);
  Serial.println("[NEOPIXEL] 16-LED Ring HSV Controller Ready");
}

void loop() {
  int v = analogRead(A0);
  uint8_t hue = map(v, 0, 1023, 0, 255);
  bool pressed = digitalRead(2) == LOW;
  for (int i = 0; i < N; i++) {
    uint16_t h16 = ((hue + (pressed ? i * 16 : 0)) & 0xFF) * 256;
    strip.setPixelColor(i, strip.ColorHSV(h16));
  }
  strip.show();
  static unsigned long lastLog = 0;
  if (millis() - lastLog >= 250) {
    lastLog = millis();
    Serial.print("adc="); Serial.print(v);
    Serial.print(" hue="); Serial.print(hue);
    Serial.print(" mode="); Serial.println(pressed ? "RAINBOW" : "SOLID");
  }
  delay(40);
}
`}],highlights:["NeoPixel","ADC","HSV"],guide:{summaryTr:"Arduino Uno, A0 pinindeki potansiyometrenin analog gerilimini 10-bit ADC (0–1023) ile okuyarak 16 LED’li WS2812B NeoPixel halkanın HSV renk tonunu belirler. D2 butonuna basılıyken tüm halka gökkuşağı moduna geçer.",summaryEn:"Arduino Uno samples the potentiometer on A0 (10-bit ADC) to shift the HSV hue across a 16-LED WS2812B NeoPixel ring; holding button D2 switches to rainbow spread mode.",howToTestTr:["Başlat’a basın ve potansiyometreye tıklayıp pozisyon sürgüsünü (%0–%100) oynatın.","Halka renginin ve Seri Monitör’deki adc / hue değerlerinin eşzamanlı değiştiğini gözlemleyin.","Güç/ERC sekmesinde 16 LED’in toplam USB 5V akım tüketimini ve ERC009 uyarısını inceleyin."],howToTestEn:["Press Run and adjust the potentiometer slider (0–100%) in the Inspector.","Watch the 16-LED ring hue and Serial adc/hue telemetry update in real time.","Check Power/ERC tab to observe realistic WS2812B current draw vs the 500 mA USB rail budget."],expectedTr:"adc=512 hue=127 mode=SOLID (115200 baud, NeoPixel halka canlı renk değiştirir)",expectedEn:"adc=512 hue=127 mode=SOLID (115200 baud, NeoPixel ring shifts color live)"}},{id:"uno-rfid-smartlock",titleTr:"RFID Akıllı Kilit",titleEn:"RFID Smart Lock",categoryTr:"Güvenlik",categoryEn:"Security",difficulty:"intermediate",descriptionTr:"MFRC522 + Servo + Keypad + LCD + Buzzer.",descriptionEn:"MFRC522 + Servo + Keypad + LCD + Buzzer.",mcuType:"arduino-uno",language:"cpp",parts:[{id:"uno",type:"arduino-uno",x:0,y:0,rotation:0,attrs:{}},{id:"rfid",type:"mfrc522-rfid",x:720,y:0,rotation:0,attrs:{}},{id:"servo",type:"servo-sg90",x:720,y:180,rotation:0,attrs:{}},{id:"keypad",type:"keypad-4x4",x:720,y:310,rotation:0,attrs:{}},{id:"lcd",type:"lcd-1602-i2c",x:950,y:0,rotation:0,attrs:{}},{id:"buzz",type:"buzzer-piezo",x:950,y:180,rotation:0,attrs:{}}],wires:[e("w1","uno","3V3","rfid","3V3","#e74c3c"),e("w2","rfid","GND","uno","GND1","#64748b"),e("w3","uno","D10","rfid","SDA","#3498db"),e("w4","uno","D13","rfid","SCK","#3498db"),e("w5","uno","D11","rfid","MOSI","#3498db"),e("w6","rfid","MISO","uno","D12","#3498db"),e("w7","uno","D9","rfid","RST","#3498db"),e("w8","uno","5V","servo","VCC","#e74c3c"),e("w9","servo","GND","uno","GND2","#64748b"),e("w10","uno","D3","servo","SIG","#f39c12"),e("w11","uno","D4","keypad","R1","#9b59b6"),e("w12","uno","D5","keypad","R2","#9b59b6"),e("w13","uno","D6","keypad","R3","#9b59b6"),e("w14","uno","D7","keypad","R4","#9b59b6"),e("w15","uno","A0","keypad","C1","#9b59b6"),e("w16","uno","A1","keypad","C2","#9b59b6"),e("w17","uno","A2","keypad","C3","#9b59b6"),e("w18","uno","A3","keypad","C4","#9b59b6"),e("w19","uno","5V","lcd","VCC","#e74c3c"),e("w20","lcd","GND","uno","GND1","#64748b"),e("w21","uno","A4","lcd","SDA","#9b59b6"),e("w22","uno","A5","lcd","SCL","#9b59b6"),e("w23","uno","5V","buzz","VCC","#e74c3c"),e("w24","buzz","GND","uno","GND2","#64748b"),e("w25","uno","D8","buzz","SIG","#f39c12")],files:[{name:"sketch.ino",language:"cpp",content:`#include <SPI.h>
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
  Serial.begin(115200);
  SPI.begin();
  rfid.PCD_Init();
  lockServo.attach(3);
  lockServo.write(0);
  lcd.init(); lcd.backlight();
  lcd.setCursor(0, 0); lcd.print("Smart Lock Ready");
  lcd.setCursor(0, 1); lcd.print("Scan RFID / Key");
  pinMode(8, OUTPUT);
  Serial.println("[LOCK] Smart Lock Ready — Tap RFID card, press Keypad, or send UNLOCK/LOCK");
}

void unlockDoor(const char* src) {
  lcd.clear(); lcd.print("Access Granted");
  lcd.setCursor(0, 1); lcd.print(src);
  lockServo.write(90);
  tone(8, 1800); delay(120); noTone(8);
  Serial.print("[LOCK] UNLOCKED via "); Serial.println(src);
  delay(1200);
  lockServo.write(0);
  lcd.clear(); lcd.print("Smart Lock Ready");
  lcd.setCursor(0, 1); lcd.print("Scan RFID / Key");
  Serial.println("[LOCK] Auto-relocked (servo=0 deg)");
}

void loop() {
  if (Serial.available()) {
    String cmd = Serial.readStringUntil('\\n');
    cmd.trim(); cmd.toUpperCase();
    if (cmd == "UNLOCK") unlockDoor("SERIAL");
    else if (cmd == "LOCK") { lockServo.write(0); Serial.println("[LOCK] Locked (0 deg)"); }
  }
  if (rfid.PICC_IsNewCardPresent() && rfid.PICC_ReadCardSerial()) {
    unlockDoor("RFID");
    rfid.PICC_HaltA();
  }
  char k = keypad.getKey();
  if (k) {
    lcd.setCursor(0, 1);
    lcd.print("Key: ");
    lcd.print(k);
    Serial.print("[LOCK] Keypad pressed: "); Serial.println(k);
  }
  delay(30);
}
`}],highlights:["RFID","Servo","Keypad","I2C"],guide:{summaryTr:"MFRC522 SPI RFID okuyucu, 4x4 matris tuş takımı, SG90 kilit servosu, I2C LCD 16x2 ve piezo buzzer ile tam bir akıllı kapı kilidi simüle eder.",summaryEn:"Simulates an electronic smart lock combining an MFRC522 SPI RFID reader, 4x4 matrix keypad, SG90 lock servo, I2C 16x2 LCD, and piezo buzzer.",howToTestTr:['Başlat’a basın: LCD ekranda "Smart Lock Ready" ve Seri Monitör’de başlangıç mesajı görünür.',"MFRC522 modülüne tıklayıp sol Müfettiş’ten kart okutun (veya Seri komuttan UNLOCK gönderin).","SG90 servo kolunun 90° açıldığını, buzzer’ın ses verdiğini ve ardından otomatik kilitlendiğini izleyin.","4x4 Keypad modülünden tuş seçerek LCD ve Seri Monitör’de anlık tuş okumayı deneyin."],howToTestEn:['Press Run: LCD displays "Smart Lock Ready" and Serial prints the boot prompt.',"Tap the MFRC522 RFID card control (or click UNLOCK below) to trigger access granted.","Observe the SG90 servo slewing to 90°, piezo confirmation tone, and automatic relock.","Press a key on the 4x4 Keypad component to see live keystrokes on LCD and Serial."],expectedTr:"[LOCK] Smart Lock Ready -> kart okutulduğunda: [LOCK] UNLOCKED via RFID",expectedEn:"[LOCK] Smart Lock Ready -> on card tap: [LOCK] UNLOCKED via RFID",serialCommands:[{cmd:"UNLOCK",labelTr:"Kilidi aç (90°)",labelEn:"Unlock (90°)"},{cmd:"LOCK",labelTr:"Kilitle (0°)",labelEn:"Lock (0°)"}]}},{id:"stm32-imu-gimbal",titleTr:"STM32 IMU Gimbal",titleEn:"STM32 IMU Gimbal",categoryTr:"Robotik",categoryEn:"Robotics",difficulty:"advanced",descriptionTr:"STM32 Blue Pill + MPU6050 + 2 Servo + OLED.",descriptionEn:"STM32 Blue Pill + MPU6050 + 2 Servos + OLED.",mcuType:"stm32-bluepill",language:"cpp",parts:[{id:"stm",type:"stm32-bluepill",x:0,y:0,rotation:0,attrs:{}},{id:"imu",type:"mpu6050",x:430,y:20,rotation:0,attrs:{}},{id:"servoX",type:"servo-sg90",x:430,y:190,rotation:0,attrs:{}},{id:"servoY",type:"servo-sg90",x:430,y:320,rotation:0,attrs:{}},{id:"oled",type:"oled-ssd1306",x:430,y:450,rotation:0,attrs:{}}],wires:[e("w1","stm","3V3","imu","VCC","#e74c3c"),e("w2","imu","GND","stm","GND","#64748b"),e("w3","stm","PB7","imu","SDA","#9b59b6"),e("w4","stm","PB6","imu","SCL","#9b59b6"),e("w5","stm","5V","servoX","VCC","#e74c3c"),e("w6","servoX","GND","stm","GND","#64748b"),e("w7","stm","PA0","servoX","SIG","#f39c12"),e("w8","stm","5V","servoY","VCC","#e74c3c"),e("w9","servoY","GND","stm","GND","#64748b"),e("w10","stm","PA1","servoY","SIG","#f39c12"),e("w11","stm","3V3","oled","VCC","#e74c3c"),e("w12","oled","GND","stm","GND","#64748b"),e("w13","stm","PB7","oled","SDA","#9b59b6"),e("w14","stm","PB6","oled","SCL","#9b59b6")],files:[{name:"main.cpp",language:"cpp",content:`#include <Wire.h>
#include <Servo.h>
#include <Adafruit_SSD1306.h>
#include <MPU6050.h>

Servo sx, sy;
MPU6050 mpu;
Adafruit_SSD1306 display(128, 64, &Wire, -1);

void setup() {
  Serial.begin(115200);
  Wire.begin();
  mpu.initialize();
  sx.attach(PA0);
  sy.attach(PA1);
  display.begin(SSD1306_SWITCHCAPVCC, 0x3C);
  Serial.println("[GIMBAL] STM32F103C8T6 + MPU-6050 2-Axis Stabilizer Ready");
}

void loop() {
  int16_t ax, ay, az, gx, gy, gz;
  mpu.getMotion6(&ax, &ay, &az, &gx, &gy, &gz);
  int x = constrain(map(ax, -17000, 17000, 0, 180), 0, 180);
  int y = constrain(map(ay, -17000, 17000, 0, 180), 0, 180);
  sx.write(x);
  sy.write(y);
  display.clearDisplay();
  display.setCursor(0, 0);
  display.print("X:"); display.print(x);
  display.print(" Y:"); display.print(y);
  display.display();
  static unsigned long lastLog = 0;
  if (millis() - lastLog >= 250) {
    lastLog = millis();
    Serial.print("ax="); Serial.print(ax);
    Serial.print(" ay="); Serial.print(ay);
    Serial.print(" servoX="); Serial.print(x);
    Serial.print(" servoY="); Serial.println(y);
  }
  delay(40);
}
`}],highlights:["I2C","Servo PWM","IMU"],guide:{summaryTr:"STM32F103C8T6 Blue Pill, I2C (PB7/PB6) üzerinden MPU-6050 ivmeölçer/jiroskop verilerini okur; eğim eksenlerini 0°–180° aralığına haritalayıp PA0/PA1 servo motorlarını ve SSD1306 OLED ekranı eşzamanlı sürer.",summaryEn:"STM32F103C8T6 Blue Pill reads MPU-6050 accelerometer axes over I2C (PB7/PB6), maps tilt to 0°–180° for dual SG90 servos on PA0/PA1, and prints live gimbal angles to OLED and Serial.",howToTestTr:["Başlat’a basın ve MPU-6050 kartına tıklayıp X/Y ivme (eğim) sürgülerini değiştirin.","İki SG90 servonun açı değişimini, OLED ekranı ve Plotter’daki servoX/servoY eğrilerini gözlemleyin."],howToTestEn:["Press Run, click the MPU-6050 IMU module, and drag its X/Y tilt sliders.","Watch both SG90 servos slew to stabilize, with live angles on OLED, Serial, and Plotter."],expectedTr:"ax=0 ay=0 servoX=90 servoY=90 (MPU-6050 eğildikçe servo açıları anlık değişir)",expectedEn:"ax=0 ay=0 servoX=90 servoY=90 (updates live as MPU-6050 tilts)"}},{id:"mega-stepper-encoder",titleTr:"Mega Step Motor + Encoder",titleEn:"Mega Stepper + Encoder",categoryTr:"Motor",categoryEn:"Motor",difficulty:"intermediate",descriptionTr:"Arduino Mega + NEMA17/A4988 + Rotary Encoder + TM1637.",descriptionEn:"Arduino Mega + NEMA17/A4988 + Rotary Encoder + TM1637.",mcuType:"arduino-mega",language:"cpp",parts:[{id:"mega",type:"arduino-mega",x:0,y:0,rotation:0,attrs:{}},{id:"drv",type:"stepper-nema17-a4988",x:950,y:10,rotation:0,attrs:{}},{id:"enc",type:"rotary-encoder",x:950,y:190,rotation:0,attrs:{}},{id:"disp",type:"tm1637",x:950,y:360,rotation:0,attrs:{}}],wires:[e("w1","mega","5V","drv","VDD","#e74c3c"),e("w2","drv","GND","mega","GND1","#64748b"),e("w3","mega","D2","drv","STEP","#3498db"),e("w4","mega","D3","drv","DIR","#3498db"),e("w5","mega","D4","drv","ENABLE","#3498db"),e("w6","mega","5V","enc","VCC","#e74c3c"),e("w7","enc","GND","mega","GND2","#64748b"),e("w8","mega","D5","enc","CLK","#9b59b6"),e("w9","mega","D6","enc","DT","#9b59b6"),e("w10","mega","D7","enc","SW","#9b59b6"),e("w11","mega","5V","disp","VCC","#e74c3c"),e("w12","disp","GND","mega","GND1","#64748b"),e("w13","mega","D8","disp","CLK","#f39c12"),e("w14","mega","D9","disp","DIO","#f39c12")],files:[{name:"sketch.ino",language:"cpp",content:`#include <TM1637Display.h>
#define CLK 8
#define DIO 9
TM1637Display display(CLK, DIO);

int steps = 0;
int lastClk = HIGH;

void setup() {
  Serial.begin(115200);
  pinMode(2, OUTPUT);
  pinMode(3, OUTPUT);
  pinMode(4, OUTPUT);
  pinMode(5, INPUT);
  pinMode(6, INPUT);
  pinMode(7, INPUT_PULLUP);
  digitalWrite(4, LOW);
  display.setBrightness(7);
  display.showNumberDec(0);
  Serial.println("[STEPPER] Mega2560 + A4988 NEMA17 + Encoder Ready (turn encoder or send +10 / -10)");
}

void pulseSteps(int count) {
  int dir = count >= 0 ? HIGH : LOW;
  int n = abs(count);
  digitalWrite(3, dir);
  for (int i = 0; i < n; i++) {
    steps += (dir == HIGH ? 1 : -1);
    digitalWrite(2, HIGH); delayMicroseconds(500);
    digitalWrite(2, LOW); delayMicroseconds(500);
  }
  display.showNumberDec(steps);
  Serial.print("steps="); Serial.print(steps);
  Serial.print(" angle_deg="); Serial.println(steps * 1.8, 1);
}

void loop() {
  if (Serial.available()) {
    int delta = Serial.parseInt();
    if (delta != 0) pulseSteps(delta);
  }
  int clk = digitalRead(5);
  if (clk != lastClk && clk == LOW) {
    if (digitalRead(6) != clk) steps++; else steps--;
    display.showNumberDec(steps);
    digitalWrite(3, steps >= 0 ? HIGH : LOW);
    digitalWrite(2, HIGH); delayMicroseconds(500);
    digitalWrite(2, LOW); delayMicroseconds(500);
    Serial.print("steps="); Serial.print(steps);
    Serial.print(" angle_deg="); Serial.println(steps * 1.8, 1);
  }
  lastClk = clk;
}
`}],highlights:["Stepper","Encoder","TM1637"],guide:{summaryTr:"Arduino Mega 2560, döner enkoderin (D5 CLK / D6 DT) kuadratür darbelerini okuyup A4988 sürücü (D2 STEP / D3 DIR) ile NEMA17 step motoru 1.8° adımlarla döndürür ve adım sayısını TM1637 4 haneli ekranda gösterir.",summaryEn:"Arduino Mega 2560 decodes rotary encoder quadrature pulses (D5/D6) to step a NEMA17 motor via an A4988 driver (1.8°/step) while displaying total steps on a 4-digit TM1637 LED display.",howToTestTr:["Başlat’a basın ve Rotary Encoder bileşenine tıklayıp pozisyonu ileri/geri çevirin.","Alternatif olarak Seri Monitör’den +10 veya -10 yazıp göndererek motoru adım adım sürün.","NEMA17 rotor açısının, TM1637 ekranının ve Seri Monitör’deki angle_deg çıktısının güncellendiğini izleyin."],howToTestEn:["Press Run and turn the Rotary Encoder in the Inspector to step the motor forward/reverse.","Or send +10 / -10 via Serial TX to command exact step counts.","Verify the NEMA17 rotor angle, TM1637 4-digit readout, and Serial angle_deg output."],expectedTr:"steps=10 angle_deg=18.0 (TM1637 ekranı adım sayısını canlı gösterir)",expectedEn:"steps=10 angle_deg=18.0 (TM1637 displays live step count)",serialCommands:[{cmd:"+10",labelTr:"10 adım ileri",labelEn:"+10 steps CW"},{cmd:"-10",labelTr:"10 adım geri",labelEn:"-10 steps CCW"}]}},{id:"esp32-gps-sd-power",titleTr:"ESP32 GPS + SD + Power",titleEn:"ESP32 GPS + SD + Power",categoryTr:"IoT",categoryEn:"IoT",difficulty:"advanced",descriptionTr:"ESP32 + NEO-6M GPS + MicroSD + INA219.",descriptionEn:"ESP32 + NEO-6M GPS + MicroSD + INA219.",mcuType:"esp32-devkit",language:"cpp",parts:[{id:"esp",type:"esp32-devkit",x:0,y:0,rotation:0,attrs:{}},{id:"gps",type:"gps-neo6m",x:470,y:40,rotation:0,scale:1.25,attrs:{}},{id:"sd",type:"microsd-card",x:470,y:230,rotation:0,scale:1.25,attrs:{}},{id:"ina",type:"ina219",x:470,y:420,rotation:0,scale:1.25,attrs:{}}],wires:[e("w1","esp","3V3","gps","VCC","#e74c3c"),e("w2","gps","GND","esp","GND1","#64748b"),e("w3","gps","TX","esp","GPIO16","#3498db"),e("w4","esp","GPIO17","gps","RX","#3498db"),e("w5","esp","3V3","sd","VCC","#e74c3c"),e("w6","sd","GND","esp","GND2","#64748b"),e("w7","esp","GPIO5","sd","CS","#9b59b6"),e("w8","esp","GPIO18","sd","SCK","#9b59b6"),e("w9","esp","GPIO23","sd","MOSI","#9b59b6"),e("w10","sd","MISO","esp","GPIO19","#9b59b6"),e("w11","esp","3V3","ina","VCC","#e74c3c"),e("w12","ina","GND","esp","GND1","#64748b"),e("w13","esp","GPIO21","ina","SDA","#9b59b6"),e("w14","esp","GPIO22","ina","SCL","#9b59b6")],files:[{name:"main.cpp",language:"cpp",content:`#include <TinyGPS++.h>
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
  Serial.println("[LOGGER] ESP32 GPS + MicroSD + INA219 Power Telemetry Ready");
}

void loop() {
  while (GPSSerial.available()) gps.encode(GPSSerial.read());
  float busV = ina.getBusVoltage_V();
  float currMa = ina.getCurrent_mA();
  float powerMw = busV * currMa;
  if (gps.location.isValid()) {
    File f = SD.open("/log.txt", FILE_APPEND);
    if (f) {
      f.printf("%.6f,%.6f,%.2fV,%.2fmA\\n", gps.location.lat(), gps.location.lng(), busV, currMa);
      f.close();
    }
    Serial.printf("[LOGGER] lat=%.5f lng=%.5f bus_V=%.2f curr_mA=%.1f pwr_mW=%.1f -> /log.txt\\n",
      gps.location.lat(), gps.location.lng(), busV, currMa, powerMw);
  } else {
    Serial.printf("[LOGGER] GPS=NO_FIX bus_V=%.2f curr_mA=%.1f\\n", busV, currMa);
  }
  delay(400);
}
`}],highlights:["GPS","SD","Power monitor"],guide:{summaryTr:"ESP32 DevKitC V4; u-blox NEO-6M GPS koordinatlarını (UART2), TI INA219B (I2C 0x40) bus gerilim ve akımını okuyup hem Seri Monitör’e yazdırır hem de SPI MicroSD karttaki /log.txt dosyasına kaydeder.",summaryEn:"ESP32 DevKitC V4 reads u-blox NEO-6M GPS coordinates and TI INA219B (I2C 0x40) bus voltage/current, prints live power telemetry to Serial at 115200 baud, and appends CSV rows to /log.txt on MicroSD.",howToTestTr:["Başlat’a basın ve Seri Monitör’de enlem, boylam, gerilim (V), akım (mA) ve güç (mW) satırlarını görün.","TI INA219B kartına tıklayıp Bus V / Akım sürgülerini değiştirin; Seri Monitör ve Plotter anında tepki verir.","I2C/Bus sekmesinden Sanal MicroSD /log.txt dosyasına yazılan kayıtları inceleyin."],howToTestEn:["Press Run to see live GPS lat/lng and INA219 bus voltage/current/power rows in Serial Monitor.","Click the TI INA219B board and adjust Bus V / Current sliders to watch live telemetry change.","Inspect the persisted /log.txt lines recorded to Virtual MicroSD in the I2C/Bus tab."],expectedTr:"[LOGGER] lat=41.00820 lng=28.97840 bus_V=5.00 curr_mA=100.0 pwr_mW=500.0 -> /log.txt",expectedEn:"[LOGGER] lat=41.00820 lng=28.97840 bus_V=5.00 curr_mA=100.0 pwr_mW=500.0 -> /log.txt"}},{id:"analog-555-astable",titleTr:"555 Astable Multivibrator",titleEn:"555 Astable Multivibrator",categoryTr:"Donanım",categoryEn:"Hardware",difficulty:"beginner",descriptionTr:"555 zamanlayıcı ile RC astable osilatör ve LED.",descriptionEn:"555 timer RC astable oscillator with LED.",mcuType:"none",language:"cpp",parts:[{id:"psu",type:"bench-psu",x:0,y:40,rotation:0,attrs:{voltage:5}},{id:"ic",type:"ic-555",x:230,y:20,rotation:0,attrs:{}},{id:"r1",type:"resistor",x:200,y:-100,rotation:0,attrs:{resistanceOhm:1e4}},{id:"r2",type:"resistor",x:370,y:-100,rotation:0,attrs:{resistanceOhm:1e5}},{id:"c1",type:"capacitor-electrolytic",x:400,y:220,rotation:0,attrs:{capacitanceF:1e-5}},{id:"rled",type:"resistor",x:420,y:45,rotation:0,attrs:{resistanceOhm:220}},{id:"led",type:"led",x:580,y:40,rotation:0,attrs:{color:"red"}}],wires:[e("w1","psu","V+","ic","VCC","#e74c3c"),e("w2","psu","GND","ic","GND","#64748b"),e("w3","psu","V+","r1","P1","#e74c3c"),e("w4","r1","P2","ic","DIS","#f39c12"),e("w5","ic","DIS","r2","P1","#f39c12"),e("w6","r2","P2","ic","THR","#3498db"),e("w7","ic","THR","ic","TRIG","#3498db"),e("w8","ic","TRIG","c1","P1","#3498db"),e("w9","c1","P2","psu","GND","#64748b"),e("w10","ic","RESET","ic","VCC","#e74c3c"),e("w11","ic","OUT","rled","P1","#2ecc71"),e("w12","rled","P2","led","A","#2ecc71"),e("w13","led","K","psu","GND","#64748b")],files:[{name:"README.txt",language:"cpp",content:`// 555 astable: f = 1.44 / ((R1 + 2*R2) * C)
// R1=10k, R2=100k, C=10uF => f ~ 0.65 Hz
`}],highlights:["555","RC","Oscilloscope"],guide:{summaryTr:"Mikrodenetleyicisiz saf donanım NE555P astable osilatör devresidir. R1=10 kΩ, R2=100 kΩ ve C1=10 µF üzerinden kondansatör 1/3 Vcc ile 2/3 Vcc arasında dolup boşalır ve OUT (pin 3) çıkışında f ≈ 0.65 Hz kare dalga üreterek LED’i yakıp söndürür.",summaryEn:"Pure-hardware NE555P astable multivibrator with no MCU. C1 (10 µF) charges and discharges between 1/3 Vcc and 2/3 Vcc via R1 (10 kΩ) and R2 (100 kΩ), driving a ~0.65 Hz square wave on OUT (pin 3) and blinking the red LED.",howToTestTr:["Başlat’a basın ve kırmızı LED’in saf RC zamanlamasıyla yanıp söndüğünü izleyin.",'Alt panelden "Osiloskop" sekmesini açarak C1 şarj/deşarj testere dalgasını ve pin 3 kare dalgasını inceleyin.',"C1 kapasitörüne veya R2 direncine tıklayıp değerini değiştirerek osilasyon frekansının fiziksel olarak nasıl değiştiğini gözlemleyin."],howToTestEn:["Press Run and watch the red LED oscillate purely from RC charging physics.","Open the Oscilloscope tab to observe the C1 RC waveform and NE555P pin 3 square wave.","Change R2 or C1 values in the Inspector to see the real oscillation frequency shift."],expectedTr:"Osiloskopta >1 Vpp periyodik kare dalga ve düzenli yanıp sönen LED (MCU/Seri çıkış yoktur).",expectedEn:"Periodic >1 Vpp square wave on Oscilloscope and blinking LED (pure analog hardware, no UART)."}},{id:"avr-asm-baremetal",titleTr:"AVR Assembly Bare-Metal",titleEn:"AVR Assembly Bare-Metal",categoryTr:"Bare-Metal",categoryEn:"Bare-Metal",difficulty:"bare-metal",descriptionTr:"ATmega328P AVR Assembly ile PORTB toggle.",descriptionEn:"ATmega328P AVR Assembly toggling PORTB.",mcuType:"arduino-uno",language:"avr-asm",parts:[{id:"uno",type:"arduino-uno",x:0,y:0,rotation:0,attrs:{}}],wires:[],files:[{name:"main.asm",language:"avr-asm",content:`; ATmega328P blink on PB5 (D13)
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
`}],highlights:["AVR Assembly","PORTB","avr8js"],guide:{summaryTr:"ATmega328P işlemcisi üzerinde gerçek avr8js makine kodu emülatörü ile çalışan çıplak metal (bare-metal) AVR Assembly programıdır. DDRB ve PORTB yazmaçlarını doğrudan sürerek PB5 (D13) pinini yakıp söndürür.",summaryEn:"Bare-metal AVR Assembly running directly on the real avr8js ATmega328P instruction emulator. Manipulates DDRB and PORTB hardware registers directly to toggle PB5 (D13).",howToTestTr:["Başlat’a basın ve Arduino Uno üzerindeki yerleşik D13 (L) LED’inin yanıp söndüğünü görün.",'Alt panelden "CPU/RAM" (Silicon Inspector) sekmesine geçerek gerçek AVR PC, SP, SREG ve R0–R31 yazmaçlarını canlı izleyin.','"Lojik" sekmesinde D13 (PB5) pininin donanım darbe dalgasını kontrol edin.'],howToTestEn:["Press Run and observe the onboard D13 (PB5) LED toggling via real AVR opcodes.","Open the CPU/RAM tab to inspect live ATmega328P PC, SP, SREG, and R0–R31 registers.","Inspect the PB5/D13 digital waveform in the Logic Analyzer tab."],expectedTr:"CPU/RAM sekmesinde ilerleyen cycleCount ve PORTB/D13 çıkışı (saf AVR Assembly, UART kullanmaz).",expectedEn:"Advancing AVR cycles in CPU/RAM and toggling PB5/D13 pin output (bare-metal ASM, no UART)."}},{id:"pico-micropython-hub",titleTr:"Pico MicroPython Hub",titleEn:"Pico MicroPython Hub",categoryTr:"IoT",categoryEn:"IoT",difficulty:"beginner",descriptionTr:"Raspberry Pi Pico + DHT22 + NeoPixel + OLED (MicroPython).",descriptionEn:"Raspberry Pi Pico + DHT22 + NeoPixel + OLED (MicroPython).",mcuType:"rpi-pico",language:"micropython",parts:[{id:"pico",type:"rpi-pico",x:0,y:0,rotation:0,attrs:{}},{id:"dht",type:"dht22",x:430,y:20,rotation:0,attrs:{}},{id:"strip",type:"neopixel-strip8",x:430,y:200,rotation:0,attrs:{}},{id:"oled",type:"oled-ssd1306",x:430,y:320,rotation:0,attrs:{}}],wires:[e("w1","pico","3V3","dht","VCC","#e74c3c"),e("w2","dht","GND","pico","GND1","#64748b"),e("w3","pico","GP2","dht","DATA","#3498db"),e("w4","pico","VBUS","strip","VCC","#e74c3c"),e("w5","strip","GND","pico","GND2","#64748b"),e("w6","pico","GP3","strip","DIN","#3498db"),e("w7","pico","3V3","oled","VCC","#e74c3c"),e("w8","oled","GND","pico","GND3","#64748b"),e("w9","pico","GP0","oled","SDA","#9b59b6"),e("w10","pico","GP1","oled","SCL","#9b59b6")],files:[{name:"main.py",language:"micropython",content:`from machine import Pin, I2C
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
    print(f"[PICO] temp={t:.1f}C hum={h:.1f}% neopixel=8_GREEN")
    time.sleep_ms(500)
`}],highlights:["MicroPython","DHT","NeoPixel","OLED"],guide:{summaryTr:"Raspberry Pi Pico (RP2040) üzerinde MicroPython ile çalışan çoklu sensör merkezidir. GP2’den DHT22 sıcaklık/nem okur, GP0/GP1 I2C üzerinden SSD1306 OLED’e yazar, GP3’teki 8’li NeoPixel şeridi sürer ve Seri Monitör’e telemetri basar.",summaryEn:"MicroPython sensor hub on Raspberry Pi Pico (RP2040): reads DHT22 on GP2, renders live temperature/humidity to I2C SSD1306 OLED (GP0/GP1), lights an 8-LED NeoPixel strip on GP3, and prints telemetry over USB Serial.",howToTestTr:["Başlat’a basın: OLED ekranda T/H değerleri, 8 NeoPixel yeşil ve Seri Monitör’de 115200 baud MicroPython çıktısı görünür.","DHT22 sensörüne tıklayıp Sıcaklık/Nem sürgülerini değiştirin; OLED ve Seri çıktısı anında güncellenir."],howToTestEn:["Press Run to see live T/H on OLED, green 8-LED NeoPixel strip, and 115200 baud MicroPython Serial telemetry.","Select DHT22 and move Temperature/Humidity sliders to watch OLED and Serial update immediately."],expectedTr:"[PICO] temp=25.0C hum=45.0% neopixel=8_GREEN (OLED: T: 25 C / H: 45 %)",expectedEn:"[PICO] temp=25.0C hum=45.0% neopixel=8_GREEN (OLED: T: 25 C / H: 45 %)"}},{id:"blank-workbench",titleTr:"Boş Çalışma Tezgahı",titleEn:"Blank Workbench",categoryTr:"Başlangıç",categoryEn:"Beginner",difficulty:"beginner",descriptionTr:"Boş Arduino Uno R3.",descriptionEn:"Blank Arduino Uno R3.",mcuType:"arduino-uno",language:"cpp",parts:[{id:"uno",type:"arduino-uno",x:0,y:0,rotation:0,attrs:{}}],wires:[],files:[{name:"sketch.ino",language:"cpp",content:`// SILICORE LAB — Starter Arduino Uno Sketch
void setup() {
  Serial.begin(115200);
  pinMode(LED_BUILTIN, OUTPUT);
  Serial.println("[UNO] Blank Workbench Ready — add parts from left palette!");
}

void loop() {
  static int tick = 0;
  digitalWrite(LED_BUILTIN, !digitalRead(LED_BUILTIN));
  tick++;
  Serial.print("[UNO] heartbeat="); Serial.print(tick);
  Serial.print(" led="); Serial.print(digitalRead(LED_BUILTIN));
  Serial.print(" ms="); Serial.println(millis());
  delay(500);
}
`}],highlights:["Blank","Starter"],guide:{summaryTr:"Kendi devrenizi sıfırdan kurmanız için hazır Arduino Uno R3 çalışma tezgahıdır. Varsayılan kod dahili D13 LED’ini yakıp söndürür ve Seri Monitör’e 115200 baud canlı kalp atışı (heartbeat) basar.",summaryEn:"Clean Arduino Uno R3 starter workbench for building custom circuits from scratch. The starter firmware blinks LED_BUILTIN (D13) and prints a live 115200 baud heartbeat to Serial Monitor.",howToTestTr:["Sol Bileşenler paletinden sensör, LED, direnç, regülatör veya ekran sürükleyip tezgaha bırakın.",'Pinlere tıklayarak kablo çekin, kodu düzenleyin ve "Derle & Çalıştır (Ctrl+S)" ile anında test edin.'],howToTestEn:["Drag sensors, LEDs, resistors, regulators, or displays from the left Component Palette onto the canvas.",'Click pins to wire them, edit the sketch, and press "Build & Run (Ctrl+S)" to flash and test.'],expectedTr:"[UNO] heartbeat=1 led=1 ms=0 (her 500 ms güncellenir)",expectedEn:"[UNO] heartbeat=1 led=1 ms=0 (updates every 500 ms)"}},{id:"multi-mcu-lora",titleTr:"Çoklu MCU LoRa Telemetri",titleEn:"Multi-MCU LoRa Telemetry",categoryTr:"Haberleşme",categoryEn:"Communication",difficulty:"advanced",descriptionTr:"2x Arduino Nano + 2x LoRa SX1276 ile 868 MHz SF9 canlı sensör telemetrisi.",descriptionEn:"Live sensor telemetry over 868 MHz SF9 with 2x Arduino Nano + 2x LoRa SX1276.",mcuType:"arduino-nano",language:"cpp",parts:[{id:"nano1",type:"arduino-nano",x:0,y:0,rotation:0,attrs:{}},{id:"nano2",type:"arduino-nano",x:0,y:320,rotation:0,attrs:{}},{id:"lora1",type:"lora-sx1276",x:620,y:0,rotation:0,attrs:{frequencyMhz:868,sf:9,bwKhz:125,txPowerDbm:14}},{id:"lora2",type:"lora-sx1276",x:620,y:320,rotation:0,attrs:{frequencyMhz:868,sf:9,bwKhz:125,txPowerDbm:14}}],wires:[e("w1","nano1","D13","lora1","SCK","#3498db"),e("w2","lora1","MISO","nano1","D12","#3498db"),e("w3","nano1","D11","lora1","MOSI","#3498db"),e("w4","nano1","D10","lora1","NSS","#3498db"),e("w5","nano1","D2","lora1","RST","#9b59b6"),e("w6","nano1","D3","lora1","DIO0","#9b59b6"),e("w7","nano1","3V3","lora1","VCC","#e74c3c"),e("w8","lora1","GND","nano1","GND1","#64748b"),e("w9","nano2","D13","lora2","SCK","#3498db"),e("w10","lora2","MISO","nano2","D12","#3498db"),e("w11","nano2","D11","lora2","MOSI","#3498db"),e("w12","nano2","D10","lora2","NSS","#3498db"),e("w13","nano2","D2","lora2","RST","#9b59b6"),e("w14","nano2","D3","lora2","DIO0","#9b59b6"),e("w15","nano2","3V3","lora2","VCC","#e74c3c"),e("w16","lora2","GND","nano2","GND1","#64748b")],files:[{name:"nano1/sketch.ino",language:"cpp",content:`#include <SPI.h>
#include <LoRa.h>

#define SS 10
#define RST 2
#define DIO0 3

void setup() {
  Serial.begin(115200);
  SPI.begin();
  LoRa.setPins(SS, RST, DIO0);
  LoRa.begin(868E6);
  LoRa.setSpreadingFactor(9);
  LoRa.setSignalBandwidth(125E3);
  Serial.println("[LORA-TX] Nano1 SX1276 868MHz SF9 Transmitter Ready");
}

void loop() {
  static int seq = 0;
  seq++;
  char payload[40];
  sprintf(payload, "seq=%d,temp=25.0,hum=50.0", seq);
  LoRa.beginPacket();
  LoRa.print(payload);
  LoRa.endPacket();
  Serial.print("[LORA-TX] sent #"); Serial.print(seq);
  Serial.print(" -> "); Serial.println(payload);
  delay(400);
}
`},{name:"nano2/sketch.ino",language:"cpp",content:`#include <SPI.h>
#include <LoRa.h>

#define SS 10
#define RST 2
#define DIO0 3

void setup() {
  Serial.begin(115200);
  SPI.begin();
  LoRa.setPins(SS, RST, DIO0);
  LoRa.begin(868E6);
  LoRa.setSpreadingFactor(9);
  LoRa.setSignalBandwidth(125E3);
  Serial.println("[LORA-RX] Nano2 SX1276 868MHz SF9 Receiver Ready");
}

void loop() {
  int packetSize = LoRa.parsePacket();
  if (packetSize > 0) {
    String msg = "";
    while (LoRa.available()) {
      msg = msg + String((char)LoRa.read());
    }
    Serial.print("[LORA-RX] len="); Serial.print(packetSize);
    Serial.print(" rssi="); Serial.print(LoRa.packetRssi());
    Serial.print("dBm data="); Serial.println(msg);
  }
  delay(50);
}
`}],highlights:["LoRa","SPI","Multi-MCU"],guide:{summaryTr:"İki Arduino Nano + iki SEMTECH SX1276 modülü 868 MHz SF9 / 125 kHz bandında ortak sanal RF ortamı üzerinden gerçek paket alışverişi yapar. Nano1 sıra numaralı sensör paketi gönderir, Nano2 paketi alıp RSSI ile birlikte Seri Monitör’e basar.",summaryEn:"Two Arduino Nanos paired with SEMTECH SX1276 transceivers exchange 868 MHz SF9 / 125 kHz LoRa packets over the shared virtual RF timeline. Nano1 transmits sequenced sensor payloads and Nano2 prints received payload + RSSI.",howToTestTr:['Başlat’a basın: Seri Monitör "Tümü (All)" modunda hem [nano1] TX hem [nano2] RX loglarını birlikte gösterir.',"I2C/Bus sekmesinden LORA filtresini seçerek frekans, SF ve RSSI detaylarını inceleyin.","Kod Editörü’nde nano1/sketch.ino ve nano2/sketch.ino sekmeleri arasında geçiş yapın."],howToTestEn:['Press Run: Serial Monitor in "All MCUs" mode displays both [nano1] TX and [nano2] RX logs together.',"Open the I2C/Bus tab and filter by LORA to inspect RF frequency, SF, and RSSI frames.","Switch between nano1/sketch.ino and nano2/sketch.ino tabs in the Code Editor."],expectedTr:"[nano1] [LORA-TX] sent #1 -> seq=1,temp=25.0,hum=50.0  |  [nano2] [LORA-RX] len=24 rssi=-68dBm data=seq=1,...",expectedEn:"[nano1] [LORA-TX] sent #1 -> seq=1,temp=25.0,hum=50.0  |  [nano2] [LORA-RX] len=24 rssi=-68dBm data=seq=1,..."}},{id:"multi-mcu-canbus",titleTr:"Çoklu MCU CAN-Bus",titleEn:"Multi-MCU CAN-Bus",categoryTr:"Haberleşme",categoryEn:"Communication",difficulty:"advanced",descriptionTr:"ESP32 DevKit + Arduino Uno + 2x MCP2515 ile 11-bit ve 29-bit CAN frame değişimi.",descriptionEn:"11-bit and 29-bit CAN frame exchange with ESP32 DevKit + Arduino Uno + 2x MCP2515.",mcuType:"esp32-devkit",language:"cpp",parts:[{id:"esp",type:"esp32-devkit",x:0,y:0,rotation:0,attrs:{}},{id:"uno",type:"arduino-uno",x:0,y:820,rotation:0,attrs:{}},{id:"can1",type:"can-mcp2515",x:400,y:0,rotation:0,attrs:{baudKbps:500,filterIdHex:"0x100"}},{id:"can2",type:"can-mcp2515",x:660,y:820,rotation:0,attrs:{baudKbps:500,filterIdHex:"0x200"}}],wires:[e("w1","esp","GPIO18","can1","SCK","#3498db"),e("w2","can1","SO","esp","GPIO19","#3498db"),e("w3","esp","GPIO23","can1","SI","#3498db"),e("w4","esp","GPIO5","can1","CS","#3498db"),e("w5","esp","GPIO4","can1","INT","#9b59b6"),e("w6","esp","VIN","can1","VCC","#e74c3c"),e("w7","can1","GND","esp","GND1","#64748b"),e("w8","uno","D13","can2","SCK","#3498db"),e("w9","can2","SO","uno","D12","#3498db"),e("w10","uno","D11","can2","SI","#3498db"),e("w11","uno","D10","can2","CS","#3498db"),e("w12","uno","D2","can2","INT","#9b59b6"),e("w13","uno","5V","can2","VCC","#e74c3c"),e("w14","can2","GND","uno","GND1","#64748b"),e("w15","can1","CANH","can2","CANH","#2ecc71"),e("w16","can1","CANL","can2","CANL","#2ecc71")],files:[{name:"esp/main.cpp",language:"cpp",content:`#include <SPI.h>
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
  Serial.println("[ESP-CAN] MCP2515 500kbps Node Ready (TX 0x200)");
}

void loop() {
  static uint8_t seq = 0;
  seq++;
  txFrame.can_id = 0x200;
  txFrame.can_dlc = 4;
  txFrame.data[0] = seq;
  txFrame.data[1] = 0x42;
  txFrame.data[2] = 0x10;
  txFrame.data[3] = 0xFF;
  mcp2515.sendMessage(&txFrame);
  if (mcp2515.readMessage(&rxFrame) == ERROR_OK) {
    Serial.print("[ESP-CAN] RX id=0x"); Serial.print(rxFrame.can_id, HEX);
    Serial.print(" dlc="); Serial.print(rxFrame.can_dlc);
    Serial.print(" d0=0x"); Serial.println(rxFrame.data[0], HEX);
  }
  delay(250);
}
`},{name:"uno/main.cpp",language:"cpp",content:`#include <SPI.h>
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
  Serial.println("[UNO-CAN] MCP2515 500kbps Node Ready (TX 0x100)");
}

void loop() {
  static uint8_t cnt = 0;
  cnt++;
  txFrame.can_id = 0x100;
  txFrame.can_dlc = 4;
  txFrame.data[0] = 0xA0 + (cnt & 0x0F);
  txFrame.data[1] = cnt;
  txFrame.data[2] = 0x55;
  txFrame.data[3] = 0xAA;
  mcp2515.sendMessage(&txFrame);
  if (mcp2515.readMessage(&rxFrame) == ERROR_OK) {
    Serial.print("[UNO-CAN] RX id=0x"); Serial.print(rxFrame.can_id, HEX);
    Serial.print(" dlc="); Serial.print(rxFrame.can_dlc);
    Serial.print(" d0=0x"); Serial.println(rxFrame.data[0], HEX);
  }
  delay(250);
}
`}],highlights:["CAN","SPI","Multi-MCU"],guide:{summaryTr:"ESP32 DevKit ve Arduino Uno, iki MCP2515+TJA1050 kontrolcü üzerinden 500 kbps CANH/CANL diferansiyel hattında çift yönlü 11-bit CAN çerçeveleri (0x100 ↔ 0x200) değiştirir.",summaryEn:"ESP32 DevKit and Arduino Uno exchange bidirectional 11-bit CAN frames (0x100 ↔ 0x200) at 500 kbps over CANH/CANL through dual MCP2515 + TJA1050 controllers.",howToTestTr:["Başlat’a basın: Seri Monitör’de hem [esp] hem [uno] düğümlerinin gerçek CAN ID (HEX) ve veri baytlarını aldığını görün.","I2C/Bus sekmesinden CAN filtresini seçerek 500 kbps hat paketlerini inceleyin."],howToTestEn:["Press Run and watch both [esp] and [uno] log decoded hex CAN IDs, DLC, and payload bytes in Serial Monitor.","Filter the I2C/Bus Sniffer by CAN to inspect live 500 kbps CAN frames."],expectedTr:"[esp] [ESP-CAN] RX id=0x100 dlc=4 d0=0xA1  |  [uno] [UNO-CAN] RX id=0x200 dlc=4 d0=0x1",expectedEn:"[esp] [ESP-CAN] RX id=0x100 dlc=4 d0=0xA1  |  [uno] [UNO-CAN] RX id=0x200 dlc=4 d0=0x1"}},{id:"multi-mcu-rs485-modbus",titleTr:"Çoklu MCU RS-485 Modbus RTU",titleEn:"Multi-MCU RS-485 Modbus RTU",categoryTr:"Haberleşme",categoryEn:"Communication",difficulty:"advanced",descriptionTr:"Arduino Mega Master + Arduino Nano Slave + 2x MAX485 yarım-çift yönlü Modbus RTU.",descriptionEn:"Half-duplex Modbus RTU with Arduino Mega Master + Arduino Nano Slave + 2x MAX485.",mcuType:"arduino-mega",language:"cpp",parts:[{id:"mega",type:"arduino-mega",x:0,y:0,rotation:0,attrs:{}},{id:"nano",type:"arduino-nano",x:0,y:460,rotation:0,attrs:{}},{id:"rs1",type:"rs485-max485",x:900,y:0,rotation:0,attrs:{modbusAddr:1,baudRate:9600}},{id:"rs2",type:"rs485-max485",x:900,y:460,rotation:0,attrs:{modbusAddr:2,baudRate:9600}}],wires:[e("w1","mega","D18","rs1","DI","#3498db"),e("w2","rs1","RO","mega","D19","#3498db"),e("w3","mega","D2","rs1","DE","#9b59b6"),e("w4","mega","D2","rs1","RE","#9b59b6"),e("w5","mega","5V","rs1","VCC","#e74c3c"),e("w6","rs1","GND","mega","GND1","#64748b"),e("w7","nano","D1","rs2","DI","#3498db"),e("w8","rs2","RO","nano","D0","#3498db"),e("w9","nano","D2","rs2","DE","#9b59b6"),e("w10","nano","D2","rs2","RE","#9b59b6"),e("w11","nano","5V","rs2","VCC","#e74c3c"),e("w12","rs2","GND","nano","GND1","#64748b"),e("w13","rs1","A","rs2","A","#2ecc71"),e("w14","rs1","B","rs2","B","#2ecc71")],files:[{name:"mega/sketch.ino",language:"cpp",content:`#include <ModbusMaster.h>
ModbusMaster node;

void setup() {
  Serial.begin(115200);
  Serial1.begin(9600);
  node.begin(2, Serial1);
  Serial.println("[MODBUS-M] Mega2560 RS-485 Master Ready (polling Slave #2)");
}

void loop() {
  uint8_t result = node.readHoldingRegisters(0, 2);
  if (result == node.ku8MBSuccess) {
    uint16_t r0 = node.getResponseBuffer(0);
    uint16_t r1 = node.getResponseBuffer(1);
    Serial.print("[MODBUS-M] slave=2 reg0="); Serial.print(r0);
    Serial.print(" ("); Serial.print(r0 / 10.0, 1); Serial.print("C) reg1=");
    Serial.print(r1); Serial.print(" ("); Serial.print(r1 / 10.0, 1); Serial.println("%)");
  }
  delay(350);
}
`},{name:"nano/sketch.ino",language:"cpp",content:`#include <ModbusMaster.h>
ModbusMaster slave;

void setup() {
  Serial.begin(115200);
  slave.begin(2);
  Serial.println("[MODBUS-S] Nano RS-485 Slave #2 Ready");
}

void loop() {
  static uint16_t tempX10 = 248;
  static uint16_t humX10 = 480;
  tempX10 = (tempX10 >= 265) ? 245 : tempX10 + 1;
  slave.sendHoldingResponse(tempX10, humX10);
  Serial.print("[MODBUS-S] TX holding regs: reg0="); Serial.print(tempX10);
  Serial.print(" reg1="); Serial.println(humX10);
  delay(350);
}
`}],highlights:["RS-485","Modbus RTU","Multi-MCU"],guide:{summaryTr:"Arduino Mega 2560 (Master) ve Arduino Nano (Slave #2), iki MAX485CSA alıcı-verici üzerinden A/B diferansiyel RS-485 hattında CRC-16 korumalı Modbus RTU 0x03 Holding Register sorgu ve yanıtları yürütür.",summaryEn:"Arduino Mega 2560 (Master) polls Arduino Nano (Slave #2) over an A/B differential MAX485CSA RS-485 bus using CRC-16 protected Modbus RTU 0x03 Holding Register frames.",howToTestTr:["Başlat’a basın: Seri Monitör’de [nano] Slave’in gönderdiği sıcaklık/nem kayıtlarının [mega] Master tarafından okunup °C ve % olarak çözümlendiğini görün.","I2C/Bus sekmesinde RS485 filtresiyle ham Modbus RTU CRC-16 çerçevelerini doğrulayın."],howToTestEn:["Press Run and verify [mega] Master decoding live temperature/humidity holding registers replied by [nano] Slave #2.","Inspect raw CRC-16 Modbus RTU frames in the I2C/Bus tab under the RS485 filter."],expectedTr:"[mega] [MODBUS-M] slave=2 reg0=250 (25.0C) reg1=480 (48.0%)",expectedEn:"[mega] [MODBUS-M] slave=2 reg0=250 (25.0C) reg1=480 (48.0%)"}},{id:"multi-mcu-espnow-mqtt",titleTr:"Çoklu MCU ESP-NOW + MQTT",titleEn:"Multi-MCU ESP-NOW + MQTT",categoryTr:"IoT",categoryEn:"IoT",difficulty:"advanced",descriptionTr:"2x ESP32 DevKit ile peer-to-peer ESP-NOW paketleri ve yerel MQTT topic yayını.",descriptionEn:"Peer-to-peer ESP-NOW packets and local MQTT topic publish with 2x ESP32 DevKit.",mcuType:"esp32-devkit",language:"cpp",parts:[{id:"esp1",type:"esp32-devkit",x:0,y:0,rotation:0,attrs:{}},{id:"esp2",type:"esp32-devkit",x:0,y:820,rotation:0,attrs:{}}],wires:[],files:[{name:"esp1/main.cpp",language:"cpp",content:`#include <WiFi.h>
#include <esp_now.h>
#include <PubSubClient.h>

PubSubClient mqtt;

void setup() {
  Serial.begin(115200);
  esp_now.init();
  mqtt.setServer("192.168.1.10", 1883);
  mqtt.connect("esp1");
  Serial.println("[ESP1] ESP-NOW + MQTT Sensor Node Ready");
}

void loop() {
  static int seq = 0;
  seq++;
  byte data[3] = { (byte)seq, 24, 52 };
  esp_now.send("FF:FF:FF:FF:FF:FF", data, 3);
  char msg[32];
  sprintf(msg, "seq=%d,temp=24.8,ok", seq);
  mqtt.publish("lab/telemetry", msg);
  mqtt.loop();
  Serial.print("[ESP1] ESP-NOW TX + MQTT PUB lab/telemetry -> ");
  Serial.println(msg);
  delay(450);
}
`},{name:"esp2/main.cpp",language:"cpp",content:`#include <WiFi.h>
#include <esp_now.h>
#include <PubSubClient.h>

PubSubClient mqtt;

void setup() {
  Serial.begin(115200);
  mqtt.setServer("192.168.1.10", 1883);
  mqtt.connect("esp2");
  mqtt.subscribe("lab/telemetry");
  Serial.println("[ESP2] MQTT Gateway subscribed to lab/telemetry");
}

void loop() {
  static int hb = 0;
  hb++;
  mqtt.loop();
  Serial.print("[ESP2] GW online tick="); Serial.print(hb);
  Serial.println(" topic=lab/telemetry");
  delay(500);
}
`}],highlights:["ESP-NOW","MQTT","Multi-MCU"],guide:{summaryTr:"İki ESP32-WROOM-32 düğümü sanal kablosuz katmanda haberleşir: ESP1 eşler arası ESP-NOW paketi gönderip yerel MQTT broker üzerindeki lab/telemetry konusuna veri yayınlar, ESP2 ise ağ geçidi olarak abone olur.",summaryEn:"Two ESP32-WROOM-32 nodes communicate over the virtual wireless bus: ESP1 broadcasts peer-to-peer ESP-NOW packets and publishes to MQTT topic lab/telemetry while ESP2 subscribes as gateway.",howToTestTr:["Başlat’a basın ve Seri Monitör’de her iki ESP32 düğümünün yayın/abonelik loglarını izleyin.","I2C/Bus sekmesinden ESPNOW ve MQTT filtreleriyle kablosuz paket akışını inceleyin."],howToTestEn:["Press Run and observe live ESP1 publish + ESP2 gateway telemetry in Serial Monitor.","Switch to I2C/Bus tab and filter by ESPNOW and MQTT to inspect wireless packets."],expectedTr:"[esp1] [ESP1] ESP-NOW TX + MQTT PUB lab/telemetry -> seq=1,temp=24.8,ok",expectedEn:"[esp1] [ESP1] ESP-NOW TX + MQTT PUB lab/telemetry -> seq=1,temp=24.8,ok"}},{id:"esp32-wifi-http-iot",titleTr:"ESP32 Wi-Fi + HTTP REST IoT",titleEn:"ESP32 Wi-Fi + HTTP REST IoT",categoryTr:"IoT",categoryEn:"IoT",difficulty:"intermediate",descriptionTr:"ESP32 Wi-Fi tarama, DHCP bağlantı, HTTPClient GET/POST, WebServer ve OLED durum ekranı.",descriptionEn:"ESP32 Wi-Fi scan, DHCP join, HTTPClient GET/POST, WebServer, and OLED status display.",mcuType:"esp32-devkit",language:"cpp",parts:[{id:"esp",type:"esp32-devkit",x:0,y:0,rotation:0,attrs:{}},{id:"dht",type:"dht22",x:460,y:30,rotation:0,attrs:{tempC:24.5,humidity:48}},{id:"oled",type:"oled-ssd1306",x:460,y:220,rotation:0,attrs:{}},{id:"r1",type:"resistor",x:460,y:400,rotation:0,attrs:{resistanceOhm:220}},{id:"led",type:"led",x:610,y:390,rotation:0,attrs:{color:"green"}}],wires:[e("w1","esp","3V3","dht","VCC","#e74c3c"),e("w2","dht","GND","esp","GND1","#64748b"),e("w3","esp","GPIO4","dht","DATA","#3498db"),e("w4","esp","3V3","oled","VCC","#e74c3c"),e("w5","oled","GND","esp","GND1","#64748b"),e("w6","esp","GPIO21","oled","SDA","#9b59b6"),e("w7","esp","GPIO22","oled","SCL","#9b59b6"),e("w8","esp","GPIO2","r1","P1","#2ecc71"),e("w9","r1","P2","led","A","#2ecc71"),e("w10","led","K","esp","GND2","#64748b")],files:[{name:"main.cpp",language:"cpp",content:`#include <WiFi.h>
#include <HTTPClient.h>
#include <WebServer.h>
#include <Wire.h>
#include <DHT.h>
#include <Adafruit_SSD1306.h>

DHT dht(4, DHT22);
Adafruit_SSD1306 display(128, 64, &Wire, -1);
WebServer server(80);
HTTPClient http;

void runScan() {
  int n = WiFi.scanNetworks();
  Serial.print("[WIFI] Scan found "); Serial.print(n); Serial.println(" APs:");
  for (int i = 0; i < n; i++) {
    Serial.print("  #"); Serial.print(i + 1);
    Serial.print(" "); Serial.print(WiFi.SSID(i));
    Serial.print(" RSSI="); Serial.print(WiFi.RSSI(i)); Serial.println("dBm");
  }
}

void runHttpGet() {
  http.begin("http://lab.local/api/weather");
  int code = http.GET();
  Serial.print("[HTTP] GET /api/weather code="); Serial.print(code);
  Serial.print(" body="); Serial.println(http.getString());
  http.end();
}

void setup() {
  Serial.begin(115200);
  pinMode(2, OUTPUT);
  Wire.begin(21, 22);
  dht.begin();
  display.begin(SSD1306_SWITCHCAPVCC, 0x3C);
  WiFi.mode(WIFI_STA);
  runScan();
  WiFi.begin("SILICORE-LAB-2.4G", "lab12345");
  if (WiFi.status() == WL_CONNECTED) {
    digitalWrite(2, HIGH);
    Serial.print("[WIFI] Connected IP="); Serial.print(WiFi.localIP());
    Serial.print(" RSSI="); Serial.print(WiFi.RSSI()); Serial.println("dBm");
  }
  server.begin();
  runHttpGet();
}

void loop() {
  if (Serial.available()) {
    String cmd = Serial.readStringUntil('\\n');
    cmd.trim();
    cmd.toUpperCase();
    if (cmd == "SCAN") runScan();
    else if (cmd == "GET") runHttpGet();
    else if (cmd == "POST") {
      http.begin("http://lab.local/api/echo");
      int code = http.POST("temp=24.5,node=esp32");
      Serial.print("[HTTP] POST /api/echo code="); Serial.print(code);
      Serial.print(" body="); Serial.println(http.getString());
      http.end();
    } else if (cmd == "STATUS") {
      Serial.print("[WIFI] IP="); Serial.print(WiFi.localIP());
      Serial.print(" MAC="); Serial.print(WiFi.macAddress());
      Serial.print(" RSSI="); Serial.println(WiFi.RSSI());
    }
  }
  static unsigned long lastPost = 0;
  if (millis() - lastPost >= 500) {
    lastPost = millis();
    float t = dht.readTemperature();
    float h = dht.readHumidity();
    char payload[48];
    sprintf(payload, "temp=%.1f,hum=%.1f", t, h);
    http.begin("http://lab.local/api/echo");
    int code = http.POST(payload);
    http.end();
    display.clearDisplay();
    display.setCursor(0, 0);
    display.print("IP:"); display.println(WiFi.localIP());
    display.print("T:"); display.print(t, 1); display.print("C H:"); display.print(h, 0); display.println("%");
    display.print("HTTP:"); display.println(code);
    display.display();
    Serial.print("[IOT] POST "); Serial.print(payload);
    Serial.print(" -> HTTP "); Serial.println(code);
  }
  delay(40);
}
`}],highlights:["Wi-Fi","HTTP REST","WebServer","OLED"],guide:{summaryTr:"ESP32 DevKit, çevredeki Wi-Fi ağlarını tarar, sanal SILICORE-LAB-2.4G ağına bağlanır, OLED ekranda IP/sıcaklık gösterir ve HTTPClient ile REST GET/POST telemetrisi gönderir.",summaryEn:"ESP32 DevKit scans virtual Wi-Fi access points, joins SILICORE-LAB-2.4G via DHCP, renders IP & sensor telemetry on OLED, and exchanges REST GET/POST packets over HTTPClient.",howToTestTr:["Başlat’a basın: Seri Monitör’de Wi-Fi tarama sonuçlarını, alınan IP adresini ve HTTP 200 yanıtlarını görün.","I2C/Bus sekmesinden WIFI ve HTTP filtreleriyle canlı ağ paketlerini inceleyin.","Aşağıdaki SCAN, GET, POST veya STATUS komutlarına tıklayarak ESP32 ile etkileşime geçin."],howToTestEn:["Press Run to inspect Wi-Fi AP scan results, DHCP IP assignment, and HTTP 200 REST responses in Serial Monitor.","Open the I2C/Bus tab and filter by WIFI / HTTP to trace wireless network traffic.","Click SCAN, GET, POST, or STATUS below to trigger live Wi-Fi/HTTP operations."],expectedTr:"[WIFI] Connected IP=192.168.1.100 RSSI=-46dBm | [HTTP] GET /api/weather code=200",expectedEn:"[WIFI] Connected IP=192.168.1.100 RSSI=-46dBm | [HTTP] GET /api/weather code=200",serialCommands:[{cmd:"SCAN",labelTr:"Wi-Fi Tara (SCAN)",labelEn:"Scan APs (SCAN)"},{cmd:"GET",labelTr:"HTTP GET /weather",labelEn:"HTTP GET /weather"},{cmd:"POST",labelTr:"HTTP POST /echo",labelEn:"HTTP POST /echo"},{cmd:"STATUS",labelTr:"Ağ Durumu (STATUS)",labelEn:"Net Status (STATUS)"}]}},{id:"esp32-bluetooth-audio-synth",titleTr:"ESP32 Bluetooth + BLE + Ses Sentezleyici",titleEn:"ESP32 Bluetooth + BLE + Audio Synth",categoryTr:"Haberleşme",categoryEn:"Communication",difficulty:"intermediate",descriptionTr:"ESP32 BluetoothSerial + BLE GATT Notify + 8Ω Hoparlör + Piezo Buzzer gerçek ses sentezi.",descriptionEn:"ESP32 BluetoothSerial + BLE GATT Notify + 8Ω Speaker + Piezo Buzzer real Web Audio synth.",mcuType:"esp32-devkit",language:"cpp",parts:[{id:"esp",type:"esp32-devkit",x:0,y:0,rotation:0,attrs:{}},{id:"spk",type:"speaker-8ohm",x:460,y:40,rotation:0,attrs:{}},{id:"buzz",type:"buzzer-piezo",x:460,y:200,rotation:0,attrs:{}},{id:"oled",type:"oled-ssd1306",x:460,y:340,rotation:0,attrs:{}}],wires:[e("w1","esp","GPIO25","spk","+","#38bdf8"),e("w2","spk","-","esp","GND1","#64748b"),e("w3","esp","3V3","buzz","VCC","#e74c3c"),e("w4","buzz","GND","esp","GND2","#64748b"),e("w5","esp","GPIO26","buzz","SIG","#f39c12"),e("w6","esp","3V3","oled","VCC","#e74c3c"),e("w7","oled","GND","esp","GND1","#64748b"),e("w8","esp","GPIO21","oled","SDA","#9b59b6"),e("w9","esp","GPIO22","oled","SCL","#9b59b6")],files:[{name:"main.cpp",language:"cpp",content:`#include <BluetoothSerial.h>
#include <BLEDevice.h>
#include <Wire.h>
#include <Adafruit_SSD1306.h>

#define SPK_PIN 25
#define BUZZ_PIN 26

BluetoothSerial SerialBT;
Adafruit_SSD1306 display(128, 64, &Wire, -1);
int notes[] = { 262, 330, 392, 523 };
int noteIdx = 0;

void playChime() {
  int f = notes[noteIdx % 4];
  noteIdx++;
  tone(SPK_PIN, f, 160);
  Serial.print("[AUDIO] Speaker tone="); Serial.print(f); Serial.println("Hz (160ms)");
  SerialBT.print("NOTE="); SerialBT.println(f);
}

void setup() {
  Serial.begin(115200);
  Wire.begin(21, 22);
  display.begin(SSD1306_SWITCHCAPVCC, 0x3C);
  SerialBT.begin("SILICORE-AUDIO");
  BLEDevice::init("SILICORE-BLE");
  auto srv = BLEDevice::createServer();
  auto svc = srv.createService("180A");
  auto ch = svc.createCharacteristic("2A37", BLECharacteristic::PROPERTY_NOTIFY);
  ch.setValue("AUDIO_READY");
  ch.notify();
  BLEDevice::startAdvertising();
  Serial.println("[BT+BLE] SILICORE-AUDIO & BLE GATT Ready (cmds: PLAY, BEEP, BLE, STATUS)");
  playChime();
}

void loop() {
  if (Serial.available()) {
    String cmd = Serial.readStringUntil('\\n');
    cmd.trim();
    cmd.toUpperCase();
    if (cmd == "PLAY") {
      playChime();
    } else if (cmd == "BEEP") {
      tone(BUZZ_PIN, 2200, 120);
      Serial.println("[AUDIO] Piezo beep=2200Hz (120ms)");
    } else if (cmd == "BLE") {
      auto srv = BLEDevice::createServer();
      auto svc = srv.createService("180A");
      auto ch = svc.createCharacteristic("2A37", BLECharacteristic::PROPERTY_NOTIFY);
      ch.setValue("PING_BLE_OK");
      ch.notify();
      Serial.println("[BLE] GATT Notify sent: PING_BLE_OK");
    } else if (cmd == "STATUS") {
      Serial.print("[BT+BLE] client="); Serial.print(SerialBT.hasClient() ? "CONNECTED" : "IDLE");
      Serial.print(" notes_played="); Serial.println(noteIdx);
    }
  }
  static unsigned long lastBeat = 0;
  if (millis() - lastBeat >= 600) {
    lastBeat = millis();
    int f = notes[noteIdx % 4];
    display.clearDisplay();
    display.setCursor(0, 0);
    display.println("BT:SILICORE-AUDIO");
    display.print("NOTE:"); display.print(f); display.println("Hz");
    display.display();
    SerialBT.print("HB:"); SerialBT.println(noteIdx);
  }
  delay(35);
}
`}],highlights:["Bluetooth SPP","BLE GATT","Web Audio","Speaker"],guide:{summaryTr:"ESP32 üzerinde klasik Bluetooth SPP (BluetoothSerial), BLE GATT bildirimleri (BLEDevice) ve 8Ω dinamik hoparlör + piezo buzzer ile süreli tone(pin, freq, ms) gerçek Web Audio ses sentezi çalıştırır.",summaryEn:"Combines ESP32 Bluetooth Classic (BluetoothSerial), BLE GATT notifications (BLEDevice), and timed tone(pin, freq, ms) Web Audio synthesis across an 8Ω dynamic speaker and piezo buzzer.",howToTestTr:["Üst çubuktan ses ikonunu açın (unmute) ve Başlat’a basın: hoparlörden nota sesi ve dalga halkaları üretilir.","I2C/Bus sekmesinden BLUETOOTH ve BLE filtreleriyle kablosuz paketleri izleyin.","Aşağıdaki PLAY, BEEP, BLE veya STATUS komutlarını göndererek canlı tepki alın."],howToTestEn:["Unmute audio in the TopBar Settings and press Run to hear real Web Audio tones with speaker wave animation.","Filter the I2C/Bus panel by BLUETOOTH and BLE to inspect live SPP and GATT notify packets.","Send PLAY, BEEP, BLE, or STATUS below to trigger notes, piezo alerts, and BLE notifications."],expectedTr:"[BT+BLE] SILICORE-AUDIO & BLE GATT Ready | [AUDIO] Speaker tone=262Hz (160ms)",expectedEn:"[BT+BLE] SILICORE-AUDIO & BLE GATT Ready | [AUDIO] Speaker tone=262Hz (160ms)",serialCommands:[{cmd:"PLAY",labelTr:"Sonraki Nota (PLAY)",labelEn:"Play Note (PLAY)"},{cmd:"BEEP",labelTr:"Piezo Bip (BEEP)",labelEn:"Piezo Beep (BEEP)"},{cmd:"BLE",labelTr:"BLE Bildirim (BLE)",labelEn:"BLE Notify (BLE)"},{cmd:"STATUS",labelTr:"Durum (STATUS)",labelEn:"Status (STATUS)"}]}},{id:"uno-hc05-solar-battery-lab",titleTr:"Solar + 18650 Pil + HC-05 Bluetooth Lab",titleEn:"Solar + 18650 Battery + HC-05 BT Lab",categoryTr:"Güç & RF",categoryEn:"Power & RF",difficulty:"intermediate",descriptionTr:"6V Solar Panel + TP4056 Şarj + 18650 Li-ion Pil SoC + INA219 + HC-05 Bluetooth.",descriptionEn:"6V Solar PV + TP4056 Charger + 18650 Li-ion Battery SoC + INA219 + HC-05 Bluetooth.",mcuType:"arduino-uno",language:"cpp",parts:[{id:"uno",type:"arduino-uno",x:0,y:0,rotation:0,attrs:{}},{id:"pv",type:"solar-panel-6v",x:720,y:0,rotation:0,attrs:{irradianceWm2:850}},{id:"chg",type:"tp4056-charger",x:920,y:10,rotation:0,attrs:{}},{id:"rchg",type:"resistor",x:1100,y:20,rotation:0,attrs:{resistanceOhm:10}},{id:"bat",type:"battery-18650",x:1240,y:0,rotation:0,attrs:{socPct:85,capacityMah:2600}},{id:"ina",type:"ina219",x:720,y:180,rotation:0,attrs:{busVoltage:4.1,currentA:.18}},{id:"hc05",type:"hc05-bluetooth",x:720,y:350,rotation:0,attrs:{paired:!0}}],wires:[e("w1","pv","+","chg","IN+","#f59e0b"),e("w2","pv","-","chg","IN-","#64748b"),e("w3","chg","B+","rchg","P1","#e74c3c"),e("w4","rchg","P2","bat","+","#e74c3c"),e("w5","chg","B-","bat","-","#64748b"),e("w6","bat","-","uno","GND1","#64748b"),e("w7","bat","+","uno","A0","#f39c12"),e("w8","uno","5V","ina","VCC","#e74c3c"),e("w9","ina","GND","uno","GND2","#64748b"),e("w10","uno","A4","ina","SDA","#9b59b6"),e("w11","uno","A5","ina","SCL","#9b59b6"),e("w12","uno","5V","hc05","VCC","#e74c3c"),e("w13","hc05","GND","uno","GND2","#64748b"),e("w14","uno","D1","hc05","RXD","#3498db"),e("w15","hc05","TXD","uno","D0","#3498db"),e("w16","chg","IN-","uno","GND1","#64748b")],files:[{name:"sketch.ino",language:"cpp",content:`#include <Wire.h>
#include <Adafruit_INA219.h>

Adafruit_INA219 ina;

void setup() {
  Serial.begin(9600);
  Wire.begin();
  ina.begin();
  Serial.println("[SOLAR-LAB] PV 6V + TP4056 + 18650 Li-ion + HC-05 Ready (cmds: BAT, AT, STATUS)");
}

void loop() {
  if (Serial.available()) {
    String cmd = Serial.readStringUntil('\\n');
    cmd.trim();
    cmd.toUpperCase();
    if (cmd == "BAT" || cmd == "STATUS") {
      float vCell = analogRead(A0) * (5.0 / 1023.0);
      int socEst = constrain(map((int)(vCell * 100), 300, 420, 0, 100), 0, 100);
      Serial.print("[BAT] cell_V="); Serial.print(vCell, 2);
      Serial.print("V est_SoC="); Serial.print(socEst);
      Serial.print("% ina_V="); Serial.print(ina.getBusVoltage_V(), 2);
      Serial.print("V ina_mA="); Serial.println(ina.getCurrent_mA(), 1);
    } else if (cmd == "AT") {
      Serial.println("AT");
    }
  }
  static unsigned long lastReport = 0;
  if (millis() - lastReport >= 400) {
    lastReport = millis();
    float vCell = analogRead(A0) * (5.0 / 1023.0);
    float busV = ina.getBusVoltage_V();
    float currMa = ina.getCurrent_mA();
    Serial.print("[SOLAR] cell_V="); Serial.print(vCell, 2);
    Serial.print("V bus_V="); Serial.print(busV, 2);
    Serial.print("V curr_mA="); Serial.println(currMa, 1);
  }
  delay(40);
}
`}],highlights:["Solar PV","18650 Li-ion","TP4056","HC-05 BT"],guide:{summaryTr:"6V monokristal güneş paneli, TP4056 1A Li-ion şarj modülü, gerçek deşarj eğrili 18650 pil, TI INA219 güç sensörü ve HC-05 Bluetooth modülünü tek bir enerji laboratuvarında birleştirir.",summaryEn:"Combines a 6V solar panel, TP4056 1A Li-ion charger, realistic OCV-curve 18650 battery, TI INA219 power monitor, and HC-05 Bluetooth module in a live renewable-energy test bench.",howToTestTr:["Başlat’a basın: Seri Monitör’de 18650 hücre gerilimini (A0 ADC) ve INA219 güç verilerini izleyin.","18650 pile tıklayıp Şarj Durumu (SoC %) sürgüsünü %100 -> %10 aralığında kaydırarak gerçek Li-ion OCV düşüşünü gözlemleyin.","Güneş paneline tıklayıp Işınım (W/m²) değerini 0 yapın: TP4056 CHRG durumunun BAT OUT moduna geçtiğini görün.","Aşağıdaki BAT veya STATUS komutlarıyla anlık pil raporu alın."],howToTestEn:["Press Run to monitor live 18650 cell voltage on A0 ADC and INA219 power readings in Serial Monitor.","Click the 18650 cell and sweep State of Charge (SoC %) from 100% down to 10% to observe the real Li-ion OCV curve.","Click the Solar Panel and drop Irradiance to 0 W/m² to see TP4056 switch from CHRG 4.2V to BAT OUT.","Click BAT or STATUS below for an instant telemetry report."],expectedTr:"[SOLAR] cell_V=4.05V bus_V=4.10V curr_mA=180.0",expectedEn:"[SOLAR] cell_V=4.05V bus_V=4.10V curr_mA=180.0",serialCommands:[{cmd:"BAT",labelTr:"Pil & SoC Raporu (BAT)",labelEn:"Battery Report (BAT)"},{cmd:"STATUS",labelTr:"Sistem Durumu (STATUS)",labelEn:"System Status (STATUS)"}]}},{id:"multi-mcu-uart-bridge",titleTr:"İki MCU UART Köprüsü (Uno ↔ Nano)",titleEn:"Dual-MCU UART Bridge (Uno ↔ Nano)",categoryTr:"Çoklu MCU",categoryEn:"Multi-MCU",difficulty:"intermediate",descriptionTr:"Arduino Uno ve Nano arasında ortak GND + çapraz SoftwareSerial (TX→RX) çift yönlü UART haberleşmesi.",descriptionEn:"Bidirectional SoftwareSerial UART communication between Arduino Uno and Nano with shared GND.",mcuType:"arduino-uno",language:"cpp",parts:[{id:"uno",type:"arduino-uno",x:40,y:40,rotation:0,attrs:{powered:!0,mcuRunning:!0}},{id:"nano",type:"arduino-nano",x:740,y:40,rotation:0,attrs:{powered:!0,mcuRunning:!0}},{id:"r1",type:"resistor",x:740,y:340,rotation:0,attrs:{resistanceOhm:220}},{id:"led1",type:"led",x:900,y:330,rotation:0,attrs:{color:"green"}}],wires:[e("u_tx_n_rx","uno","D11","nano","D10","#22c55e"),e("n_tx_u_rx","nano","D11","uno","D10","#38bdf8"),e("u_gnd_n_gnd","uno","GND1","nano","GND1","#64748b"),e("n_d13_r1","nano","D13","r1","P1","#eab308"),e("r1_led","r1","P2","led1","A","#eab308"),e("led_gnd","led1","K","nano","GND2","#64748b")],files:[{name:"uno/main.cpp",language:"cpp",content:`#include <SoftwareSerial.h>
SoftwareSerial link(10, 11); // RX=D10, TX=D11

void setup() {
  Serial.begin(115200);
  link.begin(9600);
  Serial.println("[UNO-TX] Dual-MCU UART Bridge Ready (cmds: PING, LED_ON, LED_OFF)");
  delay(40);
  link.println("PING");
}

void loop() {
  if (Serial.available()) {
    String cmd = Serial.readStringUntil('\\n');
    cmd.trim();
    if (cmd.length() > 0) {
      Serial.print("[UNO -> NANO] "); Serial.println(cmd);
      link.println(cmd);
    }
  }
  if (link.available()) {
    String reply = link.readStringUntil('\\n');
    reply.trim();
    if (reply.length() > 0) {
      Serial.print("[UNO <- NANO] "); Serial.println(reply);
    }
  }
  static unsigned long lastPing = 0;
  if (millis() - lastPing >= 250) {
    lastPing = millis();
    link.println("PING");
  }
  delay(20);
}
`},{name:"nano/main.cpp",language:"cpp",content:`#include <SoftwareSerial.h>
SoftwareSerial link(10, 11); // RX=D10, TX=D11

void setup() {
  Serial.begin(115200);
  link.begin(9600);
  pinMode(13, OUTPUT);
  digitalWrite(13, LOW);
  Serial.println("[NANO-RX] Waiting for UART commands from Uno...");
}

void loop() {
  if (link.available()) {
    String msg = link.readStringUntil('\\n');
    msg.trim();
    if (msg == "PING") {
      Serial.println("[NANO] RX=PING -> TX=PONG");
      link.println("PONG");
    } else if (msg == "LED_ON") {
      digitalWrite(13, HIGH);
      Serial.println("[NANO] LED ON");
      link.println("ACK:LED_ON");
    } else if (msg == "LED_OFF") {
      digitalWrite(13, LOW);
      Serial.println("[NANO] LED OFF");
      link.println("ACK:LED_OFF");
    }
  }
  delay(20);
}
`}],highlights:["Dual-MCU","SoftwareSerial","Common GND","Bidirectional UART"],guide:{summaryTr:"Arduino Uno (verici/komut) ve Arduino Nano (alıcı/aktüatör) arasında D10/D11 üzerinden gerçek çapraz UART bağlantısı (TX→RX, RX→TX) ve ortak GND ile çift yönlü haberleşme kurar.",summaryEn:"Connects Arduino Uno and Arduino Nano over crossed SoftwareSerial pins (D11 TX → D10 RX) with a shared GND for bidirectional command/ACK telemetry.",howToTestTr:['Başlat’a basın ve Seri Monitör’de "Tümü" seçerek her iki MCU’nun PING/PONG mesajlaşmasını izleyin.',"Aşağıdaki LED_ON ve LED_OFF butonlarına basarak Uno’nun Nano üzerindeki yeşil LED’i UART üzerinden kontrol etmesini test edin.","Ortak GND kablosunu silip tekrar çalıştırın: ERC005 uyarısı çıktığını ve UART paketlerinin artık iletilmediğini gözlemleyin."],howToTestEn:["Press Run and select All MCUs in Serial Monitor to observe live PING/PONG traffic.","Click LED_ON / LED_OFF below to remotely toggle Nano’s LED from Uno over UART.","Delete the shared GND wire to verify ERC005 triggers and UART stops delivering."],expectedTr:"[UNO <- NANO] PONG / [NANO] LED ON -> [UNO <- NANO] ACK:LED_ON",expectedEn:"[UNO <- NANO] PONG / [NANO] LED ON -> [UNO <- NANO] ACK:LED_ON",serialCommands:[{cmd:"PING",labelTr:"Bağlantı Testi (PING)",labelEn:"Link Test (PING)"},{cmd:"LED_ON",labelTr:"Nano LED Yak (LED_ON)",labelEn:"Turn Nano LED ON"},{cmd:"LED_OFF",labelTr:"Nano LED Söndür (LED_OFF)",labelEn:"Turn Nano LED OFF"}]}},{id:"analog-opamp-rectifier-lab",titleTr:"AC Doğrultucu & Op-Amp 2× Yükselteç",titleEn:"AC Bridge Rectifier & 2× Op-Amp Lab",categoryTr:"Analog Elektronik",categoryEn:"Analog Electronics",difficulty:"intermediate",descriptionTr:"MCU olmadan AC Fonksiyon Jeneratörü, MB6S Köprü Doğrultucu, filtre kondansatörü ve kapalı çevrim LM358N 2× yükselteç laboratuvarı.",descriptionEn:"Pure analog bench (no MCU): AC Function Generator, MB6S full-wave bridge rectifier, filter cap, and closed-loop LM358N 2× non-inverting amplifier.",mcuType:"none",language:"cpp",parts:[{id:"ac1",type:"ac-source",x:40,y:40,rotation:0,attrs:{waveform:"sine",freqHz:10,vPeak:5,dcOffset:0}},{id:"br1",type:"bridge-rectifier",x:240,y:40,rotation:0,attrs:{}},{id:"cfilt",type:"capacitor-electrolytic",x:410,y:40,rotation:0,attrs:{capacitanceF:47e-5}},{id:"rbleed",type:"resistor",x:540,y:50,rotation:0,attrs:{resistanceOhm:1e3}},{id:"vcc",type:"bench-psu",x:40,y:200,rotation:0,attrs:{voltage:9,currentLimit:1e3}},{id:"vin",type:"bench-psu",x:40,y:340,rotation:0,attrs:{voltage:1.5,currentLimit:500}},{id:"oa1",type:"opamp-lm358",x:250,y:210,rotation:0,attrs:{}},{id:"rf",type:"resistor",x:430,y:200,rotation:0,attrs:{resistanceOhm:1e4}},{id:"r1",type:"resistor",x:430,y:290,rotation:0,attrs:{resistanceOhm:1e4}}],wires:[e("ac_br1","ac1","+","br1","AC1","#eab308"),e("ac_br2","ac1","-","br1","AC2","#eab308"),e("br_c1","br1","+","cfilt","P1","#ef4444"),e("br_c2","br1","-","cfilt","P2","#64748b"),e("c_rb1","cfilt","P1","rbleed","P1","#ef4444"),e("c_rb2","cfilt","P2","rbleed","P2","#64748b"),e("br_common_gnd","br1","-","vcc","GND","#64748b"),e("vcc_oa","vcc","V+","oa1","VCC","#ef4444"),e("gnd_oa","vcc","GND","oa1","GND","#64748b"),e("vin_gnd","vin","GND","oa1","GND","#64748b"),e("vin_inp","vin","V+","oa1","IN1+","#38bdf8"),e("out_rf","oa1","OUT1","rf","P1","#22c55e"),e("rf_inm","rf","P2","oa1","IN1-","#22c55e"),e("inm_r1","oa1","IN1-","r1","P1","#a855f7"),e("r1_gnd","r1","P2","oa1","GND","#64748b")],files:[{name:"README.txt",language:"cpp",content:`// Pure Analog Lab (No MCU Required)
// 1. AC 10Hz ±5V -> MB6S Bridge Rectifier -> 470uF Filter Cap (~3.6V DC output)
// 2. LM358N Non-Inverting Amplifier: Av = 1 + (Rf / R1) = 1 + (10k / 10k) = 2.0
//    With Vin = 1.5V -> Vout = 3.0V! Press 'V' on canvas to inspect live voltages.
`}],highlights:["AC Function Gen","Bridge Rectifier","Closed-Loop LM358N","Zero MCU"],guide:{summaryTr:"İki temel analog elektronik devresini tek tezgahta birleştirir: üstte AC sinüs kaynağından köprü doğrultucu + filtre kondansatörü ile DC eldesi, altta kapalı çevrim LM358N 2× evirmeyen yükselteç (1.5 V → 3.0 V).",summaryEn:"Combines two foundational analog circuits without any MCU: an AC full-wave bridge rectifier with capacitor smoothing, and a closed-loop LM358N 2× non-inverting amplifier (1.5 V → 3.0 V).",howToTestTr:["Başlat’a basın ve tuvalde V tuşuna basarak tüm düğüm voltajlarını canlı görün.","LM358N’in IN1+ pininde 1.50 V, OUT1 pininde tam ~3.00 V (Av = 1 + Rf/R1 = 2) okunduğunu doğrulayın.","Osiloskop sekmesinde ac1:+ ve br1:+ pinlerine sağ tıklayıp bağlayarak sinüs dalgası ile doğrultulmuş gerilimi karşılaştırın."],howToTestEn:["Press Run and hit V on the canvas to view solved MNA voltages on every node.","Verify LM358N IN1+ = 1.50 V and OUT1 ≈ 3.00 V (gain Av = 1 + Rf/R1 = 2.0).","Right-click ac1:+ and br1:+ to compare the AC sine input against the rectified DC rail on the Oscilloscope."],expectedTr:"oa1:IN1+ = 1.50V → oa1:OUT1 ≈ 3.00V | br1:+ ≈ 3.5V DC (2×Vf ≈ 1.4V diyot düşümü)",expectedEn:"oa1:IN1+ = 1.50V → oa1:OUT1 ≈ 3.00V | br1:+ ≈ 3.5V DC (after 2×Vf ≈ 1.4V bridge drop)"}},{id:"digital-logic-counter-lab",titleTr:"MCU’suz Dijital Lojik & CD4017 Sayıcı",titleEn:"MCU-Free Digital Logic & CD4017 Counter",categoryTr:"Dijital Lojik",categoryEn:"Digital Logic",difficulty:"beginner",descriptionTr:"Saat üreteci, 74HC74 D Flip-Flop (frekans bölücü), CD4017 onluk sayıcı ve canlı Lojik Problar ile saf dijital elektronik deneyi.",descriptionEn:"Pure hardware digital logic lab: Clock Generator, 74HC74 D Flip-Flop toggle divider, CD4017 decade counter, and live Logic Probes.",mcuType:"none",language:"cpp",parts:[{id:"vcc",type:"usb-5v-rail",x:40,y:40,rotation:0,attrs:{}},{id:"clk",type:"clock-gen",x:190,y:40,rotation:0,attrs:{freqHz:2,voltage:5}},{id:"dff",type:"ic-74hc74",x:350,y:40,rotation:0,attrs:{}},{id:"ctr",type:"ic-cd4017",x:580,y:40,rotation:0,attrs:{}},{id:"p_clk",type:"logic-probe",x:190,y:180,rotation:0,attrs:{}},{id:"p_div2",type:"logic-probe",x:350,y:180,rotation:0,attrs:{}},{id:"p_q0",type:"logic-probe",x:540,y:180,rotation:0,attrs:{}},{id:"p_q1",type:"logic-probe",x:680,y:180,rotation:0,attrs:{}}],wires:[e("p1","vcc","5V","dff","VCC","#ef4444"),e("p2","vcc","GND","dff","GND","#64748b"),e("p3","vcc","5V","ctr","VCC","#ef4444"),e("p4","vcc","GND","ctr","GND","#64748b"),e("p5","vcc","GND","clk","GND","#64748b"),e("d1","vcc","5V","dff","1CLR","#ef4444"),e("d2","vcc","5V","dff","1PRE","#ef4444"),e("d3","dff","1Qn","dff","1D","#a855f7"),e("d4","clk","OUT","dff","1CLK","#38bdf8"),e("d5","vcc","5V","dff","2CLR","#ef4444"),e("d6","vcc","5V","dff","2PRE","#ef4444"),e("d7","vcc","GND","dff","2D","#64748b"),e("d8","vcc","GND","dff","2CLK","#64748b"),e("c1","dff","1Q","ctr","CLK","#22c55e"),e("c2","vcc","GND","ctr","EN","#64748b"),e("c3","vcc","GND","ctr","RST","#64748b"),e("pr1","clk","OUT","p_clk","IN","#38bdf8"),e("pr2","vcc","GND","p_clk","GND","#64748b"),e("pr3","dff","1Q","p_div2","IN","#22c55e"),e("pr4","vcc","GND","p_div2","GND","#64748b"),e("pr5","ctr","Q0","p_q0","IN","#eab308"),e("pr6","vcc","GND","p_q0","GND","#64748b"),e("pr7","ctr","Q1","p_q1","IN","#f97316"),e("pr8","vcc","GND","p_q1","GND","#64748b")],files:[{name:"README.txt",language:"cpp",content:`// Pure Digital Logic Lab (No MCU, No Code!)
// Clock (2 Hz) -> 74HC74 D Flip-Flop (1Qn -> 1D = Divide-by-2 = 1 Hz)
// -> CD4017 Decade Counter (Q0..Q9 sequential outputs)
// Watch the live Logic Probes toggle HIGH/LOW on the canvas!
`}],highlights:["Clock Gen","74HC74 D-FF","CD4017 Counter","Logic Probes"],guide:{summaryTr:"Hiç mikrodenetleyici veya yazılım kullanmadan saf dijital lojik entegrelerle frekans bölücü ve onluk sayıcı kurar: 2 Hz saat sinyali 74HC74 D Flip-Flop ile 1 Hz’e bölünür ve CD4017 çıkışlarını sırayla yakar.",summaryEn:"Pure hardware digital logic with zero code: a 2 Hz clock drives a 74HC74 D flip-flop configured as a divide-by-2 toggle (1 Hz), stepping a CD4017 decade counter watched via live Logic Probes.",howToTestTr:["Başlat’a basın: Lojik Probların (p_clk, p_div2, p_q0, p_q1) canlı HIGH/LOW yandığını izleyin.","p_div2 probunun p_clk’nin tam yarısı frekansta (f/2) değiştiğini Lojik Analizör sekmesinde doğrulayın.","Clock Gen bileşenine tıklayıp frekansı 2 Hz → 10 Hz artırarak sayıcının hızlandığını gözlemleyin."],howToTestEn:["Press Run and watch the four Logic Probes toggle live between HIGH (green) and LOW (blue).","Verify in the Logic Analyzer that 74HC74 1Q toggles at exactly half the clock frequency (f/2).","Click Clock Gen and increase frequency from 2 Hz to 10 Hz to speed up the CD4017 sequence."],expectedTr:"p_clk = 2 Hz kare dalga → p_div2 = 1 Hz (74HC74 f/2) → CD4017 Q0, Q1, ..., Q9 sırayla HIGH",expectedEn:"p_clk = 2 Hz square wave → p_div2 = 1 Hz (74HC74 f/2) → CD4017 Q0..Q9 stepping sequentially"}}],d=s.map(i=>{const r=l[i.id];return!r||!i.guide?i:{...i,guide:{...i.guide,...r}}});export{d as P};
