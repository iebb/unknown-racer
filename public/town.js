// The city. One street network covers all the urban land, out to the edge of the map or to the water that ends it.
// Streets follow a direction field set by the circuit, so blocks bend with the road; the circuit itself is one of the
// streets, closed for the race. Everything here is plain geometry: the scene draws it.
import { Exact as Math, sq } from './exact.js';
import { wantsPark } from './park.js';
import { PLACES, styleOf } from './settings.js';
const heavy = x => x * Math.sqrt(x), soft = x => Math.sqrt(x) * Math.sqrt(Math.sqrt(x));
const TAU = Math.PI * 2, wrap = a => Math.atan2(Math.sin(a), Math.cos(a));
const STEP = 6, HALF = 4.5, WIDE = 8.4;                       // street sample spacing, half width of a street and of an avenue

/** Plots reserved before any street is laid. w runs along the building's front, d is its depth. */
export const PLOTS = {
  school: { w: 62, d: 50 }, pool: { w: 60, d: 44 }, castle: { w: 66, d: 66 }, church: { w: 26, d: 44 }, stadium: { w: 118, d: 92 },
  square: { w: 44, d: 40 }, hospital: { w: 56, d: 42 }, market: { w: 52, d: 30 }, port: { w: 104, d: 56 }, airport: { w: 620, d: 168 }, hangars: { w: 104, d: 60 }, watch: { w: 34, d: 28 }, huts: { w: 74, d: 46 }, relic: { w: 40, d: 38 },
  funfair: { w: 154, d: 98 }, campsite: { w: 98, d: 68 }, manor: { w: 96, d: 76 }, mills: { w: 98, d: 68 }, telescope: { w: 56, d: 50 }, drivein: { w: 84, d: 66 }, dinos: { w: 72, d: 52 }, stones: { w: 46, d: 46 }, vineyard: { w: 104, d: 70 }, balloons: { w: 90, d: 62 }, turbine: { w: 12, d: 12 },
  skydeck: { w: 132, d: 40 }, lotus: { w: 44, d: 44 }, domes: { w: 84, d: 44 }, flyer: { w: 92, d: 24 }, grove: { w: 78, d: 56 }, dolphin: { w: 20, d: 20 }, heliport: { w: 64, d: 44 },
};
const corners = b => { const co = Math.cos(b.rot), si = Math.sin(b.rot); return [[1, 1], [1, -1], [-1, -1], [-1, 1]].map(([a, d]) => [b.x + co * a * b.w / 2 - si * d * b.d / 2, b.y + si * a * b.w / 2 + co * d * b.d / 2]); };
const apart = (a, b, gap = .25) => { for (const r0 of [a.rot, b.rot]) for (const t of [r0, r0 + Math.PI / 2]) { const co = Math.cos(t), si = Math.sin(t), f = q => { let lo = 1e9, hi = -1e9; for (const [x, y] of q.c) { const v = x * co + y * si; lo = Math.min(lo, v); hi = Math.max(hi, v); } return [lo, hi]; }, [a0, a1] = f(a), [b0, b1] = f(b); if (a1 < b0 + gap || b1 < a0 + gap) return true; } return false; };
const within = (b, x, y, m) => { const dx = x - b.x, dy = y - b.y, co = Math.cos(b.rot), si = Math.sin(b.rot); return Math.abs(dx * co + dy * si) < b.w / 2 + m && Math.abs(-dx * si + dy * co) < b.d / 2 + m; };
class Bins { constructor(size) { this.s = size; this.m = new Map(); } key(x, y) { return Math.floor(x / this.s) * 65536 + Math.floor(y / this.s); } add(x, y, v) { const k = this.key(x, y), l = this.m.get(k); l ? l.push(v) : this.m.set(k, [v]); }
  around(x, y) { const a = Math.floor(x / this.s), b = Math.floor(y / this.s), out = []; for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) { const l = this.m.get((a + i) * 65536 + b + j); if (l) for (let k = 0; k < l.length; k++) out.push(l[k]); } return out; } }

