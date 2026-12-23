// Drivable car on a generated circuit. Pure logic: no DOM, so a robot driver can test it in Node.
// Grip, power and braking use the same figures as the lap simulation, so its time is a real target.
//
// The car travels along `h` and points along `h + yaw`: yaw is the slip angle, a few hundredths of a radian in a clean corner
// and a lot more when the tyres are asked for too much. Whoever steers by `h` needs to know nothing about it. For sound, smoke
// and the display: gear (-1 reverse, 0 neutral, 1..8), rpm 0..1, shift (seconds left of a gear change), and from 0 to 1: slip
// (tyres sliding sideways), lock (braked wheels standing), spin (driven wheels spinning), kerb (riding a kerb), dirt (grass and
// dust on the tyres), damage; sand is true in a gravel trap, hard when a car off the road is on old runway concrete. Tyres: heat (1 is ideal) and wear 0..1. tow and dirty, also 0..1,
// come from the cars ahead: traffic.js sets them. use is how fast the tyres wear (1 normal), grip the cornering grip now over
// that of a clean car on fresh tyres, help the stability help 0..1. tyres, temps, bent and harm: see wear.js. bay is the place in
// front of the garage the crew gets ready for, work 0..1 how far it is with the tyres (null when it is not at work), extra the share of that
// time that goes into repairs, nose whether it gets a new one: see pitcrew.js. owe: seconds of penalty still open, race.js sets it; serve: those
// left to stand for in the box before anybody may touch the car.
import { PIT } from './world.js';
import { fresh, mended, dent, repair, newNose, rub } from './wear.js';

const G = 9.81, HALF = 1.05, LIMIT = 80 / 3.6, TOP = [16, 25, 35, 46, 57, 69, 81, 99];      // top speed of each gear, m/s
const wrap = a => Math.atan2(Math.sin(a), Math.cos(a)), clamp = (a, lo, hi) => Math.max(lo, Math.min(hi, a));

/** How far left of the centre line grid box k is at sample p: the two columns stand further apart where the road is wide. */
export const slotAcross = (p, k) => (k % 2 ? 1 : -1) * clamp(p.e * .42, 3, 4.5);
/** Painted grid boxes: 0 is pole. Where the middle of a car standing in one is. */
export function gridSlot(c, k) { const P = c.points, n = P.length, p = P[(n - 3 - k * 2 + 2 * n) % n], lat = slotAcross(p, k), back = 3.3; return { i: p.i ?? (n - 3 - k * 2 + 2 * n) % n, lat, back, x: p.x - Math.sin(p.h) * lat - Math.cos(p.h) * back, y: p.y + Math.cos(p.h) * lat - Math.sin(p.h) * back, z: p.z, h: p.h, progress: p.s - back - c.length }; }

