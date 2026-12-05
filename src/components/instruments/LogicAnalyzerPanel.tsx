import React, { useEffect, useMemo, useRef, useState } from 'react';
import type { Lang } from '../../i18n';
import type { ProbePinRef } from '../../sim/SimulationEngine';
import type {
  DecodedProtocolFrame,
  LogicSample,
  PlacedComponent,
  ProtocolKind,
  SimStateSnapshot,
} from '../../types/simulator';
import { CATALOG_MAP } from '../../catalog';
import { buildVcdFromLogicSamples } from '../../utils/signalMath';

export function formatDeltaMeasurement(
  tANs: number,
  tBNs: number,
): { deltaNs: number; deltaLabel: string; freqLabel: string } {
  const deltaNs = Math.abs(tBNs - tANs);
  if (deltaNs <= 0 || !Number.isFinite(deltaNs)) {
    return { deltaNs: 0, deltaLabel: '0.0 µs', freqLabel: '—' };
  }

  let deltaLabel: string;
  if (deltaNs < 1_000) {
    deltaLabel = `${deltaNs.toFixed(0)} ns`;
  } else if (deltaNs < 1_000_000) {
    deltaLabel = `${(deltaNs / 1_000).toFixed(1)} µs`;
  } else {
    deltaLabel = `${(deltaNs / 1_000_000).toFixed(2)} ms`;
  }

  const freqHz = 1e9 / deltaNs;
  let freqLabel: string;
  if (freqHz >= 1_000_000) {
    freqLabel = `${(freqHz / 1_000_000).toFixed(2)} MHz`;
  } else if (freqHz >= 1_000) {
    freqLabel = `${(freqHz / 1_000).toFixed(2)} kHz`;
  } else {
    freqLabel = `${freqHz.toFixed(1)} Hz`;
  }

  return { deltaNs, deltaLabel, freqLabel };
}

export interface LogicAnalyzerPanelProps {
  snapshot: SimStateSnapshot | null;
  parts: PlacedComponent[];
  logicProbes: ProbePinRef[];
  onChangeProbes: (next: ProbePinRef[]) => void;
  lang: Lang;
}

const CH_COLORS = [
  '#eab308',
  '#38bdf8',
  '#22c55e',
  '#f97316',
  '#a855f7',
  '#ec4899',
  '#14b8a6',
  '#94a3b8',
];

