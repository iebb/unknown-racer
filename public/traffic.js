// Cars among cars: slipstream, contact, who is ahead of whom. No DOM, and it does not care who drives.
//
// THE CAR STATE. Everything that deals with several cars (this file, race.js, rivals.js, the map and the order on the display)
// works on one plain array of car states. A car from createDrive() already is one; a car that arrives over a network is a plain
// object with the same names:
//   needed      id (any unique value), x, y (map metres), h (direction of travel), v (m/s)
//   welcome     name, num, look { a, b, c } (hex colours: body, trim, helmet), yaw (slip angle; the body points along h + yaw),
//               steer -1..1 (left positive), brake 0..1, pit (in the pit lane), boxing (-1 or 1: about to turn into the pits on that side)
//   worked out  i (nearest road sample), lat (metres left of the centre line), z, progress (metres since the first start line,
//               negative on the grid), lap: follow(c, car) fills these in for a car that did not come from createDrive()
//   flags       self: the player's own car, drawn by main.js. remote: placed by somebody else, so contact never moves it and the
//               other car takes the whole push. away: not on the road (left, or not joined yet), ignored by all.
// Online race in short, once per message or frame:  for (const q of remote) follow(c, q);  rivals.set([me, ...remote]);
// main.js then runs wake() and jostle() over rivals.list on every physics step, and draws, maps and ranks the same list.
import { dent } from './wear.js';

const HL = 2.72, HW = .98, MID = .14, clamp = (a, lo, hi) => Math.max(lo, Math.min(hi, a));      // half a car's length and width; its middle lies a little ahead of the origin

/** Place a car that did not come from createDrive() on the circuit. The first call searches the whole lap, later ones only nearby. */
export function follow(c, car) {
  const P = c.points, n = P.length, L = c.length, near = Number.isInteger(car.i) && car.i < n; let bi = near ? car.i : 0, bd = Infinity;
  const at = (a, b) => { for (let j = a; j <= b; j++) { const i = ((bi0 + j) % n + n) % n, d = (P[i].x - car.x) ** 2 + (P[i].y - car.y) ** 2; if (d < bd) { bd = d; bi = i; } } }, bi0 = bi;
  if (near) at(-12, 30); if (!near || bd > 1600) { bd = Infinity; at(0, n - 1); }
  const p = P[bi], dx = car.x - p.x, dy = car.y - p.y, s = p.s + dx * Math.cos(p.h) + dy * Math.sin(p.h); car.i = bi; car.lat = -dx * Math.sin(p.h) + dy * Math.cos(p.h); car.z = p.z;
  if (!Number.isFinite(car.progress)) car.progress = s > L * .6 ? s - L : s; else { let ds = s - ((car.progress % L) + L) % L; if (ds > L / 2) ds -= L; if (ds < -L / 2) ds += L; car.progress += ds; }
  car.lap = Math.max(0, Math.floor(car.progress / L) + 1); car.yaw ??= 0; car.steer ??= 0; car.brake ??= 0; return car;
}

/** Air: tow on a straight, less downforce in a corner, for every car close behind another. */
export function wake(cars, dt) {
  for (const a of cars) {
    if (a.remote || a.away) continue; let tow = 0, dirty = 0; const co = Math.cos(a.h), si = Math.sin(a.h);
    if (a.v > 12) for (const b of cars) { if (b === a || b.away || b.v < 10) continue; const dx = b.x - a.x, dy = b.y - a.y, u = dx * co + dy * si; if (u < 3 || u > 60 || Math.abs(b.z - a.z) > 5) continue; const w = Math.abs(dy * co - dx * si), wide = 1.7 + u * .03; if (w > wide) continue;
      const f = Math.min(1, (wide - w) / 1.1) * Math.min(1, b.v / 45); tow = Math.max(tow, f * (1 - u / 60)); dirty = Math.max(dirty, f * Math.max(0, 1 - u / 34)); }
    const k = Math.min(1, dt * 5); a.tow += (tow - a.tow) * k; a.dirty += (dirty - a.dirty) * k;
  }
}

