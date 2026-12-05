# SILICORE LAB — Multi-Subsystem Bug Fix Specification & Contracts

## 1. Non-Negotiable Constraints & Baseline
- **Working directory**: `c:\Users\Hasbi\Documents\labsite`
- **Canonical build, typecheck & test commands**:
  - `npx tsc --noEmit` (must exit 0)
  - `npx vitest run` (baseline: 28 files, 152 tests passing; must pass 152/152 existing + all new regression tests)
  - `npx vite build` (must exit 0, zero >500 kB chunk warnings, zero external CDN URLs)
- **Integrity rules**:
  - No speculative fixes without reproduced root cause and regression test verification.
  - No weakening existing tests (`tests/wave1..28*.test.ts`), no error suppression, no `@ts-ignore`, `@ts-expect-error`, `eslint-disable`, or `as any` to bypass type checks.
  - Preserve existing public interfaces, entrypoints, `toWokwiDiagramJson` round-trip compatibility, and calibrated physics/datasheet constants verified by `wave1..28`.

---

## 2. Audit Triage: Verified Bugs vs. Test-Constrained Behaviors

### 2.1 Constrained by Existing Tests (Do NOT Break)
1. **Potentiometer `0..1` fractional `value`/`position` alongside `0..100` `%`**:
   - `tests/wave12_pot_physics_and_avr.test.ts` asserts `position: 0`, `25`, `50`, `75`, `100`, **and** `position: 0.25 -> 1.25V`. `tests/wave1_deep_audit.test.ts` sets `{ value: 0.35 }`.
   - **Contract**: Normalize `rawPos` without discontinuity at `1%`:
     - If `attrs.position !== undefined`: `norm = rawPos >= 1 ? rawPos / 100 : rawPos` (so `position: 1` = `1%` = `0.01`, `position: 0.25` = `0.25`, `position: 100` = `1.0`).
     - Else if `attrs.value !== undefined`: `norm = rawPos > 1 ? rawPos / 100 : rawPos` (preserving `value: 0..1` where `1` = `100%`).
2. **`uno:A4` / `uno:A5` I2C wiring in existing tests**:
   - `tests/wave3_audit.test.ts`, `tests/wave9_rtc_and_shortcuts.test.ts`, and `tests/wave28_datasheet_conformance.test.ts` wire `{ partId: 'uno', pinId: 'A4' }` -> `SDA` and `{ partId: 'uno', pinId: 'A5' }` -> `SCL`.
   - `I2CBusRouter.ts` already collects `mcuSdaNets` across all `PIN_CANDIDATES.sda` (which includes `'SDA'` and `'A4'`) and `mcuSclNets` across `'SCL'` and `'A5'`.
   - Therefore, removing the `'A4': 'SDA'` / `'A5': 'SCL'` overwrite in `arduinoUnoAliases()` (changing to `'A4': 'A4'`, `'A5': 'A5'`) fixes `analogRead(A4)`/`analogRead(A5)` without breaking any `uno:A4`/`A5` I2C tests.
3. **`rtc.getTemperature()` & `String((char)65)` expectations**:
   - `tests/wave9_rtc_and_shortcuts.test.ts:68` asserts `expect(serialOut).toContain('T=25')`. Formatting float-returning `rtc.getTemperature()` (`25`) as `"25.00"` still satisfies `toContain('T=25')`.
   - `tests/wave25:74` uses `String((char)65).c_str()` expecting `"A"`, and `tests/wave19:112` uses `char k = kp.getKey(); if (k == '7')`. Both must continue to work seamlessly.
4. **Pure-analog `ic-555` / `servo-sg90` / `seven-seg-1` / `BJT` / `MOSFET` calibrated curves**:
   - `tests/wave14`, `wave16`, `wave17`, `wave18`, `wave21`, `wave25`, `wave28` verify RC charging curves, BJT/MOSFET cutoff & saturation, Zener 5.1V clamp, LM7805/AMS1117/LM2596 regulation, 7-segment bitmask `0x07`, and `ERC002`/`ERC008`/`ERC009` thresholds. Fixes in `CircuitSolver` and `LogicAndTimerPhysics` must preserve all of these.
5. **Unwired I2C fallback in `I2CBusRouter` when NO MCU is present vs MCU with unwired I2C**:
   - Keep `connected = true` only when `this.mcuPartId === undefined` (MCU-less unit test); when `this.mcuPartId` exists, require `mcuSdaNets.size > 0 && mcuSclNets.size > 0` and net match (fixes `esp32-s3` / unwired-I2C false discovery!).

### 2.2 All Confirmed Bugs Targeted for Fix
Every finding in `AUDIT_FINDINGS.md` Sections A1–A2, B1–B5, C1–C7, D1–D4, and E1–E6 is confirmed against the source files and assigned to an exact milestone below.

---

## 3. Shared Subsystem Contracts

