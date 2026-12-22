// The safety car: a fast road car with a long bonnet, a glass cabin, a wing and a bar of lights on the roof. x points forward, y up, metres.
import * as THREE from 'three';
import { merge } from './props.js';

const B = (x, y, z) => new THREE.BoxGeometry(x, y, z), INK = 0x14191a, AMBER = 0xffa81a, cyl = (a, b, h, n = 24) => new THREE.CylinderGeometry(a, b, h, n).rotateX(Math.PI / 2);
/** A smooth skin over cross-sections [x, sill width, waist width, top width, sill height, waist height, top height], all widths from the middle. */
function skin(cuts, steps = 5) {
  const rows = [], mix = (a, b, c, d, t) => .5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t * t * t), at = i => cuts[Math.max(0, Math.min(cuts.length - 1, i))];
  for (let i = 0; i < cuts.length - 1; i++) for (let s = 0; s < steps + (i === cuts.length - 2); s++) rows.push(at(i).map((_, k) => mix(at(i - 1)[k], at(i)[k], at(i + 1)[k], at(i + 2)[k], s / steps)));
  const ring = ([x, a, b, c, l, m, h]) => { const half = [[0, l], [a, l], [(a + b) / 2 + .015, l + (m - l) * .3], [b, m - (m - l) * .28], [b - .012, m], [(b + c) / 2 + .02, m + (h - m) * .66], [c * .72, h - .004], [0, h]]; return [...half.map(([z, y]) => [x, y, z]), ...half.slice(1, -1).reverse().map(([z, y]) => [x, y, -z])]; };
  const pts = rows.map(ring), w = pts[0].length, pos = pts.flat(2), idx = []; for (let i = 0; i < rows.length - 1; i++) for (let j = 0; j < w; j++) { const a = i * w + j, b = i * w + (j + 1) % w; idx.push(a, a + w, b, b, a + w, b + w); }
  for (const [i, turn] of [[0, 1], [rows.length - 1, 0]]) { const m = pos.length / 3; pos.push(rows[i][0], (rows[i][4] + rows[i][6]) / 2, 0); for (let j = 0; j < w; j++) { const a = i * w + j, b = i * w + (j + 1) % w; idx.push(m, turn ? a : b, turn ? b : a); } }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals(); return g;
}
const HULL = [[-2.3, .66, .8, .62, .46, .78, .9], [-2.12, .84, .95, .74, .3, .82, .99], [-1.38, .92, 1.02, .76, .2, .84, .96], [-.45, .9, .95, .74, .17, .8, .91], [.6, .9, .95, .72, .17, .78, .9], [1.36, .9, 1, .72, .18, .78, .85], [1.95, .84, .93, .6, .2, .66, .73], [2.26, .66, .76, .48, .25, .52, .58], [2.35, .5, .6, .36, .3, .45, .5]];
const CABIN = [[-2, .5, .56, .4, .9, .93, .97], [-1.35, .64, .7, .46, .9, 1.02, 1.2], [-.62, .7, .76, .54, .88, 1.06, 1.31], [-.05, .7, .76, .54, .88, 1.04, 1.3], [.5, .68, .72, .52, .87, .98, 1.12], [1.02, .6, .64, .5, .84, .87, .9]];
const ROOF = [[-1.3, .3, .47, .4, 1.16, 1.19, 1.235], [-.62, .34, .56, .46, 1.24, 1.285, 1.328], [.02, .34, .54, .44, 1.23, 1.27, 1.31]];

/** The door: large letters on both sides. */
function lettering() { const c = document.createElement('canvas'); c.width = 512; c.height = 96; const g = c.getContext('2d'); g.fillStyle = '#14211d'; g.font = '900 88px "Big Shoulders", sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('SAFETY CAR', 256, 52, 500); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t; }

/** Returns { car, lights(on, first) }: on: the bar is lit, first: which half is bright now. */
export function buildCoupe() {
  const car = new THREE.Group(), paint = new THREE.MeshPhysicalMaterial({ vertexColors: true, roughness: .32, metalness: .15, clearcoat: .7, clearcoatRoughness: .2 }), dull = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .6 }), glass = new THREE.MeshPhysicalMaterial({ vertexColors: true, roughness: .12, metalness: .3, clearcoat: 1 });
  const wheels = [[1.42, 1], [1.42, -1], [-1.38, 1], [-1.38, -1]], add = (parts, mat, shade = false) => { const m = new THREE.Mesh(merge(parts), mat); m.castShadow = shade; car.add(m); return m; };
  add([[skin(HULL), 0xe9ebe8], [skin(ROOF), 0xe9ebe8], ...[1, -1].map(s => [B(.16, .1, .22), 0xe9ebe8, .56, .98, s * .92])], paint, true); add([[skin(CABIN), 0x18242a]], glass, true);
  add([[B(1.3, .012, .34), 0xd92f0a, 1.24, .866, 0, 0, 0, -.075], [B(.62, .012, .34), 0xd92f0a, -.62, 1.331, 0], [B(.3, .035, 1.72), INK, -2.12, 1.24, 0, 0, 0, .1], ...[.42, -.42].map(z => [B(.09, .28, .03), INK, -2.1, 1.1, z]), ...[1, -1].map(s => [B(2, .07, .05), INK, 0, .2, s * .93]), [B(.1, .16, 1), INK, 2.3, .34, 0], [B(.12, .14, 1.3), INK, -2.24, .36, 0], [B(.3, .05, 1.04), INK, -.42, 1.35, 0], ...[.3, -.3].map(z => [B(.05, .05, .1), 0xb9bfbd, -2.31, .34, z]),
    ...wheels.flatMap(([x, s]) => [[cyl(.4, .4, .3), 0x0c1011, x, .37, s * .87], [cyl(.345, .345, .26), 0x1a1f20, x, .345, s * .905], [cyl(.235, .235, .02), 0x8f9896, x, .345, s * 1.034], ...[0, 1, 2, 3, 4].map(k => [B(.05, .22, .03), 0x2a3132, x + Math.sin(k * 1.2566) * .11, .345 + Math.cos(k * 1.2566) * .11, s * 1.045, 0, 0, -k * 1.2566])])], dull);
  const glow = new THREE.MeshBasicMaterial({ vertexColors: true }); add([...[1, -1].flatMap(s => [[B(.2, .05, .34), 0xfffbe8, 2.13, .6, s * .56, 0, s * .42, -.3], [B(.05, .05, .5), 0xff3120, -2.3, .78, s * .5, 0, -s * .1, 0]]), [B(.03, .02, .5), 0xff3120, -2.305, .78, 0]], glow);
  const t = lettering(); for (const s of [1, -1]) { const m = new THREE.Mesh(new THREE.PlaneGeometry(1.25, .235), new THREE.MeshBasicMaterial({ map: t, transparent: true, polygonOffset: true, polygonOffsetFactor: -3 })); m.position.set(.02, .6, s * .966); if (s < 0) m.rotation.y = Math.PI; car.add(m); }
  const lamps = [1, -1].map(s => { const m = new THREE.Mesh(B(.22, .1, .46), new THREE.MeshBasicMaterial({ color: AMBER })); m.position.set(-.42, 1.42, s * .27); car.add(m); return m; });
  return { car, lights(on, first) { lamps.forEach((m, i) => m.material.color.setHex(on && first === !i ? AMBER : 0x4a2a06)); } };
}
