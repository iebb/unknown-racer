// The ground where the road goes into a hill or under the sea. The big map of the land has corners ten metres apart, too coarse for a
// tunnel mouth: it stops at the road and only closes again deep inside. So the hill over the road, and the slopes beside it in front of
// the mouth, are laid over it once more in fine steps. scene.js paints them exactly like the land, so nobody sees where one ends and the
// other begins. No DOM and no three.js here.
import { smooth } from './pits.js';

const STEP = 3.6, LONG = 14, NONE = -1e9;      // width of a column; how many samples (4 m each) the slopes run on in front of a mouth

/** bores: the tunnels as runs of samples, palaces left out. coarse(x, y): height of the big map; cell: its mesh. */
export function hillside({ w, P, bores, coarse, cell }) {
  const n = P.length, wall = (p, s) => (s > 0 ? p.wl : p.wr) || p.e, spot = (p, o) => [p.x - Math.sin(p.h) * o, p.y + Math.cos(p.h) * o], roof = p => p.z + Math.sin(Math.abs(p.bank)) * p.e + 7.8;
  /** On top of the tunnel, k samples in from the nearer mouth: the hill as it was before the road came, never lower than the roof, and
   *  behind the portal no higher than its top. */
  const above = (p, o, k) => { const [x, y] = spot(p, o), raw = w.height(x, y, true).z, wide = wall(p, o) + 1.5, out = Math.abs(o); return Math.min(Math.max(raw + .25, raw + (roof(p) - raw) * (1 - smooth(wide, wide + 13, out))), roof(p) + 1.2 + k * 3.6 + Math.max(0, out - wide - 2) * 1.2); };
  /** How far from the middle the slope begins: right beside the portal, then behind a strip of level ground for posts and people. */
  const foot = (p, s, j) => wall(p, s) + (p.bridge ? 3.2 : 1.2 + 2.6 * smooth(0, 3, j));
  /** In front of a mouth, j samples out: the hill, cut back to a slope that is steep at the portal and gentle further out. */
  const beside = (p, o, j, last) => { const g = Math.abs(o) - foot(p, Math.sign(o), j); if (g < 0) return NONE; const [x, y] = spot(p, o), low = coarse(x, y), raw = w.height(x, y, true).z + .25, z = Math.min(j < 4 ? raw + (above(p, o, 0) - raw) * (1 - smooth(0, 4, j)) : raw, p.z - .5 + (.8 + 3.8 * Math.exp(-j / 1.7)) * g); return low + (z - low) * (1 - smooth(last * .55, last, j)); };

  const sheets = [], mouths = [], zones = [];
  /** Turns rows of points into a mesh, without the pieces that lie under the big map anyway. */
  const weave = (rows, thin) => { const at = rows.flat(), W = rows[0].length, ix = [], up = at.map(([x, y, z]) => z - coarse(x, y)), tri = (a, b, c) => { if (thin && Math.max(up[a], up[b], up[c]) < .1) return; const [A, B, C] = [at[a], at[b], at[c]]; ix.push(a, ...((B[0] - A[0]) * (C[1] - A[1]) - (B[1] - A[1]) * (C[0] - A[0]) > 0 ? [b, c] : [c, b])); };
    for (let i = 1; i < rows.length; i++) for (let k = 1; k < W; k++) { const a = i * W + k; tri(a - W - 1, a - W, a); tri(a - W - 1, a, a - 1); } if (ix.length) sheets.push({ at, ix }); };
  for (const run of bores) {
    const first = run[0].i, m = run.length, near = [...Array(13).keys()].flatMap(k => [P[(first + k - 6 + n) % n], P[(first + m + k - 7 + n) % n]]), R = Math.min(64, Math.max(38, 8 + Math.max(...near.map(p => Math.max(p.rl, p.rr))) + cell * 1.6)), cols = Math.ceil(R / STEP);
    // under the sea only the two ends need it: in between the sea bed lies over the road by itself
    const open = i => [-5, -4, -3, -2, -1, 0, 1, 2, 3, 4, 5].some(j => run[i + j] && !run[i + j].bury), parts = run.some(p => p.sub) ? [run.filter((p, i) => open(i) && i < m / 2), run.filter((p, i) => open(i) && i >= m / 2)] : [run], zone = { list: [], R }, deep = p => { const i = run.indexOf(p); return Math.min(i, m - 1 - i); };
    for (const part of parts) { if (part.length < 2) continue; const rows = part.map(p => Array.from({ length: 2 * cols + 1 }, (_, k) => { const o = (k / cols - 1) * R, [x, y] = spot(p, o); return [x, y, k % (2 * cols) ? above(p, o, deep(p)) : coarse(x, y) - .6, o]; })); weave(rows); part.forEach(p => zone.list.push({ p, j: -1, k: deep(p) }));
      for (const [p, dir] of [[run[0], -1], [run.at(-1), 1]]) { const at = part.indexOf(p); if (at >= 0) mouths.push({ p, dir, line: rows[at].map(q => [q[3], q[2]]) }); } }
    for (const [p0, dir] of [[run[0], -1], [run.at(-1), 1]]) {
      let last = 0; while (last < LONG) { const p = P[(p0.i + dir * (last + 1) + n) % n]; if (p.tunnel || p.pit || p.place === 'city') break; last++; } if (last < 3) continue;
      const row = j => P[(p0.i + dir * j + n) % n]; for (let j = 1; j <= last; j++) zone.list.push({ p: row(j), j, last });
      for (const s of [1, -1]) { const rows = []; for (let j = 0; j <= last; j++) { const p = row(j), a = foot(p, s, j), b = Math.min(Math.max(R, a + 14), p.k * s > 1e-4 ? .8 / (p.k * s) : 1e9); if (b < a + 5) break; rows.push(Array.from({ length: cols + 1 }, (_, k) => { const o = s * (a + (b - a) * (k / cols) ** 1.4), [x, y] = spot(p, o); return [x, y, k === cols || j === last ? coarse(x, y) - .6 : beside(p, o, j, last)]; })); } if (rows.length > 2) weave(rows, true); }
    }
    const X = zone.list.map(q => q.p.x), Y = zone.list.map(q => q.p.y); zone.box = [Math.min(...X) - R, Math.max(...X) + R, Math.min(...Y) - R, Math.max(...Y) + R]; zones.push(zone);
  }

  const find = (x, y) => { for (const q of zones) { const [a, b, c, d] = q.box; if (x < a || x > b || y < c || y > d) continue; let best = null, far = q.R * q.R; for (const e of q.list) { const l = (e.p.x - x) ** 2 + (e.p.y - y) ** 2; if (l < far) { far = l; best = e; } } if (!best) continue; const { p } = best, u = (x - p.x) * Math.cos(p.h) + (y - p.y) * Math.sin(p.h), o = (y - p.y) * Math.cos(p.h) - (x - p.x) * Math.sin(p.h); if (Math.abs(u) < 4 && Math.abs(o) < q.R - 1) return { ...best, o }; } return null; };
  // the open road near a tunnel: what lies over the tunnel is as far from the road as that is
  const hidden = zones.flatMap(q => q.list.filter(e => e.j < 0).map(e => e.p)), road = P.filter(p => !p.tunnel && hidden.some(q => Math.abs(q.x - p.x) < 110 && Math.abs(q.y - p.y) < 110));
  return {
    sheets, mouths,
    /** Height of the fine ground here, or far below everything where there is none. */
    z(x, y) { const q = zones.length && find(x, y); return q ? q.j < 0 ? above(q.p, q.o, q.k) : beside(q.p, q.o, q.j, q.last) : NONE; },
    /** Is this on top of a tunnel, well away from its mouths? */
    top(x, y) { const q = zones.length && find(x, y); return !!q && q.j < 0 && road.every(p => (p.x - x) ** 2 + (p.y - y) ** 2 > 900); },
    /** Distance to the road where it can be seen; d is the distance to the road at all. */
    away: (x, y, d) => (d > 46 || !hidden.some(p => (p.x - x) ** 2 + (p.y - y) ** 2 < 2500) ? d : road.reduce((m, p) => Math.min(m, Math.hypot(p.x - x, p.y - y)), 99)),
  };
}