export function createDrive(c) {
  const P = c.points, n = P.length, L = c.length, K = c.kerbs, field = c.scenery?.airfield;
  const car = { x: 0, y: 0, z: 0, h: 0, v: 0, steer: 0, i: 0, lat: 0, off: false, slide: 0, slope: 0, bank: 0,
    yaw: 0, swing: 0, load: 0, gear: 0, rpm: 0, shift: 0, slip: 0, lock: 0, spin: 0, kerb: 0, sand: false, hard: false, dirt: 0, harm: 1, ...mended(), ...fresh(), fuel: .15, tow: 0, dirty: 0, help: 1, use: 1, grip: 1, parked: false, gas: 0, brake: 0,
    progress: 0, started: false, time: 0, lap: 0, last: 0, best: 0, valid: true, pit: false, hit: 0, event: '' };
  const calm = { yaw: 0, swing: 0, load: 0, slip: 0, lock: 0, spin: 0, kerb: 0, sand: false, hard: false, shift: 0, off: false, slide: 0, slope: 0, steer: 0, v: 0 };

  function place(i, progress) {
    const p = P[i]; Object.assign(car, calm, { x: p.x, y: p.y, z: p.z, h: p.h, i, lat: 0, bank: p.bank, progress });
  }
  const anew = () => Object.assign(car, fresh(), mended(), { started: false, time: 0, lap: 0, last: 0, valid: true, event: '', dirt: 0, hit: 0, tow: 0, dirty: 0, parked: false, bay: null, work: null, serve: 0, owe: 0, gear: 1, rpm: .2, gas: 0, brake: 0 });
  function restart() { const i = n - 4; place(i, P[i].s - L); anew(); }
  /** Stand in a painted grid box, 0 is pole. */
  function grid(k) { const g = gridSlot(c, k); place(g.i, g.progress); anew(); Object.assign(car, { x: g.x, y: g.y, lat: g.lat }); }
  function recover(i = car.i, lat = 0) { const p = P[i], turns = Math.round((car.progress - p.s) / L); place(i, turns * L + p.s); car.gear = 1; car.x -= Math.sin(p.h) * lat; car.y += Math.cos(p.h) * lat; car.lat = lat; }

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

  /** Barriers: push the car back inside, turn it along the wall and scrub off speed. A real hit bends the wings until the next pit stop. */
  function collide(before) {
    const p = P[car.i], pit = p.pit; let hi = p.wl ? p.wl - HALF : 1e9, lo = p.wr ? HALF - p.wr : -1e9;
    if (pit) { const sg = Math.sign(pit.off), u = before * sg, inLane = !pit.wall || u > (pit.f ? (pit.w + pit.f) / 2 : pit.w), near = pit.wall && inLane ? (pit.f || pit.w) + HALF : -1e9, far = (inLane ? pit.b : pit.w) - HALF; if (sg > 0) { lo = Math.max(lo, near); hi = far; } else { hi = Math.min(hi, -near); lo = -far; } }
    car.hit *= .9; const to = Math.max(lo, Math.min(hi, car.lat)); if (to === car.lat) return;
    const move = to - car.lat; car.x -= Math.sin(p.h) * move; car.y += Math.cos(p.h) * move; car.lat = to;
    const rel = wrap(car.h - p.h), into = Math.sin(rel) * Math.sign(-move);
    if (into > 0) { const hit = into * car.v / 12; car.hit = Math.max(car.hit, hit); if (hit > .45) dent(car, Math.min(.5, (hit - .45) * .5), into, -Math.sign(move) * Math.cos(rel)); car.swing += Math.sign(move) * Math.min(2.2, hit * 1.6); car.v *= 1 - Math.min(.8, into * 1.8); car.h = p.h + (Math.abs(rel) < Math.PI / 2 ? 0 : Math.PI) + Math.sign(move) * .015; } else car.v *= .998;
  }

  /** Automatic box: eight gears, a very short cut in drive for each change. */
  function gears(v, gas, dt) {
    car.shift = Math.max(0, car.shift - dt); const s = Math.abs(v); if (v < -.2) { car.gear = -1; car.rpm += (.25 + s * .06 - car.rpm) * Math.min(1, dt * 12); return; } if (car.gear < 1) car.gear = 1;
    if (!car.shift) { if (car.gear < 8 && s > TOP[car.gear - 1] * .985) { car.gear++; car.shift = .05; } else if (car.gear > 1 && s < TOP[car.gear - 2] * (gas > .1 ? .8 : .9)) { car.gear--; car.shift = .035; } }
    const want = s < 1.5 ? .18 + .5 * gas : clamp(s / TOP[car.gear - 1] * (1 + car.spin * .25), .2, 1); car.rpm += (want - car.rpm) * Math.min(1, dt * 26);
  }

  function step(input, dt) {
    car.event = '';
    const p0 = P[car.i], v = car.v, off = car.off, trap = p0.trap, sand = off && !!trap && car.lat * trap.s > trap.from && car.lat * trap.s < trap.to, hard = off && !sand && !!field?.paved(car.x, car.y), soil = off && !hard, rel = car.h - p0.h, help = car.help, gas = car.out ? 0 : clamp(input.gas, 0, 1), brake = clamp(input.brake, 0, 1), fast = Math.max(v * v, 1);
    car.gas = gas; car.brake = brake; gears(v, gas, dt);
    // a wheel on the kerb: a buzz, and a little less rubber on the road
    const out = Math.abs(car.lat), onKerb = out > p0.e - .85 && out < p0.e + 2.2 && K && K[car.lat > 0 ? 1 : -1].w[car.i] > .3 && !car.pit ? Math.min(1, Math.abs(v) / 22) : 0; car.kerb += (onKerb - car.kerb) * Math.min(1, dt * 20);
    car.dirt = soil ? Math.min(1, car.dirt + dt * 1.5) : Math.max(0, car.dirt - dt * Math.abs(v) / 90);
    const rubber = 1.05 * (1 - .05 * Math.max(0, 1 - car.heat) - .05 * Math.max(0, car.heat - 1.12) - .06 * car.wear) * (1 - .05 * car.dirt - .03 * car.kerb), hold = (sand ? .32 : hard ? .9 : off ? .44 : 1) * rubber, mass = 1 / (1 + .025 * car.fuel);

    // Cornering. Weight moves to the front under braking, so the car bites; on the power the nose goes light. Downforce grows with
    // the square of speed, and there is less of it close behind another car or with a bent wing.
    const bite = clamp(-car.load * .0022, -.03, .05); car.steer += (clamp(input.steer, -1, 1) - car.steer) * (1 - Math.exp(-dt * (Math.abs(input.steer) > Math.abs(car.steer) ? 6.5 * (1 + bite * 3) : 10)));
    const side = hold * (1.75 * G * (1 + Math.min(.5, Math.abs(car.bank) * .9)) + .00135 * fast * (1 - .32 * car.dirty) * (1 - (car.harm > 1 ? .42 : .25) * car.damage)) * (1 + bite), limit = Math.min(1 / 6.5, side / fast);
    car.grip = side / (1.75 * G * (1 + Math.min(.5, Math.abs(car.bank) * .9)) + .00135 * fast);
    const use = Math.min(1, Math.abs(car.steer) * limit * v * v / side), room = Math.sqrt(1 - .8 * use * use);       // friction circle: what is left for the pedals

    // Driving and braking share what cornering leaves. Asking for more spins or locks the wheels: less pace, less steering, and the
    // tail or the nose slides. The stability help takes most of the excess away, never all of it.
    const push = gas * Math.min(13 + 4 * Math.max(0, 1 - v / 24), 780 / Math.max(v, 20)) * (car.shift ? .3 : 1) * (soil ? .42 : 1) * (car.harm > 1 && car.damage > .6 ? 1 - .8 * (car.damage - .6) : 1), traction = hold * (14 + .005 * fast) * room, wild = push > 0 ? Math.max(0, push / traction - 1) : 0;
    const stop = hold * (16.4 + .0042 * fast) * room, press = brake * Math.max(21, 16 + .0042 * fast), skid = press > 0 && v > 1 ? Math.max(0, press / stop - 1) : 0, soft = 1 - .65 * help;
    const drive = Math.min(push, traction) * (1 - .12 * Math.min(1, wild * soft)), slow = Math.min(press, stop) * (1 - .14 * Math.min(1, skid * soft));
    const ease = (k, to, up = 14, down = 6) => { car[k] += (to - car[k]) * Math.min(1, dt * (to > car[k] ? up : down)); };
    ease('spin', Math.min(1, wild * (help ? 1.5 : 3)) * (v < 45 ? 1 : .4)); ease('lock', Math.min(1, skid * (help ? 1.6 : 3)) * clamp((52 - v) / 25, 0, 1) * Math.min(1, v / 4));
    let turn = car.steer * limit * v * (1 - (.3 - .24 * help) * Math.min(1, skid)) * (1 - (.22 - .2 * help) * Math.min(1, wild));
    // With the wheel straight, ease the nose toward the road: keyboard steering has no fine control.
    const err = wrap(rel); if (!off && Math.abs(input.steer) < .05 && Math.abs(err) < .35) turn -= err * Math.min(1.1, v / 25);

    // Slip angle, a sprung and damped swing about the travel direction. In a clean corner the tail runs a touch wide at speed and
    // cuts in at a crawl. Power, a lifted throttle or grass swings it out further; without the help it can go right round.
    const way = Math.sign(car.steer), clean = way * use * (.018 + .035 * Math.min(1, v / 55)) - .9 * car.steer * limit * Math.min(1, Math.abs(v) / 4), lift = Math.max(0, -car.load - 6) / 24 * Math.max(0, use - .55);
    const loose = way * Math.min(1, v / 14) * (Math.min(1, wild) * use * (.42 - .26 * help) + lift * (.55 - .4 * help) + (off ? (hard ? .03 : .16) * use : 0) + .07 * Math.max(0, Math.abs(car.steer) - .93) / .07 * Math.min(1, v / 45)), w = 7 + 3 * help; let aim = clean + loose;
    if (help < .5 && Math.abs(car.yaw) > .42 && v > 7) aim = car.yaw + Math.sign(car.yaw) * (car.steer * car.yaw < 0 && Math.abs(car.steer) > .3 && Math.abs(car.yaw) < 1.1 ? -.5 : .35);      // past the point of no return, unless caught with opposite lock
    car.swing += ((aim - car.yaw) * w * w - car.swing * 2 * (.55 + .25 * help) * w + Math.sin(car.progress * 2.3) * car.kerb * 3.4 * Math.min(1, v / 40)) * dt; car.swing = clamp(car.swing, -4.5, 4.5); car.yaw += car.swing * dt; if (help > .5 && Math.abs(car.yaw) > .34) { car.yaw = clamp(car.yaw, -.34, .34); car.swing *= .5; }
    if (Math.abs(car.yaw) > Math.PI) car.yaw = wrap(car.yaw); if (Math.abs(v) < 7) { const k = car.yaw * Math.min(1, dt * (7 - Math.abs(v)) * 1.2); car.yaw -= k; car.h += k; }       // at walking pace the car goes where it points
    const wide = Math.abs(car.yaw - clean); turn *= Math.cos(clamp(car.yaw, -1.4, 1.4)); ease('slip', Math.min(1, wide * 5 * Math.min(1, v / 8) + Math.max(0, Math.abs(car.steer) - .9) * 5 * use * Math.min(1, v / 30)), 12, 5);

    let a = drive * mass * Math.cos(car.yaw) - .00125 * v * v * (1 - .27 * car.tow) * (1 + (car.harm > 1 ? .18 : .08) * car.damage) - .35 - (gas < .05 && v > 2 ? .6 + 1.2 * car.rpm : 0);
    a -= slow * mass + Math.abs(car.steer) ** 3 * Math.min(1.7, v * .04) + G * car.slope * Math.cos(rel) + (v > 1 ? Math.min(1, wide * wide * 2.2) * G * 1.4 * hold : 0);
    if (car.torn >= 0 && v > 0) { a -= Math.min(v, 5.5); turn += (car.torn % 2 ? 1 : -1) * Math.min(.22, v * .02); }      // on three wheels: the floor drags and the car pulls to that side
    car.load += (clamp(drive - slow, -40, 14) - car.load) * Math.min(1, dt * 9);
    car.sand = sand; car.hard = hard; if (sand) a -= Math.min(Math.abs(v) * 1.4, 9) * Math.sign(v || 1) + v * .2; else if (soil) a -= 2 + v * .16;      // sand digs in, grass only slows
    // rubber warms with work and cools in the wind; sliding wears it
    const work = use * Math.min(1, v / 40), abuse = car.slip + car.lock + car.spin; car.heat += (.82 + .5 * work + .4 * Math.min(1, abuse) - (soil ? .1 : 0) - car.heat) * dt / 15 * Math.min(1, .15 + Math.abs(v) / 30); const loss = (.4 + 1.1 * work + 1.2 * abuse) * Math.abs(v) * dt / 170000 * car.use; car.wear = Math.min(1, car.wear + loss); rub(car, loss, Math.sign(car.steer) * work, dt); car.fuel = Math.max(0, car.fuel - Math.abs(v) * dt / L / 10);
    car.v = v + a * dt; if (car.v < 0) car.v = brake > .5 && gas < .1 ? Math.max(-6, v - 5 * dt) : 0; if (gas < .05 && brake < .5 && Math.abs(v) < .2) car.v = 0;      // at rest it stays put, also on a sloping grid
    car.h += turn * dt; car.slide += (Math.abs(car.steer) * Math.min(1, v / 40) - car.slide) * Math.min(1, dt * 6);
    car.x += Math.cos(car.h) * car.v * dt; car.y += Math.sin(car.h) * car.v * dt;

    const wasOff = car.off, side0 = car.lat, s0 = car.progress; let s = locate(); collide(side0); s = locate(); let ds = s - (((s0 % L) + L) % L); if (ds > L / 2) ds -= L; if (ds < -L / 2) ds += L;
    car.progress += ds; const pit = P[car.i].pit;
    car.pit = !!pit && Math.abs(car.lat - pit.off) < PIT.half + .6 && Math.abs(car.lat) > P[car.i].e - .5; car.off = Math.abs(car.lat) > Math.max(P[car.i].e + 1.6, P[car.i].pave && P[car.i].pave.s * car.lat > 0 ? P[car.i].pave.to : 0) && !car.pit;
    if (car.pit && pit.home && car.v > LIMIT) car.v = Math.max(LIMIT, car.v - 34 * dt);        // speed limiter
    if (wasOff && ds > 14) { car.valid = false; car.event = 'cut'; }
    if (car.off && hard && car.valid && car.started) { car.valid = false; car.event = 'wide'; }      // grass costs time by itself, a runway would be a short cut
    if (Math.abs(car.lat) > Math.max(32, P[car.i].wl + 6, P[car.i].wr + 6, pit ? pit.b + 6 : 0)) { recover(); car.event = 'reset'; }
    if (car.started) car.time += dt;
    if (car.progress >= L * car.lap && ds > 0) {               // also when a car was put back on the road just past the line
      const over = Math.min(1, (car.progress - L * car.lap) / ds) * dt;        // time since the line was crossed
      if (car.started) { const t = car.time - over; if (car.valid) { car.last = t; car.event = !car.best || t < car.best ? 'best' : 'lap'; if (car.event === 'best') car.best = t; } else car.event = 'void'; }
      car.started = true; car.time = over; car.valid = true; car.lap++;
    }
    return car;
  }
  restart(); return { car, step, restart, recover, grid };
}

