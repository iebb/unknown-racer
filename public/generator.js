// Closed-loop circuit generator. Pure logic: no DOM, runs in the browser and in Node.
//
// Corners keep their true shape and scale. The loop closes because
//   1. the corners are chosen so their turning angles add up to one full rotation (or to zero for a
//      figure of eight, which crosses itself once on an overpass or through a tunnel), and
//   2. the lengths of the straights between them are solved so the lap ends where it began.
// The running order is then searched until no part of the road touches another.
import { christen, townName, streetName } from './names.js';
import { Exact as Math, sq } from './exact.js';
import { PLACES, anyNature, anyPlace, natureOf } from './settings.js';
import { airfieldLap, airfieldAround, shiftField } from './airfield.js';
import { reroute, middles } from './reroute.js';

export const WIDTH = 15;                 // road width, metres
/** Which laps this file makes. A link names its version, and the page builds links of older versions with the copies in gen/, so a link
 *  gives the same lap for ever. Before changing what any seed gives: raise this, and run tools/freeze.mjs once the new laps are final. */
export const VERSION = 2;
export const CORNERS = [2, 50];          // fewest and most corners on offer: from two hairpins to a small Nordschleife
const CLEAR = 50, CELL = 52, COARSE = 6; // spacing goal, spatial hash cell, coarse stride (samples)
const TAU = Math.PI * 2, RAD = Math.PI / 180;

// Venues whose roads are city streets; these pieces are set among buildings and barriers.
const STREET = /Monaco|Marina Bay|Baku|Jeddah|Las Vegas Street|Miami|Madring|Long Beach|Detroit|Exhibition Place|St\. Petersburg|Surfers|Meadowlands|Street Circuit|Pepsi|Trois|Fair Park|Caesars|Macau|^Pau$|Montjuic|Boavista|Tokyo|Special Stage|Rio de Janeiro|Prague|Rave City|Mute City|Port Town|Split|Dry Docks|Burnout|Lakefront/;

