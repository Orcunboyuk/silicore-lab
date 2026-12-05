# Consolidated Multi-Subsystem Read-Only Audit Findings

Baseline (pre-edit):
- `npx tsc --noEmit`: exit 0
- `npx vitest run`: 28 files, 152 tests passed
- `npx vite build`: exit 0

---

## A. Reported Live-Test Findings (Verified)

### A1. `Serial.print(58.0, 1)` dropping `.0` (and related print/println/String paths)
- `src/sim/cpu/ArduinoCppEngine.ts:45-58` (`formatSerialVal`): `if (Number.isInteger(v))` runs before decimal-digit formatting. In JS, `Number.isInteger(58.0)` is `true`, so `Serial.print(58.0, 1)` returns `"58"` instead of `"58.0"`, and `Serial.print(58.0, 2)` hits `fmtOrDigits === 2` (`BIN`) and outputs `"111010"`.
- `parseNum` (`ArduinoCppEngine.ts:128-135`) and `Number` eval (`2775`) convert float literals like `58.0` into plain JS numbers, discarding AST/variable float-ness (`float x = 58.0; Serial.println(x)` -> `"58\n"` instead of `"58.00\n"`).
- Callers affected: `String(v, d)` (`1195`), `Serial`/`Serial1`/`Serial2`/`HardwareSerial` (`1235-1244, 2160`), `BluetoothSerial` (`1687-1693`).
- Same `!Number.isInteger(v)` / missing format arg / missing `cstr` bugs in:
  - `LiquidCrystal_I2C.prototype.print` (`1360-1370`, also lacks `println` and `HEX`/`BIN`/`OCT` support)
  - `Adafruit_SSD1306.prototype.print` / `println` (`2085-2097`: `println(v)` drops 2nd arg)
  - `File.prototype.print` / `println` / `printf` (`1892-1903`) and `LoRa.print` (`1453`).

### A2. `arduino-uno` `GND` pin alias mismatch (`GND` vs `GND1`/`GND2`)
- `src/catalog/mcus.ts:186-187`: `arduino-uno` defines `GND1` and `GND2` (`name: 'GND'`), `arduinoUnoAliases()` (`61-86`) has no `'GND'`/`'GND.1'`/`'GND.2'` mapping. Same `GND1`/`GND2` pattern on `arduino-nano` (296-297), `arduino-mega` (393-396), `arduino-leonardo` (604-605), `esp32-devkit` (763), `esp32-s3` (839), `rpi-pico` (1060-1063), `rpi-pico-w` (1138-1141).
- `src/utils/diagramConverter.ts:66-91`: `fromWokwiDiagramJson` splits `uno:GND` verbatim into `{ partId: 'uno', pinId: 'GND' }` without alias resolution.
- `src/components/canvas/WorkbenchCanvas.tsx:544-552, 1005-1007, 1628-1629`: `pinWorldMap` only keys `${part.id}:${pin.id}`; `uno:GND` returns `undefined`, dropping wire rendering and DMM probe rendering.
- `src/sim/circuit/NetlistBuilder.ts:236-237, 317, 640-647, 762`: `FALLBACK_PINS['arduino-uno']` uses `GND`/`GND2` (inconsistent with `mcus.ts`), and `buildNetlist` treats `uno:GND` as an uncatalogued phantom `passive` pin in an isolated net instead of resolving `pinAliases` / `name` / `GND.1`.
- `src/components/instruments/MultimeterOverlay.tsx:26-66`: lacks pin alias resolution, so continuity (`sameNet`) between `uno:GND` and `uno:GND1` is `false`.

---

## B. CPU & Interpreter Findings (`src/sim/cpu/`, `src/sim/SimulationEngine.ts`)

1. **`formatPrintf` & `char` literal printing (`ArduinoCppEngine.ts:60-126, 216-217, 1205-1214`)**:
   - `%04d` on `-5` outputs `"00-5"` instead of `"-005"`; `-` and `+` flags ignored; `%lld`/`%lu` mishandles double `l` length modifier.
   - Single-quoted `'A'` tokenized as `num("65")`, so `Serial.print('A')` prints `"65"` instead of `"A"`.
   - `snprintf` returns truncated length instead of untruncated length, and writes `buf[0]=0` when `maxLen===0`.
