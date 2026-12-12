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
import { pruneFilesForDeletedMcus } from './utils/mcuFileCleanup';
import { loadStoredAuth, saveStoredAuth, type StoredAuthSession } from './utils/backendApi';
import { checkCanAddParts, checkCanExportOrSave, type AccessGateReason } from './utils/authPolicy';
import { AuthModal } from './components/layout/AuthModal';
import { LegalKvkkModal } from './components/layout/LegalKvkkModal';
import { UserGuideModal } from './components/layout/UserGuideModal';
import { getPartBounds, WorkbenchCanvas } from './components/canvas/WorkbenchCanvas';
import { CodeEditorPanel } from './components/editor/CodeEditorPanel';
import { DiagramJsonPanel } from './components/editor/DiagramJsonPanel';
import { ProjectGuidePanel } from './components/editor/ProjectGuidePanel';
import { BusSnifferPanel } from './components/instruments/BusSnifferPanel';
import { ClassroomGraderModal } from './components/instruments/ClassroomGraderModal';
import {
  FloatingInstrumentWindow,
  type FloatingInstrumentKind,
  type FloatingWindowSpec,
} from './components/instruments/FloatingInstrumentWindow';
import { LogicAnalyzerPanel } from './components/instruments/LogicAnalyzerPanel';
import { MultimeterOverlay } from './components/instruments/MultimeterOverlay';
import { OscilloscopePanel } from './components/instruments/OscilloscopePanel';
import { PowerAndErcPanel } from './components/instruments/PowerAndErcPanel';
import { SerialMonitorPanel } from './components/instruments/SerialMonitorPanel';
import { SiliconInspectorPanel } from './components/instruments/SiliconInspectorPanel';
import { ComponentPalette } from './components/layout/ComponentPalette';
import { CommandPaletteModal } from './components/layout/CommandPaletteModal';
import { DatasheetViewerModal } from './components/layout/DatasheetViewerModal';
import { InspectorSidebar } from './components/layout/InspectorSidebar';
import { KeyboardShortcutsModal } from './components/layout/KeyboardShortcutsModal';
import { TemplateGalleryModal } from './components/layout/TemplateGalleryModal';
import { TopBar } from './components/layout/TopBar';

type UpperTab = 'code' | 'diagram' | 'guide';
type LowerTab = 'serial' | 'plotter' | 'logic' | 'scope' | 'silicon' | 'bus' | 'power';
type MobileView = 'canvas' | 'parts' | 'code' | 'instruments';

const STORAGE_KEY_PROJECT = 'silicore_lab_project_v1';
const STORAGE_KEY_LAYOUT = 'silicore_lab_layout_v1';

interface CircuitHistoryEntry {
  parts: PlacedComponent[];
  wires: WireConnection[];
}

function cloneCircuit(
  parts: PlacedComponent[],
  wires: WireConnection[],
): CircuitHistoryEntry {
  return {
    parts: parts.map((p) => ({ ...p, attrs: { ...p.attrs } })),
    wires: wires.map((w) => ({
      ...w,
      from: { ...w.from },
      to: { ...w.to },
      waypoints: w.waypoints ? w.waypoints.map((wp) => ({ ...wp })) : undefined,
    })),
  };
}

interface SavedProjectPayload {
  templateId: string;
  parts: PlacedComponent[];
  wires: WireConnection[];
  files: ProjectFile[];
}

function loadSavedProject(): SavedProjectPayload | null {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return null;
    const raw = window.localStorage.getItem(STORAGE_KEY_PROJECT);
    if (!raw) return null;
    const data = JSON.parse(raw) as Partial<SavedProjectPayload>;
    if (
      !data ||
      !Array.isArray(data.parts) ||
      !Array.isArray(data.wires) ||
      !Array.isArray(data.files)
    ) {
      return null;
    }
    const isIntentionalEmpty = data.templateId === 'empty-workbench';
    if (!isIntentionalEmpty && data.parts.length === 0) {
      return null;
    }
    if (!data.parts.every((p) => p && typeof p.type === 'string' && Boolean(CATALOG_MAP[p.type]))) {
      return null;
    }
    return {
      templateId: typeof data.templateId === 'string' ? data.templateId : 'custom',
      parts: data.parts,
      wires: data.wires,
      files: data.files,
    };
  } catch {
    return null;
  }
}

function loadSavedLayout(): { leftOpen: boolean; rightWidth: number; upperPct: number } {
  const isCompact = typeof window !== 'undefined' && window.innerWidth <= 1180;
  const defaultWidth = isCompact ? 340 : 460;
  const defaultLeftOpen = !isCompact;
  try {
    if (typeof window === 'undefined' || !window.localStorage) {
      return { leftOpen: defaultLeftOpen, rightWidth: defaultWidth, upperPct: 46 };
    }
    const raw = window.localStorage.getItem(STORAGE_KEY_LAYOUT);
    if (!raw) return { leftOpen: defaultLeftOpen, rightWidth: defaultWidth, upperPct: 46 };
    const d = JSON.parse(raw);
    return {
      leftOpen: isCompact ? false : typeof d.leftOpen === 'boolean' ? d.leftOpen : true,
      rightWidth:
        typeof d.rightWidth === 'number'
          ? Math.max(280, Math.min(740, d.rightWidth))
          : defaultWidth,
      upperPct:
        typeof d.upperPct === 'number' ? Math.max(22, Math.min(75, d.upperPct)) : 46,
    };
  } catch {
    return { leftOpen: defaultLeftOpen, rightWidth: defaultWidth, upperPct: 46 };
  }
}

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
        { partId: timer.id, pinId: 'THR' },
        { partId: timer.id, pinId: 'TRIG' },
        { partId: timer.id, pinId: 'VCC' },
      ],
    };
  }
  return { logic: [], scope: [] };
}

