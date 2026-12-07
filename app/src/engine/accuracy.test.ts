import { describe, expect, it } from 'vitest';
import * as turf from '@turf/turf';
import type { Feature, Polygon, Position } from 'geojson';
import { analyseSite } from './envelope';
import { DEFAULT_PARAMS, generateDesign } from './designs';
import { area, diff } from './geom';

// Local metric frame near Bangkok.
const O: Position = [100.53, 13.726];
const kx = 111320 * Math.cos((13.726 * Math.PI) / 180), ky = 110574;
const P = (x: number, y: number): Position => [O[0] + x / kx, O[1] + y / ky];
const poly = (pts: [number, number][]): Feature<Polygon> => turf.polygon([[...pts, pts[0]].map(([x, y]) => P(x, y))]);

/** Exact check of Reg. 55 ข้อ 44 on every vertex of every slab: H ≤ 2 × (d_centre + w/2). */
function maxViolation(site: ReturnType<typeof analyseSite>, slabs: { top: number; region: any }[]) {
  let worst = 0;
  for (const s of slabs) {
    if (!s.region) continue;
    for (const p of turf.coordAll(s.region)) {
      const d = turf.pointToLineDistance(p, site.roadLine, { units: 'meters' });
      worst = Math.max(worst, s.top - 2 * (d + site.input.roadWidth / 2));
    }
  }
  return worst;
}

describe('geometric accuracy', () => {
  it('height plane holds on every slab vertex with a bent road (≤ 0.6 m tolerance)', () => {
    // Road bends 30° right in front of the plot.
    const road = turf.lineString([P(-200, -12), P(30, -12), P(200, -110)]);
    const plot = poly([[0, 0], [70, 0], [75, 45], [5, 50]]);
    const site = analyseSite({ plot, road, roadWidth: 24, type: 'condo' });
    expect(site.high.slabs.length).toBeGreaterThan(10);
    expect(maxViolation(site, site.high.slabs)).toBeLessThan(0.6);
  });

  it('design floors obey the plane and stay inside the buildable area', () => {
    const road = turf.lineString([P(-200, -10), P(200, -10)]);
    const plot = poly([[0, 0], [60, 0], [60, 40], [0, 40]]);
    const site = analyseSite({ plot, road, roadWidth: 20, type: 'condo' });
    for (const kind of ['tower', 'slab'] as const) {
      const d = generateDesign(site, DEFAULT_PARAMS[kind]);
      expect(maxViolation(site, d.floors.map((f) => ({ top: f.top, region: f.shape })))).toBeLessThan(0.6);
      for (const f of d.floors) expect(area(diff(f.shape, site.high.buildable))).toBeLessThan(0.5);
      // GFA equals the sum of floor plates
      expect(d.gfa).toBeCloseTo(d.floors.reduce((s, f) => s + f.area, 0), 6);
    }
  });

  it('rectangle numbers match hand calculation', () => {
    const road = turf.lineString([P(-200, -10), P(200, -10)]);
    const plot = poly([[0, 0], [60, 0], [60, 40], [0, 40]]);
    const site = analyseSite({ plot, road, roadWidth: 20, type: 'condo' });
    expect(site.plotArea).toBeGreaterThan(2400 * 0.995);
    expect(site.plotArea).toBeLessThan(2400 * 1.005);
    expect(site.high.maxGFA).toBeCloseTo(site.plotArea * 10, 6);
    // 48 × 28 buildable; floors full up to top = 2 × (16 + 10) = 52 m; last possible floor top ≤ 2 × (44 + 10) = 108 m
    expect(site.high.maxHeight).toBeLessThanOrEqual(108);
  });
});
