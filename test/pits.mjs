// The pit crew at work, without a picture: feet on the ground, hands where the wheels are, nobody inside the car, the garage wall or somebody else,
// nobody near the car while a penalty is served, everything still while the game is paused, and a pit camera that keeps clear of people, cars and walls.
// node test/pits.mjs [circuits] [shard] [shards] [verbose]
import { readFileSync } from 'node:fs';
import { prepare, generate } from '../public/generator.js';
import { buildWorld } from '../public/world.js';
import { createDrive, autopilot, pitCrew } from '../public/drive.js';
import { createCrew, pose, J, BODY, WHEEL, RIM } from '../public/pitcrew.js';
import { createPitcam } from '../public/pitcam.js';
const db = prepare(JSON.parse(readFileSync(new URL('../public/corners.json', import.meta.url)))), dt = 1 / 120, [N, shard, shards, loud] = [+process.argv[2] || 4, +process.argv[3] || 0, +process.argv[4] || 1, process.argv[5]]; let bad = 0, stops = 0;
const fail = (...a) => { bad++; if (bad < 25) console.log('FAIL', ...a); }, worst = {}, note = (k, v, who) => { if (!(k in worst) || v > worst[k][0]) worst[k] = [+v.toFixed(3), who]; };

/** How far each of these may go wrong, in metres. On the way in and out people may brush past each other. */
const LIMIT = { 'foot off its place': .001, 'sole under the ground': .001, 'knee under the ground': .05, 'both feet up at a walk': .12, 'inside the car': .1, 'in the garage wall': .45, 'close together at work': .25, 'hand off its hold': .06 };
/** The solid parts of a car: how deep a point is inside one of them, in metres. */
function inside(u, l, z, q, stand) {
  const up = q.lift, a = Math.abs(l), box = (u0, u1, w0, w1, z0, z1) => Math.min(u - u0, u1 - u, a - w0, w1 - a, z - z0 - up, z1 + up - z); let d = Math.max(box(-1.1, .66, -1, .74, .1, .52), box(-2, 1.2, -1, .3, .1, .72), box(1.2, 2.2, -1, .2, .2, .5), box(-2.64, -2.16, -1, .48, .42, .96)); if (stand?.nose !== 1) d = Math.max(d, box(2.4, 2.96, -1, .95, .07, .3));
  for (let i = 0; i < 4; i++) { const [wu, s, wl] = WHEEL[i]; if (stand?.off[i]) continue; d = Math.max(d, Math.min(RIM - Math.hypot(u - wu, z - RIM - up), (i < 2 ? .16 : .21) - Math.abs(l - s * wl))); } return d;
}
const bones = [[J.hip, J.chest, .15], [J.shoulder, J.elbow, .05], [J.shoulder + 3, J.elbow + 3, .05], [J.elbow, J.hand, .04], [J.elbow + 3, J.hand + 3, .04], [J.leg, J.knee, .07], [J.leg + 3, J.knee + 3, .07], [J.knee, J.ankle, .05], [J.knee + 3, J.ankle + 3, .05]];

