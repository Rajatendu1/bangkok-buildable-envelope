# Research: Bangkok zoning — one zone done properly

Zone chosen: **พ.3 (Por 3)** — red, "commercial / city centre" zone under the Bangkok
Comprehensive Plan B.E. 2556 (2013), which is still in force. This is the zone that
covers most of central Bangkok (Sukhumvit, Silom, Sathorn, Rama IV corridors) and is
where a developer would ask "what can I build on my plot?" (condo, office, retail, hotel).

## Legal stack (how the rules fit together)

1. **Ministerial Regulation enacting the Bangkok Comprehensive Plan B.E. 2556**
   (Royal Gazette vol 130 pt 41, 16 May 2013). Sets land-use zones, prohibited uses,
   FAR and OSR per zone, and road-width / transit-proximity gates for larger uses.
2. **BMA Building Control Ordinance B.E. 2544 (2001)** — Bangkok-specific building
   control: setbacks, open space, height envelope.
3. **Ministerial Regulation No. 55 B.E. 2543** under the Building Control Act B.E. 2522 —
   national rules that apply in Bangkok too; where both regulate the same thing, the
   stricter one wins.
4. (Out of scope but flagged) MR 33 B.E. 2535 — extra rules for "tall buildings" (≥ 23 m);
   EIA thresholds; airport height surfaces.

## พ.3 rules (source: plan MR, clause 20)

- Purpose: commercial centre of the city — business, trade, services, recreation.
- **FAR ≤ 7 : 1** (gross floor area of all buildings / plot area).
- **OSR ≥ 4.5%** — open space ≥ 4.5% of total floor area; and at least 50% of the
  open space must be permeable / planted.
- Prohibited uses include factories, fuel depots, zoos, racetracks etc.
- **Size gates by road width / transit** (clause 20 (8)(9)(10)(11)):
  - Hotel > 80 rooms: only on road ≥ 16 m, or within 500 m of a mass-transit station.
  - Condo / apartment ("อาคารอยู่อาศัยรวม") > 5,000 m² GFA: road ≥ 16 m or ≤ 500 m from station.
  - Condo > 10,000 m² GFA: road ≥ 30 m or ≤ 500 m from station.
  - Retail ("การประกอบพาณิชยกรรม") > 5,000 m²: road ≥ 12 m or station; > 10,000 m²: road ≥ 30 m or station.
  - Office > 5,000 m²: road ≥ 16 m or station; > 10,000 m²: road ≥ 30 m or station.
- Clause 36 adds frontage conditions for these gates: the plot must have a side at
  least as wide as the required road width adjoining the road (12/16/30 m), with a
  continuous access road of that width, and be within 200/300/500 m of it.
- FAR bonus clauses 51–57: up to +20% total for public benefits (affordable housing,
  retention ponds, green building, etc.). Modelled as an optional toggle, off by default.

## Cross-zone reference (plan MR + CPUD summary table)

| Zone | FAR | OSR % |
|---|---|---|
| ย.1–ย.10 | 1, 1.5, 2.5, 3, 4, 4.5, 5, 6, 7, 8 | 40 → 4 |
| พ.1–พ.5 | 5, 6, **7**, 8, 10 | 6, 5, **4.5**, 4, 3 |
| อ.1–อ.3 | 2, 1.5, 1 | 15, 20, 40 |
| ก.1–ก.5 | 0.5, 1, 0.5, 1, 1 | 100, 40, 100, 40, 40 |
| ศ.1–ศ.2 | 3, 4 | 10, 7.5 |

Confirmed by two independent sources (BMA CPUD summary PDF + Anderson Land guide).

## Building-control rules (BMA Ordinance 2544 + MR 55/2543)

- **Setback from road (Ordinance cl. 50 = MR 55 cl. 41):**
  - Road < 6 m: building line ≥ 3 m from road *centreline*.
  - Buildings > 2 floors / 8 m, large buildings, commercial, etc.:
    - Road < 10 m: ≥ 6 m from centreline.
    - Road 10–20 m: ≥ (road width / 10) from road edge.
    - Road > 20 m: ≥ 2 m from road edge.
- **Height envelope (Ordinance cl. 49 = MR 55 cl. 44):** the height of the building at
  any point must not exceed **2 × the horizontal distance** from that point, measured
  perpendicular to the **far edge** of the nearest public road. (Plots on roads ≥ 80 m
  wide with a ≥ 12 m access get the width of the widest road as the basis — edge case,
  noted, not modelled.)
- **Open space (Ordinance cl. 52):** residential buildings ≥ 30% of *plot area*;
  commercial / other non-residential ≥ 10% of plot area. Front open space ≥ 6 m
  (≥ 12 m if taller than 3 floors) for commercial-type buildings not on a road.
  MR 55 cl. 33 adds: residential ≥ 30% of the largest floor plate; commercial ≥ 10%.
  Stricter of the two regimes applies.
- **"Large building" (อาคารขนาดใหญ่):** any floor plate > 2,000 m², or height ≥ 15 m
  with a floor plate > 1,000 m². Triggers extra rules (flagged in checklist).
- **"Tall building" (อาคารสูง):** height ≥ 23 m → MR 33 extra engineering rules (flagged).

## How the envelope is computed (design decision)

- Footprint limit = plot inset by the road setback strip along the road-facing edge(s).
- Height at any ground point p: h(p) ≤ 2 × (dist(p, road frontage line) + road width),
  i.e. a plane rising away from the road at 1:2 (h:v).
- GFA cap = FAR × plot area (7 × plot, ×1.2 if bonus on).
- Open space must satisfy max(4.5% × GFA, 30%/10% × plot area, 30%/10% × largest floor).
- Rendered as floor-by-floor stepped terraces (one slab per floor level), so floor
  areas are exact and add up; each slab = footprint minus buffer of the road edge by
  (level × floor height / 2).

## Sources

1. Ministerial Regulation: Bangkok Comprehensive Plan B.E. 2556 (consolidated, Thai):
   https://lawplayer.com/th/act/pythainlp_65c00507d91ad439 — clauses 4 (definitions),
   20 (พ.3), 36 (road-width conditions), 51–57 (FAR bonus).
2. BMA City Planning & Urban Development summary of the 2556 plan (official, has the
   per-zone FAR/OSR table): https://webportal.bangkok.go.th/public/user_files_editor/354/aboutcpud/2556/1/06_cpd56.pdf
3. BMA Building Control Ordinance B.E. 2544 (Thai): https://lawplayer.com/th/act/pythainlp_913eb25903dfb0d1
   — clauses 49 (height), 50 (setbacks), 52 (open space).
4. MR 55 B.E. 2543 consolidated text: https://win-architect.com/building-laws/
   — clauses 33 (open space), 41 (setback), 44 (height).
5. Anderson Land Specialist FAR/OSR guide (10 Oct 2025, cross-check of zone table):
   https://www.andersonlandspecialist.com/guide/far-osr

## Calls made where things were unclear

- The 1992 Bangkok plan had FAR varying by road width; the 2013 plan replaced that with
  fixed per-zone FAR caps plus use-gates by road width. I model the 2013 system (in force).
- Side/rear setbacks: neither the plan nor the ordinance imposes a fixed side setback for
  commercial buildings in พ.3; the binding constraints are the road setback, the open-space
  percentages, and the 2× height rule. The tool says this explicitly instead of inventing one.
- "Road width" = legal right-of-way (เขตทาง), not the paved width. The tool lets the user
  pick the frontage edge and either type the width or accept an OSM-based estimate.
- Transit-station proximity (500 m) is measured from the platform edge (clause 37).