/** Depth of overlap of two cars seen from above and the direction from a to b, or null. */
export function overlap(a, b, slack = 0) {
  const ax = Math.cos(a.h + a.yaw), ay = Math.sin(a.h + a.yaw), bx = Math.cos(b.h + b.yaw), by = Math.sin(b.h + b.yaw), dx = b.x + bx * MID - a.x - ax * MID, dy = b.y + by * MID - a.y - ay * MID; if (dx * dx + dy * dy > 34 || Math.abs(a.z - b.z) > 3) return null;
  const co = Math.abs(ax * bx + ay * by), si = Math.abs(ax * by - ay * bx), l = HL + slack, w = HW + slack; let best = Infinity, nx = 0, ny = 0;
  for (const [x, y, r] of [[ax, ay, l + l * co + w * si], [-ay, ax, w + l * si + w * co], [bx, by, l + l * co + w * si], [-by, bx, w + l * si + w * co]]) { const d = dx * x + dy * y, o = r - Math.abs(d); if (o <= 0) return null; if (o < best) { best = o; nx = d < 0 ? -x : x; ny = d < 0 ? -y : y; } }
  return { depth: best, nx, ny };
}

function shove(car, dx, dy, bump) {
  const co = Math.cos(car.h), si = Math.sin(car.h), along = dx * co + dy * si, side = dy * co - dx * si, v = car.v; car.v = v >= 0 ? Math.max(0, v + along) : v + along;
  if (Math.abs(v) > 3) car.h += clamp(side / Math.max(Math.abs(v), 12), -.04, .04); car.swing = clamp((car.swing || 0) + clamp(side * .16, -.9, .9), -3, 3);
  car.hit = Math.max(car.hit || 0, Math.min(1, bump / 13)); if (bump > 7) dent(car, Math.min(.3, (bump - 7) * .025), -along, -side);
}
/** Cars push each other apart and lose pace doing it. Nothing is ever thrown: the push is a shift on the ground plus a small change of speed. */
export function jostle(cars, dt) {
  let touches = 0; for (let i = 0; i < cars.length; i++) for (let j = i + 1; j < cars.length; j++) {
    const a = cars[i], b = cars[j]; if (a.away || b.away || a.remote && b.remote) continue; const dx = b.x - a.x, dy = b.y - a.y; if (dx * dx + dy * dy > 40) continue; const o = overlap(a, b); if (!o) continue; touches++;
    const firm = q => q.remote || q.parked, fa = firm(a) ? 0 : firm(b) ? 1 : .5, fb = firm(b) ? 0 : firm(a) ? 1 : .5, m = Math.min(o.depth, .25) * 1.01; if (!fa && !fb) continue; a.x -= o.nx * m * fa; a.y -= o.ny * m * fa; b.x += o.nx * m * fb; b.y += o.ny * m * fb;
    const rush = (Math.cos(a.h) * a.v - Math.cos(b.h) * b.v) * o.nx + (Math.sin(a.h) * a.v - Math.sin(b.h) * b.v) * o.ny;
    // the one who runs into the other pays most of it; the other gets a nudge, never a launch
    if (rush > .05) { const k = rush * 1.05, first = (Math.cos(a.h) * a.v) * o.nx + (Math.sin(a.h) * a.v) * o.ny > -((Math.cos(b.h) * b.v) * o.nx + (Math.sin(b.h) * b.v) * o.ny), nudge = Math.min(k * .4, 3.5), ka = !fa ? 0 : !fb ? k : first ? k - nudge : nudge, kb = !fb ? 0 : !fa ? k : k - ka; if (ka) shove(a, -o.nx * ka, -o.ny * ka, rush); if (kb) shove(b, o.nx * kb, o.ny * kb, rush); }
    const rub = 1 - Math.min(.05, dt * .12); if (fa) a.v *= rub; if (fb) b.v *= rub;
  } return touches;
}
