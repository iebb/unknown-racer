// The traffic beyond the edge of the map: cars drive, turn, queue and stop at red without getting stuck, jumping or going through each
// other, they stay off the map unless they are let in, and the two streams swap cars at the roads across the edge.   node test/outflow.mjs [maps]
import { readFileSync } from 'node:fs';
import { prepare, generate } from '../public/generator.js';
import { buildWorld } from '../public/world.js';
import { planOutland } from '../public/outland.js';
import { createOutflow } from '../public/outflow.js';
import { natureOf, styleOf } from '../public/settings.js';
const N = +process.argv[2] || 16, db = prepare(JSON.parse(readFileSync(new URL('../public/corners.json', import.meta.url)))), WORLD = ['street', 'mixed', 'country', 'street', 'airport'], sum = { maps: 0, cars: 0, came: 0, went: 0, moved: 0, meters: 0, pairs: 0, seen: 0 }; let bad = 0; const t0 = Date.now();
for (let k = 0; k < N; k++) {
  const o = { world: WORLD[k % WORLD.length], corners: 8 + k % 12, seed: `flow${k}`, land: ['any', 'any', 'river', 'bay', 'flat'][k % 5] }, c = generate(db, o), w = c.scenery = buildWorld(c), land = planOutland({ c, w, nature: natureOf(c), style: styleOf(c), rim: (x, y) => w.height(x, y).z, tint: () => [.5, .5, .5] }), { x0, x1, y0, y1 } = w.box, told = new Set(), fail = (what, ...more) => { bad++; if (!told.has(what)) { told.add(what); console.log(`FAIL /${o.world}/${o.corners}/${o.seed}/${o.land}: ${what}`, ...more); } };
  let r = k + 11; const rnd = () => (r = r * 48271 % 2147483647) / 2147483647, flow = createOutflow(land, rnd, 500), before = JSON.stringify(c.points.map(p => [p.x, p.y, p.z])); sum.maps++;
  // the map takes a car now and then, and sends one out at every road in turn
  let calm = 0; flow.gate.wants = () => calm <= 0; flow.gate.take = (l, q) => { if (!Number.isFinite(q.x + q.y + q.v)) fail('a car without a place is handed over'); const e = l.pts.at(-1); if (Math.hypot(q.x - e[0], q.y - e[1]) > 32) fail('handed over far from the road', Math.hypot(q.x - e[0], q.y - e[1]).toFixed(0)); calm = 2; sum.went++; return true; };
  const last = new Map(), spots = [[x1, (y0 + y1) / 2], [(x0 + x1) / 2, y1]]; let clock = 0, turn = 0;
  for (const [x, y] of spots) { flow.aim({ ex: x, ey: y, x, y, R: 900 }); for (let t = 0; t < 1200; t++) {
    clock++; calm -= .1; if (t % 25 === 0 && land.joins.length) { const l = land.joins[turn++ % land.joins.length], q = l.pts.at(-1), p = l.pts.at(-2), way = flow.pick(l); if (Math.hypot(q[0] - x, q[1] - y) < 800 && flow.open(l, way)) { const h = Math.atan2(q[1] - p[1], q[0] - p[0]); if (!flow.enter(l, { v: 6, top: 11, kind: 'car', hue: 1, x: q[0] + Math.sin(h) * 1.7 - Math.cos(h) * 6, y: q[1] - Math.cos(h) * 1.7 - Math.sin(h) * 6, z: q[2], h }, way)) fail('open, and yet closed'); sum.came++; } }
    flow.tick(.1); if (flow.fault) { fail('stopped by an error', flow.fault.stack); break; } sum.cars += flow.cars.length;
    for (const q of flow.cars) { if (q.gone) continue; if (!Number.isFinite(q.x + q.y + q.z + q.h + q.v)) { fail('not a number'); continue; } const p = last.get(q); if (p?.t === clock - 1) { const d = Math.hypot(q.x - p.x, q.y - p.y); sum.meters += d; if (d > 6) fail('jumps', d.toFixed(1)); q.still = d < .01 ? (q.still || 0) + .1 : 0; if (q.still > 60) fail('stuck', q.x.toFixed(0), q.y.toFixed(0)); } last.set(q, { x: q.x, y: q.y, t: clock }); if (land.out(q.x, q.y) < -12) fail('on the map', q.x.toFixed(0), q.y.toFixed(0)); }
    if (t % 10 === 0) { const l = flow.cars.filter(q => !q.gone && q.x !== null).sort((a, b) => a.x - b.x); sum.seen += l.length; for (let a = 0; a < l.length; a++) for (let b = a + 1; b < l.length && l[b].x - l[a].x < 5; b++) { const dx = l[b].x - l[a].x, dy = l[b].y - l[a].y, co = Math.cos(l[a].h), si = Math.sin(l[a].h); if (Math.abs(dx * co + dy * si) < 3.6 && Math.abs(dy * co - dx * si) < 1.6 && Math.abs(l[a].z - l[b].z) < 2) sum.pairs++; } } }
    if (flow.goal > 40 && flow.cars.length < flow.goal * .7) fail('too few cars', flow.cars.length, 'of', flow.goal); }
  flow.aim({ ex: (x0 + x1) / 2, ey: (y0 + y1) / 2, x: (x0 + x1) / 2, y: (y0 + y1) / 2, R: 50 }); if (flow.cars.length) fail('cars where nobody looks'); if (JSON.stringify(c.points.map(p => [p.x, p.y, p.z])) !== before) fail('the circuit has changed');
}
const crash = 1000 * sum.pairs / Math.max(1, sum.seen); if (crash > 2) { bad++; console.log('FAIL cars go through each other:', crash.toFixed(2), 'in 1000'); } if (!sum.came || !sum.went) { bad++; console.log('FAIL nobody crosses the edge'); }
console.log(`outflow: ${sum.maps} maps, ${(sum.meters / 1000).toFixed(0)} km driven, ${sum.came} cars out of the map, ${sum.went} into it, ${crash.toFixed(2)} in 1000 overlap, ${bad} failed, ${((Date.now() - t0) / 1000).toFixed(0)} s`); process.exit(bad ? 1 : 0);