export function rngFrom(text) {
  let h = 1779033703 ^ text.length;
  for (let i = 0; i < text.length; i++) { h = Math.imul(h ^ text.charCodeAt(i), 3432918353); h = (h << 13) | (h >>> 19); }
  return () => {
    h = (h + 0x6d2b79f5) | 0; let t = Math.imul(h ^ (h >>> 15), 1 | h);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Index the raw database once: exact angles, local shapes, and which entries are usable. */
export function prepare(raw) {
  const tracks = new Map(raw.tracks.map(t => [t.id, t]));
  const bends = [], straights = [];
  for (const e of raw.entries) {
    const t = tracks.get(e.track), x = { ...e, origin: t, cat: t.cat }; if ((x.name.match(/"/g) || []).length % 2) x.name = x.name.replace(/"/g, ''); x.place = e.bank >= 8 ? 'oval' : STREET.test(t.name) ? 'city' : 'country';
    if (e.kind === 'straight') { straights.push(x); continue; }
    x.dk = Float64Array.from(e.k, v => v / 1e4);
    x.ang = x.dk.reduce((a, b) => a + b, 0);
    const p = trace(x.dk, raw.step);
    x.dx = p.x[p.n]; x.dy = p.y[p.n]; x.shape = p;
    x.work = x.dk.reduce((a, b) => a + Math.abs(b), 0);                  // total steering, both ways
    x.chicane = e.kind === 'sequence' && Math.abs(x.ang) <= 26 * RAD && x.work > 60 * RAD && x.work < 330 * RAD && x.len < 420;
    x.usable = e.rmin >= 8 && Math.abs(x.ang) < 250 * RAD && (x.chicane || Math.abs(x.ang) > 16 * RAD) && x.len < 1000 && !tight(p, raw.step);
    bends.push(x);
  }
  return { step: raw.step, tracks, bends, straights, corners: raw.entries.filter(e => e.kind === 'corner').length };
}

export function trace(dk, step) {
  const n = dk.length, x = new Float64Array(n + 1), y = new Float64Array(n + 1); let h = 0;
  for (let i = 0; i < n; i++) { const m = h + dk[i] / 2; x[i + 1] = x[i] + Math.cos(m) * step; y[i + 1] = y[i] + Math.sin(m) * step; h += dk[i]; }
  return { x, y, n };
}
function tight(p, step) {                // a shape that comes too close to itself cannot be paved
  const gap = Math.ceil(64 / step);
  for (let i = 0; i <= p.n; i += 2) for (let j = i + gap; j <= p.n; j += 2)
    if (Math.hypot(p.x[i] - p.x[j], p.y[i] - p.y[j]) < WIDTH + 4) return true;
  return false;
}

/** Straight lengths closest to `goal`, within bounds, that satisfy sum(L * u) = -D. Newton on the 2-D dual. */
function solveGaps(ux, uy, goal, lo, hi, Dx, Dy, L) {
  let a = 0, b = 0, rx, ry; const n = ux.length;
  for (let it = 0; it < 26; it++) {
    rx = Dx; ry = Dy; let A = 1e-7, B = 0, C = 1e-7;
    for (let i = 0; i < n; i++) {
      let v = goal[i] + a * ux[i] + b * uy[i];
      if (v <= lo[i]) v = lo[i]; else if (v >= hi[i]) v = hi[i];
      else { A += ux[i] * ux[i]; B += ux[i] * uy[i]; C += uy[i] * uy[i]; }
      L[i] = v; rx += v * ux[i]; ry += v * uy[i];
    }
    if (rx * rx + ry * ry < 1e-18) break;
    let det = A * C - B * B; if (det < 1e-3) { A += .05; C += .05; det = A * C - B * B; }
    let sa = -(C * rx - B * ry) / det, sb = -(A * ry - B * rx) / det; const m = Math.hypot(sa, sb);
    if (m > 900) { sa *= 900 / m; sb *= 900 / m; } a += sa; b += sb;
  }
  return Math.hypot(rx, ry);
}

const pick = (r, a) => a[Math.floor(r() * a.length)];
/** In random order. Never sort by a random comparison: every browser's sort asks a different number of times, and a link would build another lap there. */
const shuffle = (a, r) => { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)), t = a[i]; a[i] = a[j]; a[j] = t; } return a; };

// What good circuits have in common, as counts of real corners to include before filling up at random.
const KIND = {
  hairpin: e => e.rmin < 34 && Math.abs(e.ang) > 115 * RAD && e.kind === 'corner',
  block: e => e.rmin < 48 && Math.abs(e.ang) > 74 * RAD && Math.abs(e.ang) < 106 * RAD && e.kind === 'corner',      // street-corner right angle
  sweeper: e => e.rmin >= 85 && Math.abs(e.ang) > 35 * RAD && !(e.bank >= 8),
  esses: e => e.kind === 'sequence' && !e.chicane && e.rmin > 26 && e.work > 110 * RAD && e.work > Math.abs(e.ang) * 1.6,
  chicane: e => e.chicane, oval: e => e.place === 'oval',
};
const RECIPE = {
  tilke: n => ({ hairpin: 2, esses: 1, block: 1, sweeper: 1, chicane: n > 11 ? .5 : .2 }),      // tight first corner, long straight into a hairpin, flowing middle
  classic: n => ({ sweeper: Math.round(n * .32), chicane: .85, hairpin: 1, oval: .85 }),        // fast and open, slowed by chicanes
  street: n => ({ block: Math.round(n * .25), hairpin: 1, chicane: .9 }),
  airfield: n => ({ sweeper: Math.round(n * .36), chicane: .8, hairpin: .6, block: 1 }),              // flat out between old runways
  free: () => ({ oval: .8, chicane: .5 }),
};

/** An ordinary junction between two city streets: no name, no history, just a corner of the block. */
export function streetCorner(ang, R, step) {
  const L = R * Math.abs(ang), ramp = Math.min(12, L * .35), n = Math.max(4, Math.round((L + ramp) / step)), w = Array.from({ length: n }, (_, i) => Math.min(1, (i + .5) * step / ramp, (n - i - .5) * step / ramp)), t = w.reduce((a, b) => a + b, 0);
  const dk = Float64Array.from(w, v => ang * v / t), shape = trace(dk, step);
  return { kind: 'corner', name: 'Street corner', named: 0, plain: true, cat: 'street', track: 'street', origin: { name: 'City streets', country: '' }, place: 'city', dk, ang, shape, dx: shape.x[n], dy: shape.y[n], work: Math.abs(ang), rmin: Math.round(R), len: n * step, bank: 1 };
}
/** A street corner's angle. Planned grids are nearly square, most cities are a little off, old towns are anything but. */
const blockTurn = (r, sg, loose) => { const q = r(), off = (r() + r() - 1) * loose; return sg * (q < .74 ? 90 + off : q < .94 ? 48 + off * .7 : 112 + Math.abs(off) * .6) * RAD; };

/**
 * Laps of two to four corners. With so few there is no luck in the angles: they are drawn first, adding up to a full turn, and a
 * real corner close to each is looked for. Two corners means two hairpins joined by two long straights, as at AVUS.
 */
function chooseFew(db, r, o) {
  const N = o.corners, sign = r() < .6 ? -1 : 1, spread = N === 2 ? .12 : N === 3 ? .5 : .42, w = Array.from({ length: N }, () => 1 + (r() - .5) * spread), t = w.reduce((a, b) => a + b, 0), want = w.map(v => sign * TAU * v / t);
  const town = o.world === 'street' ? N : o.world === 'semi' ? N >> 1 : o.world === 'mixed' && r() < .5 ? 1 : 0, wide = e => N > 2 || Math.hypot(e.dx, e.dy) > 88 && Math.hypot(e.dx, e.dy) < 300;
  const pool = db.bends.filter(e => e.usable && !e.chicane && o.cats.includes(e.cat) && e.ang * sign > 45 * RAD && wide(e)), out = [];
  for (let i = 0; i < N; i++) {
    if (i < town) { const e = streetCorner(want[i], N === 2 ? 48 + r() * 22 : 22 + r() * 14, db.step); e.ends = sign; out.push(e); continue; }
    const near = pool.filter(e => Math.abs(e.ang - want[i]) < (N === 2 ? .2 : .14) && !out.some(q => q.name === e.name && q.track === e.track)), named = near.filter(e => e.named); if (!near.length) return null; out.push(pick(r, named.length && r() < .85 ? named : near));
  }
  return { bends: out, sign, error: sign * TAU - out.reduce((a, e) => a + e.ang, 0), eight: false, pits: town === N };
}
/** Two corners leave one straight free, which cannot close the lap alone. The angles give way by a few degrees instead: one hairpin opens a little, the other closes. */
function settleTwo(db, r, chosen, o) {
  const main = pickNamed(r, db.straights.filter(s => s.len >= (o.world === 'street' ? 700 : 1000) && s.len <= 2200)), sign = chosen.sign, bend = (e, ang) => { const f = ang / e.ang, dk = e.dk.map(v => v * f), q = trace(dk, db.step); return { src: e, dk, ang: dk.reduce((a, b) => a + b, 0), dx: q.x[q.n], dy: q.y[q.n], shape: q }; };
  const lay2 = d => { const a = bend(chosen.bends[0], sign * (Math.PI + d)), b = bend(chosen.bends[1], sign * TAU - a.ang), c = Math.cos(a.ang), s = Math.sin(a.ang), x = main.len + a.dx + c * b.dx - s * b.dy, y = a.dy + s * b.dx + c * b.dy; return { bends: [a, b], off: (c * y - s * x) * sign, back: -(c * x + s * y) }; };
  let lo = -.24, hi = .24; const at = lay2(lo).off, to = lay2(hi).off; if (at * to > 0) return null;
  for (let i = 0; i < 60; i++) { const m = (lo + hi) / 2; if (lay2(m).off * at > 0) lo = m; else hi = m; }
  const q = lay2((lo + hi) / 2); if (q.back < 300 || q.bends.some(b => Math.abs(b.ang / b.src.ang - 1) > .16)) return null;
  return { bends: q.bends, order: [0, 1], at: new Map([[0, main]]), L: [main.len, q.back], step: db.step };
}

function choosePieces(db, r, o, eight) {
  // Towns are made of street corners only, in one unbroken stretch; everywhere else the corners are real ones.
  const loose = [5, 18, 18, 30, 38][Math.floor(r() * 5)], N = o.corners, town = o.world === 'street' ? N : o.world === 'semi' ? Math.round(N * (.42 + .14 * r())) : o.world === 'mixed' && r() < .6 ? Math.max(3, Math.round(N * (.26 + .16 * r()))) : 0, corner = a => streetCorner(a, 14 + r() * 11, db.step);
  if (town === N) for (let tries = 0; tries < 400; tries++) {
    const sign = r() < .6 ? -1 : 1, goal = eight ? 0 : sign * TAU, out = []; let sum = 0;
    while (out.length < N - 1) { const a = blockTurn(r, r() < .5 + .5 * Math.max(-.8, Math.min(.8, (goal * (out.length + 2) / N - sum) / 2.2)) ? 1 : -1, loose); out.push(corner(a)); sum += a; }
    const need = goal - sum; if (Math.abs(need) < 38 * RAD || Math.abs(need) > 118 * RAD) continue; out.push(corner(need));
    // Real street races put the pits on the inside, so the corners at both ends of the pit straight turn with the lap and are open enough for a lane beside them.
    const way = Math.sign(out.reduce((a, e) => a + Math.sign(e.ang), 0)) || 1, fit = shuffle(out.map((e, i) => [e, i]).filter(([e]) => e.ang * way > 48 * RAD && e.ang * way < 122 * RAD), r).slice(0, 3); for (const [e, i] of fit) { out[i] = streetCorner(e.ang, 23 + r() * 9, db.step); out[i].ends = way; }
    return { bends: out, sign, error: 0, eight, pits: fit.length > 1 && r() < .88 };
  }
  const byCat = new Map();
  for (const e of db.bends) if (e.usable && o.cats.includes(e.cat)) {
    if (!byCat.has(e.cat)) byCat.set(e.cat, new Map());
    const m = byCat.get(e.cat); m.has(e.track) ? m.get(e.track).push(e) : m.set(e.track, [e]);
  }
  // The longer the lap, the closer it has to keep to one big round, or it ties itself in knots.
  const long = N > 24, sway = N > 36 ? 1.6 : long ? 1.9 : 3.6; const cats = [...byCat.keys()], pool = [...byCat.values()].flatMap(m => [...m.values()].flat());
  const lists = new Map(cats.map(c => [c, [...byCat.get(c).values()]]));
  const famous = e => e.named ? 1 : .22;
  for (let tries = 0; tries < 4000; tries++) {
    const sign = r() < .6 ? -1 : 1, goal = eight ? 0 : sign * TAU, out = [], used = new Map(); let sum = 0;
    for (let i = 1; i < town; i++) { const a = blockTurn(r, r() < (long ? .5 + .5 * Math.max(-.8, Math.min(.8, (goal * (i + 1) / N - sum) / 2)) : .5 + .18 * sign) ? 1 : -1, loose); out.push(corner(a)); sum += a; }
    const ok = (e, cap) => (used.get(e.track) || 0) < cap && !out.some(p => p.name === e.name && p.track === e.track);
    let guard = 0;
    for (const [kind, count] of Object.entries(RECIPE[o.style](N - town))) {
      if (kind === 'city') continue;
      let k = Math.floor(count) + (r() < count % 1 ? 1 : 0); const l = pool.filter(KIND[kind]);
      for (let g = 0; k > 0 && g < 60 && out.length < o.corners - 2; g++) { const e = pick(r, l); if (!ok(e, 1) || (!e.named && r() < .7) || Math.abs(sum + e.ang - goal * (out.length + 1) / o.corners) > 3.4) continue; out.push(e); used.set(e.track, 1); sum += e.ang; k--; }
    }
    while (out.length < o.corners - 1 && guard++ < (long ? 40 * N : 600)) {
      const e = pick(r, pick(r, lists.get(pick(r, cats))));
      if (r() > famous(e) || !ok(e, guard < 200 ? 1 : 3)) continue;
      if (e.chicane || Math.abs(e.ang) < 40 * RAD && r() < .5) continue;
      if (e.kind === 'sequence' && r() < .45) continue;
      const want = goal * (out.length + 1) / o.corners;       // keep the running heading near an even lap
      if (Math.abs(sum + e.ang - want) > sway && r() < .9) continue;
      out.push(e); used.set(e.track, (used.get(e.track) || 0) + 1); sum += e.ang;
    }
    if (out.length < o.corners - 1) continue;
    const need = goal - sum; if (town) { if (Math.abs(need) < 35 * RAD || Math.abs(need) > 115 * RAD) continue; out.push(corner(need)); return { bends: out, sign, error: 0, eight }; }
    if (Math.abs(need) < 20 * RAD || Math.abs(need) > 200 * RAD) continue;
    const near = pool.filter(e => !e.chicane && Math.abs(e.ang - need) < 1.6 * RAD && ok(e, 2));
    if (!near.length) continue;
    const named = near.filter(e => e.named), last = pick(r, named.length ? named : near);
    out.push(last); return { bends: out, sign, error: goal - sum - last.ang, eight };
  }
  return null;
}

/** Evaluate one running order. Returns a cost of 0 only for a closed, well-spaced lap. */
function evaluate(S, order, full) {
  const { bends, gaps } = S, n = order.length;
  const { ux, uy, L, hx } = S.buf; let h = 0, Dx = 0, Dy = 0;
  for (let i = 0; i < n; i++) {            // gap i precedes bend order[i]
    ux[i] = Math.cos(h); uy[i] = Math.sin(h); hx[i] = h;
    const e = bends[order[i]]; Dx += e.dx * ux[i] - e.dy * uy[i]; Dy += e.dx * uy[i] + e.dy * ux[i]; h += e.ang;
  }
  const miss = solveGaps(ux, uy, gaps.goal, gaps.lo, gaps.hi, Dx, Dy, L);
  let cost = miss > 1e-6 ? 40 + miss * .5 : 0;
  if (S.tilke) { const a = bends[order[0]].src, b = S.slam > 0 && bends[order[S.slam]].src; if (a.rmin > 55 || Math.abs(a.ang) < 60 * RAD) cost += 5; if (b && !KIND.hairpin(b)) cost += 5; }
  if (S.pits) { for (const k of [0, n - 1]) if (!bends[order[k]].src.ends) cost += 4; cost += Math.max(0, 112 - L[1]) / 24 + Math.max(0, 104 - L[n - 1]) / 24; }
  if (S.partTown && bends[order[0]].src.plain && bends[order[n - 1]].src.plain) cost += 5;      // the pit straight stays outside the town
  const px = S.px, py = S.py, own = S.own; let m = 0, x = 0, y = 0; const stride = COARSE * S.step;
  for (let i = 0; i < n; i++) {
    const c = ux[i], s = uy[i], e = bends[order[i]], sh = e.shape, k = Math.max(1, Math.round(L[i] / stride));
    for (let j = 0; j < k; j++) { px[m] = x + c * L[i] * j / k; py[m] = y + s * L[i] * j / k; own[m++] = -1 - i; }
    x += c * L[i]; y += s * L[i];
    for (let j = 0; j < sh.n; j += COARSE) { px[m] = x + sh.x[j] * c - sh.y[j] * s; py[m] = y + sh.x[j] * s + sh.y[j] * c; own[m++] = i; }
    x += e.dx * c - e.dy * s; y += e.dx * s + e.dy * c;
  }
  const grid = new Map(), skip = 5, pairs = S.eight ? [] : null; let hits = 0;
  for (let i = 0; i < m; i++) {
    const gx = Math.floor(px[i] / CELL), gy = Math.floor(py[i] / CELL);
    for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) {
      const list = grid.get((gx + a) * 65536 + gy + b); if (!list) continue;
      for (const j of list) {
        const arc = Math.min(i - j, m - i + j); if (arc <= skip || own[i] === own[j]) continue;
        const d = Math.hypot(px[i] - px[j], py[i] - py[j]); if (d < CLEAR) { hits += 1 + (CLEAR - d) / 14; if (pairs) pairs.push(i, j, 1 + (CLEAR - d) / 14); }
      }
    }
    const key = gx * 65536 + gy, l = grid.get(key); l ? l.push(i) : grid.set(key, [i]);
  }
  if (pairs) {                              // exactly one crossing, at a clean angle, away from the pits
    const at = k => ({ x: px[k % m], y: py[k % m] }), X = [];
    for (let q = 0; q < pairs.length; q += 3) {
      const i = pairs[q], j = pairs[q + 1], a = at(i), b = at(i + 1), c = at(j), d = at(j + 1); if (!segCross(a, b, c, d)) continue;
      const sin = Math.abs((b.x - a.x) * (d.y - c.y) - (b.y - a.y) * (d.x - c.x)) / (Math.hypot(b.x - a.x, b.y - a.y) * Math.hypot(d.x - c.x, d.y - c.y) || 1);
      const banked = [own[i], own[j]].some(w => w >= 0 && bends[order[w]].src.place === 'oval'); X.push([i, j, sin > .66 && own[i] !== -1 && own[j] !== -1 && !banked]);
    }
    if (X.length !== 1) cost += 22 * Math.abs(X.length - 1);
    else if (!X[0][2]) cost += 9;
    else for (let q = 0; q < pairs.length; q += 3) if (Math.abs(pairs[q] - X[0][0]) < 5 && Math.abs(pairs[q + 1] - X[0][1]) < 5) hits -= pairs[q + 2];
    hits = Math.max(0, hits); if (hits < 1e-9) hits = 0;
  }
  cost += hits; if (full) S.m = m; return cost;
}

