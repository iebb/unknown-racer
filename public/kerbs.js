// Where the kerbs are, for the drawing and for the racing line alike.
// On the inside a kerb runs the length of the corner; on the outside there is a short one where the cars turn in and a long
// one where they run wide. Every kerb rises out of the road and sinks back into it.
import { Exact as Math } from './exact.js';
import { WIDTH } from './generator.js';
export const KERB = 1.5;                                  // full width in metres

/** Sets c.kerbs[side] = { w: width from 0 to KERB at every sample, on: drawn here, outer: outside of the corner, exit: where cars run wide }. `side` is the pit side, which has none. */
export function layKerbs(c, side) {
  const P = c.points, n = P.length, bend = p => Math.abs(p.k) > 1 / 420; c.kerbs = {};
  for (const s of [1, -1]) {
    const may = p => !(p.pit && s === side) && !p.tunnel && !(p.place === 'city' && Math.abs(p.k) < 1 / 140), want = new Uint8Array(n), outer = new Uint8Array(n), exit = new Uint8Array(n);
    for (let i = 0; i < n; i++) {
      if (!bend(P[i]) || bend(P[(i + n - 1) % n]) && P[(i + n - 1) % n].k * P[i].k > 0) continue;
      let m = 0; while (m < n && bend(P[(i + m) % n]) && P[(i + m) % n].k * P[i].k > 0) m++;
      if (P[i].k * s > 0) for (let j = -1; j <= m; j++) want[(i + j + n) % n] = 1;
      else for (let j = -4; j < m + 7; j++) if (j < Math.max(3, m * .22) || j > m * .55) { const q = (i + j + n) % n; want[q] = outer[q] = 1; if (j > m * .55) exit[q] = 1; }
    }
    const wall = p => (s > 0 ? p.wl : p.wr) || 99, w = P.map((p, i) => (want[i] && may(p) ? Math.max(0, Math.min(1, (wall(p) - WIDTH / 2 - .1) / KERB)) : 0)); for (let t = 0; t < 2; t++) { for (let i = 0; i < 2 * n; i++) w[i % n] = Math.min(w[i % n], w[(i + n - 1) % n] + .3); for (let i = 2 * n; i > 0; i--) w[i % n] = Math.min(w[i % n], w[(i + 1) % n] + .3); }
    c.kerbs[s] = { w: w.map(v => v * KERB), on: P.map((p, i) => may(p) && (w[i] > 0 || w[(i + 1) % n] > 0 || w[(i + n - 1) % n] > 0)), outer, exit };
  }
}
