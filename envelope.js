// Envelope + concept-design geometry. Depends on turf (global) and rules.js.
// All linear units are metres; coordinates are WGS84 lon/lat.

const MAX_LEVELS = 80;

function plotRing(plot) { return plot.geometry.coordinates[0]; }

function edgeLine(plot, i) {
  const r = plotRing(plot);
  return turf.lineString([r[i], r[i + 1]]);
}

function tryErode(poly, d) {
  if (d <= 0) return poly;
  try { return turf.buffer(poly, -d, { units: 'meters' }); } catch (e) { return null; }
}

function diff(a, b) {
  if (!a || !b) return a;
  try { return turf.difference(turf.featureCollection([a, b])); } catch (e) { return a; }
}
function unionAll(polys) {
  let acc = null;
  for (const p of polys) {
    if (!p) continue;
    if (!acc) { acc = p; continue; }
    try { acc = turf.union(turf.featureCollection([acc, p])); } catch (e) { /* keep acc */ }
  }
  return acc;
}
function inter(a, b) {
  if (!a || !b) return null;
  try { return turf.intersect(turf.featureCollection([a, b])); } catch (e) { return null; }
}
function area(poly) { return poly ? turf.area(poly) : 0; }

// Does polygon `inner` fit inside `region`? (tolerance in m²)
function fitsInside(inner, region, tol = 0.5) {
  if (!inner || !region) return false;
  const d = diff(inner, region);
  return area(d) <= tol;
}

// ---- Footprint: plot minus road-setback strips along frontage edges ----
function computeFootprint(plot, frontages) {
  let fp = plot;
  const strips = [];
  for (const f of frontages) {
    const sb = roadSetback(f.width);
    if (sb <= 0.01) continue;
    const strip = inter(plot, turf.buffer(edgeLine(plot, f.edge), sb + 0.01, { units: 'meters' }));
    if (strip) { strips.push(strip); fp = diff(fp, strip); }
  }
  return { footprint: fp, strips, setbacks: frontages.map(f => ({ edge: f.edge, width: f.width, setback: roadSetback(f.width) })) };
}

// ---- Region where a building may reach the TOP of floor `level` ----
// h = level * FLOOR_H must satisfy h ≤ 2 × (dist to plot edge + road width)
// for at least one frontage: dist ≥ h/2 − w.
function regionAtLevel(footprint, plot, frontages, level) {
  const h = level * FLOOR_H;
  const parts = [];
  for (const f of frontages) {
    const need = h / 2 - f.width;
    if (need <= 0) { parts.push(footprint); continue; }
    const cut = inter(plot, turf.buffer(edgeLine(plot, f.edge), need, { units: 'meters' }));
    parts.push(cut ? diff(footprint, cut) : footprint);
  }
  return unionAll(parts);
}

// ---- Stepped terraces (the envelope itself) ----
function computeTerraces(footprint, plot, frontages) {
  const out = [];
  for (let k = 1; k <= MAX_LEVELS; k++) {
    const reg = regionAtLevel(footprint, plot, frontages, k);
    const a = area(reg);
    if (!reg || a < 1) break;
    out.push({ level: k, polygon: reg, area: a });
  }
  return out;
}

// Binary search: smallest erosion depth d in [0, maxD] whose area ≤ target.
function erodeToArea(poly, target, maxD = 30) {
  if (area(poly) <= target) return { poly, depth: 0 };
  let lo = 0, hi = maxD, best = null;
  for (let i = 0; i < 24; i++) {
    const mid = (lo + hi) / 2;
    const p = tryErode(poly, mid);
    const a = area(p);
    if (p && a >= target) { best = { poly: p, depth: mid }; lo = mid; }
    else hi = mid;
  }
  return best || { poly: tryErode(poly, maxD), depth: maxD };
}

// ---- Concept designs ----

// A: "Maximum envelope" — the legal envelope itself, GFA-capped.
function designEnvelope(terraces, cap) {
  const floors = [];
  let gfa = 0;
  for (const t of terraces) {
    if (gfa + t.area > cap) break;
    floors.push(t); gfa += t.area;
  }
  return {
    id: 'envelope', name: 'A · Maximum envelope', color: '#f59e0b',
    floors, gfa, feasible: floors.length > 0,
    note: 'The full legal envelope, floor by floor, capped only by FAR. The theoretical ceiling.',
  };
}

