import * as turf from '@turf/turf';
import type { Feature, LineString, Polygon, Position } from 'geojson';
import { type Frame, type Paths, boolean, booleanArea, lineToPaths, offsetPaths, polyToPaths } from './fastclip';
import { type Area, area, bufferM, diff, distToLineM, extendLine, frameFor, lenM, ringEdges, unionAll } from './geom';
import { FLOOR_HEIGHT, GENERAL, HIGH_RISE, ZONE, frontLineFromCentre, type BuildingType } from '../rules/pho5';

export type Rulebook = 'high' | 'low';

export interface SiteInput {
  plot: Feature<Polygon>;
  road: Feature<LineString>; // centreline of the road the plot faces
  roadWidth: number; // right-of-way, m
  type: BuildingType;
}

export interface EnvelopeSlab { base: number; top: number; region: Area }

export interface Envelope {
  rulebook: Rulebook;
  setbacks: number[]; // per plot edge, m
  buildable: Area; // ground footprint after setbacks
  slabs: EnvelopeSlab[]; // allowed region per floor band (setbacks ∩ height plane)
  maxHeight: number;
  maxGFA: number;
  geometricGFA: number; // floor area if every slab were filled
}

export interface Site {
  input: SiteInput;
  plotArea: number;
  frontEdges: boolean[];
  frontage: number;
  roadLine: Feature<LineString>; // extended centreline
  high: Envelope;
  low: Envelope;
  highRiseAllowed: { ok: boolean; reason: string };
  plotDMin: number;
  plotDMax: number;
  planeLine: Feature<any>; // road clipped to the stretch that can affect the plot
  planeCache: Map<number, Paths>;
  frame: Frame;
  roadPaths: Paths; // planeLine in the local frame
}

const MAX_HEIGHT = 400; // stop condition only
const MIN_SLAB_AREA = 15;
// Vertex-only distance can overshoot where the road bends toward an edge; this margin keeps the skip-the-diff shortcut exact.
const SAFE = 3;

export function analyseSite(input: SiteInput): Site {
  const { plot, roadWidth } = input;
  const plotArea = turf.area(plot);
  const roadLine = extendLine(input.road, 400);
  const edges = ringEdges(plot);

  // An edge fronts the road if both ends sit within half the RoW + 15 m of the centreline.
  const reach = roadWidth / 2 + 15;
  const frontEdges = edges.map(([a, b]) => distToLineM(a, roadLine) <= reach && distToLineM(b, roadLine) <= reach);
  const frontage = edges.reduce((s, [a, b], i) => s + (frontEdges[i] ? lenM(a, b) : 0), 0);

  // Reg. 55 ข้อ 41 front line (distance from centreline) converted to a setback from each front edge.
  const frontSetback = edges.map(([a, b]) => {
    const dEdge = Math.min(distToLineM(a, roadLine), distToLineM(b, roadLine));
    return Math.max(0, frontLineFromCentre(roadWidth) - dEdge);
  });

  const highSet = edges.map((_, i) => Math.max(HIGH_RISE.setback.value, frontEdges[i] ? frontSetback[i] : 0));
  const lowSet = edges.map((_, i) => (frontEdges[i] ? frontSetback[i] : GENERAL.sideOpenings.upTo23));

  const fh = FLOOR_HEIGHT[input.type];
  const farCap = ZONE.far.value * plotArea;
  const plotDMin = Math.min(...plot.geometry.coordinates[0].map((p) => distToLineM(p, roadLine))) - SAFE;
  const plotDMax = Math.max(...plot.geometry.coordinates[0].map((p) => distToLineM(p, roadLine)));
  // Road points farther than plotDMax from every plot point cannot change buffer ∩ plot, so clip them away (exact, ~5× faster).
  const [w0, s0, e0, n0] = turf.bbox(plot), pad = plotDMax + 20, lat = ((s0 + n0) / 2) * Math.PI / 180;
  const dx = pad / (111320 * Math.cos(lat)), dy = pad / 110574;
  const planeLine = turf.bboxClip(roadLine, [w0 - dx, s0 - dy, e0 + dx, n0 + dy]);
  const planeCache = new Map<number, Paths>();
  const frame = frameFor(plot.geometry.coordinates[0][0]);
  const roadPaths = lineToPaths(frame, (planeLine.geometry.type === 'LineString' ? [planeLine.geometry.coordinates] : planeLine.geometry.coordinates) as Position[][]);
  const ctx = { input, roadLine, plotDMin, plotDMax, planeLine, planeCache, frame, roadPaths };
  const high = buildEnvelope('high', plot, edges, highSet, roadLine, roadWidth, fh, MAX_HEIGHT, farCap, ctx);
  const low = buildEnvelope('low', plot, edges, lowSet, roadLine, roadWidth, fh,
    HIGH_RISE.heightThreshold.value - 0.01, Math.min(farCap, HIGH_RISE.areaThreshold.value - 1), ctx);

  let highRiseAllowed = { ok: true, reason: 'Frontage and road width meet Reg. 33 ข้อ 2' };
  if (roadWidth < HIGH_RISE.roadMin.value) highRiseAllowed = { ok: false, reason: `Road right-of-way ${roadWidth} m < ${HIGH_RISE.roadMin.value} m (Reg. 33 ข้อ 2)` };
  else if (frontage < HIGH_RISE.frontageMin.value) highRiseAllowed = { ok: false, reason: `Road frontage ${frontage.toFixed(1)} m < 12 m (Reg. 33 ข้อ 2)` };
  else if (input.type === 'office' && roadWidth < ZONE.officeLargeRoadMin.value) highRiseAllowed = { ok: true, reason: 'Office > 10,000 m² needs road ≥ 12 m or rail station within 500 m (Plan ข้อ 22 (10))' };

  return { input, plotArea, frontEdges, frontage, roadLine, high, low, highRiseAllowed, plotDMin, plotDMax, planeLine, planeCache, frame, roadPaths };
}

