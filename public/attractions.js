// Things worth a detour, found beside rural circuits: a funfair with a working coaster and big wheel (Suzuka), a race-weekend
// campsite, a hedge maze, tulips and windmills, a radio telescope, a balloon meet, a drive-in cinema, a dinosaur park...
// Local axes as in landmarks.js: x along the front, y up, +z the front. Sizes match PLOTS in town.js.
import * as THREE from 'three';
import { merge } from './props.js';

export const TAU = Math.PI * 2, B = (x, y, z) => new THREE.BoxGeometry(x, y, z), cyl = (a, b, h, n = 12) => new THREE.CylinderGeometry(a, b, h, n), cone = (r, h, n = 12) => new THREE.ConeGeometry(r, h, n), ball = (r, a = 12, b = 8) => new THREE.SphereGeometry(r, a, b), ring = (r, t, n = 40, arc = TAU) => new THREE.TorusGeometry(r, t, 6, n, arc);
export const WHITE = 0xf4f3ec, STEEL = 0xc3cac9, DARK = 0x3a4543, WOOD = 0x7a5a3c, HEDGE = 0x4f7a45, HUES = [0xe23a0f, 0xf4c02e, 0x2f9fbd, 0x3f9d5b, 0xd9559a, 0x7a55b5];
export const tree = (p, x, z, s = 1) => p.push([cyl(.2 * s, .32 * s, 2.6 * s, 6), 0x7a6046, x, 1.3 * s, z], [new THREE.IcosahedronGeometry(2 * s, 1), 0x6f9a55, x, 3.8 * s, z]);
/** A bar between two points. */
export const bar = (p, a, b, t, color) => { const d = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]), g = cyl(t, t, d, 6), q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), new THREE.Vector3((b[0] - a[0]) / d, (b[1] - a[1]) / d, (b[2] - a[2]) / d)); g.applyQuaternion(q); p.push([g, color, (a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2]); };
/** Canvas roof in stripes. */
export const bigTop = (p, x, y, z, r, h, a, b, n = 16) => { for (let i = 0; i < n; i++) p.push([new THREE.ConeGeometry(r, h, 1, 1, true, i * TAU / n, TAU / n), i % 2 ? a : b, x, y + h / 2, z]); };
export const gable = (w, h, d) => { const s = new THREE.Shape(); s.moveTo(-w / 2, 0); s.lineTo(w / 2, 0); s.lineTo(0, h); s.closePath(); const g = new THREE.ExtrudeGeometry(s, { depth: d, bevelEnabled: false }); g.translate(0, 0, -d / 2); return g; };

// ---- funfair layout, shared by the fixed parts and the rides
const WHEEL = { x: -52, z: -20, y: 27, r: 23, n: 18 }, CAROUSEL = { x: -14, z: 26 }, DROP = { x: 66, z: 30, h: 40 }, SHIP = { x: 34, z: 32, y: 13 };
/** What a coaster has to know about its own line, whoever draws it. `pts` are evenly spaced points of a closed curve (y up) and `speed(i)` is how
 *  fast a train passes sample i. Each sample's "up" is the push a rider feels, so bends bank by themselves, and with `loops` the track may turn
 *  upside down. Without loops only the sideways push counts, up to a lean of `lean`, or trains would roll over on every steep crest. */
export function trackOf(pts, speed, { loops = false, lean = 1.1, soft = 6 } = {}) {
  const N = pts.length, at = i => pts[(i % N + N) % N], up = [], tan = []; let len = 0; for (let i = 0; i < N; i++) len += pts[i].distanceTo(at(i + 1)); const ds = len / N;
  for (let i = 0; i < N; i++) { const a = at(i - 2), b = pts[i], d = at(i + 2), push = a.clone().add(d).addScaledVector(b, -2).multiplyScalar(speed(i) ** 2 / (4 * ds * ds)); if (!loops) { push.y = 0; push.clampLength(0, 9.8 * Math.tan(lean)); } tan.push(d.clone().sub(a).normalize()); up.push(push.add(new THREE.Vector3(0, 9.8, 0))); }
  for (let k = 0; k < soft; k++) { const o = up.map(v => v.clone()); up.forEach((v, i) => v.addScaledVector(o[(i + N - 1) % N], .5).addScaledVector(o[(i + 1) % N], .5).multiplyScalar(.5)); }
  up.forEach((v, i) => v.addScaledVector(tan[i], -v.dot(tan[i])).normalize()); return { pts, up, tan, out: tan.map((t, i) => t.clone().cross(up[i]).normalize()), speed, N, len, ds };
}
/** Speed that height alone gives: what was won going down from `top`, less what the wheels take. */
export const falling = (y, top, keep = .72, least = 9) => Math.sqrt(Math.max(least, 19.6 * (top - y) * keep));
/** A timetable for one lap from a stop at sample 0. Trains that share it and set off evenly apart can never meet. `at(t)` is the way covered. */
export function timetable({ N, ds }, speed, { wait = 8, gain = 9.8, brake = 7, stops = [0] } = {}) {
  const v = Array.from({ length: N + 1 }, (_, i) => (stops.includes(i % N) ? 0 : Math.max(.5, speed(i)))), T = [0], hold = []; for (let i = 1; i <= N; i++) v[i] = Math.min(v[i], Math.sqrt(v[i - 1] ** 2 + 2 * gain * ds)); for (let i = N; i > 0; i--) v[i - 1] = Math.min(v[i - 1], Math.sqrt(v[i] ** 2 + 2 * brake * ds));
  for (let i = 0; i < N; i++) { hold.push(T[i] + (stops.includes(i) ? wait : 0)); T.push(hold[i] + 2 * ds / (v[i] + v[i + 1])); }
  return { total: T[N], v, at(t) { t = (t % T[N] + T[N]) % T[N]; let a = 0, b = N; while (b - a > 1) { const k = (a + b) >> 1; T[k] <= t ? a = k : b = k; } const u = Math.max(0, t - hold[a]), g = (v[a + 1] ** 2 - v[a] ** 2) / (2 * ds); return a * ds + v[a] * u + g * u * u / 2; } };
}
const mX = new THREE.Vector3(), mY = new THREE.Vector3(), mZ = new THREE.Vector3(), basis = new THREE.Matrix4();
/** Put an object on the track, d metres along it and `lift` above the rails, facing the way it goes (kits face +z). */
export function ride(T, d, o, lift = 0) {
  const f = ((d / T.ds) % T.N + T.N) % T.N, i = Math.min(T.N - 1, Math.floor(f)), j = (i + 1) % T.N, k = f - i; mZ.copy(T.tan[i]).lerp(T.tan[j], k).normalize(); mY.copy(T.up[i]).lerp(T.up[j], k); mX.crossVectors(mY, mZ).normalize(); mY.crossVectors(mZ, mX);
  o.position.copy(T.pts[i]).lerp(T.pts[j], k).addScaledVector(mY, lift); o.quaternion.setFromRotationMatrix(basis.makeBasis(mX, mY, mZ)); return o;
}
/** The funfair's own coaster, with its loop. */
const fair = (() => {
  const loop = Array.from({ length: 9 }, (_, i) => { const a = -Math.PI / 2 + i * TAU / 8; return [22 + 9.5 * Math.cos(a), 12.4 + 9.6 * Math.sin(a), 6 - i * .75]; });
  const knots = [[-22, 3, 8], [-6, 2.6, 7], [8, 2.6, 6.5], ...loop, [38, 3, 0], [56, 6, -4], [68, 13, -16], [64, 17, -30], [50, 12, -38], [34, 5, -34], [18, 11, -27], [2, 6, -30], [-12, 13, -38], [-22, 25, -40], [-29, 33, -32], [-27, 31, -20], [-21, 14, -13], [-8, 5, -10], [8, 9, -14], [22, 12, -17], [34, 9, -14], [38, 7, -20], [28, 6, -22], [6, 5, -20], [-14, 4, -4], [-27, 3.6, 0], [-29, 3.2, 6]].map(q => new THREE.Vector3(...q));
  const N = 420, pts = new THREE.CatmullRomCurve3(knots, true, 'centripetal').getSpacedPoints(N).slice(0, N); return trackOf(pts, i => falling(pts[(i + N) % N].y, 33.4), { loops: true });
})();

