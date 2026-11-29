# SILICORE LAB — Teknik Mimari, Fizik Hesaplamaları ve Modül Kontratı

## 1. Amaç ve Vizyon
Tarayıcı içinde hiçbir harici sunucu gerektirmeden çalışan, çoklu işlemci mimarilerini (`AVR ATmega328P/2560/ATtiny85`, `RP2040 Cortex-M0+`, `ESP32/S3/C3`, `STM32F1/F4`, `Teensy 4.1`, `8051/PIC16F`) gerçek elektriksel devre fiziği, protokol veri yolları (`I2C`, `SPI`, `UART`, `1-Wire`, `PWM`, `WS2812B`, `IR NEC`, `Ultrasonik Akustik`, `HX711`), canlı laboratuvar ölçü aletleri (`8-Kanal Lojik Analizör + Protokol Çözücü`, `4-Kanal Osiloskop + FFT`, `Dijital Multimetre`, `Seri Monitör/Plotter`, `I2C Tarayıcı`, `Register/SRAM/Flash Müfettişi`, `ERC Hata Denetçisi`) ve 65+ bileşen kataloğuyla birleştiren profesyonel gömülü sistem geliştirme ortamı.

## 2. Matematiksel ve Fiziksel Hesaplama Modelleri

### 2.1. Elektriksel Ağ & Modifiye Düğüm Analizi (MNA DC Solver)
- **Topoloji Çözümleme (`NetlistBuilder`):**
  - Breadboard dahili iletken baraları: güç rayları (`+` / `-`, yatay gruplar) ve terminal kolonları (`a–e`, `f–j` dikey 5 delik; orta izolasyon kanalı `e` ile `f` arasında yalıtım).
  - Tüm kablolar + breadboard bağlantıları Union-Find (`Disjoint Set`) algoritmasıyla elektriksel düğümlere (`NetId`) indirgenir.
- **Lineer ve Doğrusal Olmayan Çözücü (`G * V = I`):**
  - Her iletken düğüm için Gauss-Jordan yok etme (`O(N³)`, küçük/orta devrelerde `< 0.3ms`) ile gerçek düğüm gerilimleri `V_node` (Volt) hesaplanır.
  - Kaynaklar (5V/3.3V regülatörler, ayarlı güç kaynağı `0..24V`, piller, MCU GPIO çıkışları `R_out ≈ 25Ω`) Thevenin eşdeğeri `(V_th, R_th)` olarak matrise işlenir.
  - **Diyot / LED Newton-Raphson iterasyonu:** İleri yön eşik gerilimi `V_f` (`Kırmızı 1.85V`, `Yeşil 2.15V`, `Sarı 2.05V`, `Mavi/Beyaz 3.10V`, `IR 1.25V`, `1N4148 0.70V`), dinamik seri direnç `R_d ≈ 12Ω`:
    `I_led = max(0, (V_a - V_k - V_f) / (R_series + R_d))`.
    - `I_led > 35mA` ise aşırı akım uyarısı + kavşak sıcaklığı `T_j = T_amb + P_diss * R_thJA` artar; `Strict Physics` açıkken `I_led > 55mA` termal yanma (`burnedOut = true`) ve duman partikülü tetikler.
  - **Gerilim Bölücü & Sensör Dirençleri:**
    - Potansiyometre: `R_top = α * R_total`, `R_bot = (1 - α) * R_total`.
    - NTC Termistör (Steinhart-Hart Beta denklemi): `R(T) = R0 * exp(B * (1/(T + 273.15) - 1/(T0 + 273.15)))` (`R0 = 10kΩ`, `B = 3950K`).
    - LDR Foto-direnç: `R(Lux) = R_10 * (10 / max(0.1, Lux))^γ` (`R_10 = 12kΩ`, `γ = 0.75`).
  - **RC / Zaman Alanı Entegrasyonu:**
    - Kapasitörler için geriye doğru Euler / yamuk integrasyonu: `V_c(t + Δt) = V_c(t) + (I_c / C) * Δt`.
    - 555 Zamanlayıcı (Astable/Monostable): Eşik `2/3 Vcc` ve tetik `1/3 Vcc` karşılaştırıcıları üzerinden doğrudan analog `V_c(t)` geriliminden gerçek kare dalga üretir (`f ≈ 1.44 / ((R1 + 2*R2) * C)`).
  - **Yüzen Pin (Floating Input) ve Pull-Up/Down:**
    - Bağlı olmayan `INPUT` pinleri `50Hz` şebeke paraziti + termal gürültüyle yüzen durum (`logicLevel = 'X'`) üretir; `INPUT_PULLUP` dahili `35kΩ` dirençle `V_IO`'ya çekilir.
  - **ERC (Electrical Rules Check):**
    - Kısa devre (`V+`–`GND` arası `< 1Ω`), dirençsiz LED, 3.3V pine 5V çıkışı, ortak `GND` eksikliği, çakışan iki `OUTPUT` pini otomatik saptanır.

