// The cameras of the race film. findPlaces() looks for spots beside the road where one can stand: masts behind the barriers, roofs, and
// low ones next to a kerb, each with the part of the lap it can see past everything that is there (lookout.js). createCameras() tells
// where a camera is and what it looks at t seconds into the tape. That depends on nothing but the tape and the time, averaged over a
// moment before and after, so the picture is steady, a film can be wound to any second, and saving it frame by frame gives the same pictures.
// Map coordinates throughout: x, y and height z in metres. No three.js, no DOM.
const FAR = 330, LOW = 165, clamp = (a, lo, hi) => Math.max(lo, Math.min(hi, a)), ease = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); }, wrap = a => Math.atan2(Math.sin(a), Math.cos(a));
export const ROOF = .55;      // how far above the road the middle of a car is: this much of it has to be seen over walls and parapets

export function findPlaces(c, look) {
  const w = c.scenery, P = c.points, n = P.length, L = c.length, list = [], sees = Array.from({ length: n }, () => []), C = 50, bins = new Map(), key = (x, y) => Math.floor(x / C) * 65536 + Math.floor(y / C); for (const p of P) { const k = key(p.x, p.y); bins.has(k) ? bins.get(k).push(p) : bins.set(k, [p]); }
  const near = (x, y, r, fn) => { const m = Math.ceil(r / C); for (let i = -m; i <= m; i++) for (let j = -m; j <= m; j++) for (const p of bins.get(key(x + i * C, y + j * C)) || []) fn(p); };
  /** Clear of every road of the lap, so that nobody drives through the tripod. */
  const beside = (x, y, z, m) => { let ok = true; near(x, y, 50, p => { if (ok && Math.abs(p.z - z) < 9) { const dx = x - p.x, dy = y - p.y, u = dx * Math.cos(p.h) + dy * Math.sin(p.h), o = Math.abs(-dx * Math.sin(p.h) + dy * Math.cos(p.h)); if (Math.abs(u) < 5 && o < p.e + m || p.pit && Math.abs(u) < 5 && Math.abs(-dx * Math.sin(p.h) + dy * Math.cos(p.h) - p.pit.off) < 6.5) ok = false; } }); return ok; };
  const lift = p => p.z + Math.sin(Math.abs(p.bank || 0)) * p.e;
  function add(kind, x, y, z, i, reach, least) {
    const from = [], r2 = reach * reach; near(x, y, reach, p => { if (p.i % 2 || p.tunnel) return; const dx = p.x - x, dy = p.y - y, d2 = dx * dx + dy * dy; if (d2 < r2 && d2 > 9 && look.clear(x, y, z, p.x, p.y, lift(p) + ROOF)) from.push(p.i); }); if (from.length * 2 < least) return false;
    const seen = new Uint8Array(n); for (const j of from) { seen[j] = 1; if (from.length) seen[(j + 1) % n] = 1; } const q = { k: list.length, kind, x, y, z, i, seen }; list.push(q); for (let j = 0; j < n; j++) if (seen[j]) sees[j].push(q); return true;
  }
  const spot = (p, o) => [p.x - Math.sin(p.h) * o, p.y + Math.cos(p.h) * o];
  P.forEach((p, i) => {
    if (p.tunnel || i % 2) return; for (const s of [1, -1]) {
      const wall = (s > 0 ? p.wl : p.wr) || (p.pit ? p.pit.edge : p.e + 6), net = p.pit && Math.sign(p.pit.off) === s ? !p.pit.home : (s > 0 ? p.wl : p.wr) > 0 && !p.bridge && (p.place === 'oval' || p.place === 'city' || p.piece === 0);      // a fence of four and a half metres stands on the wall
      // masts: one as close as there is room, one further back; a flat roof does as well
      if (i % 6 === 0) for (const [outs, ups] of [[[2.4, 4, 6, 9], net ? [6.6, 7.6] : i % 12 ? [3.6, 6] : [6, 3.6]], [[14, 19, 26, 36], [7, 10]]]) for (const out of outs) {
        const [x, y] = spot(p, s * (wall + out)); if (!look.inside(x, y, 12) || !beside(x, y, p.z, 2.6) || w.overhead(x, y) < 7) continue; const top = look.top(x, y), land = w.height(x, y).z, bare = top - land < 1.3, roof = top - land > 3.5 && top - p.z < 26; if (!bare && !roof) continue;
        const z = bare ? Math.max(top + ups[0], p.z + 3.2) : top + 2.4; if (bare && z - top > 15 || look.around(x, y, 2.2) > z - .9 || look.around(x, y, 4.5) > z + 1.5) continue; if (add(roof ? 'roof' : 'mast', x, y, z, i, FAR, 26)) break;
      }
      // low ones: in the grass beyond the kerb where there is some, else behind the wall with the lens just above it, or on top of the wall when a fence stands on it
      if (i % 8 === 0 && !p.pit && !p.bridge) for (const [o, up, on] of [[p.e + 3.1, .8, wall > p.e + 3.9], [wall + 1.1, 1.75, !net && wall <= p.e + 3.9], [wall - .4, 2.3, net]]) { if (!on) continue; const [x, y] = spot(p, s * o), z = lift(p) + up, top = look.top(x, y); if (look.inside(x, y, 12) && top < z - .3 && look.around(x, y, .8) < z + .2 && beside(x, y, p.z, up > 2 ? .2 : 2.5)) add('low', x, y, z, i, up > 2 ? 230 : LOW, 14); }
    } });
  return { list, sees };
}

