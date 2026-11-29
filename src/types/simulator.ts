import type { CodeLanguage } from './catalog';

export interface PlacedComponent {
  id: string;
  type: string;
  x: number;
  y: number;
  rotation: 0 | 90 | 180 | 270;
  attrs: Record<string, string | number | boolean>;
  label?: string;
}

export interface WireEndpoint {
  partId: string;
  pinId: string;
}

export interface WireConnection {
  id: string;
  from: WireEndpoint;
  to: WireEndpoint;
  color: string;
  waypoints?: { x: number; y: number }[];
}

export interface ElectricalNode {
  netId: string;
  name: string;
  voltage: number;
  drivenBy: string[];
  totalCurrentMa: number;
  isFloating: boolean;
  hasShortCircuit: boolean;
  hasVoltageConflict: boolean;
  pins: WireEndpoint[];
}

export interface BranchTelemetry {
  partId: string;
  currentMa: number;
  powerMw: number;
  tempC: number;
  stressed: boolean;
  burnedOut: boolean;
  reason?: string;
}

export interface ErcDiagnostic {
  id: string;
  severity: 'error' | 'warning' | 'info';
  code: string;
  messageTr: string;
  messageEn: string;
  partIds: string[];
  netId?: string;
}

export interface PinElectricalState {
  mode: 'INPUT' | 'OUTPUT' | 'INPUT_PULLUP' | 'ANALOG' | 'PWM' | 'PERIPHERAL';
  digitalOut: boolean;
  pwmDuty: number;
  pwmFreqHz: number;
  voltage: number;
  currentMa: number;
  logicLevel: 0 | 1 | 'Z' | 'X';
}

export interface LogicSample {
  timeNs: number;
  channels: number;
}

export interface OscilloscopeSample {
  timeNs: number;
  ch: [number, number, number, number];
}

export interface DecodedProtocolFrame {
  id: string;
  protocol: 'I2C' | 'SPI' | 'UART' | '1-WIRE' | 'NEOPIXEL' | 'PWM' | 'IR';
  startNs: number;
  endNs: number;
  summary: string;
  details: string;
  addr?: number;
  ack?: boolean;
  bytes?: number[];
}

export interface McuTelemetry {
  partId: string;
  arch: string;
  engine: string;
  clockHz: number;
  simTimeNs: number;
  cycleCount: number;
  instructionsPerSec: number;
  pc: number;
  sp: number;
  statusReg: number;
  registers: Record<string, number>;
  flashUsedBytes: number;
  flashTotalBytes: number;
  sramUsedBytes: number;
  sramTotalBytes: number;
  activeInterrupts: string[];
  uartBaud: number;
  i2cScanAddrs: number[];
  running: boolean;
  haltedReason?: string;
  pinStates: Record<string, PinElectricalState>;
}

export interface ComponentRuntimeVisual {
  partId: string;
  leds?: { color: string; brightness: number; burned?: boolean }[];
  pixels?: Uint8ClampedArray;
  pixelWidth?: number;
  pixelHeight?: number;
  lcdLines?: string[];
  lcdBacklight?: boolean;
  lcdCursor?: { row: number; col: number };
  segments?: number[];
  servoAngle?: number;
  stepperAngle?: number;
  stepperSteps?: number;
  motorRpm?: number;
  motorDir?: -1 | 0 | 1;
  relayClosed?: boolean;
  buzzerFreqHz?: number;
  buzzerActive?: boolean;
  tempC?: number;
  smoke?: boolean;
  textOverlay?: string;
  lastRfPacket?: string;
}

export interface SerialEntry {
  id: number;
  timeMs: number;
  partId: string;
  dir: 'tx' | 'rx';
  text: string;
}

export interface CompileDiagnostic {
  line: number;
  column: number;
  severity: 'error' | 'warning' | 'info';
  message: string;
  file: string;
}

export interface ProjectFile {
  name: string;
  language: CodeLanguage | 'json';
  content: string;
  readOnly?: boolean;
}

export interface SimStateSnapshot {
  running: boolean;
  paused: boolean;
  speedMultiplier: number;
  simTimeNs: number;
  ambientTempC: number;
  strictPhysics: boolean;
  nodes: Map<string, ElectricalNode>;
  branches: Map<string, BranchTelemetry>;
  erc: ErcDiagnostic[];
  mcuTelemetry: Map<string, McuTelemetry>;
  visuals: Map<string, ComponentRuntimeVisual>;
  serialLines: SerialEntry[];
  protocolFrames: DecodedProtocolFrame[];
  logicSamples: LogicSample[];
  scopeSamples: OscilloscopeSample[];
  totalPowerMw: number;
  totalCurrentMa: number;
  compileDiagnostics: CompileDiagnostic[];
}