/** Simple pursuit driver used by the tests. */
export function robot(c, car, margin = .93, line = false) {
  const P = c.points, n = P.length, look = Math.max(2, Math.round((5 + Math.abs(car.v) * .28) / 4)), t = P[(car.i + look) % n];
  // far from its line, as on the grid of a wide runway, the car drifts across at a shallow angle instead of aiming straight for it
  const across = .16 * look * 4 + .4, lat = car.lat || 0, o = typeof line === 'function' ? line(t) : line ? car.pit && t.pit ? t.pit.off : car.pit ? t.line : lat + clamp(t.line - lat, -across, across) : 0, tx = t.x - Math.sin(t.h) * o, ty = t.y + Math.cos(t.h) * o, want = Math.atan2(ty - car.y, tx - car.x) - car.h, e = Math.atan2(Math.sin(want), Math.cos(want)), d = Math.hypot(tx - car.x, ty - car.y);
  const k = 2 * Math.sin(e) / Math.max(d, 1), limit = Math.min(1 / 6.5, 1.75 * G / Math.max(car.v ** 2, 1) + .00135), target = P[(car.i + 1) % n].v * margin;
  return { steer: Math.max(-1, Math.min(1, k / limit)), gas: car.v < target ? 1 : 0, brake: car.v > target + 1 ? Math.min(1, (car.v - target) / 4) : 0 };
}

