// A corner that was dragged, made wider or tighter, or added: the lap still closes, only the road beside it moves, the place around it stays, and the link gives the same thing.
// node test/reroute.mjs [circuits] [shard] [shards]; test/run.mjs runs all shards at once.
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { prepare, generate, alter } from '../public/generator.js';
import { buildWorld } from '../public/world.js';
import { WORLDS, LANDS, suits, moves, moveText, read, write } from '../public/link.js';
import { drag } from './detour.mjs';
const [N, shard, shards] = [+process.argv[2] || 24, +process.argv[3] || 0, +process.argv[4] || 1], db = prepare(JSON.parse(readFileSync(new URL('../public/corners.json', import.meta.url)))); let bad = 0, done = 0; const stays = { houses: [0, 0], streets: [0, 0], water: [0, 0] };
const fail = (...a) => { bad++; console.log('FAIL', ...a); }, road = c => createHash('md5').update(JSON.stringify([c.length, c.points.map(p => [p.x, p.y, p.z, p.h, p.bank])])).digest('hex');
/** What the world says about itself, without the functions. */
const place = w => { const seen = new WeakSet(), h = {}; for (const k in w) if (typeof w[k] !== 'function') h[k] = createHash('md5').update(JSON.stringify(w[k], (_, v) => { if (v instanceof Map) return v.size; if (v && typeof v === 'object') { if (seen.has(v)) return '~'; seen.add(v); } return typeof v === 'number' ? Math.round(v * 1e4) / 1e4 : v; }) || '').digest('hex'); return h; };
for (let i = shard; i < N; i += shards) {
  const world = WORLDS[i % 5], fit = LANDS.filter(l => suits(l, world)), o = { seed: 'st' + i, corners: 3 + (i * 7) % 30, world, land: i % 3 ? fit[(i * 11) % fit.length] : 'any' }, c = generate(db, o), d = drag(c, o.seed); if (!d) continue; done++; const name = `${i} ${world} ${o.land} ${o.corners} ${moveText(d.moved)}`, P = d.points, n = P.length;
  for (let k = 0; k < n; k++) { const p = P[k], q = P[(k + 1) % n], gap = Math.hypot(q.x - p.x, q.y - p.y), turn = Math.abs(Math.atan2(Math.sin(q.h - p.h), Math.cos(q.h - p.h))); if (gap > 6 || gap < 2 || turn > .6 || Math.abs(q.z - p.z) > 1.6) { fail(name, 'the road breaks at', k, gap.toFixed(2), turn.toFixed(2), (q.z - p.z).toFixed(2)); break; } }
  // the corners that have no moved one beside them keep their road
  const bends = c.pieces.filter(q => q.type === 'bend').map(q => q.id), key = p => `${p.x.toFixed(3)},${p.y.toFixed(3)}`, now = new Set(P.map(key)), near = new Set(d.moved.flatMap(([g]) => (typeof g === 'string' ? [0, 1] : [-1, 0, 1]).map(k => bends[(parseInt(g, 10) - 1 + k + bends.length) % bends.length]))); for (const b of bends) { if (near.has(b)) continue; const own = c.points.filter(p => p.piece === b), kept = own.filter(p => now.has(key(p))).length; if (kept < own.length * .9) fail(name, 'corner', b, 'has moved too:', kept, 'of', own.length); }
  if (road(alter(c, [...d.moved].reverse())) !== road(d)) fail(name, 'depends on the order of the moves'); if (road(alter(d, [])) !== road(c)) fail(name, 'does not go back');
  const link = moves(read(write({ v: 2, ...o, time: 'any', move: moveText(d.moved) })).move), again = alter(generate(db, o), link), direct = generate(db, { ...o, moves: link }); if (road(again) !== road(d) || road(direct) !== road(d)) fail(name, 'the link gives another lap');
  const A = buildWorld(c), B = buildWorld(d), a = place(B), b = place(buildWorld(again)), diff = Object.keys(a).filter(k => a[k] !== b[k]); if (diff.length) fail(name, 'the link gives another place:', diff.join(' '));
  // what is more than 160 m from any road that has changed is still there
  const at = l => new Set(l.map(p => `${Math.round(p.x * 2)},${Math.round(p.y * 2)}`)), pc = at(c.points), pd = at(P), other = (l, s) => l.filter((p, k) => k % 4 === 0 && !s.has(`${Math.round(p.x * 2)},${Math.round(p.y * 2)}`)), changed = [...other(c.points, pd), ...other(P, pc)], far = q => changed.every(p => Math.hypot(p.x - q.x, p.y - q.y) > 160);
  for (const [k, list] of [['houses', w => w.lots], ['streets', w => w.streets.flatMap(s => s.pts.map(p => ({ x: p[0], y: p[1] })))], ['water', w => (w.river?.arms || []).flat()]]) { const M = new Set(list(B).map(q => `${Math.round(q.x)},${Math.round(q.y)}`)); for (const q of list(A)) if (far(q)) { stays[k][1]++; if (M.has(`${Math.round(q.x)},${Math.round(q.y)}`)) stays[k][0]++; } }
  // no house on the road or in the water
  for (const q of [...B.lots, ...B.marks]) { const hit = P.find(p => { if (p.tunnel || p.bury || Math.abs(p.x - q.x) > 150 || Math.abs(p.y - q.y) > 150) return false; const u = (p.x - q.x) * Math.cos(q.rot || 0) + (p.y - q.y) * Math.sin(q.rot || 0), v = -(p.x - q.x) * Math.sin(q.rot || 0) + (p.y - q.y) * Math.cos(q.rot || 0); return Math.abs(u) < q.w / 2 + 6 && Math.abs(v) < q.d / 2 + 6; }); if (hit) fail(name, q.kind || 'a house', 'stands on the road at', hit.i); }
  const wet = w => (w.beyond ? w.lots.filter(q => w.beyond(q.x, q.y) > 0).length + w.streets.reduce((m, s) => m + s.pts.filter((p, k) => !s.wet?.[k] && w.beyond(p[0], p[1]) > -3).length, 0) : 0); if (wet(B) > wet(A)) fail(name, 'streets or houses in the water', wet(A), wet(B));
}
for (const [k, [a, b]] of Object.entries(stays)) if (b > 400 && a < b * .93) fail(k, 'away from the detour have moved:', b - a, 'of', b);
console.log(`${done} circuits with dragged corners, ${bad} failures; still there: ${Object.entries(stays).map(([k, [a, b]]) => `${k} ${b ? (a / b * 100).toFixed(1) : '-'} %`).join(', ')}`); process.exit(bad ? 1 : 0);
