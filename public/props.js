// Detailed low-poly models. Each kit is one merged, vertex-coloured geometry, so it can be instanced cheaply.
import * as THREE from 'three';

const C = new THREE.Color();
/** Merge [geometry, colour, x, y, z, rx, ry, rz] parts into a single geometry. */
export function merge(parts) {
  const pos = [], nor = [], col = [], m = new THREE.Matrix4(), e = new THREE.Euler(), q = new THREE.Quaternion(), one = new THREE.Vector3(1, 1, 1);
  for (const [geo, color, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0] of parts) {
    const g = geo.index ? geo.toNonIndexed() : geo.clone(); g.applyMatrix4(m.compose(new THREE.Vector3(x, y, z), q.setFromEuler(e.set(rx, ry, rz)), one)); C.setHex(color);
    const p = g.attributes.position.array, o = g.attributes.normal.array; for (let i = 0; i < p.length; i += 3) { pos.push(p[i], p[i + 1], p[i + 2]); nor.push(o[i], o[i + 1], o[i + 2]); col.push(C.r, C.g, C.b); } g.dispose();
  }
  const g = new THREE.BufferGeometry(); for (const [k, a] of [['position', pos], ['normal', nor], ['color', col]]) g.setAttribute(k, new THREE.Float32BufferAttribute(a, 3)); return g;
}
const B = (x, y, z) => new THREE.BoxGeometry(x, y, z), cyl = (a, b, h, n = 8) => new THREE.CylinderGeometry(a, b, h, n);
const extrude = (pts, depth) => { const s = new THREE.Shape(); pts.forEach(([x, y], i) => (i ? s.lineTo(x, y) : s.moveTo(x, y))); const g = new THREE.ExtrudeGeometry(s, { depth, bevelEnabled: false }); g.translate(0, 0, -depth / 2); return g; };

// ---- grandstand: 30 m bay, seating faces -z (toward the road), rises toward +z
export const STAND = { rows: 11, seats: 42, w: 30, rise: .62, run: .95, base: 1.9 };
const rowY = i => STAND.base + i * STAND.rise, rowZ = i => i * STAND.run;
export function standKit(roof) {
  const { rows, w } = STAND, back = rowZ(rows) + .4, top = rowY(rows - 1), wall = 0xe6e8e2, steel = 0x7b8785, parts = [];
  const step = [[-.7, -4], [-.7, STAND.base]]; for (let i = 0; i < rows; i++) step.push([rowZ(i) - (i ? 0 : .7), rowY(i)], [rowZ(i + 1), rowY(i)]); step.push([back, rowY(rows - 1)], [back, -4]);
  const body = extrude(step, w); body.rotateY(-Math.PI / 2); parts.push([body, 0xb9beb8]);
  parts.push([B(w, 1, .12), wall, 0, STAND.base + .5, -.75], [B(w, 2.6, .3), wall, 0, top + 1.3, back]);                      // front parapet and back wall
  for (const x of [-10, 0, 10]) for (let i = 0; i < rows; i++) parts.push([B(1.1, .3, .5), 0xd9b53a, x, rowY(i) + .15, rowZ(i) + .25]);    // aisle steps
  for (let i = -7; i <= 7; i++) parts.push([cyl(.04, .04, 1, 5), steel, i * 2.1, STAND.base + 1.4, -.75]); parts.push([B(w, .07, .07), steel, 0, STAND.base + 1.9, -.75]);
  for (const x of [-12.5, -6.2, 6.2, 12.5]) parts.push([B(2.4, 2.4, .2), 0x2d3a38, x, 1.2, back + .06], [B(2.8, .3, 1.4), 0xe23a0f, x, 2.7, back + .7]);     // concourse doors with awnings
  if (roof) {
    const h = top + 6.4; for (const x of [-14.4, -7.2, 0, 7.2, 14.4]) parts.push([B(.45, h + 1, .45), steel, x, (h + 1) / 2 - 1, back + .5], [B(.3, .5, back + 2.4), steel, x, h + .12, back / 2 - .3, -.1], [B(.16, 5.4, .16), steel, x, h - 1.7, back - 2, .95]);
    parts.push([B(w + 1, .22, back + 3.4), 0xf7f8f4, 0, h + .55, back / 2 - .4, -.1], [B(w + 1, .7, .2), roof, 0, h + 1.2, -2.05]);
    for (let i = -3; i <= 3; i++) parts.push([B(.6, .35, .3), 0xfff3cf, i * 4, h + .62, -1.6]);
  } else for (const x of [-14.6, 14.6]) parts.push([cyl(.07, .07, 7, 6), steel, x, top + 5, back], [B(2.6, 1.5, .06), x < 0 ? 0xe23a0f : 0x2459d3, x + (x < 0 ? 1.35 : -1.35), top + 7.6, back]);
  return merge(parts);
}
/** Seat positions in stand space, skipping the aisles. */
export function seatsOf(r, fill) { const out = []; for (let i = 0; i < STAND.rows; i++) for (let j = 0; j < STAND.seats; j++) { const x = (j + .5) / STAND.seats * (STAND.w - 1) - (STAND.w - 1) / 2; if (Math.min(Math.abs(x + 10), Math.abs(x), Math.abs(x - 10)) < .8 || r() > fill) continue; out.push([x + (r() - .5) * .2, rowY(i) + .1, rowZ(i) + .5, r()]); } return out; }
export const personKit = () => merge([[B(.44, .62, .34), 0xffffff, 0, .62, 0], [B(.4, .3, .5), 0x4a5568, 0, .28, -.12], [B(.24, .27, .24), 0xc99873, 0, 1.08, 0]]);