function settle(db, r, chosen, o) {
  const n = chosen.bends.length, few = n < 5, long = n > 24; if (n === 2) return settleTwo(db, r, chosen, o);
  // Heading remainder (under 1.6 degrees for the whole lap) is spread over all corners.
  const abs = chosen.bends.reduce((a, e) => a + Math.abs(e.ang), 0);
  const bends = chosen.bends.map(e => {
    const f = 1 + chosen.error * Math.sign(e.ang) / abs, dk = e.dk.map(v => v * f), shape = trace(dk, db.step);
    return { src: e, dk, ang: dk.reduce((a, b) => a + b, 0), dx: shape.x[shape.n], dy: shape.y[shape.n], shape };
  });
  const pool = db.straights.filter(s => o.cats.includes(s.cat)), all = pool.length > 8 ? pool : db.straights;
  // street races: Las Vegas and Monaco start on a short straight, Baku's runs flat out for two kilometres
  const span = o.world !== 'street' ? [480, 1250] : [[420, 640], [480, 1250], [480, 1250], [1150, 2100]][Math.floor(r() * 4)];
  const grid = all.filter(s => s.len >= span[0] && s.len <= span[1]), others = all.filter(s => s.len >= 260 && s.len <= 900);
  const main = pickNamed(r, grid.length ? grid : db.straights.filter(s => s.len >= 480 && s.len <= 1250));
  const extra = []; const want = few ? 0 : n >= 10 ? 1 + Math.floor(r() * 3) : 1;
  while (extra.length < want && others.length) { const s = pickNamed(r, others); if (s === main || extra.includes(s)) break; extra.push(s); }
  const at = new Map([[0, main]]); let slam = -1;
  if (o.style === 'tilke' && !few) {               // the signature: a long back straight that ends at a hairpin
    const back = all.filter(s => s.len >= 620 && s.len <= 1150 && s !== main); if (back.length) { extra.length = Math.min(extra.length, 1); slam = 2 + Math.floor(r() * (n - 3)); at.set(slam, pickNamed(r, back)); }
  }
  for (const s of extra) { let g; do g = 1 + Math.floor(r() * (n - 1)); while (at.has(g)); at.set(g, s); }
  const goal = [], lo = [], hi = [];
  for (let i = 0; i < n; i++) {
    const s = at.get(i);
    if (s) { goal.push(s.len); lo.push(s.len); hi.push(s.len); }
    else { goal.push(few ? 500 + r() * 700 : o.world === 'street' ? 60 + r() * 150 : 45 + r() * 90); lo.push(few ? 90 : 24); hi.push(few ? 2400 : 620); }
  }
  const samples = 4000, S = { bends, partTown: bends.some(b => b.src.plain) && !bends.every(b => b.src.plain), slam, tilke: o.style === 'tilke' && !few, eight: chosen.eight, pits: chosen.pits, step: db.step, gaps: { goal, lo, hi }, px: new Float64Array(samples), py: new Float64Array(samples), own: new Int32Array(samples),
    buf: { ux: new Float64Array(n), uy: new Float64Array(n), L: new Float64Array(n), hx: new Float64Array(n) } };
  // Moves keep the town in one piece: corners trade places within their own kind, or the whole pattern turns by one.
  const plain = i => !!bends[i].src.plain; let order = [...Array(n).keys()].sort((a, b) => plain(a) - plain(b)), cost = evaluate(S, order), best = cost, stale = 0;
  for (let it = 0; it < 2600 && cost > 0; it++) {
    const T = (long ? 3 : 7) * (1 - it / 2600) + .25, next = order.slice();
    if (S.partTown && r() < .15) { const k = 1 + Math.floor(r() * (n - 1)); next.push(...next.splice(0, k)); }
    else { const kind = plain(order[Math.floor(r() * n)]), at = [...order.keys()].filter(i => plain(order[i]) === kind), v = at.map(i => order[i]), a = Math.floor(r() * v.length), b = long ? Math.max(0, Math.min(v.length - 1, a + Math.floor(r() * 15) - 7)) : Math.floor(r() * v.length); if (a === b) continue;
      if (r() < .55) [v[a], v[b]] = [v[b], v[a]]; else v.splice(b, 0, ...v.splice(a, 1)); at.forEach((i, q) => { next[i] = v[q]; }); }
    const c = evaluate(S, next);
    if (c < cost || r() < Math.exp((cost - c) / T)) { order = next; cost = c; }
    if (cost < best - .01) { best = cost; stale = 0; } else if (++stale > 400) break;
  }
  if (cost > 0) return null;
  evaluate(S, order, true);
  return { bends, order, at, L: Array.from(S.buf.L), step: db.step };
}
function pickNamed(r, list) { for (let i = 0; i < 40; i++) { const s = pick(r, list); if (s.named || r() < .15) return s; } return pick(r, list); }

