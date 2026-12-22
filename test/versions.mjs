// A link gives the same lap for ever. node test/versions.mjs [circuits]
//   1. the copies in public/gen/ are the files that were frozen,
//   2. today's generator still makes the laps of its own version,
//   3. today's world can be built around the laps of every version, and leaves their road alone (it only names the street corners).
import { readFileSync, readdirSync } from 'node:fs';
import { createHash } from 'node:crypto';
import * as today from '../public/generator.js';
import { buildWorld } from '../public/world.js';
import { WORLDS, LANDS, suits } from '../public/link.js';
const N = +process.argv[2] || 60, root = new URL('../public/', import.meta.url), notes = JSON.parse(readFileSync(new URL('versions.json', import.meta.url))); let n = 0, bad = 0; const ok = (v, what) => { n++; if (!v) { bad++; console.log('FAIL', what); } };
const load = async at => { const m = await import(new URL('generator.js', at)); return { ...m, db: m.prepare(JSON.parse(readFileSync(new URL('corners.json', at)))) }; }, road = c => JSON.stringify([c.name, c.length, c.pieces.map(p => [p.src?.plain ? '' : p.name, p.type, p.len, p.ang]), c.points.map(p => [p.x, p.y, p.z, p.h, p.bank])]);
const orders = Array.from({ length: N }, (_, i) => { const world = WORLDS[i % 5], fit = LANDS.filter(l => suits(l, world)); return { seed: 'frozen' + i, corners: [14, 2, 8, 24, 5, 50, 11, 17, 33][i % 9], world, land: i % 3 ? fit[(i * 7) % fit.length] : 'any', ...(i % 4 === 1 ? { moves: [[1, 60, -45]] } : {}) }; });      // every fourth with a corner dragged
for (const [v, files] of Object.entries(notes)) {
  const at = new URL(`gen/${v}/`, root); for (const [f, sum] of Object.entries(files)) ok(createHash('sha256').update(readFileSync(new URL(f, at))).digest('hex') === sum, `public/gen/${v}/${f} was changed. Links of version ${v} count on it: put it back.`); ok(readdirSync(at).every(f => files[f]), `public/gen/${v} has files that were not frozen`);
  const old = await load(at), now = +v === today.VERSION ? await load(root) : null; ok(old.VERSION === +v, `gen/${v} says it is version ${old.VERSION}`); let other = 0;
  for (const [i, o] of orders.entries()) { const c = old.generate(old.db, o); ok(c, `version ${v} makes no lap of ${JSON.stringify(o)}`); if (!c) continue; const was = road(c); if (now && road(now.generate(now.db, o)) !== was) other++; if (i % 6 === 0) { try { buildWorld(c); ok(road(c) === was, `the world moves the road of ${JSON.stringify(o)}, version ${v}`); } catch (e) { ok(false, `no world for ${JSON.stringify(o)}, version ${v}: ${e.message}`); } } }
  if (now) ok(!other, `${other} of ${N} laps differ from the ones version ${v} is known for. If that is what you want, raise VERSION in public/generator.js and run node tools/freeze.mjs; otherwise links that people have shared now lead somewhere else.`);
}
ok(notes[today.VERSION], `version ${today.VERSION} is not frozen yet: node tools/freeze.mjs`); console.log(`versions.mjs  versions ${Object.keys(notes).join(', ')}, ${n} checks, ${bad} failed`); process.exit(bad ? 1 : 0);