// ---- pit building: one 12 m bay with two garages, glazed club floor and roof terrace; front faces -z
export function garageKit() {
  const p = [[B(12, 4.6, 9), 0xe7e9e4, 0, 2.3, 5.2]], ink = 0x20292a;
  for (const x of [-3, 3]) { p.push([B(5, 3.5, .5), 0x30393b, x, 1.75, .62], [B(4.6, .5, .2), 0xf6f7f2, x, 1.1, .34], [B(1.3, 1.1, .5), 0x59646a, x - 1.4, .55, .3], [B(4.4, .08, .3), 0xfff0c4, x, 3.35, .42]); for (const d of [-2.65, 2.65]) p.push([B(.3, 3.9, .7), 0xf6f7f2, x + d, 1.95, .5]); }
  p.push([B(12, .35, 11), 0xf6f7f2, 0, 4.75, 4.2], [B(12, 3, 7.6), 0x2b4550, 0, 6.4, 5.8]); for (let i = -4; i <= 4; i++) p.push([B(.14, 3, .2), 0xdfe4e0, i * 1.5, 6.4, 1.95]);
  p.push([B(12, .1, .1), 0xdfe4e0, 0, 5.95, -1.1]); for (let i = -4; i <= 4; i++) p.push([B(.06, 1, .06), 0xdfe4e0, i * 1.5, 5.45, -1.1]);
  p.push([B(12.05, .45, 11.6), 0xf6f7f2, 0, 8.1, 4.3], [B(3, 1.2, 2.4), 0xb8bfbb, -2.4, 8.9, 6.6], [B(1.8, .8, 1.8), 0x9aa39f, 2.8, 8.7, 7.2], [B(.5, .5, .5), ink, 0, 8.55, 2]); return merge(p);
}
export function towerKit() {
  const p = [[B(9, 15, 9), 0xeceeea, 0, 7.5, 5]]; for (let i = 0; i < 4; i++) p.push([B(9.2, 1.7, 9.2), 0x2b4550, 0, 2.6 + i * 3.4, 5]);
  p.push([B(13, .5, 13), 0xf6f7f2, 0, 15.2, 5], [B(12, 3.2, 12), 0x23404b, 0, 17, 5], [B(13.4, .6, 13.4), 0xe23a0f, 0, 18.9, 5], [cyl(.12, .2, 9, 6), 0x8a9492, 0, 23, 5], [B(3, 2, 3), 0xb8bfbb, 3, 20, 7]); for (let i = -4; i <= 4; i++) for (const z of [-1.05, 11.05]) p.push([B(.14, 3.2, .12), 0xe7e9e4, i * 1.45, 17, z]); return merge(p);
}
export const pitPerchKit = () => merge([[B(3.4, .12, 1.8), 0xf6f7f2, 0, 2.7, 0], [B(.1, 2.6, .1), 0x59646a, -1.6, 1.35, .7], [B(.1, 2.6, .1), 0x59646a, 1.6, 1.35, .7], [B(3, .1, .7), 0x20292a, 0, 1.25, -.3], [B(2.8, .7, .08), 0x35b6c9, 0, 1.75, -.55], [B(.5, .5, .5), 0xe23a0f, -.9, .6, .4], [B(.5, .5, .5), 0xe23a0f, .1, .6, .4], [B(.5, .5, .5), 0xe23a0f, 1.1, .6, .4]]);