/** Auto-drive: follows the racing line at the speed it allows, and stays in the lane if it is switched on in the pits. */
export function autopilot(c, car, line = true) {
  const P = c.points, n = P.length, q = robot(c, car, .96, line), v = car.v; let need = 0;
  for (let j = 1; j < 90; j++) { const t = P[(car.i + j) % n].lv * .96; if (t < v) need = Math.max(need, (v * v - t * t) / (2 * j * 4) / (16 + .0042 * t * t)); }
  const now = P[(car.i + 1) % n].lv * .96, over = v / now;
  q.brake = need > .7 ? Math.min(1, need * 1.05) : over > 1.02 ? Math.min(.6, (over - 1.02) * 6) : 0; q.gas = q.brake || over > 1 ? 0 : 1;
  const p = P[car.i], rel = Math.atan2(Math.sin(car.h - p.h), Math.cos(car.h - p.h)); if (Math.abs(rel) > .9) { q.gas = v < 6 ? .5 : 0; q.brake = v > 8 ? 1 : 0; }      // pointing the wrong way: turn round gently
  return q;
}

/** The boxes of a pit lane in driving order. */
const boxesOf = c => c.points.filter(p => p.pit?.box).sort((a, b) => a.pit.u - b.pit.u), IN = 2.5;
/** The place in front of a garage where a car stands: where its middle comes to rest and which way it points, the side the garage is on, how far off its front is, and
 * where along the car the garage doors are. where: which box along the lane, 0..1. */
