import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { CATALOG_MAP } from './catalog';
import { UI_TEXT, type Lang } from './i18n';
import { PiezoSynth } from './sim/audio/PiezoSynth';
import type { ProbePinRef } from './sim/SimulationEngine';
import { SimWorkerClient } from './sim/worker/SimWorkerClient';
import { PROJECT_TEMPLATES } from './templates/projects';
import type { ComponentDefinition } from './types/catalog';
import type { ProjectTemplate } from './types/diagram';
import type {
  AutoGraderResult,
  AutoGraderScenario,
  CompileDiagnostic,
  PlacedComponent,
  ProjectFile,
  SimStateSnapshot,
  WireConnection,
  WireEndpoint,
} from './types/simulator';
import { fromWokwiDiagramJson, toWokwiDiagramJson } from './utils/diagramConverter';
import { WorkbenchCanvas } from './components/canvas/WorkbenchCanvas';
import { CodeEditorPanel } from './components/editor/CodeEditorPanel';
import { DiagramJsonPanel } from './components/editor/DiagramJsonPanel';
import { BusSnifferPanel } from './components/instruments/BusSnifferPanel';
import { ClassroomGraderModal } from './components/instruments/ClassroomGraderModal';
import { LogicAnalyzerPanel } from './components/instruments/LogicAnalyzerPanel';
import { MultimeterOverlay } from './components/instruments/MultimeterOverlay';
import { OscilloscopePanel } from './components/instruments/OscilloscopePanel';
import { PowerAndErcPanel } from './components/instruments/PowerAndErcPanel';
import { SerialMonitorPanel } from './components/instruments/SerialMonitorPanel';
import { SiliconInspectorPanel } from './components/instruments/SiliconInspectorPanel';
import { ComponentPalette } from './components/layout/ComponentPalette';
import { InspectorSidebar } from './components/layout/InspectorSidebar';
import { TemplateGalleryModal } from './components/layout/TemplateGalleryModal';
import { TopBar } from './components/layout/TopBar';

type UpperTab = 'code' | 'diagram';
type LowerTab = 'serial' | 'plotter' | 'logic' | 'scope' | 'silicon' | 'bus' | 'power';

function pickInitialProbes(
  parts: PlacedComponent[],
  wires: WireConnection[] = [],
): {
  logic: ProbePinRef[];
  scope: ProbePinRef[];
} {
  const mcu = parts.find((p) => CATALOG_MAP[p.type]?.mcu);
  if (mcu) {
    const def = CATALOG_MAP[mcu.type];
    if (def) {
      const wiredPins = new Set<string>();
      for (const w of wires) {
        if (w.from.partId === mcu.id) wiredPins.add(w.from.pinId);
        if (w.to.partId === mcu.id) wiredPins.add(w.to.pinId);
      }
      const ioPins = def.pins.filter(
        (pin) => pin.type !== 'power' && pin.type !== 'gnd' && pin.type !== 'nc',
      );
      const prioritized = [
        ...ioPins.filter((pin) => wiredPins.has(pin.id)),
        ...ioPins.filter((pin) => !wiredPins.has(pin.id)),
      ];
      const logic = prioritized.slice(0, 8).map((pin) => ({ partId: mcu.id, pinId: pin.id }));
      const analogOrPwm = prioritized.filter(
        (pin) => wiredPins.has(pin.id) || pin.type === 'analog' || pin.pwmCapable || pin.type === 'pwm',
      );
      const scope = (analogOrPwm.length ? analogOrPwm : prioritized)
        .slice(0, 4)
        .map((pin) => ({ partId: mcu.id, pinId: pin.id }));
      return { logic, scope };
    }
  }
  const timer = parts.find((p) => p.type === 'ic-555');
  if (timer) {
    return {
      logic: [{ partId: timer.id, pinId: 'OUT' }],
      scope: [
        { partId: timer.id, pinId: 'OUT' },
        { partId: timer.id, pinId: 'THRES' },
        { partId: timer.id, pinId: 'TRIG' },
        { partId: timer.id, pinId: 'VCC' },
      ],
    };
  }
  return { logic: [], scope: [] };
}

