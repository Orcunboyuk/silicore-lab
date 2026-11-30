# KNOWN_GAPS.md — SILICORE LAB Architecture & Honest Engineering Gaps

## 1. Verified Implementation Summary (Waves 1 + 2)
- **Dedicated Web Worker Isolation (`src/sim/worker/`):** MCU stepping, nonlinear MNA circuit solving, peripheral simulation, and logic/oscilloscope capture run inside `SimWorker` (`dist/assets/simWorker-*.js`) with 30–60 FPS serialized snapshots (`SimStateSnapshot`) sent to the Main Thread.
- **Multi-MCU & Virtual Comms (`src/sim/bus/`, `src/catalog/`):** Synchronized `Map<string, McuRuntimeManager>` over common virtual `dtNs` with deterministic packet delivery across **LoRa (SX1276/RFM95)** (frequency/SF/BW matching, RSSI/SNR), **CAN-Bus (MCP2515)** (11/29-bit IDs & mask filters), **RS-485 (MAX485)** (DE/RE half-duplex, Modbus RTU CRC-16 frames), and in-scene **ESP-NOW / MQTT / HTTP**.
- **Nonlinear Time-Domain MNA Solver (`src/sim/circuit/`):** Gauss-Jordan linear solve (`G·V = I`) + damped Newton-Raphson loop for LEDs, Zener/rectifier diodes, NPN/PNP BJTs, and N/P-MOSFETs, Trapezoidal capacitor integration (validated with pure hardware 555 Astable Timer oscillation), component thermal tracking / burnout, breadboard 5-hole strip + ravine topology isolation, and `ERC001–ERC007` electrical rule checks.
- **Workbench UI & 8 Instruments (`src/components/`, `src/App.tsx`):**
  - SVG + HTML5 `<canvas>` 60 FPS pan/zoom workbench (`WorkbenchCanvas.tsx`, `HardwareSvgAssets.tsx`) with inward PCB silkscreen pin labels, 10 px grid snap, orthogonal jumper wire routing + waypoints, rotate/delete shortcuts, interactive pushbuttons/pots/encoders/4x4 keypad, and live SSD1306/HD44780/NeoPixel/Servo/Stepper/Buzzer visuals.
  - Multi-file **CodeMirror 6** C++/Python/ASM editor + bidirectional **Wokwi `diagram.json`** editor.
  - **8 Bench Instruments:** 8/16-ch Logic Analyzer + protocol decoders + IEEE 1364 `.vcd` export, 4-ch Oscilloscope + Radix-2 Cooley-Tukey **FFT**, Serial Monitor & Multi-Channel Plotter, Silicon Register/Memory Inspector, I2C 7-bit Scanner + VirtualBus Packet Sniffer, Power/Thermal & ERC Analyzer, Dual-Probe Digital Multimeter (with Piezo Web Audio continuity beep), and Headless **AutoGrader** runner.
- **Zero-CDN / MEB FATİH Readiness:** Production `dist/` bundles local assets only (verified 0 external `https://` CDN requests in headless Chromium).

## 2. Verified Checks (Current Commit State)
- `npx tsc --noEmit`: 0 errors.
- `npx vitest run`: 3 test files, **43 / 43 tests passed** (`tests/wave1.test.ts` 10, `tests/wave1_deep_audit.test.ts` 24, `tests/wave2.test.ts` 9 including 16-template zero-overlap audit, multi-MCU LoRa/CAN/RS-485/ESP-NOW exchange, avr8js ASM execution, FFT/VCD/AutoGrader verification).
- `npm run build` (`vite build`): exits `0`, emits `dist/index.html`, Dedicated Worker bundle `dist/assets/simWorker-*.js`, CSS, and main JS bundle.
- `impeccable detect --json src/components src/App.tsx src/styles index.html`: `[]` (0 findings).
- Headless Chromium E2E (`tests/e2e_browser.py` against served `dist/` at `1440x900` & `1024x768`): `E2E_OK`, `oled_lit_pixels=356`, 0 console errors, 0 page errors, 0 HTTP >= 400 errors, 0 external network requests.

## 3. Honest Technical Gaps & Future Roadmap
1. **Native Binary Firmware vs Browser AST Execution:** `avr8js` (AVR assembly/HEX) and `rp2040js` execute real instruction sets when binary/assembly artifacts are provided, whereas Arduino C++ sketches (`ESP32`, `STM32`, `Uno`, `Mega`) run via the browser-native `ArduinoCppEngine` recursive-descent AST + generator VM (and `MicroPythonEngine` VM). Full C++ standard template metaprogramming, inline assembly inside `.ino` sketches, and RTOS preemptive stack switching remain outside the JS AST subset unless a WASM clang/MicroPython compiler worker is added later.
2. **Backend PHP 8 / MySQL 8 Runtime Verification:** `backend/schema.sql`, `config/{db,smtp}.php`, and `api/{auth,projects,classrooms,assignments,sponsors}.php` are written, but `php` CLI and MySQL were not installed in this local Windows sandbox; schema migration, JWT signing, SMTP delivery, and CORS headers still need live staging verification on Web Eko LiteSpeed hosting.
3. **Wire Obstacle Avoidance & Analog Component Coverage:** Orthogonal wire routing uses deterministic multi-lane Manhattan segments and manual waypoints rather than full A* PCB trace obstacle avoidance around large board bodies. Additional exotic ICs (e.g., USB host controllers, DMA cameras, SPWM motor inverters) can extend `CircuitSolver` and `Peripherals` incrementally.
4. **Bundle Code-Splitting:** Main Vite client chunk (`index-*.js`, ~1.31 MB uncompressed / ~405 KB gzipped due to CodeMirror + `rp2040js` + catalog data) builds cleanly; `manualChunks` splitting CodeMirror and catalog chunks can optimize initial parse latency further.
