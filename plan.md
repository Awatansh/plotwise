# Build plan: Bangkok plot feasibility tool (General Machines assignment)

- **Clock:** started 2026-12-06 10:52 UTC (16:22 IST). **Deadline 2026-12-08 10:52 UTC (16:22 IST)**.
- **Hard stop for building:** 2026-12-08 06:00 UTC (11:30 IST). After that, only the doc, the deploy and the submission.
- **Brief:** `BRIEF.md`. The access key lives in `~\.gm\assignment.txt` and must never be committed.

Items marked **[VERIFY]** are working guesses. Check each one against a primary source before relying on it, and log what you found in `research/notes.md`.

---

## 0. Ground rules for the whole 48 hours

1. **Transcripts:** this session is transcript #1. Export it now, and again at the end of research. Keep research and planning sessions separate from coding sessions, because the brief wants only the research and planning ones.
2. **AI-miss log:** keep `research/ai-misses.md`. Every time an AI claim turns out wrong or unsourced, write down the claim, how you caught it, and what the source actually says. Part 4 of the submission is built from this file.
3. **Decision log:** keep `research/decisions.md`, one line per call: what you chose, what the alternative was, and why. Parts 3 and 5 of the submission come from it.
4. **Commit and deploy early:** commit every working step. Deploy from hour ~10 onward so a live link always exists.
5. **Write the one-pager yourself.** The brief forbids agent-authored write-ups.

---

## Phase 1: Research (H0 to H8)

The output of this phase is `research/rules.md`: a table of every rule, with its value, its source document, the article number, and a note where the meaning is unclear.

### 1.1 Learn the legal structure (H0 to H2)
Find out which documents govern what you can build on a Bangkok plot:
- [ ] **Bangkok Comprehensive Plan (ผังเมืองรวมกรุงเทพมหานคร), B.E. 2556 / 2013**, a Ministerial Regulation under the Town Planning Act. It sets land-use zones with colour codes and, per zone, the FAR (อัตราส่วนพื้นที่อาคารรวมต่อพื้นที่ดิน) and the OSR (อัตราส่วนของที่ว่างต่อพื้นที่อาคารรวม). **[VERIFY]** whether the 4th revision draft has replaced it by Dec 2026. Use whichever is in force and state the choice.
- [ ] **Building Control Act B.E. 2522 (1979)** and its Ministerial Regulations. **[VERIFY]** which regulation covers what:
  - Reg. 55 (B.E. 2543): general setbacks, open-space percentage, the height limit relative to road width (likely "height ≤ 2 × distance to the far side of the road"), and window or opening distances to the boundary.
  - Reg. 33 (B.E. 2535) and its amendments: high-rise buildings (≥ 23 m) and extra-large buildings (≥ 10,000 m²). These set the minimum width of the road the plot faces, the open space around the building and fire access.
- [ ] **Bangkok Building Control Ordinance (ข้อบัญญัติกรุงเทพมหานคร ควบคุมอาคาร)**: local additions.
- [ ] **Parking rules** for condos: spaces per unit or per m². **[VERIFY]** which regulation sets them. Keep this optional if time runs short.
- [ ] **FAR bonuses** in the 2013 plan (affordable housing, public open space, near mass transit). **[VERIFY]** Mention them in the tool, and implement at most one.

Sources to search:
- The Department of Public Works and Town & Country Planning (DPT, กรมโยธาธิการและผังเมือง) site
- BMA City Planning Department (สำนักการวางผังและพัฒนาเมือง) and its zoning map viewer
- The Royal Gazette (ราชกิจจานุเบกษา) for the original texts
- Secondary summaries from Thai law firms (Baker McKenzie, Tilleke & Gibbins, DLA) and developer blogs. Use these only to find the article numbers, then cite the primary text.

How to handle Thai: put the PDFs through an LLM or Google Translate. Then check every number against the original Thai table yourself. Thai digits and B.E. years are an easy place for the AI to slip, so log any slip in `ai-misses.md`.