export const App: React.FC = () => {
  const initialTemplate = useMemo(
    () =>
      PROJECT_TEMPLATES.find((t) => t.id === 'uno-ultrasonic-oled-buzzer') ?? PROJECT_TEMPLATES[0],
    [],
  );

  const [lang, setLang] = useState<Lang>('tr');
  const [theme, setTheme] = useState<'dark' | 'light'>('dark');

  const [activeTemplateId, setActiveTemplateId] = useState(initialTemplate.id);
  const [parts, setParts] = useState<PlacedComponent[]>(() =>
    initialTemplate.parts.map((p) => ({ ...p, attrs: { ...p.attrs } })),
  );
  const [wires, setWires] = useState<WireConnection[]>(() =>
    initialTemplate.wires.map((w) => ({ ...w })),
  );
  const [files, setFiles] = useState<ProjectFile[]>(() =>
    initialTemplate.files.map((f) => ({ ...f })),
  );
  const [activeFileName, setActiveFileName] = useState(initialTemplate.files[0]?.name ?? 'sketch.ino');
  const [codeDirty, setCodeDirty] = useState(false);

  const initProbes = useMemo(
    () => pickInitialProbes(initialTemplate.parts, initialTemplate.wires),
    [initialTemplate],
  );
  const [logicProbes, setLogicProbes] = useState<ProbePinRef[]>(initProbes.logic);
  const [scopeProbes, setScopeProbes] = useState<ProbePinRef[]>(initProbes.scope);

  const [snapshot, setSnapshot] = useState<SimStateSnapshot | null>(null);
  const [compileDiags, setCompileDiags] = useState<CompileDiagnostic[]>([]);

  const [selectedPartId, setSelectedPartId] = useState<string | null>(null);
  const [selectedWireId, setSelectedWireId] = useState<string | null>(null);
  const [toolMode, setToolMode] = useState<'select' | 'dmm'>('select');
  const [wireColor, setWireColor] = useState('#22c55e');
  const [dmmProbes, setDmmProbes] = useState<{
    red: WireEndpoint | null;
    black: WireEndpoint | null;
  }>({ red: null, black: null });

  const [upperTab, setUpperTab] = useState<UpperTab>('code');
  const [lowerTab, setLowerTab] = useState<LowerTab>('serial');
  const [templatesOpen, setTemplatesOpen] = useState(false);
  const [graderOpen, setGraderOpen] = useState(false);
  const [muted, setMuted] = useState(true);
  const [speedMultiplier, setSpeedMultiplier] = useState(1);
  const [strictPhysics, setStrictPhysics] = useState(true);
  const [ambientTempC, setAmbientTempC] = useState(25);
  const [fitSignal, setFitSignal] = useState(1);

  const workerRef = useRef<SimWorkerClient | null>(null);
  const piezoRef = useRef<PiezoSynth | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme);
  }, [theme]);

  useEffect(() => {
    if (!templatesOpen && !graderOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setTemplatesOpen(false);
        setGraderOpen(false);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [templatesOpen, graderOpen]);

  useEffect(() => {
    const client = new SimWorkerClient();
    const piezo = new PiezoSynth();
    piezo.setMuted(true);
    workerRef.current = client;
    piezoRef.current = piezo;

    const unsubSnap = client.onSnapshot((snap) => {
      setSnapshot(snap);
      if (snap.compileDiagnostics.length > 0) {
        setCompileDiags(snap.compileDiagnostics);
      }
      // Update piezo synthesizer from active buzzer visual state
      let activeFreq = 0;
      let anyBuzzerOn = false;
      snap.visuals.forEach((v) => {
        if (v.buzzerActive && (v.buzzerFreqHz ?? 0) > 0) {
          anyBuzzerOn = true;
          activeFreq = v.buzzerFreqHz ?? 2000;
        }
      });
      piezo.updateTone(activeFreq, anyBuzzerOn && snap.running && !snap.paused);
    });

    const unsubCompile = client.onCompiled((diags) => {
      setCompileDiags(diags);
    });

    client.send({
      type: 'load',
      parts: initialTemplate.parts,
      wires: initialTemplate.wires,
      files: initialTemplate.files,
    });
    client.send({
      type: 'setProbes',
      logicProbes: initProbes.logic,
      scopeProbes: initProbes.scope,
    });

    return () => {
      unsubSnap();
      unsubCompile();
      piezo.stopTone();
      client.dispose();
    };
    // Run once on mount
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const loadFullProject = useCallback(
    (
      nextParts: PlacedComponent[],
      nextWires: WireConnection[],
      nextFiles: ProjectFile[],
      tplId?: string,
    ) => {
      const client = workerRef.current;
      piezoRef.current?.stopTone();
      setParts(nextParts);
      setWires(nextWires);
      setFiles(nextFiles);
      setActiveFileName(nextFiles[0]?.name ?? 'sketch.ino');
      setSelectedPartId(null);
      setSelectedWireId(null);
      setDmmProbes({ red: null, black: null });
      setCodeDirty(false);
      if (tplId) setActiveTemplateId(tplId);

      const nextProbes = pickInitialProbes(nextParts, nextWires);
      setLogicProbes(nextProbes.logic);
      setScopeProbes(nextProbes.scope);
      setFitSignal((s) => s + 1);

      if (client) {
        client.send({ type: 'stop' });
        client.send({ type: 'load', parts: nextParts, wires: nextWires, files: nextFiles });
        client.send({
          type: 'setProbes',
          logicProbes: nextProbes.logic,
          scopeProbes: nextProbes.scope,
        });
      }
    },
    [],
  );

  const handleSelectTemplate = useCallback(
    (tpl: ProjectTemplate) => {
      loadFullProject(
        tpl.parts.map((p) => ({ ...p, attrs: { ...p.attrs } })),
        tpl.wires.map((w) => ({ ...w })),
        tpl.files.map((f) => ({ ...f })),
        tpl.id,
      );
    },
    [loadFullProject],
  );

  const handleCompileAndLoad = useCallback(() => {
    const client = workerRef.current;
    if (!client) return;
    setCodeDirty(false);
    client.send({ type: 'load', parts, wires, files });
  }, [parts, wires, files]);

  const handleStartOrResume = useCallback(() => {
    const client = workerRef.current;
    if (!client) return;
    if (codeDirty) {
      setCodeDirty(false);
      client.send({ type: 'load', parts, wires, files });
    }
    if (!muted) {
      // Unlock AudioContext inside user click gesture
      piezoRef.current?.setMuted(false);
    }
    client.send({ type: 'start' });
  }, [codeDirty, parts, wires, files, muted]);

  const pushCircuitUpdate = useCallback((nextParts: PlacedComponent[], nextWires: WireConnection[]) => {
    setParts(nextParts);
    setWires(nextWires);
    workerRef.current?.send({ type: 'updateCircuit', parts: nextParts, wires: nextWires });
  }, []);

  const handleAddComponent = useCallback(
    (def: ComponentDefinition) => {
      const existingNums = parts
        .filter((p) => p.type === def.type)
        .map((p) => Number(p.id.replace(/\D/g, '')) || 0);
      const nextNum = existingNums.length ? Math.max(...existingNums) + 1 : 1;
      const prefix = def.shortName.toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 6) || 'part';
      const newPart: PlacedComponent = {
        id: `${prefix}${nextNum}`,
        type: def.type,
        x: 180 + (parts.length % 5) * 30,
        y: 140 + (parts.length % 4) * 30,
        rotation: 0,
        attrs: { ...def.defaultAttrs },
      };
      const nextParts = [...parts, newPart];
      pushCircuitUpdate(nextParts, wires);
      setSelectedPartId(newPart.id);
      setSelectedWireId(null);
    },
    [parts, wires, pushCircuitUpdate],
  );

  const handleMovePart = useCallback(
    (partId: string, x: number, y: number) => {
      const next = parts.map((p) => (p.id === partId ? { ...p, x, y } : p));
      setParts(next);
      workerRef.current?.send({ type: 'updateCircuit', parts: next, wires });
    },
    [parts, wires],
  );

  const handleRotatePart = useCallback(
    (partId: string) => {
      const next = parts.map((p) =>
        p.id === partId ? { ...p, rotation: ((p.rotation + 90) % 360) as 0 | 90 | 180 | 270 } : p,
      );
      pushCircuitUpdate(next, wires);
    },
    [parts, wires, pushCircuitUpdate],
  );

  const handleDeletePart = useCallback(
    (partId: string) => {
      const nextParts = parts.filter((p) => p.id !== partId);
      const nextWires = wires.filter((w) => w.from.partId !== partId && w.to.partId !== partId);
      pushCircuitUpdate(nextParts, nextWires);
      if (selectedPartId === partId) setSelectedPartId(null);
    },
    [parts, wires, selectedPartId, pushCircuitUpdate],
  );

  const handleAddWire = useCallback(
    (wire: WireConnection) => {
      const nextWires = [...wires, wire];
      pushCircuitUpdate(parts, nextWires);
      setSelectedWireId(wire.id);
      setSelectedPartId(null);
    },
    [parts, wires, pushCircuitUpdate],
  );

  const handleDeleteWire = useCallback(
    (wireId: string) => {
      const nextWires = wires.filter((w) => w.id !== wireId);
      pushCircuitUpdate(parts, nextWires);
      if (selectedWireId === wireId) setSelectedWireId(null);
    },
    [parts, wires, selectedWireId, pushCircuitUpdate],
  );

  const handleUpdateWireWaypoints = useCallback(
    (wireId: string, waypoints: { x: number; y: number }[]) => {
      const nextWires = wires.map((w) => (w.id === wireId ? { ...w, waypoints } : w));
      setWires(nextWires);
    },
    [wires],
  );

  const handleSetPartAttrs = useCallback(
    (partId: string, patch: Record<string, string | number | boolean>) => {
      setParts((prev) =>
        prev.map((p) => (p.id === partId ? { ...p, attrs: { ...p.attrs, ...patch } } : p)),
      );
      workerRef.current?.send({ type: 'setPartAttrs', partId, attrs: patch });
    },
    [],
  );

  const handleExportJson = useCallback(() => {
    const jsonText = JSON.stringify(toWokwiDiagramJson(parts, wires), null, 2);
    const blob = new Blob([jsonText], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${activeTemplateId}-diagram.json`;
    a.click();
    URL.revokeObjectURL(url);
  }, [parts, wires, activeTemplateId]);

  const handleImportFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const parsed = fromWokwiDiagramJson(String(reader.result ?? ''));
      if (!parsed.error) {
        loadFullProject(parsed.parts, parsed.wires, files, 'imported');
      }
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  const handleRunScenario = useCallback(
    (scenario: AutoGraderScenario): Promise<AutoGraderResult> => {
      const client = workerRef.current;
      if (!client) {
        return Promise.resolve({
          scenarioId: scenario.id,
          passed: false,
          score: 0,
          maxScore: 100,
          durationMs: 0,
          checks: [],
        });
      }
      return client.runGrader(parts, wires, files, scenario);
    },
    [parts, wires, files],
  );

  const activeTemplate = PROJECT_TEMPLATES.find((tpl) => tpl.id === activeTemplateId);
  const activeTemplateTitle = activeTemplate
    ? lang === 'tr'
      ? activeTemplate.titleTr
      : activeTemplate.titleEn
    : 'Custom Circuit';

  const selectedPart = parts.find((p) => p.id === selectedPartId) ?? null;
  const selectedWire = wires.find((w) => w.id === selectedWireId) ?? null;
  const t = UI_TEXT[lang];

  const errCount = snapshot?.erc.filter((d) => d.severity === 'error').length ?? 0;
  const warnCount = snapshot?.erc.filter((d) => d.severity === 'warning').length ?? 0;
  const compileErrCount = compileDiags.filter((d) => d.severity === 'error').length;

  return (
    <div className="wb-app" data-testid="silicore-app">
      <input
        ref={fileInputRef}
        type="file"
        accept=".json,application/json"
        style={{ display: 'none' }}
        onChange={handleImportFile}
      />

      <TopBar
        lang={lang}
        theme={theme}
        running={Boolean(snapshot?.running)}
        paused={Boolean(snapshot?.paused)}
        speedMultiplier={speedMultiplier}
        strictPhysics={strictPhysics}
        ambientTempC={ambientTempC}
        muted={muted}
        toolMode={toolMode}
        wireColor={wireColor}
        activeTemplateTitle={activeTemplateTitle}
        canRotateOrDelete={Boolean(selectedPartId || selectedWireId)}
        onStartOrResume={handleStartOrResume}
        onPause={() => workerRef.current?.send({ type: 'pause' })}
        onStop={() => {
          piezoRef.current?.stopTone();
          workerRef.current?.send({ type: 'stop' });
        }}
        onStep={() => workerRef.current?.send({ type: 'step', dtNs: 10_000_000 })}
        onReset={() => {
          piezoRef.current?.stopTone();
          workerRef.current?.send({ type: 'reset' });
        }}
        onSpeedChange={(spd) => {
          setSpeedMultiplier(spd);
          workerRef.current?.send({ type: 'setSpeed', speed: spd });
        }}
        onToggleStrictPhysics={() => {
          const next = !strictPhysics;
          setStrictPhysics(next);
          workerRef.current?.send({ type: 'setStrictPhysics', strict: next });
        }}
        onAmbientTempChange={(tempC) => {
          setAmbientTempC(tempC);
          workerRef.current?.send({ type: 'setAmbientTemp', tempC });
        }}
        onToggleMute={() => {
          const next = !muted;
          setMuted(next);
          piezoRef.current?.setMuted(next);
        }}
        onToggleTheme={() => setTheme((prev) => (prev === 'dark' ? 'light' : 'dark'))}
        onToggleLang={() => setLang((prev) => (prev === 'tr' ? 'en' : 'tr'))}
        onSetToolMode={setToolMode}
        onSetWireColor={setWireColor}
        onRotateSelected={() => selectedPartId && handleRotatePart(selectedPartId)}
        onDeleteSelected={() => {
          if (selectedWireId) handleDeleteWire(selectedWireId);
          else if (selectedPartId) handleDeletePart(selectedPartId);
        }}
        onOpenTemplates={() => setTemplatesOpen(true)}
        onOpenGrader={() => setGraderOpen(true)}
        onExportJson={handleExportJson}
        onImportJsonClick={() => fileInputRef.current?.click()}
      />

      <main className="wb-workspace">
        {/* Left Palette + Part/Wire Inspector */}
        <aside className="wb-sidebar-left">
          <ComponentPalette lang={lang} onAddComponent={handleAddComponent} />
          <InspectorSidebar
            lang={lang}
            selectedPart={selectedPart}
            selectedWire={selectedWire}
            snapshot={snapshot}
            onSetPartAttrs={handleSetPartAttrs}
            onRotatePart={handleRotatePart}
            onDeletePart={handleDeletePart}
            onDeleteWire={handleDeleteWire}
          />
        </aside>

        {/* Center Workbench Circuit Canvas + Floating DMM Overlay */}
        <section className="wb-center-col">
          <div className="wb-canvas-area">
            <WorkbenchCanvas
              parts={parts}
              wires={wires}
              snapshot={snapshot}
              selectedPartId={selectedPartId}
              selectedWireId={selectedWireId}
              toolMode={toolMode}
              wireColor={wireColor}
              dmmProbes={dmmProbes}
              lang={lang}
              fitSignal={fitSignal}
              onSelectPart={setSelectedPartId}
              onSelectWire={setSelectedWireId}
              onMovePart={handleMovePart}
              onRotatePart={handleRotatePart}
              onDeletePart={handleDeletePart}
              onAddWire={handleAddWire}
              onDeleteWire={handleDeleteWire}
              onUpdateWireWaypoints={handleUpdateWireWaypoints}
              onSetPartAttrs={handleSetPartAttrs}
              onDmmProbeSelect={(slot, ep) =>
                setDmmProbes((prev) => ({ ...prev, [slot]: ep }))
              }
            />

            <MultimeterOverlay
              visible={toolMode === 'dmm'}
              probes={dmmProbes}
              parts={parts}
              snapshot={snapshot}
              lang={lang}
              onBeepContinuity={() => piezoRef.current?.beepContinuity()}
              onClearProbes={() => setDmmProbes({ red: null, black: null })}
              onClose={() => setToolMode('select')}
            />
          </div>
        </section>

        {/* Right Dock: Upper Code/diagram.json + Lower 8 Bench Instruments */}
        <aside className="wb-right-dock">
          <section className="wb-dock-upper">
            <div className="wb-tabs">
              <button
                type="button"
                data-testid="tab-code"
                className={`wb-tab ${upperTab === 'code' ? 'active' : ''}`}
                onClick={() => setUpperTab('code')}
              >
                <span>{t.tabCode}</span>
                {compileErrCount > 0 && (
                  <span className="wb-tab-badge err">{compileErrCount}</span>
                )}
              </button>
              <button
                type="button"
                data-testid="tab-diagram"
                className={`wb-tab ${upperTab === 'diagram' ? 'active' : ''}`}
                onClick={() => setUpperTab('diagram')}
              >
                <span>{t.tabDiagram}</span>
              </button>
            </div>

            <div className="wb-panel-body">
              {upperTab === 'code' ? (
                <CodeEditorPanel
                  files={files}
                  activeFileName={activeFileName}
                  diagnostics={compileDiags}
                  theme={theme}
                  lang={lang}
                  onSelectFile={setActiveFileName}
                  onChangeFileContent={(name, content) => {
                    setCodeDirty(true);
                    setFiles((prev) =>
                      prev.map((f) => (f.name === name ? { ...f, content } : f)),
                    );
                  }}
                  onAddFile={(file) => {
                    setCodeDirty(true);
                    setFiles((prev) => [...prev, file]);
                  }}
                  onCompileAndLoad={handleCompileAndLoad}
                />
              ) : (
                <DiagramJsonPanel
                  parts={parts}
                  wires={wires}
                  theme={theme}
                  lang={lang}
                  onApplyDiagram={(nextParts, nextWires) => {
                    loadFullProject(nextParts, nextWires, files, activeTemplateId);
                  }}
                />
              )}
            </div>
          </section>

          <section className="wb-dock-lower">
            <div className="wb-tabs">
              <button
                type="button"
                data-testid="tab-serial"
                className={`wb-tab ${lowerTab === 'serial' ? 'active' : ''}`}
                onClick={() => setLowerTab('serial')}
              >
                {t.tabSerial}
              </button>
              <button
                type="button"
                data-testid="tab-plotter"
                className={`wb-tab ${lowerTab === 'plotter' ? 'active' : ''}`}
                onClick={() => setLowerTab('plotter')}
              >
                {t.tabPlotter}
              </button>
              <button
                type="button"
                data-testid="tab-logic"
                className={`wb-tab ${lowerTab === 'logic' ? 'active' : ''}`}
                onClick={() => setLowerTab('logic')}
              >
                {t.tabLogic}
              </button>
              <button
                type="button"
                data-testid="tab-scope"
                className={`wb-tab ${lowerTab === 'scope' ? 'active' : ''}`}
                onClick={() => setLowerTab('scope')}
              >
                {t.tabScope}
              </button>
              <button
                type="button"
                data-testid="tab-silicon"
                className={`wb-tab ${lowerTab === 'silicon' ? 'active' : ''}`}
                onClick={() => setLowerTab('silicon')}
              >
                {t.tabSilicon}
              </button>
              <button
                type="button"
                data-testid="tab-bus"
                className={`wb-tab ${lowerTab === 'bus' ? 'active' : ''}`}
                onClick={() => setLowerTab('bus')}
              >
                {t.tabI2c}
              </button>
              <button
                type="button"
                data-testid="tab-power"
                className={`wb-tab ${lowerTab === 'power' ? 'active' : ''}`}
                onClick={() => setLowerTab('power')}
              >
                <span>{t.tabPower}</span>
                {(errCount > 0 || warnCount > 0) && (
                  <span className={`wb-tab-badge ${errCount > 0 ? 'err' : ''}`}>
                    {errCount + warnCount}
                  </span>
                )}
              </button>
            </div>

            <div className="wb-panel-body">
              {(lowerTab === 'serial' || lowerTab === 'plotter') && (
                <SerialMonitorPanel
                  snapshot={snapshot}
                  mode={lowerTab === 'serial' ? 'monitor' : 'plotter'}
                  lang={lang}
                  onSendSerialRx={(partId, text) =>
                    workerRef.current?.send({ type: 'serialRx', partId, text })
                  }
                />
              )}
              {lowerTab === 'logic' && (
                <LogicAnalyzerPanel
                  snapshot={snapshot}
                  parts={parts}
                  logicProbes={logicProbes}
                  onChangeProbes={(next) => {
                    setLogicProbes(next);
                    workerRef.current?.send({
                      type: 'setProbes',
                      logicProbes: next,
                      scopeProbes,
                    });
                  }}
                  lang={lang}
                />
              )}
              {lowerTab === 'scope' && (
                <OscilloscopePanel
                  snapshot={snapshot}
                  parts={parts}
                  scopeProbes={scopeProbes}
                  onChangeProbes={(next) => {
                    setScopeProbes(next);
                    workerRef.current?.send({
                      type: 'setProbes',
                      logicProbes,
                      scopeProbes: next,
                    });
                  }}
                  lang={lang}
                />
              )}
              {lowerTab === 'silicon' && (
                <SiliconInspectorPanel snapshot={snapshot} lang={lang} />
              )}
              {lowerTab === 'bus' && <BusSnifferPanel snapshot={snapshot} lang={lang} />}
              {lowerTab === 'power' && (
                <PowerAndErcPanel
                  snapshot={snapshot}
                  lang={lang}
                  onSelectPart={(id) => {
                    setSelectedPartId(id);
                    setSelectedWireId(null);
                  }}
                />
              )}
            </div>
          </section>
        </aside>
      </main>

      <footer className="wb-statusbar" data-testid="statusbar">
        <div style={{ display: 'flex', gap: 14 }}>
          <span>
            {t.simTime}:{' '}
            <strong style={{ color: 'var(--ink-primary)' }}>
              {((snapshot?.simTimeNs ?? 0) / 1e6).toFixed(1)} ms
            </strong>
          </span>
          <span>
            {t.totalCurrent}:{' '}
            <strong style={{ color: 'var(--accent-copper)' }}>
              {(snapshot?.totalCurrentMa ?? 0).toFixed(1)} mA
            </strong>
          </span>
          <span>
            {t.totalPower}:{' '}
            <strong style={{ color: 'var(--accent-cyan)' }}>
              {(snapshot?.totalPowerMw ?? 0).toFixed(1)} mW
            </strong>
          </span>
        </div>

        <div style={{ display: 'flex', gap: 12, alignItems: 'center' }}>
          <button
            type="button"
            className="wb-mini-btn"
            style={{
              color:
                errCount > 0
                  ? 'var(--accent-danger)'
                  : warnCount > 0
                    ? 'var(--accent-warn)'
                    : 'var(--accent-signal)',
            }}
            onClick={() => setLowerTab('power')}
          >
            {t.ercIssues}: {errCount} err / {warnCount} warn
          </button>
          <span>{parts.length} parts · {wires.length} wires</span>
        </div>
      </footer>

      <TemplateGalleryModal
        open={templatesOpen}
        lang={lang}
        activeTemplateId={activeTemplateId}
        onSelectTemplate={handleSelectTemplate}
        onClose={() => setTemplatesOpen(false)}
      />

      <ClassroomGraderModal
        open={graderOpen}
        lang={lang}
        onRunScenario={handleRunScenario}
        onClose={() => setGraderOpen(false)}
      />
    </div>
  );
};

export default App;
