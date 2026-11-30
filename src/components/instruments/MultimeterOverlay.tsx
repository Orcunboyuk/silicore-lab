import React, { useEffect, useMemo, useRef } from 'react';
import { CATALOG_MAP } from '../../catalog';
import type { Lang } from '../../i18n';
import type { PlacedComponent, SimStateSnapshot, WireEndpoint } from '../../types/simulator';

export interface MultimeterOverlayProps {
  visible: boolean;
  probes: { red: WireEndpoint | null; black: WireEndpoint | null };
  parts: PlacedComponent[];
  snapshot: SimStateSnapshot | null;
  lang: Lang;
  onBeepContinuity: () => void;
  onClearProbes: () => void;
  onClose: () => void;
}

function readPinMetrics(
  ep: WireEndpoint | null,
  snapshot: SimStateSnapshot | null,
): { voltage: number; netId?: string } | null {
  if (!ep || !snapshot) return null;
  const tel = snapshot.mcuTelemetry.get(ep.partId);
  const st = tel?.pinStates[ep.pinId];
  let netId: string | undefined;
  let nodeV: number | undefined;
  snapshot.nodes.forEach((n) => {
    if (n.pins.some((p) => p.partId === ep.partId && p.pinId === ep.pinId)) {
      netId = n.netId;
      nodeV = n.voltage;
    }
  });
  return {
    voltage: st?.voltage ?? nodeV ?? 0,
    netId,
  };
}

export const MultimeterOverlay: React.FC<MultimeterOverlayProps> = ({
  visible,
  probes,
  parts,
  snapshot,
  lang,
  onBeepContinuity,
  onClearProbes,
  onClose,
}) => {
  const lastBeepPairRef = useRef<string>('');

  const { deltaV, sameNet, resistanceLabel } = useMemo(() => {
    const r = readPinMetrics(probes.red, snapshot);
    const b = readPinMetrics(probes.black, snapshot);
    if (!r || !b) {
      return { deltaV: null as number | null, sameNet: false, resistanceLabel: 'OL' };
    }
    const isSameNet = Boolean(r.netId && b.netId && r.netId === b.netId);
    let rOhms: number | null = isSameNet ? 0 : null;

    if (!isSameNet && probes.red && probes.black && probes.red.partId === probes.black.partId) {
      const part = parts.find((p) => p.id === probes.red!.partId);
      const def = part ? CATALOG_MAP[part.type] : undefined;
      if (part && part.type === 'resistor') {
        rOhms = Number(part.attrs.resistanceOhm ?? part.attrs.resistance ?? 1000);
      } else if (def?.electrical?.resistanceOhm !== undefined) {
        rOhms = def.electrical.resistanceOhm;
      }
    }

    const rText =
      rOhms === null
        ? 'OL'
        : rOhms === 0
          ? '0.0 Ω (BEEP)'
          : rOhms >= 1000
            ? `${(rOhms / 1000).toFixed(2)} kΩ`
            : `${rOhms.toFixed(1)} Ω`;

    return {
      deltaV: r.voltage - b.voltage,
      sameNet: isSameNet,
      resistanceLabel: rText,
    };
  }, [probes, snapshot, parts]);

  useEffect(() => {
    if (!visible || !sameNet || !probes.red || !probes.black) return;
    const key = `${probes.red.partId}:${probes.red.pinId}->${probes.black.partId}:${probes.black.pinId}`;
    if (lastBeepPairRef.current !== key) {
      lastBeepPairRef.current = key;
      onBeepContinuity();
    }
  }, [visible, sameNet, probes.red, probes.black, onBeepContinuity]);

  if (!visible) return null;

  return (
    <div className="wb-dmm-card" data-testid="dmm-overlay">
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          marginBottom: 6,
          fontSize: 11,
          fontWeight: 700,
        }}
      >
        <span>DMM PROBE</span>
        <div style={{ display: 'flex', gap: 4 }}>
          <button type="button" className="wb-mini-btn" onClick={onClearProbes}>
            CLR
          </button>
          <button type="button" className="wb-mini-btn" onClick={onClose}>
            ×
          </button>
        </div>
      </div>

      <div
        style={{
          background: '#080b0f',
          border: '1px solid var(--border-hairline)',
          borderRadius: 4,
          padding: '6px 8px',
          marginBottom: 6,
        }}
      >
        <div style={{ fontSize: 18, fontWeight: 700, color: 'var(--accent-copper)' }}>
          {deltaV !== null ? `${deltaV >= 0 ? '+' : ''}${deltaV.toFixed(3)} V` : '--.--- V'}
        </div>
        <div style={{ fontSize: 11, color: sameNet ? 'var(--accent-signal)' : 'var(--ink-secondary)' }}>
          R / CONT: {resistanceLabel}
        </div>
      </div>

      <div style={{ fontSize: 10.5, display: 'flex', flexDirection: 'column', gap: 2 }}>
        <div>
          <strong style={{ color: '#ef4444' }}>+ RED:</strong>{' '}
          {probes.red ? `${probes.red.partId}:${probes.red.pinId}` : lang === 'tr' ? 'Pin seç' : 'Click pin'}
        </div>
        <div>
          <strong style={{ color: '#94a3b8' }}>- BLK:</strong>{' '}
          {probes.black ? `${probes.black.partId}:${probes.black.pinId}` : lang === 'tr' ? 'Pin seç' : 'Click pin'}
        </div>
      </div>
    </div>
  );
};
