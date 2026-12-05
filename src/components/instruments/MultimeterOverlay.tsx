import React, { useEffect, useMemo, useRef, useState } from 'react';
import { CATALOG_MAP, resolveCatalogPinId } from '../../catalog';
import type { Lang } from '../../i18n';
import type { PlacedComponent, SimStateSnapshot, WireEndpoint } from '../../types/simulator';
import { ldrResistance, thermistorResistance } from '../../sim/peripherals/SensorDevices';

export function formatOhms(ohms: number | null): string {
  if (ohms === null) return 'OL';
  if (ohms === 0) return '0.0 Ω (BEEP)';
  if (ohms >= 1_000_000) return `${(ohms / 1_000_000).toFixed(2)} MΩ`;
  if (ohms >= 1_000) return `${(ohms / 1_000).toFixed(2)} kΩ`;
  return `${ohms.toFixed(1)} Ω`;
}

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

export function readPinMetrics(
  ep: WireEndpoint | null,
  parts: PlacedComponent[],
  snapshot: SimStateSnapshot | null,
): { voltage: number; netId?: string } | null {
  if (!ep || !snapshot) return null;
  const part = parts.find((p) => p.id === ep.partId);
  const canonPin = part ? resolveCatalogPinId(part.type, ep.pinId) : ep.pinId;
  const tel = snapshot.mcuTelemetry.get(ep.partId);
  const st = tel?.pinStates[canonPin] ?? tel?.pinStates[ep.pinId];
  let netId: string | undefined;
  let nodeV: number | undefined;
  snapshot.nodes.forEach((n) => {
    if (
      n.pins.some(
        (p) =>
          p.partId === ep.partId &&
          (p.pinId === ep.pinId ||
            p.pinId === canonPin ||
            (part ? resolveCatalogPinId(part.type, p.pinId) === canonPin : false)),
      )
    ) {
      netId = n.netId;
      nodeV = n.voltage;
    }
  });
  return {
    voltage: st?.digitalOut ? st.voltage : (nodeV ?? st?.voltage ?? 0),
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

  const { deltaV, sameNet, resistanceLabel, branchCurrentMa } = useMemo(() => {
    const r = readPinMetrics(probes.red, parts, snapshot);
    const b = readPinMetrics(probes.black, parts, snapshot);
    const branchCurrentMa = probes.red ? (snapshot?.branches.get(probes.red.partId)?.currentMa ?? null) : null;
    if (!r || !b) {
      return { deltaV: null as number | null, sameNet: false, resistanceLabel: 'OL', branchCurrentMa };
    }
    const isSameNet = Boolean(r.netId && b.netId && r.netId === b.netId);
    let rOhms: number | null = isSameNet ? 0 : null;

    if (!isSameNet && probes.red && probes.black && probes.red.partId === probes.black.partId) {
      const part = parts.find((p) => p.id === probes.red!.partId);
      const def = part ? CATALOG_MAP[part.type] : undefined;
      if (part && part.type === 'resistor') {
        rOhms = Number(part.attrs.resistanceOhm ?? part.attrs.resistance ?? 1000);
      } else if (part && part.type === 'ldr') {
        rOhms = ldrResistance(Number(part.attrs.lux ?? 300));
      } else if (part && (part.type.includes('ntc') || part.type.includes('thermistor'))) {
        rOhms = thermistorResistance(
          Number(part.attrs.tempC ?? part.attrs.temperature ?? snapshot?.ambientTempC ?? 25),
        );
      } else if (part && part.type.includes('pot')) {
        rOhms = Number(part.attrs.resistanceOhm ?? 10000);
      } else if (def?.electrical?.resistanceOhm !== undefined) {
        rOhms = def.electrical.resistanceOhm;
      }
    }

    return {
      deltaV: r.voltage - b.voltage,
      sameNet: isSameNet,
      resistanceLabel: formatOhms(rOhms),
      branchCurrentMa,
    };
  }, [probes, snapshot, parts]);

  const [dmmMode, setDmmMode] = useState<'vdc' | 'ohm' | 'ma'>('vdc');
  const [held, setHeld] = useState(false);
  const [heldSnapshot, setHeldSnapshot] = useState<{ deltaV: number | null; sameNet: boolean; resistanceLabel: string; branchCurrentMa: number | null } | null>(null);
  const [minMax, setMinMax] = useState<{ min: number | null; max: number | null }>({ min: null, max: null });
  const live = { deltaV, sameNet, resistanceLabel, branchCurrentMa };
  const shown = held && heldSnapshot ? heldSnapshot : live;
  const activeNum = dmmMode === 'vdc' ? deltaV : dmmMode === 'ma' ? branchCurrentMa : null;

  useEffect(() => {
    if (!visible || !sameNet || !probes.red || !probes.black) return;
    const key = `${probes.red.partId}:${probes.red.pinId}->${probes.black.partId}:${probes.black.pinId}`;
    if (lastBeepPairRef.current !== key) {
      lastBeepPairRef.current = key;
      onBeepContinuity();
    }
  }, [visible, sameNet, probes.red, probes.black, onBeepContinuity]);

  useEffect(() => {
    setMinMax({ min: null, max: null });
  }, [dmmMode, probes.red?.partId, probes.red?.pinId, probes.black?.partId, probes.black?.pinId]);

  useEffect(() => {
    if (held || activeNum === null || !Number.isFinite(activeNum)) return;
    setMinMax((prev) => {
      const nextMin = Math.min(prev.min ?? activeNum, activeNum);
      const nextMax = Math.max(prev.max ?? activeNum, activeNum);
      if (prev.min === nextMin && prev.max === nextMax) return prev;
      return { min: nextMin, max: nextMax };
    });
  }, [held, activeNum]);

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
          <button
            type="button"
            className={`wb-pill ${held ? 'active' : ''}`}
            data-testid="btn-dmm-hold"
            onClick={() => {
              if (held) {
                setHeld(false);
                setHeldSnapshot(null);
              } else {
                setHeldSnapshot({ deltaV, sameNet, resistanceLabel, branchCurrentMa });
                setHeld(true);
              }
            }}
          >
            HOLD
          </button>
          <button type="button" className="wb-mini-btn" onClick={onClearProbes}>
            CLR
          </button>
          <button type="button" className="wb-mini-btn" onClick={onClose}>
            ×
          </button>
        </div>
      </div>

      <div style={{ display: 'flex', gap: 4, marginBottom: 6 }}>
        <button
          type="button"
          className={`wb-pill ${dmmMode === 'vdc' ? 'active' : ''}`}
          onClick={() => setDmmMode('vdc')}
        >
          VDC
        </button>
        <button
          type="button"
          className={`wb-pill ${dmmMode === 'ohm' ? 'active' : ''}`}
          onClick={() => setDmmMode('ohm')}
        >
          Ω
        </button>
        <button
          type="button"
          className={`wb-pill ${dmmMode === 'ma' ? 'active' : ''}`}
          onClick={() => setDmmMode('ma')}
        >
          mA
        </button>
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
          {dmmMode === 'vdc'
            ? shown.deltaV !== null
              ? `${shown.deltaV >= 0 ? '+' : ''}${shown.deltaV.toFixed(3)} V`
              : '--.--- V'
            : dmmMode === 'ohm'
              ? shown.resistanceLabel
              : shown.branchCurrentMa !== null
                ? `${shown.branchCurrentMa.toFixed(2)} mA`
                : '--.-- mA'}
        </div>
        <div style={{ fontSize: 11, color: shown.sameNet ? 'var(--accent-signal)' : 'var(--ink-secondary)' }}>
          {dmmMode === 'ohm'
            ? `V: ${shown.deltaV !== null ? `${shown.deltaV >= 0 ? '+' : ''}${shown.deltaV.toFixed(3)} V` : '--.--- V'}`
            : `R / CONT: ${shown.resistanceLabel}`}
        </div>
        <div data-testid="dmm-minmax" style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginTop: 4, fontSize: 10.5, color: 'var(--ink-secondary)', fontFamily: 'var(--font-mono)' }}>
          <span>{`MIN ${minMax.min !== null ? minMax.min.toFixed(2) : '--'} / MAX ${minMax.max !== null ? minMax.max.toFixed(2) : '--'}`}</span>
          <button type="button" className="wb-mini-btn" data-testid="btn-dmm-minmax-reset" style={{ height: 18, padding: '0 6px', fontSize: 9.5 }} onClick={() => setMinMax({ min: null, max: null })}>RST</button>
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
