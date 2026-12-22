// A karting track beside the paddock, as at Lusail, Lonato or Genk: where it fits, the ribbon itself, everything that stands
// round it, and a dozen karts that race without touching. No drawing here: karting.js does that.
import { Exact as Math, sq } from './exact.js';
import { recorded, replayed } from './tape.js';
import { rngFrom } from './generator.js';
import { even } from './routes.js';
import { spot, local, laneOut } from './ground.js';
import { wantsPark } from './park.js';

const ODDS = { country: .62, airport: .44 }, WIDE = 8, EDGE = 5, STRIP = 47;            // width of the track, verge round the field, depth of the paddock strip
export const KART = { wide: WIDE, apart: 14 };
/** Field sizes, and how many cells the layout is woven from. */
const SIZES = [{ W: 198, D: 126, nx: 6, ny: 4 }, { W: 226, D: 104, nx: 7, ny: 3 }, { W: 178, D: 130, nx: 5, ny: 4 }];

/** One closed, twisting ribbon in a W x D field with a straight along its lower edge. A random tree is drawn over a coarse grid and
 *  the track runs once round it, which gives long parallel legs and hairpins that can never cross; then the bends push and pull
 *  each other like a stiff cable until everything is round and evenly spread. */
export function weave({ W, D, nx, ny }, r) {
  const id = (i, j) => j * nx + i, up = Array.from({ length: nx * ny }, (_, k) => k), top = a => { while (up[a] !== a) a = up[a]; return a; }, edges = [], cand = [], flat = r() < .5 ? .62 : 1.25;
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) { if (i + 1 < nx) cand.push([j === 0 ? -1 : r() * flat, id(i, j), id(i + 1, j), 0]); if (j + 1 < ny) cand.push([r(), id(i, j), id(i, j + 1), 1]); }
  cand.sort((a, b) => a[0] - b[0] || a[1] - b[1]); for (const e of cand) if (top(e[1]) !== top(e[2])) { up[top(e[1])] = top(e[2]); edges.push(e); }
  const deg = up.map(() => 0); for (const e of edges) { deg[e[1]]++; deg[e[2]]++; } const gone = new Set(); for (let k = nx; k < deg.length && gone.size < 1; k++) if (deg[k] === 1 && r() < .2) gone.add(k);
  const link = new Map(), fine = (a, b) => b * 2 * nx + a, one = (a, b) => { if (!link.has(a)) link.set(a, new Set()); link.get(a).add(b); }, join = (a, b) => { one(a, b); one(b, a); }, cut = (a, b) => { link.get(a).delete(b); link.get(b).delete(a); };
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) if (!gone.has(id(i, j))) { const a = fine(2 * i, 2 * j), b = fine(2 * i + 1, 2 * j), d = fine(2 * i + 1, 2 * j + 1), e = fine(2 * i, 2 * j + 1); join(a, b); join(b, d); join(d, e); join(e, a); }
  for (const [, a, b, tall] of edges) { if (gone.has(a) || gone.has(b)) continue; const i = 2 * (a % nx), j = 2 * Math.floor(a / nx), [p, q, s, t] = tall ? [fine(i, j + 1), fine(i + 1, j + 1), fine(i, j + 2), fine(i + 1, j + 2)] : [fine(i + 1, j), fine(i + 1, j + 1), fine(i + 2, j), fine(i + 2, j + 1)]; cut(p, q); cut(s, t); join(p, s); join(q, t); }
  const x1 = W / 2 - 6.5, y1 = D / 2 - 6.5, gx = 2 * x1 / (2 * nx - 1), gy = 2 * y1 / (2 * ny - 1), loop = [0]; for (let was = 0, at = 1; at !== 0;) { loop.push(at); const next = [...link.get(at)].find(k => k !== was); was = at; at = next; }
  const H = 4, q = [], place = k => [-x1 + (k % (2 * nx)) * gx, -y1 + Math.floor(k / (2 * nx)) * gy]; loop.forEach((k, m) => { const to = loop[(m + 1) % loop.length], [ax, ay] = place(k), [bx, by] = place(to), s = Math.max(1, Math.round(Math.hypot(bx - ax, by - ay) / H)); for (let i = 0; i < s; i++) q.push({ x: ax + (bx - ax) * i / s, y: ay + (by - ay) * i / s, base: k < 2 * nx && to < 2 * nx }); });
  const n = q.length, pull = q.map(() => 0), LIM = 16; for (let k = 0; k < 7; k++) { const at = Math.floor(r() * n), wd = 5 + r() * 9, a = (r() - .35) * .9; for (let i = -Math.ceil(wd * 2); i <= wd * 2; i++) pull[(at + i + n) % n] += a * Math.exp(-i * i / wd / wd); }
  const fx = new Float64Array(n), fy = new Float64Array(n); for (let t = 0; t < 420; t++) { fx.fill(0); fy.fill(0);
    for (let i = 0; i < n; i++) { const p = q[i], a = q[(i + n - 1) % n], b = q[(i + 1) % n], a2 = q[(i + n - 2) % n], b2 = q[(i + 2) % n], a5 = q[(i + n - 5) % n], b5 = q[(i + 5) % n], rest = H * (1 + pull[i] * .25);
      for (const o of [a, b]) { const dx = o.x - p.x, dy = o.y - p.y, d = Math.hypot(dx, dy) || 1, f = (d - rest) / d * .22; fx[i] += dx * f; fy[i] += dy * f; }
      fx[i] += ((-a2.x + 4 * a.x + 4 * b.x - b2.x) / 6 - p.x) * .5 + ((a.x + b.x) / 2 - p.x) * .3 + ((a5.x + b5.x) / 2 - p.x) * .035; fy[i] += ((-a2.y + 4 * a.y + 4 * b.y - b2.y) / 6 - p.y) * .5 + ((a.y + b.y) / 2 - p.y) * .3 + ((a5.y + b5.y) / 2 - p.y) * .035;
      for (let j = i + 4; j < n; j++) { const w = Math.min(j - i, n - j + i); if (w < 4) continue; const o = q[j], dx = p.x - o.x, dy = p.y - o.y; if (Math.abs(dx) > LIM || Math.abs(dy) > LIM) continue; const d2 = dx * dx + dy * dy, lim = w < 8 ? LIM * Math.min(1, w * .13) : LIM; if (d2 > lim * lim) continue; const d = Math.sqrt(d2) || 1, f = (lim - d) / d * .45; fx[i] += dx * f; fy[i] += dy * f; fx[j] -= dx * f; fy[j] -= dy * f; } }
    for (let i = 0; i < n; i++) { const p = q[i], l = Math.hypot(fx[i], fy[i]), s = l > 1.6 ? 1.6 / l : 1; p.x = Math.max(-x1, Math.min(x1, p.x + fx[i] * s)); p.y = p.base && Math.abs(p.x) < x1 * .62 ? -y1 : Math.max(-y1, Math.min(y1, p.y + fy[i] * s)); } }
  // take the last wobbles out without shrinking the bends, then set the samples out evenly
  let a = q.map(p => [p.x, p.y]); for (let t = 0; t < 6; t++) for (const f of [.5, -.52]) a = a.map((p, i) => { const b = a[(i + n - 1) % n], d = a[(i + 1) % n]; return [p[0] + ((b[0] + d[0]) / 2 - p[0]) * f, p[1] + ((b[1] + d[1]) / 2 - p[1]) * f]; });
  const curve = []; for (let i = 0; i < n; i++) { const [p0, p1, p2, p3] = [-1, 0, 1, 2].map(k => a[(i + k + n) % n]); for (let k = 0; k < 4; k++) { const t = k / 4, f = m => .5 * (2 * p1[m] + (p2[m] - p0[m]) * t + (2 * p0[m] - 5 * p1[m] + 4 * p2[m] - p3[m]) * t * t + (3 * p1[m] - p0[m] - 3 * p2[m] + p3[m]) * t * t * t); curve.push([f(0), f(1)]); } }
  curve.push(curve[0]); const pts = even(curve, 2); pts.pop(); return pts;
}

