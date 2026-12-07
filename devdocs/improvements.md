# Improvements and backlog

## Known limits (honest list)
| Area | Limit | Impact | Fix |
|---|---|---|---|
| Zone | พ.5 is assumed for the demo area. No zoning polygon is loaded. | A plot outside พ.5 gets the wrong rules | Query the BMA zoning layer (cityplangis) by point, or digitise it |
| Road width | Defaults by road class, not surveyed right-of-way | Setbacks, road access and the height plane shift | Add a BMA road right-of-way dataset; meanwhile the user edits it |
| Height plane | Uses one road. The two-road rules (ข้อ 45–46) aren't modelled. | Corner plots are conservative | Pick the governing road per ข้อ 45–46 |
| Context heights | 0.4 % measured, 31 % from floor counts, the rest estimated by size | Context looks plausible, not exact | Google 3D Tiles toggle, or LiDAR |
| Land price | Defaults to the official appraisal | Margin is optimistic (the UI warns) | Land comps feed |
| Not modelled | Parking, EIA, airport height, BMA local ordinances, FAR bonuses | Some schemes would fail in real review | Add them as rule data files |
| Finance | Single-period. No cash-flow timeline, IRR or unit mix. | Fine for screening, not for credit committee | Monthly cash flow, IRR/NPV, sensitivity grid |
| Browsers | Tested in Chrome (desktop and mobile emulation) | Safari or Firefox quirks unknown | Playwright WebKit/Firefox projects |

## Backlog (RICE-ordered)
1. **Zoning lookup by point.** It unlocks every Bangkok plot. *Reach high, impact high.*
2. **Saved projects and team workspace.** This is what converts users to paid.
3. **Sensitivity grid** (price × cost × land) in Financials, and **IRR** from a 36-month S-curve.
4. **Parking and EIA rules:** the next most common reasons a scheme fails.
5. **FAR bonus toggles** (ข้อ 52–53) with a visible gain in floor area.
6. **More typologies:** courtyard, twin towers, and podium-plus-two-towers.
7. **IFC/DXF export** for architects.
8. **Other provinces' comprehensive plans** (Chonburi, Phuket): same engine, new rule files.

## Performance history
| Change | Site + 2 designs (Node) |
|---|---|
| Baseline (turf booleans) | 436 ms |
| Exact skip of uncut floors, cache by parent shape, road clipped to reach | 330 ms |
| Height-plane cuts on Clipper | 150 ms |
| **All engine geometry on Clipper in a WGS84 frame** | **~63 ms**, and areas now accurate (turf's were about +0.6 %) |
