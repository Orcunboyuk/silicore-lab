# SILICORE LAB — Agent Handoff Document

> **Updated:** 2026-12-12 · **HEAD (`master`):** Wave 42 · **Live (`gh-pages`):** Wave 42  
> **Live URL:** https://lab.kizagan.tr/  
> **Repository:** https://github.com/Orcunboyuk/silicore-lab.git  
> **Workspace:** `c:\Users\Hasbi\Documents\labsite` (Windows, PowerShell 5.1)

---

## 1. Project Overview

**SILICORE LAB** is a 100% browser-native, zero-CDN, bilingual (TR/EN) embedded systems, nonlinear MNA circuit physics, and protocol simulator.

- **143 catalog components** (all 143 have custom vector SVG artwork + offline datasheet entries, 0 stub/dead parts).
- **16 MCU boards** with authentic physical aspect ratios, real manufacturer/Chiptron pinouts, hardware I2C/SPI/UART routing, and custom PCB vector artwork:
  - Arduino Uno R3 (`600×430`), Arduino Nano V3 (`560×220`), Arduino Mega 2560 R3 (`820×400`, dual-row `2×18` right header), Arduino Pro Mini 3.3V (`440×230`), Arduino Leonardo (`600×430`, Micro-USB + ATmega32U4), ATtiny85 DIP-8 (`180×220`), ESP32-DevKitC V4 38-pin (`310×620`), ESP32-S3-DevKitC-1 44-pin (`320×690`, dual USB-C + RGB48), ESP32-C3 SuperMini 16-pin (`240×300`, top USB-C + bottom red ceramic antenna), ESP8266 NodeMCU v3 LoLin 30-pin (`300×500`), Raspberry Pi Pico (`270×640`), Raspberry Pi Pico W (`270×640`, CYW43439 + triangular PCB antenna), STM32F103C8T6 Blue Pill (`270×640`), STM32F411CEU6 Black Pill (`260×640`), Teensy 4.1 (`760×230`, PJRC 2×24 + microSD), AT89C51 DIP-40 (`200×340`).
- **22 built-in project templates** (all with TR/EN engineering theory, code walkthrough, pin role badges & hands-on lab challenges) + **True Empty Workbench** (`0 parts · 0 wires · 0 files`).
- **Runtime engines:** `ArduinoCppEngine` (C++ AST VM with Arduino/ESP32/Wire/SPI/Servo/SoftwareSerial/AVR direct `DDRB`/`PORTB`/`PINB`/Preferences/EEPROM/BluetoothSerial/WiFi/ESP-NOW/MQTT/LoRa/CAN/RS485/NeoPixel/SSD1306/BME280/DHT/etc.), `MicroPythonEngine`, `AvrRuntime` (`avr8js`), `Rp2040Runtime` (`rp2040js`).
- **Circuit physics:** Nonlinear Newton-Raphson MNA solver (`CircuitSolver.ts`), true time-domain square-wave PWM, closed-loop LM358N Op-Amp VCCS, Backward-Euler companion inductor, AC Function Generator (sine/square/triangle/sawtooth), 4-diode bridge rectifier, CC/CV bench PSU foldback, LDO/Buck upstream current conservation, thermal stress & burnout, Coulomb-counting battery SoC + solar I-V, 9 ERC checks (`ERC001`–`ERC009`), polyphonic Web Audio (`PiezoSynth.ts`), full MCU-free digital logic lab (`74HC00/02/04/08/32/74/86/138/165/595`, `CD4017`, `Clock Gen`, `Logic Probe`).
- **Membership, Onboarding & KVKK Compliance:** Hybrid PHP/MySQL JWT + local browser auth (`AuthModal.tsx`, `authPolicy.ts`; guests capped at 10 parts / 1 MCU / no export; free members unlimited), interactive User Guide (`UserGuideModal.tsx`), and 6698 KVKK / Zero-Tracker Cookie legal modal (`LegalKvkkModal.tsx`).
- **Workbench UX:** Marquee box multi-selection, group move/rotate/delete/duplicate, per-MCU independent `PWR` (ON/OFF with cold POR) and `RUN`/`HALT` controls, auto-pruning deleted MCU sketches + closable file tabs, Split dual-canvas view (`Tek / Dikey / Yatay`), unlimited floating pop-out Serial Monitors & detachable instrument windows (`Serial`, `Plotter`, `Logic`, `Oscilloscope/FFT`, `CPU/RAM`, `I2C/Bus`, `Power/ERC`).

