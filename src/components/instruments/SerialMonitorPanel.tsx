import React, { useEffect, useMemo, useRef, useState } from 'react';
import type { Lang } from '../../i18n';
import type { SimStateSnapshot } from '../../types/simulator';

export interface SerialMonitorPanelProps {
  snapshot: SimStateSnapshot | null;
  mode: 'monitor' | 'plotter';
  lang: Lang;
  onSendSerialRx: (partId: string, text: string) => void;
}

const PLOT_COLORS = ['#f59e0b', '#38bdf8', '#22c55e', '#ef4444', '#a855f7'];

export const SerialMonitorPanel: React.FC<SerialMonitorPanelProps> = ({
  snapshot,
  mode,
  lang,
  onSendSerialRx,
}) => {
  const mcuIds = useMemo(
    () => (snapshot ? Array.from(snapshot.mcuTelemetry.keys()) : []),
    [snapshot],
  );
  const [targetMcu, setTargetMcu] = useState<string>('');
  const [txInput, setTxInput] = useState('');
  const [lineEnding, setLineEnding] = useState<'nl' | 'crlf' | 'none'>('nl');
  const [clearedSeq, setClearedSeq] = useState<number>(0);
  const [showTimestamps, setShowTimestamps] = useState<boolean>(false);
  const [autoScroll, setAutoScroll] = useState<boolean>(true);

  const logBoxRef = useRef<HTMLDivElement | null>(null);
  const plotCanvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    if (mcuIds.length > 0 && (!targetMcu || !mcuIds.includes(targetMcu))) {
      setTargetMcu(mcuIds[0]);
    }
  }, [mcuIds, targetMcu]);

  const entries = useMemo(() => {
    const raw = snapshot?.serialLines ?? [];
    return raw.filter((e) => e.id > clearedSeq && (!targetMcu || e.partId === targetMcu));
  }, [snapshot?.serialLines, clearedSeq, targetMcu]);

  useEffect(() => {
    if (mode === 'monitor' && autoScroll && logBoxRef.current) {
      logBoxRef.current.scrollTop = logBoxRef.current.scrollHeight;
    }
  }, [entries.length, mode, autoScroll]);

  // Extract multi-channel numeric points for Serial Plotter
  const plotSeries = useMemo(() => {
    if (mode !== 'plotter') return [];
    const lines = entries
      .filter((e) => e.dir === 'tx')
      .map((e) => e.text)
      .join('')
      .split(/\r?\n/)
      .filter((l) => l.trim().length > 0)
      .slice(-140);

    const parsed: number[][] = [];
    for (const ln of lines) {
      const matches = ln.match(/-?\d+(?:\.\d+)?/g);
      if (matches && matches.length > 0) {
        parsed.push(matches.slice(0, 5).map((n) => Number(n)));
      }
    }
    return parsed;
  }, [entries, mode]);

  useEffect(() => {
    if (mode !== 'plotter') return;
    const cvs = plotCanvasRef.current;
    if (!cvs) return;
    const dpr = window.devicePixelRatio || 1;
    const rect = cvs.getBoundingClientRect();
    const cssW = Math.max(300, Math.floor(rect.width || 460));
    const cssH = Math.max(180, Math.floor(rect.height || 240));
    if (cvs.width !== cssW * dpr || cvs.height !== cssH * dpr) {
      cvs.width = cssW * dpr;
      cvs.height = cssH * dpr;
    }
    const ctx = cvs.getContext('2d');
    if (!ctx) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    ctx.fillStyle = '#080b0f';
    ctx.fillRect(0, 0, cssW, cssH);

    // Subtle grid
    ctx.strokeStyle = '#182230';
    ctx.lineWidth = 1;
    for (let gy = 1; gy < 5; gy++) {
      const y = (gy / 5) * cssH;
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(cssW, y);
      ctx.stroke();
    }

    if (plotSeries.length < 2) {
      ctx.fillStyle = '#687689';
      ctx.font = '11px ui-monospace, monospace';
      ctx.fillText(
        lang === 'tr' ? 'Sayısal seri veri bekleniyor (ör. "23.5, 45.1")...' : 'Waiting for numeric serial data...',
        10,
        24,
      );
      return;
    }

    let minY = Infinity;
    let maxY = -Infinity;
    let maxCh = 0;
    for (const row of plotSeries) {
      maxCh = Math.max(maxCh, row.length);
      for (const v of row) {
        if (v < minY) minY = v;
        if (v > maxY) maxY = v;
      }
    }
    if (maxY - minY < 1) {
      maxY += 0.5;
      minY -= 0.5;
    }

    const padY = 18;
    const usableH = cssH - padY * 2;
    for (let ch = 0; ch < maxCh; ch++) {
      ctx.strokeStyle = PLOT_COLORS[ch % PLOT_COLORS.length];
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      let started = false;
      for (let i = 0; i < plotSeries.length; i++) {
        const val = plotSeries[i][ch];
        if (val === undefined) continue;
        const x = (i / (plotSeries.length - 1)) * (cssW - 16) + 8;
        const y = cssH - padY - ((val - minY) / (maxY - minY)) * usableH;
        if (!started) {
          ctx.moveTo(x, y);
          started = true;
        } else {
          ctx.lineTo(x, y);
        }
      }
      ctx.stroke();
    }

    ctx.fillStyle = '#9aa7b8';
    ctx.font = '10px ui-monospace, monospace';
    ctx.fillText(`max ${maxY.toFixed(2)}`, 6, 12);
    ctx.fillText(`min ${minY.toFixed(2)}`, 6, cssH - 4);
  }, [plotSeries, mode, lang]);

  const escapeCsv = (value: string): string => {
    if (/[",\n\r]/.test(value)) return `"${value.replace(/"/g, '""')}"`;
    return value;
  };

  const handleExportCsv = () => {
    let csv = '';
    let filename = 'silicore-serial.csv';
    if (mode === 'monitor') {
      const rows = ['time_ms,part_id,dir,text'];
      for (const e of entries) {
        rows.push(
          `${e.timeMs.toFixed(1)},${escapeCsv(e.partId)},${escapeCsv(e.dir)},${escapeCsv(e.text)}`,
        );
      }
      csv = rows.join('\n');
      filename = 'silicore-serial.csv';
    } else {
      let maxCh = 0;
      for (const row of plotSeries) maxCh = Math.max(maxCh, row.length);
      const header = ['sample'];
      for (let i = 0; i < maxCh; i++) header.push(`ch${i}`);
      const rows = [header.join(',')];
      for (let i = 0; i < plotSeries.length; i++) {
        const row = plotSeries[i];
        const cols = [String(i)];
        for (let ch = 0; ch < maxCh; ch++) {
          const v = row[ch];
          cols.push(v === undefined ? '' : String(v));
        }
        rows.push(cols.join(','));
      }
      csv = rows.join('\n');
      filename = 'silicore-plotter.csv';
    }
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  const handleSend = (e: React.FormEvent) => {
    e.preventDefault();
    if (!txInput) return;
    const suffix = lineEnding === 'nl' ? '\n' : lineEnding === 'crlf' ? '\r\n' : '';
    onSendSerialRx(targetMcu, txInput + suffix);
    setTxInput('');
  };

  const baud = snapshot?.mcuTelemetry.get(targetMcu)?.uartBaud ?? 115200;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100%' }}>
      <div className="wb-inst-toolbar" style={{ justifyContent: 'space-between' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
          <select
            className="wb-select"
            style={{ height: 22, fontSize: 11 }}
            value={targetMcu}
            onChange={(e) => setTargetMcu(e.target.value)}
          >
            {mcuIds.length === 0 ? (
              <option value="">No MCU</option>
            ) : (
              mcuIds.map((id) => (
                <option key={id} value={id}>
                  {id}
                </option>
              ))
            )}
          </select>
          <span className="mono" style={{ color: 'var(--ink-secondary)' }}>
            {baud} baud
          </span>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
          <button
            type="button"
            className={`wb-pill ${showTimestamps ? 'active' : ''}`}
            onClick={() => setShowTimestamps((v) => !v)}
          >
            TS
          </button>
          <button
            type="button"
            className={`wb-pill ${autoScroll ? 'active' : ''}`}
            onClick={() => setAutoScroll((v) => !v)}
          >
            Scroll
          </button>
          <button
            type="button"
            className="wb-mini-btn"
            data-testid="btn-serial-csv"
            onClick={handleExportCsv}
          >
            CSV
          </button>
          <button
            type="button"
            className="wb-mini-btn"
            onClick={() => {
              const last = snapshot?.serialLines[snapshot.serialLines.length - 1]?.id ?? 0;
              setClearedSeq(last);
            }}
          >
            {lang === 'tr' ? 'Temizle' : 'Clear'}
          </button>
        </div>
      </div>

      {mode === 'monitor' ? (
        <>
          <div
            ref={logBoxRef}
            data-testid="serial-monitor-output"
            style={{
              flex: '1 1 0',
              minHeight: 0,
              overflow: 'auto',
              padding: 8,
              background: 'var(--bg-well)',
              fontFamily: 'var(--font-mono)',
              fontSize: 11.5,
              whiteSpace: 'pre-wrap',
              wordBreak: 'break-word',
              color: 'var(--accent-signal)',
            }}
          >
            {entries.length === 0 ? (
              <span style={{ color: 'var(--ink-muted)' }}>
                {lang === 'tr' ? 'UART seri çıkış bekleniyor...' : 'Waiting for UART output...'}
              </span>
            ) : (
              entries.map((e) => (
                <span key={e.id}>
                  {showTimestamps && (
                    <span style={{ color: 'var(--ink-muted)' }}>[{e.timeMs.toFixed(1)}ms] </span>
                  )}
                  <span style={{ color: e.dir === 'rx' ? 'var(--accent-copper)' : 'var(--accent-signal)' }}>
                    {e.text}
                  </span>
                </span>
              ))
            )}
          </div>

          <form
            onSubmit={handleSend}
            style={{
              display: 'flex',
              gap: 4,
              padding: 6,
              borderTop: '1px solid var(--border-hairline)',
              background: 'var(--bg-surface)',
            }}
          >
            <input
              type="text"
              className="wb-input"
              style={{ flex: 1, fontFamily: 'var(--font-mono)' }}
              placeholder={lang === 'tr' ? 'UART TX mesajı gönder...' : 'Send serial RX message...'}
              value={txInput}
              onChange={(e) => setTxInput(e.target.value)}
            />
            <select
              className="wb-select"
              style={{ width: 68, fontSize: 11 }}
              value={lineEnding}
              onChange={(e) => setLineEnding(e.target.value as 'nl' | 'crlf' | 'none')}
            >
              <option value="nl">NL</option>
              <option value="crlf">CRLF</option>
              <option value="none">Raw</option>
            </select>
            <button type="submit" className="wb-btn">
              {lang === 'tr' ? 'Gönder' : 'Send'}
            </button>
          </form>
        </>
      ) : (
        <div
          style={{
            flex: '1 1 0',
            minHeight: 0,
            padding: 4,
            background: 'var(--bg-well)',
            display: 'flex',
            flexDirection: 'column',
            gap: 4,
          }}
        >
          {plotSeries.length > 0 && plotSeries[plotSeries.length - 1].length > 0 && (
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 10,
                padding: '2px 4px',
                fontSize: 10,
                fontFamily: 'var(--font-mono)',
                color: 'var(--ink-secondary)',
                flex: '0 0 auto',
              }}
            >
              {plotSeries[plotSeries.length - 1].map((val, i) => (
                <span
                  key={i}
                  style={{ display: 'inline-flex', alignItems: 'center', gap: 4, fontVariantNumeric: 'tabular-nums' }}
                >
                  <span
                    style={{
                      width: 8,
                      height: 8,
                      borderRadius: 1,
                      background: PLOT_COLORS[i % PLOT_COLORS.length],
                      display: 'inline-block',
                      flex: '0 0 auto',
                    }}
                  />
                  <span>CH{i}</span>
                  <span style={{ color: 'var(--ink-muted)' }}>{val.toFixed(2)}</span>
                </span>
              ))}
            </div>
          )}
          <canvas
            ref={plotCanvasRef}
            data-testid="serial-plotter-canvas"
            style={{ width: '100%', flex: '1 1 0', minHeight: 0, display: 'block' }}
          />
        </div>
      )}
    </div>
  );
};
