import type {
  AutoGraderAssertion,
  AutoGraderResult,
  AutoGraderScenario,
  PlacedComponent,
  ProjectFile,
  WireConnection,
} from '../../types/simulator';
import { SimulationEngine } from '../SimulationEngine';
import { resolveCatalogPinId } from '../../catalog/pinAlias';

export function runAutoGraderScenario(
  parts: PlacedComponent[],
  wires: WireConnection[],
  files: ProjectFile[],
  scenario: AutoGraderScenario,
  filesByMcu?: Record<string, ProjectFile[]>
): AutoGraderResult {
  const engine = new SimulationEngine();
  const diags = engine.load({ parts, wires, files, filesByMcu });
  const hasCompileErrors = diags.some((d) => d.severity === 'error');
  if (hasCompileErrors) {
    return {
      scenarioId: scenario.id,
      passed: false,
      score: 0,
      maxScore: 100,
      durationMs: 0,
      checks: [
        {
          assertionId: 'compile',
          passed: false,
          actual: diags.map((d) => `${d.file}:${d.line} ${d.message}`).join('; '),
          expected: '0 compile errors',
          messageTr: 'Kod derleme hatası nedeniyle test başlatılamadı.',
          messageEn: 'Code failed to compile before grading.',
        },
      ],
    };
  }

  engine.start();
  const stimulusQueue = [...(scenario.stimulus ?? [])].sort((a, b) => a.atMs - b.atMs);
  let stimIdx = 0;

  const totalMs = Math.max(10, Math.round(scenario.durationMs));
  for (let ms = 0; ms < totalMs; ms += 5) {
    while (stimIdx < stimulusQueue.length && stimulusQueue[stimIdx].atMs <= ms) {
      const s = stimulusQueue[stimIdx];
      engine.setPartAttrs(s.partId, s.attrs);
      stimIdx += 1;
    }
    engine.step(5_000_000); // 5 ms deterministic slice
  }

  const snap = engine.getSnapshot();
  const partTypes = new Map(parts.map((p) => [p.id, p.type]));
  const checks = scenario.assertions.map((a) => evaluateAssertion(a, snap, partTypes));
  const passedCount = checks.filter((c) => c.passed).length;
  const maxScore = 100;
  const score = checks.length > 0 ? Math.round((passedCount / checks.length) * maxScore) : 100;

  return {
    scenarioId: scenario.id,
    passed: passedCount === checks.length,
    score,
    maxScore,
    durationMs: totalMs,
    checks,
  };
}

function findPinVoltage(
  snap: ReturnType<SimulationEngine['getSnapshot']>,
  partId?: string,
  pinId?: string,
  partTypes?: Map<string, string>,
): number {
  if (!partId || !pinId) return 0;
  const pType = partTypes?.get(partId);
  const resolvedPin = pType ? resolveCatalogPinId(pType, pinId) : pinId;
  const tel = snap.mcuTelemetry.get(partId);
  const st = tel?.pinStates[resolvedPin] ?? tel?.pinStates[pinId];
  if (st && st.digitalOut) {
    return st.voltage;
  }
  for (const node of snap.nodes.values()) {
    if (node.pins.some((p) => p.partId === partId && (p.pinId === resolvedPin || p.pinId === pinId))) {
      return node.voltage;
    }
  }
  if (st) return st.voltage;
  return 0;
}

function evaluateAssertion(
  assertion: AutoGraderAssertion,
  snap: ReturnType<SimulationEngine['getSnapshot']>,
  partTypes?: Map<string, string>,
): AutoGraderResult['checks'][number] {
  switch (assertion.kind) {
    case 'pin_voltage_min': {
      const v = findPinVoltage(snap, assertion.partId, assertion.pinId, partTypes);
      const min = assertion.expectedNumber ?? 3.0;
      const ok = v >= min;
      return {
        assertionId: assertion.id,
        passed: ok,
        actual: `${v.toFixed(2)}V`,
        expected: `>= ${min}V`,
        messageTr: assertion.descriptionTr,
        messageEn: assertion.descriptionEn,
      };
    }
    case 'pin_voltage_max': {
      const v = findPinVoltage(snap, assertion.partId, assertion.pinId, partTypes);
      const max = assertion.expectedNumber ?? 0.8;
      const ok = v <= max;
      return {
        assertionId: assertion.id,
        passed: ok,
        actual: `${v.toFixed(2)}V`,
        expected: `<= ${max}V`,
        messageTr: assertion.descriptionTr,
        messageEn: assertion.descriptionEn,
      };
    }
    case 'pin_pwm_freq': {
      const tel = assertion.partId ? snap.mcuTelemetry.get(assertion.partId) : undefined;
      const pin = assertion.pinId && tel ? tel.pinStates[assertion.pinId] : undefined;
      const freq = pin?.pwmFreqHz ?? 0;
      const target = assertion.expectedNumber ?? 490;
      const tol = assertion.tolerance ?? 100;
      const ok = Math.abs(freq - target) <= tol;
      return {
        assertionId: assertion.id,
        passed: ok,
        actual: `${freq} Hz`,
        expected: `${target}±${tol} Hz`,
        messageTr: assertion.descriptionTr,
        messageEn: assertion.descriptionEn,
      };
    }
    case 'serial_contains': {
      const allSerial = snap.serialLines
        .filter((s) => s.dir === 'tx' && (!assertion.partId || s.partId === assertion.partId))
        .map((s) => s.text)
        .join('');
      const target = assertion.expectedText ?? '';
      const ok = allSerial.includes(target);
      return {
        assertionId: assertion.id,
        passed: ok,
        actual: allSerial.slice(0, 120),
        expected: `contains "${target}"`,
        messageTr: assertion.descriptionTr,
        messageEn: assertion.descriptionEn,
      };
    }
    case 'i2c_addr_seen': {
      const addr = assertion.expectedNumber ?? 0x3c;
      const tel = assertion.partId
        ? snap.mcuTelemetry.get(assertion.partId)
        : snap.mcuTelemetry.values().next().value;
      const seen = tel?.i2cScanAddrs ?? [];
      const ok = seen.includes(addr);
      return {
        assertionId: assertion.id,
        passed: ok,
        actual: `[${seen.map((a) => `0x${a.toString(16)}`).join(', ')}]`,
        expected: `0x${addr.toString(16)}`,
        messageTr: assertion.descriptionTr,
        messageEn: assertion.descriptionEn,
      };
    }
    case 'no_erc_errors': {
      const errors = snap.erc.filter((e) => e.severity === 'error');
      return {
        assertionId: assertion.id,
        passed: errors.length === 0,
        actual: errors.length === 0 ? '0 ERC errors' : errors.map((e) => `${e.code}:${e.messageEn}`).join('; '),
        expected: '0 ERC errors',
        messageTr: assertion.descriptionTr,
        messageEn: assertion.descriptionEn,
      };
    }
  }
}
