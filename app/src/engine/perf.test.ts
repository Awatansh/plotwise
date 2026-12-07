import { it, expect } from 'vitest';
import * as turf from '@turf/turf';
import { analyseSite } from './envelope';
import { DEFAULT_PARAMS, generateDesign } from './designs';

// Demo plot on Silom Road (same as the app). Guards the live-update budget.
const plot = turf.polygon([[[100.5304791, 13.7271455], [100.5310028, 13.7273246], [100.5309004, 13.7277207], [100.530626, 13.7278855], [100.5303126, 13.7277209], [100.5304791, 13.7271455]]]);
const road = turf.lineString([[100.5296, 13.72675], [100.5307093, 13.7271284], [100.5308336, 13.7271709], [100.5320, 13.72757]]);

it('site + both designs compute within 400 ms (node, regression guard)', () => {
  analyseSite({ plot, road, roadWidth: 20, type: 'condo' }); // warm-up
  const t0 = performance.now();
  const s = analyseSite({ plot, road, roadWidth: 20, type: 'condo' });
  const t1 = performance.now();
  generateDesign(s, DEFAULT_PARAMS.tower); generateDesign(s, DEFAULT_PARAMS.slab);
  const t2 = performance.now();
  console.log(`analyse ${(t1 - t0).toFixed(0)} ms, designs ${(t2 - t1).toFixed(0)} ms`);
  expect(t2 - t0).toBeLessThan(400);
});