2. **Integer division & math (`ArduinoCppEngine.ts:1028-1048, 2886, 2981, 3107`)**:
   - `int a = 5 / 2;` yields `2.5` (no integer division truncation or integer variable coercion).
   - `round()` missing from `setupBuiltins()` (returns `0`).
3. **C++ parser & interpreter edge cases (`ArduinoCppEngine.ts`)**:
   - Preprocessor (`140-160`): `#define PIN 13 // comment` embeds `// comment` in expansion; `#if 0 ... #endif` not skipped; macro regex replaces inside strings; function-like macros unstripped.
   - Number suffixes (`224`): `1000UL` / `100L` / `10U` fail tokenization.
   - Hex + `e-` (`225-234`): `0x1e-1` tokenizes as single token -> `30` instead of `29`.
   - Parser EOF guard (`588, 679`): `parseInitializer` / `parseSwitch` infinite loop on missing `}`.
   - `switch` `default:` before `case` (`2737-2745`): matches `default` immediately before checking later `case`.
   - `++`/`--` (`2840-2865`): fails on `a[0]++`, `obj.x++`, `(*p)++`.
   - `sizeof` (`3088-3089`): hardcoded to `4`, breaking `sizeof(arr) / sizeof(arr[0])`.
   - `char s[4] = {'a','b','c',0}` (`2618-2620`): missing `__isCharBuf = true`.
   - `String` methods & indexing (`2910, 2986-3016`): `s[0] == 'a'` compares `"a" == 97` (`false`); missing `substring`, `indexOf`, `charAt`, `startsWith`, `endsWith`, `replace`, `equals`, `concat`.
   - Struct/class arrays & array fields in structs (`2497-2506, 2612-2636`).
   - `typedef`, local `enum`, global `enum State s = IDLE;` (`341-345, 500-503, 525, 624`).
   - Default function params & overloading (`505-519, 949`).
   - Casts `(unsigned int)-1`, `(int8_t)300`, `(char)65 + 1` (`2788-2804`).
   - `Wire.write("Hi")` / `Wire.write(buf, len)` / `SPI.transfer(buf, count)` (`1159, 1187`).
   - `load()` / `reset()` stale `structs`, `classes`, `functions`, `ledcChannels` (`928-981`).
4. **MicroPython (`MicroPythonEngine.ts`)**:
   - Block scoping (`750, 823-827`): `execBlock` creates `Object.create(env)` and `Assign` writes to child scope, discarding `while`/`for`/`if` mutations to outer vars (`x = 0; while x < 3: x = x + 1` loops forever!).
   - Tokenization (`34-65`): `0x`, `0b`, `0o`, `1e-3`, `b"..."` fail; string escapes `\n`/`\r`/`\t` turn into literal `n`/`r`/`t`.
   - Bitwise ops (`66-151`): `&`, `|`, `^`, `~`, `<<`, `>>` tokenized but not parsed.
   - Inline `#` comments on `if`/`elif`/`while`/`for` (`21, 256-296`): `if x > 0: # c` falls back to `True`!
   - Slicing `arr[1:3]` & negative indexing `arr[-1]` (`140-143, 829-835, 968-973`).
   - F-strings (`878-895`): `:02x`, `:04d`, `:b`, colons inside expressions.
   - `print(..., end="")` kwargs dropped (`995`), `print(True)` -> `"true"`, `sorted([10,2,1])` lexicographic, `range(..., 0)` infinite loop (`563-594`).
   - `Pin(..., Pin.PULL_UP)` doesn't set `pinModes`; `PWM.freq` overwrites method with number; `ADC(0)` on Pico/ESP8266; `SPI.write(buf)`/`read()`; `UART.readline()`; `def` non-numeric defaults (`437-532, 731-735`).
