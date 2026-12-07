import * as turf from '@turf/turf';
import type { Feature, LineString, Polygon } from 'geojson';
import { type Area, area, bufferM, diff, distToLineM, extendLine, inter, lenM, ringEdges, unionAll } from './geom';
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
  planeCache: Map<number, Area>;
}

const MAX_HEIGHT = 400; // stop condition only
const MIN_SLAB_AREA = 15;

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
  const plotDMin = Math.min(...plot.geometry.coordinates[0].map((p) => distToLineM(p, roadLine))) - 0.5;
  const planeCache = new Map<number, Area>();
  const ctx = { input, roadLine, plotDMin, planeCache };
  const plane = (top: number) => heightPlaneRegion(ctx, top);
  const high = buildEnvelope('high', plot, edges, highSet, roadLine, roadWidth, fh, MAX_HEIGHT, farCap, plane);
  const low = buildEnvelope('low', plot, edges, lowSet, roadLine, roadWidth, fh,
    HIGH_RISE.heightThreshold.value - 0.01, Math.min(farCap, HIGH_RISE.areaThreshold.value - 1), plane);

  let highRiseAllowed = { ok: true, reason: 'Frontage and road width meet Reg. 33 ข้อ 2' };
  if (roadWidth < HIGH_RISE.roadMin.value) highRiseAllowed = { ok: false, reason: `Road right-of-way ${roadWidth} m < ${HIGH_RISE.roadMin.value} m (Reg. 33 ข้อ 2)` };
  else if (frontage < HIGH_RISE.frontageMin.value) highRiseAllowed = { ok: false, reason: `Road frontage ${frontage.toFixed(1)} m < 12 m (Reg. 33 ข้อ 2)` };
  else if (input.type === 'office' && roadWidth < ZONE.officeLargeRoadMin.value) highRiseAllowed = { ok: true, reason: 'Office > 10,000 m² needs road ≥ 12 m or rail station within 500 m (Plan ข้อ 22 (10))' };

  return { input, plotArea, frontEdges, frontage, roadLine, high, low, highRiseAllowed, plotDMin, planeCache };
}

function buildEnvelope(
  rulebook: Rulebook, plot: Feature<Polygon>, edges: ReturnType<typeof ringEdges>, setbacks: number[],
  roadLine: Feature<LineString>, roadWidth: number, fh: number, heightCap: number, maxGFA: number, plane: (top: number) => Area,
): Envelope {
  // Points closer than d_e to edge e are removed: works for any plot shape, concave included.
  const cuts = edges.map(([a, b], i) => bufferM(turf.lineString([a, b]), setbacks[i]));
  const buildable = diff(plot, unionAll(cuts));

  // Reg. 55 ข้อ 44: H(p) ≤ 2 × distance(p, far edge of road) = 2 × (d_centre(p) + w/2).
  // So a floor whose top is at h is allowed only where d_centre ≥ h/2 − w/2.
  const slabs: EnvelopeSlab[] = [];
  let geometricGFA = 0;
  // Until r reaches the buildable area's nearest point to the road, the plane cuts nothing: skip the costly diff.
  const dMin = buildable ? Math.min(...turf.coordAll(buildable).map((p) => distToLineM(p, roadLine))) - 0.5 : 0;
  for (let k = 1; buildable; k++) {
    const top = k * fh;
    if (top > heightCap + 1e-6 || top > MAX_HEIGHT) break;
    const r = top / GENERAL.heightPlaneRatio.value - roadWidth / 2;
    const region = r > dMin ? inter(buildable, plane(top)) : buildable;
    const a = area(region);
    if (a < MIN_SLAB_AREA) break;
    slabs.push({ base: top - fh, top, region });
    geometricGFA += a;
  }
  const maxHeight = slabs.length ? slabs[slabs.length - 1].top : 0;
  return { rulebook, setbacks, buildable, slabs, maxHeight, maxGFA, geometricGFA };
}

/** Allowed region at a given floor-top height under the height plane only (no setbacks). Cached per site. */
export function heightPlaneRegion(site: Pick<Site, 'input' | 'roadLine' | 'plotDMin' | 'planeCache'>, top: number): Area {
  const r = top / GENERAL.heightPlaneRatio.value - site.input.roadWidth / 2;
  if (r <= site.plotDMin) return site.input.plot;
  const key = Math.round(top * 100);
  let v = site.planeCache.get(key);
  // steps=2: the buffer's round caps sit 400 m away (extended line), so cap smoothness never reaches the plot.
  if (v === undefined) { v = diff(site.input.plot, bufferM(site.roadLine, r, 2)); site.planeCache.set(key, v); }
  return v;
}