// ---- scenery
/** A clump that reads as leaves: every corner of a coarse ball pushed in or out and shaded flat. */
export function clump(size, detail, seed, squash = 1) {
  const g = new THREE.IcosahedronGeometry(size, detail), p = g.attributes.position; for (let i = 0; i < p.count; i++) { const x = p.getX(i), y = p.getY(i), z = p.getZ(i), k = Math.round(x * 53) * 7 + Math.round(y * 53) * 13 + Math.round(z * 53) * 29 + seed * 101, f = 1 + ((Math.abs(Math.sin(k * 12.9898) * 43758.5453) % 1) - .5) * .42; p.setXYZ(i, x * f, y * f * squash, z * f); } g.computeVertexNormals(); return g;
}
/** Skirt of branches: a star-shaped cone whose rim dips between the boughs. */
const bough = (rad, h, points, turn) => { const pos = [], m = points * 2, ring = Array.from({ length: m }, (_, i) => { const a = turn + i / m * Math.PI * 2, k = i % 2 ? .62 : 1 + ((i * 7 + points) % 5) * .035; return [Math.cos(a) * rad * k, i % 2 ? h * .16 : -h * .07 * ((i * 3) % 4), Math.sin(a) * rad * k]; }); ring.forEach((a, i) => { const b = ring[(i + 1) % m]; pos.push(...b, ...a, 0, h, 0, ...a, ...b, 0, h * .12, 0); }); const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.computeVertexNormals(); return g; };
export const pineKit = () => merge([[cyl(.16, .5, 9, 6), 0x6b5138, 0, 3.4, 0], ...[[4.3, 4.2, 9, 1.9, 0xc9d3c4], [3.8, 3.9, 8, 4.1, 0xd9e2d3], [3.2, 3.6, 8, 6.2, 0xe6eee0], [2.5, 3.2, 7, 8.3, 0xf1f7ec], [1.8, 2.8, 6, 10.3, 0xf9fdf5], [1.05, 2.6, 5, 12.2, 0xffffff]].map(([a, h, k, y, col], i) => [bough(a, h, k, i * 1.1), col, 0, y, 0])]);
export const oakKit = () => merge([[cyl(.34, .62, 4.6, 7), 0x7a6046, 0, 2, 0], [cyl(.14, .26, 3.4, 5), 0x7a6046, .9, 4.9, .3, 0, 0, -.55], [cyl(.14, .24, 3.2, 5), 0x7a6046, -.9, 4.8, -.4, 0, 0, .6], [clump(3.3, 1, 1, .85), 0xdfe6d8, 0, 7, 0], [clump(2.5, 1, 2, .88), 0xf6faf0, 2, 8.4, .9], [clump(2.5, 1, 3, .86), 0xd2dbca, -2.2, 6.7, -1.1], [clump(2.2, 1, 4, .9), 0xffffff, -.8, 9.6, -.8], [clump(1.9, 1, 5, .85), 0xdfe6d8, .8, 6.6, -2.4], [clump(1.8, 1, 6, .85), 0xe9efe2, -.9, 7.4, 2.5]]);
/** Slim tree with a light crown, for variety among the oaks. */
export const birchKit = () => merge([[cyl(.12, .24, 8, 6), 0xe6e3da, 0, 3.8, 0], [clump(1.7, 1, 7, 1.25), 0xeef4e2, 0, 7, 0], [clump(1.35, 1, 8, 1.2), 0xffffff, .5, 9.4, .3], [clump(1.2, 1, 9, 1.1), 0xdde6cf, -.8, 5.8, -.4]]);
export const palmKit = () => { const p = [[cyl(.22, .38, 8, 6), 0x9b8362, 0, 4, 0]]; for (let i = 0; i < 9; i++) { const g = B(3.4, .09, .7); g.translate(1.7, 0, 0); p.push([g, i % 2 ? 0xffffff : 0xe6eddc, 0, 8, 0, 0, i * .698, -.38]); } return merge(p); };
export const mastLightKit = () => merge([[cyl(.14, .26, 15, 8), 0x9aa3a2, 0, 7.5, 0], [B(2.8, 1.1, .3), 0x4a5654, 0, 15.2, -.5, .5], ...[-1, 0, 1].flatMap(x => [.28, -.28].map(y => [B(.7, .42, .1), 0xfff6dc, x * .9, 15.1 + y, -.72, .5]))]);
export const lampKit = () => merge([[cyl(.09, .16, 8.4, 7), 0x4a5654, 0, 4.2, 0], [B(.12, .12, 2.6), 0x4a5654, 0, 8.3, -1.2], [B(.4, .14, 1), 0xfff0c4, 0, 8.22, -2.2], [cyl(.26, .3, .5, 8), 0x3a4543, 0, .25, 0]]);
export function yachtKit() { const hull = extrude([[-5, .4], [-4.6, -1], [3.4, -1], [6.4, 1.1], [-5, 1]], 3.4); return merge([[hull, 0xffffff], [B(9, .16, 3.2), 0xb98d5b, -.2, 1.1, 0], [B(5.2, 1.4, 2.5), 0xf7f8f5, -.8, 1.9, 0], [B(5.3, .55, 2.56), 0x24414d, -.7, 2.05, 0], [B(3.4, 1, 2), 0xffffff, -1.4, 3, 0], [B(3.45, .4, 2.05), 0x24414d, -1.3, 3.1, 0], [B(.12, 2, .12), 0x9aa5a4, -2, 4.3, 0], [B(1.6, .1, .1), 0x9aa5a4, -2, 4.9, 0]]); }
export function sailKit() { const hull = extrude([[-3.6, .7], [-3.2, -.7], [2.6, -.7], [4.6, .8]], 2), t = (a, b, c) => { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([...a, ...b, ...c, ...a, ...c, ...b], 3)); g.computeVertexNormals(); return g; }; return merge([[hull, 0xf7f8f5], [cyl(.07, .09, 10, 6), 0xc9cfcc, .3, 5.6, 0], [t([.1, 1.7, 0], [-3.3, 1.7, .5], [.1, 10, 0]), 0xffffff], [t([.6, 1.4, 0], [4.2, 1.1, .3], [.4, 9, 0]), 0xf1ede1]]); }
export const signalPostKit = () => merge([[cyl(.09, .13, 4.4, 8), 0x3a4543, 0, 2.2, 0], [B(.34, 1.05, .36), 0x1c2423, 0, 3.1, -.22], [B(.06, 1.2, .5), 0x111716, .1, 3.1, -.22], ...[[.33, 0xff3b24], [0, 0xffb52e], [-.33, 0x37d27a]].map(([dy, c]) => [cyl(.11, .11, .06, 10).rotateZ(Math.PI / 2), c, -.2, 3.1 + dy, -.22]), [B(.5, .24, .22), 0xe9ecea, .1, 4.5, 0], [cyl(.07, .07, .12, 8).rotateZ(Math.PI / 2), 0x111716, -.2, 4.5, 0], [B(.4, 1, .4), 0x7b8785, .9, .5, .3]]);
export const trafficLightKit = () => merge([[cyl(.09, .13, 6, 8), 0x3a4543, 0, 3, 0], [B(.1, .1, 4.6), 0x3a4543, 0, 5.8, -2.2], ...[[0, 3.1, -.22], [0, 5.35, -4.3], [0, 5.35, -2.4]].flatMap(([x, y, z]) => [[B(.34, 1.05, .36), 0x1c2423, x, y, z], [B(.06, 1.2, .5), 0x111716, x + .1, y, z], ...[[.33, 0xff3b24], [0, 0xffb52e], [-.33, 0x37d27a]].map(([dy, c]) => [cyl(.11, .11, .06, 10).rotateZ(Math.PI / 2), c, x - .2, y + dy, z])]), [B(.5, .24, .22), 0xe9ecea, .25, 6.15, 0], [cyl(.07, .07, .12, 8).rotateZ(Math.PI / 2), 0x111716, -.05, 6.15, 0], [B(.4, 1, .4), 0x7b8785, .9, .5, .3]]);
export const tvTowerKit = () => { const p = [], st = 0x8a9492; for (const x of [-1.1, 1.1]) for (const z of [-1.1, 1.1]) p.push([B(.1, 5.2, .1), st, x, 2.6, z]); for (const y of [1.3, 2.6, 3.9]) for (const k of [-1.1, 1.1]) p.push([B(2.2, .06, .06), st, 0, y, k], [B(.06, .06, 2.2), st, k, y, 0]); for (const y of [0, 1.3, 2.6]) p.push([B(2.5, .05, .05), st, 0, y + .65, -1.1, 0, 0, .53], [B(.05, .05, 2.5), st, 1.1, y + .65, 0, .53]);
  p.push([B(2.6, .12, 2.6), 0xb98d5b, 0, 5.2, 0], [B(2.6, .7, .05), 0xe23a0f, 0, 5.75, -1.3], [cyl(.05, .05, 1.2, 5), 0x20292a, 0, 5.8, -.4], [B(.45, .5, 1), 0x20292a, 0, 6.6, -.5], [cyl(.18, .22, .5, 10).rotateX(Math.PI / 2), 0x111716, 0, 6.6, -1.2], [B(.44, .9, .3), 0x2459d3, 0, 6, .5], [B(.26, .28, .26), 0xc99873, 0, 6.65, .45], [B(2.8, .08, 2.8), 0xf6f7f2, 0, 7.8, 0], [B(.06, 2.6, .06), st, 1.2, 6.5, 1.2], [B(.06, 2.6, .06), st, -1.2, 6.5, 1.2]); return merge(p); };
