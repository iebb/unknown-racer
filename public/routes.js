// Finds a way across the map for a road or a footpath: a coarse grid, a price for every cell, and a few places where the
// circuit may be crossed on a bridge. Plain geometry with exact arithmetic, so every browser lays the same roads.
import { Exact as Math, sq } from './exact.js';

/** `price(x, y)` is 0 where nothing may pass, otherwise the cost per metre. `links` are bridges: { a: [x, y], b: [x, y], cost }. */
export function router(box, cell, price, links = []) {
  const nx = Math.max(2, Math.floor((box.x1 - box.x0) / cell)), ny = Math.max(2, Math.floor((box.y1 - box.y0) / cell)), W = new Float64Array(nx * ny), X = i => box.x0 + (i + .5) * cell, Y = j => box.y0 + (j + .5) * cell;
  for (let j = 0, k = 0; j < ny; j++) for (let i = 0; i < nx; i++, k++) W[k] = price(X(i), Y(j));
  const at = (x, y) => Math.max(0, Math.min(ny - 1, Math.floor((y - box.y0) / cell))) * nx + Math.max(0, Math.min(nx - 1, Math.floor((x - box.x0) / cell)));
  /** The nearest open cell, looking outward from a point. */
  const open = (x, y, reach = 5) => { const k0 = at(x, y); if (W[k0]) return k0; const i0 = k0 % nx, j0 = Math.floor(k0 / nx); let best = -1, d = 1e18; for (let j = -reach; j <= reach; j++) for (let i = -reach; i <= reach; i++) { const a = i0 + i, b = j0 + j; if (a < 0 || b < 0 || a >= nx || b >= ny || !W[b * nx + a]) continue; const e = sq(X(a) - x) + sq(Y(b) - y); if (e < d) { d = e; best = b * nx + a; } } return best; };
  const hop = new Map(); links.forEach(l => { const a = open(...l.a, 1), b = open(...l.b, 1); if (a < 0 || b < 0 || a === b) return; for (const [p, q, way] of [[a, b, 1], [b, a, -1]]) { const o = { to: q, l, way }; hop.has(p) ? hop.get(p).push(o) : hop.set(p, [o]); } });
  const clear = (ax, ay, bx, by, cap) => { const d = Math.hypot(bx - ax, by - ay), m = Math.max(1, Math.ceil(d / (cell * .5))); for (let i = 0; i <= m; i++) { const w = W[at(ax + (bx - ax) * i / m, ay + (by - ay) * i / m)]; if (!w || w > cap) return false; } return true; };
  const N8 = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]];

  /** Cheapest way from any of the sources to any of the targets. Returns the smoothed line and the bridges it uses, or null. It gives up beyond the cost `most`. */
  function find(sources, targets, most = 1e18) {
    const D = new Float64Array(nx * ny).fill(1e18), from = new Int32Array(nx * ny).fill(-1), via = new Map(), seat = new Map(), goal = new Map(), heap = [];
    const push = (d, k) => { let i = heap.length; heap.push([d, k]); while (i) { const p = (i - 1) >> 1; if (heap[p][0] <= d) break; heap[i] = heap[p]; i = p; } heap[i] = [d, k]; };
    const pop = () => { const top = heap[0], last = heap.pop(); if (heap.length) { let i = 0; for (;;) { let c = 2 * i + 1; if (c >= heap.length) break; if (c + 1 < heap.length && heap[c + 1][0] < heap[c][0]) c++; if (heap[c][0] >= last[0]) break; heap[i] = heap[c]; i = c; } heap[i] = last; } return top; };
    for (const p of sources) { const k = open(p[0], p[1], 2); if (k >= 0 && !seat.has(k)) { seat.set(k, p); D[k] = 0; push(0, k); } } for (const p of targets) { const k = open(p[0], p[1]); if (k >= 0 && !goal.has(k)) goal.set(k, p); } if (!goal.size) return null;
    let end = -1; while (heap.length) { const [d, k] = pop(); if (d > most) break; if (d > D[k]) continue; if (goal.has(k)) { end = k; break; } const i = k % nx, j = Math.floor(k / nx);
      for (const [a, b] of N8) { const u = i + a, v = j + b; if (u < 0 || v < 0 || u >= nx || v >= ny) continue; const q = v * nx + u; if (!W[q] || (a && b && (!W[j * nx + u] || !W[v * nx + i]))) continue; const e = d + (W[k] + W[q]) / 2 * cell * (a && b ? Math.SQRT2 : 1); if (e < D[q] - 1e-9) { D[q] = e; from[q] = k; via.delete(q); push(e, q); } }
      for (const h of hop.get(k) || []) { const e = d + h.l.cost; if (e < D[h.to] - 1e-9) { D[h.to] = e; from[h.to] = k; via.set(h.to, h); push(e, h.to); } } }
    if (end < 0) return null; const cells = []; for (let k = end; k >= 0; k = from[k]) cells.push(k); cells.reverse();
    // pull the string tight between bridges, then round off the corners
    const legs = [[]], used = []; cells.forEach((k, i) => { const h = i && via.get(k); if (h) { const [a, b] = h.way > 0 ? [h.l.a, h.l.b] : [h.l.b, h.l.a]; legs.at(-1).push(a); used.push({ l: h.l, way: h.way }); legs.push([b]); } legs.at(-1).push([X(k % nx), Y(Math.floor(k / nx)), W[k]]); });
    legs[0][0] = seat.get(cells[0]); legs.at(-1)[legs.at(-1).length - 1] = goal.get(end); if (legs.length === 1 && legs[0].length === 1) legs[0] = [seat.get(cells[0]), goal.get(end)];
    const out = legs.map(leg => { const keep = [leg[0]]; let i = 0; while (i < leg.length - 1) { let j = Math.min(leg.length - 1, i + 40); while (j > i + 1) { let cap = 0; for (let k = i; k <= j; k++) cap = Math.max(cap, leg[k][2] || 0); if (clear(leg[i][0], leg[i][1], leg[j][0], leg[j][1], cap + 1e-6)) break; j--; } keep.push(leg[j]); i = j; }
      return spring(keep.map(p => [p[0], p[1]]), cell * 1.6, (x, y) => W[at(x, y)] > 0); });
    return { legs: out, used, cost: D[end] };
  }
  /** Raise or lower the price near a line, so later routes share it or keep off it. */
  const reprice = (x, y, f) => { const k = at(x, y); if (W[k]) W[k] *= f; }, block = (x, y) => { W[at(x, y)] = 0; };
  /** What it costs to get from every cell to the nearest target, bridges included; 1e18 where there is no way.
   *  A target may ask a `fee`; `rise(x0, y0, x1, y1, d)` prices a climb (always the same function, its answers are kept). */
  let climb = null; const N16 = [...N8, [2, 1], [2, -1], [-2, 1], [-2, -1], [1, 2], [1, -2], [-1, 2], [-1, -2]], span = N16.map(([a, b]) => Math.hypot(a, b) * cell);
  function field(targets, rise) {
    if (rise && !climb) { climb = new Float32Array(nx * ny * 16); for (let j = 0, k = 0; j < ny; j++) for (let i = 0; i < nx; i++, k++) if (W[k]) for (let t = 0; t < 16; t++) { const u = i + N16[t][0], v = j + N16[t][1]; if (u >= 0 && v >= 0 && u < nx && v < ny && W[v * nx + u]) climb[k * 16 + t] = rise(X(i), Y(j), X(u), Y(v), span[t]); } }
    const D = new Float64Array(nx * ny).fill(1e18), hk = [], hd = [];
    const push = (d, k) => { let i = hk.length; hk.push(k); hd.push(d); while (i) { const p = (i - 1) >> 1; if (hd[p] <= d) break; hd[i] = hd[p]; hk[i] = hk[p]; i = p; } hd[i] = d; hk[i] = k; };
    for (const p of targets) { const k = open(p.x, p.y, 2), d = p.fee || 0; if (k >= 0 && d < D[k]) { D[k] = d; push(d, k); } }
    while (hk.length) {
      const d = hd[0], k = hk[0], ld = hd.pop(), lk = hk.pop(), m = hk.length; if (m) { let i = 0; for (;;) { let s = 2 * i + 1; if (s >= m) break; if (s + 1 < m && hd[s + 1] < hd[s]) s++; if (hd[s] >= ld) break; hd[i] = hd[s]; hk[i] = hk[s]; i = s; } hd[i] = ld; hk[i] = lk; } if (d > D[k]) continue;
      const i = k % nx, j = Math.floor(k / nx); for (let t = 0; t < (climb ? 16 : 8); t++) { const a = N16[t][0], b = N16[t][1], u = i + a, v = j + b; if (u < 0 || v < 0 || u >= nx || v >= ny) continue; const q = v * nx + u; if (!W[q]) continue; if (t > 7) { const g = a / 2, h = b / 2; if (!W[(j + Math.floor(h)) * nx + i + Math.floor(g)] || !W[(j + Math.ceil(h)) * nx + i + Math.ceil(g)]) continue; } else if (t > 3 && (!W[j * nx + u] || !W[v * nx + i])) continue; const e = d + (W[k] + W[q]) / 2 * span[t] + (climb ? climb[k * 16 + t] : 0); if (e < D[q] - 1e-9) { D[q] = e; push(e, q); } }
      const hs = hop.get(k); if (hs) for (const h of hs) { const e = d + h.l.cost; if (e < D[h.to] - 1e-9) { D[h.to] = e; push(e, h.to); } }
    }
    return (x, y) => { const i = Math.floor((x - box.x0) / cell), j = Math.floor((y - box.y0) / cell); let m = 1e18; for (let b = Math.max(0, j - 1); b <= Math.min(ny - 1, j + 1); b++) for (let a = Math.max(0, i - 1); a <= Math.min(nx - 1, i + 1); a++) m = Math.min(m, D[b * nx + a] + (a === i && b === j ? 0 : cell)); return m; };
  }
  return { find, field, reprice, block, open: (x, y) => W[at(x, y)] > 0, price: (x, y) => W[at(x, y)], nx, ny };
}
const toll = k => 1 + sq(k * 21) * .45, TURNS = [0, 1 / 48, -1 / 48, 1 / 21, -1 / 21, 1 / 13, -1 / 13].map(k => ({ k, toll: toll(k), way: [2, 6, 10].map(m => [Math.cos(k * m), Math.sin(k * m)]) }));       // how the wheel may be held, and the direction of three short pieces driven like that
/** Drives across the map the way a car would, with a steering wheel: from one of the `from` poses { x, y, h } to one of the `goals`
 *  { x, y, h (heading on arrival, give or take `play`), fee }, in easy curves, and never tighter than about 13 m. `R` is a router, whose cost field shows the way.
 *  `free(x, y, near, h)` says whether a road may lie there; near is 1 close to the start, 2 close to the goal, h its direction. `rise(x0, y0, x1, y1, d)` prices a climb.
 *  With `grade` { at(x, y), S, deep } the road keeps a height of its own: it follows the ground no steeper than S, and pays for
 *  every metre it has to dig or fill, up to `deep`. Poses, goals and links (za, zb) may then carry a z, and points come back with one.
 *  Between two heights that are `firm` (bridge ends always are) the road is long enough for the climb, less the first `flat` metres. `fits(x, y, z)` may refuse a height.
 *  `links` are bridges { a, b, ha, hb, cost }: entered at a heading ha and left at b heading hb, or the other way round.
 *  `most` is how many steps it may try, `fuel` { left } what several searches share.
 *  Returns { from, goal, cost, parts: [{ pts } or { link, way }] } or null. */
