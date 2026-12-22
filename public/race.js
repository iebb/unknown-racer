// A race: grid, five red lights, laps, positions and gaps, pit stops, penalties and the result. Computer drivers come from
// pilot.js; cars placed by somebody else can take part too (join). No DOM: test/race.mjs runs whole races in Node.
import { rngFrom } from './generator.js';
import { createDrive } from './drive.js';
import { createPilot, LEVELS } from './pilot.js';
import { createControl } from './control.js';

export { LEVELS };
export const STOP_FROM = 4, FAR = 25000, JUMP = 5, NOSTOP = 25;        // laps from which a stop is due; metres from which three laps are enough for one; seconds for a jumped start; seconds for a stop not made
export const stopDue = (c, laps) => laps >= STOP_FROM || laps > 2 && laps * c.length > FAR;
/** Most stops a race of so many laps can ask for: team mates share a box, so every stop needs two laps to choose from. */
export const mostStops = laps => (laps < 3 ? 0 : Math.max(1, (laps - 1) >> 1));
/** Compulsory stops for a race: 'auto' leaves it to its length, else a number. */
export const stopsFor = (c, laps, want = 'auto') => (want === 'auto' || want === undefined ? +stopDue(c, laps) : Math.min(+want || 0, mostStops(laps)));
/** Invented teams: body, trim, number colour. */
export const TEAMS = [['Veloce', 0xd92f0a, 0xf6f6f2], ['Nordwind', 0x1c3f94, 0xe9edf5], ['Halcyon', 0x0b6b4c, 0xe8d9a8], ['Kite', 0xf4c21f, 0x20262b], ['Orbitel', 0x20262b, 0x35b6c9], ['Zephyr', 0x6fc7dc, 0x14305c], ['Marlow', 0xf0f1ec, 0x8a1c2b], ['Apexia', 0x6a2fb5, 0xf4c21f], ['Lumen', 0xf07d1a, 0x14305c], ['Pista', 0x8a1c2b, 0xf0f1ec]];
const NAMES = ['Aldo Ferri', 'Tove Lindqvist', 'Marek Dvorsky', 'Jules Carrand', 'Hana Mori', 'Ruben Salcedo', 'Ines Batalha', 'Owen Tark', 'Pia Brunner', 'Teo Vasari', 'Nils Aker', 'Zoe Hartwell', 'Rafi Benamor', 'Kaito Senda', 'Luca Orsini', 'Freya Holm', 'Danilo Prieto', 'Maud Verhage', 'Sami Rautio', 'Cleo Marchetti', 'Iker Solana', 'Anya Petrova', 'Bram Dekker', 'Noor Haddad'];
const HELMETS = [0xffc93c, 0xf4f5f0, 0x35b6c9, 0xe23a0f, 0x7ec850, 0xff7fb0, 0x2459d3, 0x20262b];

/**
 * player: { drive, name } or null; rivals: how many computer drivers; level: a key of LEVELS; slot: 'back', 'middle' or 'front';
 * stops: how many pit stops every car has to make, 'auto', 0, 1, 2 or 3; each one missed costs NOSTOP seconds. harm: how much knocks count, a value of HARM in wear.js.
 * trouble: breakdowns, flags and a safety car, see control.js. Penalties work as in Formula 1: penalty holds the seconds that are still open and why what
 * they are for. A car that stops in its box stands there for them first (serving), and then they count as served. What is open at the finish is added to the time. Call step(dt) once per physics step after the player's own car has moved, then
 * wake() and jostle() from traffic.js over race.cars.
 */
