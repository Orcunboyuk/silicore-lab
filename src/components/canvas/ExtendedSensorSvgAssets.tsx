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

  if (t === 'dc-motor-l298n') {
    const hsW = w * 0.28;
    const hsH = h * 0.44;
    const termW = w * 0.16;
    const termH = h * 0.26;
    const fins = [0, 1, 2, 3, 4];
    return (
      <g>
        <rect x={0} y={0} width={w} height={h} rx={4} fill="#991b1b" stroke="#f87171" strokeWidth={1.3} />
        <rect x={cx - hsW / 2} y={cy - hsH / 2 - 2} width={hsW} height={hsH} rx={2} fill="#0f172a" stroke="#334155" strokeWidth={1} />
        {fins.map((i) => {
          const fx = cx - hsW / 2 + 3 + i * ((hsW - 6) / 4);
          return <rect key={i} x={fx - 1} y={cy - hsH / 2} width={2} height={hsH - 4} fill="#334155" />;
        })}
        <rect x={4} y={h - termH - 6} width={termW} height={termH} rx={2} fill="#1d4ed8" stroke="#60a5fa" strokeWidth={0.8} />
        <rect x={w - termW - 4} y={h - termH - 6} width={termW} height={termH} rx={2} fill="#1d4ed8" stroke="#60a5fa" strokeWidth={0.8} />
        <circle cx={4 + termW / 2} cy={h - termH / 2 - 6} r={2.2} fill="#94a3b8" stroke="#cbd5e1" strokeWidth={0.6} />
        <circle cx={w - 4 - termW / 2} cy={h - termH / 2 - 6} r={2.2} fill="#94a3b8" stroke="#cbd5e1" strokeWidth={0.6} />
        <text x={cx} y={10} textAnchor="middle" fontSize={7} fontWeight="700" fill="#e2e8f0" fontFamily="var(--font-mono)">
          L298N
        </text>
      </g>
    );
  }

  if (t === 'led-rgb') {
    const domeR = Math.min(w, h) * 0.28;
    const dieR = domeR * 0.28;
    const leadY = cy + domeR * 0.7;
    const leads = [-12, -4, 4, 12];
    return (
      <g>
        <circle cx={cx} cy={cy - 4} r={domeR} fill="#e2e8f0" stroke="#94a3b8" strokeWidth={1.4} opacity={0.92} />
        <circle cx={cx - dieR * 1.3} cy={cy - 4} r={dieR} fill="#ef4444" opacity={0.9} />
        <circle cx={cx} cy={cy - 4 - dieR * 0.9} r={dieR} fill="#22c55e" opacity={0.9} />
        <circle cx={cx + dieR * 1.3} cy={cy - 4} r={dieR} fill="#3b82f6" opacity={0.9} />
        {leads.map((lx) => (
          <line key={lx} x1={cx + lx} y1={leadY} x2={cx + lx} y2={h - 2} stroke="#94a3b8" strokeWidth={1.8} strokeLinecap="round" />
        ))}
        <text x={cx} y={10} textAnchor="middle" fontSize={7} fontWeight="700" fill="#cbd5e1" fontFamily="var(--font-mono)">
          RGB
        </text>
      </g>
    );
  }

  if (t === 'led-bargraph') {
    const padX = 6;
    const padY = 8;
    const innerW = w - padX * 2;
    const innerH = h - padY * 2 - 8;
    const gap = 2;
    const barW = (innerW - gap * 9) / 10;
    const colors = ['#22c55e', '#22c55e', '#22c55e', '#22c55e', '#22c55e', '#22c55e', '#eab308', '#eab308', '#ef4444', '#ef4444'];
    return (
      <g>
        <rect x={0} y={0} width={w} height={h} rx={3} fill="#0f172a" stroke="#475569" strokeWidth={1.3} />
        {colors.map((c, i) => {
          const bx = padX + i * (barW + gap);
          return <rect key={i} x={bx} y={padY} width={barW} height={innerH} rx={1} fill={c} opacity={0.92} />;
        })}
        <text x={cx} y={h - 4} textAnchor="middle" fontSize={6} fontWeight="700" fill="#94a3b8" fontFamily="var(--font-mono)">
          BAR
        </text>
      </g>
    );
  }

  if (t === 'max7219-matrix') {
    const pad = 8;
    const gridSize = Math.min(w - pad * 2, h - pad * 2 - 8);
    const cell = gridSize / 8;
    const startX = cx - gridSize / 2;
    const startY = cy - gridSize / 2 - 3;
    const rows = [0, 1, 2, 3, 4, 5, 6, 7];
    return (
      <g>
        <rect x={0} y={0} width={w} height={h} rx={3} fill="#0f172a" stroke="#475569" strokeWidth={1.3} />
        {rows.map((r) =>
          rows.map((c) => {
            const px = startX + c * cell + cell / 2;
            const py = startY + r * cell + cell / 2;
            return (
              <g key={`${r}-${c}`}>
                <circle cx={px} cy={py} r={Math.max(1.4, cell * 0.34)} fill="#3f1515" />
                <circle cx={px} cy={py} r={Math.max(0.7, cell * 0.16)} fill="#7f1d1d" />
              </g>
            );
          }),
        )}
        <text x={cx} y={h - 4} textAnchor="middle" fontSize={6} fontWeight="700" fill="#94a3b8" fontFamily="var(--font-mono)">
          MAX7219
        </text>
      </g>
    );
  }

  if (t === 'sim800l') {
    const shieldW = w * 0.58;
    const shieldH = h * 0.38;
    return (
      <g>
        <rect x={0} y={0} width={w} height={h} rx={4} fill="#b91c1c" stroke="#f87171" strokeWidth={1.3} />
        <rect x={cx - shieldW / 2} y={cy - shieldH / 2 - 2} width={shieldW} height={shieldH} rx={2} fill="#94a3b8" stroke="#cbd5e1" strokeWidth={1} />
        <text x={cx} y={cy + 2} textAnchor="middle" fontSize={6.5} fontWeight="700" fill="#1e293b" fontFamily="var(--font-mono)">
          SIM800L
        </text>
        <rect x={w - 18} y={8} width={12} height={10} rx={1.5} fill="#d97706" stroke="#fcd34d" strokeWidth={0.8} />
        <text x={w - 12} y={15} textAnchor="middle" fontSize={4.5} fontWeight="700" fill="#1f2937" fontFamily="var(--font-mono)">
          ANT
        </text>
        <circle cx={10} cy={10} r={2.5} fill="#22c55e" stroke="#86efac" strokeWidth={0.6} />
      </g>
    );
  }

  if (t === 'dip-switch-4') {
    const blockW = w * 0.72;
    const blockH = h * 0.44;
    const slotW = blockW / 6;
    const slotH = blockH * 0.55;
    const slots = [0, 1, 2, 3];
    return (
      <g>
        <rect x={cx - blockW / 2} y={cy - blockH / 2} width={blockW} height={blockH} rx={2} fill="#dc2626" stroke="#f87171" strokeWidth={1.2} />
        {slots.map((i) => {
          const sx = cx - blockW / 2 + slotW * 0.7 + i * slotW * 1.2;
          const sy = cy - slotH / 2;
          return (
            <g key={i}>
              <rect x={sx} y={sy} width={slotW * 0.8} height={slotH} rx={1} fill="#0f172a" />
              <rect x={sx + 1} y={sy + 1} width={slotW * 0.8 - 2} height={slotH * 0.45} rx={0.8} fill="#f8fafc" />
              <text x={sx + slotW * 0.4} y={cy + blockH / 2 + 10} textAnchor="middle" fontSize={6} fontWeight="700" fill="#fecaca" fontFamily="var(--font-mono)">
                {i + 1}
              </text>
            </g>
          );
        })}
      </g>
    );
  }

  if (t === 'ntc-thermistor') {
    const beadR = Math.min(w, h) * 0.22;
    return (
      <g>
        <line x1={cx - 8} y1={cy + beadR * 0.8} x2={cx - 8} y2={h - 2} stroke="#94a3b8" strokeWidth={1.8} strokeLinecap="round" />
        <line x1={cx + 8} y1={cy + beadR * 0.8} x2={cx + 8} y2={h - 2} stroke="#94a3b8" strokeWidth={1.8} strokeLinecap="round" />
        <ellipse cx={cx} cy={cy - 2} rx={beadR} ry={beadR * 1.15} fill="#1e3a8a" stroke="#60a5fa" strokeWidth={1.3} />
        <ellipse cx={cx - beadR * 0.25} cy={cy - beadR * 0.45} rx={beadR * 0.28} ry={beadR * 0.18} fill="#93c5fd" opacity={0.35} />
        <text x={cx} y={cy + 2} textAnchor="middle" fontSize={6} fontWeight="700" fill="#dbeafe" fontFamily="var(--font-mono)">
          NTC
        </text>
      </g>
    );
  }

  if (t === 'acs712-current') {
    const termW = w * 0.22;
    const termH = h * 0.34;
    const chipW = w * 0.26;
    const chipH = h * 0.28;
    return (
      <g>
        <rect x={0} y={0} width={w} height={h} rx={4} fill="#1e3a8a" stroke="#60a5fa" strokeWidth={1.3} />
        <rect x={6} y={cy - termH / 2} width={termW} height={termH} rx={2} fill="#15803d" stroke="#4ade80" strokeWidth={0.9} />
        <text x={6 + termW / 2} y={cy - 2} textAnchor="middle" fontSize={5} fontWeight="700" fill="#dcfce7" fontFamily="var(--font-mono)">
          IP+
        </text>
        <text x={6 + termW / 2} y={cy + 7} textAnchor="middle" fontSize={5} fontWeight="700" fill="#dcfce7" fontFamily="var(--font-mono)">
          IP-
        </text>
        <rect x={cx - chipW / 2} y={cy - chipH / 2} width={chipW} height={chipH} rx={2} fill="#0f172a" stroke="#475569" strokeWidth={0.9} />
        <text x={cx} y={h - 6} textAnchor="middle" fontSize={7} fontWeight="700" fill="#bfdbfe" fontFamily="var(--font-mono)">
          ACS712
        </text>
      </g>
    );
  }

  if (t === 'sound-ky037') {
    const micR = Math.min(w, h) * 0.22;
    const potR = Math.min(w, h) * 0.12;
    return (
      <g>
        <rect x={0} y={0} width={w} height={h} rx={4} fill="#991b1b" stroke="#f87171" strokeWidth={1.3} />
        <circle cx={cx - 8} cy={cy - 2} r={micR} fill="#94a3b8" stroke="#cbd5e1" strokeWidth={1.1} />
        <circle cx={cx - 8} cy={cy - 2} r={micR * 0.45} fill="#0f172a" stroke="#334155" strokeWidth={0.8} />
        <circle cx={cx + w * 0.22} cy={cy} r={potR} fill="#0284c7" stroke="#7dd3fc" strokeWidth={0.9} />
        <line x1={cx + w * 0.22} y1={cy - potR * 0.6} x2={cx + w * 0.22} y2={cy + potR * 0.1} stroke="#e0f2fe" strokeWidth={1.2} strokeLinecap="round" />
        <text x={cx} y={h - 6} textAnchor="middle" fontSize={7} fontWeight="700" fill="#fecaca" fontFamily="var(--font-mono)">
          KY-037
        </text>
      </g>
    );
  }

  if (t === 'rain-sensor') {
    const pad = 8;
    const traceTop = 10;
    const traceBottom = h - 18;
    const traceW = 3;
    const gap = 5;
    const count = Math.max(4, Math.floor((w - pad * 2) / (traceW + gap)));
    const traces = Array.from({ length: count }, (_, i) => i);
    const totalW = count * traceW + (count - 1) * gap;
    const startX = cx - totalW / 2;
    return (
      <g>
        <rect x={0} y={0} width={w} height={h} rx={4} fill="#141b24" stroke="#475569" strokeWidth={1.3} />
        {traces.map((i) => {
          const x = startX + i * (traceW + gap);
          const color = i % 2 === 0 ? '#eab308' : '#94a3b8';
          return <rect key={i} x={x} y={traceTop} width={traceW} height={traceBottom - traceTop} rx={1} fill={color} />;
        })}
        <text x={cx} y={h - 5} textAnchor="middle" fontSize={7} fontWeight="700" fill="#cbd5e1" fontFamily="var(--font-mono)">
          RAIN
        </text>
      </g>
    );
  }

  if (t === 'ttp223-touch') {
    const r1 = Math.min(w, h) * 0.28;
    const r2 = r1 * 0.66;
    const r3 = r1 * 0.33;
    return (
      <g>
        <rect x={0} y={0} width={w} height={h} rx={4} fill="#b91c1c" stroke="#f87171" strokeWidth={1.3} />
        <circle cx={cx} cy={cy - 2} r={r1} fill="none" stroke="#f59e0b" strokeWidth={2} />
        <circle cx={cx} cy={cy - 2} r={r2} fill="none" stroke="#f59e0b" strokeWidth={1.6} />
        <circle cx={cx} cy={cy - 2} r={r3} fill="none" stroke="#f59e0b" strokeWidth={1.3} />
        <circle cx={w - 10} cy={10} r={2.4} fill="#3b82f6" stroke="#93c5fd" strokeWidth={0.6} />
        <text x={cx} y={h - 5} textAnchor="middle" fontSize={6.5} fontWeight="700" fill="#fecaca" fontFamily="var(--font-mono)">
          TTP223
        </text>
      </g>
    );
  }

  if (t === 'pca9685') {
    const capR = Math.min(w, h) * 0.09;
    const chipW = w * 0.22;
    const chipH = h * 0.22;
    const pinRows = [0, 1, 2, 3];
    const pinCols = [0, 1, 2, 3];
    const pinStartX = w - 28;
    const pinStartY = cy - 10;
    return (
      <g>
        <rect x={0} y={0} width={w} height={h} rx={4} fill="#1d4ed8" stroke="#60a5fa" strokeWidth={1.3} />
        <circle cx={14} cy={14} r={capR} fill="#0f172a" stroke="#94a3b8" strokeWidth={1} />
        <circle cx={14} cy={14} r={capR * 0.45} fill="#334155" />
        <rect x={cx - chipW / 2 - 8} y={cy - chipH / 2} width={chipW} height={chipH} rx={2} fill="#0f172a" stroke="#475569" strokeWidth={0.9} />
        {pinRows.map((r) =>
          pinCols.map((c2) => (
            <circle key={`${r}-${c2}`} cx={pinStartX + c2 * 5} cy={pinStartY + r * 5} r={1.3} fill="#f59e0b" stroke="#fde68a" strokeWidth={0.4} />
          )),
        )}
        <text x={cx - 6} y={h - 6} textAnchor="middle" fontSize={7} fontWeight="700" fill="#dbeafe" fontFamily="var(--font-mono)">
          PCA9685
        </text>
      </g>
    );
  }

  if (t === 'usb-5v-rail') {
    const shroudW = w * 0.62;
    const shroudH = h * 0.34;
    return (
      <g>
        <rect x={0} y={0} width={w} height={h} rx={4} fill="#14532d" stroke="#4ade80" strokeWidth={1.3} />
        <rect x={cx - shroudW / 2} y={2} width={shroudW} height={shroudH} rx={2} fill="#cbd5e1" stroke="#64748b" strokeWidth={1.1} />
        <rect x={cx - shroudW * 0.28} y={6} width={shroudW * 0.22} height={shroudH * 0.32} rx={1} fill="#0f172a" />
        <rect x={cx + shroudW * 0.06} y={6} width={shroudW * 0.22} height={shroudH * 0.32} rx={1} fill="#0f172a" />
        <circle cx={w - 12} cy={h - 14} r={3} fill="#ef4444" stroke="#fca5a5" strokeWidth={0.8} />
        <text x={cx} y={h - 8} textAnchor="middle" fontSize={7} fontWeight="700" fill="#dcfce7" fontFamily="var(--font-mono)">
          USB 5V
        </text>
      </g>
    );
  }

  return null;
}