export function steer(R, { from, goals, links = [], free, rise, grade, limit = 1e9, fuel = { left: 0 }, most = 9000, lead = 14 }) {
  const D = R.field(goals, rise), S = 60, near = new Map(), put = (x, y, o) => { const k = Math.floor(x / S) * 65536 + Math.floor(y / S), l = near.get(k); l ? l.push(o) : near.set(k, [o]); };
  goals.forEach(g => put(g.x, g.y, { g, x: g.x, y: g.y, h: g.h, play: g.play, z: g.z, firm: g.firm, fee: g.fee || 0 })); for (const l of links) if (l.cost < 1e8) { put(...l.a, { l, way: 1, x: l.a[0], y: l.a[1], h: l.ha, z: l.za, firm: true, fee: l.cost }); put(...l.b, { l, way: -1, x: l.b[0], y: l.b[1], h: l.hb + Math.PI, z: l.zb, firm: true, fee: l.cost }); }
  const hs = [], hf = [], push = (s, f) => { let i = hs.length; hs.push(s); hf.push(f); while (i) { const p = (i - 1) >> 1; if (hf[p] <= f) break; hf[i] = hf[p]; hs[i] = hs[p]; i = p; } hf[i] = f; hs[i] = s; };
  const pop = () => { const s = hs[0], lf = hf.pop(), ls = hs.pop(), m = hs.length; if (m) { let i = 0; for (;;) { let c = 2 * i + 1; if (c >= m) break; if (c + 1 < m && hf[c + 1] < hf[c]) c++; if (hf[c] >= lf) break; hf[i] = hf[c]; hs[i] = hs[c]; i = c; } hf[i] = lf; hs[i] = ls; } return s; };
  const crowd = new Map(), spot = (x, y) => Math.floor(x / 36) * 65536 + Math.floor(y / 36), seen = new Set(), key = (x, y, h) => (Math.floor(x / 7) * 65536 + Math.floor(y / 7)) * 24 + ((Math.round(h / (Math.PI / 12)) % 24) + 24) % 24;
  const Z = grade ? (x, y, z, d) => { const g = grade.at(x, y); return z === undefined ? g : Math.max(z - grade.S * d, Math.min(z + grade.S * d, g)); } : () => 0, dig = (x, y, z) => { if (!grade) return 0; const e = Math.max(0, Math.abs(z - grade.raw(x, y)) - 2); return e > grade.deep + 6 ? 1e6 : e > grade.deep ? 40 : e * e * 9 / sq(grade.deep); };
  const guide = (x, y) => { const d = D(x, y); return d > 1e17 ? 1e18 : d * 2; }, price = (x, y) => R.price(x, y) || 3;
  for (const f of from) { const x = f.x + Math.cos(f.h) * lead, y = f.y + Math.sin(f.h) * lead, g = guide(x, y); if (g > 1e17 || !free(x, y, 1, f.h)) continue; const z0 = f.z ?? (grade ? grade.at(f.x, f.y) : 0), z = Z(x, y, z0, lead); push({ x, y, z, h: f.h, k: 0, g: lead, run: lead, base: f.firm ? z0 : undefined, flat: f.flat || 0, pts: [[f.x, f.y, z0], [x, y, z]], src: f, up: null }, lead + g); }
  /** One easy curve from a pose to a pose, or null where it would be too tight or lies in the way of something. */
  const curve = (s, t) => {
    const d = Math.hypot(t.x - s.x, t.y - s.y); if (d < 9 || d > 74) return null; const ux = (t.x - s.x) / d, uy = (t.y - s.y) / d, off = Math.atan2(uy * Math.cos(t.h) - ux * Math.sin(t.h), ux * Math.cos(t.h) + uy * Math.sin(t.h)), play = t.play || 0, th = t.h + Math.max(-play, Math.min(play, off)), cs = Math.cos(s.h), ss = Math.sin(s.h), ct = Math.cos(th), st = Math.sin(th); if (cs * ux + ss * uy < -.1 || ct * ux + st * uy < -.1) return null;
    const m = Math.max(3, Math.ceil(d / 5)), T = d * (1.15 - .15 * (cs * ct + ss * st)), pts = []; let ph = s.h, px = s.x, py = s.y, len = 0, c = 0; for (let i = 1; i <= m; i++) { const u = i / m, a = u * u * (3 - 2 * u), b = u * (1 - u) * (1 - u), e = -u * u * (1 - u), x = s.x + (t.x - s.x) * a + T * (cs * b + ct * e), y = s.y + (t.y - s.y) * a + T * (ss * b + st * e), l = Math.hypot(x - px, y - py), h = Math.atan2(y - py, x - px), dh = Math.abs(Math.atan2(Math.sin(h - ph), Math.cos(h - ph))); if (dh > (l * (i === 1 ? .5 : 1)) / 14 + .02) return null; if (!free(x, y, Math.hypot(x - t.x, y - t.y) < 19 ? 2 : s.run + len < 32 ? 1 : 0, h)) return null; c += l * price(x, y) * toll(dh / l) + (rise ? rise(px, py, x, y, l) : 0); len += l; pts.push([x, y, 0]); px = x; py = y; ph = h; }
    const end = Math.abs(Math.atan2(Math.sin(th - ph), Math.cos(th - ph))); if (end > .4) return null; const z1 = t.z ?? Z(t.x, t.y, s.z, len), over = grade ? Math.abs(z1 - s.z) - grade.S * len : 0; if (over > grade?.slack || (grade && t.firm && s.base !== undefined && Math.abs(z1 - s.base) > grade.S * 1.1 * (s.run + len - s.flat))) return null; pts.forEach((p, i) => { const u = (i + 1) / m; p[2] = s.z + (z1 - s.z) * u * u * (3 - 2 * u); c += len / m * dig(p[0], p[1], p[2]) * .5; }); if (grade?.fits && pts.some(p => !grade.fits(p[0], p[1], p[2]))) return null; return { pts, z: z1, c: c + Math.max(0, over) * 45, len }; };
  /** Whether the way so far comes back to itself, or passes under the bridge it has just left. */
  const looped = (x, y, s, back = 0) => { let skip = 0; for (let o = s; o; o = o.up, back++) {
    if (o.link) { skip = 0; if (back > 1) for (const p of o.link.rough || []) if (sq(p[0] - x) + sq(p[1] - y) < 170) return true; } if (skip > 0) { skip--; continue; } if (back < 4 || o.x === undefined) continue; const d = sq(o.x - x) + sq(o.y - y); if (d < 170) return true; if (d > 2500) skip = Math.floor(Math.sqrt(d) / 12.5) - 2; } return false; };       // a step is 12 m long, so the next few cannot be here either
  let done = null; const cap = Math.max(most * .15, Math.min(most, fuel.left * .16)); for (let n = 0; hs.length && n < cap; n++) { fuel.left--; fuel.used = (fuel.used || 0) + 1;
    const s = pop(); if (s.goal) { done = s; break; } const k0 = key(s.x, s.y, s.h); if (seen.has(k0)) { n--; fuel.left++; fuel.used--; continue; } seen.add(k0); if (looped(s.x, s.y, s)) continue; { const q = spot(s.x, s.y); crowd.set(q, (crowd.get(q) || 0) + 1); }        // where it keeps failing it looks elsewhere
    if (s.g > limit) return null;
    if (s.run >= lead) for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) for (const o of near.get((Math.floor(s.x / S) + i) * 65536 + Math.floor(s.y / S) + j) || []) {
      const c = curve(s, o); if (!c || c.pts.some((p, k) => k % 2 && looped(p[0], p[1], s, Math.floor(k * 5 / 12)))) continue; const g = s.g + c.c + o.fee, pts = c.pts; if (o.g) push({ goal: o.g, g, pts, up: s, src: s.src }, g); else { const [x, y] = o.way > 0 ? o.l.b : o.l.a, h = o.way > 0 ? o.l.hb : o.l.ha + Math.PI, e = guide(x, y); if (e < 1e17) push({ x, y, z: (o.way > 0 ? o.l.zb : o.l.za) ?? c.z, h, k: 0, g, run: 0, base: (o.way > 0 ? o.l.zb : o.l.za) ?? c.z, flat: 0, pts: null, link: o.l, way: o.way, up: { pts, up: s }, src: s.src }, g + e); } }
    const n7 = s.run < lead ? 1 : 7, ch = Math.cos(s.h), sh = Math.sin(s.h); for (let t = 0; t < n7; t++) { const { k, toll: dear, way } = TURNS[t], h = s.h + k * 12; let x = s.x, y = s.y, z = s.z, c = 0, ok = true; for (let i = 0; i < 3; i++) { const [a, b] = way[i], x1 = x + (ch * a - sh * b) * 4, y1 = y + (sh * a + ch * b) * 4; if (!free(x1, y1, s.run + i * 4 < 32 ? 1 : 0, s.h + k * 4 * (i + 1))) { ok = false; break; } c += 4 * price(x1, y1) * dear + (rise ? rise(x, y, x1, y1, 4) : 0); x = x1; y = y1; } if (!ok || seen.has(key(x, y, h))) continue; z = Z(x, y, z, 12); if (grade?.fits && !grade.fits(x, y, z)) continue; if (grade) c += 12 * (dig(x, y, z) + Math.abs(z - s.z) / 12 * 5); const e = guide(x, y); if (e > 1e17) continue; const g = s.g + c + Math.abs(k - s.k) * 60; if (g < 1e6) push({ x, y, z, h, k, g, run: s.run + 12, base: s.base, flat: s.flat, step: true, pts: null, up: s, src: s.src }, g + e + (crowd.get(spot(x, y)) || 0) * 5); }
  }
  if (!done) return null; const parts = [], chain = []; for (let s = done; s; s = s.up) chain.push(s); chain.reverse(); let line = null; for (const s of chain) { if (s.link) { parts.push({ link: s.link, way: s.way }); line = { pts: [[...(s.way > 0 ? s.link.b : s.link.a).slice(0, 2), s.z]] }; parts.push(line); } if (s.step) s.pts = [[s.x, s.y, s.z]]; if (s.pts) { if (!line) { line = { pts: [] }; parts.push(line); } line.pts.push(...s.pts); } }
  return { from: done.src, goal: done.goal, cost: done.g, parts };
}
/** The same line with a point every `step` metres. */
export function even(pts, step) { if (pts.length < 2) return pts.map(p => [p[0], p[1]]); const cum = [0]; for (let i = 1; i < pts.length; i++) cum.push(cum[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1])); const L = cum.at(-1), m = Math.max(1, Math.round(L / step)), out = []; let i = 1; for (let k = 0; k <= m; k++) { const s = L * k / m; while (i < pts.length - 1 && cum[i] < s) i++; const a = pts[i - 1], b = pts[i], f = (s - cum[i - 1]) / (cum[i] - cum[i - 1] || 1); out.push([a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f]); } return out; }
/** Bends a line with corners into one long easy curve, the way a strip of steel would lie: every point slides to where the bend
 *  is shared with its neighbours, but never onto ground that `ok(x, y)` refuses. Ends stay put, and so does whatever `hold(x, y)` names. */