export const SIGHTS = {
  funfair() {
    const p = [[B(150, .06, 4), 0xe5d8bd, 0, .05, 42], [B(4, .06, 40), 0xe5d8bd, 6, .05, 24], [B(58, .06, 4), 0xe5d8bd, -46, .05, 10]], { pts, out, up, N } = fair;
    // coaster: two rails, a spine, ties and columns down to the ground wherever nothing passes below
    const line = (o, h) => new THREE.CatmullRomCurve3(pts.filter((_, i) => i % 3 === 0).map((q, i) => q.clone().addScaledVector(out[i * 3], o).addScaledVector(up[i * 3], h)), true);
    for (const s of [-.65, .65]) p.push([new THREE.TubeGeometry(line(s, 0), 420, .13, 5, true), 0xe23a0f]); p.push([new THREE.TubeGeometry(line(0, -.7), 300, .28, 6, true), WHITE]);
    for (let i = 0; i < N; i += 3) { const q = pts[i], k = q.clone().addScaledVector(up[i], -.7); for (const s of [-.65, .65]) { const e = q.clone().addScaledVector(out[i], s); bar(p, k.toArray(), e.toArray(), .07, 0xe23a0f); } }
    for (let i = 0; i < N; i += 9) { const q = pts[i]; if (up[i].y < .45 || q.y < 1.6 || pts.some((o, j) => o.y < q.y - 2 && Math.hypot(o.x - q.x, o.z - q.z) < 2.4)) continue; bar(p, [q.x, 0, q.z], [q.x, q.y - .8, q.z], .26, WHITE); if (q.y > 12) for (const s of [-1, 1]) bar(p, [q.x + out[i].x * s * q.y * .22, 0, q.z + out[i].z * s * q.y * .22], [q.x, q.y - 2, q.z], .16, WHITE); }
    p.push([B(20, 1.6, 5), 0xd8cdb4, -14, .8, 11.5], [B(22, .4, 9), 0x2f9fbd, -14, 7.6, 9.6]); for (const x of [-23, -5]) p.push([B(.4, 6.8, .4), WHITE, x, 4, 13]);
    // big wheel legs, boarding deck
    for (const s of [1, -1]) for (const x of [-11, 11]) bar(p, [WHEEL.x + x, 0, WHEEL.z + s * 4.6], [WHEEL.x, WHEEL.y, WHEEL.z + s * 1.9], .5, WHITE); p.push([B(16, 1, 9), 0x7b8785, WHEEL.x, .5, WHEEL.z]);
    // drop tower, ship frame, carousel base
    p.push([B(2.2, DROP.h, 2.2), 0x35507a, DROP.x, DROP.h / 2, DROP.z], [cyl(4.6, 4.6, .6, 20), 0x7b8785, DROP.x, .3, DROP.z], [cone(2.6, 4, 8), 0xf4c02e, DROP.x, DROP.h + 2, DROP.z]); for (let i = 1; i < 9; i++) p.push([B(2.5, .5, 2.5), i % 2 ? 0xf4c02e : 0xe23a0f, DROP.x, i * 4.4, DROP.z]);
    for (const s of [1, -1]) for (const x of [-6, 6]) bar(p, [SHIP.x + x, 0, SHIP.z + s * 3.4], [SHIP.x, SHIP.y, SHIP.z + s * 2.6], .32, 0xf4c02e); p.push([cyl(.3, .3, 5.4, 8), DARK, SHIP.x, SHIP.y, SHIP.z, Math.PI / 2], [cyl(8.4, 8.8, .6, 28), 0xe8d9b0, CAROUSEL.x, .3, CAROUSEL.z]);
    // circus tent, stalls, gate, lamps, balloons
    p.push([cyl(12, 12, 4.6, 24), 0xf4e6c8, 58, 2.3, 8]); bigTop(p, 58, 4.6, 8, 13.4, 8, 0xe23a0f, WHITE, 20); p.push([cyl(.12, .12, 4, 5), DARK, 58, 14, 8], [B(2.4, 1.2, .08), 0xf4c02e, 59.2, 15.2, 8]);
    for (let i = 0; i < 9; i++) { const x = -70 + i * 8.4; if (x > -8) continue; p.push([B(5, 2.6, 3.4), WHITE, x, 1.3, 36], [B(4.4, 1, .2), 0x5a3a24, x, 1.7, 37.7]); for (let k = 0; k < 6; k++) p.push([B(.92, .14, 4.8), k % 2 ? WHITE : HUES[i % 6], x - 2.3 + k * .92, 3, 36.5, .18]); }
    for (const x of [-1.5, 13.5]) p.push([cyl(1.8, 2, 9, 12), HUES[5], x, 4.5, 45], [cone(2.6, 5, 12), 0xf4c02e, x, 11.5, 45]); p.push([ring(7.5, .8, 24, Math.PI), 0xd9559a, 6, 6.4, 45], [B(11, 2, .5), WHITE, 6, 9, 45.2]); for (let i = 0; i < 13; i++) for (const y of [7.8, 10.2]) p.push([ball(.2, 6, 5), HUES[i % 6], .2 + i * .97, y, 45.2]);
    for (let i = -8; i <= 8; i++) { if (Math.abs(i * 8.6 - 6) < 9) continue; p.push([B(8.5, .1, .1), DARK, i * 8.6, 1.5, 46.6], [B(8.5, .1, .1), DARK, i * 8.6, .7, 46.6], [cyl(.09, .09, 5, 6), DARK, i * 8.6, 2.5, 40.2], [ball(.36, 8, 6), 0xfff2c0, i * 8.6, 5.2, 40.2]); }
    for (const [x, z] of [[-70, 12], [-62, 22], [-40, 20], [-32, 30], [46, 24], [70, -40], [-70, -42], [-34, -44], [72, 12], [22, 40]]) tree(p, x, z, .9 + (x & 3) * .1); return merge(p);
  },
  campsite() {
    const p = [[B(94, .05, 4), 0xc9b88f, 0, .08, 0], [B(4, .05, 62), 0xc9b88f, 0, .08, 0]]; let k = 0;
    for (let i = 0; i < 11; i++) for (let j = 0; j < 6; j++) { const x = -43 + i * 8.6 + (j % 2) * 1.6, z = [-27, -18, -8, 8, 18, 27][j]; k = (k * 37 + 11 + i + j * 5) % 101; if (Math.abs(x) < 5 || k % 9 === 0) continue; const c = HUES[k % 6], a = (k % 7) * .12 - .36;
      if (k % 5 === 0) p.push([B(6.4, 2.5, 2.4), WHITE, x, 1.6, z, 0, a], [B(6.45, .35, 2.44), c, x, 1.3, z, 0, a], [B(3.4, .08, 2), c, x, 2.6, z + 2.1, .15, a]); else if (k % 5 < 3) p.push([gable(3, 2, 4), c, x, .05, z, 0, a], [B(4.2, 1.3, 1.9), [0xf2f3ef, 0x23292b, 0x2b4f86][k % 3], x + .4, .85, z + 3.8, 0, 0]); else p.push([new THREE.SphereGeometry(1.9, 12, 6, 0, TAU, 0, Math.PI / 2), c, x, .05, z], [new THREE.SphereGeometry(1.3, 10, 5, 0, TAU, 0, Math.PI / 2), WHITE, x + 3, .05, z + 1]);
      if (k % 4 === 1) p.push([cyl(.05, .05, 7, 5), DARK, x - 2, 3.5, z], [B(2.2, 1.3, .05), HUES[(k + 2) % 6], x - .9, 6.2, z]); }
    p.push([B(10, .8, 7), DARK, -6, .4, -30.5], [B(10, .4, 7.4), 0x2f3638, -6, 6.6, -30.5], [B(9, 4.6, .3), 0x2f9fbd, -6, 3.6, -33.6]); for (const x of [-10.8, -1.2]) p.push([B(.4, 6.4, .4), STEEL, x, 3.4, -27.2]);
    p.push([cone(1, 1.8, 6), 0xf08a24, 6, .9, -4.6], [cyl(1.6, 1.7, .4, 12), 0x8d8f86, 6, .2, -4.6]); for (let i = 0; i < 6; i++) p.push([cyl(.28, .28, 2, 6), WOOD, 6 + Math.cos(i * 1.05) * 3, .3, -4.6 + Math.sin(i * 1.05) * 3, 0, -i * 1.05, Math.PI / 2]); return merge(p);
  },
  manor() {
    const p = [[B(92, .06, 5), 0xe2d3ab, 0, .06, -12], [B(5, .06, 50), 0xe2d3ab, 0, .06, 12]], s = 0xd9c9a2, roof = 0x586673; p.push([B(40, 11, 13), s, 0, 5.5, -28], [B(12, 13, 15), s, 0, 6.5, -28], [gable(12, 4, 15.4), s, 0, 13, -28]);
    for (const x of [-20, 20]) p.push([B(10, 12, 16), s, x, 6, -28], [new THREE.ConeGeometry(9, 6, 4).rotateY(Math.PI / 4), roof, x, 15, -28]); p.push([B(41, 2.4, 9), roof, 0, 12, -28]); for (const x of [-13, -8, 8, 13]) p.push([B(1.2, 4, 1.2), 0xb5684a, x, 14.6, -28]);
    for (let i = -10; i <= 10; i++) if (Math.abs(i) > 2) for (const y of [2.8, 7.6]) p.push([B(1.2, 2.6, .2), 0x33525c, i * 2.2, y, Math.abs(i) > 6 ? -19.9 : -21.4]); for (const x of [-4.5, -1.5, 1.5, 4.5]) p.push([cyl(.5, .55, 11, 10), WHITE, x, 5.5, -19.4]); p.push([B(12, .8, 3), WHITE, 0, 11.2, -19.4]);
    // the maze: walls of a real one, carved from a grid by a depth-first walk
    const M = 9, G = 4.1, X = -27, Z = 15, seen = new Set(['0,0']), open = new Set(), todo = [[0, 0]]; let q = 7; const rnd = () => (q = q * 16807 % 2147483647) / 2147483647; while (todo.length) { const [i, j] = todo.at(-1), next = [[1, 0], [-1, 0], [0, 1], [0, -1]].filter(([a, b]) => i + a >= 0 && j + b >= 0 && i + a < M && j + b < M && !seen.has(`${i + a},${j + b}`)); if (!next.length) { todo.pop(); continue; } const [a, b] = next[Math.floor(rnd() * next.length)]; open.add(`${2 * i + a},${2 * j + b}`); seen.add(`${i + a},${j + b}`); todo.push([i + a, j + b]); }
    for (let i = 0; i < M; i++) for (let j = 0; j < M; j++) { const x = X + (i - 4) * G, z = Z + (j - 4) * G; if (!open.has(`${2 * i + 1},${2 * j}`) && !(i === M - 1 && j === 4)) p.push([B(1.1, 2.5, G + 1.1), HEDGE, x + G / 2, 1.25, z]); if (!open.has(`${2 * i},${2 * j + 1}`)) p.push([B(G + 1.1, 2.5, 1.1), HEDGE, x, 1.25, z + G / 2]); if (!i) p.push([B(1.1, 2.5, G + 1.1), HEDGE, x - G / 2, 1.25, z]); if (!j) p.push([B(G + 1.1, 2.5, 1.1), HEDGE, x, 1.25, z - G / 2]); }
    // parterre and fountain
    p.push([cyl(5, 5.2, .8, 28), STEEL, 26, .4, 15], [cyl(4.5, 4.5, .84, 28), 0x5cb7c8, 26, .42, 15], [cyl(.4, .7, 3, 10), WHITE, 26, 1.8, 15], [cyl(1.8, .5, .5, 16), WHITE, 26, 3.4, 15]); for (const sx of [1, -1]) for (const sz of [1, -1]) { p.push([B(13, .7, 12), HEDGE, 26 + sx * 11, .35, 15 + sz * 10], [B(11, .9, 10), [0xd9559a, 0xf4c02e][sx * sz > 0 ? 0 : 1], 26 + sx * 11, .4, 15 + sz * 10], [cone(1.5, 5, 8), HEDGE, 26 + sx * 11, 2.6, 15 + sz * 10]); } for (let i = 0; i < 6; i++) for (const x of [-4.4, 4.4]) p.push([cone(1.1, 6.5, 8), 0x3f6a40, x, 3.2, -6 + i * 8]); return merge(p);
  },
  mills() {
    const p = [], hue = [0xe23a0f, 0xf4c02e, 0xd9559a, 0xf4f3ec, 0x7a55b5, 0xf08a24, 0xe23a0f, 0xf4c02e]; for (let i = 0; i < 16; i++) p.push([B(94, .5, 2.2), hue[i % 8], 0, .2, -5 + i * 2.35], [B(94, .3, .8), 0x5d8a48, 0, .1, -3.6 + i * 2.35]); p.push([B(96, .12, 6), 0x5cb7c8, 0, .06, -11]);
    for (const x of [-28, 26]) { p.push([cyl(3.4, 5, 14, 8), 0x8a5b3f, x, 9, -22], [cyl(5.2, 5.6, 2.6, 8), 0xb5684a, x, 1.3, -22], [cyl(7, 7, .3, 16), WOOD, x, 5, -22], [ball(3.6, 10, 6), DARK, x, 16.4, -22], [B(1.6, 2.6, .3), 0x3f6a40, x, 1.4, -16.6]); for (let i = 0; i < 12; i++) p.push([B(.12, 1, .12), WHITE, x + Math.cos(i * TAU / 12) * 6.8, 5.6, -22 + Math.sin(i * TAU / 12) * 6.8]); }
    p.push([B(11, 4, 7), 0xb5684a, 0, 2, -24], [gable(12, 4, 7.6), 0x4d5f73, 0, 4, -24]); tree(p, 10, -28); tree(p, -10, -27, .8); return merge(p);
  },
  telescope() {
    const p = [[ring(11, .5, 40), STEEL, 0, .5, 0, Math.PI / 2], [B(16, 5, 8), 0xb5684a, 18, 2.5, 19], [B(17, .5, 9), WHITE, 18, 5.2, 19]]; for (let i = 0; i < 5; i++) p.push([B(2, 1.6, .2), 0x33525c, 12 + i * 3, 3, 23.1]); p.push([cyl(2.2, 2.2, .8, 14), WHITE, -18, 1.6, 19, .7], [cyl(.2, .3, 1.8, 6), DARK, -18, .8, 19]); return merge(p);
  },
  drivein() {
    const p = [[B(80, .06, 58), 0x8f9187, 0, .05, 0], [B(38, 17, 1), DARK, 0, 12.5, -27], [B(35.6, 14.8, .3), 0xf7f5ee, 0, 12.6, -26.3]]; for (const x of [-15, -5, 5, 15]) { bar(p, [x, 0, -27], [x, 14, -27], .4, DARK); bar(p, [x, 0, -32.5], [x, 12, -27.6], .25, DARK); }
    // the picture on the screen: two cars and a setting sun
    p.push([B(35.6, 5, .1), 0x3a3350, 0, 7.7, -26.08], [B(35.6, 9.8, .1), 0xf08a24, 0, 15.1, -26.1], [cyl(3.4, 3.4, .1, 28), 0xffe08a, 6, 11.8, -26, Math.PI / 2], [B(35.6, 3.6, .1), 0x3a3350, 0, 8.4, -25.95], [B(9, 1.3, .1), 0xe23a0f, -5, 8.6, -25.85], [B(3.6, 1.2, .1), 0xe23a0f, -5.4, 9.7, -25.85]); for (const x of [-8, -2]) p.push([cyl(1, 1, .1, 14), 0x171c1e, x, 8, -25.78, Math.PI / 2]);
    for (let j = 0; j < 5; j++) for (let i = -6; i <= 6; i++) { const x = i * 5.6, z = -9 + j * 7.4; if (Math.abs(i) < 1 || (i * 7 + j * 5 + 90) % 8 === 0 || (j === 4 && Math.abs(i) < 3)) continue; const c = [0xf2f3ef, 0xe23a0f, 0x2b4f86, 0x5cb7c8, 0xf4c02e, 0x39584a][(i * 5 + j * 3 + 60) % 6]; p.push([B(1.9, .8, 4.4), c, x, .75, z], [B(1.7, .7, 2.1), 0x33525c, x, 1.45, z + .3], [B(1.72, .12, 1.8), c, x, 1.82, z + .3], [cyl(.06, .06, 1.4, 5), STEEL, x + 2.6, .7, z]); }
    p.push([B(11, 3.6, 6), WHITE, 0, 1.8, 20.5], [B(12.4, .5, 7.4), 0xe23a0f, 0, 3.9, 20.5], [B(8, 1.8, .3), 0xf4c02e, 0, 5.2, 23], [cyl(.3, .3, 9, 6), DARK, 34, 4.5, 26], [B(8, 3.4, .5), 0xe23a0f, 34, 9, 26], [B(7.2, 2.6, .6), 0xfff2c0, 34, 9, 26]); return merge(p);
  },
  dinos() {
    const p = [], tube = (pts, rad, color, n = 26) => { const cv = new THREE.CatmullRomCurve3(pts.map(q => new THREE.Vector3(...q))), g = new THREE.TubeGeometry(cv, n, 1, 10), a = g.attributes.position, m = pts.length - 1; for (let i = 0; i < a.count; i++) { const k = Math.floor(i / 11), t = k / n, o = cv.getPointAt(t), f = Math.min(m - .001, t * m), j = Math.floor(f), r = rad[j] + (rad[j + 1] - rad[j]) * (f - j); a.setXYZ(i, o.x + (a.getX(i) - o.x) * r, o.y + (a.getY(i) - o.y) * r, o.z + (a.getZ(i) - o.z) * r); } g.computeVertexNormals(); p.push([g, color]); };
    const G1 = 0x7f9464, G2 = 0xb07a4a; tube([[-27, 1, -8], [-20, 3, -9], [-13, 6, -8], [-7, 7.4, -7], [-1, 8, -6], [3, 11, -5], [6, 16, -4], [9, 20, -3]], [.15, .6, 1.6, 3, 2.7, 1.5, 1, .7], G1); p.push([ball(1.1), G1, 9.6, 20.4, -2.8], [B(2.2, .9, 1.2), G1, 11, 20.1, -2.6], [ball(.2, 6, 5), DARK, 10, 21, -1.9]); for (const [x, z] of [[-10, -10], [-9.5, -5], [-2, -8.6], [-1.6, -3.6]]) p.push([cyl(1, .8, 6.6, 10), G1, x, 3.2, z]);
    tube([[2, .8, 14], [7, 2, 13], [12, 4, 12], [17, 4.4, 12], [21, 3, 12], [24, 2, 12]], [.12, .6, 2, 2.1, 1, .4], G2); for (const [x, z] of [[11, 10.6], [11, 13.4], [18, 10.8], [18, 13.2]]) p.push([cyl(.6, .5, 3, 8), G2, x, 1.4, z]); for (let i = 0; i < 8; i++) for (const s of [-.45, .45]) { const h = 2.6 - Math.abs(i - 4) * .4; p.push([new THREE.ConeGeometry(h * .62, h * 1.5, 4), 0xe0a030, 7.4 + i * 1.75, [3.4, 4.6, 5.6, 6.5, 6.8, 6.5, 5.4, 4.2][i] + h * .4, 12 + s, 0, 0, 0]); }
    p.push([cone(13, 15, 12), 0x8a6f58, 20, 7.5, -13], [cone(3.6, 4.2, 12), 0xe2571c, 20, 13.4, -13], [cyl(1.4, 1.6, 1, 10), 0xffc24a, 20, 15, -13]); for (const a of [.6, 2, 3.6]) bar(p, [20 + Math.cos(a) * 2, 13.4, -13 + Math.sin(a) * 2], [20 + Math.cos(a) * 11.4, 2.6, -13 + Math.sin(a) * 11.4], .55, 0xe2571c); p.push([cyl(8, 8, .2, 24), 0x5cb7c8, -17, .1, 12]);
    for (const x of [-7, 3]) p.push([cyl(.6, .7, 8, 8), WOOD, x, 4, 23]); p.push([B(13, 2.6, .5), 0xf4c02e, -2, 7.4, 23], [B(11, 1.4, .6), 0x3f6a40, -2, 7.4, 23]); for (const [x, z] of [[-30, 4], [-25, 18], [30, 6], [32, 18], [-12, 20], [8, -20], [-22, -20]]) { p.push([cyl(.25, .4, 6, 6), WOOD, x, 3, z]); for (let i = 0; i < 6; i++) p.push([B(4, .12, .9), 0x4f8a45, x + Math.cos(i * 1.05) * 1.8, 5.8, z - Math.sin(i * 1.05) * 1.8, 0, i * 1.05, -.35]); } return merge(p);
  },
  stones() {
    const p = [[cyl(22, 22, .1, 40), 0x9fb572, 0, .03, 0]], g = [0x9a9a90, 0x8b8c84, 0xa8a698]; for (let i = 0; i < 16; i++) { const a = i * TAU / 16, x = Math.cos(a) * 15, z = Math.sin(a) * 15; if (i === 5 || i === 11) { p.push([B(2.2, 1.2, 5.4), g[i % 3], x * 1.1, .6, z * 1.1, 0, a + .4]); continue; } p.push([B(1.3, 5.4 + (i * 7 % 3) * .2, 2.3), g[i % 3], x, 2.7, z, 0, -a, (i % 3 - 1) * .03]); if (i % 8 < 3) p.push([B(1.4, 1, 6), g[(i + 1) % 3], Math.cos(a + TAU / 32) * 14.8, 6, Math.sin(a + TAU / 32) * 14.8, 0, -a - TAU / 32]); }
    for (let i = 0; i < 4; i++) { const a = -.9 + i * .6; for (const s of [-.15, .15]) p.push([B(1.6, 7, 2), g[i % 3], Math.cos(a + s * 1.6) * 7.6, 3.5, Math.sin(a + s * 1.6) * 7.6, 0, -a]); p.push([B(1.8, 1.1, 4.8), g[(i + 2) % 3], Math.cos(a) * 7.6, 7.5, Math.sin(a) * 7.6, 0, -a]); } p.push([B(4.6, .8, 1.6), g[1], -1, .4, 0, 0, .3]); return merge(p);
  },
  vineyard() {
    const p = []; for (let i = 0; i < 15; i++) { const z = -8 + i * 2.9; p.push([B(100, 1.1, .8), i % 2 ? 0x6b8f3f : 0x7a9a48, 0, 1, z], [B(100, .1, 2), 0xb39a6b, 0, .05, z + 1.4]); for (let k = -8; k <= 8; k++) p.push([B(.12, 1.9, .12), WOOD, k * 6.2, .95, z]); }
    p.push([B(26, 7, 10), 0xe6d8b4, -6, 3.5, -24], [B(27, .4, 11), 0xb0583a, -6, 7.1, -24], [new THREE.CylinderGeometry(4, 8, 4, 4, 1).rotateY(Math.PI / 4).scale(2.1, 1, .9), 0xb0583a, -6, 9, -24], [cyl(3.4, 3.4, 11, 14), 0xe6d8b4, -20, 5.5, -22], [cone(4.2, 6, 14), 0x4d5f73, -20, 14, -22], [cyl(3.4, 3.4, 11, 14), 0xe6d8b4, 8, 5.5, -22], [cone(4.2, 6, 14), 0x4d5f73, 8, 14, -22], [B(18, 5, 9), 0xd9c9a2, 28, 2.5, -25], [gable(9.6, 3, 19).rotateY(Math.PI / 2), 0xb0583a, 28, 5, -25]);
    for (let i = 0; i < 5; i++) p.push([B(1.4, 2.6, .2), 0x33525c, -15 + i * 4.5, 3.6, -18.9]); for (let i = 0; i < 6; i++) p.push([cyl(.6, .6, 1.4, 10), WOOD, 21 + i * 1.5, .7, -19, Math.PI / 2]); for (const x of [-46, -38, 42, 49]) p.push([cone(1.4, 9, 8), 0x3f6a40, x, 4.5, -22]); return merge(p);
  },
  balloons() {
    const p = [[B(86, .04, 60), 0x9fb572, 0, .04, 0]]; for (let i = 0; i < 5; i++) { const x = -32 + i * 16, z = 20 + (i % 2) * 5; p.push([B(5.6, 2.2, 2.2), WHITE, x, 1.4, z], [B(2.4, 1, 1.8), WOOD, x + 5, .7, z]); } p.push([ball(6.5, 16, 10).scale(1.7, .5, 1), 0x2f9fbd, -26, 2.6, -14], [ball(6.6, 16, 10).scale(.5, .52, 1.02), 0xf4c02e, -26, 2.6, -14], [B(1.8, 1.4, 1.8), WOOD, -12, .8, -14, 0, 0, 1.5]); return merge(p);
  },
  turbine() { return merge([[cyl(3.4, 3.8, .8, 16), 0xb9bdb6, 0, .4, 0], [cyl(.9, 1.7, 56, 16), WHITE, 0, 28, 0], [B(2.6, 2.6, 7), WHITE, 0, 57, -1.4]]); },
};
export const PAVE = { funfair: 0xc9c0a4, campsite: 0x9aad72, manor: 0x8fae68, mills: 0x8fae68, telescope: 0x9fb07a, drivein: 0x9a9b91, dinos: 0x93a868, stones: 0x9fb572, vineyard: 0xa9a468, balloons: 0x9fb572, turbine: 0x9fb07a };

