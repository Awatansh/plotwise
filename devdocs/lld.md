# Low-level design

## 1. Module map
```
app/src/
  main.ts               UI controller, map layers, worker client, fx, URL state
  engine/
    envelope.ts         analyseSite(): setbacks, rulebooks, height plane, slabs
    designs.ts          generateDesign(), evaluate() → checks
    geom.ts             geometry API (area, diff, inter, unionAll, bufferM, shrink, distToLineM, …)
    fastclip.ts         Clipper wrapper + WGS84 local frame
    worker.ts           Web Worker entry
  rules/pho5.ts         zone พ.5, Reg. 33, Reg. 55 constants with articles
  rules/costs.ts        TAF 2569 cost bands, market data, assumptions
  finance/proforma.ts   pro-forma maths
  ui/finance.ts, ui/pitch.ts
```

## 2. Geometry kernel
- **Frame:** a local tangent plane at the site, with WGS84 meridional M and prime-vertical N radii. Metres are x = Δlon·N·cosφ·π/180 and y = Δlat·M·π/180. The scale error over ±1 km is below 1e‑5. Frames are cached per 0.01° cell, so every operation on a site shares one projection.
- **Why not turf for metrics:** `turf.area` uses a spherical equatorial radius, and `turf.distance` uses the mean radius. At 13.7° N they are about 0.6 % apart, and both differ from WGS84. That would make FAR wrong by 0.6 %. All engine metrics now go through the frame.
- **Clipper:** integer coordinates at 1 mm. Booleans use NonZero fill. Round offsets keep an arc tolerance of 1 cm. Results carry `properties._a` (their exact area), so nothing gets measured twice.

## 3. Allowed space (`analyseSite`)
1. **Front edges:** an edge fronts the road if both of its ends are within w/2 + 15 m of the road centreline.
2. **Setback per edge:**
   - High-rise: max(6 m from Reg. 33 ข้อ 4, the front line from Reg. 55 ข้อ 41).
   - Low-rise: the front line from ข้อ 41 on front edges, and 3 m on the others (ข้อ 50, walls with openings).
   - Buildable area = plot − ⋃ buffer(edgeᵢ, dᵢ). This is exact for concave plots, because it removes every point closer than dᵢ to edge i.
3. **Height plane (Reg. 55 ข้อ 44):** H(p) ≤ 2·(d_c(p) + w/2), where d_c is the distance to the road centreline. A floor with top h is allowed only where d_c ≥ r(h) = h/2 − w/2. Each slab is buildable − buffer(road, r).
   - **Exact shortcuts:** if r ≤ (nearest vertex distance − 3 m), the floor isn't cut, so the boolean is skipped. If r ≥ the farthest plot distance + 3 m, the floor is empty.
   - **Road clipping:** road points farther than the farthest plot vertex can't affect buffer ∩ plot, so the road is clipped to the plot's bounding box padded by that distance first.
4. **Rulebooks:** `high` (no height cap, FAR cap) and `low` (top < 23 m and floor area < 10,000 m²). Designs use `high` only if the road access check passes (Reg. 33 ข้อ 2).

## 4. Designs (`generateDesign`)
- Coverage cap:
  - High-rise: plot − max(OSR·maxGFA, open%·plot).
  - Low-rise: min(plot/1.3, plot − OSR·maxGFA), from Reg. 55 ข้อ 33 (open space ≥ 30 % of the largest floor).
- Base = the buildable area shrunk (by bisection to 1 cm) until its area ≤ the coverage cap.
- **Tower:** podium = base. Tower plate = base ∩ an oriented rectangle along the longest plot edge, with a 1.6:1 aspect ratio and area set by the plot-plate slider (auto = 35 % of the plot, clamped to 400–2,500 m²).
- **Slab:** base ∩ an oriented bar of the chosen depth.
- Floors stack until the floor-area cap, the height plane (each floor = parent clipped to the plane), the 23 m switch for low-rise, or a floor area under 15 m² stops them.

### Checks (`evaluate`)
Checks run independently of how the design was generated:
- use permitted
- FAR
- the plan's OSR
- open space (Reg. 33 or Reg. 55)
- setbacks (shape ⊆ buildable; uses the parent shortcut, which is sound because shape ⊆ parent)
- height plane (area of floor ∩ buffer)
- road width (10 m, or 18 m when floor area > 30,000 m²)
- frontage ≥ 12 m
- fire-access ring
- office road width

## 5. Pro-forma (`proforma`)
```
land        = plot/4 × THB per sq wah
hard        = GFA × rate(band(floors), spec) × (1 + 3 % per 5 floors above 35)
soft, cont  = hard × %
finance     = (land+hard+soft+cont) × debt% × rate × years × ½
marketing, tax (condo) = GDV × %
GDV condo   = GFA × saleable% × price;   GDV office = NLA × rent × 12 × occupancy / cap rate
residual L  = (GDV(1−m) − mkt − tax − nonLand(1+k)) / (1+k),  k = debt%·rate·years·½
break-even  = condo: (land+hard+soft+cont+fin)/(1−mkt%−tax%)/saleable;  office: TDC·cap/(NLA·12·occ)
```
All of these identities are unit-tested.

## 6. Worker protocol
- Request: `{ id, input: SiteInput, params: {tower, slab} }`.
- Response: `{ id, site, designs, ms } | { id, error }`.
- The main thread keeps one job in flight and one pending, and the newest pending job replaces older ones. `planeCache` is stripped before `postMessage`.

## 7. Rendering
| Layer | Type | Notes |
|---|---|---|
| `ctx` | fill-extrusion | Overture height, else floors × 3.2 m, else a size-based estimate. Colour ramp by height (can toggle to neutral). Buildings inside the plot are filtered out. |
| `roads-hit` | line | Invisible, 18 px wide hit target |
| `selroad-glow`, `selroad` | line | Blurred glow plus a dashed line |
| `buildable`, `front` | fill / line | Ground footprint, plot edge facing the road |
| `design` | fill-extrusion | Height = (top − 0.4)·g. g animates from 0 to 1 over 900 ms (cubic ease) on load, design switch and type switch. |
| `env` | fill-extrusion | Per-floor slabs, cyan, or pink where the height plane cuts |

Camera: fitBounds with a large top padding (pitched view), orbit by `setBearing` per rAF frame, and a 2D/3D toggle. There are no continuous animations, so the map can go idle and stays battery-friendly.
