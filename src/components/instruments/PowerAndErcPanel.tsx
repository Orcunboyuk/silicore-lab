import React, { useEffect, useMemo, useState } from 'react';
import { CATALOG_MAP } from '../../catalog';
import type { Lang } from '../../i18n';
import type { PlacedComponent, SimStateSnapshot } from '../../types/simulator';

function escapeCsvCell(value: string): string {
  if (/[",\n\r]/.test(value)) return `"${value.replace(/"/g, '""')}"`;
  return value;
}

function formatPartSpec(part: PlacedComponent): string {
  const attrs = part.attrs || {};
  const parts: string[] = [];
  if (attrs.resistanceOhm !== undefined) parts.push(`${attrs.resistanceOhm}Ω`);
  if (attrs.capacitanceF !== undefined) parts.push(`${attrs.capacitanceF}F`);
  if (attrs.voltage !== undefined) parts.push(`${attrs.voltage}V`);
  if (attrs.color !== undefined) parts.push(String(attrs.color));
  return parts.join(' ');
}

export function buildBomCsv(parts: PlacedComponent[]): string {
  const groups = new Map<
    string,
    { type: string; name: string; spec: string; designators: string[] }
  >();
  for (const p of parts) {
    const spec = formatPartSpec(p);
    const key = `${p.type}::${spec}`;
    const existing = groups.get(key);
    if (existing) {
      existing.designators.push(p.id);
    } else {
      const def = CATALOG_MAP[p.type];
      groups.set(key, {
        type: p.type,
        name: def?.name ?? p.type,
        spec,
        designators: [p.id],
      });
    }
  }
  const sorted = Array.from(groups.values()).sort(
    (a, b) => b.designators.length - a.designators.length || a.type.localeCompare(b.type),
  );
  const rows = ['type,name,qty,designators,spec'];
  for (const g of sorted) {
    rows.push(
      [
        escapeCsvCell(g.type),
        escapeCsvCell(g.name),
        String(g.designators.length),
        escapeCsvCell(g.designators.join(', ')),
        escapeCsvCell(g.spec),
      ].join(','),
    );
  }
  return rows.join('\n');
}

export interface PowerAndErcPanelProps {
  snapshot: SimStateSnapshot | null;
  parts: PlacedComponent[];
  lang: Lang;
  onSelectPart: (partId: string) => void;
}

export const PowerAndErcPanel: React.FC<PowerAndErcPanelProps> = ({
  snapshot,
  parts,
  lang,
  onSelectPart,
}) => {
  const [batteryMah, setBatteryMah] = useState(2200);
  const [ercFilter, setErcFilter] = useState<'all' | 'error' | 'warning'>('all');
  const [peaks, setPeaks] = useState<{ maxMa: number; maxMw: number }>({ maxMa: 0, maxMw: 0 });

  const branches = useMemo(() => {
    if (!snapshot) return [];
    return Array.from(snapshot.branches.values()).sort((a, b) => b.powerMw - a.powerMw);
  }, [snapshot]);

  const erc = snapshot?.erc ?? [];
  const filteredErc = ercFilter === 'all' ? erc : erc.filter((d) => d.severity === ercFilter);
  const totalMa = snapshot?.totalCurrentMa ?? 0;
  const totalMw = snapshot?.totalPowerMw ?? 0;
  const runtimeHours = totalMa > 0.1 ? batteryMah / totalMa : Infinity;

  const hasExternalPsu = useMemo(
    () => parts.some((p) => /^(bench-psu|power-supply|battery-9v|battery-12v|battery-lipo)/i.test(p.type)),
    [parts],
  );
  const poweredUsbMcuCount = useMemo(
    () =>
      parts.filter(
        (p) => CATALOG_MAP[p.type]?.category === 'mcu' && p.attrs?.powered !== false,
      ).length,
    [parts],
  );
  const railBudgetMa = hasExternalPsu ? 2000 : Math.max(500, poweredUsbMcuCount * 500);
  const railLoadPct = Math.min(100, (totalMa / railBudgetMa) * 100);
  const railBarColor =
    totalMa > railBudgetMa
      ? 'var(--accent-danger)'
      : railLoadPct > 70
        ? 'var(--accent-warn)'
        : 'var(--accent-signal)';

  const hotOrBurned = useMemo(
    () => branches.filter((b) => b.burnedOut || b.stressed || b.tempC >= 80),
    [branches],
  );

  useEffect(() => {
    if ((snapshot?.simTimeNs ?? 0) === 0) {
      setPeaks({ maxMa: totalMa, maxMw: totalMw });
      return;
    }
    setPeaks((prev) => {
      const nextMa = Math.max(prev.maxMa, totalMa);
      const nextMw = Math.max(prev.maxMw, totalMw);
      if (nextMa === prev.maxMa && nextMw === prev.maxMw) return prev;
      return { maxMa: nextMa, maxMw: nextMw };
    });
  }, [snapshot?.simTimeNs, totalMa, totalMw]);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100%', overflow: 'auto' }}>
      <div className="wb-inst-toolbar" style={{ justifyContent: 'space-between' }}>
        <div style={{ display: 'flex', gap: 12, fontFamily: 'var(--font-mono)' }}>
          <span>
            ΣI:{' '}
            <strong style={{ color: 'var(--accent-copper)' }}>{totalMa.toFixed(1)} mA</strong>
          </span>
          <span>
            ΣP:{' '}
            <strong style={{ color: 'var(--accent-cyan)' }}>{totalMw.toFixed(1)} mW</strong>
          </span>
          <span>
            Est ({batteryMah}mAh):{' '}
            <strong>
              {Number.isFinite(runtimeHours)
                ? runtimeHours >= 1
                  ? `${runtimeHours.toFixed(1)} h`
                  : `${(runtimeHours * 60).toFixed(0)} min`
                : '∞'}
            </strong>
          </span>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
          <label style={{ display: 'flex', alignItems: 'center', gap: 4, fontSize: 11 }}>
            <span>Bat (mAh):</span>
            <input
              type="number"
              className="wb-input"
              style={{ width: 68, height: 22 }}
              value={batteryMah}
              min={100}
              max={50000}
              step={100}
              onChange={(e) => setBatteryMah(Math.max(50, Number(e.target.value) || 2200))}
            />
          </label>
          <button
            type="button"
            className="wb-mini-btn"
            data-testid="btn-export-bom"
            onClick={() => {
              const csv = buildBomCsv(parts);
              const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
              const url = URL.createObjectURL(blob);
              const a = document.createElement('a');
              a.href = url;
              a.download = 'silicore-bom.csv';
              a.click();
              URL.revokeObjectURL(url);
            }}
          >
            BOM .CSV
          </button>
        </div>
      </div>

      {/* Power Rail Budget & Peak Load Meter */}
      <div
        data-testid="power-rail-meter"
        style={{
          padding: '6px 8px',
          borderBottom: '1px solid var(--border-hairline)',
          background: 'var(--bg-well)',
          display: 'flex',
          flexDirection: 'column',
          gap: 4,
          fontSize: 10.5,
          fontFamily: 'var(--font-mono)',
        }}
      >
        <div style={{ display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: 6 }}>
          <span>
            {hasExternalPsu
              ? lang === 'tr'
                ? 'Harici Kaynak Limiti'
                : 'External Supply Budget'
              : lang === 'tr'
                ? 'USB 5V Hat Limiti'
                : 'USB 5V Rail Budget'}
            :{' '}
            <strong style={{ color: railBarColor }}>
              {totalMa.toFixed(1)} / {railBudgetMa} mA ({((totalMa / railBudgetMa) * 100).toFixed(0)}%)
            </strong>
          </span>
          <span style={{ color: 'var(--ink-secondary)' }}>
            Peak: {peaks.maxMa.toFixed(1)} mA · {peaks.maxMw.toFixed(0)} mW
          </span>
        </div>
        <div
          style={{
            height: 5,
            width: '100%',
            borderRadius: 3,
            background: 'var(--bg-elevated)',
            overflow: 'hidden',
          }}
        >
          <div
            style={{
              width: `${railLoadPct}%`,
              height: '100%',
              background: railBarColor,
              transition: 'width 140ms ease',
            }}
          />
        </div>
      </div>

      {/* Thermal / Overcurrent Alert Strip */}
      {hotOrBurned.length > 0 && (
        <div
          data-testid="overcurrent-alert-banner"
          style={{
            padding: '5px 8px',
            borderBottom: '1px solid var(--border-hairline)',
            background: 'var(--accent-danger-dim)',
            color: 'var(--accent-danger)',
            fontSize: 11,
            display: 'flex',
            flexWrap: 'wrap',
            alignItems: 'center',
            gap: 6,
          }}
        >
          <strong>
            {lang === 'tr' ? 'Aşırı Akım / Isınma:' : 'Overcurrent / Thermal Alert:'}
          </strong>
          {hotOrBurned.map((b) => (
            <button
              key={b.partId}
              type="button"
              className="wb-mini-btn"
              style={{
                borderColor: 'var(--accent-danger)',
                color: 'var(--accent-danger)',
                fontFamily: 'var(--font-mono)',
                fontSize: 10,
              }}
              onClick={() => onSelectPart(b.partId)}
            >
              {b.partId} ({b.currentMa.toFixed(1)}mA · {b.tempC.toFixed(0)}°C)
            </button>
          ))}
        </div>
      )}

      {/* ERC Diagnostics */}
      <div className="wb-section-head" style={{ padding: '4px 8px' }}>
        <span>{lang === 'tr' ? 'Elektrik Kural Denetimi (ERC)' : 'Electrical Rules Check (ERC)'}</span>
        <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
          <button
            type="button"
            data-testid="erc-filter-all"
            className={`wb-pill ${ercFilter === 'all' ? 'active' : ''}`}
            style={{ height: 20, fontSize: 10, cursor: 'pointer' }}
            onClick={() => setErcFilter('all')}
          >
            {lang === 'tr' ? 'Tümü' : 'All'} ({erc.length})
          </button>
          <button
            type="button"
            data-testid="erc-filter-error"
            className={`wb-pill ${ercFilter === 'error' ? 'active' : ''}`}
            style={{ height: 20, fontSize: 10, cursor: 'pointer' }}
            onClick={() => setErcFilter('error')}
          >
            ERR ({erc.filter((d) => d.severity === 'error').length})
          </button>
          <button
            type="button"
            data-testid="erc-filter-warning"
            className={`wb-pill ${ercFilter === 'warning' ? 'active' : ''}`}
            style={{ height: 20, fontSize: 10, cursor: 'pointer' }}
            onClick={() => setErcFilter('warning')}
          >
            WARN ({erc.filter((d) => d.severity === 'warning').length})
          </button>
          <span
            className="mono"
            style={{
              color: erc.some((d) => d.severity === 'error')
                ? 'var(--accent-danger)'
                : erc.length > 0
                  ? 'var(--accent-warn)'
                  : 'var(--accent-signal)',
            }}
          >
            {erc.length === 0 ? 'PASS (0)' : `${erc.length} issues`}
          </span>
        </div>
      </div>

      <div style={{ borderBottom: '1px solid var(--border-hairline)' }}>
        {erc.length === 0 ? (
          <div style={{ padding: '6px 8px', fontSize: 11.5, color: 'var(--accent-signal)' }}>
            {lang === 'tr'
              ? 'ERC hatası veya kısa devre saptanmadı.'
              : 'Zero electrical rule violations detected.'}
          </div>
        ) : filteredErc.length === 0 ? (
          <div style={{ padding: '6px 8px', fontSize: 11.5, color: 'var(--ink-muted)' }}>
            {lang === 'tr' ? 'Bu filtrede ERC uyarısı yok.' : 'No ERC diagnostics in this filter.'}
          </div>
        ) : (
          filteredErc.map((diag) => (
            <div
              key={diag.id}
              onClick={() => diag.partIds[0] && onSelectPart(diag.partIds[0])}
              style={{
                padding: '5px 8px',
                borderBottom: '1px solid var(--border-hairline)',
                fontSize: 11.5,
                cursor: diag.partIds[0] ? 'pointer' : 'default',
                display: 'flex',
                gap: 8,
                alignItems: 'baseline',
              }}
            >
              <span
                className="mono"
                style={{
                  fontWeight: 700,
                  color:
                    diag.severity === 'error'
                      ? 'var(--accent-danger)'
                      : diag.severity === 'warning'
                        ? 'var(--accent-warn)'
                        : 'var(--accent-cyan)',
                }}
              >
                [{diag.code}]
              </span>
              <span>{lang === 'tr' ? diag.messageTr : diag.messageEn}</span>
            </div>
          ))
        )}
      </div>

      {/* Component Power & Thermal Table */}
      <div className="wb-table-wrap">
        <table className="wb-table">
          <thead>
            <tr>
              <th>Part</th>
              <th>I (mA)</th>
              <th>P (mW)</th>
              <th>Temp (°C)</th>
              <th>Status</th>
            </tr>
          </thead>
          <tbody>
            {branches.map((b) => (
              <tr
                key={b.partId}
                style={{ cursor: 'pointer' }}
                onClick={() => onSelectPart(b.partId)}
              >
                <td style={{ fontWeight: 700 }}>{b.partId}</td>
                <td>{b.currentMa.toFixed(2)}</td>
                <td>{b.powerMw.toFixed(2)}</td>
                <td>{b.tempC.toFixed(1)}°C</td>
                <td
                  style={{
                    color: b.burnedOut
                      ? 'var(--accent-danger)'
                      : b.stressed || b.tempC >= 80
                        ? 'var(--accent-warn)'
                        : 'var(--accent-signal)',
                    fontWeight: b.burnedOut || b.stressed ? 700 : 500,
                  }}
                >
                  {b.burnedOut
                    ? b.reason || 'BURNED'
                    : b.stressed
                      ? 'OVERLOAD'
                      : b.tempC >= 80
                        ? 'HOT'
                        : 'OK'}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
};
