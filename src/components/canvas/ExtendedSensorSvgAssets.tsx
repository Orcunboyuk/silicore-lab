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
        {/* 3 TO-92 metal leads aligned exactly to top pins VCC(20,0), DATA(50,0), GND(80,0) */}
        <line x1={20} y1={0} x2={26} y2={24} stroke="#cbd5e1" strokeWidth={2.2} />
        <line x1={50} y1={0} x2={50} y2={24} stroke="#cbd5e1" strokeWidth={2.2} />
        <line x1={80} y1={0} x2={74} y2={24} stroke="#cbd5e1" strokeWidth={2.2} />
        <rect x={16} y={22} width={w - 32} height={h - 28} rx={7} fill="#0f172a" stroke="#475569" strokeWidth={1.3} />
        <rect x={20} y={25} width={w - 40} height={8} rx={2} fill="#334155" />
        <text x={cx} y={50} textAnchor="middle" fontSize={6.8} fontWeight="700" fill="#e2e8f0" fontFamily="var(--font-mono)" pointerEvents="none">
          DS18B20
        </text>
        <text x={cx} y={62} textAnchor="middle" fontSize={5.5} fill="#94a3b8" fontFamily="var(--font-mono)" pointerEvents="none">
          1-WIRE TO-92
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

  if (t === 'reg-lm7805') {
    return (
      <g>
        {/* TO-220 Aluminum Heatsink Tab */}
        <rect x={14} y={4} width={w - 28} height={22} rx={2} fill="#94a3b8" stroke="#cbd5e1" strokeWidth={1} />
        <circle cx={cx} cy={14} r={5.5} fill="#0b1019" stroke="#64748b" strokeWidth={1} />
        {/* Black Epoxy Body */}
        <rect x={12} y={24} width={w - 24} height={36} rx={2.5} fill="#111827" stroke="#475569" strokeWidth={1.2} />
        <text x={cx} y={39} textAnchor="middle" fontSize={7.5} fontWeight="700" fill="#e2e8f0" fontFamily="var(--font-mono)">LM7805T</text>
        <text x={cx} y={51} textAnchor="middle" fontSize={6} fontWeight="600" fill="#94a3b8" fontFamily="var(--font-mono)">+5V 1.5A</text>
        {/* Leads */}
        <line x1={20} y1={60} x2={20} y2={h} stroke="#cbd5e1" strokeWidth={2.5} />
        <line x1={40} y1={60} x2={40} y2={h} stroke="#cbd5e1" strokeWidth={2.5} />
        <line x1={60} y1={60} x2={60} y2={h} stroke="#cbd5e1" strokeWidth={2.5} />
      </g>
    );
  }

  if (t === 'reg-ams1117-33') {
    return (
      <g>
        <rect x={0} y={0} width={w} height={h} rx={4} fill="#1e3a8a" stroke="#60a5fa" strokeWidth={1.2} />
        {/* SOT-223 Package */}
        <rect x={cx - 14} y={10} width={28} height={8} rx={1} fill="#cbd5e1" />
        <rect x={cx - 20} y={18} width={40} height={24} rx={2} fill="#0f172a" stroke="#475569" strokeWidth={1} />
        <text x={cx} y={30} textAnchor="middle" fontSize={6} fontWeight="700" fill="#e2e8f0" fontFamily="var(--font-mono)">AMS1117</text>
        <text x={cx} y={39} textAnchor="middle" fontSize={5.5} fontWeight="700" fill="#38bdf8" fontFamily="var(--font-mono)">3.3V LDO</text>
        {/* SMD Tabs & Filter Caps */}
        <rect x={16} y={42} width={6} height={10} fill="#cbd5e1" />
        <rect x={37} y={42} width={6} height={10} fill="#cbd5e1" />
        <rect x={58} y={42} width={6} height={10} fill="#cbd5e1" />
        <rect x={6} y={24} width={6} height={12} rx={1} fill="#d97706" />
        <rect x={w - 12} y={24} width={6} height={12} rx={1} fill="#d97706" />
      </g>
    );
  }

  if (t === 'buck-lm2596') {
    const vout = Number(part.attrs?.vout ?? 5.0);
    return (
      <g>
        <rect x={0} y={0} width={w} height={h} rx={4} fill="#1d4ed8" stroke="#60a5fa" strokeWidth={1.4} />
        {/* Electrolytic Caps */}
        <circle cx={24} cy={cy} r={14} fill="#0f172a" stroke="#94a3b8" strokeWidth={1.5} />
        <path d={`M17,${cy} L31,${cy} M24,${cy - 7} L24,${cy + 7}`} stroke="#64748b" strokeWidth={0.8} />
        <circle cx={w - 24} cy={cy} r={14} fill="#0f172a" stroke="#94a3b8" strokeWidth={1.5} />
        <path d={`M${w - 31},${cy} L${w - 17},${cy} M${w - 24},${cy - 7} L${w - 24},${cy + 7}`} stroke="#64748b" strokeWidth={0.8} />
        {/* 33uH Inductor */}
        <rect x={cx - 15} y={14} width={30} height={24} rx={4} fill="#1e293b" stroke="#64748b" strokeWidth={1.2} />
        <text x={cx} y={29} textAnchor="middle" fontSize={6.5} fontWeight="700" fill="#e2e8f0" fontFamily="var(--font-mono)">330</text>
        {/* Brass Trimpot */}
        <rect x={cx - 24} y={46} width={22} height={16} rx={1.5} fill="#0284c7" stroke="#7dd3fc" strokeWidth={0.9} />
        <circle cx={cx - 20} cy={54} r={3.2} fill="#fbbf24" stroke="#92400e" strokeWidth={0.7} />
        {/* LM2596S IC */}
        <rect x={cx + 2} y={44} width={24} height={18} rx={2} fill="#0f172a" stroke="#475569" strokeWidth={0.9} />
        <text x={cx} y={10} textAnchor="middle" fontSize={6.2} fontWeight="700" fill="#dbeafe" fontFamily="var(--font-mono)">LM2596S {vout.toFixed(1)}V</text>
        <text x={cx} y={h - 4} textAnchor="middle" fontSize={5.5} fontWeight="600" fill="#93c5fd" fontFamily="var(--font-mono)">DC-DC BUCK 3A</text>
      </g>
    );
  }

  if (t === 'diode-1n5819' || t === 'diode-zener-5v1') {
    const isZener = t === 'diode-zener-5v1';
    const vz = Number(part.attrs?.vz ?? 5.1);
    return (
      <g>
        <line x1={0} y1={cy} x2={18} y2={cy} stroke="#cbd5e1" strokeWidth={2.6} />
        <line x1={w - 18} y1={cy} x2={w} y2={cy} stroke="#cbd5e1" strokeWidth={2.6} />
        <rect
          x={18}
          y={cy - 10}
          width={w - 36}
          height={20}
          rx={3}
          fill={isZener ? '#c2410c' : '#111827'}
          stroke={isZener ? '#fdba74' : '#475569'}
          strokeWidth={1.2}
        />
        {/* Cathode Band */}
        <rect x={w - 28} y={cy - 10} width={7} height={20} fill={isZener ? '#0f172a' : '#cbd5e1'} />
        <text x={cx - 4} y={cy + 3} textAnchor="middle" fontSize={6.2} fontWeight="700" fill="#f8fafc" fontFamily="var(--font-mono)">
          {isZener ? `${vz.toFixed(1)}V` : '1N5819'}
        </text>
        <text x={cx} y={h - 2} textAnchor="middle" fontSize={5} fontWeight="600" fill="#94a3b8" fontFamily="var(--font-mono)">
          {isZener ? '1N4733A ZENER' : 'SCHOTTKY'}
        </text>
      </g>
    );
  }

  if (t === 'fuse-500ma') {
    const blown = Boolean(visual?.smoke || visual?.textOverlay === 'BLOWN');
    const rating = Number(part.attrs?.ratingMa ?? 500);
    return (
      <g>
        <line x1={0} y1={cy} x2={10} y2={cy} stroke="#cbd5e1" strokeWidth={2.5} />
        <line x1={w - 10} y1={cy} x2={w} y2={cy} stroke="#cbd5e1" strokeWidth={2.5} />
        {/* Metal End Caps */}
        <rect x={10} y={cy - 10} width={12} height={20} rx={2} fill="#94a3b8" stroke="#e2e8f0" strokeWidth={1} />
        <rect x={w - 22} y={cy - 10} width={12} height={20} rx={2} fill="#94a3b8" stroke="#e2e8f0" strokeWidth={1} />
        {/* Glass Tube */}
        <rect x={22} y={cy - 9} width={w - 44} height={18} fill={blown ? '#1f1215' : '#0f172a'} fillOpacity={0.78} stroke="#64748b" strokeWidth={1} />
        {/* Filament */}
        {blown ? (
          <g>
            <line x1={22} y1={cy} x2={cx - 6} y2={cy - 3} stroke="#ef4444" strokeWidth={1.3} />
            <line x1={cx + 6} y1={cy + 3} x2={w - 22} y2={cy} stroke="#ef4444" strokeWidth={1.3} />
            <circle cx={cx} cy={cy} r={4} fill="#ef4444" fillOpacity={0.35} />
          </g>
        ) : (
          <line x1={22} y1={cy} x2={w - 22} y2={cy} stroke="#fbbf24" strokeWidth={1.5} />
        )}
        <text x={cx} y={h - 2} textAnchor="middle" fontSize={5.5} fontWeight="700" fill={blown ? '#f87171' : '#e2e8f0'} fontFamily="var(--font-mono)">
          {blown ? 'BLOWN' : `FUSE ${rating}mA`}
        </text>
      </g>
    );
  }

  if (t === 'inductor-100uh') {
    const uH = Number(part.attrs?.inductanceUh ?? 100);
    return (
      <g>
        <line x1={0} y1={cy} x2={14} y2={cy} stroke="#cbd5e1" strokeWidth={2.4} />
        <line x1={w - 14} y1={cy} x2={w} y2={cy} stroke="#cbd5e1" strokeWidth={2.4} />
        {/* Ferrite Core */}
        <rect x={14} y={cy - 11} width={w - 28} height={22} rx={4} fill="#1e293b" stroke="#475569" strokeWidth={1.1} />
        {/* Copper Windings */}
        <path
          d={`M18,${cy} q5,-12 10,0 q5,-12 10,0 q5,-12 10,0 q5,-12 10,0`}
          fill="none"
          stroke="#d97706"
          strokeWidth={2.4}
          strokeLinecap="round"
        />
        <text x={cx} y={h - 2} textAnchor="middle" fontSize={5.5} fontWeight="700" fill="#fcd34d" fontFamily="var(--font-mono)">
          {uH}uH
        </text>
      </g>
    );
  }

  if (t === 'opamp-lm358') {
    return (
      <g>
        <rect x={8} y={6} width={w - 16} height={h - 12} rx={3} fill="#14171d" stroke="#475569" strokeWidth={1.3} />
        {/* Pin-1 Notch */}
        <path d={`M${cx - 8},6 a8,8 0 0 0 16,0`} fill="#0b1019" stroke="#64748b" strokeWidth={1} />
        <circle cx={18} cy={18} r={2.2} fill="#94a3b8" />
        {/* Dual Op-Amp Triangle Silkscreen */}
        <polygon points={`${cx - 10},${cy - 12} ${cx - 10},${cy + 12} ${cx + 12},${cy}`} fill="none" stroke="#38bdf8" strokeWidth={1.2} />
        <text x={cx} y={26} textAnchor="middle" fontSize={7} fontWeight="700" fill="#e2e8f0" fontFamily="var(--font-mono)">TI LM358N</text>
        <text x={cx} y={h - 12} textAnchor="middle" fontSize={5.5} fontWeight="600" fill="#94a3b8" fontFamily="var(--font-mono)">DUAL OP-AMP</text>
      </g>
    );
  }

  if (t === 'optocoupler-pc817') {
    return (
      <g>
        <rect x={8} y={6} width={w - 16} height={h - 12} rx={3} fill="#111827" stroke="#64748b" strokeWidth={1.3} />
        <circle cx={16} cy={16} r={2} fill="#e2e8f0" />
        {/* Isolation Barrier Dashed Line */}
        <line x1={cx} y1={14} x2={cx} y2={h - 14} stroke="#38bdf8" strokeWidth={0.9} strokeDasharray="3 2" />
        {/* IR LED Symbol (Left) */}
        <polygon points={`18,${cy - 6} 28,${cy - 6} 23,${cy + 4}`} fill="#f97316" />
        <line x1={18} y1={cy + 4} x2={28} y2={cy + 4} stroke="#f97316" strokeWidth={1.2} />
        {/* Phototransistor Symbol (Right) */}
        <line x1={cx + 10} y1={cy - 8} x2={cx + 10} y2={cy + 8} stroke="#22c55e" strokeWidth={1.4} />
        <line x1={cx + 10} y1={cy - 4} x2={cx + 20} y2={cy - 10} stroke="#22c55e" strokeWidth={1.2} />
        <line x1={cx + 10} y1={cy + 4} x2={cx + 20} y2={cy + 10} stroke="#22c55e" strokeWidth={1.2} />
        <text x={cx} y={h - 10} textAnchor="middle" fontSize={6} fontWeight="700" fill="#e2e8f0" fontFamily="var(--font-mono)">PC817X</text>
      </g>
    );
  }

  if (t === 'sht31-temp-hum') {
    const temp = Number(part.attrs?.temperature ?? 24.5);
    const hum = Number(part.attrs?.humidity ?? 48);
    return (
      <g>
        <rect x={0} y={0} width={w} height={h} rx={4} fill="#4c1d95" stroke="#a78bfa" strokeWidth={1.3} />
        <circle cx={8} cy={8} r={2.5} fill="#fbbf24" />
        <circle cx={w - 8} cy={8} r={2.5} fill="#fbbf24" />
        {/* White PTFE Sensor Cap */}
        <rect x={cx - 14} y={cy - 14} width={28} height={24} rx={2.5} fill="#f8fafc" stroke="#cbd5e1" strokeWidth={1.2} />
        <rect x={cx - 8} y={cy - 8} width={16} height={12} rx={1.5} fill="#e2e8f0" />
        <text x={cx} y={14} textAnchor="middle" fontSize={6.2} fontWeight="700" fill="#ede9fe" fontFamily="var(--font-mono)">SENSIRION SHT31-D</text>
        <text x={cx} y={h - 7} textAnchor="middle" fontSize={6} fontWeight="700" fill="#ddd6fe" fontFamily="var(--font-mono)">
          {temp.toFixed(1)}C {hum.toFixed(0)}%
        </text>
      </g>
    );
  }

  if (t === 'water-level-sensor') {
    const lvl = Math.max(0, Math.min(100, Number(part.attrs?.levelPct ?? 35)));
    const waterH = Math.round(((h - 24) * lvl) / 100);
    return (
      <g>
        <rect x={0} y={0} width={w} height={h} rx={4} fill="#991b1b" stroke="#f87171" strokeWidth={1.3} />
        {/* 10 Parallel Gold Immersion Traces */}
        {Array.from({ length: 10 }, (_, i) => (
          <rect key={i} x={12 + i * 10} y={24} width={4} height={h - 32} rx={1} fill="#fbbf24" />
        ))}
        {/* Live Water Immersion Overlay */}
        {waterH > 0 && (
          <rect
            x={4}
            y={h - 6 - waterH}
            width={w - 8}
            height={waterH}
            rx={2}
            fill="#0ea5e9"
            fillOpacity={0.42}
            stroke="#38bdf8"
            strokeWidth={0.9}
          />
        )}
        <text x={cx} y={16} textAnchor="middle" fontSize={6} fontWeight="700" fill="#fecaca" fontFamily="var(--font-mono)">
          HW-038 WATER {lvl.toFixed(0)}%
        </text>
      </g>
    );
  }

  if (t === 'laser-ky008') {
    const active = (visual?.leds?.[0]?.brightness ?? 0) > 0.15;
    return (
      <g>
        <rect x={0} y={0} width={w} height={h} rx={4} fill="#111827" stroke="#475569" strokeWidth={1.3} />
        {/* Brass 650nm Laser Barrel */}
        <rect x={24} y={10} width={52} height={24} rx={3} fill="#b45309" stroke="#fbbf24" strokeWidth={1.2} />
        <rect x={68} y={13} width={10} height={18} rx={1.5} fill="#92400e" stroke="#fcd34d" strokeWidth={0.9} />
        {/* Aperture Lens + Active 650nm Red Beam */}
        <circle cx={78} cy={22} r={4.5} fill={active ? '#ef4444' : '#334155'} stroke="#fca5a5" strokeWidth={0.9} />
        {active && (
          <g>
            <line x1={82} y1={22} x2={w + 26} y2={22} stroke="#ef4444" strokeWidth={2.5} strokeLinecap="round" />
            <line x1={82} y1={22} x2={w + 26} y2={22} stroke="#fecaca" strokeWidth={1} strokeLinecap="round" />
          </g>
        )}
        <text x={cx} y={48} textAnchor="middle" fontSize={6} fontWeight="700" fill="#e2e8f0" fontFamily="var(--font-mono)">KY-008 650nm</text>
      </g>
    );
  }

  if (t === 'limit-switch') {
    const pressed = Boolean(part.attrs?.pressed);
    return (
      <g>
        {/* Switch Body */}
        <rect x={8} y={24} width={w - 16} height={38} rx={3} fill="#18181b" stroke="#52525b" strokeWidth={1.3} />
        <circle cx={18} cy={46} r={3} fill="#0b1019" stroke="#71717a" strokeWidth={0.9} />
        <circle cx={w - 18} cy={46} r={3} fill="#0b1019" stroke="#71717a" strokeWidth={0.9} />
        {/* Plunger Button */}
        <rect x={cx - 5} y={pressed ? 20 : 16} width={10} height={8} rx={1.5} fill="#ef4444" />
        {/* Stainless Roller Lever Arm */}
        <line
          x1={14}
          y1={24}
          x2={w - 16}
          y2={pressed ? 19 : 9}
          stroke="#cbd5e1"
          strokeWidth={2.6}
          strokeLinecap="round"
        />
        <circle cx={w - 14} cy={pressed ? 18 : 8} r={4.5} fill="#94a3b8" stroke="#e2e8f0" strokeWidth={1} />
        <text x={cx} y={42} textAnchor="middle" fontSize={6} fontWeight="700" fill="#e4e4e7" fontFamily="var(--font-mono)">KW11-3Z</text>
        <text x={cx} y={54} textAnchor="middle" fontSize={5.5} fontWeight="600" fill={pressed ? '#22c55e' : '#a1a1aa'} fontFamily="var(--font-mono)">
          {pressed ? 'NO CLOSED' : 'NC CLOSED'}
        </text>
      </g>
    );
  }

  if (t === 'battery-aa-pack') {
    const soc = Math.max(0, Math.min(100, Number(part.attrs?.socPct ?? 100)));
    return (
      <g>
        <rect x={2} y={8} width={w - 4} height={h - 12} rx={4} fill="#18181b" stroke="#52525b" strokeWidth={1.3} />
        {[0, 1, 2, 3].map((i) => (
          <g key={i}>
            <rect x={9 + i * 21} y={14} width={17} height={h - 24} rx={3} fill="#b45309" stroke="#f59e0b" strokeWidth={0.9} />
            <rect x={9 + i * 21} y={14} width={17} height={14} rx={2} fill="#111827" />
          </g>
        ))}
        <rect x={10} y={h - 14} width={Math.round(((w - 20) * soc) / 100)} height={4} rx={1.5} fill={soc > 20 ? '#22c55e' : '#ef4444'} />
        <text x={cx} y={24} textAnchor="middle" fontSize={6} fontWeight="700" fill="#fef3c7" fontFamily="var(--font-mono)">4xAA 6V {soc}%</text>
      </g>
    );
  }

  if (t === 'battery-lipo-3s') {
    const soc = Math.max(0, Math.min(100, Number(part.attrs?.socPct ?? 100)));
    return (
      <g>
        <rect x={2} y={8} width={w - 4} height={h - 12} rx={5} fill="#1e293b" stroke="#38bdf8" strokeWidth={1.4} />
        <rect x={6} y={12} width={w - 12} height={h - 22} rx={3} fill="#0f172a" stroke="#334155" strokeWidth={0.9} />
        <text x={cx} y={27} textAnchor="middle" fontSize={7} fontWeight="700" fill="#38bdf8" fontFamily="var(--font-mono)">3S 11.1V LiPo</text>
        <text x={cx} y={39} textAnchor="middle" fontSize={5.8} fontWeight="600" fill="#cbd5e1" fontFamily="var(--font-mono)">2200mAh 30C · {soc}%</text>
        <rect x={14} y={h - 19} width={w - 28} height={5} rx={2} fill="#1e293b" />
        <rect x={14} y={h - 19} width={Math.round(((w - 28) * soc) / 100)} height={5} rx={2} fill={soc > 20 ? '#22c55e' : '#ef4444'} />
      </g>
    );
  }

  if (t === 'battery-cr2032') {
    const soc = Math.max(0, Math.min(100, Number(part.attrs?.socPct ?? 100)));
    return (
      <g>
        <circle cx={cx} cy={cy + 3} r={24} fill="#cbd5e1" stroke="#64748b" strokeWidth={1.6} />
        <circle cx={cx} cy={cy + 3} r={19} fill="#94a3b8" stroke="#e2e8f0" strokeWidth={0.9} />
        <text x={cx} y={cy} textAnchor="middle" fontSize={6.5} fontWeight="700" fill="#0f172a" fontFamily="var(--font-mono)">CR2032</text>
        <text x={cx} y={cy + 9} textAnchor="middle" fontSize={5.5} fontWeight="700" fill="#1e293b" fontFamily="var(--font-mono)">3V {soc}%</text>
      </g>
    );
  }

  if (t === 'solar-panel-6v') {
    const irr = Math.max(0, Math.min(1000, Number(part.attrs?.irradianceWm2 ?? 800)));
    const glow = irr / 1000;
    return (
      <g>
        <rect x={0} y={0} width={w} height={h - 6} rx={4} fill="#0f172a" stroke="#94a3b8" strokeWidth={1.6} />
        {/* Monocrystalline Silicon Cell Grid */}
        <rect x={6} y={6} width={w - 12} height={h - 18} rx={2} fill={`rgba(29, 78, 216, ${0.4 + glow * 0.55})`} stroke="#60a5fa" strokeWidth={0.9} />
        {[1, 2, 3, 4, 5].map((c) => (
          <line key={`c${c}`} x1={6 + (c * (w - 12)) / 6} y1={6} x2={6 + (c * (w - 12)) / 6} y2={h - 12} stroke="#93c5fd" strokeOpacity={0.55} strokeWidth={0.8} />
        ))}
        {[1, 2].map((r) => (
          <line key={`r${r}`} x1={6} y1={6 + (r * (h - 18)) / 3} x2={w - 6} y2={6 + (r * (h - 18)) / 3} stroke="#e2e8f0" strokeOpacity={0.45} strokeWidth={1.1} />
        ))}
        <text x={cx} y={h - 18} textAnchor="middle" fontSize={6.5} fontWeight="700" fill="#fef08a" fontFamily="var(--font-mono)">PV 6V 1W · {irr}W/m²</text>
      </g>
    );
  }

  if (t === 'tp4056-charger') {
    const chrg = visual?.textOverlay === 'CHRG 4.2V';
    return (
      <g>
        <rect x={0} y={0} width={w} height={h} rx={4} fill="#1e3a8a" stroke="#60a5fa" strokeWidth={1.3} />
        {/* USB-C Port on Left */}
        <rect x={-2} y={cy - 10} width={14} height={20} rx={2} fill="#94a3b8" stroke="#e2e8f0" strokeWidth={1} />
        {/* TP4056 + DW01A + FS8205A ICs */}
        <rect x={34} y={18} width={28} height={22} rx={2} fill="#0f172a" stroke="#475569" strokeWidth={0.9} />
        <text x={48} y={32} textAnchor="middle" fontSize={5.5} fontWeight="700" fill="#e2e8f0" fontFamily="var(--font-mono)">TP4056</text>
        <rect x={72} y={24} width={18} height={14} rx={1.5} fill="#0f172a" stroke="#475569" strokeWidth={0.8} />
        {/* CHRG (Red) & STDBY (Blue) Status LEDs */}
        <circle cx={24} cy={14} r={3} fill={chrg ? '#ef4444' : '#334155'} stroke="#fca5a5" strokeWidth={0.7} />
        <circle cx={24} cy={h - 14} r={3} fill={!chrg ? '#38bdf8' : '#334155'} stroke="#7dd3fc" strokeWidth={0.7} />
        <text x={cx + 6} y={h - 7} textAnchor="middle" fontSize={5.8} fontWeight="700" fill="#dbeafe" fontFamily="var(--font-mono)">TP4056 1A LI-ION</text>
      </g>
    );
  }

  if (t === 'speaker-8ohm') {
    const active = Boolean(visual?.buzzerActive && (visual?.buzzerFreqHz ?? 0) > 0);
    return (
      <g>
        <circle cx={cx} cy={cy - 4} r={30} fill="#18181b" stroke={active ? '#38bdf8' : '#52525b'} strokeWidth={1.8} />
        <circle cx={cx} cy={cy - 4} r={22} fill="#27272a" stroke="#3f3f46" strokeWidth={1.2} />
        <circle cx={cx} cy={cy - 4} r={9} fill="#09090b" stroke="#71717a" strokeWidth={1.1} />
        {active && (
          <g>
            <circle cx={cx} cy={cy - 4} r={34} fill="none" stroke="#38bdf8" strokeWidth={1.2} strokeDasharray="4 3" opacity={0.85} />
            <circle cx={cx} cy={cy - 4} r={39} fill="none" stroke="#38bdf8" strokeWidth={0.9} strokeDasharray="3 4" opacity={0.45} />
          </g>
        )}
        <text x={cx} y={h - 4} textAnchor="middle" fontSize={5.8} fontWeight="700" fill={active ? '#38bdf8' : '#e4e4e7'} fontFamily="var(--font-mono)">
          {active ? `${Math.round(visual?.buzzerFreqHz ?? 0)}Hz` : '8Ω 0.5W SPK'}
        </text>
      </g>
    );
  }

  if (t === 'ble-hm10') {
    const paired = Boolean(part.attrs?.paired ?? true);
    return (
      <g>
        <rect x={0} y={0} width={w} height={h} rx={4} fill="#1e40af" stroke="#60a5fa" strokeWidth={1.3} />
        {/* PCB Meander 2.4GHz BLE Antenna */}
        <path d="M16,14 h12 v8 h8 v-8 h8 v8 h8 v-8 h8" fill="none" stroke="#fbbf24" strokeWidth={1.5} />
        {/* TI CC2541 BLE SoC */}
        <rect x={cx - 16} y={cy - 6} width={32} height={24} rx={2} fill="#0f172a" stroke="#475569" strokeWidth={1} />
        <text x={cx} y={cy + 8} textAnchor="middle" fontSize={5.5} fontWeight="700" fill="#e2e8f0" fontFamily="var(--font-mono)">CC2541</text>
        <circle cx={w - 14} cy={18} r={3} fill={paired ? '#38bdf8' : '#334155'} stroke="#7dd3fc" strokeWidth={0.8} />
        <text x={cx} y={h - 6} textAnchor="middle" fontSize={6} fontWeight="700" fill="#dbeafe" fontFamily="var(--font-mono)">HM-10 BLE 4.0</text>
      </g>
    );
  }

  if (t === 'ic-74hc02' || t === 'ic-74hc74' || t === 'ic-cd4017' || t === 'ic-74hc138') {
    const chipLabel =
      t === 'ic-74hc02' ? 'SN74HC02N' : t === 'ic-74hc74' ? 'SN74HC74N' : t === 'ic-cd4017' ? 'CD4017BE' : 'SN74HC138N';
    const subLabel =
      t === 'ic-74hc02' ? 'QUAD NOR' : t === 'ic-74hc74' ? 'DUAL D-FF' : t === 'ic-cd4017' ? 'DECADE CTR' : '3-TO-8 DEC';
    return (
      <g>
        <rect x={4} y={6} width={w - 8} height={h - 12} rx={3} fill="#18181b" stroke="#52525b" strokeWidth={1.4} />
        <path d={`M4,${cy - 7} a7,7 0 0,1 0,14`} fill="#09090b" stroke="#52525b" strokeWidth={1} />
        <circle cx={15} cy={16} r={2.2} fill="#71717a" />
        <text x={cx} y={cy - 2} textAnchor="middle" fontSize={8} fontWeight="700" fill="#e4e4e7" fontFamily="var(--font-mono)">
          {chipLabel}
        </text>
        <text x={cx} y={cy + 10} textAnchor="middle" fontSize={6} fill="#94a3b8" fontFamily="var(--font-mono)">
          {subLabel}
        </text>
      </g>
    );
  }

  if (t === 'diode-1n4007') {
    return (
      <g>
        <line x1={8} y1={cy} x2={w - 8} y2={cy} stroke="#cbd5e1" strokeWidth={2} />
        <rect x={22} y={5} width={w - 44} height={h - 10} rx={3} fill="#18181b" stroke="#52525b" strokeWidth={1.2} />
        <rect x={w - 30} y={5} width={6} height={h - 10} fill="#e2e8f0" />
        <text x={cx - 4} y={cy + 3} textAnchor="middle" fontSize={6.5} fontWeight="700" fill="#f8fafc" fontFamily="var(--font-mono)">
          1N4007
        </text>
      </g>
    );
  }

  if (t === 'bridge-rectifier') {
    return (
      <g>
        <rect x={4} y={6} width={w - 8} height={h - 12} rx={4} fill="#18181b" stroke="#52525b" strokeWidth={1.4} />
        <polygon points={`${cx},${16} ${cx + 16},${cy} ${cx},${h - 16} ${cx - 16},${cy}`} fill="none" stroke="#94a3b8" strokeWidth={1.2} />
        <text x={20} y={17} textAnchor="middle" fontSize={7} fontWeight="700" fill="#fbbf24" fontFamily="var(--font-mono)">~</text>
        <text x={w - 20} y={17} textAnchor="middle" fontSize={7} fontWeight="700" fill="#fbbf24" fontFamily="var(--font-mono)">~</text>
        <text x={20} y={h - 11} textAnchor="middle" fontSize={8} fontWeight="700" fill="#ef4444" fontFamily="var(--font-mono)">+</text>
        <text x={w - 20} y={h - 11} textAnchor="middle" fontSize={8} fontWeight="700" fill="#38bdf8" fontFamily="var(--font-mono)">−</text>
        <text x={cx} y={cy + 2.5} textAnchor="middle" fontSize={6.2} fontWeight="700" fill="#e2e8f0" fontFamily="var(--font-mono)">MB6S</text>
      </g>
    );
  }

  if (t === 'clock-gen') {
    const freq = Number(part.attrs?.freqHz ?? 2);
    return (
      <g>
        <rect x={2} y={2} width={w - 4} height={h - 6} rx={5} fill="#0f172a" stroke="#38bdf8" strokeWidth={1.4} />
        <path d="M12,24 h8 v-10 h12 v10 h12 v-10 h12 v10 h12" fill="none" stroke="#38bdf8" strokeWidth={1.8} />
        <text x={cx} y={h - 9} textAnchor="middle" fontSize={6.8} fontWeight="700" fill="#e0f2fe" fontFamily="var(--font-mono)">
          CLK {freq}Hz
        </text>
      </g>
    );
  }

  if (t === 'logic-probe') {
    const led = visual?.leds?.[0];
    const color = led?.color ?? '#94a3b8';
    const label = visual?.textOverlay ?? 'Hi-Z';
    return (
      <g>
        <rect x={2} y={2} width={w - 4} height={h - 6} rx={5} fill="#0f172a" stroke={color} strokeWidth={1.5} />
        <circle cx={cx} cy={17} r={7} fill={color} opacity={led?.brightness ?? 0.3} stroke="#e2e8f0" strokeWidth={1} />
        <text x={cx} y={h - 9} textAnchor="middle" fontSize={6.5} fontWeight="700" fill={color} fontFamily="var(--font-mono)">
          {label}
        </text>
      </g>
    );
  }

  if (t === 'ac-source') {
    const freq = Number(part.attrs?.freqHz ?? 10);
    const vpk = Number(part.attrs?.vPeak ?? 5);
    const wf = String(part.attrs?.waveform ?? 'sine').toUpperCase().slice(0, 3);
    return (
      <g>
        <rect x={2} y={2} width={w - 4} height={h - 6} rx={5} fill="#0f172a" stroke="#f59e0b" strokeWidth={1.4} />
        <rect x={10} y={9} width={w - 20} height={32} rx={3} fill="#020617" stroke="#334155" strokeWidth={1} />
        <path d={`M18,25 Q32,8 46,25 T74,25 T102,25`} fill="none" stroke="#f59e0b" strokeWidth={1.8} />
        <text x={cx} y={h - 10} textAnchor="middle" fontSize={6.8} fontWeight="700" fill="#fef3c7" fontFamily="var(--font-mono)">
          {wf} {freq}Hz ±{vpk}V
        </text>
      </g>
    );
  }

  return null;
}
