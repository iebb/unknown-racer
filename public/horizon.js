// What lies past the edge of the map. From above the circuit is a model on a table; from the road it needs a country, a sea
// or the rest of the town around it, so this ring only shows when the camera is close to the ground.
import * as THREE from 'three';
import { smooth } from './world.js';

const RINGS = [0, 24, 70, 160, 330, 640, 1200, 2200, 3800];

export function buildHorizon({ w, onLand, shade, pal, flat, grassy, facade, water, r, nature = {} }) {
  const far = new THREE.Group(), { x0, x1, y0, y1 } = w.box, cx = (x0 + x1) / 2, cy = (y0 + y1) / 2, hw = (x1 - x0) / 2, hh = (y1 - y0) / 2, rim = [], G = 36, tint = new THREE.Color(), O = new THREE.Object3D();
  const run = (ax, ay, bx, by) => { const m = Math.ceil(Math.hypot(bx - ax, by - ay) / G); for (let i = 0; i < m; i++) rim.push({ x: ax + (bx - ax) * i / m, y: ay + (by - ay) * i / m, h: Math.atan2(by - ay, bx - ax) }); };
  run(x0, y0, x1, y0); run(x1, y0, x1, y1); run(x1, y1, x0, y1); run(x0, y1, x0, y0); const M = rim.length;
  for (const p of rim) { p.z = onLand(Math.max(x0 + .5, Math.min(x1 - .5, p.x)), Math.max(y0 + .5, Math.min(y1 - .5, p.y))); p.city = w.isCity(p.x, p.y); p.fx = (p.x - cx) / hw; p.fy = (p.y - cy) / hh; }
  rim.forEach((p, i) => { let z = 0; for (let j = -4; j <= 4; j++) z += rim[(i + j + M) % M].z; p.zs = z / 9; });
  const alpine = w.form === 'alpine', sea = w.form === 'lake' || w.form === 'isle' ? null : w.sea, hill = (x, y) => .5 + .25 * Math.sin(x * .0021 + 1.3) + .25 * Math.sin(y * .0027 - x * .0008) + .16 * Math.sin((x + y) * .0061) + .07 * Math.sin((x - y) * .017);
  const at = (p, d) => { const x = p.x + p.fx * d, y = p.y + p.fy * d, dry = sea === null ? 1 : smooth(sea + 3, sea + 11, p.zs), z = p.z + (p.zs - p.z) * smooth(0, 180, d) + dry * Math.max(0, hill(x, y)) * smooth(60, 1700, d) * (alpine ? 520 : p.city ? 30 : 95) - (1 - dry) * Math.min(20, d * .1); return [x, z, -y, dry]; };
  const vp = [], vc = [], ix = [], put = (k, i) => k * (M + 1) + i; RINGS.forEach((d, k) => { for (let i = 0; i <= M; i++) { const p = rim[i % M], [x, z, y] = at(p, d); vp.push(x, z, y); shade(tint, x, -y, { z, d: 200, city: p.city ? 1 : 0, water: 200 }); if (p.city) tint.lerp(pal.grass, smooth(700, 1300, d)); if (alpine) tint.lerp(pal.rock, smooth(150, 260, z)).lerp(pal.snow, smooth(270, 330, z)); vc.push(tint.r, tint.g, tint.b); if (k && i) ix.push(put(k - 1, i - 1), put(k, i - 1), put(k, i), put(k - 1, i - 1), put(k, i), put(k - 1, i)); } });
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(vp, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(vc, 3)); g.setIndex(ix); g.computeVertexNormals(); far.add(new THREE.Mesh(g, grassy));
  if (sea !== null) { const sp = [], si = []; [0, 3800].forEach((d, k) => { for (let i = 0; i <= M; i++) { const p = rim[i % M]; sp.push(p.x + p.fx * d, w.sea, -(p.y + p.fy * d)); if (k && i) si.push(i - 1, put(1, i - 1), put(1, i), i - 1, put(1, i), i); } }); const s = new THREE.BufferGeometry(); s.setAttribute('position', new THREE.Float32BufferAttribute(sp, 3)); s.setIndex(si); s.computeVertexNormals(); far.add(new THREE.Mesh(s, water)); }
  const between = (i, f, d) => { const a = at(rim[i], d), b = at(rim[(i + 1) % M], d); return a.map((v, k) => v + (b[k] - v) * f); }, sheet = (geo, mat, list, fn) => { if (!list.length) return; const m = new THREE.InstancedMesh(geo, mat, list.length); list.forEach((q, i) => { fn(q, i); O.updateMatrix(); m.setMatrixAt(i, O.matrix); m.setColorAt(i, tint); }); far.add(m); return m; };

  // woods in the open country
  const woods = []; for (let k = 0; k < 5200 * Math.min(1, nature.many ?? 1) && woods.length < 1500; k++) { const i = Math.floor(r() * M); if (rim[i].city) continue; const d = 6 + 1100 * r() ** 1.6, [x, z, y, dry] = between(i, r(), d); if (dry < .9 || Math.sin(x * .011) + Math.cos(y * .013) + Math.sin((x + y) * .006) < .1 + r() * .7) continue; woods.push([x, z, y, .8 + r() * 1.1]); }
  const leaf = (geo, list, hues) => sheet(geo, flat({}), list, ([x, z, y, s], i) => { O.position.set(x, z - .4, y); O.rotation.set(0, i, 0); O.scale.set(s, s * (.85 + (i % 5) * .09), s); tint.setHex(hues[i % hues.length]); });
  const tall = nature.trees?.find(k => k[0] === 'pine' || k[0] === 'cypress'), round = nature.trees?.filter(k => k !== tall).flatMap(k => k[2]), share = !nature.trees ? 1 / 3 : tall ? tall[1] : 0, high = (_, i) => alpine || (i * .618034) % 1 < share;
  leaf(new THREE.ConeGeometry(4, 14, 6).translate(0, 7.5, 0), woods.filter(high), tall?.[2] || [0x4d7a5c, 0x3f6b55, 0x5c8a63]); leaf(new THREE.IcosahedronGeometry(5, 1).scale(1, .9, 1).translate(0, 6, 0), woods.filter((_, i) => !high(_, i)), round?.length ? round : [0x7a9f57, 0x6a9155, 0x8bab5e]);

  // the town carries on in blocks
  const blocks = []; rim.forEach((p, i) => { if (!p.city) return; for (let k = 0, d = 20; d < 1100; k++, d += 30 + k * 1.6) { if (r() < .16) continue; const [x, z, y, dry] = between(i, .5, d); if (dry < .95) continue; const s = 1 + d / 1400, tall = r() < .06 ? 34 + r() * 40 : 8 + r() * 13; blocks.push({ x, y, z, h: tall + 3, w: (17 + r() * 13) * s, d: (13 + r() * 6) * s, rot: p.h + (r() - .5) * .06, st: tall > 34 ? 1 + Math.floor(r() * 2) : r() < .3 ? 2 : 0, hue: [0xf0e8d6, 0xdccfb8, 0xe8d0b4, 0xcfd6d4, 0xdeb795, 0xbfcacb][Math.floor(r() * 6)] }); } });
  const m = sheet(new THREE.BoxGeometry(1, 1, 1), facade, blocks, q => { O.position.set(q.x, q.z - 3 + q.h / 2, q.y); O.rotation.set(0, q.rot, 0); O.scale.set(q.w, q.h, q.d); tint.setHex(q.hue); }); if (m) m.geometry.setAttribute('info', new THREE.InstancedBufferAttribute(new Float32Array(blocks.flatMap(q => [q.st, Math.abs(q.x) % 97, 3 - q.h / 2])), 3));
  far.traverse(o => { if (o.isMesh) { o.receiveShadow = false; o.castShadow = false; o.frustumCulled = false; } }); return far;
}
