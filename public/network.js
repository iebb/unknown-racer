// Railways and freeways. They are laid before the town grows, so that streets, houses and landmarks leave room for them.
// Both stand on viaducts: whatever happens on the ground below, the closed race track included, keeps moving underneath.
// A map may have none of either, one line, or several that fork, cross at different heights or meet in an interchange.
import { Exact as Math, sq } from './exact.js';

const TAU = Math.PI * 2, STEP = 8, wrap = a => Math.atan2(Math.sin(a), Math.cos(a)), clamp = (v, a, b) => Math.max(a, Math.min(b, v)), ease = v => { v = clamp(v, 0, 1); return v * v * (3 - 2 * v); };
export const RAIL = { half: 5.3, track: 3.4, up: 8.6, grade: .03, over: 9.4 }, ROAD = { half: 10, up: 8.6, grade: .035, over: 9.4 };       // half width of the deck, offset of each track, height over the ground, steepest slope, height over another line
export const OVER = 2;       // railways, freeways and monorails together may pass over the closed lap this often
export const PLOT = { central: { u: 74, front: 41, back: 13 }, halt: { u: 70, front: 17, back: 12 } };       // land a station claims, measured along the line, towards its entrance, and behind it

/** Buckets of points for quick neighbour searches. */
export class Grid {
  constructor(size, pts = []) { this.s = size; this.m = new Map(); for (const p of pts) this.add(p.x, p.y, p); }
  add(x, y, v) { const k = Math.floor(x / this.s) * 65536 + Math.floor(y / this.s), l = this.m.get(k); l ? l.push(v) : this.m.set(k, [v]); }
  around(x, y, reach = 1) { const a = Math.floor(x / this.s), b = Math.floor(y / this.s), out = []; for (let i = -reach; i <= reach; i++) for (let j = -reach; j <= reach; j++) { const l = this.m.get((a + i) * 65536 + b + j); if (l) for (let k = 0; k < l.length; k++) out.push(l[k]); } return out; }
}
/** Position on a line of samples { x, y, z, h, s } at distance s along it. */
export function along(pts, s) {
  let a = 0, b = pts.length - 1; while (b - a > 1) { const k = (a + b) >> 1; pts[k].s <= s ? a = k : b = k; } const A = pts[a], B = pts[b], f = (s - A.s) / (B.s - A.s || 1);
  return { x: A.x + (B.x - A.x) * f, y: A.y + (B.y - A.y) * f, z: A.z + (B.z - A.z) * f, h: A.h + wrap(B.h - A.h) * f, i: a, f };
}
/** Nearest place on a line: how far to the left of it a point lies, and where along it. */
export function beside(pts, x, y) {
  let i = 0, d = 1e18; for (let k = 0; k < pts.length; k++) { const e = sq(pts[k].x - x) + sq(pts[k].y - y); if (e < d) { d = e; i = k; } }
  let best = null; for (const [a, b] of [[i - 1, i], [i, i + 1]]) { const A = pts[a], B = pts[b]; if (!A || !B) continue; const dx = B.x - A.x, dy = B.y - A.y, l2 = dx * dx + dy * dy || 1, f = clamp(((x - A.x) * dx + (y - A.y) * dy) / l2, 0, 1), px = A.x + dx * f, py = A.y + dy * f, e = Math.hypot(px - x, py - y); if (!best || e < best.d) best = { d: e, lat: (-(x - A.x) * dy + (y - A.y) * dx) / Math.sqrt(l2), s: A.s + (B.s - A.s) * f, z: A.z + (B.z - A.z) * f, h: A.h + wrap(B.h - A.h) * f, i: a, f }; }
  return best;
}
const inPlot = (q, x, y, m) => { const u = (x - q.x) * Math.cos(q.h) + (y - q.y) * Math.sin(q.h), v = (-(x - q.x) * Math.sin(q.h) + (y - q.y) * Math.cos(q.h)) * q.side; return Math.abs(u) < PLOT[q.kind].u + m && v < PLOT[q.kind].front + m && v > -PLOT[q.kind].back - m; };

/** The plan of a network without what is worked out from it, for a lap with a corner moved: see layNetwork(). */
export function keepNetwork(N) {
  const lines = [...N.rails, ...N.roads], id = l => lines.indexOf(l); return { lines: lines.map(l => ({ kind: l.kind, half: l.half, link: l.link, same: l.same, pts: l.pts.map(({ x, y, z, h, k, s }) => ({ x, y, z, h, k, s })), stops: l.stops.map(q => ({ kind: q.kind, side: q.side, s: q.s })), busy: l.busy.map(q => [...q]), fork: l.fork && { ...l.fork, line: id(l.fork.line) }, join: l.join && { ...l.join, line: id(l.join.line) } })), decks: N.decks.map(d => ({ ...d, pts: d.pts.map(q => [...q]), from: id(d.from), to: id(d.to) })) };
}

