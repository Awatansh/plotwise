# Data model

## Runtime types (TypeScript)
```ts
type BuildingType = 'condo' | 'office';
type Area = Feature<Polygon | MultiPolygon> | null;        // properties._a = exact m² when produced by Clipper

interface SiteInput { plot: Feature<Polygon>; road: Feature<LineString>; roadWidth: number; type: BuildingType }

interface Envelope {
  rulebook: 'high' | 'low';
  setbacks: number[];            // m, per plot edge
  buildable: Area;               // ground footprint after setbacks
  slabs: { base: number; top: number; region: Area }[];   // allowed region per floor band
  maxHeight: number; maxGFA: number; geometricGFA: number;
}

interface Site {
  input: SiteInput; plotArea: number; frontEdges: boolean[]; frontage: number;
  roadLine: Feature<LineString>;  // centreline extended 400 m
  high: Envelope; low: Envelope;
  highRiseAllowed: { ok: boolean; reason: string };
  plotDMin: number; plotDMax: number; planeLine: Feature; frame: Frame; roadPaths: Paths;  // engine internals
}

interface DesignParams { kind: 'tower' | 'slab'; podiumFloors: number; plate: number; floorsOverride: number | null; terrace: boolean }
interface Floor { base: number; top: number; shape: Area; area: number; podium: boolean; parent?: Area }
interface Check { id: string; label: string; ok: boolean; actual: string; limit: string; source: string }
interface Design { params; name; floors: Floor[]; gfa; height; footprint; openSpace; rulebook; units: number | null; checks: Check[]; pass: boolean }

interface Proforma { costRate; band; land; hard; soft; contingency; finance; marketing; taxes; tdc; gdv; profit;
  marginOnGdv; marginOnCost; residualLand; breakEvenPrice; sellable; costPerSqmGfa; yieldOnCost: number | null; lines: Line[] }
```

## Rule records (`rules/pho5.ts`)
Each constant is `{ value, src, art }`, for example `far: { value: 10, src: 'plan', art: 'ข้อ 22 (1)' }`. The UI prints `art` next to every rule and check.

## Cost records (`rules/costs.ts`)
- `RESIDENTIAL_BANDS` / `OFFICE_BANDS`: `{ maxFloors, row, label, cost: { low, mid, high } }`. `row` is the row number in the TAF 2569 table.
- `MARKET`: `{ value, unit, src }` for condo price, office rent, occupancy and land.
- `ASSUME`: development ratios, all labelled as assumptions.

## Static datasets (`app/public/data/`)
| File | Source | Features | Fields used |
|---|---|---|---|
| `buildings.geojson` (1.6 MB) | Overture Maps 2026‑11‑18.0, buildings theme | 4,723 | `id`, `height` (0.4 %), `num_floors` (31 %), `class`, `name` |
| `roads.geojson` (0.6 MB) | Overture transportation/segment, `subtype = road` | 1,648 | `id`, `class`, `name` |

Bbox: lon 100.5230–100.5400, lat 13.7180–13.7310 (Silom–Sathorn). Regenerate with `python data/fetch_overture.py [release]`.

## URL state
`#` + base64(JSON): `{ p: [[lon,lat]…], r: roadId, w?: widthM, t: 'condo'|'office' }`. It's validated on read (finite numbers, ≥ 4 points, 3 ≤ w ≤ 80). If it's invalid, the app opens on the welcome screen.

## Future persistence (with accounts)
```
workspace(id, name, plan)
project(id, workspace_id, name, plot geojson, road_id, road_width, type, created_by, created_at)
scenario(id, project_id, design_params json, finance json, created_at)
export(id, scenario_id, kind md|pdf|link, created_at)
rule_set(id, city, zone, version, effective_from, json)       -- versioned rules
cost_table(id, source, year, json)
```
