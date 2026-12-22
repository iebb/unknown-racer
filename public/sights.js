// Which sights a place gets and where they stand: iron towers, opera houses and temples in the towns, lighthouses, ruined abbeys and
// ski jumps in the country. They are placed last, into a town that is already built: a landmark takes a plot on a street or beside the
// lap and the few houses on it make way, so streets and all other buildings stay as they were. No rendering here; the models are in
// monuments.js and countrysights.js, and sightstage.js stands them on their plots.
import { Exact as Math, sq } from './exact.js';
import { rngFrom } from './generator.js';

/** w along the front, d deep, h high, metres. at: town, open (country) or both. home: the languages of the places that love it most;
 *  it can turn up anywhere. need: shore, hills or start (near the start line). far: how far from the lap it may stand and still be seen.
 *  like: a place gets only one of each such group. */
export const SIGHT = {
  lattice: { w: 46, d: 46, h: 118, at: 'town', home: 'fr jp es', far: 330, like: 'mast', name: 'Iron Tower' },
  telecom: { w: 36, d: 36, h: 146, at: 'town', home: 'de jp my', far: 330, like: 'mast', name: 'Telecom Tower' },
  arch: { w: 48, d: 48, h: 33, at: 'town', home: 'fr es it', far: 120, name: 'Triumphal Arch' },
  capitol: { w: 76, d: 46, h: 56, at: 'town', home: 'en es fr', far: 220, name: 'Parliament' },
  opera: { w: 50, d: 62, h: 36, at: 'town', home: 'fr it de', far: 130, name: 'Opera House' },
  glasshouse: { w: 74, d: 40, h: 23, at: 'town', home: 'en de fr', far: 110, name: 'Winter Garden' },
  campanile: { w: 54, d: 38, h: 46, at: 'town', home: 'it', far: 200, like: 'belfry', name: 'Leaning Tower' },
  concert: { w: 68, d: 46, h: 24, at: 'town', home: 'no jp de', far: 110, name: 'Concert Hall' },
  pagoda: { w: 48, d: 54, h: 38, at: 'both', home: 'jp my', far: 170, name: 'Pagoda' },
  mosque: { w: 58, d: 58, h: 50, at: 'town', home: 'my', far: 220, name: 'Mosque' },
  gallery: { w: 46, d: 38, h: 34, at: 'town', home: 'no de es', far: 130, name: 'Art Museum' },
  powerhouse: { w: 86, d: 48, h: 78, at: 'town', home: 'en de', far: 260, name: 'Old Power Station' },
  clocktower: { w: 28, d: 28, h: 66, at: 'town', home: 'en my fr', far: 230, like: 'belfry', name: 'Clock Tower' },
  lighthouse: { w: 30, d: 30, h: 34, at: 'both', home: 'no en fr es', far: 420, need: 'shore', name: 'Lighthouse' },
  abbey: { w: 62, d: 42, h: 24, at: 'open', home: 'en fr de', far: 130, name: 'Abbey Ruins' },
  aqueduct: { w: 112, d: 16, h: 27, at: 'open', home: 'es it fr', far: 170, name: 'Aqueduct' },
  monastery: { w: 76, d: 72, h: 42, at: 'open', home: 'it es fr', far: 220, name: 'Monastery' },
  chalk: { w: 98, d: 64, h: 20, at: 'open', home: 'en', far: 170, name: 'White Horse' },
  skijump: { w: 138, d: 36, h: 52, at: 'open', home: 'no de jp', far: 260, need: 'hills', name: 'Ski Jump' },
  terraces: { w: 88, d: 66, h: 20, at: 'open', home: 'jp my', far: 150, name: 'Rice Terraces' },
  museum: { w: 60, d: 44, h: 18, at: 'both', home: 'it en de', far: 110, need: 'start', name: 'Racing Museum' },
  observatory: { w: 60, d: 46, h: 22, at: 'open', home: 'es de it', far: 190, name: 'Star Observatory' },
  stave: { w: 38, d: 42, h: 28, at: 'both', home: 'no', far: 130, name: 'Stave Church' },
  pottery: { w: 58, d: 44, h: 22, at: 'open', home: 'en jp es', far: 130, name: 'Old Pottery' },
};
export const SIGHT_NAMES = Object.fromEntries(Object.entries(SIGHT).map(([k, s]) => [k, s.name]));

const TAU = Math.PI * 2;

