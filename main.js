/* Bangkok Buildable Envelope — Zone พ.3
 * MapLibre + OpenFreeMap (free OSM vector tiles, no key) + Turf.
 * All computation is client-side and live.
 */

const BANGKOK = [100.5593, 13.7367]; // Sukhumvit / Asok, deep inside พ.3
const OFM_STYLE = 'https://tiles.openfreemap.org/styles/positron';
const OFM_TILES = 'https://tiles.openfreemap.org/planet';
const OVERPASS = 'https://overpass-api.de/api/interpreter';

const state = {
  ring: [],               // open ring [[lon,lat], ...]
  frontages: [],          // [{edge, width}]
  buildingType: 'condo',
  bonus: false,
  nearTransit: false,
  transitChecked: false,
  transitDist: null,
  mode: 'idle',           // idle | draw | frontage
  activeDesign: 'podium',
  result: null,
};

// ---------- map ----------
const map = new maplibregl.Map({
  container: 'map',
  style: OFM_STYLE,
  center: BANGKOK,
  zoom: 16.5,
  pitch: 55,
  bearing: -15,
  antialias: true,
});
map.addControl(new maplibregl.NavigationControl({ visualizePitch: true }), 'top-right');
map.doubleClickZoom.disable();

map.on('load', () => {
  if (!map.getSource('openfreemap')) {
    map.addSource('openfreemap', { type: 'vector', url: OFM_TILES });
  }
  // Real 3D OSM buildings for context
  map.addLayer({
    id: 'osm-buildings',
    type: 'fill-extrusion',
    source: 'openfreemap',
    'source-layer': 'building',
    paint: {
      'fill-extrusion-color': '#ccd1d6',
      'fill-extrusion-height': ['coalesce', ['get', 'render_height'], 8],
      'fill-extrusion-base': ['coalesce', ['get', 'render_min_height'], 0],
      'fill-extrusion-opacity': 0.85,
    },
  });

  addOverlaySources();
  addOverlayLayers();
  restoreFromHash();
  const qs = new URLSearchParams(location.search);
  if (!state.ring.length && qs.has('demo')) demoPlot();
  const qd = qs.get('design');
  if (qd && ['envelope', 'podium', 'courtyard'].includes(qd)) state.activeDesign = qd;
  refresh();
});

function addOverlaySources() {
  for (const id of ['plot', 'frontages', 'vertices', 'strips', 'envelope', 'design', 'draftline']) {
    map.addSource(id, { type: 'geojson', data: emptyFC() });
  }
}
function emptyFC() { return { type: 'FeatureCollection', features: [] }; }

function addOverlayLayers() {
  map.addLayer({
    id: 'strips-fill', type: 'fill', source: 'strips',
    paint: { 'fill-color': '#ef4444', 'fill-opacity': 0.25 },
  });
  map.addLayer({
    id: 'envelope-3d', type: 'fill-extrusion', source: 'envelope',
    paint: {
      'fill-extrusion-color': '#f59e0b',
      'fill-extrusion-height': ['get', 'top'],
      'fill-extrusion-base': ['get', 'base'],
      'fill-extrusion-opacity': 0.28,
    },
  });
  map.addLayer({
    id: 'design-3d', type: 'fill-extrusion', source: 'design',
    paint: {
      'fill-extrusion-color': ['get', 'color'],
      'fill-extrusion-height': ['get', 'top'],
      'fill-extrusion-base': ['get', 'base'],
      'fill-extrusion-opacity': 0.75,
    },
  });
  map.addLayer({
    id: 'plot-fill', type: 'fill', source: 'plot',
    paint: { 'fill-color': '#2563eb', 'fill-opacity': 0.07 },
  });
  map.addLayer({
    id: 'plot-line', type: 'line', source: 'plot',
    paint: { 'line-color': '#2563eb', 'line-width': 2.5 },
  });
  map.addLayer({
    id: 'draft-line', type: 'line', source: 'draftline',
    paint: { 'line-color': '#2563eb', 'line-width': 1.5, 'line-dasharray': [2, 2] },
  });
  map.addLayer({
    id: 'frontage-line', type: 'line', source: 'frontages',
    paint: { 'line-color': '#ea580c', 'line-width': 5 },
  });
  map.addLayer({
    id: 'vertices-circle', type: 'circle', source: 'vertices',
    paint: {
      'circle-radius': 6,
      'circle-color': '#ffffff',
      'circle-stroke-color': '#2563eb',
      'circle-stroke-width': 2.5,
    },
  });
}

