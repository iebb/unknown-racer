// Everything around the road, decided without any rendering: terrain, river, bridges, tunnels, walls,
// pit lane, city lots. The 3D scene draws it and the drive mode collides with it.
import { Exact as Math, sq } from './exact.js';
import { WIDTH, rngFrom, townName, streetName } from './generator.js';
import { racingLine } from './line.js';
import { layKerbs } from './kerbs.js';
import { growTown } from './town.js';
import { layNetwork, layPiers, keepNetwork } from './network.js';
import { layTransit, nameStops } from './transit.js';
import { PIT, planPits, smooth } from './pits.js';
import { earthworks, survey } from './ground.js';
import { planPark } from './park.js';
import { planKarting } from './kart.js';
import { settleField } from './airfield.js';
import { layWidth } from './width.js';
import { layCountry } from './country.js';
import { layLanes, nameLanes } from './lanes.js';
import { planRivers, keepRiver } from './rivers.js';
import { planLake } from './lakes.js';
import { natureOf, styleOf } from './settings.js';
import { SIGHT_NAMES } from './sights.js';
export { PIT, smooth };

const E = WIDTH / 2, TAU = Math.PI * 2;

function hashPoints(P, C) {
  let a0 = 1e9, a1 = -1e9, b0 = 1e9, b1 = -1e9; for (const p of P) { const a = Math.floor(p.x / C), b = Math.floor(p.y / C); a0 = Math.min(a0, a); a1 = Math.max(a1, a); b0 = Math.min(b0, b); b1 = Math.max(b1, b); }
  const wide = Math.max(0, b1 - b0 + 1), g = Array(Math.max(0, a1 - a0 + 1) * wide).fill(null); for (const p of P) { const k = (Math.floor(p.x / C) - a0) * wide + Math.floor(p.y / C) - b0; g[k] ? g[k].push(p) : g[k] = [p]; }
  return (x, y, reach, fn) => { const a = Math.floor(x / C), b = Math.floor(y / C), i1 = Math.min(a + reach, a1), j0 = Math.max(b - reach, b0), j1 = Math.min(b + reach, b1); for (let i = Math.max(a - reach, a0); i <= i1; i++) for (let j = j0; j <= j1; j++) { const l = g[(i - a0) * wide + j - b0]; if (l) for (let k = 0; k < l.length; k++) fn(l[k]); } };
}
const cross = (a, b, c, d) => { const o = (p, q, r) => (q.x - p.x) * (r.y - p.y) - (q.y - p.y) * (r.x - p.x); return o(a, b, c) * o(a, b, d) < 0 && o(c, d, a) * o(c, d, b) < 0; };

