# Testing

```
cd app
npm test                 # vitest: engine, accuracy, finance, perf (20 tests)
npm run build && npm run preview   # serve dist
node verify.mjs          # Playwright KPI suite in headless Chrome (30 KPIs); screenshots go to ./shots
```

## Unit and accuracy tests (vitest)
| File | Covers |
|---|---|
| `engine/engine.test.ts` | Front-edge detection; 6 m inset; height-plane slabs; slabs stay inside the plot; designs within FAR and passing; a forced over-height design fails the plane check; a narrow road falls back to the low-rise rulebook; L-shaped plot; tiny plot |
| `engine/accuracy.test.ts` | **Exact** Reg. 55 check on every slab and floor vertex with a bent road (≤ 0.6 m); floors ⊆ buildable; GFA = Σ floors; rectangle against hand calculation |
| `engine/perf.test.ts` | Site + 2 designs < 150 ms |
| `finance/proforma.test.ts` | Land = plot/4 × price; TAF band selection; hand-checked condo case; Σ lines = TDC; residual land gives exactly the target margin; break-even gives zero profit; office NOI/cap; zero-floor-area safety |

## Playwright KPI suite (`app/verify.mjs`)
| ID | KPI |
|---|---|
| K1a / K1b | Loader shows, then hides within budget |
| K0 / K0b | Opens empty with the welcome card; choosing the sample hides it |
| K3a–d | Context buildings use the colour ramp and render; basemap buildings hidden; canvas paints |
| K4 | All overlays render |
| K5 | Summary headline; both sample designs PASS |
| K6 / K7 | Drag a corner; draw a new plot |
| K8 | Click another road |
| K9 / K10 | Office rules; road narrower than 10 m triggers the low-rise rulebook |
| K11 | Over-limit design fails FAR and the plane check and turns red |
| K12 / K13 | Low-rise allowed space; switch to design B |
| K14 / K14b | Median recompute; no long tasks while dragging |
| K18 / K19 | Pro-forma identities in the live app; editing an assumption recomputes |
| K20 | Pitch one-pager shows live numbers |
| K21 | Orbit rotates and toggles off |
| K22 | Hover tooltip shows building height |
| K23 | Colour toggle; rise animation ends at scale 1 |
| K2 | No console or page errors |
| K15 / K16 | Self-intersecting plot handled; garbage URL hash handled |
| K17 | Mobile at 390 px: no overflow, map visible |

A 4-minute watchdog makes the suite fail instead of hanging.
