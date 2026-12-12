import { CATALOG_BY_TYPE } from '../catalog';
import type { ComponentDefinition, McuSpecs } from '../types/catalog';
import type {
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
} from '../types/simulator';
import { ProtocolRecorder } from './bus/ProtocolRecorder';
import {
  CircuitSolver,
  buildNetlist,
  createSolverState,
  pinKey,
  runErcCheck,
  stepDiscreteLogicAndTimers,
  type NetlistResult,
  type PinDriveSource,
  type SolverPersistentState,
} from './circuit';
import { McuRuntimeManager } from './cpu';
import { PeripheralCoordinator } from './peripherals';

export interface ProbePinRef {
  partId: string;
  pinId: string;
}

export interface SimulationLoadInput {
  parts: PlacedComponent[];
  wires: WireConnection[];
  files: ProjectFile[];
  filesByMcu?: Record<string, ProjectFile[]>;
}

const DEFAULT_SCOPE_PROBES: ProbePinRef[] = [];
const DEFAULT_LOGIC_PROBES: ProbePinRef[] = [];

export class SimulationEngine {
  private parts: PlacedComponent[] = [];
  private wires: WireConnection[] = [];
  private files: ProjectFile[] = [];
  private filesByMcu: Record<string, ProjectFile[]> = {};

  private readonly mcus = new Map<string, McuRuntimeManager>();
  private readonly recorder = new ProtocolRecorder({
    logicCapacity: 4000,
    scopeCapacity: 2000,
    frameCapacity: 500,
  });
  private solverState: SolverPersistentState = createSolverState();
  private readonly solver = new CircuitSolver(this.solverState);
  private netlist: NetlistResult = buildNetlist([], [], CATALOG_BY_TYPE);
  private peripherals: PeripheralCoordinator | null = null;

  private lastNodes = new Map<string, ElectricalNode>();
  private lastBranches = new Map<string, BranchTelemetry>();
  private lastPinVoltages = new Map<string, number>();
  private lastMcuPinCurrentsMa = new Map<string, number>();
  private lastMcuPackageCurrentsMa = new Map<string, number>();
  private lastErc: ErcDiagnostic[] = [];
  private compileDiagnostics: CompileDiagnostic[] = [];
  private serialLines: SerialEntry[] = [];
  private serialSeq = 0;

  private logicProbes: ProbePinRef[] = [...DEFAULT_LOGIC_PROBES];
  private scopeProbes: ProbePinRef[] = [...DEFAULT_SCOPE_PROBES];

  public running = false;
  public paused = false;
  public speedMultiplier = 1;
  public simTimeNs = 0;
  public ambientTempC = 25;
  public strictPhysics = true;
  private totalPowerMw = 0;
  private totalCurrentMa = 0;
  private sampleCounter = 0;

  public load(input: SimulationLoadInput): CompileDiagnostic[] {
    this.parts = input.parts.map((p) => ({ ...p, attrs: { ...p.attrs } }));
    this.wires = input.wires.map((w) => ({ ...w }));
    this.files = input.files.map((f) => ({ ...f }));
    this.filesByMcu = input.filesByMcu ? { ...input.filesByMcu } : {};

    this.resetInternalState();
    this.rebuildTopologyAndMcus();
    return this.compileDiagnostics;
  }

  public updateCircuit(parts: PlacedComponent[], wires: WireConnection[]): void {
    this.parts = parts.map((p) => ({ ...p, attrs: { ...p.attrs } }));
    this.wires = wires.map((w) => ({ ...w }));
    this.netlist = buildNetlist(this.parts, this.wires, CATALOG_BY_TYPE);
    this.syncMcuRoster();
    this.solveOneElectricalSlice(1e-3);
    this.rebuildPeripherals();
    this.peripherals?.sensors.update(this.simTimeNs, 0);
    this.solveOneElectricalSlice(1e-3);
  }

  public setAmbientTemp(tempC: number): void {
    this.ambientTempC = tempC;
    this.peripherals?.sensors.update(this.simTimeNs, 0);
    this.solveOneElectricalSlice(1e-4);
  }

  public setPartAttrs(partId: string, attrs: Record<string, string | number | boolean>): void {
    const idx = this.parts.findIndex((p) => p.id === partId);
    if (idx < 0) return;
    const wasPowered = this.parts[idx].attrs.powered !== false;
    Object.assign(this.parts[idx].attrs, attrs);
    const isNowPowered = this.parts[idx].attrs.powered !== false;
    // Cold boot (power-on reset) when a powered-off MCU is switched back ON
    if (!wasPowered && isNowPowered) {
      this.mcus.get(partId)?.reset();
    }
    if (this.peripherals) {
      const comp = this.peripherals.env.components.find((c) => c.id === partId);
      if (comp && comp !== this.parts[idx]) {
        Object.assign(comp.attrs, attrs);
      }
      this.peripherals.sensors.update(this.simTimeNs, 0);
    }
    this.solveOneElectricalSlice(1e-4);
  }

  public setProbes(logicProbes: ProbePinRef[], scopeProbes: ProbePinRef[]): void {
    this.logicProbes = logicProbes.slice(0, 16);
    this.scopeProbes = scopeProbes.slice(0, 4);
  }

  public pushSerialRx(partId: string, text: string): void {
    const target = partId ? this.mcus.get(partId) : this.mcus.values().next().value;
    if (!target) return;
    target.pushSerialRx(text);
    this.pushSerialEntry(target.partId, 'rx', text);
  }

  public start(): void {
    this.running = true;
    this.paused = false;
  }

  public pause(): void {
    this.paused = true;
  }

