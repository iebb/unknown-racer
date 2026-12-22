// Where the grandstands go: opposite the pits and outside the slow corners, never closer to any part of the lap than its
// own barrier. Plain geometry, so the tests can check every circuit.
import { Exact as Math } from './exact.js';

/** Footprint of one bay: half its length along the road, and how far it reaches in front of and behind its anchor. */
export const PLOT = { half: 15.4, front: 1, back: 12.4 };
/** Clear ground between a stand and the barrier of road sample o. Below zero they overlap. */
export function clearance(s, o) {
  const co = Math.cos(s.h), si = Math.sin(s.h), dx = o.x - s.x, dy = o.y - s.y, u = Math.abs(dx * co + dy * si) - PLOT.half, v = (-dx * si + dy * co) * s.side, gap = Math.hypot(Math.max(u, 0), Math.max(-PLOT.front - v, v - PLOT.back, 0));
  const cx = s.x - si * s.side * 5.7, cy = s.y + co * s.side * 5.7, left = (cy - o.y) * Math.cos(o.h) - (cx - o.x) * Math.sin(o.h) > 0;
  const own = o.pit && left === o.pit.off > 0 ? o.pit.edge : (left ? o.wl : o.wr) || 9; return gap - own;
}

export function placeStands(c, w) {
  const P = c.points, n = P.length, stands = [], wall = (p, s) => (s > 0 ? p.wl : p.wr);
  const put = (i, side, roof) => {
    const p = P[(i + n) % n]; if (p.bridge || p.tunnel || p.place === 'highway' || (p.pit && p.pit.off * side > 0)) return; const d = wall(p, side) + 3.4, at = o => [p.x - Math.sin(p.h) * o * side, p.y + Math.cos(p.h) * o * side], [x, y] = at(d), [mx, my] = at(d + 6), s = { x, y, mx, my, h: p.h, side, roof };
    const g = w.height(x, y), g2 = w.height(mx, my); if (g.water < 34 || g2.water < 34 || stands.some(q => Math.hypot(q.mx - mx, q.my - my) < 31) || w.lots.some(b => Math.hypot(b.x - mx, b.y - my) < 30) || !w.clear(mx, my, 9)) return;
    for (const o of P) if (Math.abs(o.x - x) < 220 && Math.abs(o.y - y) < 220 && !(o.sub && o.bury) && clearance(s, o) < 1.2) return;
    s.rot = side > 0 ? p.h + Math.PI : p.h; s.z = Math.max(g.z, Math.min(g2.z, g.z + 2.5), p.z - 1.6); stands.push(s);
  };
  for (const p of P) if (p.pit && p.pit.home && p.i % 2 === 0) put(p.i, -w.side, 1);
  for (const q of c.pieces) if (q.type === 'bend' && (Math.abs(q.ang) > 1.4 || q.src.chicane)) { const i = P.findIndex(p => p.piece === q.id), m = Math.round(q.len / 4); let made = 0; for (let k = -10; k < m + 10 && stands.length < 46 && made < 3; k += 2) { const was = stands.length; put(i + k, q.ang > 0 ? -1 : 1, Math.abs(q.ang) > 2.2); made += stands.length - was; } }
  return stands;
}
