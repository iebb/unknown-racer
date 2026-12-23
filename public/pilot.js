// A computer driver. It has the same car as the player and the same three controls. About fifteen times a second it looks at the
// cars around it and picks a lane: how far beside the racing line it wants to be. In between it steers to that lane and keeps to
// the speed the lane, its own pace and the car in front allow. No DOM.
import { rngFrom } from './generator.js';
import { pitCrew } from './drive.js';

const G = 9.81, LONG = 5.5, wrap = a => Math.atan2(Math.sin(a), Math.cos(a)), clamp = (a, lo, hi) => Math.max(lo, Math.min(hi, a));
/** pace: share of the racing line's speed; spread: between the best and the worst of a field; push: how much throttle on a straight; slips: mistakes per lap; nerve: how late and how close it dares to pass. */
export const LEVELS = {
  easy: { pace: .875, spread: .05, push: .84, slips: .55, nerve: .35 }, normal: { pace: .935, spread: .04, push: .92, slips: .35, nerve: .6 },
  hard: { pace: .98, spread: .03, push: .97, slips: .2, nerve: .8 }, legend: { pace: 1.012, spread: .018, push: 1, slips: .08, nerve: 1 } };

const roads = new WeakMap();
/** What every driver knows about the circuit: smoothed curvature, and for each sample the next real corner. */
function study(c) {
  if (roads.has(c)) return roads.get(c); const P = c.points, n = P.length, k = P.map((_, i) => { let a = 0; for (let j = -2; j <= 2; j++) a += P[(i + j + n) % n].k; return a / 5; }), next = new Array(n); let at = -1;
  for (let i = 2 * n - 1; i >= 0; i--) { const q = i % n, slow = P[q].v < 62 && Math.abs(k[q]) > 1 / 260; if (slow) at = i; next[q] = at < 0 ? { far: 1e9, side: 0 } : { far: (at - i) * 4, side: Math.sign(k[at % n]) }; }
  const r = { k, next }; roads.set(c, r); return r;
}

/** Which side the pits are on, 0 without any, and where the lane begins. */
const pitsOf = c => { const lane = c.points.filter(p => p.pit).sort((a, b) => a.pit.u - b.pit.u); return lane.length ? { side: Math.sign(lane[0].pit.off), entry: lane[0].s, home: lane.findLast(p => p.pit.home)?.pit.u ?? 1e9 } : { side: 0, entry: 0, home: 1e9 }; };

const apart = (a, b, L) => { let d = (a - b) % L; if (d > L / 2) d -= L; if (d < -L / 2) d += L; return d; };
/** In the pit lane: queue behind the car in front. Changes the controls in place. */
export function queue(c, car, I, cars) {
  for (const o of cars) { if (o === car || o.away || o.parked) continue; const g = apart(o.progress, car.progress, c.length); if (g > 1 && g < 60 && Math.abs(o.lat - car.lat) < 2.35 && Math.abs(o.z - car.z) < 4) { const room = g - LONG - 1.6, t = room > 0 ? Math.sqrt(o.v * o.v + 2 * 7 * room) : Math.max(0, o.v - 1); if (car.v > t) { I.gas = 0; I.brake = Math.max(I.brake, clamp((car.v - t) / 2, .1, 1)); } } } return I;
}
/** Is somebody driving past the box right now? */
export const passing = (c, car, cars) => cars.some(o => { if (o === car || o.away || o.parked || !o.pit) return false; const g = apart(o.progress, car.progress, c.length); return g > -26 && g < 5; });