  public stop(): void {
    this.running = false;
    this.paused = false;
    this.reset();
  }

  public reset(): void {
    this.lastStepperStepPin.clear();
    this.simTimeNs = 0;
    this.sampleCounter = 0;
    this.serialLines = [];
    this.serialSeq = 0;
    this.recorder.clear();
    this.solverState = createSolverState();
    this.solver.state = this.solverState;
    for (const mcu of this.mcus.values()) {
      mcu.reset();
    }
    this.peripherals?.rebuild();
    this.solveOneElectricalSlice(1e-3);
  }

  public step(dtNs: number): void {
    const totalNs = Math.max(1000, Math.round(dtNs));
    const maxSliceNs = 1_000_000; // 1 ms max deterministic sub-slice
    let remaining = totalNs;

    while (remaining > 0) {
      const sliceNs = Math.min(remaining, maxSliceNs);
      const sliceSec = sliceNs / 1e9;
      this.simTimeNs += sliceNs;

      const logicDrives = stepDiscreteLogicAndTimers(
        this.parts,
        this.netlist,
        this.lastPinVoltages,
        sliceSec,
        this.solverState,
        this.simTimeNs,
        CATALOG_BY_TYPE
      );

      for (const [mcuId, mcu] of this.mcus) {
        const mcuPart = this.parts.find((p) => p.id === mcuId);
        if (mcuPart?.attrs.powered === false || mcuPart?.attrs.mcuRunning === false) {
          continue;
        }
        const externalPins = this.collectExternalPinsForMcu(mcuId, mcu.specs);
        const hooks = this.peripherals
          ? this.peripherals.hooksFor(mcuId)
          : this.createFallbackHooks(mcuId);
        const wrappedHooks = {
          ...hooks,
          onSerialTx: (text: string, usbOnly?: boolean) => {
            if (!usbOnly) hooks.onSerialTx(text);
            this.pushSerialEntry(mcuId, 'tx', text);
          },
          registerSoftUartRx: (rxPin: string, onRx: (text: string) => void) => {
            const list = (this.softUartRxRegistry.get(mcuId) ?? []).filter((h) => h.rxPin !== rxPin);
            list.push({ rxPin, onRx });
            this.softUartRxRegistry.set(mcuId, list);
            this.peripherals?.uart.registerSoftUartRx(mcuId, rxPin, onRx);
          },
        };
        mcu.stepTimeNs(sliceNs, externalPins, wrappedHooks);
      }

      const mcuDrives = this.collectMcuPinDrives();
      const sensorDrives = this.collectSensorPinDrives();
      const combinedDrives = new Map<string, PinDriveSource>(logicDrives);
      for (const [k, v] of sensorDrives) {
        if (!combinedDrives.has(k)) combinedDrives.set(k, v);
      }
      for (const [k, v] of mcuDrives) {
        combinedDrives.set(k, v);
      }

      const solved = this.solver.solve(this.parts, this.netlist, CATALOG_BY_TYPE, {
        dtSec: sliceSec,
        ambientTempC: this.ambientTempC,
        strictPhysics: this.strictPhysics,
        simTimeNs: this.simTimeNs,
        pinDrives: combinedDrives,
        state: this.solverState,
      });

      this.lastNodes = solved.nodes;
      this.lastBranches = solved.branches;
      this.lastPinVoltages = solved.pinVoltages;
      this.lastMcuPinCurrentsMa = solved.mcuPinCurrentsMa ?? new Map();
      this.lastMcuPackageCurrentsMa = solved.mcuPackageCurrentsMa ?? new Map();
      this.totalCurrentMa = solved.totalCurrentMa;
      this.totalPowerMw = solved.totalPowerMw;

      if (this.peripherals) {
        this.detectStepperStepPulses(solved.pinVoltages);
        this.detectDcMotorDrive(solved.pinVoltages);
        this.peripherals.updateNodes(solved.nodes);
        this.peripherals.tick(sliceNs);
      }

      this.captureWaveforms();
      this.sampleCounter += 1;
      remaining -= sliceNs;
    }

    this.lastErc = runErcCheck(
      this.netlist,
      {
        nodes: this.lastNodes,
        branches: this.lastBranches,
        pinVoltages: this.lastPinVoltages,
        mcuPinCurrentsMa: this.lastMcuPinCurrentsMa,
        mcuPackageCurrentsMa: this.lastMcuPackageCurrentsMa,
        state: this.solverState,
        totalCurrentMa: this.totalCurrentMa,
        totalPowerMw: this.totalPowerMw,
      },
      this.parts,
      CATALOG_BY_TYPE
    );
  }