### 3.1 Float / Number / Char Formatting Contract (`ArduinoCppEngine.ts`)
1. **Expression Float-ness & Integer Division**:
   - Tokenizer emits `{ type: 'num', value }` preserving decimal point / exponent / `f` suffix (e.g. `'58.0'`, `'1e-3'`, `'2.5f'`), and `{ type: 'char', value: String(ch) }` for single-quoted literals `'A'` (numeric value `ch`, tagged as char).
   - Scope-chained type metadata (`varTypes` + `funcReturnTypes` + `structFieldTypes`) tracks declared C++ types (`float`, `double`, `int`, `long`, `short`, `uint8_t`, `int8_t`, `uint16_t`, `int16_t`, `uint32_t`, `int32_t`, `byte`, `bool`, `boolean`, `char`, `String`).
   - `isFloatExpr(node, env): boolean` returns `true` for:
     - Float literals (`.` or `[eE]` or `[fF]` suffix on non-hex literal).
     - Variables/params/array elements/struct fields declared `float` or `double`.
     - `(float)` / `(double)` casts.
     - `BinOp` `+`, `-`, `*`, `/` where either operand is float, or `Ternary` where either branch is float, or `UnaryOp` `+`/`-` on a float operand.
     - User functions with `float`/`double` return type, and builtin float-returning functions/methods (`sin`, `cos`, `tan`, `sqrt`, `pow`, `round`, `atof`, `strtod`, `parseFloat`, `toFloat`, `readTemperature`, `readHumidity`, `readPressure`, `readAltitude`, `getTempCByIndex`, `getTemperature`, `getBusVoltage_V`, `getShuntVoltage_mV`, `getCurrent_mA`, `getPower_mW`, `lat`, `lng`, `meters`, `kmph`).
   - **Integer Division & Coercion**:
     - `BinOp` `/` on two non-float operands yields `r === 0 ? 0 : Math.trunc(l / r)` (and `/=` into an integer variable truncates).
     - `VarDecl` / `Assign` into integer types (`int`, `long`, `short`, `byte`, `uint8_t`, `int8_t`, `uint16_t`, `int16_t`, `uint32_t`, `int32_t`) truncates numeric values (`Math.trunc` + integer width masking for `uint8_t`/`int8_t`/`uint16_t`/`int16_t`/`uint32_t`).
2. **Unified `formatSerialVal(v, fmtOrDigits?, isFloat = false, isChar = false)`**:
   - `undefined` -> `''`; `__isCharBuf` array -> `cstr(v)`.
   - If `isChar && typeof v === 'number'`: returns `String.fromCharCode(v & 0xff)` (so `Serial.print('A')` and `char c = 'A'; Serial.print(c);` print `"A"`).
   - If `typeof v === 'number' && Number.isFinite(v)`:
     - If `isFloat || !Number.isInteger(v)`:
       - Digits = `typeof fmtOrDigits === 'number' && Number.isFinite(fmtOrDigits) ? Math.max(0, Math.min(20, Math.trunc(fmtOrDigits))) : 2`.
       - Returns `v.toFixed(digits)`. (Thus `Serial.print(58.0, 1)` -> `"58.0"`, `Serial.print(58.0, 2)` -> `"58.00"`, `Serial.print(58.0)` -> `"58.00"`, `float x = 58.0; Serial.println(x)` -> `"58.00\n"`).
     - Else (integer):
       - `fmtOrDigits === 16` -> `(v >>> 0).toString(16).toUpperCase()`
       - `fmtOrDigits === 2` -> `(v >>> 0).toString(2)`
       - `fmtOrDigits === 8` -> `(v >>> 0).toString(8)`
       - Else -> `String(v)` (`Serial.print(58)` -> `"58"`, `Serial.print(58, BIN)` -> `"111010"`).
   - **All Call Sites Must Use Unified Formatter**:
     - `Serial`/`Serial1`/`Serial2`/`HardwareSerial` `.print`/`.println`
     - `String(v, fmtOrDigits)`
     - `BluetoothSerial.print`/`.println`
     - `LiquidCrystal_I2C.print`/`.println` (add `.println`, support `HEX`/`BIN`/`OCT`, `cstr`, `isFloat`, `isChar`)
     - `Adafruit_SSD1306.print`/`.println(v, fmtOrDigits)` (forward `fmtOrDigits`, support `cstr`, `isFloat`, `isChar`)
     - `File.print`/`.println`/`.printf` (support `fmtOrDigits`, `cstr`, `isFloat`, `isChar`)
     - `LoRa.print`/`.println` (support `fmtOrDigits`, `cstr`, `isFloat`, `isChar`)
3. **`formatPrintf` & `snprintf`**:
   - Support `-` (left-align), `+` (explicit `+` sign), space (` `), `0` (zero-pad AFTER `-`/`+` sign so `%04d` on `-5` -> `"-005"`), and double length modifiers `ll`/`hh` (`%lld`, `%llu`, `%lu`, `%lx`).
   - `snprintf(buf, maxLen, fmt, ...args)` returns the **untruncated** formatted length (`full.length`), writes at most `maxLen - 1` chars + NUL when `maxLen > 0`, and does NOT write `buf[0] = 0` when `maxLen <= 0`.