5. **Hardware Pin Mapping & Runtime Sync (`ArduinoCppEngine.ts`, `AvrRuntime.ts`, `Rp2040Runtime.ts`, `McuRuntimeManager.ts`, `SimulationEngine.ts`)**:
   - `ArduinoCppEngine.getPinOutputs()` (`3162-3165`): maps `D0..D7` onto `A0..A7` and `A0..A7` onto `'0'..'7'`, clobbering pin outputs!
   - `LED_BUILTIN` hardcoded to `13` (`ArduinoCppEngine.ts:1097`) instead of `specs.pinAliases['LED_BUILTIN']`.
   - Stale `pinValues` / `pwmDuty` overrides subsequent `pinMode(INPUT)` / `digitalWrite()` (`ArduinoCppEngine.ts:3144-3159`, `MicroPythonEngine.ts:1149-1160`).
   - `analogWrite()` (`1017-1024`) scales by `specs.pwmBits` (breaking `analogWrite(pin, 255)` on 16-bit ESP32/Pico/STM32) and wraps negative values; `analogRead()` (`1010-1016`) lacks `[0, max]` clamp (ESP8266).
   - `attachInterrupt` `LOW` mode (`String(0) !== 'LOW'`), initial baseline ignoring `INPUT_PULLUP`, and `pendingIsr` blocked during `delay()` (`1093, 2300-2389`).
   - `AvrRuntime.getPinOutputs()` (`683-698`) + `SimulationEngine.collectMcuPinDrives()` (`473-500`): `'ANALOG'` falls into `else`, shorting AVR analog pins to 0V through 25Ω!
   - `AvrRuntime.ts` (`434-439, 523-550`): ATtiny85 registers `D0..D5` instead of `PB0..PB5`; Uno `SDA`/`SCL` missing from `pinMap`; `buildPwmTable()` hardcoded to ATmega328P for Mega/ATtiny85.
   - `Rp2040Runtime` + `McuRuntimeManager.load()` (`McuRuntimeManager.ts:248`, `Rp2040Runtime.ts:215-217, 351`): `load()` calls `reset()`, wiping `rp2040.flash` and vector table; `getPinOutputs()` omits `INPUT_PULLUP`.
   - `INPUT`/`ANALOG` pins report `pinStates[pin].voltage = 0`, shadowing real MNA `node.voltage` in `WorkbenchCanvas.tsx`, `MultimeterOverlay.tsx`, `SiliconInspectorPanel.tsx`, and `AutoGrader.ts`.

---

## C. Catalog, Pins, `diagramConverter.ts`, `WorkbenchCanvas.tsx`, Templates

1. **`arduino-uno` `A4`/`A5` aliased to `SDA`/`SCL` (`mcus.ts:74-75`)**: `arduino-uno` has separate `A4/A5` and `SDA/SCL` pins, but aliases redirect `A4->SDA`, `A5->SCL`.
2. **`arduino-leonardo` broken SPI & I2C aliases (`mcus.ts:542, 558-563, 572-613`)**: `D14..D17` don't exist in `pins`; `SDA`/`SCL` redirect to `D2`/`D3` despite dedicated `SDA`/`SCL` pins.
3. **`teensy-41` numeric alias collision (`mcus.ts:1332-1334`)**: `0..17` overwritten by `A0..A17` instead of `D0..D17`.
4. **`NetlistBuilder.ts` `FALLBACK_PINS` (`229-382`)**: widespread key/pin mismatches vs catalog.
5. **`diagramConverter.ts` (`52-91`)**: lacks Wokwi part-type translation (`wokwi-*`), Wokwi `attrs.value` -> `resistanceOhm`, and pin-ID canonicalization (`uno:GND`, `uno:GND.1`, `uno:3.3V`, `uno:13`, `resistor:1/2`, `led:C`, `pushbutton:1.l`, etc.).
6. **`WorkbenchCanvas.tsx` (`544-552, 1005-1007, 1628-1629`)**: `pinWorldMap` requires exact `${part.id}:${pin.id}` without alias resolution.
7. **`src/templates/projects.ts`**:
   - `esp32-wifi-http-iot` (`1590, 1592`) and `uno-hc05-solar-battery-lab` (`1874`): use `resistance` instead of `resistanceOhm`, `temperature` instead of `tempC`.
   - `uno-ultrasonic-oled-buzzer` (`218`) and `mega-stepper-encoder` (`670, 726, 742`): hit `Serial.print(..., 1)` `.0` bug.

