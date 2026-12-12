/**
 * SILICORE LAB — Multi-Architecture MCU Runtime Manager
 *
 * Central contract shared by every execution engine (real AVR8, real RP2040,
 * Arduino C++ VM and MicroPython VM).  The manager chooses the correct engine
 * for the active language / MCU and normalises telemetry + diagnostics.
 *
 * NOTE: engine files import the interfaces below with `import type`, so the
 * runtime dependency graph stays acyclic (manager -> engines only).
 */

import type { CompileDiagnostic, McuTelemetry, ProjectFile, PinElectricalState } from '../../types/simulator';
import type { CodeLanguage, McuSpecs } from '../../types/catalog';

import { AvrRuntime } from './AvrRuntime';
import { Rp2040Runtime } from './Rp2040Runtime';
import { ArduinoCppEngine } from './ArduinoCppEngine';
import { MicroPythonEngine } from './MicroPythonEngine';

/* -------------------------------------------------------------------------- */
/*  Bus hooks — the only way the CPU layer talks to the rest of the simulator  */
/* -------------------------------------------------------------------------- */

export interface McuBusHooks {
  /** Text emitted on a UART / USB-CDC serial port. */
  onSerialTx(text: string, usbOnly?: boolean): void;

  /* ---- I2C master ---- */
  i2cBeginTransmission(addr: number): boolean;
  i2cWriteByte(addr: number, byte: number): boolean;
  i2cEndTransmission(addr: number): boolean;
  i2cRequestFrom(addr: number, len: number): number[];
  i2cScan(record?: boolean): number[];

  /* ---- SPI master ---- */
  spiTransfer(csPin: string, byte: number): number;

  /* ---- 1-Wire ---- */
  oneWireReset(pin: string): boolean;
  oneWireTransfer(pin: string, txBytes: number[], rxLen: number): number[];

  /* ---- Sensors ---- */
  dhtRead(pin: string, kind: 'DHT11' | 'DHT22'): { tempC: number; humidity: number; ok: boolean };
  /** Returns the echo pulse width in microseconds (0 when nothing is in range). */
  ultrasonicTrigger(trigPin: string, echoPin: string): number;
  hx711Read(doutPin: string, sckPin: string, gain: number): number;
  irReceive(pin: string): { code: number; protocol: string } | null;

  /* ---- Actuators ---- */
  neoPixelShow(pin: string, grbBytes: Uint8Array): void;
  toneChange(pin: string, freqHz: number, active: boolean): void;
  servoWrite(pin: string, angleOrUs: number): void;

  /* ---- Peripherals & Storage extensions ---- */
  tm1637Show?(clkPin: string, dioPin: string, value: number, colon?: boolean): void;
  stepperStep?(pin: string, steps: number): void;
  keypadRead?(): string;
  rfidRead?(): { present: boolean; uid: number[] };
  gpsRead?(): { fix: boolean; lat: number; lng: number; alt: number; speedKmh: number; sats: number };
  ds18b20Read?(pin: string): number;
  sdWrite?(filename: string, content: string, append?: boolean): void;
  sdRead?(filename: string): string | null;

