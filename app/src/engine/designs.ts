import * as turf from '@turf/turf';
import { type Area, area, diff, distToLineM, inter, longestEdgeBearing, orientedRect, shrinkToArea } from './geom';
import { type Site, heightPlaneRegion } from './envelope';
import { FLOOR_HEIGHT, GENERAL, HIGH_RISE, PODIUM_FLOOR_HEIGHT, ZONE } from '../rules/pho5';

export type DesignKind = 'tower' | 'slab';

export interface DesignParams {
  kind: DesignKind;
  podiumFloors: number; // tower only
  plate: number; // tower floor plate m² (tower) or bar depth m (slab)
  floorsOverride: number | null; // null = as many as rules allow
  terrace: boolean; // clip upper floors to the height plane
}

export interface Floor { base: number; top: number; shape: Area; area: number; podium: boolean }

export interface Check { id: string; label: string; ok: boolean; actual: string; limit: string; source: string }

export interface Design {
  params: DesignParams;
  name: string;
  floors: Floor[];
  gfa: number;
  height: number;
  footprint: number;
  openSpace: number;
  rulebook: 'high' | 'low';
  units: number | null;
  checks: Check[];
  pass: boolean;
}

export const DEFAULT_PARAMS: Record<DesignKind, DesignParams> = {
  tower: { kind: 'tower', podiumFloors: 5, plate: 0, floorsOverride: null, terrace: true },
  slab: { kind: 'slab', podiumFloors: 0, plate: 18, floorsOverride: null, terrace: true },
};

const fmt = (n: number, d = 0) => n.toLocaleString('en-US', { maximumFractionDigits: d, minimumFractionDigits: d });

export function generateDesign(site: Site, params: DesignParams): Design {
  const { input, plotArea } = site;
  const env = site.highRiseAllowed.ok ? site.high : site.low;
  const fh = FLOOR_HEIGHT[input.type];
  const maxGFA = env.maxGFA;
  // Coverage cap so open space ≥ the plan OSR and the Building Control minimum at full GFA.
  const coverageCap = env.rulebook === 'high'
    ? plotArea - Math.max(ZONE.osr.value * maxGFA, HIGH_RISE.openSpace[input.type] * plotArea)
    : Math.min(plotArea / (1 + GENERAL.openSpaceOfLargestFloor[input.type]), plotArea - ZONE.osr.value * maxGFA);
  const base = shrinkToArea(env.buildable, Math.max(0, coverageCap) * 0.999);
  const bearing = longestEdgeBearing(input.plot);
  const centre = base ? turf.centroid(base).geometry.coordinates : turf.centroid(input.plot).geometry.coordinates;

  let lower: Area = base, upper: Area = base;
  if (params.kind === 'tower') {
    const plate = towerPlate(site, params);
    const w = Math.sqrt(plate * 1.6);
    upper = inter(base, orientedRect(centre, bearing, w, plate / w));
  } else {
    lower = upper = inter(base, orientedRect(centre, bearing, 1000, params.plate));
  }

  const floors: Floor[] = [];
  let gfa = 0, top = 0;
  const limit = params.floorsOverride ?? 999;
  for (let k = 0; k < limit; k++) {
    const podium = params.kind === 'tower' && k < params.podiumFloors;
    const h = podium ? PODIUM_FLOOR_HEIGHT : fh;
    const t = top + h;
    // Low-rise rulebook only holds while the building stays under 23 m.
    if (params.floorsOverride === null && env.rulebook === 'low' && t >= HIGH_RISE.heightThreshold.value) break;
    let shape = podium ? lower : upper;
    if (params.terrace) { const plane = heightPlaneRegion(site, t); if (plane !== input.plot) shape = inter(shape, plane); }
    const a = area(shape);
    if (a < 15) break;
    if (params.floorsOverride === null && gfa + a > maxGFA + 1e-6) break;
    floors.push({ base: top, top: t, shape, area: a, podium });
    gfa += a; top = t;
  }

  return evaluate(site, params, floors);
}

/** plate ≤ 0 means auto: 35% of the plot, clamped to a typical 400–2,500 m² tower floor. */
export function towerPlate(site: Site, p: DesignParams): number {
  return p.plate > 0 ? p.plate : Math.min(2500, Math.max(400, Math.round((site.plotArea * 0.35) / 50) * 50));
}

