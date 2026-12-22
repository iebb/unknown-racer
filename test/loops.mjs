// Generates many circuits and independently verifies that every one is a clean closed loop.
import { PLACES } from '../public/settings.js';
import { readFileSync } from 'node:fs';
import { prepare, generate, inspect, WIDTH } from '../public/generator.js';
import { circuit } from './detour.mjs';
const SPOTS = Object.keys(PLACES);   // every fourth circuit is one of the places modelled on a real one
const db = prepare(JSON.parse(readFileSync(new URL('../public/corners.json', import.meta.url))));
const [N, shard, shards] = [+process.argv[2] || 60, +process.argv[3] || 0, +process.argv[4] || 1]; let turn = -1; let bad = 0, eights = 0, chic = 0; const styles = {}; const used = new Set(), time = [], len = [], lap = [], at = [], grade = [];
const fail = (s, m) => { bad++; console.log('FAIL', s, m); };
if (db.corners < 1000) fail('db', `${db.corners} corners`);
const sets = [undefined, ['f1'], ['us'], ['legend'], ['game'], ['gp', 'us']];
for (const corners of [2, 3, 4, 6, 8, 11, 14, 18, 24, 32, 41, 50]) for (let i = 0; i < N / 12; i++) {
  if (++turn % shards !== shard) continue;
  const seed = `t${corners}-${i}`, o = { seed, corners }; if (sets[i % 6] && !(i % 4 === 3 && corners > 40)) o.cats = sets[i % 6]; if (i % 4 === 3) o.land = SPOTS[(i >> 2) % SPOTS.length]; o.world = ['mixed', 'street', 'semi', 'country', 'airport'][i % 5]; o.layout = ['any', 'tilke', 'classic'][i % 3];
  const t = performance.now(), c = circuit(db, o); time.push(performance.now() - t);
  if (!c) { fail(seed + (o.cats || ''), 'no circuit'); continue; }
  const P = c.points, a = P.at(-1), b = P[0], d = c.length - a.s;
  // step from the last sample must land on the first, facing the same way
  const m = a.h + a.k * d / 2, miss = Math.hypot(a.x + Math.cos(m) * d - b.x, a.y + Math.sin(m) * d - b.y);
  if (miss > .01) fail(seed, `gap at line ${miss}`);
  if (Math.abs(Math.cos(a.h + a.k * d - b.h) - 1) > 1e-9) fail(seed, 'heading at line');
  if (Math.abs(Math.abs(c.turn) - (c.crossings ? 0 : 2 * Math.PI)) > 1e-6) fail(seed, `turning ${c.turn}`);
  if (c.crossings) eights++; styles[c.style] = (styles[c.style] || 0) + 1; if (c.pieces.some(p => p.src?.chicane)) chic++;
  const z = inspect(P, c.length); if (z.crossings !== c.crossings || z.crossings > 1 || z.gap < WIDTH + 3) fail(seed, JSON.stringify(z));
  // wherever two parts of the road come within a road's width on the map, one must be well above the other
  for (let i = 0; i < P.length; i += 2) for (let j = i + 1; j < P.length; j += 2) { const ds = P[j].s - P[i].s; if (Math.min(ds, c.length - ds) > 64 && Math.hypot(P[i].x - P[j].x, P[i].y - P[j].y) < WIDTH + 2 && Math.abs(P[i].z - P[j].z) < 7) { fail(seed, `levels ${Math.abs(P[i].z - P[j].z)}`); i = 1e9; break; } }
  if (c.pieces.filter(p => p.type === 'bend' && !p.src.own).length !== corners) fail(seed, 'corner count');
  if (P.some((p, j) => j && p.s <= P[j - 1].s) || P.some(p => !Number.isFinite(p.z + p.v))) fail(seed, 'samples');
  if (o.cats && c.pieces.some(p => p.type === 'bend' && !p.src.plain && !p.src.own && !o.cats.includes(p.src.cat))) fail(seed, 'source filter');
  { const f = c.pieces.filter(p => p.type === 'bend').map(p => !!p.src.plain), k = f.filter((v, i) => v !== f[(i + 1) % f.length]).length; if (k > 2 || (c.world === 'street' && !f.every(Boolean)) || (c.world === 'country' && f.some(Boolean))) if (c.world !== 'airport') fail(seed, `town in pieces ${k}`); }
  c.pieces.forEach(p => p.src && !p.src.plain && used.add(p.src.id)); len.push(c.length); lap.push(c.lap); at.push(c.attempts); grade.push(c.grade);
}
const same = JSON.stringify(generate(db, { seed: 'x' }).points) === JSON.stringify(generate(db, { seed: 'x' }).points); if (!same) fail('x', 'not repeatable');
const q = (a, f) => a.sort((x, y) => x - y)[Math.floor((a.length - 1) * f)].toFixed(2);
for (const [k, a] of Object.entries({ 'ms': time, 'length m': len, 'lap s': lap, attempts: at, grade })) console.log(k.padEnd(9), 'min', q(a, 0), 'median', q(a, .5), 'p95', q(a, .95), 'max', q(a, 1));
console.log(`${len.length} circuits, ${chic} with a chicane, ${eights} with an overpass or tunnel, ${bad} failures, ${used.size} different database entries used, ${db.corners} corners available, ${db.bends.filter(b => b.usable).length} usable pieces`);
console.log('layouts', styles, 'chicanes in database', db.bends.filter(b => b.usable && b.chicane).length); process.exit(bad ? 1 : 0);
