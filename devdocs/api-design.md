# API design

## 1. Today: module API (in-browser, pure)
```ts
analyseSite(input: SiteInput): Site
generateDesign(site: Site, params: DesignParams): Design
evaluate(site: Site, params: DesignParams, floors: Floor[]): Design
proforma(inputs: FinanceInputs): Proforma
pitchModel(ctx: PitchCtx): { title, sub, stats, thesis, risks, next }
```
These functions are deterministic and have no DOM or map dependencies, so the same code can run in a worker, in Node tests, or on a server.

## 2. Proposed public REST API (v1)
Base `https://api.plotwise.app/v1`. Auth uses `Authorization: Bearer <key>`. JSON in and out, with GeoJSON in EPSG:4326.

| Method | Path | Purpose |
|---|---|---|
| `POST` | `/feasibility` | One-shot: plot + road + type → envelope, designs, checks, pro-forma |
| `GET` | `/zones?lon=&lat=` | Zone code + rule-set version at a point |
| `GET` | `/rules/{city}/{zone}?version=` | Rule set with citations |
| `GET` | `/costs/{city}?year=` | Cost bands and market defaults with sources |
| `POST` | `/projects` · `GET /projects/{id}` | Save and load (Team plan) |
| `POST` | `/projects/{id}/exports` | `{ kind: "pdf"|"md"|"ifc" }` → signed URL |

### `POST /feasibility`
```json
{
  "plot": { "type": "Polygon", "coordinates": [[[100.5305,13.7271],[100.5310,13.7273],[100.5309,13.7277],[100.5303,13.7277],[100.5305,13.7271]]] },
  "road": { "id": "94d99c91-…", "rightOfWayM": 20 },
  "use": "condo",
  "designs": [{ "kind": "tower", "podiumFloors": 5 }, { "kind": "slab", "depthM": 18 }],
  "finance": { "spec": "mid", "landPricePerWah": 2500000 }
}
```
→ `200`
```json
{
  "zone": { "code": "พ.5", "ruleSet": "bkk-2013" },
  "envelope": { "maxGfaM2": 39684, "maxHeightM": 132, "buildableM2": 2621, "geometry": { "type": "FeatureCollection" } },
  "designs": [{ "name": "Tower on podium", "gfaM2": 37673, "floors": 38, "pass": true,
                "checks": [{ "id": "far", "ok": true, "actual": "9.49 : 1", "limit": "≤ 10 : 1", "source": "Plan ข้อ 22 (1)" }] }],
  "finance": { "gdv": 6.69e9, "tdc": 2.9e9, "profit": 3.79e9, "marginOnGdv": 0.566, "residualLand": 4.1e9 },
  "meta": { "computeMs": 41, "disclaimer": "Concept feasibility only" }
}
```
Errors: `422` with `{ code: "PLOT_SELF_INTERSECTS" | "PLOT_TOO_SMALL" | "NO_ROAD" | "OUTSIDE_COVERAGE", message }`. Rate limits: `429` with a `Retry-After` header.

## 3. MCP server (agents)
Tools: `feasibility(plot, road, use)`, `get_rules(zone)`, `compare_designs(projectId)`. Each wraps the REST calls, so agent workflows (for example a broker's assistant) can screen plots in bulk.

## 4. Versioning and guarantees
- Rule sets are immutable and versioned (`bkk-2013`, later `bkk-2027`). A response always names the version it used.
- Additive JSON changes only within v1. Breaking changes go to `/v2`.
