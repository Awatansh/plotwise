import 'maplibre-gl/dist/maplibre-gl.css';
import './style.css';
import * as maplibregl from 'maplibre-gl';
import workerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?url';
import type { GeoJSONSource, MapLayerMouseEvent } from 'maplibre-gl';
import * as turf from '@turf/turf';
import type { Feature, FeatureCollection, LineString, Polygon, Position } from 'geojson';
import { TerraDraw, TerraDrawPolygonMode, TerraDrawSelectMode } from 'terra-draw';
import { TerraDrawMapLibreGLAdapter } from 'terra-draw-maplibre-gl-adapter';
import type { Site, SiteInput } from './engine/envelope';
import { DEFAULT_PARAMS, towerPlate, type Design, type DesignKind, type DesignParams } from './engine/designs';
import { area, distToLineM, ringEdges } from './engine/geom';
import { renderFinance } from './ui/finance';
import { copy, renderPitch } from './ui/pitch';
import type { Proforma } from './finance/proforma';
import { DEFAULT_ROW, FLOOR_HEIGHT, GENERAL, HIGH_RISE, PODIUM_FLOOR_HEIGHT, SOURCES, ZONE, type BuildingType } from './rules/pho5';

// ---------- constants ----------
const DEMO_PLOT: Position[] = [[100.5304791, 13.7271455], [100.5310028, 13.7273246], [100.5309004, 13.7277207], [100.530626, 13.7278855], [100.5303126, 13.7277209], [100.5304791, 13.7271455]];
const DEMO_ROAD = '94d99c91-c8b9-4025-bdd3-73b918c0c4fa'; // Silom Road segment
const PUBLIC_ROAD = new Set(['motorway', 'trunk', 'primary', 'secondary', 'tertiary', 'residential', 'unclassified', 'living_street']);
const MINOR = new Set(['residential', 'unclassified', 'living_street']);
const EMPTY: FeatureCollection = { type: 'FeatureCollection', features: [] };
const VIEW = { pitch: 58, bearing: -25 };
const USER_ROAD_MAX = 250; // m from plot centroid; farther roads cannot govern the plot's height plane
const C = { ink: '#09090b', acc: '#ff6a3d', env: '#67e8f9', cut: '#f472b6', buildable: '#34d399', podium: '#c2410c', bad: '#ef4444', neutral: '#d9dce3' } as const;
// Context buildings: colour ramp by height (mint → teal → blue → violet → pink). Toggle to neutral in View.
const CTX_COLOR = ['interpolate', ['linear'], ['get', 'h'], 0, '#a7f3d0', 15, '#5eead4', 35, '#60a5fa', 70, '#818cf8', 110, '#c084fc', 160, '#f472b6'];
// Design floors: burnt-orange podium → orange → amber at the top, so the scheme pops against cool context.
const DESIGN_COLOR = ['case', ['get', 'bad'], C.bad, ['get', 'podium'], C.podium, ['interpolate', ['linear'], ['get', 'top'], 0, '#ff6a3d', 160, '#ffc861']];
const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const fmt = (n: number, d = 0) => n.toLocaleString('en-US', { maximumFractionDigits: d, minimumFractionDigits: d });

// ---------- state ----------
const state = {
  plot: null as Feature<Polygon> | null,
  plotId: null as string | null,
  roadId: null as string | null,
  roadWidth: 20,
  widthEdited: false,
  type: 'condo' as BuildingType,
  book: 'high' as 'high' | 'low',
  selected: 'tower' as DesignKind,
  params: { tower: { ...DEFAULT_PARAMS.tower }, slab: { ...DEFAULT_PARAMS.slab } } as Record<DesignKind, DesignParams>,
};
let site: Site | null = null;
let designs: Record<DesignKind, Design> | null = null;
let roads: Feature<LineString>[] = [];
const ctxCentroids: { id: string; p: Position }[] = [];
const timings: number[] = [];

// ---------- loader ----------
const STAGES = ['Loading map', 'Loading site data', 'Building 3D context', 'Applying the rules'];
let loaded = false;
function stage(i: number) {
  $('loaderStep').textContent = STAGES[i] ?? '';
  $('loaderBar').style.width = `${((i + 1) / (STAGES.length + 1)) * 100}%`;
  $('loader').setAttribute('aria-valuenow', String(i + 1));
}
function loaderDone() {
  if (loaded) return;
  loaded = true;
  $('loaderBar').style.width = '100%';
  setTimeout(() => $('loader').classList.add('done'), 250);
}
function loaderFail(msg: string) {
  $('loader').classList.add('err');
  $('loaderStep').textContent = msg;
  $('loaderRetry').hidden = false;
}
$('loaderRetry').onclick = () => location.reload();
stage(0);
setTimeout(() => { if (!loaded) loaderFail('This is taking too long. Check your connection.'); }, 30000);

// ---------- map ----------
maplibregl.setWorkerUrl(workerUrl); // bundlers move the module, so point MapLibre at its worker asset
const map = new maplibregl.Map({
  container: 'map',
  style: 'https://tiles.openfreemap.org/styles/liberty',
  center: [100.5312, 13.7262], zoom: 15.6, pitch: 50, bearing: -20, maxPitch: 75,
  canvasContextAttributes: { antialias: true },
  attributionControl: { compact: true },
});
map.addControl(new maplibregl.NavigationControl({ visualizePitch: true }), 'top-right');
map.addControl(new maplibregl.ScaleControl({ unit: 'metric' }), 'bottom-right');

