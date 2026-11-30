import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { CATALOG_MAP } from '../src/catalog';
import {
  getPartBounds,
  getPinWorldPos,
  MAX_PART_SCALE,
  MIN_PART_SCALE,
} from '../src/components/canvas/WorkbenchCanvas';
import { fromWokwiDiagramJson, toWokwiDiagramJson } from '../src/utils/diagramConverter';

describe('Wave 24 — Resizable Components, Pin Transform Invariance & AI-Open Robots', () => {
  it('computes exact scaled pin world coordinates and bounding boxes across all scales and rotations', () => {
    const def = CATALOG_MAP['ina219'];
    expect(def).toBeDefined();
    const pin = def.pins[0]; // VCC at top edge
    const cx = def.width / 2;
    const cy = def.height / 2;

    for (const scale of [MIN_PART_SCALE, 1, 1.25, 2.0]) {
      for (const rotation of [0, 90, 180, 270] as const) {
        const part = { id: 'ina', type: 'ina219', x: 470, y: 420, rotation, scale, attrs: {} };
        const b = getPartBounds(part, def);
        const w = (rotation === 90 || rotation === 270 ? def.height : def.width) * scale;
        const h = (rotation === 90 || rotation === 270 ? def.width : def.height) * scale;
        expect(b.width).toBeCloseTo(w, 6);
        expect(b.height).toBeCloseTo(h, 6);
        expect((b.minX + b.maxX) / 2).toBeCloseTo(part.x + cx, 6);
        expect((b.minY + b.maxY) / 2).toBeCloseTo(part.y + cy, 6);

        const wp = getPinWorldPos(part, def, pin);
        const unscaledDist = Math.hypot(pin.x - cx, pin.y - cy);
        const worldDist = Math.hypot(wp.x - (part.x + cx), wp.y - (part.y + cy));
        expect(worldDist).toBeCloseTo(unscaledDist * scale, 5);
      }
    }
  });

  it('round-trips component scale via diagram.json and clamps invalid scales into [0.5, 2.5]', () => {
    const diagram = toWokwiDiagramJson(
      [
        { id: 'u1', type: 'arduino-uno', x: 0, y: 0, rotation: 0, scale: 1, attrs: {} },
        { id: 'g1', type: 'gps-neo6m', x: 470, y: 40, rotation: 90, scale: 1.45, attrs: {} },
      ],
      [],
    );
    expect(diagram.parts[0].scale).toBeUndefined();
    expect(diagram.parts[1].scale).toBe(1.45);

    const parsed = fromWokwiDiagramJson(
      JSON.stringify({
        version: 1,
        author: 'SILICORE LAB',
        editor: 'silicore-lab',
        parts: [
          { id: 'tiny', type: 'led', left: 10, top: 10, scale: 0.1 },
          { id: 'huge', type: 'ina219', left: 100, top: 100, scale: 9.0 },
          { id: 'mid', type: 'gps-neo6m', left: 200, top: 200, scale: 1.45 },
        ],
        connections: [],
      }),
    );
    expect(parsed.error).toBeUndefined();
    expect(parsed.parts[0].scale).toBe(MIN_PART_SCALE);
    expect(parsed.parts[1].scale).toBe(MAX_PART_SCALE);
    expect(parsed.parts[2].scale).toBe(1.45);
  });

  it('publishes AI-open robots.txt, llms.txt, and sitemap.xml without disallow directives', () => {
    const pubDir = path.resolve(process.cwd(), 'public');
    const robots = fs.readFileSync(path.join(pubDir, 'robots.txt'), 'utf8');
    const llms = fs.readFileSync(path.join(pubDir, 'llms.txt'), 'utf8');
    const sitemap = fs.readFileSync(path.join(pubDir, 'sitemap.xml'), 'utf8');

    expect(robots).not.toMatch(/^\s*Disallow\s*:/im);
    for (const bot of [
      'User-agent: *',
      'GPTBot',
      'OAI-SearchBot',
      'ClaudeBot',
      'Google-Extended',
      'PerplexityBot',
    ]) {
      expect(robots).toContain(bot);
    }
    expect(robots).toContain('Allow: /');
    expect(robots).toContain('Sitemap: https://lab.kizagan.tr/sitemap.xml');
    expect(llms).toContain('SILICORE LAB');
    expect(llms).toContain('https://lab.kizagan.tr/');
    expect(sitemap).toContain('<loc>https://lab.kizagan.tr/</loc>');
    expect(sitemap).toContain('<loc>https://lab.kizagan.tr/llms.txt</loc>');
  });
});