export const cityCarKit = () => merge([[extrude([[-2.1, .35], [-2.1, .95], [-1.6, 1.02], [1.05, .95], [2.05, .8], [2.1, .35]], 1.78), 0xffffff], [extrude([[-1.75, 1], [-1.35, 1.48], [.2, 1.5], [1, .96]], 1.55), 0x22343c], [B(1.35, .08, 1.45), 0xffffff, -.55, 1.5, 0], [B(.05, .16, .4), 0xfff3cf, 2.09, .68, .6], [B(.05, .16, .4), 0xfff3cf, 2.09, .68, -.6], [B(.05, .16, .4), 0xc02a18, -2.12, .8, .6], [B(.05, .16, .4), 0xc02a18, -2.12, .8, -.6], ...[[1.3, .82], [1.3, -.82], [-1.3, .82], [-1.3, -.82]].map(([x, z]) => [cyl(.34, .34, .22, 12).rotateX(Math.PI / 2), 0x14191a, x, .34, z])]);
export const boxVanKit = () => merge([[B(5.2, 2.6, 2.2), 0xffffff, -.7, 1.9, 0], [B(1.7, 1.9, 2.1), 0xe8ebe8, 2.8, 1.4, 0], [B(.1, .8, 1.9), 0x22343c, 3.63, 1.8, 0], [B(6.6, .3, 1.9), 0x20292a, .1, .5, 0], ...[[2.5, .95], [2.5, -.95], [-2.2, .95], [-2.2, -.95]].map(([x, z]) => [cyl(.45, .45, .28, 12).rotateX(Math.PI / 2), 0x14191a, x, .45, z])]);
export const benchKit = () => merge([[B(1.9, .08, .5), 0xa9794a, 0, .48, 0], [B(1.9, .45, .07), 0xa9794a, 0, .82, .26], [B(.08, .5, .5), 0x3a4543, -.8, .24, 0], [B(.08, .5, .5), 0x3a4543, .8, .24, 0]]);

