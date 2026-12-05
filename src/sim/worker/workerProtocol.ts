import type {
  AutoGraderResult,
  AutoGraderScenario,
  BranchTelemetry,
  CompileDiagnostic,
  ComponentRuntimeVisual,
  DecodedProtocolFrame,
  ElectricalNode,
  ErcDiagnostic,
  LogicSample,
  McuTelemetry,
  OscilloscopeSample,
  PlacedComponent,
  ProjectFile,
  SerialEntry,
  SimStateSnapshot,
  VirtualPacketEvent,
  WireConnection,
} from '../../types/simulator';
import type { ProbePinRef } from '../SimulationEngine';

export interface SerializedVisual extends Omit<ComponentRuntimeVisual, 'pixels'> {
  pixels?: number[];
}

export interface SerializedSnapshot {
  running: boolean;
  paused: boolean;
  speedMultiplier: number;
  simTimeNs: number;
  ambientTempC: number;
  strictPhysics: boolean;
  nodes: [string, ElectricalNode][];
  branches: [string, BranchTelemetry][];
  erc: ErcDiagnostic[];
  mcuTelemetry: [string, McuTelemetry][];
  visuals: [string, SerializedVisual][];
  serialLines: SerialEntry[];
  protocolFrames: DecodedProtocolFrame[];
  virtualPackets: VirtualPacketEvent[];
  logicSamples: LogicSample[];
  scopeSamples: OscilloscopeSample[];
  totalPowerMw: number;
  totalCurrentMa: number;
  compileDiagnostics: CompileDiagnostic[];
  sdFiles?: SimStateSnapshot['sdFiles'];
}

export type WorkerCommand =
  | {
      type: 'load';
      parts: PlacedComponent[];
      wires: WireConnection[];
      files: ProjectFile[];
      filesByMcu?: Record<string, ProjectFile[]>;
      autoStart?: boolean;
    }
  | { type: 'start' }
  | { type: 'pause' }
  | { type: 'stop' }
  | { type: 'reset' }
  | { type: 'step'; dtNs: number }
  | { type: 'setSpeed'; speed: number }
  | { type: 'setStrictPhysics'; strict: boolean }
  | { type: 'setAmbientTemp'; tempC: number }
  | { type: 'setPartAttrs'; partId: string; attrs: Record<string, string | number | boolean> }
  | { type: 'updateCircuit'; parts: PlacedComponent[]; wires: WireConnection[] }
  | { type: 'serialRx'; partId: string; text: string }
  | { type: 'setProbes'; logicProbes: ProbePinRef[]; scopeProbes: ProbePinRef[] }
  | {
      type: 'runGrader';
      requestId: string;
      parts: PlacedComponent[];
      wires: WireConnection[];
      files: ProjectFile[];
      filesByMcu?: Record<string, ProjectFile[]>;
      scenario: AutoGraderScenario;
    };

export type WorkerEvent =
  | { type: 'snapshot'; payload: SerializedSnapshot }
  | { type: 'compiled'; diagnostics: CompileDiagnostic[] }
  | { type: 'graderResult'; requestId: string; result: AutoGraderResult }
  | { type: 'graderError'; requestId: string; message: string }
  | { type: 'error'; message: string };

export function serializeSnapshot(snap: SimStateSnapshot): SerializedSnapshot {
  const visuals: [string, SerializedVisual][] = [];
  for (const [k, v] of snap.visuals) {
    const { pixels, ...rest } = v;
    visuals.push([
      k,
      {
        ...rest,
        pixels: pixels ? Array.from(pixels) : undefined,
      },
    ]);
  }
  return {
    running: snap.running,
    paused: snap.paused,
    speedMultiplier: snap.speedMultiplier,
    simTimeNs: snap.simTimeNs,
    ambientTempC: snap.ambientTempC,
    strictPhysics: snap.strictPhysics,
    nodes: Array.from(snap.nodes.entries()),
    branches: Array.from(snap.branches.entries()),
    erc: snap.erc,
    mcuTelemetry: Array.from(snap.mcuTelemetry.entries()),
    visuals,
    serialLines: snap.serialLines,
    protocolFrames: snap.protocolFrames,
    virtualPackets: snap.virtualPackets,
    logicSamples: snap.logicSamples,
    scopeSamples: snap.scopeSamples,
    totalPowerMw: snap.totalPowerMw,
    totalCurrentMa: snap.totalCurrentMa,
    compileDiagnostics: snap.compileDiagnostics,
    sdFiles: snap.sdFiles,
  };
}

export function deserializeSnapshot(raw: SerializedSnapshot): SimStateSnapshot {
  const visuals = new Map<string, ComponentRuntimeVisual>();
  for (const [k, v] of raw.visuals) {
    const { pixels, ...rest } = v;
    visuals.set(k, {
      ...rest,
      pixels: pixels ? new Uint8ClampedArray(pixels) : undefined,
    });
  }
  return {
    running: raw.running,
    paused: raw.paused,
    speedMultiplier: raw.speedMultiplier,
    simTimeNs: raw.simTimeNs,
    ambientTempC: raw.ambientTempC,
    strictPhysics: raw.strictPhysics,
    nodes: new Map(raw.nodes),
    branches: new Map(raw.branches),
    erc: raw.erc,
    mcuTelemetry: new Map(raw.mcuTelemetry),
    visuals,
    serialLines: raw.serialLines,
    protocolFrames: raw.protocolFrames,
    virtualPackets: raw.virtualPackets,
    logicSamples: raw.logicSamples,
    scopeSamples: raw.scopeSamples,
    totalPowerMw: raw.totalPowerMw,
    totalCurrentMa: raw.totalCurrentMa,
    compileDiagnostics: raw.compileDiagnostics,
    sdFiles: raw.sdFiles ?? [],
  };
}
