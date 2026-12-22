// An alternate route: some corners of a lap stand somewhere else, are wider or tighter, or are new, and the road between them follows.
//
// A move names a corner, how far its middle goes from where the generator put it and, where that has changed, the size of its curve in
// percent; so the order in which somebody did all this does not matter. A corner that was added has the number of the one before it and a
// letter, 5a, and stands so far from the middle of the straight it was added to. Only the straights on both sides of a changed corner swing
// round. The corners at their far ends turn by a little more or less to meet them, but hold on to the road beyond, so the rest of the lap
// does not move at all.
// Part of the generator: a link with moves in it has to give the same lap for ever. See VERSION in generator.js.
import { Exact as Math } from './exact.js';

export const SHORT = 20, GRID = 420, REACH = 2500;        // shortest link between two corners, shortest straight for the grid and the pits, furthest a corner may go: metres
export const SIZES = [25, 400];                           // how far a curve can be pulled tighter or wider, percent of the radius it has by itself
const SHARP = 1 / 8, ROUND = 3.55;                        // tightest curve and longest turn that can be driven

/** A corner that can turn by any angle. It keeps its rhythm; what it has to turn more goes where it turns already, and it grows longer rather than tighter. */
function supple(b, step) {
  const v = b.dk, n0 = v.length, V = new Float64Array(n0 + 1), W = new Float64Array(n0 + 1); let peak = 0; for (let i = 0; i < n0; i++) { V[i + 1] = V[i] + v[i]; W[i + 1] = W[i] + Math.abs(v[i]); peak = Math.max(peak, Math.abs(v[i])); }
  const sum = V[n0], work = W[n0], at = (A, t) => { const i = Math.min(n0 - 1, Math.floor(t)); return A[i] + (A[i + 1] - A[i]) * (t - i); };
  /** How many samples suit this angle. An added corner is wide where it hardly turns and tight where it turns back. */
  const count = b.wide ? ang => { const a = Math.abs(ang); return Math.max(4, Math.round(b.wide * a / (a + .45) / step)); } : ang => { const d = (ang - sum) / work; let q = 0; for (let i = 0; i < n0; i++) q += Math.abs(v[i] + d * Math.abs(v[i])); q /= work; return Math.max(4, Math.round(n0 * (q > 1 || b.src.plain ? q : .35 + .65 * q))); };
  /** The corner with n samples and this angle: its curve, its end and its middle, seen from where it starts. */
  const turn = (ang, n) => { const d = (ang - sum) / work, dk = new Float64Array(n); let x = 0, y = 0, h = 0, a = at(V, 0), w = at(W, 0), mx = 0, my = 0;
    for (let i = 0; i < n; i++) { if (i === n >> 1) { mx += x; my += y; } if (i === (n + 1) >> 1) { mx += x; my += y; } const t = (i + 1) * n0 / n, a2 = i === n - 1 ? sum : at(V, t), w2 = i === n - 1 ? work : at(W, t), k = a2 - a + d * (w2 - w); a = a2; w = w2; dk[i] = k; x += Math.cos(h + k / 2) * step; y += Math.sin(h + k / 2) * step; h += k; }
    return { dk, dx: x, dy: y, mx: mx / 2, my: my / 2 }; };
  return { sum, n0, peak: peak / step, count, turn };
}
/** A corner somebody added to the road: no history, one even bend. In town it takes as little room as the other street corners. */
function added(town) {
  const w = Array.from({ length: 24 }, (_, i) => Math.min(1, (i + .5) / 6, (23.5 - i) / 6)), t = w.reduce((a, b) => a + b, 0);
  return { wide: town ? 50 : 130, ang: 0, dk: Float64Array.from(w, v => v / t), src: { kind: 'corner', name: town ? 'Street corner' : 'Added corner', named: 0, plain: town, own: true, cat: 'street', track: 'own', origin: { name: town ? 'City streets' : 'Added by hand', country: '' }, place: town ? 'city' : 'country' } };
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

/** The middle of every straight as the generator laid it, the one after corner 1 first: added corners are measured from there. */
export function middles(sol) { const K = corners(sol); return K.map((q, i) => { const o = K[(i + 1) % K.length].a; return [(q.b[0] + o[0]) / 2, (q.b[1] + o[1]) / 2]; }); }

/**
 * The layout with corners changed. moves: [[corner, dx, dy, size], ...], corners counted from 1 in lap order or '5a' for the first one added
 * after corner 5, metres on the map, size in percent (100 if left out). town(i): whether straight i runs between houses.
 * Returns { sol } for lay(), or { error, at }: what is wrong ('tight', 'short', 'grid' or 'far') and at which corner. A layout with added
 * corners also has keys, the name of each corner in lap order, and was, the straight of the first layout each straight is a part of.
 */
export function reroute(sol, moves, town = () => false) {
  const first0 = corners(sol), N = first0.length, turns = first0.reduce((a, q) => a + q.ang, 0), extra = moves.filter(([i]) => typeof i === 'string' && parseInt(i, 10) >= 1 && parseInt(i, 10) <= N).sort((a, b) => (a[0] < b[0] ? -1 : 1)), K = [], to = new Map(), fresh = [];
  first0.forEach((q, i) => {
    const m = moves.findLast(m => m[0] === i + 1); if (m && (m[1] || m[2] || (m[3] ?? 100) !== 100)) to.set(K.length, { d: [m[1], m[2]], s: (m[3] ?? 100) / 100 }); K.push({ ...q, key: i + 1, was: i, on: i });
    const own = extra.filter(m => parseInt(m[0], 10) === i + 1), j = (i + 1) % N, o = first0[j], h = j ? o.h : o.h + turns, c = Math.cos(h), z = Math.sin(h), long = sol.L[j]; own.forEach((m, k) => {      // it starts out on the straight, so that nothing turns yet, and goes to its place from there
      const x = (q.b[0] + o.a[0]) / 2 + m[1], y = (q.b[1] + o.a[1]) / 2 + m[2], u = own.length > 1 ? long * (k + 1) / (own.length + 1) : Math.max(long * .1, Math.min(long * .9, (x - q.b[0]) * c + (y - q.b[1]) * z)), at = [q.b[0] + c * u, q.b[1] + z * u], b = added(town(j)); to.set(K.length, { d: [x - at[0], y - at[1]], s: (m[3] ?? 100) / 100 }); K.push({ e: supple(b, sol.step), h, ang: 0, a: at, m: at, b: at, key: m[0], was: -1, on: j }); fresh.push(b); }); });
  if (!to.size) return { sol }; const n = K.length, steady = (q, k) => Math.max(4, Math.round(k * (1 + ((to.get(q)?.s ?? 1) - 1) * t))); K.forEach(q => { if (q.was < 0) q.e.n0 = 4; });
  let most = 0, stretch = 1, t = 0; for (const [i, { d: [x, y], s }] of to) { const d = Math.hypot(x, y); if (d > REACH) return { error: 'far', at: K[i].key }; most = Math.max(most, d); stretch = Math.max(stretch, s, 1 / s); }
  const total = K.reduce((a, q) => a + q.ang, 0), free = [...K.keys()].filter(g => to.has(g) || to.has((g + n - 1) % n)), loose = new Set(free), H = K.map(q => q.h), size = K.map(q => q.e.n0);
  const into = g => H[g], out = g => (g === n - 1 ? H[0] + total : H[g + 1]), first = free[0], touched = [...new Set(free.flatMap(g => [g, (g + n - 1) % n]))];
  /** Corner g as it stands now: where it begins and where it ends. */
  const stand = g => {
    const q = K[g], a = loose.has(g), b = loose.has((g + 1) % n); if (!a && !b) return { a: q.a, b: q.b, s: null }; const h = into(g), s = q.e.turn(out(g) - h, size[g]), c = Math.cos(h), z = Math.sin(h); let x, y;
    if (!a) [x, y] = q.a; else if (!b) { x = q.b[0] - c * s.dx + z * s.dy; y = q.b[1] - z * s.dx - c * s.dy; } else { const d = to.get(g)?.d || [0, 0]; x = q.m[0] + d[0] * t - c * s.mx + z * s.my; y = q.m[1] + d[1] * t - z * s.mx - c * s.my; }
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
  const fit = () => { let same = true; for (const g of touched) { const k = steady(g, K[g].e.count(out(g) - into(g))); if (k !== size[g]) { size[g] = k; same = false; } } return same; };
  const steps = Math.min(30, Math.max(1, Math.ceil(most / 30), Math.ceil((stretch - 1) * 3))); for (let k = 1; k <= steps; k++) { t = k / steps; if (!solve()) return { error: 'tight', at: K[free.find(g => to.has(g))].key }; if (k < steps) fit(); }
  for (let k = 0; k < 4 && !fit(); k++) if (!solve()) return { error: 'tight', at: K[free.find(g => to.has(g))].key };
  if (!solve()) return { error: 'tight', at: K[first].key };

  const bends = [...sol.bends, ...fresh], order = K.map(q => (q.was < 0 ? bends.indexOf(fresh.shift()) : sol.order[q.was])), split = g => K[g].was < 0 || K[(g + n - 1) % n].was < 0, L = K.map(q => sol.L[q.on]), end = new Map(touched.map(g => [g, stand(g)])), get = g => end.get(g) || stand(g);
  for (const g of touched) { const q = K[g], { s } = get(g), ang = out(g) - into(g); if (!s) continue; let peak = 0; for (const v of s.dk) peak = Math.max(peak, Math.abs(v) / sol.step); if (Math.abs(ang) > Math.max(ROUND, Math.abs(q.ang) + .1) || peak > Math.max(SHARP, q.e.peak * 1.05)) return { error: 'tight', at: K[g].key }; bends[order[g]] = { src: bends[order[g]].src, dk: s.dk, ang, dx: s.dx, dy: s.dy }; }
  for (const g of free) { const d = long(g, get((g + n - 1) % n), get(g)); if (d < Math.min(SHORT, split(g) ? SHORT : L[g] - .01)) return { error: 'short', at: K[g].key }; if (g === 0 && d < Math.min(GRID, sol.L[0] - .01)) return { error: 'grid', at: K[to.has(0) ? 0 : n - 1].key }; L[g] = d; }
  const o = get(n - 1).b, next = { ...sol, bends, L, from: { x: o[0], y: o[1], h: H[0] } }; if (n === N) return { sol: next };
  const at = new Map(); K.forEach((q, g) => { const src = sol.at.get(q.on); if (src && (g === 0 || !split(g))) at.set(g, src); });
  return { sol: { ...next, order, at, keys: K.map(q => q.key), was: K.map((q, g) => ({ straight: q.on, bend: q.was, split: split(g) })), base: N, ...(sol.bow && { bow: K.map(q => sol.bow[q.on]) }), ...(sol.names && { names: K.map((q, g) => (split(g) ? undefined : sol.names[q.on])) }) } };
}
