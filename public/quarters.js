// What gives a city circuit its character: hotels in neon along the strip, a crenellated wall beside the old town, piers full of yachts.
// world.js decides where these things stand; this only draws them.
import * as THREE from 'three';

const NEON = [0xff3fa4, 0x35d6ff, 0xffc23d, 0x9a5bff, 0xff4a35, 0x3df0b0], SKIN = [0xc9a566, 0xa47a58, 0xf1e6d0, 0xd9a893, 0x86a9ab, 0xe3cfa2];

/** One hotel, as boxes for the scene's own façade: a podium along the street and one of four towers. The road lies on the -v side. */
export function hotel(b, { bodies, caps, plant, bars, shift, ads }) {
  const g = b.z, H = b.top - b.z + b.h, W = b.w, D = b.d, tint2 = SKIN[b.tone], face = b.hotel === 2 ? 1 : 2, glow = NEON[b.tone], other = NEON[(b.tone + 2 + Math.floor(b.seed * 3)) % 6];
  const part = (u, v, turn, z0, z1, wd, dp, st = face) => { const [x, y] = shift(b, u, v), q = { ...b, x, y, rot: b.rot + turn }; bodies.push({ b: q, z0: g + z0, h: z1 - z0, wd, dp, st, tint2 }); caps.push({ b: q, z: g + z1, wd: wd + .7, dp: dp + .7 }); return q; };
  const bar = (u, v, z0, z1, wd, dp, color, turn = 0) => { const [x, y] = shift(b, u, v); bars.push({ x, y, rot: b.rot + turn, z0: g + z0, z1: g + z1, wd, dp, color }); };
  part(0, 0, 0, -2, 9, W, D, 2); bar(0, -D / 2 - .5, 8.2, 9.1, W + 1, .5, glow); for (let u = -W / 2 + 2; u <= W / 2 - 2; u += 3.2) bar(u, -D / 2 - .7, 6.6, 7.3, .7, .3, other);
  let front = 0, half = W * .45, top = H;
  if (b.hotel === 0) { part(0, 1, 0, 9, H - 6, W * .9, D * .52); part(0, 1, 0, H - 6, H + 3, W * .34, D * .6); front = 1 - D * .3; top = H + 3; half = W * .17; for (const s of [-1, 1]) bar(s * W * .45, 1 - D * .27, 9, H - 6, .55, .55, glow); }
  else if (b.hotel === 1) { for (const s of [-1, 1]) part(s * W * .235, 2.6, s * .2, 9, H, W * .47, D * .42); part(0, 1, 0, 9, H + 6, 8, D * .56); front = 1 - D * .28; half = 4; top = H + 6; for (const s of [-1, 1]) bar(s * 4, front - .2, 9, top, .6, .6, glow); }
  else if (b.hotel === 2) { const n = 7; for (let k = 0; k < n; k++) { const a = (k - 3) / 3; part(a * W * .4, 5 * a * a - 1.5, a * .3, 9, H, W * .4 / 3 + .9, D * .42); } front = -1.5 - D * .21; for (const s of [-1, 1]) bar(s * W * .455, 3.4 - D * .1, 9, H, .5, .5, glow); half = W * .2; }
  else { let lo = 9; [.9, .7, .46].forEach((s, k) => { const hi = [.5, .8, 1][k] * H; part(0, 1, 0, lo, hi, W * s, D * (.72 - k * .14)); bar(0, 1 - D * (.36 - k * .07) - .3, hi - .9, hi, W * s, .4, k % 2 ? other : glow); lo = hi; }); front = 1 - D * .22; half = W * .23; }
  bar(0, front - .5, top - 1.1, top, half * 2, .5, glow); bar(0, front - .6, top - 7, top - 2.4, half * 1.1, .4, other); plant.push({ b, z: g + top + .3, roof: .7 });
  // the sign by the forecourt: a pole, two lit panels and a crown
  const u = (b.seed < .5 ? -1 : 1) * (W / 2 - 4), v = -D / 2 - 2.6, h = 15 + b.seed * 9; bar(u, v, -1, h - 9, .9, .9, 0xd9d4c8); bar(u, v, h - 9, h - 3.6, 6.4, 1, glow); bar(u, v, h - 3.2, h, 5, 1.1, other); bar(u, v, h + .2, h + .8, 6.6, 1.2, NEON[(b.tone + 1) % 6]); { const [x, y] = shift(b, u, v); ads.hotel({ x, y, rot: b.rot, panel: g + h - 6.3, crown: g + h - 1.6, glow, other, seed: b.seed }); }
}