// ---- moving parts
const balloonKit = k => { const p = [], a = HUES[k % 6], b = [WHITE, 0xf4c02e, 0x2b4f86][k % 3]; for (let i = 0; i < 12; i++) p.push([new THREE.LatheGeometry([[0, 17], [3.4, 16.6], [6.2, 14.6], [7.6, 11.4], [7, 7.8], [4.6, 4], [1.7, .6]].map(q => new THREE.Vector2(...q)).reverse(), 2, i * TAU / 12, TAU / 12), i % 2 ? a : b, 0, 3, 0]); p.push([B(1.7, 1.2, 1.7), WOOD, 0, .2, 0], [cyl(.2, .4, .6, 8), STEEL, 0, 2, 0]); for (const x of [-.8, .8]) for (const z of [-.8, .8]) bar(p, [x, .8, z], [x * 1.4, 3.8, z * 1.4], .04, DARK); return merge(p); };
export function wheelKit({ r, n } = WHEEL, hue = 0xe23a0f, hub = 0xf4c02e) { const p = []; for (const z of [1.5, -1.5]) { p.push([ring(r, .28, 54), hue, 0, 0, z], [ring(r * .8, .16, 54), WHITE, 0, 0, z]); for (let i = 0; i < n; i++) { const a = i * TAU / n; bar(p, [0, 0, z], [Math.cos(a) * r, Math.sin(a) * r, z], .11, WHITE); bar(p, [Math.cos(a) * r * .8, Math.sin(a) * r * .8, z], [Math.cos(a + TAU / n) * r, Math.sin(a + TAU / n) * r, z], .08, WHITE); } } p.push([cyl(1.8, 1.8, 4.4, 16), hub, 0, 0, 0, Math.PI / 2]); for (let i = 0; i < n; i++) { const a = i * TAU / n; bar(p, [Math.cos(a) * r, Math.sin(a) * r, 1.5], [Math.cos(a) * r, Math.sin(a) * r, -1.5], .1, STEEL); } return merge(p); }
export const cabKit = k => merge([[B(2.3, 1.2, 2), HUES[k % 6], 0, -2.3, 0], [B(2.1, .9, 1.8), 0xbfe0e6, 0, -1.3, 0], [cone(1.8, .8, 8), WHITE, 0, -.5, 0]]);
export const coachKit = head => merge([[B(1.6, .9, 2.5), head ? 0xf4c02e : 0x2f9fbd, 0, .75, 0], [B(1.5, .25, 2.7), DARK, 0, .25, 0], ...(head ? [[cone(.75, 1.4, 8), 0xf4c02e, 0, .75, 1.8, Math.PI / 2]] : []), ...[-.5, .6].flatMap(z => [-.38, .38].flatMap(x => [[B(.45, .7, .3), HUES[Math.abs(Math.round(z * 7 + x * 9)) % 6], x, 1.4, z], [ball(.2, 7, 5), 0xe6b98f, x, 1.95, z]]))]);
function carouselKit() { const p = [[cyl(8, 8, .4, 28), 0xb5684a, 0, .8, 0], [cyl(1.6, 1.6, 6, 14), 0xf4c02e, 0, 3.6, 0], [ring(8, .3, 32), 0xf4c02e, 0, 6.3, 0, Math.PI / 2]]; bigTop(p, 0, 6.4, 0, 8.6, 3.6, 0xd9559a, WHITE, 16); for (let i = 0; i < 12; i++) { const a = i * TAU / 12, r = i % 2 ? 6.6 : 4.4, x = Math.cos(a) * r, z = Math.sin(a) * r, y = 2 + (i % 3) * .35, c = i % 2 ? WHITE : 0x8a5b3f; p.push([cyl(.07, .07, 5.4, 5), 0xf4c02e, x, 3.7, z], [B(.6, .8, 1.7), c, x, y, z, 0, -a], [B(.4, 1.1, .5), c, x - Math.sin(a) * .9, y + .7, z + Math.cos(a) * .9, .4, -a], [B(.66, .25, .7), HUES[i % 6], x, y + .5, z, 0, -a]); } return merge(p); }
export function shipKit() { const p = [], h = new THREE.Shape(); h.moveTo(-7, 1.6); h.quadraticCurveTo(-5, -1.8, 0, -1.9); h.quadraticCurveTo(5, -1.8, 7, 1.6); h.quadraticCurveTo(4, .2, 0, .1); h.quadraticCurveTo(-4, .2, -7, 1.6); const g = new THREE.ExtrudeGeometry(h, { depth: 2.8, bevelEnabled: false }); g.translate(0, 0, -1.4); p.push([g, 0x8a5b3f, 0, -10, 0]); for (const x of [-4.4, 4.4]) for (const z of [1.2, -1.2]) bar(p, [x, -9.6, z], [0, 0, z], .14, STEEL); for (let i = -4; i <= 4; i++) p.push([B(.5, .8, 2), HUES[(i + 6) % 6], i * 1.2, -9.4 + Math.abs(i) * .22, 0]); p.push([ball(.7), 0xf4c02e, 7.2, -8, 0]); return merge(p); }
export const dropKit = () => merge([[ring(2.6, .35, 20), 0xe23a0f, 0, 1.6, 0, Math.PI / 2], ...Array.from({ length: 12 }, (_, i) => { const a = i * TAU / 12; return [B(.8, 1.4, .8), HUES[i % 6], Math.cos(a) * 3, .9, Math.sin(a) * 3, 0, -a]; })]);
const rotorKit = () => merge([[cone(1.3, 2.4, 14), WHITE, 0, 0, .8, Math.PI / 2], ...[0, 1, 2].map(i => { const g = cyl(.18, 1, 29, 8).scale(1, 1, .28); g.translate(0, 15, 0); g.rotateZ(i * TAU / 3); return [g, WHITE]; })]);
const sailKit = () => merge([[cyl(.5, .5, 2.4, 8), DARK, 0, 0, -.8, Math.PI / 2], ...[0, 1, 2, 3].flatMap(i => { const f = (g, x, y) => { g.translate(x, y, 0); g.rotateZ(i * TAU / 4); return g; }; return [[f(B(.35, 11.6, .3), 0, 5.8), WOOD], [f(B(1.9, 9, .08), 1.1, 6.8), WHITE], ...[2.6, 5.4, 8.2, 11].map(y => [f(B(2, .14, .16), 1.1, y), WOOD])]; })]);
function dishKit() { const prof = Array.from({ length: 13 }, (_, i) => new THREE.Vector2(i * 1.25, i * i * .036)), p = [[new THREE.LatheGeometry(prof, 40), WHITE, 0, 0, 0], [ring(15, .2, 40), STEEL, 0, 5.2, 0, Math.PI / 2], [cyl(1, 1, 1.2, 12), 0xe23a0f, 0, 10.4, 0], [cyl(3.4, 1.6, 3, 12), STEEL, 0, -1.4, 0]]; for (let i = 0; i < 4; i++) bar(p, [Math.cos(i * TAU / 4) * 11, 2.9, Math.sin(i * TAU / 4) * 11], [0, 10.2, 0], .14, STEEL); for (let i = 0; i < 12; i++) { const a = i * TAU / 12; bar(p, [Math.cos(a) * 2, -2.4, Math.sin(a) * 2], [Math.cos(a) * 13, 3.6, Math.sin(a) * 13], .13, STEEL); } return merge(p); }
const mountKit = () => { const p = [[B(4, 2, 18), STEEL, 0, 1.6, 0]]; for (const s of [1, -1]) { bar(p, [-7, 1, s * 6], [0, 17, s * 3.4], .4, STEEL); bar(p, [7, 1, s * 6], [0, 17, s * 3.4], .4, STEEL); p.push([B(16, 1, 1), STEEL, 0, 1, s * 6]); } p.push([cyl(.7, .7, 8, 12), DARK, 0, 17, 0, Math.PI / 2]); return merge(p); };