export function createRace(c, { player = null, rivals = 11, laps = 3, level = 'normal', slot = 'back', seed = '1', stops = 'auto', harm = 1, trouble = false } = {}) {
  stops = stopsFor(c, laps, stops === true ? 1 : stops === false ? 0 : stops);
  const L = c.length, MARK = 40, EARLY = 10, r = rngFrom('race' + seed + c.seed), lv = LEVELS[level] || LEVELS.normal, total = Math.min(20, rivals + (player ? 1 : 0)), race = { laps, length: L, greens: 0, cars: [], field: [], state: 'lights', lights: 0, clock: 0, time: 0, out: 6.4 + r() * 2.2, stops, news: [] };
  const mix = a => { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
  const names = mix([...NAMES]), nums = mix(Array.from({ length: 98 }, (_, i) => i + 2).filter(q => q !== 27)), mine = !player ? -1 : slot === 'front' ? 0 : slot === 'middle' ? total >> 1 : total - 1;
  const enter = (car, more = {}) => { const q = { car, done: false, time: 0, best: 0, laps: [], from: 0, stops: 0, penalty: 0, why: '', serving: null, served: 0, grid: race.field.length + 1, seen: car.lap || 0, marks: [], mark: Math.floor((car.progress || 0) / MARK) + EARLY, ...more }; race.field.push(q); race.cars.push(car); return q; };

  // quick drivers start further up, with some shuffling, so there is always somebody to pass
  const skill = Array.from({ length: rivals }, (_, i) => 1 - (rivals > 1 ? i / (rivals - 1) : 0)).map(s => ({ s, at: s + (r() - .5) * .7 })).sort((a, b) => b.at - a.at); let k = 0;
  for (let g = 0; g < total; g++) {
    if (g === mine) { player.drive.grid(g); Object.assign(player.drive.car, { id: 'me', self: true, name: player.name || 'You', num: 27, look: { a: TEAMS[0][1], b: TEAMS[0][2], c: HELMETS[0] }, team: TEAMS[0][0] }); enter(player.drive.car, { self: true }); continue; }
    const drive = createDrive(c), s = skill[k].s, m = TEAMS.length - 1, team = k < 2 * m ? 1 + k % m : 0, T = TEAMS[team]; drive.grid(g); Object.assign(drive.car, { id: `ai${k}`, name: names[k % names.length], num: nums[k], team: T[0], look: { a: T[1], b: T[2], c: HELMETS[Math.floor(r() * HELMETS.length)] } });
    const from = laps > 3 ? Math.max(2, Math.floor(laps * .35)) : 1, to = Math.min(laps - 1, Math.max(from + 1, Math.ceil(laps * .7))), shift = k % m + Math.floor(k / m), pitLaps = stops === 1 ? [from + shift % (to - from + 1)] : Array.from({ length: stops }, (_, j) => { const a = Math.floor(j * (laps - 1) / stops) + 1, b = Math.floor((j + 1) * (laps - 1) / stops); return a + shift % (b - a + 1); });      // team mates share a box, so never on the same lap
    enter(drive.car, { drive, pilot: createPilot(c, drive, { seed: seed + k, pace: lv.pace * (1 + (s - .5) * lv.spread), push: Math.min(1, lv.push * (1 + (s - .5) * .03)), slips: lv.slips, nerve: Math.min(1, lv.nerve + (r() - .5) * .3), box: (team + .5) / TEAMS.length, pitLaps, last: laps - 1 }), react: .16 + r() * .22 + (1 - lv.nerve) * .16 }); k++;
  }
  for (const q of race.cars) { q.use = Math.min(1 + Math.min(2.2, 9 / laps), 9e4 * (stops + 1) / (laps * L)); q.fuel = .05 + laps * .1; q.harm = harm; }       // short races use up the same tyres in fewer laps
  /** A time penalty: open until the car stands in its box, or added at the finish. */
  race.fine = (q, s, why) => { q.penalty += s; q.car.owe = q.done ? 0 : q.penalty; if (why && !q.why.toLowerCase().includes(why.toLowerCase())) q.why = q.why ? `${q.why}, ${why[0].toLowerCase() + why.slice(1)}` : why[0].toUpperCase() + why.slice(1); };
  race.me = race.field.find(q => q.self) || null; race.control = createControl(c, race, { seed, trouble });
  /** A car placed by somebody else takes part; drop() takes it out again. */
  race.join = (car, more) => { car.remote = true; return enter(car, more); };
  race.drop = id => { const i = race.field.findIndex(q => q.car.id === id); if (i >= 0) { race.field.splice(i, 1); race.cars.splice(i, 1); } };

  const tell = (kind, q, more = {}) => race.news.push({ kind, who: q, ...more });
  function finish(q, t) { q.done = true; q.time = t; q.flag = race.field.filter(o => o.done).length; const missing = stops - q.stops; if (missing > 0) race.fine(q, NOSTOP * missing, stops === 1 ? 'no pit stop' : `${missing} pit stop${missing > 1 ? 's' : ''} missing`); q.car.owe = 0; if (q.pilot) { q.pilot.calm = true; q.pilot.pace *= .8; } tell('finish', q); if (!race.flag) race.flag = t; }

  /** One physics step. The player's car has moved already; everybody else moves here. race.news collects what happened. */
  race.step = dt => {
    race.clock += dt; const go = race.state !== 'lights';
    if (!go) { race.lights = Math.max(0, Math.min(5, Math.floor(race.clock - .4))); if (race.clock >= race.out) { race.state = 'racing'; race.lights = 0; tell('go'); } } else race.time += dt;
    for (const q of race.field) {
      const { car } = q; if (q.drive) { const I = go && race.time > q.react ? q.car.out || q.fate ? race.control.last(q, dt) : q.pilot.think(race.cars, dt) : { steer: 0, gas: 0, brake: 0 }; if (go && race.time > q.react && !car.away) q.drive.step(I, dt); }
      if (!go && !q.jump && !q.remote && car.progress - (q.stand ??= car.progress) > .3) { q.jump = true; race.fine(q, JUMP, 'Jump start'); tell('jump', q, { s: JUMP }); }
      if (car.parked && !q.in) { q.in = true; q.stops++; if (car.serve > 0) { q.serving = { s: q.penalty, why: q.why }; q.penalty = car.owe = 0; q.why = ''; } tell('stop', q); } else if (!car.parked) q.in = false;      // what is given from here on waits for the next stop
      if (q.serving && !(car.parked && car.serve > 0)) { const { s, why } = q.serving, later = q.why; q.serving = null; if (car.parked) { q.served += s; tell('served', q, { s }); } else { q.why = ''; race.fine(q, s, why); if (later) race.fine(q, 0, later); } }      // driven off too early: open again, all of it
      const m = Math.floor(car.progress / MARK) + EARLY; if (go) while (q.mark < m) q.marks[++q.mark] = race.time;
      if (q.done || q.out || !go) { q.seen = car.lap; continue; }
      if (car.lap > q.seen) { q.seen = car.lap; const now = race.time - (car.remote ? 0 : Math.min(dt, car.time || 0)); if (car.lap > 1) { const t = now - q.from; q.laps.push(t); if (!q.best || t < q.best) q.best = t; tell('lap', q, { t }); } q.from = car.lap > 1 ? now : 0; if (car.lap > laps || race.flag && car.lap > 1) finish(q, now); }
    }
    if (go) race.control.step(dt);
    if (race.state === 'racing' && race.field.length && race.field.every(q => q.done || q.out || q.car.away)) race.state = 'over';
  };
  const full = q => q.time + q.penalty;
  /** Entries in order: finishers by laps and time with penalties, then everybody else by distance, those who are out last. */
  race.order = () => [...race.field].sort((a, b) => a.done && b.done ? b.laps.length - a.laps.length || full(a) - full(b) : a.done !== b.done ? (a.done ? -1 : 1) : !a.out !== !b.out ? (a.out ? 1 : -1) : b.car.progress - a.car.progress);
  /** Seconds between two cars on the road, measured where the one behind has just been; laps when it is more than one. */
  race.gap = (ahead, behind) => { const m = Math.min(behind.mark, ahead.mark), a = ahead.marks[m], b = behind.marks[m]; return a === undefined || b === undefined ? Math.max(0, ahead.car.progress - behind.car.progress) / Math.max(20, behind.car.v) : Math.max(0, b - a); };
  race.behind = (ahead, q) => Math.floor((ahead.car.progress - q.car.progress) / L);
  return race;
}