  public getSnapshot(): SimStateSnapshot {
    const mcuTelemetry = new Map<string, McuTelemetry>();
    for (const [id, mcu] of this.mcus) {
      const mcuPart = this.parts.find((p) => p.id === id);
      const isPowered = mcuPart?.attrs.powered !== false;
      const isMcuRunning = mcuPart?.attrs.mcuRunning !== false;
      const tel = mcu.getTelemetry();
      if (!isPowered || !isMcuRunning) {
        tel.running = false;
      }
      if (!isPowered) {
        for (const st of Object.values(tel.pinStates)) {
          st.digitalOut = false;
          st.pwmDuty = 0;
          st.pwmFreqHz = 0;
          st.voltage = 0;
          st.currentMa = 0;
          st.logicLevel = 'Z';
        }
      }
      if (this.peripherals && isPowered) {
        const i2c = this.peripherals.i2c(id);
        if (i2c) tel.i2cScanAddrs = i2c.scan(false);
      }
      // Hydrate non-driven MCU pin states (INPUT / INPUT_PULLUP / ANALOG) from live driven MNA node voltages
      if (isPowered) {
        const ioV = mcu.specs.ioVoltage || 5;
        for (const [pinName, st] of Object.entries(tel.pinStates)) {
          if (st.digitalOut) continue;
          const canonical = mcu.specs.pinAliases[pinName] ?? pinName;
          const netId = this.netlist.pinToNet.get(pinKey(id, canonical)) ?? this.netlist.pinToNet.get(pinKey(id, pinName));
          const node = netId ? this.lastNodes.get(netId) : undefined;
          if (!node || node.isFloating) continue;
          const v = this.lastPinVoltages.get(pinKey(id, canonical)) ?? this.lastPinVoltages.get(pinKey(id, pinName));
          if (v !== undefined) {
            st.voltage = v;
            st.logicLevel = v >= ioV * 0.5 ? 1 : v <= ioV * 0.25 ? 0 : 'Z';
          }
        }
      }
      mcuTelemetry.set(id, tel);
    }

    const visuals = this.buildMergedVisuals();
    return {
      running: this.running,
      paused: this.paused,
      speedMultiplier: this.speedMultiplier,
      simTimeNs: this.simTimeNs,
      ambientTempC: this.ambientTempC,
      strictPhysics: this.strictPhysics,
      nodes: this.lastNodes,
      branches: this.lastBranches,
      erc: this.lastErc,
      mcuTelemetry,
      visuals,
      serialLines: [...this.serialLines],
      protocolFrames: this.recorder.protocolFrames,
      virtualPackets: this.peripherals ? this.peripherals.packets() : [],
      logicSamples: this.recorder.logicSamples,
      scopeSamples: this.recorder.scopeSamples,
      totalPowerMw: this.totalPowerMw,
      totalCurrentMa: this.totalCurrentMa,
      compileDiagnostics: [...this.compileDiagnostics],
      sdFiles: this.peripherals ? this.peripherals.listSdFiles() : [],
    };
  }

  private lastStepperStepPin = new Map<string, boolean>();
  private softUartRxRegistry = new Map<string, Array<{ rxPin: string; onRx: (text: string) => void }>>();

  private detectStepperStepPulses(pinVoltages: Map<string, number>): void {
    if (!this.peripherals) return;
    for (const part of this.parts) {
      if (!part.type.includes('stepper-nema17')) continue;
      const stepV = pinVoltages.get(pinKey(part.id, 'STEP')) ?? 0;
      const dirV = pinVoltages.get(pinKey(part.id, 'DIR')) ?? 0;
      const enV = pinVoltages.get(pinKey(part.id, 'ENABLE')) ?? 0;
      const high = stepV > 2.0;
      const prev = this.lastStepperStepPin.get(part.id) ?? false;
      this.lastStepperStepPin.set(part.id, high);
      if (!prev && high && enV < 2.0) {
        this.peripherals.actuators.steppers.step(part.id, dirV > 1.5 ? 1 : -1);
      }
    }
  }

  private detectDcMotorDrive(pinVoltages: Map<string, number>): void {
    if (!this.peripherals) return;
    for (const part of this.parts) {
      if (part.type !== 'dc-motor-l298n') continue;
      const vcc = pinVoltages.get(pinKey(part.id, 'VCC')) ?? 0;
      const gnd = pinVoltages.get(pinKey(part.id, 'GND')) ?? 0;
      const in1 = pinVoltages.get(pinKey(part.id, 'IN1')) ?? 0;
      const in2 = pinVoltages.get(pinKey(part.id, 'IN2')) ?? 0;
      const enaNetId = this.netlist.pinToNet.get(pinKey(part.id, 'ENA'));
      const enaNode = enaNetId ? this.lastNodes.get(enaNetId) : undefined;
      const ioRef = Math.max(3.3, this.peripherals.env.ioVoltage || 5);
      // Mechanical motor inertia averages PWM duty cycle; check if an MCU PWM pin drives ENA
      let pwmDutyFromMcu: number | undefined;
      if (enaNetId) {
        const netPins = this.netlist.nets.get(enaNetId) ?? [];
        for (const ep of netPins) {
          const rt = this.mcus.get(ep.partId);
          if (!rt) continue;
          const ps = rt.getTelemetry().pinStates[ep.pinId];
          if (ps?.mode === 'PWM' && typeof ps.pwmDuty === 'number') {
            pwmDutyFromMcu = ps.pwmDuty;
            break;
          }
        }
      }
      const duty =
        pwmDutyFromMcu !== undefined
          ? Math.min(1, Math.max(0, pwmDutyFromMcu))
          : enaNode && !enaNode.isFloating
            ? Math.min(1, Math.max(0, enaNode.voltage / ioRef))
            : 1;
      let dir: -1 | 0 | 1 = 0;
      let rpm = 0;
      if (vcc - gnd >= 3.0) {
        if (in1 > 2.0 && in2 <= 2.0) {
          dir = 1;
          rpm = Math.round(duty * 1200);
        } else if (in2 > 2.0 && in1 <= 2.0) {
          dir = -1;
          rpm = Math.round(duty * 1200);
        }
      }
      this.peripherals.actuators.motors.set(part.id, rpm, dir);
    }
  }

  private resetInternalState(): void {
    this.lastStepperStepPin.clear();
    this.softUartRxRegistry.clear();
    this.simTimeNs = 0;
    this.sampleCounter = 0;
    this.serialLines = [];
    this.serialSeq = 0;
    this.compileDiagnostics = [];
    this.recorder.clear();
    this.solverState = createSolverState();
    this.solver.state = this.solverState;
    this.mcus.clear();
  }

