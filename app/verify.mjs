// Playwright KPI suite. Run against a served build: node verify.mjs [url]
// Exits 1 if any KPI fails. Writes screenshots to ./shots/.
import { chromium } from 'playwright-core';
import { mkdirSync } from 'node:fs';
const url = process.argv[2] ?? 'http://localhost:4173/';
mkdirSync('shots', { recursive: true });
const browser = await chromium.launch({ channel: 'chrome', args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const results = [];
const kpi = (id, name, ok, detail = '') => { results.push({ id, name, ok: !!ok, detail }); console.log(`${ok ? 'PASS' : 'FAIL'}  ${id} ${name}${detail ? '  · ' + detail : ''}`); };

async function open(viewport, hash = '') {
  const page = await browser.newPage({ viewport });
  const errors = [];
  page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
  page.on('console', (m) => { if (m.type() === 'error') errors.push('console: ' + m.text()); });
  page.on('requestfailed', (r) => { if (!/tiles\.openfreemap|fonts|sprite/.test(r.url())) errors.push('requestfailed: ' + r.url()); });
  await page.addInitScript(() => { window.__long = []; new PerformanceObserver((l) => { for (const e of l.getEntries()) window.__long.push(e.duration); }).observe({ type: 'longtask', buffered: true }); });
  await page.goto(url + hash);
  return { page, errors };
}
const loaderGone = (page) => page.waitForFunction(() => document.getElementById('loader').classList.contains('done'), null, { timeout: 45000 });
const ready = async (page) => { await loaderGone(page); await page.click('#wDemo'); await page.waitForFunction(() => window.__gm?.site, null, { timeout: 30000 }); };
const idle = (page) => page.evaluate(() => new Promise((r) => { const m = window.__gm.map; if (m.loaded() && !m.isMoving()) setTimeout(r, 150); else m.once('idle', () => setTimeout(r, 150)); }));
const settle = async (page, ms = 400) => { await page.waitForTimeout(ms); await idle(page); };
async function px(page, lngLat) {
  const box = await page.locator('#map canvas').boundingBox();
  const p = await page.evaluate((ll) => { const q = window.__gm.map.project(ll); return { x: q.x, y: q.y }; }, lngLat);
  return { x: box.x + p.x, y: box.y + p.y };
}
const plotArea = (page) => page.evaluate(() => window.__gm.site.plotArea);
const rendered = (page, layer) => page.evaluate((l) => window.__gm.map.queryRenderedFeatures({ layers: [l] }).length, layer);

// ---------------- desktop ----------------
{
  const { page, errors } = await open({ width: 1600, height: 900 });
  const loaderShown = await page.locator('#loader:not(.done)').count();
  if (loaderShown) await page.screenshot({ path: 'shots/loader.png' });
  kpi('K1a', 'Loader visible while loading', loaderShown === 1);
  const t0 = Date.now();
  await loaderGone(page).catch(() => {});
  const done = await page.evaluate(() => document.getElementById('loader').classList.contains('done'));
  kpi('K1b', 'Loader hides when app is ready', done, `${Date.now() - t0} ms`);
  await settle(page, 800);
  const empty = await page.evaluate(() => ({ body: document.body.classList.contains('empty'), welcome: getComputedStyle(document.getElementById('welcome')).display !== 'none', site: !!window.__gm.site, design: window.__gm.map.queryRenderedFeatures({ layers: ['design'] }).length }));
  await page.screenshot({ path: 'shots/desktop-empty.png' });
  kpi('K0', 'Opens empty: welcome card, no plot pre-selected, no design drawn', empty.body && empty.welcome && !empty.site && empty.design === 0, JSON.stringify(empty));
  await page.click('#wDemo'); await page.waitForFunction(() => window.__gm?.site, null, { timeout: 30000 });
  await settle(page, 1200);
  const gone = await page.evaluate(() => getComputedStyle(document.getElementById('welcome')).display === 'none' && !document.body.classList.contains('empty'));
  kpi('K0b', 'Choosing the sample plot hides welcome and fills results', gone);
  await page.screenshot({ path: 'shots/desktop-demo.png' });

  // K3: building style
  const style = await page.evaluate(() => {
    const m = window.__gm.map;
    const base = m.getStyle().layers.filter((l) => l.id.includes('building') && !['ctx'].includes(l.id));
    return {
      color: JSON.stringify(m.getPaintProperty('ctx', 'fill-extrusion-color')),
      height: JSON.stringify(m.getPaintProperty('ctx', 'fill-extrusion-height')),
      baseHidden: base.every((l) => m.getLayoutProperty(l.id, 'visibility') === 'none'),
      n: m.queryRenderedFeatures({ layers: ['ctx'] }).length,
      light: !!m.getLight(),
    };
  });
  kpi('K3a', 'Context buildings extruded with house style', style.color.includes('#eef0f6') && style.height.includes('"h"'), style.color);
  kpi('K3b', 'Context buildings rendered on screen', style.n > 300, `${style.n} features`);
  kpi('K3c', 'Basemap flat buildings hidden (no doubles)', style.baseHidden);
  // Pixel check: area around plot should not be blank paper.
  const shot = await page.screenshot({ clip: { x: 600, y: 200, width: 400, height: 300 } });
  kpi('K3d', 'Map canvas paints (non-empty screenshot)', shot.length > 20000, `${shot.length} bytes`);

  const layers = {};
  for (const l of ['env', 'design', 'buildable', 'front', 'selroad']) layers[l] = await rendered(page, l);
  kpi('K4', 'Allowed space, design, buildable, front edge, road render', Object.values(layers).every((n) => n > 0), JSON.stringify(layers));

  const sum = await page.locator('#summary').innerText();
  const badges = await page.locator('.badge').allInnerTexts();
  kpi('K5', 'Summary headline + both demo designs PASS', /m²/.test(sum) && badges.join() === 'PASS,PASS', `${badges} | ${sum.split('\n')[1]}`);

  // K6: drag a vertex
  const a0 = await plotArea(page);
  const v = await page.evaluate(() => window.__gm.state.plot.geometry.coordinates[0][2]);
  const p = await px(page, v);
  await page.evaluate(() => { window.__long = []; });
  await page.mouse.move(p.x, p.y); await page.mouse.down(); await page.waitForTimeout(80);
  for (let i = 1; i <= 8; i++) { await page.mouse.move(p.x + i * 6, p.y - i * 4); await page.waitForTimeout(25); }
  await page.mouse.up();
  await settle(page);
  const a1 = await plotArea(page);
  const longDuringDrag = await page.evaluate(() => Math.max(0, ...window.__long));
  kpi('K6', 'Dragging a plot corner reshapes plot and recomputes live', Math.abs(a1 - a0) > 20, `${a0.toFixed(0)} → ${a1.toFixed(0)} m²`);

  // K7: draw a new 4-corner plot
  await page.click('#btnDemo'); await settle(page, 900);
  await page.click('#btnDraw');
  const chipDrawing = await page.locator('#chip.drawing').count();
  const c = await page.evaluate(() => window.__gm.map.getCenter().toArray());
  const d = 0.00025;
  const corners = [[c[0] - d, c[1] - d], [c[0] + d, c[1] - d], [c[0] + d * 1.2, c[1] + d], [c[0] - d * 0.8, c[1] + d * 0.9]];
  for (const ll of corners) { const q = await px(page, ll); await page.mouse.click(q.x, q.y); await page.waitForTimeout(150); }
  const f = await px(page, corners[0]); await page.mouse.click(f.x, f.y);
  await settle(page, 600);
  const drawn = await page.evaluate(() => ({ n: window.__gm.state.plot.geometry.coordinates[0].length - 1, mode: window.__gm.draw.getMode(), a: window.__gm.site.plotArea }));
  kpi('K7', 'Drawing a new plot by clicking works', chipDrawing === 1 && drawn.n === 4 && drawn.mode === 'select' && drawn.a > 1000, JSON.stringify(drawn));
  await page.screenshot({ path: 'shots/desktop-drawn.png' });

  // K8: click a different road
  await page.click('#btnDemo'); await settle(page, 900);
  const before = await page.evaluate(() => window.__gm.state.roadId);
  const target = await page.evaluate((cur) => {
    const m = window.__gm.map;
    const c = window.__gm.state.plot.geometry.coordinates[0][0];
    const fs = m.queryRenderedFeatures({ layers: ['roads-hit'] }).filter((x) => x.properties.id !== cur && x.geometry.type === 'LineString');
    const cv = m.getCanvas(); const W = cv.clientWidth, H = cv.clientHeight;
    const dist = (a, b) => Math.hypot((a[0] - b[0]) * 108000, (a[1] - b[1]) * 110574);
    for (const x of fs) for (const ll of x.geometry.coordinates) {
      if (dist(ll, c) > 180) continue;
      const q = m.project(ll);
      if (q.x > 320 && q.x < W - 120 && q.y > 120 && q.y < H - 120) {
        const hit = m.queryRenderedFeatures([q.x, q.y], { layers: ['roads-hit'] });
        if (hit.length && hit[0].properties.id === x.properties.id) return { id: x.properties.id, ll };
      }
    }
    return null;
  }, before);
  if (target) { const q = await px(page, target.ll); await page.mouse.click(q.x, q.y); await settle(page); }
  const after = await page.evaluate(() => window.__gm.state.roadId);
  const roadName = await page.locator('#roadInfo').innerText();
  kpi('K8', 'Clicking another road changes the governing road', !!target && after !== before, `${before?.slice(0, 8)} → ${after?.slice(0, 8)} | ${roadName.replace(/\n/g, ' ')}`);

  // K9: building type switch changes rules
  await page.click('#btnDemo'); await settle(page, 900);
  await page.click('label:has(input[name=type][value=office])'); await settle(page);
  const rulesOffice = await page.locator('#rules').innerText();
  kpi('K9', 'Switching to office updates rules (10% open space)', /10% of plot \(office\)/.test(rulesOffice));
  await page.click('label:has(input[name=type][value=condo])'); await settle(page);

  // K10: narrow road blocks high-rise
  await page.fill('#roadWidth', '8'); await settle(page);
  const warn = await page.locator('#limits .warn').count();
  const hMax = await page.evaluate(() => Math.max(...Object.values(window.__gm.designs).map((d) => d.height)));
  kpi('K10', 'Road < 10 m shows high-rise warning, designs stay < 23 m', warn === 1 && hMax < 23, `max design height ${hMax} m`);
  await page.fill('#roadWidth', '20'); await settle(page);

  // K11: forcing floors past limit fails the right check and paints red
  await page.click('#card-tower [data-k=adjust] > summary');
  await page.locator('#card-tower [data-k=terrace]').uncheck();
  await page.locator('#card-tower [data-k=floors]').fill('80');
  await settle(page);
  const t = await page.evaluate(() => {
    const d = window.__gm.designs.tower;
    const bad = window.__gm.map.queryRenderedFeatures({ layers: ['design'] }).some((f) => f.properties.bad);
    return { pass: d.pass, failed: d.checks.filter((c) => !c.ok).map((c) => c.id), bad };
  });
  kpi('K11', 'Over-limit tower FAILs height-vs-road + FAR, shown red', !t.pass && t.failed.includes('plane') && t.failed.includes('far') && t.bad, JSON.stringify(t));
  await page.screenshot({ path: 'shots/desktop-fail.png' });
  await page.locator('#card-tower [data-k=auto]').check();
  await page.locator('#card-tower [data-k=terrace]').check();
  await settle(page);

  // K12: low-rise rulebook toggle reshapes envelope
  const hiH = await page.evaluate(() => window.__gm.site.high.maxHeight);
  await page.click('label:has(input[name=book][value=low])'); await settle(page);
  const envTop = await page.evaluate(() => Math.max(...window.__gm.map.queryRenderedFeatures({ layers: ['env'] }).map((f) => f.properties.top)));
  kpi('K12', 'Low-rise view shows envelope under 23 m', envTop < 23 && hiH > 23, `high ${hiH} m → low ${envTop} m`);
  await page.click('label:has(input[name=book][value=high])'); await settle(page);

  // K13: slab card selection swaps the 3D design
  await page.click('#card-slab h3'); await settle(page);
  const sel = await page.evaluate(() => ({ s: window.__gm.state.selected, top: Math.max(...window.__gm.map.queryRenderedFeatures({ layers: ['design'] }).map((f) => f.properties.top)) }));
  const slabH = await page.evaluate(() => window.__gm.designs.slab.height);
  kpi('K13', 'Selecting design B shows it on the map', sel.s === 'slab' && Math.abs(sel.top - slabH) < 0.1, JSON.stringify(sel));

  // K14: performance
  const tm = await page.evaluate(() => window.__gm.timings.slice());
  const med = tm.sort((a, b) => a - b)[Math.floor(tm.length / 2)];
  kpi('K14b', 'Main thread never blocked > 150 ms while dragging a corner', longDuringDrag < 150, `longest task ${longDuringDrag.toFixed(0)} ms`);
  kpi('K14', 'Median recompute < 300 ms (software GL, no GPU)', med < 300, `median ${med?.toFixed(0)} ms over ${tm.length} runs, max ${Math.max(...tm).toFixed(0)}`);

  await page.click('#btnView');
  kpi('K2', 'No page/console errors during desktop session', errors.length === 0, errors.slice(0, 3).join(' | '));
  await page.close();
}

// ---------------- invalid input ----------------
{
  const bow = btoa(JSON.stringify({ p: [[100.5304, 13.7271], [100.531, 13.7278], [100.531, 13.7271], [100.5304, 13.7278], [100.5304, 13.7271]], t: 'condo' }));
  const { page, errors } = await open({ width: 1400, height: 850 }, '#' + bow);
  await page.waitForFunction(() => document.getElementById('loader').classList.contains('done'), null, { timeout: 45000 }).catch(() => {});
  await page.waitForTimeout(600);
  const status = await page.locator('#status').innerText();
  kpi('K15', 'Self-intersecting plot shows a clear message, no crash', /crosses itself/.test(status) && errors.filter((e) => e.startsWith('pageerror')).length === 0, status);
  const junk = await browser.newPage(); await junk.goto(url + '#%%%notbase64');
  const jerr = []; junk.on('pageerror', (e) => jerr.push(e.message));
  await junk.waitForFunction(() => document.getElementById('loader').classList.contains('done'), null, { timeout: 45000 }).catch(() => {});
  kpi('K16', 'Garbage URL hash falls back to the welcome screen', await junk.evaluate(() => document.body.classList.contains('empty')) && jerr.length === 0);
  await page.close(); await junk.close();
}

// ---------------- mobile ----------------
{
  const { page, errors } = await open({ width: 390, height: 844 });
  await ready(page).catch(() => {});
  await settle(page, 1000);
  const m = await page.evaluate(() => ({ overflow: document.documentElement.scrollWidth - innerWidth, mapH: document.getElementById('map').clientHeight, n: window.__gm.map.queryRenderedFeatures({ layers: ['ctx'] }).length }));
  await page.screenshot({ path: 'shots/mobile.png', fullPage: false });
  kpi('K17', 'Mobile 390 px: no horizontal overflow, map visible with buildings', m.overflow <= 1 && m.mapH > 300 && m.n > 50 && errors.length === 0, JSON.stringify(m));
  await page.close();
}

await browser.close();
const failed = results.filter((r) => !r.ok);
console.log(`\n${results.length - failed.length}/${results.length} KPIs passed`);
process.exit(failed.length ? 1 : 0);