/**
 * A straight need not be dead straight. Each one may bow or snake gently between its two ends, leaving
 * both end points and both end directions untouched, so the closed-loop solution still holds exactly.
 */
function bowed(L, amp, snake) {
  const f = u => { const t = u / L * TAU; return snake ? amp * Math.sin(t) * (1 - Math.cos(t)) / 1.3 : amp * (1 - Math.cos(t)) / 2; };
  const n = Math.max(1, Math.round(L / 4)); return Array.from({ length: n + 1 }, (_, i) => [L * i / n, i === 0 || i === n ? 0 : f(L * i / n)]);
}

/** Expand a solved layout into evenly spaced samples and an ordered list of pieces. dice: how each straight fell out the first time, to be written down or, with replay, followed. */
function lay(sol, r, o, dice, replay) {
  const from = sol.from || { x: 0, y: 0, h: 0 }, P = [], pieces = [], n = sol.order.length; let { x, y, h } = from, s = 0;
  const put = (k, d, piece) => { P.push({ x, y, h, k, s, piece }); const m = h + k * d / 2; x += Math.cos(m) * d; y += Math.sin(m) * d; h += k * d; s += d; };
  const place = i => { const e = sol.bends[sol.order[i]].src; return e.plain && !sol.field ? 'city' : e.place === 'oval' ? 'oval' : 'country'; };
  sol.order.forEach((id, i) => {
    const src = sol.at.get(i), L = sol.L[i], id0 = pieces.length, s0 = s, before = place((i + n - 1) % n), after = place(i);
    const urban = (before === 'city') + (after === 'city'), was = replay && dice[i], motor = was ? was.motor && L > 240 : i > 0 && L > 240 && o.world !== 'country' && !sol.field && r() < [.4, .6, .12][urban];
    // Bow: up to 30 m sideways, on a radius that is still flat out and gets no kerbs.
    const snake = was ? was.snake && L > 200 : L > 200 && r() < .42 && !(i === 0 && o.world === 'street'), swing = was ? was.swing && L < 900 : i === 0 && o.world === 'street' && L < 900 && r() < .4, tight = swing ? 1 / 400 : i === 0 ? 1 / 900 : 1 / 430, side = was ? was.side : r() < .5 ? -1 : 1, much = was ? was.much : r(), amp = side * (.45 + .55 * much) * Math.min(swing ? 24 : i === 0 ? 13 : (sol.base || n) === 2 ? 16 : o.world === 'street' ? 20 : 30, tight * L * L / (snake ? 62 : 19.8));
    const q = bowed(L, L > 70 ? (sol.bow ? Math.max(-sol.bow[i], Math.min(sol.bow[i], amp)) : amp) : 0, snake), c = Math.cos(h), z = Math.sin(h), x0 = x, y0 = y, m = q.length - 1;
    const W = q.map(([u, v]) => [x0 + c * u - z * v, y0 + z * u + c * v]), dir = W.slice(1).map((w, j) => Math.atan2(w[1] - W[j][1], w[0] - W[j][0])), turn = (a, b) => Math.atan2(Math.sin(b - a), Math.cos(b - a));
    for (let j = 0; j < m; j++) {
      const d = Math.hypot(W[j + 1][0] - W[j][0], W[j + 1][1] - W[j][1]), into = j ? turn(dir[j - 1], dir[j]) / 2 : turn(h, dir[0]), k = m === 1 ? 0 : (turn(dir[j ? j - 1 : 0], dir[Math.min(m - 1, j + 1)])) / (2 * d);
      P.push({ x: W[j][0], y: W[j][1], h: j ? h + turn(h, dir[j - 1] + into) : h, k, s, piece: id0 }); s += d;
    }
    [x, y] = W[m];
    const coin = was ? was.coin : !motor && i > 0 && urban === 1 && r() < .5; if (dice && !was) dice[i] = { motor, snake, swing, side, much, coin };
    const where = motor ? 'highway' : i === 0 ? (o.world === 'street' ? 'city' : 'country') : urban === 2 || coin ? 'city' : 'country', own = where === 'city' ? (i ? null : { name: 'Start/finish straight', plain: true, cat: 'street', origin: { name: 'City streets', country: '' }, len: L }) : src || null;
    pieces.push({ type: 'straight', src: own, name: own ? own.name : motor ? 'Highway' : sol.names?.[i] || 'Link', s0, len: s - s0, start: i === 0, place: where });
    const b = sol.bends[id];
    pieces.push({ type: 'bend', src: b.src, name: b.src.name, s0: s, len: b.dk.length * sol.step, ang: b.ang, place: after, ...(sol.keys && { key: sol.keys[i] }) });
    for (const dk of b.dk) put(dk / sol.step, sol.step, pieces.length - 1);
  });
  return { P, pieces, length: s, closure: Math.hypot(x - from.x, y - from.y), turn: h - from.h };
}

