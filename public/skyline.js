// The showpieces of a waterfront city, and the machines that serve it: a hotel with a park across its roofs, a lotus-shaped
// museum, shell theatres, a giant observation wheel, a grove of steel trees, a leaping-dolphin fountain, and heliports.
// Local axes as in landmarks.js; +z faces the water.
import * as THREE from 'three';
import { merge } from './props.js';

const TAU = Math.PI * 2, B = (x, y, z) => new THREE.BoxGeometry(x, y, z), cyl = (a, b, h, n = 16) => new THREE.CylinderGeometry(a, b, h, n), ball = (r, a = 14, b = 10) => new THREE.SphereGeometry(r, a, b), ring = (r, t, n = 48) => new THREE.TorusGeometry(r, t, 6, n);
const WHITE = 0xf4f3ec, STEEL = 0xc3cac9, DARK = 0x3a4543, GLASS = 0x4f7480, POOL = 0x35b4cf, PALE = 0xe4e1d6;
const bar = (p, a, b, t, color) => { const d = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]), g = cyl(t, t, d, 6); g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), new THREE.Vector3((b[0] - a[0]) / d, (b[1] - a[1]) / d, (b[2] - a[2]) / d))); p.push([g, color, (a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2]); };
const palm = (p, x, y, z, s = 1) => { p.push([cyl(.14 * s, .24 * s, 5 * s, 6), 0x9b8362, x, y + 2.5 * s, z]); for (let i = 0; i < 7; i++) { const g = B(2.4 * s, .08, .5 * s); g.translate(1.2 * s, 0, 0); p.push([g, i % 2 ? 0x6a9155 : 0x7a9f57, x, y + 5 * s, z, 0, i * .9, -.35]); } };
const EYE = { r: 42, y: 47, n: 28 };

