// The pit crew: who stands where, what everybody does at which moment, and where their knees and elbows are. drive.js says when: car.bay is
// the place the crew gets ready for while the car is still in the lane, car.serve the seconds of a penalty during which nobody may touch
// the car, and car.work runs from 0 to 1 while they are at it. No DOM and no three.js: pitwork.js draws all this, test/pits.mjs checks it.
//
//   const crew = createCrew(bay, car);  crew.step(dt);      // people, wheels, guns, jacks and noses, in metres from the middle of the standing car:
//                                                           // u forward, l to the left, z up from the ground. Nothing moves when dt is 0
//   pose(car)                                               // how the car itself stands meanwhile: lifted, wheels off, nose off
import { newNose } from './wear.js';

const clamp = (a, lo, hi) => Math.max(lo, Math.min(hi, a)), ramp = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); }, mix = (a, b, t) => a + (b - a) * t, wrap = a => Math.atan2(Math.sin(a), Math.cos(a)), PI = Math.PI;
/** Moments of a stop: jacks under and up, guns on, wheels free, new ones on their way, at home and tight, car down, jacks away. */
export const T = { under: .035, up: .1, gun: .045, free: .2, clear: .4, on: .3, home: .5, tight: .68, down: .8, go: .88 };
export const LATE = [0, .012, .02, .006], LIFT = .14, RIM = .36, MID = .74;      // no two wheels at quite the same time; MID: where the time for repairs is put in
/** Along the car, side (left is positive), distance from the middle; in the order of the car model. */
export const WHEEL = [[1.85, -1, .84], [1.85, 1, .84], [-1.72, -1, .81], [-1.72, 1, .81]];
/** How far the work on the wheels is: car.work without the time that goes into repairs. */
export const beat = car => { const x = car.extra || 0, f = 1 - x, w = car.work; return w < MID * f ? w / f : w < MID * f + x ? MID : (w - x) / f; };
/** How far the new nose is, 0..1: off at OFF, the new one on at ON. */
const OFF = .15, ON = .66, swap = car => { const x = car.extra || 0; return clamp((car.work - .03) / (MID * (1 - x) + x * .97 - .03), 0, 1); };

const POSE = { lift: 0, off: [false, false, false, false], nose: 0 };
/** How a car stands at this moment of its stop, null when nobody works on it: metres it is lifted, which wheels are missing, and nose: 0 as it came, 1 taken off, 2 a new one.
 * The same object every time, so read it before asking again. */
export function pose(car) {
  if (car.work === null || car.work === undefined) return null; const w = beat(car), n = car.nose ? swap(car) : 0, fall = clamp((w - T.down) / (T.go - T.down), 0, 1);
  POSE.lift = LIFT * (w < T.go ? ramp(T.under, T.up, w) * (1 - fall * fall) : .1 * Math.max(0, Math.sin((w - T.go) / .05 * PI)) * (w < T.go + .05)); for (let i = 0; i < 4; i++) POSE.off[i] = w > T.free + LATE[i] && w < T.home + LATE[i]; POSE.nose = !car.nose || n < OFF ? 0 : n < ON ? 1 : 2; return POSE;
}

// ---------------------------------------------------------------- bodies
/** Lengths of a body: hip to shoulders, thigh, shin, ankle above the sole, upper arm, forearm with the hand; half the width of shoulders and hips. */
export const BODY = { spine: .47, thigh: .43, shin: .41, ankle: .085, upper: .29, fore: .32, wide: .19, hips: .1, toe: .19, heel: .07 };
/** Where each joint is in p.J, three numbers apiece; left before right. */
export const J = { hip: 0, chest: 3, shoulder: 6, elbow: 12, hand: 18, leg: 24, knee: 30, ankle: 36 };
const LEG = BODY.thigh + BODY.shin - .006, ARM = BODY.upper + BODY.fore - .012;
// hips above the ground, hips forward of the spot, lean, left foot forward and out, right foot forward and out, right foot tucked up behind the knee, knees out
const STAND = [.9, 0, .05, .04, .12, -.04, -.12, 0, .1], READY = [.79, -.08, .42, .14, .19, -.12, -.19, 0, .3], LOW = [.6, -.16, .8, .2, .22, -.1, -.22, 0, .45], KNEEL = [.49, 0, .42, .33, .15, -.3, -.13, 1, .15];
const HANG = 0, FORTH = 1, UP = 2;      // what free hands do; higher numbers hold something
/** How high the ankle is when the foot is turned by t about its toes (or, below zero, about its heel). */
const roll = t => BODY.ankle * Math.cos(t) + (t > 0 ? BODY.toe * Math.sin(t) : -BODY.heel * Math.sin(t));

