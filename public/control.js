// Race control: what happens when a car stops where it should not. Breakdowns, yellow flags, the safety car with the field lined up
// behind it, and penalties for passing under yellow. race.js calls step() once per physics step. No DOM: test/race.mjs runs it in Node.
//
// phase: 'green'; 'yellow' (local, near a car in trouble); 'vsc' (everybody slows down, nobody passes); 'sc' (the safety car leads);
// 'in' (it goes into the pits at the end of this lap, racing starts again at the line).
import { rngFrom } from './generator.js';
import { createDrive, robot } from './drive.js';
import { createPilot } from './pilot.js';

export const SHOVE = 5;      // seconds for passing under yellow, or for going too fast under a virtual safety car
const clamp = (a, lo, hi) => Math.max(lo, Math.min(hi, a));

/**
 * trouble: false for no breakdowns and no safety car, true to leave it to chance, or a list of { k, at, kind } for tests: which computer
 * driver, after what share of the race, 'engine' or 'crash'.
 */
export function createControl(c, race, { seed = '', trouble = true } = {}) {
  const P = c.points, n = P.length, L = c.length, r = rngFrom('trouble' + seed + c.seed), me = { phase: 'green', wrecks: [], car: null, sc: null, since: 0, lit: false, wide: null }, apart = (a, b) => { let d = (a - b) % L; if (d > L / 2) d -= L; if (d < -L / 2) d += L; return d; }, ahead = (a, b) => ((a - b) % L + L) % L;
  const bots = race.field.filter(q => q.pilot), lane = P.filter(p => p.pit).sort((a, b) => a.pit.u - b.pit.u), homes = lane.filter(p => p.pit.home), tell = (kind, more = {}) => { if (kind === 'green') race.greens++; race.news.push({ kind, ...more }); };
  const fate = Array.isArray(trouble) ? trouble : trouble && race.laps >= 3 && bots.length >= 5 ? [.5, .15].filter(p => r() < p).map(() => ({ k: Math.floor(r() * bots.length), at: .16 + r() * .5, kind: r() < .6 ? 'engine' : 'crash' })) : [];
  const running = q => !q.out && !q.done && !q.car.away, onRoad = q => running(q) && !q.car.pit;

  /** Which side has more room to leave a car, and how far out. Never the pits' side. */
  function verge(i) { const near = [0, 8, 16, 24].map(j => P[(i + j) % n]), room = s => (near.some(p => p.pit && p.pit.off * s > 0) ? -1 : Math.min(...near.map(p => ((s > 0 ? p.wl : p.wr) || 40) - p.e))), a = room(1), b = room(-1), s = a > b ? 1 : -1, w = Math.max(a, b); return { s, over: w > 4 ? Math.min(w - 1.6, 3.4) : Math.max(-1.2, w - 1.5) }; }
  /** The last metres of a car that is out: coasting to the side of the road, or turning round after a mistake. */
  me.last = (q, dt) => {
    const { car } = q; q.gone = (q.gone || 0) + dt; if (q.fate === 'crash' && !car.out) { const s = q.verge.s; if (q.gone > 2.6 || car.hit > .25 || Math.abs(car.v) < 4) { car.out = 'crash'; if (car.harm && car.hit > .25) car.torn = s > 0 ? 1 : 0; } return { steer: s * (q.gone < .5 ? .9 : 1), gas: q.gone < .45 ? .8 : 0, brake: q.gone > .7 ? 1 : 0 }; }
    q.verge ||= verge(car.i); q.lat ??= car.lat; const p = P[car.i], to = q.verge.s * (p.e + q.verge.over); q.lat += clamp(to - q.lat, -3.2 * dt, 3.2 * dt); const I = robot(c, car, .5, () => q.lat); I.gas = 0; I.brake = Math.abs(car.lat - to) < 1.6 ? .5 : car.v < 9 ? .12 : 0; return I;
  };
  const leader = () => race.order().find(onRoad) || null;
  /** The next car on the road in front of this one, the safety car included. */
  function next(car) { let g = 1e9, o = null; for (const q of race.field) if (q.car !== car && onRoad(q)) { const d = ahead(q.car.progress, car.progress); if (d > .5 && d < g) { g = d; o = q.car; } } const s = me.car; if (s && s !== car && !s.pit && me.out) { const d = ahead(s.progress, car.progress); if (d > .5 && d < g) { g = d; o = s; } } return { g, o }; }
  const wreckAhead = car => me.wrecks.reduce((m, w) => { const d = apart(w.q.car.progress, car.progress); return d > -12 && d < m ? d : m; }, 1e9);
  /** How fast a car may go now, m/s; 99 when there is no limit. The display and the computer drivers both ask this. */
  me.limit = car => {
    if (me.phase === 'green') return 99; const lv = P[(car.i + 2) % n].lv, w = wreckAhead(car); if (me.phase === 'yellow') return w < 260 ? Math.max(12, lv * .62) : 99; if (me.phase === 'vsc') return clamp(lv * (w < 160 ? .5 : .62), 12, 52);
    const { g, o } = next(car), lead = me.phase === 'in' && (!me.car || me.car.pit) && leader()?.car === car, base = clamp(lv * (w < 180 ? .5 : lead ? .78 : .92), 12, lead ? 56 : 74); if (!o || g > 110 || lead) return base; return Math.max(w < 120 && o.v < 2.5 ? 7 : 0,      // nobody waits for a car that is held up by the wreck: one after the other past it
      Math.min(base, o.v + (g - 11 - car.v * .22) * .45));
  };

  function deploy() { me.phase = 'sc'; me.since = 0; me.led = 0; me.out = false; const d = createDrive(c), at = homes[Math.max(0, homes.length - 8)], i = P.indexOf(at); d.recover(i, at.pit.off); Object.assign(d.car, { id: 'sc', kind: 'safety', name: 'Safety car', num: 'SC', harm: 0, use: 0, look: { a: 0xffb21a, b: 0xf6f6f2 } }); me.sc = { drive: d, pilot: createPilot(c, d, { seed: 'sc', pace: .92, slips: 0, nerve: 0, box: .97 }), run: ahead(lane.at(-1).s, at.s) }; me.car = d.car; race.cars.push(d.car); tell('sc');
    // tyres now cost less time than later: whoever still has to stop comes in, one car of each team
    const teams = new Set(); for (const q of bots) if (running(q) && q.pilot.stops.length && q.laps.length && !teams.has(q.car.team)) { teams.add(q.car.team); q.pilot.stops[0] = Math.max(1, q.car.lap); } }
  function lead(dt) {
    const { drive: d, pilot } = me.sc, s = d.car, top = leader(); if (!me.out) { if (!top || ahead(lane.at(-1).s, top.car.progress) < 150 + me.sc.run / 19 * Math.max(26, top.car.v) && ahead(lane.at(-1).s, top.car.progress) > 90) me.out = true; else return; }
    const gap = race.field.reduce((m, q) => (onRoad(q) ? Math.min(m, ahead(s.progress, q.car.progress)) : m), L), slow = gap > 60 && gap < L * .7;      // wait for whoever is first behind it, the leader or a car between the two
    pilot.hold = clamp(P[(s.i + 2) % n].lv * (me.phase === 'in' ? .86 : slow ? .45 : .7), 11, me.phase === 'in' ? 60 : 52); d.step(pilot.think(race.cars, dt), dt); if (me.phase === 'sc' && !s.pit && !slow) me.led += s.v * dt;
    if (s.parked || me.phase !== 'sc' && s.pit && s.v < .5) { s.away = true; race.cars.splice(race.cars.indexOf(s), 1); me.sc = me.car = null; }
  }
  const lineUp = () => { let far = 0, m = 0; for (const q of race.field) if (onRoad(q)) { m++; if (next(q.car).g > 64) far++; } return far <= 1 + m * .2; };

  // passing under yellow: only the player can do it, the others know better
  let owed = new Map(), was = new Map(), fast = 0;
  const charge = (why, short = why) => { const q = race.me; q.penalty += SHOVE; if (!q.why.toLowerCase().includes(why.toLowerCase())) q.why = q.why ? `${q.why}, ${why.toLowerCase()}` : why; tell('fine', { who: q, why: short }); };
  function watch(dt) {
    const mine = race.me; if (!mine || !running(mine) || me.phase === 'green' || me.phase === 'yellow') { owed.clear(); was.clear(); fast = 0; return; } const car = mine.car; me.fast = false;
    if (me.phase === 'vsc') { me.fast = car.v > 34 && car.v > me.limit(car) * 1.3 && me.since > 5; fast += me.fast ? dt : 0; if (fast > 6) { fast = 0; charge('Too fast under yellow', 'Too fast'); } }
    for (const q of me.car ? [...race.field, { car: me.car }] : race.field) { if (q === mine) continue; const o = q.car, d = apart(o.progress, car.progress), b = was.get(o); if (!onRoad(q) || car.pit || o.v < 8 || car.off) { owed.delete(o); was.delete(o); continue; } if (b > 0 && d < -2.5 && b < 60 && me.since > 3) { owed.set(o, 0); tell('back', { who: mine }); } else if (d > 0) owed.delete(o); if (Math.abs(d) < 60 && (d > 0 || d < -2.5)) was.set(o, d); }
    for (const [o, t] of owed) { if (t + dt > 8) { if (o === me.car) owed.set(o, 0); else owed.delete(o); charge('Passed under yellow'); }      // whoever leaves the safety car behind pays again and again
      else owed.set(o, t + dt); }
  }

  me.step = dt => {
    for (const f of fate) if (!f.done && bots[f.k]) { const q = bots[f.k], p = P[q.car.i]; if (!running(q)) { f.done = true; continue; } if (q.car.progress > f.at * race.laps * L && !q.car.pit && !q.pilot.crew && !p.tunnel && !p.bridge && me.phase === 'green' && q.car.v > 15 && race.field.every(o => o === q || Math.abs(apart(o.car.progress, q.car.progress)) > 9)) { f.done = true; q.fate = f.kind; q.verge = verge(q.car.i); if (f.kind === 'engine') q.car.out = 'engine'; } }
    for (const q of race.field) if (q.car.out && !q.out && !q.done) { q.out = true; tell('out', { who: q, why: q.car.out }); me.wrecks.push({ q, t: 0, stood: 0 }); }
    me.since += dt; const mine = race.me && !race.me.out ? race.me.car : null;
    for (const w of [...me.wrecks]) { const car = w.q.car; w.t += dt; if (Math.abs(car.v) < .5) w.stood += dt; if (w.stood > 16 && (!mine || Math.abs(apart(mine.progress, car.progress)) > 150) || w.q.self && w.stood > 40) { car.away = true; me.wrecks.splice(me.wrecks.indexOf(w), 1); tell('clear', { who: w.q }); } }
    const top = race.order().find(running), left = top ? race.laps - Math.max(0, top.car.lap - 1) : 0;
    if (trouble) {      // a car well off the road, or too few laps left to line everybody up: no safety car, a virtual one
      if (me.phase === 'green' && me.wrecks.length) { me.phase = 'yellow'; me.since = 0; tell('yellow'); }
      else if (me.phase === 'yellow') { const w = me.wrecks.find(q => q.stood > .3 || q.t > 6); if (!me.wrecks.length) { me.phase = 'green'; me.since = 0; tell('green'); } else if (w && me.since > 2.5 && left > 1 && top) { const car = w.q.car, p = P[car.i]; if (Math.abs(car.lat) > p.e + 4.6 || left < 3) { me.phase = 'vsc'; me.since = 0; tell('vsc'); } else if (homes.length > 12) deploy(); } }
      else if (me.phase === 'vsc') { if (me.since > 20 && !me.wrecks.length || !top) { me.phase = 'green'; me.since = 0; tell('green'); } }
      else if (me.phase === 'sc') { const s = me.car, toPits = s ? ahead(lane[0].s, s.progress) : 0; if (!top || left < 1) { me.phase = 'in'; me.sc?.pilot.stops.splice(0, 9, me.car.lap); } else if (me.out && !me.wrecks.length && left > 1 && (me.led > L * .12 && lineUp() || me.led > L * .8) && toPits > 300) { me.phase = 'in'; me.since = 0; me.sc.pilot.stops.splice(0, 9, s.lap); me.mark = null; tell('in'); } }
      else if (me.phase === 'in' && (!me.car || me.car.pit || !top)) { const q = leader(); if (!q || !top || L - lane[0].s > 900) {      // racing starts at the line, or at the pit entry where that comes after the line
          me.phase = 'green'; me.since = 0; tell('green'); } else { me.mark ??= Math.floor(q.car.progress / L); if (Math.floor(q.car.progress / L) > me.mark) { me.phase = 'green'; me.since = 0; tell('green'); } } }
      if (me.sc) lead(dt); watch(dt);
    }
    me.lit = !!me.car && me.phase === 'sc'; for (const q of bots) if (running(q)) q.pilot.hold = me.limit(q.car);
  };
  me.owes = () => owed.size > 0; return me;
}
