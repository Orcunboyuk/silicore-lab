import type { WokwiDiagramJson } from '../types/diagram';
import type { PlacedComponent, WireConnection } from '../types/simulator';
import { normalizeDiagramPartType, resolveCatalogPinId } from '../catalog/pinAlias';

function parseResistanceValue(raw: string | number | boolean): number | undefined {
  if (typeof raw === 'number' && Number.isFinite(raw) && raw > 0) return raw;
  if (typeof raw !== 'string') return undefined;
  const m = /^\s*([+]?\d*\.?\d+)\s*([kKmMrR]?)(?:ohm|Ω)?\s*$/i.exec(raw);
  if (!m) return undefined;
  const n = parseFloat(m[1]);
  if (!Number.isFinite(n) || n <= 0) return undefined;
  const s = m[2].toLowerCase();
  if (s === 'k') return n * 1e3;
  if (s === 'm') return n * 1e6;
  return n;
}

export function toWokwiDiagramJson(
  parts: PlacedComponent[],
  wires: WireConnection[]
): WokwiDiagramJson {
  return {
    version: 1,
    author: 'SILICORE LAB',
    editor: 'silicore-lab',
    parts: parts.map((p) => ({
      type: p.type,
      id: p.id,
      top: Math.round(p.y),
      left: Math.round(p.x),
      rotate: p.rotation || undefined,
      scale: p.scale && Math.abs(p.scale - 1) > 0.001 ? Number(p.scale.toFixed(2)) : undefined,
      label: p.label && p.label.trim() ? p.label.trim() : undefined,
      attrs: Object.keys(p.attrs).length ? { ...p.attrs } : undefined,
    })),
    connections: wires.map((w) => [
      `${w.from.partId}:${w.from.pinId}`,
      `${w.to.partId}:${w.to.pinId}`,
      w.color,
      w.waypoints ? w.waypoints.map((pt) => `${Math.round(pt.x)},${Math.round(pt.y)}`) : [],
    ]),
  };
}

export function fromWokwiDiagramJson(jsonText: string): {
  parts: PlacedComponent[];
  wires: WireConnection[];
  error?: string;
} {
  try {
    const parsed = JSON.parse(jsonText) as Partial<WokwiDiagramJson>;
    if (!Array.isArray(parsed.parts) || !Array.isArray(parsed.connections)) {
      return { parts: [], wires: [], error: 'Invalid diagram.json: parts and connections arrays required.' };
    }
    const parts: PlacedComponent[] = parsed.parts.map((p, idx) => {
      const rawScale = Number(p.scale);
      const clampedScale =
        Number.isFinite(rawScale) && rawScale > 0
          ? Math.round(Math.max(0.5, Math.min(2.5, rawScale)) * 100) / 100
          : 1;
      const rawX = Number(p.left);
      const rawY = Number(p.top);
      const cleanLabel = typeof p.label === 'string' && p.label.trim() ? p.label.trim() : undefined;
      const partType = normalizeDiagramPartType(String(p.type || 'resistor'));
      const attrs: Record<string, string | number | boolean> = p.attrs ? { ...p.attrs } : {};
      if (partType === 'resistor' && attrs.resistanceOhm === undefined) {
        const rawOhm = attrs.resistance ?? attrs.value;
        if (rawOhm !== undefined) {
          const parsedOhm = parseResistanceValue(rawOhm);
          if (parsedOhm !== undefined) attrs.resistanceOhm = parsedOhm;
        }
      }
      return {
        id: String(p.id || `part_${idx}`),
        type: partType,
        x: Number.isFinite(rawX) ? rawX : 100,
        y: Number.isFinite(rawY) ? rawY : 100,
        rotation: ([0, 90, 180, 270].includes(Number(p.rotate)) ? Number(p.rotate) : 0) as
          | 0
          | 90
          | 180
          | 270,
        ...(Math.abs(clampedScale - 1) > 0.001 ? { scale: clampedScale } : {}),
        ...(cleanLabel ? { label: cleanLabel } : {}),
        attrs,
      };
    });

    const partTypeById = new Map<string, string>(parts.map((p) => [p.id, p.type]));
    const wires: WireConnection[] = [];
    parsed.connections.forEach((c, idx) => {
      if (!Array.isArray(c) || c.length < 2) return;
      const [fromRaw, toRaw, colorRaw, wpRaw] = c;
      const [fromPart, ...fromPinRest] = String(fromRaw).split(':');
      const [toPart, ...toPinRest] = String(toRaw).split(':');
      if (!fromPart || !fromPinRest.length || !toPart || !toPinRest.length) return;
      const rawFromPin = fromPinRest.join(':');
      const rawToPin = toPinRest.join(':');
      const fromType = partTypeById.get(fromPart);
      const toType = partTypeById.get(toPart);
      const fromPin = fromType && !/breadboard/i.test(fromType) ? resolveCatalogPinId(fromType, rawFromPin) : rawFromPin;
      const toPin = toType && !/breadboard/i.test(toType) ? resolveCatalogPinId(toType, rawToPin) : rawToPin;
      const waypoints = Array.isArray(wpRaw)
        ? wpRaw
            .map((s) => {
              const [xs, ys] = String(s).split(',');
              const x = Number(xs);
              const y = Number(ys);
              return Number.isFinite(x) && Number.isFinite(y) ? { x, y } : null;
            })
            .filter((x): x is { x: number; y: number } => x !== null)
        : undefined;

      wires.push({
        id: `w_${idx}_${fromPart}_${toPart}`,
        from: { partId: fromPart, pinId: fromPin },
        to: { partId: toPart, pinId: toPin },
        color: String(colorRaw || '#22c55e'),
        waypoints: waypoints && waypoints.length ? waypoints : undefined,
      });
    });

    return { parts, wires };
  } catch (err) {
    return {
      parts: [],
      wires: [],
      error: err instanceof Error ? err.message : 'JSON parse error',
    };
  }
}
