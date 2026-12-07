import { ASSUME, MARKET, SQM_PER_WAH, bandFor, type Spec } from '../rules/costs';

export interface FinanceInputs {
  type: 'condo' | 'office';
  plotArea: number; // m²
  gfa: number; // m²
  floors: number;
  spec: Spec;
  landPricePerWah: number; // THB
  condoPrice: number; // THB/m² saleable
  officeRent: number; // THB/m²/month
  saleableRatio: number;
  softCost: number;
  contingency: number;
  marketing: number;
  transferTax: number;
  capRate: number;
  occupancy: number;
  netLettableRatio: number;
  debtShare: number;
  interest: number;
  buildYears: number;
  targetMargin: number;
}

export const DEFAULT_FIN: Omit<FinanceInputs, 'type' | 'plotArea' | 'gfa' | 'floors'> = {
  spec: 'mid',
  landPricePerWah: MARKET.landPrice.value,
  condoPrice: MARKET.condoPrice.value,
  officeRent: MARKET.officeRent.value,
  occupancy: MARKET.officeOccupancy.value,
  ...ASSUME,
};

export interface Line { key: string; label: string; value: number; note: string }

export interface Proforma {
  costRate: number; // THB/m² hard cost incl. supertall premium
  band: string;
  land: number; hard: number; soft: number; contingency: number; finance: number; marketing: number; taxes: number;
  tdc: number; // total development cost
  gdv: number; // gross development value
  profit: number;
  marginOnGdv: number; marginOnCost: number;
  residualLand: number; // land value at target margin
  breakEvenPrice: number; // condo: THB/m² saleable to break even; office: rent THB/m²/mo
  sellable: number; // m² saleable or NLA
  costPerSqmGfa: number;
  yieldOnCost: number | null; // office NOI / TDC
  lines: Line[];
}

/** Pure, deterministic pro-forma. Identities (tested): profit = gdv − tdc; tdc = Σ cost lines. */
export function proforma(i: FinanceInputs): Proforma {
  const b = bandFor(i.type, i.floors);
  const costRate = b.cost[i.spec] * (1 + b.premium);
  const land = (i.plotArea / SQM_PER_WAH) * i.landPricePerWah;
  const hard = i.gfa * costRate;
  const soft = hard * i.softCost;
  const contingency = hard * i.contingency;

  let gdv: number, sellable: number, noi = 0;
  if (i.type === 'condo') {
    sellable = i.gfa * i.saleableRatio;
    gdv = sellable * i.condoPrice;
  } else {
    sellable = i.gfa * i.netLettableRatio;
    noi = sellable * i.officeRent * 12 * i.occupancy;
    gdv = i.capRate > 0 ? noi / i.capRate : 0;
  }
  const marketing = i.type === 'condo' ? gdv * i.marketing : 0;
  const taxes = i.type === 'condo' ? gdv * i.transferTax : 0;
  // Interest on the debt share, drawn on average half the build period (S-curve approximation).
  const financeBase = land + hard + soft + contingency;
  const finance = financeBase * i.debtShare * i.interest * i.buildYears * 0.5;
  const tdc = land + hard + soft + contingency + finance + marketing + taxes;
  const profit = gdv - tdc;

  // Residual land L: the land price that leaves exactly the target margin m on GDV.
  // Finance = k·(L + nonLand), so gdv(1−m) = L(1+k) + nonLand(1+k) + marketing + taxes → solve for L.
  const k = i.debtShare * i.interest * i.buildYears * 0.5;
  const nonLand = hard + soft + contingency;
  const residualLand = (gdv * (1 - i.targetMargin) - marketing - taxes - nonLand * (1 + k)) / (1 + k);

  // Break-even: GDV that makes profit 0. Condo: marketing & taxes scale with GDV.
  let breakEvenPrice: number;
  if (i.type === 'condo') {
    const fixed = land + hard + soft + contingency + finance;
    const gdv0 = fixed / (1 - i.marketing - i.transferTax);
    breakEvenPrice = sellable > 0 ? gdv0 / sellable : 0;
  } else {
    const denom = sellable * 12 * i.occupancy;
    breakEvenPrice = denom > 0 ? (tdc * i.capRate) / denom : 0;
  }

  const lines: Line[] = [
    { key: 'land', label: 'Land', value: land, note: `${fmtN(i.plotArea / SQM_PER_WAH)} sq wah × ${fmtN(i.landPricePerWah)} THB` },
    { key: 'hard', label: 'Construction', value: hard, note: `${fmtN(i.gfa)} m² × ${fmtN(costRate)} THB/m² (${b.label}, ${i.spec}${b.premium ? `, +${Math.round(b.premium * 100)}% above 35 floors` : ''})` },
    { key: 'soft', label: 'Design, permits, PM', value: soft, note: `${pct(i.softCost)} of construction` },
    { key: 'cont', label: 'Contingency', value: contingency, note: `${pct(i.contingency)} of construction` },
    { key: 'fin', label: 'Finance', value: finance, note: `${pct(i.debtShare)} debt × ${pct(i.interest)} × ${i.buildYears} yr × ½ drawn` },
  ];
  if (i.type === 'condo') {
    lines.push({ key: 'mkt', label: 'Sales & marketing', value: marketing, note: `${pct(i.marketing)} of GDV` });
    lines.push({ key: 'tax', label: 'Business tax & transfer', value: taxes, note: `${pct(i.transferTax)} of GDV` });
  }

  return {
    costRate, band: b.label, land, hard, soft, contingency, finance, marketing, taxes, tdc, gdv, profit,
    marginOnGdv: gdv > 0 ? profit / gdv : 0, marginOnCost: tdc > 0 ? profit / tdc : 0,
    residualLand, breakEvenPrice, sellable, costPerSqmGfa: i.gfa > 0 ? tdc / i.gfa : 0,
    yieldOnCost: i.type === 'office' && tdc > 0 ? noi / tdc : null, lines,
  };
}

const fmtN = (n: number) => Math.round(n).toLocaleString('en-US');
const pct = (n: number) => `${+(n * 100).toFixed(1)}%`;
