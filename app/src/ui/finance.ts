import { DEFAULT_FIN, proforma, type FinanceInputs, type Proforma } from '../finance/proforma';
import { MARKET, TAF_SOURCE } from '../rules/costs';
import type { Design, DesignKind } from '../engine/designs';

export type FinState = Omit<FinanceInputs, 'type' | 'plotArea' | 'gfa' | 'floors'>;
export const finState: FinState = { ...DEFAULT_FIN };

const COLORS: Record<string, string> = { land: '#a78bfa', hard: '#ff6a3d', soft: '#ffb547', cont: '#fde68a', fin: '#67e8f9', mkt: '#f472b6', tax: '#94a3b8' };
export const thb = (n: number) => {
  const a = Math.abs(n), s = n < 0 ? '−' : '';
  if (a >= 1e9) return `${s}฿${(a / 1e9).toFixed(2)}bn`;
  if (a >= 1e6) return `${s}฿${(a / 1e6).toFixed(1)}m`;
  return `${s}฿${Math.round(a).toLocaleString('en-US')}`;
};
const n0 = (n: number) => Math.round(n).toLocaleString('en-US');
const pct = (n: number) => `${(n * 100).toFixed(1)}%`;

export function financeFor(d: Design, type: 'condo' | 'office', plotArea: number): Proforma {
  return proforma({ ...finState, type, plotArea, gfa: d.gfa, floors: d.floors.length });
}

/** Renders the Financials pane. Inputs are bound once; values refresh on every call. */
export function renderFinance(host: HTMLElement, designs: Record<DesignKind, Design>, selected: DesignKind, type: 'condo' | 'office', plotArea: number, onChange: () => void) {
  if (!host.dataset.bound) { host.innerHTML = skeleton(); bind(host, onChange); host.dataset.bound = '1'; }
  syncInputs(host, type);
  const d = designs[selected], p = financeFor(d, type, plotArea);
  const other = selected === 'tower' ? 'slab' : 'tower', po = financeFor(designs[other], type, plotArea);

  const kpis = host.querySelector('[data-k=kpis]')!;
  kpis.innerHTML = `
    <div class="kpi hero" data-kpi="profit"><span>Developer profit · ${d.name}</span><b class="${p.profit >= 0 ? 'pos' : 'neg'}">${thb(p.profit)}</b><small>${pct(p.marginOnGdv)} on GDV · ${pct(p.marginOnCost)} on cost</small></div>
    <div class="kpi" data-kpi="gdv"><span>${type === 'condo' ? 'Sales value (GDV)' : 'Capital value'}</span><b>${thb(p.gdv)}</b><small>${n0(p.sellable)} m² ${type === 'condo' ? 'saleable' : 'lettable'}</small></div>
    <div class="kpi" data-kpi="tdc"><span>Total dev. cost</span><b>${thb(p.tdc)}</b><small>${n0(p.costPerSqmGfa)} THB/m² GFA</small></div>
    <div class="kpi"><span>Residual land value</span><b>${thb(p.residualLand)}</b><small>at ${pct(finState.targetMargin)} target margin · ${n0(p.residualLand / plotArea * 4)} THB/sq wah</small></div>
    <div class="kpi"><span>Break-even ${type === 'condo' ? 'price' : 'rent'}</span><b>${n0(p.breakEvenPrice)}</b><small>${type === 'condo' ? 'THB/m² saleable' : 'THB/m²/month'}${type === 'office' && p.yieldOnCost != null ? ` · yield on cost ${pct(p.yieldOnCost)}` : ''}</small></div>`;

  const bar = host.querySelector('[data-k=bar]')!;
  bar.innerHTML = p.lines.map((l) => `<i style="width:${(l.value / p.tdc) * 100}%;background:${COLORS[l.key]}" title="${l.label}"></i>`).join('');
  host.querySelector('[data-k=lines]')!.innerHTML = p.lines.map((l) =>
    `<li><i style="background:${COLORS[l.key]}"></i><span>${l.label}<small>${l.note}</small></span><b>${thb(l.value)}</b></li>`).join('')
    + `<li class="total"><i></i><span>Total development cost</span><b data-k="tdc">${thb(p.tdc)}</b></li>`;

  host.querySelector('[data-k=cmp]')!.innerHTML = `
    <thead><tr><th></th><th>${designs.tower.name}</th><th>${designs.slab.name}</th></tr></thead>
    <tbody>${[
      ['Floor area', (x: Design) => `${n0(x.gfa)} m²`],
      ['Floors', (x: Design) => String(x.floors.length)],
      ['Compliant', (x: Design) => (x.pass ? '✓' : '✕')],
    ].map(([k, f]: any) => `<tr><td>${k}</td><td>${f(designs.tower)}</td><td>${f(designs.slab)}</td></tr>`).join('')}
    ${[['GDV', 'gdv'], ['Total cost', 'tdc'], ['Profit', 'profit']].map(([k, key]) => {
      const t = selected === 'tower' ? p : po, s = selected === 'slab' ? p : po;
      return `<tr><td>${k}</td><td>${thb((t as any)[key])}</td><td>${thb((s as any)[key])}</td></tr>`;
    }).join('')}
    <tr><td>Margin on GDV</td><td>${pct((selected === 'tower' ? p : po).marginOnGdv)}</td><td>${pct((selected === 'slab' ? p : po).marginOnGdv)}</td></tr></tbody>`;
  host.querySelector<HTMLElement>('[data-k=landwarn]')!.hidden = finState.landPricePerWah > 1_000_000;
  host.querySelector('[data-k=band]')!.textContent = `Hard cost ${n0(p.costRate)} THB/m² · ${p.band} · ${TAF_SOURCE}`;
  return p;
}