export const CITY_SIGHTS = {
  /** Three leaning towers carrying one long park with a pool on its edge. */
  skydeck() {
    const p = [[B(112, 9, 22), PALE, 0, 4.5, -4], [B(114, .6, 25), WHITE, 0, 9.2, -4]], H = 104; for (let i = -13; i <= 13; i++) p.push([B(3, 7, .3), GLASS, i * 4, 4.2, 7.1]);
    for (const x of [-38, 0, 38]) { for (let k = 0; k < 13; k++) { const y = 9 + k * 7.3, lean = (1 - k / 12) ** 2 * 6; p.push([B(21, 7, 7.4), k % 2 ? 0x6d929c : 0x7a9fa8, x, y + 3.6, 1.5 + lean], [B(21.6, .5, 8), WHITE, x, y, 1.5 + lean], [B(21, 7, 7), PALE, x, y + 3.6, -5.2 - lean * .8], [B(21.6, .4, 7.5), STEEL, x, y, -5.2 - lean * .8]); for (let q = -2; q <= 2; q++) p.push([B(.35, 7, .3), WHITE, x + q * 4, y + 3.6, 5.3 + lean]); } p.push([B(2, H - 9, 14), DARK, x, 9 + (H - 9) / 2, -1.8]); }
    const s = new THREE.Shape(); s.moveTo(-60, -5); s.quadraticCurveTo(-30, -11, 20, -10); s.quadraticCurveTo(58, -8, 66, 1); s.quadraticCurveTo(56, 9, 20, 10); s.quadraticCurveTo(-32, 11, -60, 6); s.closePath(); for (const [k, y, h, c] of [[.92, H - .5, 1.8, STEEL], [.98, H + 1.2, 1.8, PALE], [1, H + 3, 1.2, WHITE]]) { const g = new THREE.ExtrudeGeometry(s, { depth: h, bevelEnabled: false, curveSegments: 16 }); g.rotateX(-Math.PI / 2); g.scale(k, 1, k); p.push([g, c, 0, y, -1.5]); }
    p.push([B(70, .3, 4.2), POOL, 4, H + 4.3, 5.2], [B(30, 4, 6), GLASS, -30, H + 6.2, -3], [B(32, .5, 8), WHITE, -30, H + 8.4, -3], [cyl(5, 5, 3.4, 20), WHITE, 46, H + 5.8, -1]); for (let i = 0; i < 11; i++) palm(p, -8 + i * 5, H + 4.2, -3 + (i % 3) * 1.6, .8); return merge(p);
  },
  /** A museum opened like a flower, its petals of different heights round a reflecting pool. */
  lotus() {
    const p = [[cyl(20, 20.4, .7, 40), PALE, 0, .35, 0], [cyl(17.5, 17.5, .75, 40), POOL, 0, .37, 0], [cyl(7, 9, 5, 20), GLASS, 0, 2.6, 0]]; for (let i = 0; i < 10; i++) { const a = i * TAU / 10, L = 15 + 6 * Math.sin(a + .6), g = new THREE.SphereGeometry(1, 14, 10), v = g.attributes.position; for (let k = 0; k < v.count; k++) { const t = (v.getY(k) + 1) / 2, w = Math.sin(Math.PI * Math.min(1, t * .82 + .1)); v.setXYZ(k, v.getX(k) * 3.6 * (w + .25), t * L * 1.05, v.getZ(k) * 1.9 * (w + .3) + 4 + 11.5 * t * t); } g.computeVertexNormals(); p.push([g, i % 2 ? WHITE : 0xe9e9e4, 0, 3.2, 0, 0, a, 0]); const f = (t, o) => { const z = 4 + 11.5 * t * t; return [Math.sin(a) * z, 3.2 + L * 1.05 * t + o, Math.cos(a) * z]; }; p.push([ball(1.5, 10, 6), GLASS, ...f(.97, .5)]); }
    for (let i = 0; i < 20; i++) { const a = i * TAU / 20; p.push([cyl(1, 1, .1, 10), 0x5d8a48, Math.cos(a) * (12 + i % 3 * 2), .8, Math.sin(a) * (12 + i % 3 * 2)]); } return merge(p);
  },
  /** Twin theatres under spiny shells. */
  domes() {
    const p = [[B(80, 4, 34), PALE, 0, 2, -2], [B(82, .5, 36), WHITE, 0, 4.2, -2], [B(70, 3, .4), GLASS, 0, 2, 15.2]]; for (const [x, z, R] of [[-19, -3, 16], [20, -1, 14.5]]) { p.push([new THREE.SphereGeometry(R, 28, 12, 0, TAU, 0, Math.PI / 2).scale(1.12, .92, .92), 0x6b858a, x, 4.2, z]); for (let i = 1; i < 9; i++) for (let j = 0, m = Math.round(26 * Math.sin(i * .19)); j < m; j++) { const u = i * .19, a = (j + i % 2 * .5) * TAU / m, X = Math.sin(u) * Math.cos(a) * R * 1.12, Y = Math.cos(u) * R * .92, Z = Math.sin(u) * Math.sin(a) * R * .92, g = new THREE.ConeGeometry(1.15, 2, 3); g.scale(1, 1, .5); p.push([g, j % 2 ? 0xd2c9a8 : 0xc2b893, x + X * 1.02, 4.2 + Y * 1.02, z + Z * 1.02, Math.atan2(Z, 6) * .8, -a, -Math.atan2(X, 8) * .6]); } }
    for (let i = 0; i < 7; i++) p.push([B(76, .35, 1.2), 0xd8d2c0, 0, .2 + (6 - i) * .55, 16 + i * 1.1]); for (const x of [-37, 0, 37]) palm(p, x, .2, 19.5, 1.1); return merge(p);
  },
  /** The giant wheel's terminal and legs; the wheel itself turns. */
  flyer() { const p = [[B(74, 5, 17), PALE, 0, 2.5, -1], [B(77, .5, 19), WHITE, 0, 5.2, -1], [B(66, 3.4, .3), GLASS, 0, 2.4, 7.6], [B(26, 3.6, 10), GLASS, 0, 7.2, -1], [B(28, .5, 12), WHITE, 0, 9.2, -1]]; for (const s of [1, -1]) for (const x of [-25, 25]) bar(p, [x, 0, s * 9 - 1], [0, EYE.y, s * 3.4 - 1], .95, WHITE); p.push([cyl(1.9, 1.9, 9, 18), STEEL, 0, EYE.y, -1, Math.PI / 2]); for (const x of [-34, 34]) for (const s of [1, -1]) bar(p, [x, 0, -1], [s * 2, EYE.y - 2, -1 + s * 3], .1, STEEL); return merge(p); },
  /** Steel trees up to 34 m, joined by a walkway. */
  grove() {
    const p = [[cyl(27, 27, .1, 40), 0x7fa060, 0, .06, 0]], at = [[0, 0, 34], [-17, 7, 25], [15, 10, 23], [-14, -12, 21], [17, -10, 26], [-28, -3, 17], [30, 3, 16]]; for (const [x, z, h] of at) { p.push([cyl(1.3, 2.8, h * .84, 12), 0x5f7f4c, x, h * .42, z]); const n = 16; for (let i = 0; i < n; i++) { const a = i * TAU / n, c = Math.cos(a), s = Math.sin(a), R = h * .33; bar(p, [x + c * 2.2, h * .3, z + s * 2.2], [x + c * 1.5, h * .74, z + s * 1.5], .13, 0x9a5fa8); bar(p, [x + c * 1.5, h * .74, z + s * 1.5], [x + c * R * .55, h * .93, z + s * R * .55], .13, 0xb678c2); bar(p, [x + c * R * .55, h * .93, z + s * R * .55], [x + c * R, h, z + s * R], .1, 0xd9a4e0); } for (const k of [.55, .78, 1]) p.push([ring(h * .33 * k, .12, 32), 0xd9a4e0, x, h * (.86 + .14 * k), z, Math.PI / 2]); }
    const walk = [[-17, 7], [-9, 15], [3, 16], [15, 10]]; for (let i = 1; i < walk.length; i++) { const [a, b] = [walk[i - 1], walk[i]], d = Math.hypot(b[0] - a[0], b[1] - a[1]); p.push([B(d + .6, .35, 1.8), 0xf4c02e, (a[0] + b[0]) / 2, 14, (a[1] + b[1]) / 2, 0, -Math.atan2(b[1] - a[1], b[0] - a[0])]); } for (let i = 0; i < 14; i++) { const a = i * 2.4, r = 10 + i % 4 * 4.6; p.push([new THREE.IcosahedronGeometry(1.4 + i % 3 * .4, 1), i % 3 ? 0x6f9a55 : 0xd9559a, Math.cos(a) * r, .9, Math.sin(a) * r]); } return merge(p);
  },
  /** A dolphin on a wave, spouting into the bay. */
  dolphin() {
    const p = [[cyl(8.6, 9, 1.4, 28), PALE, 0, .7, 0], [cyl(7.4, 7.4, 1.5, 28), POOL, 0, .75, 0]], curve = pts => new THREE.CatmullRomCurve3(pts.map(q => new THREE.Vector3(...q))), body = curve([[0, 2, -2.6], [0, 5, -3.2], [0, 8.4, -1.8], [0, 10.4, 1], [0, 10.2, 3.4], [0, 9.4, 5]]), g = new THREE.TubeGeometry(body, 30, 1, 12), v = g.attributes.position; for (let i = 0; i < v.count; i++) { const t = Math.floor(i / 13) / 30, o = body.getPointAt(t), r = .25 + 1.5 * Math.sin(Math.PI * Math.min(.96, t * .8 + .1)) ** 1.2; v.setXYZ(i, o.x + (v.getX(i) - o.x) * r, o.y + (v.getY(i) - o.y) * r, o.z + (v.getZ(i) - o.z) * r); } g.computeVertexNormals(); p.push([g, WHITE], [B(.3, 2.2, 1.6), WHITE, 0, 10.6, -2.2, .7], [B(4.4, .3, 1.3), WHITE, 0, 2.4, -2.8, .3], [B(4.6, .25, 1.1), WHITE, 0, 8.6, 1.2, .5]);
    for (let i = 0; i < 5; i++) { const a = -.9 + i * .45; p.push([ball(1.7, 10, 7), i % 2 ? 0x5fd0de : WHITE, Math.sin(a) * 3.4, 1.9, Math.cos(a) * 3 - 2]); } for (let i = 0; i < 16; i++) { const t = i / 15; p.push([ball(.34 + t * .3, 7, 5), 0xd4f0f4, 0, 9.4 + 7 * t - 14.6 * t * t, 5.6 + 12.5 * t]); } return merge(p);
  },
  /** Three pads, a hangar, fuel and a windsock. */
  heliport() {
    const p = [[B(62, .08, 42), 0x7d8485, 0, .05, 0]]; for (const x of [-19, 0, 19]) p.push([cyl(8, 8, .12, 32), 0x565f61, x, .12, 8], [ring(7, .16, 40), 0xf4c02e, x, .22, 8, Math.PI / 2], [B(.7, .06, 5), WHITE, x - 1.5, .22, 8], [B(.7, .06, 5), WHITE, x + 1.5, .22, 8], [B(2.6, .06, .7), WHITE, x, .22, 8]);
    p.push([B(30, 7, 12), PALE, -12, 3.5, -13], [B(31, .6, 13), 0x2f6187, -12, 7.2, -13]); for (const x of [-21, -12, -3]) p.push([B(8, 5.6, .2), 0xb9c0be, x, 2.8, -6.9]); p.push([B(12, 4.5, 9), WHITE, 14, 2.2, -13], [B(6, 3, 6), GLASS, 14, 6, -13], [B(7, .4, 7), WHITE, 14, 7.6, -13], [cyl(1.1, 1.1, 5, 14), WHITE, 26, 1.6, -12, 0, 0, Math.PI / 2], [cyl(.07, .1, 6, 6), DARK, 28, 3, 16], [new THREE.CylinderGeometry(.2, .55, 2.6, 10), 0xe2571c, 26.7, 5.8, 16, 0, 0, Math.PI / 2 - .25]);
    for (let i = -7; i <= 7; i++) for (const z of [-20.6, 20.6]) p.push([ball(.18, 6, 4), 0xfff2c0, i * 4.3, .3, z]); return merge(p);
  },
};
export const CITY_PAVE = { skydeck: 0xd6d2c4, lotus: 0xcfd3cd, domes: 0xd2cdbd, flyer: 0xd6d2c4, grove: 0x9ab07c, dolphin: 0xd8cdb4, heliport: 0xa2a8a6 };

