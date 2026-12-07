import { describe, expect, it } from 'vitest';
import { DEFAULT_FIN, proforma, type FinanceInputs } from './proforma';
import { bandFor } from '../rules/costs';

const base: FinanceInputs = { ...DEFAULT_FIN, type: 'condo', plotArea: 4000, gfa: 40000, floors: 30 };

describe('pro-forma maths', () => {
  it('land = plot / 4 m² per sq wah × price', () => {
    expect(proforma(base).land).toBe(1000 * 1_000_000);
  });

  it('picks the right TAF band and spec', () => {
    expect(bandFor('condo', 5).cost.mid).toBe(15000);
    expect(bandFor('condo', 6).cost.mid).toBe(19500);
    expect(bandFor('condo', 25).cost.mid).toBe(24900);
    expect(bandFor('condo', 30).cost.high).toBe(35400);
    expect(bandFor('office', 20).cost.mid).toBe(23100);
    expect(bandFor('condo', 36).premium).toBeCloseTo(0.03);
    expect(bandFor('condo', 45).premium).toBeCloseTo(0.06);
  });

  it('hand-checked condo case', () => {
    const p = proforma(base);
    expect(p.hard).toBe(40000 * 28000); // 1.12 bn
    expect(p.soft).toBeCloseTo(p.hard * 0.08);
    expect(p.gdv).toBeCloseTo(40000 * 0.75 * 236800); // 7.104 bn
    const sum = p.lines.reduce((s, l) => s + l.value, 0);
    expect(p.tdc).toBeCloseTo(sum, 3);
    expect(p.profit).toBeCloseTo(p.gdv - p.tdc, 3);
    expect(p.marginOnGdv).toBeCloseTo(p.profit / p.gdv, 9);
  });

  it('residual land gives exactly the target margin', () => {
    const p = proforma(base);
    const q = proforma({ ...base, landPricePerWah: (p.residualLand / base.plotArea) * 4 });
    expect(q.marginOnGdv).toBeCloseTo(base.targetMargin, 6);
  });

  it('break-even price gives zero profit', () => {
    const p = proforma(base);
    const q = proforma({ ...base, condoPrice: p.breakEvenPrice });
    expect(Math.abs(q.profit)).toBeLessThan(1);
  });

  it('office: value = NOI / cap rate; break-even rent zeroes profit', () => {
    const o: FinanceInputs = { ...base, type: 'office', floors: 20 };
    const p = proforma(o);
    const noi = 40000 * 0.8 * 957 * 12 * 0.76;
    expect(p.gdv).toBeCloseTo(noi / 0.065, 0);
    expect(p.yieldOnCost).toBeCloseTo(noi / p.tdc, 9);
    const q = proforma({ ...o, officeRent: p.breakEvenPrice });
    expect(Math.abs(q.profit)).toBeLessThan(1);
  });

  it('zero floor area does not divide by zero', () => {
    const p = proforma({ ...base, gfa: 0 });
    expect(Number.isFinite(p.marginOnCost)).toBe(true);
    expect(p.costPerSqmGfa).toBe(0);
  });
});