let draw: TerraDraw;

map.on('load', async () => {
  stage(1);
  // Declutter: drop basemap buildings (we draw our own) and POI / transit / house-number labels.
  for (const l of map.getStyle().layers) {
    if (l.id.includes('building') || (l.type === 'symbol' && /poi|shield|one_way|airport|label_other|housenumber|aeroway/.test(l.id)))
      map.setLayoutProperty(l.id, 'visibility', 'none');
  }
  map.setLight({ anchor: 'viewport', color: '#ffffff', intensity: 0.4, position: [1.3, 200, 40] });
  map.setSky({ 'sky-color': '#9fd4ff', 'horizon-color': '#ffe9d6', 'fog-color': '#f4efe8', 'sky-horizon-blend': 0.6, 'horizon-fog-blend': 0.5, 'fog-ground-blend': 0.6 });
  let b: FeatureCollection, r: FeatureCollection;
  try {
    [b, r] = await Promise.all([fetchJSON('./data/buildings.geojson'), fetchJSON('./data/roads.geojson')]);
  } catch {
    loaderFail('Could not load site data.');
    return;
  }
  stage(2);
  prepContext(b);
  roads = (r.features as Feature<LineString>[]).filter((f) => f.geometry?.type === 'LineString' && PUBLIC_ROAD.has(f.properties!.class));

  map.addSource('ctx', { type: 'geojson', data: b });
  map.addSource('roads', { type: 'geojson', data: { type: 'FeatureCollection', features: roads } });
  for (const id of ['selroad', 'front', 'buildable', 'env', 'design']) map.addSource(id, { type: 'geojson', data: EMPTY });

  map.addLayer({ id: 'ctx', type: 'fill-extrusion', source: 'ctx', paint: {
    'fill-extrusion-color': CTX_COLOR as any,
    'fill-extrusion-height': ['get', 'h'], 'fill-extrusion-base': 0, 'fill-extrusion-opacity': 0.82, 'fill-extrusion-vertical-gradient': true } });
  map.addLayer({ id: 'roads-hit', type: 'line', source: 'roads', paint: { 'line-color': '#000', 'line-opacity': 0, 'line-width': 18 } });
  map.addLayer({ id: 'selroad-glow', type: 'line', source: 'selroad', layout: { 'line-cap': 'round' }, paint: { 'line-color': C.acc, 'line-width': 16, 'line-opacity': 0.28, 'line-blur': 8 } });
  map.addLayer({ id: 'selroad', type: 'line', source: 'selroad', layout: { 'line-cap': 'round' }, paint: { 'line-color': C.acc, 'line-width': 3, 'line-dasharray': [2, 1.2] } });
  map.addLayer({ id: 'buildable', type: 'fill', source: 'buildable', paint: { 'fill-color': C.buildable, 'fill-opacity': 0.4 } });
  map.addLayer({ id: 'front', type: 'line', source: 'front', layout: { 'line-cap': 'round' }, paint: { 'line-color': C.acc, 'line-width': 5 } });
  map.addLayer({ id: 'design', type: 'fill-extrusion', source: 'design', paint: {
    'fill-extrusion-color': DESIGN_COLOR as any,
    'fill-extrusion-height': riseExpr(1).h, 'fill-extrusion-base': riseExpr(1).b, 'fill-extrusion-opacity': 1, 'fill-extrusion-vertical-gradient': false } });
  map.addLayer({ id: 'env', type: 'fill-extrusion', source: 'env', paint: {
    'fill-extrusion-color': ['case', ['get', 'cut'], C.cut, C.env],
    'fill-extrusion-height': ['get', 'top'], 'fill-extrusion-base': ['get', 'base'], 'fill-extrusion-opacity': 0.18 } });

  map.on('click', 'roads-hit', onRoadClick);
  setupMapFx();
  map.on('mouseenter', 'roads-hit', () => { if (!drawing()) map.getCanvas().style.cursor = 'pointer'; });
  map.on('mouseleave', 'roads-hit', () => { map.getCanvas().style.cursor = ''; });

  stage(3);
  setupDraw();
  buildDesignCards();
  const fromHash = readHash();
  if (fromHash) loadPlot(fromHash.plot, fromHash.road, fromHash.width, fromHash.type);
  else setEmpty(true);
  map.once('idle', loaderDone);
});
map.on('error', (e) => { if (!map.loaded() && !loaded && !map.isStyleLoaded()) loaderFail('The map could not load.'); console.warn(e.error?.message); });

async function fetchJSON(url: string): Promise<FeatureCollection> {
  const r = await fetch(url);
  if (!r.ok) throw new Error(`Failed to load ${url}`);
  return r.json();
}

/** Height for context buildings: Overture height → floors × 3.2 m → size-based guess (flagged as estimate). */
function prepContext(fc: FeatureCollection) {
  for (const f of fc.features) {
    const p = f.properties!;
    const a = turf.area(f as Feature<Polygon>);
    const h = p.height ?? (p.num_floors ? p.num_floors * 3.2 : null);
    p.est = h == null;
    p.h = h ?? (a < 150 ? 7 : a < 600 ? 12 : 18);
    ctxCentroids.push({ id: p.id, p: turf.centroid(f).geometry.coordinates });
  }
}

