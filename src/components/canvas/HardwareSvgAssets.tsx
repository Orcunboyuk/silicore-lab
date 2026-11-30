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

export const HardwareBodySvg: React.FC<HardwareSvgProps> = ({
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

  // 2. MCU BOARDS (Vector Hardware Artwork preserving exact pin layouts)
  if (def.category === 'mcu') {
    let pcbFill = '#0d636e';
    let pcbStroke = '#1e8a98';
    const chipLabel = def.shortName;
    if (t.includes('nano') || t.includes('bluepill') || t.includes('pro')) {
      pcbFill = '#124182';
      pcbStroke = '#2d6ec4';
    } else if (t.includes('esp') || t.includes('blackpill')) {
      pcbFill = '#181d26';
      pcbStroke = '#3a4558';
    } else if (t.includes('pico') || t.includes('teensy')) {
      pcbFill = '#115e3d';
      pcbStroke = '#209160';
    } else if (t.includes('attiny') || t.includes('mcs51')) {
      pcbFill = '#1d2027';
      pcbStroke = '#4b5563';
    }

    const isDipChip = t === 'attiny85' || t.includes('mcs51');
    const isEsp = t.includes('esp');
    const isPico = t.includes('pico');
    const isNano = t.includes('nano');
    const isMega = t.includes('mega');
    const isUno = t.includes('uno') || t.includes('leonardo');
    const isBluepill = t.includes('bluepill');

    const ledPinD13 = (mcuPinStates?.D13?.voltage ?? 0) > 1.8 || (mcuPinStates?.['13']?.voltage ?? 0) > 1.8;
    const ledPinIo2 = (mcuPinStates?.GPIO2?.voltage ?? 0) > 1.8 || (mcuPinStates?.GP25?.voltage ?? 0) > 1.8 || (mcuPinStates?.PC13?.voltage ?? 0) > 1.8;

    return (
      <g>
        <rect x={0} y={0} width={w} height={h} rx={isDipChip ? 3 : 6} fill={pcbFill} stroke={pcbStroke} strokeWidth={1.6} />

        {/* Subtle silkscreen border & mounting holes */}
        {!isDipChip && (
          <>
            <rect x={6} y={6} width={w - 12} height={h - 12} rx={4} fill="none" stroke="#ffffff" strokeOpacity={0.14} strokeWidth={0.8} />
            <circle cx={12} cy={14} r={3.4} fill="#0b0f14" stroke="#d4af37" strokeWidth={1.5} />
            <circle cx={w - 12} cy={14} r={3.4} fill="#0b0f14" stroke="#d4af37" strokeWidth={1.5} />
            <circle cx={12} cy={h - 14} r={3.4} fill="#0b0f14" stroke="#d4af37" strokeWidth={1.5} />
            <circle cx={w - 12} cy={h - 14} r={3.4} fill="#0b0f14" stroke="#d4af37" strokeWidth={1.5} />
          </>
        )}

        {/* Female Header Strips on top & bottom for Uno / Mega */}
        {(isUno || isMega) && (
          <>
            <rect x={14} y={0} width={Math.min(w - 28, 540)} height={17} rx={1.5} fill="#14171c" stroke="#334155" strokeWidth={0.8} />
            <rect x={14} y={h - 17} width={Math.min(w - 28, 580)} height={17} rx={1.5} fill="#14171c" stroke="#334155" strokeWidth={0.8} />
          </>
        )}

        {/* ARDUINO UNO R3 Detailed Layout */}
        {isUno && (
          <g>
            {/* USB Type-B Connector housing */}
            <rect x={-8} y={32} width={54} height={44} rx={2} fill="#cbd5e1" stroke="#64748b" strokeWidth={1.2} />
            <rect x={-4} y={37} width={44} height={34} rx={1} fill="#e2e8f0" />
            <line x1={8} y1={42} x2={34} y2={42} stroke="#94a3b8" strokeWidth={1.2} />
            <line x1={8} y1={66} x2={34} y2={66} stroke="#94a3b8" strokeWidth={1.2} />
            {/* Black DC Barrel Jack */}
            <rect x={-8} y={214} width={56} height={42} rx={2} fill="#11161d" stroke="#334155" strokeWidth={1.2} />
            <circle cx={8} cy={235} r={7} fill="#05070a" stroke="#475569" strokeWidth={1} />
            {/* ATmega16U2 QFP USB-Serial chip */}
            <rect x={92} y={48} width={28} height={28} rx={2} fill="#11151c" stroke="#334155" strokeWidth={0.9} />
            <circle cx={98} cy={54} r={1.8} fill="#64748b" />
            {/* 16MHz HC-49S Crystal */}
            <rect x={138} y={84} width={34} height={15} rx={7} fill="#d8dee9" stroke="#64748b" strokeWidth={1} />
            {/* Voltage Regulator SOT-223 */}
            <rect x={84} y={142} width={26} height={30} rx={2} fill="#11151c" stroke="#475569" strokeWidth={0.9} />
            <rect x={80} y={147} width={6} height={20} fill="#cbd5e1" />
            {/* ATmega328P DIP-28 IC & Silver Legs */}
            <rect x={218} y={120} width={212} height={60} rx={2.5} fill="#12161e" stroke="#3b4758" strokeWidth={1.2} />
            {Array.from({ length: 14 }, (_, i) => (
              <g key={i}>
                <rect x={228 + i * 14} y={114} width={6} height={6} fill="#cbd5e1" />
                <rect x={228 + i * 14} y={180} width={6} height={6} fill="#cbd5e1" />
              </g>
            ))}
            <path d="M218,142 A8,8 0 0,1 218,158 Z" fill="#090c10" stroke="#475569" strokeWidth={0.8} />
            <text x={324} y={154} textAnchor="middle" fontSize={8.5} fontWeight="600" fill="#cbd5e1" fontFamily="var(--font-mono)">
              ATMEGA328P-PU
            </text>
            {/* 2x3 Gold ICSP Header */}
            <g transform="translate(534, 128)">
              <rect x={-4} y={-4} width={28} height={42} rx={2} fill="#0e131a" stroke="#334155" strokeWidth={0.8} />
              {[0, 1].map((c) =>
                [0, 1, 2].map((r) => (
                  <circle key={`${c}-${r}`} cx={4 + c * 12} cy={5 + r * 12} r={2.5} fill="#eab308" />
                )),
              )}
            </g>
            {/* Reset Button */}
            <g transform="translate(56, 30)">
              <rect x={0} y={0} width={22} height={22} rx={2} fill="#cbd5e1" stroke="#64748b" strokeWidth={0.9} />
              <circle cx={11} cy={11} r={5.5} fill="#dc2626" stroke="#991b1b" strokeWidth={0.8} />
            </g>
            {/* Status SMD LEDs: ON (green), L (amber/D13), TX, RX */}
            <circle cx={496} cy={70} r={3.5} fill="#22c55e" stroke="#0b0f14" strokeWidth={0.7} />
            <text x={505} y={73} fontSize={6.5} fill="#e2e8f0" fontFamily="var(--font-mono)">ON</text>
            <circle cx={454} cy={70} r={3.5} fill={ledPinD13 ? '#f59e0b' : '#422006'} stroke="#0b0f14" strokeWidth={0.7} />
            <text x={463} y={73} fontSize={6.5} fill="#e2e8f0" fontFamily="var(--font-mono)">L</text>
            {/* Silkscreen Title */}
            <text x={324} y={84} textAnchor="middle" fontSize={12} fontWeight="700" letterSpacing="1" fill="#f8fafc" fontFamily="var(--font-mono)">
              SILICORE UNO R3
            </text>
          </g>
        )}

        {/* ARDUINO MEGA 2560 */}
        {isMega && (
          <g>
            <rect x={-8} y={32} width={54} height={44} rx={2} fill="#cbd5e1" stroke="#64748b" strokeWidth={1.2} />
            <rect x={-8} y={h - 86} width={56} height={42} rx={2} fill="#11161d" stroke="#334155" strokeWidth={1.2} />
            {/* ATmega2560 TQFP-100 */}
            <g transform={`translate(${w * 0.54}, ${h * 0.5})`}>
              <rect x={-32} y={-32} width={64} height={64} rx={2} fill="#11151c" stroke="#3b4758" strokeWidth={1.2} />
              <circle cx={-23} cy={-23} r={2} fill="#64748b" />
              <text x={0} y={3} textAnchor="middle" fontSize={7.5} fontWeight="600" fill="#cbd5e1" fontFamily="var(--font-mono)">
                ATMEGA2560
              </text>
            </g>
            <circle cx={w - 42} cy={68} r={3.5} fill="#22c55e" />
            <circle cx={w - 72} cy={68} r={3.5} fill={ledPinD13 ? '#f59e0b' : '#422006'} />
            <text x={w * 0.54} y={76} textAnchor="middle" fontSize={11} fontWeight="700" fill="#f8fafc" fontFamily="var(--font-mono)">
              MEGA 2560
            </text>
          </g>
        )}

        {/* ARDUINO NANO V3 */}
        {isNano && (
          <g>
            <rect x={-6} y={h / 2 - 26} width={40} height={52} rx={2} fill="#cbd5e1" stroke="#64748b" strokeWidth={1.2} />
            <g transform={`translate(${w * 0.5}, ${h * 0.5}) rotate(45)`}>
              <rect x={-22} y={-22} width={44} height={44} rx={2} fill="#11151c" stroke="#475569" strokeWidth={1.1} />
              <circle cx={-15} cy={-15} r={1.8} fill="#64748b" />
            </g>
            <rect x={122} y={h / 2 - 12} width={22} height={24} rx={2} fill="#cbd5e1" stroke="#64748b" strokeWidth={0.9} />
            <circle cx={133} cy={h / 2} r={5} fill="#e2e8f0" stroke="#94a3b8" />
            <circle cx={w - 48} cy={h / 2 - 22} r={3} fill="#22c55e" />
            <circle cx={w - 48} cy={h / 2 + 22} r={3} fill={ledPinD13 ? '#f59e0b' : '#422006'} />
            <text x={w * 0.5} y={h - 32} textAnchor="middle" fontSize={9.5} fontWeight="700" fill="#f8fafc" fontFamily="var(--font-mono)">
              NANO V3
            </text>
          </g>
        )}

        {/* ESP32 / ESP8266 DEVKIT */}
        {isEsp && (
          <g>
            {/* Copper PCB Meander Wi-Fi Antenna in Keepout */}
            <rect x={68} y={14} width={w - 136} height={58} rx={2} fill="#0e1218" stroke="#2d3748" strokeWidth={0.9} />
            <path
              d={`M${w / 2 - 52},66 V24 H${w / 2 - 36} V60 H${w / 2 - 20} V24 H${w / 2 - 4} V60 H${w / 2 + 12} V24 H${w / 2 + 28} V60 H${w / 2 + 44} V24`}
              fill="none"
              stroke="#d4af37"
              strokeWidth={2}
            />
            {/* Brushed Nickel ESP-WROOM-32 RF Shield */}
            <rect x={72} y={76} width={w - 144} height={154} rx={3} fill="#94a3b8" stroke="#64748b" strokeWidth={1.2} />
            <rect x={80} y={84} width={w - 160} height={138} rx={2} fill="#a8b4c4" />
            <text x={w / 2} y={146} textAnchor="middle" fontSize={9} fontWeight="700" fill="#1e293b" fontFamily="var(--font-mono)">
              ESP-WROOM-32
            </text>
            <text x={w / 2} y={162} textAnchor="middle" fontSize={7} fill="#334155" fontFamily="var(--font-mono)">
              Wi-Fi + BLE
            </text>
            {/* CP2102 USB-UART & AMS1117 Regulator */}
            <rect x={w / 2 - 18} y={395} width={36} height={36} rx={2} fill="#11151c" stroke="#334155" strokeWidth={1} />
            <rect x={w / 2 - 14} y={530} width={28} height={24} rx={2} fill="#11151c" stroke="#334155" strokeWidth={1} />
            {/* EN & BOOT Tactile Switches */}
            <rect x={84} y={h - 86} width={28} height={22} rx={2} fill="#cbd5e1" stroke="#64748b" strokeWidth={0.9} />
            <circle cx={98} cy={h - 75} r={5} fill="#1e293b" />
            <text x={98} y={h - 92} textAnchor="middle" fontSize={6.5} fill="#cbd5e1" fontFamily="var(--font-mono)">EN</text>
            <rect x={w - 112} y={h - 86} width={28} height={22} rx={2} fill="#cbd5e1" stroke="#64748b" strokeWidth={0.9} />
            <circle cx={w - 98} cy={h - 75} r={5} fill="#1e293b" />
            <text x={w - 98} y={h - 92} textAnchor="middle" fontSize={6.5} fill="#cbd5e1" fontFamily="var(--font-mono)">BOOT</text>
            {/* Bottom Micro-USB centered cleanly between GND1 (120) and GND2 (190) */}
            <rect x={w / 2 - 24} y={h - 42} width={48} height={34} rx={2} fill="#cbd5e1" stroke="#64748b" strokeWidth={1.1} />
            {/* PWR red LED + IO2 blue LED */}
            <circle cx={98} cy={h - 46} r={3} fill="#ef4444" />
            <circle cx={w - 98} cy={h - 46} r={3} fill={ledPinIo2 ? '#38bdf8' : '#172554'} />
            <text x={w / 2} y={320} textAnchor="middle" fontSize={9.5} fontWeight="700" fill="#f8fafc" fontFamily="var(--font-mono)">
              {chipLabel}
            </text>
          </g>
        )}

        {/* RASPBERRY PI PICO / PICO W */}
        {isPico && (
          <g>
            {/* Top Micro-USB Port (top edge is clear of pins) */}
            <rect x={w / 2 - 28} y={2} width={56} height={34} rx={2} fill="#cbd5e1" stroke="#64748b" strokeWidth={1.2} />
            {/* White BOOTSEL tactile switch */}
            <rect x={w / 2 - 34} y={102} width={42} height={28} rx={3} fill="#f8fafc" stroke="#94a3b8" strokeWidth={1} />
            <circle cx={w / 2 - 13} cy={116} r={6} fill="#cbd5e1" stroke="#64748b" strokeWidth={0.8} />
            <text x={w / 2 - 13} y={96} textAnchor="middle" fontSize={6.5} fill="#d1fae5" fontFamily="var(--font-mono)">BOOTSEL</text>
            {/* Onboard GP25 SMD LED */}
            <circle cx={w / 2 + 24} cy={116} r={3.5} fill={ledPinIo2 ? '#4ade80' : '#064e3b'} stroke="#0b0f14" strokeWidth={0.6} />
            {/* Center RP2040 QFN-56 */}
            <rect x={w / 2 - 38} y={230} width={76} height={76} rx={3} fill="#11151c" stroke="#475569" strokeWidth={1.1} />
            <circle cx={w / 2 - 26} cy={242} r={2} fill="#64748b" />
            <text x={w / 2} y={270} textAnchor="middle" fontSize={8.5} fontWeight="700" fill="#e2e8f0" fontFamily="var(--font-mono)">
              RP2040
            </text>
            {/* Optional CYW43439 RF Shield on Pico W */}
            {t.includes('pico-w') && (
              <rect x={w / 2 - 38} y={368} width={76} height={78} rx={2} fill="#94a3b8" stroke="#64748b" strokeWidth={1} />
            )}
            <text x={w / 2} y={h - 54} textAnchor="middle" fontSize={9.5} fontWeight="700" fill="#f8fafc" fontFamily="var(--font-mono)">
              {chipLabel}
            </text>
          </g>
        )}

        {/* STM32 BLUEPILL */}
        {isBluepill && (
          <g>
            <rect x={w / 2 - 24} y={2} width={48} height={30} rx={2} fill="#cbd5e1" stroke="#64748b" strokeWidth={1.1} />
            <g transform={`translate(${w / 2}, ${h * 0.48}) rotate(45)`}>
              <rect x={-30} y={-30} width={60} height={60} rx={2} fill="#11151c" stroke="#475569" strokeWidth={1.1} />
              <circle cx={-21} cy={-21} r={2} fill="#64748b" />
            </g>
            {/* Yellow BOOT0/1 jumpers */}
            <rect x={w / 2 - 26} y={h - 140} width={52} height={20} rx={2} fill="#eab308" stroke="#854d0e" strokeWidth={0.9} />
            <circle cx={w / 2 + 26} cy={92} r={3.5} fill={ledPinIo2 ? '#4ade80' : '#064e3b'} />
            <text x={w / 2} y={h - 50} textAnchor="middle" fontSize={9} fontWeight="700" fill="#f8fafc" fontFamily="var(--font-mono)">
              {chipLabel}
            </text>
          </g>
        )}

        {/* Fallback Generic MCU Silicon */}
        {!isUno && !isMega && !isNano && !isEsp && !isPico && !isBluepill && (
          <g>
            <rect
              x={w / 2 - (isDipChip ? w * 0.34 : 22)}
              y={h / 2 - (isDipChip ? h * 0.36 : 22)}
              width={isDipChip ? w * 0.68 : 44}
              height={isDipChip ? h * 0.72 : 44}
              rx={2}
              fill="#11151c"
              stroke="#334155"
              strokeWidth={1}
            />
            <circle cx={w / 2 - (isDipChip ? w * 0.24 : 14)} cy={h / 2 - (isDipChip ? h * 0.24 : 14)} r={2} fill="#64748b" />
            <text x={w / 2} y={h - 14} textAnchor="middle" fontSize={9} fontWeight="700" fill="#f8fafc" fontFamily="var(--font-mono)">
              {chipLabel}
            </text>
            <circle cx={w - 20} cy={22} r={3} fill="#22c55e" />
          </g>
        )}
      </g>
    );
  }

  // 3. RESISTOR (Real 4-Band Color Code)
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
        <text x={w / 2} y={h / 2 + 17} textAnchor="middle" fontSize={8} fill="#cbd5e1" fontFamily="var(--font-mono)">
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
    return (
      <g>
        <line x1={8} y1={h / 2} x2={w - 8} y2={h / 2} stroke="#cbd5e1" strokeWidth={2} />
        <rect x={18} y={h / 2 - 6} width={w - 36} height={12} rx={2} fill={t.includes('zener') ? '#dc2626' : '#1e293b'} stroke="#475569" />
        <rect x={w - 25} y={h / 2 - 6} width={4} height={12} fill="#e2e8f0" />
      </g>
    );
  }

  // 5. LED & LED RGB (Real Brightness + Burnout Crack/Smoke)
  if (t === 'led' || t === 'led-rgb') {
    const colorName = String(part.attrs.color ?? 'red').toLowerCase();
    const ledInfo = visual?.leds?.[0];
    const burned = ledInfo?.burned || visual?.smoke;
    const bright = burned ? 0 : (ledInfo?.brightness ?? 0);
    const fillHex = burned ? '#292524' : (LED_HEX[colorName] ?? '#ef4444');
    return (
      <g>
        <line x1={w / 2 - 6} y1={h - 6} x2={w / 2 - 6} y2={h / 2 + 6} stroke="#94a3b8" strokeWidth={2.2} />
        <line x1={w / 2 + 6} y1={h - 8} x2={w / 2 + 6} y2={h / 2 + 6} stroke="#94a3b8" strokeWidth={2.2} />
        {bright > 0.05 && (
          <circle
            cx={w / 2}
            cy={h / 2 - 4}
            r={18 + bright * 8}
            fill={fillHex}
            opacity={0.18 * bright}
          />
        )}
        <circle
          cx={w / 2}
          cy={h / 2 - 4}
          r={13}
          fill={fillHex}
          fillOpacity={burned ? 0.9 : 0.28 + bright * 0.72}
          stroke={burned ? '#ef4444' : fillHex}
          strokeWidth={1.6}
        />
        <circle cx={w / 2 - 4} cy={h / 2 - 8} r={3} fill="#ffffff" fillOpacity={burned ? 0.08 : 0.35 + bright * 0.4} />
        {burned && (
          <g>
            <path d={`M${w / 2 - 5},${h / 2 - 9} L${w / 2 + 4},${h / 2} M${w / 2 + 4},${h / 2 - 9} L${w / 2 - 5},${h / 2}`} stroke="#ef4444" strokeWidth={1.8} />
            <path d={`M${w / 2},${h / 2 - 18} Q${w / 2 - 6},${h / 2 - 26} ${w / 2 + 2},${h / 2 - 34}`} fill="none" stroke="#9ca3af" strokeWidth={2} strokeDasharray="3 2" />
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
        <text x={w / 2} y={h - 4} textAnchor="middle" fontSize={6.5} fill="#cbd5e1" fontFamily="var(--font-mono)">
          {def.shortName}
        </text>
      </g>
    );
  }

  // 8. HD44780 LCD 16x2 / 20x4
  if (t.startsWith('lcd-')) {
    const isFour = t.includes('2004');
    const backlightOn = visual?.lcdBacklight ?? true;
    const lines = visual?.lcdLines ?? (isFour ? ['', '', '', ''] : ['', '']);
    return (
      <g>
        <rect x={0} y={0} width={w} height={h} rx={4} fill="#0f4c3a" stroke="#1e7d60" strokeWidth={1.4} />
        <rect x={8} y={12} width={w - 16} height={h - 24} rx={2} fill="#111827" />
        <rect
          x={14}
          y={18}
          width={w - 28}
          height={h - 36}
          rx={2}
          fill={backlightOn ? '#84cc16' : '#365314'}
          stroke="#1a2e05"
          strokeWidth={1}
        />
        {lines.map((ln, idx) => (
          <text
            key={idx}
            x={20}
            y={34 + idx * 18}
            fontSize={12}
            fontWeight="700"
            fill="#142304"
            fontFamily="var(--font-mono)"
            xmlSpace="preserve"
          >
            {ln}
          </text>
        ))}
      </g>
    );
  }

  // 9. 7-SEGMENT & TM1637
  if (t.includes('seven-seg') || t.includes('tm1637')) {
    const digits = t.includes('4') || t.includes('tm1637') ? 4 : 1;
    const segs = visual?.segments ?? new Array(digits).fill(0);
    return (
      <g>
        <rect x={0} y={0} width={w} height={h} rx={4} fill="#11151c" stroke="#334155" strokeWidth={1.4} />
        {Array.from({ length: digits }, (_, i) => (
          <SevenSegDigitSvg key={i} mask={segs[i] ?? 0} x={10 + i * 26} y={10} scale={1.15} />
        ))}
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
    const rawPos = Number(part.attrs.position ?? part.attrs.value ?? 50);
    const val = Math.max(0, Math.min(1, Number.isFinite(rawPos) ? (rawPos > 1 ? rawPos / 100 : rawPos) : 0.5));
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

  // 13. SERVO MOTOR SG90 / MG996R (Animated Horn)
  if (t.startsWith('servo')) {
    const angle = visual?.servoAngle ?? 90;
    return (
      <g>
        <rect x={4} y={10} width={w - 8} height={h - 20} rx={3} fill={t.includes('mg996') ? '#1e293b' : '#0284c7'} stroke="#38bdf8" strokeWidth={1.2} />
        <circle cx={w * 0.34} cy={h / 2} r={14} fill="#0c4a6e" stroke="#7dd3fc" strokeWidth={1} />
        <g transform={`translate(${w * 0.34},${h / 2}) rotate(${angle - 90})`}>
          <rect x={-4} y={-24} width={8} height={28} rx={4} fill="#f8fafc" stroke="#94a3b8" strokeWidth={0.8} />
          <circle cx={0} cy={0} r={4} fill="#cbd5e1" />
        </g>
        <text x={w * 0.72} y={h / 2 + 3} textAnchor="middle" fontSize={8} fill="#f8fafc" fontFamily="var(--font-mono)">
          {Math.round(angle)}°
        </text>
      </g>
    );
  }

  // 14. STEPPER / DC MOTOR
  if (t.includes('stepper') || t.includes('dc-motor')) {
    const angle = visual?.stepperAngle ?? ((visual?.motorRpm ?? 0) * 3) % 360;
    return (
      <g>
        <rect x={4} y={4} width={w - 8} height={h - 8} rx={6} fill="#1e293b" stroke="#64748b" strokeWidth={1.4} />
        <circle cx={w / 2} cy={h / 2} r={Math.min(w, h) * 0.32} fill="#334155" stroke="#94a3b8" strokeWidth={1.2} />
        <g transform={`translate(${w / 2},${h / 2}) rotate(${angle})`}>
          <circle cx={0} cy={0} r={6} fill="#cbd5e1" />
          <line x1={0} y1={0} x2={0} y2={-Math.min(w, h) * 0.26} stroke="#f59e0b" strokeWidth={2.5} />
        </g>
        <text x={w / 2} y={h - 6} textAnchor="middle" fontSize={7.5} fill="#cbd5e1" fontFamily="var(--font-mono)">
          {def.shortName}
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
        <circle cx={w * 0.28} cy={h / 2} r={18} fill="#cbd5e1" stroke="#64748b" strokeWidth={1.5} />
        <circle cx={w * 0.28} cy={h / 2} r={12} fill="#1e293b" />
        <circle cx={w * 0.72} cy={h / 2} r={18} fill="#cbd5e1" stroke="#64748b" strokeWidth={1.5} />
        <circle cx={w * 0.72} cy={h / 2} r={12} fill="#1e293b" />
        <rect x={w / 2 - 12} y={4} width={24} height={9} rx={3} fill="#e2e8f0" />
        <text x={w / 2} y={h - 4} textAnchor="middle" fontSize={7.5} fill="#f8fafc" fontFamily="var(--font-mono)">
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
        <circle cx={w / 2} cy={h / 2} r={4} fill={active ? '#f59e0b' : '#334155'} />
        {active && (
          <text x={w / 2} y={h - 4} textAnchor="middle" fontSize={7} fill="#f59e0b" fontFamily="var(--font-mono)">
            {Math.round(visual?.buzzerFreqHz ?? 0)}Hz
          </text>
        )}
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
        <rect x={8} y={8} width={w - 16} height={h - 22} rx={2} fill="#0b2d4d" />
        <line x1={16} y1={h / 2} x2={w / 2 - 8} y2={h / 2} stroke="#cbd5e1" strokeWidth={1.8} />
        <line
          x1={w / 2 - 8}
          y1={h / 2}
          x2={w / 2 + 12}
          y2={closed ? h / 2 - 2 : h / 2 - 11}
          stroke={closed ? '#22c55e' : '#f59e0b'}
          strokeWidth={2}
        />
        <text x={w / 2} y={h - 4} textAnchor="middle" fontSize={7} fill="#e2e8f0" fontFamily="var(--font-mono)">
          {closed ? 'NO CLOSED' : 'RELAY'}
        </text>
      </g>
    );
  }

  if (t.startsWith('battery')) {
    return (
      <g>
        <rect x={4} y={6} width={w - 8} height={h - 12} rx={4} fill="#1f2937" stroke="#f59e0b" strokeWidth={1.4} />
        <rect x={4} y={6} width={Math.min(18, w * 0.25)} height={h - 12} rx={3} fill="#b45309" />
        <text x={w / 2 + 4} y={h / 2 + 3} textAnchor="middle" fontSize={8} fontWeight="700" fill="#f8fafc" fontFamily="var(--font-mono)">
          {def.shortName}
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
        <text x={w / 2} y={h - 22} textAnchor="middle" fontSize={8} fontWeight="700" fill={is22 ? '#0f172a' : '#f8fafc'} fontFamily="var(--font-mono)">
          {def.shortName}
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
        {/* Bosch Metallic Pressure Cap */}
        <rect x={w / 2 - 14} y={h / 2 - 16} width={28} height={24} rx={2} fill="#cbd5e1" stroke="#64748b" strokeWidth={1.1} />
        <circle cx={w / 2 + 6} cy={h / 2 - 8} r={2.2} fill="#1e293b" />
        <text x={w / 2} y={h / 2 + 20} textAnchor="middle" fontSize={8} fontWeight="700" fill="#f3e8ff" fontFamily="var(--font-mono)">
          {def.shortName}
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
        <rect x={w / 2 - 14} y={h / 2 - 14} width={28} height={28} rx={2} fill="#11151c" stroke="#475569" />
        <circle cx={w / 2 - 8} cy={h / 2 - 8} r={1.8} fill="#94a3b8" />
        {/* X / Y Axis Arrows */}
        <path d={`M${w / 2 + 20},${h / 2 + 8} H${w - 14} M${w - 18},${h / 2 + 5} L${w - 14},${h / 2 + 8} L${w - 18},${h / 2 + 11}`} stroke="#f8fafc" strokeWidth={1.2} fill="none" />
        <text x={w - 12} y={h / 2 + 4} fontSize={7} fill="#f8fafc" fontFamily="var(--font-mono)">X</text>
        <path d={`M18,${h / 2 + 16} V${h / 2 - 6} M15,${h / 2 - 2} L18,${h / 2 - 6} L21,${h / 2 - 2}`} stroke="#f8fafc" strokeWidth={1.2} fill="none" />
        <text x={24} y={h / 2 - 4} fontSize={7} fill="#f8fafc" fontFamily="var(--font-mono)">Y</text>
        <text x={w / 2} y={h / 2 + 27} textAnchor="middle" fontSize={7.5} fontWeight="700" fill="#e2e8f0" fontFamily="var(--font-mono)">
          MPU6050
        </text>
      </g>
    );
  }

  if (t.includes('ina219')) {
    return (
      <g>
        <rect x={0} y={0} width={w} height={h} rx={4} fill="#0e4f8a" stroke="#38bdf8" strokeWidth={1.4} />
        {/* R100 Current Shunt Resistor */}
        <rect x={20} y={h / 2 - 12} width={36} height={22} rx={2} fill="#11151c" stroke="#cbd5e1" strokeWidth={1} />
        <text x={38} y={h / 2 + 2} textAnchor="middle" fontSize={7.5} fontWeight="700" fill="#f8fafc" fontFamily="var(--font-mono)">R100</text>
        {/* Screw Terminal Block */}
        <rect x={w - 44} y={h / 2 - 14} width={34} height={26} rx={2} fill="#15803d" stroke="#22c55e" strokeWidth={1} />
        <circle cx={w - 35} cy={h / 2 - 1} r={4} fill="#cbd5e1" />
        <circle cx={w - 19} cy={h / 2 - 1} r={4} fill="#cbd5e1" />
        <text x={w / 2} y={h / 2 + 24} textAnchor="middle" fontSize={7.5} fontWeight="700" fill="#e2e8f0" fontFamily="var(--font-mono)">
          INA219
        </text>
      </g>
    );
  }

  if (t.includes('lora') || t.includes('sx1276') || t.includes('rfm95')) {
    return (
      <g>
        <rect x={0} y={0} width={w} height={h} rx={4} fill="#133d32" stroke="#22c55e" strokeWidth={1.4} />
        {/* Metallic SX1276 RF Shield Can */}
        <rect x={w / 2 - 30} y={14} width={60} height={32} rx={2} fill="#94a3b8" stroke="#475569" strokeWidth={1.1} />
        {/* Brass SMA Antenna Port */}
        <rect x={w - 8} y={h / 2 - 8} width={10} height={16} rx={1} fill="#eab308" stroke="#a16207" strokeWidth={0.9} />
        <text x={w / 2} y={29} textAnchor="middle" fontSize={7.5} fontWeight="700" fill="#0f172a" fontFamily="var(--font-mono)">SX1276</text>
        <text x={w / 2} y={40} textAnchor="middle" fontSize={6.5} fill="#1e293b" fontFamily="var(--font-mono)">LoRa RF</text>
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
        <rect x={16} y={h / 2 - 12} width={isCan ? 42 : 30} height={22} rx={2} fill="#11151c" stroke="#475569" />
        <rect x={w - 36} y={h / 2 - 14} width={26} height={28} rx={2} fill="#15803d" stroke="#22c55e" strokeWidth={1} />
        <circle cx={w - 23} cy={h / 2 - 6} r={3.5} fill="#cbd5e1" />
        <circle cx={w - 23} cy={h / 2 + 6} r={3.5} fill="#cbd5e1" />
        <text x={w / 2 - 8} y={h / 2 + 24} textAnchor="middle" fontSize={7.5} fontWeight="700" fill="#f8fafc" fontFamily="var(--font-mono)">
          {isCan ? 'MCP2515 CAN' : 'MAX485'}
        </text>
      </g>
    );
  }

  if (t.includes('gps-neo6m')) {
    return (
      <g>
        <rect x={0} y={0} width={w} height={h} rx={4} fill="#0e4f8a" stroke="#38bdf8" strokeWidth={1.4} />
        {/* Ceramic Patch Antenna */}
        <rect x={w / 2 - 20} y={h / 2 - 18} width={40} height={36} rx={3} fill="#d6c5a3" stroke="#9b8a6b" strokeWidth={1.1} />
        <circle cx={w / 2} cy={h / 2} r={3} fill="#cbd5e1" stroke="#64748b" strokeWidth={0.8} />
        <circle cx={14} cy={h - 14} r={2.5} fill="#22c55e" />
        <text x={w / 2} y={h - 12} textAnchor="middle" fontSize={7} fontWeight="700" fill="#e2e8f0" fontFamily="var(--font-mono)">
          NEO-6M GPS
        </text>
      </g>
    );
  }

  if (t.includes('microsd')) {
    return (
      <g>
        <rect x={0} y={0} width={w} height={h} rx={4} fill="#0e4f8a" stroke="#38bdf8" strokeWidth={1.4} />
        {/* Brushed Steel MicroSD Card Cage */}
        <rect x={w / 2 - 26} y={h / 2 - 16} width={52} height={34} rx={2} fill="#cbd5e1" stroke="#64748b" strokeWidth={1.1} />
        <rect x={w / 2 - 18} y={h / 2 + 12} width={36} height={10} rx={1} fill="#11151c" />
        <text x={w / 2} y={h / 2 + 2} textAnchor="middle" fontSize={7.5} fontWeight="700" fill="#1e293b" fontFamily="var(--font-mono)">
          microSD
        </text>
      </g>
    );
  }

  if (t.startsWith('npn-') || t.startsWith('pnp-') || t.startsWith('nmos-') || t.startsWith('pmos-')) {
    const isFet = t.includes('mos');
    return (
      <g>
        <line x1={10} y1={10} x2={w / 2 - 8} y2={h / 2} stroke="#cbd5e1" strokeWidth={2} />
        <line x1={30} y1={50} x2={w / 2} y2={h / 2} stroke="#cbd5e1" strokeWidth={2} />
        <line x1={50} y1={10} x2={w / 2 + 8} y2={h / 2} stroke="#cbd5e1" strokeWidth={2} />
        {isFet ? (
          <g>
            <rect x={w / 2 - 14} y={h / 2 - 16} width={28} height={10} rx={1} fill="#cbd5e1" stroke="#64748b" />
            <circle cx={w / 2} cy={h / 2 - 11} r={2.5} fill="#0b0f14" />
            <rect x={w / 2 - 14} y={h / 2 - 6} width={28} height={18} rx={1.5} fill="#11151c" stroke="#475569" />
          </g>
        ) : (
          <path d={`M${w / 2 - 13},${h / 2 - 6} A13,13 0 0,1 ${w / 2 + 13},${h / 2 - 6} L${w / 2 + 13},${h / 2 + 8} L${w / 2 - 13},${h / 2 + 8} Z`} fill="#11151c" stroke="#475569" strokeWidth={1.1} />
        )}
        <text x={w / 2} y={h / 2 + 21} textAnchor="middle" fontSize={6.5} fontWeight="700" fill="#cbd5e1" fontFamily="var(--font-mono)">
          {def.shortName}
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

  const extSvg = renderExtendedHardwareSvg(part, def, w, h, visual);
  if (extSvg) return extSvg;

  // 17. IC PACKAGES (555, 74HC*, etc.) & GENERIC MODULES
  const isIc = t.startsWith('ic-');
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
        </>
      )}
      <text
        x={w / 2}
        y={h / 2 + (visual?.textOverlay ? -3 : 3)}
        textAnchor="middle"
        fontSize={isIc ? 8 : 8.5}
        fontWeight="700"
        fill="#e6edf3"
        fontFamily="var(--font-mono)"
      >
        {def.shortName}
      </text>
      {visual?.textOverlay && (
        <text x={w / 2} y={h / 2 + 10} textAnchor="middle" fontSize={7} fill="#38bdf8" fontFamily="var(--font-mono)">
          {visual.textOverlay}
        </text>
      )}
    </g>
  );
};
