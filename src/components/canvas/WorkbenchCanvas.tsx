import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { CATALOG_MAP, resolveCatalogPinId } from '../../catalog';
import { UI_TEXT, type Lang } from '../../i18n';
import type { ComponentDefinition, PinDefinition, PinType } from '../../types/catalog';
import type {
  ElectricalNode,
  PlacedComponent,
  SimStateSnapshot,
  WireConnection,
  WireEndpoint,
} from '../../types/simulator';
import { HardwareBodySvg } from './HardwareSvgAssets';

export interface WorkbenchCanvasProps {
  parts: PlacedComponent[];
  wires: WireConnection[];
  snapshot: SimStateSnapshot | null;
  selectedPartId: string | null;
  selectedPartIds?: string[];
  selectedWireId: string | null;
  toolMode: 'select' | 'dmm';
  wireColor: string;
  dmmProbes: { red: WireEndpoint | null; black: WireEndpoint | null };
  lang: Lang;
  fitSignal?: number;
  zoomDeltaSignal?: { seq: number; factor: number };
  onSelectPart: (partId: string | null) => void;
  onSelectParts?: (partIds: string[]) => void;
  onSelectWire: (wireId: string | null) => void;
  onMovePart: (partId: string, x: number, y: number) => void;
  onMoveParts?: (moves: Array<{ partId: string; x: number; y: number }>) => void;
  onRotatePart: (partId: string) => void;
  onRotateParts?: (partIds: string[]) => void;
  onScalePart?: (partId: string, scale: number) => void;
  onDeletePart: (partId: string) => void;
  onDeleteParts?: (partIds: string[]) => void;
  onAddWire: (wire: WireConnection) => void;
  onDeleteWire: (wireId: string) => void;
  onUpdateWireWaypoints?: (wireId: string, waypoints: { x: number; y: number }[]) => void;
  onSetPartAttrs: (partId: string, patch: Record<string, string | number | boolean>) => void;
  onDmmProbeSelect: (slot: 'red' | 'black', endpoint: WireEndpoint) => void;
  onQuickProbeLogic?: (slot: number, endpoint: WireEndpoint) => void;
  onQuickProbeScope?: (slot: number, endpoint: WireEndpoint) => void;
  onDropNewPart?: (partType: string, x: number, y: number) => void;
  onInspectSelected?: () => void;
  paneLabel?: string;
  splitMode?: 'none' | 'vertical' | 'horizontal';
  onToggleSplit?: () => void;
  onClosePane?: () => void;
}

interface WorldPoint {
  x: number;
  y: number;
}

const GRID_STEP = 10;
const MIN_ZOOM = 0.22;
const MAX_ZOOM = 3.5;
export const MIN_PART_SCALE = 0.5;
export const MAX_PART_SCALE = 2.5;

export function getPartScale(part: PlacedComponent): number {
  const s = typeof part.scale === 'number' && Number.isFinite(part.scale) ? part.scale : 1;
  return Math.max(MIN_PART_SCALE, Math.min(MAX_PART_SCALE, s));
}

function snap(val: number, step = GRID_STEP): number {
  return Math.round(val / step) * step;
}

function endpointKey(ep: WireEndpoint): string {
  return `${ep.partId}:${ep.pinId}`;
}

export function getPinBusTag(
  def: ComponentDefinition,
  pin: PinDefinition,
): { tag: string; color: string; detail: string } | null {
  const tags: string[] = [];
  let color = '#38bdf8';
  const m = def.mcu;
  if (m) {
    if (m.defaultI2c?.sda === pin.id) {
      tags.push('SDA');
      color = '#38bdf8';
    }
    if (m.defaultI2c?.scl === pin.id) {
      tags.push('SCL');
      color = '#0ea5e9';
    }
    if (m.defaultUart?.tx === pin.id) {
      tags.push('TX');
      color = '#fb923c';
    }
    if (m.defaultUart?.rx === pin.id) {
      tags.push('RX');
      color = '#c084fc';
    }
    if (m.defaultSpi?.mosi === pin.id) {
      tags.push('MOSI');
      color = '#fbbf24';
    }
    if (m.defaultSpi?.miso === pin.id) {
      tags.push('MISO');
      color = '#fbbf24';
    }
    if (m.defaultSpi?.sck === pin.id) {
      tags.push('SCK');
      color = '#fbbf24';
    }
    if (m.defaultSpi?.cs === pin.id) {
      tags.push('CS');
      color = '#f59e0b';
    }
  }
  if (tags.length === 0) {
    if (pin.type === 'i2c_sda') { tags.push('SDA'); color = '#38bdf8'; }
    else if (pin.type === 'i2c_scl') { tags.push('SCL'); color = '#0ea5e9'; }
    else if (pin.type === 'uart_tx') { tags.push('TX'); color = '#fb923c'; }
    else if (pin.type === 'uart_rx') { tags.push('RX'); color = '#c084fc'; }
    else if (pin.type === 'spi_mosi') { tags.push('MOSI'); color = '#fbbf24'; }
    else if (pin.type === 'spi_miso') { tags.push('MISO'); color = '#fbbf24'; }
    else if (pin.type === 'spi_sck') { tags.push('SCK'); color = '#fbbf24'; }
    else if (pin.type === 'spi_cs') { tags.push('CS'); color = '#f59e0b'; }
    else if (pin.type === 'onewire') { tags.push('1W'); color = '#34d399'; }
  }
  if (tags.length === 0) return null;
  const upperName = pin.name.toUpperCase();
  const novel = tags.filter((t) => !upperName.includes(t));
  const detail = tags.join('/');
  return { tag: novel.join('/'), color, detail };
}

export function getPinWorldPos(
  part: PlacedComponent,
  def: ComponentDefinition,
  pin: PinDefinition,
): WorldPoint {
  const cx = def.width / 2;
  const cy = def.height / 2;
  const s = getPartScale(part);
  const dx = (pin.x - cx) * s;
  const dy = (pin.y - cy) * s;
  let rx = dx;
  let ry = dy;
  switch (part.rotation) {
    case 90:
      rx = -dy;
      ry = dx;
      break;
    case 180:
      rx = -dx;
      ry = -dy;
      break;
    case 270:
      rx = dy;
      ry = -dx;
      break;
    default:
      break;
  }
  return {
    x: part.x + cx + rx,
    y: part.y + cy + ry,
  };
}

export function getPartBounds(part: PlacedComponent, def: ComponentDefinition) {
  const s = getPartScale(part);
  const rotated = part.rotation === 90 || part.rotation === 270;
  const w = (rotated ? def.height : def.width) * s;
  const h = (rotated ? def.width : def.height) * s;
  const cx = part.x + def.width / 2;
  const cy = part.y + def.height / 2;
  return {
    minX: cx - w / 2,
    minY: cy - h / 2,
    maxX: cx + w / 2,
    maxY: cy + h / 2,
    width: w,
    height: h,
  };
}

function hashOffset(id: string): number {
  let h = 0;
  for (let i = 0; i < id.length; i++) {
    h = ((h << 5) - h + id.charCodeAt(i)) | 0;
  }
  return ((Math.abs(h) % 7) - 3) * 6;
}

function buildRoundedPolylinePath(pts: WorldPoint[], radius = 6): string {
  if (pts.length === 0) return '';
  if (pts.length === 1) return `M ${pts[0].x} ${pts[0].y}`;
  const clean: WorldPoint[] = [pts[0]];
  for (let i = 1; i < pts.length; i++) {
    const prev = clean[clean.length - 1];
    if (Math.hypot(pts[i].x - prev.x, pts[i].y - prev.y) > 0.5) {
      clean.push(pts[i]);
    }
  }
  if (clean.length < 2) return `M ${clean[0].x} ${clean[0].y}`;
  if (clean.length === 2) return `M ${clean[0].x} ${clean[0].y} L ${clean[1].x} ${clean[1].y}`;

  const segs: string[] = [`M ${clean[0].x} ${clean[0].y}`];
  for (let i = 1; i < clean.length - 1; i++) {
    const p0 = clean[i - 1];
    const p1 = clean[i];
    const p2 = clean[i + 1];
    const v1x = p1.x - p0.x;
    const v1y = p1.y - p0.y;
    const v2x = p2.x - p1.x;
    const v2y = p2.y - p1.y;
    const len1 = Math.hypot(v1x, v1y);
    const len2 = Math.hypot(v2x, v2y);
    const r = Math.min(radius, len1 * 0.45, len2 * 0.45);
    if (r < 1) {
      segs.push(`L ${p1.x} ${p1.y}`);
      continue;
    }
    const ax = p1.x - (v1x / len1) * r;
    const ay = p1.y - (v1y / len1) * r;
    const bx = p1.x + (v2x / len2) * r;
    const by = p1.y + (v2y / len2) * r;
    segs.push(`L ${ax.toFixed(1)} ${ay.toFixed(1)} Q ${p1.x} ${p1.y} ${bx.toFixed(1)} ${by.toFixed(1)}`);
  }
  const last = clean[clean.length - 1];
  segs.push(`L ${last.x} ${last.y}`);
  return segs.join(' ');
}

interface ObstacleBox {
  partId: string;
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
}

function getPinOutwardNormal(
  part: PlacedComponent,
  def: ComponentDefinition,
  pin: PinDefinition,
): WorldPoint {
  let nx = 0;
  let ny = 0;
  if (pin.y <= 8) {
    ny = -1;
  } else if (pin.y >= def.height - 8) {
    ny = 1;
  } else if (pin.x <= 8) {
    nx = -1;
  } else if (pin.x >= def.width - 8) {
    nx = 1;
  } else {
    ny = pin.y < def.height / 2 ? -1 : 1;
  }
  switch (part.rotation) {
    case 90:
      return { x: -ny, y: nx };
    case 180:
      return { x: -nx, y: -ny };
    case 270:
      return { x: ny, y: -nx };
    default:
      return { x: nx, y: ny };
  }
}

function segmentIntersectsRect(p1: WorldPoint, p2: WorldPoint, r: ObstacleBox): number {
  const minX = Math.min(p1.x, p2.x);
  const maxX = Math.max(p1.x, p2.x);
  const minY = Math.min(p1.y, p2.y);
  const maxY = Math.max(p1.y, p2.y);
  if (maxX <= r.minX || minX >= r.maxX || maxY <= r.minY || minY >= r.maxY) return 0;
  const overlapX = Math.min(maxX, r.maxX) - Math.max(minX, r.minX);
  const overlapY = Math.min(maxY, r.maxY) - Math.max(minY, r.minY);
  return Math.max(overlapX, overlapY, 1);
}

function scoreOrthogonalCandidate(pts: WorldPoint[], obstacles: ObstacleBox[]): number {
  let len = 0;
  let hits = 0;
  // Skip first (pin->stub) and last (stub->pin) short segments when testing body collisions
  const checkStart = pts.length > 3 ? 1 : 0;
  const checkEnd = pts.length > 3 ? pts.length - 2 : pts.length - 1;
  for (let i = 0; i < pts.length - 1; i++) {
    const a = pts[i];
    const b = pts[i + 1];
    len += Math.abs(b.x - a.x) + Math.abs(b.y - a.y);
    if (i >= checkStart && i < checkEnd) {
      for (const box of obstacles) {
        const overlap = segmentIntersectsRect(a, b, box);
        if (overlap > 0) hits += 8000 + overlap * 40;
      }
    }
  }
  return hits + len * 0.4 + pts.length * 14;
}

function visibleWireColor(raw?: string): string {
  const c = (raw || '#22c55e').trim().toLowerCase();
  if (c === '#111111' || c === '#000000' || c === '#0f172a' || c === '#1e293b' || c === '#18181b') {
    return '#64748b';
  }
  return raw || '#22c55e';
}

