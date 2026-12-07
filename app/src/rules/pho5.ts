// Rules as data. Every number cites its source article; see research/rules.md.
export const SOURCES = {
  plan: 'Bangkok Comprehensive Plan B.E. 2556 (2013), Ministerial Regulation, Royal Gazette 130/41ก',
  reg33: 'Ministerial Regulation No. 33 (B.E. 2535), Building Control Act',
  reg55: 'Ministerial Regulation No. 55 (B.E. 2543), Building Control Act',
} as const;

export type BuildingType = 'condo' | 'office';

export const ZONE = {
  code: 'พ.5',
  name: 'Commercial – main commercial centre (red)',
  far: { value: 10, src: 'plan', art: 'ข้อ 22 (1)' },
  osr: { value: 0.03, src: 'plan', art: 'ข้อ 22 (2)' },
  permeableShareOfOpen: { value: 0.5, src: 'plan', art: 'ข้อ 22 (2)' },
  // None of the 29 prohibited uses in ข้อ 22 is residential or office (office >10,000 m² needs road ≥12 m or 500 m of a rail station: ข้อ 22 (10)).
  allowed: { condo: true, office: true },
  officeLargeRoadMin: { value: 12, src: 'plan', art: 'ข้อ 22 (10)' },
} as const;

export const HIGH_RISE = {
  heightThreshold: { value: 23, src: 'reg33', art: 'ข้อ 1' },
  areaThreshold: { value: 10000, src: 'reg33', art: 'ข้อ 1' },
  setback: { value: 6, src: 'reg33', art: 'ข้อ 4' },
  fireRoad: { value: 6, src: 'reg33', art: 'ข้อ 3' },
  frontageMin: { value: 12, src: 'reg33', art: 'ข้อ 2' },
  roadMin: { value: 10, src: 'reg33', art: 'ข้อ 2' },
  roadMinLarge: { value: 18, largeArea: 30000, src: 'reg33', art: 'ข้อ 2' },
  far: { value: 10, src: 'reg33', art: 'ข้อ 5' },
  openSpace: { condo: 0.3, office: 0.1, src: 'reg33', art: 'ข้อ 6' },
} as const;

export const GENERAL = {
  heightPlaneRatio: { value: 2, src: 'reg55', art: 'ข้อ 44' },
  openSpaceOfLargestFloor: { condo: 0.3, office: 0.1, src: 'reg55', art: 'ข้อ 33' },
  sideOpenings: { upTo9: 2, upTo23: 3, src: 'reg55', art: 'ข้อ 50' },
  // ข้อ 41: building line from the road for buildings > 2 storeys / > 8 m
  frontLine: { src: 'reg55', art: 'ข้อ 41' },
} as const;

export const FLOOR_HEIGHT: Record<BuildingType, number> = { condo: 3.0, office: 4.0 };
export const PODIUM_FLOOR_HEIGHT = 4.5;

/** Reg. 55 ข้อ 41: required building line, as distance (m) from the road centreline. */
export function frontLineFromCentre(roadWidth: number): number {
  if (roadWidth < 6) return 3;
  if (roadWidth < 10) return 6;
  if (roadWidth <= 20) return roadWidth / 2 + roadWidth / 10;
  return roadWidth / 2 + 2;
}

/** Default right-of-way guess by road class; the user can override (shortcut: no RoW dataset found, replace if BMA publishes one). */
export const DEFAULT_ROW: Record<string, number> = {
  motorway: 40, trunk: 40, primary: 30, secondary: 20, tertiary: 16, residential: 10, unclassified: 10, service: 6, living_street: 6,
};