  private rebuildTopologyAndMcus(): void {
    this.netlist = buildNetlist(this.parts, this.wires, CATALOG_BY_TYPE);
    this.compileDiagnostics = [];
    this.syncMcuRoster(false);

    for (const [mcuId, mcu] of this.mcus) {
      const mcuFiles = this.resolveFilesForMcu(mcuId);
      const diags = mcu.load(mcuFiles, mcu.specs);
      this.compileDiagnostics.push(...diags);
    }

    this.autoAssignDefaultProbes();
    this.solveOneElectricalSlice(1e-3);
    this.rebuildPeripherals();
    this.peripherals?.sensors.update(this.simTimeNs, 0);
    this.solveOneElectricalSlice(1e-3);
  }

  private syncMcuRoster(autoLoadNew = true): void {
    const activeIds = new Set<string>();
    for (const part of this.parts) {
      const def = CATALOG_BY_TYPE.get(part.type);
      if (!def?.mcu) continue;
      activeIds.add(part.id);
      if (!this.mcus.has(part.id)) {
        const mgr = new McuRuntimeManager(part.id, def.mcu);
        if (autoLoadNew) {
          const diags = mgr.load(this.resolveFilesForMcu(part.id), def.mcu);
          this.compileDiagnostics.push(...diags);
        }
        this.mcus.set(part.id, mgr);
      }
    }
    for (const id of Array.from(this.mcus.keys())) {
      if (!activeIds.has(id)) this.mcus.delete(id);
    }
  }

  private resolveFilesForMcu(mcuId: string): ProjectFile[] {
    if (this.filesByMcu[mcuId]?.length) return this.filesByMcu[mcuId];
    const perBoardFile = this.files.filter(
      (f) => f.name.startsWith(`${mcuId}/`) || f.name.startsWith(`${mcuId}_`)
    );
    if (perBoardFile.length) return perBoardFile;
    // Root (unprefixed) files belong ONLY to the first MCU on the workbench.
    // Additional MCUs without their own prefixed folder/file stay blank instead of cloning MCU #1's firmware.
    const mcuIds = this.parts
      .filter((p) => Boolean(CATALOG_BY_TYPE.get(p.type)?.mcu))
      .map((p) => p.id);
    if (mcuIds.length > 1 && mcuIds[0] !== mcuId) {
      return [];
    }
    const otherMcuPrefixes = mcuIds
      .filter((id) => id !== mcuId)
      .flatMap((id) => [`${id}/`, `${id}_`]);
    return this.files.filter(
      (f) =>
        f.language !== 'json' &&
        !otherMcuPrefixes.some((pref) => f.name.startsWith(pref))
    );
  }

  private rebuildPeripherals(): void {
    const firstMcu = this.mcus.values().next().value as McuRuntimeManager | undefined;
    const ioVoltage = firstMcu?.specs.ioVoltage ?? 5;
    const runtimes = new Map<string, { pushSerialRx(text: string): void }>();
    for (const [id, mgr] of this.mcus) {
      runtimes.set(id, { pushSerialRx: (text) => mgr.pushSerialRx(text) });
    }
    this.peripherals = new PeripheralCoordinator({
      components: this.parts,
      nodes: this.lastNodes,
      recorder: this.recorder,
      nowNs: () => this.simTimeNs,
      ambientTempC: () => this.ambientTempC,
      ioVoltage,
      mcuPartIds: Array.from(this.mcus.keys()),
      runtimes,
    });
    this.peripherals.rebuild();
    // Replay SoftwareSerial RX handlers so live wire edits never kill SoftwareSerial reception
    for (const [mcuId, list] of this.softUartRxRegistry) {
      for (const h of list) {
        this.peripherals.uart.registerSoftUartRx(mcuId, h.rxPin, h.onRx);
      }
    }
  }

  private solveOneElectricalSlice(dtSec: number): void {
    const logicDrives = stepDiscreteLogicAndTimers(
      this.parts,
      this.netlist,
      this.lastPinVoltages,
      dtSec,
      this.solverState,
      this.simTimeNs,
      CATALOG_BY_TYPE
    );
    const mcuDrives = this.collectMcuPinDrives();
    const sensorDrives = this.collectSensorPinDrives();
    for (const [k, v] of sensorDrives) if (!logicDrives.has(k)) logicDrives.set(k, v);
    for (const [k, v] of mcuDrives) logicDrives.set(k, v);

    const solved = this.solver.solve(this.parts, this.netlist, CATALOG_BY_TYPE, {
      dtSec,
      ambientTempC: this.ambientTempC,
      strictPhysics: this.strictPhysics,
      simTimeNs: this.simTimeNs,
      pinDrives: logicDrives,
      state: this.solverState,
    });
    this.lastNodes = solved.nodes;
    this.lastBranches = solved.branches;
    this.lastPinVoltages = solved.pinVoltages;
    this.lastMcuPinCurrentsMa = solved.mcuPinCurrentsMa ?? new Map();
    this.lastMcuPackageCurrentsMa = solved.mcuPackageCurrentsMa ?? new Map();
    this.totalCurrentMa = solved.totalCurrentMa;
    this.totalPowerMw = solved.totalPowerMw;
    this.peripherals?.updateNodes(solved.nodes);
    this.lastErc = runErcCheck(this.netlist, solved, this.parts, CATALOG_BY_TYPE);
  }

