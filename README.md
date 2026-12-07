# Plot Feasibility: Bangkok zone พ.5

A browser tool. You draw a plot on the map, choose the road it faces and a building type (condo or office). It then shows:
- the rules that apply, each with its legal source
- the 3D space a building may fill
- two concept designs, each with a pass/fail checklist

Everything sits among the real surrounding buildings in 3D.

## Run
```
cd app
npm install
npm run dev      # http://localhost:5173
npm test         # engine unit tests (vitest)
npm run build    # static site in app/dist
npm run preview  # serve the build, then in a second terminal:
node verify.mjs  # Playwright KPI suite (22 checks, uses installed Chrome)
```

## Verification
`app/verify.mjs` drives the built site in headless Chrome. It checks these 22 KPIs:
- the loader appears and then hides
- the context buildings use the house style and render, and the basemap's own buildings are hidden
- every layer renders
- dragging a corner and drawing a new plot both work
- clicking a road changes the governing road
- switching type, a narrow road, an over-limit design and the low-rise toggle each change the result
- recompute time, and no main-thread blocking while dragging
- invalid input is handled
- mobile layout has no overflow
- no console errors

The rules engine runs in a Web Worker, so dragging stays smooth.

## How it works
- **Rules as data:** `app/src/rules/pho5.ts`. Every number cites its article. The research and sources are in `research/rules.md`, and the PDFs are in `research/sources/`.
- **Engine:** `app/src/engine/` contains pure functions with no map code, so they can be unit-tested.
  - **Setbacks:** for each plot edge, the engine removes everything closer than that edge's required distance (a buffer of the edge, subtracted from the plot). This works on any plot shape, concave ones included.
  - **Height limit:** Reg. 55 ข้อ 44 says height ≤ 2 × the distance to the far side of the road. A floor whose top is at height *h* may only sit where its distance to the road centreline is at least *h*/2 − *w*/2 (*w* = road width). The engine computes this floor by floor, so the allowed space steps back from the road.
  - **Two rulebooks:** buildings ≥ 23 m tall or ≥ 10,000 m² follow Reg. 33 (6 m setback on every side, 30 % open space for residential, minimum road access). Below that, Reg. 55 applies.
  - **Designs:** a tower on a podium, and a slab block. Floors stack until the FAR cap, the height plane or the open-space limit stops them. The checklist re-checks every rule independently of how the design was generated.
- **Map:** MapLibre GL JS with OpenFreeMap tiles (free, no API key). Terra Draw handles drawing the plot.
- **Site data:** Overture Maps buildings and road segments for the Silom–Sathorn area, fetched with `data/fetch_overture.py` (DuckDB on Overture's public S3 bucket). Building heights come from Overture where present (about 0.4 % of buildings). Otherwise height = floors × 3.2 m (about 31 %), and the rest use a size-based estimate, drawn in a lighter grey.

## Assumptions and limits
- The zone is assumed to be พ.5 for the demo area. There is no zoning polygon: BMA publishes no GIS download. Verify a real plot in the BMA "Check ผังเมือง กทม." app.
- Road width means the legal right-of-way. It is pre-filled from the road class and the user can edit it.
- The height plane uses the single selected road. The two-road rules (ข้อ 45–46) are not modelled.
- Building Control Ordinance local areas, airport height limits, parking and FAR bonuses are not modelled.

## Data attribution
- Map tiles: © OpenStreetMap contributors, OpenFreeMap / OpenMapTiles.
- Buildings and roads: © Overture Maps Foundation (ODbL / CDLA-Permissive-2.0).
