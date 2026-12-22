// The tape: what every car on the road did, twenty times a second, so that a race, a time trial or a free drive can be watched again.
// Positions go into compact blocks of ten seconds, 48 bytes for a car and a sample; the last quarter of an hour is kept. In between two
// samples a car is put on a curve that leaves the first at its own speed and direction and arrives at the second the same way.
// Whatever else a car carries (the place its crew waits for, say) is written down when it changes, whatever it is called, so
// that a part of the game which learns something new about a car finds it in a replay too. No DOM, no three.js: test/replay.mjs runs it.
//
//   const tape = createTape(circuit, 'race');
//   tape.step(cars, race);        // after every physics step of 1/120 s; race may be null
//   tape.at(t)                    // the list of cars t seconds after the start of the tape, always the same objects: draw them like live ones
//   tape.spot(k, t, out)          // only where car k is, for cameras
//   tape.order(t), tape.race(t)   // places and gaps; lights, flags and laps
export const RATE = 20, KEEP = 900;
const EVERY = 6, BLOCK = 200, F = 4, I = 6, B = 20, HERE = 128, T = 1 / RATE, wrap = a => Math.atan2(Math.sin(a), Math.cos(a)), byte = v => (v > 0 ? v < 1 ? Math.round(v * 255) : 255 : 0);
/** What drive.js keeps in a car: in the blocks already, worked out from them, or of no use to a picture. */
const KNOWN = new Set('x y z h v steer i lat off slide slope bank yaw swing load gear rpm shift slip lock spin kerb sand hard dirt harm damage bent torn heat wear tyres temps fuel tow dirty help use grip parked gas brake progress started time lap last best valid pit hit event work away self id name num team look kind'.split(' '));

/** A value over time, written down only when it changes. Objects keep their identity for as long as the original does. */
const track = () => ({ n: [], v: [] });
function note(q, n, v) { const last = q.v.length - 1; if (last >= 0 && q.v[last] === v || last < 0 && v === undefined) return; if (q.n[last] === n) q.v[last] = v; else { q.n.push(n); q.v.push(v); } }
function read(q, n) { if (!q || !q.n.length || q.n[0] > n) return undefined; let a = 0, b = q.n.length - 1; while (a < b) { const m = (a + b + 1) >> 1; q.n[m] <= n ? a = m : b = m - 1; } return q.v[a]; }
const isThing = v => v !== null && typeof v === 'object', same = (a, b) => { for (const k in b) if (typeof b[k] !== 'function' && a[k] !== b[k]) return false; for (const k in a) if (!(k in b)) return false; return true; };      // a copy made anew at every step is still the same thing
function noteAny(map, key, n, v) {
  if (typeof v === 'function') return; let q = map.get(key); if (!q) { if (v === undefined || v === null) return; map.set(key, q = { ...track(), of: null, copy: null, parts: null }); }
  if (!isThing(v)) { q.of = null; return note(q, n, v); } if (q.of !== v && q.of && !Array.isArray(v) && same(q.of, v)) q.of = v; if (q.of !== v) { q.of = v; q.parts = new Map(); q.copy = { thing: Array.isArray(v) ? [] : {}, parts: q.parts }; note(q, n, q.copy); }
  for (const k in v) if (typeof v[k] !== 'function') { let p = q.parts.get(k); if (!p) q.parts.set(k, p = track()); note(p, n, v[k]); }
}
function readAny(q, n) { const v = read(q, n); if (!v?.parts) return v; for (const [k, p] of v.parts) { const u = read(p, n); if (u !== undefined) v.thing[k] = u; } return v.thing; }
const trim = (q, n) => { let k = 0; while (k + 1 < q.n.length && q.n[k + 1] <= n) k++; if (k) { q.n.splice(0, k); q.v.splice(0, k); } };