export function layNetwork({ c, r, box, height, isCity, waterEdge, airfield = false, was = null }) {
  const P = c.points, n = P.length, urban = P.some(p => p.place === 'city'), rails = [], roads = [], decks = [], stations = [], lap = new Grid(100, P), none = { rails, roads, decks, stations, centre: null, lapGap: () => 1e9, gap: () => 1e9, railGap: () => 1e9, plots: [], hops: [] }; if (airfield) return none;
  const inBox = (x, y, m) => x > box.x0 + m && x < box.x1 - m && y > box.y0 + m && y < box.y1 - m, spots = new Map();
  // the lie of the land on a coarse grid, looked up thousands of times while lines are tried out
  const site = (x, y) => { const i = Math.round(x / 24), j = Math.round(y / 24), k = i * 65536 + j; let q = spots.get(k); if (!q) { const e = height(i * 24, j * 24); spots.set(k, q = { z: e.z, wet: e.water < waterEdge + 6, water: e.water, city: isCity(i * 24, j * 24), lap: lapGap(i * 24, j * 24) }); } return q; };
  const room = (p, u) => (p.pit && u * p.pit.off > 0 ? p.pit.edge + 2 : Math.max(16, u > 0 ? p.rl : p.rr)), lat = (p, x, y) => (y - p.y) * Math.cos(p.h) - (x - p.x) * Math.sin(p.h);
  const lapGap = (x, y) => { let d = 200; for (const p of lap.around(x, y)) if (!(p.sub && p.tunnel)) d = Math.min(d, Math.hypot(p.x - x, p.y - y) - room(p, lat(p, x, y))); return d; };
  const crossable = (p, h) => !p.pit && p.piece !== 0 && !p.tunnel && !p.bridge && !p.span && Math.max(p.rl, p.rr) <= p.e + 24 && Math.abs(p.k) <= 1 / 60 && Math.abs(Math.sin(p.h - h)) >= .72;

  // Bridges over the lap: OVER on the whole map at most, each well away from the next. A hop is the place on the lap that a line passes over.
  const L0 = c.length, hops = () => [...rails, ...roads].flatMap(l => l.hops || []), same = (a, b) => { const d = Math.abs(a.s - b.s); return Math.min(d, L0 - d) < 60; }, both = (a, b) => [...a, ...b.filter(q => !a.some(p => same(p, q)))], spare = () => OVER - hops().length;

  /** Follow a plan of [length, curvature] pieces; the last one runs to the edge of the map. Curves ease in and out. */
  const trace = (x, y, h, plan, soft = .0006) => {
    const out = []; let k = 0, j = 0, left = plan[0][0]; for (let i = 0; i < 900; i++) {
      while (left <= 0 && j < plan.length - 1) left += plan[++j][0]; if (left <= 0) break; k += clamp(plan[j][1] - k, -soft, soft); const a = h + k * STEP / 2, u = x + Math.cos(a) * STEP, v = y + Math.sin(a) * STEP;
      if (!inBox(u, v, .5)) { let f = 1; for (const [p, q, lo, hi] of [[x, u, box.x0 + .5, box.x1 - .5], [y, v, box.y0 + .5, box.y1 - .5]]) f = Math.min(f, q < lo ? (lo - p) / (q - p) : q > hi ? (hi - p) / (q - p) : 1); if (f > .25) out.push({ x: x + (u - x) * f, y: y + (v - y) * f, h: a, k }); out.edge = true; break; }
      x = u; y = v; h += k * STEP; left -= STEP; out.push({ x, y, h, k }); }
    return out;
  };
  // What a stretch of line runs into. Null when it may not go there; otherwise how often it crosses the lap, how wet it is, and so on.
  const judge = (pts, half, { shy = 0, others = [...rails, ...roads], skip = null, from = 0 } = {}) => {
    const hit = [], old = hops(), most = OVER - old.length, met = new Set(); let wet = 0, run = 0, city = 0, top = -1e9; for (let i = 0; i < pts.length; i++) {
      const q = pts[i]; if (site(q.x, q.y).lap < half + (shy || 9) + 19) for (const p of lap.around(q.x, q.y)) { if (p.sub && p.tunnel) continue; const d = Math.hypot(p.x - q.x, p.y - q.y), u = lat(p, q.x, q.y); if (d > room(p, u) + half + (shy || 9)) continue; if (shy || !crossable(p, q.h)) return null; if (d < 7 && !hit.some(o => same(o, p))) { if (hit.length >= most || old.some(o => Math.hypot(o.x - p.x, o.y - p.y) < 350)) return null; hit.push({ s: p.s, x: p.x, y: p.y }); } }
      for (const o of stations) if (inPlot(o, q.x, q.y, half + 14)) return null;
      if (i >= from) for (const o of others) { if (o === skip && i < from + 40) continue; for (const p of o.bins.around(q.x, q.y)) { const d = Math.hypot(p.x - q.x, p.y - q.y); if (d > half + o.half + 28) continue; if (Math.abs(Math.sin(p.h - q.h)) < .72 || (o.busy || []).some(([a, b]) => p.s > a && p.s < b)) return null; if (d < 8) met.add(o); } }
      if (i % 3 === 0) { const e = site(q.x, q.y); top = Math.max(top, e.z); city += e.city; if (e.wet) { wet++; if (++run > 6) return null; } else run = 0; } }
    const m = Math.ceil(pts.length / 3) || 1; return { hits: hit.length, hops: hit, wet: wet / m, city: city / m, top, met: met.size };
  };
  const shapes = []; for (const u of [90, 230]) for (const R of [400, 720]) for (const a of [.3, .6, .95]) for (const s of [1, -1]) shapes.push([[u, 0], [R * a, s / R], [9e3, 0]]); shapes.unshift([[9e3, 0]]);
  // the two halves of a line are independent, so the best way out is found for each side of its middle
  const best = (x, y, h, half, o, list = shapes) => { const tops = []; for (const plan of list) { const pts = trace(x, y, h, plan); if (!pts.edge || pts.length < 26) continue; const q = judge(pts, half, o); if (!q || q.wet > .2) continue; const v = q.city * .5 - q.wet * 2.5 - q.hits * .2 - q.met * .3 - q.top / 40 - (plan.length > 1 ? .1 : 0) + r() * .35; if (!tops[q.hits] || v > tops[q.hits].v) tops[q.hits] = { v, pts, ...q }; } return tops.filter(Boolean); };
  const whole = (x, y, h, half, o, list) => { const A = best(x, y, h, half, o, list); if (!A.length) return null; const B = best(x, y, h + Math.PI, half, o, list), room = spare(); let top = null; for (const a of A) for (const b of B) { const v = a.v + b.v; if (top && v <= top.v) continue; const hops = both(a.hops, b.hops); if (hops.length <= room) top = { v, a, b, hops }; } if (!top) return null; const { a, b } = top; return { v: top.v, hops: top.hops, pts: [...b.pts.reverse().map(q => ({ ...q, h: q.h + Math.PI, k: -q.k })), { x, y, h, k: 0 }, ...a.pts], mid: b.pts.length }; };

  // ---- heights: clear of the ground, the lap and every earlier line, never steeper than the grade, level in stations
  const measure = pts => pts.forEach((p, i) => { const a = pts[Math.max(0, i - 1)], b = pts[Math.min(pts.length - 1, i + 1)]; p.h = Math.atan2(b.y - a.y, b.x - a.x); p.s = i ? pts[i - 1].s + Math.hypot(p.x - pts[i - 1].x, p.y - pts[i - 1].y) : 0; });
  function profile(line, { up, grade, over }, fixed = 0, others = [...rails, ...roads]) {
    const q = line.pts, m = q.length, g = i => grade * (q[i].s - q[i - 1].s); for (const p of q) {
      const e = height(p.x, p.y); p.g = e.z; p.wet = e.water < waterEdge + 3; p.over = null; p.above = null; let low = e.z, d0 = 1e9; for (const o of lap.around(p.x, p.y)) { if (o.sub && o.tunnel) continue; const d = Math.hypot(o.x - p.x, o.y - p.y); if (d < 32) low = Math.max(low, o.z + 9.8 - up); if (d < d0) { d0 = d; p.over = d < room(o, lat(o, p.x, p.y)) + 3 ? o.i : null; } }
      p.low = Math.max(low, -4); for (const o of others) if (o !== line) for (const a of o.bins.around(p.x, p.y)) if (Math.hypot(a.x - p.x, a.y - p.y) < line.half + o.half + 3 && !(fixed && o === line.fork?.line && p.s < 420)) { p.low = Math.max(p.low, a.z + over - up); p.above = o; } }
    const base = q.map((_, i) => { let z = -1e9; for (let j = -4; j <= 4; j++) z = Math.max(z, (q[i + j] || q[i]).low); return z + up; }), z = q.map((p, i) => (i < fixed ? p.z : base[i])); for (let i = 0; i < fixed; i++) if (base[i] > z[i] + 1.4) return false;
    const limit = () => { for (let i = Math.max(1, fixed); i < m; i++) z[i] = Math.max(z[i], z[i - 1] - g(i)); for (let i = m - 2; i >= fixed; i--) z[i] = Math.max(z[i], z[i + 1] - g(i + 1)); return !fixed || z[fixed] <= z[fixed - 1] + g(fixed) * 1.05; };
    if (!limit()) return false; for (let t = 0; t < 40; t++) { const w = z.slice(); for (let i = Math.max(1, fixed + 1); i < m - 1; i++) z[i] = Math.max(w[i], (w[i - 1] + w[i + 1]) / 2); } if (!limit()) return false;
    for (let t = 0; t < 4; t++) for (const s of line.stops) { let top = -1e9; const on = i => Math.abs(q[i].s - s.s) < 76; for (let i = 0; i < m; i++) if (on(i)) top = Math.max(top, z[i]); for (let i = 0; i < m; i++) if (on(i)) z[i] = top; if (!limit()) return false; }
    // nobody builds a viaduct as high as a tower, or a station people cannot climb to
      const rise = i => z[i] - Math.max(q[i].g, -4); if (q.some((_, i) => i >= fixed && rise(i) > 32) || line.stops.some(o => rise(o.i) > 16.5)) return false;
      q.forEach((p, i) => { p.z = z[i]; }); return true;
  }
  const finish = line => { line.length = line.pts.at(-1).s; line.bins = new Grid(64, line.pts); line.busy ||= []; line.crosses = line.pts.filter((p, i) => p.over !== null && i && line.pts[i - 1].over === null).length; return line; };
  const platform = (line, i, kind, side) => { const p = line.pts[i], st = { kind, x: p.x, y: p.y, h: p.h, side, line, s: p.s, i }; line.stops.push(st); line.busy.push([p.s - 118, p.s + 118]); return st; };

  // ---- the town centre: a dry spot near the middle of the built-up lap with room for a station. The business district goes there too
  const chance = r(), wish = r(), more = r(), size = urban ? P.filter(p => p.place === 'city').length / n * (box.x1 - box.x0) * (box.y1 - box.y0) / 1e6 : 0;
  // the whole plot of a station, its forecourt and the street in front of it must be free, dry and fairly level
  const fits = (x, y, h, side, kind, clear) => { let lo = 1e9, hi = -1e9; const co = Math.cos(h), si = Math.sin(h), q = PLOT[kind]; for (let u = -q.u; u <= q.u; u += q.u / 4) for (const v of [-q.back, 2, q.front * .6, q.front, ...(kind === 'central' ? [q.front + 18] : [])]) { const X = x + co * u - si * v * side, Y = y + si * u + co * v * side; if (!inBox(X, Y, 14) || lapGap(X, Y) < clear) return false; const e = height(X, Y); if (e.water < waterEdge + 22) return false; lo = Math.min(lo, e.z); hi = Math.max(hi, e.z); } return hi - lo < (kind === 'central' ? 7 : 9); };
  if (was) resume(); else if (urban && chance > .2) {
    const town = P.filter((p, i) => p.place === 'city' && i % 5 === 0); let mx = 0, my = 0; for (const p of town) { mx += p.x / town.length; my += p.y / town.length; }
    // The closed lap cuts the town into quarters that trams cannot leave, so the station belongs in the largest one
    const cells = new Map(), key = (i, j) => i * 65536 + j, sizes = []; for (let x = box.x0 + 12; x < box.x1; x += 24) for (let y = box.y0 + 12; y < box.y1; y += 24) { const e = site(x, y); if (e.lap > 0 && !e.wet && e.city) cells.set(key(Math.round(x / 24), Math.round(y / 24)), -1); }
    for (const [k0, v0] of cells) if (v0 < 0) { const todo = [k0], id = sizes.length; let m = 0; cells.set(k0, id); while (todo.length) { const k = todo.pop(); m++; for (const d of [1, -1, 65536, -65536]) if (cells.get(k + d) === -1) { cells.set(k + d, id); todo.push(k + d); } } sizes.push(m); }
    const most = Math.max(1, ...sizes), share = (x, y) => (sizes[cells.get(key(Math.round(x / 24), Math.round(y / 24)))] || 0) / most;
    const cands = []; for (const p of town) for (const s of [1, -1]) for (const o of [78, 110, 150, 200, 260]) { const x = p.x - Math.sin(p.h) * s * o, y = p.y + Math.cos(p.h) * s * o; if (!inBox(x, y, 170)) continue; const e = site(x, y); if (!e.city || e.water < waterEdge + 45 || lapGap(x, y) < 30) continue; cands.push({ x, y, v: -Math.hypot(x - mx, y - my) / 260 - o / 700 + r() * .5 + 3 * share(x, y) }); }
    cands.sort((a, b) => b.v - a.v); const seen = [], tops = []; let made = 0; for (const q of cands) { if (seen.length > 22 || made > 9) break; if (seen.some(o => Math.hypot(o.x - q.x, o.y - q.y) < 70)) continue; seen.push(q);
      for (let t = 0, a0 = r() * .26; t < 12; t++) { const h = a0 + t * Math.PI / 12, side = [1, -1].map(s => [fits(q.x, q.y, h, s, 'central', 20) ? 1 + Math.min(80, lapGap(q.x - Math.sin(h) * s * 60, q.y + Math.cos(h) * s * 60)) : 0, s]).sort((a, b) => b[0] - a[0])[0]; if (!side[0]) continue; const w = whole(q.x, q.y, h, RAIL.half, {}); if (!w) continue; made++; tops.push({ ...w, v: w.v + q.v * 1.1, side: side[1] }); } }
      tops.sort((a, b) => b.v - a.v); for (const top of tops) { if (rails.length) break; const line = { kind: 'rail', half: RAIL.half, pts: top.pts, hops: top.hops, stops: [], busy: [] }; measure(line.pts); platform(line, top.mid, 'central', top.side); if (profile(line, RAIL)) { rails.push(finish(line)); stations.push(...line.stops); } }
  } else if (!urban && chance < .46) {
    // A dedicated circuit is out of town: at most one line goes by, never over the lap, with a halt a short walk from the gates
    const home = P.filter(p => p.pit?.home), mid = home[home.length >> 1] || P[0], tops = []; for (const s of [1, -1]) for (const far of [70, 105, 150, 210]) for (const u of [0, -110, 110, 220]) {
      const o = room(mid, s) + far, x = mid.x + Math.cos(mid.h) * u - Math.sin(mid.h) * s * o, y = mid.y + Math.sin(mid.h) * u + Math.cos(mid.h) * s * o; if (!inBox(x, y, 60) || lapGap(x, y) < 40) continue;
      for (const t of [0, .25, -.25, .5, -.5, .8, -.8]) { const h = mid.h + t, front = -s; if (!fits(x, y, h, front, 'halt', 24)) continue; const w = whole(x, y, h, RAIL.half, { shy: 26 }); if (!w) continue; const v = w.v - far / 160 - Math.abs(u) / 500 - Math.abs(t) * .3 + r() * .3; tops.push({ ...w, v, side: front }); } }
      tops.sort((a, b) => b.v - a.v); for (const top of tops.slice(0, 12)) { if (rails.length) break; const line = { kind: 'rail', half: RAIL.half, pts: top.pts, hops: top.hops, stops: [], busy: [] }; measure(line.pts); platform(line, top.mid, 'halt', top.side); if (profile(line, RAIL)) { rails.push(finish(line)); stations.push(...line.stops); } }
  }

  /** The lines that were there before a corner moved. They stay where they are as long as the lap passes below them at an angle; where it now does so in a
   *  new place the deck is raised a little. A line that the lap runs along goes, and with it what branches off it. A station goes when its plot is needed. */
  function resume() {
    const twin = [];
    was.lines.forEach((o, id) => {
      const f = o.fork, up = f && twin[f.line], to = o.join && twin[o.join.line]; if (f && !up || o.join && !to) return; const pts = o.pts.map(p => ({ ...p })), grade = (o.kind === 'rail' ? RAIL.grade : ROAD.grade) * 1.15;
      // the map may have grown: run on to its new edge
      const on = (e, h) => { const more = []; for (let k = 1; k < 200; k++) { const x = e.x + Math.cos(h) * STEP * k, y = e.y + Math.sin(h) * STEP * k; if (!inBox(x, y, .5)) break; more.push({ x, y, z: e.z, h: e.h, k: 0 }); } return more; }, head = f ? [] : on(pts[0], pts[0].h + Math.PI).reverse(), tail = o.join ? [] : on(pts.at(-1), pts.at(-1).h); pts.unshift(...head); pts.push(...tail); measure(pts); const shift = pts[head.length].s - (o.pts[0].s || 0);
      const line = { kind: o.kind, half: o.half, pts, stops: [], busy: o.busy.map(([a, b]) => [a + shift, b + shift]), ...(o.kind === 'road' ? { ramps: [], junctions: 0 } : {}), ...(o.link ? { link: true } : {}), ...(o.same ? { same: o.same } : {}) }, hit = [], need = pts.map(p => p.z);
      if (f) line.fork = { ...f, line: up.line, s: f.s + up.shift }; if (o.join) line.join = { ...o.join, line: to.line, s: o.join.s + to.shift };
      for (const [i, p] of pts.entries()) { let d0 = 1e9; p.over = null; p.above = null; const e = height(p.x, p.y); p.g = e.z; p.wet = e.water < waterEdge + 3; need[i] = Math.max(need[i], Math.max(e.z, -4) + 6.2);
        for (const q of lap.around(p.x, p.y)) { if (q.sub && q.tunnel) continue; const d = Math.hypot(q.x - p.x, q.y - p.y), w = room(q, lat(q, p.x, p.y)); if (d < 32) need[i] = Math.max(need[i], q.z + 9.4); if (d < d0) { d0 = d; p.over = d < w + 3 ? q.i : null; } if (d > w + o.half + 4) continue; if (q.pit || q.piece === 0 || q.tunnel || Math.abs(Math.sin(q.h - p.h)) < .42) return; if (d < 7 && !hit.some(a => same(a, q))) hit.push({ s: q.s, x: q.x, y: q.y }); } }
      if (hops().length + hit.length > OVER + 1) return;
      const stops = o.stops.map(q => { const s = q.s + shift; let i = 0; while (i < pts.length - 1 && pts[i].s < s - 1) i++; return { ...q, i }; }), z = need, limit = () => { for (let i = 1; i < z.length; i++) z[i] = Math.max(z[i], z[i - 1] - grade * (pts[i].s - pts[i - 1].s)); for (let i = z.length - 2; i >= 0; i--) z[i] = Math.max(z[i], z[i + 1] - grade * (pts[i + 1].s - pts[i].s)); };
      if (z.some((v, i) => v > pts[i].z + .01)) { limit(); for (let t = 0; t < 4; t++) for (const q of stops) { let top = -1e9; const at = i => Math.abs(pts[i].s - pts[q.i].s) < 76; for (let i = 0; i < z.length; i++) if (at(i)) top = Math.max(top, z[i]); for (let i = 0; i < z.length; i++) if (at(i)) z[i] = top; limit(); }
        // points and slip roads were laid for the old height
        const own = line.busy.filter(([a, b]) => !stops.some(q => Math.abs((a + b) / 2 - pts[q.i].s) < 3)); if (z.some((v, i) => v > pts[i].z + .05 && own.some(([a, b]) => pts[i].s > a - 4 && pts[i].s < b + 4)) || z.some((v, i) => v - Math.max(pts[i].g, -4) > 32)) return; pts.forEach((p, i) => { p.z = z[i]; }); }
      for (const l of [...rails, ...roads]) for (const p of pts) { if (l === line.fork?.line && p.s < line.fork.clear + 60 || l === line.join?.line && p.s > pts.at(-1).s - line.join.clear - 60 || l.link && l.join.line === line) continue; for (const q of l.bins.around(p.x, p.y)) if (Math.hypot(q.x - p.x, q.y - p.y) < o.half + l.half + 2) { if (Math.abs(q.z - p.z) < 7.6) return; if (p.z > q.z) p.above = l; else q.above = line; } }
      line.hops = hit; for (const q of stops) { const p = pts[q.i]; if (!fits(p.x, p.y, p.h, q.side, q.kind, 5)) continue; const st = { kind: q.kind, x: p.x, y: p.y, h: p.h, side: q.side, line, s: p.s, i: q.i }; line.stops.push(st); stations.push(st); } (o.kind === 'rail' ? rails : roads).push(finish(line)); twin[id] = { line, shift }; });
    for (const d of was.decks) { const from = twin[d.from]?.line, to = twin[d.to]?.line; if (from && to && d.pts.every(([x, y, z]) => lapGap(x, y) > 3 && z > height(x, y).z + 4.6)) decks.push({ ...d, pts: d.pts.map(q => [...q]), from, to }); }
  }

  // ---- a branch leaves the main line tangentially, at the same height, and goes its own way to another edge of the map
  const straight = (pts, s, reach, k = 1 / 2400) => pts[0].s < s - reach && pts.at(-1).s > s + reach && pts.every(p => Math.abs(p.s - s) > reach || Math.abs(p.k) < k);
  function fork(main, wide = false) {
    const q = main.pts, L = main.length, all = []; for (let i = 6; i < q.length - 6; i += 3) for (const d of [1, -1]) {
      const s = q[i].s, end = s + d * 140; if (end < 60 || end > L - 60 || s < 60 || s > L - 60 || !straight(q, s + d * 60, 86, 1 / 1500) || main.busy.some(([a, b]) => Math.max(s, end) > a && Math.min(s, end) < b)) continue; let ok = true; for (let u = -10; u <= 150 && ok; u += 16) { const e = along(q, s + d * u); if (lapGap(e.x, e.y) < 14 || site(e.x, e.y).wet) ok = false; } if (!ok) continue;
      for (const t of [1, -1]) for (const R of [350, 390]) for (const a of [.45, .7, 1, 1.35]) for (const tail of [[], [[80, 0], [520 * .5, t / 520]], [[80, 0], [520 * .4, -t / 520]]]) {
        const h = q[i].h + (d < 0 ? Math.PI : 0), pts = trace(q[i].x, q[i].y, h, [[R * a, t / R], ...tail, [9e3, 0]], .0009); if (!pts.edge || pts.length < 55) continue; if (pts.some((p, k) => { if (k < 14) return false; const e = k < 40 ? 13 : 48; for (const o of main.bins.around(p.x, p.y)) if (sq(o.x - p.x) + sq(o.y - p.y) < e * e) return true; return false; })) continue;
        const v = judge(pts, RAIL.half, { skip: main, from: 0 }); if (!v || v.wet > .16) continue; const score = v.city * .8 - v.hits * .2 - v.wet * 2 - v.top / 40 + pts.length / 400 + r() * .7 + (wide ? (a >= 1 && !tail.length ? 1.2 : 0) + Math.min(1.2, (d > 0 ? L - s : s) / 600) + Math.min(1, pts.length / 100) : 0); all.push({ score, hops: v.hops, pts: [{ x: q[i].x, y: q[i].y, h, k: 0 }, ...pts], i, d, t, s, a }); } }
    // for a triangle several places are tried, for a plain branch the best one will do
    all.sort((a, b) => b.score - a.score); const some = []; for (const o of all) { if (some.length > 6) break; if (!some.some(p => p.d === o.d && p.t === o.t && Math.abs(p.i - o.i) < 9)) some.push(o); }
    if (wide) for (const o of some) { const b = branch(main, o); if (!b) continue; if (third(main, b)) return b; rails.splice(rails.indexOf(b), 1); main.busy.pop(); }
    return some.length ? branch(main, some[0], true) : null;
  }
  function branch(main, top, stops = false) {
    const q = main.pts, line = { kind: 'rail', half: RAIL.half, pts: top.pts, hops: top.hops, stops: [], busy: [], fork: { line: main, s: top.s, dir: top.d, turn: top.t } }; measure(line.pts); line.pts[0].h = q[top.i].h + (top.d < 0 ? Math.PI : 0);
    // both decks lie at the same height until they are apart
    let same = 0; for (const p of line.pts) { const e = beside(q, p.x, p.y); if (Math.abs(e.lat) > 2 * RAIL.half + 1.4) break; p.z = e.z; same++; } line.fork.apart = line.pts[same]?.s ?? 0; const apart = line.pts.findIndex(p => Math.abs(beside(q, p.x, p.y).lat) > 11); line.fork.clear = line.pts[apart < 0 ? same : apart].s + 6;
    line.same = same; if (stops) halt(line); if (!settle(line)) return null;
    main.busy.push([Math.min(top.s, top.s + top.d * 150) - 30, Math.max(top.s, top.s + top.d * 150) + 30]); line.busy.push([-1, line.fork.clear + 60]); rails.push(finish(line)); return line;
  }
  // heights of a branch; a stop it cannot be level at is given up
  const settle = b => { if (profile(b, { ...RAIL, grade: .034 }, b.same)) return true; if (!b.stops.length) return false; stations.splice(stations.length - b.stops.length, b.stops.length); b.stops = []; b.busy = b.busy.filter(q => q[0] < 0); return profile(b, { ...RAIL, grade: .034 }, b.same); };
  // a second stop somewhere on a line: straight, dry, away from the lap and from every other station
  function halt(line) {
    let top = null; const q = line.pts, L = q.at(-1).s; for (let i = 12; i < q.length - 12; i++) { const s = q[i].s; if (s < 130 || s > L - 100 || !straight(q, s, 82) || line.fork && s < line.fork.clear + 110 || line.busy.some(([a, b]) => s + 90 > a && s - 90 < b) || stations.some(o => Math.hypot(o.x - q[i].x, o.y - q[i].y) < 430)) continue; let near = lapGap(q[i].x, q[i].y); if (near < 20 || !urban && near > 160) continue;
      for (const side of [1, -1]) { if (!fits(q[i].x, q[i].y, q[i].h, side, 'halt', 14)) continue; if ([...rails, ...roads].some(o => o !== line && o !== line.fork?.line && o.pts.some(p => inPlot({ x: q[i].x, y: q[i].y, h: q[i].h, side, kind: 'halt' }, p.x, p.y, o.half + 8)))) continue; const v = (site(q[i].x, q[i].y).city ? 1 : 0) - Math.min(200, near) / 200 + r(); if (!top || v > top.v) top = { v, i, side }; } }
    if (top) stations.push(platform(line, top.i, 'halt', top.side)); return !!top;
  }
  // the third side of the triangle: trains from the far end of the main line reach the branch without turning round
  const third = (main, b) => { for (const R of [260, 340, 220]) { const l = triangle(main, b, R); if (l) return l; } return null; };
  function triangle(main, b, R) {
    const f = b.fork, q = main.pts; let top = null; { let was = null; for (let u = 260; u < 1000; u += STEP) { const s = f.s + f.dir * u; if (s < 90 || s > main.length - 90) break; const e = along(q, s), h0 = e.h + (f.dir > 0 ? Math.PI : 0);
        // turn until the heading matches the branch, then see how far to the side of it that ends up
        for (let k = 0; k < 1; k++) { const t = -f.turn; let x = e.x, y = e.y, h = h0, pts = [], hit = null; for (let i = 0; i < 130; i++) { const a = h + t / R * STEP / 2; x += Math.cos(a) * STEP; y += Math.sin(a) * STEP; h += t / R * STEP; pts.push({ x, y, h, k: t / R }); const m = beside(b.pts, x, y); if (m.s > b.fork.clear + 70 && m.s < b.pts.at(-1).s - 90 && Math.abs(wrap(m.h - h)) < STEP / R * .51) { hit = m; break; } } if (!hit) { was = null; continue; }
          if (was && was.lat * hit.lat <= 0 && Math.abs(hit.lat - was.lat) < 60) { const w = was.lat / (was.lat - hit.lat); if (!top) top = { R, s: was.s + (s - was.s) * w }; } was = { lat: hit.lat, s }; } if (top) break; } }
    if (!top) return null; const e = along(q, top.s), t = -f.turn; let x = e.x, y = e.y, h = e.h + (f.dir > 0 ? Math.PI : 0), end = null; const pts = [{ x, y, h, k: 0 }]; for (let i = 0; i < 200 && !end; i++) { const a = h + t / top.R * 2; x += Math.cos(a) * 4; y += Math.sin(a) * 4; h += t / top.R * 4; const m = beside(b.pts, x, y); if (m.s > f.clear + 70 && Math.abs(wrap(m.h - h)) < 4 / top.R * .51) end = m; if (i % 2 || end) pts.push({ x, y, h, k: t / top.R }); }
    if (!end || Math.abs(end.lat) > 1.2 || !straight(b.pts, end.s + 24, 24, 1 / 380) || !straight(q, top.s + f.dir * 24, 24, 1 / 380)) return null; const m = pts.length; pts.forEach((p, i) => { const w = ease(i / (m - 1)); p.x += Math.sin(end.h) * end.lat * w; p.y -= Math.cos(end.h) * end.lat * w; });
    const spanA = [Math.min(top.s, top.s - f.dir * 150) - 30, Math.max(top.s, top.s - f.dir * 150) + 30], spanB = [end.s - 170, end.s + 30], clash = (o, [a, z]) => o.busy.some(([u, v]) => u < z && v > a); if (clash(main, spanA) || clash(b, spanB)) return null; const way = judge(pts, RAIL.half, { others: rails.filter(o => o !== main && o !== b) }); if (!way) return null;
    const line = { kind: 'rail', half: RAIL.half, pts, hops: way.hops, stops: [], busy: [], link: true, fork: { line: main, s: top.s, dir: -f.dir, turn: t }, join: { line: b, s: end.s } }; measure(pts); const L = pts.at(-1).s; let a = 0, z = 0; for (const p of pts) { if (Math.abs(beside(q, p.x, p.y).lat) > 11 && !a) a = p.s; } for (const p of [...pts].reverse()) { if (Math.abs(beside(b.pts, p.x, p.y).lat) > 11 && !z) z = L - p.s; } if (!a || !z || a + z > L - 20) return null;
    const z0 = along(q, top.s).z; for (const p of pts) { const w = ease((p.s - a) / (L - a - z)), A = beside(q, p.x, p.y).z, B = beside(b.pts, p.x, p.y).z; p.z = (p.s < a ? A : along(q, top.s - f.dir * a).z) * (1 - w) + (p.s > L - z ? B : along(b.pts, end.s - z).z) * w; const g = height(p.x, p.y); p.g = g.z; p.wet = g.water < waterEdge + 3; p.over = null; if (p.z < g.z + 6.4) return null; for (const o of lap.around(p.x, p.y)) { const d = Math.hypot(o.x - p.x, o.y - p.y); if (d < room(o, lat(o, p.x, p.y)) + 3 && !(o.sub && o.tunnel)) p.over = o.i; if (d < 24 && p.z < o.z + 9.4) return null; } } for (let i = 1; i < pts.length; i++) if (Math.abs(pts[i].z - pts[i - 1].z) > .038 * (pts[i].s - pts[i - 1].s)) return null; if (Math.abs(z0 - pts[0].z) > .3) return null;
    line.fork.clear = a + 6; line.join.clear = z + 6; line.busy.push([-1, L + 1]); main.busy.push(spanA); b.busy.push(spanB); rails.push(finish(line)); return line;
  }
  // a later line crosses the earlier ones at a good angle and 9 m higher
  function second(half, kind, tries, list, ok = () => true) {
    const out = []; for (let t = 0; t < tries; t++) { const x = box.x0 + (.12 + .76 * r()) * (box.x1 - box.x0), y = box.y0 + (.12 + .76 * r()) * (box.y1 - box.y0), h = r() * Math.PI; if (!ok(x, y)) continue; const w = whole(x, y, h, half, {}, list); if (w) out.push(w); }
    out.sort((a, b) => b.v - a.v); return out;
  }
  if (rails.length && urban && !was) {
    // more stations along the main line, about one per kilometre; a line that will fork keeps room for the points
    const main = rails[0], more1 = (line, most) => { for (let k = 0; k < most && halt(line); k++) if (!profile(line, RAIL)) { stations.pop(); line.stops.pop(); line.busy.pop(); profile(line, RAIL); return; } }; more1(main, wish > .45 ? 1 : 3); finish(main);
    if (wish > .45) { const b = fork(main, more < .7); if (b && !b.stops.length && !rails.some(o => o.join) && halt(b)) { settle(b); finish(b); } }
    if (more > (wish > .45 ? .72 : .5) && size > 1.5) for (const w of second(RAIL.half, 'rail', 60).slice(0, 5)) { const line = { kind: 'rail', half: RAIL.half, pts: w.pts, hops: w.hops, stops: [], busy: [] }; measure(line.pts); const had = stations.length; if (!halt(line) || !profile(line, RAIL)) { stations.length = had; continue; } more1(line, 2); rails.push(finish(line)); break; }
  }

  // ---- freeways: wide sweeps from edge to edge on stilts, so through traffic keeps moving over the closed circuit
  const sweeps = [[[9e3, 0]]]; for (const u of [40, 200, 380]) for (const R of [600, 1000]) for (const a of [.2, .42, .7]) for (const s of [1, -1]) sweeps.push([[u, 0], [R * a, s / R], [9e3, 0]]);
  const road = w => { const line = { kind: 'road', half: ROAD.half, pts: w.pts, hops: w.hops, stops: [], busy: [], ramps: [], junctions: 0 }; measure(line.pts); return profile(line, ROAD) ? finish(line) : null; }, roadWish = r(), roadMore = r();
  if (!was && urban && roadWish < (size > 2 ? .78 : size > .9 ? .6 : .34)) {
    const tries = () => second(ROAD.half, 'road', 70, sweeps.filter((_, i) => !i || r() < .34), (x, y) => site(x, y).city); for (const w of tries().slice(0, 4)) { const a = road(w); if (a) { roads.push(a); break; } }
    if (roads.length && roadMore < .5 && size > 1.1) { let top = null; const F = roads[0], some = sweeps.filter((_, i) => !i || r() < .3), all = []; for (let t = 0; t < 46; t++) { const e = along(F.pts, F.length * (.2 + .6 * r())), h = e.h + Math.PI / 2 + (r() - .5) * .9; if (lapGap(e.x, e.y) < 60 || site(e.x, e.y).wet) continue; const w = whole(e.x, e.y, h, ROAD.half, {}, some); if (w) all.push(w); }
      all.sort((a, b) => b.v - a.v); const once = all.filter(w => { let hits = 0; w.pts.forEach((p, i) => { if (i && beside(roads[0].pts, p.x, p.y).lat * beside(roads[0].pts, w.pts[i - 1].x, w.pts[i - 1].y).lat < 0) hits++; }); return hits === 1; }).slice(0, 14);
      for (const w of once) { const b = road(w); if (!b) continue; const q = interchange(roads[0], b), v = q.ramps.length + w.v * .3; if (q.ramps.length > 1 && (!top || v > top.v)) top = { v, b, q }; }
      if (top) { const { b, q } = top; roads.push(b); roads[0].busy.push([q.a.s - 300, q.a.s + 300]); b.busy.push([q.b.s - 300, q.b.s + 300]); decks.push(...q.ramps); } }
  }
  // Where two freeways cross: ramps in every quadrant that has room. A right turn is a quarter circle, a left turn three quarters
  // of a small one. Both keep the freeway on their left at either end, so one shape of drawing does for all.
  function interchange(A, B) {
    let i = 1; while (i < B.pts.length && beside(A.pts, B.pts[i].x, B.pts[i].y).lat * beside(A.pts, B.pts[i - 1].x, B.pts[i - 1].y).lat > 0) i++; const X = B.pts[i], a = beside(A.pts, X.x, X.y), b = beside(B.pts, X.x, X.y), ramps = [], used = new Set(), O = 12.8, order = r() < .5 ? [1, -1] : [-1, 1];
    for (const loop of [false, true]) for (const da of order) for (const db of [1, -1]) for (const [F, G, df, dg] of [[A, B, da, db], [B, A, da, db]]) {
      const f0 = F === A ? a : b, g0 = F === A ? b : a, hf = f0.h + (df < 0 ? Math.PI : 0), hg = g0.h + (dg < 0 ? Math.PI : 0), bend = wrap(hg - hf); if (bend > 0 !== loop) continue;
      for (const R of loop ? [38, 34] : [138, 120, 105, 92]) {
        // the centre of the circle lies the same distance to the right of both carriageways
        let x = X.x + Math.sin(hf) * (O + R) * (loop ? 1 : 1) + Math.cos(hf) * (loop ? 1 : -1) * (O + R), y = X.y - Math.cos(hf) * (O + R) + Math.sin(hf) * (loop ? 1 : -1) * (O + R), p = null, q = null; for (let k = 0; k < 14; k++) { p = beside(F.pts, x, y); q = beside(G.pts, x, y); const e = -df * (O + R) - p.lat, g = -dg * (O + R) - q.lat, det = -Math.sin(p.h) * Math.cos(q.h) + Math.cos(p.h) * Math.sin(q.h); if (Math.abs(det) < .3) { p = null; break; } x += (e * Math.cos(q.h) - g * Math.cos(p.h)) / det; y += (-Math.sin(p.h) * g + Math.sin(q.h) * e) / det; }
        if (!p || Math.abs(p.lat + df * (O + R)) > .3 || Math.abs(q.lat + dg * (O + R)) > .3) continue; const quad = `${p.s > f0.s ? 1 : 0}${q.s > g0.s ? 1 : 0}`, key = F === A ? quad : quad[1] + quad[0]; if (used.has(key)) break; const lead = 52; if (Math.min(p.s, q.s) < lead + 20 || p.s > F.length - lead - 20 || q.s > G.length - lead - 20) continue;
        const a0 = Math.atan2(df * Math.cos(p.h), -df * Math.sin(p.h)), a1 = Math.atan2(dg * Math.cos(q.h), -dg * Math.sin(q.h)); let sweep = a0 - a1; while (sweep < 0) sweep += TAU; while (sweep >= TAU) sweep -= TAU; if (loop ? sweep < 3.6 || sweep > 5.6 : sweep < .8 || sweep > 2.4) continue;
        const pts = [], taper = (L, s, d, u) => { const e = along(L.pts, s + d * u), out = 16 - 6.3 * ease(Math.abs(u) / lead), o = -d * (9.6 + out) / 2; return [e.x - Math.sin(e.h) * o, e.y + Math.cos(e.h) * o, e.z, (out - 9.6) / 2, false]; }; for (let u = -lead; u < -.1; u += 4) pts.push(taper(F, p.s, df, u)); const m = Math.max(8, Math.round(R * sweep / 4)), rise = q.z - p.z, soft = t => (t <= 0 ? 0 : t >= 1 ? 1 : t < .15 ? t * t / .255 : t > .85 ? 1 - sq(1 - t) / .255 : (t - .075) / .85);
        for (let k = 0; k <= m; k++) { const g = a0 - sweep * k / m, u = x + Math.cos(g) * R, v = y + Math.sin(g) * R, away = Math.min(Math.abs(beside(F.pts, u, v).lat), Math.abs(beside(G.pts, u, v).lat)) - 3.2; pts.push([u, v, p.z + rise * soft(k / m), 3.2, away > 10.7]); } for (let u = 4; u <= lead + .1; u += 4) pts.push(taper(G, q.s, dg, u)); if (Math.abs(rise) / (R * sweep) > .062) continue;
        if (pts.some(([u, v, z]) => { if (!inBox(u, v, 9) || lapGap(u, v) < 6) return true; const e = height(u, v); return e.water < waterEdge + 12 || z < e.z + 6 || stations.some(o => inPlot(o, u, v, 16)) || rails.some(o => { for (const t of o.bins.around(u, v)) if (Math.hypot(t.x - u, t.y - v) < 17) return true; return false; }); })) continue;
        used.add(key); ramps.push({ pts, w: 6.4, ramp: true, s: 1, t: -1, link: true, loop, R, from: F, to: G }); break; } }
    return { ramps, a, b };
  }

  // ---- how far a spot on the ground is from anything overhead. Stations claim their whole plot
  const bins = new Grid(64); for (const l of rails) for (const p of l.pts) bins.add(p.x, p.y, [p.x, p.y, 0, 1]); for (const l of roads) for (const p of l.pts) bins.add(p.x, p.y, [p.x, p.y, 6, 0]); for (const d of decks) d.pts.forEach((p, i) => i % 2 || bins.add(p[0], p[1], [p[0], p[1], 0, 0]));
  const gapTo = rail => (x, y) => { let d = 1e9; for (const [u, v, pad, own] of bins.around(x, y)) if (!rail || own) d = Math.min(d, Math.hypot(u - x, v - y) - pad); for (const q of stations) if (inPlot(q, x, y, 0)) d = Math.min(d, inPlot(q, x, y, -9) ? 0 : 5); return d; };
  for (const l of [...rails, ...roads]) { const own = l.bins, pad = l.half > 6 ? 6 : 0; l.gap = (x, y) => { let d = 1e9; for (const p of own.around(x, y)) d = Math.min(d, Math.hypot(p.x - x, p.y - y) - pad); for (const q of l.stops) if (inPlot(q, x, y, 0)) d = Math.min(d, inPlot(q, x, y, -9) ? 0 : 5); return d; }; l.stop = l.stops.length ? l.stops[0].i : -1; }
  // anything a slip road down to the street must stay clear of
  for (const l of roads) { l.foul = (x, y) => { let d = 1e9; for (const o of [...rails, ...roads]) if (o !== l) d = Math.min(d, o.gap(x, y)); for (const q of decks) for (const p of q.pts) d = Math.min(d, Math.hypot(p[0] - x, p[1] - y) - 3); return d; }; const no = l.pts.map(p => l.busy.some(([a, b]) => p.s > a && p.s < b)); l.pts.forEach((p, i) => { if (p.above) for (let k = Math.max(0, i - 29); k < Math.min(no.length, i + 30); k++) no[k] = true; }); l.shut = i => no[i]; }

  // the plots, as the town's landmarks see them, and the spot people walk out to
  const plots = stations.map(q => { const o = PLOT[q.kind], v = (o.front - o.back) / 2 * q.side, x = q.x - Math.sin(q.h) * v, y = q.y + Math.cos(q.h) * v, w = o.u * 2, d = o.front + o.back, zs = []; for (let i = -2; i <= 2; i++) for (let j = -1; j <= 1; j++) zs.push(height(x + Math.cos(q.h) * i * w / 4.2 - Math.sin(q.h) * j * d / 2.2, y + Math.sin(q.h) * i * w / 4.2 + Math.cos(q.h) * j * d / 2.2).z); return { kind: 'station', x, y, w, d, rot: q.h, R: Math.hypot(w, d) / 2, z: Math.max(...zs), base: Math.min(...zs), seed: .5, of: q }; });
  for (const q of stations) { const o = q.kind === 'central' ? 31 : 18, nx = -Math.sin(q.h) * q.side, ny = Math.cos(q.h) * q.side; q.deck = along(q.line.pts, q.s).z; q.door = { x: q.x + nx * o, y: q.y + ny * o, h: Math.atan2(ny, nx) }; q.door.z = height(q.door.x, q.door.y).z; }
  const hub = stations.find(q => q.kind === 'central'), centre = hub ? { x: hub.x - Math.sin(hub.h) * hub.side * 88, y: hub.y + Math.cos(hub.h) * hub.side * 88 } : null;
  return { rails, roads, decks, stations, plots, centre, hub, hops: hops(), lapGap, gap: gapTo(false), railGap: gapTo(true) };
}