### 3.2 Canonical Pin Alias & `diagram.json` Contract
1. **Shared Resolver (`src/catalog/pinAlias.ts`, re-exported via `src/catalog/index.ts`)**:
   - `export function resolveCatalogPinId(partType: string, rawPinId: string, catalog?: Map<string, ComponentDefinition> | Record<string, ComponentDefinition>): string`
     1. Exact match against `def.pins` (`p.id === rawPinId`) -> return `rawPinId`.
     2. Lookup `def.mcu?.pinAliases?.[rawPinId] ?? def.mcu?.pinAliases?.[rawPinId.toUpperCase()]` -> if it matches a `def.pins` id, return it.
     3. Check `def.pins` `aliases` array (case-insensitive) and `pin.name` (case-insensitive, e.g. `'3.3V'` -> `'3V3'`, `'GND'` -> `'GND1'`).
     4. Normalized common aliases:
        - GND aliases (`'GND'`, `'GND.1'`, `'GND.2'`, `'GND.3'`, `'GND.4'`) -> `'GND1'`..`'GND4'` (or `'GND'` if the board only has `'GND'`).
        - Passives (`resistor*`, `capacitor*`, `inductor*`, `fuse*`): `'1'` -> `'P1'`, `'2'` -> `'P2'` when `P1`/`P2` exist.
        - Diodes (`led*`, `diode*`): `'C'`/`'CATHODE'`/`'2'` -> `'K'`, `'ANODE'`/`'1'` -> `'A'`.
        - Pushbutton: `'1'`/`'1.L'`/`'1.R'` -> `'A'`, `'2'`/`'2.L'`/`'2.R'` -> `'B'`.
        - Potentiometer/slide-pot: `'1'` -> `'VCC'`, `'2'`/`'SIG'` -> `'OUT'`, `'3'` -> `'GND'`.
     5. Return `rawPinId` if still unresolved.
   - `export function normalizeDiagramPartType(rawType: string): string` & `WOKWI_PART_TYPE_MAP` for `wokwi-*` parts (`wokwi-arduino-uno` -> `arduino-uno`, `wokwi-led` -> `led`, `wokwi-resistor` -> `resistor`, `wokwi-pushbutton` -> `pushbutton`, `wokwi-ssd1306` -> `oled-ssd1306`, `wokwi-lcd1602` -> `i2c-lcd-1602`/`lcd-1602-i2c`, `wokwi-dht22` -> `dht22`, `wokwi-hc-sr04` -> `hc-sr04`, `wokwi-potentiometer` -> `potentiometer`, `wokwi-servo` -> `servo-sg90`, `wokwi-buzzer` -> `buzzer-piezo`, `wokwi-neopixel` -> `neopixel-single`, `wokwi-mpu6050` -> `mpu6050`, `wokwi-ds1307` -> `ds3231-rtc`, `wokwi-ili9341` -> `tft-ili9341`, `wokwi-membrane-keypad` -> `keypad-4x4`, `wokwi-slide-switch` -> `slide-switch`, `wokwi-breadboard` -> `breadboard-830`, `wokwi-breadboard-half` -> `breadboard-400`, etc.).
2. **Board-Specific Fixes (`src/catalog/mcus.ts`)**:
   - Add `'GND': 'GND1'`, `'GND.1': 'GND1'`, `'GND.2': 'GND2'` (and `'GND.3': 'GND3'`, `'GND.4': 'GND4'` where present), `'3.3V': '3V3'` to `pinAliases` on all multi-GND/3V3 boards (`arduino-uno`, `arduino-nano`, `arduino-mega`, `arduino-leonardo`, `esp32-devkit`, `esp32-s3`, `rpi-pico`, `rpi-pico-w`).
   - `arduino-uno`: `'A4': 'A4'`, `'A5': 'A5'` (do NOT alias `A4->SDA` / `A5->SCL`).
   - `arduino-leonardo`: `defaultI2c: { sda: 'SDA', scl: 'SCL' }`, `pinAliases['SDA'] = 'SDA'`, `pinAliases['SCL'] = 'SCL'`, and add `D14` (`MISO`), `D15` (`SCK`), `D16` (`MOSI`), `D17` (`SS`) pins inside `[0..600] x [0..300]` so `defaultSpi` pins exist in `pins`.
   - `teensy-41`: `'0'..'41'` map to `'D0'..'D41'` (NOT overwritten by `'A0'..'A17'`); `'A0'..'A17'` map to `'A0'..'A17'`.
3. **Consumers Using `resolveCatalogPinId`**:
   - `diagramConverter.ts`: `fromWokwiDiagramJson` translates `wokwi-*` types, `attrs.value` -> `resistanceOhm` (for resistors), and canonicalizes wire `from.pinId`/`to.pinId` via `resolveCatalogPinId`. `toWokwiDiagramJson` remains unchanged so existing round-trip tests pass.
   - `NetlistBuilder.ts`: sync `FALLBACK_PINS` with catalog IDs (`arduino-uno` `GND1`/`GND2`/`SDA`/`SCL`, `rpi-pico`, `esp32-s3`, `teensy-41`, `oled-ssd1306`, `lcd-1602-i2c`, `buzzer-piezo`, `servo-sg90`, `dip-switch-4`, `resistor` P1/P2, `capacitor` P1/P2, `pushbutton` A/B, etc., keeping legacy keys in `TYPE_BASE_ALIASES`); canonicalize wire endpoints via `resolveCatalogPinId` when building netlist!
   - `WorkbenchCanvas.tsx`: `resolveEndpointKey(ep)` resolves via `resolveCatalogPinId(part.type, ep.pinId)` so `uno:GND` wires and DMM probes render identically to `uno:GND1`.
   - `MultimeterOverlay.tsx`, `SiliconInspectorPanel.tsx`, `AutoGrader.ts`: resolve `pinId` via `resolveCatalogPinId`, AND do NOT let `pinStates[pin].voltage = 0` on non-driven (`!st.digitalOut`) pins shadow the real MNA `node.voltage`!
4. **Input Pin Voltage Hydration (`SimulationEngine.ts`)**:
   - In `SimulationEngine.getSnapshot()`, for every MCU pin in `tel.pinStates` where `!st.digitalOut` (`INPUT`, `INPUT_PULLUP`, `ANALOG`), populate `st.voltage` from `lastPinVoltages.get(pinKey(mcuId, canonicalPinId))` (when wired/solved) and update `st.logicLevel` (`1` if `>= ioVoltage * 0.5`, `0` if `<= ioVoltage * 0.25`, else `'Z'`) if driven on the net, keeping `'Z'` when floating.

