# High-level design

```
┌──────────────────────────── Browser (static site, no backend) ────────────────────────────┐
│                                                                                           │
│  index.html + style.css           main.ts (UI controller)                                 │
│  ┌──────────────┐   events   ┌──────────────────────────┐  postMessage   ┌──────────────┐ │
│  │ Panels, tabs │──────────▶│ state · schedule (40 ms)  │──────────────▶│ Web Worker    │ │
│  │ cards, forms │◀──────────│ render · fx · url hash    │◀──────────────│ engine/*      │ │
│  └──────────────┘   DOM      └────────┬─────────────────┘   site+designs └──────┬───────┘ │
│                                        │ setData / paint                         │         │
│  ┌──────────────────────────┐          ▼                                         │         │
│  │ ui/finance · ui/pitch    │   ┌──────────────┐  Terra Draw (plot editing)       │         │
│  │ finance/proforma (pure)  │   │ MapLibre GL  │◀──────────────────────────────────┘         │
│  └──────────────────────────┘   └──────┬───────┘   rules/*.ts (data with citations)         │
└──────────────────────────────────────────┼──────────────────────────────────────────────────┘
                                           │ HTTPS (static)
         OpenFreeMap vector tiles · Google Fonts · /data/buildings.geojson · /data/roads.geojson
```

## Components
| Component | Responsibility | Tech |
|---|---|---|
| **UI controller** (`main.ts`) | Holds state. Debounces input. Talks to the worker. Renders map layers and panels. Runs the camera effects (rise, orbit, hover). Keeps URL state. | TypeScript, DOM |
| **Engine** (`engine/`) | Pure functions: plot + road + type → `Site` (two allowed-space rulebooks) → `Design`s with checks | TypeScript, Clipper |
| **Geometry kernel** (`engine/geom.ts`, `fastclip.ts`) | WGS84 local frame. Booleans, offsets, areas and distances at 1 mm precision. | clipper-lib |
| **Rules** (`rules/pho5.ts`, `rules/costs.ts`) | Versioned constants, each with source and article | data |
| **Finance** (`finance/proforma.ts`) | Pure pro-forma, residual land value, break-even | TypeScript |
| **Views** (`ui/finance.ts`, `ui/pitch.ts`) | Financials tab, Pitch tab, Markdown/PDF export | DOM |
| **Map** | Basemap, extruded context buildings, allowed space, designs | MapLibre GL 6, OpenFreeMap Liberty |
| **Drawing** | Plot polygon drawing and editing | Terra Draw |
| **Data pipeline** (`data/fetch_overture.py`) | Pulls Overture buildings and roads for the site bbox into static GeoJSON | DuckDB + Overture S3 |

## Data flow for one edit
1. The user drags a corner. Terra Draw fires `change`, then `readPlotFromDraw`, then `schedule()` (debounced 40 ms).
2. `compute()` validates the plot, picks the road and posts a job to the worker. Only one job runs at a time, and the newest queued job replaces any older one.
3. The worker runs `analyseSite` and then `generateDesign ×2` (about 20–60 ms) and posts back plain objects.
4. The main thread calls `setData` on 5 GeoJSON sources, re-renders the panels and computes the pro-forma (< 1 ms).

## Why this architecture
- **No backend:** zero running cost, instant deploy on a static host, and plot data never leaves the device. A backend arrives with accounts (see api-design.md).
- **A worker for the engine:** the map stays at 60 fps while geometry runs. The long-task check holds at 0 ms during a drag.
- **Rules as data:** a new zone, or the 2027 plan revision, means a new data file. The engine doesn't change.
- **Clipper over turf for metric work:** about 7× faster, and it gives one consistent metric (see lld.md §2).

## Deployment
GitHub Actions runs `npm ci`, then the unit tests, then `vite build`, then publishes to GitHub Pages (`.github/workflows/pages.yml`). Any static host also works, because the base path is relative.