// ---------- plot helpers ----------
function plotPolygon() {
  if (state.ring.length < 3) return null;
  return turf.polygon([[...state.ring, state.ring[0]]]);
}

function demoPlot() {
  const c = map.getCenter();
  const mLat = 1 / 111320;
  const mLon = 1 / (111320 * Math.cos(c.lat * Math.PI / 180));
  const toLL = (x, y) => [c.lng + x * mLon, c.lat + y * mLat];
  // L-shaped ~3,100 m² plot, edges axis-aligned to the screen
  state.ring = [toLL(-28, -25), toLL(27, -25), toLL(27, 3), toLL(4, 3), toLL(4, 30), toLL(-28, 30)];
  state.frontages = [{ edge: 0, width: 16 }];
  state.transitChecked = false;
  setMode('idle');
  refresh();
  toast('Demo plot dropped at map centre — L-shaped, ~3,100 m², south edge set as a 16 m road frontage.');
}

// ---------- interaction ----------
map.on('click', (e) => {
  if (state.mode === 'draw') {
    state.ring.push([e.lngLat.lng, e.lngLat.lat]);
    refreshOverlays();
    updateDrawHint();
  } else if (state.mode === 'frontage') {
    const idx = nearestEdge(e.lngLat, 20);
    if (idx == null) { toast('Click closer to a plot edge.'); return; }
    const i = state.frontages.findIndex(f => f.edge === idx);
    let w = parseFloat(document.getElementById('roadWidth').value);
    if (!isFinite(w)) w = 12;
    w = Math.min(80, Math.max(1, w));
    if (i >= 0) state.frontages.splice(i, 1);
    else state.frontages.push({ edge: idx, width: w });
    refresh();
  }
});

map.on('dblclick', () => { if (state.mode === 'draw') finishDraw(); });

map.on('mousemove', (e) => {
  if (state.mode === 'draw' && state.ring.length) {
    const pts = [...state.ring, [e.lngLat.lng, e.lngLat.lat]];
    map.getSource('draftline').setData(turf.lineString(pts));
  }
});

// vertex dragging
let dragIdx = null;
map.on('mousedown', (e) => {
  if (state.mode === 'draw' || !state.ring.length) return;
  const feats = map.queryRenderedFeatures(e.point, { layers: ['vertices-circle'] });
  if (feats.length) {
    dragIdx = feats[0].properties.idx;
    map.dragPan.disable();
    map.getCanvas().style.cursor = 'grabbing';
    e.preventDefault();
  }
});
map.on('mousemove', (e) => {
  if (dragIdx == null) return;
  state.ring[dragIdx] = [e.lngLat.lng, e.lngLat.lat];
  refreshOverlays();
});
map.on('mouseup', () => {
  if (dragIdx != null) {
    dragIdx = null;
    map.dragPan.enable();
    map.getCanvas().style.cursor = '';
    scheduleRefresh();
  }
});

function nearestEdge(lngLat, maxPx = 20) {
  if (state.ring.length < 3) return null;
  let best = null, bestD = Infinity;
  for (let i = 0; i < state.ring.length; i++) {
    const a = map.project(state.ring[i]);
    const b = map.project(state.ring[(i + 1) % state.ring.length]);
    const d = distToSegment(e => e, { x: map.project(lngLat).x, y: map.project(lngLat).y }, a, b);
    if (d < bestD) { bestD = d; best = i; }
  }
  return bestD <= maxPx ? best : null;
}
function distToSegment(_, p, a, b) {
  const dx = b.x - a.x, dy = b.y - a.y;
  const t = Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / (dx * dx + dy * dy || 1)));
  const x = a.x + t * dx, y = a.y + t * dy;
  return Math.hypot(p.x - x, p.y - y);
}

function setMode(m) {
  state.mode = m;
  document.body.dataset.mode = m;
  document.getElementById('btnDraw').classList.toggle('active', m === 'draw');
  document.getElementById('btnFrontage').classList.toggle('active', m === 'frontage');
  updateDrawHint();
}
function finishDraw() {
  if (state.ring.length < 3) { toast('Need at least 3 vertices.'); return; }
  setMode('idle');
  refresh();
}
function clearPlot() {
  state.ring = []; state.frontages = []; state.result = null;
  state.transitChecked = false; state.transitDist = null; state.nearTransit = false;
  document.getElementById('transitOverride').checked = false;
  refresh();
}
function updateDrawHint() {
  const el = document.getElementById('drawHint');
  if (state.mode === 'draw') {
    el.textContent = state.ring.length < 3
      ? `Click to add vertices (${state.ring.length}/3 minimum).`
      : `${state.ring.length} vertices. Double-click or press Finish to close the plot.`;
  } else if (state.mode === 'frontage') {
    el.textContent = 'Click a plot edge to toggle it as a road frontage (orange).';
  } else el.textContent = '';
}