export function drawQuarters({ w, group, many, put, V, flat, vary, bars, tmp }) {
  if (bars.length) { const mat = flat({ roughness: .5 }); mat.userData = { neon: 1.25 }; many(new THREE.BoxGeometry(1, 1, 1), mat, bars, (m, q, i) => { put(m, i, V(q.x, q.y, (q.z0 + q.z1) / 2), q.rot, q.wd, q.z1 - q.z0, q.dp); m.setColorAt(i, tmp.setHex(q.color)); }, false); }
  // the town wall: a thick wall with a walk along the top, merlons on both edges, and round towers at its ends and in between
  const stone = flat({}), blocks = [], teeth = [], towers = [], hue = [0xcdb083, 0xc6a87b, 0xd3b88c];
  for (const { pts, side } of w.ramparts || []) {
    const top = pts.map((p, i) => { let z = -1e9; for (let j = -3; j <= 3; j++) { const q = pts[Math.max(0, Math.min(pts.length - 1, i + j))]; z = Math.max(z, q[2], q[3]); } return z + 8.6; });
    for (let i = 1; i < pts.length; i++) {
      const [a, b] = [pts[i - 1], pts[i]], l = Math.hypot(b[0] - a[0], b[1] - a[1]), rot = Math.atan2(b[1] - a[1], b[0] - a[0]), x = (a[0] + b[0]) / 2, y = (a[1] + b[1]) / 2, z = (top[i - 1] + top[i]) / 2, z0 = Math.min(a[2], b[2]) - 2; blocks.push({ x, y, rot, z0, z1: z, l: l + .5, d: 2.8 }); blocks.push({ x, y, rot, z0, z1: z0 + 4.4, l: l + .5, d: 3.6 });
      for (const f of [-.25, .25]) for (const s of [1, -1]) teeth.push({ x: x + Math.cos(rot) * f * l - Math.sin(rot) * s * 1.2, y: y + Math.sin(rot) * f * l + Math.cos(rot) * s * 1.2, rot, z: z + .55, l: l * .3, d: .5 });
    }
    pts.forEach((p, i) => { if ((i === 0 || i === pts.length - 1 || (i % 12 === 0 && i < pts.length - 6)) && towers.every(t => Math.hypot(t.x - p[0], t.y - p[1]) > 11)) { towers.push({ x: p[0], y: p[1], z0: p[2] - 2, z1: top[i] + 3.2 }); for (let k = 0; k < 9; k++) { const a = k / 9 * Math.PI * 2; teeth.push({ x: p[0] + Math.cos(a) * 3.9, y: p[1] + Math.sin(a) * 3.9, rot: a + Math.PI / 2, z: top[i] + 4.8, l: 1.5, d: .6 }); } } });
  }
  const box = new THREE.BoxGeometry(1, 1, 1);
  many(box, stone, blocks, (m, q, i) => { put(m, i, V(q.x, q.y, (q.z0 + q.z1) / 2), q.rot, q.l, q.z1 - q.z0, q.d); m.setColorAt(i, tmp.setHex(hue[i % 3])); });
  many(box, stone, teeth, (m, q, i) => { put(m, i, V(q.x, q.y, q.z), q.rot, q.l, 1.2, q.d); m.setColorAt(i, tmp.setHex(hue[(i >> 1) % 3])); });
  many(new THREE.CylinderGeometry(3.7, 4.3, 1, 18), stone, towers, (m, q, i) => { put(m, i, V(q.x, q.y, (q.z0 + q.z1) / 2), i, 1, q.z1 - q.z0, 1); m.setColorAt(i, tmp.setHex(hue[i % 3])); });
  many(new THREE.CylinderGeometry(4.3, 4.1, 1.1, 18), stone, towers, (m, q, i) => { put(m, i, V(q.x, q.y, q.z1 + .5), i); m.setColorAt(i, tmp.setHex(0xb99a6c)); });
  // piers: a deck on posts, with a lamp at the end
  const deck = flat({ color: 0xc9b08a }), post = flat({ color: 0x8b7a62 }); many(box, deck, w.piers || [], (m, p, i) => put(m, i, V(p.x + Math.cos(p.h) * (p.len / 2 + 1), p.y + Math.sin(p.h) * (p.len / 2 + 1), w.sea + 1.15), p.h, p.len + 4, .35, 2.7));
  many(new THREE.CylinderGeometry(.22, .22, 3, 6), post, (w.piers || []).flatMap(p => Array.from({ length: Math.floor(p.len / 9) }, (_, k) => [1, -1].map(s => ({ p, u: 8 + k * 9, s }))).flat()), (m, { p, u, s }, i) => put(m, i, V(p.x + Math.cos(p.h) * u - Math.sin(p.h) * s * 1.2, p.y + Math.sin(p.h) * u + Math.cos(p.h) * s * 1.2, w.sea + .4), 0), false);
}
