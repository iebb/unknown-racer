// What the server believes. Apart from worker.js so that test/net.mjs can run it in Node against cars that really drive.
const LANDS = ['any', 'river', 'coast', 'bay', 'islands', 'alpine'], WORLDS = ['mixed', 'street', 'semi', 'country', 'airport'];
export const TOP = 110;          // m/s nobody can reach, about 20 above the fastest car
export const whole = (v, a, b) => Number.isInteger(v) && v >= a && v <= b;

/** A circuit as described by a player, rebuilt field by field, or null. Its seed goes to people whose circuit differs, so only plain letters pass. */
export function circuitOf(c) {
  if (!c || typeof c !== 'object' || typeof c.id !== 'string' || !/^[0-9a-z]{11}$/.test(c.id) || !whole(c.n, 50, 8000) || !Number.isFinite(c.length) || c.length < 200 || c.length > 40000 || !Array.isArray(c.box) || c.box.length !== 4 || !c.box.every(v => whole(v, -30000, 30000)) || c.box[0] >= c.box[1] || c.box[2] >= c.box[3]) return null;
  return { id: c.id, n: c.n, length: c.length, box: c.box.slice(), seed: typeof c.seed === 'string' && /^[\p{L}\p{N} ._-]{1,40}$/u.test(c.seed) ? c.seed : '', corners: whole(c.corners, 8, 24) ? c.corners : 14, world: WORLDS.includes(c.world) ? c.world : 'mixed', land: LANDS.includes(c.land) ? c.land : 'any' };
}
/** Could a car be there? On the map, no faster than any car, not further from its last place than it can have driven (30 m extra for being put back on the road). */
export function believable(s, was, r, now) {
  const { box: [x0, x1, y0, y1], n, length } = r.circuit, far = length * (r.laps + 6);
  return s.t >= r.at && s.t > now - 15000 && s.t < now + 1000 && s.x >= x0 && s.x <= x1 && s.y >= y0 && s.y <= y1 && Math.abs(s.z) < 300 && s.v > -12 && s.v < TOP && s.i < n && Math.abs(s.lat) < 150 && s.progress > -length && s.progress < far && s.lap <= r.laps + 6
    && (!was || (s.t > was.t && Math.hypot(s.x - was.x, s.y - was.y) < 30 + 130 * (s.t - was.t) / 1000));
}