// ---------- drawing ----------
function setupDraw() {
  draw = new TerraDraw({
    adapter: new TerraDrawMapLibreGLAdapter({ map }),
    modes: [
      new TerraDrawPolygonMode({ styles: { fillColor: C.acc, fillOpacity: 0.14, outlineColor: C.acc, outlineWidth: 2.5, closingPointColor: '#ffffff', closingPointOutlineColor: C.acc, closingPointWidth: 7, closingPointOutlineWidth: 2.5 } }),
      new TerraDrawSelectMode({
        flags: { polygon: { feature: { draggable: true, coordinates: { midpoints: true, draggable: true, deletable: true } } } },
        styles: {
          selectedPolygonColor: C.acc, selectedPolygonFillOpacity: 0.06, selectedPolygonOutlineColor: C.acc, selectedPolygonOutlineWidth: 2.5,
          selectionPointColor: '#ffffff', selectionPointOutlineColor: C.acc, selectionPointWidth: 6, selectionPointOutlineWidth: 2.5,
          midPointColor: C.acc, midPointOutlineColor: '#ffffff', midPointWidth: 3, midPointOutlineWidth: 1,
        },
      }),
    ],
  });
  draw.start();
  draw.setMode('select');
  draw.on('finish', (id) => {
    const f = draw.getSnapshotFeature(id);
    if (!f || f.geometry.type !== 'Polygon') return;
    const others = draw.getSnapshot().filter((x) => x.id !== id).map((x) => x.id!);
    if (others.length) draw.removeFeatures(others);
    state.plotId = String(id);
    draw.setMode('select');
    draw.selectFeature(id);
    setDrawingUi(false);
    readPlotFromDraw();
  });
  draw.on('change', (ids, type) => {
    if (type === 'update' && state.plotId && ids.includes(state.plotId)) readPlotFromDraw();
  });
  // Keep the plot selected so its corners stay editable.
  draw.on('deselect', () => {
    setTimeout(() => { if (state.plotId && draw.getMode() === 'select' && draw.getSnapshotFeature(state.plotId)) draw.selectFeature(state.plotId); }, 0);
  });

  $('btnDraw').onclick = () => (drawing() ? cancelDrawing() : startDrawing());
  $('btnDemo').onclick = () => { cancelDrawing(false); loadPlot(DEMO_PLOT, DEMO_ROAD); };
  $('wDraw').onclick = startDrawing;
  $('wDemo').onclick = () => loadPlot(DEMO_PLOT, DEMO_ROAD);
  window.addEventListener('keydown', (e) => { if (e.key === 'Escape' && drawing()) cancelDrawing(); });
}

const drawing = () => draw?.getMode() === 'polygon';

function startDrawing() {
  $('welcome').classList.add('hide');
  draw.clear(); state.plotId = null;
  draw.setMode('polygon');
  setDrawingUi(true);
}

function cancelDrawing(restore = true) {
  if (!drawing()) return;
  draw.setMode('select');
  setDrawingUi(false);
  if (restore && state.plot) loadPlot(state.plot.geometry.coordinates[0], state.roadId, state.widthEdited ? state.roadWidth : undefined, undefined, false);
  else if (restore) setEmpty(true);
}

/** Empty state: nothing selected yet. Welcome card on the map, results panel shows an invitation. */
function setEmpty(on: boolean) {
  document.body.classList.toggle('empty', on);
  $('welcome').classList.toggle('hide', !on);
  if (on) setStatus('');
}

let chipTimer = 0;
function chip(text: string, mode: 'drawing' | 'tip', ms = 0) {
  const el = $('chip');
  clearTimeout(chipTimer);
  $('chipText').textContent = text;
  el.classList.remove('hide');
  el.classList.toggle('drawing', mode === 'drawing');
  if (ms) chipTimer = window.setTimeout(() => el.classList.add('hide'), ms);
}

function setDrawingUi(on: boolean) {
  const btn = $('btnDraw');
  btn.textContent = on ? 'Cancel drawing' : 'Draw a plot';
  btn.classList.toggle('active', on);
  if (on) chip('Click to place each corner · click the first corner to finish · Esc cancels', 'drawing');
  else $('chip').classList.add('hide');
  setStatus(on ? 'Drawing a new plot' : '');
}
$('chipClose').onclick = () => $('chip').classList.add('hide');

function loadPlot(coords: Position[], roadId: string | null, width?: number, type?: BuildingType, fly = true) {
  draw.setMode('select');
  draw.clear();
  const id = crypto.randomUUID();
  draw.addFeatures([{ id, type: 'Feature', geometry: { type: 'Polygon', coordinates: [coords] }, properties: { mode: 'polygon' } }]);
  state.plotId = id;
  state.roadId = roadId;
  if (width) { state.roadWidth = width; state.widthEdited = true; } else state.widthEdited = false;
  if (type) { state.type = type; (document.querySelector(`input[name=type][value=${type}]`) as HTMLInputElement).checked = true; }
  draw.selectFeature(id);
  setEmpty(false);
  riseNext = true;
  readPlotFromDraw();
  if (fly) { recenter(); chip('Drag the orange corners to reshape · click a road to switch', 'tip', 6000); }
}

function recenter() {
  if (!state.plot) return;
  const bb = turf.bbox(state.plot);
  const narrow = map.getContainer().clientWidth < 700;
  // Extra top padding: pitched view puts tall designs above the plot.
  const padding = narrow ? { top: 230, bottom: 30, left: 50, right: 50 } : { top: 300, bottom: 110, left: 180, right: 180 };
  map.fitBounds([[bb[0], bb[1]], [bb[2], bb[3]]], { padding, ...VIEW, maxZoom: narrow ? 16.4 : 17.4, duration: 600 });
}
$('btnView').onclick = recenter;

