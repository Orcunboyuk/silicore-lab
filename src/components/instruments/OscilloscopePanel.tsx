import React, { useEffect, useMemo, useRef, useState } from 'react';
import { CATALOG_MAP } from '../../catalog';
import type { Lang } from '../../i18n';
import type { ProbePinRef } from '../../sim/SimulationEngine';
import type { OscilloscopeSample, PlacedComponent, SimStateSnapshot } from '../../types/simulator';
import { computeScopeFft, measureScopeChannel } from '../../utils/signalMath';

export interface OscilloscopePanelProps {
  snapshot: SimStateSnapshot | null;
  parts: PlacedComponent[];
  scopeProbes: ProbePinRef[];
  onChangeProbes: (next: ProbePinRef[]) => void;
  lang: Lang;
  resetKey?: string | number;
}

const SCOPE_CH_COLORS = ['#eab308', '#38bdf8', '#a855f7', '#22c55e'];

export function sliceScopeTriggerWindow(
  samples: OscilloscopeSample[],
  triggerMode: 'free' | 'rising' | 'falling',
  triggerCh: 0 | 1 | 2 | 3,
  triggerLevelV: number,
  timeZoom: 1 | 2 | 4,
): OscilloscopeSample[] {
  const winLen = Math.max(40, Math.floor(400 / timeZoom));
  if (triggerMode === 'free' || samples.length < 2) {
    return samples.slice(-winLen);
  }
  const minSearch = Math.max(1, samples.length - 800);
  const findCrossing = (startIdx: number): number => {
    for (let i = startIdx; i >= minSearch; i--) {
      const prev = samples[i - 1].ch[triggerCh] ?? 0;
      const cur = samples[i].ch[triggerCh] ?? 0;
      const crossing =
        triggerMode === 'rising'
          ? prev < triggerLevelV && cur >= triggerLevelV
          : prev > triggerLevelV && cur <= triggerLevelV;
      if (crossing) return i;
    }
    return -1;
  };
  const preferredStart = Math.max(1, samples.length - Math.floor(winLen * 0.75));
  let triggerIdx = findCrossing(preferredStart);
  if (triggerIdx < 0) triggerIdx = findCrossing(samples.length - 1);
  if (triggerIdx < 0) return samples.slice(-winLen);
  const start = Math.max(0, triggerIdx - Math.floor(winLen * 0.2));
  return samples.slice(start, start + winLen);
}

