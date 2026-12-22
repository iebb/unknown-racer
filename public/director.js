// The director of the race film. The whole race is on tape before the first cut is made, so a pass, a crash or the flag is known in advance:
// the camera is there some seconds early and stays until it is over. In between it follows the closest fight, those at the front first.
// readRace() finds what happened, createFilmPlan() makes the list of shots: { a, b } in seconds on the tape, a camera of tvcams.js and what
// it is about. Every camera is tried out on paper first: is the car in sight all the time, does the camera stand clear, how fast must it pan.
// The same tape gives the same film. No DOM, no three.js.
import { rngFrom } from './generator.js';
import { RATE } from './replay.js';
import { findPlaces, createCameras, ROOF } from './tvcams.js';
import { fences, behindBanner } from './lookout.js';

export const SHORTEST = 3; const S = 4, LONGEST = 8, clamp = (a, lo, hi) => Math.max(lo, Math.min(hi, a));

/** What happened, and when: go (lights out), flag (the winner is home), passes, crashes and stops, all in seconds on the tape. */
export function readRace(tape) {
  const { cast } = tape, L = tape.c.length, from = tape.from, N = Math.max(1, Math.floor((tape.length - from) * S)), o = {}, table = cast.map(a => {
    const g = { on: new Uint8Array(N), x: new Float32Array(N), y: new Float32Array(N), z: new Float32Array(N), h: new Float32Array(N), v: new Float32Array(N), p: new Float32Array(N), i: new Int32Array(N), bits: new Uint8Array(N) };
    for (let n = 0; n < N; n++) if (tape.spot(a.k, from + n / S, o)) { g.on[n] = 1; g.x[n] = o.x; g.y[n] = o.y; g.z[n] = o.z; g.h[n] = o.h; g.v[n] = o.v; g.p[n] = o.progress; g.i[n] = o.i; g.bits[n] = o.bits; } return g; });
  const race = cast.filter(a => a.field), turn = (k, key) => tape.entryTurns(k, key).find(([, v]) => v)?.[0] ?? null, go = race.length ? tape.since('state', 'racing') ?? from : from, done = cast.map(a => (a.field ? turn(a.k, 'done') : null)), out = cast.map(a => (a.field ? turn(a.k, 'out') : null)), flag = done.reduce((m, t) => (t !== null && (m === null || t < m) ? t : m), null);
  const at = t => clamp(Math.round((t - from) * S), 0, N - 1), phases = tape.turns('phase'), green = t => { let v = 'green'; for (const [s, q] of phases) if (s <= t) v = q; return v === 'green'; };
  // a pass: behind for three seconds, then ahead for four, both on the road at racing speed, nobody in the pits, no yellow flags
  const passes = []; for (const a of race) for (const b of race) {
    if (a === b) continue; const A = table[a.k], B = table[b.k]; for (let n = 1; n < N; n++) {
      if (!A.on[n] || !B.on[n] || !A.on[n - 1] || !B.on[n - 1] || !(A.p[n - 1] <= B.p[n - 1] && A.p[n] > B.p[n])) continue; const t = from + n / S; if (t < go + 1 || (A.bits[n] | B.bits[n]) & 24 || A.v[n] < 14 || B.v[n] < 14 || !green(t) || done[a.k] !== null && t > done[a.k] || done[b.k] !== null && t > done[b.k] || out[b.k] !== null && t > out[b.k] - 3) continue;
      let ok = true; for (let m = Math.max(0, n - 3 * S); m < n && ok; m++) if (A.on[m] && B.on[m] && (A.p[m] > B.p[m] + .5 || (A.bits[m] | B.bits[m]) & 24) && from + m / S > go + 1) ok = false; for (let m = n; m < Math.min(N, n + 4 * S) && ok; m++) if (A.on[m] && B.on[m] && A.p[m] < B.p[m] - .5 && !(done[a.k] !== null && from + m / S > done[a.k])) ok = false; if (!ok) continue;
      const f = (B.p[n - 1] - A.p[n - 1]) / Math.max(.01, A.p[n] - A.p[n - 1] - B.p[n] + B.p[n - 1]), when = t - (1 - clamp(f, 0, 1)) / S, lead = race.filter(q => q !== a && table[q.k].on[n] && table[q.k].p[n] > A.p[n]).length; passes.push({ kind: 'pass', t: when, a: a.k, b: b.k, place: lead + 1, lap: Math.max(1, Math.floor(A.p[n] / L) + 1), start: when < go + 12, slow: B.v[n] < A.v[n] * .55 });
    } }
  passes.sort((p, q) => p.t - q.t); const crashes = [], stops = [];
  for (const a of cast) { const g = table[a.k]; if (a.kind) continue; let hit = -99, inn = null; for (let n = 1; n < N; n++) { const t = from + n / S; if (!g.on[n]) continue; if (g.v[n - 1] - g.v[n] > 9 && !(g.bits[n] & 24) && Math.abs(g.p[n] - g.p[n - 1]) < 40 && t - hit > 6 && t > go + .5 && !(done[a.k] !== null && t > done[a.k])) { hit = t; crashes.push({ kind: 'crash', t: t - .25, a: a.k, out: out[a.k] !== null && Math.abs(out[a.k] - t) < 8 }); } const stood = !!(g.bits[n] & 16); if (stood && inn === null) inn = t; if (!stood && inn !== null) { stops.push({ kind: 'stop', t: inn, to: t, a: a.k }); inn = null; } } }
  for (const a of race) if (out[a.k] !== null && !crashes.some(q => q.a === a.k && Math.abs(q.t - out[a.k]) < 8)) crashes.push({ kind: 'crash', t: out[a.k], a: a.k, out: true }); crashes.sort((p, q) => p.t - q.t);
  return { from, to: tape.length, go, flag, done, out, passes, crashes, stops, table, at, N, green, racing: race.length > 1 };
}