  private collectExternalPinsForMcu(mcuId: string, specs: McuSpecs): Map<string, number> {
    const map = new Map<string, number>();
    const def = this.findDefForPart(mcuId);
    if (!def) return map;
    for (const pin of def.pins) {
      const v = this.lastPinVoltages.get(pinKey(mcuId, pin.id));
      if (v !== undefined) map.set(pin.id, v);
    }
    for (const [alias, canonical] of Object.entries(specs.pinAliases)) {
      const v = map.get(canonical);
      if (v !== undefined) map.set(alias, v);
    }
    return map;
  }

  private collectMcuPinDrives(): Map<string, PinDriveSource> {
    const drives = new Map<string, PinDriveSource>();
    for (const [mcuId, mcu] of this.mcus) {
      const mcuPart = this.parts.find((p) => p.id === mcuId);
      if (mcuPart?.attrs.powered === false) continue;
      const outputs = mcu.getPinOutputs();
      for (const [pinId, state] of outputs) {
        const canonical = mcu.specs.pinAliases[pinId] ?? pinId;
        const key = pinKey(mcuId, canonical);
        if (state.mode === 'INPUT' || state.mode === 'ANALOG') {
          if (!drives.has(key)) {
            drives.set(key, { voltage: 0, resistanceOhm: 1e8, mode: 'highz' });
          }
        } else if (state.mode === 'INPUT_PULLUP') {
          drives.set(key, {
            voltage: mcu.specs.ioVoltage,
            resistanceOhm: 35_000,
            mode: 'pullup',
            label: `${mcuId}.${canonical}`,
          });
        } else if (state.mode === 'PWM') {
          drives.set(key, {
            voltage: mcu.specs.ioVoltage,
            resistanceOhm: 25,
            mode: 'pwm',
            duty: state.pwmDuty,
            freqHz: state.pwmFreqHz,
            label: `${mcuId}.${canonical}`,
          });
        } else {
          drives.set(key, {
            voltage: state.voltage,
            resistanceOhm: 25,
            mode: 'voltage',
            label: `${mcuId}.${canonical}`,
          });
        }
      }
    }
    return drives;
  }

  private collectSensorPinDrives(): Map<string, PinDriveSource> {
    const drives = new Map<string, PinDriveSource>();
    if (!this.peripherals) return drives;

    for (const part of this.parts) {
      const t = part.type.toLowerCase();
      if (
        t === 'potentiometer' ||
        t === 'slide-pot' ||
        t === 'ldr' ||
        t.includes('ntc') ||
        t.includes('thermistor') ||
        t.includes('rotary-encoder')
      ) {
        continue;
      }
      const def = CATALOG_BY_TYPE.get(part.type);
      if (!def) continue;
      const ioV = def.electrical?.nominalVoltage ?? 5;

      // Require valid VCC & GND power for active sensor modules before driving analog/digital outputs
      if (this.lastNodes.size > 0) {
        const vccPin = def.pins.find((p) => /^(vcc|vdd|5v|3v3|vin)$/i.test(p.id));
        if (vccPin) {
          const vccKey = pinKey(part.id, vccPin.id);
          const vccNet = this.netlist.pinToNet.get(vccKey);
          const vccNode = vccNet ? this.lastNodes.get(vccNet) : undefined;
          const vVcc = this.lastPinVoltages.get(vccKey) ?? 0;
          if (!vccNode || vccNode.isFloating) continue;
          const gndPin = def.pins.find((p) => p.type === 'gnd' || /^(gnd|vss|0v)$/i.test(p.id));
          if (gndPin) {
            const gndKey = pinKey(part.id, gndPin.id);
            const gndNet = this.netlist.pinToNet.get(gndKey);
            const gndNode = gndNet ? this.lastNodes.get(gndNet) : undefined;
            const gndPinCount = gndNet ? (this.netlist.nets.get(gndNet)?.length ?? 0) : 0;
            const vGnd = this.lastPinVoltages.get(gndKey) ?? 0;
            if (!gndNode || gndNode.isFloating || gndPinCount <= 1 || vVcc - vGnd <= 2.0) continue;
          } else if (vVcc <= 2.0) {
            continue;
          }
        }
      }

      if (t.includes('mcp4725')) {
        const dacV = this.peripherals.dacVoltage(part.id);
        if (dacV !== undefined) {
          drives.set(pinKey(part.id, 'VOUT'), {
            voltage: dacV,
            resistanceOhm: 100,
            mode: 'voltage',
            label: `${part.id}.VOUT`,
          });
        }
        continue;
      }

      if (t.includes('joystick')) {
        const rawX = Number(part.attrs.x ?? 512);
        const rawY = Number(part.attrs.y ?? 512);
        const isNormalized =
          rawX < 0 ||
          rawY < 0 ||
          (rawX > -1 && rawX < 1 && rawX !== 0) ||
          (rawY > -1 && rawY < 1 && rawY !== 0);
        const vx = isNormalized
          ? ((Math.min(1, Math.max(-1, rawX)) + 1) / 2) * ioV
          : (Math.min(1023, Math.max(0, rawX)) / 1023) * ioV;
        const vy = isNormalized
          ? ((Math.min(1, Math.max(-1, rawY)) + 1) / 2) * ioV
          : (Math.min(1023, Math.max(0, rawY)) / 1023) * ioV;
        const pressed = Boolean(part.attrs.pressed);
        drives.set(pinKey(part.id, 'VRX'), { voltage: vx, resistanceOhm: 100, mode: 'voltage', label: `${part.id}.VRX` });
        drives.set(pinKey(part.id, 'VRY'), { voltage: vy, resistanceOhm: 100, mode: 'voltage', label: `${part.id}.VRY` });
        drives.set(pinKey(part.id, 'SW'), {
          voltage: pressed ? 0 : ioV,
          resistanceOhm: pressed ? 100 : 10_000,
          mode: 'voltage',
          label: `${part.id}.SW`,
        });
        continue;
      }

      const reading = this.peripherals.sensors.get(part.id);
      if (!reading) continue;

      if (reading.analogVoltage !== undefined) {
        const analogPin = def.pins.find((p) => p.id === 'AO' || p.id === 'SIG' || (p.id === 'OUT' && p.type === 'analog'));
        if (analogPin) {
          drives.set(pinKey(part.id, analogPin.id), {
            voltage: reading.analogVoltage,
            resistanceOhm: 100,
            mode: 'voltage',
            label: `${part.id}.${analogPin.id}`,
          });
        }
      }
      if (reading.digitalLevel !== undefined) {
        const digitalPin = def.pins.find((p) => p.id === 'DO' || (p.id === 'OUT' && p.type !== 'analog'));
        if (digitalPin) {
          drives.set(pinKey(part.id, digitalPin.id), {
            voltage: reading.digitalLevel ? ioV : 0,
            resistanceOhm: 100,
            mode: 'voltage',
            label: `${part.id}.${digitalPin.id}`,
          });
        }
      }
    }
    return drives;
  }