// ---------- OSM / Overpass ----------
async function estimateRoadWidth() {
  if (!state.frontages.length) { toast('Select a road frontage edge first.'); return; }
  const f = state.frontages[0];
  const line = edgeLine(plotPolygon(), f.edge);
  const mid = turf.along(line, turf.length(line, { units: 'meters' }) / 2, { units: 'meters' }).geometry.coordinates;
  toast('Asking OpenStreetMap for the nearest road…');
  try {
    const q = `[out:json][timeout:10];way(around:80,${mid[1]},${mid[0]})["highway"];out tags;`;
    const res = await fetch(OVERPASS, { method: 'POST', body: 'data=' + encodeURIComponent(q) });
    const json = await res.json();
    const ways = (json.elements || []).filter(e => e.type === 'way');
    if (!ways.length) { toast('No road found within 80 m of the frontage. Enter the width manually.'); return; }
    ways.sort((a, b) => rankWay(a) - rankWay(b));
    const w = ways[0];
    const defaults = { motorway: 30, trunk: 30, primary: 24, secondary: 16, tertiary: 12, unclassified: 8, residential: 8, service: 6, living_street: 6 };
    let width = w.tags && w.tags.width ? parseFloat(w.tags.width) : NaN;
    let basis = 'OSM width tag';
    if (!isFinite(width)) { width = defaults[w.tags.highway] || 8; basis = `OSM class "${w.tags.highway}" (no width tag — legal right-of-way may differ)`; }
    document.getElementById('roadWidth').value = width;
    state.frontages.forEach(fr => fr.width = width);
    toast(`${w.tags.name || 'Unnamed road'}: set ${width} m — ${basis}. Verify against the title deed; the law uses the legal right-of-way (เขตทาง).`);
    refresh();
  } catch (err) {
    toast('OSM lookup failed — enter the width manually.');
  }
}
function rankWay(w) {
  const order = ['motorway', 'trunk', 'primary', 'secondary', 'tertiary', 'unclassified', 'residential', 'living_street', 'service'];
  const i = order.indexOf(w.tags && w.tags.highway);
  return i < 0 ? 99 : i;
}

async function checkTransit() {
  const plot = plotPolygon();
  if (!plot) return;
  const c = turf.centroid(plot).geometry.coordinates;
  try {
    const q = `[out:json][timeout:10];(node(around:600,${c[1]},${c[0]})["railway"="station"];node(around:600,${c[1]},${c[0]})["station"="subway"];);out;`;
    const res = await fetch(OVERPASS, { method: 'POST', body: 'data=' + encodeURIComponent(q) });
    const json = await res.json();
    const boundary = turf.polygonToLine(plot);
    let best = Infinity, name = '';
    for (const el of json.elements || []) {
      const pt = turf.point([el.lon, el.lat]);
      const d = turf.pointToLineDistance(pt, boundary, { units: 'meters' });
      if (d < best) { best = d; name = (el.tags && (el.tags['name:en'] || el.tags.name)) || 'station'; }
    }
    state.transitChecked = true;
    if (isFinite(best)) {
      state.transitDist = best;
      if (!document.getElementById('transitOverride').checked) state.nearTransit = best <= 500;
      toast(best <= 500
        ? `${name} is ~${fmt(best)} m from the plot — within the 500 m transit allowance.`
        : `Nearest station (${name}) is ~${fmt(best)} m away — outside the 500 m transit allowance.`);
    } else {
      state.transitDist = null;
      if (!document.getElementById('transitOverride').checked) state.nearTransit = false;
      toast('No mass-transit station found within 600 m.');
    }
    refresh();
  } catch (err) {
    toast('Transit lookup failed — use the manual toggle.');
  }
}

// ---------- compute + render ----------
let refreshTimer = null;
function scheduleRefresh() {
  clearTimeout(refreshTimer);
  refreshTimer = setTimeout(refresh, 120);
}