function stop(c, name, { where = .3, damage = null, owe = 0, hold = 2.5 } = {}) {
  const a = createDrive(c), P = c.points, n = P.length, lane = P.filter(p => p.pit).sort((x, y) => x.pit.u - y.pit.u); a.recover((P.indexOf(lane[0]) - 40 + n) % n); Object.assign(a.car, { v: 40, owe }); if (damage) Object.assign(a.car, damage); const crew = pitCrew(c, hold, where), cam = createPitcam(), seen = new Set(); let q = null, t = 0, ready = false, frame = 0, held = 0; stops++;
  while (t < 120 && !q?.away) {
    const I = crew.step(a.car, dt); a.step(crew.state === 'done' ? { steer: 0, gas: 0, brake: 1 } : I || autopilot(c, a.car), dt); t += dt; if (a.car.bay && !q) q = createCrew(a.car.bay, a.car); if (!q || ++frame % 2) continue; q.step(dt * 2); if (frame % 60 === 0) { const all = () => JSON.stringify([q.team.map(p => [...p.J, p.u, p.l, p.c]), q.guns, q.old, q.fresh, q.jacks, q.noses, q.light, q.left]), was = all(); q.step(0); if (all() !== was) fail(name, 'moves while the game is paused'); } const stand = pose(a.car), g = q.g, wall = q.bay.door, by = `${name} ${q.w.toFixed(3)}`;
    if (!ready && Math.abs(q.cu) < 14 && Math.abs(q.cl) < 6 && !q.done) { ready = true; for (const p of q.team) if (Math.hypot(p.u - p.tu, p.l - p.tl) > .25) fail(by, 'not in place when the car arrives', p.role, p.k, Math.hypot(p.u - p.tu, p.l - p.tl).toFixed(2)); }
    q.team.forEach((p, m) => {
      const A = p.J, who = `${by} ${p.role}${p.k} ${p.s > 0 ? 'left' : 'right'}`; for (const v of A) if (!Number.isFinite(v)) { fail(who, 'not a number'); return; } if (p.l * g > wall + .5) return;
      for (let k = 0; k < 2; k++) { const i = k * 3; note('foot off its place', Math.hypot(A[J.ankle + i] - p.at[i], A[J.ankle + i + 1] - p.at[i + 1], A[J.ankle + i + 2] - p.at[i + 2]), who); note('sole under the ground', BODY.ankle * Math.cos(p.feet[k * 2 + 1]) - p.at[i + 2], who); if (p.grip[k] >= 1 && p.mode[k] > 2) note('hand off its hold ' + p.role, Math.hypot(A[J.hand + i] - p.want[i], A[J.hand + i + 1] - p.want[i + 1], A[J.hand + i + 2] - p.want[i + 2]), who); note('knee under the ground', .03 - A[J.knee + i + 2], who); }
      note('both feet up at a walk', p.v < 1.4 ? Math.min(p.at[2] - BODY.ankle, p.at[5] - BODY.ankle) : 0, who);
      const cu = q.cu, cl = q.cl, moving = q.w < 0 || q.done; for (const [x, y, r] of bones) for (const f of [0, .33, .66, 1]) { const u = A[x] + (A[y] - A[x]) * f, l = A[x + 1] + (A[y + 1] - A[x + 1]) * f, z = A[x + 2] + (A[y + 2] - A[x + 2]) * f, dh = a.car.h - q.h, dx = u - cu, dy = l - cl, U = moving ? dx * Math.cos(dh) + dy * Math.sin(dh) : u, L = moving ? -dx * Math.sin(dh) + dy * Math.cos(dh) : l; if (q.serve > 0 && Math.abs(U) < 2.9 && Math.abs(L) < 1.1) fail(who, 'at the car during a penalty', U.toFixed(2), L.toFixed(2)); if (Math.abs(U) < 3.2 && Math.abs(L) < 1.3) { const deep = inside(U, L, z, q, stand); note('inside the car', deep, `${who} bone ${x}-${y} at ${U.toFixed(2)} ${L.toFixed(2)} ${z.toFixed(2)}`); }
        if (l * g > wall + .1 && !(q.bay.doors.some(d => Math.abs(u - d) < 2.55))) note('in the garage wall', l * g - wall, who); }
      for (let o = m + 1; o < q.team.length; o++) { const B = q.team[o].J; if (q.team[o].l * g > wall + .2) continue; note(moving ? 'close together on the way' : 'close together at work', .6 - Math.min(Math.hypot(A[0] - B[0], A[1] - B[1]), Math.hypot(A[3] - B[3], A[4] - B[4])), `${who} and ${q.team[o].role}${q.team[o].k} ${q.team[o].s > 0 ? 'left' : 'right'}`); }
    });
    if (q.serve > 0 && (pose(a.car) || q.old.some(o => o.on) || q.guns.some(o => o.hot))) fail(by, 'work during a penalty');
    // the pit camera: far enough from everybody it does not look over the shoulder of, outside every wall
    if (cam.update(dt * 2, null, q, [a.car], true)) { held += dt * 2; seen.add(cam.shot); const l = cam.l * g, co = Math.cos(q.h), si = Math.sin(q.h), x = q.x + co * cam.u - si * l, y = q.y + si * cam.u + co * l; let k = 0, best = 1e9; P.forEach((p, i) => { const d = (p.x - x) ** 2 + (p.y - y) ** 2; if (p.pit && d < best) { best = d; k = i; } }); const p = P[k], off = Math.abs(-(x - p.x) * Math.sin(p.h) + (y - p.y) * Math.cos(p.h));
      for (const m of q.team) for (const j of [J.hip, J.chest, J.hand, J.hand + 3, J.knee, J.knee + 3]) if (Math.hypot(m.J[j] - cam.u, m.J[j + 1] - l, m.J[j + 2] - cam.z) < .6) fail(by, 'the camera touches', m.role, m.k, cam.shot, Math.hypot(m.J[j] - cam.u, m.J[j + 1] - l, m.J[j + 2] - cam.z).toFixed(2));
      if (cam.l > wall - .4 || (p.pit.island ? off > p.pit.b - .35 : p.pit.wall && off < p.pit.w + (cam.shot === 'side' ? 2.05 : .35))) fail(by, 'the camera is in a wall', cam.shot, off.toFixed(2), p.pit.w, p.pit.b); if (Math.hypot(cam.u - q.cu, cam.l * g - q.cl) < 2.3 && cam.z < 1.4) fail(by, 'the camera is in the car', cam.shot); if (cam.shot === 'side') note('camera to the pit wall', 10 - (p.pit.island ? p.pit.b - off : off - p.pit.w), by); }
  }
  if (held < 3 || !seen.has('rear') || seen.size < (damage ? 2 : 3)) fail(name, 'the pit camera shows too little', held.toFixed(1), [...seen].join(' ')); if (!q || !q.away) fail(name, 'the crew never went home', t.toFixed(0)); return q;
}
for (let i = shard; i < N; i += shards) { const c = generate(db, { seed: `r${i}`, corners: 8 + i % 17, world: ['mixed', 'street', 'semi', 'country', 'airport'][i % 5], land: 'any' }); c.scenery = buildWorld(c);
  stop(c, `r${i} plain`, {}); stop(c, `r${i} slow`, { where: .05, hold: 3 }); stop(c, `r${i} penalty`, { owe: 5, where: .75 }); stop(c, `r${i} nose`, { damage: { damage: .3, bent: [.5, .3, 0, 0, 0], harm: 1 } }); stop(c, `r${i} wingless`, { damage: { damage: 1, bent: [1, .8, 0, 0, 0], harm: 2 }, owe: 5 }); }
for (const [k, [v, who]] of Object.entries(worst)) { const at = Object.entries(LIMIT).find(([n]) => k.startsWith(n)); if (at && v > at[1]) fail(k, v, who); }
if (loud) for (const [k, [v, who]] of Object.entries(worst)) console.log(k.padEnd(34), String(v).padStart(7), ' ', who);
console.log(`${N > shard ? Math.ceil((N - shard) / shards) : 0} circuits, ${stops} stops watched, ${bad} failures`); process.exit(bad ? 1 : 0);