function readPlotFromDraw() {
  if (!state.plotId) return;
  const f = draw.getSnapshotFeature(state.plotId);
  if (!f || f.geometry.type !== 'Polygon') return;
  state.plot = turf.polygon(f.geometry.coordinates as Position[][]);
  schedule();
}

// ---------- road ----------
function onRoadClick(e: MapLayerMouseEvent) {
  if (drawing() || !e.features?.length || !state.plot) return;
  const r = roads.find((x) => x.properties!.id === e.features![0].properties!.id);
  if (!r) return;
  const d = distToLineM(turf.centroid(state.plot).geometry.coordinates, r);
  if (d > USER_ROAD_MAX) { setStatus(`That road is ${fmt(d)} m from the plot. Pick one within ${USER_ROAD_MAX} m.`, true); return; }
  state.roadId = r.properties!.id;
  state.widthEdited = false;
  schedule();
}

function pickRoad(plot: Feature<Polygon>): Feature<LineString> | null {
  const c = turf.centroid(plot).geometry.coordinates;
  const cur = roads.find((r) => r.properties!.id === state.roadId);
  if (cur && distToLineM(c, cur) <= USER_ROAD_MAX) return cur;
  let best: Feature<LineString> | null = null, bd = Infinity;
  for (const r of roads) {
    // Prefer main roads: penalise minor ones by 25 m.
    const score = distToLineM(c, r) + (MINOR.has(r.properties!.class) ? 25 : 0);
    if (score < bd) { bd = score; best = r; }
  }
  if (best && bd > 400) return null;
  if (best) { state.roadId = best.properties!.id; state.widthEdited = false; }
  return best;
}

// ---------- compute ----------
let timer = 0;
function schedule() { clearTimeout(timer); timer = window.setTimeout(compute, 40); }

function compute() {
  const plot = state.plot;
  if (!plot) return;
  const t0 = performance.now();
  const problem = validatePlot(plot);
  if (problem) { setStatus(problem, true); showError(problem); loaderDone(); return; }
  const road = pickRoad(plot);
  if (!road) { const m = 'No public road within 400 m. This tool covers the Silom–Sathorn demo area.'; setStatus(m, true); showError(m); loaderDone(); return; }
  if (!state.widthEdited) state.roadWidth = DEFAULT_ROW[road.properties!.class] ?? 10;
  const rw = $('roadWidth') as HTMLInputElement;
  if (document.activeElement !== rw) rw.value = String(state.roadWidth);
  try {
    const input = { plot, road, roadWidth: state.roadWidth, type: state.type };
    pending = { id: ++jobSeq, input, params: state.params, road, t0 };
    pump();
  } catch (err) {
    console.error(err);
  }
}

// One job in flight; newer requests replace any queued one, so results never lag behind a drag.
const engine = new Worker(new URL('./engine/worker.ts', import.meta.url), { type: 'module' });
let jobSeq = 0, busy = false;
type Job = { id: number; input: SiteInput; params: Record<DesignKind, DesignParams>; road: Feature<LineString>; t0: number };
let pending: Job | null = null;
let inflight: Job | null = null;
function pump() {
  if (busy || !pending) return;
  const job = pending; inflight = job; pending = null; busy = true;
  engine.postMessage({ id: job.id, input: job.input, params: job.params });
}
engine.onmessage = (e: MessageEvent<{ id: number; site?: Site; designs?: Record<DesignKind, Design>; ms?: number; error?: string }>) => {
  busy = false;
  const job = inflight; inflight = null;
  if (job) {
    if (e.data.error || !e.data.site) {
      console.warn(e.data.error);
      const m = 'Could not compute this plot shape. Try moving a corner.';
      setStatus(m, true); showError(m); loaderDone();
    } else {
      site = e.data.site; designs = e.data.designs!;
      render(job.road);
      writeHash();
      const ms = performance.now() - job.t0;
      timings.push(ms);
      setStatus(`Updated in ${fmt(ms)} ms`);
    }
  }
  pump();
};
engine.onerror = (e) => { busy = false; console.warn('engine worker', e.message); setStatus('Engine failed to start. Reload the page.', true); };

function validatePlot(plot: Feature<Polygon>): string | null {
  if (plot.geometry.coordinates[0].length < 4) return 'A plot needs at least 3 corners';
  if (turf.kinks(plot).features.length) return 'The plot outline crosses itself. Drag a corner to fix it.';
  const a = turf.area(plot);
  if (a < 100) return `The plot is too small (${fmt(a)} m²)`;
  if (a > 200000) return 'The plot is larger than 20 ha. Draw a single development plot.';
  return null;
}

function showError(msg: string) {
  $('summary').className = 'summary bad';
  $('summary').innerHTML = `<div class="eyebrow">Can't evaluate this plot</div><div class="verdict"><b>${msg}</b></div>`;
}

// ---------- render ----------
const src = (id: string) => map.getSource(id) as GeoJSONSource;

