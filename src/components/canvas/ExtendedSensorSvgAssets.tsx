import React from 'react';
import type { ComponentDefinition } from '../../types/catalog';
import type { PlacedComponent } from '../../types/simulator';

/**
 * Hardware-authentic inline vector SVG illustrations for Wave 7 sensors,
 * RF transceivers, RTC, and bridge modules (0..w x 0..h, zero external images).
 */
export function renderExtendedHardwareSvg(
  part: PlacedComponent,
  _def: ComponentDefinition,
  w: number,
  h: number,
): React.ReactElement | null {
  const t = part.type;
  const cx = w / 2;
  const cy = h / 2;

  if (t === 'pir-hcsr501') {
    const r = Math.min(w, h) * 0.34;
    const octagonPts = Array.from({ length: 8 }, (_, i) => {
      const a = (i * Math.PI) / 4 + Math.PI / 8;
      return `${(cx + Math.cos(a) * r * 0.78).toFixed(1)},${(cy + Math.sin(a) * r * 0.78).toFixed(1)}`;
    }).join(' ');
    return (
      <g>
        <rect x={0} y={0} width={w} height={h} rx={4} fill="#14532d" stroke="#4ade80" strokeWidth={1.3} />
        <circle cx={6} cy={6} r={2.2} fill="#eab308" />
        <circle cx={w - 6} cy={6} r={2.2} fill="#eab308" />
        <circle cx={cx} cy={cy - 2} r={r} fill="#f1f5f9" stroke="#cbd5e1" strokeWidth={1.3} />
        <polygon points={octagonPts} fill="#e2e8f0" stroke="#94a3b8" strokeWidth={0.8} />
        <line x1={cx - r * 0.85} y1={cy - 2} x2={cx + r * 0.85} y2={cy - 2} stroke="#cbd5e1" strokeWidth={0.8} />
        <line x1={cx} y1={cy - 2 - r * 0.85} x2={cx} y2={cy - 2 + r * 0.85} stroke="#cbd5e1" strokeWidth={0.8} />
        <text x={cx} y={h - 5} textAnchor="middle" fontSize={7} fontWeight="700" fill="#dcfce7" fontFamily="var(--font-mono)">
          HC-SR501
        </text>
      </g>
    );
  }

  if (t === 'joystick-2axis') {
    const box = Math.min(w, h) * 0.56;
    const capR = Math.min(w, h) * 0.25;
    return (
      <g>
        <rect x={0} y={0} width={w} height={h} rx={4} fill="#18202c" stroke="#475569" strokeWidth={1.3} />
        <rect x={cx - box / 2} y={cy - box / 2} width={box} height={box} rx={3} fill="#334155" stroke="#94a3b8" strokeWidth={1.1} />
        <circle cx={cx} cy={cy} r={capR} fill="#0f172a" stroke="#64748b" strokeWidth={1.3} />
        <circle cx={cx} cy={cy} r={capR * 0.68} fill="none" stroke="#475569" strokeWidth={1} />
        <text x={cx} y={h - 5} textAnchor="middle" fontSize={6.5} fontWeight="700" fill="#cbd5e1" fontFamily="var(--font-mono)">
          KY-023
        </text>
      </g>
    );
  }

  if (t === 'ldr') {
    const r = Math.min(w, h) * 0.30;
    return (
      <g>
        <line x1={cx - 8} y1={cy + r * 0.7} x2={cx - 8} y2={h} stroke="#94a3b8" strokeWidth={1.8} />
        <line x1={cx + 8} y1={cy + r * 0.7} x2={cx + 8} y2={h} stroke="#94a3b8" strokeWidth={1.8} />
        <circle cx={cx} cy={cy} r={r} fill="#e7d3ad" stroke="#a16207" strokeWidth={1.4} />
        <path
          d={`M${cx - r * 0.6},${cy - r * 0.35} L${cx + r * 0.6},${cy - r * 0.35} L${cx - r * 0.55},${cy} L${cx + r * 0.55},${cy} L${cx - r * 0.6},${cy + r * 0.35} L${cx + r * 0.6},${cy + r * 0.35}`}
          fill="none"
          stroke="#dc2626"
          strokeWidth={1.7}
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <text x={cx} y={10} textAnchor="middle" fontSize={6.5} fontWeight="700" fill="#cbd5e1" fontFamily="var(--font-mono)">
          LDR
        </text>
      </g>
    );
  }

  if (t === 'mq2-gas' || t === 'mq135-air') {
    const domeR = Math.min(w, h) * 0.30;
    const is135 = t.includes('135');
    return (
      <g>
        <rect x={0} y={0} width={w} height={h} rx={4} fill="#172554" stroke="#60a5fa" strokeWidth={1.3} />
        <circle cx={cx} cy={cy - 4} r={domeR + 4} fill="#0f172a" stroke="#334155" strokeWidth={1.1} />
        <circle cx={cx} cy={cy - 4} r={domeR} fill="#94a3b8" stroke="#cbd5e1" strokeWidth={1.2} />
        {[-0.5, 0, 0.5].map((f) => (
          <React.Fragment key={f}>
            <line
              x1={cx - domeR * 0.75}
              y1={cy - 4 + domeR * f}
              x2={cx + domeR * 0.75}
              y2={cy - 4 + domeR * f}
              stroke="#475569"
              strokeWidth={0.8}
            />
            <line
              x1={cx + domeR * f}
              y1={cy - 4 - domeR * 0.75}
              x2={cx + domeR * f}
              y2={cy - 4 + domeR * 0.75}
              stroke="#475569"
              strokeWidth={0.8}
            />
          </React.Fragment>
        ))}
        <circle cx={w - 12} cy={12} r={2.5} fill="#22c55e" />
        <text x={cx} y={h - 6} textAnchor="middle" fontSize={7.5} fontWeight="700" fill="#dbeafe" fontFamily="var(--font-mono)">
          {is135 ? 'MQ-135' : 'MQ-2'}
        </text>
      </g>
    );
  }

  if (t === 'ds3231-rtc') {
    const batR = Math.min(w, h) * 0.27;
    return (
      <g>
        <rect x={0} y={0} width={w} height={h} rx={4} fill="#1e3a8a" stroke="#60a5fa" strokeWidth={1.3} />
        <rect x={10} y={cy - 12} width={22} height={24} rx={1.5} fill="#0f172a" stroke="#475569" strokeWidth={0.9} />
        <circle cx={w * 0.68} cy={cy} r={batR} fill="#cbd5e1" stroke="#64748b" strokeWidth={1.3} />
        <text x={w * 0.68} y={cy + 3} textAnchor="middle" fontSize={6.5} fontWeight="700" fill="#1e293b" fontFamily="var(--font-mono)">
          +CR2032
        </text>
        <text x={22} y={h - 6} textAnchor="middle" fontSize={6.5} fontWeight="700" fill="#bfdbfe" fontFamily="var(--font-mono)">
          DS3231
        </text>
      </g>
    );
  }

  if (t === 'ds18b20') {
    return (
      <g>
        <rect x={14} y={6} width={w - 28} height={h - 22} rx={6} fill="#0f172a" stroke="#475569" strokeWidth={1.3} />
        <rect x={18} y={8} width={w - 36} height={9} rx={2} fill="#94a3b8" />
        <line x1={cx - 12} y1={h - 16} x2={cx - 12} y2={h} stroke="#cbd5e1" strokeWidth={2} />
        <line x1={cx} y1={h - 16} x2={cx} y2={h} stroke="#cbd5e1" strokeWidth={2} />
        <line x1={cx + 12} y1={h - 16} x2={cx + 12} y2={h} stroke="#cbd5e1" strokeWidth={2} />
        <text x={cx} y={cy + 4} textAnchor="middle" fontSize={7.5} fontWeight="700" fill="#e2e8f0" fontFamily="var(--font-mono)">
          DS18B20
        </text>
      </g>
    );
  }

  if (t === 'ir-receiver') {
    const cageW = w * 0.64;
    const cageH = h * 0.62;
    return (
      <g>
        <rect x={0} y={0} width={w} height={h} rx={3} fill="#1e293b" stroke="#64748b" strokeWidth={1.1} />
        <rect x={cx - cageW / 2} y={8} width={cageW} height={cageH} rx={3} fill="#334155" stroke="#cbd5e1" strokeWidth={1.3} />
        <circle cx={cx} cy={8 + cageH * 0.48} r={Math.min(cageW, cageH) * 0.34} fill="#05080c" stroke="#475569" strokeWidth={1} />
        <text x={cx} y={h - 5} textAnchor="middle" fontSize={6.5} fontWeight="700" fill="#cbd5e1" fontFamily="var(--font-mono)">
          VS1838B
        </text>
      </g>
    );
  }

  if (t === 'hc05-bluetooth' || t === 'nrf24l01') {
    const isBt = t === 'hc05-bluetooth';
    const antY = 12;
    return (
      <g>
        <rect
          x={0}
          y={0}
          width={w}
          height={h}
          rx={4}
          fill={isBt ? '#1d4ed8' : '#0f172a'}
          stroke={isBt ? '#60a5fa' : '#475569'}
          strokeWidth={1.3}
        />
        <path
          d={`M14,${antY} V4 H24 V${antY} H34 V4 H44 V${antY} H54 V4 H64 V${antY}`}
          fill="none"
          stroke="#eab308"
          strokeWidth={1.8}
        />
        <rect
          x={14}
          y={20}
          width={w - 28}
          height={h - 36}
          rx={2}
          fill={isBt ? '#065f46' : '#1e293b'}
          stroke="#94a3b8"
          strokeWidth={0.9}
        />
        <circle cx={w - 14} cy={h - 10} r={2.5} fill={isBt ? '#ef4444' : '#22c55e'} />
        <text x={cx} y={h - 6} textAnchor="middle" fontSize={7} fontWeight="700" fill="#f8fafc" fontFamily="var(--font-mono)">
          {isBt ? 'HC-05' : 'nRF24L01'}
        </text>
      </g>
    );
  }

  if (t === 'soil-moisture') {
    return (
      <g>
        <rect x={8} y={0} width={w - 16} height={h * 0.42} rx={3} fill="#18202c" stroke="#475569" strokeWidth={1.2} />
        <polygon points={`18,${h * 0.42} ${cx - 6},${h * 0.42} ${cx - 8},${h - 4} 22,${h - 10}`} fill="#eab308" stroke="#a16207" strokeWidth={1} />
        <polygon points={`${cx + 6},${h * 0.42} ${w - 18},${h * 0.42} ${w - 22},${h - 10} ${cx + 8},${h - 4}`} fill="#eab308" stroke="#a16207" strokeWidth={1} />
        <text x={cx} y={h * 0.27} textAnchor="middle" fontSize={7.5} fontWeight="700" fill="#e2e8f0" fontFamily="var(--font-mono)">
          SOIL
        </text>
      </g>
    );
  }

  if (t === 'flame-sensor') {
    return (
      <g>
        <rect x={0} y={0} width={w} height={h} rx={4} fill="#1e3a8a" stroke="#60a5fa" strokeWidth={1.3} />
        <circle cx={cx} cy={12} r={8} fill="#05080c" stroke="#38bdf8" strokeWidth={1.2} />
        <rect x={cx - 10} y={cy - 4} width={20} height={14} rx={1.5} fill="#0f172a" stroke="#475569" strokeWidth={0.8} />
        <circle cx={w - 16} cy={cy + 8} r={6} fill="#0284c7" stroke="#bae6fd" strokeWidth={0.9} />
        <text x={cx} y={h - 6} textAnchor="middle" fontSize={7} fontWeight="700" fill="#dbeafe" fontFamily="var(--font-mono)">
          FLAME IR
        </text>
      </g>
    );
  }

  if (t === 'hx711-loadcell') {
    return (
      <g>
        <rect x={0} y={0} width={w} height={h} rx={4} fill="#14532d" stroke="#4ade80" strokeWidth={1.3} />
        <rect x={cx - 16} y={cy - 14} width={32} height={24} rx={2} fill="#0f172a" stroke="#64748b" strokeWidth={1} />
        <text x={cx} y={cy + 2} textAnchor="middle" fontSize={7} fontWeight="700" fill="#e2e8f0" fontFamily="var(--font-mono)">
          HX711
        </text>
        <text x={cx} y={h - 7} textAnchor="middle" fontSize={6.5} fontWeight="700" fill="#fde047" fontFamily="var(--font-mono)">
          E+ E- A- A+
        </text>
      </g>
    );
  }

  return null;
}
