// Gives the country roads of country.js their height, shapes the ground to them, and puts everything along them that makes
// a road: signs, lamps, stops, walls, trees and poles. No drawing here; village.js does that.
import { Exact as Math, sq } from './exact.js';
import { rngFrom } from './generator.js';

const TAU = Math.PI * 2, ease = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const outside = (b, x, y) => { const dx = x - b.x, dy = y - b.y, co = Math.cos(b.rot), si = Math.sin(b.rot), u = Math.abs(dx * co + dy * si) - b.w / 2, v = Math.abs(-dx * si + dy * co) - b.d / 2; return u > 0 && v > 0 ? Math.hypot(u, v) : Math.max(u, v); };

/** Heights along the roads: as smooth as a road is, near the ground, meeting bridges, sights and town streets at their level.
 *  Then returns `tilt(x, y, e)`, the height of the ground beside them: level across the road and its verge, then a bank. */
export function level(k, { height, rail, freeway, marks, waterEdge, sea, alpine, STEEP }) {
  const { roads, nodes, wants, yards } = k, beads = [], at = nodes.map(() => -1), ground = (x, y) => { const e = height(x, y); e.z += k.lerp(k.shelf, x, y); return e; }, pull = .025;
  const bead = (x, y, plan) => { const e = ground(x, y); let top = 1e9; for (const q of [rail, freeway]) if (q) for (const p of q.pts) if (Math.abs(p.x - x) < 12 && Math.abs(p.y - y) < 12) top = Math.min(top, p.z - 7.2); beads.push({ x, y, g: plan ?? e.z, z: plan ?? e.z, pin: false, top, low: e.water - waterEdge < 45 ? e.z - .6 : sea === null ? -1e9 : sea + 1.4, to: [], ds: [] }); return beads.length - 1; };
  nodes.forEach((o, i) => { if (o.arms.length || o.ring) at[i] = bead(o.x, o.y, o.z); });
  const fix = (i, z) => { if (i >= 0) { const b = beads[i]; b.z = z; b.pin = true; } };
  for (const q of roads) if (q.deck) { fix(at[q.a], q.pts[0][2]); fix(at[q.b], q.pts.at(-1)[2]); } for (const q of wants) if (q.node !== undefined && q.z !== undefined && !beads[at[q.node]]?.pin) fix(at[q.node], q.z); nodes.forEach((o, i) => { if (o.city) fix(at[i], beads[at[i]].g); });
  for (const q of yards) { let z = 0; for (const [x, y] of [...q.c, [q.x, q.y]]) z += ground(x, y).z / 5; q.z = z; fix(at[q.want.node], z); }
  const link = (a, b) => { const p = beads[a], q = beads[b], d = Math.max(1, Math.hypot(p.x - q.x, p.y - q.y)); p.to.push(b); p.ds.push(d); q.to.push(a); q.ds.push(d); };
  for (const q of roads) { q.beads = q.pts.map((p, i) => (i === 0 ? at[q.a] : i === q.pts.length - 1 ? at[q.b] : q.deck ? -1 : bead(p[0], p[1], p[2]))); if (!q.deck) for (let i = 1; i < q.beads.length; i++) link(q.beads[i - 1], q.beads[i]); }
  const soft = (n, w) => { for (let t = 0; t < n; t++) for (const b of beads) { if (b.pin || !b.to.length) continue; let s = 0; for (const o of b.to) s += beads[o].z; const v = s / b.to.length * (1 - w) + b.g * w; b.z = Math.max(b.low, Math.min(b.top, b.z + (v - b.z) * .9)); } };
  const hold = (n, S) => { for (let t = 0; t < n; t++) { let worst = 0; for (const b of beads) for (let j = 0; j < b.to.length; j++) { const o = beads[b.to[j]], over = Math.abs(o.z - b.z) - S * b.ds[j]; if (over <= .001 || (b.pin && o.pin)) continue; worst = Math.max(worst, over); const m = over * (b.pin || o.pin ? 1 : .5) * (o.z > b.z ? 1 : -1); if (!b.pin) b.z += m; if (!o.pin) o.z -= m; } if (worst < .01) break; } };
  soft(110, pull); hold(160, STEEP * .92); soft(6, 0); hold(120, STEEP); for (const q of roads) if (!q.deck) q.pts.forEach((p, i) => { p[2] = beads[q.beads[i]].z; }); nodes.forEach((o, i) => { o.z = at[i] >= 0 ? beads[at[i]].z : ground(o.x, o.y).z; });
  // ---- what the ground does about it
  const S = 24, bins = new Map(), pads = [], drop = (x, y, R, o) => { for (let i = Math.floor((x - R) / S); i <= (x + R) / S; i++) for (let j = Math.floor((y - R) / S); j <= (y + R) / S; j++) { const c = i * 65536 + j, l = bins.get(c); l ? l.push(o) : bins.set(c, [o]); } };
  for (const q of roads) if (!q.deck) for (const [x, y, z] of q.pts) drop(x, y, 44, { x, y, z, r: q.half + 8 });
  for (const q of wants) if (q.ring && q.node !== undefined) drop(q.x, q.y, 50, { x: q.x, y: q.y, z: nodes[q.node].z, r: q.ring + 10 });
  const pad = (b, z) => { const o = { b, z, r: 3, x: b.x, y: b.y }; pads.push(o); drop(b.x, b.y, Math.hypot(b.w, b.d) / 2 + 30, o); }; for (const q of yards) pad(q, q.z);
  const solid = marks.filter(b => b.w && b.d), near = new Map(); for (const b of solid) { const R = Math.hypot(b.w, b.d) / 2 + 4; for (let i = Math.floor((b.x - R) / S); i <= (b.x + R) / S; i++) for (let j = Math.floor((b.y - R) / S); j <= (b.y + R) / S; j++) { const c = i * 65536 + j, l = near.get(c); l ? l.push(b) : near.set(c, [b]); } }
  const raised = k.shelf.some(Boolean), tilt = (x, y, e) => { if (raised) e.z += k.lerp(k.shelf, x, y); return bank(x, y, e); }, bank = (x, y, e) => {
    const c = Math.floor(x / S) * 65536 + Math.floor(y / S), l = bins.get(c); if (!l) return e.z; let W = 0, Z = 0, m = 1e9; for (const o of l) { const d = Math.max(0, (o.b ? Math.max(0, outside(o.b, x, y)) : Math.sqrt(sq(o.x - x) + sq(o.y - y))) - o.r); if (d > 36) continue; const w = 1 / sq(sq(d + (o.b ? 1 : 0)) + 6) / (o.b ? 1 : 1 + sq((o.x - x) / 9) + sq((o.y - y) / 9)); W += w; Z += w * o.z; m = Math.min(m, d); } if (!W) return e.z; const z = Z / W; let f = 1 - ease(0, Math.max(8, Math.min(34, Math.abs(z - e.z) * 2.6)), m);
    if (f <= 0) return e.z; f *= ease(2, 8, k.lerp(k.gap, x, y)) * ease(waterEdge + 2, waterEdge + 9, e.water) * (1 - ease(.25, .6, e.city)); for (const b of near.get(c) || []) f *= ease(-1, 2, outside(b, x, y)); return e.z + (z - .06 - e.z) * f; };
  tilt.pad = pad; k.beads = beads; return tilt;
}