### 3.3 Circuit Solver, ERC, Logic, Bus & Peripheral Contracts
1. **`CircuitSolver.ts` & `ErcChecker.ts` & `LogicAndTimerPhysics.ts`**:
   - Detect direct shorts where `a === k` on voltage sources (`v >= 0.5`) and add net to `shortNets` (`ERC001`).
   - Do not stamp MCU `VIN`/`VSYS` as stiff `5V / 0.05Ω` sources (treat `VIN`/`VSYS` as high-impedance input / regulator feed); do not phantom-short unwired MCU `GND` pins onto `refNet`; put `stm32-bluepill`/`blackpill` quiescent load on `3V3` when available.
   - Pass `refNet` explicitly to `buildElements(..., refNet)` instead of caching `__refNet` in `SolverPersistentState`.
   - Isolate disconnected powered subcircuits cleanly without overwriting differential node voltages with identical `floatingNoise`.
   - Battery SoC: signed current (`current > 0` discharges, `current < 0` charges `batSoc` up to `100%`), and exclude `tp4056-charger` (`B+`/`OUT+`) vs battery from triggering false `ERC006`.
   - Negative-referenced source `s.a === refNet`: record `-s.v` in `terminalVoltages`.
   - Match `buzzer-piezo` (`VCC`/`GND` + `SIG`/`GND` load) and `servo-sg90`/`servo-mg996r` (`VCC`/`GND`), read `ntc-thermistor` `tempC` before `temperature`, and record BJT/MOSFET `BranchTelemetry` (`currentMa`, `powerMw`, `tempC`).
   - Remove redundant/conflicting BJT/MOSFET `PinDriveSource` from `LogicAndTimerPhysics.ts` (let `CircuitSolver` Newton-Raphson handle all 4 transistor types: `npn-2n2222`, `pnp-2n2907`, `nmos-irf540n`, `pmos-irf9540`, fixing the `'pnp-2n2222'` typo if referenced).
   - `level-shifter-4ch`: remove `100Ω` LV-HV short in `CircuitSolver.ts`; implement proper bidirectional non-oscillating voltage-follower translation in `LogicAndTimerPhysics.ts` (drive opposite side only when driven externally, avoiding self-latching oscillation).
   - `ic-555`: support `CV` pin override (`2/3 Vcc` -> `V_CV`, `1/3 Vcc` -> `V_CV/2` above `GND`) and non-zero `GND` offset.
   - `relay-1ch`/`relay-4ch`: eliminate floating `IN` oscillation (use pull-down / hysteresis or high-Z check so floating `IN` stays de-energized unless `manualClosed`).
   - `ic-74hc595`: when `MR`/`SRCLR` is active LOW, hold `shift = 0` regardless of `SRCLK` rising edges.
   - `rotary-encoder`: read `attrs.position` before `attrs.steps`.
   - `ErcChecker.ts`: include `rpi-pico`/`rpi-pico-w` in `MCU_TYPE`, exclude `fuse-*` from `ERC005`, avoid `ERC003` false positives on floating nets and `RAW` pins while checking non-MCU part `maxVoltage` ratings, fix `ERC007` reverse-voltage check for negative-referenced LEDs (`< -4.5` or `vK - vA > 4.5`) and `led-rgb` `commonAnode` + `led-bargraph` pins (`A1..A10` vs `COM`), and fix `hasSeriesResistor` for numbered GND nets (`GND_2`, etc., checking `node.name.startsWith('GND')` or `pin.type === 'gnd'`).
