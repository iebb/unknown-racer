// Models for the transport networks: tram cars, monorail trim, shelters, poles and buffers. Vehicles point along +x with the top of
// the rail at y = 0; everything that stands beside a street has its back at +z.
import * as THREE from 'three';
import { merge } from './props.js';

const B = (x, y, z) => new THREE.BoxGeometry(x, y, z), cyl = (a, b, h, n = 8) => new THREE.CylinderGeometry(a, b, h, n);
const WHITE = 0xffffff, DARK = 0x2a3336, GLASS = 0x22343c, STEEL = 0x8f989a, both = f => [1, -1].map(f);

/** A tram car comes in three pieces: the paintwork takes the colour of its line, the trim keeps its own, the windows glow at night. */
export const tramPaint = end => merge([[B(end ? 6.7 : 7.9, .95, 2.46), WHITE, end ? -.65 : 0, .98, 0], [B(end ? 6.5 : 7.9, .36, 2.4), WHITE, end ? -.75 : 0, 3.02, 0], ...(end ? [[B(1.25, .9, 2.24), WHITE, 3.25, .96, 0], [B(.5, .62, 1.9), WHITE, 3.95, .86, 0], [B(.9, .3, 2.2), WHITE, 2.8, 2.98, 0, 0, 0, -.12]] : [])]);
export const tramTrim = end => merge([[B(end ? 6.6 : 7.6, .34, 2.24), DARK, end ? -.6 : 0, .38, 0], [B(2.7, .34, 1.7), 0xb9c0be, end ? -1.4 : -2.2, 3.36, 0], ...both(s => [B(1.35, 2.05, .06), 0xdfe3de, end ? -.9 : 1.7, 1.66, s * 1.235]),
  ...(end ? [[B(.62, 2.5, 2.06), DARK, -4.18, 1.78, 0], [B(1, .3, 2), DARK, 3.4, .36, 0], ...both(s => [B(.08, .16, .42), 0xfff3c4, 4.21, 1, s * .66])] : [[B(1.2, .16, 1.2), STEEL, 1.6, 3.28, 0], [B(1.5, .07, .07), DARK, 1.15, 3.92, 0, 0, 0, .9], [B(1.45, .07, .07), DARK, 1.15, 4.85, 0, 0, 0, -.72], [B(.1, .06, 1.5), DARK, 1.7, 5.36, 0]])]);
export const tramGlass = end => merge([[B(end ? 6.5 : 7.86, 1.3, 2.44), GLASS, end ? -.75 : 0, 2.16, 0], ...(end ? [[B(.34, 1.62, 2.12), GLASS, 2.95, 2.14, 0, 0, 0, .5]] : []), ...both(s => [B(1.05, 1.5, .07), GLASS, end ? -.9 : 1.7, 1.86, s * 1.24])]);
/** What a monorail car wears on top of the plain one: a stripe in the colour of its line, and lit windows. */
export const monoStripe = end => merge([[B(end ? 7.44 : 9.02, .4, 2.6), WHITE, end ? -.8 : 0, .82, 0]]);
export const monoGlass = end => merge([[B(end ? 7.2 : 8.7, .78, 2.58), GLASS, end ? -.8 : 0, 1.82, 0]]);
export const trainGlass = () => merge([[B(17.4, .85, 2.99), GLASS, 0, 2.95, 0]]);

export const shelterKit = () => merge([[B(6.2, .12, 1.5), 0xe9ece6, 0, 2.52, 0], [B(6.3, .2, .06), DARK, 0, 2.5, -.77], ...[-2.9, 0, 2.9].map(x => [B(.09, 2.5, .09), DARK, x, 1.25, .6]), [B(3.4, .07, .42), 0xa9794a, -.9, .5, .36], ...[-2.3, .5].map(x => [B(.07, .5, .36), DARK, x, .25, .36]), [B(.5, .95, .5), 0x4d6a63, 3.6, .48, .3]]);
export const shelterGlass = () => merge([[B(5.7, 1.75, .05), 0x8fb0b6, 0, 1.32, .62], [B(.05, 1.75, 1), 0x8fb0b6, -2.95, 1.32, .12]]);
export const shelterLight = () => merge([[B(5.4, .05, .2), 0xfff3d6, 0, 2.43, -.1], [B(.14, 1.7, 1.02), 0xeaf0ea, 2.95, 1.3, .12]]);
/** Pole between the tracks of an avenue, with an arm over each. */
export const armPoleKit = () => merge([[cyl(.075, .12, 6.4), 0x4a5557, 0, 3.2, 0], [B(.07, .07, 3.9), 0x4a5557, 0, 5.95, 0], [B(.05, .05, 2), 0x4a5557, 0, 6.12, .95, .16], [B(.05, .05, 2), 0x4a5557, 0, 6.12, -.95, -.16], [cyl(.05, .1, .2, 6), 0xc9a24a, 0, 6.48, 0]]);
export const poleKit = () => merge([[cyl(.08, .13, 6.6), 0x4a5557, 0, 3.3, 0], [cyl(.2, .24, .3), 0x3a4543, 0, .15, 0]]);
export const bufferKit = () => merge([[B(.35, .5, 2.4), 0xd8321a, 0, .95, 0], [B(.36, .5, .7), 0xf4f3ec, 0, .95, 0], ...both(s => [B(1.2, .16, .16), DARK, .5, .6, s * .75, 0, 0, -.6]), ...both(s => [B(.2, .9, .2), DARK, 0, .5, s * .75]), [B(1.8, .3, 2.5), 0xb9bdb6, .3, .12, 0]]);
export const planterKit = () => merge([[B(2.4, .6, 2.4), 0xb9b3a0, 0, .3, 0], [B(2.1, .1, 2.1), 0x6f8f55, 0, .62, 0], [cyl(.12, .16, 1.9, 6), 0x7a6046, 0, 1.5, 0], [new THREE.IcosahedronGeometry(1.35, 1), 0x6f9a55, 0, 3.2, 0]]);
