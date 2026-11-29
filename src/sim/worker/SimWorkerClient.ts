import type {
  AutoGraderResult,
  AutoGraderScenario,
  CompileDiagnostic,
  PlacedComponent,
  ProjectFile,
  SimStateSnapshot,
  WireConnection,
} from '../../types/simulator';
import { SimulationEngine, type ProbePinRef } from '../SimulationEngine';
import { runAutoGraderScenario } from '../grader/AutoGrader';
import {
  deserializeSnapshot,
  type WorkerCommand,
  type WorkerEvent,
} from './workerProtocol';

export class SimWorkerClient {
  private worker: Worker | null = null;
  private fallbackEngine: SimulationEngine | null = null;
  private fallbackTimer: ReturnType<typeof setInterval> | null = null;

  private readonly snapshotListeners = new Set<(snap: SimStateSnapshot) => void>();
  private readonly compileListeners = new Set<(diags: CompileDiagnostic[]) => void>();
  private readonly graderResolvers = new Map<string, (res: AutoGraderResult) => void>();

  constructor() {
    if (typeof Worker !== 'undefined') {
      try {
        this.worker = new Worker(new URL('./simWorker.ts', import.meta.url), {
          type: 'module',
        });
        this.worker.onmessage = (ev: MessageEvent<WorkerEvent>) => {
          const msg = ev.data;
          if (msg.type === 'snapshot') {
            const snap = deserializeSnapshot(msg.payload);
            this.snapshotListeners.forEach((cb) => cb(snap));
          } else if (msg.type === 'compiled') {
            this.compileListeners.forEach((cb) => cb(msg.diagnostics));
          } else if (msg.type === 'graderResult') {
            const resolve = this.graderResolvers.get(msg.requestId);
            if (resolve) {
              this.graderResolvers.delete(msg.requestId);
              resolve(msg.result);
            }
          }
        };
      } catch {
        this.fallbackEngine = new SimulationEngine();
      }
    } else {
      this.fallbackEngine = new SimulationEngine();
    }
  }

  public onSnapshot(cb: (snap: SimStateSnapshot) => void): () => void {
    this.snapshotListeners.add(cb);
    return () => this.snapshotListeners.delete(cb);
  }

  public onCompiled(cb: (diags: CompileDiagnostic[]) => void): () => void {
    this.compileListeners.add(cb);
    return () => this.compileListeners.delete(cb);
  }

  public send(cmd: WorkerCommand): void {
    if (this.worker) {
      this.worker.postMessage(cmd);
      return;
    }
    this.handleFallback(cmd);
  }

  public runGrader(
    parts: PlacedComponent[],
    wires: WireConnection[],
    files: ProjectFile[],
    scenario: AutoGraderScenario
  ): Promise<AutoGraderResult> {
    if (this.worker) {
      const requestId = `grd_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
      return new Promise((resolve) => {
        this.graderResolvers.set(requestId, resolve);
        this.worker!.postMessage({
          type: 'runGrader',
          requestId,
          parts,
          wires,
          files,
          scenario,
        } satisfies WorkerCommand);
      });
    }
    return Promise.resolve(runAutoGraderScenario(parts, wires, files, scenario));
  }

  public dispose(): void {
    if (this.worker) {
      this.worker.terminate();
      this.worker = null;
    }
    if (this.fallbackTimer) {
      clearInterval(this.fallbackTimer);
      this.fallbackTimer = null;
    }
  }

  private emitFallback(): void {
    if (!this.fallbackEngine) return;
    const snap = this.fallbackEngine.getSnapshot();
    this.snapshotListeners.forEach((cb) => cb(snap));
  }

  private handleFallback(cmd: WorkerCommand): void {
    const eng = this.fallbackEngine;
    if (!eng) return;
    switch (cmd.type) {
      case 'load': {
        const diags = eng.load({
          parts: cmd.parts,
          wires: cmd.wires,
          files: cmd.files,
          filesByMcu: cmd.filesByMcu,
        });
        this.compileListeners.forEach((cb) => cb(diags));
        this.emitFallback();
        break;
      }
      case 'start':
        eng.start();
        if (!this.fallbackTimer) {
          this.fallbackTimer = setInterval(() => {
            if (!eng.running || eng.paused) return;
            eng.step(20_000_000 * eng.speedMultiplier);
            this.emitFallback();
          }, 22);
        }
        this.emitFallback();
        break;
      case 'pause':
        eng.pause();
        this.emitFallback();
        break;
      case 'stop':
        if (this.fallbackTimer) {
          clearInterval(this.fallbackTimer);
          this.fallbackTimer = null;
        }
        eng.stop();
        this.emitFallback();
        break;
      case 'reset':
        eng.reset();
        this.emitFallback();
        break;
      case 'step':
        eng.step(cmd.dtNs);
        this.emitFallback();
        break;
      case 'setSpeed':
        eng.speedMultiplier = cmd.speed;
        this.emitFallback();
        break;
      case 'setStrictPhysics':
        eng.strictPhysics = cmd.strict;
        this.emitFallback();
        break;
      case 'setAmbientTemp':
        eng.ambientTempC = cmd.tempC;
        this.emitFallback();
        break;
      case 'setPartAttrs':
        eng.setPartAttrs(cmd.partId, cmd.attrs);
        this.emitFallback();
        break;
      case 'updateCircuit':
        eng.updateCircuit(cmd.parts, cmd.wires);
        this.emitFallback();
        break;
      case 'serialRx':
        eng.pushSerialRx(cmd.partId, cmd.text);
        this.emitFallback();
        break;
      case 'setProbes':
        eng.setProbes(cmd.logicProbes as ProbePinRef[], cmd.scopeProbes as ProbePinRef[]);
        break;
      case 'runGrader': {
        const result = runAutoGraderScenario(cmd.parts, cmd.wires, cmd.files, cmd.scenario);
        const resolve = this.graderResolvers.get(cmd.requestId);
        if (resolve) {
          this.graderResolvers.delete(cmd.requestId);
          resolve(result);
        }
        break;
      }
    }
  }
}