function render(road: Feature<LineString>) {
  if (!site || !designs) return;
  const s = site;
  const env = state.book === 'high' ? s.high : s.low;
  src('selroad').setData(road);
  const edges = ringEdges(s.input.plot);
  src('front').setData(turf.featureCollection(edges.filter((_, i) => s.frontEdges[i]).map(([a, b]) => turf.lineString([a, b]))));
  src('buildable').setData(env.buildable ?? EMPTY);
  const full = area(env.buildable);
  src('env').setData({ type: 'FeatureCollection', features: env.slabs.flatMap((sl) => sl.region ? [{ ...sl.region, properties: { base: sl.base, top: sl.top, cut: area(sl.region) < full - 1 } }] : []) });
  const d = designs[state.selected];
  const planeBad = !d.checks.find((c) => c.id === 'plane')!.ok;
  src('design').setData({ type: 'FeatureCollection', features: d.floors.flatMap((f) => f.shape ? [{ ...f.shape, properties: { base: f.base, top: f.top, podium: f.podium, bad: planeBad } }] : []) });
  const ids = ctxCentroids.filter((c) => turf.booleanPointInPolygon(c.p, s.input.plot)).map((c) => c.id);
  map.setFilter('ctx', ['!', ['in', ['get', 'id'], ['literal', ids]]]);
  ['step1', 'step2', 'step3'].forEach((id) => $(id).classList.add('done'));

  lastRoad = road;
  renderPanels();
  renderSummary(env);
  renderPlotInfo(road);
  renderRules();
  renderLimits(env);
  updateDesignCards();
  if (riseNext) { riseNext = false; animateRise(); }
}

function renderSummary(env: Site['high']) {
  const s = site!, d = designs![state.selected];
  const best = Object.values(designs!).filter((x) => x.pass).sort((a, b) => b.gfa - a.gfa)[0];
  const el = $('summary');
  el.className = `summary${d.pass ? '' : ' bad'}`;
  const fails = d.checks.filter((c) => !c.ok).length;
  el.innerHTML = `
    <div class="eyebrow">On this ${fmt(s.plotArea)} m² plot you can build up to</div>
    <div class="headline">${fmt(env.maxGFA)} m² <small>floor area · FAR ${ZONE.far.value} : 1</small></div>
    <div class="sub">
      <div><b>${fmt(Math.min(env.maxHeight, 999), 0)} m</b><span>max height in allowed space</span></div>
      <div><b>${fmt(area(env.buildable))} m²</b><span>buildable ground</span></div>
      <div><b>${best ? fmt(best.gfa / s.plotArea, 2) : '–'}</b><span>best passing design FAR</span></div>
    </div>
    <div class="verdict">${d.name}: <b>${d.pass ? `passes all ${d.checks.length} checks` : `fails ${fails} of ${d.checks.length} checks`}</b>${s.highRiseAllowed.ok ? '' : ' · high-rise not allowed here'}${fin ? ` · profit <b class="${fin.profit >= 0 ? '' : 'neg'}" style="color:inherit">${fmtTHB(fin.profit)}</b> (${(fin.marginOnGdv * 100).toFixed(1)}% margin)` : ''}</div>`;
}

function kv(el: HTMLElement, rows: [string, string, boolean?][]) {
  el.innerHTML = rows.map(([k, v, big]) => `<dt>${k}</dt><dd class="${big ? 'big' : ''}">${v}</dd>`).join('');
}

function renderPlotInfo(road: Feature<LineString>) {
  const s = site!;
  kv($('plotInfo'), [
    ['Plot area', `${fmt(s.plotArea)} m² · ${fmt(s.plotArea / 1600, 2)} rai`, true],
    ['Corners', String(s.input.plot.geometry.coordinates[0].length - 1)],
    ['Road frontage', `${fmt(s.frontage, 1)} m`],
    ['Zone', `${ZONE.code} (assumed)`],
  ]);
  const p = road.properties!;
  kv($('roadInfo'), [['Road', p.name ?? '(unnamed)'], ['Class', p.class]]);
  $('roadWidthNote').textContent = state.widthEdited
    ? 'Using your width.'
    : `Default for a ${p.class} road. Replace with the surveyed right-of-way.`;
}

function frontText(w: number): string {
  if (w < 6) return '3 m from road centre';
  if (w < 10) return '6 m from road centre';
  if (w <= 20) return `${fmt(w / 10, 1)} m from road edge`;
  return '2 m from road edge';
}

function renderRules() {
  const s = site!, t = state.type;
  const rows: [string, string, string][] = [
    ['Floor area ratio (FAR)', `≤ ${ZONE.far.value} : 1`, `${SOURCES.plan}, ${ZONE.far.art}`],
    ['Open space ratio (OSR)', `≥ ${ZONE.osr.value * 100}% of floor area`, `Plan ${ZONE.osr.art}`],
    ['Permeable planting', `≥ ${ZONE.permeableShareOfOpen.value * 100}% of open space`, `Plan ${ZONE.permeableShareOfOpen.art}`],
    ['Height vs road', `H ≤ ${GENERAL.heightPlaneRatio.value} × distance to far side of road`, `${SOURCES.reg55}, ${GENERAL.heightPlaneRatio.art}`],
    ['High-rise from', `≥ ${HIGH_RISE.heightThreshold.value} m or ≥ ${fmt(HIGH_RISE.areaThreshold.value)} m²`, `${SOURCES.reg33}, ${HIGH_RISE.heightThreshold.art}`],
    ['High-rise setback', `≥ ${HIGH_RISE.setback.value} m from all boundaries and the road`, `Reg. 33 ${HIGH_RISE.setback.art}`],
    ['High-rise open space', `≥ ${HIGH_RISE.openSpace[t] * 100}% of plot (${t})`, `Reg. 33 ${HIGH_RISE.openSpace.art}`],
    ['High-rise road access', '≥ 12 m frontage on a road ≥ 10 m wide (≥ 18 m if > 30,000 m²)', `Reg. 33 ${HIGH_RISE.roadMin.art}`],
    ['Fire access', `≥ ${HIGH_RISE.fireRoad.value} m clear ring around the building`, `Reg. 33 ${HIGH_RISE.fireRoad.art}`],
    ['Low-rise front line', frontText(s.input.roadWidth), `Reg. 55 ${GENERAL.frontLine.art}`],
    ['Low-rise sides (walls with openings)', `≥ ${GENERAL.sideOpenings.upTo23} m`, `Reg. 55 ${GENERAL.sideOpenings.art}`],
    ['Floor heights used', `${FLOOR_HEIGHT[t]} m (${t}), podium ${PODIUM_FLOOR_HEIGHT} m`, 'Assumption'],
  ];
  $('rules').innerHTML = rows.map(([k, v, srcTxt]) => `<tr><td><b>${k}</b><span class="v">${v}</span><small>${srcTxt}</small></td></tr>`).join('');
}

