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
      // round every corner as far as the open ground allows: a wide sweep across a field, a tight turn beside an obstacle
      const line = [[keep[0][0], keep[0][1]]]; for (let k = 1; k < keep.length - 1; k++) { const a = keep[k - 1], b = keep[k], d = keep[k + 1], la = Math.hypot(a[0] - b[0], a[1] - b[1]) || 1, lb = Math.hypot(d[0] - b[0], d[1] - b[1]) || 1; let cut = Math.min(la, lb) * .5, arc = null;
        for (; cut > cell * .3; cut *= .7) { const A = [b[0] + (a[0] - b[0]) / la * cut, b[1] + (a[1] - b[1]) / la * cut], C = [b[0] + (d[0] - b[0]) / lb * cut, b[1] + (d[1] - b[1]) / lb * cut]; arc = [0, .2, .4, .6, .8, 1].map(t => [A[0] * sq(1 - t) + 2 * b[0] * t * (1 - t) + C[0] * sq(t), A[1] * sq(1 - t) + 2 * b[1] * t * (1 - t) + C[1] * sq(t)]); if (arc.every((p, i) => !i || clear(arc[i - 1][0], arc[i - 1][1], p[0], p[1], 1e18))) break; arc = null; }
        line.push(...(arc || [[b[0], b[1]]])); }
      if (keep.length > 1) line.push([keep.at(-1)[0], keep.at(-1)[1]]); return line; });
    return { legs: out, used, cost: D[end] };
  }
  /** Raise or lower the price near a line, so later routes share it or keep off it. */
  const reprice = (x, y, f) => { const k = at(x, y); if (W[k]) W[k] *= f; }, block = (x, y) => { W[at(x, y)] = 0; };
  return { find, reprice, block, open: (x, y) => W[at(x, y)] > 0, nx, ny };
}
/** The same line with a point every `step` metres. */
export function even(pts, step) { const cum = [0]; for (let i = 1; i < pts.length; i++) cum.push(cum[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1])); const L = cum.at(-1), m = Math.max(1, Math.round(L / step)), out = []; let i = 1; for (let k = 0; k <= m; k++) { const s = L * k / m; while (i < pts.length - 1 && cum[i] < s) i++; const a = pts[i - 1], b = pts[i], f = (s - cum[i - 1]) / (cum[i] - cum[i - 1] || 1); out.push([a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f]); } return out; }
