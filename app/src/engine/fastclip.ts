// Low-level geometry: Clipper (integer, 1 mm precision) in a local WGS84 metric frame.
// One consistent metric for areas, distances, offsets and booleans (turf mixes a spherical
// equatorial radius for areas with a mean radius for distances: ~0.6 % apart at Bangkok's latitude).
// @ts-expect-error clipper-lib ships no types
import ClipperLib from 'clipper-lib';
import type { Feature, MultiPolygon, Polygon, Position } from 'geojson';

type Pt = { X: number; Y: number };
export type Paths = Pt[][];
const S = 1000; // 1 unit = 1 mm
const ARC_TOL = 10; // round offsets stay within 1 cm of a true circle

/** Local tangent-plane frame with WGS84 meridional (M) and prime-vertical (N) radii at the origin.
 *  Scale error over ±1 km is < 1e-5, far below survey accuracy. */
export interface Frame { lon0: number; lat0: number; kx: number; ky: number }
const A = 6378137, E2 = 0.00669437999014;
export function frameAt([lon0, lat0]: Position): Frame {
  const phi = (lat0 * Math.PI) / 180, s2 = Math.sin(phi) ** 2, w = 1 - E2 * s2;
  const M = (A * (1 - E2)) / w ** 1.5, N = A / Math.sqrt(w);
  return { lon0, lat0, kx: (N * Math.cos(phi) * Math.PI) / 180, ky: (M * Math.PI) / 180 };
}
export const toXY = (f: Frame, [x, y]: Position): [number, number] => [(x - f.lon0) * f.kx, (y - f.lat0) * f.ky];
export const toLonLat = (f: Frame, [x, y]: [number, number]): Position => [f.lon0 + x / f.kx, f.lat0 + y / f.ky];
const toPt = (f: Frame, p: Position): Pt => { const [x, y] = toXY(f, p); return { X: Math.round(x * S), Y: Math.round(y * S) }; };
const toLL = (f: Frame, p: Pt): Position => toLonLat(f, [p.X / S, p.Y / S]);

export function polyToPaths(f: Frame, g: Feature<Polygon | MultiPolygon>): Paths {
  const polys = g.geometry.type === 'Polygon' ? [g.geometry.coordinates] : g.geometry.coordinates;
  const out: Paths = [];
  for (const poly of polys) for (const ring of poly) out.push(ring.slice(0, -1).map((p) => toPt(f, p)));
  return out;
}
export const lineToPaths = (f: Frame, lines: Position[][]): Paths => lines.map((l) => l.map((p) => toPt(f, p)));

/** Signed area (m²) of a PolyTree: outers minus holes. */
function treeArea(tree: any): number {
  let a = 0;
  const walk = (n: any) => { for (const ch of n.Childs()) { a += Math.abs(ClipperLib.Clipper.Area(ch.Contour())) * (ch.IsHole() ? -1 : 1); walk(ch); } };
  walk(tree);
  return a / (S * S);
}

/** PolyTree → GeoJSON. properties._a carries the exact area so callers never re-measure. */
function treeToFeature(f: Frame, tree: any): Feature<Polygon | MultiPolygon> | null {
  const polys: Position[][][] = [];
  const close = (ring: Pt[]) => { const r = ring.map((p) => toLL(f, p)); r.push(r[0]); return r; };
  const walkOuter = (n: any) => {
    for (const outer of n.Childs()) {
      const rings = [close(outer.Contour())];
      for (const hole of outer.Childs()) { rings.push(close(hole.Contour())); walkOuter(hole); }
      if (rings[0].length >= 4) polys.push(rings);
    }
  };
  walkOuter(tree);
  if (!polys.length) return null;
  const properties = { _a: treeArea(tree) };
  return polys.length === 1
    ? { type: 'Feature', properties, geometry: { type: 'Polygon', coordinates: polys[0] } }
    : { type: 'Feature', properties, geometry: { type: 'MultiPolygon', coordinates: polys } };
}

type Op = 'diff' | 'inter' | 'union';
const CT = () => ({ diff: ClipperLib.ClipType.ctDifference, inter: ClipperLib.ClipType.ctIntersection, union: ClipperLib.ClipType.ctUnion });
function execTree(op: Op, a: Paths, b: Paths) {
  const c = new ClipperLib.Clipper();
  c.AddPaths(a, ClipperLib.PolyType.ptSubject, true);
  if (b.length) c.AddPaths(b, ClipperLib.PolyType.ptClip, true);
  const tree = new ClipperLib.PolyTree();
  c.Execute(CT()[op], tree, ClipperLib.PolyFillType.pftNonZero, ClipperLib.PolyFillType.pftNonZero);
  return tree;
}
/** Normalise ring orientation so NonZero fill treats holes correctly regardless of input winding. */
function normalised(a: Paths): Paths {
  const c = new ClipperLib.Clipper();
  c.AddPaths(a, ClipperLib.PolyType.ptSubject, true);
  const out: Paths = [];
  c.Execute(ClipperLib.ClipType.ctUnion, out, ClipperLib.PolyFillType.pftEvenOdd, ClipperLib.PolyFillType.pftEvenOdd);
  return out;
}

export const boolean = (f: Frame, op: Op, a: Paths, b: Paths) => treeToFeature(f, execTree(op, a, b));
export const booleanArea = (op: Op, a: Paths, b: Paths) => treeArea(execTree(op, a, b));
export { normalised };

/** Offset by r metres. Open lines get round caps (true buffer); closed polygons grow (r>0) or shrink (r<0) with round joins. */
export function offset(f: Frame, paths: Paths, r: number, open: boolean) {
  const co = new ClipperLib.ClipperOffset(2, ARC_TOL);
  co.AddPaths(paths, ClipperLib.JoinType.jtRound, open ? ClipperLib.EndType.etOpenRound : ClipperLib.EndType.etClosedPolygon);
  const tree = new ClipperLib.PolyTree();
  co.Execute(tree, r * S);
  return treeToFeature(f, tree);
}
export function offsetPaths(paths: Paths, r: number): Paths {
  const co = new ClipperLib.ClipperOffset(2, ARC_TOL);
  co.AddPaths(paths, ClipperLib.JoinType.jtRound, ClipperLib.EndType.etOpenRound);
  const out: Paths = [];
  co.Execute(out, r * S);
  return out;
}

/** Shoelace area (m²) of polygon rings in the frame (outer minus holes, winding-agnostic per ring). */
export function polygonArea(f: Frame, g: Feature<Polygon | MultiPolygon>): number {
  const polys = g.geometry.type === 'Polygon' ? [g.geometry.coordinates] : g.geometry.coordinates;
  let total = 0;
  for (const poly of polys) poly.forEach((ring, i) => {
    let s = 0;
    for (let k = 0; k < ring.length - 1; k++) { const [x1, y1] = toXY(f, ring[k]), [x2, y2] = toXY(f, ring[k + 1]); s += x1 * y2 - x2 * y1; }
    total += (i === 0 ? 1 : -1) * Math.abs(s) / 2;
  });
  return total;
}