function refresh() {
  refreshOverlays();
  const plot = plotPolygon();
  const panel = document.getElementById('results');
  if (!plot) {
    panel.innerHTML = '<p class="muted">Draw a plot to see what the law allows on it.</p>';
    map.getSource('envelope').setData(emptyFC());
    map.getSource('design').setData(emptyFC());
    map.getSource('strips').setData(emptyFC());
    return;
  }
  const kinks = turf.kinks(plot);
  if (kinks.features.length) {
    panel.innerHTML = '<p class="err">The plot boundary crosses itself — the numbers would be meaningless. Drag the crossing vertices apart or redraw.</p>';
    map.getSource('envelope').setData(emptyFC());
    map.getSource('design').setData(emptyFC());
    map.getSource('strips').setData(emptyFC());
    return;
  }
  if (!state.frontages.length) {
    panel.innerHTML = '<p class="muted">Now set the road frontage: <b>Set road edges</b>, click the edge(s) facing the road, and set the road width.</p>';
    map.getSource('envelope').setData(emptyFC());
    map.getSource('design').setData(emptyFC());
    map.getSource('strips').setData(emptyFC());
    return;
  }
  const t0 = performance.now();
  let result = null;
  try {
    if (state.frontages.length) {
      const roadWidthMax = Math.max(...state.frontages.map(f => f.width));
      result = computeAll(plot, state.frontages, state.buildingType, state.bonus, roadWidthMax, state.nearTransit);
    }
  } catch (err) {
    panel.innerHTML = `<p class="err">Geometry error: ${err.message}. Try a simpler plot shape.</p>`;
    return;
  }
  state.result = result;
  const dt = performance.now() - t0;
  if (result) renderResult(result, dt);
}

function refreshOverlays() {
  const plot = plotPolygon();
  map.getSource('plot').setData(plot || emptyFC());
  map.getSource('draftline').setData(emptyFC());
  map.getSource('vertices').setData({
    type: 'FeatureCollection',
    features: state.ring.map((c, i) => ({ type: 'Feature', properties: { idx: i }, geometry: { type: 'Point', coordinates: c } })),
  });
  map.getSource('frontages').setData({
    type: 'FeatureCollection',
    features: plot ? state.frontages.filter(f => f.edge < state.ring.length).map(f => edgeLine(plot, f.edge)) : [],
  });
}

function renderResult(r, dt) {
  // envelope + strips
  map.getSource('strips').setData({
    type: 'FeatureCollection',
    features: computeFootprint(plotPolygon(), state.frontages).strips,
  });
  map.getSource('envelope').setData(slabsFC(r.terraces.map(t => ({ polygon: t.polygon, base: (t.level - 1) * FLOOR_H, top: t.level * FLOOR_H }))));

  const d = r.designs.find(x => x.id === state.activeDesign) || r.designs[0];
  const ld = document.getElementById('legendDesign');
  if (ld) ld.style.background = d.color;
  map.getSource('design').setData(d.feasible
    ? slabsFC(d.floors.map(f => ({ polygon: f.polygon, base: (f.level - 1) * FLOOR_H, top: f.level * FLOOR_H, color: d.color })))
    : emptyFC());

  // panel
  const plotArea = r.plotArea;
  let html = `
    <div class="metrics">
      <div><span>Plot area</span><b>${fmt(plotArea)} m²</b><small>${toRaiNganWa(plotArea)} rai-ngan-sq.wa</small></div>
      <div><span>FAR cap (${state.bonus ? '7 × 1.2 bonus' : '7 : 1'})</span><b>${fmt(r.cap)} m²</b><small>gross floor area</small></div>
      <div><span>Envelope</span><b>${r.terraces.length} floors</b><small>${fmt(r.envelopeMaxGFA)} m² max</small></div>
      <div><span>Compute</span><b>${dt < 1 ? '<1' : dt.toFixed(0)} ms</b><small>live, no reload</small></div>
    </div>
    <div class="tabs">
      ${r.designs.map(x => `<button class="tab ${x.id === state.activeDesign ? 'active' : ''}" data-design="${x.id}">${x.name.split('·')[0].trim()}</button>`).join('')}
    </div>`;
  if (d.feasible) {
    const fails = d.items.filter(i => i.pass === false).length;
    const warns = d.items.filter(i => i.pass === 'warn').length;
    html += `
      <div class="design-head">
        <h3>${d.name}</h3>
        <p class="muted">${d.note}</p>
        <div class="metrics small">
          <div><span>GFA</span><b>${fmt(d.gfa)} m²</b></div>
          <div><span>Floors</span><b>${d.floors.length}</b></div>
          <div><span>Height</span><b>${fmt(d.height, 1)} m</b></div>
          <div><span>Open space</span><b>${fmt(d.openSpace)} m²</b></div>
        </div>
        <p class="verdict ${fails ? 'fail' : 'pass'}">${fails ? `✗ ${fails} check${fails > 1 ? 's' : ''} failing` : '✓ All hard checks pass'}${warns ? ` · ⚠ ${warns} to verify in detailed design` : ''}</p>
      </div>
      <ul class="checklist">
        ${d.items.map(i => `
          <li class="${i.pass === true ? 'ok' : i.pass === 'warn' ? 'warn' : 'bad'}">
            <span class="icon">${i.pass === true ? '✓' : i.pass === 'warn' ? '⚠' : '✗'}</span>
            <div><b>${i.label}</b><p>${i.detail}</p><cite>${i.cite}</cite></div>
          </li>`).join('')}
      </ul>`;
  } else {
    html += `<div class="design-head"><h3>${d.name}</h3><p class="err">${d.note}</p></div>`;
  }
  document.getElementById('results').innerHTML = html;
  document.querySelectorAll('.tab').forEach(b => b.onclick = () => { state.activeDesign = b.dataset.design; refresh(); });
}