export const helipadKit = () => merge([[cyl(6.6, 6.2, .5, 8), 0x59646a, 0, .4, 0], [ring(5.2, .16, 32), 0xf4c02e, 0, .7, 0, Math.PI / 2], [B(.6, .06, 3.8), WHITE, -1.1, .7, 0], [B(.6, .06, 3.8), WHITE, 1.1, .7, 0], [B(2, .06, .6), WHITE, 0, .7, 0]]);
const chopperKit = c => { const p = [[ball(1.55, 16, 10).scale(1.55, 1, .95), c, .4, 1.9, 0], [ball(1.3, 14, 10).scale(1.1, .85, .95), 0x24363c, 1.6, 2.05, 0], [cyl(.24, .5, 5.2, 10), c, -4, 2.3, 0, 0, 0, Math.PI / 2 - .05], [B(1, 1.7, .14), c, -6.5, 3, 0, 0, 0, .35], [B(.8, .1, 2.2), WHITE, -5.6, 2.5, 0], [B(1.8, .5, 1), c, -.1, 3.4, 0], [cyl(.12, .12, .9, 8), DARK, 0, 3.9, 0], [B(3.2, .35, 1.98), WHITE, 0, 1.6, 0]]; for (const s of [1, -1]) { bar(p, [-1.6, .2, s * 1.25], [2.2, .2, s * 1.25], .08, DARK); for (const x of [-.8, 1.2]) bar(p, [x, .2, s * 1.25], [x, 1.2, s * .7], .06, DARK); } return merge(p); };
const bladesKit = () => merge([0, 1, 2, 3].map(i => { const g = B(5.6, .07, .34); g.translate(2.8, 0, 0); g.rotateY(i * TAU / 4); return [g, 0x2b3335]; }));