function renderLimits(env: Site['high']) {
  const s = site!;
  const binding = env.geometricGFA < env.maxGFA ? 'Setbacks + height plane' : 'FAR cap';
  $('limits').innerHTML = !s.highRiseAllowed.ok
    ? `<div class="warn">High-rise not allowed: ${s.highRiseAllowed.reason}. Designs use the low-rise rules.</div>` : '';
  const dl = document.createElement('dl'); dl.className = 'kv'; dl.style.marginTop = '0';
  kv(dl, [
    ['Max floor area (FAR)', `${fmt(env.maxGFA)} m²`, true],
    ['Buildable footprint', `${fmt(area(env.buildable))} m²`],
    ['Max height in allowed space', `${fmt(env.maxHeight, 1)} m`],
    ['Floor area if space were full', `${fmt(env.geometricGFA)} m²`],
    ['What limits it', binding],
    ['Rules shown', env.rulebook === 'high' ? 'High-rise (Reg. 33)' : 'Low-rise (Reg. 55)'],
    ['Setback per edge', env.setbacks.map((x) => fmt(x, 1)).join(' / ') + ' m'],
  ]);
  $('limits').appendChild(dl);
}

// ---------- design cards ----------
function ctl(k: string, label: string, min: number, max: number, step: number, v: number) {
  return `<div class="ctl"><label for="ctl-${k}-${min}">${label}</label><output data-k="${k}-out">${v}</output>
    <input id="ctl-${k}-${min}" data-k="${k}" type="range" min="${min}" max="${max}" step="${step}" value="${v}" /></div>`;
}

function buildDesignCards() {
  const host = $('designs');
  host.innerHTML = '';
  for (const kind of ['tower', 'slab'] as DesignKind[]) {
    const p = state.params[kind];
    const card = document.createElement('div');
    card.className = 'card'; card.id = `card-${kind}`; card.tabIndex = 0;
    card.setAttribute('role', 'button');
    card.innerHTML = `
      <header><div><h3>${kind === 'tower' ? 'A · Tower on podium' : 'B · Slab block'}</h3><span class="view" data-k="view"></span></div><span class="badge" data-k="badge"></span></header>
      <div class="nums" data-k="nums"></div>
      <details class="more" data-k="adjust"><summary>Adjust design</summary>
      ${kind === 'tower'
        ? ctl('podium', 'Podium floors', 0, 10, 1, p.podiumFloors) + ctl('plate', 'Tower floor plate (m²)', 300, 2500, 50, 900)
        : ctl('plate', 'Block depth (m)', 10, 40, 1, p.plate)}
      ${ctl('floors', 'Floors', 1, 120, 1, 1)}
      <label class="check"><input type="checkbox" data-k="auto" checked /> Auto: as many floors as rules allow</label>
      <label class="check"><input type="checkbox" data-k="terrace" ${p.terrace ? 'checked' : ''}/> Step back upper floors (height-vs-road)</label>
      </details>
      <details class="more" data-k="more"><summary data-k="moreSum">Checklist</summary><ul class="checks" data-k="checks"></ul></details>`;
    host.appendChild(card);
    const q = (k: string) => card.querySelector(`[data-k=${k}]`) as HTMLInputElement | null;
    const sel = () => { if (state.selected !== kind) { state.selected = kind; riseNext = true; schedule(); } };
    card.addEventListener('click', sel);
    card.addEventListener('keydown', (e) => { if (e.key === 'Enter' && e.target === card) sel(); });
    q('podium')?.addEventListener('input', (e) => { p.podiumFloors = +(e.target as HTMLInputElement).value; schedule(); });
    q('plate')!.addEventListener('input', (e) => { p.plate = +(e.target as HTMLInputElement).value; schedule(); });
    q('floors')!.addEventListener('input', (e) => { p.floorsOverride = +(e.target as HTMLInputElement).value; q('auto')!.checked = false; schedule(); });
    q('auto')!.addEventListener('change', (e) => { if ((e.target as HTMLInputElement).checked) p.floorsOverride = null; schedule(); });
    q('terrace')!.addEventListener('change', (e) => { p.terrace = (e.target as HTMLInputElement).checked; schedule(); });
  }
}

