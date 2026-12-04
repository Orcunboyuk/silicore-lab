# Wave 26 — Wireless (Wi-Fi/HTTP/Bluetooth/BLE), Multi-Channel Audio, Battery/Solar Electrochemistry & Exhaustive Matrix Verification Plan

**Goal:** Elevate SILICORE LAB to full wireless IoT (Wi-Fi, HTTPClient, WebServer, Bluetooth Classic, BLE GATT, HC-05/HM-10, ESP-NOW broadcast/callbacks), realistic multi-timbre Web Audio synthesis (`tone(pin, freq, dur)`, speaker + piezo + relay click), real battery/solar electrochemistry (OCV curves, SoC coulomb-counting, internal resistance sag, TP4056 charging), 3 new flagship templates (16 → 19), 7 new components (127 → 134), and 100% exhaustive matrix testing across all 16 MCUs, 134 components, 19 templates, and every interactive Serial TX/RX command.

## Architecture & File Map
1. **Wireless & Protocol Stack (`VirtualCommsFabric.ts`, `ProtocolRecorder.ts`, `UartBusRouter.ts`, `peripherals/index.ts`, `ArduinoCppEngine.ts`, `BusSnifferPanel.tsx`):**
   - Fix `espNowSend` broadcast (`FF:FF:FF:FF:FF:FF`) + live `esp_now.register_recv_cb` delivery.
   - Add full `WiFi` (`begin`, `status`, `WL_CONNECTED`, `scanNetworks`, `SSID`, `RSSI`, `localIP`, `macAddress`, `mode`, `softAP`), `HTTPClient` (`begin`, `GET`, `POST`, `getString`, `end`), `WebServer` (`on`, `begin`, `handleClient`, `send`, `arg`) with virtual HTTP routes (`/api/status`, `/api/time`, `/api/weather`, `/api/echo`, plus cross-MCU local HTTP server dispatch!).
   - Add `BluetoothSerial` (`begin`, `available`, `read`, `readStringUntil`, `print`, `println`, `hasClient`, `end`) and `BLEDevice`/`BLEServer`/`BLEService`/`BLECharacteristic` (`init`, `createServer`, `createService`, `createCharacteristic`, `setValue`, `getValue`, `notify`, `startAdvertising`), bridged through `VirtualCommsFabric` (`btSend`, `btAvailable`, `btRead`, `bleNotify`) with packet logging in `BusSnifferPanel`.
   - Upgrade `Hc05Model` & add `Hm10BleModel` in `UartBusRouter.ts` for full AT commands + paired data bridge.
2. **Real Audio & Acoustic Synthesis (`PiezoSynth.ts`, `ArduinoCppEngine.ts`, `SimulationEngine.ts`, `ActuatorDevices.ts`, `App.tsx`, `TopBar.tsx`):**
   - Fix `tone(pin, freq, durationMs)` auto-stop timer inside `ArduinoCppEngine.ts`.
   - Upgrade `PiezoSynth.ts` to polyphonic multi-channel Web Audio (`piezo` resonant square + bandpass, `speaker` warm triangle + low-pass, `relay` mechanical click transient, master volume).
   - Add `speaker-8ohm` catalog part + realistic SVG + animated acoustic wave rings.
3. **Battery & Solar Electrochemistry (`CircuitSolver.ts`, `displaysAndActuators.ts`, `ExtendedSensorSvgAssets.tsx`, `SimulationEngine.ts`):**
   - Real chemistry OCV curves & coulomb-counting SoC (`socPct` 0–100%, `capacityMah`, dynamic `R_int` sag below 15% SoC) for `battery-9v`, `battery-18650`, `battery-aa-pack`, `battery-lipo-3s`, `battery-cr2032`.
   - Add `solar-panel-6v` (irradiance `0..1000 W/m²` PV model), `tp4056-charger` (CC/CV Li-ion charger with CHRG/STDBY LEDs), `ble-hm10`, and `speaker-8ohm` (Catalog `127 → 134`).
4. **3 Flagship Interactive Templates (`src/templates/projects.ts`, 16 → 19):**
   - `esp32-wifi-http-iot`
   - `esp32-bluetooth-audio-synth`
   - `uno-hc05-solar-battery-lab`
5. **Exhaustive Matrix Verification (`tests/wave26_exhaustive_matrix_and_subsystems.test.ts`):**
   - All 16 MCUs GPIO + Serial TX/RX + baud matrix
   - All 134 components geometry + engine stability matrix
   - All 19 templates + EVERY guide `serialCommands` interactive TX/RX verification
   - Wi-Fi / HTTP / WebServer / ESP-NOW / Bluetooth / BLE / HC-05 / HM-10 / Audio `tone(dur)` / Battery OCV+sag+discharge / Solar PV physics tests
   - Full `tsc`, `vitest`, `vite build`, `impeccable detect`, Playwright E2E + responsive + live `https://lab.kizagan.tr/` verification.