function buildOrthogonalPoints(
  a: WorldPoint,
  b: WorldPoint,
  wireId: string,
  waypoints?: WorldPoint[],
  normalA?: WorldPoint,
  normalB?: WorldPoint,
  obstacles: ObstacleBox[] = [],
  wireIndex = 0,
): WorldPoint[] {
  if (waypoints && waypoints.length > 0) {
    const out: WorldPoint[] = [a];
    let cur = a;
    for (const wp of waypoints) {
      if (Math.abs(cur.x - wp.x) > 1 && Math.abs(cur.y - wp.y) > 1) {
        out.push({ x: wp.x, y: cur.y });
      }
      out.push(wp);
      cur = wp;
    }
    if (Math.abs(cur.x - b.x) > 1 && Math.abs(cur.y - b.y) > 1) {
      out.push({ x: b.x, y: cur.y });
    }
    out.push(b);
    return out;
  }

  const dist = Math.hypot(b.x - a.x, b.y - a.y);
  const stubLen = dist < 44 ? Math.max(8, dist * 0.25) : 14 + (wireIndex % 8) * 5;
  const a1 = normalA ? { x: Math.round(a.x + normalA.x * stubLen), y: Math.round(a.y + normalA.y * stubLen) } : a;
  const b1 = normalB ? { x: Math.round(b.x + normalB.x * stubLen), y: Math.round(b.y + normalB.y * stubLen) } : b;

  const lane = ((wireIndex % 15) - 7) * 6;
  const dx = b1.x - a1.x;
  const dy = b1.y - a1.y;
  const midX = Math.round(a1.x + dx / 2 + lane);
  const midY = Math.round(a1.y + dy / 2 + lane);

  const candidates: WorldPoint[][] = [
    [a, a1, { x: b1.x, y: a1.y }, b1, b],
    [a, a1, { x: a1.x, y: b1.y }, b1, b],
    [a, a1, { x: midX, y: a1.y }, { x: midX, y: b1.y }, b1, b],
    [a, a1, { x: a1.x, y: midY }, { x: b1.x, y: midY }, b1, b],
  ];

  if (obstacles.length > 0) {
    let minTop = Infinity;
    let maxBot = -Infinity;
    let minLeft = Infinity;
    let maxRight = -Infinity;
    for (const o of obstacles) {
      minTop = Math.min(minTop, o.minY);
      maxBot = Math.max(maxBot, o.maxY);
      minLeft = Math.min(minLeft, o.minX);
      maxRight = Math.max(maxRight, o.maxX);
    }
    if (Number.isFinite(minTop)) {
      const outerSpread = 16 + (wireIndex % 15) * 6;
      const topY = Math.round(minTop - outerSpread);
      const botY = Math.round(maxBot + outerSpread);
      const leftX = Math.round(minLeft - outerSpread);
      const rightX = Math.round(maxRight + outerSpread);
      candidates.push(
        [a, a1, { x: a1.x, y: topY }, { x: b1.x, y: topY }, b1, b],
        [a, a1, { x: a1.x, y: botY }, { x: b1.x, y: botY }, b1, b],
        [a, a1, { x: leftX, y: a1.y }, { x: leftX, y: b1.y }, b1, b],
        [a, a1, { x: rightX, y: a1.y }, { x: rightX, y: b1.y }, b1, b],
      );

      // Find clear horizontal & vertical inter-component gutters near endpoints
      const gutterXs = [Math.round((a1.x + b1.x) / 2 + lane)];
      const gutterYs = [Math.round((a1.y + b1.y) / 2 + lane)];
      const xsSorted = [...obstacles].sort((p, q) => p.minX - q.minX);
      for (let i = 0; i < xsSorted.length - 1; i++) {
        const gap = xsSorted[i + 1].minX - xsSorted[i].maxX;
        if (gap >= 16) {
          const maxOff = Math.max(4, gap * 0.42);
          const off = Math.max(-maxOff, Math.min(maxOff, lane));
          gutterXs.push(Math.round(xsSorted[i].maxX + gap / 2 + off));
        }
      }
      const ysSorted = [...obstacles].sort((p, q) => p.minY - q.minY);
      for (let i = 0; i < ysSorted.length - 1; i++) {
        const gap = ysSorted[i + 1].minY - ysSorted[i].maxY;
        if (gap >= 16) {
          const maxOff = Math.max(4, gap * 0.42);
          const off = Math.max(-maxOff, Math.min(maxOff, lane));
          gutterYs.push(Math.round(ysSorted[i].maxY + gap / 2 + off));
        }
      }

      for (const gx of gutterXs.slice(0, 4)) {
        candidates.push([a, a1, { x: gx, y: a1.y }, { x: gx, y: b1.y }, b1, b]);
        candidates.push([a, a1, { x: a1.x, y: topY }, { x: gx, y: topY }, { x: gx, y: b1.y }, b1, b]);
        candidates.push([a, a1, { x: a1.x, y: botY }, { x: gx, y: botY }, { x: gx, y: b1.y }, b1, b]);
        candidates.push([a, a1, { x: gx, y: a1.y }, { x: gx, y: topY }, { x: b1.x, y: topY }, b1, b]);
        candidates.push([a, a1, { x: gx, y: a1.y }, { x: gx, y: botY }, { x: b1.x, y: botY }, b1, b]);
        for (const gy of gutterYs.slice(0, 4)) {
          candidates.push([a, a1, { x: a1.x, y: gy }, { x: gx, y: gy }, { x: gx, y: b1.y }, b1, b]);
          candidates.push([a, a1, { x: gx, y: a1.y }, { x: gx, y: gy }, { x: b1.x, y: gy }, b1, b]);
          candidates.push([a, a1, { x: a1.x, y: topY }, { x: gx, y: topY }, { x: gx, y: gy }, { x: b1.x, y: gy }, b1, b]);
          candidates.push([a, a1, { x: a1.x, y: botY }, { x: gx, y: botY }, { x: gx, y: gy }, { x: b1.x, y: gy }, b1, b]);
        }
      }
    }
  }

  let best = candidates[0];
  let bestScore = Infinity;
  for (const cand of candidates) {
    const sc = scoreOrthogonalCandidate(cand, obstacles);
    if (sc < bestScore) {
      bestScore = sc;
      best = cand;
    }
  }
  return best;
}

function getPolylineMidpoint(pts: WorldPoint[]): WorldPoint {
  if (pts.length === 0) return { x: 0, y: 0 };
  if (pts.length === 1) return pts[0];
  let totalLen = 0;
  const segLens: number[] = [];
  for (let i = 0; i < pts.length - 1; i++) {
    const l = Math.hypot(pts[i + 1].x - pts[i].x, pts[i + 1].y - pts[i].y);
    segLens.push(l);
    totalLen += l;
  }
  let target = totalLen / 2;
  for (let i = 0; i < segLens.length; i++) {
    if (target <= segLens[i] || i === segLens.length - 1) {
      const ratio = segLens[i] > 0 ? target / segLens[i] : 0;
      return {
        x: pts[i].x + (pts[i + 1].x - pts[i].x) * ratio,
        y: pts[i].y + (pts[i + 1].y - pts[i].y) * ratio,
      };
    }
    target -= segLens[i];
  }
  return pts[Math.floor(pts.length / 2)];
}

function pinTypeColor(type: PinType): string {
  switch (type) {
    case 'power':
      return '#ef4444';
    case 'gnd':
      return '#64748b';
    case 'i2c_sda':
    case 'i2c_scl':
      return '#38bdf8';
    case 'spi_mosi':
    case 'spi_miso':
    case 'spi_sck':
    case 'spi_cs':
      return '#a855f7';
    case 'uart_tx':
    case 'uart_rx':
      return '#f59e0b';
    case 'pwm':
    case 'analog':
    case 'onewire':
      return '#22c55e';
    default:
      return '#eab308';
  }
}

export function selectPartsInRect(
  parts: PlacedComponent[],
  rect: { minX: number; minY: number; maxX: number; maxY: number },
): string[] {
  const minX = Math.min(rect.minX, rect.maxX);
  const maxX = Math.max(rect.minX, rect.maxX);
  const minY = Math.min(rect.minY, rect.maxY);
  const maxY = Math.max(rect.minY, rect.maxY);
  const hits: string[] = [];
  for (const part of parts) {
    const def = CATALOG_MAP[part.type];
    if (!def) continue;
    const b = getPartBounds(part, def);
    const intersects = b.maxX >= minX && b.minX <= maxX && b.maxY >= minY && b.minY <= maxY;
    if (intersects) hits.push(part.id);
  }
  return hits;
}