  /* ---- Virtual Comms & Multi-MCU Fabric (LoRa / CAN / RS485 / ESP-NOW / MQTT) ---- */
  loraSend?(freqHz: number, sf: number, bwHz: number, payload: Uint8Array): void;
  loraAvailable?(): number;
  loraRead?(): { payload: Uint8Array; rssi: number; snr: number } | null;
  canSend?(id: number, extended: boolean, data: Uint8Array): boolean;
  canAvailable?(): number;
  canRead?(): { id: number; extended: boolean; data: Uint8Array } | null;
  rs485Send?(dePin: string, data: Uint8Array): void;
  rs485Available?(): number;
  rs485Read?(): number;
  espNowSend?(targetMac: string, data: Uint8Array): boolean;
  espNowRecv?(): { srcMac: string; data: Uint8Array } | null;
  mqttPublish?(topic: string, payload: string): void;
  mqttPoll?(): { topic: string; payload: string } | null;
  wifiConnect?(ssid: string): { connected: boolean; ip: string; rssi: number };
  wifiScan?(): Array<{ ssid: string; rssi: number; channel: number }>;
  httpRequest?(method: string, url: string, body?: string): { status: number; body: string };
  btBegin?(deviceName: string, isMaster?: boolean): void;
  btSetPin?(pin: string): void;
  btConnect?(target?: string): boolean;
  btConnected?(): boolean;
  btDisconnect?(): void;
  btSend?(text: string): void;
  btAvailable?(): number;
  btRead?(): number;
  bleNotify?(name: string, charUuid: string, value: string): void;
  onUartTx?(text: string, port?: number): void;
  onSoftUartTx?(txPin: string, text: string): void;
  registerSoftUartRx?(rxPin: string, onRx: (text: string) => void): void;
}

export interface McuPinOutput {
  mode: PinElectricalState['mode'];
  voltage: number;
  pwmDuty: number;
  pwmFreqHz: number;
  digitalOut: boolean;
}

/* -------------------------------------------------------------------------- */
/*  Engine contract                                                            */
/* -------------------------------------------------------------------------- */

export interface IMcuRuntime {
  /** Compile / load the project files. Returns compile diagnostics (empty == OK). */
  load(files: ProjectFile[], specs: McuSpecs): CompileDiagnostic[];

  /** Reset the MCU (globals re-initialised, EEPROM preserved). */
  reset(): void;

  /** Advance simulated time and execute the program for that slice. */
  stepTimeNs(dtNs: number, externalPinVoltages: Map<string, number>, hooks: McuBusHooks): void;

  /** Current driven state of every pin the firmware touches. */
  getPinOutputs(): Map<string, McuPinOutput>;

  /** Feed bytes into the UART receive FIFO. */
  pushSerialRx(text: string): void;

  /** Snapshot for the Silicon Inspector / register panel. */
  getTelemetry(): McuTelemetry;
}

/* -------------------------------------------------------------------------- */
/*  Helpers                                                                    */
/* -------------------------------------------------------------------------- */

const EMPTY_TELEMETRY = (partId: string, specs: McuSpecs, engine: string): McuTelemetry => ({
  partId,
  arch: specs.arch,
  engine,
  clockHz: specs.clockHz,
  simTimeNs: 0,
  cycleCount: 0,
  instructionsPerSec: 0,
  pc: 0,
  sp: 0,
  statusReg: 0,
  registers: {},
  flashUsedBytes: 0,
  flashTotalBytes: specs.flashBytes,
  sramUsedBytes: 0,
  sramTotalBytes: specs.sramBytes,
  activeInterrupts: [],
  uartBaud: 9600,
  i2cScanAddrs: [],
  running: false,
  haltedReason: 'not loaded',
  pinStates: {},
});

/** Guess the project's primary language from the provided files. */
export function detectLanguage(files: ProjectFile[]): CodeLanguage {
  const code = files.filter((f) => f.language !== 'json');
  const pick = (lang: CodeLanguage) => code.find((f) => f.language === lang);
  if (pick('micropython')) return 'micropython';
  if (pick('avr-asm')) return 'avr-asm';
  if (pick('hex')) return 'hex';
  if (pick('cpp')) return 'cpp';

  // Fall back to the file extension when the language tag is missing.
  for (const f of code) {
    const n = f.name.toLowerCase();
    if (n.endsWith('.py')) return 'micropython';
    if (n.endsWith('.s') || n.endsWith('.asm')) return 'avr-asm';
    if (n.endsWith('.hex') || n.endsWith('.uf2') || n.endsWith('.bin')) return 'hex';
  }
  return 'cpp';
}