export function createPilot(c, drive, { seed = '', pace = 1, push = 1, slips = .2, nerve = .7, box = .5, pitLaps = [], last = 1e9 } = {}) {
  const P = c.points, n = P.length, L = c.length, car = drive.car, road = study(c), pits = pitsOf(c), r = rngFrom('pilot' + seed + c.seed), me = { goal: 0, dev: 0, crew: null, merge: 0, stops: [...pitLaps], pace, stuck: 0, resets: 0, slip: null, calm: false, hold: 99 };      // hold: the speed race control allows
  let age = 0, blocked = 0, clock = r() * .06, cap = 99, aim = 99, piece = -1, mood = 1, lapNo = -1, guard = null;
  const edge = p => p.e - 1.25, lane = (i, dev) => { const p = P[(i % n + n) % n]; return clamp(p.line + dev, -edge(p), edge(p)); };      // the road is not equally wide everywhere
  /** Speed for sample i when `dev` metres off the line: the lane's own curve decides, not the line's. */
  const speed = (i, dev) => { const p = P[i], o = lane(i, dev), d = Math.abs(o - p.line); if (d < .5) return p.lv; const kk = Math.abs(road.k[i] / (1 - clamp(road.k[i] * o, -.6, .6))) - .00135, v = kk <= 0 ? 94 : Math.sqrt(1.7 * G * (1 + Math.min(.5, Math.abs(p.bank) * .9)) / kk), w = Math.min(1, (d - .5) / 1.8); return p.lv * (1 - w) + Math.min(p.lv * .995, v) * w; };
  /** Is a stop due on this lap? One that was missed is made on the next lap, as long as there is one. */
  const due = () => { while (me.stops.length && me.stops[0] < car.lap) { if (car.lap <= last && !(me.stops[1] <= car.lap)) me.stops[0] = car.lap; else me.stops.shift(); } return me.stops[0] === car.lap; };
  const toPits = () => (((pits.entry - car.progress) % L) + L) % L;
  /** Where another car will be across the road some samples on: out of the pits onto their side, into the pits, or along its own lane. */
  const across = (o, od, m) => { const p = P[(o.i + m) % n]; return o.pit ? (p.pit ? p.pit.off : pits.side * Math.min(3.6, edge(p))) : o.boxing ? o.boxing * Math.min(3.8, edge(p)) : o.v < 12 ? o.lat : lane(o.i + m, od); };
  const arc = (a, b) => apart(a, b, L);

  function plan(cars) {
    const v = Math.max(car.v, 4), i = car.i, far = 24 + v * 1.7, near = []; for (const o of cars) { if (o === car || o.away || o.parked) continue; const g = arc(o.progress, car.progress); if (g > -16 - Math.max(0, o.v - v) * 3 && g < far && Math.abs(o.z - car.z) < 5 && !(o.pit && P[o.i].pit?.u < pits.home)) near.push({ o, g, dev: o.lat - P[o.i].line }); }
    me.dev = clamp(me.dev, car.lat - P[i].line - 1.6, car.lat - P[i].line + 1.6);
    const quick = 1.3 + Math.min(2.6, v * .055), nx = road.next[i], brakeZone = nx.far < 30 + v * 2.6;
    // someone right behind before a corner: cover the inside, once per straight
    const chaser = near.find(q => q.g < -4 && q.g > -14 && q.o.v > car.v - 1); if (chaser && nerve > .5 && brakeZone && nx.far > 40 && !near.some(q => q.g > -4 && q.g < 40)) { if (guard?.side !== nx.side) guard = { side: nx.side, on: r() < nerve * .6 }; } else if (!brakeZone || !chaser) guard = null;
    const heading = due() && toPits() < 330; let best = Infinity, goal = me.goal; const base = P[(i + Math.round(v * .25)) % n].line;
    // every lane of the road is worth a look; on a straight none of them is longer than another, so with company around it costs less to leave the line
    const mid = (i + Math.round(v * 1.1 / 4)) % n, all = Math.ceil((edge(P[mid]) + Math.abs(P[mid].line)) / 1.3), free = !brakeZone && nx.far > 120 && near.some(q => q.g > -8 && q.g < 45) ? .05 : .13;
    for (let q = -all; q <= all; q++) {
      const dev = q * 1.3; if (q && Math.abs(P[mid].line + dev) > edge(P[mid]) + .7) continue;
      let cost = Math.abs(dev) * free + Math.abs(dev - me.goal) * .2 + (speed(mid, 0) - speed(mid, dev)) / Math.max(speed(mid, 0), 1) * 9;
      if (me.slip) cost += Math.abs(dev - me.slip.dev) * .5; if (me.hold < 99) cost += Math.abs(dev) * .35; if (guard?.on) cost += Math.abs(lane(mid, dev) - guard.side * (edge(P[mid]) - 1.6)) * .28; if (me.merge > 0 || heading) cost += Math.abs(lane(mid, dev) - pits.side * Math.min(4.3, edge(P[mid]))) * (heading ? 1.2 : .9); if (me.calm) cost += Math.abs(lane(mid, dev) - (P[mid].pit ? -Math.sign(P[mid].pit.off) : 1) * edge(P[mid])) * .3;
      for (const { o, g, dev: od } of near) {
        const slows = o.boxing && !o.pit ? 6 : 0; const rush = Math.max(v, Math.min(aim, v + 6)) - Math.max(Math.min(o.v, 21), o.v - slows), meet = Math.abs(rush) > 7 ? [(g - Math.sign(rush) * 6) / rush, g / rush, (g + Math.sign(rush) * 6) / rush].filter(t => t > .15 && t < 3.6) : [.3, .7, 1.2, 1.9, 2.8]; for (const t of meet) {
          const ov = Math.max(Math.min(o.v, 21), o.v - slows * t), gap = g + (ov - Math.max(v, Math.min(aim, v + 8 * t))) * t; if (Math.abs(gap) > LONG + 1.4) continue; const mine = lane(i + Math.round(v * t / 4), me.dev + clamp(dev - me.dev, -quick * t, quick * t)), his = across(o, od, Math.round(ov * t / 4)), room = Math.abs(mine - his);
          if (room < 3.1) { cost += (t < 1 ? 7 : 4) * (1.15 - room / 3.1) * (Math.abs(g) < LONG ? 1.5 : 1); if (g > LONG) break; }
        }
        // sitting behind a slower car costs time; so does diving into a gap that closes in the corner
        if (g > 3 && g < far) { const m = Math.round(Math.min(1.2, g / v) * o.v / 4), room = Math.abs(lane(o.i + m, dev) - across(o, od, m)), lost = Math.max(0, Math.min(aim, v + 14) - Math.max(Math.min(o.v, 21), o.v - slows * 2)); if (room < 2.3) cost += lost / 8 * (1 - g / far) * (.6 + nerve); }
      }
      if (cost < best) { best = cost; goal = dev; }
    }
    if (age < 2) goal = me.dev; me.goal = goal;      // off the line everybody goes straight first

    // speed: every sample ahead down to where braking would have to start now
    let top = 99; const skill = me.pace * mood * (me.slip ? me.slip.pace : 1) * Math.sqrt(clamp(car.grip, .7, 1.01)); aim = 99; for (let j = 1; j < 100; j += j < 12 ? 1 : 3) { const q = (i + j) % n, dist = Math.max(0, j * 4 - 3 - v * .03), t = speed(q, Math.abs(j * 4) < v * 1.2 ? me.dev : me.goal) * skill, u = Math.sqrt(t * t + 2 * 15 * dist); if (u < top) top = u; if (dist > v * 4) break; } aim = Math.min(top, me.hold);
    // the car in front in my lane
    cap = 99; for (const { o, g } of near) { if (g < 1.5) continue; const mine = Math.min(Math.abs(car.lat - o.lat), Math.abs(lane(o.i, me.dev) - o.lat)), heading = Math.abs(lane(o.i, me.goal) - o.lat); const width = g < LONG + 1 ? 1.95 : 2.2; if (mine > width && heading > width) continue; if (mine > width && g < LONG + 1) continue; const still = o.v < 3;
      const room = g - LONG - (still ? 7.5 : .9) - car.v * (.05 - .025 * nerve); if (heading > 2.4 && room > 2 && (width - mine) / quick < room / Math.max(1, v - o.v) * .85) continue;      // out of the lane before getting there
      let t = room > 0 ? Math.sqrt(o.v * o.v + 2 * (10 + clamp((v - o.v) * .2, 0, 7)) * room) : Math.max(0, o.v + room * 1.6); if (still && heading > 2.1 && g > LONG + .3) t = Math.max(t, 4.5); cap = Math.min(cap, t); }      // a stopped car is passed at a walk if need be
  }

  /** Small human errors: braking too late and running wide, missing an apex, a clumsy exit. */
  function err() {
    const p = P[(car.i + Math.round((30 + car.v * 2.2) / 4)) % n]; if (p.piece !== piece) { piece = p.piece; const q = c.pieces[piece]; if (q.type === 'bend' && !me.slip && r() < slips / Math.max(4, c.pieces.length * .5)) { const out = -Math.sign(q.ang || 1), kind = r(); me.slip = kind < .45 ? { pace: 1.05 + r() * .03, dev: out * 1.6, t: 4.5 } : kind < .8 ? { pace: .95, dev: out * 2.2, t: 3.5 } : { pace: .9, dev: 0, t: 3 }; me.slips = (me.slips || 0) + 1; } }
  }

  /** One physics step's worth of thinking. Returns the controls. */
  me.think = (cars, dt) => {
    const v = car.v, lying = P[car.i].pit; if (!me.crew && lying?.wall && Math.abs(car.lat) > lying.w && car.lat * lying.off > 0) { const now = me.stops.length > 0; me.crew = pitCrew(c, now ? 2.5 : 0, box); if (me.crew) { me.crew.state = now ? 'in' : 'out'; me.crew.busy = () => me.crew.wait > -6 && passing(c, car, cars); } }      // pushed into the pit lane: make the stop now if one is due, else drive through
    if (me.crew || due()) {
      if (!me.crew) { me.crew = pitCrew(c, 2.2 + r() * 1.1, box); if (me.crew) me.crew.busy = () => me.crew.wait > -6 && passing(c, car, cars); else me.stops.length = 0; }
      const I = me.crew?.step(car, dt); car.boxing = me.crew?.state === 'in' ? pits.side : 0; if (me.crew?.state === 'done') { if (me.crew.hold) me.stops.shift(); me.crew = null; me.merge = 7; me.dev = me.goal = car.lat - P[car.i].line; }
      if (I) { me.stuck = 0; return queue(c, car, I, cars); }
    }
    if (!car.boxing !== !(due() && toPits() < 250)) car.boxing = car.boxing ? 0 : pits.side;      // everybody can see who is about to stop
    me.merge = v > P[car.i].lv * .8 ? 0 : me.merge - dt; age += dt; clock -= dt; if (car.lap !== lapNo) { lapNo = car.lap; mood = 1 + (r() - .5) * .012; } if (me.slip && (me.slip.t -= dt) < 0) me.slip = null;
    if (me.hold < 99) { me.slip = null; guard = null; } if (clock <= 0) { clock += .066; err(); plan(cars); }
    const quick = 1.3 + Math.min(2.6, v * .055); me.dev += clamp(me.goal - me.dev, -quick * dt, quick * dt);
    // steer at a point on the lane ahead
    const reach = 5 + Math.abs(v) * .28, p = P[car.i], along = (car.x - p.x) * Math.cos(p.h) + (car.y - p.y) * Math.sin(p.h), f = (reach + along) / 4, a = Math.floor(f), w = f - a, A = P[(car.i + a) % n], B = P[(car.i + a + 1) % n], oa = lane(car.i + a, me.dev), ob = lane(car.i + a + 1, me.dev);
    const tx = (A.x - Math.sin(A.h) * oa) * (1 - w) + (B.x - Math.sin(B.h) * ob) * w, ty = (A.y + Math.cos(A.h) * oa) * (1 - w) + (B.y + Math.cos(B.h) * ob) * w, e = wrap(Math.atan2(ty - car.y, tx - car.x) - car.h), d = Math.hypot(tx - car.x, ty - car.y);
    const limit = Math.min(1 / 6.5, 1.75 * G / Math.max(v * v, 1) + .00135), steer = clamp(2 * Math.sin(e) / Math.max(d, 1) / limit, -1, 1), t = Math.min(aim, cap, me.hold);
    const I = { steer, gas: v < t ? Math.min(1, (t - v) * .8 + .25) * push : 0, brake: v > t + .4 ? clamp((v - t) / 3.2, 0, 1) : 0 };
    if (Math.abs(wrap(car.h - p.h)) > .9) { I.gas = v < 6 ? .6 : 0; I.brake = v > 8 ? 1 : 0; }      // pointing the wrong way: turn round gently
    if (car.off && !car.hard) I.gas = Math.min(I.gas, .7);
    // no progress for a while: back to the middle of the road, where there is room
    me.stuck = Math.abs(v) < 1.2 && cap > 3 ? me.stuck + dt : Math.max(0, me.stuck - dt * 2); blocked = Math.abs(v) < 1.2 ? blocked + dt : 0; if (blocked > 8) me.stuck = 9; if (me.stuck > 3.5) { blocked = 0; for (const k of [0, 1, 2, 3, 4, 5, 6, 7, 8]) { const at = (car.i + Math.floor(k / 3) * 3) % n, q = P[at], lat = [0, 1, -1][k % 3] * Math.min(3.5, edge(q)), x = q.x - Math.sin(q.h) * lat, y = q.y + Math.cos(q.h) * lat; if (cars.some(o => o !== car && !o.away && Math.hypot(o.x - x, o.y - y) < 7)) continue; drive.recover(at, lat); me.dev = me.goal = lat - q.line; me.stuck = 0; me.resets++; break; } }
    return I;
  };
  me.dev = me.goal = car.lat - P[car.i].line; return me;
}