export const WorkbenchCanvas: React.FC<WorkbenchCanvasProps> = ({
  parts,
  wires,
  snapshot,
  selectedPartId,
  selectedPartIds,
  selectedWireId,
  toolMode,
  wireColor,
  dmmProbes,
  lang,
  fitSignal = 0,
  zoomDeltaSignal,
  onSelectPart,
  onSelectParts,
  onSelectWire,
  onMovePart,
  onMoveParts,
  onRotatePart,
  onRotateParts,
  onScalePart,
  onDeletePart,
  onDeleteParts,
  onAddWire,
  onDeleteWire,
  onUpdateWireWaypoints,
  onSetPartAttrs,
  onDmmProbeSelect,
  onQuickProbeLogic,
  onQuickProbeScope,
  onDropNewPart,
  onInspectSelected,
  paneLabel,
  splitMode = 'none',
  onToggleSplit,
  onClosePane,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const svgRef = useRef<SVGSVGElement | null>(null);
  const t = UI_TEXT[lang];

  const activeSelectedIds = useMemo(
    () => (selectedPartIds !== undefined ? selectedPartIds : selectedPartId ? [selectedPartId] : []),
    [selectedPartIds, selectedPartId],
  );
  const selectedPartSet = useMemo(() => new Set(activeSelectedIds), [activeSelectedIds]);

  const applySelectedPartIds = useCallback(
    (ids: string[]) => {
      if (onSelectParts) {
        onSelectParts(ids);
      } else {
        onSelectPart(ids[0] ?? null);
      }
    },
    [onSelectParts, onSelectPart],
  );

  const [cam, setCam] = useState<{ panX: number; panY: number; zoom: number }>({
    panX: 80,
    panY: 60,
    zoom: 1,
  });
  const [spacePressed, setSpacePressed] = useState(false);

  // Interactive operations
  const dragPartRef = useRef<{
    items: Array<{ partId: string; origX: number; origY: number }>;
    startClientX: number;
    startClientY: number;
    moved: boolean;
  } | null>(null);

  const marqueeRef = useRef<{
    startWorld: WorldPoint;
    curWorld: WorldPoint;
    startClientX: number;
    startClientY: number;
    additive: boolean;
    baseIds: string[];
    active: boolean;
  } | null>(null);
  const [marqueeBox, setMarqueeBox] = useState<{
    x: number;
    y: number;
    w: number;
    h: number;
  } | null>(null);
  const rightPanMovedRef = useRef(false);

  const panRef = useRef<{
    startClientX: number;
    startClientY: number;
    origPanX: number;
    origPanY: number;
    isRightButton?: boolean;
  } | null>(null);

  const dragWpRef = useRef<{
    wireId: string;
    wpIndex: number;
  } | null>(null);

  const resizePartRef = useRef<{
    partId: string;
    centerX: number;
    centerY: number;
    startDist: number;
    origScale: number;
  } | null>(null);

  const activePointersRef = useRef<Map<number, { x: number; y: number }>>(new Map());
  const pinchRef = useRef<{
    dist: number;
    midX: number;
    midY: number;
    origZoom: number;
    origPanX: number;
    origPanY: number;
  } | null>(null);

  const [wiringFrom, setWiringFrom] = useState<WireEndpoint | null>(null);
  const [wiringWaypoints, setWiringWaypoints] = useState<WorldPoint[]>([]);
  const [mouseWorld, setMouseWorld] = useState<WorldPoint>({ x: 0, y: 0 });
  const [hoveredPin, setHoveredPin] = useState<{ partId: string; pin: PinDefinition } | null>(null);
  const [dmmNextSlot, setDmmNextSlot] = useState<'red' | 'black'>('red');
  const [showVoltages, setShowVoltages] = useState(false);
  const [showPartLabels, setShowPartLabels] = useState(true);
  const [pinContextMenu, setPinContextMenu] = useState<{
    x: number;
    y: number;
    endpoint: WireEndpoint;
    label: string;
  } | null>(null);

  const clientToWorld = useCallback(
    (clientX: number, clientY: number): WorldPoint => {
      const rect = svgRef.current?.getBoundingClientRect();
      if (!rect) return { x: 0, y: 0 };
      return {
        x: (clientX - rect.left - cam.panX) / cam.zoom,
        y: (clientY - rect.top - cam.panY) / cam.zoom,
      };
    },
    [cam],
  );

  // Lookup pin world coordinates and obstacle boxes ONLY when parts change (never on sim snapshot ticks!)
  const { pinWorldMap, obstacleBoxes, partTypeMap } = useMemo(() => {
    const pMap = new Map<
      string,
      {
        point: WorldPoint;
        normal: WorldPoint;
        pin: PinDefinition;
        def: ComponentDefinition;
        part: PlacedComponent;
      }
    >();
    const ptMap = new Map<string, string>();
    const boxes: ObstacleBox[] = [];
    for (const part of parts) {
      ptMap.set(part.id, part.type);
      const def = CATALOG_MAP[part.type];
      if (!def) continue;
      const b = getPartBounds(part, def);
      // Inflate safely so small scaled parts stay valid and wires steer cleanly outside housings
      const insetX = Math.min(4, (b.maxX - b.minX) * 0.08);
      const insetY = Math.min(4, (b.maxY - b.minY) * 0.08);
      boxes.push({
        partId: part.id,
        minX: b.minX + insetX,
        minY: b.minY + insetY,
        maxX: b.maxX - insetX,
        maxY: b.maxY - insetY,
      });
      for (const pin of def.pins) {
        pMap.set(`${part.id}:${pin.id}`, {
          point: getPinWorldPos(part, def, pin),
          normal: getPinOutwardNormal(part, def, pin),
          pin,
          def,
          part,
        });
      }
    }
    return { pinWorldMap: pMap, obstacleBoxes: boxes, partTypeMap: ptMap };
  }, [parts]);

  // Electrical node & ERC lookups update cheaply on snapshot ticks without invalidating wire routing
  const { endpointNetMap, partHasErcMap } = useMemo(() => {
    const nMap = new Map<string, ElectricalNode>();
    if (snapshot) {
      snapshot.nodes.forEach((node) => {
        for (const ep of node.pins) {
          nMap.set(endpointKey(ep), node);
          const pt = partTypeMap.get(ep.partId);
          if (pt) {
            const canon = resolveCatalogPinId(pt, ep.pinId);
            if (canon !== ep.pinId) {
              nMap.set(`${ep.partId}:${canon}`, node);
            }
          }
        }
      });
    }

    const eMap = new Map<string, 'error' | 'warning'>();
    if (snapshot) {
      for (const diag of snapshot.erc) {
        if (diag.severity === 'info') continue;
        for (const pid of diag.partIds) {
          const cur = eMap.get(pid);
          if (diag.severity === 'error' || cur !== 'error') {
            eMap.set(pid, diag.severity);
          }
        }
      }
    }

    return { endpointNetMap: nMap, partHasErcMap: eMap };
  }, [snapshot, partTypeMap]);

  const resolveEndpointKey = useCallback(
    (ep: WireEndpoint): string => {
      const pt = partTypeMap.get(ep.partId);
      const pid = pt ? resolveCatalogPinId(pt, ep.pinId) : ep.pinId;
      return `${ep.partId}:${pid}`;
    },
    [partTypeMap],
  );

  const userAdjustedCamRef = useRef(false);

  // Fit all parts inside viewport
  const fitView = useCallback(() => {
    const el = containerRef.current;
    if (!el) return;
    const cw = el.clientWidth || 800;
    const ch = el.clientHeight || 600;
    if (parts.length === 0) {
      setCam({ panX: cw * 0.15, panY: ch * 0.15, zoom: 1 });
      return;
    }
    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;
    for (const part of parts) {
      const def = CATALOG_MAP[part.type];
      if (!def) continue;
      const b = getPartBounds(part, def);
      minX = Math.min(minX, b.minX);
      minY = Math.min(minY, b.minY);
      maxX = Math.max(maxX, b.maxX);
      maxY = Math.max(maxY, b.maxY);
    }
    if (!Number.isFinite(minX)) return;
    const bw = Math.max(120, maxX - minX);
    const bh = Math.max(120, maxY - minY);
    const pad = 42;
    const nextZoom = Math.max(
      MIN_ZOOM,
      Math.min(1.6, Math.min((cw - pad * 2) / bw, (ch - pad * 2) / bh)),
    );
    const panX = cw / 2 - ((minX + maxX) / 2) * nextZoom;
    const panY = ch / 2 - ((minY + maxY) / 2) * nextZoom;
    setCam({ panX, panY, zoom: nextZoom });
  }, [parts]);

  useEffect(() => {
    userAdjustedCamRef.current = false;
    fitView();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fitSignal]);

  useEffect(() => {
    const el = containerRef.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(() => {
      if (!userAdjustedCamRef.current) fitView();
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, [fitView]);

  useEffect(() => {
    if (!zoomDeltaSignal || zoomDeltaSignal.seq === 0) return;
    const el = containerRef.current;
    const cw = el?.clientWidth ?? 800;
    const ch = el?.clientHeight ?? 600;
    setCam((prev) => {
      const nextZoom = Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, prev.zoom * zoomDeltaSignal.factor));
      const scale = nextZoom / prev.zoom;
      const cx = cw / 2;
      const cy = ch / 2;
      return {
        zoom: nextZoom,
        panX: cx - (cx - prev.panX) * scale,
        panY: cy - (cy - prev.panY) * scale,
      };
    });
  }, [zoomDeltaSignal]);

  const selectedPartObj = useMemo(
    () => (selectedPartId ? parts.find((p) => p.id === selectedPartId) ?? null : null),
    [parts, selectedPartId],
  );
  const selectedPartScale = selectedPartObj ? getPartScale(selectedPartObj) : 1;

  // Global keyboard shortcuts when focus isn't inside an input/editor
  useEffect(() => {
    const isEditable = (target: EventTarget | null) => {
      if (!(target instanceof HTMLElement)) return false;
      const tag = target.tagName;
      return (
        tag === 'INPUT' ||
        tag === 'TEXTAREA' ||
        tag === 'SELECT' ||
        target.isContentEditable ||
        Boolean(target.closest('.cm-editor'))
      );
    };

    const onKeyDown = (e: KeyboardEvent) => {
      if (isEditable(e.target)) return;
      if (e.code === 'Space') {
        setSpacePressed(true);
      } else if (e.key === 'Escape') {
        if (pinContextMenu) {
          setPinContextMenu(null);
        } else if (marqueeRef.current) {
          marqueeRef.current = null;
          setMarqueeBox(null);
        } else if (wiringFrom) {
          setWiringFrom(null);
          setWiringWaypoints([]);
        } else {
          applySelectedPartIds([]);
          onSelectWire(null);
        }
      } else if ((e.ctrlKey || e.metaKey) && !e.altKey && (e.key === 'a' || e.key === 'A')) {
        e.preventDefault();
        applySelectedPartIds(parts.map((p) => p.id));
        onSelectWire(null);
      } else if ((e.key === 'r' || e.key === 'R') && activeSelectedIds.length > 0 && !e.ctrlKey && !e.metaKey) {
        e.preventDefault();
        if (onRotateParts) onRotateParts(activeSelectedIds);
        else if (selectedPartId) onRotatePart(selectedPartId);
      } else if (e.key === 'Delete' || e.key === 'Backspace') {
        if (selectedWireId) {
          e.preventDefault();
          onDeleteWire(selectedWireId);
          onSelectWire(null);
        } else if (activeSelectedIds.length > 0) {
          e.preventDefault();
          if (onDeleteParts) onDeleteParts(activeSelectedIds);
          else if (selectedPartId) onDeletePart(selectedPartId);
          applySelectedPartIds([]);
        }
      } else if ((e.key === 'f' || e.key === 'F') && !e.ctrlKey && !e.metaKey) {
        e.preventDefault();
        fitView();
      } else if (e.key === '[' && selectedPartId && onScalePart && !e.ctrlKey && !e.metaKey) {
        e.preventDefault();
        onScalePart(selectedPartId, Math.max(MIN_PART_SCALE, +(selectedPartScale - 0.1).toFixed(2)));
      } else if (e.key === ']' && selectedPartId && onScalePart && !e.ctrlKey && !e.metaKey) {
        e.preventDefault();
        onScalePart(selectedPartId, Math.min(MAX_PART_SCALE, +(selectedPartScale + 0.1).toFixed(2)));
      } else if (e.key === '0' && selectedPartId && onScalePart && !e.ctrlKey && !e.metaKey) {
        e.preventDefault();
        onScalePart(selectedPartId, 1);
      }
    };

    const onKeyUp = (e: KeyboardEvent) => {
      if (e.code === 'Space') setSpacePressed(false);
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
    };
  }, [
    parts,
    wiringFrom,
    pinContextMenu,
    selectedPartId,
    activeSelectedIds,
    selectedWireId,
    selectedPartScale,
    onRotatePart,
    onRotateParts,
    onScalePart,
    onDeletePart,
    onDeleteParts,
    onDeleteWire,
    applySelectedPartIds,
    onSelectWire,
    fitView,
  ]);

  // Cancel wiring if toolMode changes away from select
  useEffect(() => {
    if (toolMode !== 'select' && wiringFrom) {
      setWiringFrom(null);
      setWiringWaypoints([]);
    }
  }, [toolMode, wiringFrom]);

  const handleWheel = (e: React.WheelEvent<SVGSVGElement>) => {
    e.preventDefault();
    userAdjustedCamRef.current = true;
    const rect = svgRef.current?.getBoundingClientRect();
    if (!rect) return;
    const mx = e.clientX - rect.left;
    const my = e.clientY - rect.top;
    const factor = e.deltaY < 0 ? 1.1 : 1 / 1.1;
    setCam((prev) => {
      const nextZoom = Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, prev.zoom * factor));
      const scale = nextZoom / prev.zoom;
      return {
        zoom: nextZoom,
        panX: mx - (mx - prev.panX) * scale,
        panY: my - (my - prev.panY) * scale,
      };
    });
  };

  const handleSvgPointerDown = (e: React.PointerEvent<SVGSVGElement>) => {
    if (e.pointerType === 'touch') {
      activePointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (activePointersRef.current.size === 2) {
        const pts = Array.from(activePointersRef.current.values());
        const dist = Math.max(10, Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y));
        const rect = svgRef.current?.getBoundingClientRect();
        const midX = (pts[0].x + pts[1].x) / 2 - (rect?.left ?? 0);
        const midY = (pts[0].y + pts[1].y) / 2 - (rect?.top ?? 0);
        panRef.current = null;
        dragPartRef.current = null;
        dragWpRef.current = null;
        resizePartRef.current = null;
        pinchRef.current = {
          dist,
          midX,
          midY,
          origZoom: cam.zoom,
          origPanX: cam.panX,
          origPanY: cam.panY,
        };
        try {
          (e.currentTarget as Element).setPointerCapture(e.pointerId);
        } catch {
          // Ignore capture errors on synthetic events
        }
        return;
      }
    }

    // Middle mouse button or Space+left drag pans canvas
    if (e.button === 1 || (e.button === 0 && spacePressed)) {
      e.preventDefault();
      panRef.current = {
        startClientX: e.clientX,
        startClientY: e.clientY,
        origPanX: cam.panX,
        origPanY: cam.panY,
      };
      (e.currentTarget as Element).setPointerCapture(e.pointerId);
      return;
    }

    // Right click cancels active wire; otherwise right-drag pans canvas
    if (e.button === 2) {
      if (wiringFrom) {
        e.preventDefault();
        setWiringFrom(null);
        setWiringWaypoints([]);
        return;
      }
      const target = e.target as Element;
      const isBg = target === svgRef.current || target.getAttribute('data-canvas-bg') === '1';
      if (isBg) {
        e.preventDefault();
        rightPanMovedRef.current = false;
        panRef.current = {
          startClientX: e.clientX,
          startClientY: e.clientY,
          origPanX: cam.panX,
          origPanY: cam.panY,
          isRightButton: true,
        };
        try {
          (e.currentTarget as Element).setPointerCapture(e.pointerId);
        } catch {
          // Ignore capture errors on synthetic events
        }
        return;
      }
    }

    // Clicking empty canvas background
    const target = e.target as Element;
    const isBackground =
      target === svgRef.current || target.getAttribute('data-canvas-bg') === '1';

    if (!isBackground || e.button !== 0) return;

    if (wiringFrom) {
      const wpt = clientToWorld(e.clientX, e.clientY);
      setWiringWaypoints((prev) => [...prev, { x: snap(wpt.x), y: snap(wpt.y) }]);
      return;
    }

    if (panRef.current) return;
    setPinContextMenu(null);

    // Touch single-finger drag pans canvas; mouse left-drag draws marquee selection box
    if (e.pointerType === 'touch' || toolMode !== 'select') {
      applySelectedPartIds([]);
      onSelectWire(null);
      panRef.current = {
        startClientX: e.clientX,
        startClientY: e.clientY,
        origPanX: cam.panX,
        origPanY: cam.panY,
      };
      try {
        (e.currentTarget as Element).setPointerCapture(e.pointerId);
      } catch {
        // Ignore capture errors on synthetic events
      }
      return;
    }

    const startWorld = clientToWorld(e.clientX, e.clientY);
    const additive = e.shiftKey || e.ctrlKey || e.metaKey;
    onSelectWire(null);
    marqueeRef.current = {
      startWorld,
      curWorld: startWorld,
      startClientX: e.clientX,
      startClientY: e.clientY,
      additive,
      baseIds: additive ? [...activeSelectedIds] : [],
      active: false,
    };
    try {
      (e.currentTarget as Element).setPointerCapture(e.pointerId);
    } catch {
      // Ignore capture errors on synthetic events
    }
  };

  const lastMarqueeIdsRef = useRef<string[]>([]);

  const handleSvgPointerMove = (e: React.PointerEvent<SVGSVGElement>) => {
    if (e.pointerType === 'touch' && activePointersRef.current.has(e.pointerId)) {
      activePointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (pinchRef.current && activePointersRef.current.size >= 2) {
        const pts = Array.from(activePointersRef.current.values());
        const dist = Math.max(10, Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y));
        const rect = svgRef.current?.getBoundingClientRect();
        const midX = (pts[0].x + pts[1].x) / 2 - (rect?.left ?? 0);
        const midY = (pts[0].y + pts[1].y) / 2 - (rect?.top ?? 0);
        const p = pinchRef.current;
        const nextZoom = Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, p.origZoom * (dist / p.dist)));
        const scale = nextZoom / p.origZoom;
        userAdjustedCamRef.current = true;
        setCam({
          zoom: nextZoom,
          panX: midX - (p.midX - p.origPanX) * scale,
          panY: midY - (p.midY - p.origPanY) * scale,
        });
        return;
      }
    }

    // Fast path: skip all coordinate math & state updates when idle mouse hovers over canvas
    if (
      !wiringFrom &&
      !panRef.current &&
      !marqueeRef.current &&
      !dragWpRef.current &&
      !resizePartRef.current &&
      !dragPartRef.current
    ) {
      return;
    }

    const worldPt = clientToWorld(e.clientX, e.clientY);
    if (wiringFrom) {
      const sx = snap(worldPt.x);
      const sy = snap(worldPt.y);
      setMouseWorld((prev) => (prev.x === sx && prev.y === sy ? prev : { x: sx, y: sy }));
    }

    if (panRef.current) {
      userAdjustedCamRef.current = true;
      const dx = e.clientX - panRef.current.startClientX;
      const dy = e.clientY - panRef.current.startClientY;
      if (panRef.current.isRightButton && Math.hypot(dx, dy) > 4) {
        rightPanMovedRef.current = true;
      }
      setCam((prev) => ({
        ...prev,
        panX: panRef.current!.origPanX + dx,
        panY: panRef.current!.origPanY + dy,
      }));
      return;
    }

    if (marqueeRef.current) {
      const m = marqueeRef.current;
      const screenDist = Math.hypot(e.clientX - m.startClientX, e.clientY - m.startClientY);
      if (!m.active && screenDist < 4) return;
      m.active = true;
      m.curWorld = worldPt;
      const minX = Math.min(m.startWorld.x, worldPt.x);
      const minY = Math.min(m.startWorld.y, worldPt.y);
      const maxX = Math.max(m.startWorld.x, worldPt.x);
      const maxY = Math.max(m.startWorld.y, worldPt.y);
      setMarqueeBox({ x: minX, y: minY, w: maxX - minX, h: maxY - minY });
      const inside = selectPartsInRect(parts, { minX, minY, maxX, maxY });
      const combined = m.additive ? Array.from(new Set([...m.baseIds, ...inside])) : inside;
      const prevIds = lastMarqueeIdsRef.current;
      if (combined.length !== prevIds.length || combined.some((id, i) => id !== prevIds[i])) {
        lastMarqueeIdsRef.current = combined;
        applySelectedPartIds(combined);
      }
      return;
    }

    if (dragWpRef.current && onUpdateWireWaypoints) {
      const wire = wires.find((w) => w.id === dragWpRef.current!.wireId);
      if (wire && wire.waypoints) {
        const next = wire.waypoints.map((pt, idx) =>
          idx === dragWpRef.current!.wpIndex ? { x: snap(worldPt.x), y: snap(worldPt.y) } : pt,
        );
        onUpdateWireWaypoints(wire.id, next);
      }
      return;
    }

    if (resizePartRef.current && onScalePart) {
      const r = resizePartRef.current;
      const curDist = Math.hypot(worldPt.x - r.centerX, worldPt.y - r.centerY);
      const rawScale = r.origScale * (curDist / Math.max(10, r.startDist));
      const nextScale = Math.round(Math.max(MIN_PART_SCALE, Math.min(MAX_PART_SCALE, rawScale)) * 20) / 20;
      onScalePart(r.partId, nextScale);
      return;
    }

    if (dragPartRef.current) {
      const d = dragPartRef.current;
      const screenDist = Math.hypot(e.clientX - d.startClientX, e.clientY - d.startClientY);
      if (!d.moved && screenDist < 4) return;
      d.moved = true;
      const dxWorld = (e.clientX - d.startClientX) / cam.zoom;
      const dyWorld = (e.clientY - d.startClientY) / cam.zoom;
      if (d.items.length > 1 && onMoveParts) {
        onMoveParts(
          d.items.map((it) => ({
            partId: it.partId,
            x: snap(it.origX + dxWorld),
            y: snap(it.origY + dyWorld),
          })),
        );
      } else if (d.items.length > 0) {
        const first = d.items[0];
        onMovePart(first.partId, snap(first.origX + dxWorld), snap(first.origY + dyWorld));
      }
    }
  };

  const handleSvgPointerUp = (e: React.PointerEvent<SVGSVGElement>) => {
    activePointersRef.current.delete(e.pointerId);
    if (activePointersRef.current.size < 2) {
      pinchRef.current = null;
    }
    if (marqueeRef.current) {
      const m = marqueeRef.current;
      if (!m.active && !m.additive) {
        applySelectedPartIds([]);
      }
      marqueeRef.current = null;
      lastMarqueeIdsRef.current = [];
      setMarqueeBox(null);
    }
    panRef.current = null;
    dragPartRef.current = null;
    dragWpRef.current = null;
    resizePartRef.current = null;
    try {
      if ((e.currentTarget as Element).hasPointerCapture(e.pointerId)) {
        (e.currentTarget as Element).releasePointerCapture(e.pointerId);
      }
    } catch {
      // Ignore if capture already released
    }
  };

  const handlePinClick = (e: React.MouseEvent, partId: string, pin: PinDefinition) => {
    e.stopPropagation();
    const ep: WireEndpoint = { partId, pinId: pin.id };

    if (toolMode === 'dmm') {
      const slot = e.altKey || e.button === 2 ? 'black' : dmmNextSlot;
      onDmmProbeSelect(slot, ep);
      setDmmNextSlot(slot === 'red' ? 'black' : 'red');
      return;
    }

    if (!wiringFrom) {
      setWiringFrom(ep);
      setWiringWaypoints([]);
      onSelectWire(null);
      return;
    }

    if (wiringFrom.partId === ep.partId && wiringFrom.pinId === ep.pinId) {
      setWiringFrom(null);
      setWiringWaypoints([]);
      return;
    }

    const wireId = `w_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
    onAddWire({
      id: wireId,
      from: wiringFrom,
      to: ep,
      color: wireColor,
      waypoints: wiringWaypoints.length > 0 ? wiringWaypoints : undefined,
    });
    setWiringFrom(null);
    setWiringWaypoints([]);
  };

  // Highlighted electrical net when hovering a pin
  const hoveredNetId = hoveredPin
    ? endpointNetMap.get(`${hoveredPin.partId}:${hoveredPin.pin.id}`)?.netId
    : undefined;

  const wiredPinSet = useMemo(() => {
    const s = new Set<string>();
    for (const w of wires) {
      s.add(resolveEndpointKey(w.from));
      s.add(resolveEndpointKey(w.to));
    }
    return s;
  }, [wires, resolveEndpointKey]);

  // Format hovered pin live electrical readout
  const hoveredPinReadout = useMemo(() => {
    if (!hoveredPin) return null;
    const key = `${hoveredPin.partId}:${hoveredPin.pin.id}`;
    const info = pinWorldMap.get(key);
    if (!info) return null;
    const node = endpointNetMap.get(key);
    const mcuTel = snapshot?.mcuTelemetry.get(hoveredPin.partId);
    const pinState = mcuTel?.pinStates[hoveredPin.pin.id];
    const voltage = pinState?.digitalOut ? pinState.voltage : (node?.voltage ?? pinState?.voltage);
    const currentMa = pinState?.currentMa ?? node?.totalCurrentMa;
    const busInfo = getPinBusTag(info.def, hoveredPin.pin);
    return {
      point: info.point,
      pin: hoveredPin.pin,
      partLabel: info.part.label || info.def.shortName,
      busDetail: busInfo?.detail ?? (hoveredPin.pin.pwmCapable ? 'PWM' : hoveredPin.pin.type === 'analog' ? 'ADC' : ''),
      voltage: voltage !== undefined ? `${voltage.toFixed(2)}V` : 'Z',
      current: currentMa !== undefined && Math.abs(currentMa) > 0.05 ? `${currentMa.toFixed(1)}mA` : '',
      mode: pinState?.mode ?? hoveredPin.pin.type.toUpperCase(),
      netName: node?.name,
    };
  }, [hoveredPin, pinWorldMap, endpointNetMap, snapshot]);

  // Stable interactive handler so React.memo(HardwareBodySvg) stays cache-hit during pan/zoom/marquee
  const handleInteractiveAttr = useCallback(
    (p: PlacedComponent, patch: Record<string, string | number | boolean>) => {
      onSetPartAttrs(p.id, patch);
    },
    [onSetPartAttrs],
  );

  // Precompute rendered wires geometry ONLY when parts/wires change (decoupled from 30Hz sim snapshot ticks!)
  const wireGeometries = useMemo(() => {
    return wires
      .map((wire, idx) => {
        const keyA = resolveEndpointKey(wire.from);
        const keyB = resolveEndpointKey(wire.to);
        const infoA = pinWorldMap.get(keyA);
        const infoB = pinWorldMap.get(keyB);
        if (!infoA || !infoB) return null;
        const pts = buildOrthogonalPoints(
          infoA.point,
          infoB.point,
          wire.id,
          wire.waypoints,
          infoA.normal,
          infoB.normal,
          obstacleBoxes,
          idx,
        );
        const pathD = buildRoundedPolylinePath(pts, 6);
        const mid = getPolylineMidpoint(pts);
        return { wire, pts, pathD, mid, keyA };
      })
      .filter((x): x is NonNullable<typeof x> => x !== null);
  }, [wires, pinWorldMap, obstacleBoxes, resolveEndpointKey]);

  // Live rubber-band path while routing a new wire
  const liveWirePath = useMemo(() => {
    if (!wiringFrom) return null;
    const startInfo = pinWorldMap.get(resolveEndpointKey(wiringFrom));
    if (!startInfo) return null;
    const pts = buildOrthogonalPoints(
      startInfo.point,
      mouseWorld,
      'preview',
      wiringWaypoints,
      startInfo.normal,
    );
    return buildRoundedPolylinePath(pts, 6);
  }, [wiringFrom, wiringWaypoints, mouseWorld, pinWorldMap, resolveEndpointKey]);

  const gridMinor = GRID_STEP * cam.zoom;
  const gridMajor = GRID_STEP * 5 * cam.zoom;

  return (
    <div
      ref={containerRef}
      className="workbench-canvas-root"
      style={{
        position: 'relative',
        width: '100%',
        height: '100%',
        overflow: 'hidden',
        background: 'var(--bg-canvas)',
        userSelect: 'none',
      }}
      onContextMenu={(e) => {
        if (wiringFrom) e.preventDefault();
      }}
      onDragOver={(e) => {
        if (onDropNewPart && e.dataTransfer.types.includes('application/x-silicore-part')) {
          e.preventDefault();
          e.dataTransfer.dropEffect = 'copy';
        }
      }}
      onDrop={(e) => {
        if (!onDropNewPart) return;
        const partType = e.dataTransfer.getData('application/x-silicore-part');
        if (!partType) return;
        e.preventDefault();
        const def = CATALOG_MAP[partType];
        const pt = clientToWorld(e.clientX, e.clientY);
        const dropX = snap(pt.x - (def?.width ?? 60) / 2);
        const dropY = snap(pt.y - (def?.height ?? 60) / 2);
        onDropNewPart(partType, dropX, dropY);
      }}
    >
      <svg
        ref={svgRef}
        data-testid="workbench-svg"
        width="100%"
        height="100%"
        style={{
          display: 'block',
          touchAction: 'none',
          cursor: spacePressed || panRef.current
            ? 'grabbing'
            : toolMode === 'dmm'
              ? 'crosshair'
              : wiringFrom
                ? 'crosshair'
                : 'default',
        }}
        onWheel={handleWheel}
        onPointerDown={handleSvgPointerDown}
        onPointerMove={handleSvgPointerMove}
        onPointerUp={handleSvgPointerUp}
        onPointerCancel={handleSvgPointerUp}
        onContextMenu={(e) => {
          if (rightPanMovedRef.current || wiringFrom) {
            e.preventDefault();
            rightPanMovedRef.current = false;
          }
        }}
      >
        <defs>
          <pattern
            id="silicore-grid-minor"
            width={gridMinor}
            height={gridMinor}
            x={cam.panX % gridMinor}
            y={cam.panY % gridMinor}
            patternUnits="userSpaceOnUse"
          >
            <path
              d={`M ${gridMinor} 0 L 0 0 0 ${gridMinor}`}
              fill="none"
              stroke="var(--grid-minor)"
              strokeWidth={1}
            />
          </pattern>
          <pattern
            id="silicore-grid-major"
            width={gridMajor}
            height={gridMajor}
            x={cam.panX % gridMajor}
            y={cam.panY % gridMajor}
            patternUnits="userSpaceOnUse"
          >
            <rect width={gridMajor} height={gridMajor} fill="url(#silicore-grid-minor)" />
            <path
              d={`M ${gridMajor} 0 L 0 0 0 ${gridMajor}`}
              fill="none"
              stroke="var(--grid-major)"
              strokeWidth={1}
            />
          </pattern>
        </defs>

        {/* Infinite SVG Grid Background */}
        <rect
          data-canvas-bg="1"
          width="100%"
          height="100%"
          fill="url(#silicore-grid-major)"
        />

        {/* World Space Layer */}
        <g transform={`translate(${cam.panX}, ${cam.panY}) scale(${cam.zoom})`}>
          {/* Layer 1: Parts (Hardware bodies below jumper wires except pins interactive on top) */}
          {parts.map((part) => {
            const def = CATALOG_MAP[part.type];
            if (!def) return null;
            const visual = snapshot?.visuals.get(part.id);
            const branch = snapshot?.branches.get(part.id);
            const ercSev = partHasErcMap.get(part.id);
            const selected = selectedPartSet.has(part.id);
            const isPrimarySelected = selected && activeSelectedIds.length === 1;
            const w = def.width;
            const h = def.height;
            const s = getPartScale(part);
            const isBreadboard = part.type.toLowerCase().startsWith('breadboard');

            return (
              <g
                key={part.id}
                data-part-id={part.id}
                data-selected={selected ? '1' : undefined}
                transform={`translate(${part.x + w / 2}, ${part.y + h / 2}) rotate(${part.rotation}) scale(${s}) translate(${-w / 2}, ${-h / 2})`}
                onPointerDown={(e) => {
                  if (e.button !== 0 || spacePressed) return;
                  e.stopPropagation();
                  onSelectWire(null);
                  const isToggle = e.shiftKey || e.ctrlKey || e.metaKey;
                  let nextIds: string[];
                  if (isToggle) {
                    nextIds = selectedPartSet.has(part.id)
                      ? activeSelectedIds.filter((id) => id !== part.id)
                      : [...activeSelectedIds, part.id];
                    applySelectedPartIds(nextIds);
                    return;
                  }
                  if (selectedPartSet.has(part.id) && activeSelectedIds.length > 1) {
                    nextIds = activeSelectedIds;
                  } else {
                    nextIds = [part.id];
                    applySelectedPartIds(nextIds);
                  }
                  const dragItems = nextIds
                    .map((id) => parts.find((p) => p.id === id))
                    .filter((p): p is PlacedComponent => Boolean(p))
                    .map((p) => ({ partId: p.id, origX: p.x, origY: p.y }));
                  dragPartRef.current = {
                    items: dragItems,
                    startClientX: e.clientX,
                    startClientY: e.clientY,
                    moved: false,
                  };
                }}
              >
                <HardwareBodySvg
                  part={part}
                  def={def}
                  visual={visual}
                  mcuPinStates={snapshot?.mcuTelemetry.get(part.id)?.pinStates}
                  selected={selected}
                  onInteractiveDown={handleInteractiveAttr}
                  onInteractiveUp={handleInteractiveAttr}
                  onInteractiveToggle={handleInteractiveAttr}
                />

                {/* Per-MCU Independent Power & Run/Pause Mini Control Strip */}
                {def.category === 'mcu' && (() => {
                  const isPowered = part.attrs.powered !== false;
                  const isMcuRunning = part.attrs.mcuRunning !== false;
                  const idW = Math.max(30, part.id.length * 5.6 + 10);
                  const barW = idW + 64;
                  const barX = Math.max(4, (w - barW) / 2);
                  const barY = -20;
                  return (
                    <>
                      <g
                        data-testid={`mcu-controls-${part.id}`}
                        transform={`translate(${barX}, ${barY})`}
                        onPointerDown={(e) => e.stopPropagation()}
                      >
                        <rect
                          x={0}
                          y={0}
                          width={barW}
                          height={16}
                          rx={3}
                          fill="#0b0f14"
                          fillOpacity={0.94}
                          stroke={isPowered ? '#334155' : '#dc2626'}
                          strokeWidth={0.9}
                        />
                        <text
                          x={6}
                          y={11}
                          fontSize={7.8}
                          fontWeight="700"
                          fill="#e2e8f0"
                          fontFamily="var(--font-mono)"
                          pointerEvents="none"
                        >
                          {part.id}
                        </text>
                        {/* Power ON/OFF Button */}
                        <g
                          data-testid={`mcu-pwr-${part.id}`}
                          style={{ cursor: 'pointer' }}
                          onClick={(e) => {
                            e.stopPropagation();
                            onSetPartAttrs(part.id, { powered: !isPowered });
                          }}
                        >
                          <title>{isPowered ? (lang === 'tr' ? 'MCU Gücünü Kes' : 'Power Off MCU') : (lang === 'tr' ? 'MCU Gücünü Aç' : 'Power On MCU')}</title>
                          <rect
                            x={idW + 2}
                            y={2}
                            width={28}
                            height={12}
                            rx={2}
                            fill={isPowered ? '#14532d' : '#7f1d1d'}
                            stroke={isPowered ? '#22c55e' : '#ef4444'}
                            strokeWidth={0.8}
                          />
                          <text
                            x={idW + 16}
                            y={10.4}
                            textAnchor="middle"
                            fontSize={6.8}
                            fontWeight="700"
                            fill={isPowered ? '#86efac' : '#fecaca'}
                            fontFamily="var(--font-mono)"
                            pointerEvents="none"
                          >
                            {isPowered ? 'PWR' : 'OFF'}
                          </text>
                        </g>
                        {/* Run / Pause Button */}
                        <g
                          data-testid={`mcu-run-${part.id}`}
                          style={{ cursor: 'pointer' }}
                          onClick={(e) => {
                            e.stopPropagation();
                            onSetPartAttrs(part.id, { mcuRunning: !isMcuRunning });
                          }}
                        >
                          <title>{isMcuRunning ? (lang === 'tr' ? 'Bu MCU\'yu Duraklat' : 'Pause This MCU') : (lang === 'tr' ? 'Bu MCU\'yu Başlat' : 'Run This MCU')}</title>
                          <rect
                            x={idW + 33}
                            y={2}
                            width={28}
                            height={12}
                            rx={2}
                            fill={!isPowered ? '#1e293b' : isMcuRunning ? '#0c4a6e' : '#78350f'}
                            stroke={!isPowered ? '#475569' : isMcuRunning ? '#38bdf8' : '#f59e0b'}
                            strokeWidth={0.8}
                          />
                          <text
                            x={idW + 47}
                            y={10.4}
                            textAnchor="middle"
                            fontSize={6.8}
                            fontWeight="700"
                            fill={!isPowered ? '#64748b' : isMcuRunning ? '#bae6fd' : '#fde68a'}
                            fontFamily="var(--font-mono)"
                            pointerEvents="none"
                          >
                            {isMcuRunning ? 'RUN' : 'HALT'}
                          </text>
                        </g>
                      </g>
                      {!isPowered && (
                        <g pointerEvents="none">
                          <rect
                            x={w / 2 - 42}
                            y={h / 2 - 11}
                            width={84}
                            height={22}
                            rx={4}
                            fill="#0b0f14"
                            fillOpacity={0.9}
                            stroke="#ef4444"
                            strokeWidth={1.2}
                          />
                          <text
                            x={w / 2}
                            y={h / 2 + 3.5}
                            textAnchor="middle"
                            fontSize={9}
                            fontWeight="700"
                            fill="#f87171"
                            fontFamily="var(--font-mono)"
                          >
                            POWER OFF
                          </text>
                        </g>
                      )}
                    </>
                  );
                })()}

                {/* Custom User Label Fallback (when global adaptive labels are toggled off) */}
                {!showPartLabels && part.label && part.label.trim().length > 0 && (() => {
                  const lbl = part.label.trim();
                  const pillW = Math.max(26, lbl.length * 5.2 + 10);
                  return (
                    <g data-testid={`part-label-${part.id}`} pointerEvents="none">
                      <rect
                        x={w / 2 - pillW / 2}
                        y={-18}
                        width={pillW}
                        height={12}
                        rx={3}
                        fill="#0f172a"
                        fillOpacity={0.9}
                        stroke="#334155"
                        strokeWidth={0.8}
                      />
                      <text
                        x={w / 2}
                        y={-9.5}
                        textAnchor="middle"
                        fontSize={8}
                        fontWeight="600"
                        fill="#e2e8f0"
                        fontFamily="var(--font-mono)"
                      >
                        {lbl}
                      </text>
                    </g>
                  );
                })()}

                {/* Thermal stress / burnout overlay */}
                {(branch?.stressed || branch?.burnedOut) && (
                  <g pointerEvents="none">
                    <rect
                      x={-3}
                      y={-3}
                      width={w + 6}
                      height={h + 6}
                      rx={5}
                      fill="none"
                      stroke={branch.burnedOut ? '#ef4444' : '#f59e0b'}
                      strokeWidth={1.6}
                      strokeDasharray={branch.burnedOut ? '4 2' : 'none'}
                    />
                    <rect
                      x={w - 44}
                      y={-15}
                      width={44}
                      height={13}
                      rx={2}
                      fill={branch.burnedOut ? '#991b1b' : '#78350f'}
                    />
                    <text
                      x={w - 22}
                      y={-6}
                      textAnchor="middle"
                      fontSize={7.5}
                      fontWeight="700"
                      fill="#f8fafc"
                      fontFamily="var(--font-mono)"
                    >
                      {branch.burnedOut ? 'FAULT' : `${Math.round(branch.tempC)}°C`}
                    </text>
                  </g>
                )}

                {/* ERC Badge */}
                {ercSev && (
                  <circle
                    cx={6}
                    cy={-6}
                    r={4.5}
                    fill={ercSev === 'error' ? '#ef4444' : '#eab308'}
                    stroke="#0b0f14"
                    strokeWidth={1.2}
                    pointerEvents="none"
                  />
                )}

                {/* CAD Corner Selection Brackets + Interactive Resize Handles */}
                {selected && (() => {
                  const hr = Math.max(3.5, Math.min(8, 5.2 / s));
                  const corners: Array<{ key: string; x: number; y: number; cursor: string }> = [
                    { key: 'nw', x: -4, y: -4, cursor: 'nwse-resize' },
                    { key: 'ne', x: w + 4, y: -4, cursor: 'nesw-resize' },
                    { key: 'sw', x: -4, y: h + 4, cursor: 'nesw-resize' },
                    { key: 'se', x: w + 4, y: h + 4, cursor: 'nwse-resize' },
                  ];
                  return (
                    <g>
                      {!isPrimarySelected && (
                        <rect
                          x={-4}
                          y={-4}
                          width={w + 8}
                          height={h + 8}
                          rx={5}
                          fill="var(--accent-copper)"
                          fillOpacity={0.08}
                          stroke="var(--accent-copper)"
                          strokeWidth={1.2}
                          strokeDasharray="4 3"
                          pointerEvents="none"
                        />
                      )}
                      <g pointerEvents="none" stroke="var(--accent-copper)" strokeWidth={1.8} fill="none">
                        <path d="M-4,4 L-4,-4 L4,-4" />
                        <path d={`M${w - 4},-4 L${w + 4},-4 L${w + 4},4`} />
                        <path d={`M-4,${h - 4} L-4,${h + 4} L4,${h + 4}`} />
                        <path d={`M${w - 4},${h + 4} L${w + 4},${h + 4} L${w + 4},${h - 4}`} />
                      </g>
                      {isPrimarySelected && onScalePart &&
                        corners.map((c) => (
                          <g
                            key={c.key}
                            data-testid={`part-resize-${part.id}-${c.key}`}
                            style={{ cursor: c.cursor }}
                            onPointerDown={(e) => {
                              if (e.button !== 0) return;
                              e.stopPropagation();
                              const worldPt = clientToWorld(e.clientX, e.clientY);
                              const centerX = part.x + w / 2;
                              const centerY = part.y + h / 2;
                              const startDist = Math.max(
                                12,
                                Math.hypot(worldPt.x - centerX, worldPt.y - centerY),
                              );
                              resizePartRef.current = {
                                partId: part.id,
                                centerX,
                                centerY,
                                startDist,
                                origScale: s,
                              };
                              try {
                                svgRef.current?.setPointerCapture(e.pointerId);
                              } catch {
                                // Ignore capture errors on synthetic events
                              }
                            }}
                          >
                            <circle cx={c.x} cy={c.y} r={hr + 4 / s} fill="transparent" />
                            <circle
                              cx={c.x}
                              cy={c.y}
                              r={hr}
                              fill="var(--accent-copper)"
                              stroke="#0b0f14"
                              strokeWidth={Math.max(0.8, 1.2 / s)}
                            />
                          </g>
                        ))}
                    </g>
                  );
                })()}

                {/* Interactive Pin Sockets */}
                {def.pins.map((pin) => {
                  const key = `${part.id}:${pin.id}`;
                  const node = endpointNetMap.get(key);
                  const isWireSource =
                    wiringFrom?.partId === part.id && wiringFrom?.pinId === pin.id;
                  const isHovered =
                    hoveredPin?.partId === part.id && hoveredPin?.pin.id === pin.id;
                  const isSameHoveredNet =
                    Boolean(hoveredNetId) && node?.netId === hoveredNetId;
                  const pinV =
                    snapshot?.mcuTelemetry.get(part.id)?.pinStates[pin.id]?.voltage ??
                    node?.voltage;
                  const energized = pinV !== undefined && pinV > 1.8;
                  const pColor = pinTypeColor(pin.type);

                  if (isBreadboard) {
                    return (
                      <g
                        key={pin.id}
                        data-pin-key={key}
                        style={{ cursor: 'crosshair' }}
                        onPointerDown={(e) => e.stopPropagation()}
                        onClick={(e) => handlePinClick(e, part.id, pin)}
                        onContextMenu={(e) => {
                          e.preventDefault();
                          e.stopPropagation();
                          const rect = containerRef.current?.getBoundingClientRect();
                          setPinContextMenu({
                            x: Math.min((rect?.width ?? 600) - 210, Math.max(8, e.clientX - (rect?.left ?? 0))),
                            y: Math.min((rect?.height ?? 500) - 180, Math.max(8, e.clientY - (rect?.top ?? 0))),
                            endpoint: { partId: part.id, pinId: pin.id },
                            label: `${part.id}:${pin.name}`,
                          });
                        }}
                        onPointerEnter={() => setHoveredPin({ partId: part.id, pin })}
                        onPointerLeave={() =>
                          setHoveredPin((prev) =>
                            prev?.partId === part.id && prev.pin.id === pin.id ? null : prev,
                          )
                        }
                      >
                        <rect
                          x={pin.x - 2.6}
                          y={pin.y - 2.6}
                          width={5.2}
                          height={5.2}
                          rx={0.8}
                          fill={
                            isWireSource || isHovered
                              ? '#f59e0b'
                              : isSameHoveredNet
                                ? '#38bdf8'
                                : energized
                                  ? '#22c55e'
                                  : '#1b1e23'
                          }
                          stroke={isHovered || isSameHoveredNet ? '#ffffff' : '#6b7280'}
                          strokeWidth={isHovered ? 1.1 : 0.45}
                        />
                      </g>
                    );
                  }

                  const showPinSilkscreen = def.pins.length >= 3 && def.pins.length <= 100;
                  let labelX = pin.x;
                  let labelY = pin.y;
                  let anchor: 'start' | 'middle' | 'end' = 'middle';
                  if (pin.y <= 10) {
                    labelY = pin.y + 10.5;
                    anchor = 'middle';
                  } else if (pin.y >= h - 10) {
                    labelY = pin.y - 6.5;
                    anchor = 'middle';
                  } else if (pin.x <= 10) {
                    labelX = pin.x + 6.5;
                    labelY = pin.y + 2;
                    anchor = 'start';
                  } else if (pin.x >= w - 55) {
                    labelX = pin.x - 6.5;
                    labelY = pin.y + 2;
                    anchor = 'end';
                  }

                  return (
                    <g
                      key={pin.id}
                      data-pin-key={key}
                      style={{ cursor: 'crosshair' }}
                      onPointerDown={(e) => e.stopPropagation()}
                      onClick={(e) => handlePinClick(e, part.id, pin)}
                      onContextMenu={(e) => {
                        e.preventDefault();
                        e.stopPropagation();
                        const rect = containerRef.current?.getBoundingClientRect();
                        setPinContextMenu({
                          x: Math.min((rect?.width ?? 600) - 210, Math.max(8, e.clientX - (rect?.left ?? 0))),
                          y: Math.min((rect?.height ?? 500) - 180, Math.max(8, e.clientY - (rect?.top ?? 0))),
                          endpoint: { partId: part.id, pinId: pin.id },
                          label: `${part.id}:${pin.name}`,
                        });
                      }}
                      onPointerEnter={() => setHoveredPin({ partId: part.id, pin })}
                      onPointerLeave={() =>
                        setHoveredPin((prev) =>
                          prev?.partId === part.id && prev.pin.id === pin.id ? null : prev,
                        )
                      }
                    >
                      {showPinSilkscreen && (() => {
                        const busInfo = getPinBusTag(def, pin);
                        const isHorizEdge = pin.y <= 10 || pin.y >= h - 10;
                        const busDy = pin.y <= 10 ? 7.4 : -7.4;
                        return (
                          <text
                            x={labelX}
                            y={labelY}
                            textAnchor={anchor}
                            fontSize={6.2}
                            fontWeight="700"
                            fill="#f1f5f9"
                            opacity={0.96}
                            fontFamily="var(--font-mono)"
                            paintOrder="stroke"
                            stroke="#0b0f14"
                            strokeWidth={1.6}
                            strokeLinejoin="round"
                            pointerEvents="none"
                          >
                            {pin.name}
                            {busInfo && busInfo.tag && (
                              <tspan
                                fill={busInfo.color}
                                fontSize={5.5}
                                x={isHorizEdge ? labelX : undefined}
                                dy={isHorizEdge ? busDy : undefined}
                              >
                                {isHorizEdge ? busInfo.tag : ` ${busInfo.tag}`}
                              </tspan>
                            )}
                          </text>
                        );
                      })()}
                      {/* Invisible larger hit target */}
                      <circle cx={pin.x} cy={pin.y} r={6.5} fill="transparent" />
                      {(isHovered || isWireSource || isSameHoveredNet) && (
                        <circle
                          cx={pin.x}
                          cy={pin.y}
                          r={6}
                          fill="none"
                          stroke={isWireSource ? '#f59e0b' : '#38bdf8'}
                          strokeWidth={1.4}
                        />
                      )}
                      <circle
                        cx={pin.x}
                        cy={pin.y}
                        r={3.2}
                        fill={energized ? '#22c55e' : '#0b0f14'}
                        stroke={pColor}
                        strokeWidth={1.4}
                      />
                    </g>
                  );
                })}
              </g>
            );
          })}

          {/* Layer 2: Copper / Jumper Wires */}
          {wireGeometries.map(({ wire, pts, pathD, mid, keyA }) => {
            const net = endpointNetMap.get(keyA) ?? endpointNetMap.get(endpointKey(wire.from));
            const isSelected = selectedWireId === wire.id;
            const isSameNet = Boolean(hoveredNetId) && net?.netId === hoveredNetId;
            const dispColor = visibleWireColor(wire.color);
            const pStart = pts[0];
            const pEnd = pts[pts.length - 1];
            return (
              <g key={wire.id} data-wire-id={wire.id}>
                {/* Thick transparent hit target */}
                <path
                  d={pathD}
                  fill="none"
                  stroke="transparent"
                  strokeWidth={12}
                  style={{ cursor: 'pointer' }}
                  onPointerDown={(e) => e.stopPropagation()}
                  onClick={(e) => {
                    e.stopPropagation();
                    onSelectWire(wire.id);
                    onSelectPart(null);
                  }}
                  onDoubleClick={(e) => {
                    e.stopPropagation();
                    if (!onUpdateWireWaypoints) return;
                    const wp = clientToWorld(e.clientX, e.clientY);
                    const next = [...(wire.waypoints ?? []), { x: snap(wp.x), y: snap(wp.y) }];
                    onUpdateWireWaypoints(wire.id, next);
                    onSelectWire(wire.id);
                  }}
                />
                {/* Subtle outer separator */}
                <path
                  d={pathD}
                  fill="none"
                  stroke={isSelected ? '#f59e0b' : isSameNet ? '#38bdf8' : '#05070a'}
                  strokeWidth={isSelected || isSameNet ? 4.8 : 3.4}
                  strokeOpacity={isSelected || isSameNet ? 0.95 : 0.6}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  pointerEvents="none"
                />
                {/* Insulated wire jacket */}
                <path
                  d={pathD}
                  fill="none"
                  stroke={dispColor}
                  strokeWidth={2.2}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  pointerEvents="none"
                />
                {/* Specular insulation core highlight */}
                <path
                  d={pathD}
                  fill="none"
                  stroke="#ffffff"
                  strokeWidth={0.65}
                  strokeOpacity={0.22}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  pointerEvents="none"
                />
                {/* Endpoint solder/ferrule terminations so connections never appear detached */}
                {pStart && (
                  <circle
                    cx={pStart.x}
                    cy={pStart.y}
                    r={2.4}
                    fill={dispColor}
                    stroke="#0b0f14"
                    strokeWidth={0.8}
                    pointerEvents="none"
                  />
                )}
                {pEnd && (
                  <circle
                    cx={pEnd.x}
                    cy={pEnd.y}
                    r={2.4}
                    fill={dispColor}
                    stroke="#0b0f14"
                    strokeWidth={0.8}
                    pointerEvents="none"
                  />
                )}

                {/* Draggable waypoints & delete pill when selected */}
                {isSelected &&
                  wire.waypoints?.map((wp, idx) => (
                    <circle
                      key={idx}
                      cx={wp.x}
                      cy={wp.y}
                      r={4.5}
                      fill="#f59e0b"
                      stroke="#0b0f14"
                      strokeWidth={1.2}
                      style={{ cursor: 'move' }}
                      onPointerDown={(e) => {
                        e.stopPropagation();
                        dragWpRef.current = { wireId: wire.id, wpIndex: idx };
                      }}
                    />
                  ))}

                {isSelected && (
                  <g
                    transform={`translate(${mid.x}, ${mid.y})`}
                    style={{ cursor: 'pointer' }}
                    onPointerDown={(e) => e.stopPropagation()}
                    onClick={(e) => {
                      e.stopPropagation();
                      onDeleteWire(wire.id);
                      onSelectWire(null);
                    }}
                  >
                    <circle r={8} fill="#dc2626" stroke="#0b0f14" strokeWidth={1.2} />
                    <path d="M-3,-3 L3,3 M3,-3 L-3,3" stroke="#ffffff" strokeWidth={1.5} />
                  </g>
                )}
              </g>
            );
          })}

          {/* Layer 3: Live Rubber-Band Wire Preview */}
          {liveWirePath && (
            <path
              d={liveWirePath}
              fill="none"
              stroke={wireColor}
              strokeWidth={2.4}
              strokeDasharray="5 3"
              strokeLinecap="round"
              strokeLinejoin="round"
              pointerEvents="none"
            />
          )}

          {/* Layer 4: DMM Dual Probe Needles */}
          {(['red', 'black'] as const).map((slot) => {
            const ep = dmmProbes[slot];
            if (!ep) return null;
            const pInfo = pinWorldMap.get(resolveEndpointKey(ep));
            if (!pInfo) return null;
            const { x, y } = pInfo.point;
            const isRed = slot === 'red';
            return (
              <g key={slot} transform={`translate(${x}, ${y})`} pointerEvents="none">
                <circle r={5} fill="none" stroke={isRed ? '#ef4444' : '#94a3b8'} strokeWidth={1.5} />
                <line
                  x1={0}
                  y1={0}
                  x2={isRed ? 14 : -14}
                  y2={-22}
                  stroke={isRed ? '#ef4444' : '#334155'}
                  strokeWidth={3}
                  strokeLinecap="round"
                />
                <circle cx={isRed ? 14 : -14} cy={-22} r={6} fill={isRed ? '#dc2626' : '#1e293b'} stroke="#f8fafc" strokeWidth={1} />
                <text
                  x={isRed ? 14 : -14}
                  y={-19.5}
                  textAnchor="middle"
                  fontSize={8}
                  fontWeight="700"
                  fill="#ffffff"
                  fontFamily="var(--font-mono)"
                >
                  {isRed ? '+' : '-'}
                </text>
              </g>
            );
          })}

          {/* Layer 4.5: Adaptive Zoom-Compensated Readable Component Labels */}
          {showPartLabels &&
            parts.map((part) => {
              const def = CATALOG_MAP[part.type];
              if (!def || part.type.toLowerCase().startsWith('breadboard')) return null;
              const b = getPartBounds(part, def);
              const selected = selectedPartId === part.id;
              const rawTitle = part.label?.trim() || def.sponsor?.partNumber || def.name;
              const badgeText = rawTitle.length > 26 ? `${rawTitle.slice(0, 24)}…` : rawTitle;
              const effZoom = Math.max(0.32, cam.zoom);
              const fontSize = Math.max(8.5, Math.min(18, 11 / effZoom));
              const pillH = fontSize + 6;
              const pillW = Math.max(36, badgeText.length * fontSize * 0.62 + 12);
              let topPins = 0;
              let bottomPins = 0;
              for (const pin of def.pins) {
                const pw = pinWorldMap.get(`${part.id}:${pin.id}`);
                if (!pw) continue;
                if (pw.point.y <= b.minY + 14) topPins++;
                else if (pw.point.y >= b.maxY - 14) bottomPins++;
              }
              const cx = (b.minX + b.maxX) / 2;
              // For MCUs, always place the Aa callout badge below the board so it never occludes the top [id | PWR | RUN] control bar.
              const py = def.category === 'mcu' ? b.maxY + 6 : topPins > bottomPins ? b.maxY + 4 : b.minY - pillH - 4;
              const strokeW = Math.max(0.8, 1 / effZoom);
              return (
                <g
                  key={`lbl_${part.id}`}
                  data-testid={`part-label-${part.id}`}
                  transform={`translate(${cx}, ${py})`}
                  style={{ cursor: 'pointer' }}
                  onPointerDown={(e) => e.stopPropagation()}
                  onClick={(e) => {
                    e.stopPropagation();
                    onSelectPart(part.id);
                    onSelectWire(null);
                  }}
                >
                  <rect
                    x={-pillW / 2}
                    y={0}
                    width={pillW}
                    height={pillH}
                    rx={3.5}
                    fill="#0b111b"
                    fillOpacity={0.9}
                    stroke={selected ? 'var(--accent-copper)' : '#475569'}
                    strokeWidth={strokeW}
                  />
                  <text
                    x={0}
                    y={pillH / 2 + fontSize * 0.34}
                    textAnchor="middle"
                    fontSize={fontSize}
                    fontWeight="700"
                    fill="#f8fafc"
                    fontFamily="var(--font-mono)"
                    pointerEvents="none"
                  >
                    {badgeText}
                  </text>
                </g>
              );
            })}

          {/* Layer 5: Optional Wired-Pin Voltage Overlays */}
          {showVoltages &&
            parts.map((part) => {
              const def = CATALOG_MAP[part.type];
              if (!def || part.type.toLowerCase().startsWith('breadboard')) return null;
              return def.pins.map((pin) => {
                const key = `${part.id}:${pin.id}`;
                if (!wiredPinSet.has(key)) return null;
                const info = pinWorldMap.get(key);
                if (!info) return null;
                const st = snapshot?.mcuTelemetry.get(part.id)?.pinStates[pin.id];
                const netV = endpointNetMap.get(key)?.voltage;
                const v = st?.digitalOut ? st.voltage : (netV ?? st?.voltage);
                if (v === undefined) return null;
                const vx = info.point.x + info.normal.x * 13;
                const vy = info.point.y + info.normal.y * 13;
                const hi = v > 1.8;
                return (
                  <g key={`v_${key}`} transform={`translate(${vx}, ${vy})`} pointerEvents="none">
                    <rect
                      x={-14}
                      y={-6}
                      width={28}
                      height={12}
                      rx={2}
                      fill="#0b0f14"
                      fillOpacity={0.9}
                      stroke={hi ? '#22c55e' : '#475569'}
                      strokeWidth={0.7}
                    />
                    <text
                      x={0}
                      y={2.5}
                      textAnchor="middle"
                      fontSize={6.5}
                      fontWeight="700"
                      fill={hi ? '#4ade80' : '#94a3b8'}
                      fontFamily="var(--font-mono)"
                    >
                      {v.toFixed(1)}V
                    </text>
                  </g>
                );
              });
            })}

          {/* Layer 6: Floating Pin Telemetry Tooltip in World Space */}
          {hoveredPinReadout && (() => {
            const tipText = [
              hoveredPinReadout.pin.name,
              hoveredPinReadout.busDetail || undefined,
              hoveredPinReadout.voltage,
              hoveredPinReadout.current || undefined,
              hoveredPinReadout.netName ? `(${hoveredPinReadout.netName})` : undefined,
            ]
              .filter(Boolean)
              .join(' · ');
            const tipW = Math.max(130, tipText.length * 5.6 + 14);
            return (
            <g
              transform={`translate(${hoveredPinReadout.point.x + 10}, ${hoveredPinReadout.point.y - 24})`}
              pointerEvents="none"
            >
              <rect
                x={0}
                y={0}
                width={tipW}
                height={20}
                rx={3}
                fill="#0b0f14"
                fillOpacity={0.94}
                stroke="#f59e0b"
                strokeWidth={0.9}
              />
              <text
                x={6}
                y={13}
                fontSize={8.5}
                fontWeight="600"
                fill="#e6edf3"
                fontFamily="var(--font-mono)"
              >
                {tipText}
              </text>
            </g>
            );
          })()}
          {/* Layer 7: Marquee Box Selection Overlay */}
          {marqueeBox && (
            <rect
              data-testid="marquee-selection-box"
              x={marqueeBox.x}
              y={marqueeBox.y}
              width={marqueeBox.w}
              height={marqueeBox.h}
              fill="rgba(245, 158, 11, 0.14)"
              stroke="#f59e0b"
              strokeWidth={Math.max(1, 1.4 / cam.zoom)}
              strokeDasharray={`${5 / cam.zoom} ${3 / cam.zoom}`}
              pointerEvents="none"
            />
          )}
        </g>
      </svg>

      {/* Bottom-Left Compact Canvas Viewport Controls */}
      <div
        style={{
          position: 'absolute',
          left: 10,
          bottom: 10,
          display: 'flex',
          alignItems: 'center',
          gap: 4,
          background: 'var(--bg-surface)',
          border: '1px solid var(--border-hairline)',
          borderRadius: 'var(--radius-md)',
          padding: '3px 6px',
          fontSize: 11,
          fontFamily: 'var(--font-mono)',
          color: 'var(--ink-secondary)',
        }}
      >
        <button
          type="button"
          className="wb-mini-btn"
          title={t.zoomOut}
          onClick={() =>
            setCam((p) => ({ ...p, zoom: Math.max(MIN_ZOOM, +(p.zoom / 1.15).toFixed(2)) }))
          }
        >
          -
        </button>
        <span style={{ minWidth: 42, textAlign: 'center', color: 'var(--ink-primary)' }}>
          {Math.round(cam.zoom * 100)}%
        </span>
        <button
          type="button"
          className="wb-mini-btn"
          title={t.zoomIn}
          onClick={() =>
            setCam((p) => ({ ...p, zoom: Math.min(MAX_ZOOM, +(p.zoom * 1.15).toFixed(2)) }))
          }
        >
          +
        </button>
        <button type="button" className="wb-mini-btn" title={t.fitView} onClick={fitView}>
          {t.fitView}
        </button>
        <button
          type="button"
          className="wb-mini-btn"
          data-testid="btn-toggle-voltages"
          title={lang === 'tr' ? 'Pin Voltaj Etiketlerini Göster/Gizle' : 'Toggle Live Pin Voltages'}
          style={
            showVoltages
              ? { background: 'var(--accent-copper-dim)', borderColor: 'var(--accent-copper)', color: 'var(--accent-copper)' }
              : undefined
          }
          onClick={() => setShowVoltages((v) => !v)}
        >
          V
        </button>
        <button
          type="button"
          className="wb-mini-btn"
          data-testid="btn-toggle-labels"
          title={lang === 'tr' ? 'Bileşen Etiketlerini Göster/Gizle' : 'Toggle Readable Component Labels'}
          style={
            showPartLabels
              ? { background: 'var(--accent-copper-dim)', borderColor: 'var(--accent-copper)', color: 'var(--accent-copper)' }
              : undefined
          }
          onClick={() => setShowPartLabels((v) => !v)}
        >
          Aa
        </button>
        {onToggleSplit && (
          <button
            type="button"
            className="wb-mini-btn"
            data-testid="btn-toggle-canvas-split"
            title={
              lang === 'tr'
                ? 'Tezgahı İkiye Böl (Tek / Dikey / Yatay)'
                : 'Split Workbench (Single / Vertical / Horizontal)'
            }
            style={
              splitMode !== 'none'
                ? { background: 'var(--accent-copper-dim)', borderColor: 'var(--accent-copper)', color: 'var(--accent-copper)' }
                : undefined
            }
            onClick={onToggleSplit}
          >
            {splitMode === 'horizontal' ? '⊟' : '◫'} {lang === 'tr' ? 'Böl' : 'Split'}
          </button>
        )}
      </div>

      {/* Optional Split Pane Badge */}
      {paneLabel && (
        <div
          style={{
            position: 'absolute',
            left: 10,
            top: 8,
            display: 'flex',
            alignItems: 'center',
            gap: 5,
            background: 'var(--bg-surface)',
            border: '1px solid var(--border-hairline)',
            borderRadius: 'var(--radius-sm)',
            padding: '2px 7px',
            fontSize: 10,
            fontFamily: 'var(--font-mono)',
            color: 'var(--ink-secondary)',
            zIndex: 12,
          }}
        >
          <span>{paneLabel}</span>
          {onClosePane && (
            <button
              type="button"
              data-testid="btn-close-split-pane"
              title={lang === 'tr' ? 'Bölünmüş görünümü kapat' : 'Close split view'}
              onClick={onClosePane}
              style={{
                border: 'none',
                background: 'transparent',
                color: 'var(--ink-muted)',
                cursor: 'pointer',
                padding: '0 2px',
                fontSize: 12,
                lineHeight: 1,
              }}
            >
              ×
            </button>
          )}
        </div>
      )}

      {/* Quick Selection Action Pill (moves top-right on narrow mobile screens to avoid zoom bar overlap) */}
      {(activeSelectedIds.length > 0 || selectedWireId) && (() => {
        const isNarrow = (containerRef.current?.clientWidth ?? 800) < 520;
        const multiCount = activeSelectedIds.length;
        return (
        <div
          data-testid="canvas-selection-actions"
          style={{
            position: 'absolute',
            right: 10,
            ...(isNarrow ? { top: wiringFrom || toolMode === 'dmm' ? 42 : 10 } : { bottom: 10 }),
            display: 'flex',
            alignItems: 'center',
            gap: 4,
            background: 'var(--bg-surface)',
            border: '1px solid var(--border-strong)',
            borderRadius: 'var(--radius-md)',
            padding: '3px 6px',
            fontSize: 11,
            fontFamily: 'var(--font-mono)',
            color: 'var(--ink-primary)',
            zIndex: 15,
          }}
        >
          <span style={{ maxWidth: 110, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', color: 'var(--ink-secondary)' }}>
            {multiCount > 1
              ? (lang === 'tr' ? `${multiCount} seçili` : `${multiCount} selected`)
              : (selectedPartId ?? selectedWireId)}
          </span>
          {multiCount > 0 && (
            <>
              <button
                type="button"
                className="wb-mini-btn"
                data-testid="btn-canvas-rotate"
                title={lang === 'tr' ? '90° Döndür (R)' : 'Rotate 90° (R)'}
                onClick={() => {
                  if (onRotateParts) onRotateParts(activeSelectedIds);
                  else if (selectedPartId) onRotatePart(selectedPartId);
                }}
              >
                ↻
              </button>
              {multiCount === 1 && selectedPartId && onScalePart && (
                <>
                  <button
                    type="button"
                    className="wb-mini-btn"
                    data-testid="btn-canvas-scale-down"
                    title={lang === 'tr' ? 'Küçült ([)' : 'Shrink ([)'}
                    onClick={() =>
                      onScalePart(
                        selectedPartId,
                        Math.max(MIN_PART_SCALE, +(selectedPartScale - 0.15).toFixed(2)),
                      )
                    }
                  >
                    −
                  </button>
                  <button
                    type="button"
                    className="wb-mini-btn"
                    data-testid="btn-canvas-scale-reset"
                    title={lang === 'tr' ? 'Boyutu Sıfırla (0)' : 'Reset Size (0)'}
                    onClick={() => onScalePart(selectedPartId, 1)}
                  >
                    {Math.round(selectedPartScale * 100)}%
                  </button>
                  <button
                    type="button"
                    className="wb-mini-btn"
                    data-testid="btn-canvas-scale-up"
                    title={lang === 'tr' ? 'Büyüt (])' : 'Enlarge (])'}
                    onClick={() =>
                      onScalePart(
                        selectedPartId,
                        Math.min(MAX_PART_SCALE, +(selectedPartScale + 0.15).toFixed(2)),
                      )
                    }
                  >
                    +
                  </button>
                </>
              )}
            </>
          )}
          {onInspectSelected && (
            <button
              type="button"
              className="wb-mini-btn wb-show-sm"
              data-testid="btn-canvas-inspect"
              title={lang === 'tr' ? 'Özellikleri Düzenle' : 'Edit Properties'}
              onClick={onInspectSelected}
            >
              {lang === 'tr' ? 'Ayar' : 'Edit'}
            </button>
          )}
          <button
            type="button"
            className="wb-mini-btn"
            data-testid="btn-canvas-delete"
            style={{ color: 'var(--accent-danger)' }}
            title={lang === 'tr' ? 'Sil (Del)' : 'Delete (Del)'}
            onClick={() => {
              if (selectedWireId) {
                onDeleteWire(selectedWireId);
                onSelectWire(null);
              } else if (activeSelectedIds.length > 0) {
                if (onDeleteParts) onDeleteParts(activeSelectedIds);
                else if (selectedPartId) onDeletePart(selectedPartId);
                applySelectedPartIds([]);
              }
            }}
          >
            ✕
          </button>
        </div>
        );
      })()}

      {/* Top-Left Contextual Canvas Hint while Wiring or Probing */}
      {(wiringFrom || toolMode === 'dmm') && (
        <div
          style={{
            position: 'absolute',
            left: 10,
            top: 10,
            display: 'flex',
            alignItems: 'center',
            gap: 8,
            background: 'var(--bg-surface)',
            border: '1px solid var(--border-focus)',
            borderRadius: 'var(--radius-md)',
            padding: '4px 10px',
            fontSize: 11,
            fontFamily: 'var(--font-mono)',
            color: 'var(--ink-primary)',
          }}
        >
          {wiringFrom ? (
            <>
              <span>
                {wiringFrom.partId}:{wiringFrom.pinId} → ?
              </span>
              <button
                type="button"
                className="wb-mini-btn"
                onClick={() => {
                  setWiringFrom(null);
                  setWiringWaypoints([]);
                }}
              >
                {t.clearWires} (Esc)
              </button>
            </>
          ) : (
            <span>
              {t.dmmTitle} ·{' '}
              <strong style={{ color: dmmNextSlot === 'red' ? '#ef4444' : '#94a3b8' }}>
                {dmmNextSlot === 'red' ? 'RED (+)' : 'BLACK (-)'}
              </strong>
            </span>
          )}
        </div>
      )}

      {/* Right-Click Pin Quick-Probe Context Menu */}
      {pinContextMenu && (
        <div
          className="wb-pin-ctx-menu"
          style={{ left: pinContextMenu.x, top: pinContextMenu.y }}
          onClick={(e) => e.stopPropagation()}
          onContextMenu={(e) => e.preventDefault()}
        >
          <div className="wb-pin-ctx-title">
            <span>{pinContextMenu.label}</span>
            <button type="button" className="wb-mini-btn" onClick={() => setPinContextMenu(null)}>x</button>
          </div>
          {onQuickProbeLogic && (
            <div className="wb-pin-ctx-section">
              <div className="wb-pin-ctx-label">Logic Analyzer</div>
              <div className="wb-pin-ctx-grid">
                {[0, 1, 2, 3, 4, 5, 6, 7].map((ch) => (
                  <button
                    key={ch}
                    type="button"
                    className="wb-mini-btn"
                    onClick={() => {
                      onQuickProbeLogic(ch, pinContextMenu.endpoint);
                      setPinContextMenu(null);
                    }}
                  >
                    D{ch}
                  </button>
                ))}
              </div>
            </div>
          )}
          {onQuickProbeScope && (
            <div className="wb-pin-ctx-section">
              <div className="wb-pin-ctx-label">Oscilloscope</div>
              <div className="wb-pin-ctx-row">
                {[0, 1, 2, 3].map((ch) => (
                  <button
                    key={ch}
                    type="button"
                    className="wb-mini-btn"
                    onClick={() => {
                      onQuickProbeScope(ch, pinContextMenu.endpoint);
                      setPinContextMenu(null);
                    }}
                  >
                    CH{ch + 1}
                  </button>
                ))}
              </div>
            </div>
          )}
          <div className="wb-pin-ctx-section">
            <div className="wb-pin-ctx-label">Multimeter (DMM)</div>
            <div className="wb-pin-ctx-row">
              <button
                type="button"
                className="wb-mini-btn"
                style={{ color: '#ef4444' }}
                onClick={() => {
                  onDmmProbeSelect('red', pinContextMenu.endpoint);
                  setPinContextMenu(null);
                }}
              >
                Red (+)
              </button>
              <button
                type="button"
                className="wb-mini-btn"
                style={{ color: '#94a3b8' }}
                onClick={() => {
                  onDmmProbeSelect('black', pinContextMenu.endpoint);
                  setPinContextMenu(null);
                }}
              >
                Black (-)
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