/** Two bones from joint a towards a point: the joint between them bends to the side of the pole. Both ends go into A. */
function bend(A, a, x, y, z, l1, l2, px, py, pz, mid, end) {
  let dx = x - A[a], dy = y - A[a + 1], dz = z - A[a + 2]; const far = Math.hypot(dx, dy, dz) || 1e-6, d = clamp(far, Math.abs(l1 - l2) + .02, l1 + l2 - .004); dx /= far; dy /= far; dz /= far;
  const along = (l1 * l1 + d * d - l2 * l2) / (2 * d), out = Math.sqrt(Math.max(0, l1 * l1 - along * along)), k = px * dx + py * dy + pz * dz; px -= dx * k; py -= dy * k; pz -= dz * k; const s = out / (Math.hypot(px, py, pz) || 1);
  A[mid] = A[a] + dx * along + px * s; A[mid + 1] = A[a + 1] + dy * along + py * s; A[mid + 2] = A[a + 2] + dz * along + pz * s; A[end] = A[a] + dx * d; A[end + 1] = A[a + 1] + dy * d; A[end + 2] = A[a + 2] + dz * d;
}

/** From where somebody stands, how they stand and what the hands want, to every joint. */
function solve(p) {
  const { J: A, S, feet } = p, co = Math.cos(p.h), si = Math.sin(p.h), g = p.g, run = clamp((p.v - 1.8) / 2, 0, 1);
  // legs first: feet that carry weight stay where they are on the ground while the body moves on
  const cycle = stride(p.v), share = clamp(.62 - .07 * p.v, .36, .62), step = share * cycle; let hz = S[0] - g * (.035 + .02 * run) + g * .018 * Math.cos(p.c * 4 * PI);
  let hx = p.u + co * S[1], hy = p.l + si * S[1]; for (let k = 0; k < 2; k++) {
    const t = ((p.c + k * .5) % 1 + 1) % 1, down = t < share, a = down ? t / share : (t - share) / (1 - share), o = down ? step * (.5 - a) : step * (-.5 + a * a * (3 - 2 * a)), turn = down ? -.25 * (1 - ramp(0, .2, a)) + .6 * ramp(.65, 1, a) : mix(.6, -.25, ramp(0, .8, a));
    const f = S[3 + k * 2] * (1 - .8 * g), s = S[4 + k * 2] * (1 - .25 * g), tuck = k ? S[7] * (1 - g) : 0, tilt = mix(tuck * 1.1, turn, g), hop = Math.min(.09, Math.hypot(p.V[3 + k * 2], p.V[4 + k * 2]) * .06) * (1 - g) + (down ? 0 : (.05 + .13 * run) * Math.sin(a * PI)) * g;
    p.at[k * 3] = p.u + co * f - si * s + p.mu * o * g; p.at[k * 3 + 1] = p.l + si * f + co * s + p.ml * o * g; p.at[k * 3 + 2] = roll(tilt) + hop; feet[k * 2] = p.h + (k ? -.14 : .14); feet[k * 2 + 1] = tilt; }
  // body, as far down as the longer leg asks for
  let lean = S[2] + g * (.03 + .16 * run), cx = hx + co * Math.sin(lean) * BODY.spine, cy = hy + si * Math.sin(lean) * BODY.spine, cz = hz + Math.cos(lean) * BODY.spine;
  const H = p.hold; for (let k = 0; k < 2; k++) { const i = k * 3; const e = ramp(0, 1, p.grip[k]); let x = H[i], y = H[i + 1], z = H[i + 2]; if (p.mode[k] <= UP) { const s = k ? -1 : 1, sw = Math.sin((p.c + k * .5) * 2 * PI) * g * (.2 + .1 * run), m = p.mode[k], f = m === HANG ? .06 - sw + .1 * run : m === FORTH ? .36 : .1, o = m === HANG ? .25 : m === FORTH ? .17 : .26, up = m === HANG ? -.54 + .22 * run * g : m === FORTH ? -.3 : .5; x = cx + co * f - si * o * s; y = cy + si * f + co * o * s; z = cz + up; }
    if (e < 1) { const from = p.from; x = mix(cx + co * from[i] - si * from[i + 1], x, e); y = mix(cy + si * from[i] + co * from[i + 1], y, e); z = mix(cz + from[i + 2], z, e); } p.want[i] = x; p.want[i + 1] = y; p.want[i + 2] = z; }
  // shoulders turn and the back bends until both hands reach
  const w = p.want, fl = (w[0] - cx) * co + (w[1] - cy) * si, fr = (w[3] - cx) * co + (w[4] - cy) * si; let yaw = p.h + clamp((fr - fl) * .7, -.6, .6); const ax = -Math.sin(yaw) * BODY.wide, ay = Math.cos(yaw) * BODY.wide;
  const legs = () => { for (let k = 0; k < 2; k++) { const s = k ? -BODY.hips : BODY.hips, fx = p.at[k * 3] - (hx - si * s), fy = p.at[k * 3 + 1] - (hy + co * s), flat = Math.hypot(fx, fy), over = flat - LEG * .97; if (over > 0) { hx += fx / flat * over; hy += fy / flat * over; } hz = Math.min(hz, p.at[k * 3 + 2] + Math.sqrt(Math.max(.01, LEG * LEG - Math.min(flat, LEG * .97) ** 2))); } }; legs();
  for (let n = 0; n < 5; n++) { let mx = 0, my = 0, mz = 0, most = 0; for (let k = 0; k < 2; k++) { const s = k ? -1 : 1, dx = w[k * 3] - cx - ax * s, dy = w[k * 3 + 1] - cy - ay * s, dz = w[k * 3 + 2] - cz, d = Math.hypot(dx, dy, dz), over = d - ARM; if (over > most) { most = over; mx = dx / d * over; my = dy / d * over; mz = dz / d * over; } }
    if (most > 0) { cx += mx; cy += my; cz += mz; hx += mx * .3; hy += my * .3; hz = Math.max(.36, hz + mz * .3); legs(); } const bx = cx - hx, by = cy - hy, bz = Math.max(.02, cz - hz), b = BODY.spine / Math.hypot(bx, by, bz); cx = hx + bx * b; cy = hy + by * b; cz = hz + bz * b; }
  A[0] = hx; A[1] = hy; A[2] = hz; A[3] = cx; A[4] = cy; A[5] = cz; p.yaw = yaw;
  for (let k = 0; k < 2; k++) { const s = k ? -1 : 1, i = k * 3; A[J.shoulder + i] = cx + ax * s; A[J.shoulder + i + 1] = cy + ay * s; A[J.shoulder + i + 2] = cz; A[J.leg + i] = hx - si * BODY.hips * s; A[J.leg + i + 1] = hy + co * BODY.hips * s; A[J.leg + i + 2] = hz;
    const wide = p.mode[k] === 3 ? 1.5 : .55; bend(A, J.shoulder + i, w[i], w[i + 1], w[i + 2], BODY.upper, BODY.fore, -si * s * wide - co * .45, co * s * wide - si * .45, -.8, J.elbow + i, J.hand + i); const o = S[8] * s; bend(A, J.leg + i, p.at[i], p.at[i + 1], p.at[i + 2], BODY.thigh, BODY.shin, co - si * o, si + co * o, 0, J.knee + i, J.ankle + i); }
}
/** Metres to one round of both legs. */
const stride = v => (v < 2 ? .55 + .45 * v : 1.45 + .37 * (v - 2));