function segCross(a, b, c, d) {
  const o = (p, q, r) => (q.x - p.x) * (r.y - p.y) - (q.y - p.y) * (r.x - p.x);
  return o(a, b, c) * o(a, b, d) < 0 && o(c, d, a) * o(c, d, b) < 0;
}
/** Independent full-resolution check: crossings, and the tightest gap between separate parts of the road. */
export function inspect(P, length) {
  const n = P.length, grid = new Map(), C = 24; let gap = Infinity; const cross = [];
  const near = [], key = (a, b) => a * 65536 + b;
  P.forEach((p, i) => { const k = key(Math.floor(p.x / C), Math.floor(p.y / C)); grid.has(k) ? grid.get(k).push(i) : grid.set(k, [i]); });
  for (let i = 0; i < n; i++) {
    const p = P[i], gx = Math.floor(p.x / C), gy = Math.floor(p.y / C);
    for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) for (const j of grid.get(key(gx + a, gy + b)) || []) {
      if (j <= i + 1) continue; const q = P[j], ds = q.s - p.s, arc = Math.min(ds, length - ds);
      if (arc > 9 && segCross(p, P[(i + 1) % n], q, P[(j + 1) % n])) cross.push([i, j]);
      if (arc > 64) near.push([i, j, Math.hypot(p.x - q.x, p.y - q.y)]);
    }
  }
  const by = (a, b) => Math.min(Math.abs(P[a].s - P[b].s), length - Math.abs(P[a].s - P[b].s)) < 90;
  for (const [i, j, d] of near) if (!cross.some(([a, b]) => by(i, a) && by(j, b))) gap = Math.min(gap, d);
  return { crossings: cross.length, cross, gap };
}

function elevate(P, pieces, length, r, amount, cross) {
  const waves = Array.from({ length: 5 }, (_, i) => ({ a: r() * TAU, f: TAU / (2600 / (1 + i * .75)), p: r() * TAU, w: (13 + r() * 9) / (1 + i * .9) }));
  const base = (x, y) => waves.reduce((z, w) => z + w.w * Math.sin((x * Math.cos(w.a) + y * Math.sin(w.a)) * w.f + w.p), 0);
  const drift = pieces.reduce((a, p) => a + (p.src?.dz || 0), 0); let acc = 0; const start = pieces.map(p => { const v = acc; acc += p.src?.dz || 0; return v; });
  for (const p of P) {
    const q = pieces[p.piece], t = Math.min(1, (p.s - q.s0) / q.len), e = t * t * (3 - 2 * t);
    p.z = base(p.x, p.y) + start[p.piece] + (q.src?.dz || 0) * e - drift * p.s / length;
  }
  const n = P.length;
  for (let pass = 0; pass < 6; pass++) { const z = P.map(p => p.z); for (let i = 0; i < n; i++) P[i].z = (z[(i + n - 2) % n] + 2 * z[(i + n - 1) % n] + 3 * z[i] + 2 * z[(i + 1) % n] + z[(i + 2) % n]) / 9; }
  let grade = 0; for (let i = 0; i < n; i++) { const a = P[i], b = P[(i + 1) % n], d = i === n - 1 ? length - a.s : b.s - a.s; grade = Math.max(grade, Math.abs(b.z - a.z) / d); }
  const f = amount * Math.min(1, .15 / (grade * amount || 1)); let lo = Infinity, hi = -Infinity;
  for (const p of P) p.z *= f;
  const levels = lift(P, length, cross, cross.map(() => r() < .5));
  for (const p of P) { lo = Math.min(lo, p.z); hi = Math.max(hi, p.z); }
  for (const p of P) p.z -= lo;
  camber(P, pieces); return { levels, climb: hi - lo, grade: grade * f, base: (x, y) => base(x, y) * f - lo };
}
/** Crossover: lift one road and sink the other until a car, a deck and some air fit between them. */
function lift(P, length, cross, tunnel) {
  return cross.map(([i, j], k) => { const [over, under] = P[i].z >= P[j].z ? [i, j] : [j, i], add = Math.max(0, 10.5 - P[over].z + P[under].z) / 2;
    P.forEach(p => { for (const [q, sg] of [[over, 1], [under, -1]]) { let d = Math.abs(p.s - P[q].s); d = Math.min(d, length - d); if (d < 210) p.z += sg * add * (d < 30 ? 1 : .5 + .5 * Math.cos((d - 30) / 180 * Math.PI)); } });
    return { over, under, tunnel: tunnel[k] }; });
}
function camber(P, pieces) {
  const n = P.length;
  // Banking: published figures where known, otherwise a little camber into the corner.
  const bank = P.map(p => { const q = pieces[p.piece]; if (q.type !== 'bend') return 0; const b = q.src.bank ?? Math.min(4, Math.abs(p.k) * 260); return Math.sign(p.k) * b * RAD * Math.min(1, Math.abs(p.k) * 320); });
  for (let i = 0; i < n; i++) { let b = 0; for (let j = -7; j <= 7; j++) b += bank[(i + j + n) % n]; P[i].bank = b / 15; }
  { const b = P.map(p => p.bank); for (let i = 0; i < n; i++) { let a = 0; for (let j = -5; j <= 5; j++) a += b[(i + j + n) % n]; P[i].bank = a / 11; } }        // ease in and out of the banking
}
/**
 * Heights after a corner has moved. The hills stay, and so does every piece of road that did not move; the new stretch follows the ground
 * between its two ends and is graded where that would be too steep, or it is 'steep' and cannot be built. A crossover that moved is lifted again.
 */