---

## D. Circuit Solver, ERC, Logic/Timer Physics, & Buses

1. **`CircuitSolver.ts`**:
   - Direct short (`a === k`) silently ignored by `pushSource`/`pushResistor` (`1017-1045`) and missed by `detectShorts()` (`1737-1791`).
   - Potentiometer/slide-pot `rawPos > 1 ? rawPos / 100 : rawPos` discontinuity at `1%` (`1185-1192`; also `SensorDevices.ts:581`, `HardwareSvgAssets.tsx:755`).
   - MCU `VIN`/`5V`/`3V3` stamped as stiff `0.05Ω` sources (`1137-1143`) causing false `ERC001`/`ERC006` when powering `uno:VIN` from 9V battery; unwired MCU `GND` phantom-shorted via `refNet` (`1132`).
   - Stale `__refNet` cached in `SolverPersistentState` across `updateCircuit()` (`1645-1656` vs `510`).
   - Isolated subcircuits without path to single `refNet` overwritten with `floatingNoise` and zeroed (`668-693, 1663-1725`).
   - Battery SoC drains while charging (`827-853`); TP4056 + battery triggers false `ERC006` (`938-963`); cold-start supply lookup order-dependent (`1329-1377, 1482-1485`).
   - BJT saturation latch-up & missing BJT/MOSFET `BranchTelemetry` (`555-636, 751-786, 1639`).
   - `stm32-bluepill`/`blackpill` quiescent load stamped on `5V` instead of `3V3` (`1147-1153`).
   - Negative-referenced source `s.a === refNet` records `0` instead of `-s.v` (`937`).
   - `buzzer-piezo` & `servo-sg90`/`mg996r` type mismatches (`1459, 1578`).
   - `ntc-thermistor` reads `attrs.temperature` instead of `attrs.tempC` (`1212`).
2. **`ErcChecker.ts`**:
   - `rpi-pico`/`rpi-pico-w` excluded from `MCU_TYPE` (`34, 237, 277, 465`).
   - `fuse-500ma` (`category: 'power'`) triggers false `ERC005` (`290-318`).
   - `ERC003` false positives on floating nets & `RAW` pin; false negatives on non-MCU parts (`198-225`).
   - `ERC007` misses `-5.0V`/`-3.3V` reversed LEDs; `led-rgb`/`led-bargraph` pin selection & `commonAnode` (`125-126, 372-403`).
   - `hasSeriesResistor` misses `GND_2` etc. (`163`).
3. **`LogicAndTimerPhysics.ts`**:
   - BJT/MOSFET `PinDriveSource` conflicts with `CircuitSolver` models; `'pnp-2n2222'` typo vs `'pnp-2n2907'` (`277-316`).
   - `level-shifter-4ch` shorts LV/HV via `100Ω` and oscillates (`CircuitSolver:1569-1576`, `LogicAndTimerPhysics:363-381`).
   - `ic-555` ignores `CV` and `GND` offset (`408-445`).
   - Relay floating `IN` oscillates (`320-335`, `CircuitSolver:1517-1522`).
   - `ic-74hc595` clock shifts while `MR` active LOW (`192-195`).
   - `rotary-encoder` reads `attrs.steps` instead of `attrs.position` (`339-341`).