export function bayAt(c, where = .5) {
  const boxes = boxesOf(c), k = Math.min(boxes.length - 1, Math.floor(boxes.length * where)), box = boxes[k]; if (!box) return null; const side = Math.sign(box.pit.off) * (box.pit.island ? -1 : 1), mid = box.pit.off + side * IN, back = .1;
  return { i: c.points.indexOf(box), x: box.x - Math.sin(box.h) * mid - Math.cos(box.h) * back, y: box.y + Math.cos(box.h) * mid - Math.sin(box.h) * back, h: box.h, side, door: (box.pit.island ? PIT.half + 1.4 : Math.abs(box.pit.back) - Math.abs(box.pit.off)) - IN, doors: boxes.filter((b, j) => j % 3 === 0 && Math.abs(j - k) < 4).flatMap(b => [-3, 3].map(d => b.pit.u - box.pit.u + d)) };
}

/** Automatic pit stop, `hold` seconds long, longer when a wing is bent. An open penalty is served first, before anybody touches the car. Traffic keeps to the wall side of the lane, stops are made on the garage side. Call it any time: it takes the wheel shortly before the pit entry, stops in the box, and lets go after the exit. */
export function pitCrew(c, hold = 2.6, where = .5) {      // where: which box along the lane, 0..1
  const P = c.points, n = P.length, L = c.length, lane = P.filter(p => p.pit).sort((a, b) => a.pit.u - b.pit.u), boxes = boxesOf(c); if (!boxes.length) return null;
  const slow = car => { let t = 99; for (let j = 0; j < 16; j++) { const q = P[(car.i + j) % n].pit; if (q) t = Math.min(t, Math.sqrt(q.v * q.v + 2 * 7 * Math.max(0, j * 4 - 4))); } return t; };       // corners in the lane itself
  const entry = lane[0].s, box = boxes[Math.min(boxes.length - 1, Math.floor(boxes.length * where))], side = Math.sign(box.pit.off), ahead = (s, car) => ((s - car.s) % L + L) % L, me = { state: 'called', wait: 0, box, stood: 0 }, inner = side * (box.pit.island ? -1 : 1), FAST = -1.6;
  const bay = hold > 0 ? bayAt(c, where) : null, homes = lane.filter(p => p.pit.home), u0 = homes[0].pit.u, u1 = homes.at(-1).pit.u;
  me.step = (car, dt) => {
    const p = P[car.i], at = { s: p.s + (car.x - p.x) * Math.cos(p.h) + (car.y - p.y) * Math.sin(p.h) }, toEntry = ahead(entry, at), toBox = ahead(box.s, at), top = 21.5;
    if (me.state === 'called') { if (car.pit && toBox < L / 2) me.state = 'in'; else if (toEntry < 60 + Math.max(0, car.v * car.v - top * top) / 24) me.state = 'in'; else { if (bay && toEntry < 340) car.bay = bay; return null; } }      // the crew comes out in good time, also where the box is right behind the entry
    const stall = q => { const d = ((q.s - box.s) % L + L * 1.5) % L - L / 2, w = !hold ? 0 : me.state === 'out' ? (d < -4 ? 0 : Math.max(0, 1 - Math.max(0, d - 4) / 11)) : Math.max(0, 1 - Math.max(0, Math.abs(d) - 5) / 16), thru = FAST * clamp(Math.min(q.pit.u - u0, u1 - q.pit.u) / 16, 0, 1); me.over = inner * (thru + (IN - thru) * w); return me.over; };
    me.aim ??= car.lat; const e5 = Math.min(p.e, P[(car.i + 5) % n].e), wide = e5 > 10, near = side * Math.max(Math.min(3.7, e5 - 1.6), e5 - 4.3); if (p.pit) me.aim = near; else { let bend = 0; for (let j = 0; j < 14; j++) { const k = P[(car.i + j) % n].k; if (Math.abs(k) > Math.abs(bend)) bend = k; } me.aim += clamp((Math.abs(bend) < 1 / 400 ? near : wide && bend * side < 0 ? near * .6 : clamp(P[(car.i + 5) % n].line, -2.5, 2.5)) - me.aim, wide ? -8 * dt : -4 * dt, wide ? 8 * dt : 4 * dt); }      // over to the pit side in good time, but not in the middle of a bend, unless a very wide road has room for it on the outside
    const I = autopilot(c, car, q => (q.pit ? q.pit.off + (q.pit.home ? stall(q) : 0) : me.aim));
    const hold2 = t => { if (car.v > t) { I.gas = 0; I.brake = Math.max(I.brake, Math.min(1, (car.v - t) / 3)); } else if (car.v > t - .6) I.gas = Math.min(I.gas, .25); };
    if (me.state !== 'called' && p.pit) hold2(slow(car));
    if (wide && me.state === 'in' && !p.pit) for (let j = 0; j < 40; j += 3) { const q = P[(car.i + j) % n], t = q.lv * (1 - Math.min(.24, Math.abs(car.lat - q.line) / 60)); if (Math.abs(q.k) > 1 / 900) hold2(Math.sqrt(t * t + 2 * 12 * j * 4)); }      // far from the racing line a bend does not allow the racing line's speed
    if (me.state === 'in') {
      hold2(toEntry < L / 2 && !p.pit ? Math.sqrt(top * top + 2 * 13 * Math.max(0, toEntry - 8)) : top);
      if (toBox < L / 2 && p.pit) { hold2(Math.sqrt(2 * 5 * Math.max(0, toBox - .2)) + .35); if (toBox < .9 && car.v < 3 || toBox < .3) { me.state = 'stop'; const more = hold && repair(car); me.wait = me.hold = hold + more; Object.assign(car, { parked: true, serve: hold ? car.owe || 0 : 0, extra: more / (me.hold || 1), nose: more > 0 && newNose(car) }); } }
      else if (toBox > L / 2 && car.pit) me.state = 'out';                                    // called too late for the box: drive through
    }
    if (me.state === 'stop') { if (car.v > .05) return { steer: 0, gas: 0, brake: .45 }; car.v = 0; me.stood += dt; if (bay && !car.work) Object.assign(bay, { x: car.x, y: car.y, h: car.h }); if (car.serve > 0) { car.serve = Math.max(0, car.serve - dt); return { steer: 0, gas: 0, brake: 0 }; } me.wait -= dt; car.work = me.hold ? Math.min(1, Math.max(.001, 1 - me.wait / me.hold)) : null; if (me.wait > 0 || me.busy?.()) return { steer: 0, gas: 0, brake: 0 }; me.state = 'out'; me.slow = true; Object.assign(car, fresh(), mended(), { dirt: 0, parked: false, work: null, nose: false }); }      // new tyres, new nose; me.busy may hold the car while another goes by
    if (bay) car.bay = me.state === 'out' ? null : bay;      // whoever only drives through leaves the crew of a real stop alone
    if (me.state === 'out') { if (!p.pit) { me.state = 'done'; return null; } if (me.slow && toBox < L - 6 && toBox > L / 2) me.slow = false; if (p.pit.home) hold2(me.slow ? 6 : 22); }      // out of the box at a walk, round whoever stands in the next one
    return I;
  };
  return me;
}