function regrade(P, pieces, length, home, cross, like = k => k) {
  const n = P.length, H = home.points, m = H.length, j0 = H.findIndex((p, i) => i && p.piece === 0 && H[i - 1].piece !== 0), split = (at, k) => { const l = Array.from({ length: pieces.length }, () => []); for (let i = 0; i < k; i++) { const p = at(i); l[p.piece].push(p); } return l; }, A = split(i => H[(i + j0) % m], m), B = split(i => P[i], n), near = (p, q) => Math.abs(p.x - q.x) + Math.abs(p.y - q.y) < .05;
  const held = new Uint8Array(n); let i = 0, kept = 0; pieces.forEach((_, k) => { const a = A[like(k)] || [], b = B[k], same = a.length === b.length && b.length && near(a[0], b[0]) && near(a.at(-1), b.at(-1)); b.forEach((p, j) => { if (same) { p.z = a[j].z; held[i] = 1; kept++; } i++; }); }); if (kept < n) {
    const off = i => (kept ? P[i].z - home.base(P[i].x, P[i].y) : 0); let i0 = held.indexOf(1); if (!kept) for (const p of P) p.z = Math.max(.2, home.base(p.x, p.y)); else for (let u = 1; u <= n;) { const i = (i0 + u) % n; if (held[i]) { u++; continue; } let k = 0; while (!held[(i + k) % n]) k++;
      const a = (i + n - 1) % n, b = (i + k) % n, da = off(a), db = off(b); for (let j = 0; j < k; j++) { const p = P[(i + j) % n], t = (j + 1) / (k + 1); p.z = Math.max(.2, home.base(p.x, p.y) + da + (db - da) * t * t * (3 - 2 * t)); } u += k; }
    const step = i => (i === n - 1 ? length : P[i + 1].s) - P[i].s; for (let q = 0; q < 30; q++) { const z = P.map(p => p.z); for (let i = 0; i < n; i++) if (!held[i]) P[i].z = (z[(i + n - 1) % n] + 2 * z[i] + z[(i + 1) % n]) / 4; }
    for (let q = 0; q < 1500; q++) { let hit = false; for (let i = 0; i < n; i++) { const j = (i + 1) % n; if (held[i] && held[j]) continue; const cap = .13 * step(i), d = P[j].z - P[i].z; if (Math.abs(d) <= cap * 1.01) continue; const e = Math.abs(d) - cap, sg = Math.sign(d), wi = held[i] ? 0 : held[j] ? 1 : .5; P[i].z += sg * e * wi; P[j].z -= sg * e * (1 - wi); hit = true; } if (!hit) break; if (q === 1499 && P.some((p, i) => !(held[i] && held[(i + 1) % n]) && Math.abs(P[(i + 1) % n].z - p.z) > .165 * step(i))) return 'steep'; } }
  const levels = lift(P, length, cross, home.levels.map(l => l.tunnel)), low = Math.min(...P.map(p => p.z)); if (low < 0) for (const p of P) p.z = Math.max(0, p.z);
  let lo = Infinity, hi = -Infinity, grade = 0; for (let i = 0; i < n; i++) { lo = Math.min(lo, P[i].z); hi = Math.max(hi, P[i].z); const b = P[(i + 1) % n], d = i === n - 1 ? length - P[i].s : b.s - P[i].s; grade = Math.max(grade, Math.abs(b.z - P[i].z) / d); }
  camber(P, pieces); return { levels, climb: hi - lo, grade, base: home.base };
}

/**
 * Water crossings, chosen on the finished lap wherever the road is straight.
 * bay: one crossing over the mouth of a bay that fills the inside of the lap; the lap runs round its shore.
 * islands: two to four crossings, each square to the gap between two islands and no longer than it has to be.
 * was: the crossings before a corner moved. With keep they stay exactly where they are or there is no answer; without, they stay as close as they can.
 */
function strait(P, L, pieces, r, mode, ease2 = 1, W = mode === 'bay' ? 190 + r() * 110 : 130 + r() * 60, was = null) {
  const n = P.length, step = 3, k = Math.round(W / 4), sites = [], at = i => P[(i % n + n) % n];
  const site = i => { let bad = 0, ok = true; for (let j = -12; j < k + 12 && ok; j++) { const q = at(i + j), c = Math.abs(q.k); if (c > (j < 0 || j > k ? ease2 / 120 : ease2 / 230)) ok = false; bad += c; } for (let j = -24; j < k + 24 && ok; j += 3) if (at(i + j).piece === 0) ok = false; return ok && { i, bad: bad * 4 + (was ? Math.min(...was.runs.map(q => Math.hypot(at(i).x - q.a[0], at(i).y - q.a[1]))) / 90 : 0) }; };
  if (was?.keep) for (const q of was.runs) { const i = P.findIndex(p => Math.hypot(p.x - q.a[0], p.y - q.a[1]) < .5), v = i >= 0 && Math.hypot(at(i + k).x - q.b[0], at(i + k).y - q.b[1]) < .5 && site(i); if (!v) return null; sites.push({ ...v, kind: q.kind }); } else for (let i = 0; i < n; i += 4) { const q = site(i); if (q) sites.push(q); }
  let best = null; const wide = (i, j) => Math.hypot(P[i].x - P[j].x, P[i].y - P[j].y);
  const inside = (x, y) => { let odd = false; for (let i = 0, j = n - 1; i < n; j = i, i++) { const p = P[i], q = P[j]; if (p.y > y !== q.y > y && x < (q.x - p.x) * (y - p.y) / (q.y - p.y) + p.x) odd = !odd; } return odd; };
  if (mode === 'bay') for (const q of sites) {
    const m = at(q.i + (k >> 1)), co = Math.cos(m.h), si = Math.sin(m.h), inward = inside(m.x - si * 12, m.y + co * 12) ? 1 : -1; let ok = true, room = 1e9;
    for (let j = 0; j < n && ok; j += 2) { const f = (j - q.i + n) % n; if (f < k + 6 || f > n - 7) continue; const p = P[j], t = Math.abs((p.x - m.x) * co + (p.y - m.y) * si), v = (-(p.x - m.x) * si + (p.y - m.y) * co) * inward; if (t < W / 2 + 70 && v < -25 || t < W / 2 && v > -25 && v < 210) ok = false; } if (!ok) continue;
    let deep = 0; for (let u = 150; u < 900; u += 40) for (const o of [-240, -120, 0, 120, 240]) { const x = m.x - si * inward * u + co * o, y = m.y + co * inward * u + si * o; let d = 1e9; for (let j = 0; j < n; j += 6) d = Math.min(d, sq(P[j].x - x) + sq(P[j].y - y)); if (d > 150 * 150 && inside(x, y)) deep++; } if (deep < 5 && !was?.keep) continue;
    const bad = q.bad - Math.min(30, deep) * .12 + r() * .5; if (!best || bad < best.bad) best = { bad, inward, runs: [[q.i, k]] };
  } else for (let t = 0; t < (was?.keep ? 1 : 320) && (sites.length > 3 || was?.keep); t++) {
    const M = was && t < 200 ? was.runs.length : Math.max(2, Math.min(4, Math.round(L / 1500 + r() * 1.4 - .7))), own = (was?.keep ? sites : Array.from({ length: M }, () => pick(r, sites))).sort((a, b) => a.i - b.i), arc = own.map((q, j) => ((own[(j + 1) % M].i - q.i - k + n - 1) % n) + 1); if (new Set(own.map(q => q.i)).size < M || arc.some(a => a * 4 < 520 || a > n * .72)) continue;
    // which island each sample stands on, and how far along the road it is from the water
    const id = new Int8Array(n).fill(-1), sh = new Float32Array(n); own.forEach((q, j) => { for (let u = 0; u < arc[j]; u++) { const i = (q.i + k + u) % n; id[i] = j; sh[i] = Math.min(u, arc[j] - u) * 4; } });
    let ok = true; for (let i = 0; i < n && ok; i += step) if (id[i] >= 0) for (let j = i + step; j < n; j += step) if (id[j] >= 0 && id[j] !== id[i] && wide(i, j) < W * .94 + Math.min(95, .7 * Math.max(sh[i], sh[j]))) { ok = false; break; } if (!ok) continue;
    let bad = own.reduce((a, q) => a + q.bad, 0) - M * .7; for (let j = 0; j < M; j++) { let town = 0; for (let u = 0; u < arc[j]; u += 4) if (pieces[P[(own[j].i + k + u) % n].piece].place === 'city') town += 4 / arc[j]; bad += Math.min(town, Math.abs(1 - town)) * 3; } if (!best || bad < best.bad) best = { bad, runs: own.map(q => [q.i, k]) };
  }
  if (!best) return null;
  const { runs } = best, flat = 1.5, ease = t => { t = Math.max(0, Math.min(1, t)); return t * t * (3 - 2 * t); }, kinds = runs.map(() => 'bridge'), dry = runs.map((_, q) => q).filter(q => { const [i, k] = runs[q]; for (let j = -80; j < k + 80; j++) { const p = P[(i + j + 2 * n) % n]; if (p.piece === 0 || (j > -46 && j < k + 46 && Math.abs(p.k) > 1 / 110)) return false; } return true; });
  if (was) runs.forEach(([i], q) => { if (dry.includes(q) && !kinds.includes('tunnel') && was.runs.some(w => w.kind === 'tunnel' && Math.hypot(P[i].x - w.a[0], P[i].y - w.a[1]) < 400)) kinds[q] = 'tunnel'; }); else if (dry.length && r() < (mode === 'bay' ? .2 : .5)) kinds[pick(r, dry)] = 'tunnel';
  const from = ([i, k]) => P.map((_, j) => { const f = (j - i + n) % n; return f < k ? 0 : Math.min(f - k + 1, n - f) * 4; });          // metres of road to the shore
  const away = runs.map(from); P.forEach((p, i) => { p.z = flat + (p.z - flat) * ease((Math.min(...away.map(d => d[i])) - 260) / 420); });
  for (let q = 0; q < 6; q++) { const z = P.map(p => p.z); P.forEach((p, i) => { p.z = (z[(i + n - 1) % n] + 2 * z[i] + z[(i + 1) % n]) / 4; }); }
  { const cap = .1; for (let q = 0; q < 400; q++) { let hit = false; for (let i = 0; i < n; i++) { const a = P[i], b = P[(i + 1) % n], d = b.z - a.z; if (Math.abs(d) > cap * 4.05) { const e = (Math.abs(d) - cap * 4) / 2 * Math.sign(d); a.z += e; b.z -= e; hit = true; } } if (!hit) break; } }
  P.forEach(p => { p.gz = p.z; });
  runs.forEach(([i, k], q) => { const half = k * 2; P.forEach((p, j) => { const d = away[q][j], f = (j - i + n) % n, x = d ? half + d : Math.abs(f * 4 - half); if (kinds[q] === 'bridge') { p.z += 13 * ease(1 - x / (half + 130)); if (!d || d < 30) p.span = true; } else { p.z -= 16 * ease(1 - (x - half + 10) / 280) + (d ? 0 : 3 * ease(1 - x / half)); if (d < 280) p.sub = true; } }); });
  return { mode, W, kinds, inward: best.inward, runs: runs.map(([i, k]) => ({ i, k })), mainland: was ? was.mainland : mode === 'islands' && r() < .4 };
}

