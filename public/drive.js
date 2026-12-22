// Drivable car on a generated circuit. Pure logic: no DOM, so a robot driver can test it in Node.
// Grip, power and braking use the same figures as the lap simulation, so its time is a real target.
import { WIDTH } from './generator.js';
import { PIT } from './world.js';

const G = 9.81, E = WIDTH / 2, EDGE = E + 1.6, HALF = 1.05, LIMIT = 80 / 3.6;

export function createDrive(c) {
  const P = c.points, n = P.length, L = c.length;
  const car = { x: 0, y: 0, z: 0, h: 0, v: 0, steer: 0, i: 0, lat: 0, off: false, slide: 0, slope: 0, bank: 0,
    progress: 0, started: false, time: 0, lap: 0, last: 0, best: 0, valid: true, pit: false, hit: 0, event: '' };

  function place(i, progress) {
    const p = P[i]; Object.assign(car, { x: p.x, y: p.y, z: p.z, h: p.h, v: 0, steer: 0, i, lat: 0, off: false, slide: 0, slope: 0, bank: p.bank, progress });
  }
  function restart() { const i = n - 4; place(i, P[i].s - L); Object.assign(car, { started: false, time: 0, lap: 0, last: 0, valid: true, event: '' }); }
  function recover() { const s = P[car.i].s, turns = Math.round((car.progress - s) / L); place(car.i, turns * L + s); }

  /** Nearest road sample, searched only near the previous one so a lap cannot be short-cut. */
  function locate() {
    let bi = car.i, bd = Infinity;
    for (let j = -4; j <= 10; j++) { const i = (car.i + j + n) % n, d = (P[i].x - car.x) ** 2 + (P[i].y - car.y) ** 2; if (d < bd) { bd = d; bi = i; } }
    const p = P[bi], dx = car.x - p.x, dy = car.y - p.y, along = dx * Math.cos(p.h) + dy * Math.sin(p.h);
    car.lat = -dx * Math.sin(p.h) + dy * Math.cos(p.h); car.i = bi;
    const q = P[(bi + (along < 0 ? n - 1 : 1)) % n], ds = Math.abs(q.s - p.s) > L / 2 ? L - Math.abs(q.s - p.s) : Math.abs(q.s - p.s), f = Math.min(1, Math.abs(along) / (ds || 1));
    car.z = p.z + (q.z - p.z) * f; car.bank = p.bank + (q.bank - p.bank) * f;
    const a = P[(bi + n - 2) % n], b = P[(bi + 2) % n], run = (b.s - a.s + L) % L; car.slope = (b.z - a.z) / run;
    return p.s + along;
  }

  /** Barriers: push the car back inside, turn it along the wall and scrub off speed. */
  function collide(before) {
    const p = P[car.i], pit = p.pit; let hi = p.wl ? p.wl - HALF : 1e9, lo = p.wr ? HALF - p.wr : -1e9;
    if (pit) { const sg = Math.sign(pit.off), u = before * sg, inLane = !pit.wall || u > (pit.f ? (pit.w + pit.f) / 2 : pit.w), near = pit.wall && inLane ? (pit.f || pit.w) + HALF : -1e9, far = (inLane ? pit.b : pit.w) - HALF; if (sg > 0) { lo = Math.max(lo, near); hi = far; } else { hi = Math.min(hi, -near); lo = -far; } }
    car.hit *= .9; const to = Math.max(lo, Math.min(hi, car.lat)); if (to === car.lat) return;
    const move = to - car.lat; car.x -= Math.sin(p.h) * move; car.y += Math.cos(p.h) * move; car.lat = to;
    const rel = Math.atan2(Math.sin(car.h - p.h), Math.cos(car.h - p.h)), into = Math.sin(rel) * Math.sign(-move);
    if (into > 0) { car.hit = Math.max(car.hit, into * car.v / 12); car.v *= 1 - Math.min(.75, into * 1.5); car.h = p.h + (Math.abs(rel) < Math.PI / 2 ? 0 : Math.PI) + Math.sign(move) * .015; } else car.v *= .9995;
  }

  function step(input, dt) {
    car.event = '';
    const v = car.v, off = car.off, trap = P[car.i].trap, sand = off && !!trap && car.lat * trap.s > trap.from && car.lat * trap.s < trap.to, grip = sand ? .32 : off ? .5 : 1, rel = car.h - P[car.i].h;
    car.steer += (input.steer - car.steer) * (1 - Math.exp(-dt * (Math.abs(input.steer) > Math.abs(car.steer) ? 6.5 : 10)));
    const limit = Math.min(1 / 6.5, grip * (1.75 * G * (1 + Math.min(.5, Math.abs(car.bank) * .9)) / Math.max(v * v, 1) + .00135));
    let turn = car.steer * limit * v;
    // With the wheel straight, ease the nose toward the road: keyboard steering has no fine control.
    const err = Math.atan2(Math.sin(rel), Math.cos(rel)); if (!off && Math.abs(input.steer) < .05 && Math.abs(err) < .35) turn -= err * Math.min(1.1, v / 25);
    let a = input.gas * Math.max(0, Math.min(13, 780 / Math.max(v, 20))) * (off ? .4 : 1) - .00125 * v * v - .35;
    a -= input.brake * (16 + .0042 * v * v) * grip + Math.abs(car.steer) ** 3 * Math.min(2.2, v * .05) + G * car.slope * Math.cos(rel);
    car.sand = sand; if (sand) a -= Math.min(v * 2, 7) + v * .16; else if (off) a -= 2 + v * .16;      // sand digs in, grass only slows
    car.v = v + a * dt; if (car.v < 0) car.v = input.brake > .5 && input.gas < .1 ? Math.max(-6, v - 5 * dt) : 0;
    car.h += turn * dt; car.slide += (Math.abs(car.steer) * Math.min(1, v / 40) - car.slide) * Math.min(1, dt * 6);
    car.x += Math.cos(car.h) * car.v * dt; car.y += Math.sin(car.h) * car.v * dt;

    const wasOff = car.off, side0 = car.lat, s0 = car.progress; let s = locate(); collide(side0); s = locate(); let ds = s - (((s0 % L) + L) % L); if (ds > L / 2) ds -= L; if (ds < -L / 2) ds += L;
    car.progress += ds; const pit = P[car.i].pit;
    car.pit = !!pit && Math.abs(car.lat - pit.off) < PIT.half + .6 && Math.abs(car.lat) > E - .5; car.off = Math.abs(car.lat) > EDGE + Math.max(0, P[car.i].pave && P[car.i].pave.s * car.lat > 0 ? P[car.i].pave.to - EDGE : 0) && !car.pit;
    if (car.pit && pit.home && car.v > LIMIT) car.v = Math.max(LIMIT, car.v - 34 * dt);        // speed limiter
    if (wasOff && ds > 14) { car.valid = false; car.event = 'cut'; }
    if (Math.abs(car.lat) > Math.max(32, P[car.i].wl + 6, P[car.i].wr + 6, pit ? pit.b + 6 : 0)) { recover(); car.event = 'reset'; }
    if (car.started) car.time += dt;
    if (car.progress >= L * car.lap && ds > 0 && s0 < L * car.lap) {
      const over = ds > 0 ? (car.progress - L * car.lap) / ds * dt : 0;        // time since the line was crossed
      if (car.started) { const t = car.time - over; if (car.valid) { car.last = t; car.event = !car.best || t < car.best ? 'best' : 'lap'; if (car.event === 'best') car.best = t; } else car.event = 'void'; }
      car.started = true; car.time = over; car.valid = true; car.lap++;
    }
    return car;
  }
  restart(); return { car, step, restart, recover };
}

