// Engine geometry API. All metric work happens in a local WGS84 frame on Clipper (see fastclip.ts),
// so areas, distances and offsets share one consistent metric at millimetre precision.
import * as turf from '@turf/turf';
import type { Feature, LineString, MultiPolygon, Polygon, Position } from 'geojson';
import { type Frame, boolean, frameAt, lineToPaths, offset, polyToPaths, polygonArea, toLonLat, toXY } from './fastclip';

export type Area = Feature<Polygon | MultiPolygon> | null;

/** Frames are shared per ~1 km cell so every op in a site uses the same projection. */
const frames = new Map<string, Frame>();
export function frameFor(p: Position): Frame {
  const key = `${Math.round(p[0] * 100)}:${Math.round(p[1] * 100)}`;
  let f = frames.get(key);
  if (!f) { f = frameAt([Math.round(p[0] * 100) / 100, Math.round(p[1] * 100) / 100]); frames.set(key, f); }
  return f;
}
const first = (g: Feature<any>): Position => turf.coordAll(g)[0];

/** Area in m² (WGS84 local frame). Uses the exact value carried from Clipper when present. */
export const area = (f: Area): number => (f ? (f.properties?._a as number | undefined) ?? polygonArea(frameFor(first(f)), f) : 0);

function op(kind: 'diff' | 'inter' | 'union', a: NonNullable<Area>, bs: NonNullable<Area>[]): Area {
  const fr = frameFor(first(a));
  return boolean(fr, kind, polyToPaths(fr, a), bs.flatMap((b) => polyToPaths(fr, b)));
}
export const diff = (a: Area, b: Area): Area => (!a ? null : !b ? a : op('diff', a, [b]));
export const inter = (a: Area, b: Area): Area => (!a || !b ? null : op('inter', a, [b]));
export function unionAll(fs: Area[]): Area {
  const xs = fs.filter(Boolean) as NonNullable<Area>[];
  if (!xs.length) return null;
  return op('union', xs[0], xs.slice(1));
}

/** Buffer by m metres: lines get round caps (points within m), polygons grow. */
export function bufferM(f: Feature<any>, m: number): Area {
  if (m <= 0) return null;
  const fr = frameFor(first(f));
  const g = f.geometry;
  if (g.type === 'LineString') return offset(fr, lineToPaths(fr, [g.coordinates]), m, true);
  if (g.type === 'MultiLineString') return offset(fr, lineToPaths(fr, g.coordinates), m, true);
  return offset(fr, polyToPaths(fr, f), m, false);
}

/** Inset a polygon by m metres (round corners). */
export function shrink(f: Area, m: number): Area {
  if (!f || m <= 0) return f;
  const fr = frameFor(first(f));
  const r = offset(fr, polyToPaths(fr, f), -m, false);
  return r && area(r) > 0.01 ? r : null;
}

export function ringEdges(plot: Feature<Polygon>): [Position, Position][] {
  const c = plot.geometry.coordinates[0];
  const out: [Position, Position][] = [];
  for (let i = 0; i < c.length - 1; i++) out.push([c[i], c[i + 1]]);
  return out;
}

export function lenM(a: Position, b: Position): number {
  const fr = frameFor(a), [x1, y1] = toXY(fr, a), [x2, y2] = toXY(fr, b);
  return Math.hypot(x2 - x1, y2 - y1);
}

/** Planar distance (m) from a point to a polyline. */
export function distToLineM(p: Position, line: Feature<LineString>): number {
  const fr = frameFor(p), [px, py] = toXY(fr, p);
  const c = line.geometry.coordinates.map((q) => toXY(fr, q));
  let best = Infinity;
  for (let i = 0; i < c.length - 1; i++) {
    const [ax, ay] = c[i], [bx, by] = c[i + 1], dx = bx - ax, dy = by - ay, L = dx * dx + dy * dy;
    const t = L ? Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / L)) : 0;
    best = Math.min(best, Math.hypot(px - ax - t * dx, py - ay - t * dy));
  }
  return best;
}

/** Bearing in degrees clockwise from north, in the local frame. */
function bearingXY(a: [number, number], b: [number, number]) { return (Math.atan2(b[0] - a[0], b[1] - a[1]) * 180) / Math.PI; }
const step = (p: [number, number], d: number, bearing: number): [number, number] => {
  const t = (bearing * Math.PI) / 180;
  return [p[0] + d * Math.sin(t), p[1] + d * Math.cos(t)];
};

/** Extend a polyline at both ends by `m` metres so distances near segment ends stay perpendicular. */
export function extendLine(line: Feature<LineString>, m: number): Feature<LineString> {
  const c = line.geometry.coordinates, n = c.length, fr = frameFor(c[0]);
  const xy = c.map((q) => toXY(fr, q));
  const s = step(xy[0], m, bearingXY(xy[1], xy[0]));
  const e = step(xy[n - 1], m, bearingXY(xy[n - 2], xy[n - 1]));
  return turf.lineString([toLonLat(fr, s), ...c, toLonLat(fr, e)]);
}

/** Shrink polygon until its area is ≤ target (bisection on inset distance, 1 cm resolution). */
export function shrinkToArea(f: Area, target: number): Area {
  if (!f || area(f) <= target) return f;
  let lo = 0, hi = 60, best: Area = null;
  while (hi - lo > 0.01) {
    const mid = (lo + hi) / 2;
    const s = shrink(f, mid);
    if (s && area(s) <= target) { best = s; hi = mid; } else if (!s) { hi = mid; } else lo = mid;
  }
  return best;
}

/** Oriented rectangle (width along `bearing`, depth across) centred on `c`. */
export function orientedRect(c: Position, bearing: number, width: number, depth: number): Feature<Polygon> {
  const fr = frameFor(c), o = toXY(fr, c);
  const a = step(step(o, width / 2, bearing + 180), depth / 2, bearing - 90);
  const b = step(a, width, bearing), cc = step(b, depth, bearing + 90), dd = step(a, depth, bearing + 90);
  const ring = [a, b, cc, dd, a].map((p) => toLonLat(fr, p));
  return turf.polygon([ring]);
}

export function longestEdgeBearing(plot: Feature<Polygon>): number {
  let best = 0, bear = 0;
  const fr = frameFor(plot.geometry.coordinates[0][0]);
  for (const [a, b] of ringEdges(plot)) {
    const l = lenM(a, b);
    if (l > best) { best = l; bear = bearingXY(toXY(fr, a), toXY(fr, b)); }
  }
  return bear;
}