/** Sets the big wheel turning and the helicopters flying. Roof pads are { x, y, z }; without any, a TV helicopter circles the lap. */
export function livenCity({ marks, pads, group, mat, neon, tick, at, middle, reach }) {
  const mesh = (geo, parent, m = mat) => { const o = new THREE.Mesh(geo, m); o.castShadow = true; parent.add(o); return o; }, ease = t => { t = Math.max(0, Math.min(1, t)); return t * t * (3 - 2 * t); };
  for (const b of marks.filter(b => b.kind === 'flyer')) { const g = new THREE.Group(); g.position.copy(at(b.x, b.y, b.z + .3)); g.rotation.y = b.rot; group.add(g); const p = []; for (const z of [1.7, -1.7]) p.push([ring(EYE.r, .38, 84), WHITE, 0, 0, z]); p.push([ring(EYE.r - 2.4, .22, 84), STEEL, 0, 0, 0]); for (let i = 0; i < EYE.n; i++) { const a = i * TAU / EYE.n, c = Math.cos(a), s = Math.sin(a); for (const z of [2.6, -2.6]) bar(p, [0, 0, z], [c * EYE.r, s * EYE.r, z * .65], .07, STEEL); bar(p, [c * EYE.r, s * EYE.r, 1.7], [c * EYE.r, s * EYE.r, -1.7], .16, WHITE); } p.push([cyl(2.6, 2.6, 6, 20), 0x2f9fbd, 0, 0, 0, Math.PI / 2]); const wheel = mesh(merge(p), g, neon), cabs = Array.from({ length: EYE.n }, () => mesh(cab, g, neon)); wheel.position.set(0, EYE.y, -1); let t = b.seed * 50; tick(dt => { t += dt * .035; wheel.rotation.z = t; cabs.forEach((m, i) => { const a = t + i * TAU / EYE.n; m.position.set(Math.cos(a) * (EYE.r + 2.1), EYE.y + Math.sin(a) * (EYE.r + 2.1), -1); }); }); }
  marks.filter(b => b.kind === 'heliport').forEach((b, k) => {
    const spot = x => ({ x: b.x + Math.cos(b.rot) * x + Math.sin(b.rot) * 8, y: b.y + Math.sin(b.rot) * x - Math.cos(b.rot) * 8, z: b.z + .5 }), fly = (home, color, to, wait) => {
      const g = new THREE.Group(); mesh(chopperKit(color), g); const rotor = mesh(blades, g); rotor.position.y = 4.35; const tail = mesh(blades, g); tail.scale.setScalar(.17); tail.rotation.x = Math.PI / 2; tail.position.set(-6.7, 3, .25); group.add(g); const still = !to && wait < 0; let t = -Math.abs(wait), out = true, h = b.rot, px = home.x, py = home.y;
      const place = (x, y, z, lean = 0) => { const dx = x - px, dy = y - py; if (Math.hypot(dx, dy) > .01) { const want = Math.atan2(dy, dx); h += Math.atan2(Math.sin(want - h), Math.cos(want - h)) * .05; } px = x; py = y; g.position.copy(at(x, y, z)); g.rotation.set(0, h, -lean, 'YZX'); }; place(home.x, home.y, home.z); if (still) return;
      tick(dt => { t += dt; rotor.rotation.y += dt * (t < -6 ? 3 : 26); tail.rotation.y += dt * 40; if (t < 0) return;
        if (!to) { const f = ease(t / 30), a = t * .055, R = reach * .42; place(home.x + (middle.x + Math.cos(a) * R - home.x) * f, home.y + (middle.y + Math.sin(a) * R - home.y) * f, home.z + (middle.z + 95 - home.z) * ease(t / 22), .12 * f); return; }
        const A = out ? home : to, D = out ? to : home, d = Math.hypot(D.x - A.x, D.y - A.y), T = 34 + d / 28, f = t / T, top = Math.max(home.z, to.z) + 38, s = ease((f - .2) / .62); place(A.x + (D.x - A.x) * s, A.y + (D.y - A.y) * s, A.z + (top - A.z) * ease(f / .36) - (top - D.z) * ease((f - .7) / .3), .14 * Math.sin(Math.PI * s)); if (f >= 1) { out = !out; t = -14; } }); };
    fly(spot(-19), 0xe23a0f, pads[k % (pads.length || 1)] || null, 5 + k * 9); fly(spot(19), 0x2b4f86, pads[(k + 1) % (pads.length || 1)] || null, pads.length > 1 ? 24 : -1);
  });
}
const cab = merge([[ball(1.5, 14, 10).scale(1.7, .95, 1.5), 0x8fc3cf, 0, 0, 0], [ring(1.5, .14, 20), WHITE, 0, 0, 0], [B(4.4, .2, 2.4), STEEL, 0, -.9, 0]]), blades = bladesKit();
export const NEON = new Set(['skydeck', 'lotus', 'domes', 'flyer', 'grove', 'dolphin', 'funfair', 'balloons', 'drivein', 'stadium']);
