# Bangkok Buildable Envelope — Zone พ.3

An interactive feasibility tool for one Bangkok zoning district done properly:
**พ.3 (Por 3), the city-centre commercial zone** under the Bangkok Comprehensive
Plan B.E. 2556 (2013).

Draw any plot shape on the map, mark which edges face a road, set the legal road
width (เขตทาง), pick a building type — and see, live, in 3D among the real
OpenStreetMap buildings:

1. **The legal maximum envelope** — terraces stepping up at the code limit
   (height at any point ≤ 2 × horizontal distance to the far edge of the road,
   BMA Building Control Ordinance B.E. 2544 cl. 49), after road setbacks (cl. 50).
2. **Three concept designs** that fit inside it — maximum envelope, tower on
   podium, courtyard block — each with a pass/fail checklist citing the exact
   clause it is tested against.

## Rules implemented (with sources)

- FAR ≤ 7 : 1, OSR ≥ 4.5 % of floor area — Plan B.E. 2556, MR cl. 20 (พ.3)
- Size gates by use: condo/office > 5,000 m² needs ≥ 16 m road or ≤ 500 m to
  mass transit, > 10,000 m² needs ≥ 30 m; retail and hotel variants — cl. 20 (8)–(11)
- Road setbacks by road width — BMA Ordinance cl. 50 (= MR 55 cl. 41)
- Height ≤ 2 × distance to far road edge — Ordinance cl. 49 (= MR 55 cl. 44)
- Open space ≥ 30 % (residential) / 10 % (commercial) of plot and of largest
  floor — Ordinance cl. 52, MR 55 cl. 33
- Frontage continuity — Plan cl. 36
- Optional +20 % FAR bonus — Plan cl. 51–57

Full citations, Thai source texts and the judgment calls made are in
[`research/RESEARCH.md`](research/RESEARCH.md). This is a screening tool for
early feasibility, not legal advice: airport height surfaces, EIA thresholds
and detailed tall/large-building engineering rules are flagged, not modelled.

## Tech

Static site, no build step, no keys, no backend:

- [MapLibre GL](https://maplibre.org/) + [OpenFreeMap](https://openfreemap.org/)
  vector tiles (free, key-less) for the basemap and real 3D OSM buildings
- [Turf.js](https://turfjs.org/) (CDN) for all geodesic geometry
- OpenStreetMap / Overpass API (optional buttons) to estimate road width and
  check mass-transit proximity

Everything recomputes in the browser on every edit (< 1 ms for a typical plot).
State is stored in the URL hash, so any scenario is a shareable link.
`?demo` loads a demo plot; `?design=envelope|podium|courtyard` deep-links a concept.

## Run

Any static file server, e.g.:

```bash
python3 -m http.server 8000
# open http://localhost:8000/
```

GitHub Pages: serve the repository root of the default branch. No workflow or
build step needed.

## Geometry tests

```bash
npm install   # dev-only: @turf/turf for the node test harness
node test.js  # end-to-end envelope + concept checks on a sample L-shaped plot
```

## Working log

[`WORKLOG.md`](WORKLOG.md) records how the tool was researched and built,
including dead ends and fixes.