2. **Buses & Peripherals**:
   - `SpiBusRouter` & `ProtocolRecorder`: add MCU board SPI pin names (`D10..D13`, `D14..D17`, `D50..D53`, `GPIO..`, `GP..`, `PA..`) cleanly, separate MCU CS candidates from device CS candidates (`'SDA'` for `mfrc522-rfid` only on device side, `'CSN'` before `'CE'` on `nrf24l01`, `'SI'`/`'SO'` on `can-mcp2515`), fix `Mfrc522Model.transfer` timing / register `0` handling.
   - `I2CBusRouter`: add `GPIO8`/`GPIO9` (`esp32-s3`), `D2`/`D3` (`leonardo`), `D18`/`D19` (`teensy-41`) to `PIN_CANDIDATES.sda`/`scl`; fail reachability (`connected = false`) when `this.mcuPartId` exists and `mcuSdaNets.size === 0 || mcuSclNets.size === 0`.
   - `UartBusRouter`: add `GPIO43`/`GPIO44` (`esp32-s3`) & `GPIO21`/`GPIO20` (`esp32-c3`), enforce TX->RX crossover when module has distinct RX pin, clear `lastGpsEmitNs` and `rxBuffers` on `rebuild()`, compute byte duration from `baud`.
   - `ProtocolRecorder`: `recordHttp()` uses `protocol: 'HTTP'` (add `'HTTP'` to `ProtocolKind` in `src/types/simulator.ts`), `exportVcd()` sanitizes channel names.
   - `VirtualCommsFabric`: unique non-colliding ESP-NOW MACs (`idx + 1`), support `frequencyMhz`/`bwKhz` on LoRa, treat default `filterIdHex: '0x000'` without explicit `mask` as accept-all on CAN, route RS-485 over shared `A`/`B` nets when wired, clear all queues/state in `rebuild()`.
   - `PeripheralCoordinator`: separate I2C vs SPI lazy discovery (so SPI-only circuits aren't rebuilt every 1 ms), fix `ds18b20Read` (`'DATA'` or `'DQ'`, `tempC` or `temperature`).
   - `SimulationEngine`: drive `water-level-sensor` `SIG` pin (`p.id === 'AO' || p.id === 'SIG' || (p.id === 'OUT' && p.type === 'analog')`), match `buzzer-piezo` `SIG`/`VCC`/`GND`, use `'THR'` (with `'THRES'` fallback) for `ic-555` scope probe, preserve/sync peripherals cleanly on `updateCircuit()`, clear `lastStepperStepPin` and `serialSeq` on `reset()`.
   - `SensorDevices`: fix `joystick-2axis` `(0, 0)` scale detection (`rawX < 0 || rawY < 0 || (rawX !== 0 && Math.abs(rawX) < 1) || (rawY !== 0 && Math.abs(rawY) < 1)`), clear `pirHold` in `SensorBank.rebuild()`, emit `R1..R4`/`C1..C4` (1-indexed, matching `displaysAndActuators.ts:105`) in `keypadShorts()`.
   - `DisplayDevices`: `SevenSegmentDisplay.setNumber()` sets DP (`0b10000000`) on `pos` (the digit just written before `pos`, i.e. `pos + 1` was right for RTL? Wait: verify! In RTL loop `pos` starts at `digits - 1`; when reading `"1.2"`, `i=2` (`'2'`) writes `segments[3]` and decrements `pos` to `2`; then `i=1` (`'.'`) needs to set DP on `segments[3]` = `pos + 1`! WAIT — what if string ends with `'.'` like `"12."`? Then `pos` is `3` (`digits-1`) so `pos+1 === 4` is out-of-bounds and `"12."` drops the trailing dot, OR if `"1.2"` -> `pos+1` is `3` which puts the dot on `'2'` instead of `'1'`!! In `1.2`, the dot belongs to `'1'` (`pos`, the NEXT digit to be written on the left!), NOT `'2'` (`pos + 1`)! Setting a `pendingDp` flag when seeing `'.'` and OR-ing `0b10000000` onto the NEXT digit written at `pos` puts the decimal point on `'1'` in `"1.2"` AND handles `"12."` cleanly!).

---

## 4. Disjoint-File Milestones

### Milestone M1: Shared Pin Alias, Catalog & `diagram.json` Pipeline
- **Owned files (disjoint)**:
  - `src/catalog/pinAlias.ts` (new)
  - `src/catalog/index.ts`
  - `src/catalog/mcus.ts`
  - `src/utils/diagramConverter.ts`
  - `src/sim/circuit/NetlistBuilder.ts`
  - `src/templates/projects.ts`
- **Deliverables**:
  1. Create `src/catalog/pinAlias.ts` with `resolveCatalogPinId`, `normalizeDiagramPartType`, `WOKWI_PART_TYPE_MAP`; re-export from `src/catalog/index.ts`.
  2. Update `src/catalog/mcus.ts`: add `GND` / `GND.1..GND.4` / `3.3V` aliases across all multi-GND/3V3 boards (`arduino-uno`, `arduino-nano`, `arduino-mega`, `arduino-leonardo`, `esp32-devkit`, `esp32-s3`, `rpi-pico`, `rpi-pico-w`); fix `arduino-uno` `A4`/`A5` (`'A4': 'A4'`, `'A5': 'A5'`); fix `arduino-leonardo` `defaultI2c` (`SDA`/`SCL`) & add SPI pins `D14..D17`; fix `teensy-41` numeric aliases (`0..41` -> `D0..D41`, `A0..A17` -> `A0..A17`).
  3. Update `src/utils/diagramConverter.ts` (`fromWokwiDiagramJson` only, keeping `toWokwiDiagramJson` round-trip intact) to normalize `wokwi-*` types, `attrs.value` -> `resistanceOhm` for resistors, and `pinId` via `resolveCatalogPinId`.
  4. Update `src/sim/circuit/NetlistBuilder.ts`: resolve wire endpoints via `resolveCatalogPinId` before `uf.union` / `pinInfo` registration so `uno:GND` connects directly to `uno:GND1` (never creating phantom passive pins); sync `FALLBACK_PINS` with catalog IDs while preserving legacy aliases in `TYPE_BASE_ALIASES`.
  5. Update `src/templates/projects.ts`: fix `esp32-wifi-http-iot` (`tempC` + `resistanceOhm`) and `uno-hc05-solar-battery-lab` (`resistanceOhm`).
- **Acceptance criteria**:
  - `uno:GND`, `uno:GND.1`, `uno:GND.2` resolve to `GND1`/`GND2` in `NetlistBuilder` and `fromWokwiDiagramJson`.
  - `wokwi-arduino-uno` + `wokwi-led` + `wokwi-resistor` (`attrs.value: "220"`) + `uno:GND`/`led:C`/`r1:1` imports to valid SILICORE parts/wires.
  - `arduino-leonardo` `defaultSpi` pins exist in `pins`; `teensy-41` `pinAliases['13'] === 'D13'`; `arduino-uno` `pinAliases['A4'] === 'A4'`.

### Milestone M2: CPU & Language Runtimes (`ArduinoCppEngine`, `MicroPythonEngine`, `AvrRuntime`, `Rp2040Runtime`)
- **Owned files (disjoint)**:
  - `src/sim/cpu/ArduinoCppEngine.ts`
  - `src/sim/cpu/MicroPythonEngine.ts`
  - `src/sim/cpu/AvrRuntime.ts`
  - `src/sim/cpu/Rp2040Runtime.ts`
  - `src/sim/cpu/McuRuntimeManager.ts`
- **Deliverables**:
  1. `ArduinoCppEngine.ts`:
     - Float-ness tracking (`isFloatExpr`, `varTypes`, `funcReturnTypes`, `FLOAT_BUILTINS`), integer division (`Math.trunc` for `int / int`) and int var/assign coercion, `round()` builtin.
     - Unified `formatSerialVal` preserving requested/default decimal places on integer-valued floats (`Serial.print(58.0, 1)` -> `"58.0"`, `Serial.print(58.0, 2)` -> `"58.00"`, `Serial.print(58.0)` -> `"58.00"`, `float x = 58.0; Serial.println(x)` -> `"58.00\n"`, `Serial.print(58, BIN)` -> `"111010"`) across `Serial*`, `HardwareSerial`, `String`, `BluetoothSerial`, `LiquidCrystal_I2C` (`print`+`println`+radix), `Adafruit_SSD1306` (`print`+`println(v, fmt)`), `File` (`print`+`println`+`printf`), `LoRa` (`print`+`println`).
     - `formatPrintf` (`-`/`+`/` ` flags, `-005` zero-pad, `%lld`/`%lu`), `snprintf` untruncated return + `maxLen === 0` guard, `'A'` char literal printing (`Serial.print('A')` -> `"A"`, `char c = 'A'` -> `"A"`, `s[0] == 'a'` -> `true`, `'A' + 1 == 66`).
     - Preprocessor (`//` & `/* */` strip on `#define`, `#if 0 ... #endif`, `#ifdef`/`#ifndef`, skip string/char literals, ignore function-like macros from bare word substitution), tokenizer (`UL`/`L`/`U`/`F` suffixes, `0x1e-1` hex vs exponent fix), parser EOF guards (`parseInitializer`, `parseSwitch`), `switch` `default:` before `case`, `++`/`--` on `Index`/`Member`/`Deref`, `sizeof` array/type size, `char s[4] = {'a','b','c',0}` `__isCharBuf`, `String` methods (`substring`, `indexOf`, `lastIndexOf`, `charAt`, `startsWith`, `endsWith`, `replace`, `equals`, `concat`), struct/class arrays & array fields, `typedef`, local `enum` & `enum Type var`, default params & arity overloading, integer width casts (`(unsigned int)-1`, `(int8_t)300`, `(char)65 + 1` while keeping `String((char)65)` working), `Wire.write("Hi")` / `Wire.write(buf, len)`, `SPI.transfer(buf, count)`, clean `load()`/`reset()`.
     - Hardware pin fixes: fix `getPinOutputs()` `D0..D7`/`A0..A7` alias clobbering; use `specs.pinAliases['LED_BUILTIN']`; clear stale `pwmDuty`/`pinValues` on `pinMode(INPUT/INPUT_PULLUP)` & `digitalWrite`; `analogWrite` 8-bit `0..255` clamping (`analogWriteResolution` override supported); `analogRead` `[0, max]` clamp; `attachInterrupt` `LOW` mode + ISR execution during `delay()`.
  2. `MicroPythonEngine.ts`:
     - Remove block scoping in `execBlock` (`if`/`for`/`while`/`try`/`with` mutate enclosing `env`; only `FuncDef` creates function scope).
     - Tokenizer: `0x`, `0b`, `0o`, `1e-3`, `b"..."`, string escapes (`\n`, `\r`, `\t`, `\\`, `\"`, `\'`, `\0`), strip inline `#` comments outside strings.
     - Bitwise operators (`&`, `|`, `^`, `~`, `<<`, `>>`), slicing `arr[a:b]` & negative indexing `arr[-1]`, f-string `:02x`/`:04d`/`:b` & nested colons, `print(..., end="")`, `True`/`False` capitalization, numeric `sorted()`, `range(..., 0)` guard, `Pin(..., mode, pull)` `pinModes` sync, `PWM._freq` vs `.freq()` method, `ADC(0)` on Pico/ESP8266, `SPI.write(buf)`/`read(n)`, `UART.readline()`, non-numeric `def` defaults, `getPinOutputs()` stale state clearing.
  3. `AvrRuntime.ts`, `Rp2040Runtime.ts`, `McuRuntimeManager.ts`:
     - `AvrRuntime`: ATtiny85 registers `PB0..PB5`; Uno `SDA`/`SCL` mapping; `buildPwmTable()` guard for non-ATmega328P; keep `'ANALOG'` mode distinct for high-Z handling.
     - `Rp2040Runtime` & `McuRuntimeManager`: preserve `seedVectorTable()` across `reset()` / post-`load()` reset; expose `INPUT_PULLUP` in `Rp2040Runtime.getPinOutputs()`.

### Milestone M3: Circuit Solver, ERC & Discrete Logic/Timers
- **Owned files (disjoint)**:
  - `src/sim/circuit/CircuitSolver.ts`
  - `src/sim/circuit/ErcChecker.ts`
  - `src/sim/circuit/LogicAndTimerPhysics.ts`
- **Deliverables**:
  1. `CircuitSolver.ts`:
     - Detect direct shorts (`a === k`) on active voltage sources (`ERC001`).
     - Potentiometer/slide-pot `1%` discontinuity fix (`position: 1` -> `0.01`, preserving `0..1` `value` & `wave12` `position: 0.25`).
     - Stop stamping MCU `VIN`/`VSYS` as `0.05Ω` voltage sources; stop phantom-shorting unwired MCU `GND` pins; stamp `stm32` quiescent load on `3V3`; pass `refNet` explicitly instead of stale `__refNet` cache; isolate ungrounded subcircuits without destroying internal differential voltages; signed battery SoC charging/discharging & TP4056 + battery `ERC006` exemption; negative-referenced source `-s.v`; `buzzer-piezo` & `servo-sg90`/`mg996r` type matching; `ntc-thermistor` `tempC` priority; BJT/MOSFET `BranchTelemetry`; remove `100Ω` `level-shifter-4ch` LV-HV resistor.
  2. `ErcChecker.ts`:
     - Add `rpi-pico`/`rpi-pico-w` to `MCU_TYPE`; exclude `fuse-*` from `ERC005`; fix `ERC003` false positives on floating nets & `RAW` pins and check non-MCU `maxVoltage`; fix `ERC007` negative reverse voltage & `led-rgb` `commonAnode` & `led-bargraph` pin selection; fix `hasSeriesResistor` for `GND_2` etc.
  3. `LogicAndTimerPhysics.ts`:
     - Remove duplicate/conflicting BJT/MOSFET `PinDriveSource` (handled by `CircuitSolver` Newton loop); fix `level-shifter-4ch` bidirectional non-oscillating translation; `ic-555` `CV` & `GND` offset support; `relay-1ch`/`4ch` floating `IN` hysteresis/de-energized default; `ic-74hc595` `MR` async clear blocking `SRCLK`; `rotary-encoder` `attrs.position` priority.

### Milestone M4: Bus Routers, Peripherals, SimulationEngine, Worker & AutoGrader
- **Owned files (disjoint)**:
  - `src/types/simulator.ts`
  - `src/sim/bus/ProtocolRecorder.ts`
  - `src/sim/bus/I2CBusRouter.ts`
  - `src/sim/bus/SpiBusRouter.ts`
  - `src/sim/bus/UartBusRouter.ts`
  - `src/sim/bus/VirtualCommsFabric.ts`
  - `src/sim/peripherals/index.ts`
  - `src/sim/peripherals/SensorDevices.ts`
  - `src/sim/peripherals/DisplayDevices.ts`
  - `src/sim/SimulationEngine.ts`
  - `src/sim/worker/simWorker.ts`
  - `src/sim/grader/AutoGrader.ts`
- **Deliverables**:
  1. `ProtocolRecorder.ts` & `src/types/simulator.ts`: add `'HTTP'` to `ProtocolKind`; `recordHttp()` uses `'HTTP'`; `exportVcd()` sanitizes channel names; expand `PIN_CANDIDATES` for ESP32-S3/C3, Leonardo, Teensy 4.1, SPI `SI`/`SO`/`CSN`/`CE`, etc.
  2. `I2CBusRouter.ts`, `SpiBusRouter.ts`, `UartBusRouter.ts`, `VirtualCommsFabric.ts`:
     - `I2CBusRouter`: require MCU SDA/SCL nets when `mcuPartId` is defined; recognize `GPIO8`/`GPIO9`, `D2`/`D3`, `D18`/`D19`.
     - `SpiBusRouter`: separate MCU CS vs device CS (`mfrc522` `'SDA'`, `nrf24l01` `'CSN'` before `'CE'`, `can-mcp2515` `'SI'`/`'SO'`), match MCU SPI pins (`D10..D13`, `GPIO..`, `GP..`, `PA..`), fix `Mfrc522Model.transfer` address-0 / timing.
     - `UartBusRouter`: support `GPIO43`/`GPIO44`, enforce TX->RX crossover, clear `lastGpsEmitNs` & `rxBuffers` on `rebuild()`, compute baud-accurate `endNs`.
     - `VirtualCommsFabric`: unique ESP-NOW MACs, LoRa `frequencyMhz`/`bwKhz`, CAN `'0x000'` default filter pass-through, RS-485 `A`/`B` net routing, clear queues/packets/state on `rebuild()`.
  3. `peripherals/index.ts`, `SensorDevices.ts`, `DisplayDevices.ts`:
     - Separate I2C vs SPI lazy discovery in `PeripheralCoordinator.tick()`; fix `ds18b20Read` (`DATA`/`DQ` & `tempC`/`temperature`).
     - `SensorDevices.ts`: fix `joystick-2axis` `(0, 0)` scale; clear `pirHold` in `SensorBank.rebuild()`; `keypadShorts()` emits `R1..R4`/`C1..C4`; fix pot `1%` discontinuity.
     - `DisplayDevices.ts`: fix `SevenSegmentDisplay.setNumber()` decimal-point placement (`pendingDp` applied to the digit immediately to the left of `'.'`).
  4. `SimulationEngine.ts`, `simWorker.ts`, `AutoGrader.ts`:
     - `SimulationEngine`: treat `'ANALOG'` as `'highz'` in `collectMcuPinDrives()`; hydrate non-driven `pinStates` voltages & `logicLevel` in `getSnapshot()` from `lastPinVoltages`; drive `water-level-sensor` `SIG` pin; match `buzzer-piezo` `SIG`/`VCC`/`GND`; `ic-555` scope probe `'THR'`/`'THRES'`; preserve/sync peripherals in `updateCircuit()` after solving; clear `lastStepperStepPin` & `serialSeq` on `reset()`.
     - `simWorker.ts`: `setAmbientTemp` refreshes sensors and re-solves electrical slice.
     - `AutoGrader.ts`: resolve `pinId` via `resolveCatalogPinId` and prefer MNA `node.voltage` when `!st.digitalOut`.

### Milestone M5: Canvas, Hardware SVGs, Instruments, Editor, SignalMath & App
- **Owned files (disjoint)**:
  - `src/components/canvas/WorkbenchCanvas.tsx`
  - `src/components/canvas/HardwareSvgAssets.tsx`
  - `src/components/instruments/MultimeterOverlay.tsx`
  - `src/components/instruments/SiliconInspectorPanel.tsx`
  - `src/components/instruments/SerialMonitorPanel.tsx`
  - `src/components/instruments/LogicAnalyzerPanel.tsx`
  - `src/components/instruments/OscilloscopePanel.tsx`
  - `src/components/editor/CodeEditorPanel.tsx`
  - `src/components/editor/DiagramJsonPanel.tsx`
  - `src/utils/signalMath.ts`
  - `src/App.tsx`
- **Deliverables**:
  1. `WorkbenchCanvas.tsx` & `HardwareSvgAssets.tsx`: resolve pin aliases via `resolveCatalogPinId` for `pinWorldMap` wire/DMM probe lookup (`uno:GND`, `uno:GND.1`, etc.); fix pot `1%` visual discontinuity (`rawPos >= 1 ? rawPos / 100 : rawPos`).
  2. `MultimeterOverlay.tsx` & `SiliconInspectorPanel.tsx`: resolve pin aliases via `resolveCatalogPinId`; do not let `pinStates[pin].voltage = 0` on non-output pins shadow `node.voltage`; `MultimeterOverlay` reads NTC `tempC` before `temperature`.
  3. `SerialMonitorPanel.tsx`: fix Plotter number regex so `"DHT-22: 24.5"` does not parse `-22` as `-22` (only match `-` when preceded by whitespace/start/`=`/`:`/`,` or not preceded by identifier letters); fix `__ALL__` baud mismatch warning & `\r?\n$` stripping.
  4. `LogicAnalyzerPanel.tsx` & `signalMath.ts`: clamp `triggerCh` when switching `16 -> 8` channels; `buildVcdFromLogicSamples` emits `#<firstTimeNs>` for initial sample.
  5. `OscilloscopePanel.tsx` & `App.tsx`: reset `frozen` HOLD state on project/template switch; fix `ic-555` `'THR'` probe in `App.tsx:169`.
  6. `CodeEditorPanel.tsx` & `DiagramJsonPanel.tsx`: suppress `codeDirty`/`dirty` during programmatic template/canvas sync updates (`suppressDirtyRef` in `CodeEditorPanel` + resetting `dirty` when `parts`/`wires` change externally or template switches in `DiagramJsonPanel`).

### Milestone M6: Regression Test Suite (`teamwork_test_writer`)
- **Owned files**: `tests/wave29_audit_regressions.test.ts` (new)
- **Deliverables**: Write deterministic unit & integration regression tests covering every confirmed bug across M1–M5:
  - `Serial.print(58.0, 1)` -> `"58.0"`, `Serial.print(58.0, 2)` -> `"58.00"`, `Serial.print(58, BIN)` -> `"111010"`, `float x = 58.0; Serial.println(x)` -> `"58.00"`, `LiquidCrystal_I2C`/`Adafruit_SSD1306`/`File`/`LoRa`/`BluetoothSerial`, `formatPrintf("%04d", -5)` -> `"-005"`, `Serial.print('A')` -> `"A"`, `int a = 5 / 2` -> `2`, `round()`, `sizeof(arr)/sizeof(arr[0])`, `0x1e-1` -> `29`, `1000UL`, `switch` `default:` before `case`.
  - `MicroPythonEngine`: `while` loop mutating outer variable (`x = 0; while x < 3: x = x + 1`), bitwise ops, slicing, negative indexing, `0x10`, `f"{x:02x}"`, `print(True, end="")`, `PWM.freq(1000)`.
  - `uno:GND` & `uno:GND.1`/`GND.2` in `fromWokwiDiagramJson`, `NetlistBuilder`, `CircuitSolver`, `MultimeterOverlay` continuity, `uno:A4` `analogRead(A4)` without `SDA` clobber, `arduino-leonardo` SPI/I2C, `teensy-41` pin `13 -> D13`, `wokwi-*` import.
  - `AvrRuntime` `'ANALOG'` pin high-Z (no 0V short), `INPUT`/`ANALOG` pin voltage visibility in `pinStates` & `AutoGrader`.
  - `CircuitSolver` direct short `ERC001`, `potentiometer` `position: 1` (`1%`), `uno:VIN` 9V battery (no false `ERC001`/`ERC006`), `tp4056` + `18650` charging SoC increase without `ERC006`, `ntc-thermistor` `tempC` attr, `ic-555` `CV` & `GND` offset, `ic-74hc595` `MR` async clear, `level-shifter-4ch` non-oscillating translation, `ErcChecker` `rpi-pico` + `fuse-500ma` + `ERC007`.
  - `I2CBusRouter` unwired MCU reachability & `esp32-s3`, `SpiBusRouter` `mfrc522`/`nrf24l01`/`can-mcp2515`, `UartBusRouter` crossover & rebuild cleanup, `VirtualCommsFabric` ESP-NOW unique MACs & CAN `'0x000'`, `PeripheralCoordinator` SPI-only stability & `ds18b20Read`, `SimulationEngine` `water-level-sensor` `SIG`, `SensorDevices` joystick `(0,0)` & keypad `R1..C4`, `DisplayDevices` 7-seg DP placement, `signalMath` VCD initial timestamp.