---

## 2. Architecture & File Map

```text
src/
├── App.tsx                             # Main workspace state, worker bridge, split view, floating pop-ups, batch actions
├── i18n.ts                             # TR / EN UI strings
├── styles/
│   ├── tokens.css                      # Dark/Light theme design tokens
│   └── workbench.css                   # Responsive workbench grid & toolbar styles
├── catalog/
│   ├── index.ts                        # COMPONENT_CATALOG (134 parts), CATALOG_MAP, searchCatalog
│   ├── mcus.ts                         # All 16 MCU boards (authentic pinouts, specs, aliases)
│   ├── sensors.ts                      # Sensors, power supplies, batteries, passives, logic ICs, comms
│   ├── displaysAndActuators.ts         # OLED, LCD, 7-seg, LEDs, NeoPixel, servo, stepper, relay, motor, audio
│   ├── pinAlias.ts                     # Catalog pin alias resolver
│   └── datasheets.ts                   # Offline 134-part datasheet library + zero-CDN HTML export
├── templates/
│   └── projects.ts                     # 19 project templates + guides + interactive serial commands
├── components/
│   ├── canvas/
│   │   ├── WorkbenchCanvas.tsx         # SVG canvas, marquee select, obstacle wire router, pin bus tags, split HUD
│   │   ├── HardwareSvgAssets.tsx       # React.memo custom hardware SVGs for MCUs & core parts
│   │   └── ExtendedSensorSvgAssets.tsx # Custom SVGs for sensors/displays/actuators/ICs
│   ├── editor/
│   │   ├── CodeEditorPanel.tsx         # React.memo CodeMirror 6 editor, closable tabs, empty state
│   │   ├── DiagramJsonPanel.tsx        # Wokwi-compatible diagram.json live editor
│   │   └── ProjectGuidePanel.tsx       # Interactive project guide + one-click serial commands
│   ├── instruments/
│   │   ├── FloatingInstrumentWindow.tsx# Draggable, resizable, minimizable pop-out window wrapper
│   │   ├── SerialMonitorPanel.tsx      # Multi-MCU Serial Monitor + Serial Plotter (`initialMcuId` support)
│   │   ├── LogicAnalyzerPanel.tsx      # 8-ch Logic Analyzer + dual cursors + VCD export
│   │   ├── OscilloscopePanel.tsx       # 4-ch Oscilloscope + trigger + FFT spectrum
│   │   ├── SiliconInspectorPanel.tsx   # Per-MCU PWR/RUN controls, registers, live GPIO table
│   │   ├── BusSnifferPanel.tsx         # I2C scanner + UART/SPI/LoRa/CAN/RS485/WiFi/BT/BLE/ESP-NOW stream
│   │   ├── PowerAndErcPanel.tsx        # Power rails, multi-MCU USB budget, ERC filter, BOM CSV export
│   │   ├── MultimeterOverlay.tsx       # Floating DMM (V / Ω / continuity beep)
│   │   └── ClassroomGraderModal.tsx    # Automated grading scenarios
│   └── layout/
│       ├── TopBar.tsx                  # Header controls, File menu (+ Yeni Boş Tezgah), sim transport
│       ├── ComponentPalette.tsx        # React.memo 134-part searchable/categorized palette
│       ├── InspectorSidebar.tsx        # Selected part/wire properties + live MNA pin voltages
│       ├── TemplateGalleryModal.tsx    # Template picker + "+ Boş Tezgah (0 Parça)"
│       ├── CommandPaletteModal.tsx     # Ctrl+K command palette
│       ├── DatasheetViewerModal.tsx    # Offline datasheet viewer
│       └── KeyboardShortcutsModal.tsx  # `?` shortcuts help
├── sim/
│   ├── SimulationEngine.ts             # Orchestrates MCUs, MNA solver, logic/timers, peripherals, ERC, telemetry
│   ├── worker/
│   │   ├── simWorker.ts                # 30 FPS (33ms) Web Worker simulation loop
│   │   ├── SimWorkerClient.ts          # Main-thread worker client
│   │   └── workerProtocol.ts           # Snapshot serialization/deserialization
│   ├── circuit/
│   │   ├── NetlistBuilder.ts           # Union-Find topology + breadboard internal busbars
│   │   ├── CircuitSolver.ts            # Nonlinear MNA solver, diodes/LEDs/BJTs/MOSFETs/RC/battery SoC/thermal
│   │   ├── ErcChecker.ts               # ERC001–ERC009 rules
│   │   └── LogicAndTimerPhysics.ts     # 555 timer, 74HC595, 74HCxx/CD40xx logic ICs, op-amp
│   ├── cpu/
│   │   ├── McuRuntimeManager.ts        # IMcuRuntime & McuBusHooks contracts
│   │   ├── ArduinoCppEngine.ts         # C++ interpreter (Serial/Serial1/2, Wire, SPI, BluetoothSerial Master/Slave, etc.)
│   │   ├── MicroPythonEngine.ts        # MicroPython VM (machine.Pin/I2C/SPI/PWM/ADC, dht, neopixel, ssd1306)
│   │   ├── AvrRuntime.ts               # avr8js ATmega328P / ATmega2560 / ATtiny85 runtime
│   │   └── Rp2040Runtime.ts            # rp2040js RP2040 runtime (preserves flash across reset)
│   ├── bus/
│   │   ├── ProtocolRecorder.ts         # PIN_CANDIDATES, isPowered(), netlist index, bus event recorder
│   │   ├── I2CBusRouter.ts             # Strict net-matched I2C router + OLED/LCD/BME280/MPU6050/DS1307/INA219/etc.
│   │   ├── SpiBusRouter.ts             # SPI router + MicroSD/RFID/MAX7219/TFT/LoRa/MCP2515
│   │   ├── UartBusRouter.ts            # Multi-UART pin resolver + GPS/HC-05/HM-10/SIM800L + HC-05 BT bridge
│   │   └── VirtualCommsFabric.ts       # LoRa, CAN, RS-485, ESP-NOW, Wi-Fi/HTTP, MQTT, Bluetooth SPP/BLE bridge
│   ├── peripherals/
│   │   ├── index.ts                    # PeripheralCoordinator (connects UART ↔ VirtualCommsFabric BT bridge)
│   │   ├── SensorDevices.ts            # Datasheet-calibrated DHT/DS18B20/HC-SR04/LDR/NTC/MQ/ACS712/etc.
│   │   ├── ActuatorDevices.ts          # Servo, stepper, DC motor, relay, buzzer
│   │   └── DisplayDevices.ts           # NeoPixel strip, 7-segment display
│   ├── audio/PiezoSynth.ts             # Polyphonic Web Audio piezo/speaker/relay click synth
│   └── grader/AutoGrader.ts            # Classroom auto-grading engine
└── utils/
    ├── diagramConverter.ts             # Wokwi diagram.json import/export
    ├── mcuFileCleanup.ts               # `pruneFilesForDeletedMcus()` helper
    ├── signalMath.ts                   # FFT & cursor math
    └── backendApi.ts                   # Optional backend API client

tests/                                  # 30 Vitest files (183 tests) + 2 Python Playwright E2E/responsive scripts
backend/                                # Optional PHP/SQL reference schema (not required for static GH Pages deploy)
```

