// Bangkok พ.3 (Por 3) zone rules — Bangkok Comprehensive Plan B.E. 2556,
// BMA Building Control Ordinance B.E. 2544, MR 55 B.E. 2543.
// Sources: see research/RESEARCH.md. All functions are pure.

const FLOOR_H = 3.2; // m, typical floor-to-floor for concept massing

const ZONE = {
  code: 'พ.3',
  name: 'Por 3 — commercial / city-centre zone (red)',
  far: 7.0,          // plan MR cl. 20: FAR ≤ 7:1
  osr: 4.5,          // plan MR cl. 20: OSR ≥ 4.5% of total floor area
  osrPlanted: 0.5,   // ≥50% of open space permeable / planted
  farBonusMax: 0.20, // plan MR cl. 57: combined bonus ≤ +20%
};

// Road setback from the PLOT EDGE adjoining the road, BMA Ordinance cl. 50
// (= MR 55 cl. 41). w = legal road width (เขตทาง) in metres.
// The law measures some cases from the road centreline; converting:
//   centreline distance c from plot edge = c - w/2.
function roadSetback(w) {
  if (w < 6)  return Math.max(0, 3 - w / 2); // 3 m from centreline (all buildings)
  if (w < 10) return Math.max(0, 6 - w / 2); // 6 m from centreline (>2 floors / large / commercial)
  if (w <= 20) return w / 10;                // 1/10 of road width from road edge
  return 2;                                  // 2 m from road edge
}

// Height envelope: height at any point ≤ 2 × horizontal distance to the FAR
// edge of the nearest public road (Ordinance cl. 49 = MR 55 cl. 44).
// For a point whose perpendicular distance from the plot-side road edge is d:
//   hMax(d, w) = 2 * (d + w)
function heightLimitAt(distanceToPlotEdge, roadWidth) {
  return 2 * (distanceToPlotEdge + roadWidth);
}

// Use-gates from plan MR cl. 20 (พ.3): larger uses need wider roads or
// transit proximity (≤ 500 m from a mass-transit station platform edge).
// thresholds: [ [gfaLimit, requiredRoadWidth], ... ] checked in order.
const USE_GATES = {
  condo:  { label: 'Condo / apartment (อาคารอยู่อาศัยรวม)', metric: 'gfa',
            gates: [[5000, 16], [10000, 30]], residential: true },
  office: { label: 'Office (สำนักงาน)', metric: 'gfa',
            gates: [[5000, 16], [10000, 30]], residential: false },
  retail: { label: 'Retail (การประกอบพาณิชยกรรม)', metric: 'gfa',
            gates: [[5000, 12], [10000, 30]], residential: false },
  hotel:  { label: 'Hotel (โรงแรม)', metric: 'rooms',
            gates: [[80, 16]], residential: false },
};

// Open space required (m²) = stricter of:
//  - plan MR cl. 20: OSR% × GFA
//  - BMA Ordinance cl. 52: 30% (residential) / 10% (non-residential) of PLOT area
//  - MR 55 cl. 33: 30% / 10% of the LARGEST floor plate
function openSpaceRequired({ buildingType, plotArea, gfa, largestFloor }) {
  const residential = USE_GATES[buildingType].residential;
  const pct = residential ? 0.30 : 0.10;
  const parts = {
    osr: (ZONE.osr / 100) * gfa,
    plot: pct * plotArea,
    floor: pct * (largestFloor || 0),
  };
  return { value: Math.max(parts.osr, parts.plot, parts.floor), parts, pct };
}

// GFA cap from FAR (with optional +20% bonus, plan cl. 51–57)
function gfaCap(plotArea, bonus) {
  return ZONE.far * (bonus ? 1 + ZONE.farBonusMax : 1) * plotArea;
}

// Evaluate the road-width / transit use gate for a given GFA (or rooms).
// Returns { pass, requiredWidth, basis }
function useGate(buildingType, amount, roadWidthMax, nearTransit) {
  const def = USE_GATES[buildingType];
  let required = 0;
  for (const [limit, width] of def.gates) {
    if (amount > limit) required = width;
  }
  if (!required) return { pass: true, requiredWidth: 0 };
  const pass = nearTransit || roadWidthMax >= required;
  return { pass, requiredWidth: required };
}

// Thai units: 1 rai = 1600 m², 1 ngan = 400 m², 1 sq.wa = 4 m²
function toRaiNganWa(m2) {
  let wa = m2 / 4;
  const rai = Math.floor(wa / 400); wa -= rai * 400;
  const ngan = Math.floor(wa / 100); wa -= ngan * 100;
  return `${rai}-${ngan}-${wa.toFixed(1)}`;
}

const fmt = (n, d = 0) => Number(n).toLocaleString('en-US', { maximumFractionDigits: d, minimumFractionDigits: d });
