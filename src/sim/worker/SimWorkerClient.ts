import type {
  AutoGraderResult,
  AutoGraderScenario,
  CompileDiagnostic,
  PlacedComponent,
  ProjectFile,
  SimStateSnapshot,
  WireConnection,
} from '../../types/simulator';
import type { ProbePinRef, SimulationEngine } from '../SimulationEngine';
import {
  deserializeSnapshot,
  type WorkerCommand,
  type WorkerEvent,
} from './workerProtocol';

interface GraderDeferred {
  resolve: (res: AutoGraderResult) => void;
  reject: (err: Error) => void;
}

export class SimWorkerClient {
  private worker: Worker | null = null;
  private fallbackEngine: SimulationEngine | null = null;
  private fallbackReadyPromise: Promise<SimulationEngine> | null = null;
  private fallbackTimer: ReturnType<typeof setInterval> | null = null;
  private disposed = false;

  private readonly snapshotListeners = new Set<(snap: SimStateSnapshot) => void>();
  private readonly compileListeners = new Set<(diags: CompileDiagnostic[]) => void>();
  private readonly errorListeners = new Set<(message: string) => void>();
  private readonly graderDeferreds = new Map<string, GraderDeferred>();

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
            const deferred = this.graderDeferreds.get(msg.requestId);
            if (deferred) {
              this.graderDeferreds.delete(msg.requestId);
              deferred.resolve(msg.result);
            }
          } else if (msg.type === 'graderError') {
            const deferred = this.graderDeferreds.get(msg.requestId);
            if (deferred) {
              this.graderDeferreds.delete(msg.requestId);
              deferred.reject(new Error(msg.message));
            }
            this.emitError(msg.message);
          } else if (msg.type === 'error') {
            this.emitError(msg.message);
          }
        };
        this.worker.onerror = (ev: ErrorEvent) => {
          const msg = ev.message || 'Simulation worker crashed';
          this.emitError(msg);
          this.rejectAllGraders(new Error(msg));
        };
      } catch {
        this.initFallbackEngine();
      }
    } else {
      this.initFallbackEngine();
    }
  }

  private initFallbackEngine(): Promise<SimulationEngine> {
    if (this.fallbackEngine) return Promise.resolve(this.fallbackEngine);
    if (!this.fallbackReadyPromise) {
      this.fallbackReadyPromise = import('../SimulationEngine').then(({ SimulationEngine }) => {
        this.fallbackEngine = new SimulationEngine();
        return this.fallbackEngine;
      });
    }
    return this.fallbackReadyPromise;
  }

  private emitError(message: string): void {
    this.errorListeners.forEach((cb) => cb(message));
  }

  private rejectAllGraders(err: Error): void {
    for (const deferred of this.graderDeferreds.values()) {
      deferred.reject(err);
    }
    this.graderDeferreds.clear();
  }

  public onSnapshot(cb: (snap: SimStateSnapshot) => void): () => void {
    this.snapshotListeners.add(cb);
    return () => this.snapshotListeners.delete(cb);
  }

  public onCompiled(cb: (diags: CompileDiagnostic[]) => void): () => void {
    this.compileListeners.add(cb);
    return () => this.compileListeners.delete(cb);
  }

  public onError(cb: (message: string) => void): () => void {
    this.errorListeners.add(cb);
    return () => this.errorListeners.delete(cb);
  }

  public send(cmd: WorkerCommand): void {
    if (this.disposed) return;
    if (this.worker) {
      this.worker.postMessage(cmd);
      return;
    }
    void this.handleFallback(cmd);
  }

  public runGrader(
    parts: PlacedComponent[],
    wires: WireConnection[],
    files: ProjectFile[],
    scenario: AutoGraderScenario,
    filesByMcu?: Record<string, ProjectFile[]>,
  ): Promise<AutoGraderResult> {
    if (this.disposed) {
      return Promise.reject(new Error('SimWorkerClient disposed'));
    }
    if (this.worker) {
      const requestId = `grd_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
      return new Promise((resolve, reject) => {
        this.graderDeferreds.set(requestId, { resolve, reject });
        this.worker!.postMessage({
          type: 'runGrader',
          requestId,
          parts,
          wires,
          files,
          filesByMcu,
          scenario,
        } satisfies WorkerCommand);
      });
    }
    return import('../grader/AutoGrader').then(({ runAutoGraderScenario }) =>
      runAutoGraderScenario(parts, wires, files, scenario, filesByMcu),
    );
  }

  public dispose(): void {
    this.disposed = true;
    this.rejectAllGraders(new Error('SimWorkerClient disposed'));
    if (this.worker) {
      this.worker.terminate();
      this.worker = null;
    }
    if (this.fallbackTimer) {
      clearInterval(this.fallbackTimer);
      this.fallbackTimer = null;
    }
  }

  private stopFallbackLoop(): void {
    if (this.fallbackTimer) {
      clearInterval(this.fallbackTimer);
      this.fallbackTimer = null;
    }
  }

  private startFallbackLoop(eng: SimulationEngine): void {
    if (this.fallbackTimer) return;
    this.fallbackTimer = setInterval(() => {
      if (this.disposed || !eng.running || eng.paused) return;
      eng.step(20_000_000 * eng.speedMultiplier);
      this.emitFallback();
    }, 22);
  }

  private emitFallback(): void {
    if (this.disposed || !this.fallbackEngine) return;
    const snap = this.fallbackEngine.getSnapshot();
    this.snapshotListeners.forEach((cb) => cb(snap));
  }

  private async handleFallback(cmd: WorkerCommand): Promise<void> {
    try {
      const eng = await this.initFallbackEngine();
      if (this.disposed) return;
      switch (cmd.type) {
        case 'load': {
          this.stopFallbackLoop();
          const diags = eng.load({
            parts: cmd.parts,
            wires: cmd.wires,
            files: cmd.files,
            filesByMcu: cmd.filesByMcu,
          });
          this.compileListeners.forEach((cb) => cb(diags));
          const hasCompileErrors = diags.some((d) => d.severity === 'error');
          if (cmd.autoStart && !hasCompileErrors) {
            eng.start();
            this.startFallbackLoop(eng);
          }
          this.emitFallback();
          break;
        }
        case 'start': {
          const snap = eng.getSnapshot();
          if (snap.compileDiagnostics.some((d) => d.severity === 'error')) {
            this.emitFallback();
            break;
          }
          eng.start();
          this.startFallbackLoop(eng);
          this.emitFallback();
          break;
        }
        case 'pause':
          eng.pause();
          this.emitFallback();
          break;
        case 'stop':
          this.stopFallbackLoop();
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
          const { runAutoGraderScenario } = await import('../grader/AutoGrader');
          const result = runAutoGraderScenario(
            cmd.parts,
            cmd.wires,
            cmd.files,
            cmd.scenario,
            cmd.filesByMcu,
          );
          const deferred = this.graderDeferreds.get(cmd.requestId);
          if (deferred) {
            this.graderDeferreds.delete(cmd.requestId);
            deferred.resolve(result);
          }
          break;
        }
      }
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      this.emitError(message);
    }
  }
}