/** Sets everything that turns, swings, falls or floats going. `tick` takes functions of dt; `at` turns map x, y, z into scene space. */
export function liven({ marks, group, mat: plain, neon, tick, at }) {
  let mat = plain; const mesh = (geo, parent) => { const m = new THREE.Mesh(geo, mat); m.castShadow = true; parent.add(m); return m; };
  for (const b of marks) {
    if (!SIGHTS[b.kind]) continue; mat = b.kind === 'funfair' || b.kind === 'balloons' ? neon : plain; const g = new THREE.Group(); g.position.copy(at(b.x, b.y, b.z + .3)); g.rotation.y = b.rot; let t = (b.seed || 0) * 60; const seed = Math.floor((b.seed || 0) * 97);
    if (b.kind === 'funfair') {
      const wheel = mesh(wheelKit(), g), cabs = Array.from({ length: WHEEL.n }, (_, i) => mesh(cabKit(i), g)), top = mesh(carouselKit(), g), boat = mesh(shipKit(), g), fall = mesh(dropKit(), g), train = Array.from({ length: 5 }, (_, i) => mesh(coachKit(!i), g)); wheel.position.set(WHEEL.x, WHEEL.y, WHEEL.z); top.position.set(CAROUSEL.x, 0, CAROUSEL.z); boat.position.set(SHIP.x, SHIP.y, SHIP.z);
      const { pts, tan, N } = fair, table = timetable(fair, i => { const mid = (i + N - 6) % N; return i > N - 26 ? 5 : tan[mid].y > .3 && pts[mid].y > 13 && pts[mid].x < -5 ? 4.5 : fair.speed(mid); }, { wait: 9 }); tick(dt => {
        t += dt; wheel.rotation.z = t * .09; cabs.forEach((m, i) => { const a = t * .09 + i * TAU / WHEEL.n; m.position.set(WHEEL.x + Math.cos(a) * WHEEL.r, WHEEL.y + Math.sin(a) * WHEEL.r, WHEEL.z); }); top.rotation.y = t * .5; boat.rotation.z = 1.05 * Math.sin(t * 1.05) * Math.min(1, .2 + Math.abs(Math.sin(t * .06)));
        const u = t % 22; fall.position.set(DROP.x, u < 12 ? 1 + u * 2.9 : u < 14.5 ? 35.8 : Math.max(1, 35.8 - 4.9 * (u - 14.5) ** 2), DROP.z);
        const s = table.at(t); train.forEach((m, i) => ride(fair, s - i * 2.9 + 6, m));
      });
    } else if (b.kind === 'turbine') { const m = mesh(rotorKit(), g); m.position.set(0, 57, 2.8); const v = .8 + (b.seed || 0) * .35; tick(dt => { m.rotation.z -= dt * v; }); }
    else if (b.kind === 'mills') { const ms = [-28, 26].map((x, i) => { const m = mesh(sailKit(), g); m.position.set(x, 15.6, -17.4); m.rotation.x = -.06; m.rotation.z = i; return m; }); tick(dt => { ms[0].rotation.z -= dt * .7; ms[1].rotation.z -= dt * .58; }); }
    else if (b.kind === 'telescope') { const turn = new THREE.Group(), tip = new THREE.Group(); g.add(turn); mesh(mountKit(), turn); tip.position.y = 18; turn.add(tip); mesh(dishKit(), tip).position.y = 2.6; tick(dt => { t += dt; turn.rotation.y = t * .05; tip.rotation.z = -.65 + .28 * Math.sin(t * .04); }); }
    else if (b.kind === 'balloons') { const list = Array.from({ length: 9 }, (_, i) => { const m = mesh(balloonKit(i + seed), g), a = i * 2.4, far = i < 3 ? 1 : 60 + i * 26; m.scale.setScalar(1 + (i % 3) * .15); return { m, x: i < 3 ? 4 + i * 17 : Math.cos(a) * far, z: i < 3 ? -12 + (i % 2) * 8 : Math.sin(a) * far, y: i < 3 ? .8 : 70 + (i * 37 % 60), i }; }); tick(dt => { t += dt; for (const q of list) { const free = q.i > 2; q.m.position.set(q.x + (free ? 34 * Math.sin(t * .021 + q.i) : 0), q.y + (free ? 9 * Math.sin(t * .05 + q.i * 2) : 0), q.z + (free ? 34 * Math.cos(t * .017 + q.i) : 0)); q.m.rotation.set(free ? 0 : .04 * Math.sin(t * .6 + q.i), t * .03 + q.i, free ? 0 : .04 * Math.cos(t * .5)); } }); }
    else continue; group.add(g);
  }
}
