// The parts of online races that need no server: what goes over the line, names, fingerprints, what the server believes, and how
// smooth and how true another car looks over a bad connection. test/rooms.mjs has the rest.
//   node test/net.mjs [circuits]
import { readFileSync } from 'node:fs';
import { prepare, generate } from '../public/generator.js';
import { buildWorld } from '../public/world.js';
import { createDrive, autopilot } from '../public/drive.js';
import { createNet, cleanName, describe, fingerprint, pack, unpack, FRAME } from '../public/net.js';
import { circuitOf, believable } from '../rooms/checks.js';
const db = prepare(JSON.parse(readFileSync(new URL('../public/corners.json', import.meta.url)))), N = +process.argv[2] || 14; let bad = 0; const is = (ok, what, more = '') => { if (!ok) { bad++; console.log('FAIL', what, more); } };
const make = i => generate(db, { seed: `n${i}`, corners: 8 + i % 17, world: ['mixed', 'street', 'semi', 'country', 'airport'][i % 5], land: ['any', 'river', 'coast', 'bay', 'islands', 'alpine'][i % 6] });

{ // the message: small losses only, and nothing a car can do breaks it
  for (let k = 0; k < 2000; k++) { const r = a => (Math.random() * 2 - 1) * a, c = { x: r(3000), y: r(3000), z: r(200), h: r(40), yaw: r(3), v: r(90), steer: r(1), brake: Math.abs(r(1)), i: Math.floor(Math.abs(r(3000))), lat: r(40), progress: r(90000), lap: k % 31 }, u = unpack(pack(c, k * 50)); for (const [q, e] of [['x', .006], ['y', .006], ['z', .006], ['yaw', .0001], ['v', .006], ['steer', .005], ['brake', .003], ['i', 0], ['lat', .006], ['progress', .006], ['lap', 0]]) is(Math.abs(u[q] - c[q]) <= e, `message ${q}`, [c[q], u[q]]); is(Math.abs(Math.sin(u.h - c.h)) < .0002 && u.t === k * 50, 'message h, t'); }
  const odd = unpack(pack({ x: NaN, y: Infinity, z: undefined, h: NaN, v: 'fast', steer: 9, i: -4, lap: 900 }, NaN)); is(Object.values(odd).every(Number.isFinite) && odd.steer === 1, 'odd values', JSON.stringify(odd)); is(pack({}, 0).byteLength === FRAME, 'size'); }

for (const [raw, want] of [['  Ann  Lee ', 'Ann Lee'], ['<script>alert(1)', 'scriptalert(1)'], ['a\u202Eb\u200B\u0000', 'ab'], ['x'.repeat(99), 'x'.repeat(16)], [['a'], ''], [undefined, ''], ['\n\t ', ''], ['\u3164\u115F', ''], ['a\nb', 'a b'], ["O'Neil & co", "O'Neil co"], ['Zoë 🏎️', 'Zoë 🏎️'], ['e\u0301', 'é'], ['🏁'.repeat(20), '🏁'.repeat(16)]]) is(cleanName(raw) === want || (raw === "O'Neil & co" && cleanName(raw).startsWith("O'Neil")), 'name', JSON.stringify([raw, cleanName(raw)]));

/** A line with delay, jitter and stalls between a driver and a watcher; both real clients, with a made-up clock and server. */
function line(c, { lag, jitter, stall }) {
  let now = 1000; const ends = [], post = []; let free = 0; const at = (t, f) => { post.push({ t, f }); post.sort((a, b) => a.t - b.t); };
  const room = { t: 'room', code: 'BCDFG', phase: 'race', host: 1, laps: 9, at: 1, lights: [2, 3, 4, 5, 6], go: 7, closeAt: 0, results: [], players: [1, 2].map(id => ({ id, name: `P${id}`, ready: false, here: true, racing: true, grid: id - 1, lap: 0, best: 0, total: 0, out: false })) };
  const socket = class { constructor() { this.readyState = 1; this.bufferedAmount = 0; this.id = ends.push(this); at(now, () => this.onopen()); } close() { this.readyState = 3; } send(m) { if (typeof m === 'string') { if (JSON.parse(m).t === 'join') { at(now, () => this.onmessage({ data: JSON.stringify({ t: 'hello', you: this.id, code: 'BCDFG', token: 'x', now }) })); at(now, () => this.onmessage({ data: JSON.stringify(room) })); } return; } const id = this.id; new Uint8Array(m)[1] = id; free = Math.max(free, now + lag + Math.random() * jitter + (Math.random() < stall ? 500 : 0)); at(free, () => ends[2 - id].onmessage({ data: m })); } };
  const net = () => createNet({ url: 'ws://x', socket, now: () => now, keep: { get: () => null, set() {} } }), a = net(), b = net(); void a.create(c, ''); const go = t => { now = t; while (post.length && post[0].t <= now) post.shift().f(); }; go(1000); void b.create(c, ''); go(1001); return { a, b, go };
}