/** Which way a camera sees the grid: a crane in front of the first row, and one behind the last. */
function gridPlaces(c, look, cars) {
  const P = c.points, n = P.length, w = c.scenery, put = (i, o, up) => { const p = P[(i + n) % n]; return { x: p.x - Math.sin(p.h) * o, y: p.y + Math.cos(p.h) * o, z: p.z + up, h: p.h }; }, mid = put(-3 - Math.min(cars, 8), 0, .9), beam = put(0, 0, 6), free = (q, t) => w.overhead(q.x, q.y) > q.z - P[0].z + 6 && look.clear(q.x, q.y, q.z, t.x, t.y, t.z, .5, 6), out = {};
  for (const o of [0, 3, -3, 6, -6]) { const q = put(-1, o, 4.4); if (!out.grid && free(q, mid)) out.grid = { ...q, tx: mid.x, ty: mid.y, tz: mid.z }; }
  for (const back of [2 * cars + 5, 1.5 * cars + 3, cars + 2, 8]) for (const up of [6.6, 5.2]) { const q = put(-3 - Math.round(back), 0, up); if (out.lights || P[(n - 3 - Math.round(back)) % n].tunnel || !free(q, beam)) continue; const d = Math.hypot(beam.x - q.x, beam.y - q.y); out.lights = { ...q, tx: beam.x, ty: beam.y, tz: beam.z - Math.min(2, d * .02), tall: clamp(2 * Math.atan(13 / d) * 57.3, 13, 40) }; } return out;
}

/** How often each camera should be on, all in all, and how well it tells of a pass. */
const SHARE = { mast: .42, low: .13, heli: .15, chase: .11, board: .09, front: .06, back: .04 }, FIGHT = { mast: .35, heli: .3, chase: .25, board: .2, low: -.1, front: 0, back: .05 };

/**
 * plan.shots: the film in order; spans: the parts of the tape it shows. what: 'whole' or 'short' (about `seconds` long, the start, the finish and the best in between).
 * plan.at(f) tells which shot is on f seconds into the film and where on the tape that is; plan.film(t) the other way round. plan.other(k) puts another camera on shot k.
 */