/** Length, tightest bend, and how close the ribbon comes to another part of itself. Neighbours along the track do not count. */
export function gauge(q, skip = 27) {
  const n = q.length, d = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]); let len = 0, near = 1e9, bend = 1e9, pins = 0; const h = q.map((p, i) => { const b = q[(i + 1) % n]; len += d(p, b); return Math.atan2(b[1] - p[1], b[0] - p[0]); }), step = len / n;
  for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) if (Math.min(j - i, n - j + i) * step > skip) near = Math.min(near, d(q[i], q[j]));
  const wrap = a => Math.atan2(Math.sin(a), Math.cos(a)), k = h.map((a, i) => { let t = 0; for (let j = -2; j <= 1; j++) t += wrap(h[(i + j + 1 + n) % n] - h[(i + j + n) % n]); return t / 4 / step; }); for (const v of k) bend = Math.min(bend, 1 / Math.max(1e-6, Math.abs(v)));
  let turn = 0, held = 0; for (let i = 0; i < 2 * n; i++) { const v = k[i % n]; if (Math.abs(v) < 1 / 40 || v * turn < 0) { if (i >= n && Math.abs(turn) > 2.5 && held) pins++; turn = 0; held = i + 1 >= n; } turn += v * step; }
  return { len, near, bend, pins, k, h, step };
}