---

## 3. Verification & Build Commands (Windows PowerShell 5.1)

> **Shell note:** Windows PowerShell 5.1 does **not** support `&&` or `||`. Use `;` with `if ($LASTEXITCODE -eq 0) { ... }`.

```powershell
# 1. Type-check
npx tsc --noEmit

# 2. Full unit & integration test suite (30 files, 183 tests)
npx vitest run --maxWorkers=2

# 3. Production build (outputs to dist/)
npm run build

# 4. Playwright E2E & responsive audits (requires local Python + Playwright)
python tests/e2e_browser.py
python tests/audit_responsive_and_physics.py
```

---

## 4. Deployment Workflow (GitHub Pages -> `https://lab.kizagan.tr/`)

> **TLS note on this Windows host:** Standard `git push` may hit Schannel TLS issues; always pass `-c http.sslBackend=openssl`.

```powershell
# 1. Commit & push source to master
git add <files>
git commit -m "Wave XX: description"
git -c http.sslBackend=openssl push origin master

# 2. Build production dist/
npm run build

# 3. Deploy dist/ to gh-pages via temporary worktree (preserves CNAME, .nojekyll, 404.html)
$wt = Join-Path $env:TEMP "silicore-gh-pages-deploy"
if (Test-Path $wt) { Remove-Item -Recurse -Force $wt }
git worktree prune
git worktree add $wt gh-pages
if ($LASTEXITCODE -eq 0) {
  Get-ChildItem -Force $wt | Where-Object { $_.Name -ne ".git" } | Remove-Item -Recurse -Force
  Copy-Item -Recurse -Force dist\* $wt
  Copy-Item -Force (Join-Path $wt "index.html") (Join-Path $wt "404.html")
  Set-Content -NoNewline -Path (Join-Path $wt ".nojekyll") -Value ""
  Set-Content -NoNewline -Path (Join-Path $wt "CNAME") -Value "lab.kizagan.tr"
  git -C $wt add -A
  git -C $wt commit -m "Deploy Wave XX ($(git rev-parse --short HEAD))"
  if ($LASTEXITCODE -eq 0) {
    git -C $wt -c http.sslBackend=openssl push origin gh-pages
  }
  git worktree remove --force $wt
}
```
Allow ~25–30 seconds for GitHub Pages + Cloudflare CDN propagation before live visual verification.