  private autoAssignDefaultProbes(): void {
    if (this.logicProbes.length > 0 && this.scopeProbes.length > 0) return;
    const firstMcu = this.parts.find((p) => CATALOG_BY_TYPE.get(p.type)?.mcu);
    if (firstMcu) {
      const def = CATALOG_BY_TYPE.get(firstMcu.type);
      if (def) {
        const wiredPins = new Set<string>();
        for (const w of this.wires) {
          if (w.from.partId === firstMcu.id) wiredPins.add(w.from.pinId);
          if (w.to.partId === firstMcu.id) wiredPins.add(w.to.pinId);
        }
        const digitalPins = def.pins.filter(
          (pin) => pin.type !== 'power' && pin.type !== 'gnd' && pin.type !== 'nc'
        );
        const prioritized = [
          ...digitalPins.filter((pin) => wiredPins.has(pin.id)),
          ...digitalPins.filter((pin) => !wiredPins.has(pin.id)),
        ];
        if (this.logicProbes.length === 0) {
          this.logicProbes = prioritized.slice(0, 8).map((pin) => ({
            partId: firstMcu.id,
            pinId: pin.id,
          }));
        }
        if (this.scopeProbes.length === 0) {
          const analogOrPwm = prioritized.filter(
            (pin) => wiredPins.has(pin.id) || pin.type === 'analog' || pin.pwmCapable || pin.type === 'pwm'
          );
          const pick = analogOrPwm.length ? analogOrPwm : prioritized;
          this.scopeProbes = pick.slice(0, 4).map((pin) => ({
            partId: firstMcu.id,
            pinId: pin.id,
          }));
        }
        return;
      }
    }
    // Pure analog / 555 fallback probes
    const timer = this.parts.find((p) => p.type === 'ic-555');
    if (timer && this.scopeProbes.length === 0) {
      const timerDef = CATALOG_BY_TYPE.get(timer.type);
      const thrPin = timerDef?.pins.some((p) => p.id === 'THR') ? 'THR' : 'THRES';
      this.scopeProbes = [
        { partId: timer.id, pinId: 'OUT' },
        { partId: timer.id, pinId: thrPin },
        { partId: timer.id, pinId: 'TRIG' },
        { partId: timer.id, pinId: 'VCC' },
      ];
    }
  }

  private captureWaveforms(): void {
    if (this.logicProbes.length > 0) {
      let mask = 0;
      for (let i = 0; i < Math.min(16, this.logicProbes.length); i++) {
        const probe = this.logicProbes[i];
        const v = this.lastPinVoltages.get(pinKey(probe.partId, probe.pinId)) ?? 0;
        if (v >= 2.0) mask |= 1 << i;
      }
      this.recorder.recordLogic(this.simTimeNs, mask);
    }

    if (this.scopeProbes.length > 0) {
      const ch: [number, number, number, number] = [0, 0, 0, 0];
      for (let i = 0; i < Math.min(4, this.scopeProbes.length); i++) {
        const probe = this.scopeProbes[i];
        ch[i] = this.lastPinVoltages.get(pinKey(probe.partId, probe.pinId)) ?? 0;
      }
      this.recorder.recordScope(this.simTimeNs, ch);
    }
  }

