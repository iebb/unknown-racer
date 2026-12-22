// Pit lanes, laid out the way real circuits do it. On Baku's, Monaco's, Singapore's and Las Vegas's drawings the lane is on the
// inside of the lap, peels off before the last corner where that corner allows it, and rejoins beyond turn 1 so that slow cars
// never cross the braking zone. Baku's leaves a flat-out straight through a flick that slows the cars down, and Monaco's garages
// stand between the straight and the lane with their backs to the race. No drawing here: the scene, the walls and the car use the plan.
import { Exact as Math } from './exact.js';
import { WIDTH } from './generator.js';

const HALF = 3.8;
export const PIT = { lane: 16.6, half: HALF, wall: WIDTH / 2 + 2.8, back: 21.8 };       // offsets from the centre line beside the garages where the road is 15 m wide; p.pit.back is the true one
export const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

/** Sets p.pit on every sample beside the lane and returns { side, style }. */
export function planPits(c, r) {
  // everything moves out with the edge of a wider road; HUG is tucked against the inside of a corner, ISLAND beyond Monaco's garages
  const E = c.grid, D = E - WIDTH / 2, LANE = PIT.lane + D, BACK = PIT.back + D, HUG = E + HALF + .6, ISLAND = 33.5 + D, IN = E - 4.3;
  const P = c.points, n = P.length, L = c.length, home = c.pieces[0], first = c.pieces[1], last = c.pieces.at(-1), after = c.pieces[2], before = c.pieces.at(-2), len = home.len, city = home.place === 'city';
  const at = p => ((p.s - home.s0 + 1.5 * L) % L + L) % L - L / 2, inner = c.turn < 0 || (c.crossings && r() < .5) ? -1 : 1, arc = (p, q) => { const d = Math.abs(p.s - q.s); return Math.min(d, L - d); };
  const own = q => P.filter(p => p.piece === q.id), dry = q => own(q).every(p => !p.span && !p.sub), keen = r(), wish = [r(), r(), r()];
  const holds = (q, s) => q.ang * s > .45 && q.ang * s < 2.4 && q.len < 170 && q.place !== 'oval' && dry(q) && own(q).every(p => p.k * s < 1 / (20.4 + D));

  // on a runway the road narrows towards the corners at either end: the lane leaves and joins where it still has its full width
  let lo = 0, hi = len; if (c.wideStart) { const full = own(home).filter(p => p.e > E - .6).map(at); lo = Math.max(0, Math.min(...full) - 8); hi = Math.min(len, Math.max(...full) + 8); }
  const plan = (side, inn, out, island, flick) => {
    if (c.wideStart && (inn || out)) return null;
    const target = island ? ISLAND : LANE, ease = island ? 92 : 56, H0 = Math.min(island ? 230 : 300, Math.max(170, len * .42)); let g0, g1, from, to;
    const lead = inn ? ease + 6 : (flick ? 164 : 78) + lo, tail = out ? ease + 8 : 78 + len - hi;
    if (out) { g1 = len - tail; g0 = Math.max(lead, g1 - H0); } else { g0 = lead; g1 = Math.min(len - tail - 12, g0 + H0); } if (g1 - g0 < 96) return null;
    from = inn ? -last.len - 62 : g0 - (flick ? 150 : 64); to = out ? len + first.len + 76 : g1 + 64;
    const off = u => {
      let o = inn ? IN + (HUG - IN) * smooth(from, from + 48, u) + (target - HUG) * smooth(5, g0 - 2, u) : IN + (target - IN) * smooth(from, from + 64, u);
      if (flick && u > from + 34 && u < from + 142) o += 3.1 * (1 - Math.cos((u - from - 34) / 108 * Math.PI * 2));       // out and back: nobody takes this flat out
      if (out) o += (HUG - target) * smooth(g1 + 2, len - 6, u) - (HUG - IN) * smooth(len + first.len + 10, to, u); else o -= (target - IN) * smooth(g1, to, u); return o; };
    const lane = P.filter(p => { const u = at(p); return u >= from && u <= to; }).sort((a, b) => at(a) - at(b)); if (lane.some(p => p.span || p.sub)) return null;
    const spot = (p, o) => [p.x - Math.sin(p.h) * side * o, p.y + Math.cos(p.h) * side * o], rest = p => P.filter(q => arc(p, q) > 70 + Math.abs(at(p) > len - 40 || at(p) < 40 ? 40 : 0) && Math.abs(q.x - p.x) < 150 && Math.abs(q.y - p.y) < 150);
    // the lane must fit, and what depth is left behind the garages is the paddock
    let yard = 46; for (let i = 0; i < lane.length; i += 3) { const p = lane[i], u = at(p), garages = u > g0 - 12 && u < g1 + 12, near = rest(p), o = off(u), [x, y] = spot(p, o); for (const q of near) if (Math.hypot(q.x - x, q.y - y) < HALF + q.e + 7) return null; if (!garages) continue;
      const back = (island ? o + HALF : BACK + 9.8) + 4; for (let d = 0; d <= yard; d += 4) { const [a, b] = spot(p, back + d); if (near.some(q => Math.hypot(q.x - a, q.y - b) < q.e + 17)) { yard = d - 4; break; } } if (yard < 0) return null; }
    return { side, g0, g1, from, to, off, target, island, inn, out, flick, lane, yard: yard < 10 ? 0 : yard };
  };

  // try the arrangement this circuit would most like, then plainer ones
  let best = null; const tries = []; for (const side of [inner, -inner]) {
    const inn = len < 980 && before.len + (c.pieces.length > 3 ? 0 : 0) >= 96 && before.place !== 'highway' && holds(last, side) && (city || wish[0] < .6), out = after.len >= 104 && after.place !== 'highway' && holds(first, side) && (city || wish[1] < .5), isle = city && keen < .3 && len > 430, fast = !inn && len > 640 && (city || wish[2] < .3);
    if (isle && (inn || out)) tries.push([side, inn, out, true, false]); if (inn && out) tries.push([side, true, true, false, false]); if (fast && out) tries.push([side, false, true, false, true]); if (inn || out) tries.push([side, inn, out, false, false]); if (fast) tries.push([side, false, false, false, true]);
  }
  const spa = -Math.sign(first.ang); if (!city && wish[1] > .55 && first.len < 230 && Math.abs(first.ang) > .5 && after.len > 130 && after.place !== 'highway' && !c.crossings && own(first).every(p => p.k * spa < 1 / 34 && P.every(q => arc(p, q) < 420 || Math.hypot(q.x - p.x, q.y - p.y) > 78))) tries.unshift([spa, false, true, false, false]);
  tries.sort((a, b) => (b[0] === inner) - (a[0] === inner)); tries.push([inner, false, false, false, false], [-inner, false, false, false, false]);
  for (const t of tries) if ((best = plan(...t))) break;
  if (!best && (c.wideStart || E > WIDTH / 2 + .01)) return null;      // world.js tries again with a narrower road
  if (!best) { const g0 = 78, g1 = Math.max(g0 + 60, Math.min(len - 90, g0 + 220)); best = { side: inner, g0, g1, from: 14, to: g1 + 64, target: LANE, yard: 0, off: u => IN + (LANE - IN) * (smooth(14, 78, u) - smooth(g1, g1 + 64, u)), lane: P.filter(p => { const u = at(p); return u >= 14 && u <= g1 + 64; }) }; }

  for (const p of P) p.pit = null; const { side, g0, g1, from, off, target, island } = best, q = best.lane.map(p => { const u = at(p), o = off(u); return { p, u, o, x: p.x - Math.sin(p.h) * side * o, y: p.y + Math.cos(p.h) * side * o }; });
  q.forEach(({ p, u, o }, i) => {
    const a = q[Math.max(0, i - 2)], b = q[Math.min(q.length - 1, i + 2)], m = q[i], bend = Math.atan2(Math.sin(Math.atan2(b.y - m.y, b.x - m.x) - Math.atan2(m.y - a.y, m.x - a.x)), Math.cos(Math.atan2(b.y - m.y, b.x - m.x) - Math.atan2(m.y - a.y, m.x - a.x))), k = a === m || b === m ? 0 : Math.abs(bend) / (Math.hypot(b.x - a.x, b.y - a.y) / 2 || 1);
    const gap = o - HALF - p.e, home = u >= g0 && u <= g1, wall = gap > 1.6;
    p.pit = { off: side * o, u: u - from, home, box: u > g0 + 12 && u < g1 - 12, full: Math.abs(o - target) < .05, wall, back: BACK, w: p.e + Math.min(2.8, gap * .55), f: island && wall ? Math.max(p.e + Math.min(2.8, gap * .55) + .3, o - HALF - 1.2) : 0, b: o + HALF + 1.4, island: !!island, v: Math.min(22.2, Math.sqrt(1.05 * 9.81 / Math.max(k, 1e-4))), yard: home ? best.yard : 0 };
    p.pit.edge = home ? (island ? p.pit.b + 2 : BACK + 10.5) + best.yard : p.pit.b + 1.6;       // how far out the pits claim the land
  });
  return { side, style: island ? 'island' : best.flick ? 'flick' : best.inn && best.out ? 'through' : best.inn ? 'early' : best.out ? 'late' : 'plain', yard: best.yard };
}
