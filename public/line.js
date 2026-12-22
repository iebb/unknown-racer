// The fast way round: the path of least curvature that fits inside the white lines, and the speed it allows.
import { Exact as Math, sq } from './exact.js';
import { WIDTH } from './generator.js';
const ROOM = WIDTH / 2 - 2.3;

export function racingLine(c) {
  const P = c.points, n = P.length, o = new Float64Array(n), nx = P.map(p => -Math.sin(p.h)), ny = P.map(p => Math.cos(p.h));
  for (const stride of [16, 8, 4, 2, 1]) {              // long corners settle on coarse samples first, detail follows
    const m = Math.floor(n / stride), id = Array.from({ length: m }, (_, i) => Math.floor(i * n / m)), x = new Float64Array(m), y = new Float64Array(m), at = i => { const q = id[i]; x[i] = P[q].x + nx[q] * o[q]; y[i] = P[q].y + ny[q] * o[q]; };
    for (let i = 0; i < m; i++) at(i);
    for (let t = 0; t < (stride > 1 ? 220 : 60); t++) for (let i = 0; i < m; i++) {
      const a = (i + m - 2) % m, b = (i + m - 1) % m, d = (i + 1) % m, e = (i + 2) % m, q = id[i], g = nx[q] * (6 * x[i] - 4 * (x[b] + x[d]) + x[a] + x[e]) + ny[q] * (6 * y[i] - 4 * (y[b] + y[d]) + y[a] + y[e]);
      o[q] = Math.max(-ROOM, Math.min(ROOM, o[q] - g / 6 * 1.35)); at(i);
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
  // Someone off the ideal line has a tighter corner to take, so the advice stays close to what the middle of the road allows.
  P.forEach((p, i) => { p.line = o[i]; p.lv = Math.min(v[i], p.v * 1.05); });
}

/** Brake pressure needed right now to make every corner in the next few hundred metres. 0 when there is no need. */
export function brakeAssist(c, car) {
  const P = c.points, n = P.length, v = car.v; if (v < 9) return 0; let worst = 0;
  for (let j = 1; j < 90; j++) { const q = P[(car.i + j) % n], t = q.lv; if (t >= v) continue; worst = Math.max(worst, (v * v - t * t) / (2 * Math.max(j * 4 - v * .04, 1)) / (16 + .0042 * t * t)); }
  // Already in the corner and a little too fast: ease off before the car runs wide.
  const now = P[(car.i + 1) % n].lv, over = v / now; if (over > 1.03 && worst < .74) return Math.min(.5, .1 + (over - 1.03) * 5);
  return worst < .74 ? 0 : Math.min(1, .45 + (worst - .74) * 3);
}