// B: "Tower on podium"
function designTowerPodium(footprint, plot, frontages, terraces, cap, buildingType) {
  const plotArea = area(plot);
  const pct = USE_GATES[buildingType].residential ? 0.30 : 0.10;
  // Open space the design must leave at ground level (worst case, GFA ≈ cap)
  const openReq = Math.max(pct * plotArea, (ZONE.osr / 100) * cap);
  const podiumTarget = Math.max(0, plotArea - openReq);
  const fpArea = area(footprint);
  if (fpArea < 20) return { id: 'podium', name: 'B · Tower on podium', feasible: false, note: 'Plot too small after setbacks.', color: '#0ea5e9', floors: [], gfa: 0 };

  const pod = fpArea <= podiumTarget ? { poly: footprint, depth: 0 } : erodeToArea(footprint, podiumTarget);
  if (!pod.poly || area(pod.poly) < 20) return { id: 'podium', name: 'B · Tower on podium', feasible: false, note: 'Cannot fit a podium that leaves the required open space.', color: '#0ea5e9', floors: [], gfa: 0 };

  const floors = [];
  let gfa = 0;
  const podiumFloors = 2;
  for (let k = 1; k <= podiumFloors; k++) {
    const reg = regionAtLevel(footprint, plot, frontages, k);
    if (!fitsInside(pod.poly, reg, 1)) break; // podium must clear the height rule
    if (gfa + area(pod.poly) > cap) break;
    floors.push({ level: k, polygon: pod.poly, area: area(pod.poly) });
    gfa += area(pod.poly);
  }
  if (!floors.length) return { id: 'podium', name: 'B · Tower on podium', feasible: false, note: 'Podium does not clear the height rule.', color: '#0ea5e9', floors: [], gfa: 0 };

  // Tower plate ≈ 50% of podium. Scale about the bbox centre, then clip back
  // to the podium so concave (L-shaped) podiums cannot lose their tower.
  let tower = null;
  for (const s of [0.72, 0.65, 0.58, 0.5, 0.42]) {
    const t = inter(turf.transformScale(pod.poly, s), pod.poly);
    if (!t || area(t) < 80) continue;
    const reg = regionAtLevel(footprint, plot, frontages, floors.length + 1);
    if (reg && fitsInside(t, reg, 1)) { tower = t; break; }
  }
  let towerFloors = 0;
  if (tower) {
    for (let k = floors.length + 1; k <= MAX_LEVELS; k++) {
      const reg = regionAtLevel(footprint, plot, frontages, k);
      if (!reg || !fitsInside(tower, reg, 1)) break;
      const a = area(tower);
      if (gfa + a > cap) break;
      floors.push({ level: k, polygon: tower, area: a });
      gfa += a; towerFloors++;
    }
  }
  const groundCoverage = area(pod.poly);
  return {
    id: 'podium', name: 'B · Tower on podium', color: '#0ea5e9',
    floors, gfa, feasible: true,
    groundCoverage,
    note: `${podiumFloors}-floor podium (${fmt(groundCoverage)} m², leaves ${fmt(plotArea - groundCoverage)} m² open) + ${towerFloors}-floor tower plate of ${fmt(tower ? area(tower) : 0)} m². What Bangkok actually builds.`,
  };
}