export const OscilloscopePanel: React.FC<OscilloscopePanelProps> = ({
  snapshot,
  parts,
  scopeProbes,
  onChangeProbes,
  lang,
  resetKey,
}) => {
  const scopeCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const fftCanvasRef = useRef<HTMLCanvasElement | null>(null);

  const [vPerDiv, setVPerDiv] = useState(1);
  const [showFft, setShowFft] = useState(true);
  const [fftCh, setFftCh] = useState<0 | 1 | 2 | 3>(0);
  const [editingCh, setEditingCh] = useState<number | null>(null);
  const [enabledCh, setEnabledCh] = useState([true, true, true, true]);
  const [triggerMode, setTriggerMode] = useState<'free' | 'rising' | 'falling'>('free');
  const [triggerCh, setTriggerCh] = useState<0 | 1 | 2 | 3>(0);
  const [triggerLevelV, setTriggerLevelV] = useState(2.0);
  const [timeZoom, setTimeZoom] = useState<1 | 2 | 4>(1);
  const [frozen, setFrozen] = useState(false);
  const [frozenSamples, setFrozenSamples] = useState<OscilloscopeSample[]>([]);

  useEffect(() => {
    setFrozen(false);
    setFrozenSamples([]);
  }, [resetKey]);

  const baseSamples = useMemo(
    () => (frozen ? frozenSamples : (snapshot?.scopeSamples ?? [])),
    [frozen, frozenSamples, snapshot?.scopeSamples],
  );

  const visibleSamples = useMemo(
    () => sliceScopeTriggerWindow(baseSamples, triggerMode, triggerCh, triggerLevelV, timeZoom),
    [baseSamples, triggerMode, triggerCh, triggerLevelV, timeZoom],
  );

  const allPinOptions = useMemo(() => {
    const opts: { label: string; ref: ProbePinRef }[] = [];
    for (const part of parts) {
      if (part.type.startsWith('breadboard')) continue;
      const def = CATALOG_MAP[part.type];
      if (!def) continue;
      for (const pin of def.pins) {
        opts.push({
          label: `${part.id}:${pin.name}`,
          ref: { partId: part.id, pinId: pin.id },
        });
      }
    }
    return opts;
  }, [parts]);

  const metrics = useMemo(() => {
    return ([0, 1, 2, 3] as const).map((idx) => measureScopeChannel(baseSamples, idx));
  }, [baseSamples]);

  const fftData = useMemo(() => {
    if (!showFft) return { bins: [], sampleRateHz: 0, dominantFreqHz: 0 };
    return computeScopeFft(baseSamples, fftCh);
  }, [baseSamples, fftCh, showFft]);

  // Draw Time-Domain Scope Canvas
  useEffect(() => {
    const cvs = scopeCanvasRef.current;
    if (!cvs) return;
    const dpr = window.devicePixelRatio || 1;
    const rect = cvs.getBoundingClientRect();
    const cssW = Math.max(300, Math.floor(rect.width || 460));
    const cssH = 190;
    if (cvs.width !== cssW * dpr || cvs.height !== cssH * dpr) {
      cvs.width = cssW * dpr;
      cvs.height = cssH * dpr;
    }
    const ctx = cvs.getContext('2d');
    if (!ctx) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    ctx.fillStyle = '#070a0e';
    ctx.fillRect(0, 0, cssW, cssH);

    // 10x8 graticule
    ctx.strokeStyle = '#182230';
    ctx.lineWidth = 1;
    for (let gx = 1; gx < 10; gx++) {
      const x = (gx / 10) * cssW;
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, cssH);
      ctx.stroke();
    }
    for (let gy = 1; gy < 8; gy++) {
      const y = (gy / 8) * cssH;
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(cssW, y);
      ctx.stroke();
    }

    // Ground baseline (bottom-most major line at 7/8 height)
    const gndY = (7 / 8) * cssH;
    ctx.strokeStyle = '#2d3b4e';
    ctx.beginPath();
    ctx.moveTo(0, gndY);
    ctx.lineTo(cssW, gndY);
    ctx.stroke();

    const pxPerVolt = cssH / 8 / vPerDiv;

    if (triggerMode !== 'free') {
      const trigY = Math.max(0, Math.min(cssH, gndY - triggerLevelV * pxPerVolt));
      ctx.save();
      ctx.strokeStyle = '#f59e0b';
      ctx.lineWidth = 1;
      ctx.setLineDash([4, 3]);
      ctx.beginPath();
      ctx.moveTo(0, trigY);
      ctx.lineTo(cssW, trigY);
      ctx.stroke();
      ctx.restore();
    }

    const slice = visibleSamples;

    if (slice.length > 1) {
      for (let c = 0; c < 4; c++) {
        if (!enabledCh[c]) continue;
        ctx.strokeStyle = SCOPE_CH_COLORS[c];
        ctx.lineWidth = 1.7;
        ctx.beginPath();
        for (let i = 0; i < slice.length; i++) {
          const x = (i / (slice.length - 1)) * cssW;
          const y = Math.max(4, Math.min(cssH - 4, gndY - (slice[i].ch[c] ?? 0) * pxPerVolt));
          if (i === 0) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        }
        ctx.stroke();
      }
    }
  }, [visibleSamples, vPerDiv, enabledCh, triggerMode, triggerLevelV]);

  // Draw FFT Frequency Spectrum Canvas
  useEffect(() => {
    if (!showFft) return;
    const cvs = fftCanvasRef.current;
    if (!cvs) return;
    const dpr = window.devicePixelRatio || 1;
    const rect = cvs.getBoundingClientRect();
    const cssW = Math.max(300, Math.floor(rect.width || 460));
    const cssH = 120;
    if (cvs.width !== cssW * dpr || cvs.height !== cssH * dpr) {
      cvs.width = cssW * dpr;
      cvs.height = cssH * dpr;
    }
    const ctx = cvs.getContext('2d');
    if (!ctx) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    ctx.fillStyle = '#070a0e';
    ctx.fillRect(0, 0, cssW, cssH);

    ctx.strokeStyle = '#182230';
    ctx.lineWidth = 1;
    for (let gy = 1; gy < 4; gy++) {
      const y = (gy / 4) * cssH;
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(cssW, y);
      ctx.stroke();
    }

    const { bins, sampleRateHz, dominantFreqHz } = fftData;
    if (bins.length > 0) {
      ctx.strokeStyle = SCOPE_CH_COLORS[fftCh];
      ctx.fillStyle = 'rgba(56, 189, 248, 0.16)';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      const n = bins.length;
      for (let i = 0; i < n; i++) {
        const x = (i / Math.max(1, n - 1)) * cssW;
        const normDb = Math.max(0, Math.min(1, (bins[i].magnitudeDb + 80) / 80));
        const y = cssH - 14 - normDb * (cssH - 28);
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.stroke();
      ctx.fillStyle = '#e6edf3';
      ctx.font = '10px ui-monospace, monospace';
      ctx.fillText(
        `FFT CH${fftCh + 1} · Fs=${Math.round(sampleRateHz)}Hz · Peak=${dominantFreqHz > 0 ? `${dominantFreqHz.toFixed(1)}Hz` : 'DC'}`,
        6,
        12,
      );
    } else {
      ctx.fillStyle = '#687689';
      ctx.font = '10px ui-monospace, monospace';
      ctx.fillText(lang === 'tr' ? 'FFT için en az 16 örnek gerekli' : 'Need >=16 samples for FFT', 8, 16);
    }
  }, [fftData, fftCh, showFft, lang]);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100%' }}>
      <div className="wb-inst-toolbar" style={{ justifyContent: 'space-between' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 5, flexWrap: 'wrap' }}>
          <select
            className="wb-select"
            style={{ height: 22, fontSize: 11 }}
            value={vPerDiv}
            onChange={(e) => setVPerDiv(Number(e.target.value))}
          >
            <option value={0.5}>0.5 V/div</option>
            <option value={1}>1.0 V/div</option>
            <option value={2}>2.0 V/div</option>
            <option value={5}>5.0 V/div</option>
          </select>

          {([0, 1, 2, 3] as const).map((c) => (
            <button
              key={c}
              type="button"
              className={`wb-pill ${enabledCh[c] ? 'active' : ''}`}
              style={{
                borderColor: enabledCh[c] ? SCOPE_CH_COLORS[c] : undefined,
                color: enabledCh[c] ? SCOPE_CH_COLORS[c] : undefined,
              }}
              onClick={() =>
                setEnabledCh((prev) => prev.map((v, i) => (i === c ? !v : v)))
              }
            >
              CH{c + 1}
            </button>
          ))}

          <select
            className="wb-select"
            style={{ height: 22, fontSize: 11 }}
            value={triggerMode}
            onChange={(e) => setTriggerMode(e.target.value as 'free' | 'rising' | 'falling')}
          >
            <option value="free">Free</option>
            <option value="rising">Rising</option>
            <option value="falling">Falling</option>
          </select>

          <select
            className="wb-select"
            style={{ height: 22, fontSize: 11 }}
            value={triggerCh}
            disabled={triggerMode === 'free'}
            onChange={(e) => setTriggerCh(Number(e.target.value) as 0 | 1 | 2 | 3)}
          >
            <option value={0}>CH1</option>
            <option value={1}>CH2</option>
            <option value={2}>CH3</option>
            <option value={3}>CH4</option>
          </select>

          <input
            className="wb-input"
            type="number"
            step={0.5}
            min={0}
            max={12}
            value={triggerLevelV}
            onChange={(e) => setTriggerLevelV(Number(e.target.value))}
            style={{ height: 22, fontSize: 11, width: 48 }}
          />

          <select
            className="wb-select"
            style={{ height: 22, fontSize: 11 }}
            value={timeZoom}
            onChange={(e) => setTimeZoom(Number(e.target.value) as 1 | 2 | 4)}
          >
            <option value={1}>1x</option>
            <option value={2}>2x</option>
            <option value={4}>4x</option>
          </select>

          <button
            type="button"
            data-testid="btn-scope-hold"
            className={`wb-pill ${frozen ? 'active' : ''}`}
            onClick={() => {
              if (frozen) {
                setFrozen(false);
              } else {
                setFrozenSamples(snapshot?.scopeSamples ?? []);
                setFrozen(true);
              }
            }}
          >
            HOLD
          </button>

          <button
            type="button"
            className="wb-mini-btn"
            onClick={() => setEditingCh((v) => (v === null ? 0 : null))}
          >
            {lang === 'tr' ? 'Problar' : 'Probes'}
          </button>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
          <button
            type="button"
            className={`wb-pill ${showFft ? 'active' : ''}`}
            onClick={() => setShowFft((v) => !v)}
          >
            FFT
          </button>
          {showFft && (
            <select
              className="wb-select"
              style={{ height: 22, fontSize: 11 }}
              value={fftCh}
              onChange={(e) => setFftCh(Number(e.target.value) as 0 | 1 | 2 | 3)}
            >
              <option value={0}>FFT CH1</option>
              <option value={1}>FFT CH2</option>
              <option value={2}>FFT CH3</option>
              <option value={3}>FFT CH4</option>
            </select>
          )}
        </div>
      </div>

      {editingCh !== null && (
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 6,
            padding: '4px 8px',
            background: 'var(--bg-well)',
            borderBottom: '1px solid var(--border-hairline)',
          }}
        >
          <select
            className="wb-select"
            style={{ height: 22, fontSize: 11 }}
            value={editingCh}
            onChange={(e) => setEditingCh(Number(e.target.value))}
          >
            {[0, 1, 2, 3].map((i) => (
              <option key={i} value={i}>
                CH{i + 1}
              </option>
            ))}
          </select>
          <select
            className="wb-select"
            style={{ height: 22, fontSize: 11, flex: 1 }}
            value={
              scopeProbes[editingCh]
                ? `${scopeProbes[editingCh].partId}:${scopeProbes[editingCh].pinId}`
                : ''
            }
            onChange={(e) => {
              const [partId, pinId] = e.target.value.split(':');
              if (!partId || !pinId) return;
              const next = [...scopeProbes];
              next[editingCh] = { partId, pinId };
              onChangeProbes(next);
            }}
          >
            <option value="">-- Select Pin --</option>
            {allPinOptions.map((o, idx) => (
              <option key={idx} value={`${o.ref.partId}:${o.ref.pinId}`}>
                {o.label}
              </option>
            ))}
          </select>
        </div>
      )}

      <canvas
        ref={scopeCanvasRef}
        data-testid="oscilloscope-canvas"
        style={{ width: '100%', display: 'block', borderBottom: '1px solid var(--border-hairline)' }}
      />

      {showFft && (
        <canvas
          ref={fftCanvasRef}
          data-testid="oscilloscope-fft-canvas"
          style={{ width: '100%', display: 'block', borderBottom: '1px solid var(--border-hairline)' }}
        />
      )}

      <div style={{ overflow: 'auto', flex: '1 1 0' }}>
        <table className="wb-table">
          <thead>
            <tr>
              <th>CH</th>
              <th>Probe</th>
              <th>Vpp</th>
              <th>Avg</th>
              <th>Freq</th>
              <th>Duty</th>
            </tr>
          </thead>
          <tbody>
            {([0, 1, 2, 3] as const).map((i) => {
              const m = metrics[i];
              const p = scopeProbes[i];
              return (
                <tr key={i}>
                  <td style={{ color: SCOPE_CH_COLORS[i], fontWeight: 700 }}>CH{i + 1}</td>
                  <td>{p ? `${p.partId}:${p.pinId}` : '—'}</td>
                  <td>{m.vpp.toFixed(2)}V</td>
                  <td>{m.avgV.toFixed(2)}V</td>
                  <td>{m.freqHz > 0 ? `${m.freqHz.toFixed(1)}Hz` : '—'}</td>
                  <td>{m.dutyPct.toFixed(0)}%</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
};
