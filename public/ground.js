// What anything built in the countryside has to know first: how far the race track is, whether a plot is dry, free and level,
// and how to make it level. Terraces are cut into the land itself, so the landscape, the paths and the trees all follow them.
// Plain geometry with exact arithmetic, shared by the theme park and the karting track.
import { Exact as Math, sq } from './exact.js';
import { smooth } from './pits.js';
import { placeStands } from './stands.js';
import { router, even } from './routes.js';

const BIN = 64, TWIN = 15.6;            // TWIN: from the edge of a motorway to the far edge of the second carriageway that scene.js lays beside it, away from the pits
/** A plot is { x, y, w, d, rot }: w runs along its front, d is its depth. Kits face +z, which is this way on the map. */
export const front = rot => [Math.sin(rot), -Math.cos(rot)];
export const spot = (b, u, v) => { const co = Math.cos(b.rot), si = Math.sin(b.rot); return [b.x + co * u - si * v, b.y + si * u + co * v]; };
export const local = (b, x, y) => { const co = Math.cos(b.rot), si = Math.sin(b.rot), dx = x - b.x, dy = y - b.y; return [dx * co + dy * si, -dx * si + dy * co]; };
/** Clear ground between a point and a plot, 0 inside it. */
export const beside = (b, x, y) => { const [u, v] = local(b, x, y); return Math.hypot(Math.max(0, Math.abs(u) - b.w / 2), Math.max(0, Math.abs(v) - b.d / 2)); };
const corners = b => [[1, 1], [1, -1], [-1, -1], [-1, 1]].map(([a, d]) => spot(b, a * b.w / 2, d * b.d / 2));
/** True when two plots keep at least `gap` metres between them (measured along their sides). */
export const apart = (a, b, gap = 0) => { if (Math.hypot(a.x - b.x, a.y - b.y) > (Math.hypot(a.w, a.d) + Math.hypot(b.w, b.d)) / 2 + gap) return true; const A = corners(a), B = corners(b); for (const r0 of [a.rot, b.rot]) for (const t of [r0, r0 + Math.PI / 2]) { const co = Math.cos(t), si = Math.sin(t), f = q => { let lo = 1e18, hi = -1e18; for (const [x, y] of q) { const v = x * co + y * si; lo = Math.min(lo, v); hi = Math.max(hi, v); } return [lo, hi]; }, [a0, a1] = f(A), [b0, b1] = f(B); if (a1 + gap <= b0 || b1 + gap <= a0) return true; } return false; };

/** Terraces. world.js asks `shape` for every height it gives out. The drawn landscape is a grid of `cell` metres, so a terrace is
 *  level for one cell more than the plot that stands on it, and then runs out into the natural slope. */
export function earthworks(box) {
  const bins = new Map(), cell = Math.max(9, Math.sqrt((box.x1 - box.x0) * (box.y1 - box.y0) / 60000)), rim = cell * 1.42, work = { cell, rim, list: [], gap: null, held: null };
  const key = (x, y) => Math.floor(x / BIN) * 65536 + Math.floor(y / BIN);
  work.add = q => { q.skirt = Math.max(9, q.cut * 3.6); const R = Math.hypot(q.w, q.d) / 2 + rim + q.skirt; for (let i = Math.floor((q.x - R) / BIN); i <= (q.x + R) / BIN; i++) for (let j = Math.floor((q.y - R) / BIN); j <= (q.y + R) / BIN; j++) { const k = i * 65536 + j, l = bins.get(k); l ? l.push(q) : bins.set(k, [q]); } work.list.push(q); return q; };
  work.drop = q => { for (const l of [work.list, ...bins.values()]) { const i = l.indexOf(q); if (i >= 0) l.splice(i, 1); } };
  work.shape = (x, y, e) => {
    const l = bins.get(key(x, y)); if (!l) return e; let W = 0, Z = 0, top = 0; for (const q of l) { const w = 1 - smooth(rim, rim + q.skirt, beside(q, x, y)); if (w <= 0) continue; const v = w / (1.0005 - w); W += v; Z += v * q.z; top = Math.max(top, w); }
    if (!W) return e; let up = (Z / W - e.z) * top; if (e.d < 120 && work.gap) { const g = work.gap(x, y); up *= Math.max(0, Math.min(1, (g - 2) / 6)); up = Math.min(up, sq(Math.max(0, g - 3)) * .04); } if (work.held) up *= smooth(cell * .6, cell * 1.5, work.held(x, y)); e.z += up; return e; };       // the verge of the race track stays as it is, and a bank rises slowly from it: on a long lap the drawn land has cells of 17 m, and a steep bank would show through the road
  return work;
}