// C: "Courtyard block" — perimeter ring with an open court, ground plate sized
// to leave the required open space.
function designCourtyard(footprint, plot, frontages, cap, buildingType) {
  const plotArea = area(plot);
  const pct = USE_GATES[buildingType].residential ? 0.30 : 0.10;
  const openReq = Math.max(pct * plotArea, (ZONE.osr / 100) * cap);
  const plateTarget = Math.max(0, plotArea - openReq);
  const floors = [];
  let gfa = 0;
  let courtyardArea = 0;
  for (let k = 1; k <= MAX_LEVELS; k++) {
    let reg = regionAtLevel(footprint, plot, frontages, k);
    if (!reg || area(reg) < 10) break;
    if (k === 1 && area(reg) > plateTarget) {
      const sized = erodeToArea(reg, plateTarget);
      if (sized.poly && area(sized.poly) >= 10) reg = sized.poly;
    } else if (k > 1 && floors.length) {
      // upper floors must stay within the ground plate so the open space
      // left at ground level remains genuinely uncovered
      const within = inter(reg, floors[0].polygon);
      if (!within || area(within) < 10) break;
      reg = within;
    }
    let plate = reg;
    const inner = tryErode(reg, 10);
    if (inner && area(inner) > 0.25 * area(reg)) {
      plate = diff(reg, inner);
      if (k === 1) courtyardArea = area(inter(inner, plot) || inner);
    }
    const a = area(plate);
    if (a < 10) break;
    if (gfa + a > cap) break;
    floors.push({ level: k, polygon: plate, area: a });
    gfa += a;
  }
  if (!floors.length) return { id: 'courtyard', name: 'C · Courtyard block', feasible: false, note: 'No buildable plate.', color: '#10b981', floors: [], gfa: 0 };
  return {
    id: 'courtyard', name: 'C · Courtyard block', color: '#10b981',
    floors, gfa, feasible: true, courtyardArea,
    note: courtyardArea >= 10
      ? `Perimeter block wrapped around a ${fmt(courtyardArea)} m² open court. Lower and wider than the tower option.`
      : 'Perimeter block following the plot shape — this plot is too tight to carve a usable court, so it reads as a slab. Lower and wider than the tower option.',
  };
}

