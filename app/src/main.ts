import 'maplibre-gl/dist/maplibre-gl.css';
import './style.css';
import * as maplibregl from 'maplibre-gl';
import workerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?url';
import type { GeoJSONSource, MapLayerMouseEvent } from 'maplibre-gl';
import * as turf from '@turf/turf';
import type { Feature, FeatureCollection, LineString, Polygon, Position } from 'geojson';
import { TerraDraw, TerraDrawPolygonMode, TerraDrawSelectMode } from 'terra-draw';
import { TerraDrawMapLibreGLAdapter } from 'terra-draw-maplibre-gl-adapter';
import { analyseSite, type Site } from './engine/envelope';
import { DEFAULT_PARAMS, generateDesign, towerPlate, type Design, type DesignKind, type DesignParams } from './engine/designs';
import { area, ringEdges } from './engine/geom';
import { DEFAULT_ROW, FLOOR_HEIGHT, GENERAL, HIGH_RISE, PODIUM_FLOOR_HEIGHT, SOURCES, ZONE, type BuildingType } from './rules/pho5';

// ---------- constants ----------
const DEMO_PLOT: Position[] = [[100.5304791, 13.7271455], [100.5310028, 13.7273246], [100.5309004, 13.7277207], [100.530626, 13.7278855], [100.5303126, 13.7277209], [100.5304791, 13.7271455]];
const DEMO_ROAD = '94d99c91-c8b9-4025-bdd3-73b918c0c4fa'; // Silom Road segment
const PUBLIC_ROAD = new Set(['motorway', 'trunk', 'primary', 'secondary', 'tertiary', 'residential', 'unclassified', 'living_street']);
const MINOR = new Set(['residential', 'unclassified', 'living_street']);
const EMPTY: FeatureCollection = { type: 'FeatureCollection', features: [] };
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

// ---------- map ----------
maplibregl.setWorkerUrl(workerUrl); // bundlers move the module, so point MapLibre at its worker asset
const map = new maplibregl.Map({
  container: 'map',
  style: 'https://tiles.openfreemap.org/styles/liberty',
  center: [100.5307, 13.7275], zoom: 17, pitch: 58, bearing: -25, maxPitch: 75,
  canvasContextAttributes: { antialias: true },
});
map.addControl(new maplibregl.NavigationControl({ visualizePitch: true }), 'top-right');
map.addControl(new maplibregl.ScaleControl({ unit: 'metric' }), 'bottom-left');

let draw: TerraDraw;