---

## 5. Recent History & Critical Invariants (Do Not Regress!)

| Wave | Commit | Key Changes & Invariants |
|---|---|---|
| **Wave 27–28** | `4a33d72` | 18 sensor datasheet fixes + offline 134-part Datasheet Library (zero CDN). |
| **Wave 29** | `6b0c8da` | ATtiny85 `PORTB` (`0x36..0x38`) vs ATmega328P `TIFR1/2` collision fix; `Rp2040Runtime` flash preservation across `reset()`; joystick `(0,0)` centering; 22 regression tests. |
| **Wave 30** | `99a6705` | Per-MCU `powered` (cold POR) & `mcuRunning` controls; multi-MCU code/sensor isolation; isolated MCU virtual `GND` anchor (`1e-4 S`); per-MCU 500 mA USB budget; bus pin tags (`SDA/SCL/TX/RX/SPI`). |
| **Wave 31** | `e809f83` | MCU `Aa` badge placed below board (`b.maxY + 6`) so `[id \| PWR \| RUN]` is never occluded; auto-rebind stale scope/logic probes; filtered Arduino builtin constants from `getTelemetry().registers`; fixed potentiometer series current double-counting; live MNA voltages in Inspector. |
| **Wave 32** | `9d132d9` | Authentic PJRC Teensy 4.1 (`760×230`, 2×24 pins, `A0..A17` aliased to `D14..D27`/`D38..D41`); 2-line stacked horizontal bus tags; `lora-sx1276` & `ir-remote` SVGs (**134/134 SVG coverage**); `PowerAndErcPanel` multi-MCU USB budget sync. |
| **Wave 33** | `526e87e` | All **16/16 MCU boards** rebuilt to authentic physical proportions, pinouts, and PCB SVGs. `WorkbenchCanvas` pin silkscreen limit raised to `<= 100` (for Mega 2560's 83+ pins). |
| **Wave 34** | `24377cb` | Marquee box drag multi-selection on empty canvas left-drag; right-drag / middle-drag / `Space`+left-drag pan; `Shift`/`Ctrl` click toggle; `Ctrl+A`; lockstep group move, rotate, delete, duplicate. |
| **Wave 35** | `3f94baa` | Canvas lag eliminated: removed idle `setMouseWorld` re-renders; split `pinWorldMap`/`obstacleBoxes`/`wireGeometries` memo from 30Hz `snapshot` ticks; `React.memo` on `HardwareBodySvg` (custom comparator), `ComponentPalette`, `CodeEditorPanel`; rAF snapshot coalescing; 160ms debounced worker sync on drag; worker set to 30 FPS (33ms). |
| **Wave 36** | `f890cd5` | `pruneFilesForDeletedMcus()` auto-removes deleted MCU sketches; manual `×` file tab close + empty editor state; True Empty Workbench (`0 parts / 0 wires / 0 files`, persists across reload); Split dual-canvas view (`Tezgah A \| Tezgah B`); unlimited floating pop-out Serial Monitors (`+Seri`) & detachable instrument pop-ups (`⧉`). |
| **Wave 37** | `7a2c1aa` | Teensy 4.1 UART pin resolution fixed (`defaultUart` prioritized so `D18` SDA never shadows `D1` TX1); `Serial1`/`Serial2` isolated from USB `Serial` monitor when `Serial1.begin()` is called; full ESP32 `BluetoothSerial` Master API (`begin(name, isMaster)`, `setPin`, `connect`, `connected`, `disconnect`) + bidirectional `hc05-bluetooth` ↔ `BluetoothSerial` wireless bridge. |
| **Wave 38–42** | `5abbd1f` | Strict VCC−GND `isPowered()` + dynamic I2C/SPI power checks; `ERC003` 5.5V/3.6V limits, `ERC005` multi-MCU common GND, `ERC009` >=2-pin PSU check; 16-MCU hardware I2C/SPI/pinout fixes (Mega 54..69, ESP32-S3 A0..A7, ESP8266 3.3V ADC & D1/D2 I2C, ATtiny85 I2C, MicroPython no-clobber); 4 stub parts brought alive (`ir-remote`/`ir-receiver`, `nrf24l01` SPI radio, `epaper-29`); real time-domain square-wave PWM, closed-loop LM358N Op-Amp VCCS, Backward-Euler inductor, CC/CV bench PSU, LDO/Buck current conservation, live MNA `ina219`/`ads1115`/`acs712`/`mcp4725`, `keypad-4x4` matrix shorts, `relay-4ch` 12 contacts, `seven-seg-4` visuals; 9 new parts (`ic-74hc02/74/138`, `ic-cd4017`, `diode-1n4007`, `bridge-rectifier`, `clock-gen`, `logic-probe`, `ac-source` -> **143/143 SVG + Datasheet**); real MCU-to-MCU UART + `SoftwareSerial` + AVR `DDRB`/`PORTB`/`PINB` + `Preferences`; 3 new templates (**22 total**, all enriched with engineering theory/walkthroughs/challenges); `UserGuideModal`, hybrid `AuthModal` (Guest 10p/1 MCU/no-export vs Member unlimited), and 6698 `LegalKvkkModal`. **34 Vitest files (206 tests), E2E & 5-viewport responsive 100% passing.** |

### Test Guardrails to Keep Passing
- `tests/wave23_layout_wiring_realism.test.ts`: enforces minimum component spacing (`gapX >= 50 || gapY >= 40`) across templates, valid wire pin IDs, and specific manufacturer silkscreen strings.
- `tests/wave26_exhaustive_matrix_and_subsystems.test.ts`: compiles & runs GPIO + Serial TX/RX on all 16 MCUs, validates bounds/stability of all 143 parts, and runs all 22 templates + every guide `serialCommand`.
- `tests/wave30_multi_mcu_controls_and_pinout.test.ts` & `tests/wave38..41*.test.ts`: cover multi-MCU isolation, UART+`SoftwareSerial`, AVR port registers, Op-Amp/Inductor/AC/Bridge/Logic ICs, guest/member auth policy, and all 16 MCU pinouts.
- `tests/e2e_browser.py` & `tests/audit_responsive_and_physics.py`: verify 0 console errors, 0 external CDNs, 44px topbar, and 0 horizontal overflow across 5 viewports (`375×812` to `1440×900`).

---

## 6. Remaining Gaps, Hosting Checklist & Future Roadmap (Noted Before Shutdown)

All automated tests (`tsc`, 206/206 Vitest, `vite build`, Playwright E2E, 5-viewport audit) and live deployment (`https://lab.kizagan.tr/` -> HTTP 200) are **100% passing with 0 known bugs**. The items below are **optional next-phase upgrades** and **deployment notes for when Türkticaret hosting goes live**:

1. **When Moving from GitHub Pages to Türkticaret PHP 8 + MySQL Hosting:**
   - Upload `dist/*` to `public_html/` and `backend/api/{auth,projects}.php` + `backend/schema.sql` to `public_html/api/`.
   - Import `backend/schema.sql` into MySQL, set strong `JWT_SECRET` + DB credentials in `backend/api/config.php` (never commit secrets), and enable HTTPS + SPA `.htaccess` rewrite (excluding `/api/*`).
   - Update `LegalKvkkModal.tsx` with the real Data Controller legal entity / contact email (`kvkk@kizagan.tr` or final domain).
   - Once `/api/auth.php` responds with JSON, `backendApi.ts` automatically switches from local browser fallback to live MySQL JWT accounts + cloud project sync (no frontend rebuild needed).
2. **Physics & Compiler Depth (Future Upgrade / Optional VDS):**
   - **USB-less MCUs (`attiny85`, `mcs51-at89c51`, `arduino-promini`)**: currently power on via default board power rather than requiring external `VCC`/`RAW` + `GND` supply; battery discharge does not yet trigger brown-out reset.
   - **USB 500 mA Polyfuse / Pin Overcurrent Droop**: currently flagged via `ERC008`/`ERC009` rather than dynamically sagging the USB rail or latching an MCU pin fault (LEDs/resistors already burn out thermally).
   - **Native Toolchain Compilation (Optional Linux VDS):** `ArduinoCppEngine` covers standard Arduino/ESP32/Pico/AVR-register GitHub sketches, while raw C++ template metaprogramming, inline assembly, or full FreeRTOS/BLE GATT stacks require a backend `arduino-cli`/`avr-gcc`/`arm-none-eabi-gcc`/`esp-idf` build service (4 vCPU / 8 GB RAM VDS).
3. **Growth & Classroom Features (Next Milestones):**
   - Shareable read-only project URLs (`/p/<slug>`) + community gallery + fork button.
   - Classroom/University assignment links with automated rubric grading export (building on `AutoGrader.ts` + `ClassroomGraderModal.tsx`).
   - PCB/Schematic Netlist export (`.kicad_sch` / Spice `.cir`) and interactive Breadboard vs Schematic dual view.
4. **Minor Visual Polish (Non-blocking):**
   - Arduino Mega 2560 bottom-right `GND4` label sits slightly close to the right border pad.
   - ATtiny85 right-side bus tags (`SCL/SCK`, `MISO`, `SDA/MOSI`) sit close to the metallic leg pads.
   - Marquee drag starting directly on top of a wire stroke selects the wire rather than starting a box drag.