### 2.2. Akustik, Termal, Kinematik ve Güç Hesapları
- **HC-SR04 Ultrasonik:** Ortam sıcaklığına bağlı ses hızı `v_sound = 331.3 + 0.606 * T_ambient (m/s)`. Eko darbe süresi `t_echo_us = (2 * distance_m / v_sound) * 1e6`.
- **Servo Kinematik:** PWM darbe genişliği `500..2500µs` -> hedef açı `0°..180°`; sonlu açısal hız (`60° / 120ms` SG90) ve dinamik akım (`idle 8mA + moving 180mA`).
- **Step Motor (A4988 / ULN2003):** Tam/yarım/mikro adım (1/1, 1/2, 1/4, 1/8, 1/16) açısı `Δθ = 1.8° / microstep` (NEMA-17) veya `5.625° / 64` (28BYJ-48).
- **Güç Bütçesi & Pil Ömrü:** Tüm aktif bileşen akımlarının toplamı `I_total (mA)`, güç `P_total = Σ(V * I)` (`mW`), tahmini pil çalışma süresi `t_h = Capacity_mAh / I_total_mA`.

### 2.3. İşlemci Yürütme Katmanları (3 Gerçek Katman)
1. **Gerçek AVR Çekirdeği (`avr8js`):** ATmega328P / ATmega2560 / ATtiny85 için gerçek döngü-bazlı ISA öykünümü; dahili **AVR Assembly -> Intel HEX Derleyici** ve doğrudan `.hex` yükleme desteği.
2. **Gerçek ARM Cortex-M0+ Çekirdeği (`rp2040js`):** Raspberry Pi Pico için gerçek RP2040 öykünücüsü + UF2/ELF & ARM runtime köprüsü.
3. **Arduino C/C++ ve MicroPython VM (`ArduinoCppVM` & `MicroPythonVM`):** Tüm 16+ kart için döngü-zamanlı yürütme; `Wire`, `SPI`, `Servo`, `LiquidCrystal_I2C`, `Adafruit_SSD1306`, `Adafruit_NeoPixel`, `DHT`, `OneWire`, `EEPROM`, `MFRC522`, `SD`, `TinyGPS++`, `MPU6050`, `HX711`, `TM1637`, `attachInterrupt`, `tone`, `millis/micros/delayMicroseconds`, `FreeRTOS xTaskCreate` tam destekli.

## 3. Dosya Modül Sınırları (OpenCode Ajan Dağılımı)
- `src/types/*`: Paylaşılan kilitli TypeScript tipleri (Değiştirilmez sözleşme)
- `src/sim/circuit/*`: Ağ çözücü, MNA matris, ERC, 555/kapı fiziği
- `src/sim/cpu/*`: `avr8js`, AVR Assembler, `rp2040js`, `ArduinoCppVM`, `MicroPythonVM`
- `src/sim/bus/*`: `I2CBus`, `SpiBus`, `UartBus`, `OneWireBus`, `ProtocolDecoder`
- `src/sim/peripherals/*`: Sensör, ekran (SSD1306, ST7789, HD44780, WS2812, 7-seg), motor, RFID, SD, GPS modelleri
- `src/sim/SimulationManager.ts` & `src/sim/audio/PiezoSynth.ts`: Ana saat döngüsü & Web Audio piezo ses
- `src/catalog/*`: 65+ bileşen tanımı, pinout, kontrol tanımları, SVG bileşen çizimleri
- `src/templates/*`: 12 hazır çalışır proje şablonu
- `src/components/canvas/*`: Etkileşimli devre tahtası, kablolama, canlı sensör widget'ları, DMM probu
- `src/components/editor/*`: CodeMirror 6 çoklu sekme editör + `diagram.json` senkronu
- `src/components/instruments/*`: Lojik Analizör, Osiloskop+FFT, Seri Monitör/Plotter, Silicon Inspector, I2C Sniffer, Güç/ERC paneli
