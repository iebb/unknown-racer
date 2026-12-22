// An alternate route: some corners of a lap stand somewhere else, and the road between them follows.
//
// A move names a corner and how far its middle goes from where the generator put it, so the order in which somebody dragged them does
// not matter. Only the straights on both sides of a moved corner swing round. The corners at their far ends turn by a little more or
// less to meet them, but hold on to the road beyond, so the rest of the lap does not move at all.
// Part of the generator: a link with moves in it has to give the same lap for ever. See VERSION in generator.js.
import { Exact as Math } from './exact.js';

export const SHORT = 20, GRID = 420, REACH = 2500;        // shortest link between two corners, shortest straight for the grid and the pits, furthest a corner may go: metres
const SHARP = 1 / 8, ROUND = 3.55;                        // tightest curve and longest turn that can be driven

/** A corner that can turn by any angle. It keeps its rhythm; what it has to turn more goes where it turns already, and it grows longer rather than tighter. */
function supple(b, step) {
  const v = b.dk, n0 = v.length, V = new Float64Array(n0 + 1), W = new Float64Array(n0 + 1); let peak = 0; for (let i = 0; i < n0; i++) { V[i + 1] = V[i] + v[i]; W[i + 1] = W[i] + Math.abs(v[i]); peak = Math.max(peak, Math.abs(v[i])); }
  const sum = V[n0], work = W[n0], at = (A, t) => { const i = Math.min(n0 - 1, Math.floor(t)); return A[i] + (A[i + 1] - A[i]) * (t - i); };
  /** How many samples suit this angle. */
  const count = ang => { const d = (ang - sum) / work; let q = 0; for (let i = 0; i < n0; i++) q += Math.abs(v[i] + d * Math.abs(v[i])); q /= work; return Math.max(4, Math.round(n0 * (q > 1 || b.src.plain ? q : .35 + .65 * q))); };
  /** The corner with n samples and this angle: its curve, its end and its middle, seen from where it starts. */
  const turn = (ang, n) => { const d = (ang - sum) / work, dk = new Float64Array(n); let x = 0, y = 0, h = 0, a = at(V, 0), w = at(W, 0), mx = 0, my = 0;
    for (let i = 0; i < n; i++) { if (i === n >> 1) { mx += x; my += y; } if (i === (n + 1) >> 1) { mx += x; my += y; } const t = (i + 1) * n0 / n, a2 = i === n - 1 ? sum : at(V, t), w2 = i === n - 1 ? work : at(W, t), k = a2 - a + d * (w2 - w); a = a2; w = w2; dk[i] = k; x += Math.cos(h + k / 2) * step; y += Math.sin(h + k / 2) * step; h += k; }
    return { dk, dx: x, dy: y, mx: mx / 2, my: my / 2 }; };
  return { sum, n0, peak: peak / step, count, turn };
}
/** Solves a small set of linear equations in place. False when there is no single answer. */
function gauss(A, b) {
  const n = b.length; for (let i = 0; i < n; i++) { let p = i; for (let j = i + 1; j < n; j++) if (Math.abs(A[j][i]) > Math.abs(A[p][i])) p = j; if (Math.abs(A[p][i]) < 1e-9) return false; [A[i], A[p]] = [A[p], A[i]]; [b[i], b[p]] = [b[p], b[i]];
    for (let j = i + 1; j < n; j++) { const f = A[j][i] / A[i][i]; if (!f) continue; for (let k = i; k < n; k++) A[j][k] -= f * A[i][k]; b[j] -= f * b[i]; } }
  for (let i = n - 1; i >= 0; i--) { for (let k = i + 1; k < n; k++) b[i] -= A[i][k] * b[k]; b[i] /= A[i][i]; } return true;
}

/** Where the corners of a solved layout stand: start, heading there, end and middle of each, in the frame of lay(). */
export function corners(sol) {
  let x = 0, y = 0, h = 0; return sol.order.map((id, g) => { const e = supple(sol.bends[id], sol.step), t = e.turn(e.sum, e.n0), c = Math.cos(h), s = Math.sin(h), a = [x + c * sol.L[g], y + s * sol.L[g]], q = { e, h, ang: e.sum, a, m: [a[0] + c * t.mx - s * t.my, a[1] + s * t.mx + c * t.my], b: [a[0] + c * t.dx - s * t.dy, a[1] + s * t.dx + c * t.dy] }; [x, y] = q.b; h += e.sum; return q; });
}

/**
 * The layout with corners moved. moves: [[corner, dx, dy], ...], corners counted from 1 in lap order, metres on the map.
 * Returns { sol } for lay(), or { error, at }: what is wrong ('tight', 'short', 'grid' or 'far') and at which corner.
 */
