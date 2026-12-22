// Whole races between computer drivers, and the ghost lap.
// node test/race.mjs [races] [shard] [shards]; test/run.mjs runs all shards at once.
import { readFileSync } from 'node:fs';
import { prepare, generate } from '../public/generator.js';
import { buildWorld } from '../public/world.js';
import { createDrive, autopilot, gridSlot } from '../public/drive.js';
import { createRace, stopDue, LEVELS, NOSTOP } from '../public/race.js';
import { wake, jostle, overlap, follow } from '../public/traffic.js';
import { createRecorder, createGhost, ghostShelf, pack, unpack } from '../public/ghost.js';
const db = prepare(JSON.parse(readFileSync(new URL('../public/corners.json', import.meta.url)))), dt = 1 / 120, KEYS = Object.keys(LEVELS);
const [N, shard, shards] = [+process.argv[2] || 25, +process.argv[3] || 0, +process.argv[4] || 1]; let bad = 0, done = 0, passes = 0, stops = 0, worst = 0, hard = 0; const pace = {};
const fail = (...a) => { bad++; console.log('FAIL', ...a); };
const circuit = i => { const c = generate(db, { seed: `r${i}`, corners: i % 6 === 3 ? [2, 50, 3, 30, 4, 40, 5, 6][Math.floor(i / 6) % 8] : 8 + i % 17, world: ['mixed', 'street', 'semi', 'country', 'airport'][i % 5], land: ['any', 'bay', 'islands'][Math.floor(i / 5) % 3] }); c.scenery = buildWorld(c); return c; };