export function growTown({ c, airfield, r, E, box, near, height, isCity, rail, waterEdge, river, isle = () => 0, isles = 1, freeway = null, beyond = null, wild = () => 0 }) {
  const S = styleOf(c), ramparts = [], P = c.points, n = P.length, L = c.length, lots = [], marks = [], streets = [], junctions = [], decks = [], closures = [], net = { nodes: [], edges: [] };
  const inBox = (x, y, m) => x > box.x0 + m && x < box.x1 - m && y > box.y0 + m && y < box.y1 - m, dry = (x, y, m) => height(x, y).water > waterEdge + m;
  const urbanLap = P.some(p => p.place === 'city');
  // Room the circuit keeps for itself: barriers and pavement in town, run-off and stands elsewhere, the pit building.
  const need = (p, u) => p.tunnel && p.sub ? (p.bury ? 8 : E + 12) : p.tunnel ? E + 30 : p.pit && u * p.pit.off > 0 ? p.pit.edge + 3 : p.pit?.home || p.piece === 0 && [-12, 12].some(k => P[(p.i + k + n) % n].pit?.home) ? E + 34 : p.place === 'city' ? E + 7.4 : p.place === 'highway' ? E + 12 : (u > 0 ? p.rl : p.rr) + 9, left = (p, x, y) => (y - p.y) * Math.cos(p.h) - (x - p.x) * Math.sin(p.h);
  const closest = (x, y) => { let d = 1e9, q = null; near(x, y, 2, p => { const e = Math.hypot(p.x - x, p.y - y) - need(p, left(p, x, y)); if (e < d) { d = e; q = p; } }); return [d, q]; }, spare = (x, y) => closest(x, y)[0];
  const railGap = (x, y) => (rail ? rail.gap(x, y) : 1e9);

  // ---- direction field: four-way symmetric, strongest beside the circuit
  const G = 45, gx = Math.ceil((box.x1 - box.x0) / G) + 1, gy = Math.ceil((box.y1 - box.y0) / G) + 1, F = new Float32Array(gx * gy * 2), a0 = r() * TAU, some = P.filter((_, i) => i % 4 === 0);
  const plans = Array.from({ length: isles }, (_, k) => { const own = isles > 1 ? P.filter(p => p.isle === k) : P, kind = PLACES[c.setting]?.old ? 'old' : isles < 2 ? ['follow', 'follow', 'ring', 'old'][Math.floor(a0 * 9) % 4] : ['grid', 'ring', 'old'][(k + Math.floor(a0 * 7)) % 3]; let x = 0, y = 0; for (const p of own) { x += p.x / own.length; y += p.y / own.length; } return { kind, x, y, a: r() * TAU, D: { follow: 53, grid: 66, ring: 56, old: isles < 2 ? 49 : 44 }[kind], tall: isles < 2 ? 1 : { grid: 1.15, ring: .5, old: .12 }[kind] }; });
  for (let j = 0, m = 0; j < gy; j++) for (let i = 0; i < gx; i++, m += 2) { const x = box.x0 + i * G, y = box.y0 + j * G; let u = Math.cos(a0) * 4e-8, v = Math.sin(a0) * 4e-8; for (const p of some) { const w = 1 / heavy(sq(p.x - x) + sq(p.y - y) + 700); u += w * Math.cos(4 * p.h); v += w * Math.sin(4 * p.h); } let l = Math.hypot(u, v) || 1; u /= l; v /= l; const q = plans[isle(x, y)]; if (q.kind !== 'follow') { let d = 1e9; for (const p of some) d = Math.min(d, sq(p.x - x) + sq(p.y - y)); const w = Math.min(2.2, Math.max(0, Math.sqrt(d) - 45) / 38), a = q.kind === 'ring' ? Math.atan2(y - q.y, x - q.x) : q.a + (q.kind === 'old' ? .55 * Math.sin(x * .012 + q.a) + .45 * Math.sin(y * .014) : 0); u += w * Math.cos(4 * a); v += w * Math.sin(4 * a); l = Math.hypot(u, v) || 1; u /= l; v /= l; } F[m] = u; F[m + 1] = v; }
  const field = (x, y, toward) => { const u = Math.max(0, Math.min(gx - 1.001, (x - box.x0) / G)), v = Math.max(0, Math.min(gy - 1.001, (y - box.y0) / G)), i = Math.floor(u), j = Math.floor(v), f = u - i, g = v - j; let a = 0, b = 0; for (const [di, dj, w] of [[0, 0, (1 - f) * (1 - g)], [1, 0, f * (1 - g)], [0, 1, (1 - f) * g], [1, 1, f * g]]) { const m = ((j + dj) * gx + i + di) * 2; a += F[m] * w; b += F[m + 1] * w; } const h = Math.atan2(b, a) / 4; return h + Math.round(wrap(toward - h) / (Math.PI / 2)) * Math.PI / 2; };

  // ---- landmarks take their plots first. The whole footprint must clear the lap, not just its corners
  // the roads that carry on past each street corner are spoken for before any landmark is placed
  const verge = []; if (urbanLap) for (const q of c.pieces) { if (q.type !== 'bend' || Math.abs(q.ang) < .5) continue; const own = P.filter(p => p.piece === q.id), a = own[0], b = own.at(-1), det = Math.cos(a.h) * Math.sin(b.h) - Math.sin(a.h) * Math.cos(b.h); if (Math.abs(det) < .35 || !own.every(p => p.place === 'city')) continue; const t = ((b.x - a.x) * Math.sin(b.h) - (b.y - a.y) * Math.cos(b.h)) / det; for (const dir of [a.h, b.h + Math.PI]) for (let u = 14; u < 110; u += 12) verge.push([a.x + Math.cos(a.h) * t + Math.cos(dir) * u, a.y + Math.sin(a.h) * t + Math.sin(dir) * u]); }
  const hitsLap = b => verge.some(([x, y]) => within(b, x, y, 9)) || P.some(p => !(p.sub && p.bury) && Math.abs(p.x - b.x) < 360 && Math.abs(p.y - b.y) < 360 && within(b, p.x, p.y, Math.max(p.wl || E, p.wr || E, p.pit ? p.pit.edge : 0) + 6));
  const QUAY = new Set(['skydeck', 'lotus', 'domes', 'flyer', 'grove', 'dolphin', 'port']), inland = (x, y) => height(x, y).water - waterEdge, toWater = (x, y) => Math.atan2(inland(x, y - 12) - inland(x, y + 12), inland(x - 12, y) - inland(x + 12, y));
  const big = (kind, tries, ok = () => true, quay = false) => { const s = PLOTS[kind]; for (let t = 0; t < tries; t++) {
    const x = box.x0 + 70 + r() * (box.x1 - box.x0 - 140), y = box.y0 + 70 + r() * (box.y1 - box.y0 - 140), e = height(x, y); if (quay ? e.water < waterEdge + s.d / 2 + 13 || e.water > waterEdge + s.d / 2 + 58 : e.water < waterEdge + 40) continue; if (!ok(x, y, e)) continue;
    const b = { kind, x, y, w: s.w, d: s.d, rot: quay ? toWater(x, y) + Math.PI / 2 : field(x, y, r() * TAU) }; b.c = corners(b); b.R = Math.hypot(s.w, s.d) / 2; if (hitsLap(b)) continue; const gu = Math.max(2, Math.ceil(s.w / 14)), gv = Math.max(2, Math.ceil(s.d / 14)), rim = []; for (let i = 0; i <= gu; i++) for (let j = 0; j <= gv; j++) { const u = (i / gu - .5) * s.w, v = (j / gv - .5) * s.d; rim.push([x + Math.cos(b.rot) * u - Math.sin(b.rot) * v, y + Math.sin(b.rot) * u + Math.cos(b.rot) * v]); }
    if (rim.some(([u, v]) => !inBox(u, v, 16) || spare(u, v) < 9 || railGap(u, v) < 16 || !dry(u, v, quay ? 9 : 16)) || marks.some(q => Math.hypot(q.x - x, q.y - y) < (flying || (quay && QUAY.has(q.kind)) ? b.R + q.R + 6 : Math.max(q.kind === kind ? (kind === 'turbine' ? 95 : 420) : 150, b.R + (q.R || 70) + 14)))) continue;
    const zs = rim.map(([u, v]) => height(u, v).z); b.z = Math.max(...zs); b.base = Math.min(...zs); if (b.z - b.base > (kind === 'castle' ? 16 : kind === 'airport' ? 9 : kind === 'funfair' ? 8 : 5)) continue; b.seed = r(); marks.push(b); return b; } };
  const flying = c.world === 'airport'; if (!flying && isles === 1 && r() < .4) big('airport', 900, (x, y) => !isCity(x, y)) || big('airport', 500);
  const town = (x, y) => isCity(x, y), km2 = (box.x1 - box.x0) * (box.y1 - box.y0) / 1e6, sight = R => (x, y) => { let d = 1e9; for (const p of some) d = Math.min(d, sq(p.x - x) + sq(p.y - y)); return d < R * R; }, by = sight(150);
  if (urbanLap) { for (const [kind, k] of [['stadium', .7], ['pool', 1.4], ['castle', .5], ['school', 1.5], ['church', 1.3], ['square', 1], ['hospital', .5], ['market', .7]]) for (let q = 0; q < Math.max(1, Math.round(k * km2 * .55 + r() * .8)); q++) big(kind, 160, (x, y) => town(x, y) && (q > 0 || by(x, y))) || big(kind, 60, town); }
  else if (flying) { for (const q of airfield.plots) { const b = { ...q, w: PLOTS[q.kind].w, d: PLOTS[q.kind].d }; b.c = corners(b); b.R = Math.hypot(b.w, b.d) / 2; if (hitsLap(b) || b.c.some(([u, v]) => !inBox(u, v, 8) || !dry(u, v, 12))) continue; const zs = b.c.map(([u, v]) => height(u, v).z); b.z = Math.max(...zs); b.base = Math.min(...zs); b.seed = r(); marks.push(b); } }
  else { big('castle', 500, (x, y, e) => sight(230)(x, y) && e.d > 55); if (r() < .6) big('church', 300, (x, y) => sight(170)(x, y)); }
  // the waterfront: a few showpieces facing the river or the bay, and a heliport for whoever can afford one
  if (urbanLap) { const show = ['skydeck', 'flyer', 'lotus', 'domes', 'grove', 'dolphin'].map(k => [r() * (k === 'dolphin' || k === 'grove' ? 1.3 : 1), k]).sort((a, b) => a[0] - b[0]).map(q => q[1]); let got = 0; for (const k of show) if (got < 4 && (big(k, 900, (x, y) => town(x, y) && sight(210)(x, y), true) || big(k, 500, town, true))) got++; big('heliport', 400, (x, y) => town(x, y) && sight(260)(x, y)) || big('heliport', 300); }
  else if (!flying) big('heliport', 500, (x, y) => sight(210)(x, y));
  // out in the country every circuit draws its own handful of sights, unless a theme park takes the whole site (park.js)
  if (!flying && P.some(p => p.place === 'country') && !wantsPark(c)) {
    const rural = R => (x, y) => !isCity(x, y) && sight(R)(x, y);
    const pool = ['campsite', 'manor', 'mills', 'telescope', 'drivein', 'dinos', 'stones', 'vineyard', 'balloons', 'turbine'], left = urbanLap ? 2 : 4; for (let k = 0; k < left; k++) { const kind = pool.splice(Math.floor(r() * pool.length), 1)[0]; for (let q = 0; q < (kind === 'turbine' ? 5 : 1); q++) big(kind, 500, rural(kind === 'campsite' ? 150 : 260)); }
  }
  // a container dock stands on the quay itself: its front edge in the water, its back on dry land
  if (urbanLap && beyond) for (let t = 0; t < 2600 && !marks.some(b => b.kind === 'port'); t++) {
    const x = box.x0 + 80 + r() * (box.x1 - box.x0 - 160), y = box.y0 + 80 + r() * (box.y1 - box.y0 - 160), b0 = beyond(x, y); if (b0 > -18 || b0 < -34 || !town(x, y) || wild(x, y) > .1) continue; const gx = beyond(x + 14, y) - beyond(x - 14, y), gy = beyond(x, y + 14) - beyond(x, y - 14), sea = Math.atan2(gy, gx), b = { kind: 'port', x, y, w: PLOTS.port.w, d: PLOTS.port.d, rot: sea + Math.PI / 2 }; b.c = corners(b); b.R = Math.hypot(b.w, b.d) / 2; if (hitsLap(b)) continue;
    const front = [-1, -.5, 0, .5, 1].map(k => [x + Math.cos(sea) * 28 - Math.sin(sea) * 52 * k, y + Math.sin(sea) * 28 + Math.cos(sea) * 52 * k]), back = front.map(([u, v]) => [u - Math.cos(sea) * 56, v - Math.sin(sea) * 56]); if (front.some(([u, v]) => beyond(u, v) < -4 || beyond(u + Math.cos(sea) * 30, v + Math.sin(sea) * 30) < 16) || back.some(([u, v]) => beyond(u, v) > -24) || [...front, ...back].some(([u, v]) => !inBox(u, v, 20) || spare(u, v) < 9 || railGap(u, v) < 16) || marks.some(q => Math.hypot(q.x - x, q.y - y) < 130)) continue;
    b.z = Math.max(...back.map(q => height(...q).z)) + .2; b.base = -14; if (b.z > 9) continue; b.seed = r(); b.sea = sea; marks.push(b);
  }
  const onMark = (x, y, m) => marks.some(b => Math.abs(b.x - x) < 70 + (b.R || 40) && Math.abs(b.y - y) < 70 + (b.R || 40) && within(b, x, y, m));

  const samples = new Bins(64), SEG = 40, segs = new Map();
  const addSeg = (a, b, half = HALF) => { for (let i = Math.floor((Math.min(a[0], b[0]) - 16) / SEG); i <= (Math.max(a[0], b[0]) + 16) / SEG; i++) for (let j = Math.floor((Math.min(a[1], b[1]) - 16) / SEG); j <= (Math.max(a[1], b[1]) + 16) / SEG; j++) { const k = i * 65536 + j, l = segs.get(k); l ? l.push([a, b, half]) : segs.set(k, [[a, b, half]]); } };
  const street = (x, y) => { let d = 1e9; for (const [a, b, half] of segs.get(Math.floor(x / SEG) * 65536 + Math.floor(y / SEG)) || []) { const dx = b[0] - a[0], dy = b[1] - a[1], t = Math.max(0, Math.min(1, ((x - a[0]) * dx + (y - a[1]) * dy) / (dx * dx + dy * dy || 1))); d = Math.min(d, Math.hypot(a[0] + dx * t - x, a[1] + dy * t - y) - half); } return d; };

  if (urbanLap) {
    // ---- streets: traced through the field, never closer than a block to a parallel one
    let mate = -1; const D = 53, plan = (x, y) => plans[isle(x, y)], all = [], crowded = (x, y, h, id, at, D1 = plan(x, y).D) => { for (const q of samples.around(x, y)) { if (q.id === mate || (q.id === id && Math.abs(q.at - at) < 14)) continue; const d = sq(q.x - x) + sq(q.y - y); if (d < D1 * D1 && Math.abs(Math.sin(q.h - h)) < .55) return true; } return false; };
    const beside = (x, y, h) => { let hit = false; near(x, y, 1, p => { if (p.place !== 'city' || p.sub) return; const d = Math.hypot(p.x - x, p.y - y); if (d < 49 && Math.abs(Math.sin(p.h - h)) < .6) hit = true; }); return hit; };
    const bridges = [], openAt = p => !p.tunnel && !(p.pit && (p.pit.home || p.pit.wall)) && !(p.piece === 0 && [-12, 12].some(k => P[(p.i + k + n) % n].pit?.home)) && !p.sub && !p.span, limit = (p, x, y) => { if (!openAt(p) || p.pit && left(p, x, y) * p.pit.off > 0) return need(p, left(p, x, y)) - 3; return p.place === 'city' ? E + 4.2 : Math.max(E + 3, (left(p, x, y) > 0 ? p.wl : p.wr) || 0) + 1.6; };
    // nearest barrier: how far this point is behind it, and whose it is
    const fence = (x, y) => { let gate = null, gap = 1e9; near(x, y, 2, p => { if (p.sub && p.tunnel) return; const d = Math.hypot(p.x - x, p.y - y) - limit(p, x, y); if (d < gap) { gap = d; gate = p; } }); return [gap, gate]; };
    function run(x, y, h, id, dir, tight = plan(x, y).D) {
      const out = []; for (let k = 1; k < 420; k++) {
        const t = field(x, y, h); h += Math.max(-.1, Math.min(.1, wrap(t - h))); x += Math.cos(h) * STEP; y += Math.sin(h) * STEP;
        if (!inBox(x, y, 3)) return { out, end: 'map' }; if (!town(x, y) && !(river && !dry(x, y, 8))) return { out, end: 'limit' }; if (onMark(x, y, 8)) return { out, end: 'mark' };
        if (!dry(x, y, 11)) {                               // streets may cross a river, at right angles and not too often
          if (!river || bridges.some(b => Math.hypot(b[0] - x, b[1] - y) < 190)) return { out, end: 'water' }; let u = x, v = y, m = 0; while (m < 16 && !dry(u, v, 11)) { u += Math.cos(h) * STEP; v += Math.sin(h) * STEP; m++; }
          if (m > 14 || !dry(u, v, 11) || !inBox(u, v, 30) || spare(u, v) < 20 || !town(u, v)) return { out, end: 'water' }; let clash = false; for (let q = 0; q <= m; q++) if (spare(x + Math.cos(h) * STEP * q, y + Math.sin(h) * STEP * q) < 8) clash = true; if (clash) return { out, end: 'water' };
          bridges.push([x, y]); for (let q = -1; q <= m; q++) out.push([x + Math.cos(h) * STEP * q, y + Math.sin(h) * STEP * q, h, 1]); x = u; y = v; continue;
        }
        const [gap, gate] = fence(x, y);
        if (gap < 0) { const s = -(x - gate.x) * Math.sin(gate.h) + (y - gate.y) * Math.cos(gate.h) > 0 ? 1 : -1, ok = openAt(gate) && Math.abs(Math.sin(gate.h - h)) > .55; if (ok) out.push([x, y, h, 0]); return { out, end: ok ? 'track' : 'wall', gate: gate.i, side: s, h }; }
        if (crowded(x, y, h, id, dir * k, k < 12 ? tight : plan(x, y).D) || (k > (tight < 40 ? 9 : 0) && beside(x, y, h))) return { out, end: 'near' }; out.push([x, y, h, 0]);
      } return { out, end: 'long' };
    }
    function lay(x, y, h, both, from = null) {
      if (!inBox(x, y, 6) || !town(x, y) || !dry(x, y, 11) || onMark(x, y, 8) || all.length > 900) return; const id = all.length; if (from ? crowded(x, y, h, id, 0, 30) : spare(x, y) < -2 || crowded(x + Math.cos(h) * 8, y + Math.sin(h) * 8, h, id, 0) || beside(x, y, h)) return;
      const f = run(x, y, h, id, 1, from ? 34 : undefined), b = from ? { out: [], ...from } : both ? run(x, y, h + Math.PI, id, -1) : { out: [], end: 'tee' }; const pts = [...b.out.reverse().map(([u, v, a, w]) => [u, v, a + Math.PI, w]), [x, y, h, 0], ...f.out]; if (pts.length < (from ? (f.end === 'near' ? 2 : 4) : 7)) return;
      const st = { id, pts, ends: [b, f] }; all.push(st); pts.forEach(([u, v, a], i) => samples.add(u, v, { x: u, y: v, h: a, id, at: i - b.out.length }));
      // a street that meets the circuit carries on behind the barrier on the other side, in the same line
      for (const [e, q] of [[b, pts[0]], [f, pts.at(-1)]]) if (e.end === 'track' && e !== b || e === b && !from && e.end === 'track') {
        const dir = e.h; let u = q[0], v = q[1], k = 0, over = false; for (; k < 70; k++) { u += Math.cos(dir) * 2; v += Math.sin(dir) * 2; const [gap, g] = fence(u, v); if (gap < -4) over = true; if (over && gap >= 0) { if (openAt(g)) { const keep = mate; mate = id; const side = left(g, u, v) > 0 ? 1 : -1, go = lay(u, v, dir, false, { end: 'track', gate: g.i, side }); mate = keep; if (go) seed(go); } break; } }
      }
      return st;
    }
    const queue = [], late = [], seed = st => { if (!st) return; const m = st.pts.length, wide = 62 + r() * 34; for (let i = 5; i < m; i += 9) { const [x, y, h] = st.pts[i]; for (const s of [1, -1]) { queue.push([x - Math.sin(h) * s * wide, y + Math.cos(h) * s * wide, h, true]); late.push([x - Math.sin(h) * s * 57, y + Math.cos(h) * s * 57, h, true]); } } for (let i = 3 + Math.floor(r() * 8); i < m - 2; i += 15 + Math.floor(r() * 5)) { const [x, y, h] = st.pts[i]; for (const s of [1, -1]) queue.push([x - Math.sin(h) * s * 1, y + Math.cos(h) * s * 1, h + s * Math.PI / 2, true]); } };
    const off = (p, o) => [p.x - Math.sin(p.h) * o, p.y + Math.cos(p.h) * o]; let since = 99;
    // At a street corner the lap turns off a road that carries on: both roads continue beyond the barriers, so it is a real crossroads.
    for (const q of c.pieces) {
      if (q.type !== 'bend' || !q.src.plain || Math.abs(q.ang) < .6) continue; const own = P.filter(p => p.piece === q.id), a = own[0], b = own.at(-1); if (!own.every(p => p.place === 'city' && openAt(p) && !p.bridge)) continue;
      const det = Math.cos(a.h) * Math.sin(b.h) - Math.sin(a.h) * Math.cos(b.h); if (Math.abs(det) < .4) continue; const t = ((b.x - a.x) * Math.sin(b.h) - (b.y - a.y) * Math.cos(b.h)) / det, X = a.x + Math.cos(a.h) * t, Y = a.y + Math.sin(a.h) * t;
      for (const dir of [a.h, b.h + Math.PI]) { let u = X, v = Y; for (let k = 0; k < 30; k++) { u += Math.cos(dir) * 2; v += Math.sin(dir) * 2; const [gap, g] = fence(u, v); if (gap < 0) continue; if (openAt(g)) { const st = lay(u, v, dir, false, { end: 'track', gate: g.i, side: left(g, u, v) > 0 ? 1 : -1 }); if (st) seed(st); } break; } }
    }
    for (const p of P) { since++; if (p.place !== 'city' || !openAt(p) || p.bridge || Math.abs(p.k) > 1 / 100 || since < 22) continue; since = 0; const one = lay(...off(p, E + 12), p.h + Math.PI / 2, true); mate = one ? one.id : -1; const two = lay(...off(p, -E - 12), p.h - Math.PI / 2, true); mate = -1; seed(one); seed(two); }     // the same street, cut in two by the circuit
    for (const p of P) if (p.place === 'city' && p.i % 12 === 0) for (const s of [1, -1]) queue.push([...off(p, s * 60), p.h, true]);
    if (!all.length) for (let k = 0; k < 40; k++) queue.push([box.x0 + r() * (box.x1 - box.x0), box.y0 + r() * (box.y1 - box.y0), r() * TAU, true]);
    for (let g = 0; g < 14; g++) for (let q = 0; q < 14; q++) late.push([box.x0 + (g + .5) / 14 * (box.x1 - box.x0), box.y0 + (q + .5) / 14 * (box.y1 - box.y0), g, true]);
    for (let q = 0; q < queue.length && q < 60000; q++) seed(lay(...queue[q])); for (let q = 0; q < late.length; q++) { const st = lay(...late[q]); if (st) { const at = queue.length; seed(st); for (let k = at; k < queue.length; k++) seed(lay(...queue[k])); } }

    // ---- a street that stopped short of its neighbour bends to meet it, so blocks close and few streets end in a field
    for (const st of all) for (const k of [0, 1]) {
      if (!['near', 'mark', 'limit'].includes(st.ends[k].end)) continue; const m = st.pts.length, tail = Array.from({ length: Math.min(m, 7) }, (_, i) => st.pts[k ? m - 1 - i : i]), [x, y] = tail[0], near2 = tail.at(-1), h = Math.atan2(y - near2[1], x - near2[0]), head = m > 1 ? h : st.pts[0][2];
      if (tail.some(([u, v]) => { for (const q of samples.around(u, v)) if (q.id !== st.id && sq(q.x - u) + sq(q.y - v) < 36) return true; return false; })) continue;
      let best = null; for (const q of samples.around(x, y)) { if (q.id === st.id) continue; const d = Math.hypot(q.x - x, q.y - y), a = Math.atan2(q.y - y, q.x - x), t = Math.abs(wrap(a - head)); if (d < 8 || d > 92 || t > 1.25 || Math.abs(Math.sin(q.h - a)) < .5) continue; const sc = d * (1 + t); if (!best || sc < best.sc) best = { sc, d, a }; }
      if (!best) continue; const add = []; let ok = true; for (let u = 5; u <= best.d + 5 && ok; u += 5) { const X = x + Math.cos(best.a) * u, Y = y + Math.sin(best.a) * u; if (!inBox(X, Y, 4) || !dry(X, Y, 11) || onMark(X, Y, 8) || fence(X, Y)[0] < 3) ok = false; add.push([X, Y, k ? best.a : best.a + Math.PI, 0]); }
      if (!ok) continue; k ? st.pts.push(...add) : st.pts.unshift(...add.reverse()); st.ends[k] = { end: 'tee' }; add.forEach(q => samples.add(q[0], q[1], { x: q[0], y: q[1], h: q[2], id: st.id, at: 0 }));
    }

    // ---- crossings, then cut every loose end back to its last crossing so no street stops in a field
    let live = all; const cut = () => {
      const bins = new Bins(30); live.forEach(st => { st.x = []; for (let i = 0; i + 1 < st.pts.length; i++) bins.add((st.pts[i][0] + st.pts[i + 1][0]) / 2, (st.pts[i][1] + st.pts[i + 1][1]) / 2, [st, i]); });
      for (const st of live) for (let i = 0; i + 1 < st.pts.length; i++) { const a = st.pts[i], b = st.pts[i + 1]; for (const [o, j] of bins.around((a[0] + b[0]) / 2, (a[1] + b[1]) / 2)) { if (o.id <= st.id) continue; const e = o.pts[j], f = o.pts[j + 1], ux = b[0] - a[0], uy = b[1] - a[1], vx = f[0] - e[0], vy = f[1] - e[1], det = ux * vy - uy * vx; if (Math.abs(det) < 1e-6) continue; const t = ((e[0] - a[0]) * vy - (e[1] - a[1]) * vx) / det, s = ((e[0] - a[0]) * uy - (e[1] - a[1]) * ux) / det; if (t < 0 || t > 1 || s < 0 || s > 1) continue; const q = { x: a[0] + ux * t, y: a[1] + uy * t }; if (a[3] || e[3]) continue; st.x.push({ u: i + t, q }); o.x.push({ u: j + s, q }); } }
      live.forEach(st => st.x.sort((a, b) => a.u - b.u)); const keep = live.filter(st => st.x.length > 1 || (st.x.length === 1 && st.ends.some(e => e.end === 'track' || e.end === 'map'))); const same = keep.length === live.length; live = keep; return same;
    }; for (let k = 0; k < 9 && !cut(); k++);
    // ---- one network: join separate groups of streets by a short street, or by a road bridge where water lies between. The lap itself
    // joins the quarters on either side of it, being an ordinary street on any other day; flyovers come later, and only where they are worth it.
    const block = v => Math.round(v / 36) + 128, failed = new Set(); let budget = 16000, easy = false; for (let turn = 0; turn < 90 && budget > 0; turn++) {
      const up = new Map(live.map(st => [st, st])), top = a => { while (up.get(a) !== a) a = up.get(a); return a; }, meet = new Map(); for (const st of live) for (const { q } of st.x) { if (meet.has(q)) up.set(top(st), top(meet.get(q))); else meet.set(q, st); }
      const groups = new Map(); for (const st of live) { const g = top(st); groups.has(g) ? groups.get(g).push(st) : groups.set(g, [st]); } if (groups.size < 2) break;
      const spots = new Bins(460); for (const st of live) !st.link && st.pts.forEach((q, i) => { if ((i % 3 === 1 || i === st.pts.length - 2) && i < st.pts.length - 1 && !q[3]) spots.add(q[0], q[1], [q[0], q[1], q[2], top(st)]); });
      let best = null; const small = [...groups].sort((a, b) => a[1].length - b[1].length);
      for (const [g, own] of small.slice(0, -1)) { const name = Math.min(...own.map(q => q.id)); const met = !river && !c.strait && own.some(q => q.ends.some(e => e.end === 'track')); if (failed.has(name) || (easy && met)) continue; const pick2 = new Map(), skip = Math.max(2, Math.ceil(own.reduce((a, q) => a + q.pts.length, 0) / 160)) | 1; for (const st of own) for (let i = 1; i < st.pts.length - 1; i += easy ? 1 : skip) { const [x, y, h, wet] = st.pts[i]; if (wet) continue; for (const [u, v, k, o] of spots.around(x, y)) { if (o === g) continue; const d2 = sq(u - x) + sq(v - y); if (d2 < 256 || d2 > 211600) continue; const d = Math.sqrt(d2), a = Math.atan2(v - y, u - x); const s1 = Math.abs(Math.sin(a - h)), s2 = Math.abs(Math.sin(a - k)); if (Math.min(s1, s2) < (easy ? .26 : .45)) continue; const cost = d * (1 + 1.2 * (2 - s1 - s2)), key = ((block(x) * 256 + block(y)) * 256 + block(u)) * 256 + block(v), was = pick2.get(key); if (!was || cost < was[0]) pick2.set(key, [cost, x, y, a, d]); } }
        const tries = [...pick2.values()]; let seen = 0;
        tries.sort((a, b) => a[0] - b[0]); let done = false; for (const [, x, y, a, d] of tries) { if (++seen > (easy ? 2200 : met ? 240 : 700) || --budget < 0) break;
          const co = Math.cos(a), si = Math.sin(a), m = Math.max(3, Math.round(d / 6)), pts = [], want = [], len = d / m; let ok = true, lift = false; for (let k = 1; k < m && ok; k += 2) if (fence(x + co * d * k / m, y + si * d * k / m)[0] < 3) ok = false; for (let k = -1; k <= m + 1 && ok; k++) {
            const X = x + co * d * k / m, Y = y + si * d * k / m, e = height(X, Y), wet = e.water <= waterEdge + 11; if (!inBox(X, Y, 4) || (wet && (k < 1 || k > m - 1)) || onMark(X, Y, easy ? 5.6 : 8)) { ok = false; break; } let z = -1e9; if (wet) z = Math.max(river ? e.z + 5 : 2.5, beyond ? 1.5 : -1e9);
            if (wet || k > 0 && k < m) { const [gap] = fence(X, Y); if (gap < 3) { ok = false; break; } } if (z > -1e8) lift = true; want.push(z); pts.push([X, Y, a, 0, e.z]); }
          if (!ok || (!lift && d > (easy ? 420 : 260))) continue;
          if (lift) { // ramps rise to clear the water and the closed track, and must be back on the ground at both ends
            const top = pts.map((_, i) => Math.max(...want.map((z, j) => z - Math.max(0, Math.abs(i - j) - 1) * len * (easy ? .25 : .19)))), up2 = i => top[i] > pts[i][4] + .15; if (up2(0) || up2(1) || up2(pts.length - 1) || up2(pts.length - 2)) continue;
            for (let i = 1; i < pts.length - 1 && ok; i++) if (up2(i) || up2(i - 1) || up2(i + 1)) { pts[i][3] = 1; const [X, Y] = pts[i]; if (i > 2 && i < pts.length - 3 && !(easy && pts[i][4] > -1e8 && top[i] > pts[i][4] + 6.5)) for (const q of samples.around(X, Y)) if (sq(q.x - X) + sq(q.y - Y) < 90) { ok = false; break; } } if (!ok) continue; pts.forEach((q, i) => { q[4] = Math.max(q[4] + .1, top[i]); });
            for (let t = 0; t < 2; t++) { const z = pts.map(q => q[4]); for (let i = 1; i < pts.length - 1; i++) if (pts[i][3]) pts[i][4] = Math.max(want[i], (z[i - 1] + 2 * z[i] + z[i + 1]) / 4); }
          }
          best = { pts, from: name }; done = true; break; } if (done) break; failed.add(name); }
      if (!best && !easy) { easy = true; failed.clear(); budget = 14000; continue; } if (!best) { // a pocket nobody can drive to is not a neighbourhood: give the land back
        const drop = new Set(small.slice(0, -1).filter(([, own]) => own.reduce((a, q) => a + q.x.length, 0) < 40 && !own.some(q => q.ends.some(e => e.end === 'track'))).flatMap(q => q[1])); if (drop.size) { live = live.filter(q => !drop.has(q)); for (let k = 0; k < 9 && !cut(); k++); } break; }
      const id = all.length, st = { id, link: true, pts: best.pts, ends: [{ end: 'tee' }, { end: 'tee' }] }; all.push(st); live.push(st); st.pts.forEach(q => samples.add(q[0], q[1], { x: q[0], y: q[1], h: q[2], id, at: 0 })); live.forEach(q => { for (const o of q.x || []) delete o.q.id; }); for (let k = 0; k < 9 && !cut(); k++); if (!live.includes(st)) failed.add(best.from);
    }
    // ---- the lap is made of the town's own streets, so they must join it: both roads of every corner carry on to the nearest street,
    // and no stretch of the lap goes far without a side street. Whatever the first pass laid stays; this fills the gaps.
    {
      const lifted = live.flatMap(st => st.pts.filter(q => q[3])), meets = live.flatMap(st => [0, 1].filter(k => st.ends[k].end === 'track').map(k => ({ x: st.pts.at(k - 1 ? 0 : -1)[0], y: st.pts.at(k - 1 ? 0 : -1)[1], s: P[st.ends[k].gate].s, side: st.ends[k].side })));
      const tie = (x, y, dir, gate, reach) => {
        const side = left(gate, x, y) > 0 ? 1 : -1, tries = []; for (const st of live) st.pts.forEach((q, i) => { if (q[3] || i % 2 || i < 1 || i > st.pts.length - 2) return; const d = Math.hypot(q[0] - x, q[1] - y); if (d < 14 || d > reach) return; const a = Math.atan2(q[1] - y, q[0] - x), t = Math.abs(wrap(a - dir)); if (t > 1.2) return; const meet = Math.abs(Math.sin(q[2] - (a + wrap(a - dir) * .6))); if (meet > .3) tries.push([d * (1 + t * 1.4 + (1 - meet) * .8), q, d]); });
        tries.sort((a, b) => a[0] - b[0]); for (const [, q, d] of tries.slice(0, 260)) {
          const cx = x + Math.cos(dir) * d * .45, cy = y + Math.sin(dir) * d * .45, m = Math.max(3, Math.round(d / 5)), pts = []; let ok = true; for (let k = 0; k <= m && ok; k++) { const t = k / m, u = (1 - t) * (1 - t) * x + 2 * t * (1 - t) * cx + t * t * q[0], v = (1 - t) * (1 - t) * y + 2 * t * (1 - t) * cy + t * t * q[1], h = Math.atan2((1 - t) * (cy - y) + t * (q[1] - cy), (1 - t) * (cx - x) + t * (q[0] - cx));
            if (!inBox(u, v, 5) || !town(u, v) || !dry(u, v, 11) || onMark(u, v, 7) || fence(u, v)[0] < Math.min(3.5, k * 1.2) - .3 || lifted.some(o => sq(o[0] - u) + sq(o[1] - v) < 100)) ok = false; else if (d * (1 - t) > 13 && k > 1) for (const o of samples.around(u, v)) if (sq(o.x - u) + sq(o.y - v) < 150 && Math.abs(Math.sin(o.h - h)) < .5) { ok = false; break; } pts.push([u, v, h, 0]); }
          if (!ok) continue; const e = pts.at(-1); pts.push([e[0] + Math.cos(e[2]) * 3, e[1] + Math.sin(e[2]) * 3, e[2], 0]); const id = all.length, st = { id, pts, ends: [{ end: 'track', gate: gate.i, side, h: dir + Math.PI }, { end: 'tee' }] }; all.push(st); live.push(st); pts.forEach(o => samples.add(o[0], o[1], { x: o[0], y: o[1], h: o[2], id, at: 0 })); meets.push({ x, y, s: gate.s, side }); return true;
        }
      };
      for (const q of c.pieces) {
        if (q.type !== 'bend' || Math.abs(q.ang) < .5) continue; const own = P.filter(p => p.piece === q.id), a = own[0], b = own.at(-1); if (!own.every(p => p.place === 'city' && openAt(p) && !p.bridge)) continue; const det = Math.cos(a.h) * Math.sin(b.h) - Math.sin(a.h) * Math.cos(b.h); if (Math.abs(det) < .35) continue; const t = ((b.x - a.x) * Math.sin(b.h) - (b.y - a.y) * Math.cos(b.h)) / det, X = a.x + Math.cos(a.h) * t, Y = a.y + Math.sin(a.h) * t;
        for (const dir of [a.h, b.h + Math.PI]) for (const turn of [0, .2, -.2, .4, -.4, .6, -.6]) { let u = X, v = Y, done = false; for (let k = 0; k < 30; k++) { u += Math.cos(dir + turn) * 2; v += Math.sin(dir + turn) * 2; const [gap, g] = fence(u, v); if (gap < 0) continue; done = !g || !openAt(g) || meets.some(o => sq(o.x - u) + sq(o.y - v) < 324) || tie(u, v, dir + turn, g, 260); break; } if (done) break; }
      }
      for (const s of [1, -1]) { let since = 60; for (const p of P) { since++; if (p.place !== 'city' || !openAt(p) || p.bridge) { since = Math.min(since, 14); continue; } if (meets.some(o => o.side === s && Math.abs(o.s - p.s) < 10)) { since = 0; continue; } if (since < 19 || p.i % 2 || Math.abs(p.k) > 1 / 70 || meets.some(o => o.side === s && Math.abs(o.s - p.s) < 52)) continue; const [x, y] = off(p, s * (E + 4.5)); if (fence(x, y)[0] > -.2 && tie(x, y, p.h + s * Math.PI / 2, p, 150)) since = 0; } }
      live.forEach(q => { for (const o of q.x || []) delete o.q.id; }); for (let k = 0; k < 9 && !cut(); k++);
    }
    // ---- avenues: the longest through streets get two lanes each way and a row of trees down the middle. A road the lap turns off
    // at a corner is as wide as the lap itself, so those come first.
    {
      const size = st => st.pts.length * STEP, turnOff = st => st.ends.some(e => e.end === 'track' && [-14, -8, 8, 14].some(k => Math.abs(P[(e.gate + k + n) % n].k) > 1 / 45)), rank = live.filter(st => !st.link && size(st) > 170).map(st => [size(st) + (turnOff(st) ? 260 : 0) + (st.ends.some(e => e.end === 'map') ? 120 : 0) + r() * 160, st]).sort((a, b) => b[0] - a[0]);
      let left2 = live.reduce((a, st) => a + size(st), 0) * .2; const taken = new Bins(110); for (const [, st] of rank) {
        if (left2 <= 0) break; let near2 = 0, ok = true; for (const [x, y, h, wet, z] of st.pts) { if (wet && z !== undefined || onMark(x, y, 11.6)) { ok = false; break; } for (const o of taken.around(x, y)) if (sq(o[0] - x) + sq(o[1] - y) < 105 * 105 && Math.abs(Math.sin(o[2] - h)) < .5) { near2++; break; } }
        if (!ok || near2 > st.pts.length * .2) continue; st.half = WIDE; left2 -= size(st); st.pts.forEach(q => taken.add(q[0], q[1], q)); }
    }
    // carry a street that stopped short of a parallel one on to meet it
    const nodes = new Map(), node = q => { if (q.id === undefined) { q.id = net.nodes.length; net.nodes.push({ x: q.x, y: q.y, e: [] }); } return q.id; };
    const edge = (a, b, pts, o = {}) => { const e = { a, b, pts, ...o }; if (!e.closed) { net.nodes[a].e.push(net.edges.length); net.nodes[b].e.push(net.edges.length); } net.edges.push(e); return e; }, stubs = [];
    for (const st of live) {
      const open = k => ['track', 'map'].includes(st.ends[k].end), p0 = st.x[0].u, p1 = st.x.at(-1).u, from = open(0) ? 0 : Math.max(0, p0 - .8), to = open(1) ? st.pts.length - 1 : Math.min(st.pts.length - 1, p1 + .8), at = u => { const i = Math.min(st.pts.length - 2, Math.floor(u)), f = u - i, a = st.pts[i], b = st.pts[i + 1]; return [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f, 0, a[3] && b[3] ? 1 : 0]; };
      const slice = (u, v) => { const o = [at(u)]; for (let i = Math.floor(u) + 1; i < v; i++) if (i - u > .15 && v - i > .15) o.push(st.pts[i]); o.push(at(v)); return o; }; if (to - from < (st.link || st.x.length > 1 ? .8 : 3)) continue;
      const half = st.half || HALF, line = slice(from, to); streets.push({ pts: line.map(q => [q[0], q[1]]), wet: line.map(q => q[3]), z: line.map(q => (q[3] ? q[4] : undefined)), w: half * 2 }); for (let i = 1; i < line.length; i++) addSeg(line[i - 1], line[i], half);
      for (let i = 1; i < st.x.length; i++) if (st.x[i].q !== st.x[i - 1].q && node(st.x[i].q) !== node(st.x[i - 1].q)) edge(node(st.x[i - 1].q), node(st.x[i].q), slice(st.x[i - 1].u, st.x[i].u), { half });
      for (const k of [0, 1]) { const E0 = st.ends[k]; if (!open(k)) continue; const pts = k ? slice(p1, to) : slice(from, p0).reverse(), a = node(k ? st.x.at(-1).q : st.x[0].q); if (pts.length < 2) continue; if (E0.end === 'map') { net.nodes.push({ x: pts.at(-1)[0], y: pts.at(-1)[1], e: [], exit: true }); edge(a, net.nodes.length - 1, pts, { half }); } else { const e = edge(a, -1, pts, { closed: true, gate: E0.gate, side: E0.side, half }); stubs.push(e); const p = P[E0.gate]; if (p.place !== 'city' || p.bridge) continue; const j = junctions.find(q => { const d = Math.abs(P[q.i].s - p.s); return Math.min(d, L - d) < 15; }); j ? j.arms.includes(E0.side) || j.arms.push(E0.side) : junctions.push({ i: E0.gate, arms: [E0.side] }); } }
    }
    // ---- freeway junctions: a street that passes under the freeway gets slip roads, off before it and on after it, for both directions
    const ramps = []; if (freeway) {
      const F = freeway.pts, OUT = 16.6, T = 17, found = [], spotAt = (f, o) => [f.x - Math.sin(f.h) * o, f.y + Math.cos(f.h) * o];
      net.edges.forEach(e => { if (e.closed || e.pts.some(q => q[3])) return; for (let i = 1; i < e.pts.length; i++) { const a = e.pts[i - 1], b = e.pts[i]; F.forEach((f, j) => { if (j < T + 9 || j > F.length - T - 10 || Math.hypot(f.x - a[0], f.y - a[1]) > 14) return; const la = (x, y) => -(x - f.x) * Math.sin(f.h) + (y - f.y) * Math.cos(f.h), al = Math.cos(f.h) * (a[0] - f.x) + Math.sin(f.h) * (a[1] - f.y); if (la(a[0], a[1]) * la(b[0], b[1]) >= 0 || Math.abs(al) > 5 || Math.abs(Math.sin(Math.atan2(b[1] - a[1], b[0] - a[0]) - f.h)) < .75) return; found.push({ e, i, j }); }); } });
      const plan2 = ({ e, i, j }) => { const f = F[j], lat = q => -(q[0] - f.x) * Math.sin(f.h) + (q[1] - f.y) * Math.cos(f.h), out = []; for (const s of [1, -1]) {
        let land = null; for (let k = 1; k < e.pts.length && !land; k++) { const a = lat(e.pts[k - 1]) * s, b = lat(e.pts[k]) * s; if ((a - OUT) * (b - OUT) > 0 || Math.abs(k - i) > 6) continue; const g = (OUT - a) / (b - a || 1), A = e.pts[k - 1], B = e.pts[k]; land = [A[0] + (B[0] - A[0]) * g, A[1] + (B[1] - A[1]) * g]; } if (!land) continue;
        for (const t of [1, -1]) { const pts = [[...land, height(...land).z + .12]], top = F[j + t * T].z; let ok = top - pts[0][2] < 15; pts[0][3] = 3.2; const M = T - 1, END = T + 6, ez = v => { v = Math.max(0, Math.min(1, v)); return v * v * (3 - 2 * v); };
          for (let u = 1; u <= END + .01 && ok; u += .25) {                     // u counts freeway samples from the street; edges are worked out in metres from the freeway's centre
            const k = j + t * u, i0 = Math.floor(k), w0 = k - i0, A = F[i0], B = F[i0 + 1] || A, q = { x: A.x + (B.x - A.x) * w0, y: A.y + (B.y - A.y) * w0, z: A.z + (B.z - A.z) * w0, h: A.h + wrap(B.h - A.h) * w0 };
            const inner = OUT - 3.2 - (OUT - 12.8) * ez((u - 7) / (M - 7)), outer = u <= M ? inner + 6.4 : 16 - 6.3 * ez((u - M) / (END - M)), o = (inner + outer) / 2, [x, y] = spotAt(q, s * o), g = height(x, y), m = Math.min(1, Math.max(0, (u - .8) / (T - 7.5))), z = pts[0][2] + (q.z - pts[0][2]) * (ez(m) * .25 + m * .75);
            if (!inBox(x, y, 6) || onMark(x, y, 6) || !(g.water > waterEdge + 14) || spare(x, y) < 1 || z < g.z - .4 || (rail && rail.line && rail.line.gap(x, y) < 11)) { ok = false; break; } if (z - g.z < 5.2 && u > 1.6) for (const v of samples.around(x, y)) if (sq(v.x - x) + sq(v.y - y) < 64) { ok = false; break; }
            pts.push([x, y, m === 1 ? q.z : Math.max(z, g.z + .12), (outer - inner) / 2, u < M]); }
          if (ok) out.push({ s, t, land, pts, way: t === s ? 'down' : 'up', e }); } } return { j, out }; };
      const all2 = found.map(plan2).filter(q => q.out.length > 0).sort((a, b) => b.out.length - a.out.length), used = [];
      for (const q of all2) { if (used.length === 5 || used.some(j => Math.abs(j - q.j) < 48)) continue; used.push(q.j); for (const s of [1, -1]) { const own = q.out.filter(o => o.s === s); if (!own.length) continue;
        // cut the street at the landing and hang the slip roads on the new crossing
        const L0 = own[0].land; let host = null, at = 0, bd = 9; for (const e of net.edges) if (!e.closed && !e.ramp) for (let k = 1; k < e.pts.length; k++) { const [a, b] = [e.pts[k - 1], e.pts[k]], dx = b[0] - a[0], dy = b[1] - a[1], g = Math.max(0, Math.min(1, ((L0[0] - a[0]) * dx + (L0[1] - a[1]) * dy) / (dx * dx + dy * dy || 1))), d = Math.hypot(a[0] + dx * g - L0[0], a[1] + dy * g - L0[1]); if (d < bd) { bd = d; host = e; at = k; } }
        const id = net.nodes.length; net.nodes.push({ x: L0[0], y: L0[1], e: [] }); const rest = [[...L0, 0, 0], ...host.pts.slice(at)], was = host.b; host.pts = [...host.pts.slice(0, at), [...L0, 0, 0]]; host.b = id; net.nodes[was].e = net.nodes[was].e.filter(k => net.edges[k] !== host); net.nodes[id].e.push(net.edges.indexOf(host)); edge(id, was, rest, { half: host.half });
        for (const o of own) { const far = net.nodes.length, tip = o.pts.at(-1); net.nodes.push({ x: tip[0], y: tip[1], e: [], exit: true }); edge(id, far, o.pts, { deck: true, ramp: true, way: o.way }); decks.push({ pts: o.pts, w: 6.4, ramp: true, s: o.s, t: o.t }); ramps.push({ s, from: q.j + o.t * T, to: q.j + o.t * (T + 5) }); for (let k = 1; k < o.pts.length; k++) addSeg(o.pts[k - 1], o.pts[k]); } } }
      freeway.ramps = ramps; freeway.junctions = used.length;
    }

    // river bridges in the street network
    for (const st of streets) for (let i = 0; i < st.pts.length; i++) if (st.wet[i] && !st.wet[i - 1]) { let j = i; while (st.wet[j + 1]) j++; const a = Math.max(0, i - 2), b = Math.min(st.pts.length - 1, j + 2), za = height(...st.pts[a]).z, zb = height(...st.pts[b]).z, mid = Math.max(za, zb) + 1.4 + Math.max(0, (b - a) * 6 - 90) * .025, m = b - a, pts = st.pts.slice(a, b + 1).map(([x, y], k) => { const t = k / m, e = Math.min(1, Math.min(t, 1 - t) * 4); return [x, y, st.z[i] === undefined ? (za + (zb - za) * t) * (1 - e) + mid * e + .1 : st.z[a + k] ?? height(x, y).z + .1]; }); decks.push({ pts, w: st.w, river: true }); (st.over ||= []).push([a, b]); i = j; }

    // ---- flyovers. A race shuts streets and most stay shut; a bridge is built only where it reopens a sizeable quarter that the lap has cut
    // off, by carrying a street straight on over the barriers. One for every 2.5 km of lap at most, well apart, gentlest slopes first.
    const length = pts => pts.reduce((a, q, i) => a + (i ? Math.hypot(q[0] - pts[i - 1][0], q[1] - pts[i - 1][1]) : 0), 0), root = net.nodes.map((_, i) => i), find = a => { while (root[a] !== a) a = root[a] = root[root[a]]; return a; };
    for (const e of net.edges) if (!e.closed) root[find(e.a)] = find(e.b); const size = new Map(), over = [], sites = []; for (const e of net.edges) size.set(find(e.a), (size.get(find(e.a)) || 0) + length(e.pts));
    for (const a of stubs) if (a.side > 0) {
      const p = P[a.gate]; let b = null; for (const o of stubs) if (o.side < 0 && find(a.a) !== find(o.a)) { const q = P[o.gate], d = Math.abs(q.s - p.s); if (Math.min(d, L - d) > 14) continue; const A = a.pts.at(-1), B = o.pts.at(-1), h = Math.atan2(B[1] - A[1], B[0] - A[0]), pa = a.pts.at(-2), pb = o.pts.at(-2); if (Math.abs(wrap(Math.atan2(A[1] - pa[1], A[0] - pa[0]) - h)) < .3 && Math.abs(wrap(Math.atan2(pb[1] - B[1], pb[0] - B[0]) - h)) < .3) b = o; }
      if (!b || p.bridge || p.pit || p.piece === 0 || railGap(p.x, p.y) < 60) continue; const la = length(a.pts), lb = length(b.pts), z0 = height(...a.pts[0]).z, z1 = height(...b.pts[0]).z, top = Math.max(...[-4, 0, 4].map(k => P[(p.i + k + n) % n].z)) + 6.6, grade = Math.max((top - z0) / (la - 4), (top - z1) / (lb - 4)); if (Math.min(la, lb) > 30 && grade < .2) sites.push({ a, b, p, la, lb, z0, z1, top, grade });
    }
    sites.sort((a, b) => a.grade - b.grade); for (const { a, b, p, la, lb, z0, z1, top } of sites) {
      if (over.length >= Math.max(1, Math.round(L / 2500))) break; const u = find(a.a), v = find(b.a); if (u === v || Math.min(size.get(u), size.get(v)) < 900 || over.some(q => Math.min(Math.abs(q.s - p.s), L - Math.abs(q.s - p.s)) < 600 || Math.hypot(q.x - p.x, q.y - p.y) < 300)) continue;
      const pts = [...a.pts, ...[...b.pts].reverse()].map(q => [q[0], q[1]]), total = length(pts), fine = []; let s = 0; for (let i = 1; i < pts.length; i++) { const l = Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]), m = Math.max(1, Math.round(l / 3)); for (let k = i > 1 ? 1 : 0; k <= m; k++) fine.push([pts[i - 1][0] + (pts[i][0] - pts[i - 1][0]) * k / m, pts[i - 1][1] + (pts[i][1] - pts[i - 1][1]) * k / m, 0, s + l * k / m]); s += l; }
      const gentle = t => t <= 0 ? 0 : t >= 1 ? 1 : t < .15 ? t * t / .255 : t > .85 ? 1 - sq(1 - t) / .255 : (t - .075) / .85, line = fine.map(([x, y, , u]) => [x, y, u < total / 2 ? z0 + .1 + (top - z0) * gentle((u - 2) / (la - 1)) : z1 + .1 + (top - z1) * gentle((total - u - 2) / (lb - 1))]), half = Math.min(a.half, b.half);
      over.push(p); a.deck = b.deck = true; size.set(v, size.get(u) + size.get(v)); root[u] = v; decks.push({ pts: line, w: half * 2, gate: p.i }); edge(a.a, b.a, line, { deck: true, half });
    }
    for (const e of stubs) if (!e.deck && e.pts.length > 1) {
      const across = (a, b, k, end) => { const wide = e.half; const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1; closures.push({ x: a[0] + (b[0] - a[0]) / l * k, y: a[1] + (b[1] - a[1]) / l * k, h: Math.atan2(b[1] - a[1], b[0] - a[0]), end, wide }); };
      across(e.pts.at(-1), e.pts.at(-2), 1.6, true); if (length(e.pts) > 46) across(e.pts[0], e.pts[1], 11, false);
    }

    // ---- buildings: along both sides of the circuit, then along both sides of every street
    const cells = new Bins(48), towers = P.filter(p => p.place === 'city'), core = towers[Math.floor(towers.length * (.25 + r() * .5))], tall = 30 + r() * 60, cbd = (() => { let best = null; for (let k = 0; k < 26; k++) { const p = towers[Math.floor(r() * towers.length)], a = r() * TAU, x = p.x + Math.cos(a) * 80, y = p.y + Math.sin(a) * 80; if (!inBox(x, y, 60) || !town(x, y)) continue; const wet = inland(x, y), v = (wet < 150 ? 1 : 0) + (plans[isle(x, y)].tall > 1 ? 1 : 0) - (wet < 30 ? 2 : 0) + r() * .8; if (!best || v > best.v) best = { x, y, v, R: 190 + r() * 90, H: 120 + r() * 95 }; } return best || { ...core, R: 200, H: 120 }; })(), cores = plans.map((q, k) => { const own = isles > 1 ? towers.filter(p => p.isle === k) : [core]; return own.length ? own[Math.floor(own.length * .5)] : core; });
    const add = (x, y, rot, w, d, row) => {
      const b = { x, y, w, d, rot, row }; if (!inBox(x, y, 12) || spare(x, y) < d / 2 - 1 || !town(x, y) || street(x, y) < d / 2) return; b.c = corners(b);
      for (let q = 0; q < 4; q++) { const [u, v] = b.c[q], [s, t] = b.c[(q + 1) % 4]; if (!inBox(u, v, 4) || street(u, v) < 2.3 || street((u + s) / 2, (v + t) / 2) < 2.3 || spare(u, v) < 0 || spare((u + s) / 2, (v + t) / 2) < 0 || railGap(u, v) < 9) return; }
      const mid = Math.hypot(x - cbd.x, y - cbd.y) / cbd.R, lofty = S.core > 0 && mid < 1 && w > 21 && d > 20; for (const z of cells.around(x, y)) if (!apart(b, z, lofty && z.shape !== undefined ? 13 : lofty || z.shape !== undefined ? 5 : .25)) return; if (marks.some(m => Math.abs(m.x - x) < 90 + (m.R || 40) && Math.abs(m.y - y) < 90 + (m.R || 40) && !apart(b, m, 2)) || !dry(x, y, 19)) return;
      let lo = 1e9, hi = -1e9; for (const [u, v] of b.c) { const e = height(u, v); lo = Math.min(lo, e.z); hi = Math.max(hi, e.z); if (e.water < waterEdge + 6) return; } if (hi - lo > 9) return; b.z = lo; b.top = hi;
      const I = isle(x, y), hill = tall * plans[I].tall * S.hub, far = Math.hypot(x - cores[I].x, y - cores[I].y), hub = Math.max(0, 1 - far / 480), edgeOf = Math.min(x - box.x0, box.x1 - x, y - box.y0, box.y1 - y); b.h = S.low[0] + Math.floor(r() * S.low[1]) * 3.3 + (row === 0 ? 2 : 0) + (r() < .1 + hub * .6 ? hill * hub * (.45 + r()) : 0) - (edgeOf < 150 || far > 800 ? Math.min(4, S.low[0] - 4.6) : 0); const q = r(); if (lofty) { b.shape = Math.floor(r() * 6); b.h = 38 + cbd.H * S.core * soft(1 - mid) * (q > .8 ? .8 + .3 * r() : .18 + .5 * q); }      // a few landmarks above many ordinary towers
      else if (mid < 1.9 && S.core > 0) b.h = Math.max(b.h, 12 + (mid < 1 ? 26 : 24 * (1.9 - mid) / .9) * (.25 + .75 * q));                                          // the skyline steps down into the streets around it
      b.near = row === 0 || spare(x, y) < 120; b.tone = Math.floor(r() * 6); b.seed = r(); lots.push(b); cells.add(x, y, b); return b;
    };
    // the old town wall keeps the side of the narrowest stretch: its place is taken before any house is built, with a gap wherever a street comes through
    if (S.wall) { let i0 = -1, low = 99; for (let i = 0; i < n; i++) { if (P[i].place !== 'city' || need(P[i], 0) > E + 20) continue; let e = 0; for (let j = -20; j <= 20; j++) { const q = P[(i + j + n) % n]; e += q.e / 41 + (q.place === 'city' && !q.pit && !q.tunnel ? 0 : .3); } if (e < low) { low = e; i0 = i; } }
      if (i0 >= 0) { const run = s => { const out = [[]]; for (let j = -48; j <= 48; j++) { const p = P[(i0 + j + n) % n], o = E + 11.2, [x, y] = off(p, s * o), ok = p.place === 'city' && !p.tunnel && !p.bridge && !p.span && need(p, 0) < E + 20 && 1 - p.k * s * o > .4 && inBox(x, y, 12) && town(x, y) && street(x, y) > 4.4 && spare(x, y) > 1.6 && railGap(x, y) > 10 && dry(x, y, 8) && !marks.some(m => Math.hypot(m.x - x, m.y - y) < m.R + 4); if (ok) out.at(-1).push([x, y, height(x, y).z, p.z, p.h]); else if (out.at(-1).length) out.push([]); } return out.filter(q => q.length > 5); }, sides = [1, -1].map(s => ({ s, walls: run(s) })), size = q => q.walls.reduce((a, l) => a + l.length, 0), best = size(sides[0]) >= size(sides[1]) ? sides[0] : sides[1];
        for (const l of best.walls) { ramparts.push({ side: best.s, pts: l }); for (let i = 1; i < l.length; i++) { const [a, b] = [l[i - 1], l[i]], q = { x: (a[0] + b[0]) / 2, y: (a[1] + b[1]) / 2, w: Math.hypot(b[0] - a[0], b[1] - a[1]) + .4, d: i === 1 || i === l.length - 1 || i % 12 === 0 ? 9 : 4, rot: Math.atan2(b[1] - a[1], b[0] - a[0]) }; q.c = corners(q); cells.add(q.x, q.y, q); } } } }
    for (const s of [1, -1]) { let i = 0; while (i < n) { const p = P[Math.floor(i)]; if (p.place !== 'city' || need(p, 0) > E + 20) { i++; continue; } const inn = S.hotels && r() < .5, d = (inn ? 21 : 13.5) + r() * 2, o = E + (inn ? 14.6 : 9.4) + d / 2, grow = 1 - p.k * s * o, w = inn ? 30 + r() * 12 : 13 + r() * 13, span = w / 4 / Math.max(.3, grow), m = P[Math.floor(i + span / 2) % n]; const b = grow > .3 && add(...off(m, s * o), m.h + (s > 0 ? 0 : Math.PI), w, d, 0); if (b && inn) { delete b.shape; b.hotel = Math.floor(b.seed * 4); b.h = 40 + 62 * r(); } i += b ? span + .15 : .8; } }
    // the business district takes whole blocks for its towers before anyone else can build there
    if (S.core > 0) for (const st of streets) for (const sd of [1, -1]) for (let i = 1; i < st.pts.length; i++) { const [a, b] = [st.pts[i - 1], st.pts[i]]; if (st.wet[i] || Math.hypot(a[0] - cbd.x, a[1] - cbd.y) > cbd.R) continue; const h = Math.atan2(b[1] - a[1], b[0] - a[0]); if (r() < .3) continue; for (const [w, d] of [[30, 27], [24, 22]]) { const o = sd * (st.w / 2 + 3.4 + d / 2); if (add(a[0] - Math.sin(h) * o, a[1] + Math.cos(h) * o, h + (sd > 0 ? 0 : Math.PI), w, d, 1)) break; } }
    { const high = lots.filter(b => b.shape !== undefined).sort((a, b) => b.h - a.h).slice(0, 14); for (const b of high.filter((_, i) => i % 5 === 1).slice(0, 3)) { b.shape = 0; b.pad = true; } }
    for (const st of streets) for (const sd of [1, -1]) {
      const cum = [0]; for (let i = 1; i < st.pts.length; i++) cum.push(cum[i - 1] + Math.hypot(st.pts[i][0] - st.pts[i - 1][0], st.pts[i][1] - st.pts[i - 1][1])); let s = 1, i = 0; const T = cum.at(-1);
      while (s < T && lots.length < 6500) { const w = 12 + r() * 13, d = 12.5 + r() * 3, m = s + w / 2; if (m > T) break; while (cum[i + 1] < m) i++; const [a, b] = [st.pts[i], st.pts[i + 1]], f = (m - cum[i]) / (cum[i + 1] - cum[i] || 1), h = Math.atan2(b[1] - a[1], b[0] - a[0]), o = sd * (st.w / 2 + 2.9 + d / 2); s += !st.wet[i] && add(a[0] + (b[0] - a[0]) * f - Math.sin(h) * o, a[1] + (b[1] - a[1]) * f + Math.cos(h) * o, h + (sd > 0 ? 0 : Math.PI), w, d, 1) ? w + (r() < .1 ? 6 : .5) : 3.2; }
    }
    var cellsOf = cells, heart = { x: core.x, y: core.y }, business = cbd;
  }
  const built = (x, y, m) => { if (onMark(x, y, m)) return true; if (cellsOf) for (const b of cellsOf.around(x, y)) if (within(b, x, y, m)) return true; return false; };
  return { ramparts, lots, marks, streets, junctions, decks, closures, net, street, heart, business, clear: (x, y, m) => street(x, y) > m && !built(x, y, m) && railGap(x, y) > 7 + m };
}