### 1.2 Pick the zone (H2 to H3)
- [ ] Choose **one high-density zone where condos are allowed**. Candidates **[VERIFY]**: พ.5 (red, commercial, CBD-level FAR), ย.8 to ย.10 (brown, high-density residential). Pick one with high-rise condos nearby, so the real-site 3D context looks convincing.
- [ ] Pick a **demo site** inside that zone: an empty or low-rise plot next to a road whose width you can confirm, such as Sukhumvit, Rama IV or Ratchadaphisek. Capture the plot and road outlines.
- [ ] Get the zone boundary as GeoJSON. Options: digitise it from the BMA map viewer, take it from a GIS layer if one is published **[VERIFY]**, or draw it by hand and write that down as a limit.
- [ ] Record the decision and the reason in `decisions.md`.

### 1.3 Pull out the rules for that zone (H3 to H6)
For each rule, record its value, the source and article, its inputs and its effect on the allowed space:

| Rule | What it controls | Depends on |
|---|---|---|
| FAR | Maximum total floor area = FAR × plot area | zone, bonuses |
| OSR | Minimum open space = OSR × total floor area | zone |
| Minimum open space % of the plot | Maximum footprint | building type and size |
| Front setback | Distance from the road edge or road centreline **[VERIFY which]** | road width |
| Side and rear setbacks | Depend on openings and on height | height, windows |
| Height vs road width | A sloped or stepped height limit from the road | distance to the far side of the road |
| High-rise threshold | Rules that switch on at ≥ 23 m | height |
| Extra-large threshold | Rules that switch on at ≥ 10,000 m² of floor area | total floor area |
| Minimum width of the fronting road | Whether a high-rise or extra-large building is allowed at all | road width |
| Open space around a high-rise | A clear strip around the building **[VERIFY width]** | height |
| Use permitted in the zone | Whether a condo is allowed | zone, size |

- [ ] Write down every unclear point and the call you made. Examples: what counts as "road width" (the legal right-of-way or the surveyed width), whether basements count toward FAR, and whether balconies count toward floor area. These are what the "Thinking" score looks at.

### 1.4 Research the site data (H6 to H7)
- [ ] Download **Overture buildings** for a bounding box of about 1.5 km around the demo site (Overture Explorer, then GeoJSON). Check how many buildings have `height` or `num_floors`.
- [ ] Pull **OSM** buildings and roads for the same box through Overpass. Compare the counts and height coverage with Overture.
- [ ] Look up road widths: the OSM `width` and `lanes` tags, and the BMA road widths **[VERIFY]** if a source exists. Decide the fallback: lanes × 3.5 m, plus a manual override in the UI.
- [ ] Choose the height fallback for context buildings (for example floors × 3.2 m, or a default by class). Log it.

### 1.5 Confirm the stack (H7 to H8)
From the earlier research:
- [ ] **Map:** MapLibre GL JS with the OpenFreeMap basemap (free, no key).
- [ ] **Context buildings:** a pre-baked Overture/OSM GeoJSON file for the bounding box, served as a static asset (or PMTiles if it grows past ~10 MB).
- [ ] **Drawing:** Terra Draw (`maplibre-gl-terradraw`).
- [ ] **Geometry:** Turf.js for area and buffers. Use `clipper2-js` or your own code for per-edge offsets.
- [ ] **3D for the allowed space and designs:** MapLibre `fill-extrusion` stacked slabs for flat-topped volumes. Add a three.js custom layer only if the height-vs-road rule needs a true slope.
- [ ] **Optional:** a toggle for Google Photorealistic 3D Tiles (1,000 free requests a month, needs billing). This comes last.
- [ ] **App:** Vite + TypeScript, plus React or plain TS. One static site on Vercel or Cloudflare Pages.
- [ ] Export transcript #2 (research) now.

---

## Phase 2: Skeleton and site (H8 to H14)

### 2.1 Scaffold (H8 to H9)
- [ ] `npm create vite@latest app -- --template react-ts` (or vanilla-ts). Add maplibre-gl, @turf/turf, terra-draw and maplibre-gl-terradraw.
- [ ] Layout: map in the main area, an inputs panel on the left, a results panel on the right (rules, floor areas, designs, checklists).
- [ ] Deploy the empty app to Vercel and get the live URL now.
- [ ] Create a public GitHub repo, push, and connect auto-deploy.

