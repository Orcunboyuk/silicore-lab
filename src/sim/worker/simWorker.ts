import { SimulationEngine } from '../SimulationEngine';
import { runAutoGraderScenario } from '../grader/AutoGrader';
import {
  serializeSnapshot,
  type WorkerCommand,
  type WorkerEvent,
} from './workerProtocol';

const engine = new SimulationEngine();
let loopTimer: ReturnType<typeof setInterval> | null = null;
let lastTickMs = 0;

function emit(event: WorkerEvent): void {
  self.postMessage(event);
}

function pushSnapshot(): void {
  emit({ type: 'snapshot', payload: serializeSnapshot(engine.getSnapshot()) });
}

function stopLoop(): void {
  if (loopTimer !== null) {
    clearInterval(loopTimer);
    loopTimer = null;
  }
}

function startLoop(): void {
  if (loopTimer !== null) return;
  lastTickMs = performance.now();
  // ~30 FPS throttled state delta stream to Main Thread (keeps physics smooth with low UI GC pressure)
  loopTimer = setInterval(() => {
    if (!engine.running || engine.paused) return;
    const now = performance.now();
    const realMs = Math.min(50, Math.max(8, now - lastTickMs));
    lastTickMs = now;
    const simNs = realMs * 1_000_000 * engine.speedMultiplier;
    engine.step(simNs);
    pushSnapshot();
  }, 33);
}

self.onmessage = (ev: MessageEvent<WorkerCommand>) => {
  const cmd = ev.data;
  try {
    switch (cmd.type) {
      case 'load': {
        stopLoop();
        const diagnostics = engine.load({
          parts: cmd.parts,
          wires: cmd.wires,
          files: cmd.files,
          filesByMcu: cmd.filesByMcu,
        });
        emit({ type: 'compiled', diagnostics });
        const hasCompileErrors = diagnostics.some((d) => d.severity === 'error');
        if (cmd.autoStart && !hasCompileErrors) {
          engine.start();
          startLoop();
        }
        pushSnapshot();
        break;
      }
      case 'start': {
        const snap = engine.getSnapshot();
        if (snap.compileDiagnostics.some((d) => d.severity === 'error')) {
          pushSnapshot();
          break;
        }
        engine.start();
        startLoop();
        pushSnapshot();
        break;
      }
      case 'pause':
        engine.pause();
        pushSnapshot();
        break;
      case 'stop':
        stopLoop();
        engine.stop();
        pushSnapshot();
        break;
      case 'reset':
        engine.reset();
        pushSnapshot();
        break;
      case 'step':
        engine.step(cmd.dtNs);
        pushSnapshot();
        break;
      case 'setSpeed':
        engine.speedMultiplier = cmd.speed;
        pushSnapshot();
        break;
      case 'setStrictPhysics':
        engine.strictPhysics = cmd.strict;
        pushSnapshot();
        break;
      case 'setAmbientTemp':
        engine.setAmbientTemp(cmd.tempC);
        pushSnapshot();
        break;
      case 'setPartAttrs':
        engine.setPartAttrs(cmd.partId, cmd.attrs);
        pushSnapshot();
        break;
      case 'updateCircuit':
        engine.updateCircuit(cmd.parts, cmd.wires);
        pushSnapshot();
        break;
      case 'serialRx':
        engine.pushSerialRx(cmd.partId, cmd.text);
        pushSnapshot();
        break;
      case 'setProbes':
        engine.setProbes(cmd.logicProbes, cmd.scopeProbes);
        break;
      case 'runGrader': {
        try {
          const result = runAutoGraderScenario(
            cmd.parts,
            cmd.wires,
            cmd.files,
            cmd.scenario,
            cmd.filesByMcu,
          );
          emit({ type: 'graderResult', requestId: cmd.requestId, result });
        } catch (err) {
          emit({
            type: 'graderError',
            requestId: cmd.requestId,
            message: err instanceof Error ? err.message : String(err),
          });
        }
        break;
      }
    }
  } catch (err) {
    emit({
      type: 'error',
      message: err instanceof Error ? err.message : String(err),
    });
  }
};
