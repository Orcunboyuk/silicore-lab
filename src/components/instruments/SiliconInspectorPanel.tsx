import React, { useEffect, useMemo, useState } from 'react';
import { CATALOG_MAP, resolveCatalogPinId } from '../../catalog';
import type { Lang } from '../../i18n';
import type { PlacedComponent, SimStateSnapshot } from '../../types/simulator';

export interface SiliconInspectorPanelProps {
  snapshot: SimStateSnapshot | null;
  parts: PlacedComponent[];
  lang: Lang;
  onSetPartAttrs?: (partId: string, patch: Record<string, string | number | boolean>) => void;
}

export const SiliconInspectorPanel: React.FC<SiliconInspectorPanelProps> = ({
  snapshot,
  parts,
  lang,
  onSetPartAttrs,
}) => {
  const mcuIds = useMemo(
    () => (snapshot ? Array.from(snapshot.mcuTelemetry.keys()) : []),
    [snapshot],
  );
  const [selectedMcu, setSelectedMcu] = useState('');
  const [pinFilter, setPinFilter] = useState<'all' | 'out' | 'in' | 'pwm'>('all');

  useEffect(() => {
    if (mcuIds.length > 0 && (!selectedMcu || !mcuIds.includes(selectedMcu))) {
      setSelectedMcu(mcuIds[0]);
    }
  }, [mcuIds, selectedMcu]);

  const tel = snapshot?.mcuTelemetry.get(selectedMcu);

  const selectedPart = useMemo(
    () => parts.find((p) => p.id === selectedMcu),
    [parts, selectedMcu],
  );

  const netVoltageMap = useMemo(() => {
    const map = new Map<string, number>();
    if (!snapshot || !selectedMcu) return map;
    snapshot.nodes.forEach((node) => {
      for (const ep of node.pins) {
        if (ep.partId === selectedMcu) {
          map.set(ep.pinId, node.voltage);
          if (selectedPart) {
            const canon = resolveCatalogPinId(selectedPart.type, ep.pinId);
            if (canon !== ep.pinId) map.set(canon, node.voltage);
          }
        }
      }
    });
    return map;
  }, [snapshot, selectedMcu, selectedPart]);

  const catalogPins = useMemo(() => {
    if (!selectedPart) return [];
    const def = CATALOG_MAP[selectedPart.type];
    return def ? def.pins : [];
  }, [selectedPart]);

  const filteredCatalogPins = useMemo(() => {
    return catalogPins.filter((pin) => {
      if (pinFilter === 'all') return true;
      const st = tel?.pinStates[pin.id];
      if (pinFilter === 'out') return st?.digitalOut === true || st?.mode === 'OUTPUT';
      if (pinFilter === 'in') return st?.mode === 'INPUT' || st?.mode === 'INPUT_PULLUP';
      if (pinFilter === 'pwm') return (st?.pwmFreqHz ?? 0) > 0 || st?.mode === 'PWM';
      return true;
    });
  }, [catalogPins, tel, pinFilter]);

  const filteredPinStateEntries = useMemo(() => {
    if (!tel) return [];
    const allStates = tel.pinStates;
    return Object.entries(allStates).filter(([pinId, st]) => {
      // Skip numeric duplicates (e.g. "0".."13") when canonical "D0".."D13" exists
      if (/^\d+$/.test(pinId) && allStates[`D${pinId}`] !== undefined) return false;
      if (pinFilter === 'all') return true;
      if (pinFilter === 'out') return st.digitalOut === true || st.mode === 'OUTPUT';
      if (pinFilter === 'in') return st.mode === 'INPUT' || st.mode === 'INPUT_PULLUP';
      if (pinFilter === 'pwm') return (st.pwmFreqHz ?? 0) > 0 || st.mode === 'PWM';
      return true;
    });
  }, [tel, pinFilter]);

  const fmtV = (x: number, digits = 1): string => {
    const clean = Math.abs(x) < 0.005 ? 0 : x;
    return clean.toFixed(digits);
  };

  if (!tel) {
    return (
      <div style={{ padding: 14, color: 'var(--ink-muted)', fontSize: 12 }}>
        {lang === 'tr' ? 'Sahnede aktif mikrodenetleyici yok.' : 'No MCU telemetry available.'}
      </div>
    );
  }

  const flashPct =
    tel.flashTotalBytes > 0 ? Math.min(100, (tel.flashUsedBytes / tel.flashTotalBytes) * 100) : 0;
  const sramPct =
    tel.sramTotalBytes > 0 ? Math.min(100, (tel.sramUsedBytes / tel.sramTotalBytes) * 100) : 0;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100%', overflow: 'auto' }}>
      <div className="wb-inst-toolbar" style={{ justifyContent: 'space-between' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
          <select
            className="wb-select"
            style={{ height: 22, fontSize: 11 }}
            value={selectedMcu}
            onChange={(e) => setSelectedMcu(e.target.value)}
          >
            {mcuIds.map((id) => (
              <option key={id} value={id}>
                {id}
              </option>
            ))}
          </select>
          <span className="mono" style={{ color: 'var(--accent-cyan)' }}>
            {tel.arch.toUpperCase()} · {tel.engine}
          </span>
          {selectedPart && onSetPartAttrs && (() => {
            const isPowered = selectedPart.attrs.powered !== false;
            const isMcuRunning = selectedPart.attrs.mcuRunning !== false;
            return (
              <>
                <button
                  type="button"
                  data-testid="silicon-mcu-power"
                  className={`wb-pill ${isPowered ? 'active' : ''}`}
                  style={{
                    height: 20,
                    fontSize: 10,
                    borderColor: isPowered ? 'var(--accent-signal)' : 'var(--accent-danger)',
                    color: isPowered ? 'var(--accent-signal)' : 'var(--accent-danger)',
                  }}
                  onClick={() => onSetPartAttrs(selectedPart.id, { powered: !isPowered })}
                >
                  {isPowered ? (lang === 'tr' ? 'Güç: AÇIK' : 'PWR: ON') : (lang === 'tr' ? 'Güç: KAPALI' : 'PWR: OFF')}
                </button>
                <button
                  type="button"
                  data-testid="silicon-mcu-run"
                  className={`wb-pill ${isMcuRunning && isPowered ? 'active' : ''}`}
                  style={{
                    height: 20,
                    fontSize: 10,
                    borderColor: isMcuRunning ? 'var(--accent-cyan)' : 'var(--accent-warn)',
                    color: isMcuRunning ? 'var(--accent-cyan)' : 'var(--accent-warn)',
                  }}
                  disabled={!isPowered}
                  onClick={() => onSetPartAttrs(selectedPart.id, { mcuRunning: !isMcuRunning })}
                >
                  {isMcuRunning ? (lang === 'tr' ? 'Duraklat' : 'Pause') : (lang === 'tr' ? 'Başlat' : 'Run')}
                </button>
              </>
            );
          })()}
        </div>
        <span className="mono" style={{ color: 'var(--ink-secondary)' }}>
          {(tel.clockHz / 1e6).toFixed(1)} MHz · {tel.cycleCount.toLocaleString()} cyc
        </span>
      </div>

      {/* Memory Bars & PC/SP */}
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: '1fr 1fr',
          gap: 8,
          padding: 8,
          borderBottom: '1px solid var(--border-hairline)',
          fontFamily: 'var(--font-mono)',
          fontSize: 11,
        }}
      >
        <div>
          <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 3 }}>
            <span>Flash</span>
            <span>
              {tel.flashUsedBytes}/{tel.flashTotalBytes} B ({flashPct.toFixed(1)}%)
            </span>
          </div>
          <div style={{ height: 6, background: 'var(--bg-well)', borderRadius: 2 }}>
            <div style={{ height: '100%', width: `${flashPct}%`, background: 'var(--accent-copper)' }} />
          </div>
        </div>
        <div>
          <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 3 }}>
            <span>SRAM</span>
            <span>
              {tel.sramUsedBytes}/{tel.sramTotalBytes} B ({sramPct.toFixed(1)}%)
            </span>
          </div>
          <div style={{ height: 6, background: 'var(--bg-well)', borderRadius: 2 }}>
            <div style={{ height: '100%', width: `${sramPct}%`, background: 'var(--accent-cyan)' }} />
          </div>
        </div>
      </div>

      {/* Core Registers */}
      <div
        style={{
          padding: '6px 8px',
          borderBottom: '1px solid var(--border-hairline)',
          display: 'flex',
          flexWrap: 'wrap',
          gap: 6,
          fontFamily: 'var(--font-mono)',
          fontSize: 11,
        }}
      >
        <span className="wb-pill">PC=0x{tel.pc.toString(16).toUpperCase().padStart(4, '0')}</span>
        <span className="wb-pill">SP=0x{tel.sp.toString(16).toUpperCase().padStart(4, '0')}</span>
        <span className="wb-pill">SREG=0x{tel.statusReg.toString(16).toUpperCase().padStart(2, '0')}</span>
        {Object.entries(tel.registers)
          .slice(0, 16)
          .map(([reg, val]) => (
            <span key={reg} className="wb-pill">
              {reg}:
              {Number.isInteger(val)
                ? `0x${(val >>> 0).toString(16).toUpperCase()}`
                : val.toFixed(2)}
            </span>
          ))}
        {tel.activeInterrupts.length > 0 && (
          <span className="wb-pill active">IRQ: {tel.activeInterrupts.join(', ')}</span>
        )}
      </div>

      {/* Live Pin Matrix (Catalog Pins + Electrical Nodes + MCU States) */}
      {catalogPins.length > 0 && (
        <>
          <div style={{ padding: '4px 8px 0', display: 'flex', alignItems: 'center', gap: 4 }}>
            {([
              { key: 'all' as const, testId: 'gpio-filter-all', label: `${lang === 'tr' ? 'Tümü' : 'All'} (${catalogPins.length})` },
              { key: 'out' as const, testId: 'gpio-filter-out', label: 'OUT' },
              { key: 'in' as const, testId: 'gpio-filter-in', label: 'IN' },
              { key: 'pwm' as const, testId: 'gpio-filter-pwm', label: 'PWM' },
            ]).map((f) => (
              <button
                key={f.key}
                type="button"
                data-testid={f.testId}
                className={`wb-pill ${pinFilter === f.key ? 'active' : ''}`}
                onClick={() => setPinFilter(f.key)}
                style={{ height: 22, fontSize: 10, cursor: 'pointer' }}
              >
                {f.label}
              </button>
            ))}
          </div>
          <div
            data-testid="silicon-gpio-grid"
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fill, minmax(106px, 1fr))',
              gap: 4,
              padding: '6px 8px',
              borderBottom: '1px solid var(--border-hairline)',
              fontFamily: 'var(--font-mono)',
              fontSize: 10.5,
            }}
          >
            {filteredCatalogPins.map((pin) => {
              const st = tel.pinStates[pin.id];
              const netV = netVoltageMap.get(pin.id);
              const v = st?.digitalOut ? st.voltage : (netV ?? st?.voltage);
              const isHigh = v !== undefined ? v >= 1.8 : st?.logicLevel === 1;
              const isPwm = (st?.pwmFreqHz ?? 0) > 0;
              const dotColor = isPwm
                ? 'var(--accent-copper)'
                : isHigh
                  ? 'var(--accent-signal)'
                  : '#475569';
              return (
                <div
                  key={pin.id}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    padding: '2px 5px',
                    borderRadius: 3,
                    background: 'var(--bg-well)',
                    border: '1px solid var(--border-hairline)',
                  }}
                >
                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4, fontWeight: 700 }}>
                    <span
                      style={{
                        width: 6,
                        height: 6,
                        borderRadius: '50%',
                        background: dotColor,
                        display: 'inline-block',
                      }}
                    />
                    {pin.name}
                  </span>
                  <span style={{ color: isHigh ? 'var(--ink-primary)' : 'var(--ink-muted)' }}>
                    {v !== undefined ? `${fmtV(v, 1)}V` : 'Z'}
                  </span>
                </div>
              );
            })}
          </div>
        </>
      )}

      {/* GPIO Matrix */}
      <table className="wb-table">
        <thead>
          <tr>
            <th>Pin</th>
            <th>Mode</th>
            <th>Voltage</th>
            <th>PWM / Duty</th>
            <th>Level</th>
          </tr>
        </thead>
        <tbody>
          {filteredPinStateEntries.map(([pinId, st]) => {
            const canonPin = selectedPart ? resolveCatalogPinId(selectedPart.type, pinId) : pinId;
            const netV = netVoltageMap.get(canonPin) ?? netVoltageMap.get(pinId);
            const displayV = st.digitalOut ? st.voltage : (netV ?? st.voltage);
            return (
            <tr key={pinId}>
              <td style={{ fontWeight: 700 }}>{pinId}</td>
              <td>{st.mode}</td>
              <td>{fmtV(displayV, 2)} V</td>
              <td>{st.pwmFreqHz > 0 ? `${Math.round(st.pwmFreqHz)}Hz (${Math.round(st.pwmDuty * 100)}%)` : '—'}</td>
              <td
                style={{
                  color: st.logicLevel === 1 ? 'var(--accent-signal)' : 'var(--ink-secondary)',
                  fontWeight: 700,
                }}
              >
                {String(st.logicLevel)}
              </td>
            </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
};