  private buildMergedVisuals(): Map<string, ComponentRuntimeVisual> {
    const visuals = this.peripherals ? this.peripherals.visuals() : new Map<string, ComponentRuntimeVisual>();

    for (const part of this.parts) {
      const branch = this.lastBranches.get(part.id);
      if (part.type === 'led') {
        const color = String(part.attrs.color ?? 'red');
        const currentMa = branch?.currentMa ?? 0;
        const burned = branch?.burnedOut ?? false;
        const brightness = burned ? 0 : Math.min(1, Math.max(0, currentMa / 18));
        visuals.set(part.id, {
          partId: part.id,
          leds: [{ color, brightness, burned }],
          tempC: branch?.tempC ?? this.ambientTempC,
          smoke: burned || (branch?.stressed ?? false),
        });
      } else if (part.type === 'led-rgb') {
        const burned = branch?.burnedOut ?? false;
        const commonAnode = Boolean(part.attrs.commonAnode);
        const comNetId = this.netlist.pinToNet.get(pinKey(part.id, 'COM'));
        const comNode = comNetId ? this.lastNodes.get(comNetId) : undefined;
        const vCom = comNode?.voltage ?? 0;
        const chBrightness = (pinId: string, vf: number): number => {
          if (burned || !comNode || comNode.isFloating) return 0;
          const pNetId = this.netlist.pinToNet.get(pinKey(part.id, pinId));
          const pNode = pNetId ? this.lastNodes.get(pNetId) : undefined;
          if (!pNode || pNode.isFloating) return 0;
          const dv = commonAnode ? vCom - pNode.voltage : pNode.voltage - vCom;
          return Math.min(1, Math.max(0, (dv - vf * 0.8) / 1.2));
        };
        visuals.set(part.id, {
          partId: part.id,
          leds: [
            { color: '#ef4444', brightness: chBrightness('R', 1.85), burned },
            { color: '#22c55e', brightness: chBrightness('G', 2.1), burned },
            { color: '#3b82f6', brightness: chBrightness('B', 3.0), burned },
          ],
          tempC: branch?.tempC ?? this.ambientTempC,
          smoke: burned || (branch?.stressed ?? false),
        });
      } else if (part.type === 'led-bargraph') {
        const burned = branch?.burnedOut ?? false;
        const comNetId = this.netlist.pinToNet.get(pinKey(part.id, 'COM'));
        const comNode = comNetId ? this.lastNodes.get(comNetId) : undefined;
        const vCom = comNode?.voltage ?? 0;
        const leds = Array.from({ length: 10 }, (_, idx) => {
          const pNetId = this.netlist.pinToNet.get(pinKey(part.id, `A${idx + 1}`));
          const pNode = pNetId ? this.lastNodes.get(pNetId) : undefined;
          const connected = !burned && Boolean(comNode && !comNode.isFloating && pNode && !pNode.isFloating);
          const brightness = connected
            ? Math.min(1, Math.max(0, (pNode!.voltage - vCom - 1.4) / 1.4))
            : 0;
          const color = idx >= 8 ? '#ef4444' : idx >= 6 ? '#eab308' : '#22c55e';
          return { color, brightness, burned };
        });
        visuals.set(part.id, {
          partId: part.id,
          leds,
          tempC: branch?.tempC ?? this.ambientTempC,
          smoke: burned || (branch?.stressed ?? false),
        });
      } else if (part.type === 'seven-seg-1' || part.type === 'seven-seg-4') {
        const burned = branch?.burnedOut ?? false;
        const commonAnode = Boolean(part.attrs.commonAnode);
        const segIds = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'DP'];
        const cur = visuals.get(part.id) ?? { partId: part.id };
        if (part.type === 'seven-seg-1') {
          const comNetId = this.netlist.pinToNet.get(pinKey(part.id, 'COM'));
          const comNode = comNetId ? this.lastNodes.get(comNetId) : undefined;
          const vCom = comNode?.voltage ?? 0;
          let mask = 0;
          for (let idx = 0; idx < segIds.length; idx++) {
            const pNetId = this.netlist.pinToNet.get(pinKey(part.id, segIds[idx]));
            const pNode = pNetId ? this.lastNodes.get(pNetId) : undefined;
            if (!burned && comNode && !comNode.isFloating && pNode && !pNode.isFloating) {
              const dv = commonAnode ? vCom - pNode.voltage : pNode.voltage - vCom;
              if (dv > 1.4) mask |= 1 << idx;
            }
          }
          visuals.set(part.id, { ...cur, partId: part.id, segments: [mask] });
        } else {
          const digitMasks = [0, 0, 0, 0];
          for (let d = 0; d < 4; d++) {
            const dNetId = this.netlist.pinToNet.get(pinKey(part.id, `D${d + 1}`));
            const dNode = dNetId ? this.lastNodes.get(dNetId) : undefined;
            if (burned || !dNode || dNode.isFloating) continue;
            const vDig = dNode.voltage;
            let mask = 0;
            for (let idx = 0; idx < segIds.length; idx++) {
              const pNetId = this.netlist.pinToNet.get(pinKey(part.id, segIds[idx]));
              const pNode = pNetId ? this.lastNodes.get(pNetId) : undefined;
              if (pNode && !pNode.isFloating) {
                const dv = commonAnode ? vDig - pNode.voltage : pNode.voltage - vDig;
                if (dv > 1.4) mask |= 1 << idx;
              }
            }
            digitMasks[d] = mask;
          }
          visuals.set(part.id, {
            ...cur,
            partId: part.id,
            segments: digitMasks,
            tempC: branch?.tempC ?? this.ambientTempC,
            smoke: burned || (branch?.stressed ?? false),
          });
        }
      } else if (part.type === 'laser-ky008') {
        const vs = this.lastPinVoltages.get(pinKey(part.id, 'S')) ?? 0;
        const vg = this.lastPinVoltages.get(pinKey(part.id, 'GND')) ?? 0;
        const brightness = Math.min(1, Math.max(0, (vs - vg - 1.8) / 1.5));
        visuals.set(part.id, {
          partId: part.id,
          leds: [{ color: '#ef4444', brightness }],
          tempC: branch?.tempC ?? this.ambientTempC,
        });
      } else if (part.type === 'fuse-500ma') {
        const blown = branch?.burnedOut ?? false;
        visuals.set(part.id, {
          partId: part.id,
          textOverlay: blown ? 'BLOWN' : `${Number(part.attrs.ratingMa ?? 500)}mA`,
          smoke: blown,
          tempC: branch?.tempC ?? this.ambientTempC,
        });
      } else if (part.type.startsWith('battery-')) {
        const soc = Number(this.solverState.logicStates.get(`${part.id}:batSoc`) ?? part.attrs.socPct ?? 100);
        const ocv = Number(this.solverState.logicStates.get(`${part.id}:batOcv`) ?? 0);
        visuals.set(part.id, {
          partId: part.id,
          textOverlay: ocv > 0 ? `${ocv.toFixed(2)}V ${soc.toFixed(0)}%` : `${soc.toFixed(0)}%`,
          tempC: branch?.tempC ?? this.ambientTempC,
        });
      } else if (part.type === 'solar-panel-6v') {
        const irr = Number(part.attrs.irradianceWm2 ?? 800);
        visuals.set(part.id, {
          partId: part.id,
          textOverlay: `${irr.toFixed(0)} W/m²`,
          tempC: branch?.tempC ?? this.ambientTempC,
        });
      } else if (part.type === 'tp4056-charger') {
        const vin = (this.lastPinVoltages.get(pinKey(part.id, 'IN+')) ?? 0) - (this.lastPinVoltages.get(pinKey(part.id, 'IN-')) ?? 0);
        visuals.set(part.id, {
          partId: part.id,
          textOverlay: vin > 4.25 ? 'CHRG 4.2V' : 'BAT OUT',
          tempC: branch?.tempC ?? this.ambientTempC,
        });
      } else if (part.type === 'logic-probe') {
        const inNetId = this.netlist.pinToNet.get(pinKey(part.id, 'IN'));
        const inNode = inNetId ? this.lastNodes.get(inNetId) : undefined;
        const gndNetId = this.netlist.pinToNet.get(pinKey(part.id, 'GND'));
        const gndNode = gndNetId ? this.lastNodes.get(gndNetId) : undefined;
        const vGnd = gndNode && !gndNode.isFloating ? gndNode.voltage : 0;
        const floating = !inNode || inNode.isFloating;
        const dv = floating ? 0 : inNode.voltage - vGnd;
        const stateText = floating ? 'Hi-Z' : dv >= 2.0 ? `HIGH (${dv.toFixed(1)}V)` : dv <= 0.8 ? `LOW (${dv.toFixed(1)}V)` : `MID (${dv.toFixed(1)}V)`;
        const color = floating ? '#94a3b8' : dv >= 2.0 ? '#22c55e' : dv <= 0.8 ? '#38bdf8' : '#eab308';
        visuals.set(part.id, {
          partId: part.id,
          leds: [{ color, brightness: floating ? 0.15 : 1 }],
          textOverlay: stateText,
        });
      } else if (part.type === 'relay-1ch' || part.type === 'relay-4ch') {
        const relayClosed = Boolean(
          this.solverState.logicStates.get(`${part.id}:relayClosed`) ??
            this.solverState.logicStates.get(`${part.id}:relayClosed1`),
        );
        const cur = visuals.get(part.id) ?? { partId: part.id };
        visuals.set(part.id, { ...cur, partId: part.id, relayClosed });
      } else if (part.type === 'buzzer-piezo') {
        const existing = visuals.get(part.id);
        if (!existing?.buzzerActive) {
          const vs = this.lastPinVoltages.get(pinKey(part.id, 'SIG'));
          const vg = this.lastPinVoltages.get(pinKey(part.id, 'GND')) ?? this.lastPinVoltages.get(pinKey(part.id, '-')) ?? this.lastPinVoltages.get(pinKey(part.id, '2')) ?? 0;
          const va = vs ?? this.lastPinVoltages.get(pinKey(part.id, '+')) ?? this.lastPinVoltages.get(pinKey(part.id, '1')) ?? 0;
          const diff = Math.abs(va - vg);
          if (diff > 2.2) {
            visuals.set(part.id, {
              partId: part.id,
              buzzerActive: true,
              buzzerFreqHz: existing?.buzzerFreqHz || 2000,
            });
          }
        }
      } else if (branch?.burnedOut || branch?.stressed) {
        const cur = visuals.get(part.id) ?? { partId: part.id };
        visuals.set(part.id, {
          ...cur,
          tempC: branch.tempC,
          smoke: branch.burnedOut || branch.stressed,
        });
      }
    }