export function evaluate(site: Site, params: DesignParams, floors: Floor[]): Design {
  const { input, plotArea } = site;
  const gfa = floors.reduce((s, f) => s + f.area, 0);
  const height = floors.length ? floors[floors.length - 1].top : 0;
  const footprint = Math.max(0, ...floors.map((f) => f.area));
  const openSpace = plotArea - footprint;
  const isHigh = height >= HIGH_RISE.heightThreshold.value || gfa >= HIGH_RISE.areaThreshold.value;
  const env = isHigh ? site.high : site.low;
  const checks: Check[] = [];
  const add = (id: string, label: string, ok: boolean, actual: string, limit: string, source: string) =>
    checks.push({ id, label, ok, actual, limit, source });

  add('use', `${input.type === 'condo' ? 'Condominium' : 'Office'} allowed in ${ZONE.code}`, ZONE.allowed[input.type], 'permitted', 'not in prohibited list', 'Plan ข้อ 22');
  const farCap = ZONE.far.value * plotArea;
  add('far', 'Floor area ratio', gfa <= farCap + 0.5, `${fmt(gfa / plotArea, 2)} : 1 (${fmt(gfa)} m²)`, `≤ ${ZONE.far.value} : 1 (${fmt(farCap)} m²)`, 'Plan ข้อ 22 (1), Reg. 33 ข้อ 5');
  const osrNeed = ZONE.osr.value * gfa;
  add('osr', 'Open space ratio (plan)', openSpace >= osrNeed - 0.5, `${fmt(openSpace)} m² open`, `≥ 3% of GFA = ${fmt(osrNeed)} m²`, 'Plan ข้อ 22 (2)');
  if (isHigh) {
    const need = HIGH_RISE.openSpace[input.type] * plotArea;
    add('open33', 'Open space (high-rise)', openSpace >= need - 0.5, `${fmt((openSpace / plotArea) * 100, 1)}% of plot`, `≥ ${HIGH_RISE.openSpace[input.type] * 100}% of plot`, 'Reg. 33 ข้อ 6');
  } else {
    const need = GENERAL.openSpaceOfLargestFloor[input.type] * footprint;
    add('open55', 'Open space (general)', openSpace >= need - 0.5, `${fmt(openSpace)} m²`, `≥ ${GENERAL.openSpaceOfLargestFloor[input.type] * 100}% of largest floor = ${fmt(need)} m²`, 'Reg. 55 ข้อ 33');
  }
  // Distinct shapes repeat across floors: compute the setback overlap once per shape object.
  const outsideCache = new Map<object, number>();
  const outsideOf = (s: Area) => { if (!s) return 0; let v = outsideCache.get(s); if (v === undefined) { v = area(diff(s, env.buildable)); outsideCache.set(s, v); } return v; };
  const outside = Math.max(0, ...floors.map((f) => outsideOf(f.shape)));
  add('setback', isHigh ? 'Setback 6 m from boundaries & road' : 'Building lines (Reg. 55)', outside < 0.5, outside < 0.5 ? 'inside' : `${fmt(outside, 1)} m² over`, isHigh ? '≥ 6 m all sides' : 'front ข้อ 41, sides 3 m', isHigh ? 'Reg. 33 ข้อ 4' : 'Reg. 55 ข้อ 41, 50');
  // Fast path: if every vertex is ≥ 2 m beyond the plane's reach, the floor is inside (2 m covers road bends); else exact diff.
  const overOf = (f: Floor) => {
    if (!f.shape) return 0;
    const r = f.top / GENERAL.heightPlaneRatio.value - input.roadWidth / 2;
    const dMin = Math.min(...turf.coordAll(f.shape).map((p) => distToLineM(p, site.roadLine)));
    return dMin >= r + 2 ? 0 : area(diff(f.shape, heightPlaneRegion(site, f.top)));
  };
  const over = Math.max(0, ...floors.map(overOf));
  add('plane', 'Height vs road (2 × distance to far side)', over < 0.5, over < 0.5 ? `${fmt(height, 1)} m, within plane` : `${fmt(over, 1)} m² above plane`, 'H ≤ 2 × d', 'Reg. 55 ข้อ 44');
  if (isHigh) {
    const roadNeed = gfa > HIGH_RISE.roadMinLarge.largeArea ? HIGH_RISE.roadMinLarge.value : HIGH_RISE.roadMin.value;
    add('road', 'Fronting road right-of-way', input.roadWidth >= roadNeed, `${input.roadWidth} m`, `≥ ${roadNeed} m${roadNeed === 18 ? ' (GFA > 30,000 m²)' : ''}`, 'Reg. 33 ข้อ 2');
    add('frontage', 'Road frontage', site.frontage >= HIGH_RISE.frontageMin.value, `${fmt(site.frontage, 1)} m`, '≥ 12 m', 'Reg. 33 ข้อ 2');
    add('fire', '6 m fire-access ring around building', outside < 0.5, outside < 0.5 ? 'fits in setback' : 'blocked', '≥ 6 m clear', 'Reg. 33 ข้อ 3');
    if (input.type === 'office' && gfa > 10000)
      add('officeRoad', 'Office > 10,000 m² road width', input.roadWidth >= ZONE.officeLargeRoadMin.value, `${input.roadWidth} m`, '≥ 12 m (or ≤ 500 m to rail station)', 'Plan ข้อ 22 (10)');
  }

  const units = input.type === 'condo' ? Math.floor((gfa - floors.filter((f) => f.podium).reduce((s, f) => s + f.area, 0)) * 0.75 / 35) : null;
  const name = params.kind === 'tower' ? 'Tower on podium' : 'Slab block';
  return { params, name, floors, gfa, height, footprint, openSpace, rulebook: isHigh ? 'high' : 'low', units, checks, pass: checks.every((c) => c.ok) };
}