export function reroute(sol, moves) {
  const K = corners(sol), n = K.length, to = new Map(moves.filter(([i, x, y]) => i >= 1 && i <= n && (x || y)).map(([i, x, y]) => [i - 1, [x, y]])); if (!to.size) return { sol };
  let most = 0; for (const [i, [x, y]] of to) { const d = Math.hypot(x, y); if (d > REACH) return { error: 'far', at: i + 1 }; most = Math.max(most, d); }
  const total = K.reduce((a, q) => a + q.ang, 0), free = [...K.keys()].filter(g => to.has(g) || to.has((g + n - 1) % n)), loose = new Set(free), H = K.map(q => q.h), size = K.map(q => q.e.n0);
  const into = g => H[g], out = g => (g === n - 1 ? H[0] + total : H[g + 1]), first = free[0], touched = [...new Set(free.flatMap(g => [g, (g + n - 1) % n]))]; let t = 0;
  /** Corner g as it stands now: where it begins and where it ends. */
  const stand = g => {
    const q = K[g], a = loose.has(g), b = loose.has((g + 1) % n); if (!a && !b) return { a: q.a, b: q.b, s: null }; const h = into(g), s = q.e.turn(out(g) - h, size[g]), c = Math.cos(h), z = Math.sin(h); let x, y;
    if (!a) [x, y] = q.a; else if (!b) { x = q.b[0] - c * s.dx + z * s.dy; y = q.b[1] - z * s.dx - c * s.dy; } else { const d = to.get(g) || [0, 0]; x = q.m[0] + d[0] * t - c * s.mx + z * s.my; y = q.m[1] + d[1] * t - z * s.mx - c * s.my; }
    return { a: [x, y], b: [x + c * s.dx - z * s.dy, y + z * s.dx + c * s.dy], s };
  };
  // Every straight has to point from the end of one corner to the start of the next: Newton's method on how far it misses sideways.
  const miss = (g, from, till) => -(till.a[0] - from.b[0]) * Math.sin(H[g]) + (till.a[1] - from.b[1]) * Math.cos(H[g]), long = (g, from, till) => (till.a[0] - from.b[0]) * Math.cos(H[g]) + (till.a[1] - from.b[1]) * Math.sin(H[g]);
  const solve = () => {
    for (let it = 0; it < 24; it++) {
      const now = new Map(touched.map(g => [g, stand(g)])), get = g => now.get(g) || stand(g), r = free.map(g => miss(g, get((g + n - 1) % n), get(g))); if (r.every(v => Math.abs(v) < 1e-9)) return true; if (r.some(v => !(Math.abs(v) < 1e5))) return false;
      const A = free.map(() => new Float64Array(free.length)), E = 1e-6; free.forEach((g, j) => { const p = (g + n - 1) % n, keep = H[g]; H[g] = keep + E; const P = stand(p), Q = stand(g), near = k => (k === p ? P : k === g ? Q : get(k)); free.forEach((f, i) => { const u = (f + n - 1) % n; if (f === g || f === p || u === g || u === p) A[i][j] = (miss(f, near(u), near(f)) - r[i]) / E; }); H[g] = keep; });
      const d = r.map(v => -v); if (!gauss(A, d)) return false; const top = Math.max(...d.map(Math.abs)), f = top > .35 ? .35 / top : 1; free.forEach((g, i) => { H[g] += d[i] * f; });
    } return false;
  };
  const fit = () => { let same = true; for (const g of touched) { const k = K[g].e.count(out(g) - into(g)); if (k !== size[g]) { size[g] = k; same = false; } } return same; };
  const steps = Math.min(30, Math.max(1, Math.ceil(most / 30))); for (let k = 1; k <= steps; k++) { t = k / steps; if (!solve()) return { error: 'tight', at: free.find(g => to.has(g)) + 1 }; if (k < steps) fit(); }
  for (let k = 0; k < 4 && !fit(); k++) if (!solve()) return { error: 'tight', at: free.find(g => to.has(g)) + 1 };
  if (!solve()) return { error: 'tight', at: first + 1 };

  const bends = [...sol.bends], L = [...sol.L], end = new Map(touched.map(g => [g, stand(g)])), get = g => end.get(g) || stand(g);
  for (const g of touched) { const q = K[g], { s } = get(g), ang = out(g) - into(g); if (!s) continue; let peak = 0; for (const v of s.dk) peak = Math.max(peak, Math.abs(v) / sol.step); if (Math.abs(ang) > Math.max(ROUND, Math.abs(q.ang) + .1) || peak > Math.max(SHARP, q.e.peak * 1.05)) return { error: 'tight', at: g + 1 }; bends[sol.order[g]] = { src: sol.bends[sol.order[g]].src, dk: s.dk, ang, dx: s.dx, dy: s.dy }; }
  for (const g of free) { const d = long(g, get((g + n - 1) % n), get(g)); if (d < Math.min(SHORT, sol.L[g] - .01)) return { error: 'short', at: g + 1 }; if (g === 0 && d < Math.min(GRID, sol.L[0] - .01)) return { error: 'grid', at: to.has(0) ? 1 : n }; L[g] = d; }
  const o = get(n - 1).b; return { sol: { ...sol, bends, L, from: { x: o[0], y: o[1], h: H[0] } } };
}