/** Chooses the sights of a circuit and adds them to `marks`. `lots` loses the houses that stood on their plots, `cells` likewise. */
export function growSights({ c, box, marks, lots, cells, streets, decks, street, need, railGap, height, isCity, waterEdge: shoreline, inBox, beyond, airfield, urbanLap, corners, apart }) {
  const P = c.points, n = P.length, r = rngFrom('sights' + c.seed + c.world), hasOpen = P.some(p => p.place !== 'city'), old = marks.length, cityPts = P.filter(p => p.place === 'city'), openPts = P.filter(p => p.place !== 'city' && !p.sub);
  const hilly = Array.from({ length: 196 }, (_, k) => height(box.x0 + (k % 14 + .5) / 14 * (box.x1 - box.x0), box.y0 + (Math.floor(k / 14) + .5) / 14 * (box.y1 - box.y0)).z).some(z => z > (c.climb || 0) + 55);      // mountains, not just the lap's own hills
  const runway = marks.find(b => b.kind === 'airport'), some = P.filter((_, i) => i % 3 === 0), toLap = (x, y) => { let d = 1e18, q = null; for (const p of some) { const e = sq(p.x - x) + sq(p.y - y); if (e < d) { d = e; q = p; } } return [Math.sqrt(d), q]; };

  // the ground the circuit keeps for itself, on its left and on its right, as growTown reckons it
  const lap = P.filter(p => !(p.sub && p.bury)).map(p => { const own = Math.max(13, p.wl || 0, p.wr || 0, p.e || 0) + 4; return { x: p.x, y: p.y, co: Math.cos(p.h), si: Math.sin(p.h), l: Math.max(own, need(p, 1) + 2.5), r: Math.max(own, need(p, -1) + 2.5) }; });
  // Everything a plot must keep clear of. Returns the plot, or nothing.
  const plot = (kind, x, y, rot, urban) => {
    const s = SIGHT[kind], b = { kind, x, y, w: s.w, d: s.d, rot, tall: s.h }, co = Math.cos(rot), si = Math.sin(rot), at = (u, v) => [x + co * u - si * v, y + si * u + co * v], off = (px, py) => { const dx = px - x, dy = py - y; return Math.hypot(Math.max(0, Math.abs(dx * co + dy * si) - s.w / 2), Math.max(0, Math.abs(-dx * si + dy * co) - s.d / 2)); }; b.c = corners(b); b.R = Math.hypot(s.w, s.d) / 2;
    if (b.c.some(([u, v]) => !inBox(u, v, 14)) || marks.some((q, i) => { const e = Math.hypot(q.x - x, q.y - y); return i < old ? e < b.R + (q.R || 60) + 50 && !apart(b, q, urban ? -8 : -40) : e < 170; })) return;      // apart() lets things overlap by its last number, so a minus sign asks for room
    if (runway && s.h > 30) { const u = Math.abs(-(x - runway.x) * Math.sin(runway.rot) + (y - runway.y) * Math.cos(runway.rot)); if (u < 190) return; }      // not in the way of the planes
    // cheap tests first, and the corners and edges before the inside: most plots fail on a street that runs through them
    const gu = Math.ceil(s.w / 7), gv = Math.ceil(s.d / 7), road = urban ? 3.3 : 9, spots = []; if (street(x, y) < road || b.c.some(([u, v]) => street(u, v) < road)) return; for (let i = 0; i <= gu; i++) for (let j = 0; j <= gv; j++) spots.push([...at((i / gu - .5) * s.w, (j / gv - .5) * s.d), (i % gu ? 0 : 2) + (j % gv ? 0 : 2) + (i % 3 || j % 3 ? 0 : 1)]); spots.sort((p, q) => q[2] - p[2]);
    if (spots.some(([u, v]) => street(u, v) < road) || lap.some(p => { const m = (y - p.y) * p.co - (x - p.x) * p.si > 0 ? p.l : p.r; return Math.abs(p.x - x) < b.R + m && off(p.x, p.y) < m + (urban ? 0 : 6); }) || decks.some(d => d.pts.some(q => off(q[0], q[1]) < d.w / 2 + 4))) return;
    if (spots.some(([u, v], i) => railGap(u, v) < 15 || (i < 14 && isCity(u, v) !== urban) || (airfield && (airfield.far(u, v) < 34 || airfield.paved(u, v, 14))))) return;
    let lo = 1e9, hi = -1e9; for (const [u, v] of spots) { const e = height(u, v); lo = Math.min(lo, e.z); hi = Math.max(hi, e.z); if (e.water <= shoreline + 14 || hi - lo > (urban ? 3.4 : 5.5)) return; }
    b.z = hi; b.base = lo; return b;
  };
  const facing = (x, y, h) => { const [, q] = toLap(x, y); return q ? Math.atan2(q.y - y, q.x - x) + Math.PI / 2 + h : h; };       // +z of a model points to the map direction rot - 90 degrees

  let spent = 0; const budget = lots.length * .035;
  const place = (kind, urban) => {
    const s = SIGHT[kind], pts = s.need === 'start' ? P.filter(p => p.s < 420 || p.s > c.length - 420).filter(p => (p.place === 'city') === urban) : urban ? cityPts : openPts, off = (p, sd, o) => [p.x - Math.sin(p.h) * sd * o, p.y + Math.cos(p.h) * sd * o]; let best = null; if (!pts.length) return;
    for (let t = 0, seen = 0; t < (s.need === 'shore' ? 2600 : urban ? 2000 : 420) && seen < 16; t++) {
      let x, y, rot; const sd = r() < .5 ? 1 : -1;
      if (s.need === 'shore') { x = box.x0 + 30 + r() * (box.x1 - box.x0 - 60); y = box.y0 + 30 + r() * (box.y1 - box.y0 - 60); const b = beyond(x, y); if (b > -s.d / 2 - 14 || b < -s.d / 2 - 34) continue; rot = Math.atan2(beyond(x, y + 12) - beyond(x, y - 12), beyond(x + 12, y) - beyond(x - 12, y)) + Math.PI / 2; }
      else if (urban && t % 2 && streets.length) { const st = streets[Math.floor(r() * streets.length)], i = 1 + Math.floor(r() * (st.pts.length - 1)), a = st.pts[i - 1], b = st.pts[i]; if (st.wet[i]) continue; const h = Math.atan2(b[1] - a[1], b[0] - a[0]), o = sd * (st.w / 2 + 3.4 + s.d / 2); x = (a[0] + b[0]) / 2 - Math.sin(h) * o; y = (a[1] + b[1]) / 2 + Math.cos(h) * o; rot = h + (sd > 0 ? 0 : Math.PI); }
      else { const p = pts[Math.floor(r() * pts.length)], room = (urban ? 14 : sd > 0 ? p.rl + 9 : p.rr + 9) + 9 + s.d / 2, reach = s.far - 40; [x, y] = off(p, sd, room + r() * r() * reach); rot = urban || s.w > 100 ? p.h + (sd > 0 ? 0 : Math.PI) : facing(x, y, (r() - .5) * .5); }
      const b = plot(kind, x, y, rot, urban); if (!b) continue; const [d] = toLap(x, y); if (d > s.far + s.d / 2) continue; seen++;
      const gone = lots.filter(q => Math.abs(q.x - x) < b.R + 20 && Math.abs(q.y - y) < b.R + 20 && !apart(b, q, -1.5)); if (gone.some(q => q.shape !== undefined || q.pad) || (spent + gone.length > budget && gone.length > 2)) continue;
      // near enough to be seen, on level ground, and at the end of a street if there is one that leads up to its front
      let vista = 0; if (urban) for (const u of [18, 40, 62]) if (street(x + Math.sin(rot) * (s.d / 2 + u), y - Math.cos(rot) * (s.d / 2 + u)) < 0) vista++; const v = (vista === 3 ? 5 : 0) - gone.length * 1.1 - (b.z - b.base) * 1.4 - Math.abs(d - s.d / 2 - (s.h > 40 ? 70 : 30)) / (s.h > 40 ? 26 : 13) + r() * 3; if (!best || v > best.v) best = { v, b, gone };
    }
    if (!best) return; const { b, gone } = best; b.seed = r(); marks.push(b); spent += gone.length; if (gone.length) { const out = new Set(gone); let k = 0; for (const q of lots) if (!out.has(q)) lots[k++] = q; lots.length = k; for (const q of gone) { const l = cells.m.get(cells.key(q.x, q.y)); if (l) l.splice(l.indexOf(q), 1); } } return b;
  };

  // The first one drawn is close to the heart of the place, every third one comes from somewhere else altogether.
  const draw = (at, count) => {
    let pool = Object.keys(SIGHT).filter(k => { const s = SIGHT[k]; return (s.at === at || s.at === 'both') && !(s.need === 'shore' && !beyond) && !(s.need === 'hills' && !hilly) && !marks.some(b => b.kind === k); }); let got = 0;
    for (let k = 0; got < count && pool.length && k < count + 8; k++) { const own = q => SIGHT[q].home.split(' ').includes(c.tongue), odds = pool.map(q => (got % 3 === 2 ? (own(q) ? .2 : 1) : own(q) ? (got ? 3 : 9) : 1) * ({ shore: 4, hills: 2 }[SIGHT[q].need] || 1) * (SIGHT[q].at === 'both' ? .6 : 1) * (at === 'town' && SIGHT[q].w > 80 ? 2.6 : SIGHT[q].w > 48 ? 1.4 : SIGHT[q].w < 47 ? .7 : 1)); let u = r() * odds.reduce((a, b) => a + b, 0), i = 0; while (i < pool.length - 1 && (u -= odds[i]) > 0) i++; const kind = pool.splice(i, 1)[0], { like } = SIGHT[kind]; if (!place(kind, at === 'town')) continue; got++; if (like) pool = pool.filter(q => SIGHT[q].like !== like); }
  };
  if (urbanLap) draw('town', lots.length < 260 ? 2 : 3 + Math.min(3, Math.floor(lots.length / 800))); if (hasOpen && openPts.length > n * .12) draw('open', urbanLap ? 2 : 2 + (r() < .5 ? 1 : 0));
}