function slabsFC(slabs) {
  const features = [];
  for (const s of slabs) {
    if (!s.polygon) continue;
    const geoms = s.polygon.geometry.type === 'Polygon' ? [s.polygon.geometry.coordinates] : s.polygon.geometry.coordinates;
    for (const g of geoms) {
      features.push({
        type: 'Feature',
        properties: { base: s.base, top: s.top, color: s.color || '#f59e0b' },
        geometry: { type: 'Polygon', coordinates: g },
      });
    }
  }
  return { type: 'FeatureCollection', features };
}

// ---------- URL hash state ----------
function saveToHash() {
  if (!state.ring.length) return;
  try {
    const payload = { r: state.ring, f: state.frontages, t: state.buildingType, b: state.bonus ? 1 : 0, n: state.nearTransit ? 1 : 0 };
    history.replaceState(null, '', '#' + btoa(unescape(encodeURIComponent(JSON.stringify(payload)))));
  } catch (e) { /* ignore */ }
}
function restoreFromHash() {
  if (!location.hash || location.hash.length < 10) return;
  try {
    const p = JSON.parse(decodeURIComponent(escape(atob(location.hash.slice(1)))));
    if (Array.isArray(p.r) && p.r.length >= 3) {
      state.ring = p.r; state.frontages = p.f || [];
      state.buildingType = p.t || 'condo'; state.bonus = !!p.b; state.nearTransit = !!p.n;
      document.getElementById('btype').value = state.buildingType;
      document.getElementById('bonus').checked = state.bonus;
      document.getElementById('transitOverride').checked = state.nearTransit;
      if (state.frontages.length) document.getElementById('roadWidth').value = state.frontages[0].width;
      map.fitBounds(turf.bbox(plotPolygon()), { padding: 120 });
    }
  } catch (e) { /* ignore */ }
}

// ---------- UI wiring ----------
function toast(msg) {
  const el = document.getElementById('toast');
  el.textContent = msg;
  el.classList.add('show');
  clearTimeout(toast._t);
  toast._t = setTimeout(() => el.classList.remove('show'), 6000);
}

window.addEventListener('DOMContentLoaded', () => {
  document.getElementById('btnDraw').onclick = () => {
    if (state.mode === 'draw') { finishDraw(); return; }
    state.ring = []; state.frontages = [];
    setMode('draw'); refreshOverlays();
  };
  document.getElementById('btnFinish').onclick = finishDraw;
  document.getElementById('btnFrontage').onclick = () => setMode(state.mode === 'frontage' ? 'idle' : 'frontage');
  document.getElementById('btnDemo').onclick = demoPlot;
  document.getElementById('btnClear').onclick = clearPlot;
  document.getElementById('btnEstimate').onclick = estimateRoadWidth;
  document.getElementById('btnTransit').onclick = checkTransit;
  document.getElementById('roadWidth').onchange = (e) => {
    let w = parseFloat(e.target.value);
    if (!isFinite(w)) return;
    w = Math.min(80, Math.max(1, w));
    e.target.value = w;
    state.frontages.forEach(f => f.width = w);
    scheduleRefresh();
  };
  document.getElementById('btype').onchange = (e) => { state.buildingType = e.target.value; scheduleRefresh(); };
  document.getElementById('bonus').onchange = (e) => { state.bonus = e.target.checked; scheduleRefresh(); };
  document.getElementById('transitOverride').onchange = (e) => { state.nearTransit = e.target.checked; scheduleRefresh(); };
  document.querySelectorAll('.preset').forEach(b => b.onclick = () => {
    document.getElementById('roadWidth').value = b.dataset.w;
    state.frontages.forEach(f => f.width = parseFloat(b.dataset.w));
    scheduleRefresh();
  });
  setInterval(saveToHash, 3000);
});
