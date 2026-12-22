// How wide the road is, metre by metre. Real circuits differ a lot, and one lap is not the same width all the way round:
//   any grid             15 m and at least that through the first corner: 12 m advised for a new permanent circuit, 3 m more at the start
//   dedicated circuit    built for racing with nothing in the way: a modern one 14 to 17 m, up to 21.5 m where a long straight ends in a
//                        slow corner and there should be room to pass, 16 to 19 m on the grid (Istanbul Park has 14 to 21.5 m); an older one
//                        11.5 to 14 m
//   parkland by a town   10.5 to 15 m
//   city streets         9 to 15 m from one street to the next; Baku has 13 m at most and 7.6 m below the old town's walls
//   highway              four lanes, 14.6 m
//   banked oval          16.5 m
//   airfield             a runway from edge to edge, 46 m of concrete, as in Cleveland; the perimeter road is 15 m as built in the war
// Everything that needs the edge of the road reads p.e, half the width at that sample. No drawing here.
import { Exact as Math } from './exact.js';
import { WIDTH, rngFrom } from './generator.js';
import { PLACES } from './settings.js';

const GRID = WIDTH / 2, clamp = (v, a, b) => Math.max(a, Math.min(b, v));

/** Sets p.e on every sample, c.grid (p.e beside the pits) and c.width = { min, max }. Places may change while the land is laid out, so world.js calls it twice; the pits get the same width both times. */
export function layWidth(c, airfield = null, most = 99) {
  const P = c.points, n = P.length, L = c.length, Q = c.pieces, m = Q.length, r = rngFrom('width' + c.seed + c.world), span = (a, b) => a + (b - a) * r(), own = Q.map(() => []); P.forEach(p => own[p.piece].push(p));
  const like = PLACES[c.setting] || {}, town = like.wide ? 14 + r() : like.narrow ? 12 + r() : [10.5, 11.5, 12, 13, 13.5, 14.5][Math.floor(r() * 6)], built = c.world === 'country' && !airfield, open = airfield ? span(13, 14.5) : c.style === 'classic' ? (built ? span(11.5, 14) : span(10.5, 12)) : c.style === 'tilke' ? (built ? span(14, 17) : span(13, 15)) : built ? span(13, 16) : span(11.5, 14), start = built ? GRID + (c.style === 'classic' ? .3 + .5 * r() : .6 + 1.4 * r()) : GRID, luck = r(), odd = Q.map(() => r() - .5);
  const place = q => own[q.id][0]?.place || q.place, base = Q.map((q, i) => { const at = place(q); return at === 'highway' ? 14.6 : at === 'oval' ? 16.5 : at === 'city' ? clamp(town + odd[i] * 2.6 + (q.type !== 'bend' && q.len > 520 ? 1.5 : 0), 9, 15) : clamp(open + odd[i] * 1.4, 10, built ? 18 : 15.5); });
  // a corner takes after the roads it joins; modern circuits open up the ones worth a pass
  const wide = Q.map((q, i) => { if (q.type !== 'bend') return base[i]; const a = (i + m - 1) % m, b = (i + 1) % m, slow = own[q.id].reduce((v, p) => Math.min(v, p.v), 99); return place(q) === 'oval' ? base[i] : (base[a] + base[b]) / 2 + (place(q) !== 'country' ? 0 : c.style === 'tilke' && Q[a].len > (built ? 340 : 420) && slow < 38 ? (built ? 4.5 : 2.5) : built && c.style !== 'classic' && Q[a].len > 340 && slow < 34 ? 2.5 : 0); });
  // the old town: two or three short streets in a row where only one car fits comfortably
  const inTown = Q.filter(q => place(q) === 'city').length; if (inTown > 8 && !like.wide && (like.narrow || luck < (c.world === 'street' ? .5 : .3))) {
    let best = null; for (let i = 3; i + 4 < m - 2; i++) { const run = [0, 1, 2, 3, 4].map(k => Q[i + k]); if (run[0].type === 'bend' || run.some(q => place(q) !== 'city' || q.len > 330)) continue; const v = run.reduce((a, q) => a + own[q.id].reduce((b, p) => b + p.v, 0) / (own[q.id].length || 1), 0); if (!best || v < best.v) best = { v, i }; }
    if (best) for (let k = 0; k < 5; k++) wide[best.i + k] = 7.8 + luck * 2; }
  const e = P.map(p => wide[p.piece] / 2);
  if (airfield) {
    // Along a runway, and in the corners at either end of it, the road reaches as far as there is concrete on both sides. A lap that only crosses a runway keeps its width.
    const down = P.map(p => airfield.runways.some(q => { const co = Math.cos(q.h), si = Math.sin(q.h); return Math.abs((p.x - q.x) * co + (p.y - q.y) * si) < q.len / 2 - 8 && Math.abs((p.y - q.y) * co - (p.x - q.x) * si) < q.w / 2 - 6 && Math.abs(Math.sin(p.h - q.h)) < .16; })), long = Q.map(q => own[q.id].filter(p => down[p.i]).length > 5);
    P.forEach((p, i) => { const k = p.piece, near = down[i] || (Q[k].type === 'bend' && (long[(k + m - 1) % m] || long[(k + 1) % m])); e[i] = airfield.onRun(p.x, p.y, -6) ? 8.5 : airfield.paved(p.x, p.y, -1) ? 7.5 : e[i]; if (!near || !airfield.onRun(p.x, p.y, -6)) return;
      const nx = -Math.sin(p.h), ny = Math.cos(p.h); let o = 6; while (o < 23 && airfield.paved(p.x + nx * o, p.y + ny * o) && airfield.paved(p.x - nx * o, p.y - ny * o)) o += .25; e[i] = Math.max(e[i], o - .65); });
    // where one wide road turns into another the inside of the bend is paved as well, as at any junction of a runway and a taxiway
    Q.forEach((q, k) => { if (q.type !== 'bend' || !own[q.id].length) return; const a = own[Q[(k + m - 1) % m].id].at(-1), b = own[Q[(k + 1) % m].id][0], w = a && b ? Math.min(e[a.i], e[b.i], 15) : 0; for (const p of own[q.id]) e[p.i] = Math.max(e[p.i], w); }); }

  // no wider than a corner or a neighbouring piece of track allows; the usual width always fits
  const bend = P.map((_, i) => { let k = 0; for (let j = -2; j <= 2; j++) k += Math.abs(P[(i + j + n) % n].k); return k / 5; }), fits = (i, v) => (v <= GRID ? v : Math.max(GRID, Math.min(v, .66 / Math.max(bend[i], 1e-6))));
  const home = Q[0], first = Q[1], last = Q[m - 1], at = p => ((p.s - home.s0 + 1.5 * L) % L + L) % L - L / 2, wideStart = airfield && e.filter((_, i) => P[i].piece === 0).sort((a, b) => a - b)[Math.floor(own[0].length / 2)] > 10, pits = P.map(p => (wideStart ? p.piece === 0 : at(p) > -last.len - 70 && at(p) < home.len + first.len + 84));
  let grid = airfield ? e.filter((_, i) => P[i].piece === 0).sort((a, b) => a - b)[Math.floor(own[0].length / 2)] : start; P.forEach((p, i) => { if (pits[i]) grid = Math.min(grid, fits(i, grid)); }); grid = Math.max(GRID, Math.min(grid, most)); c.grid = grid; c.wideStart = !!wideStart && grid > 10;
  // It changes by a metre of width in twenty metres of road; where a runway ends the concrete is there already and it goes faster.
  const step = airfield ? .7 : .1, spread = (a, f) => { for (let i = 0; i < 2 * n; i++) a[i % n] = f(a[i % n], a[(i + n - 1) % n]); for (let i = 2 * n; i > 0; i--) a[i % n] = f(a[i % n], a[(i + 1) % n]); };
  const least = pits.map(v => (v && !c.wideStart ? grid : 0)); spread(least, (a, b) => Math.max(a, b - step)); for (let i = 0; i < n; i++) e[i] = pits[i] ? (c.wideStart ? fits(i, grid) : grid) : fits(i, Math.max(e[i], least[i]));
  for (let i = 0; i < n; i++) if (e[i] > GRID && !pits[i]) for (let j = 0; j < n; j += 2) { const p = P[i], q = P[j], dx = Math.abs(p.x - q.x), dy = Math.abs(p.y - q.y); if (dx > 70 || dy > 70 || Math.abs(p.z - q.z) > 6) continue; const a = Math.abs(p.s - q.s); if (Math.min(a, L - a) > 64) e[i] = Math.max(GRID, Math.min(e[i], Math.hypot(dx, dy) / 2 - 2.6)); }
  spread(e, (a, b) => Math.min(a, b + step)); if (airfield) for (let t = 0; t < 10; t++) { const w = e.slice(); for (let i = 0; i < n; i++) if (!pits[i]) e[i] = Math.max(GRID, (w[(i + n - 1) % n] + 2 * w[i] + w[(i + 1) % n]) / 4); }      // the painted edge runs in long easy lines
  let lo = 99, hi = 0; P.forEach((p, i) => { p.e = e[i]; lo = Math.min(lo, e[i]); hi = Math.max(hi, e[i]); }); c.width = { min: 2 * lo, max: 2 * hi };
}