4. **`src/sim/bus/*`**:
   - `SpiBusRouter` (`298-324`) & `ProtocolRecorder` (`182-185`): generic SPI pin names fail to match MCU board pin IDs (`D10..D13`, `GPIO..`, `GP..`, `PA..`), `mfrc522-rfid` `'SDA'` CS missing, `nrf24l01` `'CE'` before `'CSN'`, `can-mcp2515` `'SI'`/`'SO'` missing; `Mfrc522Model.transfer` timing/addr `0`.
   - `I2CBusRouter` (`1443-1484`): omits `esp32-s3` `GPIO8`/`GPIO9` and `leonardo` `D2`/`D3`; skips wiring check when `mcuSclNets.size === 0` (`esp32-s3` always reachable!).
   - `UartBusRouter` (`283, 335-399`): omits `esp32-s3` `GPIO43`/`GPIO44`, skips TX/RX crossover check, leaks `lastGpsEmitNs`/`rxBuffers` across `rebuild()`, hardcodes 1 µs/byte duration.
   - `ProtocolRecorder` (`568, 637`): `recordHttp()` tags `protocol: 'MQTT'`; `exportVcd()` unescaped channel names.
   - `VirtualCommsFabric` (`139, 158-160, 170-180, 376-380`): ESP-NOW MAC collision (`charCodeAt(0)`), LoRa `frequencyMhz`/`bwKhz`, CAN `filterIdHex: '0x000'` drops all frames, RS-485 unrouted, queues/packets leak across `rebuild()`.

---

## E. Peripherals, Instruments, Editor, Worker, `App.tsx`, AutoGrader

1. **`PeripheralCoordinator` (`src/sim/peripherals/index.ts:182-189, 501-511`)**:
   - Wipes all SPI devices every 1 ms when circuit has no I2C devices!
   - `ds18b20Read` checks `'DQ'` instead of `'DATA'` and `temperature` instead of `tempC`.
2. **`SimulationEngine.ts` (`101-108, 151-163, 555-565, 623, 782-795`)**:
   - `water-level-sensor` `SIG` pin never driven (`556`).
   - `buzzer-piezo` checks `'+'`/`'1'` instead of `'VCC'`/`'SIG'`/`'GND'` (`782-795`).
   - `ic-555` scope probe uses `'THRES'` instead of `'THR'` (`623`, `App.tsx:169`).
   - `updateCircuit()` destroys & recreates `PeripheralCoordinator` on drag/color edits after solving with stale peripherals.
   - `reset()` omits `lastStepperStepPin` and `serialSeq`.
3. **`SensorDevices.ts` (`517-520, 671-686, 917-929`)**:
   - `joystick-2axis` `(0, 0)` scale bug -> `2.5V` overlay instead of `0V`.
   - `SensorBank.rebuild()` leaks `pirHold`.
   - `keypadShorts()` emits `R0..R3`/`C0..C3` instead of `R1..R4`/`C1..C4`.
4. **`DisplayDevices.ts` (`907-922`)**:
   - `SevenSegmentDisplay.setNumber()` sets DP on `pos + 1` instead of `pos`.
5. **Instruments & Signal Math**:
   - `MultimeterOverlay.tsx` (`26-45, 76-77`) & `SiliconInspectorPanel.tsx` (`199-202`): `pinStates` `0V` shadows `node.voltage`; missing alias resolution; NTC `tempC` vs `temperature`.
   - `SerialMonitorPanel.tsx` (`116, 263-266, 427-429`): Plotter regex parses `-22` in `"DHT-22: 24.5"`; `__ALL__` baud mismatch uses `mcuIds[0]` and leaves `\n`.
   - `LogicAnalyzerPanel.tsx` (`295, 325`) & `signalMath.ts` (`191-200`): `triggerCh` stale on 16->8 switch; VCD missing `#samples[0].timeNs`.
   - `OscilloscopePanel.tsx` (`69-75`): `frozen` HOLD state persists across project loads.
6. **Editor, Worker & AutoGrader**:
   - `CodeEditorPanel.tsx` (`140-181`) & `App.tsx` (`1115-1120`): loading template with same filename sets `codeDirty = true`.
   - `DiagramJsonPanel.tsx` (`37-42, 91-103`): stale `dirty` draft persists across template switch / canvas edit.
   - `simWorker.ts` (`100-103`): `setAmbientTemp` doesn't update sensors or re-solve.
   - `AutoGrader.ts` (`71-87, 120-126`): raw `pinId` lookup without `pinAliases`, `pinStates` `0V` shadows `node.voltage`.
