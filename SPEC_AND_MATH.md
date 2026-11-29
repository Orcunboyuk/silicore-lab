# SILICORE LAB — Teknik Mimari, Fizik Hesaplamaları ve Üretim Spesifikasyonu

## 1. 5 Zorunlu Çekirdek Mimari Kuralı
1. **Dedicated Web Worker İzolasyonu (`src/sim/worker/`):**
   - Tüm işlemci döngüleri (`avr8js`, `rp2040js`, `ArduinoCppEngine`, `MicroPythonEngine`), doğrusal olmayan MNA devre çözücü ve lojik analizör / osiloskop örneklemesi Dedicated Web Worker içinde yürütülür.
   - Main Thread'e 30–60 FPS aralığında serileştirilebilir sıkıştırılmış durum farkları / snapshot aktarılır (`WorkerSnapshotPayload`).
2. **Çoklu İşlemci (`Map<string, MCUInstance>`) ve Ortak Zaman Çizelgesi:**
   - Sahnedeki tüm MCU kartları (örn. 1 ESP32 + 2 Arduino Nano) ortak sanal zaman adımı (`dtNs`) üzerinde senkronize çalıştırılır.
   - Kartlar arası UART, I2C, SPI ve kablosuz paket iletimleri deterministik zaman damgalarıyla (`simTimeNs`) işlenir.
3. **Doğrusal Olmayan ve Zamana Bağlı MNA Devre Çözücü (`src/sim/circuit/`):**
   - Lineer Gauss-Jordan (`G·V = I`) çözücü içine LED, Diyot, Zener, **NPN/PNP BJT (Ebers-Moll / eşik modeli)** ve **N/P-Kanal MOSFET (kesim/triyot/doyum eşdeğer iletkenlik + akım kaynağı)** için yakınsama kontrollü **sönümlemeli Newton-Raphson iterasyon döngüsü** uygulanır.
   - Kapasitör ve RC/555 zamanlayıcı devrelerinde sayısal kararlılık için **Trapezoidal (Yamuk) integrasyon** (`G_eq = 2C/dt`, `I_eq = G_eq·V_prev + I_prev`) uygulanır.
   - ERC (`ErcChecker`) kısa devre, dirençsiz LED, 5V–3.3V seviye uyumsuzluğu, yüzen pin, ortak GND eksikliği ve ters kutup hatalarını anlık raporlar.
4. **VirtualBus & VirtualEther + Kritik Haberleşme Modülleri:**
   - **LoRa (`SX1276 / RFM95`):** 433 / 868 / 915 MHz frekans, Spreading Factor (`SF7–SF12`) ve bant genişliği eşleşmesine göre gerçek multi-board paket aktarımı, RSSI & SNR hesabı.
   - **CAN-Bus (`MCP2515 + TJA1050`):** Standart 11-bit ve genişletilmiş 29-bit ID filtreleme, baud kontrolü, öncelik tahkimi ve çok düğümlü çerçeve iletimi.
   - **RS-485 (`MAX485`):** Diferansiyel A/B hattı, `DE/RE` yön pinleri, yarım-çift yönlü Modbus RTU uyumlu haberleşme.
   - **Sanal Wi-Fi, ESP-NOW ve Sahne İçi HTTP/MQTT Broker:** CORS'suz doğrudan P2P ESP-NOW ve yerel sahne içi HTTP/MQTT mesajlaşması.
5. **Üretim Bağımsızlığı (MEB / FATİH + Statik Build + PHP 8.x / MySQL + Auto-Grader):**
   - Tüm UI, yazı tipleri, SVG ikonları ve WASM/JS çekirdekleri harici CDN kullanmadan kendi alan adından (`dist/`) sunulur (`pio.exe` zorunlu değildir).
   - Tarayıcı içi C++ AST VM: `struct`, `class`, işaretçiler (`*`, `&`), `volatile`, `attachInterrupt(RISING/FALLING/CHANGE)`, `ledcWrite`, `xTaskCreate/vTaskDelay/xQueueSend` destekler.
   - `src/sim/grader/AutoGrader.ts` headless simülasyon senaryolarını çalıştırıp PHP 8.x + MySQL API (`backend/`) ile ödev puanlaması, proje paylaşımı, sınıf yönetimi ve sponsorlu teknik doküman kartlarını besler.

## 2. Modül Sahiplik Haritası
- `src/types/*`: Kilitli paylaşılan TypeScript arayüzleri
- `src/sim/circuit/*`: NetlistBuilder, Non-Linear Trapezoidal MNA CircuitSolver, ErcChecker, LogicAndTimerPhysics
- `src/sim/cpu/*`: AvrRuntime (`avr8js`), Rp2040Runtime (`rp2040js`), ArduinoCppEngine (AST/VM), MicroPythonEngine, McuRuntimeManager
- `src/sim/bus/*` & `src/sim/peripherals/*`: I2CBusRouter, SpiBusRouter, UartBusRouter, VirtualCommsFabric (LoRa/CAN/RS485/ESP-NOW/MQTT), ProtocolRecorder, Display/Sensor/Actuator cihazları
- `src/sim/worker/*`: Dedicated Web Worker çekirdek koşturucusu (`simWorker.ts`) ve Main Thread istemci köprüsü (`SimWorkerClient.ts`)
- `src/sim/grader/*`: Headless Auto-Grader test senaryo çalıştırıcısı
- `src/catalog/*` & `src/templates/*`: 105+ donanım bileşeni + multi-MCU/LoRa/CAN/RS-485/ESP-NOW şablonları
- `src/components/canvas/*`, `src/components/editor/*`, `src/components/instruments/*`: Etkileşimli 60 FPS devre tahtası, kod IDE, 8 sanal laboratuvar aleti, Classroom/Auto-Grader modalı
- `backend/`: PHP 8.x REST API + MySQL DDL (`schema.sql`) + Web Eko Kurumsal SMTP yapılandırması