export const LogicAnalyzerPanel: React.FC<LogicAnalyzerPanelProps> = ({
  snapshot,
  parts,
  logicProbes,
  onChangeProbes,
  lang,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [zoom, setZoom] = useState(1);
  const [channelCount, setChannelCount] = useState<8 | 16>(8);
  const [protoFilter, setProtoFilter] = useState<'ALL' | ProtocolKind>('ALL');
  const [triggerCh, setTriggerCh] = useState<number>(0);
  const [triggerMode, setTriggerMode] = useState<'free' | 'rising' | 'falling'>('free');
  const [cursorRatio, setCursorRatio] = useState<number | null>(null);
  const [cursorBRatio, setCursorBRatio] = useState<number | null>(null);
  const [activeCursor, setActiveCursor] = useState<'A' | 'B'>('A');
  const [editingProbeIdx, setEditingProbeIdx] = useState<number | null>(null);

  const samples: LogicSample[] = snapshot?.logicSamples ?? [];
  const frames: DecodedProtocolFrame[] = snapshot?.protocolFrames ?? [];

  // Flatten available pins for quick probe assignment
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

  // Slice samples based on zoom and edge trigger
  const visibleSamples = useMemo(() => {
    if (samples.length === 0) return [];
    const windowSize = Math.max(32, Math.floor(samples.length / zoom));
    let startIdx = Math.max(0, samples.length - windowSize);
    if (triggerMode !== 'free') {
      const bit = 1 << triggerCh;
      for (let i = samples.length - 2; i >= Math.max(1, samples.length - 1200); i--) {
        const a = (samples[i - 1].channels & bit) !== 0;
        const b = (samples[i].channels & bit) !== 0;
        if ((triggerMode === 'rising' && !a && b) || (triggerMode === 'falling' && a && !b)) {
          startIdx = Math.max(0, i - Math.floor(windowSize * 0.25));
          break;
        }
      }
    }
    return samples.slice(startIdx, startIdx + windowSize);
  }, [samples, zoom, triggerCh, triggerMode]);

  useEffect(() => {
    const cvs = canvasRef.current;
    if (!cvs) return;
    const dpr = window.devicePixelRatio || 1;
    const rect = cvs.getBoundingClientRect();
    const cssW = Math.max(320, Math.floor(rect.width || 480));
    const rowH = channelCount === 8 ? 24 : 18;
    const cssH = channelCount * rowH + 20;
    if (cvs.width !== cssW * dpr || cvs.height !== cssH * dpr) {
      cvs.width = cssW * dpr;
      cvs.height = cssH * dpr;
    }
    const ctx = cvs.getContext('2d');
    if (!ctx) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    // Background well
    ctx.fillStyle = '#080b0f';
    ctx.fillRect(0, 0, cssW, cssH);

    const labelW = 88;
    const waveW = cssW - labelW - 8;

    // Channel rows
    for (let ch = 0; ch < channelCount; ch++) {
      const yTop = 18 + ch * rowH;
      ctx.fillStyle = ch % 2 === 0 ? '#0b0f14' : '#090c11';
      ctx.fillRect(labelW, yTop, waveW, rowH - 1);

      // Probe label
      const probe = logicProbes[ch];
      const chText = probe ? `D${ch} ${probe.partId}:${probe.pinId}` : `D${ch} —`;
      ctx.fillStyle = CH_COLORS[ch % CH_COLORS.length];
      ctx.font = '10px ui-monospace, monospace';
      ctx.fillText(chText.slice(0, 12), 6, yTop + rowH * 0.65);

      ctx.strokeStyle = '#1d2633';
      ctx.beginPath();
      ctx.moveTo(0, yTop + rowH);
      ctx.lineTo(cssW, yTop + rowH);
      ctx.stroke();

      if (visibleSamples.length > 1) {
        ctx.strokeStyle = CH_COLORS[ch % CH_COLORS.length];
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        const n = visibleSamples.length;
        const yHigh = yTop + 4;
        const yLow = yTop + rowH - 4;
        let prevBit = (visibleSamples[0].channels >> ch) & 1;
        ctx.moveTo(labelW, prevBit ? yHigh : yLow);
        for (let i = 1; i < n; i++) {
          const x = labelW + (i / (n - 1)) * waveW;
          const bit = (visibleSamples[i].channels >> ch) & 1;
          if (bit !== prevBit) {
            ctx.lineTo(x, prevBit ? yHigh : yLow);
            ctx.lineTo(x, bit ? yHigh : yLow);
            prevBit = bit;
          } else if (i === n - 1) {
            ctx.lineTo(x, bit ? yHigh : yLow);
          }
        }
        ctx.stroke();
      }
    }

    // Time axis header
    ctx.fillStyle = '#9aa7b8';
    ctx.font = '10px ui-monospace, monospace';
    if (visibleSamples.length > 1) {
      const t0Ms = visibleSamples[0].timeNs / 1e6;
      const t1Ms = visibleSamples[visibleSamples.length - 1].timeNs / 1e6;
      ctx.fillText(`${t0Ms.toFixed(2)} ms`, labelW, 12);
      ctx.fillText(`Δ=${(t1Ms - t0Ms).toFixed(2)} ms`, labelW + waveW * 0.42, 12);
      ctx.fillText(`${t1Ms.toFixed(2)} ms`, cssW - 64, 12);
    } else {
      ctx.fillText(lang === 'tr' ? 'Örnek bekleniyor...' : 'Waiting for samples...', labelW, 12);
    }

    // Cursors A/B
    if (cursorRatio !== null && cursorBRatio !== null) {
      const xA = labelW + cursorRatio * waveW;
      const xB = labelW + cursorBRatio * waveW;
      const left = Math.min(xA, xB);
      const right = Math.max(xA, xB);
      ctx.fillStyle = 'rgba(56, 189, 248, 0.10)';
      ctx.fillRect(left, 16, right - left, cssH - 16);
    }
    if (cursorRatio !== null) {
      const cx = labelW + cursorRatio * waveW;
      ctx.strokeStyle = '#f59e0b';
      ctx.lineWidth = 1;
      ctx.setLineDash([]);
      ctx.beginPath();
      ctx.moveTo(cx, 16);
      ctx.lineTo(cx, cssH);
      ctx.stroke();
    }
    if (cursorBRatio !== null) {
      const cx = labelW + cursorBRatio * waveW;
      ctx.save();
      ctx.strokeStyle = '#38bdf8';
      ctx.lineWidth = 1;
      ctx.setLineDash([4, 3]);
      ctx.beginPath();
      ctx.moveTo(cx, 16);
      ctx.lineTo(cx, cssH);
      ctx.stroke();
      ctx.restore();
    }
  }, [visibleSamples, logicProbes, channelCount, cursorRatio, cursorBRatio, lang]);

  const filteredFrames = useMemo(() => {
    const list =
      protoFilter === 'ALL' ? frames : frames.filter((f) => f.protocol === protoFilter);
    return list.slice(-60).reverse();
  }, [frames, protoFilter]);

  const cursorReadout = useMemo(() => {
    const sampleAtRatio = (ratio: number) => {
      const idx = Math.min(
        visibleSamples.length - 1,
        Math.max(0, Math.round(ratio * (visibleSamples.length - 1))),
      );
      return visibleSamples[idx];
    };

    if (cursorRatio !== null && cursorBRatio !== null) {
      if (visibleSamples.length < 2) {
        return 'Δ=0.0 µs (—)';
      }
      const tANs = sampleAtRatio(cursorRatio).timeNs;
      const tBNs = sampleAtRatio(cursorBRatio).timeNs;
      const { deltaLabel, freqLabel } = formatDeltaMeasurement(tANs, tBNs);
      return `Δt=${deltaLabel} (${freqLabel})`;
    }

    if (cursorRatio !== null) {
      if (visibleSamples.length < 1) return null;
      const s = sampleAtRatio(cursorRatio);
      return `A: ${(s.timeNs / 1e6).toFixed(3)} ms`;
    }

    if (cursorBRatio !== null) {
      if (visibleSamples.length < 1) return null;
      const s = sampleAtRatio(cursorBRatio);
      return `B: ${(s.timeNs / 1e6).toFixed(3)} ms`;
    }

    return null;
  }, [cursorRatio, cursorBRatio, visibleSamples]);

  const handleExportVcd = () => {
    const labels = Array.from({ length: channelCount }, (_, i) => {
      const p = logicProbes[i];
      return p ? `${p.partId}_${p.pinId}` : `D${i}`;
    });
    const vcd = buildVcdFromLogicSamples(samples, labels);
    const blob = new Blob([vcd], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'silicore-logic.vcd';
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100%' }}>
      <div className="wb-inst-toolbar" style={{ justifyContent: 'space-between' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 5, flexWrap: 'wrap' }}>
          <button
            type="button"
            className="wb-mini-btn"
            onClick={() => {
              const nextCount: 8 | 16 = channelCount === 8 ? 16 : 8;
              setChannelCount(nextCount);
              setTriggerCh((ch) => Math.min(ch, nextCount - 1));
              setEditingProbeIdx((idx) => (idx !== null && idx >= nextCount ? nextCount - 1 : idx));
            }}
          >
            {channelCount} CH
          </button>
          <select
            className="wb-select"
            style={{ height: 22, fontSize: 11 }}
            value={zoom}
            onChange={(e) => setZoom(Number(e.target.value))}
          >
            <option value={1}>1x</option>
            <option value={2}>2x</option>
            <option value={4}>4x</option>
            <option value={8}>8x</option>
            <option value={16}>16x</option>
          </select>
          <select
            className="wb-select"
            style={{ height: 22, fontSize: 11 }}
            value={triggerMode}
            onChange={(e) => setTriggerMode(e.target.value as 'free' | 'rising' | 'falling')}
          >
            <option value="free">Trig: Free</option>
            <option value="rising">Trig: ↑ Rising</option>
            <option value="falling">Trig: ↓ Falling</option>
          </select>
          {triggerMode !== 'free' && (
            <select
              className="wb-select"
              style={{ height: 22, fontSize: 11 }}
              value={triggerCh}
              onChange={(e) => setTriggerCh(Number(e.target.value))}
            >
              {Array.from({ length: channelCount }, (_, i) => (
                <option key={i} value={i}>
                  D{i}
                </option>
              ))}
            </select>
          )}
          <button
            type="button"
            className="wb-mini-btn"
            onClick={() => setEditingProbeIdx((v) => (v === null ? 0 : null))}
          >
            {lang === 'tr' ? 'Problar' : 'Probes'}
          </button>
          <button
            type="button"
            className={`wb-pill${activeCursor === 'A' ? ' active' : ''}`}
            style={{ fontSize: 10, padding: '1px 6px', minWidth: 22 }}
            onClick={() => setActiveCursor('A')}
          >
            A
          </button>
          <button
            type="button"
            className={`wb-pill${activeCursor === 'B' ? ' active' : ''}`}
            style={{ fontSize: 10, padding: '1px 6px', minWidth: 22 }}
            onClick={() => setActiveCursor('B')}
          >
            B
          </button>
          {(cursorRatio !== null || cursorBRatio !== null) && (
            <button
              type="button"
              className="wb-mini-btn"
              style={{ fontSize: 11, padding: '0 5px', lineHeight: '18px' }}
              onClick={() => {
                setCursorRatio(null);
                setCursorBRatio(null);
              }}
              title={lang === 'tr' ? 'İmleçleri temizle' : 'Clear cursors'}
            >
              ×
            </button>
          )}
          {cursorReadout && (
            <span
              data-testid="logic-delta-readout"
              className="mono"
              style={{ color: 'var(--accent-copper)', fontSize: 11 }}
            >
              {cursorReadout}
            </span>
          )}
        </div>

        <button type="button" className="wb-mini-btn" onClick={handleExportVcd}>
          Export .VCD
        </button>
      </div>

      {editingProbeIdx !== null && (
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 6,
            padding: '4px 8px',
            background: 'var(--bg-well)',
            borderBottom: '1px solid var(--border-hairline)',
            fontSize: 11,
          }}
        >
          <span>D</span>
          <select
            className="wb-select"
            style={{ height: 22, fontSize: 11 }}
            value={editingProbeIdx}
            onChange={(e) => setEditingProbeIdx(Number(e.target.value))}
          >
            {Array.from({ length: channelCount }, (_, i) => (
              <option key={i} value={i}>
                D{i}
              </option>
            ))}
          </select>
          <select
            className="wb-select"
            style={{ height: 22, fontSize: 11, flex: 1 }}
            value={
              logicProbes[editingProbeIdx]
                ? `${logicProbes[editingProbeIdx].partId}:${logicProbes[editingProbeIdx].pinId}`
                : ''
            }
            onChange={(e) => {
              const [partId, pinId] = e.target.value.split(':');
              if (!partId || !pinId) return;
              const next = [...logicProbes];
              next[editingProbeIdx] = { partId, pinId };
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

      {/* Waveform Canvas */}
      <div style={{ flex: '0 0 auto', borderBottom: '1px solid var(--border-hairline)' }}>
        <canvas
          ref={canvasRef}
          data-testid="logic-analyzer-canvas"
          style={{ width: '100%', display: 'block', cursor: 'crosshair' }}
          onClick={(e) => {
            const rect = e.currentTarget.getBoundingClientRect();
            const labelW = 88;
            const waveW = Math.max(1, rect.width - labelW - 8);
            const r = Math.max(0, Math.min(1, (e.clientX - rect.left - labelW) / waveW));
            if (e.shiftKey || activeCursor === 'B') {
              setCursorBRatio(r);
            } else {
              setCursorRatio(r);
            }
          }}
        />
      </div>

      {/* Decoded Protocol Stream */}
      <div
        className="wb-inst-toolbar"
        style={{ gap: 3, background: 'var(--bg-well)', padding: '3px 6px' }}
      >
        {(['ALL', 'I2C', 'SPI', 'UART', '1-WIRE', 'CAN', 'LORA', 'RS485', 'ESPNOW', 'MQTT', 'HTTP'] as const).map(
          (p) => (
            <button
              key={p}
              type="button"
              className={`wb-pill ${protoFilter === p ? 'active' : ''}`}
              onClick={() => setProtoFilter(p)}
            >
              {p}
            </button>
          ),
        )}
      </div>

      <div style={{ flex: '1 1 0', minHeight: 0, overflow: 'auto' }}>
        <table className="wb-table">
          <thead>
            <tr>
              <th>t (ms)</th>
              <th>Proto</th>
              <th>Frame</th>
              <th>Details</th>
            </tr>
          </thead>
          <tbody>
            {filteredFrames.length === 0 ? (
              <tr>
                <td colSpan={4} style={{ color: 'var(--ink-muted)', textAlign: 'center', padding: 12 }}>
                  {lang === 'tr' ? 'Henüz protokol paketi çözülmedi.' : 'No decoded frames yet.'}
                </td>
              </tr>
            ) : (
              filteredFrames.map((f) => (
                <tr key={f.id}>
                  <td>{(f.startNs / 1e6).toFixed(2)}</td>
                  <td style={{ color: 'var(--accent-cyan)', fontWeight: 600 }}>{f.protocol}</td>
                  <td>{f.summary}</td>
                  <td style={{ color: 'var(--ink-secondary)' }}>{f.details}</td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
};
