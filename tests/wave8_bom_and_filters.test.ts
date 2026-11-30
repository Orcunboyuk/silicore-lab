import { describe, expect, it } from 'vitest';
import { buildBomCsv } from '../src/components/instruments/PowerAndErcPanel';
import { PROJECT_TEMPLATES } from '../src/templates';

describe('Wave 8 — Grouped BOM CSV & Template Gallery Coverage', () => {
  it('groups identical parts by type and attribute value while separating distinct values', () => {
    const traffic = PROJECT_TEMPLATES.find((t) => t.id === 'uno-traffic-blink')!;
    const trafficCsv = buildBomCsv(traffic.parts);
    const trafficLines = trafficCsv.split('\n');
    expect(trafficLines[0]).toBe('type,name,qty,designators,spec');
    expect(trafficCsv).toContain('resistor,Resistor,3,"rR, rY, rG",220Ω');

    const astable = PROJECT_TEMPLATES.find((t) => t.id === 'analog-555-astable')!;
    const astableCsv = buildBomCsv(astable.parts);
    expect(astableCsv).toContain('10000Ω');
    expect(astableCsv).toContain('100000Ω');
    expect(astableCsv).toContain('220Ω');
    expect(astableCsv).toContain('0.00001F');
  });

  it('produces valid header + rows for all 16 templates and spans all 3 difficulty tiers', () => {
    const diffs = new Set<string>();
    for (const tpl of PROJECT_TEMPLATES) {
      diffs.add(tpl.difficulty);
      const csv = buildBomCsv(tpl.parts);
      const rows = csv.split('\n');
      expect(rows.length).toBeGreaterThanOrEqual(2);
      expect(rows[0]).toBe('type,name,qty,designators,spec');
    }
    expect(diffs.has('beginner')).toBe(true);
    expect(diffs.has('intermediate')).toBe(true);
    expect(diffs.has('advanced')).toBe(true);
  });
});
