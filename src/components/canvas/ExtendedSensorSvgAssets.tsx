import React from 'react';
import type { ComponentDefinition } from '../../types/catalog';
import type { ComponentRuntimeVisual, PlacedComponent } from '../../types/simulator';

/**
 * Hardware-authentic inline vector SVG illustrations for Wave 7 sensors,
 * RF transceivers, RTC, and bridge modules (0..w x 0..h, zero external images).
 */
export function renderExtendedHardwareSvg(
  part: PlacedComponent,
  _def: ComponentDefinition,
  w: number,
  h: number,
  visual?: ComponentRuntimeVisual,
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
          PIR HC-SR501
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
          KY-023 JOYSTICK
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
          GL5528 LDR
        </text>
      </g>
    );
  }

  if (t === 'mq2-gas' || t === 'mq135-air') {
    const domeR = Math.min(w, h) * 0.30;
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
        <text x={cx} y={h - 6} textAnchor="middle" fontSize={6.5} fontWeight="700" fill="#dbeafe" fontFamily="var(--font-mono)">
          {t.includes('135') ? 'HANWEI MQ-135' : 'HANWEI MQ-2'}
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
        <text x={6} y={h - 6} textAnchor="start" fontSize={5.5} fontWeight="700" fill="#bfdbfe" fontFamily="var(--font-mono)">
          MAXIM DS3231SN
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
        <text x={cx} y={cy + 4} textAnchor="middle" fontSize={6.5} fontWeight="700" fill="#e2e8f0" fontFamily="var(--font-mono)">
          DS18B20 1-WIRE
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
        <text x={cx} y={h - 5} textAnchor="middle" fontSize={6} fontWeight="700" fill="#cbd5e1" fontFamily="var(--font-mono)">
          VS1838B 38kHz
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
        <text x={cx} y={h - 6} textAnchor="middle" fontSize={6} fontWeight="700" fill="#f8fafc" fontFamily="var(--font-mono)">
          {t === 'hc05-bluetooth' ? 'HC-05 ZS-040' : 'nRF24L01+ PA'}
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
        <text x={cx} y={cy + 2} textAnchor="middle" fontSize={6.5} fontWeight="700" fill="#e2e8f0" fontFamily="var(--font-mono)">
          AVIA HX711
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
        <text x={cx} y={10} textAnchor="middle" fontSize={5.5} fontWeight="700" fill="#e2e8f0" fontFamily="var(--font-mono)">
          ST L298N H-BRIDGE
        </text>
      </g>
    );
  }

  if (t === 'led-rgb') {
    const domeR = Math.min(w, h) * 0.28;
    const dieR = domeR * 0.28;
    const leadY = cy + domeR * 0.7;
    const leads = [-12, -4, 4, 12];
    const rB = visual?.leds?.[0]?.brightness ?? 0;
    const gB = visual?.leds?.[1]?.brightness ?? 0;
    const bB = visual?.leds?.[2]?.brightness ?? 0;
    const anyLit = rB > 0.05 || gB > 0.05 || bB > 0.05;
    const domeFill = anyLit
      ? `rgb(${Math.min(255, Math.round(60 + rB * 195))}, ${Math.min(255, Math.round(60 + gB * 195))}, ${Math.min(255, Math.round(60 + bB * 195))})`
      : '#e2e8f0';
    return (
      <g>
        <circle cx={cx} cy={cy - 4} r={domeR} fill={domeFill} stroke="#94a3b8" strokeWidth={1.4} opacity={anyLit ? 0.96 : 0.9} />
        <circle cx={cx - dieR * 1.3} cy={cy - 4} r={dieR} fill="#ef4444" opacity={0.25 + 0.75 * rB} />
        <circle cx={cx} cy={cy - 4 - dieR * 0.9} r={dieR} fill="#22c55e" opacity={0.25 + 0.75 * gB} />
        <circle cx={cx + dieR * 1.3} cy={cy - 4} r={dieR} fill="#3b82f6" opacity={0.25 + 0.75 * bB} />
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
    const hasLive = Boolean(visual?.leds && visual.leds.length > 0);
    return (
      <g>
        <rect x={0} y={0} width={w} height={h} rx={3} fill="#0f172a" stroke="#475569" strokeWidth={1.3} />
        {colors.map((c, i) => {
          const bx = padX + i * (barW + gap);
          const br = hasLive ? (visual?.leds?.[i]?.brightness ?? 0) : 0.92;
          return (
            <rect
              key={i}
              x={bx}
              y={padY}
              width={barW}
              height={innerH}
              rx={1}
              fill={br > 0.05 ? c : '#1e293b'}
              opacity={br > 0.05 ? 0.35 + 0.65 * br : 0.9}
            />
          );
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
        <text x={cx} y={cy + 2} textAnchor="middle" fontSize={6} fontWeight="700" fill="#1e293b" fontFamily="var(--font-mono)">
          SIM800L GSM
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
        <text x={cx} y={10} textAnchor="middle" fontSize={6} fontWeight="700" fill="#93c5fd" fontFamily="var(--font-mono)">
          NTC 10K 3950
        </text>
        <text x={cx} y={cy + 2} textAnchor="middle" fontSize={5.5} fontWeight="700" fill="#dbeafe" fontFamily="var(--font-mono)">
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
        <text x={cx} y={h - 6} textAnchor="middle" fontSize={6} fontWeight="700" fill="#bfdbfe" fontFamily="var(--font-mono)">
          ACS712ELC-20A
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
          KY-037 MIC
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
        <text x={cx} y={h - 5} textAnchor="middle" fontSize={6} fontWeight="700" fill="#fecaca" fontFamily="var(--font-mono)">
          TTP223B TOUCH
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
        <text x={cx - 6} y={h - 6} textAnchor="middle" fontSize={6} fontWeight="700" fill="#dbeafe" fontFamily="var(--font-mono)">
          NXP PCA9685PW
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

  if (t === 'vl53l0x') {
    const distanceMm = Number(part.attrs?.distanceMm ?? 200);
    return (
      <g>
        <rect x={0} y={0} width={w} height={h} rx={4} fill="#581c87" stroke="#a855f7" strokeWidth={1.3} />
        <circle cx={6} cy={6} r={2} fill="#d8b4fe" />
        <circle cx={w - 6} cy={6} r={2} fill="#d8b4fe" />
        <circle cx={6} cy={h - 6} r={2} fill="#d8b4fe" />
        <circle cx={w - 6} cy={h - 6} r={2} fill="#d8b4fe" />
        <rect x={cx - 28} y={cy - 16} width={56} height={28} rx={3} fill="#0f172a" stroke="#334155" strokeWidth={1} />
        <circle cx={cx - 10} cy={cy - 2} r={7.5} fill="#1e293b" stroke="#475569" strokeWidth={1} />
        <circle cx={cx - 10} cy={cy - 2} r={4.2} fill="#0b1220" />
        <circle cx={cx - 10} cy={cy - 2} r={1.4} fill="#ef4444" opacity={0.85} />
        <circle cx={cx + 10} cy={cy - 2} r={7.5} fill="#1e293b" stroke="#475569" strokeWidth={1} />
        <circle cx={cx + 10} cy={cy - 2} r={4.2} fill="#111827" />
        <rect x={14} y={cy - 8} width={6} height={4} rx={0.8} fill="#d4d4d8" />
        <rect x={14} y={cy + 2} width={6} height={4} rx={0.8} fill="#d4d4d8" />
        <rect x={w - 20} y={cy - 8} width={6} height={4} rx={0.8} fill="#d4d4d8" />
        <rect x={w - 20} y={cy + 2} width={6} height={4} rx={0.8} fill="#d4d4d8" />
        <text x={cx} y={14} textAnchor="middle" fontSize={6.5} fontWeight="700" fill="#e9d5ff" fontFamily="var(--font-mono)">ST VL53L0X</text>
        <text x={cx} y={h - 6} textAnchor="middle" fontSize={6.5} fontWeight="700" fill="#f5d0fe" fontFamily="var(--font-mono)">{distanceMm}mm</text>
      </g>
    );
  }

  if (t === 'bh1750') {
    const lux = Math.round(Number(part.attrs?.lux ?? 500));
    return (
      <g>
        <rect x={0} y={0} width={w} height={h} rx={4} fill="#1e3a8a" stroke="#60a5fa" strokeWidth={1.3} />
        <circle cx={6} cy={6} r={2} fill="#fbbf24" />
        <circle cx={w - 6} cy={6} r={2} fill="#fbbf24" />
        <rect x={cx - 16} y={cy - 16} width={32} height={28} rx={4} fill="#fef3c7" stroke="#d97706" strokeWidth={1.2} />
        <rect x={cx - 11} y={cy - 10} width={22} height={16} rx={2} fill="#fde68a" stroke="#b45309" strokeWidth={0.8} />
        <rect x={cx - 8} y={cy - 7} width={4} height={4} fill="#f59e0b" />
        <rect x={cx + 4} y={cy - 7} width={4} height={4} fill="#f59e0b" />
        <rect x={cx - 2} y={cy + 1} width={4} height={4} fill="#f59e0b" />
        <rect x={14} y={cy - 10} width={5} height={3} rx={0.6} fill="#0f172a" />
        <rect x={14} y={cy - 2} width={5} height={3} rx={0.6} fill="#d4d4d8" />
        <rect x={w - 19} y={cy - 10} width={5} height={3} rx={0.6} fill="#d4d4d8" />
        <rect x={w - 19} y={cy - 2} width={5} height={3} rx={0.6} fill="#0f172a" />
        <text x={cx} y={12} textAnchor="middle" fontSize={5.5} fontWeight="700" fill="#dbeafe" fontFamily="var(--font-mono)">ROHM BH1750FVI</text>
        <text x={cx} y={h - 6} textAnchor="middle" fontSize={6.5} fontWeight="700" fill="#bfdbfe" fontFamily="var(--font-mono)">{lux}lx</text>
      </g>
    );
  }

  if (t === 'tcs34725') {
    const color = String(part.attrs?.color ?? '#ff0000');
    return (
      <g>
        <rect x={0} y={0} width={w} height={h} rx={4} fill="#0f766e" stroke="#2dd4bf" strokeWidth={1.3} />
        <circle cx={7} cy={7} r={2.8} fill="none" stroke="#99f6e4" strokeWidth={1} />
        <circle cx={w - 7} cy={7} r={2.8} fill="none" stroke="#99f6e4" strokeWidth={1} />
        <circle cx={7} cy={h - 7} r={2.8} fill="none" stroke="#99f6e4" strokeWidth={1} />
        <circle cx={w - 7} cy={h - 7} r={2.8} fill="none" stroke="#99f6e4" strokeWidth={1} />
        <rect x={cx - 26} y={cy - 18} width={36} height={28} rx={3} fill="#134e4a" stroke="#5eead4" strokeWidth={0.9} />
        {[0, 1, 2].map((col) =>
          [0, 1].map((row) => (
            <rect key={`${col}-${row}`} x={cx - 20 + col * 10} y={cy - 12 + row * 10} width={8} height={8} rx={1.2} fill={color} opacity={0.85} stroke="#0f172a" strokeWidth={0.5} />
          )),
        )}
        <circle cx={cx + 24} cy={cy - 4} r={6} fill="#fff7ed" stroke="#fde68a" strokeWidth={1} />
        <circle cx={cx + 24} cy={cy - 4} r={3} fill="#ffffff" opacity={0.9} />
        <rect x={18} y={cy + 14} width={8} height={4} rx={0.8} fill="#d4d4d8" />
        <rect x={30} y={cy + 14} width={8} height={4} rx={0.8} fill="#0f172a" />
        <text x={cx} y={14} textAnchor="middle" fontSize={6} fontWeight="700" fill="#ccfbf1" fontFamily="var(--font-mono)">AMS TCS34725</text>
      </g>
    );
  }

  if (t === 'apds9960') {
    const gesture = String(part.attrs?.gesture ?? 'NONE');
    return (
      <g>
        <rect x={0} y={0} width={w} height={h} rx={4} fill="#4c1d95" stroke="#a78bfa" strokeWidth={1.3} />
        <circle cx={7} cy={7} r={2.8} fill="none" stroke="#ddd6fe" strokeWidth={1} />
        <circle cx={w - 7} cy={7} r={2.8} fill="none" stroke="#ddd6fe" strokeWidth={1} />
        <circle cx={7} cy={h - 7} r={2.8} fill="none" stroke="#ddd6fe" strokeWidth={1} />
        <circle cx={w - 7} cy={h - 7} r={2.8} fill="none" stroke="#ddd6fe" strokeWidth={1} />
        <rect x={cx - 22} y={cy - 18} width={44} height={28} rx={3} fill="#0f172a" stroke="#64748b" strokeWidth={1} />
        <circle cx={cx - 8} cy={cy - 4} r={5.5} fill="#1e293b" stroke="#475569" strokeWidth={0.8} />
        <circle cx={cx - 8} cy={cy - 4} r={2.8} fill="#312e81" />
        <circle cx={cx + 8} cy={cy - 4} r={5.5} fill="#1e293b" stroke="#475569" strokeWidth={0.8} />
        <circle cx={cx + 8} cy={cy - 4} r={2.8} fill="#0f172a" />
        <text x={cx} y={14} textAnchor="middle" fontSize={5.5} fontWeight="700" fill="#ede9fe" fontFamily="var(--font-mono)">AVAGO APDS-9960</text>
        <text x={cx} y={h - 6} textAnchor="middle" fontSize={6} fontWeight="700" fill="#ddd6fe" fontFamily="var(--font-mono)">{gesture}</text>
      </g>
    );
  }

  if (t === 'hmc5883l') {
    const heading = Number(part.attrs?.heading ?? 0);
    return (
      <g>
        <rect x={0} y={0} width={w} height={h} rx={4} fill="#064e3b" stroke="#34d399" strokeWidth={1.3} />
        <circle cx={6} cy={6} r={2} fill="#fbbf24" />
        <circle cx={w - 6} cy={6} r={2} fill="#fbbf24" />
        <rect x={14} y={cy - 10} width={14} height={14} rx={2} fill="#0f172a" stroke="#475569" strokeWidth={0.9} />
        <circle cx={21} cy={cy - 3} r={1.2} fill="#94a3b8" />
        <g transform={`rotate(${heading} ${cx + 14} ${cy - 2})`}>
          <circle cx={cx + 14} cy={cy - 2} r={14} fill="#052e2b" stroke="#6ee7b7" strokeWidth={1} />
          <line x1={cx + 14} y1={cy - 14} x2={cx + 14} y2={cy + 10} stroke="#34d399" strokeWidth={0.8} />
          <line x1={cx + 2} y1={cy - 2} x2={cx + 26} y2={cy - 2} stroke="#34d399" strokeWidth={0.8} />
          <polygon points={`${cx + 14},${cy - 12} ${cx + 11},${cy - 1} ${cx + 17},${cy - 1}`} fill="#ef4444" />
          <polygon points={`${cx + 14},${cy + 8} ${cx + 11},${cy - 1} ${cx + 17},${cy - 1}`} fill="#e2e8f0" />
        </g>
        <text x={cx} y={h - 6} textAnchor="middle" fontSize={5.5} fontWeight="700" fill="#d1fae5" fontFamily="var(--font-mono)">HMC5883L GY-273</text>
      </g>
    );
  }

  if (t === 'max30102') {
    const bpm = Math.round(Number(part.attrs?.bpm ?? 75));
    return (
      <g>
        <rect x={0} y={0} width={w} height={h} rx={4} fill="#7f1d1d" stroke="#f87171" strokeWidth={1.3} />
        <circle cx={6} cy={6} r={2} fill="#fbbf24" />
        <circle cx={w - 6} cy={6} r={2} fill="#fbbf24" />
        <rect x={cx - 22} y={cy - 18} width={44} height={30} rx={4} fill="#111827" stroke="#94a3b8" strokeWidth={1} />
        <rect x={cx - 16} y={cy - 12} width={14} height={18} rx={2} fill="#1f2937" stroke="#ef4444" strokeWidth={0.8} />
        <circle cx={cx - 9} cy={cy - 3} r={4.2} fill="#ef4444" opacity={0.9} />
        <rect x={cx + 2} y={cy - 12} width={14} height={18} rx={2} fill="#1f2937" stroke="#fb7185" strokeWidth={0.8} />
        <circle cx={cx + 9} cy={cy - 3} r={4.2} fill="#7f1d1d" stroke="#fb7185" strokeWidth={0.8} />
        <circle cx={cx + 9} cy={cy - 3} r={2} fill="#fb7185" opacity={0.55} />
        <text x={cx} y={14} textAnchor="middle" fontSize={5.5} fontWeight="700" fill="#fecaca" fontFamily="var(--font-mono)">MAXIM MAX30102</text>
        <text x={cx} y={h - 6} textAnchor="middle" fontSize={6.5} fontWeight="700" fill="#fca5a5" fontFamily="var(--font-mono)">{bpm} BPM</text>
      </g>
    );
  }

  if (t === 'hall-a3144') {
    const magnetic = Boolean(part.attrs?.magnetic);
    return (
      <g>
        <rect x={0} y={0} width={w} height={h} rx={4} fill="#1e40af" stroke="#60a5fa" strokeWidth={1.3} />
        <polygon points={`${cx - 14},${cy - 14} ${cx + 14},${cy - 14} ${cx + 10},${cy + 8} ${cx - 10},${cy + 8}`} fill="#0f172a" stroke="#475569" strokeWidth={1} />
        <rect x={cx - 14} y={cy - 14} width={28} height={5} rx={1} fill="#334155" />
        <line x1={cx - 8} y1={cy + 8} x2={cx - 10} y2={h - 10} stroke="#cbd5e1" strokeWidth={2} strokeLinecap="round" />
        <line x1={cx} y1={cy + 8} x2={cx} y2={h - 8} stroke="#cbd5e1" strokeWidth={2} strokeLinecap="round" />
        <line x1={cx + 8} y1={cy + 8} x2={cx + 10} y2={h - 10} stroke="#cbd5e1" strokeWidth={2} strokeLinecap="round" />
        <circle cx={w - 16} cy={cy - 2} r={5} fill="#0284c7" stroke="#7dd3fc" strokeWidth={0.8} />
        <line x1={w - 16} y1={cy - 5} x2={w - 16} y2={cy + 1} stroke="#e0f2fe" strokeWidth={1.2} strokeLinecap="round" />
        <circle cx={16} cy={cy + 2} r={3.2} fill={magnetic ? '#22c55e' : '#334155'} stroke={magnetic ? '#86efac' : '#64748b'} strokeWidth={0.8} />
        <text x={cx} y={14} textAnchor="middle" fontSize={5.5} fontWeight="700" fill="#dbeafe" fontFamily="var(--font-mono)">ALLEGRO A3144E</text>
      </g>
    );
  }

  if (t === 'sw420-vibration') {
    const vibration = Boolean(part.attrs?.vibration);
    return (
      <g>
        <rect x={0} y={0} width={w} height={h} rx={4} fill="#1d4ed8" stroke="#60a5fa" strokeWidth={1.3} />
        <rect x={10} y={cy - 18} width={14} height={34} rx={7} fill="#d97706" stroke="#fbbf24" strokeWidth={1} />
        <path d={`M13,${cy - 12} h8 l-8,6 h8 l-8,6 h8 l-8,6 h8`} fill="none" stroke="#fef3c7" strokeWidth={1.2} strokeLinecap="round" strokeLinejoin="round" />
        <circle cx={cx + 2} cy={cy - 6} r={6} fill="#0284c7" stroke="#7dd3fc" strokeWidth={0.9} />
        <line x1={cx + 2} y1={cy - 10} x2={cx + 2} y2={cy - 3} stroke="#e0f2fe" strokeWidth={1.2} strokeLinecap="round" />
        <rect x={cx + 14} y={cy - 10} width={20} height={14} rx={2} fill="#0f172a" stroke="#475569" strokeWidth={0.8} />
        <text x={cx + 24} y={cy} textAnchor="middle" fontSize={4.5} fontWeight="700" fill="#cbd5e1" fontFamily="var(--font-mono)">LM393</text>
        <circle cx={w - 12} cy={14} r={3} fill={vibration ? '#ef4444' : '#334155'} stroke={vibration ? '#fca5a5' : '#64748b'} strokeWidth={0.7} />
        <text x={cx} y={h - 6} textAnchor="middle" fontSize={6.5} fontWeight="700" fill="#dbeafe" fontFamily="var(--font-mono)">SW-420 LM393</text>
      </g>
    );
  }

  if (t === 'at24c256-eeprom') {
    return (
      <g>
        <rect x={0} y={0} width={w} height={h} rx={4} fill="#1e293b" stroke="#64748b" strokeWidth={1.3} />
        <rect x={cx - 20} y={cy - 18} width={40} height={28} rx={2} fill="#0f172a" stroke="#475569" strokeWidth={1} />
        <circle cx={cx - 14} cy={cy - 12} r={1.8} fill="#94a3b8" />
        {[0, 1, 2, 3].map((i) => (
          <React.Fragment key={i}>
            <rect x={cx - 24} y={cy - 14 + i * 7} width={4} height={2.2} fill="#cbd5e1" />
            <rect x={cx + 20} y={cy - 14 + i * 7} width={4} height={2.2} fill="#cbd5e1" />
          </React.Fragment>
        ))}
        <text x={cx} y={cy - 1} textAnchor="middle" fontSize={6.5} fontWeight="700" fill="#e2e8f0" fontFamily="var(--font-mono)">24C256</text>
        {['A0', 'A1', 'A2'].map((label, i) => {
          const px = cx - 20 + i * 20;
          return (
            <g key={label}>
              <rect x={px - 5} y={h - 18} width={10} height={6} rx={1} fill="#334155" stroke="#94a3b8" strokeWidth={0.6} />
              <text x={px} y={h - 7} textAnchor="middle" fontSize={4.5} fontWeight="700" fill="#cbd5e1" fontFamily="var(--font-mono)">{label}</text>
            </g>
          );
        })}
        <rect x={14} y={14} width={4} height={8} rx={0.8} fill="#d4d4d8" />
        <rect x={20} y={14} width={4} height={8} rx={0.8} fill="#d4d4d8" />
        <text x={cx} y={12} textAnchor="middle" fontSize={5.5} fontWeight="700" fill="#cbd5e1" fontFamily="var(--font-mono)">ATMEL AT24C256</text>
      </g>
    );
  }

  if (t === 'ads1115') {
    return (
      <g>
        <rect x={0} y={0} width={w} height={h} rx={4} fill="#1d4ed8" stroke="#60a5fa" strokeWidth={1.3} />
        {[{ x: 8, y: 8 }, { x: w - 8, y: 8 }, { x: 8, y: h - 8 }, { x: w - 8, y: h - 8 }].map((p, i) => (
          <circle key={i} cx={p.x} cy={p.y} r={3.2} fill="#b45309" stroke="#fcd34d" strokeWidth={0.9} />
        ))}
        <rect x={cx - 24} y={cy - 14} width={48} height={24} rx={2} fill="#0f172a" stroke="#475569" strokeWidth={1} />
        {[0, 1, 2, 3, 4].map((i) => (
          <React.Fragment key={i}>
            <rect x={cx - 28} y={cy - 10 + i * 5} width={4} height={1.8} fill="#cbd5e1" />
            <rect x={cx + 24} y={cy - 10 + i * 5} width={4} height={1.8} fill="#cbd5e1" />
          </React.Fragment>
        ))}
        <text x={cx} y={cy + 2} textAnchor="middle" fontSize={6} fontWeight="700" fill="#e2e8f0" fontFamily="var(--font-mono)">ADS1115</text>
        <rect x={24} y={cy - 4} width={6} height={3} rx={0.6} fill="#d4d4d8" />
        <rect x={24} y={cy + 2} width={6} height={3} rx={0.6} fill="#d4d4d8" />
        <rect x={w - 34} y={cy - 2} width={10} height={4} rx={1} fill="#475569" stroke="#94a3b8" strokeWidth={0.6} />
        <text x={cx} y={14} textAnchor="middle" fontSize={6} fontWeight="700" fill="#dbeafe" fontFamily="var(--font-mono)">TI ADS1115 16B</text>
      </g>
    );
  }

  if (t === 'mcp4725') {
    return (
      <g>
        <rect x={0} y={0} width={w} height={h} rx={4} fill="#991b1b" stroke="#f87171" strokeWidth={1.3} />
        <circle cx={7} cy={7} r={2.2} fill="#fbbf24" />
        <circle cx={w - 7} cy={7} r={2.2} fill="#fbbf24" />
        <rect x={cx - 14} y={cy - 12} width={28} height={20} rx={2} fill="#0f172a" stroke="#475569" strokeWidth={1} />
        {[0, 1, 2].map((i) => (
          <React.Fragment key={i}>
            <rect x={cx - 18} y={cy - 8 + i * 7} width={4} height={2} fill="#cbd5e1" />
            <rect x={cx + 14} y={cy - 8 + i * 7} width={4} height={2} fill="#cbd5e1" />
          </React.Fragment>
        ))}
        <text x={cx} y={cy + 2} textAnchor="middle" fontSize={5.5} fontWeight="700" fill="#fecaca" fontFamily="var(--font-mono)">4725</text>
        <rect x={16} y={cy - 4} width={5} height={3} rx={0.6} fill="#d4d4d8" />
        <rect x={w - 21} y={cy - 4} width={5} height={3} rx={0.6} fill="#d4d4d8" />
        <rect x={w - 21} y={cy + 3} width={5} height={3} rx={0.6} fill="#0f172a" />
        <text x={cx} y={h - 7} textAnchor="middle" fontSize={5.5} fontWeight="700" fill="#fecaca" fontFamily="var(--font-mono)">MCP4725A0T DAC</text>
      </g>
    );
  }

  if (t === 'level-shifter-4ch') {
    return (
      <g>
        <rect x={0} y={0} width={w} height={h} rx={4} fill="#991b1b" stroke="#f87171" strokeWidth={1.3} />
        {[0, 1, 2, 3].map((i) => {
          const bx = 16 + i * 18;
          return (
            <g key={i}>
              <rect x={bx - 4} y={cy - 16} width={8} height={4} rx={0.8} fill="#d4d4d8" />
              <rect x={bx - 4} y={cy + 12} width={8} height={4} rx={0.8} fill="#d4d4d8" />
              <rect x={bx - 6} y={cy - 7} width={12} height={14} rx={1.5} fill="#0f172a" stroke="#475569" strokeWidth={0.7} />
              <rect x={bx - 8} y={cy - 4} width={2} height={2} fill="#cbd5e1" />
              <rect x={bx - 8} y={cy + 2} width={2} height={2} fill="#cbd5e1" />
              <rect x={bx + 6} y={cy - 1} width={2} height={2} fill="#cbd5e1" />
            </g>
          );
        })}
        <text x={cx} y={12} textAnchor="middle" fontSize={6.5} fontWeight="700" fill="#fecaca" fontFamily="var(--font-mono)">HV &lt;-&gt; LV</text>
        <text x={cx} y={h - 6} textAnchor="middle" fontSize={6.5} fontWeight="700" fill="#fecaca" fontFamily="var(--font-mono)">4CH</text>
      </g>
    );
  }

  return null;
}
