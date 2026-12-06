import React, { useEffect, useRef } from 'react';
import type { ComponentDefinition } from '../../types/catalog';
import type { ComponentRuntimeVisual, PinElectricalState, PlacedComponent } from '../../types/simulator';
import { renderExtendedHardwareSvg } from './ExtendedSensorSvgAssets';

interface HardwareSvgProps {
  part: PlacedComponent;
  def: ComponentDefinition;
  visual?: ComponentRuntimeVisual;
  mcuPinStates?: Record<string, PinElectricalState>;
  selected?: boolean;
  onInteractiveDown?: (part: PlacedComponent, patch: Record<string, string | number | boolean>) => void;
  onInteractiveUp?: (part: PlacedComponent, patch: Record<string, string | number | boolean>) => void;
  onInteractiveToggle?: (part: PlacedComponent, patch: Record<string, string | number | boolean>) => void;
}

const RESISTOR_BAND_COLORS = [
  '#111111', // 0 Black
  '#7c3f1d', // 1 Brown
  '#dc2626', // 2 Red
  '#f97316', // 3 Orange
  '#eab308', // 4 Yellow
  '#16a34a', // 5 Green
  '#2563eb', // 6 Blue
  '#9333ea', // 7 Violet
  '#64748b', // 8 Grey
  '#f8fafc', // 9 White
];

function computeResistorBands(ohmsRaw: number): [string, string, string, string] {
  const ohms = Math.max(1, Math.round(ohmsRaw));
  const digits = String(ohms);
  if (digits.length === 1) {
    return [RESISTOR_BAND_COLORS[0], RESISTOR_BAND_COLORS[Number(digits[0])], RESISTOR_BAND_COLORS[0], '#d4af37'];
  }
  const d1 = Number(digits[0]) || 0;
  const d2 = Number(digits[1]) || 0;
  const mult = Math.max(0, Math.min(9, digits.length - 2));
  return [
    RESISTOR_BAND_COLORS[d1],
    RESISTOR_BAND_COLORS[d2],
    RESISTOR_BAND_COLORS[mult],
    '#d4af37',
  ];
}

function formatOhms(ohms: number): string {
  if (ohms >= 1_000_000) return `${(ohms / 1_000_000).toFixed(ohms % 1_000_000 === 0 ? 0 : 1)}MΩ`;
  if (ohms >= 1000) return `${(ohms / 1000).toFixed(ohms % 1000 === 0 ? 0 : 1)}kΩ`;
  return `${ohms}Ω`;
}

const LED_HEX: Record<string, string> = {
  red: '#ef4444',
  green: '#22c55e',
  yellow: '#eab308',
  amber: '#f59e0b',
  blue: '#38bdf8',
  white: '#f8fafc',
  ir: '#a855f7',
};

function boostLedCssColor(color: string | undefined): string {
  if (!color) return '#1e293b';
  const m = color.match(/^rgb\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)\s*\)$/i);
  if (!m) return color;
  const lift = (v: number) => (v <= 0 ? 0 : Math.min(255, Math.round(Math.pow(v / 255, 0.48) * 255)));
  return `rgb(${lift(Number(m[1]))},${lift(Number(m[2]))},${lift(Number(m[3]))})`;
}

export const PixelBufferCanvas: React.FC<{
  pixels?: Uint8ClampedArray;
  width: number;
  height: number;
  style?: React.CSSProperties;
  tint?: string;
}> = ({ pixels, width, height, style }) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const cvs = canvasRef.current;
    if (!cvs) return;
    const ctx = cvs.getContext('2d');
    if (!ctx) return;
    if (!pixels || pixels.length < width * height * 4) {
      ctx.fillStyle = '#05080c';
      ctx.fillRect(0, 0, width, height);
      return;
    }
    const img = ctx.createImageData(width, height);
    img.data.set(pixels.subarray(0, width * height * 4));
    ctx.putImageData(img, 0, 0);
  }, [pixels, width, height]);

  return (
    <canvas
      ref={canvasRef}
      width={width}
      height={height}
      style={{
        imageRendering: 'pixelated',
        display: 'block',
        background: '#05080c',
        ...style,
      }}
    />
  );
};

const SevenSegDigitSvg: React.FC<{ mask: number; x: number; y: number; scale?: number }> = ({
  mask,
  x,
  y,
  scale = 1,
}) => {
  const on = (bit: number) => ((mask >> bit) & 1) === 1;
  const active = '#ef4444';
  const dim = '#2a1215';
  const segs: { d: string; bit: number }[] = [
    { d: 'M3,1 L13,1 L11,3 L5,3 Z', bit: 0 }, // a
    { d: 'M14,2 L16,4 L14,12 L12,10 L13,4 Z', bit: 1 }, // b
    { d: 'M14,14 L15,22 L13,24 L11,21 L12,15 Z', bit: 2 }, // c
    { d: 'M3,24 L13,24 L11,22 L5,22 Z', bit: 3 }, // d
    { d: 'M2,14 L4,15 L4,21 L2,23 L1,22 Z', bit: 4 }, // e
    { d: 'M2,3 L4,4 L4,10 L2,12 L1,10 Z', bit: 5 }, // f
    { d: 'M3,12.5 L5,11.5 L11,11.5 L13,12.5 L11,13.5 L5,13.5 Z', bit: 6 }, // g
  ];
  return (
    <g transform={`translate(${x},${y}) scale(${scale})`}>
      {segs.map((s) => (
        <path key={s.bit} d={s.d} fill={on(s.bit) ? active : dim} />
      ))}
      <circle cx={17.5} cy={23.5} r={1.4} fill={on(7) ? active : dim} />
    </g>
  );
};

