import React from 'react';
import { CATALOG_MAP, resolveCatalogPinId } from '../../catalog';
import { UI_TEXT, type Lang } from '../../i18n';
import type { ElectricalNode, PlacedComponent, SimStateSnapshot, WireConnection } from '../../types/simulator';

const WIRE_COLORS = ['#ef4444', '#1e293b', '#22c55e', '#38bdf8', '#eab308', '#a855f7', '#f8fafc'];

export interface InspectorSidebarProps {
  lang: Lang;
  selectedPart: PlacedComponent | null;
  selectedWire: WireConnection | null;
  snapshot: SimStateSnapshot | null;
  onSetPartAttrs: (partId: string, patch: Record<string, string | number | boolean>) => void;
  onRotatePart: (partId: string) => void;
  onScalePart?: (partId: string, scale: number) => void;
  onDeletePart: (partId: string) => void;
  onDeleteWire: (wireId: string) => void;
  onUpdateWireColor?: (wireId: string, color: string) => void;
  onClearWireWaypoints?: (wireId: string) => void;
  onDuplicatePart?: (partId: string) => void;
  onSetPartLabel?: (partId: string, label: string) => void;
  onOpenDatasheet?: (partType: string) => void;
}

export const InspectorSidebar: React.FC<InspectorSidebarProps> = ({
  lang,
  selectedPart,
  selectedWire,
  snapshot,
  onSetPartAttrs,
  onRotatePart,
  onScalePart,
  onDeletePart,
  onDeleteWire,
  onUpdateWireColor,
  onClearWireWaypoints,
  onDuplicatePart,
  onSetPartLabel,
  onOpenDatasheet,
}) => {
  const t = UI_TEXT[lang];

  if (selectedWire) {
    let wireNode: ElectricalNode | undefined;
    snapshot?.nodes.forEach((node) => {
      if (!wireNode && node.pins.some((ep) => ep.partId === selectedWire.from.partId && ep.pinId === selectedWire.from.pinId)) {
        wireNode = node;
      }
    });

    return (
      <div className="wb-inspector-box" data-testid="inspector-panel">
        <div className="wb-section-head">
          <span>{t.inspector} · Wire</span>
          <button
            type="button"
            className="wb-mini-btn"
            style={{ color: 'var(--accent-danger)' }}
            onClick={() => onDeleteWire(selectedWire.id)}
          >
            {t.delete}
          </button>
        </div>
        <div className="wb-kv-row">
          <span>From</span>
          <span className="mono">
            {selectedWire.from.partId}:{selectedWire.from.pinId}
          </span>
        </div>
        <div className="wb-kv-row">
          <span>To</span>
          <span className="mono">
            {selectedWire.to.partId}:{selectedWire.to.pinId}
          </span>
        </div>
        <div className="wb-kv-row">
          <span>Color</span>
          <span className="mono">{selectedWire.color}</span>
        </div>
        {wireNode && (
          <div data-testid="wire-net-telemetry">
            <div className="wb-kv-row">
              <span>Net</span>
              <span className="mono">{wireNode.name || wireNode.netId}</span>
            </div>
            <div className="wb-kv-row">
              <span>Voltage</span>
              <span className="mono">{wireNode.voltage.toFixed(2)} V</span>
            </div>
            <div className="wb-kv-row">
              <span>Current</span>
              <span className="mono">{wireNode.totalCurrentMa.toFixed(1)} mA</span>
            </div>
            <div className="wb-kv-row">
              <span>State</span>
              <span
                className="mono"
                style={{
                  color: wireNode.hasShortCircuit ? 'var(--accent-danger)' : wireNode.isFloating ? 'var(--accent-warn)' : 'var(--accent-signal)',
                  fontWeight: 700,
                }}
              >
                {wireNode.hasShortCircuit ? 'SHORT' : wireNode.isFloating ? 'FLOATING' : 'ACTIVE'}
              </span>
            </div>
          </div>
        )}
        {selectedWire.waypoints && selectedWire.waypoints.length > 0 && onClearWireWaypoints && (
          <div style={{ padding: '0 10px 8px' }}>
            <button
              type="button"
              className="wb-mini-btn"
              onClick={() => onClearWireWaypoints(selectedWire.id)}
            >
              {lang === 'tr' ? 'Rotayı Sıfırla' : 'Reset Route'}
            </button>
          </div>
        )}
        <div style={{ padding: '0 10px 10px' }}>
          <div style={{ display: 'flex', gap: 5, flexWrap: 'wrap' }}>
            {WIRE_COLORS.map((hex) => (
              <button
                key={hex}
                type="button"
                className={`wb-wire-swatch ${selectedWire.color === hex ? 'active' : ''}`}
                style={{ backgroundColor: hex }}
                onClick={() => onUpdateWireColor?.(selectedWire.id, hex)}
              />
            ))}
          </div>
        </div>
      </div>
    );
  }

  if (!selectedPart) {
    return (
      <div className="wb-inspector-box" data-testid="inspector-panel">
        <div className="wb-section-head">
          <span>{t.inspector}</span>
          {onOpenDatasheet && (
            <button
              type="button"
              className="wb-mini-btn"
              data-testid="btn-open-datasheet-library"
              style={{ color: 'var(--accent-cyan)' }}
              onClick={() => onOpenDatasheet('arduino-uno')}
            >
              Datasheets
            </button>
          )}
        </div>
        <div style={{ padding: 10, fontSize: 11.5, color: 'var(--ink-secondary)' }}>
          {t.noPartSelected}
        </div>
      </div>
    );
  }

  const def = CATALOG_MAP[selectedPart.type];
  const branch = snapshot?.branches.get(selectedPart.id);
  const mcuTel = snapshot?.mcuTelemetry.get(selectedPart.id);

  return (
    <div className="wb-inspector-box" data-testid="inspector-panel">
      <div className="wb-section-head">
        <span>
          {selectedPart.id} · {def?.shortName ?? selectedPart.type}
        </span>
        <div style={{ display: 'flex', gap: 4 }}>
          {onOpenDatasheet && (
            <button
              type="button"
              className="wb-mini-btn"
              data-testid="btn-inspector-datasheet"
              style={{ color: 'var(--accent-cyan)' }}
              title={lang === 'tr' ? 'Bileşen Datasheet’ini Aç' : 'Open Component Datasheet'}
              onClick={() => onOpenDatasheet(selectedPart.type)}
            >
              DS
            </button>
          )}
          {onDuplicatePart && (
            <button type="button" className="wb-mini-btn" data-testid="btn-inspector-dup" title="Ctrl+D" onClick={() => onDuplicatePart(selectedPart.id)}>Dup</button>
          )}
          <button type="button" className="wb-mini-btn" onClick={() => onRotatePart(selectedPart.id)}>
            R
          </button>
          <button
            type="button"
            className="wb-mini-btn"
            style={{ color: 'var(--accent-danger)' }}
            onClick={() => onDeletePart(selectedPart.id)}
          >
            Del
          </button>
        </div>
      </div>

      {def && (
        <div style={{ padding: '6px 8px', fontSize: 11, color: 'var(--ink-secondary)', borderBottom: '1px solid var(--border-hairline)' }}>
          {lang === 'tr' ? def.descriptionTr : def.descriptionEn}
        </div>
      )}

      <div className="wb-kv-row">
        <span style={{ fontSize: 11 }}>{lang === 'tr' ? 'Etiket' : 'Label'}</span>
        <input type="text" className="wb-input" data-testid="input-part-label" style={{ width: 120, height: 22, fontSize: 11 }} value={selectedPart.label ?? ''} placeholder={def?.shortName ?? selectedPart.id} onChange={(e) => onSetPartLabel?.(selectedPart.id, e.target.value)} />
      </div>

      {onScalePart && (
        <div className="wb-kv-row" data-testid="inspector-part-scale-row">
          <span style={{ fontSize: 11 }}>{lang === 'tr' ? 'Boyut' : 'Size'}</span>
          <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
            <input
              type="range"
              min={0.5}
              max={2.5}
              step={0.05}
              value={selectedPart.scale ?? 1}
              data-testid="input-part-scale"
              style={{ width: 72 }}
              onChange={(e) => onScalePart(selectedPart.id, Number(e.target.value))}
            />
            <span
              className="mono"
              data-testid="part-scale-value"
              style={{ fontSize: 10.5, minWidth: 34, textAlign: 'right' }}
            >
              {Math.round((selectedPart.scale ?? 1) * 100)}%
            </span>
            <button
              type="button"
              className="wb-mini-btn"
              data-testid="btn-part-scale-reset"
              title={lang === 'tr' ? 'Boyutu Sıfırla (0)' : 'Reset Size (0)'}
              onClick={() => onScalePart(selectedPart.id, 1)}
            >
              1×
            </button>
          </div>
        </div>
      )}

      {branch && (
        <div className="wb-kv-row mono" style={{ fontSize: 11 }}>
          <span>I={branch.currentMa.toFixed(1)}mA</span>
          <span>P={branch.powerMw.toFixed(1)}mW</span>
          <span style={{ color: branch.burnedOut ? 'var(--accent-danger)' : 'var(--ink-primary)' }}>
            {branch.tempC.toFixed(1)}°C
          </span>
        </div>
      )}

      {/* Interactive Controls */}
      {def?.controls.map((ctrl) => {
        const val = selectedPart.attrs[ctrl.key] ?? ctrl.defaultValue;
        const label = lang === 'tr' ? ctrl.labelTr : ctrl.labelEn;
        return (
          <div key={ctrl.key} className="wb-kv-row">
            <span style={{ fontSize: 11 }}>{label}</span>
            {ctrl.kind === 'slider' && (
              <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
                <input
                  type="range"
                  min={ctrl.min ?? 0}
                  max={ctrl.max ?? 100}
                  step={ctrl.step ?? 1}
                  value={Number(val)}
                  style={{ width: 80 }}
                  onChange={(e) => onSetPartAttrs(selectedPart.id, { [ctrl.key]: Number(e.target.value) })}
                />
                <span className="mono" style={{ fontSize: 10.5, minWidth: 38, textAlign: 'right' }}>
                  {String(val)}
                  {ctrl.unit ?? ''}
                </span>
              </div>
            )}
            {ctrl.kind === 'toggle' && (
              <input
                type="checkbox"
                checked={Boolean(val)}
                onChange={(e) => onSetPartAttrs(selectedPart.id, { [ctrl.key]: e.target.checked })}
              />
            )}
            {ctrl.kind === 'select' && (
              <select
                className="wb-select"
                style={{ height: 22, fontSize: 11 }}
                value={String(val)}
                onChange={(e) => onSetPartAttrs(selectedPart.id, { [ctrl.key]: e.target.value })}
              >
                {ctrl.options?.map((o) => (
                  <option key={o.value} value={o.value}>
                    {o.label}
                  </option>
                ))}
              </select>
            )}
            {ctrl.kind === 'button' && (
              <button
                type="button"
                className="wb-mini-btn"
                onMouseDown={() => onSetPartAttrs(selectedPart.id, { [ctrl.key]: true })}
                onMouseUp={() => onSetPartAttrs(selectedPart.id, { [ctrl.key]: false })}
              >
                Hold
              </button>
            )}
            {(ctrl.kind === 'text' || ctrl.kind === 'color' || ctrl.kind === 'xy') && (
              <input
                type="text"
                className="wb-input"
                style={{ width: 92, height: 22, fontSize: 11 }}
                value={String(val)}
                onChange={(e) => onSetPartAttrs(selectedPart.id, { [ctrl.key]: e.target.value })}
              />
            )}
          </div>
        );
      })}

      {/* Hardware Sponsor / Datasheet Card */}
      {def?.sponsor && (
        <div
          style={{
            margin: 8,
            padding: 7,
            background: 'var(--bg-well)',
            border: '1px solid var(--border-hairline)',
            borderRadius: 'var(--radius-sm)',
            fontSize: 11,
          }}
        >
          <div style={{ fontWeight: 700, color: 'var(--accent-cyan)' }}>
            {def.sponsor.vendor} · {def.sponsor.partNumber}
          </div>
          {(def.sponsor.noteTr || def.sponsor.noteEn) && (
            <div style={{ color: 'var(--ink-secondary)', marginTop: 2 }}>
              {lang === 'tr' ? def.sponsor.noteTr : def.sponsor.noteEn}
            </div>
          )}
          <div style={{ display: 'flex', gap: 8, marginTop: 4 }}>
            {def.sponsor.datasheetUrl && (
              <a
                href={def.sponsor.datasheetUrl}
                target="_blank"
                rel="noopener noreferrer"
                style={{ color: 'var(--accent-copper)' }}
              >
                Datasheet
              </a>
            )}
            {def.sponsor.purchaseUrl && (
              <a
                href={def.sponsor.purchaseUrl}
                target="_blank"
                rel="noopener noreferrer"
                style={{ color: 'var(--ink-secondary)' }}
              >
                Supply
              </a>
            )}
          </div>
        </div>
      )}

      {/* Compact Pinout Readout (limit breadboards cleanly) */}
      {def && def.pins.length > 0 && def.pins.length <= 48 && (
        <table className="wb-table">
          <thead>
            <tr>
              <th>Pin</th>
              <th>Type</th>
              <th>V</th>
            </tr>
          </thead>
          <tbody>
            {def.pins.map((p) => {
              const st = mcuTel?.pinStates[p.id];
              let netV: number | undefined;
              snapshot?.nodes.forEach((n) => {
                if (
                  netV === undefined &&
                  n.pins.some(
                    (ep) =>
                      ep.partId === selectedPart.id &&
                      (ep.pinId === p.id ||
                        resolveCatalogPinId(selectedPart.type, ep.pinId) === p.id),
                  )
                ) {
                  netV = n.voltage;
                }
              });
              const rawV = st?.digitalOut ? st.voltage : (netV ?? st?.voltage);
              const v = rawV !== undefined ? (Math.abs(rawV) < 0.005 ? 0 : rawV) : undefined;
              return (
                <tr key={p.id}>
                  <td>{p.name}</td>
                  <td>{p.type}</td>
                  <td>{v !== undefined ? `${v.toFixed(2)}V` : '—'}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      )}
    </div>
  );
};
