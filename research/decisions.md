# Decisions log

Format: decision · alternative · why. Rows marked **PROPOSED** came from AI research. Confirm, change or reject each one, then make it yours.

| # | Decision | Alternative | Why | Status |
|---|---|---|---|---|
| 1 | Use the **2013 Bangkok Comprehensive Plan** | The 4th-revision draft | The 2013 plan is the one legally in force in Dec 2026. The draft is expected mid-2027 and faces a lawsuit. Design the rules as data so switching plans means a new file. | PROPOSED |
| 2 | Zone **พ.5** (red, commercial: main commercial centre) | ย.10 (brown, high-density residential), พ.4 | พ.5 has the highest FAR (10) and no restriction on residential use, and it sits in the CBD, where the surrounding real 3D buildings look dense and convincing. The binding constraints become the Building Control rules (6 m setback, slope from road width, 30 % open space). Those are the geometric rules that visibly shape the allowed space. | PROPOSED |
| 3 | Building type: **condo** first, then **office** as the second type | hotel | Office changes the open-space rule (10 % instead of 30 %, Reg. 33 ข้อ 6), so switching type visibly changes the result. Hotels add rules on room count. | PROPOSED |
| 4 | Road width = **right-of-way (เขตทาง)**. It's an editable input, pre-filled from data with a stated fallback. | Carriageway width from OSM lanes | The law uses right-of-way. OSM rarely has it. | PROPOSED |
| 5 | Use the **Reg. 33 six-metre setback** all round for buildings ≥ 23 m or ≥ 10,000 m², and Reg. 55 rules below that | Model only high-rise | Modelling both makes the threshold visible: the envelope jumps when you cross 23 m. | PROPOSED |
| 6 | Draw the height limit as a **true sloped plane** (three.js custom layer), or as **stepped slabs** | — | The law gives a continuous 2:1 slope. Slabs are simpler but approximate it. | OPEN: decide after Phase 2 |
| 7 | Open space = max(3 % GFA, 30 % plot) | Plan OSR only | The plan says OSR may never go below the Building Control minimum, and Reg. 33 ข้อ 6 sets 30 % of the plot for residential high-rises. | PROPOSED |
| 8 | FAR bonuses: **show but don't apply**, or apply only the affordable-housing one (ข้อ 52) | Apply all | Bonus eligibility depends on facts the tool can't know. | OPEN |
| 9 | Demo site inside พ.5 | — | It must be confirmed in the BMA "Check ผังเมือง กทม." app or the zoning map viewer. | OPEN (you, manual) |
