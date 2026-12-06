import React, { useEffect, useMemo, useRef, useState } from 'react';
import type { Lang } from '../../i18n';
import type { SimStateSnapshot } from '../../types/simulator';

export interface SerialMonitorPanelProps {
  snapshot: SimStateSnapshot | null;
  mode: 'monitor' | 'plotter';
  lang: Lang;
  initialMcuId?: string;
  onSendSerialRx: (partId: string, text: string) => void;
}

const PLOT_COLORS = ['#f59e0b', '#38bdf8', '#22c55e', '#ef4444', '#a855f7'];

export function parseSerialPlotterLine(line: string): number[] {
  const nums: number[] = [];
  const re = /(?:^|[^A-Za-z0-9_.-])(-?\d+(?:\.\d+)?)/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(line)) !== null) {
    nums.push(Number(m[1]));
    if (nums.length >= 5) break;
  }
  return nums;
}

export const SerialMonitorPanel: React.FC<SerialMonitorPanelProps> = ({
  snapshot,
  mode,
  lang,
  initialMcuId,
  onSendSerialRx,
}) => {
  const mcuIds = useMemo(
    () => (snapshot ? Array.from(snapshot.mcuTelemetry.keys()) : []),
    [snapshot],
  );
  const [targetMcu, setTargetMcu] = useState<string>(initialMcuId ?? '');
  const [monitorBaud, setMonitorBaud] = useState<'auto' | number>('auto');
  const [txInput, setTxInput] = useState('');
  const [lineEnding, setLineEnding] = useState<'nl' | 'crlf' | 'none'>('nl');
  const [clearedSeq, setClearedSeq] = useState<number>(0);
  const [showTimestamps, setShowTimestamps] = useState<boolean>(false);
  const [autoScroll, setAutoScroll] = useState<boolean>(true);

  const logBoxRef = useRef<HTMLDivElement | null>(null);
  const plotCanvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    if (mcuIds.length === 0) {
      setTargetMcu('');
    } else if (mcuIds.length > 1) {
      if (!targetMcu || (targetMcu !== '__ALL__' && !mcuIds.includes(targetMcu))) {
        setTargetMcu('__ALL__');
      }
    } else if (!targetMcu || targetMcu === '__ALL__' || !mcuIds.includes(targetMcu)) {
      setTargetMcu(mcuIds[0]);
    }
  }, [mcuIds, targetMcu]);

  // Auto-reset clearedSeq when simulation resets or loads a fresh project
  useEffect(() => {
    const raw = snapshot?.serialLines ?? [];
    if (raw.length === 0) {
      if (clearedSeq !== 0) setClearedSeq(0);
    } else {
      const lastId = raw[raw.length - 1]?.id ?? 0;
      if (lastId < clearedSeq) setClearedSeq(0);
    }
  }, [snapshot?.serialLines, clearedSeq]);

  const entries = useMemo(() => {
    const raw = snapshot?.serialLines ?? [];
    return raw.filter(
      (e) =>
        e.id > clearedSeq &&
        (!targetMcu || targetMcu === '__ALL__' || e.partId === targetMcu),
    );
  }, [snapshot?.serialLines, clearedSeq, targetMcu]);

  const groupedLines = useMemo(() => {
    const out: Array<{ key: string; partId: string; dir: 'tx' | 'rx'; timeMs: number; text: string }> = [];
    for (const e of entries) {
      const parts = e.text.split('\n');
      for (let i = 0; i < parts.length; i++) {
        const chunk = parts[i].replace(/\r/g, '');
        const hasNewline = i < parts.length - 1;
        const last = out[out.length - 1];
        if (
          i === 0 &&
          last &&
          !last.text.endsWith('\n') &&
          last.partId === e.partId &&
          last.dir === e.dir
        ) {
          last.text += chunk + (hasNewline ? '\n' : '');
        } else if (chunk.length > 0 || hasNewline) {
          out.push({
            key: `${e.id}_${i}`,
            partId: e.partId,
            dir: e.dir,
            timeMs: e.timeMs,
            text: chunk + (hasNewline ? '\n' : ''),
          });
        }
      }
    }
    return out;
  }, [entries]);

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
      const nums = parseSerialPlotterLine(ln);
      if (nums.length > 0) {
        parsed.push(nums);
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
    const txTarget = targetMcu && targetMcu !== '__ALL__' ? targetMcu : (mcuIds[0] ?? '');
    onSendSerialRx(txTarget, txInput + suffix);
    setTxInput('');
  };

  const primaryMcu = targetMcu && targetMcu !== '__ALL__' ? targetMcu : (mcuIds[0] ?? '');
  const mcuBaud = snapshot?.mcuTelemetry.get(primaryMcu)?.uartBaud ?? 9600;
  const mismatchedMcuId =
    monitorBaud === 'auto'
      ? undefined
      : targetMcu === '__ALL__'
        ? mcuIds.find((id) => (snapshot?.mcuTelemetry.get(id)?.uartBaud ?? 9600) !== monitorBaud)
        : mcuBaud !== monitorBaud
          ? primaryMcu
          : undefined;
  const mismatchedBaud = mismatchedMcuId
    ? (snapshot?.mcuTelemetry.get(mismatchedMcuId)?.uartBaud ?? 9600)
    : mcuBaud;
  const baudMismatch = Boolean(mismatchedMcuId);
  const showMultiPrefix = targetMcu === '__ALL__' && mcuIds.length > 1;
  const isRunning = Boolean(snapshot?.running);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100%' }}>
      <div className="wb-inst-toolbar" style={{ justifyContent: 'space-between' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
          <select
            className="wb-select"
            data-testid="serial-mcu-select"
            style={{ height: 22, fontSize: 11 }}
            value={targetMcu}
            onChange={(e) => setTargetMcu(e.target.value)}
          >
            {mcuIds.length === 0 ? (
              <option value="">No MCU</option>
            ) : (
              <>
                {mcuIds.length > 1 && (
                  <option value="__ALL__">{lang === 'tr' ? 'Tümü (All)' : 'All MCUs'}</option>
                )}
                {mcuIds.map((id) => (
                  <option key={id} value={id}>
                    {id}
                  </option>
                ))}
              </>
            )}
          </select>
          <select
            className="wb-select mono"
            data-testid="serial-baud-select"
            style={{ height: 22, fontSize: 10.5 }}
            value={String(monitorBaud)}
            onChange={(e) =>
              setMonitorBaud(e.target.value === 'auto' ? 'auto' : Number(e.target.value))
            }
          >
            <option value="auto">
              {targetMcu === '__ALL__' ? 'Auto' : `Auto (${mcuBaud})`}
            </option>
            <option value="9600">9600 baud</option>
            <option value="19200">19200 baud</option>
            <option value="38400">38400 baud</option>
            <option value="57600">57600 baud</option>
            <option value="115200">115200 baud</option>
          </select>
          {baudMismatch && (
            <span
              data-testid="serial-baud-mismatch"
              className="mono"
              style={{ color: 'var(--accent-warn)', fontSize: 10, fontWeight: 700 }}
              title={
                lang === 'tr'
                  ? `${mismatchedMcuId || 'MCU'} ${mismatchedBaud} baud ayarlı, monitör ${monitorBaud} baud`
                  : `${mismatchedMcuId || 'MCU'} configured at ${mismatchedBaud} baud, monitor at ${monitorBaud} baud`
              }
            >
              {lang === 'tr' ? `Uyuşmazlık (${mismatchedBaud})` : `Mismatch (${mismatchedBaud})`}
            </span>
          )}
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
            {groupedLines.length === 0 ? (
              <span style={{ color: 'var(--ink-muted)' }}>
                {!isRunning
                  ? lang === 'tr'
                    ? 'Simülasyon beklemede — canlı seri veri için "Başlat" veya "Derle & Çalıştır" butonuna basın.'
                    : 'Simulation idle — press "Run" or "Build & Run" to start UART telemetry.'
                  : lang === 'tr'
                    ? `Kart çalışıyor (${((snapshot?.simTimeNs ?? 0) / 1e6).toFixed(0)} ms) — Serial.begin(...) ve Serial.println(...) ile çıktı yazdırabilirsiniz.`
                    : `Board running (${((snapshot?.simTimeNs ?? 0) / 1e6).toFixed(0)} ms) — call Serial.begin(...) and Serial.println(...) to print.`}
              </span>
            ) : (
              groupedLines.map((line) => {
                const lineBaud = snapshot?.mcuTelemetry.get(line.partId)?.uartBaud ?? mcuBaud;
                const lineMismatch = monitorBaud !== 'auto' && monitorBaud !== lineBaud;
                return (
                <div key={line.key} style={{ lineHeight: 1.45 }}>
                  {showTimestamps && (
                    <span style={{ color: 'var(--ink-muted)', marginRight: 6 }}>
                      [{line.timeMs.toFixed(1)}ms]
                    </span>
                  )}
                  {showMultiPrefix && (
                    <span
                      style={{
                        color:
                          PLOT_COLORS[
                            Math.max(0, mcuIds.indexOf(line.partId)) % PLOT_COLORS.length
                          ],
                        fontWeight: 700,
                        marginRight: 6,
                      }}
                    >
                      [{line.partId}]
                    </span>
                  )}
                  {line.dir === 'rx' && (
                    <span style={{ color: 'var(--accent-copper)', fontWeight: 700, marginRight: 4 }}>
                      TX→
                    </span>
                  )}
                  <span
                    style={{
                      color: lineMismatch
                        ? 'var(--accent-warn)'
                        : line.dir === 'rx'
                          ? 'var(--accent-copper)'
                          : 'var(--accent-signal)',
                    }}
                  >
                    {lineMismatch
                      ? line.text.replace(/\r?\n$/, '').replace(/[^\r\n]/g, '?')
                      : line.text.replace(/\r?\n$/, '')}
                  </span>
                </div>
                );
              })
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