/** Factory: instantiate the correct engine for a language / MCU pair. */
export function createMcuRuntime(
  partId: string,
  specs: McuSpecs,
  language: CodeLanguage,
): IMcuRuntime {
  if (language === 'micropython') {
    return new MicroPythonEngine(partId);
  }
  if (language === 'avr-asm') {
    return new AvrRuntime(partId);
  }
  if (language === 'hex') {
    if (specs.executionEngine === 'rp2040js' || specs.arch === 'arm-m0') {
      return new Rp2040Runtime(partId);
    }
    if (specs.executionEngine === 'avr8js' || specs.arch === 'avr') {
      return new AvrRuntime(partId);
    }
    // No native core for this silicon in-browser; the RP2040 core still gives
    // us a real ARMv6-M interpreter for raw binaries.
    return new Rp2040Runtime(partId);
  }
  // Arduino C/C++ sketch — runs on every architecture through the VM.
  return new ArduinoCppEngine(partId);
}

/* -------------------------------------------------------------------------- */
/*  Manager                                                                    */
/* -------------------------------------------------------------------------- */

/**
 * Owns one MCU.  The SimulationManager only ever talks to this object, so the
 * engine can be swapped without touching the rest of the app.
 */
export class McuRuntimeManager implements IMcuRuntime {
  readonly partId: string;
  specs: McuSpecs;
  language: CodeLanguage;
  runtime: IMcuRuntime;
  diagnostics: CompileDiagnostic[] = [];
  /** True once `load()` succeeded and a program is present. */
  loaded = false;

  constructor(partId: string, specs: McuSpecs, language?: CodeLanguage) {
    this.partId = partId;
    this.specs = specs;
    this.language = language ?? 'cpp';
    this.runtime = createMcuRuntime(partId, specs, this.language);
  }

  /** Switch language / engine at runtime (e.g. the user changes the editor tab). */
  setLanguage(language: CodeLanguage): void {
    if (language === this.language) return;
    this.language = language;
    this.runtime = createMcuRuntime(this.partId, this.specs, language);
    this.diagnostics = [];
    this.loaded = false;
  }

  load(files: ProjectFile[], specs: McuSpecs = this.specs): CompileDiagnostic[] {
    this.specs = specs;
    const language = detectLanguage(files);
    if (language !== this.language) {
      this.language = language;
      this.runtime = createMcuRuntime(this.partId, specs, language);
    }
    try {
      this.diagnostics = this.runtime.load(files, specs) ?? [];
    } catch (err) {
      this.diagnostics = [
        {
          line: 1,
          column: 1,
          severity: 'error',
          message: `Runtime load failed: ${err instanceof Error ? err.message : String(err)}`,
          file: files[0]?.name ?? 'sketch',
        },
      ];
    }
    this.loaded = !this.diagnostics.some((d) => d.severity === 'error');
    if (this.loaded) this.runtime.reset();
    return this.diagnostics;
  }

  reset(): void {
    this.runtime.reset();
  }

  stepTimeNs(dtNs: number, externalPinVoltages: Map<string, number>, hooks: McuBusHooks): void {
    if (!this.loaded) return;
    this.runtime.stepTimeNs(dtNs, externalPinVoltages, hooks);
  }

  getPinOutputs(): Map<string, McuPinOutput> {
    return this.runtime.getPinOutputs();
  }

  pushSerialRx(text: string): void {
    this.runtime.pushSerialRx(text);
  }

  getTelemetry(): McuTelemetry {
    const tel = this.runtime.getTelemetry();
    // Normalise + guarantee every field is populated.
    const fallback = EMPTY_TELEMETRY(this.partId, this.specs, this.specs.executionEngine);
    return {
      ...fallback,
      ...tel,
      partId: this.partId,
      arch: tel.arch || this.specs.arch,
      flashTotalBytes: tel.flashTotalBytes || this.specs.flashBytes,
      sramTotalBytes: tel.sramTotalBytes || this.specs.sramBytes,
      running: tel.running && this.loaded,
      registers: { ...tel.registers },
      pinStates: { ...tel.pinStates },
    };
  }
}