/** Quasi-steady lap simulation for a modern single-seater. */
function simulate(P, length) {
  const n = P.length, ds = i => (i === n - 1 ? length : P[i + 1].s) - P[i].s, vmax = 94;
  const k = P.map((_, i) => { let a = 0; for (let j = -2; j <= 2; j++) a += Math.abs(P[(i + j + n) % n].k); return a / 5; });
  const v = k.map((c, i) => { const g = 9.81 * (1 + Math.min(.5, Math.abs(P[i].bank) * .9)), den = c - .00135; return den <= 0 ? vmax : Math.min(vmax, Math.sqrt(1.75 * g / den)); });
  for (let pass = 0; pass < 2; pass++) {
    for (let i = 0; i < n; i++) { const j = (i + 1) % n, a = Math.max(.4, Math.min(13, 780 / Math.max(v[i], 20) - .00125 * sq(v[i]))); v[j] = Math.min(v[j], Math.sqrt(sq(v[i]) + 2 * a * ds(i))); }
    for (let i = n - 1; i >= 0; i--) { const j = (i + 1) % n, b = 16 + .0042 * sq(v[j]); v[i] = Math.min(v[i], Math.sqrt(sq(v[j]) + 2 * b * ds(i))); }
  }
  let t = 0; for (let i = 0; i < n; i++) { P[i].v = v[i]; P[i].t = t; t += ds(i) / ((v[i] + v[(i + 1) % n]) / 2); }
  return { lap: t, top: Math.max(...v), slow: Math.min(...v) };
}

export { townName, streetName };

/** The sample on the start/finish line, part-way down the grid straight, and the middle of the map. Added up from the line on: another order rounds differently, and links count on every digit. */
const startLine = lap => lap.P.findIndex(p => p.s >= Math.min(lap.pieces[0].len * .62, Math.max(196, lap.pieces[0].len * .4)));
const middle = lap => { const n = lap.P.length, line = startLine(lap); let x = 0, y = 0; for (let i = 0; i < n; i++) { const p = lap.P[(i + line) % n]; x += p.x / n; y += p.y / n; } return [x, y]; };
/** From a road on the drawing board to a circuit: the line, heights, water, banking and a lap time. wet finds the water crossings; null when there is no place for them. */
function dress(lap, check, [mx, my], r, heights, airfield, wet, first = null, like) {
  const line = startLine(lap), off = lap.P[line].s, n = lap.P.length;
  const P = lap.P.map((_, i) => { const p = { ...lap.P[(i + line) % n] }; p.s = (p.s - off + lap.length) % lap.length; p.x -= mx; p.y -= my; return p; });
  // Elevation needs samples in lay-out order (piece 0 first); speeds need them in lap order.
  const laid = P.map((_, i) => P[(i - line + n) % n]), lapS = laid.map(p => p.s);
  laid.forEach(p => { p.s = (p.s + off) % lap.length; });
  const land = first ? regrade(laid, lap.pieces, lap.length, first, check.cross, like) : elevate(laid, lap.pieces, lap.length, r, heights, check.cross); if (land === 'steep') return land;
  for (const l of land.levels) for (const k of ['over', 'under']) l[k] = (l[k] - line + n) % n;
  laid.forEach((p, i) => { p.s = lapS[i]; });
  let water = null; if (wet) { water = wet(P, lap.length, lap.pieces); if (!water) return null; if (water === 'dry') water = null; else land.climb = Math.max(...P.map(p => p.z)) - Math.min(...P.map(p => p.z)); }
  if (airfield) for (const p of P) p.bank = 0;       // runways and taxiways are laid level
  const sim = simulate(P, lap.length), pieces = lap.pieces.map((p, i) => ({ ...p, id: i, s0: (p.s0 - off + lap.length) % lap.length }));
  return { points: P, pieces, length: lap.length, closure: lap.closure, turn: lap.turn, ...check, ...land, ...sim, strait: water };
}

/** How close parts of the road come to each other that are not simply next to each other along the lap, and where: ROOM metres is what barriers, run-off and a car park need. */
const ROOM = 40;
function crowd(P, length, less = null) {
  const n = P.length, C = 44, grid = new Map(), key = (a, b) => a * 65536 + b; let gap = Infinity, at = -1; for (let i = 0; i < n; i += 2) { const k = key(Math.floor(P[i].x / C), Math.floor(P[i].y / C)), l = grid.get(k); l ? l.push(i) : grid.set(k, [i]); }
  for (let i = 0; i < n; i += 2) { const p = P[i], gx = Math.floor(p.x / C), gy = Math.floor(p.y / C); for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) for (const j of grid.get(key(gx + a, gy + b)) || []) { if (j <= i) continue; const q = P[j], arc = Math.min(q.s - p.s, length - q.s + p.s); if (arc < 130 || less?.(i, j)) continue; const d = Math.hypot(p.x - q.x, p.y - q.y); if (d < gap) { gap = d; at = i; } } } return { gap, at };
}