/** The surveyor: measures the site after the town has taken its share of the land. */
export function survey({ c, box, near, height, town, taken2, overhead, waterEdge, side, isCity, works, network }) {
  const P = c.points, co = P.map(p => Math.cos(p.h)), si = P.map(p => Math.sin(p.h));
  /** Metres between a point and the nearest barrier, or the edge of the paddock on the pit side. Below zero it is inside. */
  const gap = (x, y) => { let d = 1e9; near(x, y, 3, p => { if (p.sub && p.bury) return; const dx = x - p.x, dy = y - p.y, u = dy * co[p.i] - dx * si[p.i], e = Math.sqrt(dx * dx + dy * dy) - (p.pit && u * p.pit.off > 0 ? p.pit.edge : Math.max(p.e + (p.place === 'highway' && u * side < 0 ? TWIN : 0), u > 0 ? p.wl : p.wr)); if (e < d) d = e; }); return d; };
  // What the town has built keeps the ground it stands on: a terrace fades out before it reaches a landmark, a house or a street.
  const held = new Map(); for (const o of [...town.marks, ...(town.lots || [])]) if (o.w && o.d) { const b = { rot: 0, ...o }, R = Math.hypot(b.w, b.d) / 2 + works.cell * 1.6; for (let i = Math.floor((b.x - R) / BIN); i <= (b.x + R) / BIN; i++) for (let j = Math.floor((b.y - R) / BIN); j <= (b.y + R) / BIN; j++) { const k = i * 65536 + j, l = held.get(k); l ? l.push(b) : held.set(k, [b]); } }
  works.held = (x, y) => { let d = town.street(x, y); for (const b of held.get(Math.floor(x / BIN) * 65536 + Math.floor(y / BIN)) || []) d = Math.min(d, beside(b, x, y)); return d; };
  works.gap = gap; const stands = placeStands(c, { ...town, height, side }), inBox = (x, y, m) => x > box.x0 + m && x < box.x1 - m && y > box.y0 + m && y < box.y1 - m, dry = (x, y, m) => height(x, y).water > waterEdge + m;
  const firm = (x, y, m, e) => { e ??= height(x, y); return !e.city && e.water > waterEdge + m; };          // country, and dry
  /** Nothing within m metres, and at least `lap` metres to the race track. The grandstands' places are kept free. */
  const open = (x, y, m, lap, e = null) => inBox(x, y, 14) && (lap < 0 || gap(x, y) >= lap) && stands.every(s => Math.abs(s.mx - x) > 24 + m || Math.abs(s.my - y) > 24 + m || Math.hypot(s.mx - x, s.my - y) > 24 + m) && town.clear(x, y, m) && overhead(x, y) > 9 + m && firm(x, y, 11 + m * .5, e);       // the quick questions first
  // Railways, freeways and monorails on stilts: people may walk below where the deck is high enough. The piers come later and keep off the footpaths, see network.js.
  const decks = new Map(), deck = (x, y, z, half) => { const m = half + 4; for (let i = Math.floor((x - m) / BIN); i <= (x + m) / BIN; i++) for (let j = Math.floor((y - m) / BIN); j <= (y + m) / BIN; j++) { const k = i * 65536 + j, l = decks.get(k), q = { x, y, z, m }; l ? l.push(q) : decks.set(k, [q]); } };
  for (const l of [...network.rails, ...network.roads, ...(town.transit?.lines || []).filter(l => l.kind === 'monorail')]) for (const p of l.pts) deck(p.x, p.y, p.z, l.half || 3.2); for (const d of network.decks) for (const p of d.pts) deck(p[0], p[1], p[2], 4);
  const under = (x, y) => { if (!inBox(x, y, 14) || isCity(x, y) || gap(x, y) < 8 || !dry(x, y, 13) || town.street(x, y) < 6 || town.marks.some(b => beside({ w: 80, d: 80, rot: 0, ...b }, x, y) < 5)) return false; const g = height(x, y).z; return (decks.get(Math.floor(x / BIN) * 65536 + Math.floor(y / BIN)) || []).every(p => Math.abs(p.x - x) > p.m || Math.abs(p.y - y) > p.m || p.z - g > 6.2); };
  /** Points all over a plot, no more than `step` apart. */
  const over = (b, step = 8, m = 0) => { const nu = Math.max(1, Math.ceil((b.w + 2 * m) / step)), nv = Math.max(1, Math.ceil((b.d + 2 * m) / step)), out = []; for (let i = 0; i <= nu; i++) for (let j = 0; j <= nv; j++) out.push(spot(b, (i / nu - .5) * (b.w + 2 * m), (j / nv - .5) * (b.d + 2 * m))); return out; };
  /** Lowest, highest and mean height of a plot. */
  const lie = b => { let lo = 1e9, hi = -1e9, z = 0; const q = over(b, 10); for (const [x, y] of q) { const h = height(x, y).z; lo = Math.min(lo, h); hi = Math.max(hi, h); z += h / q.length; } return { lo, hi, z }; };
  /** May this plot be moved up or down by dz? Only where nothing of the town stands on the bank round it. */
  const calm = (b, dz) => dz < .6 || over(b, 10, works.rim + Math.max(works.cell * 1.5, dz * 3.2)).every(([x, y]) => works.held(x, y) > 0);
  /** Mark a plot as taken for everyone who comes later. The list holds squares, so a turned plot is covered by several small ones. */
  const reserve = (b, m = 2) => { const nu = Math.max(1, Math.round(b.w / 14)), nv = Math.max(1, Math.round(b.d / 14)), a = b.w / nu / 2, d = b.d / nv / 2, cs = Math.abs(Math.cos(b.rot)), sn = Math.abs(Math.sin(b.rot)), r = Math.max(a * cs + d * sn, a * sn + d * cs) + m; for (let i = 0; i < nu; i++) for (let j = 0; j < nv; j++) { const [x, y] = spot(b, (i + .5 - nu / 2) * 2 * a, (j + .5 - nv / 2) * 2 * d); taken2.push({ x, y, r }); } };
  return { c, P, box, near, height, town, overhead, waterEdge, side, isCity, works, gap, stands, inBox, dry, open, under, over, lie, calm, reserve, taken: taken2 };
}