/** Finds a level plot near the paddock and lays everything out on it, or returns null. */
export function planKarting(site, funfair = null, was = null, now = {}) {
  const { c, P, box, works } = site, luck = rngFrom('karting' + c.seed), wish = luck(); let r = luck; if (P.some(p => p.place === 'city') || funfair || (wish > ODDS[c.world] && !wantsPark(c))) return null;       // one attraction to a circuit; where the park found no room, a karting track may
  const home = P.filter(p => p.pit?.home), hub = home[home.length >> 1] || P[0], order = r() < .5 ? [0, 1, 2] : [1, 2, 0], wing = r() < .5 ? 1 : -1; let best = null, road = null;
  for (const z of was ? [was.z, ...order] : order) { if (road) break; const s = SIZES[z], w = s.W + 2 * EDGE, d = s.D + EDGE + STRIP, sites = []; for (let t = was ? -1 : 0; t < 700; t++) { if (t < 0 && z !== was.z) continue;
      const same = t < 0, a = same ? 0 : r() * 6.2832, far = same ? -1e4 : 90 + r() * 620, x = same ? was.x : hub.x + Math.cos(a) * far, y = same ? was.y : hub.y + Math.sin(a) * far, turn = same ? 0 : r(), look = Math.atan2(hub.x - x, y - hub.y), rot = same ? was.rot : turn < .55 ? look : hub.h + Math.floor(turn * 97) % 4 * Math.PI / 2, b = { x, y, w, d, rot }; if (!site.inBox(x, y, d / 2 + 14) || site.gap(x, y) < d / 2) continue;
      if (![[0, 0], [1, 1], [1, -1], [-1, 1], [-1, -1]].every(([i, j]) => { const [u, v] = spot(b, i * w / 2, j * d / 2); return site.inBox(u, v, 18) && site.gap(u, v) > 21; })) continue; if (!site.over(b, 9, 3).every(([u, v]) => site.open(u, v, 5, 21))) continue;
      const g = site.lie(b), rough = g.hi - g.lo; if (rough > 15 || !site.over(b, 14, works.rim + 8).every(([u, v]) => Math.abs(site.height(u, v).z - g.z) < 13) || !site.calm(b, Math.max(g.hi - g.z, g.z - g.lo))) continue; const v = far + rough * 26 + (turn < .55 ? 0 : 50) + z * 30; sites.push({ v, z, b: { ...b, z: g.z, cut: Math.max(g.hi - g.z, g.z - g.lo) }, s }); }
    // the best place that cars can reach: a karting track nobody can drive to is not built
    sites.sort((a, b) => a.v - b.v); for (let t = 0; t < 4 && sites.length && !road; t++) { best = sites[0]; const { b } = best; road = laneOut(site, b, [wing * (s.W * .2 - 23), -wing * (w / 2 - 14), wing * (w / 2 - 14)].map(u => [u, -d / 2, 0, -1]), 380); for (let i = sites.length; i--;) if (Math.hypot(sites[i].b.x - b.x, sites[i].b.y - b.y) < 50) sites.splice(i, 1); }
    if (road) break; }
  if (!road) return null; const { b, s } = best; if (was) r = replayed(was.tape, luck); else r = recorded(luck); Object.assign(now, { x: b.x, y: b.y, rot: b.rot, z: best.z, tape: r.tape }); let q = null, m = null; for (let t = 0; t < 14; t++) { const a = weave(s, r), g = gauge(a); if (g.len < 900 || g.len > 1300 || g.near < KART.apart + .3 || g.bend < 5.6 || g.pins < 3) continue; q = a; m = g; break; } if (!q) return null;
  const mirror = r() < .5 ? -1 : 1, y0 = b.d / 2 - EDGE - s.D / 2, home2 = -s.D / 2 + 6.5 + y0, n = q.length;       // home2: the start straight, in plot coordinates
  let line = q.map(([x, y]) => [x * mirror, y + y0]); if (mirror < 0) line.reverse(); let start = 0; line.forEach((p, i) => { if (Math.abs(p[1] - home2) < .6 && Math.hypot(p[0] - s.W * .1, p[1] - home2) < Math.hypot(line[start][0] - s.W * .1, line[start][1] - home2)) start = i; }); line = [...line.slice(start), ...line.slice(0, start)];
  const g = gauge(line), pts = line.map(([u, v], i) => { const [x, y] = spot(b, u, v); return { x, y, u, v, s: i * g.step, h: g.h[i] + b.rot, a: g.h[i], k: g.k[i] }; }), off = (p, o) => [p.u - Math.sin(p.a) * o, p.v + Math.cos(p.a) * o];
  for (let t = 0; t < 2; t++) { const k = pts.map(p => p.k); pts.forEach((p, i) => { p.k = (k[(i + n - 1) % n] + 2 * k[i] + k[(i + 1) % n]) / 4; }); }
  const clear = (u, v) => { let d = 1e9; for (const p of pts) d = Math.min(d, sq(p.u - u) + sq(p.v - v)); return Math.sqrt(d); };

  // ---- pit lane beside the start straight: leaves it before the line and comes back after it
  const lane = []; { const a = -s.W * .33, e = s.W * .33; for (let u = a; u <= e + .01; u += 2) { const f = Math.min(1, (u - a) / 22, (e - u) / 22), t = Math.max(0, f); lane.push([u, home2 - 9.6 * t * t * (3 - 2 * t)]); } }
  // ---- tyre barriers: round the outside of every bend, and between two legs that run side by side
  const tyres = []; for (const sd of [1, -1]) pts.forEach((p, i) => { const twin = clear(...off(p, sd * 13)) < 6; let out = false; for (let j = -8; j <= 5; j++) if (pts[(i + j + n) % n].k * sd < -1 / 26) out = true; if (!twin && !out) return; const q = pts[(i + 1) % n], turn = Math.atan2(Math.sin(q.a - p.a), Math.cos(q.a - p.a));
    for (let k = 0; k < 8; k++) { const f = k / 8, a = p.a + turn * f, [u, v] = off({ u: p.u + (q.u - p.u) * f, v: p.v + (q.v - p.v) * f, a }, sd * 7.7); if ((v < home2 && Math.abs(u) < s.W * .37) || tyres.some(o => sq(o.u - u) + sq(o.v - v) < 3.8) || clear(u, v) < 6.9) continue; tyres.push({ u, v, a }); } });
  // ---- floodlights round the edge and in the wider islands
  const masts = [], mast = (u, v) => { if (clear(u, v) > 6.4 && masts.every(o => Math.hypot(o.u - u, o.v - v) > 34) && Math.abs(u) < b.w / 2 - 1 && v < b.d / 2 - 1) masts.push({ u, v }); }; for (let i = -2; i <= 2; i++) { mast(i * (b.w / 4 - 1), b.d / 2 - 2.2); mast(i * b.w * .19, home2 - 13.4); } for (const sd of [1, -1]) for (const v of [.1, .5]) mast(sd * (b.w / 2 - 2.2), y0 + s.D * (v - .3)); for (let i = -4; i <= 4; i++) for (let j = -2; j <= 2; j++) mast(i * s.W / 10, y0 + j * s.D / 6);
  // ---- paddock: awnings in two rows, the clubhouse with its terrace, a car park, the gate and the lane that leads to it
  const club = { u: wing * s.W * .2, v: home2 - 36, w: 34, d: 12 }, tents = [], cars = [], park = { u: -wing * s.W * .2, v: home2 - 38.5, w: 82, d: 17 }; for (let row = 0; row < 2; row++) for (let i = -7; i <= 7; i++) { if (row && Math.abs(i * 8.2 - club.u) < 25) continue; if (Math.abs(i) !== 0) tents.push({ u: i * 8.2, v: home2 - 17.4 - row * 8.6, hue: (i + 7 + row * 3) % 6 }); }
  for (const row of [-1, 1]) for (let i = 0; i < 28; i++) if (r() < .72) cars.push({ u: park.u + (i - 13.5) * 2.85, v: park.v + row * 5.7, a: row * Math.PI / 2, hue: Math.floor(r() * 8) });
  // the teams' vans stand side by side on the free end of the paddock
  const vans = []; for (const v of [home2 - 21, home2 - 35]) for (let u = Math.max(Math.abs(club.u) + 23, 66); u < b.w / 2 - 6; u += 4.3) if (r() < .78) vans.push({ u: wing * u, v, a: r() < .6 ? Math.PI / 2 : -Math.PI / 2, hue: Math.floor(r() * 6) });
  const gateU = local(b, ...road[0])[0], gate = spot(b, gateU, -b.d / 2);

  works.add(b); site.reserve(b, 3);
  const A = ['Apex', 'Full Lock', 'Two Stroke', 'Slipstream', 'Redline', 'Late Brake', 'Kerb Hopper', 'Chequers'], B = ['Karting', 'Kart Club', 'Kartodrome', 'Kart Arena'], name = `${A[Math.floor(r() * 8)]} ${B[Math.floor(r() * 4)]}`;
  return { name, plot: b, size: s, line: pts, length: g.len, step: g.step, near: g.near, bend: g.bend, lane, tyres, masts, tents, vans, club, cars, park, gate: { u: gateU, v: -b.d / 2, x: gate[0], y: gate[1] }, road, home: home2, wide: WIDE };
}