function skeleton() {
  return `
  <h2>Pro-forma</h2>
  <div class="fin-kpis" data-k="kpis"></div>
  <div class="stackbar" data-k="bar" aria-hidden="true"></div>
  <ul class="costs" data-k="lines"></ul>
  <p class="src" data-k="band"></p>
  <h2 style="margin-top:16px">Design A vs B</h2>
  <table class="cmp" data-k="cmp"></table>
  <h2 style="margin-top:16px">Assumptions</h2>
  <div class="warn" data-k="landwarn">Land defaults to the official Treasury appraisal (1M THB/sq wah). Silom market deals run higher: enter your land quote for a bankable margin.</div>
  <div class="seg three" role="radiogroup" aria-label="Construction spec">
    <label><input type="radio" name="spec" value="low" /><span>Economy</span></label>
    <label><input type="radio" name="spec" value="mid" checked /><span>Standard</span></label>
    <label><input type="radio" name="spec" value="high" /><span>Premium</span></label>
  </div>
  <div class="assump" style="margin-top:10px">
    <label>Land, THB / sq wah<input data-f="landPricePerWah" type="number" min="0" step="50000" /></label>
    <label data-only="condo">Sale price, THB / m²<input data-f="condoPrice" type="number" min="0" step="1000" /></label>
    <label data-only="office">Rent, THB / m² / mo<input data-f="officeRent" type="number" min="0" step="10" /></label>
    <label data-only="office">Cap rate, %<input data-f="capRate" data-pct type="number" min="1" step="0.25" /></label>
    <label data-only="office">Occupancy, %<input data-f="occupancy" data-pct type="number" min="0" max="100" step="1" /></label>
    <label data-only="condo">Saleable / GFA, %<input data-f="saleableRatio" data-pct type="number" min="40" max="95" step="1" /></label>
    <label>Soft costs, % of build<input data-f="softCost" data-pct type="number" min="0" step="0.5" /></label>
    <label>Interest, % / yr<input data-f="interest" data-pct type="number" min="0" step="0.25" /></label>
    <label>Build period, years<input data-f="buildYears" type="number" min="1" max="8" step="0.5" /></label>
    <label>Target margin, %<input data-f="targetMargin" data-pct type="number" min="0" max="60" step="1" /></label>
  </div>
  <p class="src">Defaults: ${MARKET.condoPrice.src}. ${MARKET.officeRent.src}. ${MARKET.landPrice.src}. Other ratios are typical Bangkok feasibility assumptions; edit to match your deal.</p>
  <button type="button" class="ghost small" data-k="reset" style="margin-top:8px">Reset to defaults</button>`;
}

function bind(host: HTMLElement, onChange: () => void) {
  host.addEventListener('input', (e) => {
    const t = e.target as HTMLInputElement;
    if (t.name === 'spec') { finState.spec = t.value as FinState['spec']; onChange(); return; }
    const f = t.dataset.f as keyof FinState | undefined;
    if (!f || t.value === '' || !Number.isFinite(+t.value)) return;
    const v = +t.value;
    if (v < 0) return;
    (finState as any)[f] = t.dataset.pct !== undefined ? v / 100 : v;
    onChange();
  });
  host.querySelector('[data-k=reset]')!.addEventListener('click', () => { Object.assign(finState, DEFAULT_FIN); syncInputs(host, null, true); onChange(); });
}

function syncInputs(host: HTMLElement, type: 'condo' | 'office' | null, force = false) {
  host.querySelectorAll<HTMLInputElement>('input[data-f]').forEach((el) => {
    if (document.activeElement === el && !force) return;
    const v = (finState as any)[el.dataset.f!];
    el.value = String(el.dataset.pct !== undefined ? +(v * 100).toFixed(2) : v);
  });
  (host.querySelector(`input[name=spec][value=${finState.spec}]`) as HTMLInputElement).checked = true;
  if (type) host.querySelectorAll<HTMLElement>('[data-only]').forEach((el) => { el.hidden = el.dataset.only !== type; });
}
