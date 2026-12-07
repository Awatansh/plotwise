import * as turf from '@turf/turf';
import type { Feature, LineString, MultiPolygon, Polygon, Position } from 'geojson';

export type Area = Feature<Polygon | MultiPolygon> | null;

export const area = (f: Area): number => (f ? turf.area(f) : 0);

export function diff(a: Area, b: Area): Area {
  if (!a) return null;
  if (!b) return a;
  return turf.difference(turf.featureCollection([a, b])) as Area;
}

export function inter(a: Area, b: Area): Area {
  if (!a || !b) return null;
  return turf.intersect(turf.featureCollection([a, b])) as Area;
}

export function unionAll(fs: Area[]): Area {
  const xs = fs.filter(Boolean) as Feature<Polygon | MultiPolygon>[];
  if (!xs.length) return null;
  if (xs.length === 1) return xs[0];
  return turf.union(turf.featureCollection(xs)) as Area;
}

export function bufferM(f: Feature<any>, m: number, steps = 6): Area {
  if (m <= 0) return null;
  return (turf.buffer(f, m, { units: 'meters', steps }) as Area) ?? null;
}

/** Negative buffer: shrink a polygon by m metres. */
export function shrink(f: Area, m: number): Area {
  if (!f || m <= 0) return f;
  const r = turf.buffer(f, -m, { units: 'meters', steps: 6 }) as Area;
  return r && area(r) > 0.01 ? r : null;
}

export function ringEdges(plot: Feature<Polygon>): [Position, Position][] {
  const c = plot.geometry.coordinates[0];
  const out: [Position, Position][] = [];
  for (let i = 0; i < c.length - 1; i++) out.push([c[i], c[i + 1]]);
  return out;
}

export const lenM = (a: Position, b: Position) => turf.distance(a, b, { units: 'meters' });

export const distToLineM = (p: Position, line: Feature<LineString>) =>
  turf.pointToLineDistance(p, line, { units: 'meters' });

/** Extend a polyline at both ends by `m` metres so distances near segment ends stay perpendicular. */
export function extendLine(line: Feature<LineString>, m: number): Feature<LineString> {
  const c = line.geometry.coordinates;
  const n = c.length;
  const startBearing = turf.bearing(c[1], c[0]);
  const endBearing = turf.bearing(c[n - 2], c[n - 1]);
  const s = turf.destination(c[0], m, startBearing, { units: 'meters' }).geometry.coordinates;
  const e = turf.destination(c[n - 1], m, endBearing, { units: 'meters' }).geometry.coordinates;
  return turf.lineString([s, ...c, e]);
}

/** Shrink polygon until its area is ≤ target (binary search on inset distance). */
export function shrinkToArea(f: Area, target: number): Area {
  if (!f || area(f) <= target) return f;
  let lo = 0, hi = 60, best: Area = null;
  for (let i = 0; i < 18; i++) {
    const mid = (lo + hi) / 2;
    const s = shrink(f, mid);
    if (s && area(s) <= target) { best = s; hi = mid; } else if (!s) { hi = mid; } else lo = mid;
  }
  return best;
}

/** Oriented rectangle (width along `bearing`, depth across) centred on `c`. */
export function orientedRect(c: Position, bearing: number, width: number, depth: number): Feature<Polygon> {
  const d = (p: Position, dist: number, b: number) => turf.destination(p, dist, b, { units: 'meters' }).geometry.coordinates;
  const a = d(d(c, width / 2, bearing + 180), depth / 2, bearing - 90);
  const b = d(a, width, bearing);
  const cc = d(b, depth, bearing + 90);
  const dd = d(a, depth, bearing + 90);
  return turf.polygon([[a, b, cc, dd, a]]);
}

export function longestEdgeBearing(plot: Feature<Polygon>): number {
  let best = 0, bear = 0;
  for (const [a, b] of ringEdges(plot)) {
    const l = lenM(a, b);
    if (l > best) { best = l; bear = turf.bearing(a, b); }
  }
  return bear;
}