// ---- Pass/fail checklist ----
function checklist(design, ctx) {
  const { plotArea, cap, bonus, buildingType, roadWidthMax, nearTransit, frontageLen, footprint } = ctx;
  const gfa = design.gfa;
  const groundCov = design.groundCoverage != null ? design.groundCoverage
    : (design.floors.length ? area(design.floors[0].polygon) : 0);
  const openSpace = Math.max(0, plotArea - groundCov + (design.courtyardArea || 0));
  const largestFloor = design.floors.length ? Math.max(...design.floors.map(f => f.area)) : 0;
  const height = design.floors.length * FLOOR_H;
  const osr = openSpaceRequired({ buildingType, plotArea, gfa, largestFloor });
  const residential = USE_GATES[buildingType].residential;
  const pct = residential ? 0.30 : 0.10;
  const amount = buildingType === 'hotel' ? Math.round(gfa / 45) : gfa; // rooms @ ~45 m²/room
  const gate = useGate(buildingType, amount, roadWidthMax, nearTransit);

  const items = [];
  const push = (label, pass, detail, cite) => items.push({ label, pass, detail, cite });

  push('FAR', gfa <= cap + 0.5,
    `FAR ${(gfa / plotArea).toFixed(2)} : 1 — cap ${(ZONE.far * (bonus ? 1.2 : 1)).toFixed(1)} : 1 (${fmt(gfa)} of ${fmt(cap)} m² GFA)`,
    'Plan cl. 20' + (bonus ? ' + cl. 51–57 bonus' : ''));
  push('Open space ratio (OSR)', openSpace + 0.5 >= (ZONE.osr / 100) * gfa,
    `${fmt(openSpace)} m² open vs ${fmt((ZONE.osr / 100) * gfa, 1)} m² required (4.5% of GFA)`,
    'Plan cl. 20');
  push(`Open space ≥ ${pct * 100}% of plot`, openSpace + 0.5 >= pct * plotArea,
    `${fmt(openSpace)} m² open vs ${fmt(pct * plotArea)} m² required`,
    'BMA Ordinance cl. 52');
  push(`Open space ≥ ${pct * 100}% of largest floor`, openSpace + 0.5 >= pct * largestFloor,
    `${fmt(openSpace)} m² open vs ${fmt(pct * largestFloor)} m² required (largest plate ${fmt(largestFloor)} m²)`,
    'MR 55 cl. 33');
  push('Road setback', true,
    ctx.setbacks.map(s => `${fmt(s.setback, 1)} m off a ${fmt(s.width, 0)} m road`).join('; ') || 'no frontage set',
    'BMA Ordinance cl. 50');
  // height check: top floor plate must fit its level's allowed region
  let heightOK = true;
  if (design.floors.length) {
    const top = design.floors[design.floors.length - 1];
    const reg = regionAtLevel(footprint, ctx.plot, ctx.frontages, top.level);
    heightOK = fitsInside(top.polygon, reg, 1.0);
  }
  push('Height ≤ 2 × distance to far road edge', heightOK,
    `Top ${fmt(height, 1)} m at floor ${design.floors.length}; plate sits inside the sloped envelope at every level`,
    'BMA Ordinance cl. 49');
  if (gate.requiredWidth) {
    push('Road width / transit gate', gate.pass,
      buildingType === 'hotel'
        ? `~${fmt(amount)} rooms (> 80) needs a ≥ ${gate.requiredWidth} m road or ≤ 500 m from transit — has ${fmt(roadWidthMax, 0)} m road${nearTransit ? ', near transit' : ''}`
        : `GFA ${fmt(gfa)} m² needs a ≥ ${gate.requiredWidth} m road or ≤ 500 m from transit — has ${fmt(roadWidthMax, 0)} m road${nearTransit ? ', near transit' : ''}`,
      'Plan cl. 20 (8)–(11)');
    push('Frontage ≥ required width', frontageLen + 0.01 >= gate.requiredWidth ? true : 'warn',
      `${fmt(frontageLen, 1)} m of road frontage vs ${gate.requiredWidth} m needed for the access road`,
      'Plan cl. 36');
  } else {
    push('Road width / transit gate', true, 'Below the size gates — no special road requirement', 'Plan cl. 20');
  }
  push('Tall-building rules (≥ 23 m)', height < 23 ? true : 'warn',
    height < 23 ? `${fmt(height, 1)} m — below the 23 m threshold` : `${fmt(height, 1)} m — MR 33 engineering rules apply (structure, fire, lifts)`,
    'Building Control Act / MR 33');
  push('Large-building provisions', (largestFloor > 2000 || (height >= 15 && largestFloor > 1000)) ? 'warn' : true,
    (largestFloor > 2000 || (height >= 15 && largestFloor > 1000))
      ? `Qualifies as อาคารขนาดใหญ่ (plate ${fmt(largestFloor)} m² / height ${fmt(height, 1)} m) — extra fire & systems rules`
      : 'Below the large-building thresholds',
    'BMA Ordinance / MR 55');
  push('≥ 50% of open space planted', 'warn',
    'Site-plan detail — to be shown in detailed design, not verifiable at massing stage',
    'Plan cl. 20');
  if (design.courtyardArea) {
    push('Court open-space connectivity', 'warn',
      'Open space fronting a commercial building needs a continuous strip ≥ 1/6 of the building perimeter, connecting to a ≥ 6 m internal road',
      'BMA Ordinance cl. 52 (6)');
  }
  return { items, openSpace, largestFloor, height, groundCoverage: groundCov };
}

// ---- Top-level compute ----
function computeAll(plot, frontages, buildingType, bonus, roadWidthMax, nearTransit) {
  const plotArea = area(plot);
  const cap = gfaCap(plotArea, bonus);
  const { footprint, setbacks } = computeFootprint(plot, frontages);
  const fpArea = area(footprint);
  const frontageLen = frontages.reduce((s, f) => s + turf.length(edgeLine(plot, f.edge), { units: 'meters' }), 0);

  const terraces = fpArea > 1 ? computeTerraces(footprint, plot, frontages) : [];
  const envelopeMaxGFA = Math.min(cap, terraces.reduce((s, t) => s + t.area, 0));

  const designs = [
    designEnvelope(terraces, cap),
    designTowerPodium(footprint, plot, frontages, terraces, cap, buildingType),
    designCourtyard(footprint, plot, frontages, cap, buildingType),
  ];
  const ctx = { plot, plotArea, cap, bonus, buildingType, roadWidthMax, nearTransit, frontageLen, footprint, setbacks, frontages };
  for (const d of designs) {
    if (d.feasible) Object.assign(d, checklist(d, ctx));
  }
  return { plotArea, cap, footprint, setbacks, frontageLen, terraces, envelopeMaxGFA, designs };
}