export const App: React.FC = () => {
  const initialProject = useMemo(() => {
    const saved = loadSavedProject();
    if (saved) return saved;
    const tpl =
      PROJECT_TEMPLATES.find((t) => t.id === 'uno-ultrasonic-oled-buzzer') ?? PROJECT_TEMPLATES[0];
    return {
      templateId: tpl.id,
      parts: tpl.parts.map((p) => ({ ...p, attrs: { ...p.attrs } })),
      wires: tpl.wires.map((w) => ({ ...w })),
      files: tpl.files.map((f) => ({ ...f })),
    };
  }, []);

  const initialLayout = useMemo(() => loadSavedLayout(), []);

  const [lang, setLang] = useState<Lang>('tr');
  const [theme, setTheme] = useState<'dark' | 'light'>('dark');

  const [activeTemplateId, setActiveTemplateId] = useState(initialProject.templateId);
  const [projectResetKey, setProjectResetKey] = useState(0);
  const [parts, setParts] = useState<PlacedComponent[]>(() => initialProject.parts);
  const [wires, setWires] = useState<WireConnection[]>(() => initialProject.wires);
  const [files, setFiles] = useState<ProjectFile[]>(() => initialProject.files);
  const [activeFileName, setActiveFileName] = useState(
    initialProject.files[0]?.name ?? '',
  );
  const [codeDirty, setCodeDirty] = useState(false);

  const [leftPanelOpen, setLeftPanelOpen] = useState(initialLayout.leftOpen);
  const [rightDockWidth, setRightDockWidth] = useState(initialLayout.rightWidth);
  const [upperPanePct, setUpperPanePct] = useState(initialLayout.upperPct);

  const initProbes = useMemo(
    () => pickInitialProbes(initialProject.parts, initialProject.wires),
    [initialProject],
  );
  const [logicProbes, setLogicProbes] = useState<ProbePinRef[]>(initProbes.logic);
  const [scopeProbes, setScopeProbes] = useState<ProbePinRef[]>(initProbes.scope);

  const [snapshot, setSnapshot] = useState<SimStateSnapshot | null>(null);
  const [compileDiags, setCompileDiags] = useState<CompileDiagnostic[]>([]);
  const [buildStatus, setBuildStatus] = useState<'idle' | 'ok' | 'error'>('idle');

  const [selectedPartIds, setSelectedPartIds] = useState<string[]>([]);
  const selectedPartId = selectedPartIds[0] ?? null;
  const setSelectedPartId = useCallback((id: string | null) => {
    setSelectedPartIds(id ? [id] : []);
  }, []);
  const [selectedWireId, setSelectedWireId] = useState<string | null>(null);
  const [toolMode, setToolMode] = useState<'select' | 'dmm'>('select');
  const [wireColor, setWireColor] = useState('#22c55e');
  const [dmmProbes, setDmmProbes] = useState<{
    red: WireEndpoint | null;
    black: WireEndpoint | null;
  }>({ red: null, black: null });

  const [upperTab, setUpperTab] = useState<UpperTab>('code');
  const [lowerTab, setLowerTab] = useState<LowerTab>('serial');
  const [mobileView, setMobileView] = useState<MobileView>('canvas');
  const [viewportWidth, setViewportWidth] = useState<number>(() =>
    typeof window !== 'undefined' ? window.innerWidth : 1440,
  );
  const isMobile = viewportWidth < 900;
  const isTablet = viewportWidth >= 900 && viewportWidth <= 1180;
  const effectiveRightDockWidth = isMobile
    ? undefined
    : isTablet
      ? Math.min(rightDockWidth, Math.max(280, Math.floor(viewportWidth * 0.42)))
      : rightDockWidth;

  useEffect(() => {
    const onResize = () => setViewportWidth(window.innerWidth);
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);
  const [templatesOpen, setTemplatesOpen] = useState(false);
  const [graderOpen, setGraderOpen] = useState(false);
  const [cmdPaletteOpen, setCmdPaletteOpen] = useState(false);
  const [datasheetPartType, setDatasheetPartType] = useState<string | null>(null);
  const [userGuideOpen, setUserGuideOpen] = useState(false);
  const [legalKvkkOpen, setLegalKvkkOpen] = useState(false);
  const [consentDismissed, setConsentDismissed] = useState<boolean>(() => {
    try {
      return typeof window !== 'undefined' && window.localStorage?.getItem('silicore_lab_consent_v1') === '1';
    } catch {
      return true;
    }
  });
  const acknowledgeConsent = useCallback(() => {
    setConsentDismissed(true);
    try {
      window.localStorage?.setItem('silicore_lab_consent_v1', '1');
    } catch {
      /* ignore */
    }
  }, []);
  const [authSession, setAuthSession] = useState<StoredAuthSession | null>(() => loadStoredAuth());
  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [authGateReason, setAuthGateReason] = useState<AccessGateReason | null>(null);

  const openAuthGate = useCallback((reason: AccessGateReason | null = null) => {
    setAuthGateReason(reason);
    setAuthModalOpen(true);
  }, []);
  const [shortcutsOpen, setShortcutsOpen] = useState(false);
  const [muted, setMuted] = useState(true);
  const [speedMultiplier, setSpeedMultiplier] = useState(1);
  const [strictPhysics, setStrictPhysics] = useState(true);
  const [ambientTempC, setAmbientTempC] = useState(25);
  const [fitSignal, setFitSignal] = useState(1);
  const [canvasSplit, setCanvasSplit] = useState<'none' | 'vertical' | 'horizontal'>('none');
  const [canvasSplitPct, setCanvasSplitPct] = useState<number>(50);
  const [floatingWindows, setFloatingWindows] = useState<FloatingWindowSpec[]>([]);
  const nextZIndexRef = useRef<number>(60);
  const canvasSplitWrapRef = useRef<HTMLDivElement | null>(null);

  const workerRef = useRef<SimWorkerClient | null>(null);
  const piezoRef = useRef<PiezoSynth | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const workspaceRef = useRef<HTMLElement | null>(null);
  const rightDockRef = useRef<HTMLElement | null>(null);

  const historyRef = useRef<{ past: CircuitHistoryEntry[]; future: CircuitHistoryEntry[] }>({
    past: [],
    future: [],
  });
  const [historyState, setHistoryState] = useState({ canUndo: false, canRedo: false });
  const lastMoveHistoryTsRef = useRef(0);
  const latestCircuitRef = useRef<CircuitHistoryEntry>({ parts: initialProject.parts, wires: initialProject.wires });
  latestCircuitRef.current = { parts, wires };

  const syncHistoryFlags = useCallback(() => {
    setHistoryState({
      canUndo: historyRef.current.past.length > 0,
      canRedo: historyRef.current.future.length > 0,
    });
  }, []);

  const recordHistorySnapshot = useCallback(
    (prevParts: PlacedComponent[], prevWires: WireConnection[]) => {
      const h = historyRef.current;
      h.past.push(cloneCircuit(prevParts, prevWires));
      if (h.past.length > 50) h.past.shift();
      h.future = [];
      syncHistoryFlags();
    },
    [syncHistoryFlags],
  );

  // Debounced auto-save to localStorage
  useEffect(() => {
    const timer = window.setTimeout(() => {
      try {
        window.localStorage?.setItem(
          STORAGE_KEY_PROJECT,
          JSON.stringify({ templateId: activeTemplateId, parts, wires, files }),
        );
      } catch {
        // Ignore quota errors
      }
    }, 500);
    return () => window.clearTimeout(timer);
  }, [activeTemplateId, parts, wires, files]);

  useEffect(() => {
    try {
      window.localStorage?.setItem(
        STORAGE_KEY_LAYOUT,
        JSON.stringify({
          leftOpen: leftPanelOpen,
          rightWidth: rightDockWidth,
          upperPct: upperPanePct,
        }),
      );
    } catch {
      // Ignore quota errors
    }
  }, [leftPanelOpen, rightDockWidth, upperPanePct]);

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme);
  }, [theme]);

  useEffect(() => {
    if (!templatesOpen && !graderOpen && !datasheetPartType && !shortcutsOpen && !userGuideOpen && !authModalOpen && !legalKvkkOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      // Close only the top-most stacked modal so closing KVKK never aborts AuthModal underneath
      if (legalKvkkOpen) { setLegalKvkkOpen(false); return; }
      if (authModalOpen) { setAuthModalOpen(false); setAuthGateReason(null); return; }
      if (userGuideOpen) { setUserGuideOpen(false); return; }
      if (shortcutsOpen) { setShortcutsOpen(false); return; }
      if (datasheetPartType) { setDatasheetPartType(null); return; }
      if (graderOpen) { setGraderOpen(false); return; }
      if (templatesOpen) { setTemplatesOpen(false); return; }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [templatesOpen, graderOpen, datasheetPartType, shortcutsOpen, userGuideOpen, authModalOpen, legalKvkkOpen]);

  useEffect(() => {
    const client = new SimWorkerClient();
    const piezo = new PiezoSynth();
    piezo.setMuted(true);
    workerRef.current = client;
    piezoRef.current = piezo;

    let prevRelayStates = new Map<string, boolean>();
    let pendingSnap: SimStateSnapshot | null = null;
    let snapRafId: number | null = null;
    const flushPendingSnap = () => {
      snapRafId = null;
      const snap = pendingSnap;
      if (!snap) return;
      pendingSnap = null;
      setSnapshot(snap);
      if (snap.compileDiagnostics.length > 0) {
        setCompileDiags(snap.compileDiagnostics);
      }
      // Update multi-channel Web Audio synthesizer (piezo + speaker + relay clicks)
      const channels: Array<{ id: string; freqHz: number; timbre: 'piezo' | 'speaker' }> = [];
      const nextRelayStates = new Map<string, boolean>();
      if (snap.running && !snap.paused) {
        snap.visuals.forEach((v, partId) => {
          if (v.buzzerActive && (v.buzzerFreqHz ?? 0) > 0) {
            const matchedPart = latestCircuitRef.current.parts.find((p) => p.id === partId);
            const isSpeaker =
              matchedPart?.type === 'speaker-8ohm' ||
              partId.toLowerCase().includes('spk') ||
              partId.toLowerCase().includes('speaker');
            channels.push({
              id: partId,
              freqHz: v.buzzerFreqHz ?? 2000,
              timbre: isSpeaker ? 'speaker' : 'piezo',
            });
          }
          if (typeof v.relayClosed === 'boolean') {
            nextRelayStates.set(partId, v.relayClosed);
            const prev = prevRelayStates.get(partId);
            if (prev !== undefined && prev !== v.relayClosed) {
              piezo.playRelayClick();
            }
          }
        });
      }
      prevRelayStates = nextRelayStates;
      piezo.syncChannels(channels);
    };

    const unsubSnap = client.onSnapshot((snap) => {
      pendingSnap = snap;
      if (snapRafId === null) {
        snapRafId = window.requestAnimationFrame(flushPendingSnap);
      }
    });

    const unsubCompile = client.onCompiled((diags) => {
      setCompileDiags(diags);
      setBuildStatus(diags.some((d) => d.severity === 'error') ? 'error' : 'ok');
    });

    const unsubError = client.onError((message) => {
      setCompileDiags((prev) => [
        ...prev,
        { line: 1, column: 1, severity: 'error', message: `Worker error: ${message}`, file: 'runtime' },
      ]);
      setBuildStatus('error');
    });

    client.send({
      type: 'load',
      parts: initialProject.parts,
      wires: initialProject.wires,
      files: initialProject.files,
    });
    client.send({
      type: 'setProbes',
      logicProbes: initProbes.logic,
      scopeProbes: initProbes.scope,
    });

    return () => {
      if (snapRafId !== null) window.cancelAnimationFrame(snapRafId);
      unsubSnap();
      unsubCompile();
      unsubError();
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
      setBuildStatus('idle');
      if (tplId) setActiveTemplateId(tplId);
      setProjectResetKey((k) => k + 1);
      historyRef.current = { past: [], future: [] };
      syncHistoryFlags();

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
    if (!muted) {
      piezoRef.current?.setMuted(false);
    }
    client.send({ type: 'load', parts, wires, files, autoStart: true });
  }, [parts, wires, files, muted]);

  const handleStartOrResume = useCallback(() => {
    const client = workerRef.current;
    if (!client) return;
    if (!muted) {
      // Unlock AudioContext inside user click gesture
      piezoRef.current?.setMuted(false);
    }
    if (codeDirty) {
      setCodeDirty(false);
      client.send({ type: 'load', parts, wires, files, autoStart: true });
      return;
    }
    if (compileDiags.some((d) => d.severity === 'error')) {
      setUpperTab('code');
      return;
    }
    client.send({ type: 'start' });
  }, [codeDirty, compileDiags, parts, wires, files, muted]);

  const pushCircuitUpdate = useCallback((nextParts: PlacedComponent[], nextWires: WireConnection[]) => {
    setParts(nextParts);
    setWires(nextWires);
    workerRef.current?.send({ type: 'updateCircuit', parts: nextParts, wires: nextWires });
  }, []);

  const handleUndo = useCallback(() => {
    const h = historyRef.current;
    if (h.past.length === 0) return;
    const prev = h.past.pop()!;
    h.future.push(cloneCircuit(latestCircuitRef.current.parts, latestCircuitRef.current.wires));
    pushCircuitUpdate(prev.parts, prev.wires);
    setSelectedPartId(null);
    setSelectedWireId(null);
    syncHistoryFlags();
  }, [pushCircuitUpdate, syncHistoryFlags]);

  const handleRedo = useCallback(() => {
    const h = historyRef.current;
    if (h.future.length === 0) return;
    const next = h.future.pop()!;
    h.past.push(cloneCircuit(latestCircuitRef.current.parts, latestCircuitRef.current.wires));
    pushCircuitUpdate(next.parts, next.wires);
    setSelectedPartId(null);
    setSelectedWireId(null);
    syncHistoryFlags();
  }, [pushCircuitUpdate, syncHistoryFlags]);

  const handleNewEmptyWorkbench = useCallback(() => {
    piezoRef.current?.stopTone();
    historyRef.current = { past: [], future: [] };
    syncHistoryFlags();
    setActiveTemplateId('empty-workbench');
    setParts([]);
    setWires([]);
    setFiles([]);
    setActiveFileName('');
    setCodeDirty(false);
    setBuildStatus('idle');
    setCompileDiags([]);
    setSelectedPartIds([]);
    setSelectedWireId(null);
    setLogicProbes([]);
    setScopeProbes([]);
    setProjectResetKey((k) => k + 1);
    setFitSignal((s) => s + 1);
    workerRef.current?.send({
      type: 'load',
      parts: [],
      wires: [],
      files: [],
      autoStart: false,
    });
    workerRef.current?.send({
      type: 'setProbes',
      logicProbes: [],
      scopeProbes: [],
    });
  }, [syncHistoryFlags]);

  const handleDeleteFile = useCallback(
    (name: string) => {
      const nextFiles = files.filter((f) => f.name !== name);
      setFiles(nextFiles);
      if (activeFileName === name) {
        setActiveFileName(nextFiles[0]?.name ?? '');
      }
      setCodeDirty(false);
      setCompileDiags((prev) => prev.filter((d) => d.file !== name));
      workerRef.current?.send({
        type: 'load',
        parts,
        wires,
        files: nextFiles,
        autoStart: Boolean(snapshot?.running && !snapshot?.paused && nextFiles.length > 0),
      });
    },
    [files, activeFileName, parts, wires, snapshot?.running, snapshot?.paused],
  );

  const handleCycleCanvasSplit = useCallback(() => {
    setCanvasSplit((prev) =>
      prev === 'none' ? 'vertical' : prev === 'vertical' ? 'horizontal' : 'none',
    );
    setCanvasSplitPct(50);
    setFitSignal((s) => s + 1);
  }, []);

  const handleStartResizeCanvasSplit = (e: React.PointerEvent<HTMLDivElement>) => {
    e.preventDefault();
    const wrap = canvasSplitWrapRef.current;
    if (!wrap) return;
    const isVert = canvasSplit === 'vertical';
    const onMove = (ev: PointerEvent) => {
      const rect = wrap.getBoundingClientRect();
      if (isVert) {
        const pct = ((ev.clientX - rect.left) / Math.max(1, rect.width)) * 100;
        setCanvasSplitPct(Math.max(25, Math.min(75, Math.round(pct))));
      } else {
        const pct = ((ev.clientY - rect.top) / Math.max(1, rect.height)) * 100;
        setCanvasSplitPct(Math.max(25, Math.min(75, Math.round(pct))));
      }
    };
    const onUp = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
  };

  const openFloatingInstrument = useCallback(
    (kind: FloatingInstrumentKind, forcedMcuId?: string) => {
      const mcuList = parts.filter((p) => Boolean(CATALOG_MAP[p.type]?.mcu)).map((p) => p.id);
      let chosenMcu = forcedMcuId;
      if (!chosenMcu && (kind === 'serial' || kind === 'plotter')) {
        const usedMcus = new Set(
          floatingWindows
            .filter((w) => w.kind === kind && w.initialMcuId)
            .map((w) => w.initialMcuId!),
        );
        chosenMcu = mcuList.find((id) => !usedMcus.has(id)) ?? mcuList[0];
      }
      const sameKindCount = floatingWindows.filter((w) => w.kind === kind).length + 1;
      const baseLabels: Record<FloatingInstrumentKind, [string, string]> = {
        serial: ['Seri Monitör', 'Serial Monitor'],
        plotter: ['Seri Çizici', 'Serial Plotter'],
        logic: ['Lojik Analizör', 'Logic Analyzer'],
        scope: ['Osiloskop / FFT', 'Oscilloscope / FFT'],
        silicon: ['CPU / RAM Müfettişi', 'CPU / RAM Inspector'],
        bus: ['I2C / Bus Dinleyici', 'I2C / Bus Sniffer'],
        power: ['Güç & ERC Analizi', 'Power & ERC'],
      };
      const [trName, enName] = baseLabels[kind];
      const titleBase = lang === 'tr' ? trName : enName;
      const title =
        kind === 'serial'
          ? `${titleBase} #${sameKindCount}${chosenMcu ? ` (${chosenMcu})` : ''}`
          : sameKindCount > 1
            ? `${titleBase} #${sameKindCount}`
            : titleBase;
      const offset = (floatingWindows.length % 6) * 28;
      const defaultW = kind === 'scope' || kind === 'logic' ? 540 : 440;
      const defaultH = kind === 'scope' || kind === 'logic' ? 320 : 280;
      const maxLeft = Math.max(24, (typeof window !== 'undefined' ? window.innerWidth : 1280) - defaultW - 24);
      const maxTop = Math.max(56, (typeof window !== 'undefined' ? window.innerHeight : 800) - defaultH - 36);
      const x = Math.min(maxLeft, 90 + offset);
      const y = Math.min(maxTop, 74 + offset);
      const z = ++nextZIndexRef.current;
      const id = `win_${kind}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 5)}`;
      setFloatingWindows((prev) => [
        ...prev,
        {
          id,
          kind,
          title,
          initialMcuId: chosenMcu,
          x,
          y,
          w: defaultW,
          h: defaultH,
          zIndex: z,
          minimized: false,
        },
      ]);
    },
    [parts, floatingWindows, lang],
  );

  const focusFloatingWindow = useCallback((id: string) => {
    const z = ++nextZIndexRef.current;
    setFloatingWindows((prev) => prev.map((w) => (w.id === id ? { ...w, zIndex: z } : w)));
  }, []);

  const updateFloatingWindow = useCallback((id: string, patch: Partial<FloatingWindowSpec>) => {
    setFloatingWindows((prev) => prev.map((w) => (w.id === id ? { ...w, ...patch } : w)));
  }, []);

  const closeFloatingWindow = useCallback((id: string) => {
    setFloatingWindows((prev) => prev.filter((w) => w.id !== id));
  }, []);

  const handleResetTemplate = useCallback(() => {
    const tpl =
      PROJECT_TEMPLATES.find((item) => item.id === activeTemplateId) ??
      PROJECT_TEMPLATES.find((item) => item.id === 'uno-ultrasonic-oled-buzzer') ??
      PROJECT_TEMPLATES[0];
    try {
      window.localStorage?.removeItem(STORAGE_KEY_PROJECT);
    } catch {
      // Ignore storage errors
    }
    handleSelectTemplate(tpl);
  }, [activeTemplateId, handleSelectTemplate]);

function findFreePlacement(
  existingParts: PlacedComponent[],
  def: ComponentDefinition,
): { x: number; y: number } {
  const pad = 40;
  const boxes = existingParts
    .map((p) => {
      const d = CATALOG_MAP[p.type];
      if (!d) return null;
      return getPartBounds(p, d);
    })
    .filter((b): b is NonNullable<typeof b> => b !== null);

  if (boxes.length === 0) return { x: 120, y: 100 };

  const overlaps = (cx: number, cy: number): boolean => {
    const aMinX = cx - pad;
    const aMinY = cy - pad;
    const aMaxX = cx + def.width + pad;
    const aMaxY = cy + def.height + pad;
    return boxes.some((b) => !(aMaxX <= b.minX || aMinX >= b.maxX || aMaxY <= b.minY || aMinY >= b.maxY));
  };

  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const b of boxes) {
    if (b.minX < minX) minX = b.minX;
    if (b.minY < minY) minY = b.minY;
    if (b.maxX > maxX) maxX = b.maxX;
    if (b.maxY > maxY) maxY = b.maxY;
  }

  const snap20 = (v: number) => Math.round(v / 20) * 20;
  // Prefer clean open space to the right of existing circuit, then below
  const candidates: Array<{ x: number; y: number }> = [
    { x: snap20(maxX + pad + 20), y: snap20(Math.max(0, minY)) },
    { x: snap20(maxX + pad + 20), y: snap20(Math.max(0, minY + 140)) },
    { x: snap20(Math.max(0, minX)), y: snap20(maxY + pad + 20) },
    { x: snap20(Math.max(0, minX + 260)), y: snap20(maxY + pad + 20) },
  ];
  for (const c of candidates) {
    if (!overlaps(c.x, c.y)) return c;
  }
  return { x: snap20(maxX + pad + 40), y: snap20(Math.max(0, minY)) };
}

  const handleAddComponent = useCallback(
    (def: ComponentDefinition, atX?: number, atY?: number) => {
      const access = checkCanAddParts(authSession?.user ?? null, parts, [def.type]);
      if (!access.allowed) {
        openAuthGate(access.reason ?? 'part_limit');
        return;
      }
      recordHistorySnapshot(parts, wires);
      const existingNums = parts
        .filter((p) => p.type === def.type)
        .map((p) => Number(p.id.replace(/\D/g, '')) || 0);
      const nextNum = existingNums.length ? Math.max(...existingNums) + 1 : 1;
      const prefix = def.shortName.toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 6) || 'part';
      const pos =
        atX !== undefined && atY !== undefined ? { x: atX, y: atY } : findFreePlacement(parts, def);
      const newPart: PlacedComponent = {
        id: `${prefix}${nextNum}`,
        type: def.type,
        x: pos.x,
        y: pos.y,
        rotation: 0,
        attrs: { ...def.defaultAttrs },
      };
      const nextParts = [...parts, newPart];
      const partIdSet = new Set(nextParts.map((p) => p.id));
      const probesStale =
        (scopeProbes.length === 0 || scopeProbes.every((pr) => !partIdSet.has(pr.partId))) &&
        (def.mcu || def.type === 'ic-555');
      let updatedProbes: { logic: ProbePinRef[]; scope: ProbePinRef[] } | null = null;
      if (probesStale) {
        updatedProbes = pickInitialProbes(nextParts, wires);
        setLogicProbes(updatedProbes.logic);
        setScopeProbes(updatedProbes.scope);
      }
      const existingMcuCount = parts.filter((p) => Boolean(CATALOG_MAP[p.type]?.mcu)).length;
      if (def.mcu && (existingMcuCount > 0 || files.length === 0)) {
        // Give each newly added MCU (secondary OR first MCU on an empty bench) its own clean sketch tab
        const isPy =
          def.mcu.supportedLanguages.includes('micropython') &&
          !def.mcu.supportedLanguages.includes('cpp');
        const fname = `${newPart.id}/${isPy ? 'main.py' : 'main.cpp'}`;
        if (!files.some((f) => f.name === fname)) {
          const blankFile: ProjectFile = {
            name: fname,
            language: isPy ? 'micropython' : 'cpp',
            content: isPy
              ? `# ${newPart.id} (${def.shortName})\nfrom machine import Pin\nimport time\n`
              : `// ${newPart.id} (${def.shortName})\nvoid setup() {\n  Serial.begin(115200);\n}\n\nvoid loop() {\n  delay(100);\n}\n`,
          };
          const nextFiles = [...files, blankFile];
          setFiles(nextFiles);
          setActiveFileName(fname);
          setParts(nextParts);
          workerRef.current?.send({
            type: 'load',
            parts: nextParts,
            wires,
            files: nextFiles,
            autoStart: Boolean(snapshot?.running && !snapshot?.paused),
          });
        } else {
          pushCircuitUpdate(nextParts, wires);
        }
      } else {
        pushCircuitUpdate(nextParts, wires);
      }
      if (updatedProbes) {
        workerRef.current?.send({
          type: 'setProbes',
          logicProbes: updatedProbes.logic,
          scopeProbes: updatedProbes.scope,
        });
      }
      setSelectedPartId(newPart.id);
      setSelectedWireId(null);
      if (typeof window !== 'undefined' && window.innerWidth < 900) {
        setMobileView('canvas');
      }
    },
    [authSession?.user, openAuthGate, parts, wires, files, scopeProbes, snapshot?.running, snapshot?.paused, pushCircuitUpdate, recordHistorySnapshot],
  );

  const handleDropNewPart = useCallback(
    (partType: string, x: number, y: number) => {
      const def = CATALOG_MAP[partType];
      if (def) handleAddComponent(def, x, y);
    },
    [handleAddComponent],
  );

  const handleDuplicateSelected = useCallback(() => {
    const targetIds = selectedPartIds.length > 0 ? selectedPartIds : selectedPartId ? [selectedPartId] : [];
    if (targetIds.length === 0) return;
    const originals = targetIds
      .map((id) => parts.find((p) => p.id === id))
      .filter((p): p is PlacedComponent => Boolean(p));
    if (originals.length === 0) return;
    const access = checkCanAddParts(
      authSession?.user ?? null,
      parts,
      originals.map((o) => o.type),
    );
    if (!access.allowed) {
      openAuthGate(access.reason ?? 'part_limit');
      return;
    }
    recordHistorySnapshot(parts, wires);
    const idMap = new Map<string, string>();
    const workingParts = [...parts];
    const newDups: PlacedComponent[] = [];
    for (const orig of originals) {
      const def = CATALOG_MAP[orig.type];
      if (!def) continue;
      const existingNums = workingParts
        .filter((p) => p.type === def.type)
        .map((p) => Number(p.id.replace(/\D/g, '')) || 0);
      const nextNum = existingNums.length ? Math.max(...existingNums) + 1 : 1;
      const prefix = def.shortName.toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 6) || 'part';
      const dup: PlacedComponent = {
        id: `${prefix}${nextNum}`,
        type: orig.type,
        x: orig.x + 30,
        y: orig.y + 30,
        rotation: orig.rotation,
        ...(orig.scale !== undefined ? { scale: orig.scale } : {}),
        attrs: { ...orig.attrs },
      };
      idMap.set(orig.id, dup.id);
      workingParts.push(dup);
      newDups.push(dup);
    }
    const dupWires: WireConnection[] = wires
      .filter((w) => idMap.has(w.from.partId) && idMap.has(w.to.partId))
      .map((w, idx) => ({
        ...w,
        id: `w_${Date.now().toString(36)}_${idx}_${Math.random().toString(36).slice(2, 5)}`,
        from: { partId: idMap.get(w.from.partId)!, pinId: w.from.pinId },
        to: { partId: idMap.get(w.to.partId)!, pinId: w.to.pinId },
        waypoints: w.waypoints?.map((pt) => ({ x: pt.x + 30, y: pt.y + 30 })),
      }));
    pushCircuitUpdate(workingParts, [...wires, ...dupWires]);
    setSelectedPartIds(newDups.map((d) => d.id));
    setSelectedWireId(null);
  }, [authSession?.user, openAuthGate, selectedPartIds, selectedPartId, parts, wires, pushCircuitUpdate, recordHistorySnapshot]);

  const handleSetPartLabel = useCallback(
    (partId: string, label: string) => {
      setParts((prev) =>
        prev.map((p) => (p.id === partId ? { ...p, label: label || undefined } : p)),
      );
    },
    [],
  );

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && !e.altKey && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setCmdPaletteOpen((v) => !v);
        return;
      }
      if (e.key === 'Escape') {
        setShortcutsOpen(false);
      }
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable ||
          Boolean(target.closest('.cm-editor')))
      ) {
        return;
      }
      if (e.key === '?' && !e.ctrlKey && !e.metaKey) {
        e.preventDefault();
        setShortcutsOpen((v) => !v);
        return;
      }
      if ((e.ctrlKey || e.metaKey) && !e.altKey) {
        const key = e.key.toLowerCase();
        if (key === 'z' && !e.shiftKey) {
          e.preventDefault();
          handleUndo();
        } else if (key === 'y' || (key === 'z' && e.shiftKey)) {
          e.preventDefault();
          handleRedo();
        } else if (key === 'd') {
          e.preventDefault();
          handleDuplicateSelected();
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [handleUndo, handleRedo, handleDuplicateSelected]);

  const moveWorkerTimerRef = useRef<number | null>(null);
  const scheduleWorkerGeometrySync = useCallback(
    (nextParts: PlacedComponent[], nextWires: WireConnection[]) => {
      if (moveWorkerTimerRef.current !== null) {
        window.clearTimeout(moveWorkerTimerRef.current);
      }
      moveWorkerTimerRef.current = window.setTimeout(() => {
        moveWorkerTimerRef.current = null;
        workerRef.current?.send({ type: 'updateCircuit', parts: nextParts, wires: nextWires });
      }, 160);
    },
    [],
  );

  const handleMovePart = useCallback(
    (partId: string, x: number, y: number) => {
      const target = parts.find((p) => p.id === partId);
      if (!target || (target.x === x && target.y === y)) return;
      const now = Date.now();
      if (now - lastMoveHistoryTsRef.current > 450) {
        recordHistorySnapshot(parts, wires);
      }
      lastMoveHistoryTsRef.current = now;
      const next = parts.map((p) => (p.id === partId ? { ...p, x, y } : p));
      setParts(next);
      scheduleWorkerGeometrySync(next, wires);
    },
    [parts, wires, recordHistorySnapshot, scheduleWorkerGeometrySync],
  );

  const handleMoveParts = useCallback(
    (moves: Array<{ partId: string; x: number; y: number }>) => {
      if (moves.length === 0) return;
      const moveMap = new Map(moves.map((m) => [m.partId, m]));
      let changed = false;
      for (const p of parts) {
        const m = moveMap.get(p.id);
        if (m && (p.x !== m.x || p.y !== m.y)) {
          changed = true;
          break;
        }
      }
      if (!changed) return;
      const now = Date.now();
      if (now - lastMoveHistoryTsRef.current > 450) {
        recordHistorySnapshot(parts, wires);
      }
      lastMoveHistoryTsRef.current = now;
      const next = parts.map((p) => {
        const m = moveMap.get(p.id);
        return m ? { ...p, x: m.x, y: m.y } : p;
      });
      setParts(next);
      scheduleWorkerGeometrySync(next, wires);
    },
    [parts, wires, recordHistorySnapshot, scheduleWorkerGeometrySync],
  );

  const handleRotatePart = useCallback(
    (partId: string) => {
      recordHistorySnapshot(parts, wires);
      const next = parts.map((p) =>
        p.id === partId ? { ...p, rotation: ((p.rotation + 90) % 360) as 0 | 90 | 180 | 270 } : p,
      );
      pushCircuitUpdate(next, wires);
    },
    [parts, wires, pushCircuitUpdate, recordHistorySnapshot],
  );

  const handleRotateParts = useCallback(
    (partIds: string[]) => {
      if (partIds.length === 0) return;
      const idSet = new Set(partIds);
      recordHistorySnapshot(parts, wires);
      const next = parts.map((p) =>
        idSet.has(p.id) ? { ...p, rotation: ((p.rotation + 90) % 360) as 0 | 90 | 180 | 270 } : p,
      );
      pushCircuitUpdate(next, wires);
    },
    [parts, wires, pushCircuitUpdate, recordHistorySnapshot],
  );

  const handleScalePart = useCallback(
    (partId: string, nextScale: number) => {
      const clamped = Math.round(Math.max(0.5, Math.min(2.5, nextScale)) * 100) / 100;
      const now = Date.now();
      if (now - lastMoveHistoryTsRef.current > 450) {
        recordHistorySnapshot(parts, wires);
      }
      lastMoveHistoryTsRef.current = now;
      const normalized = Math.abs(clamped - 1) < 0.001 ? undefined : clamped;
      const target = parts.find((p) => p.id === partId);
      if (!target || target.scale === normalized) return;
      const next = parts.map((p) => (p.id === partId ? { ...p, scale: normalized } : p));
      setParts(next);
      scheduleWorkerGeometrySync(next, wires);
    },
    [parts, wires, recordHistorySnapshot, scheduleWorkerGeometrySync],
  );

  const handleDeleteParts = useCallback(
    (partIds: string[]) => {
      if (partIds.length === 0) return;
      const idSet = new Set(partIds);
      recordHistorySnapshot(parts, wires);
      const nextParts = parts.filter((p) => !idSet.has(p.id));
      const nextWires = wires.filter((w) => !idSet.has(w.from.partId) && !idSet.has(w.to.partId));
      const nextFiles = pruneFilesForDeletedMcus(parts, idSet, files);
      const filesChanged =
        nextFiles.length !== files.length || nextFiles.some((f, idx) => f !== files[idx]);
      if (filesChanged) {
        setFiles(nextFiles);
        if (!nextFiles.some((f) => f.name === activeFileName)) {
          setActiveFileName(nextFiles[0]?.name ?? '');
        }
        setCompileDiags((prev) => prev.filter((d) => nextFiles.some((f) => f.name === d.file)));
        setParts(nextParts);
        setWires(nextWires);
        workerRef.current?.send({
          type: 'load',
          parts: nextParts,
          wires: nextWires,
          files: nextFiles,
          autoStart: Boolean(snapshot?.running && !snapshot?.paused && nextParts.length > 0),
        });
      } else {
        pushCircuitUpdate(nextParts, nextWires);
      }
      setSelectedPartIds((prev) => prev.filter((id) => !idSet.has(id)));
    },
    [
      parts,
      wires,
      files,
      activeFileName,
      snapshot?.running,
      snapshot?.paused,
      pushCircuitUpdate,
      recordHistorySnapshot,
    ],
  );

  const handleDeletePart = useCallback(
    (partId: string) => handleDeleteParts([partId]),
    [handleDeleteParts],
  );

  const handleAddWire = useCallback(
    (wire: WireConnection) => {
      recordHistorySnapshot(parts, wires);
      const nextWires = [...wires, wire];
      pushCircuitUpdate(parts, nextWires);
      setSelectedWireId(wire.id);
      setSelectedPartId(null);
    },
    [parts, wires, pushCircuitUpdate, recordHistorySnapshot],
  );

  const handleDeleteWire = useCallback(
    (wireId: string) => {
      recordHistorySnapshot(parts, wires);
      const nextWires = wires.filter((w) => w.id !== wireId);
      pushCircuitUpdate(parts, nextWires);
      if (selectedWireId === wireId) setSelectedWireId(null);
    },
    [parts, wires, selectedWireId, pushCircuitUpdate, recordHistorySnapshot],
  );

  const handleUpdateWireWaypoints = useCallback(
    (wireId: string, waypoints: { x: number; y: number }[]) => {
      const nextWires = wires.map((w) => (w.id === wireId ? { ...w, waypoints } : w));
      setWires(nextWires);
    },
    [wires],
  );

  const handleUpdateWireColor = useCallback(
    (wireId: string, color: string) => {
      recordHistorySnapshot(parts, wires);
      const nextWires = wires.map((w) => (w.id === wireId ? { ...w, color } : w));
      pushCircuitUpdate(parts, nextWires);
    },
    [parts, wires, pushCircuitUpdate, recordHistorySnapshot],
  );

  const handleClearWireWaypoints = useCallback(
    (wireId: string) => {
      recordHistorySnapshot(parts, wires);
      const nextWires = wires.map((w) => (w.id === wireId ? { ...w, waypoints: undefined } : w));
      pushCircuitUpdate(parts, nextWires);
    },
    [parts, wires, pushCircuitUpdate, recordHistorySnapshot],
  );

  const handleQuickProbeLogic = useCallback(
    (slot: number, endpoint: WireEndpoint) => {
      const next = [...logicProbes];
      while (next.length <= slot) next.push(endpoint);
      next[slot] = endpoint;
      setLogicProbes(next);
      workerRef.current?.send({ type: 'setProbes', logicProbes: next, scopeProbes });
      setLowerTab('logic');
    },
    [logicProbes, scopeProbes],
  );

  const handleQuickProbeScope = useCallback(
    (slot: number, endpoint: WireEndpoint) => {
      const next = [...scopeProbes];
      while (next.length <= slot) next.push(endpoint);
      next[slot] = endpoint;
      setScopeProbes(next);
      workerRef.current?.send({ type: 'setProbes', logicProbes, scopeProbes: next });
      setLowerTab('scope');
    },
    [logicProbes, scopeProbes],
  );

  const handleStartResizeRightDock = useCallback((e: React.PointerEvent<HTMLDivElement>) => {
    e.preventDefault();
    const startX = e.clientX;
    const startWidth = rightDockWidth;
    const onMove = (ev: PointerEvent) => {
      const maxW = Math.min(760, (workspaceRef.current?.clientWidth ?? 1200) - 240);
      const next = Math.max(280, Math.min(maxW, startWidth + (startX - ev.clientX)));
      setRightDockWidth(Math.round(next));
    };
    const onUp = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
  }, [rightDockWidth]);

  const handleStartResizeUpperPane = useCallback((e: React.PointerEvent<HTMLDivElement>) => {
    e.preventDefault();
    const dockEl = rightDockRef.current;
    if (!dockEl) return;
    const onMove = (ev: PointerEvent) => {
      const rect = dockEl.getBoundingClientRect();
      if (rect.height <= 0) return;
      const pct = ((ev.clientY - rect.top) / rect.height) * 100;
      setUpperPanePct(Math.max(20, Math.min(76, Math.round(pct))));
    };
    const onUp = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
  }, []);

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
    const access = checkCanExportOrSave(authSession?.user ?? null, 'export');
    if (!access.allowed) {
      openAuthGate(access.reason ?? 'export_locked');
      return;
    }
    const jsonText = JSON.stringify(toWokwiDiagramJson(parts, wires), null, 2);
    const blob = new Blob([jsonText], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${activeTemplateId}-diagram.json`;
    a.click();
    URL.revokeObjectURL(url);
  }, [authSession?.user, openAuthGate, parts, wires, activeTemplateId]);

  const handleExportSvg = useCallback(() => {
    const access = checkCanExportOrSave(authSession?.user ?? null, 'export');
    if (!access.allowed) {
      openAuthGate(access.reason ?? 'export_locked');
      return;
    }
    const svgEl = document.querySelector('[data-testid="workbench-svg"]') as SVGSVGElement | null;
    if (!svgEl) return;
    const rect = svgEl.getBoundingClientRect();
    const w = Math.max(400, Math.round(rect.width || 1200));
    const h = Math.max(300, Math.round(rect.height || 800));
    const clone = svgEl.cloneNode(true) as SVGSVGElement;
    clone.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
    clone.setAttribute('width', String(w));
    clone.setAttribute('height', String(h));
    if (!clone.getAttribute('viewBox')) {
      clone.setAttribute('viewBox', `0 0 ${w} ${h}`);
    }
    const bgRect = document.createElementNS('http://www.w3.org/2000/svg', 'rect');
    bgRect.setAttribute('width', '100%');
    bgRect.setAttribute('height', '100%');
    bgRect.setAttribute('fill', theme === 'dark' ? '#0b0f14' : '#f5f6f8');
    clone.insertBefore(bgRect, clone.firstChild);

    const markup = new XMLSerializer().serializeToString(clone);
    const blob = new Blob([markup], { type: 'image/svg+xml;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${activeTemplateId}-schematic.svg`;
    a.click();
    URL.revokeObjectURL(url);
  }, [authSession?.user, openAuthGate, activeTemplateId, theme]);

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
  const activeTemplateTitle =
    activeTemplateId === 'empty-workbench'
      ? lang === 'tr'
        ? 'Boş Tezgah'
        : 'Empty Workbench'
      : activeTemplate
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
    <div
      className="wb-app"
      data-testid="silicore-app"
      data-mobile-view={mobileView}
      data-viewport={isMobile ? 'mobile' : isTablet ? 'tablet' : 'desktop'}
    >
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
        canRotateOrDelete={Boolean(selectedPartIds.length > 0 || selectedWireId)}
        leftPanelOpen={leftPanelOpen}
        canUndo={historyState.canUndo}
        canRedo={historyState.canRedo}
        onToggleLeftPanel={() => setLeftPanelOpen((o) => !o)}
        onUndo={handleUndo}
        onRedo={handleRedo}
        onResetTemplate={handleResetTemplate}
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
        onRotateSelected={() => selectedPartIds.length > 0 && handleRotateParts(selectedPartIds)}
        onDeleteSelected={() => {
          if (selectedWireId) handleDeleteWire(selectedWireId);
          else if (selectedPartIds.length > 0) handleDeleteParts(selectedPartIds);
        }}
        onOpenTemplates={() => setTemplatesOpen(true)}
        onNewEmptyWorkbench={handleNewEmptyWorkbench}
        onOpenGrader={() => setGraderOpen(true)}
        onOpenDatasheets={() => setDatasheetPartType(selectedPart?.type ?? 'arduino-uno')}
        onOpenUserGuide={() => setUserGuideOpen(true)}
        onOpenKvkk={() => setLegalKvkkOpen(true)}
        onOpenAuth={() => openAuthGate(null)}
        authUser={authSession?.user ?? null}
        onExportJson={handleExportJson}
        onExportSvg={handleExportSvg}
        onImportJsonClick={() => fileInputRef.current?.click()}
      />

      <main ref={workspaceRef} className="wb-workspace">
        {/* Left Palette + Part/Wire Inspector */}
        <aside className={`wb-sidebar-left ${leftPanelOpen ? '' : 'collapsed'}`}>
          <ComponentPalette lang={lang} onAddComponent={handleAddComponent} />
          <InspectorSidebar
            lang={lang}
            selectedPart={selectedPart}
            selectedWire={selectedWire}
            snapshot={snapshot}
            onSetPartAttrs={handleSetPartAttrs}
            onRotatePart={handleRotatePart}
            onScalePart={handleScalePart}
            onDeletePart={handleDeletePart}
            onDuplicatePart={() => handleDuplicateSelected()}
            onSetPartLabel={handleSetPartLabel}
            onOpenDatasheet={(partType) => setDatasheetPartType(partType)}
            onDeleteWire={handleDeleteWire}
            onUpdateWireColor={handleUpdateWireColor}
            onClearWireWaypoints={handleClearWireWaypoints}
          />
        </aside>

        {/* Center Workbench Circuit Canvas (Single or Dual Split) + Floating DMM Overlay */}
        <section className="wb-center-col">
          <div
            ref={canvasSplitWrapRef}
            className="wb-canvas-area"
            data-split-mode={canvasSplit}
            style={
              canvasSplit === 'none'
                ? undefined
                : {
                    display: 'flex',
                    flexDirection: canvasSplit === 'vertical' ? 'row' : 'column',
                  }
            }
          >
            <div
              data-testid="canvas-pane-primary"
              style={{
                position: 'relative',
                minWidth: 0,
                minHeight: 0,
                ...(canvasSplit === 'none'
                  ? { width: '100%', height: '100%' }
                  : { flex: `0 0 ${canvasSplitPct}%` }),
              }}
            >
              <WorkbenchCanvas
                parts={parts}
                wires={wires}
                snapshot={snapshot}
                selectedPartId={selectedPartId}
                selectedPartIds={selectedPartIds}
                selectedWireId={selectedWireId}
                toolMode={toolMode}
                wireColor={wireColor}
                dmmProbes={dmmProbes}
                lang={lang}
                fitSignal={fitSignal}
                paneLabel={canvasSplit !== 'none' ? (lang === 'tr' ? 'Tezgah A' : 'Bench A') : undefined}
                splitMode={canvasSplit}
                onToggleSplit={handleCycleCanvasSplit}
                onSelectPart={setSelectedPartId}
                onSelectParts={setSelectedPartIds}
                onSelectWire={setSelectedWireId}
                onMovePart={handleMovePart}
                onMoveParts={handleMoveParts}
                onRotatePart={handleRotatePart}
                onRotateParts={handleRotateParts}
                onScalePart={handleScalePart}
                onDeletePart={handleDeletePart}
                onDeleteParts={handleDeleteParts}
                onAddWire={handleAddWire}
                onDeleteWire={handleDeleteWire}
                onUpdateWireWaypoints={handleUpdateWireWaypoints}
                onSetPartAttrs={handleSetPartAttrs}
                onDmmProbeSelect={(slot, ep) =>
                  setDmmProbes((prev) => ({ ...prev, [slot]: ep }))
                }
                onQuickProbeLogic={handleQuickProbeLogic}
                onQuickProbeScope={handleQuickProbeScope}
                onDropNewPart={handleDropNewPart}
                onInspectSelected={() => setMobileView('parts')}
              />
            </div>

            {canvasSplit !== 'none' && (
              <>
                <div
                  className={canvasSplit === 'vertical' ? 'wb-splitter-v' : 'wb-splitter-h'}
                  role="separator"
                  aria-orientation={canvasSplit === 'vertical' ? 'vertical' : 'horizontal'}
                  onPointerDown={handleStartResizeCanvasSplit}
                />
                <div
                  data-testid="canvas-pane-secondary"
                  style={{
                    position: 'relative',
                    flex: '1 1 0',
                    minWidth: 0,
                    minHeight: 0,
                  }}
                >
                  <WorkbenchCanvas
                    parts={parts}
                    wires={wires}
                    snapshot={snapshot}
                    selectedPartId={selectedPartId}
                    selectedPartIds={selectedPartIds}
                    selectedWireId={selectedWireId}
                    toolMode={toolMode}
                    wireColor={wireColor}
                    dmmProbes={dmmProbes}
                    lang={lang}
                    fitSignal={fitSignal}
                    paneLabel={lang === 'tr' ? 'Tezgah B' : 'Bench B'}
                    splitMode={canvasSplit}
                    onToggleSplit={handleCycleCanvasSplit}
                    onClosePane={() => setCanvasSplit('none')}
                    onSelectPart={setSelectedPartId}
                    onSelectParts={setSelectedPartIds}
                    onSelectWire={setSelectedWireId}
                    onMovePart={handleMovePart}
                    onMoveParts={handleMoveParts}
                    onRotatePart={handleRotatePart}
                    onRotateParts={handleRotateParts}
                    onScalePart={handleScalePart}
                    onDeletePart={handleDeletePart}
                    onDeleteParts={handleDeleteParts}
                    onAddWire={handleAddWire}
                    onDeleteWire={handleDeleteWire}
                    onUpdateWireWaypoints={handleUpdateWireWaypoints}
                    onSetPartAttrs={handleSetPartAttrs}
                    onDmmProbeSelect={(slot, ep) =>
                      setDmmProbes((prev) => ({ ...prev, [slot]: ep }))
                    }
                    onQuickProbeLogic={handleQuickProbeLogic}
                    onQuickProbeScope={handleQuickProbeScope}
                    onDropNewPart={handleDropNewPart}
                    onInspectSelected={() => setMobileView('parts')}
                  />
                </div>
              </>
            )}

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

        <div
          className="wb-splitter-v"
          role="separator"
          aria-orientation="vertical"
          onPointerDown={handleStartResizeRightDock}
        />

        {/* Right Dock: Upper Code/diagram.json + Lower 8 Bench Instruments */}
        <aside
          ref={rightDockRef}
          className="wb-right-dock"
          style={effectiveRightDockWidth ? { width: effectiveRightDockWidth } : undefined}
        >
          <section
            className="wb-dock-upper"
            style={isMobile ? undefined : { height: `${upperPanePct}%`, flex: 'none' }}
          >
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
              <button
                type="button"
                data-testid="tab-guide"
                className={`wb-tab ${upperTab === 'guide' ? 'active' : ''}`}
                onClick={() => setUpperTab('guide')}
              >
                <span>{lang === 'tr' ? 'Rehber' : 'Guide'}</span>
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
                  codeDirty={codeDirty}
                  buildStatus={buildStatus}
                  onSelectFile={setActiveFileName}
                  onChangeFileContent={(name, content) => {
                    setCodeDirty(true);
                    setBuildStatus('idle');
                    setFiles((prev) =>
                      prev.map((f) => (f.name === name ? { ...f, content } : f)),
                    );
                  }}
                  onAddFile={(file) => {
                    setCodeDirty(true);
                    setBuildStatus('idle');
                    setFiles((prev) => [...prev, file]);
                  }}
                  onDeleteFile={handleDeleteFile}
                  onCompileAndLoad={handleCompileAndLoad}
                />
              ) : upperTab === 'diagram' ? (
                <DiagramJsonPanel
                  parts={parts}
                  wires={wires}
                  theme={theme}
                  lang={lang}
                  resetKey={projectResetKey}
                  onApplyDiagram={(nextParts, nextWires) => {
                    const wasRunning = Boolean(snapshot?.running && !snapshot?.paused);
                    loadFullProject(nextParts, nextWires, files, activeTemplateId);
                    if (wasRunning) {
                      workerRef.current?.send({ type: 'start' });
                    }
                  }}
                />
              ) : (
                <ProjectGuidePanel
                  template={PROJECT_TEMPLATES.find((tpl) => tpl.id === activeTemplateId) ?? null}
                  parts={parts}
                  wires={wires}
                  lang={lang}
                  running={Boolean(snapshot?.running && !snapshot?.paused)}
                  onStartSim={handleStartOrResume}
                  onSendSerialCommand={(cmd) => {
                    const firstMcu = snapshot
                      ? Array.from(snapshot.mcuTelemetry.keys())[0] ?? ''
                      : '';
                    if (!snapshot?.running) {
                      handleStartOrResume();
                    }
                    workerRef.current?.send({ type: 'serialRx', partId: firstMcu, text: `${cmd}\n` });
                    setLowerTab('serial');
                  }}
                />
              )}
            </div>
          </section>

          <div
            className="wb-splitter-h"
            role="separator"
            aria-orientation="horizontal"
            onPointerDown={handleStartResizeUpperPane}
          />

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
              <div
                style={{
                  marginLeft: 'auto',
                  display: 'flex',
                  alignItems: 'center',
                  gap: 4,
                  paddingRight: 4,
                  flexShrink: 0,
                }}
              >
                <button
                  type="button"
                  className="wb-mini-btn"
                  data-testid="btn-spawn-serial-popup"
                  title={
                    lang === 'tr'
                      ? 'Yeni Ayrı Seri Monitör Penceresi Aç (2., 3. seri monitör)'
                      : 'Open New Floating Serial Monitor Window'
                  }
                  onClick={() => openFloatingInstrument('serial')}
                >
                  +{lang === 'tr' ? 'Seri' : 'Serial'}
                </button>
                <button
                  type="button"
                  className="wb-mini-btn"
                  data-testid="btn-popout-instrument"
                  title={
                    lang === 'tr'
                      ? 'Aktif Göstergeyi Ayrı Pop-up Pencerede Aç'
                      : 'Pop Out Active Instrument into Floating Window'
                  }
                  onClick={() => openFloatingInstrument(lowerTab)}
                >
                  ⧉
                </button>
              </div>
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
                  resetKey={projectResetKey}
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
                <SiliconInspectorPanel
                  snapshot={snapshot}
                  parts={parts}
                  lang={lang}
                  onSetPartAttrs={handleSetPartAttrs}
                />
              )}
              {lowerTab === 'bus' && <BusSnifferPanel snapshot={snapshot} lang={lang} />}
              {lowerTab === 'power' && (
                <PowerAndErcPanel
                  snapshot={snapshot}
                  parts={parts}
                  lang={lang}
                  onSelectPart={(id) => {
                    setSelectedPartId(id);
                    setSelectedWireId(null);
                    if (isMobile) setMobileView('canvas');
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
            onClick={() => {
              setLowerTab('power');
              if (isMobile) setMobileView('instruments');
            }}
          >
            {t.ercIssues}: {errCount} err / {warnCount} warn
          </button>
          <span className="wb-hide-sm">
            {parts.length} {lang === 'tr' ? 'parça' : 'parts'} · {wires.length} {lang === 'tr' ? 'kablo' : 'wires'} · Ctrl+K
          </span>
          <button
            type="button"
            className="wb-mini-btn wb-hide-sm"
            data-testid="btn-kvkk-footer"
            title={lang === 'tr' ? 'KVKK Aydınlatma & Çerez Politikası' : 'KVKK Privacy & Cookies'}
            style={{
              height: 18,
              padding: '0 6px',
              fontSize: 10.5,
              borderColor: !consentDismissed ? 'var(--accent-copper)' : undefined,
              color: !consentDismissed ? 'var(--accent-copper)' : undefined,
            }}
            onClick={() => setLegalKvkkOpen(true)}
          >
            {!consentDismissed
              ? lang === 'tr'
                ? 'KVKK · Sıfır İzleyici Çerez'
                : 'Privacy · Zero Trackers'
              : 'KVKK'}
          </button>
          {!consentDismissed && (
            <button
              type="button"
              className="wb-mini-btn wb-hide-sm"
              data-testid="btn-dismiss-kvkk-notice"
              title={lang === 'tr' ? 'Bilgilendirmeyi onayla' : 'Acknowledge notice'}
              style={{ height: 18, padding: '0 5px', fontSize: 10 }}
              onClick={acknowledgeConsent}
            >
              ✓
            </button>
          )}
          <button
            type="button"
            className="wb-mini-btn wb-hide-sm"
            data-testid="btn-shortcuts-hint"
            title={lang === 'tr' ? 'Klavye Kısayolları (?)' : 'Keyboard Shortcuts (?)'}
            style={{ height: 18, padding: '0 6px', fontSize: 10.5 }}
            onClick={() => setShortcutsOpen(true)}
          >
            ?
          </button>
        </div>
      </footer>

      {/* Mobile Bottom Navigation Bar (< 900px) */}
      <nav className="wb-mobile-nav" data-testid="mobile-nav" aria-label="Mobile Navigation">
        <button
          type="button"
          data-testid="mobile-tab-canvas"
          className={`wb-mobile-nav-btn ${mobileView === 'canvas' ? 'active' : ''}`}
          onClick={() => setMobileView('canvas')}
        >
          <span>{lang === 'tr' ? 'Devre' : 'Circuit'}</span>
        </button>
        <button
          type="button"
          data-testid="mobile-tab-parts"
          className={`wb-mobile-nav-btn ${mobileView === 'parts' ? 'active' : ''}`}
          onClick={() => setMobileView('parts')}
        >
          <span>{lang === 'tr' ? 'Parçalar' : 'Parts'}</span>
        </button>
        <button
          type="button"
          data-testid="mobile-tab-code"
          className={`wb-mobile-nav-btn ${mobileView === 'code' ? 'active' : ''}`}
          onClick={() => setMobileView('code')}
        >
          <span>{lang === 'tr' ? 'Kod' : 'Code'}</span>
          {compileErrCount > 0 && <span className="wb-tab-badge err">{compileErrCount}</span>}
        </button>
        <button
          type="button"
          data-testid="mobile-tab-instruments"
          className={`wb-mobile-nav-btn ${mobileView === 'instruments' ? 'active' : ''}`}
          onClick={() => setMobileView('instruments')}
        >
          <span>{lang === 'tr' ? 'Analiz' : 'Lab'}</span>
          {(errCount > 0 || warnCount > 0) && (
            <span className={`wb-tab-badge ${errCount > 0 ? 'err' : ''}`}>
              {errCount + warnCount}
            </span>
          )}
        </button>
      </nav>

      {/* Detachable Multi-Serial & Floating Pop-Out Instrument Windows */}
      {floatingWindows.map((win) => (
        <FloatingInstrumentWindow
          key={win.id}
          win={win}
          lang={lang}
          onFocus={focusFloatingWindow}
          onUpdate={updateFloatingWindow}
          onClose={closeFloatingWindow}
        >
          {(win.kind === 'serial' || win.kind === 'plotter') && (
            <SerialMonitorPanel
              snapshot={snapshot}
              mode={win.kind === 'serial' ? 'monitor' : 'plotter'}
              lang={lang}
              initialMcuId={win.initialMcuId}
              onSendSerialRx={(partId, text) =>
                workerRef.current?.send({ type: 'serialRx', partId, text })
              }
            />
          )}
          {win.kind === 'logic' && (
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
          {win.kind === 'scope' && (
            <OscilloscopePanel
              snapshot={snapshot}
              parts={parts}
              scopeProbes={scopeProbes}
              resetKey={projectResetKey}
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
          {win.kind === 'silicon' && (
            <SiliconInspectorPanel
              snapshot={snapshot}
              parts={parts}
              lang={lang}
              onSetPartAttrs={handleSetPartAttrs}
            />
          )}
          {win.kind === 'bus' && <BusSnifferPanel snapshot={snapshot} lang={lang} />}
          {win.kind === 'power' && (
            <PowerAndErcPanel
              snapshot={snapshot}
              parts={parts}
              lang={lang}
              onSelectPart={(id) => {
                setSelectedPartId(id);
                setSelectedWireId(null);
              }}
            />
          )}
        </FloatingInstrumentWindow>
      ))}

      <TemplateGalleryModal
        open={templatesOpen}
        lang={lang}
        activeTemplateId={activeTemplateId}
        onSelectTemplate={handleSelectTemplate}
        onNewEmptyWorkbench={handleNewEmptyWorkbench}
        onClose={() => setTemplatesOpen(false)}
      />

      <ClassroomGraderModal
        open={graderOpen}
        lang={lang}
        parts={parts}
        wires={wires}
        files={files}
        activeTemplateId={activeTemplateId}
        onRunScenario={handleRunScenario}
        onClose={() => setGraderOpen(false)}
      />

      <CommandPaletteModal
        open={cmdPaletteOpen}
        lang={lang}
        onClose={() => setCmdPaletteOpen(false)}
        onSelectTemplate={handleSelectTemplate}
        onAddComponent={handleAddComponent}
        onRunOrPause={() => {
          if (!snapshot?.running || snapshot?.paused) handleStartOrResume();
          else workerRef.current?.send({ type: 'pause' });
        }}
        onResetSim={() => {
          piezoRef.current?.stopTone();
          workerRef.current?.send({ type: 'reset' });
        }}
        onOpenGrader={() => setGraderOpen(true)}
        onToggleTheme={() => setTheme((prev) => (prev === 'dark' ? 'light' : 'dark'))}
        onToggleLang={() => setLang((prev) => (prev === 'tr' ? 'en' : 'tr'))}
        onExportJson={handleExportJson}
        onResetTemplate={handleResetTemplate}
        onOpenShortcuts={() => setShortcutsOpen(true)}
      />

      <KeyboardShortcutsModal
        open={shortcutsOpen}
        lang={lang}
        onClose={() => setShortcutsOpen(false)}
      />

      <DatasheetViewerModal
        open={datasheetPartType !== null}
        initialPartType={datasheetPartType}
        lang={lang}
        onClose={() => setDatasheetPartType(null)}
      />

      <UserGuideModal
        open={userGuideOpen}
        lang={lang}
        onClose={() => setUserGuideOpen(false)}
        onOpenTemplates={() => setTemplatesOpen(true)}
        onOpenAuth={!authSession ? () => openAuthGate(null) : undefined}
      />

      <AuthModal
        open={authModalOpen}
        lang={lang}
        session={authSession}
        gateReason={authGateReason}
        currentParts={parts}
        currentWires={wires}
        currentFiles={files}
        currentMcuType={parts.find((p) => Boolean(CATALOG_MAP[p.type]?.mcu))?.type ?? 'custom'}
        defaultProjectTitle={
          activeTemplate ? (lang === 'tr' ? activeTemplate.titleTr : activeTemplate.titleEn) : 'SILICORE Proje'
        }
        onAuthSuccess={(sess) => {
          setAuthSession(sess);
          setAuthGateReason(null);
        }}
        onLogout={() => {
          saveStoredAuth(null);
          setAuthSession(null);
          setAuthGateReason(null);
        }}
        onLoadProject={(_title, loadedParts, loadedWires, loadedFiles) => {
          setActiveTemplateId('custom');
          setParts(loadedParts);
          setWires(loadedWires);
          setFiles(loadedFiles);
          setActiveFileName(loadedFiles[0]?.name ?? '');
          setSelectedPartIds([]);
          setSelectedWireId(null);
          const nextProbes = pickInitialProbes(loadedParts, loadedWires);
          setLogicProbes(nextProbes.logic);
          setScopeProbes(nextProbes.scope);
          workerRef.current?.send({
            type: 'load',
            parts: loadedParts,
            wires: loadedWires,
            files: loadedFiles,
            autoStart: false,
          });
          workerRef.current?.send({
            type: 'setProbes',
            logicProbes: nextProbes.logic,
            scopeProbes: nextProbes.scope,
          });
        }}
        onOpenKvkk={() => setLegalKvkkOpen(true)}
        onClose={() => {
          setAuthModalOpen(false);
          setAuthGateReason(null);
        }}
      />

      <LegalKvkkModal
        open={legalKvkkOpen}
        lang={lang}
        onAcceptAll={acknowledgeConsent}
        onClose={() => setLegalKvkkOpen(false)}
      />
    </div>
  );
};

export default App;
