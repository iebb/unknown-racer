// A robot drives two laps of many circuits: every one must be completable, on the road, with a counted lap.
// node test/drive.mjs [circuits] [shard] [shards]; test/run.mjs runs all shards at once.
import { PLACES } from '../public/settings.js';
import { readFileSync } from 'node:fs';
import { prepare, generate } from '../public/generator.js';
import { circuit } from './detour.mjs';
import { buildWorld, PIT } from '../public/world.js';
import { createDrive, robot, autopilot, pitCrew } from '../public/drive.js';
import { brakeAssist } from '../public/line.js';
import { placeStands, clearance } from '../public/stands.js';
const SPOTS = Object.keys(PLACES);   // every fourth circuit is one of the places modelled on a real one
const db = prepare(JSON.parse(readFileSync(new URL('../public/corners.json', import.meta.url))));
const [N, shard, shards] = [+process.argv[2] || 40, +process.argv[3] || 0, +process.argv[4] || 1]; let bad = 0; const styles = {}; const auto = [], aid = [], ratio = [], ms = [], seen = { rivers: 0, bridges: 0, tunnels: 0, cities: 0, houses: 0, streets: 0, junctions: 0, highways: 0, banked: 0, pits: 0, coast: 0, alpine: 0, galleries: 0 };
function tally(c, w, i) {
  const P = c.points; if (w.river) seen.rivers++; if (w.form in seen) seen[w.form]++; if (P.some(p => p.tunnel && p.open)) seen.galleries++; if (P.some(p => p.bridge)) seen.bridges++; if (P.some(p => p.tunnel)) seen.tunnels++; if (w.lots.length > 20) seen.cities++; seen.houses += w.lots.length; seen.streets += w.streets.length; seen.junctions += w.junctions.length; if (P.some(p => p.place === 'highway')) seen.highways++; if (c.pieces.some(p => p.src?.bank >= 8)) seen.banked++; if (P.filter(p => p.pit?.full).length > 40) seen.pits++;
  for (const s of placeStands(c, w)) for (const p of P) if (!(p.sub && p.bury) && clearance(s, p) < 1) { bad++; console.log('FAIL grandstand on road', i, p.i); return; }
  // ground must stay below the road, buildings must stay off it, and water must stay under every bridge
  for (const p of P) { if (p.bury || (p.sub && p.tunnel)) continue; for (const o of [.5 - p.e, 0, p.e - .5]) { const g = w.height(p.x - Math.sin(p.h) * o, p.y + Math.cos(p.h) * o); if (g.z > p.z - (w.airfield ? .05 : .5)) { bad++; console.log('FAIL ground over road', i, p.i, g.z - p.z); return; } if (g.water < (p.sub ? 3 : 8) && !p.bridge) { bad++; console.log('FAIL water without bridge', i, p.i); return; } } }
  if (w.river) for (const p of P) { if (p.sub) continue; for (const a of w.river.arms) for (const q of a) if (Math.hypot(q.x - p.x, q.y - p.y) < q.w + 4 && q.z > p.z - 3) { bad++; console.log('FAIL river too close under road', i, p.i, p.z - q.z); return; } }
  for (const b of w.marks) for (const p of P) { if (p.sub && p.bury) continue; const dx = p.x - b.x, dy = p.y - b.y; if (Math.abs(dx * Math.cos(b.rot) + dy * Math.sin(b.rot)) < b.w / 2 + 12 && Math.abs(-dx * Math.sin(b.rot) + dy * Math.cos(b.rot)) < b.d / 2 + 12) { bad++; console.log('FAIL landmark on road', i, b.kind); break; } }
  for (const b of w.marks) for (const st of w.streets) if (st.pts.some(q => { const dx = q[0] - b.x, dy = q[1] - b.y; return Math.abs(dx * Math.cos(b.rot) + dy * Math.sin(b.rot)) < b.w / 2 && Math.abs(-dx * Math.sin(b.rot) + dy * Math.cos(b.rot)) < b.d / 2; })) { bad++; console.log('FAIL landmark on street', i, b.kind); break; }
  for (const q of (w.cable ? [w.cable.a, w.cable.b, ...w.cable.masts] : [])) if (P.some(p => !(p.sub && p.tunnel) && Math.hypot(p.x - q.x, p.y - q.y) < 13)) { bad++; console.log('FAIL cable car on road', i); break; }
  for (const b of w.lots) for (const p of P) { if (p.bury) continue; const dx = p.x - b.x, dy = p.y - b.y, u = Math.max(0, Math.abs(dx * Math.cos(b.rot) + dy * Math.sin(b.rot)) - b.w / 2), v = Math.max(0, Math.abs(-dx * Math.sin(b.rot) + dy * Math.cos(b.rot)) - b.d / 2); if (Math.hypot(u, v) < 12) { bad++; console.log('FAIL building on road', i); return; } }
}
for (let i = shard; i < N; i += shards) {
  const c = circuit(db, { seed: `d${i}`, corners: i % 6 === 5 ? [2, 3, 4, 5, 6, 30, 40, 50][Math.floor(i / 6) % 8] : 8 + i % 17, world: ['mixed', 'street', 'semi', 'country', 'airport'][i % 5], land: i % 4 === 3 ? SPOTS[(i >> 2) % SPOTS.length] : ['any', 'bay', 'islands'][Math.floor(i / 5) % 3], layout: ['any', 'tilke', 'classic'][i % 3] }), t0 = performance.now(), w = buildWorld(c), d = createDrive(c), dt = 1 / 120; styles[w.pitStyle] = (styles[w.pitStyle] || 0) + 1; ms.push(performance.now() - t0); tally(c, w, i); let t = 0, off = 0, resets = 0;
  while (d.car.lap < 3 && t < c.lap * 5) { d.step(robot(c, d.car), dt); t += dt; if (d.car.off) off++; if (d.car.event === 'reset') resets++; }
  const ok = d.car.lap === 3 && d.car.best > 0 && resets === 0 && off * dt < 2 && d.car.best > c.lap * .95; if (!ok) { bad++; console.log('FAIL', `d${i}`, { lap: d.car.lap, best: d.car.best, target: c.lap, off: off * dt, resets }); }
  ratio.push(d.car.best / c.lap);
  { // foot flat to the floor on the racing line: the braking assist alone must keep the car out of the walls
    const a = createDrive(c); let t = 0, wide = 0, hit = 0; while (a.car.lap < 2 && t < c.lap * 3) { const q = robot(c, a.car, .93, true); q.brake = brakeAssist(c, a.car); q.gas = q.brake ? 0 : 1; a.step(q, dt); t += dt; wide += a.car.off * dt; hit = Math.max(hit, a.car.hit); } aid.push([a.car.best / c.lap, wide, hit, i]);
    if (a.car.lap < 2 || wide > 3 || hit > .8) { bad++; console.log('FAIL assist', `d${i}`, { lap: a.car.lap, off: wide.toFixed(1), hit: hit.toFixed(2) }); } }
  { // auto-drive: two clean laps
    const a = createDrive(c); let t = 0, wide = 0, hit = 0; while (a.car.lap < 3 && t < c.lap * 4) { a.step(autopilot(c, a.car), dt); t += dt; wide += a.car.off * dt; hit = Math.max(hit, a.car.hit); } auto.push(a.car.best / c.lap);
    if (a.car.lap < 3 || !a.car.best || wide > .5 || hit > .1) { bad++; console.log('FAIL auto', `d${i}`, { lap: a.car.lap, off: wide.toFixed(1), hit: hit.toFixed(2) }); } }
  { // two keys and no feeling for the car, so not over the kerbs: the stability help must keep it from spinning and off the grass
      const a = createDrive(c); let t = 0, next = 0, key = 0, q, wide = 0, turned = 0; while (a.car.lap < 2 && t < c.lap * 3) { if (t >= next) { next = t + .06; q = robot(c, a.car, .96, p => Math.max(-4.5, Math.min(4.5, p.line))); key = Math.abs(q.steer) > .42 ? Math.sign(q.steer) : 0; } a.step({ steer: key, gas: q.gas, brake: q.brake > .5 ? 1 : 0 }, dt); t += dt; wide += a.car.off * dt; turned = Math.max(turned, Math.abs(a.car.yaw)); }
      if (a.car.lap < 2 || wide > 2 || turned > .35) { bad++; console.log('FAIL keys', `d${i}`, { lap: a.car.lap, off: wide.toFixed(1), yaw: turned.toFixed(2) }); } }
  { const a = ratio.at(-1) * (c.quicker || 1), b = auto.at(-1); if (a < 1.02 || a > 1.1 || b < 1 || b > 1.08) { bad++; console.log('FAIL pace', `d${i}`, a.toFixed(3), b.toFixed(3)); } }      // the lap simulation stays the reference; the robot does not know what a wide airfield is good for
  { // automatic pit stop on the second lap: stops in the box, touches nothing, comes back out
    const a = createDrive(c), crew = pitCrew(c); let t = 0, hit = 0, still = 0, where = 99; while (crew && crew.state !== 'done' && t < c.lap * 3) { const u = autopilot(c, a.car), q = a.car.lap && crew.step(a.car, dt); a.step(q || u, dt); t += dt; hit = Math.max(hit, a.car.hit); if (crew.state === 'stop' && a.car.v < .05) { still += dt; where = Math.hypot(a.car.x - crew.box.x, a.car.y - crew.box.y); } }
    if (crew && (a.car.wear > .05 || a.car.parked)) { bad++; console.log('FAIL old tyres after the stop', `d${i}`); }
      if (!crew || crew.state !== 'done' || still < 2 || hit > .15 || Math.abs(where - Math.abs(crew.box.pit.off)) > 3.2) { bad++; console.log('FAIL pit stop', `d${i}`, w.pitStyle, crew?.state, { still: still.toFixed(1), hit: hit.toFixed(2), where: where.toFixed(1), t: t.toFixed(0) }); } }
}
if (shard === 0) {
// Sitting still, reversing over the line, or holding full throttle must never score a lap.
// Through the pits: hold the pit side, obey the wall, and still get a counted lap.
{ const c = generate(db, { seed: 'pits' }); buildWorld(c); const d = createDrive(c); let t = 0, saw = 0, top = 0;
  while (d.car.lap < 2 && t < c.lap * 5) { const i = robot(c, d.car), q = c.points[(d.car.i + 5) % c.points.length], p = c.points[d.car.i];
    if (q.pit && d.car.lap === 1 && t > 30) { const e = Math.atan2(q.y + Math.cos(q.h) * q.pit.off - d.car.y, q.x - Math.sin(q.h) * q.pit.off - d.car.x) - d.car.h, a = Math.atan2(Math.sin(e), Math.cos(e)); i.steer = Math.max(-1, Math.min(1, a * 6)); if (d.car.v > 21) { i.gas = 0; i.brake = .5; } else { i.gas = .5; i.brake = 0; } }
    d.step(i, 1 / 120); t += 1 / 120; if (d.car.pit && p.pit?.home) { saw++; top = Math.max(top, d.car.v * 3.6); } }
  if (!saw || !d.car.last) { bad++; console.log('FAIL pits', saw, d.car); } else console.log(`pit lane driven for ${(saw / 120).toFixed(0)} s, top speed ${top.toFixed(0)} km/h`); }
const c = generate(db, { seed: 'cheat' }); buildWorld(c);
for (const [name, input] of [['parked', { steer: 0, gas: 0, brake: 0 }], ['reverse', { steer: 0, gas: 0, brake: 1 }], ['flat out', { steer: 0, gas: 1, brake: 0 }], ['circles', { steer: 1, gas: 1, brake: 0 }]]) {
  const d = createDrive(c); for (let t = 0; t < 120; t += 1 / 120) d.step(input, 1 / 120); if (d.car.best || !Number.isFinite(d.car.x + d.car.v)) { bad++; console.log('FAIL', name, d.car); }
}
}
if (!ratio.length) process.exit(0);
ratio.sort((a, b) => a - b); console.log(`${ratio.length} circuits driven, ${bad} failures, robot lap / simulated lap: ${ratio[0].toFixed(2)} to ${ratio.at(-1).toFixed(2)}`); auto.sort((a, b) => a - b); console.log(`auto-drive lap / simulated lap: ${auto[0].toFixed(2)} to ${auto.at(-1).toFixed(2)}`); console.log('world built in', ms.sort((a, b) => a - b)[ms.length >> 1].toFixed(0), 'ms median,', ms.at(-1).toFixed(0), 'max', JSON.stringify(styles), JSON.stringify(seen)); process.exit(bad ? 1 : 0);