/**
 * A shot is { kind, who, pair, pack, a, b, ... }: which car it follows, the one that belongs into the picture too (or -1), and when it begins and ends.
 * view(shot, t, out) fills in x, y, z of the camera, tx, ty, tz of what it looks at, angle (how wide it sees, radians across) or tall (degrees
 * from top to bottom) and near. mount(k, t, [ahead, left, up]) is where a point fixed to car k is; film.js knows that exactly.
 */
export function createCameras(tape, look, { mount = null } = {}) {
  const c = tape.c, P = c.points, n = P.length, o = {}, A = {}, B = {}, D = {};
  /** Where a car is, averaged over w seconds on either side. */
  function calm(k, t, w, out, m = 4) {
    let sum = 0; out.x = out.y = out.z = out.v = 0; let co = 0, si = 0; for (let j = -m; j <= m; j++) { if (!tape.spot(k, t + w * j / m, o)) continue; const g = 1 - Math.abs(j) / (m + 1); sum += g; out.x += o.x * g; out.y += o.y * g; out.z += o.z * g; out.v += o.v * g; co += Math.cos(o.h) * g; si += Math.sin(o.h) * g; }
    if (!sum) return false; for (const q of ['x', 'y', 'z', 'v']) out[q] /= sum; out.h = Math.atan2(si, co); return true;
  }
  mount ||= (k, t, [u, l, up]) => { if (!tape.spot(k, t, D)) return null; const h = D.h + D.yaw, co = Math.cos(h), si = Math.sin(h); return [D.x + co * u - si * l, D.y + si * u + co * l, D.z + .16 + up]; };
  const last = new Map();
  /** The car itself, or where it was last seen: a wreck is taken away while the camera still looks. */
  const follow = (k, t, w, out) => { if (calm(k, t, w, out)) { last.set(k, { ...out }); return out; } const e = tape.cast[k].end / 20; if (t > e && calm(k, e - .1, .1, out)) return out; return Object.assign(out, last.get(k) || { x: P[0].x, y: P[0].y, z: P[0].z, v: 0, h: P[0].h }); };
  /** How much the second car matters: fully up to 30 m away, not at all from 62 m. */
  const bond = (a, b) => 1 - ease(30, 62, Math.hypot(a.x - b.x, a.y - b.y));
  /** What a standing camera has to get into the picture at that moment: the middle of it and how wide it is, seen from (x, y). */
  function subject(shot, t, w, out) {
    follow(shot.who, t, w, A); let x = A.x + Math.cos(A.h) * Math.min(1.6, A.v * .03), y = A.y + Math.sin(A.h) * Math.min(1.6, A.v * .03), z = A.z, wide = 0;
    if (shot.pack?.length) { let m = 1; for (const k of shot.pack) { if (k === shot.who || !calm(k, t, w, B, 2)) continue; const g = 1 - ease(45, 95, Math.hypot(A.x - B.x, A.y - B.y)); x += (B.x - A.x) * g / (shot.pack.length + 1); y += (B.y - A.y) * g / (shot.pack.length + 1); z += (B.z - A.z) * g / (shot.pack.length + 1); m += g; wide = Math.max(wide, Math.hypot(B.x - A.x, B.y - A.y) * g); } }
    else if (shot.pair >= 0 && calm(shot.pair, t, w, B)) { const g = bond(A, B) * .5; x += (B.x - A.x) * g; y += (B.y - A.y) * g; z += (B.z - A.z) * g; wide = Math.hypot(B.x - A.x, B.y - A.y) * g * 2; out.bx = B.x; out.by = B.y; }
    out.x = x; out.y = y; out.z = z; out.wide = wide; out.h = A.h; out.v = A.v; out.ax = A.x; out.ay = A.y; out.az = A.z; return out;
  }
  const Q = {}, Z = {};
  /** The zoom: changes slowly, because it is the mean of what would be right over two seconds. */
  function zoom(shot, t, x, y, z, size) {
    let sum = 0; for (const d of [-1, -.5, 0, .5, 1]) { subject(shot, clamp(t + d, shot.a, shot.b), .05, Z); const dx = Z.x - x, dy = Z.y - y, r = Math.max(4, Math.hypot(dx, dy, Z.z - z)), side = Math.abs(-dx * Math.sin(Z.h) + dy * Math.cos(Z.h)) / r, need = size + Z.wide * Math.max(.3, side) * 1.05; sum += 2 * Math.atan(need / 2 / r); } return sum / 5;
  }
  /** Keeps a camera that drives along on its own side of the walls, and out of the roof of a tunnel. */
  function within(k, t, out) { if (!tape.spot(k, t, D)) return; let bi = D.i, bd = 1e9; for (let j = -8; j <= 8; j++) { const i = (D.i + j + n) % n, d = (P[i].x - out.x) ** 2 + (P[i].y - out.y) ** 2; if (d < bd) { bd = d; bi = i; } } const p = P[bi], lat = -(out.x - p.x) * Math.sin(p.h) + (out.y - p.y) * Math.cos(p.h), hi = p.wl ? p.wl - .5 : p.pit ? p.pit.b - .5 : 99, lo = p.wr ? .5 - p.wr : p.pit ? .5 - p.pit.b : -99, m = clamp(lat, lo, hi) - lat; out.x -= Math.sin(p.h) * m; out.y += Math.cos(p.h) * m; if (p.tunnel) out.z = Math.min(out.z, p.z + 5); out.z = Math.max(out.z, p.z + .7 + Math.abs(Math.tan(p.bank || 0) * lat) * .5); }

  /** Whatever else is in the picture, the car it is about stays inside it: turns the camera back towards it as far as needed. */
  function keep(s, t, out) {
    follow(s.who, t, .05, B); const dx = B.x - out.x, dy = B.y - out.y, dz = B.z + .5 - out.z, r = Math.hypot(dx, dy) || 1, ux = out.tx - out.x, uy = out.ty - out.y, uz = out.tz - out.z, l = Math.hypot(ux, uy) || 1, own = Math.atan(3.4 / Math.hypot(r, dz)), pull = (off, half) => { const room = Math.max(0, half * .94 - own); return off > room ? off - room : off < -room ? off + room : 0; };
    const across = Math.atan2(uy, ux), tilt = Math.atan2(uz, l), a = across + pull(wrap(Math.atan2(dy, dx) - across), out.angle / 2), e = tilt + pull(Math.atan2(dz, r) - tilt, Math.atan(Math.tan(out.angle / 2) / 1.78)); out.tx = out.x + Math.cos(a) * l; out.ty = out.y + Math.sin(a) * l; out.tz = out.z + Math.tan(e) * l; }

  const VIEW = {
    place(s, t, out) { const q = s.place, low = q.kind === 'low'; subject(s, t, low ? .42 : .2, Q); Object.assign(out, { x: q.x, y: q.y, z: q.z, tx: Q.x, ty: Q.y, tz: Q.z + .6, angle: clamp(zoom(s, t, q.x, q.y, q.z, low ? 11 : 13), low ? .34 : .075, low ? 1.1 : .98) }); out.near = clamp(Math.hypot(Q.x - q.x, Q.y - q.y) * .03, low ? .25 : .5, 4); keep(s, t, out); },
    // a crane before the start line, looking back at the grid and sinking slowly while the cars wait
    grid(s, t, out) { const f = ease(s.a - 1, s.b + 1, t), q = s.place; Object.assign(out, { x: q.x, y: q.y, z: q.z + 3.2 * (1 - f), tx: q.tx, ty: q.ty, tz: q.tz, tall: 30, near: .5 }); },
    // behind the last row, over the cars to the five red lights
    lights(s, t, out) { const f = (t - s.a) / Math.max(1, s.b - s.a) * 5, q = s.place; Object.assign(out, { x: q.x + Math.cos(q.h) * f, y: q.y + Math.sin(q.h) * f, z: q.z, tx: q.tx, ty: q.ty, tz: q.tz, tall: q.tall, near: .5 }); },
    // over the wall of the pit lane, at the box where the crew waits
    pit(s, t, out) { const q = s.place; subject(s, t, .35, Q); const r = Math.max(5, Math.hypot(Q.x - q.x, Q.y - q.y)); Object.assign(out, { x: q.x, y: q.y, z: q.z, tx: Q.x, ty: Q.y, tz: Q.z + .7, angle: clamp(2 * Math.atan(5.5 / r), .3, 1.15), near: .3 }); keep(s, t, out); },
    heli(s, t, out) { const turn = s.turn + (t - s.a) * s.drift; follow(s.who, t, 1.5, A); const x = A.x + Math.cos(turn) * s.out, y = A.y + Math.sin(turn) * s.out, z = A.z + s.up; subject(s, t, .7, Q); Object.assign(out, { x, y, z, tx: Q.x, ty: Q.y, tz: Q.z, angle: clamp(zoom(s, t, x, y, z, s.pair >= 0 ? 40 : 58), .3, .95), near: 4 }); keep(s, t, out); },
    chase(s, t, out) { calm(s.who, t - .16, .3, B); const h = B.h; follow(s.who, t, .06, A); const back = 8.8 + A.v * .03; calm(s.who, t, .3, B); Object.assign(out, { x: A.x - Math.cos(h) * back, y: A.y - Math.sin(h) * back, z: B.z + 2.9, tx: A.x + Math.cos(A.h) * 9, ty: A.y + Math.sin(A.h) * 9, tz: B.z + 1.1, tall: 50, near: .4 }); climb(s, t, -back, 9, out); within(s.who, t, out); },
    // just ahead of the car, looking back at it and at whoever comes behind
    front(s, t, out) { calm(s.who, t + .12, .3, B); const h = B.h; follow(s.who, t, .06, A); const ahead = 7.6 + A.v * .02; calm(s.who, t, .3, B); Object.assign(out, { x: A.x + Math.cos(h) * ahead + Math.sin(h) * 1.7, y: A.y + Math.sin(h) * ahead - Math.cos(h) * 1.7, z: B.z + 1.9, tx: A.x - Math.cos(A.h) * 4, ty: A.y - Math.sin(A.h) * 4, tz: B.z + .9, tall: 44, near: .4 }); climb(s, t, ahead, -4, out); within(s.who, t, out); },
    board(s, t, out) { ride(s, t, out, [-.25, 0, 1.27], [14, 0, .1], 58); }, back(s, t, out) { ride(s, t, out, [-.9, 0, 1.3], [-14, 0, .25], 50); },
  };
  /** Cameras on a slope: up and down with the road under them, not with the car's own height. */
  function climb(s, t, u, v, out) { const d = tape.spot(s.who, t, D) && P[D.i]; if (!d) return; const g = (P[(D.i + 3) % n].z - P[(D.i + n - 3) % n].z) / 24; out.z += g * u * .9; out.tz += g * v * .9; }
  function ride(s, t, out, at, to, tall) { const a = mount(s.who, t, at), b = [0, 0, 0]; if (!a) return VIEW.chase(s, t, out); for (const d of [-.12, -.06, 0, .06, .12]) { const q = mount(s.who, t + d, to), r = mount(s.who, t + d, at) || a; if (q) for (let j = 0; j < 3; j++) b[j] += (q[j] - r[j]) / 5; } Object.assign(out, { x: a[0], y: a[1], z: a[2], tx: a[0] + b[0], ty: a[1] + b[1], tz: a[2] + b[2], tall, near: .12 }); }
  return { calm, subject, view(shot, t, out = {}) { out.angle = out.tall = 0; VIEW[shot.kind](shot, t, out); return out; } };
}