/** Simple pursuit driver used by the tests. */
export function robot(c, car, margin = .93, line = false) {
  const P = c.points, n = P.length, look = Math.max(2, Math.round((5 + Math.abs(car.v) * .28) / 4)), t = P[(car.i + look) % n];
  const o = typeof line === 'function' ? line(t) : line ? car.pit && t.pit ? t.pit.off : t.line : 0, tx = t.x - Math.sin(t.h) * o, ty = t.y + Math.cos(t.h) * o, want = Math.atan2(ty - car.y, tx - car.x) - car.h, e = Math.atan2(Math.sin(want), Math.cos(want)), d = Math.hypot(tx - car.x, ty - car.y);
  const k = 2 * Math.sin(e) / Math.max(d, 1), limit = Math.min(1 / 6.5, 1.75 * G / Math.max(car.v ** 2, 1) + .00135), target = P[(car.i + 1) % n].v * margin;
  return { steer: Math.max(-1, Math.min(1, k / limit)), gas: car.v < target ? 1 : 0, brake: car.v > target + 1 ? Math.min(1, (car.v - target) / 4) : 0 };
}

/** Auto-drive: follows the racing line at the speed it allows, and stays in the lane if it is switched on in the pits. */
export function autopilot(c, car, line = true) {
  const P = c.points, n = P.length, q = robot(c, car, .95, line), v = car.v; let need = 0;
  for (let j = 1; j < 90; j++) { const t = P[(car.i + j) % n].lv * .95; if (t < v) need = Math.max(need, (v * v - t * t) / (2 * j * 4) / (16 + .0042 * t * t)); }
  const now = P[(car.i + 1) % n].lv * .95, over = v / now;
  q.brake = need > .7 ? Math.min(1, need * 1.05) : over > 1.02 ? Math.min(.6, (over - 1.02) * 6) : 0; q.gas = q.brake || over > 1 ? 0 : 1;
  const p = P[car.i], rel = Math.atan2(Math.sin(car.h - p.h), Math.cos(car.h - p.h)); if (Math.abs(rel) > .9) { q.gas = v < 6 ? .5 : 0; q.brake = v > 8 ? 1 : 0; }      // pointing the wrong way: turn round gently
  return q;
}