/** An elevated railway from one edge of the map to the other. It crosses the circuit on a bridge where it can do so cleanly. */
export function layRailway({ c, E, r, box, height, isCity, waterEdge, road = false, avoid = null }) {
  const P = c.points, n = P.length; let best = null;
  const grid = new Bins(60); P.forEach(p => grid.add(p.x, p.y, p));
  for (let t = 0; t < (road ? 420 : 150); t++) {
    const a = r() * TAU, co = Math.cos(a), si = Math.sin(a), pr = P.map(p => p.x * co + p.y * si), hi = Math.max(...pr), lo = Math.min(...pr), through = t % 5 !== 0, out = through ? lo + (hi - lo) * (.12 + .76 * r()) : hi + 66 + r() * 46, w = through ? 4 + r() * 16 : 12 + r() * 12, f = TAU / (900 + r() * 700), ph = r() * TAU, pts = [];
    for (let v = -3200; v <= 3200; v += 8) { const u = out + w * (1 + Math.sin(v * f + ph)), x = u * co - v * si, y = u * si + v * co; if (x > box.x0 + 1 && x < box.x1 - 1 && y > box.y0 + 1 && y < box.y1 - 1) pts.push({ x, y }); }
    if (pts.length < 60) continue; let ok = true, cross = new Set(), wet = 0, city = 0, top = 0;
    for (let i = 1; i < pts.length && ok; i++) { const q = pts[i], h = Math.atan2(q.y - pts[i - 1].y, q.x - pts[i - 1].x); for (const p of grid.around(q.x, q.y)) { const d = Math.hypot(p.x - q.x, p.y - q.y), lane = Math.max(p.rl, p.rr); if (d > Math.max(30, lane + 10) || (p.sub && p.tunnel)) continue; if (Math.abs(Math.sin(p.h - h)) < .72 || p.pit || p.piece === 0 || p.tunnel || p.bridge || p.span || lane > E + 24 || Math.abs(p.k) > 1 / 60) { ok = false; break; } if (d < 7) cross.add(Math.round(p.s / 90)); } if (avoid && avoid.gap(q.x, q.y) < 34) ok = false; if (i % 4 === 0) { const e = height(q.x, q.y); wet += e.water < waterEdge + 6; city += isCity(q.x, q.y); top = Math.max(top, e.z); } }
    if (!ok || wet / (pts.length / 4) > .14) continue; const m = pts.length / 4, score = city / m * 1.5 - wet / m * 2.5 - top / 26 + (cross.size ? 1.6 : 0) + r() * .4; if (!best || score > best.score) best = { score, pts };
  }
  if (!best) return null; const q = best.pts, m = q.length;
  q.forEach(p => { const e = height(p.x, p.y); p.g = e.z; p.wet = e.water < waterEdge + 3; p.over = null; let d0 = 1e9; for (const o of grid.around(p.x, p.y)) { if (o.sub && o.tunnel) continue; const d = Math.hypot(o.x - p.x, o.y - p.y); if (d < 22) p.g = Math.max(p.g, o.z + .6); if (d < d0) { d0 = d; if (d < Math.max(o.rl, o.rr) + 3) p.over = o.i; } } });
  q.forEach((p, i) => { let z = -1e9; for (let j = -4; j <= 4; j++) z = Math.max(z, (q[i + j] || p).g); p.z = Math.max(z, -4) + 8.6; });
  for (let i = 1; i < m; i++) q[i].z = Math.max(q[i].z, q[i - 1].z - .24); for (let i = m - 2; i >= 0; i--) q[i].z = Math.max(q[i].z, q[i + 1].z - .24); for (let k = 0; k < 40; k++) { const z = q.map(p => p.z); for (let i = 1; i < m - 1; i++) q[i].z = Math.max(z[i], (z[i - 1] + z[i + 1]) / 2); }
  q.forEach((p, i) => { const a = q[Math.max(0, i - 1)], b = q[Math.min(m - 1, i + 1)]; p.h = Math.atan2(b.y - a.y, b.x - a.x); p.s = i ? q[i - 1].s + Math.hypot(p.x - q[i - 1].x, p.y - q[i - 1].y) : 0; });
  let stop = -1, sc = -1e9; for (let i = 14; i < m - 14 && !road; i++) { let d = 1e9; for (let k = 0; k < n; k += 3) for (const j of [-7, 0, 7]) d = Math.min(d, Math.hypot(P[k].x - q[i + j].x, P[k].y - q[i + j].y) - Math.max(P[k].rl, P[k].rr)); if (d < 42) continue; const v = (isCity(q[i].x, q[i].y) ? 300 : 0) - d - Math.abs(i - m / 2) * .8 - (q[i].wet ? 600 : 0) - Math.abs(q[i + 10].h - q[i - 10].h) * 900 - (q[i].z - q[i].g) * 6; if (v > sc) { sc = v; stop = i; } }
  if (stop >= 0) { let top = -1e9; for (let j = -9; j <= 9; j++) top = Math.max(top, q[stop + j].z); q.forEach((p, i) => { p.z = Math.max(p.z, top - Math.max(0, Math.abs(i - stop) - 9) * .24); }); }       // level platforms
  const bins = new Bins(64); q.forEach(p => bins.add(p.x, p.y, p)); const gap = (x, y) => { let d = 1e9; for (const p of bins.around(x, y)) d = Math.min(d, Math.hypot(p.x - x, p.y - y)); if (road) d -= 6; if (stop >= 0) { const o = q[stop], u = (x - o.x) * Math.cos(o.h) + (y - o.y) * Math.sin(o.h), v = -(x - o.x) * Math.sin(o.h) + (y - o.y) * Math.cos(o.h); if (Math.abs(u) < 70 && Math.abs(v) < 27) d = Math.min(d, Math.abs(v) < 12 ? 0 : 5); } return d; };
  return { pts: q, stop, bins, gap, length: q[m - 1].s, crosses: q.filter((p, i) => p.over !== null && q[i - 1]?.over === null).length };
}
