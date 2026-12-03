global.turf = require('@turf/turf');
const fs = require('fs');
eval(fs.readFileSync('./rules.js','utf8') + '\n' + fs.readFileSync('./envelope.js','utf8') + `
const c = [100.5593, 13.7367];
const mLat = 1/111320, mLon = 1/(111320*Math.cos(c[1]*Math.PI/180));
const toLL = (x,y)=>[c[0]+x*mLon, c[1]+y*mLat];
const ring = [toLL(-28,-25), toLL(27,-25), toLL(27,3), toLL(4,3), toLL(4,30), toLL(-28,30)];
const plot = turf.polygon([[...ring, ring[0]]]);
const d = designCourtyard(computeFootprint(plot,[{edge:0,width:16}]).footprint, plot, [{edge:0,width:16}], 7*2399, 'condo');
console.log('floor areas:', d.floors.map(f=>f.area.toFixed(0)).join(','));
console.log('courtyard:', (d.courtyardArea||0).toFixed(0), 'gfa:', d.gfa.toFixed(0));
`);