// What stood around the first route. When somebody drags a corner the place stays as it was: the world of the new lap starts from this and only
// changes where the road went or came from. Kept per circuit; a link that opens with a moved corner has the first world worked out once, unseen.
const FIRST = new WeakMap();
export function buildWorld(c) {
  if (!c.plan) return build(c, null, {}); const note = q => { const now = {}, w = build(q, null, now); if (!FIRST.has(c.plan)) FIRST.set(c.plan, now); return w; };
  if (!c.moved) return note(c); if (!FIRST.has(c.plan)) { const h = c.plan.home; note({ ...h, points: h.points.map(p => ({ ...p })), pieces: h.pieces.map(q => ({ ...q })) }); } return build(c, FIRST.get(c.plan), {});
}
/** was: notes on the world of the first route, or null. now: where to write such notes down. */
function build(c, was, now) {
  const P = c.points, n = P.length, L = c.length, r = rngFrom('world' + c.seed + c.world), near = hashPoints(P, 50), CO = P.map(p => Math.cos(p.h)), SI = P.map(p => Math.sin(p.h));
  let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9; for (const p of P) { x0 = Math.min(x0, p.x); x1 = Math.max(x1, p.x); y0 = Math.min(y0, p.y); y1 = Math.max(y1, p.y); }
  const airfield = c.airfield ? settleField(c.airfield, P, rngFrom('airfield' + c.seed)) : null; if (airfield) { x0 = Math.min(x0, airfield.x0); x1 = Math.max(x1, airfield.x1); y0 = Math.min(y0, airfield.y0); y1 = Math.max(y1, airfield.y1); }
  if (was) { x0 = Math.min(x0, was.core.x0); x1 = Math.max(x1, was.core.x1); y0 = Math.min(y0, was.core.y0); y1 = Math.max(y1, was.core.y1); }
  const nature = natureOf(c), pad = c.strait ? 300 : c.land === 'isle' && !airfield ? 330 : airfield ? (c.land === 'alpine' ? 430 : 260) : c.world === 'country' ? 310 : 210, near0 = pad * .6, box = was ? { x0: Math.min(was.box.x0, x0 - near0), x1: Math.max(was.box.x1, x1 + near0), y0: Math.min(was.box.y0, y0 - near0), y1: Math.max(was.box.y1, y1 + near0) } : { x0: x0 - pad, x1: x1 + pad, y0: y0 - pad, y1: y1 + pad };
  P.forEach((p, i) => { p.i = i; p.place = c.pieces[p.piece].place; p.gz ??= p.z; p.rl = p.rr = 16; p.bury = false; });
  const hasTown = P.some(p => p.place === 'city'), partTown = hasTown && c.world !== 'street';

  // ---- pit lane, garages and paddock beside the start/finish straight
  layWidth(c, airfield); let plan0 = planPits(c, rngFrom('pits' + c.seed + c.world)), most = 99; if (!plan0) { most = 13; layWidth(c, airfield, most); plan0 = planPits(c, rngFrom('pits' + c.seed + c.world)); } if (!plan0) { most = 7.5; layWidth(c, airfield, most); plan0 = planPits(c, rngFrom('pits' + c.seed + c.world)); } const { side, style: pitStyle } = plan0, pitSide = (p, x, y) => p.pit && ((y - p.y) * Math.cos(p.h) - (x - p.x) * Math.sin(p.h)) * p.pit.off > 0;

  // ---- landform: a coast that hugs one flank of the lap, and/or mountains beyond the verge
  let form = c.strait ? 'bay' : airfield ? { coast: 'coast', bay: 'coast', islands: 'coast', river: 'river' }[c.land] || 'flat' : !c.land || c.land === 'any' ? (partTown ? 'river' : ['river', 'coast', 'alpine', 'river', 'coast'][Math.floor(r() * 5)]) : c.land, dirA = r() * TAU, dc = Math.cos(dirA), ds = Math.sin(dirA);
  const uv = (x, y) => [x * dc + y * ds, -x * ds + y * dc]; let shore = null;
  // some rivers are met where they reach the sea, and some coasts have a river running out into them; the delta is a tongue of new land
  let mouth = null, lobe = null; if (form === 'coast' || (form === 'river' && !partTown)) { if (rngFrom('delta' + c.seed + c.world)() < (form === 'river' ? .4 : .5)) mouth = form; if (mouth) form = 'coast'; }
  const wider = !mouth || was ? null : { x0: Math.min(0, dc) * 150, x1: Math.max(0, dc) * 150, y0: Math.min(0, ds) * 150, y1: Math.max(0, ds) * 150 }, stretch = s => { for (const k in wider || {}) box[k] += s * wider[k]; }; stretch(1);      // room for it out at sea
  const softAt = (x, y) => (!shore || c.strait ? 0 : still ? (isCity(x, y) ? 0 : 1) : hasTown ? (lobe ? Math.min(1, swellAt(x, y) / 45) : 0) : 1), swellAt = (x, y) => lobe.A / sq(1 + sq((uv(x, y)[1] - lobe.v) / lobe.S));
  if (form === 'coast') {
    const B = 20, m = new Map(), R = Math.ceil(Math.hypot(box.x1 - box.x0, box.y1 - box.y0) / B); let far = -1e9;
    for (const p of P) { const [u, v] = uv(p.x, p.y), k = Math.round(v / B), o = u + (p.pit ? Math.max(44, p.pit.edge + 10) : 27); far = Math.max(far, u); for (let j = -2; j <= 2; j++) m.set(k + j, Math.max(m.get(k + j) ?? -1e9, o)); }
    if (airfield) for (const [x, y] of airfield.rim) { const [u, v] = uv(x, y), k = Math.round(v / B); far = Math.max(far, u); for (let j = -3; j <= 3; j++) m.set(k + j, Math.max(m.get(k + j) ?? -1e9, u + 62)); }
    now.flank = { m: new Map(m), far }; if (was?.flank) { far = Math.max(far, was.flank.far); for (const [k, o] of was.flank.m) m.set(k, Math.max(m.get(k) ?? -1e9, o)); }      // land that was there stays
    // Follow the road only on its seaward flank; inlets deeper than this would strand the far side of the lap.
    let U = Array.from({ length: 2 * R + 1 }, (_, i) => Math.max(m.get(i - R) ?? -1e9, far - 330)); for (let q = 0; q < 4; q++) U = U.map((v, i) => Math.max(v, (U[Math.max(0, i - 1)] + 2 * v + U[Math.min(2 * R, i + 1)]) / 4));
    shore = v => { const f = Math.max(0, Math.min(2 * R - .001, v / B + R)), i = Math.floor(f); return U[i] + (U[i + 1] - U[i]) * (f - i) + 5 * Math.sin(v * .021) + 5 + (lobe ? lobe.A / sq(1 + sq((v - lobe.v) / lobe.S)) : 0); };
  }
  // a lake inside the lap, or a river round the island it stands on: see lakes.js
  let still = null; if ((form === 'lake' || form === 'isle') && (still = planLake({ P, box, kind: form, r: rngFrom('lake' + c.seed + c.world), roomy: c.world === 'street', spot: was?.pond, note: q => { now.pond = q; } }))) shore = () => 0; else if (form === 'lake' || form === 'isle') form = 'flat';
  // Water shaped by the lap. Between islands the shore keeps halfway between their roads, so crossings are short and square;
  // a bay fills the inside of the lap and opens to the sea under the one bridge over its mouth.
  let field = still, isle = () => 0, isles = 1; if (c.strait) {
    const { mode, W, runs, inward, mainland } = c.strait, G = 14, nx = Math.ceil((box.x1 - box.x0) / G) + 2, ny = Math.ceil((box.y1 - box.y0) / G) + 2, f = new Float32Array(nx * ny), own = new Uint8Array(nx * ny), M = runs.length, p0 = r() * TAU, land0 = Math.floor(r() * M), arc = runs.map(() => []);
    { const wet = new Set(runs.flatMap(q => Array.from({ length: q.k }, (_, j) => (q.i + j) % n))); let j = 0; for (let u = 0; u < n; u++) { const i = (runs[0].i + u) % n; while (j + 1 < M && (i - runs[0].i + n) % n >= (runs[j + 1].i - runs[0].i + n) % n) j++; if (!wet.has(i)) { P[i].isle = j; if (u % 2 === 0) arc[j].push(P[i]); } else P[i].isle = -1; } }
    // where the lap crosses a line of cells, so that being inside it is a matter of counting
    const across = y => { const l = []; for (let i = 0, j = n - 2; i < n; j = i, i += 2) { const p = P[i], q = P[j]; if (p.y > y !== q.y > y) l.push((q.x - p.x) * (y - p.y) / (q.y - p.y) + p.x); } return l; }, mid = P[(runs[0].i + (runs[0].k >> 1)) % n], co = Math.cos(mid.h), si = Math.sin(mid.h), skirt = arc.map(() => 120 + r() * 60);
    const arcs = arc.map(a => Float64Array.from(a.flatMap(p => [p.x, p.y]))); for (let j = 0, k = 0; j < ny; j++) { const row = across(box.y0 + j * G); for (let i = 0; i < nx; i++, k++) {
      const x = box.x0 + i * G, y = box.y0 + j * G, wob = 12 * Math.sin(x * .013 + p0) * Math.cos(y * .011 - p0) + 6 * Math.sin((x - y) * .031 + p0), d = arcs.map(a => { let m = 1e18; for (let q = 0; q < a.length; q += 2) { const u = a[q] - x, v = a[q + 1] - y, e = u * u + v * v; if (e < m) m = e; } return Math.sqrt(m); }); let a = 0; for (let q = 1; q < M; q++) if (d[q] < d[a]) a = q; own[k] = a; let inner = false; for (const v of row) if (x < v) inner = !inner;
      if (mode === 'bay') { const t = Math.abs((x - mid.x) * co + (y - mid.y) * si), v = (-(x - mid.x) * si + (y - mid.y) * co) * inward, e = Math.abs(v), mouth = W / 2 + Math.max(0, e - 12) * .5 - t, near2 = t < W / 2 && e < 60 ? 1e9 : d[0] - 46; let b = inner === v > 0 || e < 14 ? Math.min(mouth, near2) : -200; if (inner) b = Math.max(b, d[0] - 125); f[k] = b + (e < 40 ? wob * .2 : wob); }
      else { let d2 = 1e9; for (let q = 0; q < M; q++) if (q !== a) d2 = Math.min(d2, d[q]); let b = W / 2 - (d2 - d[a]) / 2; if (b < 0) b *= 1.7; b += wob * Math.min(1, d[a] / 120) * .5; if (!(mainland && a === land0 && !inner)) b = Math.max(b, d[a] - skirt[a] * (inner ? .75 : 1) + wob); f[k] = b; }
    } }
    if (mode === 'bay') { // only water that reaches the bridge belongs to the bay
      const k0 = Math.round((mid.y - box.y0) / G) * nx + Math.round((mid.x - box.x0) / G), seen = new Uint8Array(nx * ny), todo = [k0]; seen[k0] = 1; while (todo.length) { const k = todo.pop(), i = k % nx; for (const q of [i ? k - 1 : -1, i < nx - 1 ? k + 1 : -1, k - nx, k + nx]) if (q >= 0 && q < f.length && !seen[q] && f[q] > 0) { seen[q] = 1; todo.push(q); } } for (let k = 0; k < f.length; k++) if (f[k] > 0 && !seen[k]) f[k] = -40;
    }
    for (let t = 0; t < 2; t++) { const g = f.slice(); for (let j = 1; j < ny - 1; j++) for (let i = 1; i < nx - 1; i++) { const k = j * nx + i; f[k] = (4 * g[k] + g[k - 1] + g[k + 1] + g[k - nx] + g[k + nx]) / 8; } }
    field = (x, y) => { const u = Math.max(0, Math.min(nx - 1.001, (x - box.x0) / G)), v = Math.max(0, Math.min(ny - 1.001, (y - box.y0) / G)), i = Math.floor(u), j = Math.floor(v), s = u - i, t = v - j, k = j * nx + i; return (f[k] * (1 - s) + f[k + 1] * s) * (1 - t) + (f[k + nx] * (1 - s) + f[k + nx + 1] * s) * t; }; shore = () => 0; isles = M;
    isle = (x, y) => own[Math.max(0, Math.min(ny - 1, Math.round((y - box.y0) / G))) * nx + Math.max(0, Math.min(nx - 1, Math.round((x - box.x0) / G)))];
  }
  const sea = -4.5, beyond = field || ((x, y) => { const [u, v] = uv(x, y); return u - shore(v); });       // road height 0 is the lap's lowest point
  const hills = airfield && c.land === 'alpine' && form === 'flat';      // an airfield is always level: its mountains stand round the horizon
  const ridge = (x, y) => { const a = Math.sin(x * .0061 + dirA * 3) + Math.sin(y * .0073 - dirA * 5) + .6 * Math.sin((x + y) * .013) + .35 * Math.sin((x - y) * .031 + dirA); return Math.max(0, .45 + a * .3) * (form === 'alpine' ? 125 : !hills ? 0 : 95 * smooth(230, 420, Math.hypot(Math.max(x0 - x, 0, x - x1), Math.max(y0 - y, 0, y - y1)))); };

  // ---- where the town ends: at the river or the strait when there is one, otherwise where the country roads begin
  let bank = null; const cityPts = P.filter((p, i) => i % 3 === 0 && p.place === 'city'), openPts = P.filter((p, i) => i % 3 === 0 && p.place === 'country'); now.towns = cityPts.map(p => ({ x: p.x, y: p.y })); now.rural = openPts.map(p => ({ x: p.x, y: p.y })); if (was) { cityPts.push(...was.towns); openPts.push(...was.rural); }
  // Squared distance to the closest of many points: looks ring by ring through square bins and stops when no closer one can follow.
  const BIN = 120, gather = l => { const m = new Map(); for (const p of l) { const k = Math.floor(p.x / BIN) * 65536 + Math.floor(p.y / BIN); m.has(k) ? m.get(k).push(p) : m.set(k, [p]); } return { m, l }; }; let cityBins = null, openBins = null;
  const nearest = (g, x, y) => { let d = 1e18; if (g.l.length < 60) { for (const p of g.l) d = Math.min(d, sq(p.x - x) + sq(p.y - y)); return d; } const a = Math.floor(x / BIN), b = Math.floor(y / BIN); for (let k = 0; k < 60; k++) { if (k > 1 && d <= sq((k - 1) * BIN)) return d; for (let i = -k; i <= k; i++) for (let j = -k; j <= k; j += Math.abs(i) === k ? 1 : 2 * k || 1) for (const p of g.m.get((a + i) * 65536 + b + j) || []) d = Math.min(d, sq(p.x - x) + sq(p.y - y)); } return d; };
  let islands = null; const isCity = (x, y) => { if (!hasTown || (islands && islands(x, y))) return false; if (!partTown) return true; if (bank) return bank(x, y) > 0; return nearest(cityBins ||= gather(cityPts), x, y) < nearest(openBins ||= gather(openPts), x, y); };
  // The town keeps to one bank: street pieces on it stay streets, everything over the water is countryside.
  const settleBank = f => { let k = 0; for (const p of cityPts) k += Math.sign(f(p.x, p.y)); const sg = k < 0 ? -1 : 1; bank = (x, y) => sg * f(x, y); for (const p of P) { const q = c.pieces[p.piece]; if (q.start || p.place === 'oval' || p.place === 'highway') continue; const m = P[Math.floor(((q.s0 + q.len / 2) % L) / L * n) % n]; p.place = bank(m.x, m.y) > 0 ? 'city' : 'country'; } };
  if (partTown && isles > 1) {                            // whole islands are town or country
    const score = Array(isles).fill(0), all = Array(isles).fill(0); for (const p of P) if (p.isle >= 0) { all[p.isle]++; score[p.isle] += p.place === 'city'; } const share = score.map((v, i) => v / (all[i] || 1)), top = share.indexOf(Math.max(...share)), urban = share.map((v, i) => i === top || v > .34); bank = (x, y) => (urban[isle(x, y)] ? 1 : -1);
    for (const p of P) { const q = c.pieces[p.piece]; if (q.start || p.place === 'oval' || p.place === 'highway' || p.isle < 0) continue; p.place = urban[p.isle] ? 'city' : 'country'; }
  }

  // ---- spurs: ridges that run down from the hills and really do stand in the way of the road, so it goes through them
  const spurs = [], spurAt = (x, y) => { let z = 0; for (const q of spurs) { const dx = x - q.x, dy = y - q.y, a = Math.abs(dx * q.c + dy * q.s), b = (-dx * q.s + dy * q.c) * q.out; if (a > 95 || b < -80 || b > 260) continue; z = Math.max(z, q.H * (1 - smooth(22, 92, a)) * (b > 0 ? (1 + .5 * smooth(0, 90, b)) * (1 - smooth(130, 255, b)) : 1 - smooth(16, 78, -b)) + (b > -60 ? Math.sin(x * .09) * Math.cos(y * .08) * 1.2 : 0) * (1 - smooth(22, 92, a))); } return z; };
  { const odds = { alpine: 1, coast: .7, river: .3, bay: .3, flat: 0 }[form] ?? .3, wish = new Set(c.pieces.filter(q => /tunnel/i.test(q.name)).map(q => q.id)); let best = null; for (let i = 0; i < n; i += 3) { const p = P[i]; if (p.place === 'city' || p.place === 'oval' || p.pit || p.piece === 0 || p.sub || p.span) continue;
      let ok = true, bend = 0; for (let j = -26; j <= 26 && ok; j++) { const q = P[(i + j + n) % n]; if (q.pit || q.place === 'city' || q.sub || q.span || q.piece === 0) ok = false; if (Math.abs(j) < 13) bend = Math.max(bend, Math.abs(q.k)); } if (!ok || bend > 1 / 110) continue;
      for (const out of [1, -1]) { const x = p.x, y = p.y, C2 = Math.cos(p.h), S2 = Math.sin(p.h); let clear = true; for (let k = 0; k < n && clear; k += 3) { const q = P[k], d = Math.abs(q.s - p.s); if (Math.min(d, L - d) < 130) continue; const u = (q.x - x) * C2 + (q.y - y) * S2, v = (-(q.x - x) * S2 + (q.y - y) * C2) * out; if (Math.abs(u) < 125 && v > -115 && v < 285) clear = false; } if (!clear) continue; const v = (wish.has(p.piece) ? 5 : 0) + r() + (shore ? (beyond(x - S2 * out * 60, y + C2 * out * 60) > -10 ? -2 : 1) : 0); if (!best || v > best.v) best = { v, x, y, c: C2, s: S2, out, H: 21 + r() * 8 + p.gz * 0 }; } }
    if (was) { const q = was.spur, me = q && P.find(p => Math.hypot(p.x - q.x, p.y - q.y) < 2.5 && Math.abs(Math.sin(p.h) * q.c - Math.cos(p.h) * q.s) < .05); if (q && P.every(p => { if (me) { const d = Math.abs(p.s - me.s); if (Math.min(d, L - d) < 130) return true; } const dx = p.x - q.x, dy = p.y - q.y, u = dx * q.c + dy * q.s, v = (-dx * q.s + dy * q.c) * q.out; return Math.abs(u) >= 125 || v <= -115 || v >= 285; })) spurs.push(q); }      // the hill stays unless the road now runs along it
    else if (best && !airfield && (best.v > 4 || r() < odds)) spurs.push(best); now.spur = spurs[0] || null; }

  // dunes and hummocks: ridges with a sharp crest, laid along the wind, growing with the distance from the road
  const hump = (x, y, d) => { if (!nature.bumps || d < 30) return 0; const [A, W] = nature.bumps, k = TAU / W, a = Math.sin((x * dc + y * ds) * k + 1.4 * Math.sin((y * dc - x * ds) * k * .45 + dirA)), b = Math.sin((x * ds - y * dc) * k * .7 + 2 * Math.sin((x * dc + y * ds) * k * .3)); return A * smooth(30, 120, d) * (1.7 * sq(1 - Math.abs(a)) * (.65 + .35 * b) - .45); };
  // ---- terrain without water
  const land = (x, y, raw) => {
    let W = 0, H = 0, d2 = 1e9, cap = 1e9, who = null;
    near(x, y, 3, p => { const q = sq(p.x - x) + sq(p.y - y), w = 1 / sq(q + 40); W += w; H += w * p.gz; if (q < d2) { d2 = q; who = p; }
      if (raw || q >= sq(p.pit ? Math.max(32, p.pit.edge + 4) : 8 + Math.max(p.rl, p.rr))) return;      // most points are too far away to care on which side of them this is
      const reach = p.pit ? (pitSide(p, x, y) ? Math.max(32, p.pit.edge + 4) : 32) : 8 + ((y - p.y) * CO[p.i] - (x - p.x) * SI[p.i] > 0 ? p.rl : p.rr); if (q < reach * reach) cap = Math.min(cap, p.z - .95); });
    // An airfield is level from fence to fence; the country only starts to roll some way outside it.
    if (airfield) { const f = airfield.far(x, y); return { z: -.1 + smooth(90, 420, f) * (5 * Math.sin(x * .0041 + dirA) + 4 * Math.sin(y * .0047 - dirA) + 2.5 * Math.sin((x + y) * .009)) + ridge(x, y) * smooth(60, 300, f), d: W ? Math.sqrt(d2) : 200, city: 0 }; }
    if (who?.bury) cap = 1e9; const wild = c.base(x, y); const city = isCity(x, y) ? 1 : 0; if (!W) return { z: wild + hump(x, y, 200) * (1 - city) + ridge(x, y) * (1 - city * .97) + spurAt(x, y), d: 200, city };
    const d = Math.sqrt(d2), t = smooth(30, 145, d); return { z: Math.min(cap, (H / W - 1.1) * (1 - t) + (wild + hump(x, y, d) * (1 - city)) * t + ridge(x, y) * smooth(42, 190, d) * (1 - city * .97) + spurAt(x, y)), d, city };
  };

  // ---- rivers: see rivers.js. Every channel has its own width, so `water` is measured from the nearest bank and then put on the
  // same scale as before: below river.width / 2 is water, anything above that is metres of dry land.
  const rad = Math.hypot(box.x1 - box.x0, box.y1 - box.y0) / 2, plan = coast => planRivers({ c, r: rngFrom('river' + c.seed + c.world), box, land, near, airfield, towns: cityPts, rural: openPts, partTown, coast, was: was?.river }); let river = null;
  if (mouth) { river = was && !was.river?.lobe ? null : plan({ dir: dirA, sea, beyond }); if (river) { lobe = river.lobe; islands = river.islands; } else { stretch(-1); if (mouth === 'river') { shore = null; form = 'river'; } } }
  if (!river && (!was || was.river) && (form === 'river' || form === 'alpine')) river = plan(null);
  if (river?.sideOf && partTown) settleBank(river.sideOf); now.river = river && keepRiver(river); now.box = { ...box }; now.core = { x0, x1, y0, y1 };
  const wet = river && hashPoints(river.arms.flat(), 60), edge = river ? river.width / 2 : 0;
  const foot = d => (d <= 0 ? 0 : d < 36 ? d * d / 72 : d - 18);
  const works = earthworks(box); let tilt = null; const height = (x, y, raw) => { const e = height0(x, y, raw); if (tilt && !raw) e.z = tilt(x, y, e); return e; };       // country roads shape the ground they lie on
  const height0 = (x, y, raw) => works.shape(x, y, bare(x, y, raw)), bare = (x, y, raw) => {
    const e = land(x, y, raw); e.water = 200;
    if (shore) { const b = beyond(x, y), g = lobe ? swellAt(x, y) : 0, soft = softAt(x, y), in2 = Math.max(0, -b), t = Math.min(1, g / 45); e.water = edge + in2; if (g > 1) e.z = Math.min(e.z, sea + 1.5 + .5 * Math.sin(x * .05) * Math.sin(y * .043) + foot(in2 - g) * (2.1 - 1.3 * t));
      // a wild shore slopes gently into the water; in towns, bays and harbours it drops off at once
      const hard = -3 - Math.max(0, b) * .05 + in2 * 2.1, s1 = .34 - .18 * t, beach = b > 0 ? Math.max(-b * s1, -3 - b * .05) : in2 < 14 ? in2 * s1 : 14 * s1 + (in2 - 14) * 3; e.z = Math.min(e.z, sea + hard + (beach - hard) * soft); }
    if (!wet) return e; let W = 0, Z = 0, d = 1e9; wet(x, y, 2, q => { const a = sq(q.x - x) + sq(q.y - y), w = 1 / sq(a + 20); W += w; Z += w * q.z; d = Math.min(d, Math.sqrt(a) - q.w); });
    if (W) { d = Math.max(-edge, d - 2); e.water = Math.min(e.water, edge + d); e.z = Math.min(e.z, Z / W - 2.6 + Math.max(0, d) * .62); } return e;
  };
  /** height(x, y).water for a tenth of the work: how far the water is, without asking how high the land lies. */
  height.water = (x, y) => { const v = shore ? edge + Math.max(0, -beyond(x, y)) : 200; if (!wet) return v; let d = 1e9; wet(x, y, 2, q => { d = Math.min(d, Math.sqrt(sq(q.x - x) + sq(q.y - y)) - q.w); }); return d < 1e9 ? Math.min(v, edge + Math.max(-edge, d - 2)) : v; };

  // ---- bridges wherever the ground falls away; tunnels where the road dives under itself or a name asks for one
  for (const p of P) { const nx = -Math.sin(p.h) * 8, ny = Math.cos(p.h) * 8; p.drop = p.z - Math.min(height(p.x, p.y).z, height(p.x + nx, p.y + ny).z, height(p.x - nx, p.y - ny).z); p.bridge = false; p.tunnel = false; }
  for (let i = 0; i < n; i++) if (P[i].drop > 3 && !P[i].pit) for (let j = -2; j <= 2; j++) P[(i + j + n) % n].bridge = true;
  const cover = (i, reach, open = 0) => P.forEach(p => { const d = Math.abs(p.s - P[i].s); if (Math.min(d, L - d) < reach && !p.pit && !p.bridge) { p.tunnel = true; p.open = open; } });
  for (const p of P) p.palace = false;
  c.levels.forEach(l => P.forEach(p => { const d = Math.abs(p.s - P[l.over].s); if (Math.min(d, L - d) < 26) p.bridge = true; }));
  // Tunnels exist only where something stands over the road: a hillside, the sea bed, or one enormous building.
  for (const p of P) if (p.sub ? p.z < sea + .6 : spurs.length && !p.bridge && !p.pit && spurAt(p.x, p.y) > 6 && height(p.x, p.y, true).z > p.z + 8.6) { p.tunnel = true; p.open = 0; }
  if (hasTown) { let best = null; if (!was) for (const p of P) { if (p.i % 3 || p.place !== 'city') continue; let ok = true, bend = 0; for (let j = -17; j <= 17 && ok; j++) { const q = P[(p.i + j + n) % n]; if (q.place !== 'city' || q.pit || q.bridge || q.tunnel || q.sub || q.span || q.piece === 0) ok = false; bend += Math.abs(q.k); } if (!ok || bend > .22) continue; near(p.x, p.y, 2, q => { const d = Math.abs(p.s - q.s); if (Math.min(d, L - d) > 90 && Math.hypot(p.x - q.x, p.y - q.y) < (q.pit ? 96 : 68)) ok = false; }); if (!ok) continue; const v = r() - bend * 6 + (/tunnel/i.test(c.pieces[p.piece].name) ? 5 : 0) + (shore ? Math.max(-1.5, beyond(p.x, p.y) / 90) * 2 : 0); if (!best || v > best.v) best = { v, i: p.i }; }
    if (was) { best = was.palace && [P.find(p => p.place === 'city' && Math.hypot(p.x - was.palace.x, p.y - was.palace.y) < 2.5 && Math.abs(Math.sin(p.h - was.palace.h)) < .05)].filter(p => p && Array.from({ length: 35 }, (_, j) => P[(p.i + j - 17 + n) % n]).every(q => q.place === 'city' && !q.pit && !q.bridge && !q.tunnel && !q.sub && !q.span && q.piece !== 0)).map(p => ({ v: 9, i: p.i }))[0]; }
    if (best && (best.v > 3 || r() < .62)) { now.palace = { x: P[best.i].x, y: P[best.i].y, h: P[best.i].h }; let open = 0; if (shore) { const p = P[best.i], f = s => beyond(p.x - Math.sin(p.h) * 30 * s, p.y + Math.cos(p.h) * 30 * s), a = f(1), b = f(-1); if (Math.max(a, b) > -45) open = a > b ? 1 : -1; } cover(best.i, 47, open); for (const p of P) { const d = Math.abs(p.s - P[best.i].s); if (Math.min(d, L - d) < 47 && p.tunnel) p.palace = true; } } }
  // a covered road needs headroom from anything passing above it
  for (const p of P) if (p.tunnel) near(p.x, p.y, 1, q => { const d = Math.abs(p.s - q.s); if (Math.min(d, L - d) > 64 && Math.hypot(p.x - q.x, p.y - q.y) < 22 && q.z - p.z < 8.6 && q.z - p.z > -6) p.tunnel = p.palace = false; });

  // Deep under a hill or the sea bed the land closes over the road again; near the mouths it stays open for the portal.
  for (const p of P) if (p.tunnel && !p.palace) { let deep = true; for (let j = -4; j <= 4; j++) { const q = P[(p.i + j + n) % n]; if (!q.tunnel || q.palace) deep = false; } p.bury = deep && [-11, 0, 11].every(o => height(p.x - Math.sin(p.h) * o, p.y + Math.cos(p.h) * o, true).z > p.z + 7.7); }

  // ---- barriers. Tight between buildings and on structures. In the country they stand back behind run-off that grows with
  // the speed a car carries into the corner: 12 m or so at a slow one, up to 70 m where a long straight ends.
  layWidth(c, airfield, most); const reach = (p, s, o) => (p.k * s > 1e-4 ? Math.min(o, Math.max(.86 / Math.abs(p.k), Math.min(p.e + .25, .95 / Math.abs(p.k)))) : o), room = P.map(() => [999, 999]), want = P.map(p => { const g = p.piece === 0 ? 9 : p.v > 62 ? 12 + Math.min(10, (p.v - 62) * .5) : 12; return [g, g]; });
  for (let i = 0; i < n; i++) for (let j = 0; j < n; j += 2) { const p = P[i], q = P[j], dx = q.x - p.x, dy = q.y - p.y; if (Math.abs(dx) > 170 || Math.abs(dy) > 170 || Math.abs(p.z - q.z) > 6) continue; const a = Math.abs(p.s - q.s); if (Math.min(a, L - a) < 64) continue; const d = Math.hypot(dx, dy) / 2 - 1.3, k = -dx * SI[i] + dy * CO[i] > 0 ? 0 : 1; room[i][k] = Math.min(room[i][k], d); }
  for (const q of c.pieces) { if (q.type !== 'bend' || q.place === 'oval') continue; const own = P.filter(p => p.piece === q.id); let v0 = 0, v1 = 99; for (let j = -45; j < 0; j++) v0 = Math.max(v0, P[(own[0].i + j + n) % n].v); for (const p of own) v1 = Math.min(v1, p.v);
    const deep = Math.max(13, Math.min(70, 11 + (v0 * v0 - .62 * v1 * v1) / 118)); for (let j = -5; j < own.length + 8; j++) { const p = P[(own[0].i + j + n) % n], t = own[Math.max(0, Math.min(own.length - 1, j))], side2 = Math.abs(t.k) > 1e-4 ? t.k : q.ang; if (p.piece === 0 && p.pit) continue; const k = side2 > 0 ? 1 : 0; want[p.i][k] = Math.max(want[p.i][k], deep); } }
  P.forEach((p, i) => {
    const hard = p.bridge || p.tunnel, gap = p.tunnel ? 1.3 : p.bridge ? 1.7 : p.place === 'highway' ? 4 : p.place === 'city' ? 3 : 0;
    p.armco = !hard && (p.place === 'country' || p.place === 'highway' || p.place === 'oval'); p.gap = gap || 12; p.room = room[i];
    ['wl', 'wr'].forEach((k, q) => { const sg = q ? -1 : 1; let o = p.e + (gap || want[i][q]);
      if (!gap) for (let u = 18; u < o + 6; u += 5) { const e = height(p.x - Math.sin(p.h) * u * sg, p.y + Math.cos(p.h) * u * sg, true); if (e.water < edge + 7 || e.z > p.z + 9 || e.z < p.z - 8 || e.city) { o = Math.min(o, Math.max(p.e + 8, u - 7)); break; } }      // no run-off into the sea, a cliff or a street
      p[k] = Math.max(p.e + .9, Math.min(o, room[i][q])); });
    if (p.place === 'oval' && !hard) { const k = p.k > 0 ? 'wr' : 'wl'; p[k] = Math.min(p[k], p.e + 1.6); }      // racing wall right at the top of the banking
  });
  const flare = p => (p.armco && p.place === 'country' ? 1.9 : .8);
  for (const k of ['wl', 'wr']) for (let t = 0; t < 2; t++) { for (let i = 0; i < 2 * n; i++) P[i % n][k] = Math.min(P[i % n][k], P[(i + n - 1) % n][k] + flare(P[i % n])); for (let i = 2 * n; i > 0; i--) P[i % n][k] = Math.min(P[i % n][k], P[(i + 1) % n][k] + flare(P[i % n])); }    // no sudden steps
  // Barriers are set out in long easy lines. Short notches outward are skipped and the rest is averaged over what is free on
  // either side, so the line never leaves the room there is.
  { const span = (a, m, up) => a.map((v, i) => { for (let j = -m; j <= m; j++) { const o = a[(i + j + n) % n]; if (up ? o > v : o < v) v = o; } return v; });
    ['wl', 'wr'].forEach((k, q) => { const f = P.map(p => reach(p, q ? -1 : 1, p[k])), g = span(span(span(f, 7, false), 7, true), 3, false); P.forEach((p, i) => { if (!p.armco || p.place === 'oval') return; let t = 0; for (let j = -3; j <= 3; j++) t += g[(i + j + n) % n]; p[k] = Math.max(p.e + .9, t / 7); }); }); }
  for (const p of P) {
    p.wl = reach(p, 1, p.wl); p.wr = reach(p, -1, p.wr); const country = !p.bridge && !p.tunnel && p.place === 'country' && !p.pit && Math.abs(p.k) > 1 / 420;
    p.run = country && c.style === 'tilke' ? -Math.sign(p.k) : 0; p.gravel = country && c.style !== 'tilke' ? -Math.sign(p.k) : 0; if (!p.tunnel) p.open = 0;
    p.rl = Math.max(16, p.wl); p.rr = Math.max(16, p.wr); if (p.pit) { if (side > 0) p.wl = 0; else p.wr = 0; }
  }

  // Sand traps reach a little before and after the bend and taper in width. Modern layouts pave the first metres.
  { const t = P.map(p => p.gravel || p.run), a = P.map((_, i) => { let v = 0; for (let j = -9; j <= 9; j++) v += t[(i + j + n) % n]; return Math.max(-1, Math.min(1, v / 9)); });
    P.forEach((p, i) => { const s = Math.sign(a[i]), wall = s > 0 ? p.wl : p.wr, f = Math.min(1, Math.abs(a[i]) * 1.4), open = s && !p.bridge && !p.tunnel && !p.pit && p.place === 'country', deep = wall - p.e; p.pave = open && c.style === 'tilke' ? { s, to: p.e + deep * .46 * f } : null;
      const from = p.pave ? p.pave.to + .6 : p.e + 2.4, to = from + (wall - 2.2 - from) * f; p.trap = open && to > from + 1.5 ? { s, from, to } : null; if (p.trap && airfield && [from, (from + to) / 2, to].some(o => airfield.paved(p.x - Math.sin(p.h) * o * s, p.y + Math.cos(p.h) * o * s, 3))) p.trap = null; });      // old concrete is run-off enough
    // soft outline: average along the bend, then draw both ends in to a rounded point
    const T = P.map(p => p.trap); for (let i = 0; i < n; i++) { if (!T[i] || T[(i + n - 1) % n]?.s === T[i].s) continue; const run = []; for (let j = 0; j < n && T[(i + j) % n]?.s === T[i].s; j++) run.push(T[(i + j) % n]); const m = run.length; if (m < 7) { for (let j = 0; j < m; j++) P[(i + j) % n].trap = null; continue; }
      for (let j = 0; j < m; j++) { let a = 0, b = 0, w = 0; for (let k = -2; k <= 2; k++) { const q = run[j + k]; if (q) { a += q.from; b += q.to; w++; } } a /= w; b = Math.min(b / w, run[j].to + .6); const e = Math.min(1, Math.min(j, m - 1 - j) / Math.min(8, m / 2)), q = Math.sqrt(Math.max(0, 1 - sq(1 - e))), mid = a + (b - a) * .4; P[(i + j) % n].trap = { s: run[j].s, from: mid - (mid - a) * q, to: mid + (b - mid) * q }; } } }
  layKerbs(c, side); racingLine(c);

  // ---- railways and freeways, then the town around them
  const waterEdge = river ? river.width / 2 : 0, network = layNetwork({ c, r: rngFrom('network' + c.seed + c.world), box, height, isCity, waterEdge, airfield: !!airfield, was: was?.network }), overhead = (x, y) => Math.min(network.gap(x, y), town?.transit ? town.transit.beam(x, y) : 1e9), rail = network.rails[0] || null, freeway = network.roads[0] || null;
  now.network = keepNetwork(network); let town = null;
  // the airfield was there before the race, so airfield.js planned it together with the lap
  const runways = airfield ? airfield.runways : []; if (airfield) for (const p of P) p.old = airfield.onRun(p.x, p.y, -4);
  town = growTown({ c, airfield, r: rngFrom('town' + c.seed + c.world), E, box, near, height, isCity, rail: { gap: network.gap }, network, plan: t => layTransit({ c, r: rngFrom('transit' + c.seed + c.world), box, height, network, waterEdge, was: was?.transit, note: q => { now.transit = q; }, ...t }), waterEdge, river, isle, isles, beyond: shore && form !== 'lake' ? beyond : null, wild: softAt, was: was?.town, note: q => { now.town = q; } });
  const port2 = town.marks.find(b => b.kind === 'airport'); if (port2) runways.push({ x: port2.x + Math.sin(port2.rot) * -50, y: port2.y + Math.cos(port2.rot) * 50, h: port2.rot, len: 600, w: 34, z: port2.z + .3, own: true });
  const onRunway = (x, y, m) => runways.some(q => { const u = (x - q.x) * Math.cos(q.h) + (y - q.y) * Math.sin(q.h), v = -(x - q.x) * Math.sin(q.h) + (y - q.y) * Math.cos(q.h); return Math.abs(u) < q.len / 2 + m && Math.abs(v) < q.w / 2 + m; }), clear0 = town.clear, taken2 = []; town.clear = (x, y, m) => clear0(x, y, m) && !onRunway(x, y, m) && !(airfield && airfield.paved(x, y, m)) && !taken2.some(q => Math.abs(q.x - x) < q.r + m && Math.abs(q.y - y) < q.r + m);
  const free = (x, y, d) => { let ok = true; near(x, y, 2, p => { if (!ok) return; const u = (y - p.y) * CO[p.i] - (x - p.x) * SI[p.i]; if (Math.hypot(p.x - x, p.y - y) < Math.max(d + (p.pit || p.place === 'highway' ? 12 : 0), pitSide(p, x, y) ? p.pit.edge + 7 : (u > 0 ? p.rl : p.rr) + 7)) ok = false; }); return ok && overhead(x, y) > 9; };
  // ---- a theme park all round the circuit, or a karting track beside the paddock: before anyone else builds in the country
  { const site = survey({ c, box, near, height, town, taken2, overhead, waterEdge, side, isCity, works, network }), park = planPark(site, was?.park, now.park = {}), karting = was && !was.kart ? null : planKarting(site, park, was?.kart, now.kart = {}); if (!karting) now.kart = null; Object.assign(town, { park, karting, theme: park ? 'park' : null }); }
  // ---- villages and country roads, wherever there is open land outside the city
  const country = layCountry({ c, E, box, height, isCity, town, rail, freeway, network: typeof network === 'object' ? network : null, waterEdge, river, isle, isles, side, airfield, runways, form, sea: shore ? sea : null, taken: taken2, park: town.park, karting: town.karting, was: was?.country, now: now.country = {} });
  const lanes = layLanes(country, { c, box, height: height0, town, rail, freeway, waterEdge, sea: shore ? sea : null, river, airfield, isCity }); tilt = lanes.tilt;
  // ---- the city's name, and the places its road signs point to
  const place = rngFrom('name' + c.seed), local = [], away = [], region = { name: c.town, local, away }, city = hasTown ? region : null;
  if (was) region.isles = was.names.isles;
  {
    if (town.heart) local.push({ name: 'City centre', ...town.heart }); if (town.business) local.push({ name: 'Business district', x: town.business.x, y: town.business.y }); for (const st of network.stations.slice(0, 1)) local.push({ name: st.kind === 'central' ? 'Central station' : 'Railway station', x: st.x, y: st.y });
    if (isles > 1) { const seen = new Set([region.name]); region.isles = Array.from({ length: isles }, (_, k) => { const own = P.filter(p => p.isle === k), m = own[own.length >> 1]; let nm = was?.names.isles?.[k] ?? (k ? townName(place, c.tongue, !!shore) : region.name); while (k && seen.has(nm)) nm = townName(place, c.tongue, !!shore); seen.add(nm); local.push({ name: nm, x: m.x, y: m.y, isle: k }); return nm; }); }
    const NAMED = { ...SIGHT_NAMES, castle: 'Castle', stadium: 'Stadium', hospital: 'Hospital', market: 'Market Hall', pool: 'Lido', square: 'Old Square', school: 'College', church: 'Cathedral', port: 'Docks', airport: 'Airport', funfair: 'Funfair', manor: 'Manor House', mills: 'Windmills', telescope: 'Observatory', drivein: 'Drive-in', dinos: 'Dinosaur Park', stones: 'Standing Stones', vineyard: 'Vineyard', campsite: 'Campsite', skydeck: 'Sky Park', lotus: 'Lotus Museum', domes: 'Theatres', flyer: 'Bay Wheel', grove: 'Garden Grove', dolphin: 'Dolphin Point', heliport: 'Heliport' }, used = new Set(); for (const b of town.marks) if (NAMED[b.kind] && !used.has(b.kind)) { used.add(b.kind); local.push({ name: NAMED[b.kind], x: b.x, y: b.y }); }
    if (was) { if (was.names.port && Math.abs(beyond(was.names.port.x, was.names.port.y)) < 60) local.push({ ...was.names.port }); } else if (shore) for (let k = 0; k < 400; k++) { const x = box.x0 + place() * (box.x1 - box.x0), y = box.y0 + place() * (box.y1 - box.y0), b = beyond(x, y); if (Math.abs(b) < 25) { local.push(now.port = { name: 'Harbour', x, y }); break; } }
    // every street corner is named after the road or landmark it stands on
    const taken = new Set(), call = nm => { if (taken.has(nm)) return ''; taken.add(nm); return nm; }, kinds = ['Street', 'Avenue', 'Road', 'Boulevard', 'Lane', 'Parade', 'Square', 'Hill'];
    for (const q of c.pieces) if (q.type === 'bend' && q.src.plain && !airfield) { const own = P.filter(p => p.piece === q.id), m = own[own.length >> 1], mark = local.filter(o => o.isle === undefined && o.name !== 'City centre').map(o => [Math.hypot(o.x - m.x, o.y - m.y), o.name.replace(/^Central station$/, 'Station').replace(/ [a-z]/g, l => l.toUpperCase())]).sort((a, b) => a[0] - b[0])[0]; let nm = mark && mark[0] < 170 ? call(`${mark[1]} Corner`) : ''; if (!nm && shore && beyond(m.x, m.y) > -75) nm = call(`${streetName(place)} Quay`); const o = was?.names.corners[q.id]; if (o && !taken.has(o) && (!/ Corner$/.test(o) || nm === o || !c.moved.some(([k]) => k === (q.id + 1) / 2))) { taken.delete(nm); nm = call(o); } while (!nm) nm = call(`${streetName(place)} ${kinds[Math.floor(place() * kinds.length)]}`); q.name = nm; }
    const a0 = place() * TAU, mx = (box.x0 + box.x1) / 2, my = (box.y0 + box.y1) / 2, names = new Set([region.name]); for (let k = 0; k < 6; k++) { let nm; do nm = townName(place, c.tongue, !!shore); while (names.has(nm)); names.add(nm); const a = a0 + k * TAU / 6 + (place() - .5) * .5, d = 6000 + place() * 70000; if (was) away.push({ ...was.names.away[k] }); else away.push({ name: nm, x: mx + Math.cos(a) * d, y: my + Math.sin(a) * d, away: true }); }
  }
  now.names = { corners: Object.fromEntries(c.pieces.filter(q => q.type === 'bend').map(q => [q.id, q.name])), isles: region.isles, away: away.map(q => ({ ...q })), port: now.port };
  nameLanes(country, { c, region, shore: !!shore });
  network.piers = layPiers({ network, town: { ...town, street: (x, y) => Math.min(town.street(x, y), lanes.gap(x, y)) }, height });
  const lines = nameStops({ transit: town.transit, network, region, city }, c, rngFrom('stops' + c.seed), streetName); for (const q of town.transit?.spots || []) taken2.push(q); if (network.hub) { const q = network.hub; taken2.push({ x: q.x - Math.sin(q.h) * q.side * 47, y: q.y + Math.cos(q.h) * q.side * 47, r: 11 }); }
  const lane0 = (x, y) => P.some(p => Math.hypot(p.x - x, p.y - y) < 22);
  // ---- a promenade along the water's edge wherever the town reaches it: the 5 m contour, walked both ways from random starts
  const quays = []; if (hasTown && (shore || river)) {
    const qr = rngFrom('quay' + c.seed), wide = (x, y) => height.water(x, y) - waterEdge, been = new Set(), key = (x, y) => `${Math.floor(x / 9)},${Math.floor(y / 9)}`, good = (x, y) => x > box.x0 + 14 && x < box.x1 - 14 && y > box.y0 + 14 && y < box.y1 - 14 && isCity(x, y) && free(x, y, 17) && overhead(x, y) > 9 && !town.decks.some(d => d.pts.some(q => Math.abs(q[0] - x) < 11 && Math.abs(q[1] - y) < 11)) && !town.marks.some(m => m.kind === 'port' && Math.hypot(m.x - x, m.y - y) < 78) && !town.streets.some(s => s.pts.some(q => Math.abs(q[0] - x) < 9.5 && Math.abs(q[1] - y) < 9.5));
    const step = (x, y, s) => { const gx = wide(x + 4, y) - wide(x - 4, y), gy = wide(x, y + 4) - wide(x, y - 4), l = Math.hypot(gx, gy) || 1; x += -gy / l * 5 * s; y += gx / l * 5 * s; for (let k = 0; k < 2; k++) { const e = wide(x, y) - 5, u = wide(x + 3, y) - wide(x - 3, y), v = wide(x, y + 3) - wide(x, y - 3), m = Math.hypot(u, v) || 1; x -= u / m * e * .8; y -= v / m * e * .8; } return [x, y]; };
    for (let k = 0; k < 3000 && quays.length < 14; k++) { let x = box.x0 + qr() * (box.x1 - box.x0), y = box.y0 + qr() * (box.y1 - box.y0); if (Math.abs(wide(x, y) - 5) > 2 || been.has(key(x, y)) || !good(x, y)) continue; const arms = [1, -1].map(s => { const out = []; let u = x, v = y; for (let q = 0; q < 260; q++) { [u, v] = step(u, v, s); if (Math.abs(wide(u, v) - 5) > 2.5 || !good(u, v) || (q > 3 && been.has(key(u, v)))) break; out.push([u, v]); if (q > 3) been.add(key(...out[q - 4])); } return out; }); for (const [u, v] of [[x, y], ...arms.flat()]) been.add(key(u, v)); const pts = [...arms[1].reverse(), [x, y], ...arms[0]]; if (pts.length < 9) continue; for (const q of pts) q[2] = Math.max(height(q[0], q[1]).z, shore ? 1.2 : -1e9) + .35; for (let t = 0; t < 12; t++) for (let i = 1; i < pts.length - 1; i++) pts[i][2] = Math.max(pts[i][2], (pts[i - 1][2] + pts[i + 1][2]) / 2 - .02) * .5 + (pts[i - 1][2] + pts[i + 1][2]) / 4; quays.push(pts.reverse()); for (const q of pts) taken2.push({ x: q[0], y: q[1], r: 4 }); }
  }
  // ---- boats in the bay
  // ---- a cable car with a view
  let cable = null; { const mr = rngFrom('cable' + c.seed), low = (x, y) => overhead(x, y) < 16;
    // how high the cable hangs at u metres from its first station; its cabins reach 5 m further down and have to clear the race road by 8
    const hang = (a, b, d, masts) => { const knots = [{ u: 8, z: a.z + 9 }, ...masts, { u: d - 8, z: b.z + 9 }]; return u => { let i = 1; while (i < knots.length - 1 && knots[i].u < u) i++; const A = knots[i - 1], B = knots[i], f = (u - A.u) / (B.u - A.u), l = B.u - A.u; return A.z + (B.z - A.z) * f - 4 * f * (1 - f) * l * l / 9000; }; };
    const clears = (a, d, co, si, lift) => { for (const p of P) { if (p.sub && p.tunnel) continue; const u = (p.x - a.x) * co + (p.y - a.y) * si, v = -(p.x - a.x) * si + (p.y - a.y) * co; if (u > 8 && u < d - 8 && Math.abs(v) < p.e + 6 && lift(u) < p.z + 13) return false; } return true; };
    // the one that was there stays while its stations and masts have room and its cabins clear the road
    if (was) { const q = was.cable; if (q && [q.a, q.b].every(e => free(e.x, e.y, 24) && town.clear(e.x, e.y, 8)) && q.masts.every(e => free(e.x, e.y, 10))) { const t = { ...q, a: { ...q.a }, b: { ...q.b }, masts: q.masts.map(e => ({ ...e })) }; t.lift = hang(t.a, t.b, t.d, t.masts); if (clears(t.a, t.d, Math.cos(t.h), Math.sin(t.h), t.lift)) { cable = t; for (const e of [t.a, t.b]) taken2.push({ ...e, r: 15 }); for (const e of t.masts) taken2.push({ ...e, r: 3 }); } } }
    else if (!airfield && mr() < (form === 'alpine' || shore ? .9 : .5)) { const ends = []; for (let k = 0; k < 2500 && ends.length < 70; k++) { const x = box.x0 + 40 + mr() * (box.x1 - box.x0 - 80), y = box.y0 + 40 + mr() * (box.y1 - box.y0 - 80), g = height(x, y); if (g.water < waterEdge + 24 || !free(x, y, 40) || !town.clear(x, y, 13)) continue; ends.push({ x, y, z: g.z }); }
      let top = null; for (const a of ends) for (const b of ends) { const d = Math.hypot(a.x - b.x, a.y - b.y); if (a === b || a.x > b.x || d < 380 || d > 900) continue; const v = Math.abs(a.z - b.z) * 6 + (isle(a.x, a.y) !== isle(b.x, b.y) ? 260 : 0) - Math.abs(d - 600) * .3 + mr() * 90; if (top && v <= top.v) continue; const h = Math.atan2(b.y - a.y, b.x - a.x), co = Math.cos(h), si = Math.sin(h);
        { let hit = false; for (let u = 0; u < 120 && !hit; u += 10) hit = low(a.x + co * u, a.y + si * u) || low(b.x - co * u, b.y - si * u); if (hit) continue; }      // it still hangs low near both ends
        if (town.lots.some(q => { const u = (q.x - a.x) * co + (q.y - a.y) * si, w = Math.abs(-(q.x - a.x) * si + (q.y - a.y) * co); return u > -14 && u < d + 14 && w < 15 && (q.h > 23 || u < 60 || u > d - 60) && w < 13; }) || town.marks.some(q => { const u = (q.x - a.x) * co + (q.y - a.y) * si, w = Math.abs(-(q.x - a.x) * si + (q.y - a.y) * co); return q.tall > 22 && u > -q.R && u < d + q.R && w < q.R + 6; })) continue; const m = Math.max(2, Math.round(d / 210)), masts = []; let ok = true; for (let k = 1; k < m && ok; k++) { let spot = null; for (const off of [0, 14, -14, 28, -28, 42, -42, 56, -56]) { const u = d * k / m + off, x = a.x + co * u, y = a.y + si * u, g = height(x, y); if (free(x, y, 16) && town.clear(x, y, 3) && !(shore && beyond(x, y) > 0 && lane0(x, y))) { spot = { u, x, y, g: Math.max(g.z, shore ? sea - 6 : g.z), z: Math.max(g.z, 0) + 36 }; break; } } spot ? masts.push(spot) : ok = false; } if (!ok) continue; let lift = hang(a, b, d, masts); for (let t = 0; t < 5 && !clears(a, d, co, si, lift); t++) { for (const q of masts) q.z += 6; lift = hang(a, b, d, masts); } if (clears(a, d, co, si, lift)) top = { v, a, b, h, d, masts, lift }; }
      cable = top; if (top) { for (const q of [top.a, top.b]) taken2.push({ ...q, r: 15 }); for (const q of top.masts) taken2.push({ ...q, r: 3 }); } } }
  now.cable = cable && { v: cable.v, a: { ...cable.a }, b: { ...cable.b }, h: cable.h, d: cable.d, masts: cable.masts.map(e => ({ ...e })) };
  // ferries link shores that face each other over open water, clear of the circuit's bridges
  const ferries = []; if (was) ferries.push(...was.ferries.filter(f => { for (let u = 0; u <= f.d; u += 12) { const x = f.a.x + Math.cos(f.h) * u, y = f.a.y + Math.sin(f.h) * u; let ok = true; near(x, y, 1, p => { if (!(p.sub && p.tunnel) && Math.hypot(p.x - x, p.y - y) < 34) ok = false; }); if (!ok || beyond(x, y) < (u < 50 || u > f.d - 50 ? -9 : 10)) return false; } return [f.a, f.b].every(e => free(e.x, e.y, 24) && town.clear(e.x, e.y, 6)); }).map(f => ({ ...f, a: { ...f.a }, b: { ...f.b } }))); else if (shore && form !== 'lake') {
    const pr = rngFrom('ferry' + c.seed), docks = []; for (let k = 0; k < 5000 && docks.length < 90; k++) { const x = box.x0 + 30 + pr() * (box.x1 - box.x0 - 60), y = box.y0 + 30 + pr() * (box.y1 - box.y0 - 60), b = beyond(x, y); if (b > -3 || b < -9 || !free(x, y, 46) || !town.clear(x, y, 9)) continue; docks.push({ x, y, k: isle(x, y) }); }
    const ways = []; for (const a of docks) for (const b of docks) { if (a === b || a.x > b.x || (isles > 1 && a.k === b.k)) continue; const d = Math.hypot(b.x - a.x, b.y - a.y); if (d < 170 || d > 1000) continue; const h = Math.atan2(b.y - a.y, b.x - a.x), co = Math.cos(h), si = Math.sin(h); let ok = true; for (let u = 26; u <= d - 26 && ok; u += 12) { const x = a.x + co * u, y = a.y + si * u; if (beyond(x, y) < (u < 50 || u > d - 50 ? 5 : 18)) ok = false; else near(x, y, 1, p => { if (!(p.sub && p.tunnel) && Math.hypot(p.x - x, p.y - y) < 34) ok = false; }); } if (ok) ways.push({ a, b, h, d, v: Math.abs(d - 420) + pr() * 160 }); }
    const hits = (p, q) => { for (let u = 0; u <= 1; u += .04) for (let v = 0; v <= 1; v += .04) if (Math.hypot(p.a.x + (p.b.x - p.a.x) * u - q.a.x - (q.b.x - q.a.x) * v, p.a.y + (p.b.y - p.a.y) * u - q.a.y - (q.b.y - q.a.y) * v) < 46) return true; return false; }; ways.sort((a, b) => a.v - b.v); for (const q of ways) { if (ferries.length === 3) break; if (!ferries.some(f => hits(f, q))) ferries.push(q); }
  }
  for (const f of [...ferries]) if (country.crossed(f.a, f.b, 40)) ferries.splice(ferries.indexOf(f), 1);       // a road bridge is in the way
  now.ferries = ferries.map(f => ({ ...f, a: { ...f.a }, b: { ...f.b } })); for (const f of ferries) for (const q of [f.a, f.b]) taken2.push({ ...q, r: 12 });
  const lane = (x, y) => ferries.some(f => { const u = Math.max(0, Math.min(f.d, (x - f.a.x) * Math.cos(f.h) + (y - f.a.y) * Math.sin(f.h))); return Math.hypot(f.a.x + Math.cos(f.h) * u - x, f.a.y + Math.sin(f.h) * u - y) < 22; });
  const boats = []; if (was) { for (const q of was.boats) if (beyond(q.x, q.y) > 14 && free(q.x, q.y, 24) && !lane(q.x, q.y)) boats.push({ ...q }); } else if (shore) for (let k = 0; k < 900 && boats.length < (form === 'lake' ? 14 : 46); k++) { const x = box.x0 + 12 + r() * (box.x1 - box.x0 - 24), y = box.y0 + 12 + r() * (box.y1 - box.y0 - 24), b = beyond(x, y); if (b > 24 && b < 170 && free(x, y, 34) && !lane(x, y) && boats.every(q => Math.hypot(q.x - x, q.y - y) > 24)) boats.push({ x, y, rot: r() * TAU, s: .7 + r() * r() * 2 }); }
  for (const q of [...boats]) if (country.crossed(q, q, 30)) boats.splice(boats.indexOf(q), 1);
  now.boats = boats.map(q => ({ ...q }));
  // ---- a harbour full of yachts: piers out from the promenade with boats on both sides, and more boats stern-first along the quay itself
  const piers = []; if (shore && styleOf(c).berths) { const br = rngFrom('berth' + c.seed), wet = (x, y, d) => x > box.x0 + 6 && x < box.x1 - 6 && y > box.y0 + 6 && y < box.y1 - 6 && beyond(x, y) > d && free(x, y, 22) && !lane(x, y) && overhead(x, y) > 9 && !town.decks.some(q => q.pts.some(o => Math.abs(o[0] - x) < 15 && Math.abs(o[1] - y) < 15)) && !ferries.some(f => [f.a, f.b].some(o => Math.hypot(o.x - x, o.y - y) < 34)) && !town.marks.some(m => m.kind === 'port' && Math.hypot(m.x - x, m.y - y) < 96), spot = (x, y, rot, s) => { if (boats.length < 420 && !boats.some(q => Math.hypot(q.x - x, q.y - y) < (q.moored ? 2.1 * (q.s + s) : 24))) boats.push({ x, y, rot, s, moored: true }); };
    // three marinas of up to seven piers each rather than a pier every so often along the whole shore
    const homes = (was?.homes || []).map(q => ({ x: q.x, y: q.y, n: 0 })); if (!was) for (let k = 0; k < 60 && quays.length && homes.length < 3; k++) { const q = quays[Math.floor(br() * quays.length)], e = q[Math.floor(br() * q.length)]; if (homes.every(o => Math.hypot(o.x - e[0], o.y - e[1]) > 520)) homes.push({ x: e[0], y: e[1], n: 0 }); }
    // piers and boats that were there stay while they lie in open water beside a quay; new ones only come where there is new quay
    const along = new Set(), cell = (x, y) => Math.floor(x / 14) * 65536 + Math.floor(y / 14), mark = (set, x, y) => { for (const a of [-14, 0, 14]) for (const b of [-14, 0, 14]) set.add(cell(x + a, y + b)); }; if (was) { const bank = new Set(), at = (p, u) => [p.x + Math.cos(p.h) * u, p.y + Math.sin(p.h) * u]; for (const q of quays) for (const [x, y] of q) mark(bank, x, y); for (const [x, y] of was.quays) mark(along, x, y);
      for (const p of was.piers) { let ok = bank.has(cell(p.x, p.y)); for (let u = 9; u <= p.len && ok; u += 6) ok = wet(...at(p, u), Math.min(5, u - 8)); if (!ok) continue; piers.push({ ...p }); const home = homes.find(o => Math.hypot(o.x - p.x, o.y - p.y) < 250); if (home) home.n++; }
      for (const q of was.moored) if (wet(q.x, q.y, 3) && (q.quay ? bank.has(cell(...q.quay)) : piers.some(p => Math.hypot(p.x + Math.cos(p.h) * p.len / 2 - q.x, p.y + Math.sin(p.h) * p.len / 2 - q.y) < p.len / 2 + 12))) boats.push({ ...q }); }
    now.homes = homes.map(q => ({ x: q.x, y: q.y })); now.quays = quays.flat().map(q => [q[0], q[1]]); for (const q of quays) for (let i = 4; i < q.length - 4; i++) { if (along.has(cell(q[i][0], q[i][1]))) continue; const home = homes.find(o => o.n < 7 && Math.hypot(o.x - q[i][0], o.y - q[i][1]) < 250); if (!home) continue; const h = Math.atan2(q[i + 1][1] - q[i - 1][1], q[i + 1][0] - q[i - 1][0]) - Math.PI / 2, co = Math.cos(h), si = Math.sin(h), at = u => [q[i][0] + co * u, q[i][1] + si * u]; if (piers.some(p => { const u = (q[i][0] - p.x) * Math.cos(p.h) + (q[i][1] - p.y) * Math.sin(p.h), v = Math.abs(-(q[i][0] - p.x) * Math.sin(p.h) + (q[i][1] - p.y) * Math.cos(p.h)); return Math.hypot(q[i][0] - p.x, q[i][1] - p.y) < 62 || (u > -30 && u < p.len + 30 && v < 62); })) continue;
      let len = 0; for (let u = 9; u < 96 && wet(...at(u), Math.min(5, u - 8)) && (u < 20 || [-18, 18].every(v => wet(q[i][0] + co * u - si * v, q[i][1] + si * u + co * v, 2))); u += 6) len = u; if (len < 40) continue; home.n++; piers.push({ x: q[i][0], y: q[i][1], h, len }); for (let u = 20; u < len - 2;) { const s = .75 + br() * br() * .9; for (const sd of [1, -1]) if (br() < .9) { const v = sd * (1.5 + 5.6 * s); spot(q[i][0] + co * u - si * v, q[i][1] + si * u + co * v, h + sd * Math.PI / 2, s); } u += 4.4 * s + 1.6; } }
    for (const q of quays) for (let i = 2; i < q.length - 2; i += 2) { const h = Math.atan2(q[i + 1][1] - q[i - 1][1], q[i + 1][0] - q[i - 1][0]) - Math.PI / 2, s = 1 + br() * 1.1, u = 6 + 5.4 * s, x = q[i][0] + Math.cos(h) * u, y = q[i][1] + Math.sin(h) * u; if (br() < .82 && !along.has(cell(q[i][0], q[i][1])) && wet(x, y, 4) && wet(x + Math.cos(h) * 6 * s, y + Math.sin(h) * 6 * s, 8) && !piers.some(p => { const a = (x - p.x) * Math.cos(p.h) + (y - p.y) * Math.sin(p.h), b = Math.abs(-(x - p.x) * Math.sin(p.h) + (y - p.y) * Math.cos(p.h)); return a > -4 && a < p.len + 8 && b < 14; })) { const had = boats.length; spot(x, y, h, s); if (boats.length > had) boats.at(-1).quay = [q[i][0], q[i][1]]; } }
    now.piers = piers.map(p => ({ ...p })); now.moored = boats.filter(q => q.moored).map(q => ({ ...q }));
  }
  return { form, piers, isle, isles, sea: shore ? sea : null, boats, ferries, cable, runways, airfield, quays, box, height, river, rail, freeway, network, stations: network.stations.map(q => ({ ...q.door, name: q.name, kind: q.kind })), overhead, city, region, isCity, beyond: shore && beyond, softAt, ...town, transit: { ...town.transit, lines }, side, pitStyle, free, rad, ...lanes.world(overhead) };
}

/** What a road sign says to someone at x, y heading h: up to three places, ahead first, then left and right. Nothing behind them. */
export function signpost(city, x, y, h) {
  const out = [], far = q => Math.hypot(q.x - x, q.y - y), way = q => { const a = Math.atan2(q.y - y, q.x - x) - h, t = Math.atan2(Math.sin(a), Math.cos(a)); return Math.abs(t) < .6 ? 'ahead' : Math.abs(t) > 2.2 ? null : t > 0 ? 'left' : 'right'; };
  const near = city.local.filter(q => far(q) > 90).sort((a, b) => far(a) - far(b)), away = [...city.away].sort((a, b) => far(a) - far(b));
  for (const d of ['ahead', 'left', 'right']) { const pool = d === 'ahead' ? [...away, ...near] : [...near, ...away], q = pool.find(q => way(q) === d); if (q) { const m = far(q); out.push({ way: d, name: q.name, dist: m > 5000 ? `${Math.round(m / 1000)} km` : m > 950 ? `${(m / 1000).toFixed(1)} km` : `${Math.round(m / 50) * 50} m` }); } }
  return out;
}
