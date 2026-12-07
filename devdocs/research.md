# Research summary

The full notes are in [`/research`](../research): `rules.md`, `notes.md`, `decisions.md`, `ai-misses.md`. The primary PDFs are in `research/sources/`.

## Legal (all read in the Thai primary text)
| Rule | Value | Source |
|---|---|---|
| Plan in force | Bangkok Comprehensive Plan B.E. 2556 (2013). The 4th revision is expected around mid-2027 and faces a lawsuit. | Royal Gazette 130/41ก; Nation, Feb 2026 |
| พ.5 FAR / OSR | 10 : 1 / ≥ 3 % of floor area; ≥ 50 % of open space permeable | Plan ข้อ 22 |
| FAR bonuses | +20 % for affordable housing (ข้อ 52) or public open space (ข้อ 53) | Plan ข้อ 51–53 |
| High-rise / extra-large | ≥ 23 m / ≥ 10,000 m² | Reg. 33 ข้อ 1 |
| Road access | ≥ 12 m frontage on a road ≥ 10 m wide (≥ 18 m if floor area > 30,000 m²) | Reg. 33 ข้อ 2 |
| Setback / fire road | 6 m from boundaries and the road / 6 m clear ring | Reg. 33 ข้อ 3–4 |
| Open space | 30 % of plot (residential), 10 % (other) | Reg. 33 ข้อ 6 |
| Height plane | H ≤ 2 × the horizontal distance to the far side of the road | Reg. 55 ข้อ 44–46 |
| Building line | By road width: 3 m or 6 m from the centreline, 1/10 of the width, or 2 m from the edge | Reg. 55 ข้อ 41 |

## Construction cost: Thai Appraisal Foundation, table 2569 (June 2026)
Figures are THB per m² of gross construction area, for Bangkok and the surrounding provinces. They include materials, labour, contractor overhead and profit, and 7 % VAT. They exclude design, finance, marketing and sheet piles. Source image: `research/sources/thai-appraisal-cost-2569.jpg`.

| Row | Type | Low | Mid | High |
|---|---|---|---|---|
| 19 | Residential ≤ 5 floors | 12,300 | 15,000 | 17,500 |
| 20 | Residential 6–15 floors | 14,600 | 19,500 | 24,200 |
| 21 | Residential 16–25 floors | 19,400 | 24,900 | 31,600 |
| 22 | Residential 26–35 floors | 22,000 | 28,000 | 35,400 |
| 23 | Office < 23 m | – | 19,700 | 24,500 |
| 24 | Office > 23 m, ≤ 20 floors | – | 23,100 | 29,300 |
| 25 | Office 21–35 floors | – | 29,900 | 39,500 |
| 28–30 | Parking: above ground / basement 1–2 / basement 3–4 | 11,700 | 12,400 / 20,500 / 32,700 | – |

Cross-check: Arcadis International Construction Costs 2025 ranks Bangkok at index 51 against Geneva at 224, which makes it one of the cheaper Asian cities and is consistent with these figures.

## Market
| Input | Value | Source |
|---|---|---|
| CBD condo asking price | THB 236,800/m² | Knight Frank Thailand, Bangkok Condominium Market Q1 2026 |
| (cross-check) | THB 247,500/m² | Colliers Thailand, Q2 2026 |
| CBD office rent / occupancy | THB 957/m²/month / 76 % | Colliers Thailand, Bangkok Office Market Q2 2026 |
| Grade A rent (cross-check) | THB 943/m²/month (Q4 2025) | Cushman & Wakefield |
| Land, Silom | Official appraisal > 1M THB/sq wah. Siam Square market 3.8–4M THB/sq wah. | Treasury Department 2026 (news reports), AREA via press |

## Assumptions (editable, labelled in the UI)
| Assumption | Value |
|---|---|
| Saleable / GFA | 75 % |
| NLA / GFA | 80 % |
| Cap rate | 6.5 % |
| Soft costs | 8 % |
| Contingency | 5 % |
| Marketing | 4 % |
| Specific business tax 3.3 % + half the transfer fee | 4.3 % of GDV |
| Debt | 60 % at 6.5 % over 3 years, ½ drawn |
| Supertall premium | +3 % per 5 floors above 35 |
| Target margin (for residual land value) | 20 % |