/** A dozen karts, each with a pace and a line of its own. One that catches another pulls out and goes by, or waits behind it. */
export function kartRace(K, count = 12) {
  const n = K.line.length, L = K.length, r = rngFrom('karts' + K.name + Math.round(L)), k = K.line.map(p => p.k), wide = [], top = []; let v = k.map(a => Math.min(27, Math.sqrt(15 / Math.max(1e-4, Math.abs(a)))));
  for (let t = 0; t < 2; t++) { for (let i = 0; i < 2 * n; i++) v[(i + 1) % n] = Math.min(v[(i + 1) % n], Math.sqrt(sq(v[i % n]) + 2 * 4.2 * K.step)); for (let i = 2 * n; i > 0; i--) v[(i - 1) % n] = Math.min(v[(i - 1) % n], Math.sqrt(sq(v[i % n]) + 2 * 8 * K.step)); }
  for (let i = 0; i < n; i++) { let a = 0, b = 0; for (let j = -5; j <= 5; j++) a += Math.max(-1, Math.min(1, k[(i + j + n) % n] * 14)) / 11; for (let j = 7; j <= 15; j++) b += (Math.max(-1, Math.min(1, k[(i + j) % n] * 14)) + Math.max(-1, Math.min(1, k[(i - j + n) % n] * 14))) / 18; wide.push(2.1 * a - 1.1 * b * (1 - Math.abs(a))); top.push(v[i]); }       // wide on the way in, tight at the apex, wide on the way out
  const at = (a, s) => { const f = ((s / K.step) % n + n) % n, i = Math.floor(f), t = f - i; return a[i] + (a[(i + 1) % n] - a[i]) * t; }, karts = Array.from({ length: count }, (_, i) => ({ s: L * (1 - i * .9 / count) - r() * 12, o: (i % 2 ? 1 : -1) * .8, v: 8, pace: .93 + r() * .1, own: (r() - .5) * 1.3, side: r() < .5 ? 1 : -1, hue: i })), ahead = (a, b) => ((b.s - a.s) % L + L) % L;
  /** Would a kart at s, o touch any of the others? They are 1.9 m long and 1.3 m wide; in a tight bend the inside of the track is shorter, hence the longer reach. */
  const hits = (me, s, o) => karts.some(q => { if (q === me) return false; const d = ((q.s - s) % L + 1.5 * L) % L - L / 2; return Math.abs(d) < 3.3 && Math.abs(q.o - o) < 1.75; });
  const step = dt => { for (const q of karts) {
    let lead = null, d = 24; for (const o of karts) if (o !== q) { const e = ahead(q, o); if (e < d) { d = e; lead = o; } } const line = at(wide, q.s) + q.own; let want = at(top, q.s) * q.pace, aim = line;
    if (lead && d < 13) { const faster = q.pace > lead.pace, side = lead.o > .5 ? -1 : lead.o < -.5 ? 1 : q.side; if (faster) aim = lead.o + side * 2.3; if (Math.abs(lead.o - q.o) < 1.85) want = Math.min(want, lead.v + Math.max(0, d - 4.6) * .8); }
    q.v += Math.max(-9 * dt, Math.min(4.2 * dt, want - q.v)); q.v = Math.max(0, q.v); const o = q.o + Math.max(-2.2 * dt, Math.min(2.2 * dt, Math.max(-3, Math.min(3, aim)) - q.o)); if (!hits(q, q.s, o)) q.o = o; const s = q.s + q.v * dt; if (!hits(q, s, q.o)) q.s = s % L; else q.v = lead ? Math.min(q.v, lead.v * .9) : 0; } };
  const where = q => { const f = ((q.s / K.step) % n + n) % n, i = Math.floor(f), t = f - i, a = K.line[i], b = K.line[(i + 1) % n], h = a.h + Math.atan2(Math.sin(b.h - a.h), Math.cos(b.h - a.h)) * t; return { x: a.x + (b.x - a.x) * t - Math.sin(h) * q.o, y: a.y + (b.y - a.y) * t + Math.cos(h) * q.o, h }; };
  for (let t = 0; t < 60; t++) step(.1); return { karts, step, where, line: wide };
}
