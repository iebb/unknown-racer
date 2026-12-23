// Draws any number of vehicles that come and go: as the detailed models close to the camera, as a few plain boxes further off.
import * as THREE from 'three';
import { merge, cityCarKit, boxVanKit } from './props.js';
import { busKit } from './lanetraffic.js';

export const PAINTS = [0xf2f3ef, 0x23292b, 0x8f989a, 0xb3261a, 0x2b4f86, 0xd9d2bd, 0x39584a, 0xc98f2b];
const NEAR = 230, FAR = 3600, B = (x, y, z) => new THREE.BoxGeometry(x, y, z), W = 0xffffff, G = 0x22343c;
const PLAIN = { car: () => merge([[B(4.2, .62, 1.78), W, 0, .66, 0], [B(2.7, .46, 1.52), G, -.4, 1.2, 0], [B(1.45, .1, 1.45), W, -.55, 1.48, 0]]), van: () => merge([[B(5.2, 2.6, 2.2), W, -.7, 1.9, 0], [B(1.7, 1.9, 2.1), 0xe8ebe8, 2.8, 1.4, 0], [B(6.6, .4, 1.9), 0x20292a, .1, .45, 0]]), bus: () => merge([[B(10.6, 1.4, 2.4), W, 0, 1.1, 0], [B(10.6, .95, 2.42), G, 0, 2.25, 0], [B(10.6, .4, 2.4), W, 0, 2.9, 0]]) }, FULL = { car: cityCarKit, van: boxVanKit, bus: busKit };

/** room: how many of each kind there can be. Call begin(eye), then put() for every vehicle, then end(). Places are those of the map: x, y, height z; h heading, t slope. */
export function createCars({ group, mat, room }) {
  const hues = PAINTS.map(h => new THREE.Color(h)), rows = {}; let ex = 0, ey = 0, ez = 0;
  for (const k of ['car', 'van', 'bus']) rows[k] = [[FULL[k], Math.min(room[k], k === 'car' ? 220 : 60)], [PLAIN[k], room[k]]].map(([kit, n], far) => { const m = new THREE.InstancedMesh(kit(), mat, n); m.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(n * 3), 3); m.count = 0; m.frustumCulled = false; m.castShadow = m.receiveShadow = !far; m.name = 'cars'; group.add(m); return { m, n, k: 0, at: m.instanceMatrix.array, ink: m.instanceColor.array }; });
  return {
    begin(eye) { ex = eye.x; ey = -eye.z; ez = eye.y; for (const k in rows) for (const q of rows[k]) q.k = 0; },
    put(kind, hue, x, y, z, h, t = 0, size = 1) {
      const d = (x - ex) ** 2 + (y - ey) ** 2 + (z - ez) ** 2; if (d > FAR * FAR) return; const [a, b] = rows[kind], q = d < NEAR * NEAR && a.k < a.n ? a : b; if (q.k >= q.n) return; const o = q.k * 16, i = q.k++ * 3, c = q.at, ch = Math.cos(h) * size, sh = Math.sin(h) * size, ct = Math.cos(t), st = Math.sin(t), p = hues[hue];
      c[o] = ch * ct; c[o + 1] = st * size; c[o + 2] = -sh * ct; c[o + 3] = 0; c[o + 4] = -ch * st; c[o + 5] = ct * size; c[o + 6] = sh * st; c[o + 7] = 0; c[o + 8] = sh; c[o + 9] = 0; c[o + 10] = ch; c[o + 11] = 0; c[o + 12] = x; c[o + 13] = z; c[o + 14] = -y; c[o + 15] = 1; q.ink[i] = p.r; q.ink[i + 1] = p.g; q.ink[i + 2] = p.b;
    },
    end() { for (const k in rows) for (const q of rows[k]) { q.m.count = q.k; q.m.visible = q.k > 0; if (!q.k) continue; for (const [a, n] of [[q.m.instanceMatrix, 16], [q.m.instanceColor, 3]]) { a.clearUpdateRanges(); a.addUpdateRange(0, q.k * n); a.needsUpdate = true; } } },
    get shown() { return Object.fromEntries(Object.entries(rows).map(([k, v]) => [k, v.map(q => q.k)])); },
  };
}