### 2.2 Real site in 3D (H9 to H12)
- [ ] Load the OpenFreeMap style with pitch and bearing enabled, centred on the demo site.
- [ ] Add the context-buildings GeoJSON as a `fill-extrusion` layer, using the height fallback. Hide the basemap's own buildings to avoid doubled buildings.
- [ ] Draw roads from OSM with their widths. Make roads clickable to select "the road the plot faces".
- [ ] Draw the zone boundary as an outline. Warn when the plot falls outside it.

### 2.3 Plot input (H12 to H14)
- [ ] Terra Draw polygon mode. The user draws the plot, and vertices stay editable afterwards.
- [ ] A preset "demo plot" button, so judges get a working state in one click.
- [ ] Validate the plot: no self-intersections (`turf.kinks`), minimum area, inside the zone.
- [ ] Find the edge or edges facing the road automatically: the plot edges within X m of the chosen road, roughly parallel to it. Allow a manual override by clicking an edge.
- [ ] Inputs: road width (filled from data, editable) and building type (condo, plus one or two more such as office or hotel if the rules differ **[VERIFY]**).

---

## Phase 3: Rules engine and allowed space (H14 to H26)

The most important part. The scores for accuracy and "each rule visibly changes it" come from here.

### 3.1 Rules as data (H14 to H16)
- [ ] `src/rules/zone-<code>.ts`: typed constants with a source and article for each rule, taken from `research/rules.md`. No magic numbers in the code.
- [ ] `src/rules/engine.ts`: a pure function `(plot, road, buildingType) → { rules[], envelope, limits }`. No map code inside it, so it can be unit-tested.

### 3.2 Envelope geometry (H16 to H22)
Step by step, each step a separate layer that can be toggled on the map:
1. **Plot polygon** in a local metric projection. Project around the plot centroid. Don't compute in degrees.
2. **Setbacks per edge:** offset the road edge by the front setback and the other edges by the side/rear setback. Intersect with the plot. The result is the **buildable footprint**, following the real outline.
3. **Height limit vs road width:** compute the height limit as a function of distance from the far side of the road. Represent it as stepped slabs (for example every 3 m of floor height), each slab clipped to the region where that height is allowed. The other option is a three.js sloped plane. Decide in Phase 1, and record the decision.
4. **Zone height cap** if one exists, plus the high-rise switch: crossing 23 m triggers extra setbacks or open space, so the envelope changes when it applies.
5. **Floor-area cap:** FAR × plot area. This doesn't change the shape. It limits how much of the envelope can be filled.
6. **Open-space limits:** OSR × total floor area, and minimum open space % of the plot. Together these set the maximum footprint.
- [ ] Render the envelope as a translucent volume. Use one colour per rule so the user sees which rule cut where, plus a legend and a "show which rule cut this" toggle.

### 3.3 Numbers that add up (H22 to H24)
- [ ] The results panel shows: plot area, maximum floor area, minimum open space, maximum footprint, maximum height, the binding constraint (which rule limits the design), and the efficiency ratio.
- [ ] Every figure is shown with its formula on hover, for example "FAR 8 × 1,240 m² = 9,920 m²".

### 3.4 Tests (H24 to H26)
- [ ] Vitest unit tests on the engine: a rectangular plot checked by hand, an L-shaped plot, a triangular plot, a concave plot, a tiny plot (the envelope is empty, and the tool must handle it), and a plot crossing 23 m or 10,000 m².
- [ ] Property check: the footprint must lie inside the plot, floor area ≤ the FAR cap, and open space ≥ the OSR requirement.

---

## Phase 4: Concept designs and checklists (H26 to H34)

### 4.1 Design generator (H26 to H31)
At least two typologies, created from the envelope:
- [ ] **Tower on podium:** a podium covering up to the maximum footprint for N floors, with a tower footprint inset inside it, built up until FAR or height runs out.
- [ ] **Slab or bar block:** a long thin block along the longest buildable axis, more floors, a smaller footprint.
- [ ] Optional third: a **courtyard or U-shape** for wide plots.
- [ ] Each design comes as floors (footprint polygon × floor height) and reports gross floor area, the number of floors, its height, its footprint and its open space. **[VERIFY]** whether you can estimate a condo unit count from saleable area (for example 75 to 80 % efficiency, with a typical unit size). Label any estimate as an estimate.

