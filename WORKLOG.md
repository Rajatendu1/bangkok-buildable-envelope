# Work log: Bangkok Buildable Envelope (zone พ.3)

This is a project work log and command log. It lists the research, the commands run, the experiments, and the failures and fixes, in order. It is not a raw transcript of a session.

Dates are 3 December 2026, IST.

## 1. Scoping

- Read the brief. Goal: a browser tool where you draw a plot on a map, pick a zone, road and building type, and see a live 3D buildable envelope among real OSM buildings and roads, plus at least two concept designs with pass/fail checklists. Free tiers only, no keys.
- Decision: do one zone properly rather than several loosely. Chose **พ.3 (Por 3), the red city-centre commercial zone** of the Bangkok Comprehensive Plan B.E. 2556. It is the densest development zone and its rules use every mechanism the brief names (FAR, open space ratio, setbacks, height) plus road-width size gates, so "pick the road" changes the answer.

## 2. Research (Thai primary sources)

| Source | Used for |
|---|---|
| Consolidated Bangkok Comprehensive Plan B.E. 2556, ministerial regulation text (lawplayer.com), clauses 4, 20, 36, 51-57 | พ.3 FAR 7:1, OSR 4.5%, road-width / transit size gates, frontage rule, FAR bonus cap |
| BMA City Planning summary PDF (webportal.bangkok.go.th, aboutcpud/2556/1/06_cpd56.pdf) | Per-zone FAR / OSR table |
| BMA Building Control Ordinance B.E. 2544 (lawplayer.com), clauses 49, 50, 52 | Height = 2 x distance to far road edge; setbacks by road width; open space 30% residential / 10% commercial |
| Ministerial Regulation 55 B.E. 2543, clauses 33, 41, 44 (win-architect.com) | National rules the BMA ordinance mirrors (stricter of the two applies) |
| Anderson Land Specialist FAR/OSR guide | Independent cross-check of the zone table |

Commands (download and extract, then read in Thai):

```bash
curl -sL <source-url> -o /tmp/gm/<name>.html          # laws as HTML
curl -sL <cpud-summary-url> -o /tmp/gm/cpd56.pdf
pdftotext -layout /tmp/gm/cpd56.pdf /tmp/gm/cpd56_full.txt
grep -n "พ.3" /tmp/gm/cpd56_full.txt                  # zone row: FAR 7, OSR 4.5
```

Findings: FAR <= 7:1; OSR >= 4.5% of floor area; condo/office over 5,000 m2 GFA needs a road of 16 m or more or a mass-transit station within 500 m, and over 10,000 m2 needs 30 m or more; retail and hotel have their own gates; height at any point <= 2 x horizontal distance to the far edge of the road; road setback depends on road width (under 6 m: 3 m from centreline; under 10 m: 6 m from centreline; 10-20 m: width / 10; over 20 m: 2 m); open space >= 30% (residential) or 10% (commercial) of the plot and of the largest floor.

Judgment calls recorded in `research/RESEARCH.md`:
- The 2013 plan uses fixed per-zone FAR caps plus road-width use gates, not the older FAR-by-road-width table. Modelled the 2013 system.
- No fixed side or rear setback exists for commercial buildings in พ.3. The binding limits are road setback, open space and the 2x height rule. The tool says so instead of inventing a number.
- Airport height surfaces, EIA thresholds and detailed tall-building engineering rules are flagged, not modelled.

## 3. Stack decision

Static site, no build step, no API keys:
- MapLibre GL 4.7.1 with OpenFreeMap vector tiles (free, real OSM 3D buildings)
- Turf.js 7.1.0 for geodesic geometry (polygon area, buffer, intersect, difference, kinks)
- Overpass API for two optional lookups (nearest road width, transit station within 600 m)

```bash
mkdir gm-assignment && cd gm-assignment && git init
npm init -y
npm install @turf/turf@7.1.0        # for the node test harness only
```

## 4. Build

Files: `index.html`, `style.css`, `rules.js` (zone constants and pure rule functions), `envelope.js` (geometry), `main.js` (map, UI, state), `test.js` (node harness).

- `rules.js`: FAR cap, OSR, use gates, road setback by width, height limit `2 * (d + w)` where d is distance from the plot-side road edge, open-space requirement as the stricter of three rules.
- `envelope.js`: plot footprint after road setbacks, then a stepped-terrace envelope, one polygon per floor, floor height 3.2 m. Three concept designs: A maximum envelope, B tower on podium, C courtyard block. Each returns a checklist with clause citations.
- `main.js`: draw any polygon, drag vertices, mark road-frontage edges, road width input and presets, building type, FAR bonus toggle, transit check, live recompute, URL-hash state, `?demo` loads a sample L-shaped plot.

