// The ghost car: the best clean lap on a circuit, kept as a few samples a second in road coordinates (distance along the lap,
// offset from the centre line, body angle), so that between two samples it follows the bends. No DOM here; the caller passes
// a store { get(key), set(key, text), del(key) }, which is localStorage in the app.
const STEP = .25, KEEP = 12, INDEX = 'randomgp:ghosts', wrap = a => Math.atan2(Math.sin(a), Math.cos(a));

/** Writes down the lap being driven. Call tick() every physics step; take() gives the lap that has just ended. */
export function createRecorder(c) {
  const P = c.points, L = c.length; let lap = -1, next = 0, rows = [], done = null;
  const row = (car, s) => [Math.round(s * 10), Math.round(car.lat * 50), Math.round(wrap(car.h + car.yaw - P[car.i].h) * 5000)];
  return {
    tick(car) {
      if (car.lap !== lap) { done = lap > 0 && rows.length > 8 ? rows : null; lap = car.lap; rows = []; next = 0; }
      if (car.lap < 1 || !car.started || car.time < next) return; next = (Math.floor(car.time / STEP) + 1) * STEP; rows.push([Math.round(car.time * 1000), ...row(car, car.progress - L * (car.lap - 1))]);
    },
    take: time => done && { time, rows: done }, reset() { lap = -1; rows = []; done = null; },
  };
}

/** As text: only the differences from sample to sample, in base 36, which comes to about twelve bytes a sample. */
export function pack(g) { let a = [0, 0, 0, 0]; return `1|${Math.round(g.time * 1000)}|` + g.rows.map(q => { const t = q.map((v, i) => (v - a[i]).toString(36)).join(','); a = q; return t; }).join(';'); }
export function unpack(text) {
  try { const [v, time, body] = text.split('|'); if (v !== '1') return null; let a = [0, 0, 0, 0]; const rows = body.split(';').map(t => (a = t.split(',').map((x, i) => a[i] + parseInt(x, 36)))); return rows.length > 8 && +time > 0 && rows.every(q => q.length === 4 && q.every(Number.isFinite)) ? { time: +time / 1000, rows } : null; } catch { return null; }
}

/** Keeps the ghosts of the last few circuits; the one not driven for longest makes room. */
export function ghostShelf(store) {
  const list = () => { try { const a = JSON.parse(store.get(INDEX) || '[]'); return Array.isArray(a) ? a.filter(k => typeof k === 'string') : []; } catch { return []; } }, name = k => `randomgp:ghost:${k}`;
  const touch = k => { const a = [k, ...list().filter(q => q !== k)]; for (const old of a.splice(KEEP)) store.del(name(old)); store.set(INDEX, JSON.stringify(a)); };
  return { load(k) { const t = store.get(name(k)); const g = t && unpack(t); if (g) touch(k); return g || null; }, save(k, g) { store.set(name(k), pack(g)); touch(k); }, list };
}

/** Plays a lap back: at(t) is where the ghost is t seconds into the lap, timeAt(s) how long it took to get to s. */
export function createGhost(c, g) {
  const P = c.points, n = P.length, L = c.length, R = [...g.rows, [Math.round(g.time * 1000), Math.round(L * 10), g.rows.at(-1)[2], g.rows.at(-1)[3]]].map(q => [q[0] / 1000, q[1] / 10, q[2] / 50, q[3] / 5000]); for (let i = 1; i < R.length; i++) R[i][1] = Math.max(R[i][1], R[i - 1][1]);
  if (R.length < 9 || R.some(q => q[1] > L + 30) || L - R.at(-2)[1] > 40) return null;      // from a lap of another length: the way circuits are built has changed since
  const find = (v, k) => { let a = 0, b = R.length - 1; while (a < b) { const m = (a + b + 1) >> 1; R[m][k] <= v ? a = m : b = m - 1; } return a; }, sampleAt = s => { let a = 0, b = n - 1; while (a < b) { const m = (a + b + 1) >> 1; P[m].s <= s ? a = m : b = m - 1; } return a; };
  return { time: g.time,
    at(t) {
      const i = find(Math.max(0, t), 0), a = R[Math.max(0, i - 1)], b = R[i], d = R[Math.min(R.length - 1, i + 1)], e = R[Math.min(R.length - 1, i + 2)], dt = d[0] - b[0], f = dt > 0 ? Math.min(1, (t - b[0]) / dt) : 0;
      const curve = k => { const m0 = d[0] > a[0] ? (d[k] - a[k]) / (d[0] - a[0]) * dt : 0, m1 = e[0] > b[0] ? (e[k] - b[k]) / (e[0] - b[0]) * dt : 0, u = f * f, w = u * f; return (2 * w - 3 * u + 1) * b[k] + (w - 2 * u + f) * m0 + (3 * u - 2 * w) * d[k] + (w - u) * m1; };      // a smooth curve through the samples: no change of pace four times a second
      const s = ((curve(1) % L) + L) % L, lat = curve(2), q = sampleAt(s), p = P[q], u = s - p.s, h = p.h + p.k * u, m = p.h + p.k * u / 2, x = p.x + Math.cos(m) * u, y = p.y + Math.sin(m) * u;
      return { x: x - Math.sin(h) * lat, y: y + Math.cos(h) * lat, z: p.z, h: h + curve(3), yaw: 0, v: dt > 0 ? (d[1] - b[1]) / dt : 0, i: q, lat, s, steer: 0, brake: 0, over: t > g.time };
    },
    timeAt(s) { const i = find(s, 1), a = R[i], b = R[Math.min(R.length - 1, i + 1)]; return b[1] > a[1] ? a[0] + (b[0] - a[0]) * Math.min(1, (s - a[1]) / (b[1] - a[1])) : a[0]; } };
}
