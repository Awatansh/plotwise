# User interaction

## States
| State | Shown | Exit |
|---|---|---|
| Loading | Stacked-floor loader with stage labels (map, data, 3D, rules); Retry after 30 s | Map idle |
| Empty | Welcome card ("What can you build on this plot?"), greyed inputs, results placeholder | Try a sample plot, or Draw my own |
| Drawing | Orange tip chip ("click corners… Esc cancels") | Click the first corner, Esc, or Cancel |
| Evaluated | Summary card, tabs (Overview, Financials, Pitch), 3D layers, legend, map controls | Edits recompute live |
| Invalid | Red summary with the reason (self-intersecting, too small or large, no road) | Fix the plot |

## Primary flow
1. Click **Try a sample plot**. The camera flies to Silom, the design rises floor by floor (0.9 s), and the summary shows the maximum floor area, the maximum height, the buildable ground, pass/fail, and profit.
2. Drag an orange corner. Everything recomputes in about 30 ms. Drag a midpoint to add a corner.
3. Click another road, or type the surveyed right-of-way. The setbacks and height plane change.
4. Switch to office. The open-space rule drops to 10 % and the costs and revenue model change.
5. On a design card, click **Adjust design** to change the podium, plate, floors and step-back. The checklist turns red for the rule you break.
6. In **Financials**, edit land, price, spec and interest. The profit, residual land and break-even update.
7. In **Pitch**, use **Copy as Markdown**, **Save as PDF** or **Copy link**.

## Map interactions
| Input | Effect |
|---|---|
| Drag a corner or midpoint | Reshape the plot (Terra Draw select mode stays active) |
| Click a road | Make it the governing road (must be within 250 m) |
| Hover a building | Tooltip with height, floors, name, and "est." if the height is estimated |
| Hover a design floor | Floor number, area, top height |
| Orbit | Camera spins slowly (about 1 turn every 30 s). Any drag, wheel or touch stops it. |
| Recenter / 2D | Frame the plot / toggle the pitch between 0° and 58° |
| Legend | Collapsible. Includes the height colour ramp. |

## Accessibility
- Every control can be reached by keyboard. Design cards are `role=button` and respond to Enter. Focus rings use the accent colour.
- Live regions: the status line and the summary use `aria-live`. The loader is a `progressbar` with `aria-valuenow`.
- `prefers-reduced-motion` turns off the loader animation and the rise animation.
- Colour is never the only signal: checks show ✓/✕ and PASS/FAIL text.
- Below 1100 px the layout stacks into one column with the map on top, and there is no horizontal overflow at 390 px.