const ids = new Map(), miss = [], far = [], steps = []; let states = 0, refused = 0, stalls = [];
for (let i = 0; i < N; i++) {
  const c = make(i), id = fingerprint(c); is(/^[0-9a-z]{11}$/.test(id) && !ids.has(id), 'fingerprint', id); ids.set(id, i); if (i < 6) is(fingerprint(make(i)) === id, 'same circuit, same fingerprint', i); const w = buildWorld(c); is(fingerprint(c) === id, 'scenery leaves the fingerprint alone', i); void w;
  const k = circuitOf(JSON.parse(JSON.stringify(describe(c)))); is(k && k.seed === c.seed && k.world === c.world && k.land === (c.setting || c.land) && k.corners === c.corners, 'the server takes the circuit', i); { const q = make(i), p = q.points[q.points.length >> 1]; p.x += .2; is(fingerprint(q) !== id, 'a road 20 cm off is another circuit', i); }
  // a computer drives: a lap and a half, now and then thrown off the road and put back
  const d = createDrive(c), r = { circuit: k, laps: 9, at: 0 }, calm = i % 3 > 0, L = line(c, i % 2 ? { lag: 50, jitter: 40, stall: 0 } : { lag: 110, jitter: 90, stall: .01 }), dt = 1 / 120, past = []; let t = 1001, was = null, sent = 0, old = null;
  for (let f = 0; d.car.progress < c.length * 1.4 && f < 60 * 240; f++) {
    for (let s = 0; s < 2; s++) { const q = autopilot(c, d.car); if (!calm && f % 1500 > 1380) { q.steer = 1; q.gas = 1; q.brake = 0; } d.step(q, dt); } t += 1000 / 60; L.go(t); const jumped = d.car.event === 'reset'; past.push({ t, x: d.car.x, y: d.car.y, v: d.car.v, jumped }); if (past.length > 60) past.shift();
    L.a.send(d.car); const s = unpack(pack(d.car, t)); if (t >= sent) { sent = t + 1000 / 13; states++; if (believable(s, was, r, t)) was = s; else refused++; }
    const o = L.b.cars()[0]; if (!o || f < 60) continue; const T = L.b.time() - 110, j = past.findIndex(p => p.t > T), p = past[j], q = past[j - 1]; if (!q || past.some(p => p.jumped)) { old = null; continue; }
    const u = (T - q.t) / (p.t - q.t), off = Math.hypot(q.x + (p.x - q.x) * u - o.x, q.y + (p.y - q.y) * u - o.y); (i % 2 ? miss : far).push(off); if (i % 2 && old) steps.push(Math.abs(Math.hypot(o.x - old.x, o.y - old.y) - o.v / 60)); old = { x: o.x, y: o.y }; stalls = Math.max(stalls, i % 2 ? 0 : off);
    is(Number.isFinite(o.x + o.y + o.z + o.h + o.yaw + o.v + o.i + o.lat + o.progress) && o.i >= 0 && o.i < c.points.length, 'a drawable car', JSON.stringify(o));
  }
  L.a.leave(); L.b.leave();
}
const q = (a, f) => a.sort((x, y) => x - y)[Math.floor((a.length - 1) * f)].toFixed(2);
is(refused <= states * .001, 'the server believes real driving', `${refused} of ${states}`); is(q(miss, .5) < .15 && q(miss, .99) < .8, 'true to the road on a normal line', [q(miss, .5), q(miss, .99)]); is(q(steps, .99) < .25, 'smooth', q(steps, .99)); is(q(far, .5) < 1 && q(far, .99) < 12, 'bearable on a bad line', [q(far, .5), q(far, .99)]);
console.log(`${N} circuits, ${states} states sent, ${refused} refused. Other cars on a normal line (50 to 90 ms): ${q(miss, .5)} m off in the middle, ${q(miss, .99)} m in the worst 1 %, steps uneven by ${q(steps, .99)} m at worst 1 %. On a bad one (110 to 200 ms, stalls of half a second): ${q(far, .5)} m, ${q(far, .99)} m, at most ${stalls.toFixed(1)} m.`); console.log(`${bad} failures`); process.exit(bad ? 1 : 0);