function buildEnvelope(
  rulebook: Rulebook, plot: Feature<Polygon>, edges: ReturnType<typeof ringEdges>, setbacks: number[],
  _roadLine: Feature<LineString>, _roadWidth: number, fh: number, heightCap: number, maxGFA: number, ctx: PlaneCtx,
): Envelope {
  // Points closer than d_e to edge e are removed: works for any plot shape, concave included.
  const cuts = edges.map(([a, b], i) => bufferM(turf.lineString([a, b]), setbacks[i]));
  const buildable = diff(plot, unionAll(cuts));

  // Reg. 55 ข้อ 44: H(p) ≤ 2 × distance(p, far edge of road) = 2 × (d_centre(p) + w/2).
  // So a floor whose top is at h is allowed only where d_centre ≥ h/2 − w/2.
  const slabs: EnvelopeSlab[] = [];
  let geometricGFA = 0;
  for (let k = 1; buildable; k++) {
    const top = k * fh;
    if (top > heightCap + 1e-6 || top > MAX_HEIGHT) break;
    const region = clipToPlane(ctx, buildable, top);
    const a = area(region);
    if (a < MIN_SLAB_AREA) break;
    slabs.push({ base: top - fh, top, region });
    geometricGFA += a;
  }
  const maxHeight = slabs.length ? slabs[slabs.length - 1].top : 0;
  return { rulebook, setbacks, buildable, slabs, maxHeight, maxGFA, geometricGFA };
}

export type PlaneCtx = Pick<Site, 'input' | 'roadLine' | 'plotDMin' | 'plotDMax' | 'planeLine' | 'planeCache' | 'frame' | 'roadPaths'>;

const planeR = (ctx: PlaneCtx, top: number) => top / GENERAL.heightPlaneRatio.value - ctx.input.roadWidth / 2;
const dMinCache = new WeakMap<object, number>();
/** Nearest vertex distance of a shape to the road centreline, minus SAFE (so "r ≤ this" proves the plane cuts nothing). */
function shapeDMin(ctx: PlaneCtx, shape: NonNullable<Area>): number {
  let v = dMinCache.get(shape);
  if (v === undefined) { v = Math.min(...turf.coordAll(shape).map((p) => distToLineM(p, ctx.roadLine))) - SAFE; dMinCache.set(shape, v); }
  return v;
}
/** Road buffer of radius r for this floor top: everything inside it is above the height plane.
 *  Clipper offset, round joins within 1 cm of a true circle. Cached per site. */
function planeCut(ctx: PlaneCtx, top: number): Paths {
  const key = Math.round(top * 100);
  let v = ctx.planeCache.get(key);
  if (v === undefined) { v = offsetPaths(ctx.roadPaths, planeR(ctx, top)); ctx.planeCache.set(key, v); }
  return v;
}
const pathCache = new WeakMap<object, Paths>();
function pathsOf(ctx: PlaneCtx, shape: NonNullable<Area>): Paths {
  let v = pathCache.get(shape);
  if (v === undefined) { v = polyToPaths(ctx.frame, shape); pathCache.set(shape, v); }
  return v;
}

/** Reg. 55 ข้อ 44: part of `shape` where a floor with this top height is allowed (H ≤ 2 × distance to far side of road). */
export function clipToPlane(ctx: PlaneCtx, shape: Area, top: number): Area {
  if (!shape) return null;
  const r = planeR(ctx, top);
  if (r <= ctx.plotDMin || r <= shapeDMin(ctx, shape)) return shape;
  if (r >= ctx.plotDMax + SAFE) return null;
  return boolean(ctx.frame, 'diff', pathsOf(ctx, shape), planeCut(ctx, top));
}

/** Area of `shape` that sits above the height plane (0 = compliant). */
export function overPlane(ctx: PlaneCtx, shape: Area, top: number): number {
  if (!shape) return 0;
  const r = planeR(ctx, top);
  if (r <= ctx.plotDMin || r <= shapeDMin(ctx, shape)) return 0;
  if (r >= ctx.plotDMax + SAFE) return area(shape);
  return booleanArea('inter', pathsOf(ctx, shape), planeCut(ctx, top));
}

/** Allowed region of the whole plot under the height plane only. */
export const heightPlaneRegion = (ctx: PlaneCtx, top: number): Area => clipToPlane(ctx, ctx.input.plot, top);