/** A lane from a plot to the service road that runs behind the barriers of the circuit, or null when there is no way through.
 *  `doors` say where it may leave the plot and in which direction, in plot coordinates: [u, v, du, dv]. The cheapest one wins. */
export function laneOut(site, b, doors, R = 280) {
  const { P, box } = site, gates = doors.map(([u, v]) => spot(b, u, v)), from = doors.map(([u, v, du, dv]) => spot(b, u + du * 9, v + dv * 9)), goals = [], area = { x0: Math.max(box.x0, b.x - R), x1: Math.min(box.x1, b.x + R), y0: Math.max(box.y0, b.y - R), y1: Math.min(box.y1, b.y + R) };
  const at = (p, sd) => { const o = sd * ((sd > 0 ? p.wl : p.wr) + 12.5); return [p.x - Math.sin(p.h) * o, p.y + Math.cos(p.h) * o]; }, there = (p, sd) => p.armco && !(p.pit && p.pit.off * sd > 0) && p.k * sd * ((sd > 0 ? p.wl : p.wr) + 15.5) < .8 && site.gap(...at(p, sd)) > 11 && site.open(...at(p, sd), 3, 11), n = P.length;
  // it may only come out where the service road runs on to both sides
  for (const p of P) if (p.i % 3 === 0 && Math.abs(p.x - b.x) < R && Math.abs(p.y - b.y) < R) for (const sd of [1, -1]) if ([0, -6, 6, -3, 3].every(j => there(P[(p.i + j + n) % n], sd))) goals.push(at(p, sd));
  if (!goals.length) return null; const net = router(area, 7, (x, y) => { const [s, t] = local(b, x, y); return (Math.abs(s) < b.w / 2 + 6 && Math.abs(t) < b.d / 2 + 6) || !site.open(x, y, 3.5, 12) ? 0 : 1; }), way = net.find(from, goals.filter(q => net.open(...q))); if (!way) return null;
  const leg = way.legs[0], k = from.findIndex(q => q[0] === leg[0][0] && q[1] === leg[0][1]), q = even([gates[k], ...leg], 4), end = q.at(-1); for (let t = 0; t < 9; t++) for (let i = 2; i < q.length - 1; i++) { const x = (q[i - 1][0] + 2 * q[i][0] + q[i + 1][0]) / 4, y = (q[i - 1][1] + 2 * q[i][1] + q[i + 1][1]) / 4; if (beside(b, x, y) > 4 && site.open(x, y, 2.5, 10)) q[i] = [x, y]; }      // no sharp corners
  for (const [x, y] of q) { const d = Math.hypot(x - end[0], y - end[1]); if (d > 8) site.taken.push({ x, y, r: d < 13 ? 1.6 : 3.4 }); } return q;       // the last bit lies on the service road, which must not be interrupted there
}