const canvasTex = (w, h, fn, rep = true) => { const c = document.createElement('canvas'); c.width = w; c.height = h; fn(c.getContext('2d')); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; if (rep) t.wrapS = t.wrapT = THREE.RepeatWrapping; return t; };
// Invented brands only.
export const SPONSORS = [['VELOCE OIL', '#e23a0f', '#fff'], ['NORDWIND', '#fff', '#14305c'], ['Halcyon', '#0b6b4c', '#fff'], ['KITE TYRES', '#f4c21f', '#14211d'], ['orbitel', '#1f3fae', '#fff'], ['PISTA COLA', '#b3131f', '#fff'], ['ZEPHYR AIR', '#e9f3f6', '#0f6f8c'], ['Marlow & Finch', '#14211d', '#e8d9a8'], ['LUMEN', '#fff', '#e23a0f'], ['APEXIA', '#5a2a9c', '#fff']];
export const sponsorTexture = () => canvasTex(4096, 96, g => SPONSORS.forEach(([t, bg, fg], i) => { const w = 409.6; g.fillStyle = bg; g.fillRect(i * w, 0, w + 1, 96); g.fillStyle = fg; g.font = ['700 58px "Google Sans"', '900 74px "Big Shoulders"', 'italic 800 56px Overpass'][i % 3] + ', sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(t, (i + .5) * w, 51, 372); g.fillStyle = 'rgba(0,0,0,.35)'; g.fillRect(i * w, 0, 3, 96); }));
export const fenceTexture = () => canvasTex(128, 128, g => { g.clearRect(0, 0, 128, 128); g.strokeStyle = 'rgba(92,106,104,.85)'; g.lineWidth = 2.2; for (let i = -128; i <= 128; i += 16) { g.beginPath(); g.moveTo(i, 0); g.lineTo(i + 128, 128); g.moveTo(i + 128, 0); g.lineTo(i, 128); g.stroke(); } });
export const tyreTexture = () => canvasTex(256, 128, g => { for (let y = 0; y < 3; y++) for (let x = 0; x < 4; x++) { g.fillStyle = '#1b2020'; g.fillRect(x * 64, y * 43, 64, 43); g.fillStyle = y === 2 ? '#e8e9e4' : x % 4 < 2 ? '#c8331a' : '#e8e9e4'; g.fillRect(x * 64 + 3, y * 43 + 5, 58, 33); g.fillStyle = 'rgba(20,24,24,.55)'; for (let k = 0; k < 4; k++) g.fillRect(x * 64 + 3, y * 43 + 9 + k * 8, 58, 2); } });

export const roofPlantKit = () => merge([[B(3.4, 1.7, 2.6), 0xaeb6b3, 0, .85, 0], [cyl(.8, .8, .3, 12), 0x5b6664, -.8, 1.85, 0], [cyl(.8, .8, .3, 12), 0x5b6664, .9, 1.85, 0], [B(1.2, 2.4, 1.6), 0xc9cecb, 3.6, 1.2, .6], [cyl(.05, .05, 4, 5), 0x7b8785, 3.6, 4, .6]]);

export function boardTexture(text) { const c = document.createElement('canvas'); c.width = 128; c.height = 160; const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, 128, 160); g.fillStyle = '#14211d'; g.font = '800 68px Overpass, sans-serif'; g.textAlign = 'center'; g.fillText(text, 64, 104); g.fillRect(0, 0, 128, 12); g.fillRect(0, 148, 128, 12); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t; }

// ---- the car: nose toward +x
/** Smooth skin over a row of cross-sections [x, y, z, half width, half height, squareness]. */
function loft(rows, m = 18) {
  const pos = [], ix = [], P2 = (v, e) => Math.sign(v) * Math.abs(v) ** e; rows.forEach(([x, y, z, w, h, e = .75], i) => { for (let k = 0; k < m; k++) { const a = k / m * Math.PI * 2; pos.push(x, y + P2(Math.sin(a), e) * h, z + P2(Math.cos(a), e) * w); if (i) { const p = (i - 1) * m + k, q = (i - 1) * m + (k + 1) % m; ix.push(p, q, p + m, q, q + m, p + m); } } });
  for (const [i, flip] of [[0, 0], [rows.length - 1, 1]]) { const c = pos.length / 3; pos.push(...rows[i].slice(0, 3)); for (let k = 0; k < m; k++) { const p = i * m + k, q = i * m + (k + 1) % m; flip ? ix.push(c, p, q) : ix.push(c, q, p); } }
  if (rows[0][0] < rows.at(-1)[0]) for (let i = 0; i < ix.length; i += 3) [ix[i], ix[i + 1]] = [ix[i + 1], ix[i]];
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(ix); g.computeVertexNormals(); return g;
}
const UP = new THREE.Vector3(0, 1, 0), prof2 = (pts, w) => extrude(pts, w), plan2 = (pts, w, z) => { const g = extrude(pts, w); g.translate(0, 0, z); return g; };
const strut = (a, b, r = .018) => { const A = new THREE.Vector3(...a), B2 = new THREE.Vector3(...b), d = B2.clone().sub(A), g = cyl(r, r, d.length(), 6); g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(UP, d.normalize())); g.translate(...A.add(B2).multiplyScalar(.5).toArray()); return g; };
const decal = (w, h, draw) => { const c = document.createElement('canvas'); c.width = 512; c.height = Math.round(512 * h / w); draw(c.getContext('2d'), c.width, c.height); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshStandardMaterial({ map: t, transparent: true, roughness: .4, polygonOffset: true, polygonOffsetFactor: -1 })); };