const HardwareBodySvgImpl: React.FC<HardwareSvgProps> = ({
  part,
  def,
  visual,
  mcuPinStates,
  onInteractiveDown,
  onInteractiveUp,
  onInteractiveToggle,
}) => {
  const w = def.width;
  const h = def.height;
  const t = part.type.toLowerCase();

  // 1. BREADBOARD 400 / 830
  if (t.startsWith('breadboard')) {
    const cols = t.includes('830') ? 63 : 30;
    const pitch = Math.max(6, Math.floor((w - 20) / cols));
    const marks: number[] = [];
    for (let c = 1; c <= cols; c += c === 1 ? 4 : 5) marks.push(c);
    return (
      <g>
        <rect x={0} y={0} width={w} height={h} rx={4} fill="#efeadd" stroke="#b6ae9c" strokeWidth={1.5} />
        <rect x={2} y={2} width={w - 4} height={h - 4} rx={3} fill="none" stroke="#d8d1bf" strokeWidth={0.8} />
        {/* Top power bus lines */}
        <line x1={10} y1={5} x2={w - 10} y2={5} stroke="#dc2626" strokeWidth={1.2} strokeOpacity={0.85} />
        <line x1={10} y1={24} x2={w - 10} y2={24} stroke="#2563eb" strokeWidth={1.2} strokeOpacity={0.85} />
        {/* Bottom power bus lines */}
        <line x1={10} y1={h - 24} x2={w - 10} y2={h - 24} stroke="#dc2626" strokeWidth={1.2} strokeOpacity={0.85} />
        <line x1={10} y1={h - 5} x2={w - 10} y2={h - 5} stroke="#2563eb" strokeWidth={1.2} strokeOpacity={0.85} />
        <text x={5} y={8} fontSize={6.5} fontWeight="700" fill="#dc2626" fontFamily="var(--font-mono)">+</text>
        <text x={5} y={h - 2} fontSize={7} fontWeight="700" fill="#2563eb" fontFamily="var(--font-mono)">-</text>
        {/* Central DIP ravine */}
        <rect x={8} y={h / 2 - 4} width={w - 16} height={8} rx={1} fill="#d7d0be" stroke="#c3bba8" strokeWidth={0.6} />
        <text x={w / 2} y={h / 2 + 2.5} textAnchor="middle" fontSize={6.5} fill="#6b6456" fontFamily="var(--font-mono)">
          {cols * 10 + (t.includes('830') ? 200 : 100)} TIE-POINTS
        </text>
        {/* Technical column markers */}
        {marks.map((col) => {
          const mx = 10 + (col - 1) * pitch;
          return (
            <text
              key={col}
              x={mx}
              y={h / 2 + 12}
              textAnchor="middle"
              fontSize={5}
              fill="#7c7565"
              fontFamily="var(--font-mono)"
            >
              {col}
            </text>
          );
        })}
      </g>
    );
  }

  // 2. MCU BOARDS (Authentic real-world vector hardware artwork matching exact pinouts)
  if (def.category === 'mcu') {
    let pcbFill = '#006d75';
    let pcbStroke = '#1598a2';
    const chipLabel = def.shortName;
    if (t.includes('nano') || t.includes('bluepill') || t.includes('promini')) {
      pcbFill = '#124182';
      pcbStroke = '#2d6ec4';
    } else if (t.includes('esp') || t.includes('blackpill')) {
      pcbFill = '#161b24';
      pcbStroke = '#3a4558';
    } else if (t.includes('pico') || t.includes('teensy')) {
      pcbFill = '#115e3d';
      pcbStroke = '#209160';
    } else if (t.includes('attiny') || t.includes('mcs51')) {
      pcbFill = '#1d2027';
      pcbStroke = '#4b5563';
    }

    const isDipChip = t === 'attiny85' || t.includes('mcs51');
    const isEsp32 = t === 'esp32-devkit';
    const isEspS3 = t === 'esp32-s3';
    const isEspC3 = t === 'esp32-c3';
    const isEsp8266 = t === 'esp8266-nodemcu';
    const isPico = t.includes('pico');
    const isNano = t.includes('nano');
    const isPromini = t.includes('promini');
    const isMega = t.includes('mega');
    const isUno = t === 'arduino-uno';
    const isLeonardo = t === 'arduino-leonardo';
    const isBluepill = t.includes('bluepill');
    const isBlackpill = t.includes('blackpill');
    const isTeensy = t.includes('teensy');
    const isPowered = part.attrs.powered !== false;

    const ledPinD13 =
      isPowered && ((mcuPinStates?.D13?.voltage ?? 0) > 1.8 || (mcuPinStates?.['13']?.voltage ?? 0) > 1.8);
    const ledPinIo2 =
      isPowered &&
      ((mcuPinStates?.GPIO2?.voltage ?? 0) > 1.8 ||
        (mcuPinStates?.GPIO8?.voltage ?? 0) > 1.8 ||
        (mcuPinStates?.GPIO48?.voltage ?? 0) > 1.8 ||
        (mcuPinStates?.D4?.voltage ?? 0) > 1.8 ||
        (mcuPinStates?.GP25?.voltage ?? 0) > 1.8 ||
        (mcuPinStates?.PC13?.voltage ?? 0) > 1.8);

    return (
      <g opacity={isPowered ? 1 : 0.62}>
        <rect x={0} y={0} width={w} height={h} rx={isDipChip ? 3 : 6} fill={pcbFill} stroke={pcbStroke} strokeWidth={1.6} />

        {/* Subtle silkscreen border & mounting holes */}
        {!isDipChip && (
          <>
            <rect x={6} y={6} width={w - 12} height={h - 12} rx={4} fill="none" stroke="#ffffff" strokeOpacity={0.14} strokeWidth={0.8} />
            <circle cx={12} cy={14} r={3.2} fill="#0b0f14" stroke="#d4af37" strokeWidth={1.4} />
            <circle cx={w - 12} cy={14} r={3.2} fill="#0b0f14" stroke="#d4af37" strokeWidth={1.4} />
            <circle cx={12} cy={h - 14} r={3.2} fill="#0b0f14" stroke="#d4af37" strokeWidth={1.4} />
            <circle cx={w - 12} cy={h - 14} r={3.2} fill="#0b0f14" stroke="#d4af37" strokeWidth={1.4} />
          </>
        )}

        {/* ARDUINO UNO R3 (600×430 — authentic R3 header banks, USB-B, DC barrel, DIP-28 ATmega328P-PU) */}
        {isUno && (
          <g>
            {/* Segmented R3 Female Header Strips matching exact pin banks */}
            <rect x={58} y={0} width={276} height={17} rx={1.5} fill="#14171c" stroke="#334155" strokeWidth={0.8} />
            <rect x={354} y={0} width={220} height={17} rx={1.5} fill="#14171c" stroke="#334155" strokeWidth={0.8} />
            <rect x={118} y={h - 17} width={204} height={17} rx={1.5} fill="#14171c" stroke="#334155" strokeWidth={0.8} />
            <rect x={358} y={h - 17} width={174} height={17} rx={1.5} fill="#14171c" stroke="#334155" strokeWidth={0.8} />
            {/* USB Type-B Connector housing (top-left) */}
            <rect x={-8} y={48} width={64} height={62} rx={2} fill="#cbd5e1" stroke="#64748b" strokeWidth={1.2} />
            <rect x={-3} y={55} width={52} height={48} rx={1} fill="#e2e8f0" />
            <line x1={10} y1={64} x2={42} y2={64} stroke="#94a3b8" strokeWidth={1.3} />
            <line x1={10} y1={94} x2={42} y2={94} stroke="#94a3b8" strokeWidth={1.3} />
            {/* Reset tactile button (top-left near USB) */}
            <g transform="translate(22, 18)">
              <rect x={0} y={0} width={22} height={22} rx={2} fill="#cbd5e1" stroke="#64748b" strokeWidth={0.9} />
              <circle cx={11} cy={11} r={5.5} fill="#dc2626" stroke="#991b1b" strokeWidth={0.8} />
            </g>
            {/* Black DC Barrel Jack (bottom-left) */}
            <rect x={-8} y={320} width={68} height={54} rx={2} fill="#11161d" stroke="#334155" strokeWidth={1.2} />
            <circle cx={10} cy={347} r={8.5} fill="#05070a" stroke="#475569" strokeWidth={1} />
            {/* Electrolytic Capacitors + NCP1117 SOT-223 Regulator */}
            <circle cx={96} cy={306} r={14} fill="#cbd5e1" stroke="#64748b" strokeWidth={1} />
            <path d="M84,298 A14,14 0 0,1 108,298 Z" fill="#1e293b" />
            <circle cx={130} cy={306} r={14} fill="#cbd5e1" stroke="#64748b" strokeWidth={1} />
            <path d="M118,298 A14,14 0 0,1 142,298 Z" fill="#1e293b" />
            <rect x={84} y={226} width={28} height={34} rx={2} fill="#11151c" stroke="#475569" strokeWidth={0.9} />
            <rect x={79} y={232} width={6} height={22} fill="#cbd5e1" />
            {/* ATmega16U2 QFP USB-Serial chip + 16MHz Crystal */}
            <rect x={106} y={70} width={34} height={34} rx={2} fill="#11151c" stroke="#334155" strokeWidth={0.9} />
            <circle cx={113} cy={77} r={1.8} fill="#64748b" />
            <rect x={156} y={120} width={38} height={16} rx={7} fill="#d8dee9" stroke="#64748b" strokeWidth={1} />
            {/* ATmega328P DIP-28 IC & Silver Legs */}
            <rect x={228} y={234} width={250} height={68} rx={2.5} fill="#12161e" stroke="#3b4758" strokeWidth={1.2} />
            {Array.from({ length: 14 }, (_, i) => (
              <g key={i}>
                <rect x={241 + i * 16.5} y={227} width={6.5} height={7} fill="#cbd5e1" />
                <rect x={241 + i * 16.5} y={302} width={6.5} height={7} fill="#cbd5e1" />
              </g>
            ))}
            <path d="M228,259 A9,9 0 0,1 228,277 Z" fill="#090c10" stroke="#475569" strokeWidth={0.8} />
            <text x={353} y={272} textAnchor="middle" fontSize={9.5} fontWeight="700" fill="#cbd5e1" fontFamily="var(--font-mono)" pointerEvents="none">
              ATMEGA328P-PU
            </text>
            {/* 2x3 Gold ICSP Header */}
            <g transform="translate(534, 240)">
              <rect x={-4} y={-4} width={32} height={46} rx={2} fill="#0e131a" stroke="#334155" strokeWidth={0.8} />
              {[0, 1].map((c) =>
                [0, 1, 2].map((r) => (
                  <circle key={`${c}-${r}`} cx={5 + c * 14} cy={6 + r * 14} r={2.6} fill="#eab308" />
                )),
              )}
              <text x={12} y={52} textAnchor="middle" fontSize={5.5} fill="#cbd5e1" fontFamily="var(--font-mono)" pointerEvents="none">ICSP</text>
            </g>
            {/* Status SMD LEDs: ON (green), L (amber/D13), TX, RX */}
            <circle cx={496} cy={136} r={3.6} fill={isPowered ? '#22c55e' : '#1f2937'} stroke="#0b0f14" strokeWidth={0.7} />
            <text x={506} y={139} fontSize={6.5} fill="#e2e8f0" fontFamily="var(--font-mono)" pointerEvents="none">ON</text>
            <circle cx={452} cy={136} r={3.6} fill={ledPinD13 ? '#f59e0b' : '#422006'} stroke="#0b0f14" strokeWidth={0.7} />
            <text x={461} y={139} fontSize={6.5} fill="#e2e8f0" fontFamily="var(--font-mono)" pointerEvents="none">L</text>
            <circle cx={238} cy={136} r={3} fill="#422006" stroke="#0b0f14" strokeWidth={0.6} />
            <text x={246} y={139} fontSize={5.8} fill="#cbd5e1" fontFamily="var(--font-mono)" pointerEvents="none">TX</text>
            <circle cx={238} cy={152} r={3} fill="#422006" stroke="#0b0f14" strokeWidth={0.6} />
            <text x={246} y={155} fontSize={5.8} fill="#cbd5e1" fontFamily="var(--font-mono)" pointerEvents="none">RX</text>
            {/* Silkscreen Title */}
            <text x={352} y={120} textAnchor="middle" fontSize={12.5} fontWeight="700" letterSpacing="0.8" fill="#f8fafc" fontFamily="var(--font-mono)" pointerEvents="none">
              ARDUINO UNO R3 · ATmega328P-PU
            </text>
          </g>
        )}

        {/* ARDUINO LEONARDO (600×430 — Micro-USB, DC Barrel, 45° ATmega32U4 TQFP-44, ICSP) */}
        {isLeonardo && (
          <g>
            <rect x={58} y={0} width={276} height={17} rx={1.5} fill="#14171c" stroke="#334155" strokeWidth={0.8} />
            <rect x={354} y={0} width={220} height={17} rx={1.5} fill="#14171c" stroke="#334155" strokeWidth={0.8} />
            <rect x={118} y={h - 17} width={204} height={17} rx={1.5} fill="#14171c" stroke="#334155" strokeWidth={0.8} />
            <rect x={358} y={h - 17} width={174} height={17} rx={1.5} fill="#14171c" stroke="#334155" strokeWidth={0.8} />
            {/* Left-edge Micro-USB Port */}
            <rect x={-6} y={64} width={44} height={48} rx={2.5} fill="#cbd5e1" stroke="#64748b" strokeWidth={1.2} />
            <rect x={0} y={74} width={24} height={28} rx={1} fill="#1e293b" />
            <rect x={4} y={81} width={12} height={14} fill="#eab308" opacity={0.8} />
            {/* Reset Button */}
            <g transform="translate(22, 18)">
              <rect x={0} y={0} width={22} height={22} rx={2} fill="#cbd5e1" stroke="#64748b" strokeWidth={0.9} />
              <circle cx={11} cy={11} r={5.5} fill="#dc2626" stroke="#991b1b" strokeWidth={0.8} />
            </g>
            {/* DC Barrel Jack */}
            <rect x={-8} y={320} width={68} height={54} rx={2} fill="#11161d" stroke="#334155" strokeWidth={1.2} />
            <circle cx={10} cy={347} r={8.5} fill="#05070a" stroke="#475569" strokeWidth={1} />
            {/* 45° ATmega32U4-AU TQFP-44 */}
            <g transform="translate(334, 240) rotate(45)">
              <rect x={-42} y={-42} width={84} height={84} rx={2} fill="none" stroke="#94a3b8" strokeDasharray="3 2" strokeWidth={1.6} />
              <rect x={-37} y={-37} width={74} height={74} rx={2} fill="#11151c" stroke="#475569" strokeWidth={1.2} />
              <circle cx={-26} cy={-26} r={2.2} fill="#64748b" />
            </g>
            <text x={334} y={243} textAnchor="middle" fontSize={7.8} fontWeight="700" fill="#cbd5e1" fontFamily="var(--font-mono)" pointerEvents="none">
              ATMEGA32U4
            </text>
            {/* 16MHz Crystal */}
            <rect x={182} y={224} width={34} height={16} rx={7} fill="#d8dee9" stroke="#64748b" strokeWidth={1} />
            {/* Status LEDs */}
            <circle cx={496} cy={126} r={3.6} fill={isPowered ? '#22c55e' : '#1f2937'} stroke="#0b0f14" strokeWidth={0.7} />
            <text x={506} y={129} fontSize={6.5} fill="#e2e8f0" fontFamily="var(--font-mono)" pointerEvents="none">ON</text>
            <circle cx={452} cy={126} r={3.6} fill={ledPinD13 ? '#f59e0b' : '#422006'} stroke="#0b0f14" strokeWidth={0.7} />
            <text x={461} y={129} fontSize={6.5} fill="#e2e8f0" fontFamily="var(--font-mono)" pointerEvents="none">L</text>
            <text x={320} y={108} textAnchor="middle" fontSize={12} fontWeight="700" letterSpacing="0.8" fill="#f8fafc" fontFamily="var(--font-mono)" pointerEvents="none">
              ARDUINO LEONARDO · ATmega32U4
            </text>
          </g>
        )}

        {/* ARDUINO MEGA 2560 R3 (820×400 — 3 top banks, 3 bottom banks, iconic 2×18 right dual header) */}
        {isMega && (
          <g>
            {/* Top 3 header strips */}
            <rect x={54} y={0} width={256} height={17} rx={1.5} fill="#14171c" stroke="#334155" strokeWidth={0.8} />
            <rect x={324} y={0} width={202} height={17} rx={1.5} fill="#14171c" stroke="#334155" strokeWidth={0.8} />
            <rect x={542} y={0} width={204} height={17} rx={1.5} fill="#14171c" stroke="#334155" strokeWidth={0.8} />
            {/* Bottom 3 header strips */}
            <rect x={94} y={h - 17} width={176} height={17} rx={1.5} fill="#14171c" stroke="#334155" strokeWidth={0.8} />
            <rect x={294} y={h - 17} width={202} height={17} rx={1.5} fill="#14171c" stroke="#334155" strokeWidth={0.8} />
            <rect x={516} y={h - 17} width={202} height={17} rx={1.5} fill="#14171c" stroke="#334155" strokeWidth={0.8} />
            {/* Right-side iconic 2×18 Dual-Row Female Header */}
            <rect x={768} y={20} width={52} height={362} rx={2} fill="#14171c" stroke="#334155" strokeWidth={0.9} />
            {/* USB-B & DC Barrel Jack */}
            <rect x={-8} y={42} width={62} height={58} rx={2} fill="#cbd5e1" stroke="#64748b" strokeWidth={1.2} />
            <rect x={-3} y={48} width={50} height={46} rx={1} fill="#e2e8f0" />
            <rect x={-8} y={h - 94} width={66} height={52} rx={2} fill="#11161d" stroke="#334155" strokeWidth={1.2} />
            <circle cx={10} cy={h - 68} r={8} fill="#05070a" stroke="#475569" strokeWidth={1} />
            {/* Reset tactile button */}
            <g transform="translate(22, 14)">
              <rect x={0} y={0} width={20} height={20} rx={2} fill="#cbd5e1" stroke="#64748b" strokeWidth={0.9} />
              <circle cx={10} cy={10} r={5} fill="#dc2626" stroke="#991b1b" strokeWidth={0.8} />
            </g>
            {/* ATmega16U2 + 16MHz Crystal */}
            <rect x={102} y={76} width={32} height={32} rx={2} fill="#11151c" stroke="#334155" strokeWidth={0.9} />
            <rect x={156} y={108} width={34} height={14} rx={6} fill="#cbd5e1" stroke="#64748b" strokeWidth={0.9} />
            {/* ATmega2560 TQFP-100 with gull-wing pads */}
            <g transform="translate(420, 212)">
              <rect x={-46} y={-46} width={92} height={92} rx={2} fill="none" stroke="#94a3b8" strokeDasharray="3 2" strokeWidth={1.6} />
              <rect x={-40} y={-40} width={80} height={80} rx={2} fill="#11151c" stroke="#3b4758" strokeWidth={1.2} />
              <circle cx={-30} cy={-30} r={2.2} fill="#64748b" />
              <text x={0} y={3} textAnchor="middle" fontSize={7.2} fontWeight="700" fill="#cbd5e1" fontFamily="var(--font-mono)" pointerEvents="none">
                ATMEGA2560-16AU
              </text>
            </g>
            {/* 2x3 ICSP Header */}
            <g transform="translate(534, 190)">
              <rect x={-4} y={-4} width={28} height={42} rx={2} fill="#0e131a" stroke="#334155" strokeWidth={0.8} />
              {[0, 1].map((c) =>
                [0, 1, 2].map((r) => (
                  <circle key={`${c}-${r}`} cx={4 + c * 12} cy={5 + r * 12} r={2.4} fill="#eab308" />
                )),
              )}
            </g>
            {/* Status LEDs */}
            <circle cx={630} cy={104} r={3.5} fill={isPowered ? '#22c55e' : '#1f2937'} />
            <text x={639} y={107} fontSize={6.2} fill="#e2e8f0" fontFamily="var(--font-mono)" pointerEvents="none">ON</text>
            <circle cx={586} cy={104} r={3.5} fill={ledPinD13 ? '#f59e0b' : '#422006'} />
            <text x={595} y={107} fontSize={6.2} fill="#e2e8f0" fontFamily="var(--font-mono)" pointerEvents="none">L</text>
            <text x={420} y={108} textAnchor="middle" fontSize={12} fontWeight="700" letterSpacing="0.8" fill="#f8fafc" fontFamily="var(--font-mono)" pointerEvents="none">
              MEGA 2560 R3 · 16MHz
            </text>
          </g>
        )}

        {/* ARDUINO NANO V3 (560×220 — Mini-USB left, 45° ATmega328P-AU center, Reset button, 2×3 ICSP right) */}
        {isNano && (
          <g>
            {/* Left-edge Mini-USB Connector */}
            <rect x={-6} y={h / 2 - 26} width={46} height={52} rx={2} fill="#cbd5e1" stroke="#64748b" strokeWidth={1.2} />
            <rect x={0} y={h / 2 - 18} width={26} height={36} rx={1} fill="#94a3b8" />
            <rect x={4} y={h / 2 - 10} width={14} height={20} rx={1} fill="#1e293b" />
            {/* 45° ATmega328P-AU TQFP-32 */}
            <g transform={`translate(${w * 0.48}, ${h * 0.5}) rotate(45)`}>
              <rect x={-26} y={-26} width={52} height={52} rx={2} fill="none" stroke="#94a3b8" strokeDasharray="3 2" strokeWidth={1.3} />
              <rect x={-22} y={-22} width={44} height={44} rx={2} fill="#11151c" stroke="#475569" strokeWidth={1.1} />
              <circle cx={-15} cy={-15} r={1.8} fill="#64748b" />
            </g>
            {/* Reset Button */}
            <rect x={368} y={h / 2 - 12} width={22} height={24} rx={2} fill="#cbd5e1" stroke="#64748b" strokeWidth={0.9} />
            <circle cx={379} cy={h / 2} r={5.2} fill="#f8fafc" stroke="#94a3b8" />
            <text x={379} y={h / 2 + 22} textAnchor="middle" fontSize={5.2} fill="#cbd5e1" fontFamily="var(--font-mono)" pointerEvents="none">RST</text>
            {/* 4 Status LEDs (TX, RX, PWR, L) */}
            <circle cx={116} cy={h / 2 - 18} r={2.8} fill={isPowered ? '#22c55e' : '#1f2937'} />
            <text x={125} y={h / 2 - 15.5} fontSize={5.2} fill="#cbd5e1" fontFamily="var(--font-mono)" pointerEvents="none">PWR</text>
            <circle cx={116} cy={h / 2 + 18} r={2.8} fill={ledPinD13 ? '#f59e0b' : '#422006'} />
            <text x={125} y={h / 2 + 20.5} fontSize={5.2} fill="#cbd5e1" fontFamily="var(--font-mono)" pointerEvents="none">L</text>
            {/* Right-edge 2x3 Gold ICSP Header */}
            <g transform={`translate(${w - 42}, ${h / 2 - 20})`}>
              <rect x={-4} y={-4} width={28} height={48} rx={2} fill="#0e131a" stroke="#334155" strokeWidth={0.8} />
              {[0, 1].map((c) =>
                [0, 1, 2].map((r) => (
                  <circle key={`${c}-${r}`} cx={4 + c * 12} cy={6 + r * 14} r={2.6} fill="#eab308" />
                )),
              )}
            </g>
            <text x={w * 0.48} y={h - 32} textAnchor="middle" fontSize={8} fontWeight="700" fill="#f8fafc" fontFamily="var(--font-mono)" pointerEvents="none">
              ARDUINO NANO V3.0 · ATmega328P-AU
            </text>
          </g>
        )}

        {/* ESP32-DevKitC V4 38-pin (310×620 — Top PCB Antenna, WROOM-32, CP2102, AMS1117, EN/BOOT, Bottom Micro-USB) */}
        {isEsp32 && (
          <g>
            <rect x={0} y={24} width={14} height={h - 48} rx={1.5} fill="#0e1218" stroke="#334155" strokeWidth={0.8} />
            <rect x={w - 14} y={24} width={14} height={h - 48} rx={1.5} fill="#0e1218" stroke="#334155" strokeWidth={0.8} />
            {/* Top Copper PCB Meander Wi-Fi Antenna */}
            <rect x={68} y={10} width={w - 136} height={54} rx={2} fill="#0c1016" stroke="#2d3748" strokeWidth={0.9} />
            <path
              d={`M84,58 V17 H106 V50 H128 V17 H155 V50 H182 V17 H204 V50 H226`}
              fill="none"
              stroke="#eab308"
              strokeWidth={2.2}
              strokeLinecap="square"
            />
            {/* Brushed Nickel ESP32-WROOM-32 RF Shield */}
            <rect x={64} y={68} width={w - 128} height={156} rx={3} fill="#94a3b8" stroke="#475569" strokeWidth={1.3} />
            <rect x={70} y={74} width={w - 140} height={144} rx={2} fill="#b2becd" stroke="#cbd5e1" strokeWidth={0.6} />
            <text x={w / 2} y={136} textAnchor="middle" fontSize={10} fontWeight="700" fill="#0f172a" fontFamily="var(--font-mono)" pointerEvents="none">
              ESP32-WROOM-32
            </text>
            <text x={w / 2} y={154} textAnchor="middle" fontSize={7} fontWeight="600" fill="#1e293b" fontFamily="var(--font-mono)" pointerEvents="none">
              240MHz · Wi-Fi + BLE
            </text>
            {/* 40MHz Crystal, CP2102, AMS1117-3.3 */}
            <rect x={w / 2 - 18} y={248} width={36} height={18} rx={2} fill="#cbd5e1" stroke="#64748b" strokeWidth={0.9} />
            <text x={w / 2} y={260} textAnchor="middle" fontSize={5.8} fontWeight="700" fill="#1e293b" fontFamily="var(--font-mono)" pointerEvents="none">40.000</text>
            <text x={w / 2} y={292} textAnchor="middle" fontSize={8.8} fontWeight="700" fill="#f8fafc" fontFamily="var(--font-mono)" pointerEvents="none">
              ESP32-DevKitC V4
            </text>
            <rect x={w / 2 - 22} y={316} width={44} height={44} rx={2} fill="none" stroke="#cbd5e1" strokeDasharray="3 2" strokeWidth={1.5} />
            <rect x={w / 2 - 19} y={319} width={38} height={38} rx={2} fill="#0e1218" stroke="#475569" strokeWidth={1} />
            <text x={w / 2} y={341} textAnchor="middle" fontSize={6.2} fontWeight="700" fill="#cbd5e1" fontFamily="var(--font-mono)" pointerEvents="none">CP2102</text>
            <rect x={w / 2 - 18} y={404} width={36} height={10} rx={1} fill="#cbd5e1" stroke="#64748b" strokeWidth={0.8} />
            <rect x={w / 2 - 20} y={414} width={40} height={22} rx={2} fill="#0e1218" stroke="#475569" strokeWidth={1} />
            <text x={w / 2} y={428} textAnchor="middle" fontSize={5.6} fontWeight="700" fill="#cbd5e1" fontFamily="var(--font-mono)" pointerEvents="none">AMS1117-3.3</text>
            {/* EN & BOOT Tactile Switches */}
            <rect x={76} y={534} width={28} height={20} rx={2} fill="#cbd5e1" stroke="#64748b" strokeWidth={0.9} />
            <circle cx={90} cy={544} r={4.6} fill="#1e293b" stroke="#475569" strokeWidth={0.8} />
            <text x={90} y={529} textAnchor="middle" fontSize={6} fontWeight="700" fill="#e2e8f0" fontFamily="var(--font-mono)" pointerEvents="none">EN</text>
            <rect x={w - 104} y={534} width={28} height={20} rx={2} fill="#cbd5e1" stroke="#64748b" strokeWidth={0.9} />
            <circle cx={w - 90} cy={544} r={4.6} fill="#1e293b" stroke="#475569" strokeWidth={0.8} />
            <text x={w - 90} y={529} textAnchor="middle" fontSize={6} fontWeight="700" fill="#e2e8f0" fontFamily="var(--font-mono)" pointerEvents="none">BOOT</text>
            {/* Bottom Micro-USB Port */}
            <rect x={w / 2 - 26} y={h - 36} width={52} height={38} rx={2} fill="#cbd5e1" stroke="#64748b" strokeWidth={1.1} />
            <rect x={w / 2 - 16} y={h - 26} width={32} height={12} rx={1} fill="#1e293b" />
            <rect x={w / 2 - 10} y={h - 22} width={20} height={4} fill="#eab308" opacity={0.85} />
            {/* PWR & IO2 LEDs */}
            <circle cx={88} cy={584} r={3.2} fill={isPowered ? '#ef4444' : '#374151'} stroke="#7f1d1d" strokeWidth={0.7} />
            <text x={88} y={596} textAnchor="middle" fontSize={5.5} fontWeight="700" fill="#fca5a5" fontFamily="var(--font-mono)" pointerEvents="none">PWR</text>
            <circle cx={w - 88} cy={584} r={3.2} fill={ledPinIo2 ? '#38bdf8' : '#172554'} stroke="#1e3a8a" strokeWidth={0.7} />
            <text x={w - 88} y={596} textAnchor="middle" fontSize={5.5} fontWeight="700" fill="#93c5fd" fontFamily="var(--font-mono)" pointerEvents="none">IO2</text>
          </g>
        )}

        {/* ESP32-S3-DevKitC-1 (320×690 — WROOM-1, Onboard WS2812 RGB48 LED, Dual USB-C at bottom!) */}
        {isEspS3 && (
          <g>
            <rect x={0} y={18} width={14} height={h - 36} rx={1.5} fill="#0e1218" stroke="#334155" strokeWidth={0.8} />
            <rect x={w - 14} y={18} width={14} height={h - 36} rx={1.5} fill="#0e1218" stroke="#334155" strokeWidth={0.8} />
            {/* Top PCB Wi-Fi Antenna */}
            <rect x={68} y={10} width={w - 136} height={54} rx={2} fill="#0c1016" stroke="#2d3748" strokeWidth={0.9} />
            <path
              d={`M86,58 V17 H108 V50 H132 V17 H160 V50 H188 V17 H212 V50 H234`}
              fill="none"
              stroke="#eab308"
              strokeWidth={2.2}
              strokeLinecap="square"
            />
            {/* ESP32-S3-WROOM-1 RF Shield */}
            <rect x={66} y={68} width={w - 132} height={164} rx={3} fill="#94a3b8" stroke="#475569" strokeWidth={1.3} />
            <rect x={72} y={74} width={w - 144} height={152} rx={2} fill="#b2becd" stroke="#cbd5e1" strokeWidth={0.6} />
            <text x={w / 2} y={140} textAnchor="middle" fontSize={9.8} fontWeight="700" fill="#0f172a" fontFamily="var(--font-mono)" pointerEvents="none">
              ESP32-S3-WROOM-1
            </text>
            <text x={w / 2} y={158} textAnchor="middle" fontSize={6.8} fontWeight="600" fill="#1e293b" fontFamily="var(--font-mono)" pointerEvents="none">
              N16R8 · DUAL USB-C
            </text>
            {/* Onboard WS2812 RGB LED (GPIO48) */}
            <rect x={w / 2 - 12} y={262} width={24} height={24} rx={2} fill="#f8fafc" stroke="#94a3b8" strokeWidth={1} />
            <circle cx={w / 2} cy={274} r={7.5} fill={ledPinIo2 ? '#22d3ee' : '#334155'} stroke="#0f172a" strokeWidth={0.8} />
            <text x={w / 2} y={298} textAnchor="middle" fontSize={5.8} fontWeight="700" fill="#38bdf8" fontFamily="var(--font-mono)" pointerEvents="none">RGB · IO48</text>
            {/* CP2102N + LDO */}
            <text x={w / 2} y={338} textAnchor="middle" fontSize={8.5} fontWeight="700" fill="#f8fafc" fontFamily="var(--font-mono)" pointerEvents="none">
              ESP32-S3-DevKitC-1
            </text>
            <rect x={w / 2 - 20} y={362} width={40} height={40} rx={2} fill="#0e1218" stroke="#475569" strokeWidth={1} />
            <text x={w / 2} y={385} textAnchor="middle" fontSize={5.8} fontWeight="700" fill="#cbd5e1" fontFamily="var(--font-mono)" pointerEvents="none">CP2102N</text>
            <rect x={w / 2 - 20} y={432} width={40} height={22} rx={2} fill="#0e1218" stroke="#475569" strokeWidth={1} />
            <text x={w / 2} y={446} textAnchor="middle" fontSize={5.5} fontWeight="700" fill="#cbd5e1" fontFamily="var(--font-mono)" pointerEvents="none">LM1117-3.3</text>
            {/* RST & BOOT Switches */}
            <rect x={80} y={564} width={28} height={20} rx={2} fill="#cbd5e1" stroke="#64748b" strokeWidth={0.9} />
            <circle cx={94} cy={574} r={4.6} fill="#1e293b" />
            <text x={94} y={559} textAnchor="middle" fontSize={6} fontWeight="700" fill="#e2e8f0" fontFamily="var(--font-mono)" pointerEvents="none">RST</text>
            <rect x={w - 108} y={564} width={28} height={20} rx={2} fill="#cbd5e1" stroke="#64748b" strokeWidth={0.9} />
            <circle cx={w - 94} cy={574} r={4.6} fill="#1e293b" />
            <text x={w - 94} y={559} textAnchor="middle" fontSize={6} fontWeight="700" fill="#e2e8f0" fontFamily="var(--font-mono)" pointerEvents="none">BOOT</text>
            {/* Dual USB-C Connectors (USB-OTG & UART) */}
            <rect x={82} y={h - 44} width={54} height={46} rx={6} fill="#cbd5e1" stroke="#64748b" strokeWidth={1.2} />
            <rect x={93} y={h - 28} width={32} height={11} rx={4} fill="#1e293b" />
            <text x={109} y={h - 49} textAnchor="middle" fontSize={5.6} fontWeight="700" fill="#cbd5e1" fontFamily="var(--font-mono)" pointerEvents="none">USB</text>
            <rect x={w - 136} y={h - 44} width={54} height={46} rx={6} fill="#cbd5e1" stroke="#64748b" strokeWidth={1.2} />
            <rect x={w - 125} y={h - 28} width={32} height={11} rx={4} fill="#1e293b" />
            <text x={w - 109} y={h - 49} textAnchor="middle" fontSize={5.6} fontWeight="700" fill="#cbd5e1" fontFamily="var(--font-mono)" pointerEvents="none">UART</text>
          </g>
        )}

        {/* ESP32-C3 SUPERMINI (240×300 — Top USB-C, BOOT/RST, bare QFN-32 ESP32-C3, Bottom Red Ceramic Antenna!) */}
        {isEspC3 && (
          <g>
            {/* Top USB-C Connector */}
            <rect x={w / 2 - 28} y={-2} width={56} height={44} rx={6} fill="#cbd5e1" stroke="#64748b" strokeWidth={1.2} />
            <rect x={w / 2 - 18} y={8} width={36} height={12} rx={4} fill="#1e293b" />
            <rect x={w / 2 - 10} y={12} width={20} height={4} fill="#eab308" opacity={0.85} />
            {/* Tiny BOOT & RST micro-switches */}
            <rect x={68} y={62} width={22} height={16} rx={2} fill="#cbd5e1" stroke="#64748b" strokeWidth={0.8} />
            <circle cx={79} cy={70} r={3.6} fill="#1e293b" />
            <text x={79} y={87} textAnchor="middle" fontSize={5.2} fontWeight="700" fill="#cbd5e1" fontFamily="var(--font-mono)" pointerEvents="none">BOOT</text>
            <rect x={w - 90} y={62} width={22} height={16} rx={2} fill="#cbd5e1" stroke="#64748b" strokeWidth={0.8} />
            <circle cx={w - 79} cy={70} r={3.6} fill="#1e293b" />
            <text x={w - 79} y={87} textAnchor="middle" fontSize={5.2} fontWeight="700" fill="#cbd5e1" fontFamily="var(--font-mono)" pointerEvents="none">RST</text>
            {/* Bare QFN-32 ESP32-C3 Chip + 40MHz Crystal */}
            <rect x={w / 2 - 30} y={114} width={60} height={60} rx={2.5} fill="#0e1218" stroke="#475569" strokeWidth={1.2} />
            <circle cx={w / 2 - 22} cy={122} r={2} fill="#94a3b8" />
            <text x={w / 2} y={142} textAnchor="middle" fontSize={7.8} fontWeight="700" fill="#e2e8f0" fontFamily="var(--font-mono)" pointerEvents="none">
              ESP32-C3
            </text>
            <text x={w / 2} y={155} textAnchor="middle" fontSize={5.4} fill="#94a3b8" fontFamily="var(--font-mono)" pointerEvents="none">
              RISC-V 160MHz
            </text>
            <rect x={w / 2 - 14} y={184} width={28} height={14} rx={2} fill="#d8dee9" stroke="#64748b" strokeWidth={0.8} />
            <text x={w / 2} y={193.5} textAnchor="middle" fontSize={5} fontWeight="700" fill="#1e293b" fontFamily="var(--font-mono)" pointerEvents="none">40M</text>
            {/* PWR (red) & IO8 (blue) LEDs */}
            <circle cx={78} cy={210} r={3} fill={isPowered ? '#ef4444' : '#374151'} />
            <circle cx={w - 78} cy={210} r={3} fill={ledPinIo2 ? '#38bdf8' : '#172554'} />
            <text x={w / 2} y={226} textAnchor="middle" fontSize={6.8} fontWeight="700" fill="#f8fafc" fontFamily="var(--font-mono)" pointerEvents="none">
              ESP32-C3 SuperMini
            </text>
            {/* Iconic Bottom Red 2.4GHz Ceramic Chip Antenna */}
            <rect x={w / 2 - 36} y={h - 40} width={72} height={24} rx={2} fill="#dc2626" stroke="#f87171" strokeWidth={1} />
            <rect x={w / 2 - 32} y={h - 36} width={10} height={16} rx={1} fill="#cbd5e1" />
            <rect x={w / 2 + 22} y={h - 36} width={10} height={16} rx={1} fill="#cbd5e1" />
            <text x={w / 2} y={h - 25.5} textAnchor="middle" fontSize={5.5} fontWeight="700" fill="#fef2f2" fontFamily="var(--font-mono)" pointerEvents="none">2.4G ANT</text>
          </g>
        )}

        {/* ESP8266 NODEMCU V3 LOLIN (300×500 — ESP-12E at Top, CH340G, RST/FLASH, Micro-USB at Bottom) */}
        {isEsp8266 && (
          <g>
            <rect x={0} y={22} width={14} height={h - 44} rx={1.5} fill="#0e1218" stroke="#334155" strokeWidth={0.8} />
            <rect x={w - 14} y={22} width={14} height={h - 44} rx={1.5} fill="#0e1218" stroke="#334155" strokeWidth={0.8} />
            {/* Top ESP-12E PCB Meander Antenna */}
            <rect x={70} y={12} width={w - 140} height={46} rx={2} fill="#0c1016" stroke="#2d3748" strokeWidth={0.9} />
            <path
              d="M84,52 V18 H108 V46 H132 V18 H156 V46 H180 V18 H204 V46 H218"
              fill="none"
              stroke="#eab308"
              strokeWidth={2}
              strokeLinecap="square"
            />
            {/* ESP-12E Brushed Nickel Shield */}
            <rect x={68} y={62} width={w - 136} height={124} rx={3} fill="#94a3b8" stroke="#475569" strokeWidth={1.3} />
            <rect x={74} y={68} width={w - 148} height={112} rx={2} fill="#b2becd" stroke="#cbd5e1" strokeWidth={0.6} />
            <text x={w / 2} y={118} textAnchor="middle" fontSize={9.5} fontWeight="700" fill="#0f172a" fontFamily="var(--font-mono)" pointerEvents="none">
              ESP-12E · 8266
            </text>
            <text x={w / 2} y={134} textAnchor="middle" fontSize={6.5} fontWeight="600" fill="#1e293b" fontFamily="var(--font-mono)" pointerEvents="none">
              80MHz · Wi-Fi · 4MB
            </text>
            {/* CH340G SOIC-16 USB-UART */}
            <text x={w / 2} y={214} textAnchor="middle" fontSize={8.2} fontWeight="700" fill="#f8fafc" fontFamily="var(--font-mono)" pointerEvents="none">
              NodeMCU v3 · LoLin
            </text>
            <rect x={w / 2 - 20} y={236} width={40} height={68} rx={2} fill="#0e1218" stroke="#475569" strokeWidth={1} />
            <text x={w / 2} y={273} textAnchor="middle" fontSize={6.5} fontWeight="700" fill="#cbd5e1" fontFamily="var(--font-mono)" pointerEvents="none">CH340G</text>
            {/* AMS1117-3.3 */}
            <rect x={w / 2 - 18} y={334} width={36} height={22} rx={2} fill="#0e1218" stroke="#475569" strokeWidth={1} />
            <text x={w / 2} y={348} textAnchor="middle" fontSize={5.4} fontWeight="700" fill="#cbd5e1" fontFamily="var(--font-mono)" pointerEvents="none">AMS1117</text>
            {/* RST & FLASH buttons */}
            <rect x={72} y={418} width={26} height={18} rx={2} fill="#cbd5e1" stroke="#64748b" strokeWidth={0.9} />
            <circle cx={85} cy={427} r={4.2} fill="#1e293b" />
            <text x={85} y={413} textAnchor="middle" fontSize={5.6} fontWeight="700" fill="#e2e8f0" fontFamily="var(--font-mono)" pointerEvents="none">RST</text>
            <rect x={w - 98} y={418} width={26} height={18} rx={2} fill="#cbd5e1" stroke="#64748b" strokeWidth={0.9} />
            <circle cx={w - 85} cy={427} r={4.2} fill="#1e293b" />
            <text x={w - 85} y={413} textAnchor="middle" fontSize={5.6} fontWeight="700" fill="#e2e8f0" fontFamily="var(--font-mono)" pointerEvents="none">FLASH</text>
            {/* Bottom Micro-USB */}
            <rect x={w / 2 - 24} y={h - 36} width={48} height={38} rx={2} fill="#cbd5e1" stroke="#64748b" strokeWidth={1.1} />
            <rect x={w / 2 - 15} y={h - 24} width={30} height={10} rx={1} fill="#1e293b" />
            {/* Blue LED on D4 */}
            <circle cx={w - 84} cy={172} r={3.2} fill={ledPinIo2 ? '#38bdf8' : '#172554'} stroke="#1e3a8a" strokeWidth={0.7} />
          </g>
        )}

        {/* RASPBERRY PI PICO / PICO W (270×640 — Authentic green PCB, Top Micro-USB, BOOTSEL, 45° RP2040, CYW43439/SWD) */}
        {isPico && (
          <g>
            {/* Top Micro-USB Port */}
            <rect x={w / 2 - 28} y={-2} width={56} height={38} rx={2} fill="#cbd5e1" stroke="#64748b" strokeWidth={1.2} />
            <rect x={w / 2 - 18} y={6} width={36} height={10} rx={1} fill="#1e293b" />
            {/* Onboard Green LED left of USB (authentic Pico position) */}
            <circle cx={82} cy={46} r={3.6} fill={ledPinIo2 ? '#4ade80' : '#064e3b'} stroke="#0b0f14" strokeWidth={0.6} />
            <text x={82} y={59} textAnchor="middle" fontSize={5.5} fill="#86efac" fontFamily="var(--font-mono)" pointerEvents="none">LED</text>
            {/* White BOOTSEL tactile switch */}
            <rect x={w / 2 - 24} y={118} width={48} height={30} rx={3} fill="#f8fafc" stroke="#94a3b8" strokeWidth={1} />
            <circle cx={w / 2} cy={133} r={6.5} fill="#cbd5e1" stroke="#64748b" strokeWidth={0.8} />
            <text x={w / 2} y={112} textAnchor="middle" fontSize={6.2} fontWeight="700" fill="#d1fae5" fontFamily="var(--font-mono)" pointerEvents="none">BOOTSEL</text>
            {/* Center 45° RP2040 QFN-56 */}
            <g transform={`translate(${w / 2}, 290) rotate(45)`}>
              <rect x={-40} y={-40} width={80} height={80} rx={3} fill="none" stroke="#94a3b8" strokeDasharray="3 2" strokeWidth={1.2} />
              <rect x={-36} y={-36} width={72} height={72} rx={3} fill="#11151c" stroke="#475569" strokeWidth={1.1} />
              <circle cx={-24} cy={-24} r={2} fill="#64748b" />
            </g>
            <text x={w / 2} y={288} textAnchor="middle" fontSize={8.5} fontWeight="700" fill="#e2e8f0" fontFamily="var(--font-mono)" pointerEvents="none">
              RP2040
            </text>
            <text x={w / 2} y={300} textAnchor="middle" fontSize={5.4} fill="#94a3b8" fontFamily="var(--font-mono)" pointerEvents="none">
              SC0915 Dual M0+
            </text>
            {/* 12MHz Crystal */}
            <rect x={w / 2 - 14} y={362} width={28} height={14} rx={2} fill="#d8dee9" stroke="#64748b" strokeWidth={0.8} />
            {/* Optional CYW43439 RF Shield + Triangular PCB Antenna on Pico W */}
            {t.includes('pico-w') ? (
              <g>
                <rect x={w / 2 - 38} y={406} width={76} height={82} rx={2} fill="#94a3b8" stroke="#64748b" strokeWidth={1.1} />
                <text x={w / 2} y={450} textAnchor="middle" fontSize={6.8} fontWeight="700" fill="#0f172a" fontFamily="var(--font-mono)" pointerEvents="none">CYW43439</text>
                {/* Iconic triangular copper PCB Wi-Fi antenna at bottom of Pico W */}
                <polygon
                  points={`${w / 2},594 ${w / 2 - 34},536 ${w / 2 + 34},536`}
                  fill="none"
                  stroke="#eab308"
                  strokeWidth={2}
                />
                <line x1={w / 2} y1={594} x2={w / 2} y2={548} stroke="#eab308" strokeWidth={1.8} />
              </g>
            ) : (
              /* 3-pin SWD Debug Header at bottom of standard Pico */
              <g transform={`translate(${w / 2 - 22}, ${h - 46})`}>
                <rect x={-4} y={-4} width={52} height={24} rx={2} fill="#0b3b22" stroke="#22c55e" strokeOpacity={0.35} strokeWidth={0.8} />
                {[0, 1, 2].map((i) => (
                  <circle key={i} cx={6 + i * 16} cy={8} r={3.2} fill="#0b0f14" stroke="#eab308" strokeWidth={1.4} />
                ))}
                <text x={22} y={-8} textAnchor="middle" fontSize={5.5} fill="#d1fae5" fontFamily="var(--font-mono)" pointerEvents="none">DEBUG SWD</text>
              </g>
            )}
            <text x={w / 2} y={t.includes('pico-w') ? 516 : 510} textAnchor="middle" fontSize={8} fontWeight="700" fill="#f8fafc" fontFamily="var(--font-mono)" pointerEvents="none">
              {t.includes('pico-w') ? 'RPi PICO W · SC0918' : 'RPi PICO · SC0915'}
            </text>
          </g>
        )}

        {/* STM32 BLUEPILL (270×640) / BLACKPILL (260×640) */}
        {(isBluepill || isBlackpill) && (
          <g>
            {/* Top USB Port (USB-C on Black Pill, Micro-USB on Blue Pill) */}
            <rect x={w / 2 - 25} y={-2} width={50} height={34} rx={isBlackpill ? 7 : 2} fill="#cbd5e1" stroke="#64748b" strokeWidth={1.2} />
            <rect x={w / 2 - 15} y={6} width={30} height={10} rx={isBlackpill ? 4 : 1} fill="#1e293b" />
            {/* 8MHz/25MHz Main Crystal + 32.768kHz RTC Crystal */}
            <rect x={w / 2 - 16} y={142} width={32} height={14} rx={5} fill="#d8dee9" stroke="#64748b" strokeWidth={0.9} />
            <rect x={w / 2 - 12} y={168} width={24} height={9} rx={4} fill="#cbd5e1" stroke="#64748b" strokeWidth={0.8} />
            {/* Center 45° STM32 LQFP-48 / UFQFPN-48 */}
            <g transform={`translate(${w / 2}, ${h * 0.45}) rotate(45)`}>
              <rect x={-35} y={-35} width={70} height={70} rx={2} fill="none" stroke="#94a3b8" strokeDasharray="3 2" strokeWidth={1.3} />
              <rect x={-31} y={-31} width={62} height={62} rx={2} fill="#11151c" stroke="#475569" strokeWidth={1.1} />
              <circle cx={-22} cy={-22} r={2} fill="#64748b" />
            </g>
            <text x={w / 2} y={h * 0.45 + 3} textAnchor="middle" fontSize={6} fontWeight="700" fill="#cbd5e1" fontFamily="var(--font-mono)" pointerEvents="none">
              {isBlackpill ? 'STM32F411CEU6' : 'STM32F103C8T6'}
            </text>
            {/* Controls: Black Pill = NRST / BOOT0 / KEY buttons; Blue Pill = Yellow BOOT0/BOOT1 Jumpers + RESET */}
            {isBlackpill ? (
              <g>
                <rect x={w / 2 - 36} y={404} width={22} height={18} rx={2} fill="#cbd5e1" stroke="#64748b" />
                <circle cx={w / 2 - 25} cy={413} r={4} fill="#1e293b" />
                <text x={w / 2 - 25} y={399} textAnchor="middle" fontSize={5} fill="#cbd5e1" fontFamily="var(--font-mono)" pointerEvents="none">NRST</text>
                <rect x={w / 2 + 14} y={404} width={22} height={18} rx={2} fill="#cbd5e1" stroke="#64748b" />
                <circle cx={w / 2 + 25} cy={413} r={4} fill="#1e293b" />
                <text x={w / 2 + 25} y={399} textAnchor="middle" fontSize={5} fill="#cbd5e1" fontFamily="var(--font-mono)" pointerEvents="none">BOOT0</text>
                <rect x={w / 2 - 11} y={448} width={22} height={18} rx={2} fill="#cbd5e1" stroke="#64748b" />
                <circle cx={w / 2} cy={457} r={4} fill="#1e293b" />
                <text x={w / 2} y={477} textAnchor="middle" fontSize={5} fill="#cbd5e1" fontFamily="var(--font-mono)" pointerEvents="none">KEY·PA0</text>
              </g>
            ) : (
              <g>
                {/* Iconic Dual Yellow BOOT0 & BOOT1 Jumper Blocks */}
                <rect x={w / 2 - 28} y={394} width={56} height={18} rx={2} fill="#eab308" stroke="#854d0e" strokeWidth={0.9} />
                <text x={w / 2} y={406} textAnchor="middle" fontSize={5.4} fontWeight="700" fill="#422006" fontFamily="var(--font-mono)" pointerEvents="none">BOOT0</text>
                <rect x={w / 2 - 28} y={420} width={56} height={18} rx={2} fill="#eab308" stroke="#854d0e" strokeWidth={0.9} />
                <text x={w / 2} y={432} textAnchor="middle" fontSize={5.4} fontWeight="700" fill="#422006" fontFamily="var(--font-mono)" pointerEvents="none">BOOT1</text>
                {/* Reset Button */}
                <rect x={w / 2 - 12} y={456} width={24} height={20} rx={2} fill="#cbd5e1" stroke="#64748b" />
                <circle cx={w / 2} cy={466} r={4.5} fill="#1e293b" />
                <text x={w / 2} y={488} textAnchor="middle" fontSize={5.2} fill="#cbd5e1" fontFamily="var(--font-mono)" pointerEvents="none">RESET</text>
              </g>
            )}
            {/* PWR & PC13 LEDs */}
            <circle cx={w / 2 - 26} cy={88} r={3.4} fill={isPowered ? '#ef4444' : '#374151'} />
            <text x={w / 2 - 26} y={100} textAnchor="middle" fontSize={5} fill="#fca5a5" fontFamily="var(--font-mono)" pointerEvents="none">PWR</text>
            <circle cx={w / 2 + 26} cy={88} r={3.4} fill={ledPinIo2 ? (isBlackpill ? '#38bdf8' : '#22c55e') : '#064e3b'} />
            <text x={w / 2 + 26} y={100} textAnchor="middle" fontSize={5} fill="#93c5fd" fontFamily="var(--font-mono)" pointerEvents="none">PC13</text>
            {/* 4-Pin SWD Bottom Header */}
            <g transform={`translate(${w / 2 - 26}, ${h - 40})`}>
              <rect x={-4} y={-4} width={60} height={24} rx={2} fill="#0e1218" stroke="#475569" strokeWidth={0.8} />
              {[0, 1, 2, 3].map((i) => (
                <circle key={i} cx={6 + i * 14} cy={8} r={2.8} fill="#0b0f14" stroke="#eab308" strokeWidth={1.3} />
              ))}
              <text x={26} y={-8} textAnchor="middle" fontSize={5.2} fill="#cbd5e1" fontFamily="var(--font-mono)" pointerEvents="none">SWD · ST-LINK</text>
            </g>
            <text x={w / 2} y={548} textAnchor="middle" fontSize={7.5} fontWeight="700" fill="#f8fafc" fontFamily="var(--font-mono)" pointerEvents="none">
              {isBlackpill ? 'STM32F411 · BLACK PILL' : 'STM32F103C8T6 · BLUE PILL'}
            </text>
          </g>
        )}

        {/* TEENSY 4.1 (Authentic PJRC elongated 760x230 green PCB: left Micro-USB, center MIMXRT1062 BGA + Flash + PHY + PGM button, right microSD) */}
        {isTeensy && (
          <g>
            {/* Left-edge Micro-USB Port (completely clear of top/bottom 24-pin headers) */}
            <rect x={-4} y={h / 2 - 28} width={44} height={56} rx={2.5} fill="#cbd5e1" stroke="#64748b" strokeWidth={1.3} />
            <rect x={0} y={h / 2 - 20} width={28} height={40} rx={1.5} fill="#94a3b8" />
            <rect x={4} y={h / 2 - 12} width={14} height={24} rx={1} fill="#1e293b" />
            <rect x={6} y={h / 2 - 6} width={8} height={12} fill="#eab308" opacity={0.85} />
            {/* 5-pin USB Host inner header */}
            <g transform={`translate(76, ${h / 2 - 32})`}>
              <rect x={-3} y={-3} width={14} height={66} rx={1.5} fill="#0b3b22" stroke="#22c55e" strokeOpacity={0.35} strokeWidth={0.7} />
              {[0, 1, 2, 3, 4].map((i) => (
                <circle key={i} cx={4} cy={5 + i * 13} r={2.8} fill="#0b0f14" stroke="#eab308" strokeWidth={1.3} />
              ))}
            </g>
            {/* Orange D13 LED & Power regulator */}
            <rect x={110} y={h / 2 - 40} width={18} height={12} rx={1} fill="#11151c" stroke="#475569" strokeWidth={0.7} />
            <circle cx={119} cy={h / 2 + 24} r={3.6} fill={ledPinD13 ? '#f97316' : '#431407'} stroke="#0b0f14" strokeWidth={0.7} />
            <text x={119} y={h / 2 + 37} textAnchor="middle" fontSize={5.5} fill="#fed7aa" fontFamily="var(--font-mono)" pointerEvents="none">L13</text>
            {/* W25Q64JV 8MB QSPI Flash + 24MHz Crystal */}
            <rect x={152} y={h / 2 - 28} width={36} height={26} rx={2} fill="#11151c" stroke="#475569" strokeWidth={0.9} />
            <text x={170} y={h / 2 - 13} textAnchor="middle" fontSize={5.2} fontWeight="700" fill="#94a3b8" fontFamily="var(--font-mono)" pointerEvents="none">8MB QSPI</text>
            <rect x={156} y={h / 2 + 12} width={28} height={16} rx={2} fill="#d8dee9" stroke="#64748b" strokeWidth={0.9} />
            <text x={170} y={h / 2 + 22.5} textAnchor="middle" fontSize={5.2} fontWeight="700" fill="#1e293b" fontFamily="var(--font-mono)" pointerEvents="none">24MHz</text>
            {/* Center NXP MIMXRT1062 ARM Cortex-M7 BGA-196 */}
            <rect x={256} y={h / 2 - 54} width={108} height={108} rx={3} fill="#0e1218" stroke="#475569" strokeWidth={1.4} />
            <rect x={264} y={h / 2 - 46} width={92} height={92} rx={2} fill="#151b24" stroke="#334155" strokeWidth={0.7} />
            <circle cx={271} cy={h / 2 - 39} r={2.2} fill="#94a3b8" />
            <text x={310} y={h / 2 - 8} textAnchor="middle" fontSize={8.5} fontWeight="700" fill="#e2e8f0" fontFamily="var(--font-mono)" pointerEvents="none">
              NXP MIMXRT1062
            </text>
            <text x={310} y={h / 2 + 6} textAnchor="middle" fontSize={6.5} fill="#94a3b8" fontFamily="var(--font-mono)" pointerEvents="none">
              ARM Cortex-M7 · 600MHz
            </text>
            <text x={310} y={h / 2 + 20} textAnchor="middle" fontSize={5.8} fill="#64748b" fontFamily="var(--font-mono)" pointerEvents="none">
              1MB RAM · 8MB FLASH
            </text>
            {/* Ethernet PHY DP83825I + 2x3 Ethernet Header */}
            <rect x={392} y={h / 2 - 38} width={34} height={34} rx={2} fill="#11151c" stroke="#475569" strokeWidth={0.9} />
            <text x={409} y={h / 2 - 19} textAnchor="middle" fontSize={5.2} fill="#94a3b8" fontFamily="var(--font-mono)" pointerEvents="none">ETH PHY</text>
            <g transform={`translate(394, ${h / 2 + 12})`}>
              {[0, 1, 2].map((c) =>
                [0, 1].map((r) => (
                  <circle key={`${c}-${r}`} cx={4 + c * 11} cy={4 + r * 11} r={2.6} fill="#0b0f14" stroke="#eab308" strokeWidth={1.2} />
                )),
              )}
            </g>
            {/* MKL02Z32 Bootloader IC */}
            <rect x={456} y={h / 2 - 18} width={28} height={28} rx={2} fill="#11151c" stroke="#475569" strokeWidth={0.9} />
            <text x={470} y={h / 2 - 2} textAnchor="middle" fontSize={5} fill="#94a3b8" fontFamily="var(--font-mono)" pointerEvents="none">MKL02</text>
            {/* White Program (PGM) Tactile Pushbutton */}
            <rect x={516} y={h / 2 - 16} width={34} height={32} rx={3} fill="#e2e8f0" stroke="#64748b" strokeWidth={1.1} />
            <circle cx={533} cy={h / 2} r={8.5} fill="#f8fafc" stroke="#94a3b8" strokeWidth={1} />
            <text x={533} y={h / 2 + 27} textAnchor="middle" fontSize={5.8} fontWeight="700" fill="#d1fae5" fontFamily="var(--font-mono)" pointerEvents="none">PGM</text>
            {/* Board Title Silkscreen */}
            <text x={533} y={h / 2 - 28} textAnchor="middle" fontSize={8} fontWeight="700" fill="#f8fafc" fontFamily="var(--font-mono)" pointerEvents="none">
              TEENSY 4.1 · PJRC
            </text>
            {/* Right-edge Brushed Steel microSD SDIO Card Socket */}
            <rect x={w - 134} y={h / 2 - 52} width={132} height={104} rx={3} fill="#cbd5e1" stroke="#64748b" strokeWidth={1.3} />
            <rect x={w - 122} y={h / 2 - 42} width={108} height={84} rx={2} fill="#dde4ee" stroke="#94a3b8" strokeWidth={0.8} />
            <rect x={w - 14} y={h / 2 - 34} width={14} height={68} rx={1} fill="#334155" />
            <text x={w - 72} y={h / 2 - 2} textAnchor="middle" fontSize={7.5} fontWeight="700" fill="#1e293b" fontFamily="var(--font-mono)" pointerEvents="none">
              microSD SDIO
            </text>
            <text x={w - 72} y={h / 2 + 11} textAnchor="middle" fontSize={5.8} fill="#475569" fontFamily="var(--font-mono)" pointerEvents="none">
              4-BIT PUSH-PUSH
            </text>
          </g>
        )}

        {/* ARDUINO PRO MINI 3.3V (440×230 — Left 6-pin FTDI Header, 45° ATmega328P-AU, Reset Button) */}
        {isPromini && (
          <g>
            {/* Left-edge 6-pin FTDI Programming Header (BLK/GND/VCC/RXI/TXO/GRN) */}
            <g transform={`translate(18, ${h / 2 - 48})`}>
              <rect x={-4} y={-4} width={22} height={104} rx={2} fill="#0e1218" stroke="#334155" strokeWidth={0.9} />
              {[0, 1, 2, 3, 4, 5].map((i) => (
                <circle key={i} cx={7} cy={8 + i * 16} r={3} fill="#0b0f14" stroke="#eab308" strokeWidth={1.3} />
              ))}
              <text x={22} y={50} fontSize={5.2} fill="#cbd5e1" fontFamily="var(--font-mono)" pointerEvents="none">FTDI</text>
            </g>
            {/* 45° ATmega328P-AU */}
            <g transform={`translate(${w * 0.48}, ${h * 0.5}) rotate(45)`}>
              <rect x={-26} y={-26} width={52} height={52} rx={2} fill="none" stroke="#94a3b8" strokeDasharray="3 2" strokeWidth={1.2} />
              <rect x={-22} y={-22} width={44} height={44} rx={2} fill="#11151c" stroke="#475569" strokeWidth={1.1} />
              <circle cx={-15} cy={-15} r={1.8} fill="#64748b" />
            </g>
            {/* Reset tactile button */}
            <rect x={314} y={h / 2 - 11} width={22} height={22} rx={2} fill="#cbd5e1" stroke="#64748b" />
            <circle cx={325} cy={h / 2} r={5} fill="#f8fafc" stroke="#94a3b8" />
            {/* Status LEDs */}
            <circle cx={96} cy={h / 2 - 18} r={3} fill={isPowered ? '#22c55e' : '#1f2937'} />
            <circle cx={96} cy={h / 2 + 18} r={3} fill={ledPinD13 ? '#f59e0b' : '#422006'} />
            <text x={w * 0.48} y={h - 32} textAnchor="middle" fontSize={7.8} fontWeight="700" fill="#f8fafc" fontFamily="var(--font-mono)" pointerEvents="none">
              ARDUINO PRO MINI · 3.3V 8MHz
            </text>
          </g>
        )}

        {/* DIP MCU CHIPS (ATtiny85 DIP-8 / AT89C51 DIP-40 — metallic side leads aligned to pins + top U-notch) */}
        {isDipChip && (
          <g>
            {/* Metallic silver DIP legs aligned to pin rows */}
            {def.pins.map((p) => (
              <rect
                key={`leg-${p.id}`}
                x={p.x <= 10 ? 0 : w - 18}
                y={p.y - 4.5}
                width={18}
                height={9}
                rx={1}
                fill="#cbd5e1"
                stroke="#64748b"
                strokeWidth={0.7}
              />
            ))}
            <rect x={16} y={10} width={w - 32} height={h - 20} rx={3} fill="#11151c" stroke="#475569" strokeWidth={1.4} />
            <path d={`M${w / 2 - 11},10 A11,11 0 0,0 ${w / 2 + 11},10`} fill="#0b0f14" stroke="#64748b" strokeWidth={1} />
            <circle cx={32} cy={26} r={3.2} fill="#64748b" />
            <text x={w / 2} y={h / 2 - 2} textAnchor="middle" fontSize={9} fontWeight="700" fill="#e2e8f0" fontFamily="var(--font-mono)" pointerEvents="none">
              {t === 'attiny85' ? 'ATtiny85-20PU' : 'AT89C51'}
            </text>
            <text x={w / 2} y={h / 2 + 12} textAnchor="middle" fontSize={6.2} fill="#94a3b8" fontFamily="var(--font-mono)" pointerEvents="none">
              {t === 'attiny85' ? 'DIP-8 · 8MHz' : 'DIP-40 · 8051'}
            </text>
          </g>
        )}

        {/* Fallback Generic MCU Silicon */}
        {!isUno && !isLeonardo && !isMega && !isNano && !isPromini && !isEsp32 && !isEspS3 && !isEspC3 && !isEsp8266 && !isPico && !isBluepill && !isBlackpill && !isTeensy && !isDipChip && (
          <g>
            <rect x={w / 2 - 22} y={h / 2 - 22} width={44} height={44} rx={2} fill="#11151c" stroke="#334155" strokeWidth={1} />
            <circle cx={w / 2 - 14} cy={h / 2 - 14} r={2} fill="#64748b" />
            <text x={w / 2} y={h - 14} textAnchor="middle" fontSize={9} fontWeight="700" fill="#f8fafc" fontFamily="var(--font-mono)" pointerEvents="none">
              {chipLabel}
            </text>
            <circle cx={w - 20} cy={22} r={3} fill={isPowered ? '#22c55e' : '#1f2937'} />
          </g>
        )}
      </g>
    );
  }

  // 3. RESISTOR (Real 4-Band Color Code — label strictly within bounds)
  if (t === 'resistor') {
    const ohms = Number(part.attrs.resistanceOhm ?? part.attrs.resistance ?? 1000);
    const [b1, b2, b3, b4] = computeResistorBands(ohms);
    return (
      <g>
        <line x1={8} y1={h / 2} x2={w - 8} y2={h / 2} stroke="#cbd5e1" strokeWidth={2.5} />
        <rect x={20} y={h / 2 - 8} width={w - 40} height={16} rx={5} fill="#d6b48c" stroke="#9b7850" strokeWidth={1} />
        <rect x={26} y={h / 2 - 8} width={4} height={16} fill={b1} />
        <rect x={33} y={h / 2 - 8} width={4} height={16} fill={b2} />
        <rect x={40} y={h / 2 - 8} width={4} height={16} fill={b3} />
        <rect x={w - 30} y={h / 2 - 8} width={4} height={16} fill={b4} />
        <text x={w / 2} y={h - 1.5} textAnchor="middle" fontSize={6.5} fill="#cbd5e1" fontFamily="var(--font-mono)" pointerEvents="none">
          {formatOhms(ohms)}
        </text>
      </g>
    );
  }

  // 4. CAPACITORS & DIODES
  if (t.startsWith('capacitor')) {
    const isElec = t.includes('electrolytic');
    return (
      <g>
        <line x1={8} y1={h / 2} x2={w - 8} y2={h / 2} stroke="#cbd5e1" strokeWidth={2} />
        {isElec ? (
          <>
            <circle cx={w / 2} cy={h / 2} r={14} fill="#1e3a8a" stroke="#60a5fa" strokeWidth={1.2} />
            <path d={`M${w / 2 + 4},${h / 2 - 13} A14,14 0 0,1 ${w / 2 + 4},${h / 2 + 13} Z`} fill="#cbd5e1" opacity={0.85} />
            <text x={w / 2 - 7} y={h / 2 + 3} fontSize={10} fontWeight="700" fill="#f8fafc">+</text>
          </>
        ) : (
          <ellipse cx={w / 2} cy={h / 2} rx={10} ry={12} fill="#d97706" stroke="#b45309" strokeWidth={1.2} />
        )}
      </g>
    );
  }

  if (t.includes('diode')) {
    const isZener = t.includes('zener');
    return (
      <g>
        <line x1={8} y1={h / 2} x2={w - 8} y2={h / 2} stroke="#cbd5e1" strokeWidth={2} />
        <rect x={16} y={h / 2 - 6} width={w - 32} height={12} rx={2} fill={isZener ? '#b91c1c' : '#1e293b'} stroke="#475569" />
        <rect x={w - 24} y={h / 2 - 6} width={4} height={12} fill="#e2e8f0" />
        <text x={w / 2} y={h - 2} textAnchor="middle" fontSize={5.5} fontWeight="700" fill="#cbd5e1" fontFamily="var(--font-mono)">
          {isZener ? '1N4733A 5.1V' : '1N4148'}
        </text>
      </g>
    );
  }

  // 5. LED & LED RGB (Real Brightness + Pin-Aligned Leads + Non-Blocking Glow)
  if (t === 'led' || t === 'led-rgb') {
    const isRgb = t === 'led-rgb';
    const colorName = String(part.attrs.color ?? 'red').toLowerCase();
    const leds = visual?.leds ?? [];
    const ledInfo = leds[0];
    const burned = ledInfo?.burned || visual?.smoke;
    let bright = burned ? 0 : (ledInfo?.brightness ?? 0);
    let fillHex = burned ? '#292524' : (LED_HEX[colorName] ?? '#ef4444');
    if (isRgb && !burned) {
      const rB = leds[0]?.brightness ?? 0;
      const gB = leds[1]?.brightness ?? 0;
      const bB = leds[2]?.brightness ?? 0;
      bright = Math.max(rB, gB, bB);
      if (bright > 0.02) {
        const rr = Math.round(Math.min(255, rB * 255));
        const gg = Math.round(Math.min(255, gB * 255));
        const bb = Math.round(Math.min(255, bB * 255));
        fillHex = `rgb(${rr},${gg},${bb})`;
      } else {
        fillHex = '#cbd5e1';
      }
    }
    const domeCy = h * 0.62;
    const domeR = isRgb ? 14 : 12.5;
    return (
      <g>
        {/* Metallic leads going straight to actual top pin coordinates */}
        {isRgb ? (
          <>
            <line x1={10} y1={0} x2={w / 2 - 9} y2={domeCy - 4} stroke="#94a3b8" strokeWidth={2} />
            <line x1={30} y1={0} x2={w / 2 - 3} y2={domeCy - 4} stroke="#94a3b8" strokeWidth={2} />
            <line x1={50} y1={0} x2={w / 2 + 3} y2={domeCy - 4} stroke="#94a3b8" strokeWidth={2} />
            <line x1={70} y1={0} x2={w / 2 + 9} y2={domeCy - 4} stroke="#94a3b8" strokeWidth={2} />
          </>
        ) : (
          <>
            <line x1={10} y1={0} x2={w / 2 - 6} y2={domeCy - 4} stroke="#94a3b8" strokeWidth={2.2} />
            <line x1={50} y1={0} x2={w / 2 + 6} y2={domeCy - 4} stroke="#94a3b8" strokeWidth={2.2} />
          </>
        )}
        {bright > 0.05 && (
          <circle
            cx={w / 2}
            cy={domeCy}
            r={domeR + 5 + bright * 7}
            fill={fillHex}
            opacity={0.2 * bright}
            pointerEvents="none"
          />
        )}
        <circle
          cx={w / 2}
          cy={domeCy}
          r={domeR}
          fill={fillHex}
          fillOpacity={burned ? 0.9 : 0.28 + bright * 0.72}
          stroke={burned ? '#ef4444' : fillHex}
          strokeWidth={1.6}
        />
        <circle cx={w / 2 - 4} cy={domeCy - 4} r={3} fill="#ffffff" fillOpacity={burned ? 0.08 : 0.35 + bright * 0.4} pointerEvents="none" />
        {burned && (
          <g pointerEvents="none">
            <path d={`M${w / 2 - 5},${domeCy - 5} L${w / 2 + 4},${domeCy + 4} M${w / 2 + 4},${domeCy - 5} L${w / 2 - 5},${domeCy + 4}`} stroke="#ef4444" strokeWidth={1.8} />
            <path d={`M${w / 2},${domeCy - 14} Q${w / 2 - 6},${domeCy - 22} ${w / 2 + 2},${domeCy - 30}`} fill="none" stroke="#9ca3af" strokeWidth={2} strokeDasharray="3 2" />
          </g>
        )}
      </g>
    );
  }

  // 6. NEOPIXEL STRIP / RING / MATRIX
  if (t.startsWith('neopixel')) {
    const leds = visual?.leds ?? [];
    if (t.includes('ring')) {
      const count = 16;
      const cx = w / 2;
      const cy = h / 2;
      const r = Math.min(w, h) * 0.36;
      return (
        <g>
          <circle cx={cx} cy={cy} r={r + 10} fill="#141920" stroke="#334155" strokeWidth={1.5} />
          <circle cx={cx} cy={cy} r={r - 10} fill="#0b0f14" stroke="#334155" strokeWidth={1} />
          {Array.from({ length: count }, (_, i) => {
            const ang = (i / count) * Math.PI * 2 - Math.PI / 2;
            const lx = cx + Math.cos(ang) * r;
            const ly = cy + Math.sin(ang) * r;
            const l = leds[i];
            const lit = l && l.brightness > 0.02;
            return (
              <g key={i} transform={`translate(${lx},${ly}) rotate(${(ang * 180) / Math.PI + 90})`}>
                <rect x={-4.5} y={-4.5} width={9} height={9} rx={1} fill="#e2e8f0" stroke="#475569" strokeWidth={0.7} />
                <circle cx={0} cy={0} r={3.4} fill={lit ? boostLedCssColor(l.color) : '#1e293b'} />
              </g>
            );
          })}
        </g>
      );
    }
    const count = t.includes('matrix') ? 64 : t.includes('strip') ? 8 : 1;
    const cols = t.includes('matrix') ? 8 : count;
    const rows = Math.ceil(count / cols);
    return (
      <g>
        <rect x={0} y={0} width={w} height={h} rx={4} fill="#141920" stroke="#334155" strokeWidth={1.2} />
        {Array.from({ length: count }, (_, i) => {
          const c = i % cols;
          const r = Math.floor(i / cols);
          const cellW = (w - 16) / cols;
          const cellH = (h - 16) / rows;
          const lx = 8 + c * cellW + cellW / 2;
          const ly = 8 + r * cellH + cellH / 2;
          const l = leds[i];
          const lit = l && l.brightness > 0.02;
          return (
            <g key={i}>
              <rect x={lx - 5} y={ly - 5} width={10} height={10} rx={1} fill="#e2e8f0" stroke="#475569" strokeWidth={0.6} />
              <circle cx={lx} cy={ly} r={3.5} fill={lit ? boostLedCssColor(l.color) : '#1e293b'} />
            </g>
          );
        })}
      </g>
    );
  }

  // 7. OLED / TFT / E-PAPER (Live HTML5 Canvas Framebuffer — title at bottom clear of top pin silkscreen!)
  if (t.includes('oled') || t.includes('tft') || t.includes('epaper')) {
    const isTft = t.includes('tft');
    const pw = visual?.pixelWidth ?? (isTft ? 240 : 128);
    const ph = visual?.pixelHeight ?? (isTft ? 320 : 64);
    return (
      <g>
        <rect x={0} y={0} width={w} height={h} rx={4} fill={isTft ? '#991b1b' : '#0f2942'} stroke="#475569" strokeWidth={1.4} />
        <rect x={8} y={18} width={w - 16} height={h - 32} rx={2} fill="#05080c" stroke="#334155" />
        <foreignObject x={10} y={20} width={w - 20} height={h - 36}>
          <PixelBufferCanvas
            pixels={visual?.pixels}
            width={pw}
            height={ph}
            style={{ width: '100%', height: '100%' }}
          />
        </foreignObject>
        <text x={w / 2} y={h - 4} textAnchor="middle" fontSize={6} fontWeight="700" fill="#cbd5e1" fontFamily="var(--font-mono)">
          {isTft ? 'ILI9341 2.4" TFT' : t.includes('epaper') ? 'SSD1680 2.9" ePaper' : 'SSD1306 · 0.96" OLED'}
        </text>
      </g>
    );
  }

  // 8. HD44780 LCD 16x2 / 20x4 (Lines fit strictly inside green glass viewport)
  if (t.startsWith('lcd-')) {
    const isFour = t.includes('2004');
    const backlightOn = visual?.lcdBacklight ?? true;
    const lines = visual?.lcdLines ?? (isFour ? ['', '', '', ''] : ['', '']);
    const screenY = isFour ? 14 : 16;
    const screenH = h - (isFour ? 20 : 24);
    const lineStart = screenY + (isFour ? 11 : 13);
    const lineStep = isFour ? 11.5 : 13;
    return (
      <g>
        <rect x={0} y={0} width={w} height={h} rx={4} fill="#0f4c3a" stroke="#1e7d60" strokeWidth={1.4} />
        <rect x={8} y={screenY - 3} width={w - 16} height={screenH + 6} rx={2} fill="#111827" />
        <rect
          x={12}
          y={screenY}
          width={w - 24}
          height={screenH}
          rx={2}
          fill={backlightOn ? '#84cc16' : '#365314'}
          stroke="#1a2e05"
          strokeWidth={1}
        />
        {lines.slice(0, isFour ? 4 : 2).map((ln, idx) => (
          <text
            key={idx}
            x={16}
            y={lineStart + idx * lineStep}
            fontSize={isFour ? 8.8 : 9.8}
            fontWeight="700"
            fill="#142304"
            fontFamily="var(--font-mono)"
            xmlSpace="preserve"
            pointerEvents="none"
          >
            {ln}
          </text>
        ))}
      </g>
    );
  }

  // 9. 7-SEGMENT & TM1637 (Centered authentic digit sizing)
  if (t.includes('seven-seg') || t.includes('tm1637')) {
    const digits = t.includes('4') || t.includes('tm1637') ? 4 : 1;
    const segs = visual?.segments ?? new Array(digits).fill(0);
    const scale = digits === 1 ? 1.85 : t.includes('tm1637') ? 1.15 : 1.75;
    const digitW = 20 * scale;
    const gap = digits === 1 ? 0 : Math.min(18, (w - 24 - digits * digitW) / Math.max(1, digits - 1));
    const totalW = digits * digitW + Math.max(0, digits - 1) * gap;
    const startX = (w - totalW) / 2;
    const startY = Math.max(16, (h - 26 * scale) / 2 + 4);
    return (
      <g>
        <rect x={0} y={0} width={w} height={h} rx={4} fill="#11151c" stroke="#334155" strokeWidth={1.4} />
        <rect x={6} y={14} width={w - 12} height={h - 20} rx={2} fill="#080a0f" stroke="#1e293b" strokeWidth={0.8} />
        {Array.from({ length: digits }, (_, i) => (
          <SevenSegDigitSvg key={i} mask={segs[i] ?? 0} x={startX + i * (digitW + gap)} y={startY} scale={scale} />
        ))}
        {t.includes('tm1637') && (
          <g pointerEvents="none">
            <circle cx={w / 2} cy={startY + 9 * scale} r={1.6} fill="#ef4444" />
            <circle cx={w / 2} cy={startY + 17 * scale} r={1.6} fill="#ef4444" />
          </g>
        )}
      </g>
    );
  }

  // 10. INTERACTIVE PUSHBUTTON
  if (t === 'pushbutton') {
    const pressed = Boolean(part.attrs.pressed);
    return (
      <g
        style={{ cursor: 'pointer' }}
        onPointerDown={(e) => {
          e.stopPropagation();
          onInteractiveDown?.(part, { pressed: true });
        }}
        onPointerUp={(e) => {
          e.stopPropagation();
          onInteractiveUp?.(part, { pressed: false });
        }}
        onPointerLeave={() => {
          if (pressed) onInteractiveUp?.(part, { pressed: false });
        }}
      >
        <rect x={4} y={4} width={w - 8} height={h - 8} rx={3} fill="#334155" stroke="#64748b" strokeWidth={1.2} />
        <circle cx={10} cy={10} r={2} fill="#cbd5e1" />
        <circle cx={w - 10} cy={10} r={2} fill="#cbd5e1" />
        <circle cx={10} cy={h - 10} r={2} fill="#cbd5e1" />
        <circle cx={w - 10} cy={h - 10} r={2} fill="#cbd5e1" />
        <circle
          cx={w / 2}
          cy={h / 2}
          r={pressed ? 11 : 13}
          fill={pressed ? '#b91c1c' : '#ef4444'}
          stroke="#7f1d1d"
          strokeWidth={1.5}
        />
      </g>
    );
  }

  // 11. POTENTIOMETER & ROTARY ENCODER (Interactive Click/Step Dial)
  if (t.includes('pot') || t.includes('rotary-encoder')) {
    const isEncoder = t.includes('rotary');
    const hasPositionAttr = part.attrs.position !== undefined;
    const rawPos = Number(hasPositionAttr ? part.attrs.position : (part.attrs.value ?? 50));
    const val = Math.max(
      0,
      Math.min(
        1,
        Number.isFinite(rawPos)
          ? hasPositionAttr
            ? (rawPos >= 1 ? rawPos / 100 : rawPos)
            : (rawPos > 1 ? rawPos / 100 : rawPos)
          : 0.5,
      ),
    );
    const angleDeg = isEncoder ? Number(part.attrs.angle ?? 0) : -135 + val * 270;
    return (
      <g
        style={{ cursor: 'pointer' }}
        onClick={(e) => {
          e.stopPropagation();
          if (isEncoder) {
            const curSteps = Number(part.attrs.steps ?? 0) + 1;
            onInteractiveToggle?.(part, { steps: curSteps, angle: (curSteps * 18) % 360 });
          } else {
            const next = val >= 0.9 ? 0.1 : Math.round((val + 0.2) * 10) / 10;
            onInteractiveToggle?.(part, { position: Math.round(next * 100), value: next });
          }
        }}
      >
        <rect x={2} y={2} width={w - 4} height={h - 4} rx={4} fill="#1e3a8a" stroke="#3b82f6" strokeWidth={1} />
        <circle cx={w / 2} cy={h / 2} r={Math.min(w, h) * 0.34} fill="#334155" stroke="#94a3b8" strokeWidth={1.5} />
        <g transform={`translate(${w / 2},${h / 2}) rotate(${angleDeg})`}>
          <line x1={0} y1={0} x2={0} y2={-Math.min(w, h) * 0.28} stroke="#f59e0b" strokeWidth={2.5} strokeLinecap="round" />
        </g>
        <text x={w / 2} y={h - 4} textAnchor="middle" fontSize={7} fill="#e2e8f0" fontFamily="var(--font-mono)">
          {isEncoder ? `STEP ${part.attrs.steps ?? 0}` : `${Math.round(val * 100)}%`}
        </text>
      </g>
    );
  }

  // 12. 4x4 MATRIX KEYPAD (Clickable Keys on Canvas!)
  if (t === 'keypad-4x4') {
    const keys = [
      ['1', '2', '3', 'A'],
      ['4', '5', '6', 'B'],
      ['7', '8', '9', 'C'],
      ['*', '0', '#', 'D'],
    ];
    return (
      <g>
        <rect x={0} y={0} width={w} height={h} rx={4} fill="#181f29" stroke="#475569" strokeWidth={1.4} />
        {keys.map((row, r) =>
          row.map((k, c) => {
            const bx = 10 + c * ((w - 20) / 4);
            const by = 10 + r * ((h - 28) / 4);
            const bw = (w - 28) / 4;
            const bh = (h - 36) / 4;
            const active = part.attrs.pressedKey === k;
            return (
              <g
                key={k}
                style={{ cursor: 'pointer' }}
                onPointerDown={(e) => {
                  e.stopPropagation();
                  onInteractiveDown?.(part, { pressedKey: k });
                }}
                onPointerUp={(e) => {
                  e.stopPropagation();
                  onInteractiveUp?.(part, { pressedKey: '' });
                }}
              >
                <rect
                  x={bx}
                  y={by}
                  width={bw}
                  height={bh}
                  rx={2}
                  fill={active ? '#f59e0b' : '#26303d'}
                  stroke="#475569"
                  strokeWidth={0.8}
                />
                <text
                  x={bx + bw / 2}
                  y={by + bh / 2 + 3.5}
                  textAnchor="middle"
                  fontSize={9}
                  fontWeight="700"
                  fill={active ? '#0b0f14' : '#e2e8f0'}
                  fontFamily="var(--font-mono)"
                >
                  {k}
                </text>
              </g>
            );
          })
        )}
      </g>
    );
  }

  // 13. SERVO MOTOR SG90 / MG996R (Animated Horn + Mounting Ears)
  if (t.startsWith('servo')) {
    const angle = visual?.servoAngle ?? 90;
    const isMg = t.includes('mg996');
    return (
      <g>
        <rect x={0} y={h / 2 - 4} width={w} height={8} rx={2} fill={isMg ? '#0f172a' : '#0369a1'} stroke="#38bdf8" strokeWidth={0.8} />
        <rect x={6} y={10} width={w - 12} height={h - 20} rx={3} fill={isMg ? '#1e293b' : '#0284c7'} stroke="#38bdf8" strokeWidth={1.2} />
        <circle cx={w * 0.34} cy={h / 2} r={14} fill="#0c4a6e" stroke="#7dd3fc" strokeWidth={1} />
        <g transform={`translate(${w * 0.34},${h / 2}) rotate(${angle - 90})`}>
          <rect x={-4} y={-24} width={8} height={28} rx={4} fill="#f8fafc" stroke="#94a3b8" strokeWidth={0.8} />
          <circle cx={0} cy={0} r={4} fill="#cbd5e1" stroke="#475569" strokeWidth={0.7} />
        </g>
        <text x={w * 0.72} y={h / 2 - 2} textAnchor="middle" fontSize={6} fontWeight="700" fill="#bae6fd" fontFamily="var(--font-mono)">
          {isMg ? 'MG996R' : 'SG90'}
        </text>
        <text x={w * 0.72} y={h / 2 + 8} textAnchor="middle" fontSize={8} fontWeight="700" fill="#f8fafc" fontFamily="var(--font-mono)">
          {Math.round(angle)}°
        </text>
      </g>
    );
  }

  // 14. STEPPER / DC MOTOR
  if (t.includes('stepper') || t.includes('dc-motor')) {
    const angle = visual?.stepperAngle ?? ((visual?.motorRpm ?? 0) * 3) % 360;
    const label = t.includes('nema17') ? 'NEMA17 · A4988' : t.includes('28byj') ? '28BYJ-48 · ULN2003' : def.shortName;
    return (
      <g>
        <rect x={4} y={4} width={w - 8} height={h - 8} rx={6} fill="#1e293b" stroke="#64748b" strokeWidth={1.4} />
        <circle cx={12} cy={12} r={2.2} fill="#cbd5e1" />
        <circle cx={w - 12} cy={12} r={2.2} fill="#cbd5e1" />
        <circle cx={12} cy={h - 12} r={2.2} fill="#cbd5e1" />
        <circle cx={w - 12} cy={h - 12} r={2.2} fill="#cbd5e1" />
        <circle cx={w / 2} cy={h / 2} r={Math.min(w, h) * 0.3} fill="#334155" stroke="#94a3b8" strokeWidth={1.2} />
        <g transform={`translate(${w / 2},${h / 2}) rotate(${angle})`}>
          <circle cx={0} cy={0} r={6} fill="#cbd5e1" />
          <line x1={0} y1={0} x2={0} y2={-Math.min(w, h) * 0.25} stroke="#f59e0b" strokeWidth={2.5} />
        </g>
        <text x={w / 2} y={h - 6} textAnchor="middle" fontSize={6.5} fontWeight="700" fill="#cbd5e1" fontFamily="var(--font-mono)">
          {label}
        </text>
      </g>
    );
  }

  // 15. HC-SR04 ULTRASONIC SENSOR
  if (t === 'hcsr04') {
    const dist = Number(part.attrs.distanceCm ?? 20);
    return (
      <g>
        <rect x={0} y={0} width={w} height={h} rx={4} fill="#0e4f8a" stroke="#38bdf8" strokeWidth={1.3} />
        <circle cx={w * 0.28} cy={h / 2} r={19} fill="#cbd5e1" stroke="#64748b" strokeWidth={1.5} />
        <circle cx={w * 0.28} cy={h / 2} r={13} fill="#1e293b" stroke="#94a3b8" strokeDasharray="2 1.5" strokeWidth={0.8} />
        <circle cx={w * 0.72} cy={h / 2} r={19} fill="#cbd5e1" stroke="#64748b" strokeWidth={1.5} />
        <circle cx={w * 0.72} cy={h / 2} r={13} fill="#1e293b" stroke="#94a3b8" strokeDasharray="2 1.5" strokeWidth={0.8} />
        <rect x={w / 2 - 12} y={5} width={24} height={9} rx={3} fill="#e2e8f0" stroke="#64748b" strokeWidth={0.7} />
        <text x={w / 2} y={h - 13} textAnchor="middle" fontSize={6.5} fontWeight="700" fill="#e0f2fe" fontFamily="var(--font-mono)">
          HC-SR04 · 40kHz
        </text>
        <text x={w / 2} y={h - 4} textAnchor="middle" fontSize={7} fontWeight="700" fill="#7dd3fc" fontFamily="var(--font-mono)">
          {dist} cm
        </text>
      </g>
    );
  }

  // 16. PIEZO BUZZER
  if (t.includes('buzzer')) {
    const active = Boolean(visual?.buzzerActive);
    return (
      <g>
        <circle cx={w / 2} cy={h / 2} r={Math.min(w, h) * 0.42} fill="#11151c" stroke={active ? '#f59e0b' : '#475569'} strokeWidth={1.5} />
        <circle cx={w / 2} cy={h / 2} r={4.5} fill={active ? '#f59e0b' : '#334155'} />
        <text x={w / 2} y={h - 4} textAnchor="middle" fontSize={5.8} fontWeight="700" fill={active ? '#f59e0b' : '#cbd5e1'} fontFamily="var(--font-mono)">
          {active ? `${Math.round(visual?.buzzerFreqHz ?? 0)}Hz` : 'MH-FMD 5V'}
        </text>
      </g>
    );
  }

  // 16B. INTERACTIVE SLIDE SWITCH, RELAY & BATTERY
  if (t.includes('slide-switch')) {
    const pos = Number(part.attrs.position ?? (part.attrs.closed ? 1 : 0)) === 1 ? 1 : 0;
    return (
      <g
        style={{ cursor: 'pointer' }}
        onClick={(e) => {
          e.stopPropagation();
          onInteractiveToggle?.(part, { position: pos ? 0 : 1, closed: !pos });
        }}
      >
        <rect x={2} y={4} width={w - 4} height={h - 8} rx={3} fill="#1f2937" stroke="#64748b" strokeWidth={1.2} />
        <rect x={8} y={h / 2 - 5} width={w - 16} height={10} rx={2} fill="#0b0f14" />
        <rect
          x={pos ? w / 2 : 9}
          y={h / 2 - 4}
          width={Math.max(10, w / 2 - 9)}
          height={8}
          rx={1.5}
          fill="#f59e0b"
        />
      </g>
    );
  }

  if (t.includes('relay')) {
    const closed = Boolean(visual?.relayClosed);
    return (
      <g>
        <rect x={0} y={0} width={w} height={h} rx={4} fill="#0e4f8a" stroke={closed ? '#22c55e' : '#38bdf8'} strokeWidth={1.4} />
        <rect x={8} y={8} width={w - 16} height={h - 22} rx={2} fill="#0284c7" stroke="#7dd3fc" strokeWidth={0.8} />
        <line x1={16} y1={h / 2} x2={w / 2 - 8} y2={h / 2} stroke="#cbd5e1" strokeWidth={1.8} />
        <line
          x1={w / 2 - 8}
          y1={h / 2}
          x2={w / 2 + 12}
          y2={closed ? h / 2 - 2 : h / 2 - 11}
          stroke={closed ? '#22c55e' : '#f59e0b'}
          strokeWidth={2}
        />
        <text x={w / 2} y={h - 4} textAnchor="middle" fontSize={6.2} fontWeight="700" fill="#e2e8f0" fontFamily="var(--font-mono)">
          {closed ? 'SRD-05VDC NO' : 'SRD-05VDC-SL-C'}
        </text>
      </g>
    );
  }

  if (t.startsWith('battery')) {
    if (t.includes('cr2032')) {
      const r = Math.min(w, h) * 0.36;
      return (
        <g>
          <circle cx={w / 2} cy={h / 2 + 4} r={r} fill="#cbd5e1" stroke="#64748b" strokeWidth={1.6} />
          <circle cx={w / 2} cy={h / 2 + 4} r={r - 4} fill="none" stroke="#94a3b8" strokeWidth={0.8} />
          <text x={w / 2} y={h / 2 + 2} textAnchor="middle" fontSize={7} fontWeight="700" fill="#0f172a" fontFamily="var(--font-mono)" pointerEvents="none">CR2032</text>
          <text x={w / 2} y={h / 2 + 12} textAnchor="middle" fontSize={6.5} fontWeight="700" fill="#334155" fontFamily="var(--font-mono)" pointerEvents="none">3V +</text>
        </g>
      );
    }
    if (t.includes('lipo')) {
      return (
        <g>
          <rect x={4} y={10} width={w - 8} height={h - 14} rx={5} fill="#0f172a" stroke="#eab308" strokeWidth={1.6} />
          <rect x={8} y={14} width={w - 16} height={14} rx={2} fill="#eab308" />
          <text x={w / 2} y={24} textAnchor="middle" fontSize={7.2} fontWeight="700" fill="#0f172a" fontFamily="var(--font-mono)" pointerEvents="none">3S LiPo 11.1V</text>
          <text x={w / 2} y={h - 16} textAnchor="middle" fontSize={6.5} fill="#cbd5e1" fontFamily="var(--font-mono)" pointerEvents="none">
            {visual?.textOverlay ?? '2200mAh 30C'}
          </text>
        </g>
      );
    }
    if (t.includes('aa')) {
      return (
        <g>
          <rect x={4} y={10} width={w - 8} height={h - 14} rx={3} fill="#11151c" stroke="#475569" strokeWidth={1.4} />
          {[0, 1, 2, 3].map((i) => (
            <g key={i}>
              <rect x={9 + i * ((w - 18) / 4)} y={14} width={(w - 26) / 4} height={h - 22} rx={2} fill="#1e3a8a" stroke="#60a5fa" strokeWidth={0.7} />
              <rect x={9 + i * ((w - 18) / 4)} y={14} width={(w - 26) / 4} height={9} rx={1} fill="#d97706" />
            </g>
          ))}
          <text x={w / 2} y={h - 11} textAnchor="middle" fontSize={6.5} fontWeight="700" fill="#f8fafc" fontFamily="var(--font-mono)" pointerEvents="none">4×AA 6V</text>
        </g>
      );
    }
    if (t.includes('9v')) {
      return (
        <g>
          <rect x={16} y={4} width={10} height={8} rx={2} fill="#cbd5e1" stroke="#64748b" />
          <rect x={54} y={4} width={10} height={8} rx={2} fill="#94a3b8" stroke="#64748b" />
          <rect x={6} y={11} width={w - 12} height={h - 14} rx={4} fill="#11151c" stroke="#d97706" strokeWidth={1.4} />
          <rect x={6} y={11} width={w - 12} height={15} rx={3} fill="#b45309" />
          <text x={w / 2} y={22} textAnchor="middle" fontSize={7.2} fontWeight="700" fill="#fef3c7" fontFamily="var(--font-mono)" pointerEvents="none">9V 6F22</text>
          <text x={w / 2} y={h - 12} textAnchor="middle" fontSize={6.2} fill="#cbd5e1" fontFamily="var(--font-mono)" pointerEvents="none">{visual?.textOverlay ?? 'ALKALINE'}</text>
        </g>
      );
    }
    return (
      <g>
        <rect x={4} y={12} width={w - 12} height={h - 18} rx={7} fill="#0369a1" stroke="#38bdf8" strokeWidth={1.4} />
        <rect x={w - 9} y={h / 2 - 4} width={6} height={14} rx={1.5} fill="#cbd5e1" stroke="#64748b" />
        <text x={w / 2 - 2} y={h / 2 + 2} textAnchor="middle" fontSize={6.8} fontWeight="700" fill="#f8fafc" fontFamily="var(--font-mono)" pointerEvents="none">
          INR18650 3.7V
        </text>
        <text x={w / 2 - 2} y={h - 11} textAnchor="middle" fontSize={5.8} fill="#bae6fd" fontFamily="var(--font-mono)" pointerEvents="none">
          {visual?.textOverlay ?? 'Li-Ion'}
        </text>
      </g>
    );
  }

  if (t === 'usb-5v-rail') {
    return (
      <g>
        <rect x={0} y={0} width={w} height={h} rx={4} fill="#14532d" stroke="#22c55e" strokeWidth={1.3} />
        <rect x={10} y={14} width={28} height={20} rx={2} fill="#cbd5e1" stroke="#64748b" strokeWidth={1.1} />
        <rect x={14} y={19} width={18} height={10} rx={1} fill="#1e293b" />
        <circle cx={w - 14} cy={24} r={3.5} fill="#22c55e" />
        <text x={w - 20} y={36} textAnchor="middle" fontSize={6} fontWeight="700" fill="#dcfce7" fontFamily="var(--font-mono)" pointerEvents="none">USB 5V</text>
      </g>
    );
  }

  if (t === 'level-shifter-4ch') {
    return (
      <g>
        <rect x={0} y={0} width={w} height={h} rx={4} fill="#7f1d1d" stroke="#ef4444" strokeWidth={1.3} />
        <line x1={w / 2} y1={14} x2={w / 2} y2={h - 6} stroke="#fca5a5" strokeDasharray="3 2" strokeWidth={0.9} />
        {[16, 32, 48, 64].map((py, idx) => (
          <g key={idx}>
            <rect x={w / 2 - 6} y={py - 4} width={12} height={8} rx={1} fill="#0f172a" stroke="#64748b" strokeWidth={0.7} />
            <rect x={w / 2 - 20} y={py - 2.5} width={8} height={5} rx={0.5} fill="#1e293b" stroke="#94a3b8" strokeWidth={0.5} />
            <rect x={w / 2 + 12} y={py - 2.5} width={8} height={5} rx={0.5} fill="#1e293b" stroke="#94a3b8" strokeWidth={0.5} />
          </g>
        ))}
        <text x={w / 2} y={h - 3} textAnchor="middle" fontSize={5.5} fontWeight="700" fill="#fecaca" fontFamily="var(--font-mono)" pointerEvents="none">
          BSS138 LV↔HV
        </text>
      </g>
    );
  }

  // 16C. MFRC522 RFID (Spiral PCB Coil Antenna + Interactive Tap Badge)
  if (t.includes('mfrc522')) {
    const cardIn = Boolean(part.attrs.cardPresent);
    return (
      <g>
        <rect x={0} y={0} width={w} height={h} rx={4} fill="#0e4f8a" stroke="#38bdf8" strokeWidth={1.4} />
        {/* Concentric Copper PCB Spiral Antenna */}
        <rect x={16} y={24} width={w - 32} height={h - 46} rx={3} fill="none" stroke="#eab308" strokeWidth={1.3} strokeOpacity={0.85} />
        <rect x={21} y={28} width={w - 42} height={h - 54} rx={2} fill="none" stroke="#eab308" strokeWidth={1.1} strokeOpacity={0.7} />
        <rect x={w / 2 - 12} y={h / 2 - 10} width={24} height={20} rx={2} fill="#11151c" stroke="#475569" />
        {/* Clickable RFID Card Tap Control */}
        <g
          style={{ cursor: 'pointer' }}
          onClick={(e) => {
            e.stopPropagation();
            onInteractiveToggle?.(part, { cardPresent: !cardIn });
          }}
        >
          <rect
            x={w / 2 - 32}
            y={h / 2 - 9}
            width={64}
            height={18}
            rx={3}
            fill={cardIn ? '#22c55e' : '#1e293b'}
            stroke={cardIn ? '#14532d' : '#f59e0b'}
            strokeWidth={1.1}
          />
          <text
            x={w / 2}
            y={h / 2 + 3}
            textAnchor="middle"
            fontSize={7.5}
            fontWeight="700"
            fill={cardIn ? '#052e16' : '#f8fafc'}
            fontFamily="var(--font-mono)"
          >
            {cardIn ? 'CARD IN' : 'TAP RFID'}
          </text>
        </g>
      </g>
    );
  }

  // 16D. SENSOR, COMM, POWER & DISCRETE HARDWARE PACKAGES
  if (t === 'dht22' || t === 'dht11') {
    const is22 = t === 'dht22';
    return (
      <g>
        <rect x={0} y={0} width={w} height={h} rx={4} fill={is22 ? '#e2e8f0' : '#0284c7'} stroke={is22 ? '#94a3b8' : '#38bdf8'} strokeWidth={1.4} />
        <rect x={0} y={0} width={w} height={22} rx={3} fill="#0f172a" fillOpacity={0.85} />
        {/* Perforated grille louvers */}
        {[0, 1, 2].map((r) =>
          [0, 1, 2, 3].map((c) => (
            <rect
              key={`${r}-${c}`}
              x={18 + c * 22}
              y={30 + r * 14}
              width={16}
              height={9}
              rx={1.5}
              fill={is22 ? '#cbd5e1' : '#0369a1'}
              stroke={is22 ? '#64748b' : '#7dd3fc'}
              strokeWidth={0.7}
            />
          )),
        )}
        <text x={w / 2} y={h - 22} textAnchor="middle" fontSize={7.2} fontWeight="700" fill={is22 ? '#0f172a' : '#f8fafc'} fontFamily="var(--font-mono)">
          {is22 ? 'AOSONG AM2302 · DHT22' : 'AOSONG DHT11'}
        </text>
        {visual?.textOverlay && (
          <text x={w / 2} y={h - 9} textAnchor="middle" fontSize={7.5} fontWeight="600" fill={is22 ? '#0369a1' : '#fde047'} fontFamily="var(--font-mono)">
            {visual.textOverlay}
          </text>
        )}
      </g>
    );
  }

  if (t.includes('bme280') || t.includes('bmp280')) {
    return (
      <g>
        <rect x={0} y={0} width={w} height={h} rx={4} fill="#3b1d6a" stroke="#a855f7" strokeWidth={1.4} />
        <circle cx={8} cy={8} r={2.3} fill="#0b0f14" stroke="#eab308" strokeWidth={1} />
        <circle cx={w - 8} cy={8} r={2.3} fill="#0b0f14" stroke="#eab308" strokeWidth={1} />
        {/* Bosch Metallic LGA-8 Pressure Cap + SMD Pull-ups */}
        <rect x={w / 2 - 14} y={h / 2 - 18} width={28} height={24} rx={2} fill="#cbd5e1" stroke="#64748b" strokeWidth={1.1} />
        <circle cx={w / 2 + 6} cy={h / 2 - 10} r={2.2} fill="#1e293b" />
        <rect x={16} y={h / 2 - 8} width={8} height={4} rx={0.6} fill="#cbd5e1" />
        <rect x={16} y={h / 2} width={8} height={4} rx={0.6} fill="#cbd5e1" />
        <rect x={w - 26} y={h / 2 - 6} width={12} height={8} rx={1} fill="#11151c" stroke="#475569" strokeWidth={0.7} />
        <text x={w / 2} y={h / 2 + 20} textAnchor="middle" fontSize={7.2} fontWeight="700" fill="#f3e8ff" fontFamily="var(--font-mono)">
          {t.includes('bmp') ? 'BOSCH BMP280 · 0x76' : 'BOSCH BME280 · 0x76'}
        </text>
        {visual?.textOverlay && (
          <text x={w / 2} y={h / 2 + 31} textAnchor="middle" fontSize={7} fill="#38bdf8" fontFamily="var(--font-mono)">
            {visual.textOverlay}
          </text>
        )}
      </g>
    );
  }

  if (t.includes('mpu6050')) {
    return (
      <g>
        <rect x={0} y={0} width={w} height={h} rx={4} fill="#0e4f8a" stroke="#38bdf8" strokeWidth={1.4} />
        <circle cx={8} cy={h - 8} r={2.3} fill="#0b0f14" stroke="#eab308" strokeWidth={1} />
        <circle cx={w - 8} cy={h - 8} r={2.3} fill="#0b0f14" stroke="#eab308" strokeWidth={1} />
        <rect x={w / 2 - 16} y={h / 2 - 16} width={32} height={32} rx={2} fill="none" stroke="#cbd5e1" strokeDasharray="2 1.5" strokeWidth={0.9} />
        <rect x={w / 2 - 14} y={h / 2 - 14} width={28} height={28} rx={2} fill="#11151c" stroke="#475569" />
        <circle cx={w / 2 - 8} cy={h / 2 - 8} r={1.8} fill="#94a3b8" />
        <rect x={16} y={h / 2 - 16} width={10} height={6} rx={1} fill="#d97706" />
        <path d={`M${w / 2 + 22},${h / 2 + 8} H${w - 14} M${w - 18},${h / 2 + 5} L${w - 14},${h / 2 + 8} L${w - 18},${h / 2 + 11}`} stroke="#f8fafc" strokeWidth={1.2} fill="none" />
        <text x={w - 12} y={h / 2 + 4} fontSize={7} fill="#f8fafc" fontFamily="var(--font-mono)">X</text>
        <path d={`M18,${h / 2 + 16} V${h / 2 - 4} M15,${h / 2} L18,${h / 2 - 4} L21,${h / 2}`} stroke="#f8fafc" strokeWidth={1.2} fill="none" />
        <text x={24} y={h / 2 - 2} fontSize={7} fill="#f8fafc" fontFamily="var(--font-mono)">Y</text>
        <text x={w / 2} y={h / 2 + 29} textAnchor="middle" fontSize={6.8} fontWeight="700" fill="#e2e8f0" fontFamily="var(--font-mono)">
          TDK MPU-6050 · GY-521
        </text>
      </g>
    );
  }

  if (t.includes('ina219')) {
    return (
      <g>
        <rect x={0} y={0} width={w} height={h} rx={4} fill="#0e4f8a" stroke="#38bdf8" strokeWidth={1.4} />
        <circle cx={8} cy={8} r={2.3} fill="#0b0f14" stroke="#eab308" strokeWidth={1} />
        <circle cx={w - 8} cy={8} r={2.3} fill="#0b0f14" stroke="#eab308" strokeWidth={1} />
        {/* 2512 R100 Current Shunt Resistor with metallic endcaps */}
        <rect x={14} y={h / 2 - 14} width={6} height={24} rx={1} fill="#cbd5e1" />
        <rect x={46} y={h / 2 - 14} width={6} height={24} rx={1} fill="#cbd5e1" />
        <rect x={20} y={h / 2 - 14} width={26} height={24} rx={1} fill="#11151c" stroke="#475569" strokeWidth={0.9} />
        <text x={33} y={h / 2 + 1} textAnchor="middle" fontSize={7} fontWeight="700" fill="#f8fafc" fontFamily="var(--font-mono)">R100</text>
        {/* SOT23-8 INA219 IC */}
        <rect x={62} y={h / 2 - 9} width={16} height={14} rx={1.5} fill="#0f172a" stroke="#64748b" strokeWidth={0.8} />
        <rect x={64} y={h / 2 - 12} width={3} height={3} fill="#cbd5e1" />
        <rect x={69} y={h / 2 - 12} width={3} height={3} fill="#cbd5e1" />
        <rect x={74} y={h / 2 - 12} width={3} height={3} fill="#cbd5e1" />
        <rect x={64} y={h / 2 + 5} width={3} height={3} fill="#cbd5e1" />
        <rect x={74} y={h / 2 + 5} width={3} height={3} fill="#cbd5e1" />
        {/* Phoenix Green Screw Terminal Block */}
        <rect x={w - 46} y={h / 2 - 16} width={36} height={28} rx={2} fill="#15803d" stroke="#22c55e" strokeWidth={1} />
        <circle cx={w - 36} cy={h / 2 - 2} r={4.5} fill="#cbd5e1" stroke="#475569" strokeWidth={0.7} />
        <line x1={w - 39} y1={h / 2 - 2} x2={w - 33} y2={h / 2 - 2} stroke="#334155" strokeWidth={1} />
        <circle cx={w - 20} cy={h / 2 - 2} r={4.5} fill="#cbd5e1" stroke="#475569" strokeWidth={0.7} />
        <line x1={w - 23} y1={h / 2 - 2} x2={w - 17} y2={h / 2 - 2} stroke="#334155" strokeWidth={1} />
        <text x={w / 2} y={h - 22} textAnchor="middle" fontSize={7.6} fontWeight="700" fill="#e0f2fe" fontFamily="var(--font-mono)">
          TI INA219B · 0x40
        </text>
      </g>
    );
  }

  if (t.includes('lora') || t.includes('sx1276') || t.includes('rfm95')) {
    return (
      <g>
        <rect x={0} y={0} width={w} height={h} rx={4} fill="#133d32" stroke="#22c55e" strokeWidth={1.4} />
        {/* Metallic SX1276 RF Shield Can */}
        <rect x={w / 2 - 34} y={14} width={68} height={36} rx={2} fill="#94a3b8" stroke="#475569" strokeWidth={1.1} />
        {/* Brass SMA Antenna Port */}
        <rect x={w - 8} y={h / 2 - 8} width={10} height={16} rx={1} fill="#eab308" stroke="#a16207" strokeWidth={0.9} />
        <text x={w / 2} y={30} textAnchor="middle" fontSize={6.8} fontWeight="700" fill="#0f172a" fontFamily="var(--font-mono)">SEMTECH SX1276</text>
        <text x={w / 2} y={42} textAnchor="middle" fontSize={6.2} fontWeight="600" fill="#1e293b" fontFamily="var(--font-mono)">RFM95W · 868MHz</text>
        {visual?.textOverlay && (
          <text x={w / 2} y={h - 6} textAnchor="middle" fontSize={6.5} fill="#4ade80" fontFamily="var(--font-mono)">
            {visual.textOverlay}
          </text>
        )}
      </g>
    );
  }

  if (t.includes('can-mcp2515') || t.includes('rs485-max485')) {
    const isCan = t.includes('can');
    return (
      <g>
        <rect x={0} y={0} width={w} height={h} rx={4} fill="#0f3460" stroke="#38bdf8" strokeWidth={1.4} />
        <rect x={14} y={h / 2 - 14} width={isCan ? 44 : 30} height={24} rx={2} fill="#11151c" stroke="#475569" />
        {isCan && <rect x={64} y={h / 2 - 8} width={20} height={10} rx={3} fill="#cbd5e1" stroke="#64748b" strokeWidth={0.8} />}
        <rect x={w - 36} y={h / 2 - 14} width={26} height={28} rx={2} fill="#15803d" stroke="#22c55e" strokeWidth={1} />
        <circle cx={w - 23} cy={h / 2 - 6} r={3.5} fill="#cbd5e1" />
        <circle cx={w - 23} cy={h / 2 + 6} r={3.5} fill="#cbd5e1" />
        <text x={w / 2 - 6} y={h - 10} textAnchor="middle" fontSize={6.8} fontWeight="700" fill="#f8fafc" fontFamily="var(--font-mono)">
          {isCan ? 'MCP2515 + TJA1050' : 'MAXIM MAX485CSA'}
        </text>
      </g>
    );
  }

  if (t.includes('gps-neo6m')) {
    return (
      <g>
        <rect x={0} y={0} width={w} height={h} rx={4} fill="#0e4f8a" stroke="#38bdf8" strokeWidth={1.4} />
        <circle cx={8} cy={8} r={2.2} fill="#0b0f14" stroke="#eab308" strokeWidth={0.9} />
        <circle cx={w - 8} cy={8} r={2.2} fill="#0b0f14" stroke="#eab308" strokeWidth={0.9} />
        {/* Chamfered Ceramic GPS Patch Antenna + Shielded Frame */}
        <rect x={w / 2 - 22} y={14} width={44} height={36} rx={3} fill="#d6c5a3" stroke="#9b8a6b" strokeWidth={1.1} />
        <circle cx={w / 2} cy={32} r={3.2} fill="#cbd5e1" stroke="#64748b" strokeWidth={0.8} />
        {/* MS621FE Coin Cell + U.FL Antenna Socket + EEPROM */}
        <circle cx={20} cy={32} r={8} fill="#cbd5e1" stroke="#64748b" strokeWidth={0.9} />
        <rect x={w - 24} y={22} width={10} height={10} rx={2} fill="#eab308" stroke="#a16207" strokeWidth={0.8} />
        <circle cx={14} cy={h - 14} r={2.6} fill="#22c55e" stroke="#14532d" strokeWidth={0.6} />
        <text x={w / 2} y={h - 17} textAnchor="middle" fontSize={7.2} fontWeight="700" fill="#f8fafc" fontFamily="var(--font-mono)">
          u-blox NEO-6M-0-001
        </text>
        <text x={w / 2} y={h - 7} textAnchor="middle" fontSize={5.5} fill="#bfdbfe" fontFamily="var(--font-mono)">
          GY-NEO6MV2
        </text>
      </g>
    );
  }

  if (t.includes('microsd')) {
    return (
      <g>
        <rect x={0} y={0} width={w} height={h} rx={4} fill="#0e4f8a" stroke="#38bdf8" strokeWidth={1.4} />
        <circle cx={8} cy={8} r={2.2} fill="#0b0f14" stroke="#eab308" strokeWidth={0.9} />
        <circle cx={w - 8} cy={8} r={2.2} fill="#0b0f14" stroke="#eab308" strokeWidth={0.9} />
        {/* Brushed Steel MicroSD Push-Push Cage */}
        <rect x={w / 2 - 28} y={14} width={56} height={36} rx={2} fill="#cbd5e1" stroke="#64748b" strokeWidth={1.1} />
        <rect x={w / 2 - 20} y={18} width={14} height={6} rx={1} fill="#94a3b8" />
        <rect x={w / 2 + 6} y={18} width={14} height={6} rx={1} fill="#94a3b8" />
        <rect x={w / 2 - 19} y={44} width={38} height={9} rx={1} fill="#11151c" />
        {/* 74LVC125A Buffer + AMS1117-3.3 */}
        <rect x={14} y={58} width={22} height={9} rx={1} fill="#0f172a" stroke="#64748b" strokeWidth={0.7} />
        <rect x={w - 30} y={58} width={16} height={9} rx={1} fill="#0f172a" stroke="#64748b" strokeWidth={0.7} />
        <text x={w / 2} y={34} textAnchor="middle" fontSize={5.2} fontWeight="700" fill="#1e293b" fontFamily="var(--font-mono)">
          microSD PUSH-PUSH
        </text>
        <text x={w / 2} y={h - 21} textAnchor="middle" fontSize={6.8} fontWeight="700" fill="#e0f2fe" fontFamily="var(--font-mono)">
          MicroSD SPI · 74LVC125A
        </text>
      </g>
    );
  }

  if (t.startsWith('npn-') || t.startsWith('pnp-') || t.startsWith('nmos-') || t.startsWith('pmos-')) {
    const isFet = t.includes('mos');
    return (
      <g>
        {/* 3 metallic legs aligned cleanly to bottom pins (12,60), (30,60), (48,60) */}
        <line x1={12} y1={60} x2={20} y2={34} stroke="#cbd5e1" strokeWidth={2.2} />
        <line x1={30} y1={60} x2={30} y2={34} stroke="#cbd5e1" strokeWidth={2.2} />
        <line x1={48} y1={60} x2={40} y2={34} stroke="#cbd5e1" strokeWidth={2.2} />
        {isFet ? (
          <g>
            <rect x={w / 2 - 14} y={6} width={28} height={11} rx={1} fill="#cbd5e1" stroke="#64748b" />
            <circle cx={w / 2} cy={11.5} r={2.5} fill="#0b0f14" />
            <rect x={w / 2 - 14} y={17} width={28} height={19} rx={1.5} fill="#11151c" stroke="#475569" />
          </g>
        ) : (
          <path d={`M${w / 2 - 13},18 A13,13 0 0,1 ${w / 2 + 13},18 L${w / 2 + 13},36 L${w / 2 - 13},36 Z`} fill="#11151c" stroke="#475569" strokeWidth={1.1} />
        )}
        <text x={w / 2} y={29} textAnchor="middle" fontSize={5.8} fontWeight="700" fill="#e2e8f0" fontFamily="var(--font-mono)" pointerEvents="none">
          {t.includes('2n2222') ? '2N2222' : t.includes('2n2907') ? '2N2907' : t.includes('irf540') ? 'IRF540' : t.includes('irf9540') ? 'IRF9540' : def.shortName}
        </text>
      </g>
    );
  }

  if (t === 'bench-psu') {
    const v = Number(part.attrs.voltage ?? 5);
    return (
      <g>
        <rect x={0} y={0} width={w} height={h} rx={5} fill="#181f29" stroke="#f59e0b" strokeWidth={1.5} />
        <rect x={12} y={20} width={w - 24} height={28} rx={3} fill="#05080c" stroke="#334155" />
        <text x={w / 2} y={39} textAnchor="middle" fontSize={12} fontWeight="700" fill="#22c55e" fontFamily="var(--font-mono)">
          {v.toFixed(2)}V
        </text>
        <text x={w / 2} y={h - 10} textAnchor="middle" fontSize={7.5} fontWeight="700" fill="#cbd5e1" fontFamily="var(--font-mono)">
          LAB PSU
        </text>
      </g>
    );
  }

  if (t === 'lora-sx1276') {
    return (
      <g>
        <rect x={0} y={0} width={w} height={h} rx={4} fill="#1e1b4b" stroke="#818cf8" strokeWidth={1.4} />
        {/* Brushed metal RF shield */}
        <rect x={14} y={18} width={w - 48} height={h - 36} rx={2.5} fill="#cbd5e1" stroke="#64748b" strokeWidth={1.1} />
        <text x={14 + (w - 48) / 2} y={h / 2 - 2} textAnchor="middle" fontSize={7} fontWeight="700" fill="#0f172a" fontFamily="var(--font-mono)" pointerEvents="none">
          SX1276
        </text>
        <text x={14 + (w - 48) / 2} y={h / 2 + 9} textAnchor="middle" fontSize={5.5} fill="#334155" fontFamily="var(--font-mono)" pointerEvents="none">
          868/915MHz
        </text>
        {/* Gold SMA antenna connector on right edge */}
        <rect x={w - 28} y={h / 2 - 9} width={16} height={18} rx={1.5} fill="#eab308" stroke="#a16207" strokeWidth={1} />
        <rect x={w - 12} y={h / 2 - 5} width={10} height={10} rx={1} fill="#ca8a04" stroke="#854d0e" strokeWidth={0.8} />
        <circle cx={w - 20} cy={22} r={2.6} fill="#38bdf8" />
        <text x={w / 2} y={h - 4} textAnchor="middle" fontSize={5.6} fontWeight="700" fill="#c7d2fe" fontFamily="var(--font-mono)" pointerEvents="none">
          {visual?.textOverlay ?? 'LoRa RFM95W'}
        </text>
      </g>
    );
  }

  if (t === 'ir-remote') {
    const keys = ['⏻', 'M', '▶', '−', '+', 'EQ', '0', '1', '2'];
    return (
      <g>
        <rect x={6} y={4} width={w - 12} height={h - 8} rx={6} fill="#181c24" stroke="#475569" strokeWidth={1.4} />
        {/* Top IR emitter dome */}
        <circle cx={w / 2} cy={6} r={3.5} fill="#1e1b4b" stroke="#6366f1" strokeWidth={1} />
        <text x={w / 2} y={18} textAnchor="middle" fontSize={5.5} fontWeight="700" fill="#94a3b8" fontFamily="var(--font-mono)" pointerEvents="none">
          NEC 38kHz IR
        </text>
        {keys.map((k, idx) => {
          const col = idx % 3;
          const row = Math.floor(idx / 3);
          const bx = 14 + col * ((w - 28) / 3);
          const by = 24 + row * ((h - 36) / 3);
          const bw = (w - 36) / 3;
          const bh = Math.max(10, (h - 46) / 3);
          return (
            <g key={k}>
              <rect
                x={bx}
                y={by}
                width={bw}
                height={bh}
                rx={2.5}
                fill={idx === 0 ? '#991b1b' : '#2d3748'}
                stroke="#64748b"
                strokeWidth={0.7}
              />
              <text
                x={bx + bw / 2}
                y={by + bh * 0.68}
                textAnchor="middle"
                fontSize={6.2}
                fontWeight="700"
                fill="#f8fafc"
                fontFamily="var(--font-mono)"
                pointerEvents="none"
              >
                {k}
              </text>
            </g>
          );
        })}
      </g>
    );
  }

  const extSvg = renderExtendedHardwareSvg(part, def, w, h, visual);
  if (extSvg) return extSvg;

  // 17. IC PACKAGES (555, 74HC*, etc.) & GENERIC MODULES
  const isIc = t.startsWith('ic-');
  const fullIcLabel =
    t === 'ic-555'
      ? 'TI NE555P'
      : t === 'ic-74hc595'
        ? 'SN74HC595N'
        : t === 'ic-74hc165'
          ? 'SN74HC165N'
          : t === 'ic-74hc08'
            ? 'SN74HC08N'
            : t === 'ic-74hc04'
              ? 'SN74HC04N'
              : t === 'ic-74hc00'
                ? 'SN74HC00N'
                : t === 'ic-74hc32'
                  ? 'SN74HC32N'
                  : t === 'ic-74hc86'
                    ? 'SN74HC86N'
                    : def.shortName;
  const modFill = isIc
    ? '#14171d'
    : def.category === 'comm'
      ? '#16283a'
      : def.category === 'sensor'
        ? '#142923'
        : def.category === 'power'
          ? '#2a1c14'
          : '#1c2430';
  const modStroke = isIc
    ? '#475569'
    : def.category === 'comm'
      ? '#38bdf8'
      : def.category === 'sensor'
        ? '#22c55e'
        : def.category === 'power'
          ? '#f59e0b'
          : '#4b5563';

  return (
    <g>
      <rect x={0} y={0} width={w} height={h} rx={isIc ? 2 : 4} fill={modFill} stroke={modStroke} strokeWidth={1.3} />
      {isIc && (
        <>
          <path d={`M${w / 2 - 6},0 A6,6 0 0,0 ${w / 2 + 6},0`} fill="#0b0f14" stroke="#475569" />
          <rect x={28} y={6} width={w - 56} height={h - 12} rx={1.5} fill="#0e1116" stroke="#2a3442" strokeWidth={0.8} />
          <circle cx={34} cy={14} r={2} fill="#64748b" />
        </>
      )}
      <text
        x={w / 2}
        y={h / 2 + (visual?.textOverlay ? -3 : 3)}
        textAnchor="middle"
        fontSize={isIc ? 7.2 : 8}
        fontWeight="700"
        fill="#e6edf3"
        fontFamily="var(--font-mono)"
      >
        {fullIcLabel}
      </text>
      {visual?.textOverlay && (
        <text x={w / 2} y={h / 2 + 10} textAnchor="middle" fontSize={7} fill="#38bdf8" fontFamily="var(--font-mono)">
          {visual.textOverlay}
        </text>
      )}
    </g>
  );
};