    return visuals;
  }

  private findDefForPart(partId: string): ComponentDefinition | undefined {
    const part = this.parts.find((p) => p.id === partId);
    return part ? CATALOG_BY_TYPE.get(part.type) : undefined;
  }

  private pushSerialEntry(partId: string, dir: 'tx' | 'rx', text: string): void {
    this.serialSeq += 1;
    this.serialLines.push({
      id: this.serialSeq,
      timeMs: Math.round((this.simTimeNs / 1e6) * 100) / 100,
      partId,
      dir,
      text,
    });
    if (this.serialLines.length > 600) {
      this.serialLines.splice(0, this.serialLines.length - 600);
    }
  }

  private createFallbackHooks(mcuId: string) {
    return {
      onSerialTx: (text: string) => this.pushSerialEntry(mcuId, 'tx', text),
      i2cBeginTransmission: () => false,
      i2cWriteByte: () => false,
      i2cEndTransmission: () => false,
      i2cRequestFrom: () => [],
      i2cScan: () => [],
      spiTransfer: () => 0,
      oneWireReset: () => false,
      oneWireTransfer: (_p: string, _tx: number[], rxLen: number) => new Array<number>(rxLen).fill(0),
      dhtRead: () => ({ tempC: 0, humidity: 0, ok: false }),
      ultrasonicTrigger: () => 0,
      hx711Read: () => 0,
      irReceive: () => null,
      neoPixelShow: () => {},
      toneChange: () => {},
      servoWrite: () => {},
    };
  }
}