export function spring(pts, step, ok = () => true, hold = () => false, turns = 70) {
  const q = even(pts, step), n = q.length; if (n < 4) return q; const fixed = q.map((p, i) => !i || i === n - 1 || hold(p[0], p[1]));
  const at = i => (i < 0 ? [2 * q[0][0] - q[1][0], 2 * q[0][1] - q[1][1]] : i >= n ? [2 * q[n - 1][0] - q[n - 2][0], 2 * q[n - 1][1] - q[n - 2][1]] : q[i]);
  for (let t = 0; t < turns; t++) for (let j = 1; j < n - 1; j++) {
    const i = t % 2 ? n - 1 - j : j; if (fixed[i]) continue; const a = at(i - 2), b = q[i - 1], c = q[i + 1], d = at(i + 2), x = q[i][0] + .8 * ((4 * (b[0] + c[0]) - a[0] - d[0]) / 6 - q[i][0]), y = q[i][1] + .8 * ((4 * (b[1] + c[1]) - a[1] - d[1]) / 6 - q[i][1]);
    if (ok(x, y) && ok((x + b[0]) / 2, (y + b[1]) / 2) && ok((x + c[0]) / 2, (y + c[1]) / 2)) { q[i][0] = x; q[i][1] = y; }
  }
  return q;
}