export function createFilmPlan(tape, look, { what = 'short', seconds = 60, mount = null, facts = readRace(tape), places = findPlaces(tape.c, look) } = {}) {
  const { c, cast } = tape, P = c.points, n = P.length, { from, to, go, flag, done, out, passes, crashes, stops, table, at, racing } = facts, cams = createCameras(tape, look, { mount }), veiled = places.veiled ||= fences(c), r = rngFrom('film' + c.seed + cast.length + Math.round(to)), mine = cast.find(a => a.mine)?.k ?? -1, orders = new Map(), order = t => { const s = Math.round(t); if (!orders.has(s)) orders.set(s, tape.order(clamp(s, from, to))); return orders.get(s); };
  const front = p => 1 / (.7 + p * .16);

  // ---------------------------------------------------------------- what is worth seeing
  /** The best story from t on for some seconds: { a, b } = the one behind and the one ahead of a fight, or one car alone. */
  const recent = []; function story(t, len) {
    if (!racing) return { a: mine >= 0 ? mine : cast.find(q => !q.kind)?.k ?? 0, b: -1, v: 0 }; const l0 = order(t), l1 = order(Math.min(to, t + len)); let best = null; const offer = q => { for (const [k, m] of recent) if (k === q.a || k === q.b) q.v -= m; if (!best || q.v > best.v) best = q; };
    const on = k => table[k].on[at(t)] && table[k].on[at(t + len)] && !(table[k].bits[at(t)] & 24) && !(table[k].bits[at(t + len)] & 24), gap = (l, a, b) => { const x = l.find(q => q.k === a), y = l.find(q => q.k === b); return x && y ? Math.abs(x.gap - y.gap) + Math.abs(x.down - y.down) * 60 : 99; };
    l0.forEach((q, i) => { if (q.out || q.done || !on(q.k)) return; const own = q.k === mine ? .5 : 0; offer({ a: q.k, b: -1, v: (i ? .12 : .42) * front(i) + own }); const u = l0[i - 1]; if (!u || u.done || u.out || !on(u.k)) return; const g = (gap(l0, q.k, u.k) + gap(l1, q.k, u.k)) / 2; if (g < 2) offer({ a: q.k, b: u.k, v: (.55 + (2 - g) * .5) * front(i) + (own || (u.k === mine ? .5 : 0)) }); });
    return best || { a: l0.find(q => on(q.k))?.k ?? l0[0]?.k ?? 0, b: -1, v: 0 };
  }

  // ---------------------------------------------------------------- one shot
  const used = new Map(), aired = { all: 0 }, log = [], T = {}, V = {};
  /** What the car is on paper during a shot: where it is four times a second. */
  const steps = (a, b) => { const m = Math.max(2, Math.round((b - a) * S)); return Array.from({ length: m + 1 }, (_, j) => a + (b - a) * j / m); };
  const seenFrom = (q, k, t) => (tape.spot(k, t, T) ? look.clear(q.x, q.y, q.z, T.x, T.y, T.z + ROOF) && !behindBanner(c, q.x, q.y, q.z, T.x, T.y, T.z + ROOF) : true);
  const share = kind => (kind === 'roof' ? 'mast' : kind);
  /** Marks for variety: what has been on too rarely gains, what was on just now loses. */
  function taste(kind, prev) { const s = share(kind), rare = SHARE[s] - (aired[s] || 0) / Math.max(20, aired.all); return clamp(rare * 2.2, -.6, .45) - (prev && share(prev.cam) === s ? (s === 'mast' ? .12 : .75) : 0) - (log.at(-2) && share(log.at(-2).cam) === s && s !== 'mast' ? .3 : 0) + r() * .14; }

  /** Standing cameras that keep the car in sight from a to b. */
  function standing(q, a, b, prev, many = 5) {
    const ts = steps(a, b), g = table[q.a], ix = ts.map(t => (g.on[at(t)] ? g.i[at(t)] : -1)), list = new Set(); for (const j of [0, .25, .5, .75, 1]) { const i = ix[Math.round(j * (ts.length - 1))]; if (i >= 0) for (const p of places.sees[i]) list.add(p); }
    const tries = []; for (const p of list) {
      let hid = 0, near = 1e9, sum = 0, fast = 0, face = 0, was = null, m = 0; for (let j = 0; j < ts.length; j++) { const k = at(ts[j]); if (ix[j] < 0) continue; if (!p.seen[ix[j]]) { hid++; if (hid > 1 || j === 0 || j === ts.length - 1) { hid = 99; break; } } const dx = g.x[k] - p.x, dy = g.y[k] - p.y, d = Math.hypot(dx, dy), dir = Math.atan2(dy, dx); near = Math.min(near, d); sum += d; m++; if (was !== null) fast = Math.max(fast, Math.abs(Math.atan2(Math.sin(dir - was), Math.cos(dir - was))) * S); was = dir; face -= Math.cos(dir - g.h[k]) * (j < ts.length * .6 ? 1 : .35); }
      if (hid > 1 || !m) continue; const low = p.kind === 'low', mean = sum / m; if (near < (low ? 4 : 6.5) || fast > (low ? 2.6 : 1.7)) continue;
      let v = 1 + face / m * .5 - Math.max(0, fast - (low ? 1.4 : .8)) * .7 - Math.max(0, mean - 130) / 160 - Math.max(0, 28 - mean) / 60 - (used.get(p.k) || 0) * .8; if (q.t) { const k = at(q.t), d = Math.hypot(g.x[k] - p.x, g.y[k] - p.y); v += d < 25 ? 0 : d < 130 ? .35 : -.2; }
      if (q.line) { const d = Math.hypot(p.x - P[0].x, p.y - P[0].y); v += 1.1 - Math.min(1.6, d / 70) - (table[q.a].on[at(q.t)] && Math.abs(near) > 90 ? .3 : 0); }
      if (prev?.who === q.a && prev.side && g.on[at(a)]) { const k = at(a), side = Math.sign(-(p.x - g.x[k]) * Math.sin(g.h[k]) + (p.y - g.y[k]) * Math.cos(g.h[k])); if (side !== prev.side) v -= .18; } tries.push({ kind: 'place', cam: p.kind, place: p, v });
    }
    tries.sort((x, y) => y.v - x.v); tries.length = Math.min(tries.length, 40); for (const s of tries) { let m = 0, all = 0; ts.forEach((t, j) => { if (j % 2 || !tape.spot(q.a, t, T)) return; all++; const { x, y, z } = s.place; if (veiled.net(x, y, z, T.x, T.y, T.z + .5)) m++; if (veiled.rail(x, y, z, T.x, T.y, T.z + .3)) m += .8; }); s.v -= m / Math.max(1, all) * 1.1; } tries.sort((x, y) => y.v - x.v); const good = []; for (const s of tries) { if (good.length >= many) break; const fine = ts.map(t => seenFrom(s.place, q.a, t)), bad = fine.filter(f => !f).length; if (bad > ts.length * .06 || !fine[0] || !fine.at(-1)) continue; if (q.t && q.b >= 0 && ts.some(t => Math.abs(t - q.t) < 1.2 && !seenFrom(s.place, q.b, t))) continue; good.push(s); } return good;
  }
  /** Is another car where the camera would be, or the camera in something? */
  const crowded = (s, t, m) => { for (const a of cast) if (a.k !== s.who && tape.spot(a.k, t, T) && Math.hypot(T.x - V.x, T.y - V.y) < m && Math.abs(T.z - V.z) < 3) return true; return false; };
  /** Helicopter: as low as the roofs allow, on the side with the clearest view. */
  function flying(q, a, b) {
    const ts = steps(a, b).filter((_, j) => j % 2 === 0), g = table[q.a], h = g.h[at((a + b) / 2)], base = r() * 6.28; if (ts.some(t => P[g.i[at(t)]]?.tunnel)) return null; let best = null;
    for (let k = 0; k < 8; k++) for (const [up, far] of [[23, 64], [34, 60], [48, 58], [66, 60], [90, 62]]) {
      const turn = base + k * Math.PI / 4, s = { kind: 'heli', cam: 'heli', who: q.a, pair: q.b, pack: q.pack, a, b, turn, out: far, up, drift: (k % 2 ? 1 : -1) * .035 }; let ok = true; for (const t of ts) { cams.view(s, t, V); if (look.top(V.x, V.y) > V.z - 9 || !seenFrom(V, q.a, t) || q.b >= 0 && q.t && !seenFrom(V, q.b, t)) { ok = false; break; } } if (!ok) continue;
      const v = .82 - up / 260 - .12 * Math.cos(turn - h) - Math.abs(Math.sin(turn - h)) * .05; if (!best || v > best.v) best = { ...s, v }; break; } return best;
  }
  /** Cameras on the car or going along with it. For a fight each of them has its own best car. */
  function riding(q, a, b) {
    const list = [], ts = steps(a, b).filter((_, j) => j % 2 === 0), at0 = q.b >= 0, dark = steps(a, b).filter(t => P[table[q.a].i[at(t)]]?.tunnel).length; for (const [kind, who, pair, v] of [['chase', q.a, q.b, at0 ? .72 : .45], ['board', q.a, q.b, at0 ? .72 : .5], ['front', at0 && !q.t ? q.b : q.a, at0 && !q.t ? q.a : -1, at0 ? .55 : .4], ['back', at0 ? q.b : q.a, at0 ? q.a : -1, at0 ? .55 : -.2]]) {
      const g = table[who], s = { kind, cam: kind, who, pair, a, b, v: v + (dark ? .5 : 0) }; if (ts.some(t => !g.on[at(t)] || g.bits[at(t)] & 24)) continue; let jam = 0; if (kind === 'chase' || kind === 'front') for (const t of ts) { cams.view(s, t, V); if (crowded(s, t, 3.4)) jam++; } s.v -= jam / ts.length * 2.5;
      const slow = ts.reduce((m, t) => m + g.v[at(t)], 0) / ts.length; if (slow < 15) s.v -= .5; if (at0 && kind !== 'front') { let far = 0; for (const t of ts) { const o = table[pair], k = at(t); far += Math.hypot(o.x[k] - g.x[k], o.y[k] - g.y[k]); } far /= ts.length; if (far > 45) s.v -= .35; } list.push(s); } return list;
  }
  /** Everything that could show this story from a to b, best first. */
  function options(q, a, b, prev, many) {
    const list = standing(q, a, b, prev, many).map(s => ({ ...s, who: q.a, pair: q.b, pack: q.pack, a, b })), h = flying(q, a, b); if (h) list.push(h); if (!q.line && !q.pack && !q.crash) list.push(...riding(q, a, b)); for (const s of list) s.v += taste(s.cam, prev) + (q.t && q.b >= 0 ? FIGHT[share(s.cam)] : 0); return list.sort((x, y) => y.v - x.v);
  }
  const fallback = (q, a, b) => ({ kind: 'chase', cam: 'chase', who: q.a, pair: q.b, a, b, v: -1 });
  function take(s, q) { const g = table[s.who], k = at((s.a + s.b) / 2); s.about = q.about || null; s.story = q; s.side = s.place ? Math.sign(-(s.place.x - g.x[k]) * Math.sin(g.h[k]) + (s.place.y - g.y[k]) * Math.cos(g.h[k])) : 0; if (s.place) used.set(s.place.k, (used.get(s.place.k) || 0) + 1); const m = share(s.cam), d = s.b - s.a; aired[m] = (aired[m] || 0) + d; aired.all += d; log.push(s); for (const e of recent) e[1] *= .55; for (let j = recent.length - 1; j >= 0; j--) if (recent[j][1] < .04) recent.splice(j, 1); if (!q.t) { recent.push([s.who, .2]); if (s.pair >= 0) recent.push([s.pair, .1]); } return s; }

  // ---------------------------------------------------------------- moments that must be seen, as parts of the tape
  /** From a to b, about one car or two; `w` decides which one stays when two of them are at the same time. */
  const pins = [], pin = (a, b, q, w) => pins.push({ a: Math.max(from, a), b: Math.min(to, b), q, w }), swaps = passes.filter(p => !p.start), pack = racing ? order(go + 1).filter(q => !q.out).map(q => q.k) : [];
  if (racing) {
    for (const p of swaps) pin(p.t - 4, p.t + 2.4, { a: p.a, b: p.b, t: p.t, about: p }, (p.slow ? .5 : 1.2) * front(p.place - 1) * (.8 + .5 * (p.t - go) / Math.max(1, (flag ?? to) - go)) + (p.a === mine || p.b === mine ? .7 : 0));
    for (const e of crashes) { const near = pack.find(k => k !== e.a && Math.abs(table[k].p[at(e.t)] - table[e.a].p[at(e.t)]) < 14) ?? -1; pin(e.t - 2.6, e.t + 3.4, { a: e.a, b: near, t: e.t, about: e, crash: true }, (e.out ? 1.5 : .7) + (e.a === mine ? .6 : 0)); }
    for (const e of stops) pin(e.t - 2.2, Math.min(e.to + 1.2, e.t + 7), { a: e.a, b: -1, t: e.t, about: e, stop: true }, .45 * front(order(e.t).findIndex(q => q.k === e.a)) + (e.a === mine ? .9 : 0));
    if (flag !== null) { const home = done.map((t, k) => [t, k]).filter(q => q[0] !== null).sort((x, y) => x[0] - y[0]), [t, k] = home[0], next = home[1] && home[1][0] - t < 1.2 ? home[1][1] : -1; pin(t - 5.2, t + 2.4, { a: k, b: next, t, line: true, about: { kind: 'flag', t, a: k, b: next } }, 9); }
  }
  /** Keeps the weightiest of those that overlap; two passes close together become one shot of the better one, long enough for both when the cars are the same. */
  function settle(list, a, b) {
    const keep = []; for (const p of [...list].sort((x, y) => y.w - x.w)) { const q = { ...p }; if (q.a < a || q.b > b) { q.a = Math.max(a, q.a); q.b = Math.min(b, q.b); if (q.q.t && (q.q.t < q.a + 1.2 || q.q.t > q.b - .8) || q.b - q.a < SHORTEST) continue; }
      for (const o of keep) { if (q.b <= o.a || q.a >= o.b) continue; if (q.a < o.a && q.q.t < o.a - 1) q.b = Math.min(q.b, o.a); else if (q.b > o.b && q.q.t > o.b + 1.6) q.a = Math.max(q.a, o.b); else q.a = q.b; } if (q.b - q.a >= SHORTEST && !keep.some(o => q.a < o.b && q.b > o.a)) keep.push(q); }
    keep.sort((x, y) => x.a - y.a); let end = a; for (const q of keep) { if (q.a - end < SHORTEST) { const m = q.a - end, was = keep[keep.indexOf(q) - 1]; if (was && was.b - was.a + m <= LONGEST + 1) was.b = q.a; else q.a = end; } end = q.b; } if (keep.length && b - end < SHORTEST) keep.at(-1).b = b; return keep;
  }

  // ---------------------------------------------------------------- which parts of the tape
  const last = flag !== null ? Math.min(to, Math.max(flag + 7, ...[done.filter(t => t !== null).sort((x, y) => x - y)[Math.min(5, done.filter(t => t !== null).length - 1)] + 2].map(t => Math.min(t, flag + 16)))) : to, first = Math.max(from, go - 8), spans = [];
  if (what === 'whole' || !racing || last - first <= seconds * 1.15) { if (!racing && what !== 'whole' && to - from > seconds) spans.push({ a: Math.max(from, to - seconds), b: to }); else spans.push({ a: first, b: last }); }
  else {
    spans.push({ a: Math.max(first, go - 6), b: go + 7.5 }); const end = flag !== null ? { a: flag - 5.2, b: Math.min(last, flag + 5.6) } : { a: last - 8, b: last }; let left = seconds - 13.5 - (end.b - end.a); const rest = settle(pins.filter(p => !p.q.line), go + 7.5, end.a).sort((x, y) => y.w - x.w);
    for (const p of rest) { const d = p.b - p.a; if (left < 3.5) break; if (d <= left + 1.5) { spans.push({ a: p.a, b: p.b }); left -= d; } } for (let t = go + 14; left > 5 && t < end.a - 8; t += 11) { const s = { a: t, b: t + 6 }; if (!spans.some(q => s.a < q.b + 2 && s.b > q.a - 2)) { spans.push(s); left -= 6; } }
    spans.push(end); spans.sort((x, y) => x.a - y.a); for (let j = spans.length - 1; j > 0; j--) if (spans[j].a - spans[j - 1].b < 1.2) { spans[j - 1].b = Math.max(spans[j].b, spans[j - 1].b); spans.splice(j, 1); }
  }
  for (const s of spans) if (s.b - s.a < SHORTEST) s.b = Math.min(to, s.a + SHORTEST);

  // ---------------------------------------------------------------- the shots
  const shots = [], look0 = racing ? gridPlaces(c, look, pack.length) : {}; let prev = null;
  const add = (s, q) => { shots.push(prev = take(s, q)); return s.b; };
  /** From a to b with nothing in particular to show: as long as a camera sees the car, and never a rest too short for a shot of its own. */
  function fill(a, b) {
    while (b - a > .01) {
      const room = b - a, lens = room < 2 * SHORTEST ? [room] : [...new Set([3.3, 4.2, 5.6, 7, LONGEST].map(d => (d >= room - .01 ? room <= LONGEST + .5 ? room : 0 : room - d < SHORTEST ? room - SHORTEST : d)).filter(d => d >= SHORTEST))]; let best = null;
      for (const d of lens) { const q = story(a, d), o = options(q, a, a + d, prev, 2)[0] || fallback(q, a, a + d), v = o.v + q.v * .4 - Math.abs(d - 5.6 - (r() - .5) * 2) * .05; if (!best || v > best.v) best = { v, o, q }; } a = add(best.o, best.q);
    } }
  /** The grid, the lights and the way to the first corner. */
  function start(a, b) {
    if (a >= go) return a; const wait = go - a, all = { a: pack[0], b: -1, pack, about: { kind: 'start', t: go } }; if (look0.grid && wait > SHORTEST + 1.5) { const e = look0.lights ? go - Math.min(3.6, wait - SHORTEST) : go - 1.4; a = add({ kind: 'grid', cam: 'grid', who: pack[0], pair: -1, a, b: e, place: null, spot: look0.grid, v: 1 }, all); }
    if (look0.lights) a = add({ kind: 'lights', cam: 'grid', who: pack[0], pair: -1, a, b: go + 2.2, place: null, spot: look0.lights, v: 1 }, all); const e = Math.min(b, Math.max(a + SHORTEST, go + 7.5)); if (e - a < SHORTEST) return a; const mid = pack[Math.min(2, pack.length - 1)], q = { ...all, a: mid }; return add(options(q, a, e, prev, 3)[0] || fallback(q, a, e), q);
  }
  /** The camera at the box: on the side of the lane away from the garages, or wherever it can stand. */
  function box(q, a, b) { const e = q.about, g = table[q.a], k = at((e.t + e.to) / 2), h = g.h[k], p = P[g.i[k]], o = -(g.x[k] - p.x) * Math.sin(p.h) + (g.y[k] - p.y) * Math.cos(p.h), s = -Math.sign(o) || 1; for (const [u, l, up] of [[6, 5.6, 3.7], [-6.5, 5.6, 3.7], [8, 4.4, 3.6], [9, 2.6, 3.8]]) { const z = g.z[k] + up, spot = { x: g.x[k] + Math.cos(h) * u - Math.sin(h) * l * s, y: g.y[k] + Math.sin(h) * u + Math.cos(h) * l * s, z }; if (look.top(spot.x, spot.y) < z - .4 && seenFrom(spot, q.a, e.t + .1)) return { kind: 'pit', cam: 'pit', who: q.a, pair: -1, a, b, spot, v: 1 }; } return null; }
  for (const s of spans) {
    let a = racing ? start(s.a, s.b) : s.a; for (const p of settle(pins.filter(p => p.b > a && p.a < s.b), a, s.b)) { if (p.a - a > .01) fill(a, p.a); const q = p.q; let o = q.stop ? box(q, p.a, p.b) : null; o ||= options(q, p.a, p.b, prev, 5)[0]; if (!o && q.b >= 0) o = options({ ...q, b: -1 }, p.a, p.b, prev, 5)[0]; a = add(o || fallback(q, p.a, p.b), q); } fill(a, s.b); }
  shots.forEach(s => { if (s.spot && !s.place) s.place = s.spot; }); let f = 0; for (const s of shots) { s.f = f; f += s.b - s.a; }

  const plan = { shots, spans, facts, cams, what, length: f, places,
    at(x) { x = clamp(x, 0, f - 1e-4); let lo = 0, hi = shots.length - 1; while (lo < hi) { const m = (lo + hi + 1) >> 1; shots[m].f <= x ? lo = m : hi = m - 1; } const s = shots[lo]; return { k: lo, shot: s, t: Math.min(s.b, s.a + x - s.f) }; },
    film(t) { const s = shots.find(q => t < q.b) || shots.at(-1); return s.f + clamp(t - s.a, 0, s.b - s.a); },
    /** The same moments through another camera, one after the other each time it is asked. */
    other(k) { const s = shots[k], q = s.story; if (!s.more) { const kinds = new Map(), list = options(q, s.a, s.b, null, 6); for (const o of list) if (!kinds.has(o.cam)) kinds.set(o.cam, o); s.more = [s, ...[...kinds.values()].filter(o => o.cam !== s.cam), ...list.filter(o => o.place && o.place !== s.place && kinds.get(o.cam) !== o)]; if (s.more.length < 2) s.more.push(fallback(q, s.a, s.b)); s.now = 0; } const { more } = s, now = (s.now + 1) % more.length, next = { ...more[now], a: s.a, b: s.b, f: s.f, about: s.about, story: q, more, now }; shots[k] = next; return next; } };
  return plan;
}