/**
 * The same circuit with corners dragged somewhere else, made wider or tighter, or added: see reroute.js for moves. Everything that chance decided the first time stays decided, so
 * the rest of the lap, the hills and the bridges stay where they are. Returns a circuit, or { error, at } with the corner in the way, as moves name it.
 */
export function alter(base, moves) {
  const { sol, dice, tape, mid, heights, home, crossings, crowd: before } = base.plan, q = reroute(sol, moves, i => home.pieces[2 * i].place === 'city' || home.pieces[2 * i].place === 'highway' && [i, i + sol.order.length - 1].every(k => sol.bends[sol.order[k % sol.order.length]].src.plain)); if (q.error || q.sol === sol) return q.error ? q : home;
  const { keys, was } = q.sol; if (sol.names) q.sol.names = (keys ? q.sol.names : sol.names).map((v, i) => (Math.abs(q.sol.L[i] - sol.L[was ? was[i].straight : i]) < .01 ? v : undefined));           // it left the runway it was named after
  const lap = lay(q.sol, null, home, was ? was.map(w => (w.split ? { ...dice[w.straight], snake: false, swing: false, much: dice[w.straight].much * .5 } : dice[w.straight])) : dice, true), check = inspect(lap.P, lap.length), P = lap.P, corner = i => { const k = Math.floor(P[i].piece / 2); return keys ? keys[k] : k + 1; }, wrong = (error, i) => ({ error, at: corner(i) });
  if (lap.closure > .01) return { error: 'tight', at: moves[0][0] };
  if (check.crossings !== crossings) return wrong('cross', check.cross[0]?.[0] || 0);
  const near = check.cross.map(l => l.map(i => P[i].s)), arc = (a, b) => Math.min(Math.abs(a - b), lap.length - Math.abs(a - b)), room = crowd(P, lap.length, (i, j) => near.some(([a, b]) => arc(P[i].s, a) < 130 && arc(P[j].s, b) < 130 || arc(P[i].s, b) < 130 && arc(P[j].s, a) < 130));
  if (check.gap < WIDTH + 3 || room.gap < Math.min(ROOM, before) - .5) return wrong('near', room.at < 0 ? 0 : room.at);
  const old = home.strait && { ...home.strait, runs: home.strait.runs.map(({ i, k }, j) => { const at = f => { const p = home.points[(i + f) % home.points.length]; return [p.x, p.y]; }; return { a: at(0), b: at(k), kind: home.strait.kinds[j] }; }) };
  let turn = 0; const done = dress(lap, check, mid, () => tape[turn++ % tape.length], heights, home.airfield, old && ((P, L, pieces) => { const r = rngFrom(`${home.seed}|bay|moved`), go = (ease, keep) => strait(P, L, pieces, r, old.mode, ease, old.W, { ...old, keep }); return go(1.6, true) || go(1, false) || go(1.6, false); }), home.strait ? null : home, was && (k => (k % 2 ? 2 * was[k >> 1].bend + 1 : was[k >> 1].split ? -1 : 2 * was[k >> 1].straight))); if (done === 'steep') return { error: 'steep', at: moves[moves.length - 1][0] };
  if (!done) return { error: 'water', at: moves[moves.length - 1][0] }; const c = { ...home, ...done, moved: moves }; return Object.defineProperty(c, 'plan', { value: base.plan });
}

/** Where on the map the middle of the straight after corner k was before anybody changed anything: an added corner is so far from there. */
export function anchor(c, k) { const { sol, mid } = c.plan, [x, y] = middles(sol)[k - 1]; return [x - mid[0], y - mid[1]]; }

/** Generate a circuit. Same seed and options always give the same lap. moves: corners that somebody dragged elsewhere, see alter(). */
export function generate(db, opts) {
  const { moves = null, ...rest } = opts || {}, o = { seed: 'randomgp', corners: 14, cats: ['f1', 'gp', 'legend', 'us', 'game'], relief: 1, world: 'mixed', land: 'any', ...Object.fromEntries(Object.entries(rest).filter(([, v]) => v !== undefined)), version: VERSION };
  if (!o.cats.length) o.cats = ['f1'];
  // `land` may name a landscape from settings.js: a terrain with a nature, houses and place names of its own. Links from before had it as `world`.
  o.layout = o.layout || 'any'; let id = PLACES[o.land] ? o.land : null; if (PLACES[o.world]) { id = o.world; o.world = PLACES[id].world; } else if (o.land === 'any') id = anyPlace(rngFrom(`${o.seed}|place`), o.world);
  const place = id ? PLACES[id] : null; if (place) { o.setting = id; if (o.land === 'any' || PLACES[o.land]) o.land = place.land; if (o.layout === 'any') o.layout = place.layout || 'any'; }
  o.nature = place?.nature || anyNature(rngFrom(`${o.seed}|nature`), o); const rolling = o.relief * natureOf(o).relief * (place?.relief || 1) * (o.land === 'lake' || o.land === 'isle' ? .5 : 1);
  const r = rngFrom(`${o.seed}|${o.corners}|${[...o.cats].sort().join()}|${o.world}|${o.layout}${o.setting ? '|' + o.setting : ''}`);
  o.style = o.world === 'street' ? 'street' : o.world === 'airport' ? 'airfield' : o.layout !== 'any' ? o.layout : ['tilke', 'classic', o.world === 'semi' ? 'street' : 'free', 'free'][Math.floor(r() * 4)];
  const sea = rngFrom(`${o.seed}|bay`), bay = o.world === 'airport' ? null : o.land === 'bay' || o.land === 'islands' ? o.land : o.land === 'any' && o.world !== 'airport' && sea() < .24 ? (sea() < .5 ? 'bay' : 'islands') : null;
  for (let attempt = 1; attempt <= 400; attempt++) {
    const eight = o.world !== 'airport' && o.corners > 8 && r() < .34 && !bay, flying = o.world === 'airport' && o.corners > 2, chosen = flying ? null : o.corners < 5 ? chooseFew(db, r, o) : choosePieces(db, r, o, eight); if (!chosen && !flying) continue;
    let sol = flying ? airfieldLap(db, r, o, attempt) : settle(db, r, chosen, o); if (!sol) continue; if (o.world === 'airport' && !flying) sol = airfieldAround(sol, r);
    const dice = [], tape = [], lap = lay(sol, r, o, dice), check = inspect(lap.P, lap.length);
    if (lap.closure > .01 || check.crossings !== (eight ? 1 : 0) || check.gap < WIDTH + 3) continue;
    const mid = middle(lap), airfield = sol.field ? shiftField(sol.field, ...mid) : null, heights = rolling * (o.world === 'street' ? .55 : airfield ? 0 : 1);
    const done = dress(lap, check, mid, () => { const v = r(); tape.push(v); return v; }, heights, airfield, bay && ((P, L, pieces) => { const water = strait(P, L, pieces, sea, bay, attempt < 60 ? 1 : 1.5) || (attempt > 160 ? strait(P, L, pieces, sea, bay === 'bay' ? 'islands' : 'bay', 1.6) : null); return water || (o.land !== 'any' || attempt < 90) && attempt < 330 ? water : 'dry'; }));
    if (!done) continue;
    const c = { ...o, ...christen(rngFrom(`${o.seed}|${o.setting || o.world}|${o.corners}|name`), { world: o.world, sea: !!done.strait, tongues: place?.tongues }), ...done, airfield, attempts: attempt };
    Object.defineProperty(c, 'plan', { value: { sol, dice, tape, mid, heights, home: { ...c }, crossings: check.crossings, crowd: crowd(lap.P, lap.length).gap } });      // everything alter() needs; not part of what the circuit is
    if (!moves?.length) return c; const other = alter(c, moves); return other.error ? Object.assign(c, { refused: other }) : other;
  }
  return null;
}