// ---------------------------------------------------------------- the stop
const NOSE = 2.6, REACH = 1.25;      // the middle of the nose piece along the car; length of a jack's handle

export function createCrew(bay, car) {
  const g = bay.side, wall = bay.door, team = [], thing = more => ({ on: false, u: 0, l: 0, z: 0, yaw: 0, ...more }), four = more => [0, 1, 2, 3].map(() => thing(more));
  /** The nearest spot of the garage front where there is a door and no pillar. */
  const gate = (u, room = 1.8) => { let to = u, m = 1e9; for (const d of bay.doors || []) { const x = clamp(u, d - room, d + room), e = Math.abs(x - u); if (e < m) { m = e; to = x; } } return to; };
  const q = { bay, car, g, team, x: bay.x, y: bay.y, h: bay.h, old: four(), fresh: four(), guns: four({ ax: 0, ay: 0, az: -1, hot: false, held: 0 }), jacks: [thing({ e: 0, tilt: 0, arm: 0 }), thing({ e: 0, tilt: 0, arm: 0 })], noses: [thing({ bare: false }), thing({ bare: false })], light: 0, done: false, left: 0, here: true, w: -1, n: 0, lift: 0, serve: 0, clock: 0, cu: -99, cl: 0, hold: 3, away: false }; let cold = false;      // light: 0 dark, 1 red, 2 green
  const hire = (role, k, s, u, l, face) => { const p = { role, k, s, ru: u, rl: l, rf: face, u: gate(u * .8 + s * .3 + Math.random() * .4 - .2, 2 - team.length % 5 * .4), l: g * (wall + 1.2 + (team.length % 3) * .7 + Math.random() * .4), h: -g * PI / 2, v: 0, c: Math.random(), g: 0, mu: 0, ml: 0, tu: 0, tl: 0, tf: 0, pace: 2, keep: false, st: STAND, out: false, home: false, late: Math.random() * .7, wait: 1.1 + Math.random() * .9, quick: .92 + Math.random() * .16,
      S: Float64Array.from(STAND), V: new Float64Array(9), J: new Float32Array(42), at: new Float64Array(6), feet: new Float64Array(4), hold: new Float64Array(6), want: new Float64Array(6), from: new Float64Array(6), mode: [HANG, HANG], grip: [1, 1], yaw: 0, look: [0, 0, 1], eye: [0, 0] }; p.gate = p.u; team.push(p); return p; };
  WHEEL.forEach(([u, s], i) => { const d = i < 2 ? 1 : -1, f = -s * PI / 2; hire('gun', i, s, u, s * 2, f); hire('off', i, s, u + d * .95, s * 2.02, f); hire('on', i, s, u - d * .85, s * 2.08, f); });
  hire('jack', 0, g, 5.05, g * .3, PI); hire('jack', 1, g, -5.3, g * 1.75, 0); for (const s of [1, -1]) { hire('steady', 0, s, .05, s * 1.85, -s * PI / 2); hire('wing', 0, s, 3.4, s * 1.9, PI + s * .9); }
  const pair = () => { q.pair = true; const u = gate(NOSE + 3.8); q.from = u - .72; for (const s of [1, -1]) Object.assign(hire('nose', 0, s, u, -g * 1.3 + s * .8, PI), { u, gate: u, l: g * (wall + 2) + s * .8, late: .2, quick: 1 }); };      // one behind the other straight out of a door, with the nose between them

  /** A hand takes hold of something, or lets go: it needs a moment to get there. */
  const grab = (p, k, mode, x = 0, y = 0, z = 0) => { if (p.mode[k] !== mode) { const i = k * 3, dx = p.J[J.hand + i] - p.J[3], dy = p.J[J.hand + i + 1] - p.J[4], co = Math.cos(p.h), si = Math.sin(p.h); p.from[i] = dx * co + dy * si; p.from[i + 1] = -dx * si + dy * co; p.from[i + 2] = p.J[J.hand + i + 2] - p.J[5]; p.mode[k] = mode; p.grip[k] = 0; } p.hold[k * 3] = x; p.hold[k * 3 + 1] = y; p.hold[k * 3 + 2] = z; };
  const both = (p, mode) => { grab(p, 0, mode); grab(p, 1, mode); };
  const to = (p, u, l, face, st, pace = 4.4) => { p.tu = u; p.tl = l; p.tf = face; p.st = st; p.pace = pace; };

  /** Where somebody wants to be now, and in what stance. */
  function act(p) {
    const W = q.w, w = W < 0 ? -1 : W - (p.role === 'gun' || p.role === 'on' || p.role === 'off' ? LATE[p.k] : 0), { s, k } = p, [wu, , wl] = WHEEL[k], d = k < 2 ? 1 : -1, face = -s * PI / 2, there = Math.abs(p.ru - p.u) + Math.abs(p.rl - p.l) < .3, wait = q.serve > .8 || !q.soon && !q.serve; p.keep = false; p.look[0] = q.cu; p.look[1] = q.cl; p.look[2] = .7;
    if (p.home) return leave(p); if (q.done) { if (q.left > p.wait && !(p.role === 'gun' && q.guns[k].held > .05)) { p.home = true; p.gate = gate(p.u); return leave(p); } to(p, p.tu, Math.sign(p.tl || g) * Math.max(Math.abs(p.tl), q.left < 9 ? 1.95 : 0), q.left < .25 ? p.tf : Math.atan2(q.cl - p.l, q.cu - p.u), q.left > .5 || p.role !== 'gun' ? STAND : KNEEL, 2.4); if (p.role === 'jack' && k) p.tl = p.l; return; }
    if (w < 0) { to(p, p.ru, p.rl, p.rf, wait ? STAND : READY, q.rush * p.quick);      // out of the garage and into place
      if (p.role === 'gun' && there && q.soon) p.st = KNEEL; if (p.role === 'jack' && k && q.cu > -2.7 && q.soon) to(p, q.serve > .8 ? -5 : -4.25, 0, 0, wait ? STAND : READY, 4.8); if (p.role === 'jack' && !k && q.car.nose) p.tu = q.serve > .8 ? 5.35 : 4.4; return; }
    p.look[0] = wu; p.look[1] = s * wl; p.look[2] = RIM;
    if (p.role === 'gun') to(p, wu, s * 2, face, KNEEL);
    else if (p.role === 'off') { const t = (w - T.free) / (T.clear - T.free); if (w < .03) to(p, p.ru, p.rl, face, READY); else if (t < .3) to(p, wu + d * .72, s * 1.56, Math.atan2(s * .9 - p.l, wu - p.u), LOW); else { to(p, wu + d, s * 2.06, face, STAND, 3); p.keep = true; } }
    else if (p.role === 'on') { if (w < T.on - .12) to(p, p.ru, p.rl, face, READY); else if (w < T.home + .035) to(p, wu - d * .72, s * 1.56, Math.atan2(s * .9 - p.l, wu - p.u), LOW, 3.4); else { to(p, wu - d * .95, s * 2.04, face, STAND, 3); p.keep = true; } }
    else if (p.role === 'steady') { const time = q.car.extra > 0 || q.hold > 2.4, busy = time && w > .26 && w < .7, side = s !== g && busy; p.look[0] = busy ? (side ? .7 : .15) : .3; p.look[1] = busy && !side ? 0 : s * .6; p.look[2] = .7; if (w < .02) to(p, p.ru, p.rl, face, READY); else if (w < T.down - .02) to(p, side ? .5 : .05, s * (busy && !side ? 1.12 : 1.22), face, side ? LOW : READY, 3.6); else { to(p, .05, s * 2, face, STAND, 3.4); p.keep = true; } }
    else if (p.role === 'wing') { p.look[0] = 2.6; p.look[1] = s * .7; p.look[2] = .3; if (q.car.nose) { const n = q.n, o = q.noses[0]; p.keep = true; if (n < OFF - .02) to(p, NOSE + .72, s * .8, PI, LOW, 3.6); else to(p, o.u + .72, o.l + s * .8, PI, n < .22 ? LOW : STAND, 5); }
      else if (w > .04 && w < .56) to(p, 3.16, s * 1.36, Math.atan2(s * .7 - p.l, 2.45 - p.u), KNEEL, 3); else { to(p, 3.5, s * 1.98, PI + s * .9, w < 0.1 ? READY : STAND, 3); p.keep = true; } }
    else if (p.role === 'nose') { const n = q.n, o = q.noses[1]; p.keep = true; p.look[0] = o.u; p.look[1] = o.l; p.look[2] = .4; if (n < .86) to(p, o.u + .72, o.l + s * .8, PI, n > .58 ? LOW : STAND, 6); else to(p, 4.1, s * 2, PI, STAND, 4.6); }
    else if (p.role === 'jack') { const j = q.jacks[k]; p.look[0] = k ? -2.3 : 2.9; p.look[1] = 0; p.look[2] = .3; p.keep = true;
      if (k) { if (w < T.go) to(p, -4.12, 0, 0, READY); else to(p, -4.75, g * .25, 0, READY, 3); }
      else if (q.car.nose) { if (w < .17) to(p, 3.86, 0, PI, LOW); else if (q.n < .74) to(p, 4.45, -g * 2.1, PI - g * .9, KNEEL, 5); else if (w < T.go) to(p, 3.95, 0, PI, LOW, 4.6); else to(p, 4.9, g * 2.1, PI, READY, 5.2); }
      else if (w < .24) to(p, 4.62, g * .15, PI, READY); else if (w < T.go) to(p, 3.98, g * 1.3, PI + g * .86, READY, 2.4); else to(p, 4.75, g * 2.1, PI, READY, 5.2); p.pull = j.e; }
  }
  /** Home through the nearest door, at an easy walk. */
  const leave = p => { const door = g * (wall - .4), in2 = p.inside || Math.abs(p.u - p.gate) < .25 && p.l * g > wall - .6; p.inside = in2; to(p, p.gate, in2 ? g * (wall + 2.6) : door, g * PI / 2, STAND, 1.5 * p.quick); };

  function move(p, dt) {
    let tu = p.tu, tl = p.tl; if (!p.out) { if (q.clock < p.late && q.rush < 3) { tu = p.u; tl = p.l; } else if (p.l * g > wall - .3) { tu = p.gate; tl = g * (wall - .5); } else p.out = true; }
    const du = tu - p.u, dl = tl - p.l, far = Math.hypot(du, dl), want = far < .008 ? 0 : Math.min(p.pace, Math.sqrt(15 * far)); p.v += clamp(want - p.v, -18 * dt, 10 * dt); const go = Math.min(far, p.v * dt); if (far > 1e-6) { p.mu = du / far; p.ml = dl / far; p.u += p.mu * go; p.l += p.ml * go; } if (far < .008) p.v = 0;
    if (p.v > .3 && p.l * g < wall - .4 && (q.w < 0 || q.done)) for (const o of team) if (o !== p) { const x = p.u - o.u, y = p.l - o.l, d = Math.hypot(x, y); if (d < .62 && d > .001 && p.role !== 'nose') { const push = (.62 - d) * Math.min(1, dt * 7), side = Math.sign(p.mu * y - p.ml * x) || 1; p.u += (x / d * .4 - p.ml * side * .6) * push; p.l += (y / d * .4 + p.mu * side * .6) * push; } }      // round each other on the way
    const turn = wrap((!p.keep && far > .9 ? Math.atan2(dl, du) : p.tf) - p.h), dh = clamp(turn * (1 - Math.exp(-dt * 11)), -9 * dt, 9 * dt); p.h += dh; const low = p.S[0] < .56, busy = Math.max(clamp((p.v - .04) / .4, 0, 1), low ? 0 : clamp((Math.abs(dh) / dt - .7) / 2.5, 0, .6)); p.g += (busy - p.g) * (1 - Math.exp(-dt * 15)); p.c += (p.v * dt + Math.abs(dh) * .22) / stride(p.v);
    const st = far > .8 && !p.keep ? STAND : p.st; for (let i = 0; i < 9; i++) { p.V[i] += (150 * (st[i] - p.S[i]) - 24.4 * p.V[i]) * dt; p.S[i] += p.V[i] * dt; }
    for (let k = 0; k < 2; k++) p.grip[k] = Math.min(1, p.grip[k] + dt / .17); const A = p.J, x = p.look[0] - A[3], y = p.look[1] - A[4], z = p.look[2] - A[5] - .2, soft = 1 - Math.exp(-dt * 9); p.eye[0] += (clamp(wrap(Math.atan2(y, x) - p.h), -1.25, 1.25) - p.eye[0]) * soft; p.eye[1] += (clamp(Math.atan2(z, Math.hypot(x, y)), -.8, .3) - p.eye[1]) * soft;
  }

  /** A wheel between the car (t = 0) and somebody's arms (t = 1), and the hands on it. */
  function wheel(p, o, t, held) {
    const [wu, s, wl] = WHEEL[p.k], a = ramp(0, .5, t), b = ramp(.38, 1, t), co = Math.cos(p.h), si = Math.sin(p.h); let yaw = wrap(p.h - PI / 2); if (yaw > PI / 2) yaw -= PI; if (yaw <= -PI / 2) yaw += PI;
    o.on = true; o.u = mix(wu, p.u + co * .44, b); o.l = mix(mix(s * wl, s * 1.26, a), p.l + si * .44, b); o.z = mix(RIM + q.lift, Math.max(RIM + .03, p.S[0] - .02), b); o.yaw = yaw * b; if (!held) return;
    const m = Math.sign(p.u - wu) || 1, tu = Math.cos(o.yaw), tl = Math.sin(o.yaw); for (let k = 0; k < 2; k++) { const left = k ? -1 : 1, near = left * s === m, out = -si * left * tu + co * left * tl > 0, carried = out ? -.12 : PI + .12, on = near ? (m > 0 ? .05 : PI - .05) : PI / 2 - m * .12, x = Math.cos(on) * (1 - b) + Math.cos(carried) * b, y = Math.sin(on) * (1 - b) + Math.sin(carried) * b, r = (RIM + .05) / Math.hypot(x, y); grab(p, k, 3, o.u + tu * x * r, o.l + tl * x * r + s * .06 * (1 - b), o.z + y * r); }
  }
  /** The nose piece k at this moment: 0 the old one, 1 the new one. */
  function piece(k) {
    const o = q.noses[k], n = q.n, up = q.lift; if (!q.car.nose && !q.done && !q.pair) { o.on = false; return; }
    if (!k) { o.on = q.w >= 0 && !!q.car.nose && n >= OFF || o.on && q.done; if (q.w >= 0) { const e = gate(NOSE + 2.1) - .72; o.u = NOSE + 1.4 * ramp(.2, .42, n) + (e - NOSE - 1.4) * ramp(.36, .62, n); o.l = g * (wall + 2.2) * ramp(.28, .93, n); o.z = up + .4 * ramp(OFF, .22, n) + .25 * ramp(.22, .4, n); if (n > .95) o.on = false; } }
    else { const n1 = q.w < 0 && !q.done ? 0 : q.done ? 1 : n, by = team.find(p => p.role === 'nose'); if (!by) { o.on = false; return; } o.on = !q.done && !(q.w >= 0 && n >= ON); if (n1 === 0 && !q.done) { const a = team[team.length - 1], b = team[team.length - 2]; o.u = (a.u + b.u) / 2 - .72; o.l = (a.l + b.l) / 2; o.z = .62; } else { o.u = q.from + (NOSE + 2.9 - q.from) * ramp(.08, .42, n1) - 2.9 * ramp(.4, .65, n1); o.l = -g * 1.3 * (1 - ramp(.44, .63, n1)); o.z = up + mix(.62 - up, .3, ramp(.3, .5, n1)) * (1 - ramp(.58, ON, n1)); } }
  }

  /** What somebody has in the hands, once they have moved. */
  function use(p, dt) {
    const W = q.w, w = W < 0 ? -1 : W - LATE[p.k], { s, k } = p, [wu, , wl] = WHEEL[k], co = Math.cos(p.h), si = Math.sin(p.h), up = q.lift, free = q.done || q.serve > .8 || !q.soon ? HANG : FORTH;
    if (p.role === 'gun') { const o = q.guns[k], near = Math.hypot(p.u - wu, p.l - s * 2) < .12, take = near && !p.home && (q.done ? q.left < .8 : q.soon || q.serve > 0 || w >= 0), nut = w >= .012 && w < T.free - .004 || w > T.home - .012 && w < T.tight + .012; o.held = clamp(o.held + (take ? dt / .3 : -dt / .4), 0, 1); o.on = true; o.hot = w > T.gun && w < T.free - .012 || w > T.home + .012 && w < T.tight;
      // hanging from the gantry, ready in front of the chest, or on the nut
      const f = 1 - Math.exp(-dt * (nut ? 30 : 13)), tx = wu, ty = take ? (nut ? s * (wl + (k < 2 ? .17 : .22)) : s * 1.5) : s * 1.72, tz = take ? (nut ? RIM + up : .66) : 1.62, al = take ? -s * (nut ? 1 : .94) : 0, az = take ? (nut ? 0 : -.34) : -1; if (!o.set) { o.set = true; o.u = tx; o.l = ty; o.z = tz; o.ay = al; o.az = az; } o.u += (tx - o.u) * f; o.l += (ty - o.l) * f; o.z += (tz - o.z) * f; o.ay += (al - o.ay) * f; o.az += (az - o.az) * f;
      if (!take) return both(p, free === FORTH && !near ? HANG : free); const n = Math.hypot(o.ay, o.az) || 1, ay = o.ay / n, az2 = o.az / n; grab(p, 1, 4, o.u - Math.sign(si) * -.02, o.l - ay * .4, o.z - az2 * .4 - .07); if (w > T.tight + .03 || q.done) grab(p, 0, UP); else grab(p, 0, 4, o.u, o.l - ay * .19, o.z - az2 * .19 + .055); return; }
    if (p.role === 'off') { const o = q.old[k], t = clamp((w - T.free) / (T.clear - T.free), 0, 1); if (q.done && o.on) return wheel(p, o, 1, true); if (w < .09) { o.on = false; return both(p, w < 0 && free === HANG ? HANG : FORTH); } wheel(p, o, t, true); o.on = w > T.free; return; }
    if (p.role === 'on') { const o = q.fresh[k]; if (q.done) { o.on = false; return both(p, HANG); } const t = w < 0 ? 1 : 1 - clamp((w - T.on) / (T.home - T.on), 0, 1); if (w < T.home + .03) { wheel(p, o, t, true); o.on = w < T.home; } else { o.on = false; both(p, HANG); } return; }
    if (p.role === 'steady') { if (w < .02 || q.done || w > T.down - .02) return both(p, w < 0 ? free : HANG); const time = q.car.extra > 0 || q.hold > 2.4, busy = time && w > .3 && w < .66, side = s !== g, wipe = Math.sin(q.clock * 17) * .07, one = s > 0 ? 0 : 1;      // one hand always stays on the car
      const on = (h, x, m = 5) => grab(p, h, m, x, s * .64, .61 + up); on(1 - one, .05 - .24); if (!busy) on(one, .05 + .27); else if (side) grab(p, one, 6, .74, s * (.62 + wipe * .7), .47 + up); else grab(p, one, 6, .24, s * .1 + wipe, .93 + up); return; }
    if (p.role === 'wing') { const o = q.noses[0], n = q.n; if (q.car.nose && w >= 0 && n < .95) { if (n < .03) return both(p, FORTH); const b = ramp(.2, .4, n), base = n < OFF; for (const h of [0, 1]) grab(p, h, 7, (base ? NOSE : o.u) + mix(.36, .3, b), (base ? 0 : o.l) + s * .8 - (h ? -1 : 1) * .2, (base ? up : o.z) + .13); return; }
      if (w > .1 && w < .54 && !q.car.nose) { const h = s > 0 ? 1 : 0; grab(p, h, 5, 2.6 + Math.sin(q.clock * 23) * .012, s * .74, .37 + up); grab(p, 1 - h, 6, 2.86, s * .97, .24 + up); return; } return both(p, w < 0 ? free : HANG); }
    if (p.role === 'nose') { const o = q.noses[1]; if (q.done || w >= 0 && q.n > .84) return both(p, HANG); for (const h of [0, 1]) grab(p, h, 7, o.u + .33, o.l + s * .8 - (h ? -1 : 1) * .2, o.z + .13); return; }
    if (p.role === 'jack') { const o = q.jacks[k], deep = !k && q.car.nose, hu = k ? -2.24 : deep ? 2.06 : 2.86, in3 = w >= 0 && w < T.go - .004 && !q.done; o.on = true; o.e = clamp(o.e + (in3 ? dt / .1 : -dt / .16), 0, 1); const e = ramp(0, 1, o.e), stow = deep ? .34 : .87, rest = 1.05 + .72 * Math.cos(stow), aside = deep && w > .15 && q.n < .8 && !q.done;
      // the head of the jack is either under the car or as far in front of its man as the handle is long
      const fu = p.u + co * (rest + .42), fl = p.l + si * (rest + .42); if (o.e > 0 && in3) { o.pu = hu; o.pl = 0; } const pu = mix(fu, o.pu ?? fu, e), pl = mix(fl, o.pl ?? fl, e); o.u = pu; o.l = pl; const man = Math.atan2(p.l - pl, p.u - pu), hold = aside ? 0 : 1; if (hold) o.yaw = man; else o.yaw = wrap(o.yaw) * Math.exp(-dt * 8);
      o.tilt = Math.asin(clamp(up / .4, 0, .9)) * (o.e > .5 ? 1 : 0); const arm = stow - o.tilt - (deep ? .02 : .05) * (w > T.up && w < T.down ? 1 : 0); o.arm += (arm - o.arm) * (1 - Math.exp(-dt * 30)); if (!hold) return both(p, HANG); const x = .4 + REACH * Math.cos(o.arm), z = .09 + REACH * Math.sin(o.arm), cy = Math.cos(o.yaw), sy = Math.sin(o.yaw); for (const h of [0, 1]) { const a = (h ? -1 : 1) * .16; grab(p, h, 8, pu + cy * x + sy * a, pl + sy * x - cy * a, z); } }
  }

  function tick(dt, seen) {
    q.clock += dt; const here = car.bay === bay, work = here ? car.work ?? null : null; q.here = here; q.serve = here ? car.serve || 0 : 0; if (q.w >= 0 && work === null || !here) q.done = true; if (q.done) q.left += dt; const stand = pose(car);
    const soft = 1 - Math.exp(-dt * 14); q.x += (bay.x - q.x) * soft; q.y += (bay.y - q.y) * soft; q.h += wrap(bay.h - q.h) * soft;      // a car never stops quite on its marks
    const co = Math.cos(q.h), si = Math.sin(q.h), dx = car.x - q.x, dy = car.y - q.y, far = Math.hypot(dx, dy); q.cu = co * dx + si * dy; q.cl = -si * dx + co * dy; q.soon = !q.done && far < 45 && q.cu < 6 && Math.abs(q.cl) < 14; q.rush = clamp(7.5 / Math.max(.6, far / 15 - 1), 2.3, 4.6);
    if (work !== null) { q.w = beat(car); q.n = car.nose ? swap(car) : 0; q.lift = stand.lift; if (work > .01 && q.clock > 0) q.hold = q.time ? q.time / work : 3; } else if (!q.done) q.lift = 0; q.time = work === null ? 0 : (q.time || 0) + dt; if (q.done) { q.lift = 0; q.w = 1; q.n = 1; }
    if (!q.pair && !q.done && here && newNose(car)) pair(); if (q.noses[0].bare === false && work === null && (car.bent && Math.max(car.bent[0], car.bent[1]) > .7 && car.harm >= 2)) q.noses[0].bare = true; q.light = q.done ? (here || q.left > 2.6 || q.left === 0 ? 0 : 2) : far < 60 ? 1 : 0;
    if (!seen) { cold = true; q.away = q.done && q.left > 6; return; } if (cold) { cold = false; if (q.clock > 3) settle(); }
    piece(0); piece(1); for (const p of team) { act(p); move(p, dt); use(p, dt); solve(p); } q.away = q.done && q.left > 3 && (q.left > 16 || team.every(p => p.l * g > wall + 1.4));
  }
  /** Where they all are at once, for a crew nobody has been watching: at their places, or gone. */
  const settle = () => { for (const p of team) { act(p); p.u = p.tu; p.l = p.tl; p.h = p.tf; p.v = 0; p.g = 0; p.out = true; p.S.set(p.st); p.V.fill(0); p.grip[0] = p.grip[1] = 1; } };
  /** seen: whether anybody is watching. Without it only the clock runs. */
  q.step = (dt, seen = true) => { for (let t = Math.min(dt, .25); t > 1e-6; t -= 1 / 45) tick(Math.min(t, 1 / 45), seen); }; for (const p of team) solve(p); return q;
}
