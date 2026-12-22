// The fast way round: the path of least curvature between the white lines and over the kerbs worth using, and the speed it allows.
import { Exact as Math, sq } from './exact.js';
const CAR = 1;                                            // half a car

/**
 * How far from the middle the car may go on side s at every sample. The inner wheels take the kerb at the apex, the outer ones the
 * kerb at the exit, and less of it the faster the corner. Under braking and turning in the car stays off the kerbs, because they
 * upset it there; without a kerb it stays inside the white line; near a wall it keeps its distance; the pit side is left alone.
 */
function room(c, s) {
  const P = c.points, n = P.length, { w, outer, exit } = c.kerbs[s];
  // a runway is so wide that nobody runs along its very edge at 280 km/h
  const r = P.map((p, i) => { if (p.pit && s * p.pit.off > 0) return p.e - 2.3; const wall = s > 0 ? p.wl : p.wr, use = outer[i] && !exit[i] ? 0 : (outer[i] ? .8 : 1) * Math.min(1, Math.max(.45, 1.3 - p.v / 75)), on = w[i] / 1.5; return Math.max(1, Math.min(wall ? wall - 1.75 : 99, p.e - CAR - .6 - Math.max(0, Math.min(1.8, (p.e - 9) * .2)) + (.6 + use) * on * (use ? 1 : .5))); });
  for (let i = 0; i < 2 * n; i++) r[i % n] = Math.min(r[i % n], r[(i + n - 1) % n] + .4); for (let i = 2 * n; i > 0; i--) r[i % n] = Math.min(r[i % n], r[(i + 1) % n] + .4);      // no sudden steps
  return r;
}

export function racingLine(c) {
  const P = c.points, n = P.length, o = new Float64Array(n), nx = P.map(p => -Math.sin(p.h)), ny = P.map(p => Math.cos(p.h)), left = room(c, 1), right = room(c, -1);
  for (const stride of [16, 8, 4, 2, 1]) {              // long corners settle on coarse samples first, detail follows
    const m = Math.floor(n / stride), id = Array.from({ length: m }, (_, i) => Math.floor(i * n / m)), x = new Float64Array(m), y = new Float64Array(m), at = i => { const q = id[i]; x[i] = P[q].x + nx[q] * o[q]; y[i] = P[q].y + ny[q] * o[q]; };
    for (let i = 0; i < m; i++) at(i);
    for (let t = 0; t < (stride > 1 ? 220 : 60); t++) for (let i = 0; i < m; i++) {
      const a = (i + m - 2) % m, b = (i + m - 1) % m, d = (i + 1) % m, e = (i + 2) % m, q = id[i], g = nx[q] * (6 * x[i] - 4 * (x[b] + x[d]) + x[a] + x[e]) + ny[q] * (6 * y[i] - 4 * (y[b] + y[d]) + y[a] + y[e]);
      o[q] = Math.max(-right[q], Math.min(left[q], o[q] - g / 6 * 1.35)); at(i);
    }
    for (let i = 0; i < m; i++) { const a = id[i], b = id[(i + 1) % m], w = (b - a + n) % n; for (let k = 1; k < w; k++) o[(a + k) % n] = o[a] + (o[b] - o[a]) * k / w; }
  }
  const X = P.map((p, i) => p.x + nx[i] * o[i]), Y = P.map((p, i) => p.y + ny[i] * o[i]), wrap = a => Math.atan2(Math.sin(a), Math.cos(a)), W = 2;
  const ds = P.map((_, i) => Math.hypot(X[(i + 1) % n] - X[i], Y[(i + 1) % n] - Y[i]));
  const v = P.map((p, i) => { const a = (i + n - W) % n, b = (i + W) % n, k = Math.abs(wrap(Math.atan2(Y[b] - Y[i], X[b] - X[i]) - Math.atan2(Y[i] - Y[a], X[i] - X[a]))) / (Math.hypot(X[b] - X[a], Y[b] - Y[a]) / 2 || 1), den = k - .00135; return den <= 0 ? 94 : Math.min(94, Math.sqrt(1.7 * 9.81 * (1 + Math.min(.5, Math.abs(p.bank) * .9)) / den)); });
  for (let t = 0; t < 2; t++) {
    for (let i = 0; i < n; i++) { const j = (i + 1) % n; v[j] = Math.min(v[j], Math.sqrt(sq(v[i]) + 2 * Math.max(.4, Math.min(13, 780 / Math.max(v[i], 20) - .00125 * sq(v[i]))) * ds[i])); }
    for (let i = n - 1; i >= 0; i--) { const j = (i + 1) % n; v[i] = Math.min(v[i], Math.sqrt(sq(v[j]) + 2 * .86 * (16 + .0042 * sq(v[j])) * ds[i])); }
  }
  // Someone off the ideal line has a tighter corner to take, so the advice stays close to what the middle of the road allows; on a runway as wide as three roads there is far more to gain.
  const roomy = p => 1.05 + .28 * Math.max(0, Math.min(1, (p.e - 8) / 14)); let was = 0, now = 0; P.forEach((p, i) => { p.line = o[i]; p.lv = Math.min(v[i], p.v * roomy(p)); was += ds[i] / Math.min(v[i], p.v * 1.05); now += ds[i] / p.lv; });
  if (c.airfield && !c.quicker) { c.quicker = now / was; c.lap *= c.quicker; for (const p of P) p.t *= c.quicker; }        // the lap time was worked out for a road of ordinary width
}

/** How much of the braking the assist does: high brakes in time for everything, medium comes in late and brakes half as hard, low only takes the edge off. A driver who never lifts hits something twelve times a lap without it, six times on low, twice on medium and never on high. */
const HELP = { low: { from: 1.1, start: .15, most: .3, over: 1.2 }, medium: { from: 1, start: .2, most: .4, over: 1.12 }, high: { from: .74, start: .45, most: 1, over: 1.03 } };
/** Brake pressure needed right now to make every corner in the next few hundred metres. 0 when there is no need. */
export function brakeAssist(c, car, level = 'high') {
  const H = HELP[level] || HELP.high;
  const P = c.points, n = P.length, v = car.v; if (v < 9) return 0; let worst = 0;
  for (let j = 1; j < 90; j++) { const q = P[(car.i + j) % n], t = q.lv; if (t >= v) continue; worst = Math.max(worst, (v * v - t * t) / (2 * Math.max(j * 4 - v * .04, 1)) / (16 + .0042 * t * t)); }
  // Already in the corner and a little too fast: ease off before the car runs wide.
  const now = P[(car.i + 1) % n].lv, over = v / now; if (over > H.over && worst < H.from) return Math.min(.5 * H.most, .1 + (over - H.over) * 5);
  return worst < H.from ? 0 : Math.min(H.most, H.start + (worst - H.from) * 3);
}