/** Automatic pit stop. Call it any time: it takes the wheel shortly before the pit entry, stops in the box, and lets go after the exit. */
export function pitCrew(c, hold = 2.6) {
  const P = c.points, n = P.length, L = c.length, lane = P.filter(p => p.pit).sort((a, b) => a.pit.u - b.pit.u), boxes = lane.filter(p => p.pit.box); if (!boxes.length) return null;
  const slow = car => { let t = 99; for (let j = 0; j < 16; j++) { const q = P[(car.i + j) % n].pit; if (q) t = Math.min(t, Math.sqrt(q.v * q.v + 2 * 7 * Math.max(0, j * 4 - 4))); } return t; };       // corners in the lane itself
  const entry = lane[0].s, box = boxes[boxes.length >> 1], side = Math.sign(box.pit.off), ahead = (s, car) => ((s - car.s) % L + L) % L, me = { state: 'called', wait: 0, box, ease: 0 };
  me.step = (car, dt) => {
    const p = P[car.i], at = { s: p.s + (car.x - p.x) * Math.cos(p.h) + (car.y - p.y) * Math.sin(p.h) }, toEntry = ahead(entry, at), toBox = ahead(box.s, at), top = 21.5;
    if (me.state === 'called') { if (car.pit && toBox < L / 2) me.state = 'in'; else if (toEntry < 60 + Math.max(0, car.v * car.v - top * top) / 24) me.state = 'in'; else return null; }
    const stall = q => { const d = Math.abs(((q.s - box.s) % L + L * 1.5) % L - L / 2); return side * (box.pit.island ? -2.4 : 2.4) * Math.max(0, 1 - Math.max(0, d - 5) / 16); };
    // Away from the kerbs before the entry, but gently: a sudden change of line at full speed throws the car across the road.
    me.ease = Math.min(1, me.ease + dt / 1.6); const calm = q => q.line + (Math.max(-2.5, Math.min(2.5, q.line)) - q.line) * me.ease;
    const I = autopilot(c, car, q => (q.pit ? q.pit.off + (q.pit.home ? stall(q) : 0) : me.state === 'out' ? q.line : calm(q)));
    const hold2 = t => { if (car.v > t) { I.gas = 0; I.brake = Math.max(I.brake, Math.min(1, (car.v - t) / 3)); } else if (car.v > t - .6) I.gas = Math.min(I.gas, .25); };
    if (me.state !== 'called' && p.pit) hold2(slow(car));
    if (me.state === 'in') {
      hold2(toEntry < L / 2 && !p.pit ? Math.sqrt(top * top + 2 * 13 * Math.max(0, toEntry - 8)) : top);
      if (toBox < L / 2 && p.pit) { hold2(Math.sqrt(2 * 5 * Math.max(0, toBox - .2)) + .35); if (toBox < .9 && car.v < 3 || toBox < .3) { me.state = 'stop'; me.wait = hold; } }
      else if (toBox > L / 2 && car.pit) me.state = 'out';                                    // called too late for the box: drive through
    }
    if (me.state === 'stop') { if (car.v > .05) return { steer: 0, gas: 0, brake: .45 }; car.v = 0; me.wait -= dt; if (me.wait > 0) return { steer: 0, gas: 0, brake: 0 }; me.state = 'out'; }
    if (me.state === 'out') { if (!p.pit) { me.state = 'done'; return null; } if (p.pit.home) hold2(22); }
    return I;
  };
  return me;
}
