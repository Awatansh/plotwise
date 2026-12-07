# KPIs

## Product KPIs
| Tier | KPI | Definition | Target (6 months after launch) |
|---|---|---|---|
| North star | **Plots screened per week** | Distinct plots with a computed pro-forma | 2,000 |
| Activation | Time to first envelope | Landing to first allowed space shown | < 30 s (sample plot: < 5 s) |
| Activation | Draw completion | Sessions that start drawing and finish a plot | > 70 % |
| Engagement | Assumptions edited | Sessions that change at least one financial input | > 40 % |
| Value | Pitch exports | Markdown copies, PDFs and shared links per screened plot | > 25 % |
| Retention | W4 retention (Pro) | Pro seats active in week 4 | > 60 % |
| Revenue | Free → Pro conversion | Accounts that upgrade within 30 days | 5–8 % |
| Quality | Rule disputes | User reports of a wrong rule per 1,000 plots | < 2 |

Instrumentation plan: privacy-first events (`plot_drawn`, `envelope_shown`, `design_selected`, `assumption_changed`, `pitch_exported`, `link_shared`) using PostHog or Plausible. No plot geometry leaves the browser without consent.

## Engineering KPIs (enforced in CI)
| KPI | Budget | Current | Check |
|---|---|---|---|
| Engine compute (site + 2 designs, Node) | < 150 ms | ~63 ms | `perf.test.ts` |
| Live recompute in the browser (median, software GL) | < 300 ms | 28 ms | verify K14 |
| Main-thread long task while dragging | < 150 ms | 0 ms | verify K14b |
| Height-plane violation on any vertex | < 0.6 m | ✓ | `accuracy.test.ts` |
| Pro-forma identities (TDC = Σ lines, profit = GDV − TDC, residual and break-even exact) | exact | ✓ | `proforma.test.ts`, verify K18 |
| Console errors | 0 | 0 | verify K2 |
| Mobile overflow at 390 px | 0 px | 0 | verify K17 |
| Time until the app is interactive (loader hidden) | < 5 s | ~2.8 s | verify K1b |

The full list of 30 Playwright KPIs is in [testing.md](testing.md).
