// What a link says about a circuit. Six things decide a lap: the version of the generator, the seed, the number of corners, the kind
// of circuit, the terrain and what somebody did to the route. The time of day only sets the light. No DOM in here, so tests can read and write links too.
import { CORNERS, VERSION } from './generator.js';
import { SIZES } from './reroute.js';
import { PLACES } from './settings.js';

export const WORLDS = ['mixed', 'street', 'semi', 'country', 'airport'], TIMES = ['any', 'day', 'night'];
export const LANDS = ['any', 'flat', 'river', 'coast', 'bay', 'islands', ...Object.keys(PLACES)];
/** Old towns, neon strips and the like need a circuit with a town in it. */
export const suits = (land, world) => LANDS.includes(land) && !(PLACES[land]?.world === 'street' && (world === 'country' || world === 'airport'));

/**
 * What was changed about the route, as a link has it: corner, metres east and metres north of where the seed put it and, if its curve has
 * another size, that in percent, like 3.120.-45_7.0.0.150. A corner that was added has the number of the one before it and a letter, 5a, and is
 * measured from the middle of the straight the seed made there.
 */
export const moves = text => (text ? text.split('_').map(q => q.split('.').map((v, i) => (i || !/[a-z]$/.test(v) ? Number(v) : v))) : []);
const MORE = 24, part = k => [parseInt(k, 10), String(k).replace(/^-?\d+/, '')];
export function moveText(list, corners = CORNERS[1]) {
  const by = new Map(); let more = 0; for (const [key, ...q] of list) { const [x, y, s = 100] = q.map(v => Math.round(v)), [n, letter] = part(typeof key === 'number' ? Math.round(key) : key), size = Math.max(SIZES[0], Math.min(SIZES[1], s)), id = letter ? n + letter : n; if (n >= 1 && n <= corners && /^[a-z]?$/.test(letter) && Math.abs(x) <= 2500 && Math.abs(y) <= 2500 && !(letter && !by.has(id) && ++more > MORE)) by.set(id, [x + 0, y + 0, size]); }
  return [...by].filter(([id, [x, y, s]]) => x || y || s !== 100 || typeof id === 'string').sort(([a], [b]) => { const [n, l] = part(a), [m, k] = part(b); return n - m || (l < k ? -1 : 1); }).map(([id, [x, y, s]]) => `${id}.${x}.${y}${s === 100 ? '' : `.${s}`}`).join('_');
}
/** Any object with some of these in it, made complete and safe to build from. */
export function tidy(o = {}) {
  let { world, land } = o; if (world === 'mountain') world = 'alpine'; if (PLACES[world]) { land = world; world = PLACES[land].world; }       // links from the days when landscapes were in the first menu
  const n = parseInt(o.corners, 10), v = parseInt(o.v, 10); world = WORLDS.includes(world) ? world : 'mixed';
  // links from before there were versions belong to the first one
  const corners = n >= CORNERS[0] && n <= CORNERS[1] ? n : 14, move = /^-?\d+[a-z]?\.-?\d+\.-?\d+(\.\d+)?(_-?\d+[a-z]?\.-?\d+\.-?\d+(\.\d+)?)*$/.test(o.move) && String(o.move).length < 2000 ? moveText(moves(String(o.move)), corners) : '';
  return { v: v >= 1 && v < 1e4 ? v : 1, seed: String(o.seed ?? '').trim().slice(0, 40), corners, world, land: suits(land, world) ? land : 'any', time: TIMES.includes(o.time) ? o.time : 'any', move };
}
export const read = search => tidy(Object.fromEntries(new URLSearchParams(search)));
// The address of a circuit is a path: kind of circuit, number of corners, seed, and then whatever is not as usual, in any order:
//   /street/12/monza   /street/12/monza/harbour/night   /mixed/14/q3/7.120.-45/v1
// Paths came with version 2 of the generator, so one without a version means that. Links with a query are older and still work.
const FIRST = 2, SEED = s => (/^(\.{1,2}$|~)/.test(s) ? '~' : '') + s;       // a browser would take . and .. for folders
export function address({ v, seed, corners, world, land, time, move }) {
  return `/${[world, corners, encodeURIComponent(SEED(seed)), land !== 'any' && land, time !== 'any' && time, move, v !== FIRST && `v${v}`].filter(Boolean).join('/')}`;
}
/** The circuit an address stands for, whichever way it was written. A path with one word is a seed: /monza */
export function find(path, search = '') {
  if (/[?&](seed|corners|world)=/.test(search)) return read(search); const word = s => { try { return decodeURIComponent(s); } catch { return s; } }, [world, corners, seed, ...more] = path.split('/').filter(Boolean).map(word), o = { v: FIRST }; if (world === undefined) return tidy();
  if (!WORLDS.includes(world)) return tidy(corners === undefined && !/\.html?$/.test(world) ? { ...o, seed: world.replace(/^~/, '') } : {}); Object.assign(o, { world, corners, seed: (seed ?? '').replace(/^~/, '') });
  for (const q of more) if (/^v\d+$/.test(q)) o.v = q.slice(1); else if (/^\d+[a-z]?\./.test(q)) o.move = q; else if (q !== 'any' && TIMES.includes(q)) o.time = q; else if (LANDS.includes(q)) o.land = q; return tidy(o);
}
/** The query of an older link; whatever is as usual is left out. Best laps and the library go by it. */
export function write({ v, seed, corners, world, land, time, move }) {
  const q = new URLSearchParams({ seed, corners }); if (world !== 'mixed') q.set('world', world); if (land !== 'any') q.set('land', land); if (time !== 'any') q.set('time', time); if (move) q.set('move', move); if (v > 1) q.set('v', v); return `?${q}`;
}
/** What somebody typed or pasted as a seed: a word, or a whole link with all its settings. */
export function typed(text, now) {
  const s = text.trim(), at = s.indexOf('?'); if (at >= 0 && /[?&]seed=/.test(s)) return read(s.slice(at).split('#')[0]);
  const path = new RegExp(`^(?:(?:https?://)?[^/\\s]+)?(/(?:${WORLDS.join('|')})/\\d+/[^?#]+)`).exec(s); if (path) return find(path[1]);
  return tidy({ ...now, v: VERSION, seed: s, move: '' });
}
/** The circuit of the day, the same for everybody on that date (counted in UTC). */
export function daily(date = new Date()) {
  const seed = date.toISOString().slice(0, 10); let h = 5; for (const k of seed) h = Math.imul(h ^ k.charCodeAt(0), 16777619) >>> 0; return tidy({ v: VERSION, seed, corners: 8 + (h >>> 7) % 17 });
}
