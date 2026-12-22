// Circuits for the tests. With MOVED=1 in the environment one to three corners of each have been dragged somewhere else, made wider or
// tighter, or added, the way a visitor does it: every suite can be run on such laps too.
import { generate, alter, rngFrom } from '../public/generator.js';
export function drag(c, name, count = 0) {
  const r = rngFrom('drag' + name), N = c.corners ?? c.pieces.filter(q => q.type === 'bend').length, want = count || 1 + Math.floor(r() * 3); let moves = [], d = null;
  for (let k = 0; k < 60 && moves.length < want; k++) {
    const what = r(), n = 1 + Math.floor(r() * N), g = what < .35 ? `${n}a` : n, a = r() * 6.2832, far = what > .8 ? 0 : 25 + r() * r() * 260; if (moves.some(q => q[0] === g)) continue;
    const m = [...moves, [g, Math.round(Math.cos(a) * far), Math.round(Math.sin(a) * far), what > .8 || r() < .25 ? Math.round(40 + r() * 180) : 100]], e = alter(c, m); if (!e.error) { moves = m; d = e; } }
  return d;
}
export const circuit = (db, o) => { const c = generate(db, o); return process.env.MOVED && c ? drag(c, o.seed) || c : c; };