function mcuLedSig(states?: Record<string, PinElectricalState>): number {
  if (!states) return 0;
  let mask = 0;
  if ((states.D13?.voltage ?? 0) > 1.8 || (states['13']?.voltage ?? 0) > 1.8) mask |= 1;
  if (
    (states.GPIO2?.voltage ?? 0) > 1.8 ||
    (states.GPIO8?.voltage ?? 0) > 1.8 ||
    (states.GPIO48?.voltage ?? 0) > 1.8 ||
    (states.D4?.voltage ?? 0) > 1.8 ||
    (states.GP25?.voltage ?? 0) > 1.8 ||
    (states.PC13?.voltage ?? 0) > 1.8
  ) {
    mask |= 2;
  }
  return mask;
}

function sameLeds(
  a?: ComponentRuntimeVisual['leds'],
  b?: ComponentRuntimeVisual['leds'],
): boolean {
  if (a === b) return true;
  if (!a || !b || a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) {
    if (a[i].color !== b[i].color || Math.abs(a[i].brightness - b[i].brightness) > 0.01 || a[i].burned !== b[i].burned) {
      return false;
    }
  }
  return true;
}

function sameArr<T>(a?: T[], b?: T[]): boolean {
  if (a === b) return true;
  if (!a || !b || a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return false;
  return true;
}

export const HardwareBodySvg = React.memo(HardwareBodySvgImpl, (prev, next) => {
  if (
    prev.part !== next.part ||
    prev.def !== next.def ||
    prev.selected !== next.selected ||
    prev.onInteractiveDown !== next.onInteractiveDown
  ) {
    return false;
  }
  if (prev.def.category === 'mcu') {
    if (mcuLedSig(prev.mcuPinStates) !== mcuLedSig(next.mcuPinStates)) return false;
  }
  if (prev.visual === next.visual) return true;
  if (!prev.visual || !next.visual) return false;
  const pv = prev.visual;
  const nv = next.visual;
  return (
    sameLeds(pv.leds, nv.leds) &&
    pv.pixels === nv.pixels &&
    sameArr(pv.lcdLines, nv.lcdLines) &&
    pv.lcdBacklight === nv.lcdBacklight &&
    sameArr(pv.segments, nv.segments) &&
    pv.servoAngle === nv.servoAngle &&
    pv.stepperAngle === nv.stepperAngle &&
    pv.motorRpm === nv.motorRpm &&
    pv.motorDir === nv.motorDir &&
    pv.relayClosed === nv.relayClosed &&
    pv.buzzerFreqHz === nv.buzzerFreqHz &&
    pv.buzzerActive === nv.buzzerActive &&
    pv.smoke === nv.smoke &&
    pv.textOverlay === nv.textOverlay &&
    pv.lastRfPacket === nv.lastRfPacket
  );
});
