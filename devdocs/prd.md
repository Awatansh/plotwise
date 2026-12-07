# PRD: Plotwise

## 1. Problem
A Bangkok developer looking at a plot wants to know what they can build, how big and tall it can be, and whether it makes money, before paying an architect. Today that takes:
- a land broker's guess
- an architect's massing study, which takes 2–4 weeks and costs ฿100k–300k
- a quantity surveyor's budget

The rules sit in separate Thai-language regulations: the Town Planning Act's zoning plan, plus Ministerial Regulations 33 and 55 under the Building Control Act. Most land screening is done by hand, by people who aren't architects.

## 2. Users
| Persona | Job to be done | Today |
|---|---|---|
| **Land acquisition manager** at a listed or mid-size developer | Screen 20–50 plots a month and kill the bad ones fast | Excel templates, calls to architects |
| **Land broker / agent** | Show a buyer what a plot is worth to them | Shows FAR × plot area, nothing more |
| **Family landowner** | Know whether to sell, joint-venture or develop | Asks a broker |
| **Lender / fund analyst** | Sanity-check a developer's feasibility | Re-models from scratch |

The primary user for the MVP is the land acquisition manager.

## 3. Value proposition
"Draw a plot and in under a second see the legal envelope, two compliant concepts and a bankable pro-forma. Every number links to its legal or market source."

What sets it apart:
- Rules are encoded as data with article citations, so the tool explains its numbers instead of guessing.
- Geometry runs on the real plot outline and real road, not on FAR × area.
- Finance is wired to the design, so moving a corner updates the margin.
- Output is a pitch-ready brief (Markdown or PDF) and a shareable link.

## 4. Scope
### MVP (built)
- Zone พ.5, condo and office, the 2013 Comprehensive Plan, Reg. 33 and Reg. 55.
- Plots of any shape, drawn on a map, among the real 3D context.
- Allowed space using setbacks per plot edge, the height plane from the road, and a high-rise/low-rise switch.
- Two parametric designs, each with a 9–10 item checklist.
- Pro-forma: Thai Appraisal Foundation 2569 costs, Knight Frank and Colliers 2026 market data, residual land value, break-even.
- Pitch one-pager, share link, PDF.

### Next (see [improvements.md](improvements.md))
- Every Bangkok zone, with the BMA zoning layer queried by point.
- Parking, EIA, airport height limits, local BMA ordinances, FAR bonuses (ข้อ 51–56).
- Unit mix, a phased cash-flow timeline and IRR, and sensitivity tables.
- Saved projects and team workspaces, plus exports to IFC/DXF for architects.

### Out of scope
Permit submission, structural design, and valuation reports signed by a licensed valuer.

## 5. Functional requirements
| ID | Requirement | Status |
|---|---|---|
| F1 | Draw or edit a plot polygon of any shape. Reject plots that self-intersect or are too small or too large. | ✅ |
| F2 | Pick the governing road automatically or by clicking one. Right-of-way width can be edited. | ✅ |
| F3 | Show the rules that apply, each with its article | ✅ |
| F4 | Show the allowed space in 3D, with each rule visibly shaping it | ✅ |
| F5 | ≥ 2 designs with a pass/fail checklist and editable parameters | ✅ |
| F6 | Live updates under 100 ms, with no reload | ✅ (median 28 ms) |
| F7 | Pro-forma with editable assumptions and sourced defaults | ✅ |
| F8 | Pitch brief: copy as Markdown, save as PDF, share link | ✅ |
| F9 | Works on a laptop and on a phone | ✅ |

## 6. Business model (hypothesis)
- **Free**: 3 plots a month, watermarked brief.
- **Pro** (฿2,900/month per seat): unlimited plots, unwatermarked PDF, saved projects, custom cost library.
- **Team / API** (from ฿25k/month): workspace, portfolio screening, REST/MCP API for brokers and banks.
- **Lead generation**: introduce users to architects and contractors at the "next steps" stage, for a referral fee.

Market size: Bangkok launches roughly 40–60k condo units a year (Knight Frank and Colliers 2025–26), spread across about 30 active listed developers. Each screens many plots for every one it buys.

## 7. Pitch narrative (for investors)
1. **Pain:** a plot decision costs ฿100k+ and 3 weeks, and most plots are rejected.
2. **Insight:** Thai building law is deterministic geometry. It can be encoded and computed in milliseconds.
3. **Product:** draw a plot, get the envelope, the designs and the pro-forma. Demo the Silom sample.
4. **Moat:** a rules corpus with citations across zones and cities, plus a cost and market data pipeline, plus workflow lock-in through saved portfolios.
5. **Go-to-market:** land teams at the top 30 developers, then brokers, then banks (via API).
6. **Expansion:** other Thai provinces (each has its own comprehensive plan), then Vietnam and Indonesia, which have similar code structures.

## 8. Risks
- Rule interpretation varies between district offices. Mitigation: show the article and the assumption, and let the user override.
- Data freshness: plans get revised (4th Bangkok revision around 2027). Rules are versioned data files.
- Liability: always labelled "concept feasibility, not a permit check".