export function createTape(c, mode = 'race') {
  const P = c.points, len = P.length, L = c.length, cast = [], who = new Map(), air = { state: track(), lights: track(), phase: track(), lit: track() }, most = Math.ceil(KEEP * RATE / BLOCK); let count = 0, tick = 0, first = 0, size = 0, spare = null;
  const tape = { c, mode, cast, laps: 0, get length() { return Math.max(0, (count - 1) * T); }, get from() { return first * BLOCK * T; }, get bytes() { return size * BLOCK * (F * 4 + I * 2 + B); } };

  function join(q) {
    const a = { k: cast.length, id: q.id, name: q.name || 'You', num: q.num ?? '', team: q.team, look: q.look || (q.self ? { a: 0xd92f0a, b: 0xf6f6f2, c: 0xffc93c } : undefined), kind: q.kind, mine: !!q.self, start: count, end: count, blocks: [], base: Math.floor(count / BLOCK), knock: 0, more: new Map(), field: null, entry: { done: track(), time: track(), penalty: track(), laps: track(), best: track(), out: track(), last: track() } };
    a.show = { id: `film${a.k}`, name: a.name, num: a.num, team: a.team, look: a.look, kind: a.kind, bent: [0, 0, 0, 0, 0], away: true, x: 0, y: 0, z: 0, h: 0, v: 0, yaw: 0, i: 0, lat: 0, progress: 0 }; who.set(q, a); cast.push(a); return a;
  }
  function room(a, b) {
    while (a.base + a.blocks.length <= b) { if (!spare) { spare = { f: new Float32Array(BLOCK * F), i: new Int16Array(BLOCK * I), b: new Uint8Array(BLOCK * B) }; size++; } a.blocks.push(spare); spare = null; } return a.blocks[b - a.base];
  }
  /** Older than a quarter of an hour: one block of every car goes, and what it leaves is used again. */
  function forget() { first++; for (const a of cast) { if (a.base < first && a.blocks.length) { const old = a.blocks.shift(); a.base++; if (!spare) { old.b.fill(0); spare = old; } else size--; } for (const q of a.more.values()) { trim(q, first * BLOCK); if (q.parts) for (const p of q.parts.values()) trim(p, first * BLOCK); } } }

  tape.step = (cars, race = null) => {
    for (let k = 0; k < cars.length; k++) { const q = cars[k], a = who.get(q) || join(q); if (q.hit > a.knock) a.knock = q.hit; }      // a knock is over within a few steps, so the hardest one counts
    if (tick++ % EVERY) return; const n = count, b = Math.floor(n / BLOCK), o = n % BLOCK; if (b - first >= most) forget();
    for (let k = 0; k < cars.length; k++) {
      const q = cars[k], a = who.get(q), m = room(a, b), u = o * F, w = o * I, e = o * B, { f, i, b: y } = m; a.end = n;
      f[u] = q.x; f[u + 1] = q.y; f[u + 2] = q.h; f[u + 3] = q.progress; i[w] = q.v * 300; i[w + 1] = wrap(q.yaw || 0) * 1e4; i[w + 2] = Math.max(-600, Math.min(600, q.lat || 0)) * 50; i[w + 3] = (q.z || 0) * 50; i[w + 4] = q.i; i[w + 5] = q.work === null || q.work === undefined ? -1 : q.work * 3e4;
      y[e] = 127.5 + (q.steer || 0) * 127; y[e + 1] = byte(q.brake); y[e + 2] = byte(q.gas); y[e + 3] = byte(q.slip); y[e + 4] = byte(q.lock); y[e + 5] = byte(q.spin); y[e + 6] = byte(q.kerb); y[e + 7] = byte(a.knock / 1.5); y[e + 8] = byte(q.rpm); y[e + 9] = (q.gear || 0) + 1; y[e + 10] = HERE | (q.off ? 1 : 0) | (q.sand ? 2 : 0) | (q.hard ? 4 : 0) | (q.pit ? 8 : 0) | (q.parked ? 16 : 0) | (q.away ? 32 : 0);
      y[e + 11] = byte(q.damage); for (let j = 0; j < 5; j++) y[e + 12 + j] = byte(q.bent?.[j]); y[e + 17] = (q.torn ?? -1) + 1; y[e + 18] = (q.harm || 0) * 40; a.knock = 0;
      for (const key in q) if (!KNOWN.has(key)) noteAny(a.more, key, n, q[key]);
      const g = race ? a.field ||= race.field.find(x => x.car === q) : null; if (g) { const t = a.entry; note(t.done, n, g.done); note(t.out, n, g.out || false); note(t.time, n, g.time); note(t.penalty, n, g.penalty); note(t.best, n, g.best); note(t.laps, n, g.laps.length); note(t.last, n, g.laps.at(-1) || 0); }
    }
    if (race) { tape.laps = race.laps; note(air.state, n, race.state); note(air.lights, n, race.lights); note(air.phase, n, race.control?.phase || 'green'); note(air.lit, n, !!race.control?.lit); } count++;
  };

  // ---------------------------------------------------------------- playing it back
  const here = (a, n) => { if (n < a.start || n > a.end || n < a.base * BLOCK) return null; const m = a.blocks[Math.floor(n / BLOCK) - a.base]; return m && m.b[(n % BLOCK) * B + 10] & HERE ? m : null; };
  const when = t => { const n = Math.max(first * BLOCK, Math.min(count - 1, t * RATE)), a = Math.min(Math.max(0, count - 2), Math.floor(n + 1e-9)); return [a, Math.max(0, n - a)]; };
  /** Fills in x, y, z, h, v, yaw, i, lat, progress and bits (1 off the road, 8 pit lane, 16 standing at its box) of car k. False when it is not on the road at that moment. */
  tape.spot = (k, t, out) => {
    const a = cast[k], [n, f] = when(t), m = here(a, n); if (!m) return false; const q = here(a, n + 1), u = (n % BLOCK) * F, w = (n % BLOCK) * I, x0 = m.f[u], y0 = m.f[u + 1], h0 = m.f[u + 2], v0 = m.i[w] / 300;
    if (m.b[(n % BLOCK) * B + 10] & 32) return false; Object.assign(out, { x: x0, y: y0, h: h0, v: v0, progress: m.f[u + 3], yaw: m.i[w + 1] / 1e4, lat: m.i[w + 2] / 50, z: m.i[w + 3] / 50, i: m.i[w + 4] & 0xffff, bits: m.b[(n % BLOCK) * B + 10] }); if (!q || !f) return true;
    const r = ((n + 1) % BLOCK) * F, s = ((n + 1) % BLOCK) * I, x1 = q.f[r], y1 = q.f[r + 1], h1 = q.f[r + 2], v1 = q.i[s] / 300; if (Math.hypot(x1 - x0, y1 - y0) > Math.max(Math.abs(v0), Math.abs(v1)) * T * 1.6 + 2) return true;      // put back on the road in between
    const f2 = f * f, f3 = f2 * f, a0 = 2 * f3 - 3 * f2 + 1, a1 = f3 - 2 * f2 + f, b0 = 3 * f2 - 2 * f3, b1 = f3 - f2, mix = (p, e) => p + (e - p) * f;
    out.x = a0 * x0 + a1 * T * v0 * Math.cos(h0) + b0 * x1 + b1 * T * v1 * Math.cos(h1); out.y = a0 * y0 + a1 * T * v0 * Math.sin(h0) + b0 * y1 + b1 * T * v1 * Math.sin(h1);
    out.h = h0 + wrap(h1 - h0) * f; out.v = mix(v0, v1); out.progress = mix(out.progress, q.f[r + 3]); out.yaw += wrap(q.i[s + 1] / 1e4 - out.yaw) * f; out.lat = mix(out.lat, q.i[s + 2] / 50); out.z = mix(out.z, q.i[s + 3] / 50); if (f > .5) out.i = q.i[s + 4] & 0xffff; return true;
  };
  /** Every car as it was, for whoever draws, smokes or sounds. */
  tape.at = t => cast.map(a => {
    const o = a.show; o.away = !tape.spot(a.k, t, o); if (o.away) { o.v = 0; return o; } const [n, f] = when(t), m = here(a, n), q = here(a, n + 1) || m, e = (n % BLOCK) * B, g = q === m && !here(a, n + 1) ? e : ((n + 1) % BLOCK) * B, y = m.b, z = q.b, mix = j => (y[e + j] + (z[g + j] - y[e + j]) * f) / 255, w0 = m.i[(n % BLOCK) * I + 5], w1 = here(a, n + 1) ? q.i[((n + 1) % BLOCK) * I + 5] : w0, bits = y[e + 10];
    o.steer = mix(0) * 2 - 1; if (Math.abs(o.steer) < .006) o.steer = 0; o.brake = mix(1); o.gas = mix(2); o.slip = mix(3); o.lock = mix(4); o.spin = mix(5); o.kerb = mix(6); o.hit = z[g + 7] / 255 * 1.5; o.rpm = mix(8); o.gear = y[e + 9] - 1; o.off = !!(bits & 1); o.sand = !!(bits & 2); o.hard = !!(bits & 4); o.pit = !!(bits & 8); o.parked = !!(bits & 16);
    o.damage = y[e + 11] / 255; for (let j = 0; j < 5; j++) o.bent[j] = y[e + 12 + j] / 255; o.torn = y[e + 17] - 1; o.harm = y[e + 18] / 40; o.work = w0 < 0 ? null : (w1 < w0 ? w0 : w0 + (w1 - w0) * f) / 3e4; o.lap = Math.max(0, Math.floor(o.progress / L) + 1);
    const p = P[(o.i + len - 2) % len], r = P[(o.i + 2) % len]; o.slope = (r.z - p.z) / ((r.s - p.s + L) % L || 1); o.bank = P[o.i % len].bank; for (const [key, track] of a.more) o[key] = readAny(track, n); return o;
  });
  /** When car k had come this far, in seconds on the tape; null when it had not or that is forgotten. */
  tape.timeAt = (k, progress) => {
    const a = cast[k], p = n => here(a, n)?.f[(n % BLOCK) * F + 3]; let lo = Math.max(a.start, a.base * BLOCK), hi = a.end; if (!(p(lo) <= progress) || !(p(hi) >= progress)) return null; while (hi - lo > 1) { const m = (lo + hi) >> 1; (p(m) ?? 1e9) <= progress ? lo = m : hi = m; } const u = p(lo), v = p(hi); return (lo + (v > u ? (progress - u) / (v - u) : 0)) * T;
  };
  const entry = (a, n) => Object.fromEntries(Object.entries(a.entry).map(([k, q]) => [k, read(q, n)]));
  /** Places at that moment, by the rules of race.js. gap: seconds behind the leader; down: laps behind. */
  const at0 = {}; tape.order = t => {
    const [n] = when(t), list = cast.filter(a => a.field && a.start <= n).map(a => { const e = entry(a, n), m = here(a, Math.min(n, a.end)), bits = m ? m.b[(Math.min(n, a.end) % BLOCK) * B + 10] : 0; return { a, k: a.k, ...e, pit: !!(bits & 24), progress: tape.spot(a.k, t, at0) ? at0.progress : m ? m.f[(Math.min(n, a.end) % BLOCK) * F + 3] : 0 }; }), full = q => q.time + q.penalty;
    list.sort((a, b) => a.done && b.done ? b.laps - a.laps || full(a) - full(b) : a.done !== b.done ? (a.done ? -1 : 1) : !a.out !== !b.out ? (a.out ? 1 : -1) : b.progress - a.progress);
    const top = list[0]; list.forEach((q, i) => { q.place = i + 1; q.gap = 0; q.down = 0; if (!i || q.out) return; if (q.done && top.done) { q.gap = full(q) - full(top); q.down = top.laps - q.laps; return; } const was = tape.timeAt(top.k, q.progress); q.down = Math.floor((top.progress - q.progress) / L); q.gap = Math.max(list[i - 1].down === q.down ? list[i - 1].gap : 0, was === null ? 0 : t - was); }); return list;
  };
  /** What race control showed. wrecks and car are what marshals.js asks for. */
  tape.race = t => { const [n] = when(t), show = cast.map(a => a.show); return { state: read(air.state, n) || 'racing', lights: read(air.lights, n) || 0, laps: tape.laps, control: { phase: read(air.phase, n) || 'green', lit: !!read(air.lit, n), car: show.find(q => q.kind === 'safety' && !q.away) || null, wrecks: show.filter(q => q.out && !q.away).map(car => ({ q: { car } })) } }; };
  /** When something about the race first was so: tape.since('state', 'racing'). */
  tape.since = (key, v) => { const q = air[key], j = q.v.indexOf(v); return j < 0 ? null : q.n[j] * T; };
  /** Every change of a value: tape.turns('phase') gives [seconds, value] pairs. */
  tape.turns = key => air[key].n.map((n, j) => [n * T, air[key].v[j]]);
  tape.entryTurns = (k, key) => cast[k].entry[key].n.map((n, j) => [n * T, cast[k].entry[key].v[j]]);
  tape.extra = (k, key) => { const q = cast[k].more.get(key); return q ? q.n.map((n, j) => [n * T, q.v[j]]) : []; };
  return tape;
}