map.on('load', async () => {
  for (const l of map.getStyle().layers) if (l.id.includes('building')) map.setLayoutProperty(l.id, 'visibility', 'none');
  setStatus('Loading site data…');
  let b: FeatureCollection, r: FeatureCollection;
  try {
    [b, r] = await Promise.all([fetchJSON('./data/buildings.geojson'), fetchJSON('./data/roads.geojson')]);
  } catch {
    setStatus('Could not load site data. Reload the page.', true);
    return;
  }
  prepContext(b);
  roads = (r.features as Feature<LineString>[]).filter((f) => f.geometry?.type === 'LineString' && PUBLIC_ROAD.has(f.properties!.class));

  map.addSource('ctx', { type: 'geojson', data: b });
  map.addSource('roads', { type: 'geojson', data: { type: 'FeatureCollection', features: roads } });
  for (const id of ['selroad', 'front', 'buildable', 'env', 'design']) map.addSource(id, { type: 'geojson', data: EMPTY });

  map.addLayer({ id: 'ctx', type: 'fill-extrusion', source: 'ctx', paint: {
    'fill-extrusion-color': ['case', ['get', 'est'], '#cbd5e1', '#e2e8f0'],
    'fill-extrusion-height': ['get', 'h'], 'fill-extrusion-base': 0, 'fill-extrusion-opacity': 0.85 } });
  map.addLayer({ id: 'roads-hit', type: 'line', source: 'roads', paint: { 'line-color': '#000', 'line-opacity': 0, 'line-width': 16 } });
  map.addLayer({ id: 'selroad', type: 'line', source: 'selroad', paint: { 'line-color': '#facc15', 'line-width': 5, 'line-opacity': 0.9 } });
  map.addLayer({ id: 'buildable', type: 'fill', source: 'buildable', paint: { 'fill-color': '#16a34a', 'fill-opacity': 0.45 } });
  map.addLayer({ id: 'front', type: 'line', source: 'front', paint: { 'line-color': '#f97316', 'line-width': 5 } });
  map.addLayer({ id: 'design', type: 'fill-extrusion', source: 'design', paint: {
    'fill-extrusion-color': ['case', ['get', 'bad'], '#ef4444', ['get', 'podium'], '#57534e', '#f59e0b'],
    'fill-extrusion-height': ['-', ['get', 'top'], 0.35], 'fill-extrusion-base': ['get', 'base'], 'fill-extrusion-opacity': 1 } });
  map.addLayer({ id: 'env', type: 'fill-extrusion', source: 'env', paint: {
    'fill-extrusion-color': ['case', ['get', 'cut'], '#a855f7', '#60a5fa'],
    'fill-extrusion-height': ['get', 'top'], 'fill-extrusion-base': ['get', 'base'], 'fill-extrusion-opacity': 0.22 } });

  map.on('click', 'roads-hit', onRoadClick);
  map.on('mouseenter', 'roads-hit', () => { if (!drawing()) map.getCanvas().style.cursor = 'pointer'; });
  map.on('mouseleave', 'roads-hit', () => { map.getCanvas().style.cursor = ''; });

  setupDraw();
  buildDesignCards();
  const fromHash = readHash();
  if (fromHash) loadPlot(fromHash.plot, fromHash.road, fromHash.width, fromHash.type);
  else loadPlot(DEMO_PLOT, DEMO_ROAD);
});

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
      new TerraDrawPolygonMode(),
      new TerraDrawSelectMode({ flags: { polygon: { feature: { draggable: true, coordinates: { midpoints: true, draggable: true, deletable: true } } } } }),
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
    readPlotFromDraw();
    $('btnDraw').textContent = 'Draw plot';
  });
  draw.on('change', (ids, type) => {
    if (type === 'update' && state.plotId && ids.includes(state.plotId)) readPlotFromDraw();
  });
  // Keep the plot selected so its corners stay editable.
  draw.on('deselect', () => {
    setTimeout(() => { if (state.plotId && draw.getMode() === 'select' && draw.getSnapshotFeature(state.plotId)) draw.selectFeature(state.plotId); }, 0);
  });

  $('btnDraw').onclick = () => {
    if (drawing()) { draw.setMode('select'); $('btnDraw').textContent = 'Draw plot'; if (state.plot) loadPlot(state.plot.geometry.coordinates[0], state.roadId); return; }
    draw.clear(); state.plotId = null;
    draw.setMode('polygon');
    $('btnDraw').textContent = 'Cancel';
    setStatus('Drawing: click corners, double-click to finish');
  };
  $('btnDemo').onclick = () => loadPlot(DEMO_PLOT, DEMO_ROAD);
}

const drawing = () => draw?.getMode() === 'polygon';

function loadPlot(coords: Position[], roadId: string | null, width?: number, type?: BuildingType) {
  draw.setMode('select');
  draw.clear();
  const id = crypto.randomUUID();
  draw.addFeatures([{ id, type: 'Feature', geometry: { type: 'Polygon', coordinates: [coords] }, properties: { mode: 'polygon' } }]);
  state.plotId = id;
  state.roadId = roadId;
  if (width) { state.roadWidth = width; state.widthEdited = true; } else state.widthEdited = false;
  if (type) { state.type = type; (document.querySelector(`input[name=type][value=${type}]`) as HTMLInputElement).checked = true; }
  draw.selectFeature(id);
  readPlotFromDraw();
  const bb = turf.bbox(turf.polygon([coords]));
  map.fitBounds([[bb[0], bb[1]], [bb[2], bb[3]]], { padding: 220, pitch: 58, bearing: -25, maxZoom: 17.4, duration: 600 });
}

function readPlotFromDraw() {
  if (!state.plotId) return;
  const f = draw.getSnapshotFeature(state.plotId);
  if (!f || f.geometry.type !== 'Polygon') return;
  state.plot = turf.polygon(f.geometry.coordinates as Position[][]);
  schedule();
}

// ---------- road ----------
function onRoadClick(e: MapLayerMouseEvent) {
  if (drawing() || !e.features?.length) return;
  state.roadId = e.features[0].properties!.id;
  state.widthEdited = false;
  schedule();
}