export function buildCar() {
  const car = new THREE.Group(), red = 0xd92f0a, ink = 0x14191a, carbon = 0x23292b, white = 0xf6f6f2, metal = 0x9aa3a4, paint = new THREE.MeshPhysicalMaterial({ vertexColors: true, roughness: .34, metalness: .05, clearcoat: .7, clearcoatRoughness: .18 }), rough = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .78 });
  const plan = (pts, y0, h) => { const g = extrude(pts, h); g.rotateX(-Math.PI / 2); g.translate(0, y0 + h / 2, 0); return g; }, both = f => [1, -1].flatMap(f), torus = (r, t, n = 28) => new THREE.TorusGeometry(r, t, 6, n);
  const parts = [
    // floor with a waisted rear, plank, edge wings and diffuser
    [plan([[-2.05, -.42], [-1.3, -.7], [-.6, -.8], [.7, -.8], [1.05, -.5], [1.05, .5], [.7, .8], [-.6, .8], [-1.3, .7], [-2.05, .42]], .09, .05), carbon], [B(2.9, .03, .3), 0x5b4630, -.4, .07, 0],
    ...both(s => [[B(1.1, .025, .1), ink, -.1, .16, s * .79], [B(.5, .16, .02), ink, .82, .2, s * .62, 0, s * .2], [B(.45, .15, .02), ink, .86, .2, s * .46, 0, s * .14], [B(.5, .24, .02), carbon, -2.12, .2, s * .46], [B(.45, .2, .015), carbon, -2.12, .2, s * .24]]), [B(.62, .03, .94), carbon, -2.16, .2, 0, 0, 0, -.38],
    // survival cell and nose, engine cover with airbox, sidepods with undercut
    [loft([[2.78, .24, 0, .09, .045, .9], [2.6, .27, 0, .13, .07], [2.2, .33, 0, .17, .1], [1.7, .4, 0, .21, .14], [1.2, .47, 0, .27, .18, .65], [.8, .5, 0, .33, .2, .6], [.5, .5, 0, .37, .2, .55], [-.3, .48, 0, .38, .2, .55]]), red], [loft([[2.84, .235, 0, .06, .03, .9], [2.77, .242, 0, .094, .05, .9]]), white],
    [loft([[-.12, .74, 0, .17, .3, .8], [-.3, .72, 0, .22, .32, .8], [-.7, .64, 0, .26, .3, .85], [-1.2, .54, 0, .22, .24, .9], [-1.7, .46, 0, .14, .17], [-2.12, .42, 0, .07, .1]]), red], [loft([[-.09, .93, 0, .11, .085, .8], [-.13, .93, 0, .13, .1, .8]]), ink], [prof2([[-.5, .9], [-1.05, .95], [-1.75, .86], [-1.85, .6], [-1.1, .62]], .025), red],
    ...both(s => [[loft([[.66, .43, s * .56, .17, .13, .5], [.5, .43, s * .57, .21, .15, .5], [.1, .43, s * .57, .23, .16, .55], [-.5, .39, s * .5, .22, .15, .6], [-1.1, .33, s * .36, .17, .12, .7], [-1.7, .28, s * .22, .1, .08, .8]]), red], [loft([[.68, .44, s * .56, .13, .09, .5], [.655, .44, s * .56, .145, .105, .5]]), ink], ...[0, 1, 2, 3].map(i => [B(.1, .012, .16), ink, -.35 - i * .14, .545 - i * .018, s * .5, 0, 0, .12]), [B(.5, .02, .05), white, .15, .595, s * .56]]),
    // cockpit, driver, wheel, headrest
    [loft([[.62, .685, 0, .16, .03, .8], [.45, .69, 0, .25, .035, .7], [.05, .69, 0, .27, .035, .7], [-.12, .7, 0, .2, .03, .8]]), ink], [B(.12, .16, .4), carbon, -.1, .78, 0], ...both(s => [[B(.42, .1, .07), carbon, .1, .73, s * .25]]), [loft([[.14, .66, 0, .2, .08], [-.02, .7, 0, .19, .1]]), 0x2b4f86],
    [new THREE.SphereGeometry(.15, 20, 14), 0xffc93c, .1, .85, 0], [new THREE.SphereGeometry(.153, 20, 8, -1.0, 2.0, 1.2, .55).rotateY(Math.PI / 2 + 1.57), ink, .1, .855, 0], [B(.2, .012, .06), white, .08, 1, 0], [B(.03, .1, .24), ink, .42, .74, 0, 0, 0, .35],
    // halo
    [new THREE.TubeGeometry(new THREE.CatmullRomCurve3([[-.18, .84, .27], [.1, .93, .29], [.42, .965, .2], [.58, .97, 0], [.42, .965, -.2], [.1, .93, -.29], [-.18, .84, -.27]].map(q => new THREE.Vector3(...q))), 36, .032, 8), ink], [strut([.58, .95, 0], [.74, .66, 0], .028), ink],
    // front wing: four stacked elements, endplates and dive planes
    ...[[2.86, .13, .24, 0], [2.68, .17, .15, .14], [2.55, .215, .13, .26], [2.44, .265, .11, .36]].flatMap(([x, y, l, a], i) => both(s => [[B(l, .018, i ? .74 : .92), i === 3 ? white : i % 2 ? red : carbon, x, y + .012, s * (i ? .58 : .47), s * -.05, s * .06, a]])),
    ...both(s => [[plan2([[2.98, .07], [2.98, .2], [2.6, .33], [2.36, .34], [2.36, .07]], .02, s * .955), red], [B(.3, .015, .1), ink, 2.62, .2, s * .99, 0, 0, .2], [strut([2.66, .15, s * .1], [2.6, .26, s * .09], .02), ink]]),
    // rear wing: main plane, flap, endplates, beam wing, swan-neck pylon, actuator and lights
    [B(.3, .025, .96), carbon, -2.36, .84, 0, 0, 0, -.12], [B(.2, .02, .96), white, -2.53, .92, 0, 0, 0, -.55], [B(.18, .02, .7), carbon, -2.3, .48, 0, 0, 0, -.3], [B(.14, .018, .7), carbon, -2.42, .54, 0, 0, 0, -.5], ...both(s => [[plan2([[-2.14, .4], [-2.14, .86], [-2.24, .98], [-2.64, .98], [-2.6, .4]], .022, s * .49), red], [strut([-2.05, .5, s * .05], [-2.3, .9, s * .05], .018), ink]]), [B(.16, .05, .05), metal, -2.42, .94, 0], [B(.05, .16, .1), 0xff2a1a, -2.24, .36, 0], [cyl(.055, .055, .24, 12), metal, -2.12, .5, 0, 0, 0, Math.PI / 2 - .12],
    // mirrors, camera, aerials, pitot
    ...both(s => [[loft([[.86, .75, s * .56, .1, .035], [.76, .755, s * .57, .1, .05]]), red], [B(.012, .06, .16), metal, .755, .755, s * .57], [strut([.8, .72, s * .5], [.72, .6, s * .34], .012), ink]]), [B(.13, .05, .22), 0xffc93c, -.2, 1.08, 0], [strut([-.2, 1, 0], [-.2, 1.07, 0], .02), ink], [strut([1.35, .62, 0], [1.33, .76, 0], .006), ink],
    // wishbones, push rods, track rods, brake ducts
    ...both(s => [[1.85, .2, .24], [-1.72, .16, .1]].flatMap(([x, z, dy], i) => [[strut([x + .3, .4 + dy * .2, s * z], [x, .47, s * .66]), ink], [strut([x - .3, .4 + dy * .2, s * z], [x, .47, s * .66]), ink], [strut([x + .28, .24, s * z], [x, .23, s * .66]), ink], [strut([x - .28, .24, s * z], [x, .23, s * .66]), ink], [strut([x, i ? .3 : .52, s * z], [x, .25, s * .64], .016), metal], [strut([x + (i ? -.14 : .16), .33, s * z], [x + (i ? -.12 : .13), .34, s * .66], .012), ink], [cyl(.17, .17, .1, 16).rotateX(Math.PI / 2), carbon, x, .36, s * .6]])),
  ];
  const body = new THREE.Mesh(merge(parts), paint); car.add(body);
  const word = (t, col, italic = '') => (g, w, h) => { g.fillStyle = col; g.textAlign = 'center'; g.textBaseline = 'middle'; let f = h * .95; do g.font = `${italic} 900 ${f -= 2}px "Google Sans", sans-serif`; while (g.measureText(t).width > w * .96); g.fillText(t, w / 2, h * .54); };
  const stick = (m, x, y, z, rx, ry, rz = 0) => { m.position.set(x, y, z); m.rotation.set(rx, ry, rz); car.add(m); };
  stick(decal(.8, .11, word('ZEPHYR AIR', '#14191a')), -2.655, .915, 0, 0, -Math.PI / 2); for (const s of [1, -1]) { stick(decal(.34, .24, word('27', '#ffffff', 'italic')), -1.38, .775, s * .017, 0, s > 0 ? 0 : Math.PI); stick(decal(.62, .13, word('KITE', '#ffffff', 'italic')), -.08, .43, s * .806, 0, s > 0 ? 0 : Math.PI); stick(decal(.36, .15, word('VELOCE', '#ffffff')), -2.39, .7, s * .505, 0, s > 0 ? 0 : Math.PI); } stick(decal(.26, .24, word('27', '#ffffff')), 1.72, .546, 0, -Math.PI / 2, 0, -Math.PI / 2);
  const sc = document.createElement('canvas'); sc.width = 128; sc.height = 64; { const g = sc.getContext('2d'); g.filter = 'blur(6px)'; g.fillStyle = '#fff'; g.fillRect(14, 14, 100, 36); } const soft = new THREE.CanvasTexture(sc);
  const shade = new THREE.Mesh(new THREE.PlaneGeometry(6.6, 2.9).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0x0c1412, map: soft, transparent: true, opacity: .55, depthWrite: false })); shade.position.y = .05; car.add(shade);
  // tyres with rounded shoulders, sidewall band, dished rim, spokes, wheel nut
  const wheel = w => { const h = w / 2, tyre = new THREE.LatheGeometry([[.225, -h + .02], [.3, -h], [.335, -h + .012], [.356, -h + .045], [.36, -h + .09], [.36, h - .09], [.356, h - .045], [.335, h - .012], [.3, h], [.225, h - .02]].map(q => new THREE.Vector2(...q)), 40).rotateX(Math.PI / 2);
    return merge([[tyre, 0x1a1d1d], ...both(s => [[new THREE.RingGeometry(.272, .29, 40, 1).rotateY(s > 0 ? 0 : Math.PI), 0xf0c419, 0, 0, s * (h + .002)], [torus(.222, .014, 36), metal, 0, 0, s * (h - .015)], [new THREE.CircleGeometry(.222, 36).rotateY(s > 0 ? 0 : Math.PI), 0x2a3032, 0, 0, s * (h - .05)], ...Array.from({ length: 10 }, (_, i) => [B(.2, .022, .03).translate(.115, 0, 0), 0x7d878a, 0, 0, s * (h - .038), 0, 0, i * Math.PI / 5]), [cyl(.045, .05, .05, 12).rotateX(Math.PI / 2), 0xd92f0a, 0, 0, s * (h - .02)]])]); };
  const front = wheel(.32), rear = wheel(.42); car.userData.wheels = [[1.85, .84, front], [1.85, -.84, front], [-1.72, .81, rear], [-1.72, -.81, rear]].map(([x, z, g]) => { const m = new THREE.Mesh(g, rough); m.position.set(x, .36, z); m.rotation.order = 'YXZ'; car.add(m); return m; });
  return car;
}
