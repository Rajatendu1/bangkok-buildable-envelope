global.turf = require('@turf/turf');
const fs = require('fs');
eval(fs.readFileSync('./rules.js','utf8') + '\n' + fs.readFileSync('./envelope.js','utf8') + `
const c = [100.5593, 13.7367];
const mLat = 1/111320, mLon = 1/(111320*Math.cos(c[1]*Math.PI/180));
const toLL = (x,y)=>[c[0]+x*mLon, c[1]+y*mLat];
const ring = [toLL(-28,-25), toLL(27,-25), toLL(27,3), toLL(4,3), toLL(4,30), toLL(-28,30)];
const plot = turf.polygon([[...ring, ring[0]]]);
const frontages = [{edge:0, width:16}];

const t0 = Date.now();
const r = computeAll(plot, frontages, 'condo', false, 16, false);
console.log('plotArea', r.plotArea.toFixed(0), 'cap', r.cap.toFixed(0), 'frontageLen', r.frontageLen.toFixed(1));
console.log('footprint area', r.footprint ? turf.area(r.footprint).toFixed(0) : 'null');
console.log('terraces', r.terraces.length, 'envMaxGFA', r.envelopeMaxGFA.toFixed(0));
for (const d of r.designs) {
  console.log(d.name, 'feasible:', d.feasible, 'floors:', d.floors.length, 'gfa:', (d.gfa||0).toFixed(0));
  if (d.items) for (const i of d.items) console.log('  ', i.pass===true?'PASS':i.pass==='warn'?'WARN':'FAIL', '-', i.label, '|', i.detail);
}
console.log('compute ms', Date.now()-t0);
console.log('setbacks 4,6,9,12,16,20,25m road:', [4,6,9,12,16,20,25].map(w=>roadSetback(w).toFixed(1)).join(','));

// narrow-road variant: 8m road on same plot
const r2 = computeAll(plot, [{edge:0,width:8}], 'condo', false, 8, false);
console.log('8m road: terraces', r2.terraces.length, 'envGFA', r2.envelopeMaxGFA.toFixed(0), 'podium floors', r2.designs[1].floors.length);
`);
