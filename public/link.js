// What a link says about a circuit. Five things decide a lap: the version of the generator, the seed, the number of corners, the kind
// of circuit and the terrain. The time of day only sets the light. No DOM in here, so tests can read and write links too.
import { CORNERS, VERSION } from './generator.js';
import { PLACES } from './settings.js';

export const WORLDS = ['mixed', 'street', 'semi', 'country', 'airport'], TIMES = ['any', 'day', 'night'];
export const LANDS = ['any', 'flat', 'river', 'coast', 'bay', 'islands', ...Object.keys(PLACES)];
/** Old towns, neon strips and the like need a circuit with a town in it. */
export const suits = (land, world) => LANDS.includes(land) && !(PLACES[land]?.world === 'street' && (world === 'country' || world === 'airport'));

/** Any object with some of these in it, made complete and safe to build from. */
export function tidy(o = {}) {
  let { world, land } = o; if (world === 'mountain') world = 'alpine'; if (PLACES[world]) { land = world; world = PLACES[land].world; }       // links from the days when landscapes were in the first menu
  const n = parseInt(o.corners, 10), v = parseInt(o.v, 10); world = WORLDS.includes(world) ? world : 'mixed';
  // links from before there were versions belong to the first one
  return { v: v >= 1 && v < 1e4 ? v : 1, seed: String(o.seed ?? '').trim().slice(0, 40), corners: n >= CORNERS[0] && n <= CORNERS[1] ? n : 14, world, land: suits(land, world) ? land : 'any', time: TIMES.includes(o.time) ? o.time : 'any' };
}
export const read = search => tidy(Object.fromEntries(new URLSearchParams(search)));
/** The query of a link; whatever is as usual is left out. */
export function write({ v, seed, corners, world, land, time }) {
  const q = new URLSearchParams({ seed, corners }); if (world !== 'mixed') q.set('world', world); if (land !== 'any') q.set('land', land); if (time !== 'any') q.set('time', time); if (v > 1) q.set('v', v); return `?${q}`;
}
/** What somebody typed or pasted as a seed: a word, or a whole link with all its settings. */
export function typed(text, now) {
  const s = text.trim(), at = s.indexOf('?'); if (at >= 0 && /[?&]seed=/.test(s)) return read(s.slice(at).split('#')[0]);
  return tidy({ ...now, v: VERSION, seed: s });
}
/** The circuit of the day, the same for everybody on that date (counted in UTC). */
export function daily(date = new Date()) {
  const seed = date.toISOString().slice(0, 10); let h = 5; for (const k of seed) h = Math.imul(h ^ k.charCodeAt(0), 16777619) >>> 0; return tidy({ v: VERSION, seed, corners: 8 + (h >>> 7) % 17 });
}
