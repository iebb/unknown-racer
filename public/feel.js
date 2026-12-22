// What a car is doing to its engine, tyres and floor, as plain numbers from 0 to 1. The physics hands over what it knows; whatever
// is missing is worked out from speed and steering, so sound and effects work with a full simulation and with a bare
// { x, y, h, v, steer } alike. No DOM, no three.js: runs in Node.
const TOP = [16, 25, 35, 46, 57, 69, 81, 99];       // speed at full revs in each gear, m/s: the gearbox of drive.js
export const unit = x => (x === true ? 1 : Number.isFinite(x) ? Math.min(1, Math.abs(x)) : 0);
const num = x => (Number.isFinite(x) ? x : 0), pick = (...a) => a.find(x => x === true || x === false || Number.isFinite(x));

/** Gear and revs (a share of the limiter, .2 at tickover) for a car that does not have a gearbox of its own. `gear` is the one it was in, so it does not hunt between two. */
export function gearbox(v, gear = 1) {
  v = Math.abs(v); let g = Math.max(1, Math.min(8, gear || 1)); while (g < 8 && v > TOP[g - 1] * .985) g++; while (g > 1 && v < TOP[g - 2] * .85) g--;
  return { gear: g, rpm: Math.max(.2, Math.min(1, v / TOP[g - 1])) };
}

/** `m` is the memory kept for this car between frames, and also the answer. `I` may hold the pedals: { gas, brake }. */
export function feel(car, dt, m = {}, I = {}) {
  const raw = num(car.v), v = Math.abs(raw), turn = unit(car.steer), fresh = m.raw === undefined, a = fresh || !(dt > 0) ? 0 : (raw - m.raw) / dt;
  m.acc = fresh ? 0 : m.acc + (Math.max(-60, Math.min(20, a)) - m.acc) * Math.min(1, dt * 14); m.raw = raw; m.v = v; m.steer = num(car.steer);
  const drag = .00125 * v * v + .35, gas = pick(I?.gas, car.gas, car.throttle), brake = pick(I?.brake, car.brake);
  m.gas = gas === undefined ? unit(Math.max(0, m.acc + drag) / Math.min(13, 780 / Math.max(v, 20))) : unit(gas); m.brake = brake === undefined ? unit(Math.max(0, -m.acc - drag - 1.5) / (16 + .0042 * v * v)) : unit(brake);
  const box = gearbox(v, m.gear); m.gear = Number.isFinite(car.gear) && car.gear > 0 ? car.gear : box.gear; m.rpm = Number.isFinite(car.rpm) ? unit(Math.max(0, car.rpm)) : v < 1.5 ? .2 + .45 * m.gas : box.rpm;
  // Tyres. Full steering at speed is at the limit; braking hard while turning locks the inside front; full throttle from rest spins the rears.
  const slide = Number.isFinite(car.slide) ? car.slide : turn * Math.min(1, v / 40);
  m.slip = car.slip === undefined ? unit(Math.max(0, slide - .82) / .3) * Math.min(1, v / 12) : unit(car.slip);
  m.lock = car.lock === undefined ? unit(Math.max(0, m.brake - .8) * 5) * unit(Math.max(0, turn - .35) / .8) * Math.min(1, v / 18) * .7 : unit(car.lock);
  m.spin = car.spin === undefined ? unit(Math.max(0, m.gas - .6) * 2.5) * Math.max(0, 1 - v / 13) * Math.min(1, v / .6) * .9 : unit(car.spin);
  m.sand = unit(car.sand); m.grass = car.off && !m.sand && !car.hard ? 1 : 0;
  const o = Math.abs(num(car.lat)); m.kerb = car.kerb === undefined ? (o + .9 > 7.5 && o < 9.1 && !car.pit && !car.off ? Math.min(1, (o + .9 - 7.5) * 2) : 0) : unit(car.kerb);
  if (m.sand || m.grass) m.slip *= .5;                     // loose ground hisses and throws dirt, it does not squeal
  m.hit = Number.isFinite(car.hit) ? Math.min(1.5, Math.max(0, car.hit)) : car.hit ? 1 : 0; m.limited = pick(car.limiter, !!car.pit && v > 20.5) ? 1 : 0; m.turn = turn;
  return m;
}