## 5. Tests and experiments

```bash
node test.js
```

Sample L-shaped plot, 16 m road, condo:
- plot 2,399 m2, FAR cap 16,790 m2
- concept B: 2-floor podium (1,643 m2) + 14-floor tower plate (842 m2) = 16 floors, 15,072 m2 GFA, 51.2 m
- road-width gate FAILS for a condo over 10,000 m2 on a 16 m road (needs 30 m, plan cl. 20), as expected
- setback check across road widths 4, 6, 9, 12, 16, 20, 25 m: 1.0, 3.0, 1.5, 1.2, 1.6, 2.0, 2.0 m
- 8 m road variant: envelope drops to 39 floors, GFA cap unchanged at 16,790 m2

Visual checks used headless Chrome screenshots, because the map needs WebGL:

```bash
python3 -m http.server 8933 &
google-chrome --headless=new --disable-gpu --use-angle=swiftshader --no-sandbox \
  --window-size=1500,950 --virtual-time-budget=45000 \
  --screenshot=/tmp/shot.png 'http://localhost:8933/?demo'
```

## 6. Failures and fixes

1. **Courtyard concept cantilevered upper floors over the open space.** Upper floors are now intersected with the ground floor plate, so the open space left at ground level stays uncovered.
2. **Tower disappeared on a concave (L-shaped) podium.** The tower plate is now scaled down and clipped to the podium intersection.
3. **Courtyard concept claimed a "0 m2 open court" on tight plots.** The note now says the plot is too tight for a court and reads as a slab.
4. **Self-intersecting plot gave meaningless numbers.** Added a `turf.kinks` check with a clear message in the panel and cleared the 3D overlays.
5. **Stale overlays after removing the road frontage.** Envelope, design and setback layers are now cleared.
6. **Out-of-range road width input.** Clamped to 1-80 m on both the input and the edge-click path.
7. **Screenshot flake.** One headless run captured the map before the style loaded (empty results panel). A longer virtual-time budget (60 s) rendered correctly. Cause was tile timing, not the app.
8. **Early screenshot with grey, half-loaded tiles** after the tower fix. Re-shot with a longer budget and confirmed the envelope terraces and tower render on the map.

Additions: on-map legend, "how to read the map" note, rai-ngan-sq.wa unit label, `?design=envelope|podium|courtyard` deep link.

## 7. Repository clean-up

- The first commits had captured `node_modules` (about 16 MB of history) and a stray deploy metadata folder and `CNAME` file. Removed them, added `.gitignore` with `node_modules/`, moved the app files to the repository root, and re-initialised git history with a single clean commit.
- Rewrote `package.json` (name, description, `test` script, dev dependency) and added `README.md` covering rules, sources, local run and tests.
- Grepped the tree for personal names, phone numbers, email addresses and tokens. None found.

```bash
mv app/* . && rm -rf app
printf 'node_modules/\n' > .gitignore
rm -rf .git && git init -b main && git add -A && git commit -m "Bangkok buildable-envelope tool: research, app, verified build"
node test.js
python3 -m http.server 8936   # served from the repo root, re-checked in headless Chrome
```

## 8. Final on-screen checks on the deployed page

Done in a desktop browser at 1500 x 950:
- Page loads with real 3D OSM buildings and no console errors.
- `?demo&design=podium`: plot 2,399 m2, concept B = 16 floors, 15,072 m2, 51.2 m, one failing check (30 m road gate), legend visible.
- Concepts A, B and C each switch and render with full checklists. A shows 4 failing checks (the theoretical ceiling); C shows 10 floors, 16,430 m2 and one failing check.
- Road width 16 m to 8 m recomputes live (envelope 44 to 39 floors).
- Building type condo to office recomputes (concept C GFA 16,430 to 16,236 m2, 10% open-space rule applies).
- Fresh plot drawn by clicking four map points, Finish, Set road edges, clicked an edge: frontage turns orange, envelope and concept render, recompute took 62 ms on a 158,000 m2 plot.

## 9. Known limits

- Screening tool for early feasibility, not legal advice.
- Road width is the legal right-of-way (เขตทาง), not the paved width. The OSM estimate is a guess from the road class unless a width tag exists.
- No fixed side or rear setback is modelled for พ.3 because the sources set none for commercial buildings.
- Airport height surfaces, EIA thresholds, and tall (23 m and over) and large-building engineering rules are flagged in the checklist but not modelled.
- Only zone พ.3 is implemented.
