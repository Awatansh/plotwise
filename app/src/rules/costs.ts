// Bangkok development cost & market data. Every default cites a source; anything else is labelled ASSUMPTION.
// Full notes: devdocs/research/costs.md

/** Thai Appraisal Foundation, construction cost table B.E. 2569 (materials priced June 2569 / 2026), Bangkok & vicinity.
 *  THB per m² of gross construction area. Includes materials, labour, contractor overhead & profit, VAT 7%.
 *  Excludes design, financing, project management, marketing, sheet piles. research/sources/thai-appraisal-cost-2569.jpg */
export const TAF_SOURCE = 'Thai Appraisal Foundation, construction cost table 2569 (June 2026)';
export type Spec = 'low' | 'mid' | 'high';
interface Band { maxFloors: number; row: number; label: string; cost: Record<Spec, number> }

export const RESIDENTIAL_BANDS: Band[] = [
  { maxFloors: 5, row: 19, label: 'Residential ≤ 5 floors (no lift)', cost: { low: 12300, mid: 15000, high: 17500 } },
  { maxFloors: 15, row: 20, label: 'Residential 6–15 floors', cost: { low: 14600, mid: 19500, high: 24200 } },
  { maxFloors: 25, row: 21, label: 'Residential 16–25 floors', cost: { low: 19400, mid: 24900, high: 31600 } },
  { maxFloors: 35, row: 22, label: 'Residential 26–35 floors', cost: { low: 22000, mid: 28000, high: 35400 } },
];
// Office rows give no "low" figure; we use mid × (low/mid ratio of the matching residential row). shortcut: derived, replace if TAF publishes one.
export const OFFICE_BANDS: Band[] = [
  { maxFloors: 6, row: 23, label: 'Office < 23 m', cost: { low: Math.round(19700 * 0.82), mid: 19700, high: 24500 } },
  { maxFloors: 20, row: 24, label: 'Office > 23 m, ≤ 20 floors', cost: { low: Math.round(23100 * 0.78), mid: 23100, high: 29300 } },
  { maxFloors: 35, row: 25, label: 'Office 21–35 floors', cost: { low: Math.round(29900 * 0.79), mid: 29900, high: 39500 } },
];
/** Beyond the table's top band (35 floors). ASSUMPTION: +3% per 5 floors above 35, reflecting taller-structure premiums. */
export const SUPERTALL_STEP = 0.03;

/** Market defaults. */
export const MARKET = {
  condoPrice: { value: 236800, unit: 'THB/m² saleable', src: 'Knight Frank Thailand, Bangkok Condominium Market Q1 2026: CBD average asking price' },
  officeRent: { value: 957, unit: 'THB/m²/month', src: 'Colliers Thailand, Bangkok Office Market Q2 2026: CBD average asking rent' },
  officeOccupancy: { value: 0.76, unit: 'share', src: 'Colliers Thailand, Bangkok Office Market Q2 2026: CBD occupancy' },
  landPrice: { value: 1_000_000, unit: 'THB/sq wah', src: 'Treasury Department appraisal 2026: Silom/Ploenchit exceed 1M THB/sq wah (official floor; market deals run higher)' },
} as const;

/** Development assumptions (editable in the app). All are ASSUMPTIONS, typical of Bangkok feasibility studies. */
export const ASSUME = {
  saleableRatio: 0.75, // condo: saleable / gross floor area
  netLettableRatio: 0.8, // office: NLA / GFA
  capRate: 0.065, // office capitalisation rate
  softCost: 0.08, // design, permits, PM, EIA: share of hard cost
  contingency: 0.05, // share of hard cost
  marketing: 0.04, // condo sales & marketing: share of GDV
  transferTax: 0.043, // condo: specific business tax 3.3% + seller half of 2% transfer fee
  debtShare: 0.6, // loan-to-cost
  interest: 0.065, // annual
  buildYears: 3,
  targetMargin: 0.2, // developer profit on GDV for residual land value
} as const;

export const SQM_PER_WAH = 4; // 1 square wah = 4 m² (exact)

export function bandFor(type: 'condo' | 'office', floors: number): Band & { premium: number } {
  const bands = type === 'condo' ? RESIDENTIAL_BANDS : OFFICE_BANDS;
  const b = bands.find((x) => floors <= x.maxFloors) ?? bands[bands.length - 1];
  const extra = Math.max(0, floors - 35);
  return { ...b, premium: Math.ceil(extra / 5) * SUPERTALL_STEP };
}
