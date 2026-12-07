<div align="center">

# Plotwise

**What can you build on a Bangkok plot? Draw it and see in seconds.**

**[▶ Live demo: awatansh.github.io/plotwise](https://awatansh.github.io/plotwise/)**

Plotwise gives you three things for any plot you draw:
- the legal 3D building envelope
- two concept designs, each checked against Thai zoning and building law
- a bankable pro-forma, rendered among the real city in 3D

`TypeScript` · `MapLibre GL` · `Clipper` · `Web Workers` · `Vite` · `Playwright`

20 unit tests · 30 browser KPIs · ~28 ms per live update · 0 backend

</div>

---

## Why
A developer looking at a Bangkok plot today waits 2–4 weeks and pays ฿100k+ for an architect's massing study, just to learn whether the plot is worth chasing. The rules are spread across Thai-language regulations:
- the 2013 Comprehensive Plan (FAR, OSR, permitted uses)
- Ministerial Regulation 33 (high-rise buildings)
- Ministerial Regulation 55 (setbacks and the height limit from road width)

That law is deterministic geometry. Plotwise encodes it as data with citations and computes it live.

## What it does
| | |
|---|---|
| **Any plot shape** | Draw or edit a polygon on the map. Concave plots work. Plots that cross themselves are rejected with a clear message. |
| **Rules with sources** | FAR 10 : 1, OSR 3 %, 6 m high-rise setback, 30 % open space, road access, and H ≤ 2 × distance to the far side of the road. Each rule names its article (ข้อ). |
| **Allowed 3D space** | Built floor by floor on the real outline. You can see where the height-vs-road rule cuts it. There is a high-rise/low-rise switch. |
| **Two designs** | Tower on podium, and slab block, with sliders. Each has a 9–10 item pass/fail checklist, re-checked independently of how the design was generated. |
| **Financials** | Construction costs from the Thai Appraisal Foundation 2569 table (by floor band and spec). CBD prices from Knight Frank and Colliers 2026. Land, soft costs, finance, taxes. Shows GDV, total cost, profit, residual land value and break-even price. |
| **Pitch** | Investor one-pager generated from live numbers. Copy as Markdown, save as PDF, or share a link to the exact plot. |
| **Real site** | 4,723 Overture buildings coloured by height, on the coloured OpenFreeMap Liberty basemap. Hover tooltips, orbit, 2D/3D, and an animated rise when a design loads. |
| **Live** | Every edit recomputes in a Web Worker in about 28 ms. No reload. The main thread never blocks. |

## Quick start
```bash
cd app
npm install
npm run dev            # http://localhost:5173
npm test               # 20 unit, accuracy, finance and perf tests
npm run build          # static site in app/dist
npm run preview        # serve the build, then in a second terminal:
node verify.mjs        # 30 Playwright KPIs in headless Chrome; screenshots go to app/shots
```
Refresh the site data with `python data/fetch_overture.py` (needs `pip install duckdb`).

## How the maths works
```
buildable   = plot − ⋃ buffer(edgeᵢ, setbackᵢ)                    # exact for concave plots
floor(h)    = buildable − buffer(road, h/2 − w/2)                # Reg. 55 ข้อ 44: H ≤ 2·(d + w/2)
max floor area = 10 × plot area                                   # Plan ข้อ 22, Reg. 33 ข้อ 5
coverage    ≤ plot − max(3 % × floor area, 30 % × plot)           # Plan OSR, Reg. 33 ข้อ 6
profit      = GDV − (land + hard + soft + contingency + finance + marketing + tax)
```
All geometry runs on **Clipper at 1 mm precision in a WGS84 local frame**. One consistent metric is used for areas, distances and offsets. That makes the engine 7× faster than the turf version, and fixes turf's ~0.6 % area error at Bangkok's latitude. Details: [devdocs/lld.md](devdocs/lld.md).

## Architecture
```
UI (main.ts) ──debounce 40 ms──▶ Web Worker (engine) ──▶ site + designs ──▶ MapLibre layers + panels
     │                                                                        │
     └── Terra Draw (plot)        rules/*.ts (data with citations)            └── finance/proforma (pure)
```
A static site with no backend: it costs nothing to run and the plot never leaves the browser. More in [devdocs/hld.md](devdocs/hld.md).

## Project layout
```
app/              Vite app (src/engine, src/rules, src/finance, src/ui), verify.mjs
data/             Overture fetch script
devdocs/          PRD, KPIs, HLD, LLD, data model, API design, UX, research, backlog, testing
research/         Legal research notes, decisions, AI-miss log, primary sources (Thai PDFs, cost table)
plan.md           Original 48 h build plan
```

## Documentation
[PRD](devdocs/prd.md) · [KPIs](devdocs/kpis.md) · [HLD](devdocs/hld.md) · [LLD](devdocs/lld.md) · [Data model](devdocs/data-model.md) · [API design](devdocs/api-design.md) · [User interaction](devdocs/user-interaction.md) · [Research](devdocs/research.md) · [Improvements](devdocs/improvements.md) · [Testing](devdocs/testing.md)

## Honest limits
- **Zone:** พ.5 is assumed for the Silom–Sathorn demo area. Confirm a real plot on the BMA map.
- **Road width:** pre-filled by road class. Enter the surveyed right-of-way.
- **Land price:** defaults to the official Treasury appraisal, which makes the margin optimistic. The UI warns about this.
- **Not modelled yet:** two-road height rules, parking, EIA, airport limits, local ordinances and FAR bonuses. See [improvements](devdocs/improvements.md).

This is concept feasibility, not a permit check or a valuation.

## Data and attribution
- Map: © OpenStreetMap contributors · OpenFreeMap · OpenMapTiles.
- Buildings and roads: © Overture Maps Foundation (ODbL / CDLA-Permissive-2.0).
- Costs: Thai Appraisal Foundation construction cost table 2569.
- Market: Knight Frank Thailand Q1 2026; Colliers Thailand Q2 2026.
- Law: Royal Gazette 130/41ก (2013 Plan); Ministerial Regulations 33 (B.E. 2535) and 55 (B.E. 2543), consolidated by the Association of Siamese Architects (ASA).
