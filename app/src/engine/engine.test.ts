import { describe, expect, it } from 'vitest';
import * as turf from '@turf/turf';
import type { Feature, Polygon, Position } from 'geojson';
import { analyseSite } from './envelope';
import { DEFAULT_PARAMS, generateDesign } from './designs';
import { area, diff } from './geom';

// Local metric frame near Bangkok: x east, y north, metres → lon/lat.
const O: Position = [100.53, 13.726];
const kx = 111320 * Math.cos((13.726 * Math.PI) / 180), ky = 110574;
const P = (x: number, y: number): Position => [O[0] + x / kx, O[1] + y / ky];
const poly = (pts: [number, number][]): Feature<Polygon> => turf.polygon([[...pts, pts[0]].map(([x, y]) => P(x, y))]);
const road = turf.lineString([P(-200, -10), P(200, -10)]); // centreline 10 m south of plot edge y=0

describe('allowed space', () => {
  const rect = poly([[0, 0], [60, 0], [60, 40], [0, 40]]);
  const site = analyseSite({ plot: rect, road, roadWidth: 20, type: 'condo' });

  it('detects the front edge and frontage', () => {
    expect(site.frontEdges.filter(Boolean).length).toBe(1);
    expect(site.frontage).toBeCloseTo(60, 0);
  });

  it('insets 6 m on every side for high-rise', () => {
    expect(area(site.high.buildable)).toBeGreaterThan(48 * 28 * 0.98);
    expect(area(site.high.buildable)).toBeLessThan(48 * 28 * 1.02);
  });

  it('height plane: full floors up to 2×(16+10)=52 m, top near 2×(44+10)=108 m', () => {
    const full = area(site.high.buildable);
    const at51 = site.high.slabs.find((s) => s.top === 51)!;
    expect(area(at51.region)).toBeCloseTo(full, -1);
    const at60 = site.high.slabs.find((s) => s.top === 60)!;
    expect(area(at60.region)).toBeLessThan(full * 0.9);
    expect(site.high.maxHeight).toBeGreaterThan(100);
    expect(site.high.maxHeight).toBeLessThanOrEqual(108);
  });

  it('every slab stays inside the plot', () => {
    for (const s of site.high.slabs) expect(area(diff(s.region, rect))).toBeLessThan(0.5);
  });

  it('designs respect FAR and pass all checks', () => {
    for (const kind of ['tower', 'slab'] as const) {
      const d = generateDesign(site, DEFAULT_PARAMS[kind]);
      expect(d.gfa).toBeLessThanOrEqual(site.plotArea * 10 + 1);
      expect(d.floors.length).toBeGreaterThan(5);
      expect(d.checks.filter((c) => !c.ok).map((c) => c.id)).toEqual([]);
    }
  });

  it('forcing extra floors without terracing fails the right rules', () => {
    const d = generateDesign(site, { ...DEFAULT_PARAMS.tower, floorsOverride: 60, terrace: false });
    const failed = d.checks.filter((c) => !c.ok).map((c) => c.id);
    expect(failed).toContain('plane');
  });

  it('narrow road blocks high-rise and falls back to the low-rise rulebook', () => {
    const s = analyseSite({ plot: rect, road, roadWidth: 8, type: 'condo' });
    expect(s.highRiseAllowed.ok).toBe(false);
    const d = generateDesign(s, DEFAULT_PARAMS.slab);
    expect(d.height).toBeLessThan(23);
    expect(d.gfa).toBeLessThan(10000);
  });

  it('handles a concave L-shaped plot', () => {
    const L = poly([[0, 0], [70, 0], [70, 30], [30, 30], [30, 70], [0, 70]]);
    const s = analyseSite({ plot: L, road, roadWidth: 20, type: 'office' });
    expect(area(s.high.buildable)).toBeGreaterThan(0);
    expect(area(diff(s.high.buildable, L))).toBeLessThan(0.5);
    const d = generateDesign(s, DEFAULT_PARAMS.tower);
    expect(d.checks.find((c) => c.id === 'far')!.ok).toBe(true);
  });

  it('tiny plot gives no envelope without crashing', () => {
    const tiny = poly([[0, 0], [10, 0], [10, 10], [0, 10]]);
    const s = analyseSite({ plot: tiny, road, roadWidth: 20, type: 'condo' });
    expect(s.high.slabs.length).toBe(0);
    const d = generateDesign(s, DEFAULT_PARAMS.tower);
    expect(d.floors.length).toBeGreaterThanOrEqual(0);
  });
});