function updateDesignCards() {
  if (!designs || !site) return;
  for (const kind of ['tower', 'slab'] as DesignKind[]) {
    const d = designs[kind], card = $(`card-${kind}`), p = state.params[kind];
    const q = (k: string) => card.querySelector(`[data-k="${k}"]`) as HTMLElement;
    const sel = state.selected === kind;
    card.classList.toggle('sel', sel);
    card.setAttribute('aria-pressed', String(sel));
    q('view').textContent = sel ? 'Shown on map' : 'Click to show on map';
    const b = q('badge'); b.textContent = d.pass ? 'PASS' : 'FAIL'; b.className = `badge ${d.pass ? 'ok' : 'bad'}`;
    q('nums').innerHTML = [
      [`${fmt(d.gfa)} m²`, 'floor area'], [`${fmt(d.gfa / site.plotArea, 2)}`, 'FAR'], [`${d.floors.length}`, 'floors'],
      [`${fmt(d.height, 1)} m`, 'height'], [`${fmt((d.footprint / site.plotArea) * 100)}%`, 'site coverage'],
      [d.units != null ? `~${fmt(d.units)}` : `${fmt(d.gfa * 0.8)} m²`, d.units != null ? 'units (est.)' : 'net office (est.)'],
    ].map(([v, l]) => `<div><b>${v}</b><span>${l}</span></div>`).join('');
    const floors = q('floors') as HTMLInputElement;
    if (p.floorsOverride === null && document.activeElement !== floors) floors.value = String(d.floors.length);
    q('floors-out').textContent = p.floorsOverride === null ? `${d.floors.length} · auto` : String(p.floorsOverride);
    if (kind === 'tower') {
      q('podium-out').textContent = String(p.podiumFloors);
      const plate = towerPlate(site, p);
      q('plate-out').textContent = p.plate > 0 ? String(plate) : `${plate} · auto`;
      if (p.plate <= 0) (q('plate') as HTMLInputElement).value = String(plate);
    } else q('plate-out').textContent = String(p.plate);
    const fails = d.checks.filter((c) => !c.ok).length;
    q('moreSum').textContent = fails ? `Checklist · ${fails} failing` : `Checklist · all ${d.checks.length} pass`;
    if (fails) (q('more') as HTMLDetailsElement).open = true;
    q('checks').innerHTML = d.checks.map((c) => `<li class="${c.ok ? '' : 'failrow'}" data-check="${c.id}" data-ok="${c.ok}"><span class="${c.ok ? 'ok' : 'bad'}" aria-label="${c.ok ? 'pass' : 'fail'}">${c.ok ? '✓' : '✕'}</span>
      <span>${c.label}: <b>${c.actual}</b><span class="r">${c.limit} · ${c.source}</span></span></li>`).join('')
      + `<li><span>i</span><span class="r">Rules: ${d.rulebook === 'high' ? 'high-rise (Reg. 33)' : 'low-rise (Reg. 55)'}. Plant ≥ ${fmt(d.openSpace * ZONE.permeableShareOfOpen.value)} m² permeable ground (Plan ข้อ 22). Units est. at 35 m², 75% net.</span></li>`;
  }
}

// ---------- inputs ----------
$('roadWidth').addEventListener('input', (e) => {
  const v = +(e.target as HTMLInputElement).value;
  if (v >= 3 && v <= 80) { state.roadWidth = v; state.widthEdited = true; schedule(); }
});
document.querySelectorAll<HTMLInputElement>('input[name=type]').forEach((r) => r.addEventListener('change', () => { state.type = r.value as BuildingType; riseNext = true; schedule(); }));
document.querySelectorAll<HTMLInputElement>('input[name=book]').forEach((r) => r.addEventListener('change', () => { state.book = r.value as 'high' | 'low'; schedule(); }));
$('showEnv').addEventListener('change', (e) => map.setLayoutProperty('env', 'visibility', (e.target as HTMLInputElement).checked ? 'visible' : 'none'));
$('colorCtx').addEventListener('change', (e) => map.setPaintProperty('ctx', 'fill-extrusion-color', (e.target as HTMLInputElement).checked ? CTX_COLOR as any : C.neutral));
$('showCtx').addEventListener('change', (e) => map.setLayoutProperty('ctx', 'visibility', (e.target as HTMLInputElement).checked ? 'visible' : 'none'));

// ---------- url state ----------
function writeHash() {
  if (!state.plot) return;
  const s = { p: state.plot.geometry.coordinates[0].map(([x, y]) => [+x.toFixed(7), +y.toFixed(7)]), r: state.roadId, w: state.widthEdited ? state.roadWidth : undefined, t: state.type };
  history.replaceState(null, '', '#' + btoa(JSON.stringify(s)));
}

function readHash(): { plot: Position[]; road: string | null; width?: number; type: BuildingType } | null {
  try {
    if (!location.hash) return null;
    const s = JSON.parse(atob(location.hash.slice(1)));
    const ok = Array.isArray(s.p) && s.p.length >= 4 && s.p.every((c: unknown) => Array.isArray(c) && c.length === 2 && c.every((n) => typeof n === 'number' && isFinite(n)));
    if (!ok) return null;
    return { plot: s.p, road: typeof s.r === 'string' ? s.r : null, width: typeof s.w === 'number' && s.w >= 3 && s.w <= 80 ? s.w : undefined, type: s.t === 'office' ? 'office' : 'condo' };
  } catch { return null; }
}

function setStatus(msg: string, err = false) {
  const el = $('status'); el.textContent = msg; el.className = `status${err ? ' err' : ''}`;
}