### 4.2 Pass/fail checklist (H31 to H33)
- [ ] For each design, run every rule from `rules.md`: FAR, OSR, open-space %, each setback, height vs road, high-rise and extra-large triggers, road-width minimum, and use permitted. Show ✅/❌ with the actual value against the limit.
- [ ] Add a stress test: if a designer drags the floor count past the limit, the design must turn ❌ for the right rule.

### 4.3 Design UI (H33 to H34)
- [ ] Design cards with a thumbnail, key numbers and the checklist. Clicking a card shows that design in 3D inside the translucent envelope.
- [ ] Sliders per design (floors, tower inset), updating live.

---

## Phase 5: Live updates and performance (H34 to H38)

- [ ] One state store: plot, road, building type and design parameters. Recompute on every change, debounced to about 50 ms while vertices are dragged.
- [ ] Update GeoJSON sources with `setData`. Never rebuild layers, never reload the page.
- [ ] Profile on a mid-range laptop with Chrome's Performance panel. Target 60 fps while panning and < 50 ms per recompute. If the context buildings are slow, simplify their geometry and limit the bounding box.
- [ ] Store the state in the URL hash so a link reproduces the exact plot. That helps the judges and the demo.

---

## Phase 6: Make it client-ready and break-proof (H38 to H43)

- [ ] Visual polish: a consistent palette, readable labels, units everywhere (m, m², floors), and a loading state.
- [ ] Rules panel: each rule shows its value, a one-line plain-English explanation, the source document and article, plus a link.
- [ ] An assumptions panel: road-width source, height fallback, which plan version is used, and anything not modelled.
- [ ] **Try to break it**, since the judges will:
  - self-intersecting plots
  - zero-area plots
  - plots with 100+ vertices
  - plots outside the zone
  - plots with no road edge
  - an envelope with no buildable area
  - extreme road widths
  - fast dragging
  - mobile screen sizes
  - Safari and Firefox
- [ ] Every failure shows a clear message. No blank map and no console crash.
- [ ] Optional if time is left: Google Photorealistic 3D toggle.

---

## Phase 7: Submission (H43 to H47, finishing by 2026-12-08 ~09:30 UTC)

### 7.1 Doc (Google Doc, shared as "anyone with the link can view")
Seven parts in this order:
1. **Live link:** the Vercel URL. Test it in a private window.
2. **Repo:** the public GitHub URL, with a README covering how to run it, the data sources and attribution (© OpenStreetMap contributors, Overture, OpenFreeMap).
3. **One-pager (write it yourself)**, under the four headings from the brief:
   - What you understood
   - What you did, and why
   - Technical decisions, and why: the stack, how the allowed space is worked out, where the site data comes from, how it stays smooth
   - What's still wrong, and what's next
4. **Transcripts:** two or three raw links, starting with this session (MCP plus starting the clock), then research and planning. Above them, a short note from `ai-misses.md`.
5. **Setup:** six short answers with real tools and numbers.
6. **Best project:** one link, plus a line on which parts were yours.
7. **About you:** a short intro, plus the résumé, LinkedIn and GitHub links (already in `~\.gm\applicant.json`), and other projects.

### 7.2 Submit
- [ ] Call `time_left` first.
- [ ] Call `submit_application` with the fields in `~\.gm\applicant.json` plus `access_key`, `doc_url`, `live_url` and `repo_url`. The server opens all four links and rejects any that need a sign-in.
- [ ] Save the receipt ID, then call `check_submission`.
- [ ] Resubmitting is allowed until the deadline, and the latest submission counts. Submit by H44, then improve and resubmit if needed.

---

## Cut list, in order, if behind schedule
1. Google Photorealistic toggle
2. Third design typology
3. FAR bonus
4. Parking
5. Extra building types beyond condo
6. Sloped plane (fall back to stepped slabs)
7. URL state

Never cut:
- accurate envelope on any plot shape
- real site context
- live updates
- two designs with checklists
- the doc and the submission

## Repo layout
```
gm/
  BRIEF.md  plan.md  README.md
  research/  notes.md  rules.md  decisions.md  ai-misses.md  sources/ (PDFs)
  data/      raw downloads + build script (Overture/OSM → app/public/site.geojson)
  app/       Vite app
    src/rules/      zone constants + engine (pure, tested)
    src/geometry/   projection, offsets, envelope, designs
    src/map/        MapLibre layers, Terra Draw
    src/ui/         panels, cards, checklist
```
