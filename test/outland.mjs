// The country beyond the edge of the map: has to start exactly where the map ends, come out the same whichever way one gets there, keep
// its houses off the water and off the map, and leave the circuit alone.   node test/outland.mjs [maps] [first]
import { readFileSync } from 'node:fs';
import { spawn } from 'node:child_process';
import { availableParallelism } from 'node:os';
import { fileURLToPath } from 'node:url';
const N = +process.argv[2] || 60, first = +process.argv[3] || 0, part = process.argv[4], me = fileURLToPath(import.meta.url), LAND = ['any', 'bay', 'coast', 'river', 'alpine', 'islands', 'lake', 'isle', 'flat'], WORLD = ['street', 'country', 'mixed', 'street', 'airport', 'semi'];
const SUMS = ['checks', 'fails', 'maps', 'joins', 'met', 'houses', 'rivers', 'lines', 'tiles'];

if (part === undefined) {
  const cores = Math.max(2, Math.min(10, availableParallelism() - 3)), t0 = Date.now(), sum = { slow: 0, seam: 0, step: 0 }; for (const k of SUMS) sum[k] = 0;
  await Promise.all(Array.from({ length: cores }, (_, k) => new Promise(ok => { const p = spawn(process.execPath, [me, N, first, `${k}/${cores}`]); let s = ''; p.stdout.on('data', d => { s += d; }); p.stderr.on('data', d => { s += d; }); p.on('close', code => { for (const l of s.split('\n')) { if (!l.startsWith('{')) { if (l) console.log(l); continue; } const q = JSON.parse(l); for (const f of SUMS) sum[f] += q[f]; for (const f of ['slow', 'seam', 'step']) sum[f] = Math.max(sum[f], q[f]); } if (code > 1 || !/^\{/m.test(s)) { sum.fails++; console.log('FAIL a worker stopped'); } ok(); }); })));
  console.log(`outland: ${sum.maps} maps, ${sum.tiles} tiles, ${sum.houses} houses, ${sum.joins} roads carried on (${sum.met} of them into another street), ${sum.rivers} rivers, ${sum.lines} railways and freeways`);
  console.log(`         planning at most ${sum.slow} ms, the strip along the edge at most ${sum.seam} ms, longest single step ${sum.step} ms`); console.log(`${sum.checks} checks, ${sum.fails} failed, ${((Date.now() - t0) / 1000).toFixed(0)} s`); process.exit(sum.fails ? 1 : 0);
}

const pub = new URL('../public/', import.meta.url), { prepare, generate } = await import(new URL('generator.js', pub)), { buildWorld } = await import(new URL('world.js', pub)), { planOutland } = await import(new URL('outland.js', pub)), { natureOf, styleOf } = await import(new URL('settings.js', pub)), db = prepare(JSON.parse(readFileSync(new URL('corners.json', pub))));
const [mine, of] = part.split('/').map(Number), out = { slow: 0, seam: 0, step: 0 }; for (const k of SUMS) out[k] = 0;
const { hypot, abs, max, min, floor } = Math, sum = a => { let h = 2166136261; if (a) { const b = new Uint8Array(a.buffer, a.byteOffset, a.byteLength); for (let i = 0; i < b.length; i++) h = Math.imul(h ^ b[i], 16777619); } return h; };
const print = q => ['ground', 'walls', 'solids'].map(k => (q[k] ? [q[k].position, q[k].normal, q[k].color, q[k].more, q[k].index].map(sum).join() : '-')).join('|') + sum(q.lamps) + Object.entries(q.trees || {}).map(([k, l]) => k + sum(Float64Array.from(l))).join();
const run = gen => { const t0 = performance.now(); let q, a = t0, worst = 0; while (!(q = gen.next()).done) { const b = performance.now(); worst = max(worst, b - a); a = b; } return { v: q.value, ms: performance.now() - t0, worst }; };

for (let k = first + mine; k < first + N; k += of) {
  const o = { world: WORLD[k % WORLD.length], corners: k % 11 === 5 ? 50 : k % 7 === 3 ? 3 : 8 + k % 13, seed: `out${k}`, land: LAND[k % LAND.length] }, name = `/${o.world}/${o.corners}/${o.seed}/${o.land}`; let shown = 0; const check = (ok, what, more = '') => { out.checks++; if (!ok) { out.fails++; if (shown++ < 6) console.log(`FAIL ${name}: ${what} ${more}`); } };
  const c = generate(db, o), w = c.scenery = buildWorld(c), before = JSON.stringify([c.points.map(p => [p.x, p.y, p.z, p.h]), c.length, c.lap, w.box, w.streets.length]), rim = (x, y) => w.height(x, y).z, { x0, x1, y0, y1 } = w.box, tint = (x, y, z) => [.4, .5, .3 + z * 1e-4], make = () => planOutland({ c, w, nature: natureOf(c), style: styleOf(c), rim, tint }); out.maps++;
  const t0 = performance.now(), L = make(); out.slow = max(out.slow, Math.round(performance.now() - t0)); const M = make(), at = p => `at ${Math.round(p.x ?? p[0])}, ${Math.round(p.y ?? p[1])}`; out.joins += L.joins.length; out.met += L.joins.filter(j => j.meet).length; out.rivers += L.rivers.length; out.lines += L.lines.length;

  // the land carries on from the edge without a step, and never stands higher than it may beside water
  for (let i = 0; i < 160; i++) { const s = i % 4, t = (i + .5) / 160, x = s === 0 ? x0 : s === 1 ? x1 : x0 + (x1 - x0) * t, y = s === 2 ? y0 : s === 3 ? y1 : y0 + (y1 - y0) * t, nx = [-1, 1, 0, 0][s], ny = [0, 0, -1, 1][s], z = rim(x, y), g = L.ground(x + nx * .05, y + ny * .05); check(L.ground(x, y).z === z, 'the edge is not the edge of the map', at([x, y])); check(abs(g.z - z) < .3 || g.brook < 9, `a step of ${(g.z - z).toFixed(1)} m along the edge`, at([x, y]));
    for (const d of [20, 90, 400, 1500, 5000]) { const X = x + nx * d, Y = y + ny * d, q = L.ground(X, Y); check(Number.isFinite(q.z) && abs(q.z) < 1500, 'no height', at([X, Y])); if (L.sea !== null && q.sea < -3 && d >= 90 && q.brook > 30 && !(L.lines.length)) check(q.z > L.sea - .01, `dry land ${(L.sea - q.z).toFixed(1)} m under the sea`, at([X, Y])); } }

  // tiles: the same one twice, from another plan and in another order, and every number in it a number
  const spots = [[x1 + 260, (y0 + y1) / 2], [(x0 + x1) / 2, y0 - 700], [x0 - 2300, y1 + 900]], jobs = spots.flatMap(([x, y], q) => [[0, 4], [1, 8], [2, 16], [3, 32]].filter((_, i) => i === q || i === q + 1).map(([lv, n]) => { const [i, j] = L.where(x, y); return [floor(i / n) * n, floor(j / n) * n, n, lv]; }));
  const a = jobs.map(j => { const q = run(L.tile(...j)); out.tiles++; out.step = max(out.step, Math.round(q.worst)); return q.v; }), b = [...jobs].reverse().map(j => run(M.tile(...j)).v).reverse(); a.forEach((q, i) => { check(print(q) === print(b[i]), `tile ${jobs[i]} is different the second time`); check(print(run(L.tile(...jobs[i])).v) === print(q), `tile ${jobs[i]} changes when it is built again`); });
  const s = run(L.seam()), f = run(L.frame()); out.seam = max(out.seam, Math.round(s.ms)); for (const q of [...a, s.v, f.v]) for (const kind of ['ground', 'walls', 'solids']) { if (!q[kind]) continue; const { position, normal, color, index } = q[kind], n = position.length / 3; let bad = 0; for (const l of [position, normal, color]) for (let i = 0; i < l.length; i++) if (!Number.isFinite(l[i])) bad++; for (let i = 0; i < index.length; i++) if (index[i] >= n) bad++; check(!bad, `${bad} broken numbers in ${kind}`); check(index.length % 3 === 0, 'half a triangle'); }

  // houses: not on the map, not in water, not on the road, not on a railway
  const [ci, cj] = L.where((x0 + x1) / 2, (y0 + y1) / 2).map(floor), R = Math.ceil(hypot(x1 - x0, y1 - y0) / 2 / 60) + 14; for (let i = -R; i <= R; i += 1) for (let j = -R; j <= R; j += (i & 1) + 1) { const q = L.block(ci + i, cj + j); if (!['town', 'skirt', 'hamlet'].includes(q.kind)) continue; for (const row of L.houses(q)) for (const h of row) { out.houses++; const co = Math.cos(h.rot), si = Math.sin(h.rot); check(L.out(h.x, h.y) > 0, 'a house on the map', at(h)); const g = L.ground(h.x, h.y); check(g.sea < 0 && g.brook > 5, 'a house in the water', at(h));
    const near = [[i, j, 0], [i, j, 1], [i + 1, j, 1], [i, j + 1, 0]]; for (const [u, v, dir] of near) { const wd = L.road(ci + u, cj + v, dir); if (!wd) continue; const p = L.node(ci + u, cj + v), e = dir ? L.node(ci + u, cj + v + 1) : L.node(ci + u + 1, cj + v), l = hypot(e.x - p.x, e.y - p.y), t = max(0, min(1, ((h.x - p.x) * (e.x - p.x) + (h.y - p.y) * (e.y - p.y)) / l / l)), d = hypot(p.x + (e.x - p.x) * t - h.x, p.y + (e.y - p.y) * t - h.y); check(d > wd + min(h.d, h.w) / 2 - .4, `a house ${(wd + min(h.d, h.w) / 2 - d).toFixed(1)} m into a road`, at(h)); } } }

  // what leaves the map stays outside, and every street that leaves it gets somewhere
  for (const l of [...L.rivers.map(r => r.slice(24)), ...L.lines.map(r => r.pts.slice(8))]) check(l.every(p => L.out(p.x, p.y) > 0), 'a river or railway comes back to the map', l[0] ? at(l[0]) : ''); for (const l of L.lines) for (let i = 1; i < l.pts.length; i++) if (abs(l.pts[i].z - l.pts[i - 1].z) > .5) { check(false, 'a step in a railway', at(l.pts[i])); break; }
  check(L.joins.length >= L.leaving.length * .8, `only ${L.joins.length} of ${L.leaving.length} streets are carried on`); for (const j of L.joins) check(j.pts.every(p => p.every(Number.isFinite)) && L.out(...j.pts.at(-1)) > 0, 'a street that goes nowhere', at(j.pts[0]));
  check(JSON.stringify([c.points.map(p => [p.x, p.y, p.z, p.h]), c.length, c.lap, w.box, w.streets.length]) === before, 'the circuit has changed');
}
console.log(JSON.stringify(out)); process.exit(out.fails ? 1 : 0);