function pickRoad(plot: Feature<Polygon>): Feature<LineString> | null {
  const c = turf.centroid(plot).geometry.coordinates;
  const cur = roads.find((r) => r.properties!.id === state.roadId);
  if (cur && turf.pointToLineDistance(c, cur, { units: 'meters' }) < 150) return cur;
  let best: Feature<LineString> | null = null, bd = Infinity;
  for (const r of roads) {
    // Prefer main roads: penalise minor ones by 25 m.
    const score = turf.pointToLineDistance(c, r, { units: 'meters' }) + (MINOR.has(r.properties!.class) ? 25 : 0);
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
  if (problem) { setStatus(problem, true); return; }
  const road = pickRoad(plot);
  if (!road) { setStatus('No public road within 400 m. This tool covers the Silom–Sathorn demo area only.', true); return; }
  if (!state.widthEdited) state.roadWidth = DEFAULT_ROW[road.properties!.class] ?? 10;
  ($('roadWidth') as HTMLInputElement).value = String(state.roadWidth);
  try {
    site = analyseSite({ plot, road, roadWidth: state.roadWidth, type: state.type });
    designs = { tower: generateDesign(site, state.params.tower), slab: generateDesign(site, state.params.slab) };
  } catch (err) {
    console.error(err);
    setStatus('Could not compute this plot shape. Try moving a corner.', true);
    return;
  }
  render(road);
  writeHash();
  setStatus(`Updated in ${fmt(performance.now() - t0)} ms`);
}

function validatePlot(plot: Feature<Polygon>): string | null {
  if (plot.geometry.coordinates[0].length < 4) return 'A plot needs at least 3 corners';
  if (turf.kinks(plot).features.length) return 'Plot outline crosses itself. Drag a corner to fix it.';
  const a = turf.area(plot);
  if (a < 100) return `Plot is too small (${fmt(a)} m²)`;
  if (a > 200000) return 'Plot is larger than 20 ha. Draw a single development plot.';
  return null;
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

  renderPlotInfo(road);
  renderRules();
  renderLimits(env);
  updateDesignCards();
}

function kv(el: HTMLElement, rows: [string, string, boolean?][]) {
  el.innerHTML = rows.map(([k, v, big]) => `<dt>${k}</dt><dd class="${big ? 'big' : ''}">${v}</dd>`).join('');
}

function renderPlotInfo(road: Feature<LineString>) {
  const s = site!;
  kv($('plotInfo'), [
    ['Plot area', `${fmt(s.plotArea)} m² (${fmt(s.plotArea / 1600, 2)} rai)`, true],
    ['Corners', String(s.input.plot.geometry.coordinates[0].length - 1)],
    ['Road frontage', `${fmt(s.frontage, 1)} m`],
    ['Zone', `${ZONE.code} (assumed, verify with BMA)`],
  ]);
  const p = road.properties!;
  kv($('roadInfo'), [['Road', p.name ?? '(unnamed)'], ['Class (Overture)', p.class]]);
  $('roadWidthNote').textContent = state.widthEdited
    ? 'Using your width.'
    : `Default for a ${p.class} road: ${DEFAULT_ROW[p.class] ?? 10} m. Replace it with the surveyed right-of-way.`;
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
  const binding = env.geometricGFA < env.maxGFA ? 'Setbacks + height plane (shape)' : 'FAR (floor area cap)';
  $('limits').innerHTML = !s.highRiseAllowed.ok
    ? `<div class="warn">High-rise not allowed: ${s.highRiseAllowed.reason}. Designs use the low-rise rulebook.</div>` : '';
  const dl = document.createElement('dl'); dl.className = 'kv';
  kv(dl, [
    ['Max floor area (FAR)', `${fmt(env.maxGFA)} m²`, true],
    ['Buildable footprint', `${fmt(area(env.buildable))} m²`],
    ['Max height in allowed space', `${fmt(env.maxHeight, 1)} m`],
    ['Floor area if allowed space were full', `${fmt(env.geometricGFA)} m²`],
    ['What limits it', binding],
    ['Rulebook shown', env.rulebook === 'high' ? 'High-rise (Reg. 33)' : 'Low-rise (Reg. 55)'],
    ['Setback per edge', env.setbacks.map((x) => fmt(x, 1)).join(' / ') + ' m'],
  ]);
  $('limits').appendChild(dl);
}

// ---------- design cards ----------
function ctl(k: string, label: string, min: number, max: number, step: number, v: number) {
  return `<div class="ctl"><label for="ctl-${k}-${min}">${label}</label><output data-k="${k}-out">${v}</output>
    <input id="ctl-${k}-${min}" data-k="${k}" type="range" min="${min}" max="${max}" step="${step}" value="${v}" style="grid-column:1/3" /></div>`;
}

function buildDesignCards() {
  const host = $('designs');
  host.innerHTML = '';
  for (const kind of ['tower', 'slab'] as DesignKind[]) {
    const p = state.params[kind];
    const card = document.createElement('div');
    card.className = 'card'; card.id = `card-${kind}`; card.tabIndex = 0;
    card.innerHTML = `
      <header><h3>${kind === 'tower' ? 'A · Tower on podium' : 'B · Slab block'}</h3><span class="badge" data-k="badge"></span></header>
      <div class="nums" data-k="nums"></div>
      ${kind === 'tower'
        ? ctl('podium', 'Podium floors', 0, 10, 1, p.podiumFloors) + ctl('plate', 'Tower floor plate, m²', 300, 2500, 50, 900)
        : ctl('plate', 'Block depth, m', 10, 40, 1, p.plate)}
      ${ctl('floors', 'Floors (drag to override)', 1, 120, 1, 1)}
      <label class="check"><input type="checkbox" data-k="auto" checked /> Auto floors (max allowed)</label>
      <label class="check"><input type="checkbox" data-k="terrace" ${p.terrace ? 'checked' : ''}/> Step back upper floors to fit height plane</label>
      <ul class="checks" data-k="checks"></ul>`;
    host.appendChild(card);
    const q = (k: string) => card.querySelector(`[data-k=${k}]`) as HTMLInputElement | null;
    const sel = () => { if (state.selected !== kind) { state.selected = kind; schedule(); } };
    card.addEventListener('click', sel);
    card.addEventListener('keydown', (e) => { if (e.key === 'Enter') sel(); });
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
    card.classList.toggle('sel', state.selected === kind);
    const b = q('badge'); b.textContent = d.pass ? 'PASS' : 'FAIL'; b.className = `badge ${d.pass ? 'ok' : 'bad'}`;
    q('nums').innerHTML = [
      [`${fmt(d.gfa)} m²`, 'floor area'], [`${fmt(d.gfa / site.plotArea, 2)} : 1`, 'FAR'], [`${d.floors.length}`, 'floors'],
      [`${fmt(d.height, 1)} m`, 'height'], [`${fmt((d.footprint / site.plotArea) * 100)}%`, 'site coverage'],
      [d.units != null ? `~${fmt(d.units)}` : `${fmt(d.gfa * 0.8)} m²`, d.units != null ? 'units (est. 35 m², 75% net)' : 'net office (est. 80%)'],
    ].map(([v, l]) => `<div><b>${v}</b><span>${l}</span></div>`).join('');
    const floors = q('floors') as HTMLInputElement;
    if (p.floorsOverride === null && document.activeElement !== floors) floors.value = String(d.floors.length);
    q('floors-out').textContent = p.floorsOverride === null ? `${d.floors.length} (auto)` : String(p.floorsOverride);
    if (kind === 'tower') {
      q('podium-out').textContent = String(p.podiumFloors);
      const plate = towerPlate(site, p);
      q('plate-out').textContent = p.plate > 0 ? String(plate) : `${plate} (auto)`;
      if (p.plate <= 0) (q('plate') as HTMLInputElement).value = String(plate);
    } else q('plate-out').textContent = String(p.plate);
    q('checks').innerHTML = d.checks.map((c) => `<li><span class="${c.ok ? 'ok' : 'bad'}" aria-label="${c.ok ? 'pass' : 'fail'}">${c.ok ? '✔' : '✘'}</span>
      <span>${c.label}: <b>${c.actual}</b> <span class="r">(${c.limit} · ${c.source})</span></span></li>`).join('')
      + `<li><span>ℹ</span><span class="r">Rulebook: ${d.rulebook === 'high' ? 'high-rise (Reg. 33)' : 'low-rise (Reg. 55)'}. Plant ≥ ${fmt(d.openSpace * ZONE.permeableShareOfOpen.value)} m² permeable ground (Plan ข้อ 22).</span></li>`;
  }
}

// ---------- inputs ----------
$('roadWidth').addEventListener('input', (e) => {
  const v = +(e.target as HTMLInputElement).value;
  if (v >= 3 && v <= 80) { state.roadWidth = v; state.widthEdited = true; schedule(); }
});
document.querySelectorAll<HTMLInputElement>('input[name=type]').forEach((r) => r.addEventListener('change', () => { state.type = r.value as BuildingType; schedule(); }));
document.querySelectorAll<HTMLInputElement>('input[name=book]').forEach((r) => r.addEventListener('change', () => { state.book = r.value as 'high' | 'low'; schedule(); }));
$('showEnv').addEventListener('change', (e) => map.setLayoutProperty('env', 'visibility', (e.target as HTMLInputElement).checked ? 'visible' : 'none'));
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