function run(c, name, o) {
  const race = createRace(c, o), P = c.points, wall = new Map(), touch = new Map(); let t = 0, last = null, swaps = 0, k = 0; const limit = c.lap * (o.laps + 1) * 1.6 + 60;
  while (race.state !== 'over' && t < limit) {
    race.step(dt); wake(race.cars, dt); jostle(race.cars, dt); t += dt; if (++k % 6) continue;
    for (const q of race.cars) { const p = P[q.i], deep = p.pit ? 0 : Math.max(p.wl ? q.lat - p.wl + .8 : 0, p.wr ? -q.lat - p.wr + .8 : 0); if (deep > .15) wall.set(q.id, (wall.get(q.id) || 0) + 6 * dt); if (!Number.isFinite(q.x + q.y + q.v + q.h + q.yaw)) { fail(name, 'not a number', q.id); return race; } if (q.v > 105) fail(name, 'launched', q.id, q.v); }
    for (let a = 0; a < race.cars.length; a++) for (let b = a + 1; b < race.cars.length; b++) { const v = overlap(race.cars[a], race.cars[b]); if (v && v.depth > .12) { const id = race.cars[a].id + '/' + race.cars[b].id; touch.set(id, (touch.get(id) || 0) + 6 * dt); } }
    if (k % 60 === 0 && race.time > c.lap * .4) { const now = race.order().map(q => q.car.id); if (last) for (let a = 0; a < now.length; a++) for (let b = a + 1; b < now.length; b++) if (last.indexOf(now[a]) > last.indexOf(now[b])) swaps++; last = now; }
  }
  const left = race.field.filter(q => !q.done); if (left.length) fail(name, 'not finished', left.map(q => q.car.id + ' at ' + (q.car.progress / c.length).toFixed(2)).join(' '));
  for (const [m, what] of [[wall, 'inside a wall'], [touch, 'inside another car']]) for (const [id, s] of m) { worst = Math.max(worst, s); if (s > .5) fail(name, what, id, s.toFixed(1) + ' s'); }
  const jumped = race.field.filter(q => q.jump); if (jumped.length) fail(name, 'jump start by a computer driver'); const back = race.field.reduce((a, q) => a + q.pilot.resets, 0); if (back > 1) fail(name, 'put back on the road', back); hard += race.cars.filter(q => q.damage > .05).length; passes += swaps; done++;
  const order = race.order(); for (let i = 1; i < order.length; i++) if (order[i].laps.length === order[i - 1].laps.length && order[i].time + order[i].penalty < order[i - 1].time + order[i - 1].penalty) fail(name, 'result out of order'); return race;
}
for (let i = shard; i < N; i += shards) {
  const c = circuit(i), level = KEYS[i % 4], race = run(c, `r${i} ${c.world} ${level}`, { rivals: 12, laps: 3, level }), best = race.field.map(q => q.best / c.lap).sort((a, b) => a - b), mid = best[best.length >> 1]; (pace[level] ||= []).push(mid);
  if (best.at(-1) / best[0] > 1.14 || best.at(-1) / best[0] < 1.008) fail(`r${i}`, level, 'spread of best laps', best[0].toFixed(3), best.at(-1).toFixed(3));
  // every level on the same circuit: harder must be faster
  if (i % 5 === 0) { const m = KEYS.map(k => { const q = createRace(c, { rivals: 1, laps: 2, level: k }); while (q.state !== 'over' && q.clock < 1500) q.step(dt); return q.field[0].best / c.lap; }); if (!m.every((v, j) => !j || v < m[j - 1] - .004)) fail(`r${i}`, 'levels', m.map(v => v.toFixed(3)).join(' ')); }
  // longer races with pit stops and a full grid
  if (i % 4 === 1) { const far = stopDue(c, 3), q = run(c, `r${i} ${c.world} long`, { rivals: 20, laps: far ? 3 : i % 8 === 1 ? 4 : 5, level: 'hard' }); if (far !== c.length * 3 > 25000) fail(`r${i}`, 'stop by distance'); stops += q.field.reduce((a, f) => a + f.stops, 0); for (const f of q.field) if (f.stops !== 1 || f.penalty) fail(`r${i}`, 'pit stops', f.car.id, f.stops, f.why); }
  if (i % 6 === 2) for (const when of [0, 20]) { // a player who never starts, or stops in the middle of the road: the others must find a way round
    const d = createDrive(c), race = createRace(c, { player: { drive: d }, rivals: 11, laps: 1, slot: 'front' }); while (race.field.some(q => q.pilot && !q.done) && race.clock < c.lap * 3 + 60) { d.step(race.state === 'lights' ? { steer: 0, gas: 0, brake: 0 } : race.time < when ? autopilot(c, d.car) : { steer: 0, gas: 0, brake: d.car.v > .5 ? 1 : 0 }, dt); race.step(dt); wake(race.cars, dt); jostle(race.cars, dt); }
    const left = race.field.filter(q => q.pilot && !q.done).length; if (left) fail(`r${i}`, left, 'cars held up by a stopped player', when); }
  { // the grid: on the road, apart from each other and behind the line, on the shortest lap as well
    const box = Array.from({ length: 20 }, (_, a) => gridSlot(c, a)); box.forEach((p, a) => { if (Math.abs(p.lat) > 5 || p.progress > -8) fail(`r${i}`, 'grid box', a); for (let b = 0; b < a; b++) if (Math.hypot(p.x - box[b].x, p.y - box[b].y) < 7) fail(`r${i}`, 'grid boxes too close', a, b); }); }
  { // nobody rolls off a sloping grid without touching a pedal
    const d = createDrive(c); d.grid(5); const from = d.car.progress; for (let t = 0; t < 6; t += dt) d.step({ steer: 0, gas: 0, brake: 0 }, dt); if (Math.abs(d.car.progress - from) > .05) fail(`r${i}`, 'rolls off the grid', d.car.progress - from); }
  { // the ghost repeats the lap it was made from, and survives being stored
    const d = createDrive(c), rec = createRecorder(c), track = []; let t = 0, lap = null; while (!lap && t < c.lap * 4) { d.step(autopilot(c, d.car), dt); rec.tick(d.car); t += dt; if (d.car.lap === 2) track.push([d.car.time, d.car.x, d.car.y, d.car.progress - c.length]); if (d.car.lap === 3) lap = rec.take(d.car.last); }
    const text = lap && pack(lap), g = lap && createGhost(c, unpack(text)); if (!g || Math.abs(g.time - d.car.last) > .01 || createGhost({ ...c, length: c.length + 60 }, lap)) fail(`r${i}`, 'ghost lost'); else { let far = 0, late = 0; for (const [s, x, y, m] of track.filter((_, j) => j % 11 === 0 && j < track.length - 60)) { const q = g.at(s); far = Math.max(far, Math.hypot(q.x - x, q.y - y)); late = Math.max(late, Math.abs(g.timeAt(m) - s)); } /* the distance along the lap itself moves in small steps in a tight bend */ if (far > 1 || late > .08 || text.length > 60 * c.lap) fail(`r${i}`, 'ghost', far.toFixed(2) + ' m off', late.toFixed(3) + ' s off', text.length + ' bytes'); } }
}
if (shard === 0) {
  const c = circuit(3), D = () => { const d = createDrive(c); return d; };
  { // a player who goes before the lights, and one who never stops for tyres
    const d = D(), race = createRace(c, { player: { drive: d }, rivals: 5, laps: 4 }); let jumped = false; while (race.state !== 'over' && race.clock < 1800) { const wait = race.state === 'lights'; d.step(wait ? { steer: 0, gas: race.clock > 3 ? 1 : 0, brake: 0 } : race.me.done ? { steer: 0, gas: 0, brake: 0 } : autopilot(c, d.car), dt); race.step(dt); wake(race.cars, dt); jostle(race.cars, dt); if (race.news.some(q => q.kind === 'jump' && q.who.self)) jumped = true; }
    if (!jumped || race.me.penalty !== 5 + NOSTOP) fail('penalties', jumped, race.me.penalty, race.me.why); }
  { // old runway concrete beside the road: nearly as good as asphalt, no dirt, but the lap no longer counts
    let seen = 0; for (let j = 4; j < 60 && seen < 3; j += 5) { const a = circuit(j), f = a.scenery.airfield; if (!f) continue; const k = a.points.findIndex((p, m) => m > 20 && !p.pit && !p.trap && !p.pave && (!p.wl || p.wl > p.e + 8) && [0, 5, 10, 15].every(u => { const q = a.points[(m + u) % a.points.length]; return Math.abs(q.k) < 1 / 900 && !q.pit && (!q.wl || q.wl > q.e + 8) && f.onRun(q.x - Math.sin(q.h) * (q.e + 3.5), q.y + Math.cos(q.h) * (q.e + 3.5), -1); })); if (k < 0) continue; seen++;
      const d = createDrive(a); d.car.started = true; d.car.lap = 1; d.recover(k, a.points[k].e + 3.5); d.car.v = 40; d.step({ steer: 0, gas: 1, brake: 0 }, dt); for (let t = 0; t < .5; t += dt) d.step({ steer: 0, gas: 1, brake: 0 }, dt); if (!d.car.off || !d.car.hard || d.car.dirt || d.car.v < 41 || d.car.valid) fail('runway', `r${j}`, k, d.car.off, d.car.hard, d.car.dirt, d.car.v, d.car.valid); } if (!seen) fail('no runway beside the road found'); }
  { // put back on the road right on the line: the laps still count
    const d = D(); d.recover(0); let t = 0; while (d.car.lap < 3 && t < c.lap * 4) { d.step(autopilot(c, d.car), dt); t += dt; } if (d.car.lap < 3) fail('laps not counted after a recovery on the line', d.car.lap, d.car.progress); }
  { // the grid boxes: apart from each other, on the road, behind the line
    for (let a = 0; a < 20; a++) { const p = gridSlot(c, a); if (Math.abs(p.lat) > 5 || p.progress > -8) fail('grid box', a); if (a && Math.hypot(p.x - gridSlot(c, a - 1).x, p.y - gridSlot(c, a - 1).y) < 7) fail('grid boxes too close', a); } }
  { // a car that arrives as bare numbers is placed on the lap, counted, and pushes others without being moved
    const d = D(), far = { id: 'net', x: 0, y: 0, h: 0, v: 0 }; let off = 0; for (let t = 0; t < c.lap * 1.3; t += dt) { d.step(autopilot(c, d.car), dt); Object.assign(far, { x: d.car.x, y: d.car.y, h: d.car.h, v: d.car.v }); follow(c, far); off = Math.max(off, Math.abs(far.progress - d.car.progress), Math.abs(far.lat - d.car.lat)); } if (off > .5 || far.lap !== d.car.lap) fail('follow', off, far.lap, d.car.lap);
    const b = D(); b.grid(4); const wall = follow(c, { id: 'w', x: b.car.x + Math.cos(b.car.h) * 7, y: b.car.y + Math.sin(b.car.h) * 7, h: b.car.h, v: 0, remote: true }), x = wall.x; b.car.v = 12; for (let k = 0; k < 90; k++) { b.step({ steer: 0, gas: 0, brake: 0 }, dt); jostle([b.car, wall], dt); } if (wall.x !== x || overlap(b.car, wall)?.depth > .05 || b.car.v > 1) fail('remote contact', b.car.v); }
  { const m = new Map(), shelf = ghostShelf({ get: k => m.get(k) ?? null, set: (k, v) => m.set(k, v), del: k => m.delete(k) }), g = { time: 9, rows: Array.from({ length: 20 }, (_, j) => [j * 250, j * 40, j, -j]) }; for (let j = 0; j < 30; j++) shelf.save('c' + j, g); if (shelf.list().length !== 12 || m.size !== 13 || !shelf.load('c29') || shelf.load('c3') || JSON.stringify(shelf.load('c20')) !== JSON.stringify(g)) fail('ghost shelf', m.size); m.set('randomgp:ghost:c29', 'rubbish'); m.set('randomgp:ghosts', '{'); if (shelf.load('c29') || shelf.list().length) fail('ghost shelf rubbish'); }
}
if (done && !passes) fail('nobody ever overtakes');
console.log(`${done} circuits raced, ${bad} failures, ${passes} changes of place after the start, ${stops} pit stops, ${hard} cars damaged, longest overlap ${worst.toFixed(2)} s, middle best lap ${JSON.stringify(Object.fromEntries(Object.entries(pace).map(([k, a]) => [k, +(a.reduce((x, y) => x + y) / a.length).toFixed(3)])))}`); process.exit(bad ? 1 : 0);