/** Every way a train can run through the network: along each line in both directions, and over each fork. Pieces of [line, from, to]. */
export function railRoutes(rails) {
  const out = [], flip = r => [...r].reverse().map(([l, a, b]) => [l, b, a]); for (const l of rails) { if (!l.fork) { out.push([[l, 0, l.length]]); continue; } const f = l.fork, lead = [f.line, f.dir > 0 ? 0 : f.line.length, f.s]; if (!l.join) out.push([lead, [l, 0, l.length]]); else out.push([lead, [l, 0, l.length], [l.join.line, l.join.s, l.join.line.length]]); }
  return out.flatMap(q => [q, flip(q)]);
}

/** What holds the lines up. A single pier where the ground below is free, or in the planted middle of an avenue; where a street, a tram
 *  or the lap is in the way, a leg to one side that reaches under the deck, or a frame with a leg on either side of it. Called when the town is finished. legs: offsets to the left of the line. */
export function layPiers({ network: N, town, height }) {
  const out = [], T = town.transit, lines = [...N.rails, ...N.roads], slips = new Grid(24); for (const d of [...town.decks, ...N.decks]) d.pts.forEach((p, i) => { slips.add(p[0], p[1], [p[0], p[1], p[2], (d.pts[i][3] && d.ramp ? p[3] : (d.w || 9) / 2) + .4]); });
  const nodes = new Grid(40, town.net.nodes.filter(q => !q.exit)), median = (x, y) => { if (town.street(x, y) > -7.75) return false; for (const q of nodes.around(x, y)) if (Math.hypot(q.x - x, q.y - y) < 17) return false; return true; };
  const free = (x, y, m, z, own) => {
    if (town.park?.pathGap(x, y) < m + 2.6) return false;        // a footpath of the theme park
    if (N.lapGap(x, y) < m + .7 || town.street(x, y) < m && !(m < .97 && median(x, y)) || T && (T.tram(x, y) < 3 + m || T.beam(x, y) < 3.4 + m || T.spots.some(q => Math.abs(q.x - x) < q.r + m && Math.abs(q.y - y) < q.r + m))) return false; const plot = N.stations.some(q => inPlot(q, x, y, 0)); if (!plot && town.built(x, y, m)) return false;
    for (const l of lines) if (l !== own) for (const p of l.bins.around(x, y)) if (p.z < z - 3 && Math.hypot(p.x - x, p.y - y) < l.half + m + .4) return false; for (const q of slips.around(x, y)) if (q[2] < z - 2.5 && Math.hypot(q[0] - x, q[1] - y) < q[3] + m) return false; return true; };
  const stand = (p, z, own, wide, most, deep) => { const at = o => [p.x - Math.sin(p.h) * o, p.y + Math.cos(p.h) * o], put = (legs, slim = true) => { out.push({ slim, half: own.half || 3.2, x: p.x, y: p.y, h: p.h, z: z - deep, legs, wide, g: Math.min(...legs.map(o => height(...at(o)).z)) - 2, kind: own.kind || 'ramp' }); return true; };
    if ([-wide / 2, 0, wide / 2].every(o => free(...at(o), .9, z, own))) return put([0], false); if (!most) return false; const side = g => { for (let o = 2.2; o <= most; o += .4) if (free(...at(g * o), .95, z, own)) return g * o; return 0; }, a = side(1), b = side(-1); if (a && b && a - b < 34) return put([a, b]);
    for (const o of [a, b].filter(Boolean).sort((u, v) => Math.abs(u) - Math.abs(v))) if (Math.abs(o) < wide * 1.25) return put([o]); return free(...at(0), .95, z, own) ? put([0]) : false; };
  for (const l of lines) { let last = -40; const q = l.pts; for (let i = 1; i < q.length - 1; i++) { if (q[i].s - last < 30 || l.fork && q[i].s < l.fork.clear || l.join && q[i].s > l.length - l.join.clear) continue; if (q[i].z - height(q[i].x, q[i].y).z < 3) continue; if (stand(q[i], q[i].z, l, l.kind === 'rail' ? 4.4 : 5, 21, l.kind === 'rail' ? 1.6 : 1.7)) last = q[i].s; } }
  for (const d of N.decks) { let last = 0, s = 0; for (let i = 1; i < d.pts.length - 1; i++) { const [a, b, e] = [d.pts[i - 1], d.pts[i], d.pts[i + 1]]; s += Math.hypot(b[0] - a[0], b[1] - a[1]); if (s - last < 24 || b[3] < 3) continue; if (stand({ x: b[0], y: b[1], h: Math.atan2(e[1] - a[1], e[0] - a[0]) }, b[2], d, 1.6, 0, 1.1)) last = s; } }
  return out;
}
