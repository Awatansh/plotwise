# Research notes (Phase 1)

## 1.1 Legal structure (done)
- **Zoning:** the Bangkok Comprehensive Plan B.E. 2556 (Ministerial Regulation under the Town Planning Act B.E. 2518). It sets the colour zones, FAR and OSR per zone, the uses each zone bans, and the FAR bonuses (ข้อ 51–56). A local copy is in `sources/mr56-bma.pdf` (82 pages, with an outline by article).
- **Building form:** the Building Control Act B.E. 2522 and its Ministerial Regulations:
  - Reg. 55 (B.E. 2543): general rules. Open space (ข้อ 33), building lines from roads (ข้อ 41), height vs road (ข้อ 44–46), distances to boundaries (ข้อ 48–51).
  - Reg. 33 (B.E. 2535): high-rise (≥ 23 m) and extra-large (≥ 10,000 m²) buildings. Road access (ข้อ 2), fire road (ข้อ 3), 6 m setback (ข้อ 4), FAR 10 (ข้อ 5), open space 30 % / 10 % (ข้อ 6).
- **Still to check:** the BMA building control ordinance for local special areas, and parking rules.

The rule table with articles is in `rules.md`.

## 1.2 Zone (proposed: พ.5)
- พ.5 areas are the CBD (Silom, Sathorn, Ploenchit/Ratchaprasong, Asok/Sukhumvit core, Rama IV parts). **[YOU]** Confirm a demo plot is actually in พ.5. The BMA site (cityplangis.bangkok.go.th) blocked automated access from here, so open one of these in a browser:
  - the app "Check ผังเมือง กทม." (Play Store / App Store), or
  - https://cityplangis.bangkok.go.th/cpdPortal/index.php/map-download/ (district maps, 2013 plan, updated 16 Aug 2561)
- **Zone boundary GeoJSON:** no public GIS download was found. Fallback: trace the พ.5 block around the demo site by hand from the district map, ship it as `zone.geojson`, and say so in the one-pager.

## 1.4 Site data
- The OSM Overpass check failed: the public server was at capacity and the mirrors were broken. Retry later, or use:
  - **Overture Explorer** (https://explore.overturemaps.org) → draw a box around the demo site → download buildings as GeoJSON. Check what share has `height` or `num_floors`.
  - **OSM via Geofabrik** Thailand extract (large), or retry Overpass at a quiet hour.
- Road right-of-way widths: OSM `width` is rare. Plan: pre-fill by road class (e.g. a primary arterial such as Sukhumvit or Rama IV ≈ 30 m+, a soi ≈ 6–12 m) and let the user edit it. **[VERIFY]** the right-of-way of the demo road from a BMA source if one exists.

## Key insights for the one-pager (your words later)
- In พ.5 the plan's FAR cap isn't what shapes the building. The Building Control rules are: the 6 m ring, the 2:1 slope from the far side of the road, and 70 % maximum coverage.
- At full FAR the plan's OSR (3 % × 10 = 30 % of the plot) and Reg. 33's 30 % open space give exactly the same number. Below full FAR, Reg. 33 governs.
- Road width matters twice. It gates whether a large building is allowed at all (≥ 10 m, or ≥ 18 m above 30,000 m²), and it sets how fast the height limit grows.
- Crossing 23 m or 10,000 m² switches to a different rulebook (Reg. 33), so the envelope jumps at the threshold.
