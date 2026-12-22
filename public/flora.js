// Trees for the places in settings.js, beside the pines, oaks, birches and palms of props.js. White and near-white parts take the tint of the tree.
import * as THREE from 'three';
import { merge, clump, pineKit, oakKit, birchKit, palmKit } from './props.js';

const cyl = (a, b, h, n = 7) => new THREE.CylinderGeometry(a, b, h, n), TAU = Math.PI * 2;
/** An umbrella thorn: a forked trunk under flat layers of leaves. */
const acaciaKit = () => merge([[cyl(.2, .42, 4.4), 0x7d6448, 0, 2, 0], [cyl(.1, .2, 3.4, 5), 0x7d6448, 1, 5.2, .2, 0, 0, -.7], [cyl(.1, .2, 3.4, 5), 0x7d6448, -1.1, 5.1, -.3, 0, 0, .75], [cyl(.09, .17, 3, 5), 0x7d6448, 0, 5.2, 1, .7], [clump(3.7, 1, 11, .24), 0xf2f5e6, .5, 6.9, .2], [clump(2.7, 1, 12, .26), 0xffffff, -1.7, 7.5, -.9], [clump(2.2, 1, 13, .28), 0xdfe5cf, 2, 7.6, 1.3], [clump(1.7, 1, 14, .3), 0xe8eddb, .1, 6.6, -2.4]]);
/** A cypress: one tall dark flame. */
const cypressKit = () => merge([[cyl(.14, .22, 1.6, 6), 0x6b5138, 0, .6, 0], [clump(1.25, 1, 21, 2.5), 0xe3eadc, 0, 4.2, 0], [clump(1.15, 1, 22, 2.9), 0xffffff, .08, 7.6, .05], [clump(.8, 1, 23, 3), 0xeef3e8, -.05, 11, 0]]);
/** An oil palm: a thick short trunk, a full round crown of long hanging fronds. */
const oilPalmKit = () => { const p = [[cyl(.42, .56, 5, 8), 0x7a664c, 0, 2.3, 0], [clump(.95, 1, 31, .8), 0x8a6a44, 0, 4.9, 0]]; for (let ring = 0; ring < 3; ring++) for (let i = 0; i < 9; i++) { const a = i / 9 * TAU + ring * .4, up = [.55, .12, -.4][ring], L = [3.4, 4.2, 3.7][ring], pos = [], bend = t => [Math.cos(up - t * 1.05) * L * t * .95, Math.sin(up - t * .62) * L * t * .9]; for (let k = 0; k < 3; k++) { const [x0, y0] = bend(k / 3), [x1, y1] = bend((k + 1) / 3), w0 = [.12, .62, .6][k], w1 = [.62, .6, .05][k]; for (const s of [1, -1]) { const A = [x0, y0, 0], B = [x1, y1, 0], C = [x1, y1 - w1 * .4, s * w1], D = [x0, y0 - w0 * .4, s * w0]; pos.push(...A, ...(s > 0 ? [...C, ...B] : [...B, ...C]), ...A, ...(s > 0 ? [...D, ...C] : [...C, ...D])); } } const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.computeVertexNormals(); g.rotateY(a); p.push([g, [0xffffff, 0xeaf2df, 0xd3dfc4][ring], 0, 5.2, 0]); } return merge(p); };

export const FLORA = { pine: pineKit, oak: oakKit, birch: birchKit, palm: palmKit, acacia: acaciaKit, cypress: cypressKit, oilpalm: oilPalmKit };
/** Which kind stands at a spot: kinds keep together in groves, with a few strays. */
export function sortTrees(kinds, spots) { const out = kinds.map(() => []), sum = kinds.reduce((a, k) => a + k[1], 0); spots.forEach((s, i) => { const g = (Math.sin(s.x * .013 + 1.7) + Math.sin(s.y * .015 - .6) + Math.sin((s.x + s.y) * .008) + 3) / 6, v = Math.max(0, Math.min(.9999, .62 * (g * 1.5 - .25) + .38 * ((i * .618034) % 1))) * sum; let t = 0, k = 0; while (k < kinds.length - 1 && (t += kinds[k][1]) < v) k++; out[k].push(s); }); return out; }