// Read-only hooks for the Playwright verification suite (verify.mjs).
(window as any).__gm = { map, state, timings, get site() { return site; }, get designs() { return designs; }, get draw() { return draw; }, get fin() { return fin; }, get orbiting() { return orbiting; } };

// ---------- panels: tabs, financials, pitch ----------
let fin: Proforma | null = null;
let lastRoad: Feature<LineString> | null = null;
let tab: 'overview' | 'finance' | 'pitch' = 'overview';
const fmtTHB = (n: number) => { const a = Math.abs(n), sg = n < 0 ? '−' : ''; return a >= 1e9 ? `${sg}฿${(a / 1e9).toFixed(2)}bn` : `${sg}฿${(a / 1e6).toFixed(1)}m`; };

function renderPanels() {
  if (!site || !designs) return;
  fin = renderFinance($('finance'), designs, state.selected, state.type, site.plotArea, () => { renderPanels(); renderSummary(state.book === 'high' ? site!.high : site!.low); });
  if (tab === 'pitch') renderPitch($('pitch'), { site, design: designs[state.selected], fin, type: state.type, roadName: lastRoad?.properties?.name ?? 'the road', link: location.href }, toast);
}
document.querySelectorAll<HTMLButtonElement>('.tab').forEach((b) => b.addEventListener('click', () => {
  tab = b.dataset.tab as typeof tab;
  document.querySelectorAll<HTMLButtonElement>('.tab').forEach((x) => { x.classList.toggle('on', x === b); x.setAttribute('aria-selected', String(x === b)); });
  document.querySelectorAll<HTMLElement>('.pane').forEach((p) => { p.hidden = p.dataset.pane !== tab; });
  renderPanels();
}));

const toastEl = document.createElement('div'); toastEl.className = 'toast'; document.body.appendChild(toastEl);
let toastT = 0;
function toast(m: string) { toastEl.textContent = m; toastEl.classList.add('on'); clearTimeout(toastT); toastT = window.setTimeout(() => toastEl.classList.remove('on'), 1800); }
$('btnShare').addEventListener('click', () => copy(location.href, toast, 'Link to this plot copied'));

// ---------- map fx: rise animation, orbit, 2D/3D, hover, road pulse ----------
let riseNext = false, orbiting = false, riseRaf = 0;
function riseExpr(g: number) {
  return { h: ['*', ['-', ['get', 'top'], 0.4], g] as any, b: ['*', ['get', 'base'], g] as any };
}
function animateRise() {
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  cancelAnimationFrame(riseRaf);
  const t0 = performance.now(), D = 900;
  const tick = () => {
    const t = Math.min(1, (performance.now() - t0) / D), g = 1 - Math.pow(1 - t, 3);
    const e = riseExpr(Math.max(0.02, g));
    map.setPaintProperty('design', 'fill-extrusion-height', e.h);
    map.setPaintProperty('design', 'fill-extrusion-base', e.b);
    if (t < 1) riseRaf = requestAnimationFrame(tick);
  };
  tick();
}
function setOrbit(on: boolean) {
  orbiting = on;
  $('btnOrbit').setAttribute('aria-pressed', String(on));
  if (!on) return;
  let last = performance.now();
  const spin = (now: number) => {
    if (!orbiting) return;
    map.setBearing(map.getBearing() + (now - last) * 0.012); // ≈ 1 turn / 30 s
    last = now;
    requestAnimationFrame(spin);
  };
  requestAnimationFrame(spin);
}
function setupMapFx() {
  $('btnOrbit').onclick = () => setOrbit(!orbiting);
  for (const ev of ['mousedown', 'touchstart', 'wheel'] as const) map.getCanvas().addEventListener(ev, () => orbiting && setOrbit(false), { passive: true });
  $('btnTop').onclick = () => { const flat = map.getPitch() < 5; map.easeTo({ pitch: flat ? VIEW.pitch : 0, duration: 700 }); $('btnTop').textContent = flat ? '2D' : '3D'; };
  // Hover tooltips for context buildings and design floors.
  const tip = $('tip');
  let raf = 0;
  map.on('mousemove', (e) => {
    cancelAnimationFrame(raf);
    raf = requestAnimationFrame(() => {
      if (drawing()) { tip.hidden = true; return; }
      const hit = map.queryRenderedFeatures(e.point, { layers: ['design', 'ctx'] })[0];
      if (!hit) { tip.hidden = true; return; }
      const p = hit.properties as any;
      if (hit.layer.id === 'design') {
        const d = designs?.[state.selected], i = d ? d.floors.findIndex((f) => Math.abs(f.top - p.top) < 0.01) : -1, fl = d?.floors[i];
        tip.innerHTML = fl ? `<b>Floor ${i + 1}</b> · ${fmt(fl.area)} m² · top ${fmt(fl.top, 1)} m${fl.podium ? ' · podium' : ''}` : '';
      } else {
        tip.innerHTML = `${p.name ? `<b>${String(p.name).replace(/[<>&]/g, '')}</b> · ` : ''}<b>${fmt(p.h)} m</b>${p.num_floors ? ` · ${p.num_floors} floors` : ''}${p.est ? ' · est.' : ''}`;
      }
      tip.style.left = `${e.point.x}px`; tip.style.top = `${e.point.y}px`; tip.hidden = !tip.innerHTML;
    });
  });
  map.getCanvas().addEventListener('mouseleave', () => { tip.hidden = true; });
}
