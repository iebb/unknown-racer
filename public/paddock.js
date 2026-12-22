// Everything behind the garages: team hospitality units, race trucks backed into a row, media and medical centres,
// the television compound, a car park and the fence around it all. Kits face -z, like the garages.
import * as THREE from 'three';
import { merge, personKit, cityCarKit } from './props.js';

const B = (x, y, z) => new THREE.BoxGeometry(x, y, z), cyl = (a, b, h, n = 10) => new THREE.CylinderGeometry(a, b, h, n), W = 0xf4f5f1, G = 0x2a4450, S = 0x8b9596, D = 0x20292a;
/** Three floors of glass with a roof terrace. The coloured parts are a second kit so every team can have its own. */
const unitKit = () => { const p = [[B(15, .4, 10.6), 0xcfcdc3, 0, .2, 0]];
  for (let k = 0; k < 2; k++) { const y = .4 + k * 3.5; p.push([B(14, 3.1, 9 - k * .6), G, 0, y + 1.55, .3], [B(14.8, .4, 10 - k * .4), W, 0, y + 3.3, .1]); for (let i = -4; i <= 4; i++) p.push([B(.12, 3.1, .2), 0xdfe4e0, i * 1.72, y + 1.55, -4.28 + k * .3]); p.push([B(3.2, 3.1, 9.2), W, 5.6, y + 1.55, .35]); }
  p.push([B(8, 2.7, 6), G, -2.6, 8.75, 1.2], [B(9, .3, 7.4), W, -2.6, 10.2, .8], [B(14.6, 1, .08), 0xbfd0d3, 0, 8, -4.7]); for (const s of [1, -1]) p.push([B(.08, 1, 9.4), 0xbfd0d3, s * 7.3, 8, 0]);
  for (const x of [3.4, 5.8]) p.push([cyl(.05, .05, 2.3, 5), S, x, 8.6, -2.6], [B(1, .06, 1), 0xd7b98a, x, 8.2, -2.6]); for (const x of [-3, 0]) p.push([cyl(.05, .05, 2.4, 5), S, x, 1.6, -6.4], [cyl(.5, .5, .06, 10), W, x, 1.1, -6.4]); return merge(p); };
const unitTrim = () => { const p = [[B(3.25, 7, .16), W, 5.6, 3.9, -4.4], [B(15, .5, .2), W, 0, 7.35, -4.95], [B(4.2, .14, 2.4), W, -1, 3, -5.6], [B(8.9, .5, .16), W, -2.6, 10.3, -2.95]]; for (const x of [3.4, 5.8]) p.push([new THREE.ConeGeometry(1.35, .6, 8), W, x, 9.9, -2.6]); for (const x of [-3, 0]) p.push([new THREE.ConeGeometry(1.5, .7, 8), W, x, 2.9, -6.4]); return merge(p); };
/** Tractor and trailer, nose toward -z. */
const truckKit = () => { const p = [[B(2.5, .5, 13), 0x343c3e, 0, 1, 2.2], [B(2.46, .35, 6.2), D, 0, .85, -6.2], [B(2.2, .9, .12), 0x9fb6bf, 0, 2.7, -8.42], [B(2.3, .35, .3), S, 0, .75, -8.4], [B(2.1, .1, .1), 0xfff0c4, 0, 1.05, -8.5]]; for (const z of [-7.3, -4.6, 4.6, 5.9, 7.2]) for (const s of [1, -1]) p.push([cyl(.5, .5, .36, 12), 0x15191a, s * 1.12, .5, z, 0, 0, Math.PI / 2]); return merge(p); };
const truckTrim = () => merge([[B(2.55, 2.9, 13.4), W, 0, 2.7, 2.2], [B(2.45, 2.5, 2.3), W, 0, 2.3, -7.2], [B(2.3, .7, 1.7), W, 0, 3.85, -6.9]]);
const mediaKit = () => { const p = [[B(38, 9, 13), 0xe9ebe6, 0, 4.5, 0], [B(39.4, .5, 14.6), W, 0, 9.2, 0], [B(38.2, .4, 13.2), 0xc9ccc4, 0, 4.4, 0], [B(7, 4, 2.4), G, 0, 2, -7], [B(8, .3, 4), 0xe23a0f, 0, 4.2, -7.6]]; for (let i = -8; i <= 8; i++) for (const y of [2.6, 6.9]) if (Math.abs(i) > 1 || y > 3) p.push([B(1.7, 2.4, .2), G, i * 2.15, y, -6.55], [B(1.7, 2.4, .2), G, i * 2.15, y, 6.55]);
  for (const x of [-15, -11, 13]) p.push([B(2.6, 1.3, 2.2), 0xb8bfbb, x, 10, 2]); for (const x of [6, 10]) p.push([cyl(1.5, .3, .5, 14), W, x, 11, -1, .7], [cyl(.12, .12, 1.8, 6), S, x, 10.2, -1]); return merge(p); };
const medicalKit = () => { const p = [[B(20, 4.6, 12), W, 0, 2.3, 0], [B(20.8, .4, 12.8), 0xd9dcd6, 0, 4.8, 0], [B(6, .3, 4), 0xd9dcd6, -4, 3.5, -7.6], [B(3.4, 3, .2), G, -4, 1.5, -6.05], [B(2.6, .7, .2), 0xd8321a, 5.4, 3, -6.1], [B(.7, 2.6, .2), 0xd8321a, 5.4, 3, -6.1]]; for (const s of [1, -1]) p.push([cyl(.09, .09, 3.4, 6), S, -4 + s * 2.8, 1.7, -9.4]); for (const x of [0, 1.8, 9]) p.push([B(1.3, 1.5, .2), G, x, 2.4, -6.05]);
  p.push([B(2.2, 2.2, 5.6), W, 2.6, 1.6, -9.6], [B(2.24, .35, 5.64), 0xd8321a, 2.6, 1.7, -9.6], [B(1.2, .2, .5), 0x3a78d8, 2.6, 2.8, -11.4]); return merge(p); };
/** Satellite truck with a raised dish, cabins and a generator. */
const tvKit = () => merge([[B(2.5, 2.9, 9), W, 0, 2.2, 0], [B(2.52, .5, 9.02), 0x2459d3, 0, 1.5, 0], [cyl(1.9, .4, .7, 18), W, 0, 5.2, 1.6, .75], [cyl(.14, .14, 1.6, 6), S, 0, 4.2, 1.8], [B(3, 2.7, 6), 0xd4d8d2, 4.2, 1.35, 1], [B(.9, 2, .1), G, 4.2, 1.1, -2.05], [B(2, 1.8, 3), 0x4f8f5c, 4.2, .9, -4.6], ...[-3, 3].flatMap(z => [1, -1].map(s => [cyl(.5, .5, .36, 12), 0x15191a, s * 1.12, .5, z, 0, 0, Math.PI / 2]))]);
const stackKit = () => merge([0, 1, 2].flatMap(k => [[cyl(.36, .36, .4, 12), 0x181c1d, 0, .22 + k * .42, 0], [cyl(.37, .37, .08, 12), [0xd8321a, 0xf0c52b, 0xf4f5f1][k], 0, .22 + k * .42, 0]]));
const gateKit = () => { const p = [[B(9, .5, 1.6), 0xe23a0f, 0, 3.6, 0]]; for (const x of [-4.3, -1.5, 1.5, 4.3]) p.push([B(.35, 3.4, .5), S, x, 1.7, 0]); for (const x of [-2.9, 0, 2.9]) p.push([cyl(.1, .1, 1.2, 6), D, x, .6, 0], [B(1.6, .1, .1), D, x, .9, 0]); return merge(p); };

export function buildPaddock({ P, w, r, many, put, onRoad, flat, vary, ribbon, tone, paved, concrete, mesh, teams, tmp, PIT }) {
  const s = w.side, home = P.filter(p => p.pit?.home && p.pit.yard).sort((a, b) => a.pit.u - b.pit.u), D0 = home[0]?.pit.yard || 0; if (!D0) return;
  const isle = home[0].pit.island, from = p => (isle ? p.pit.b + 1.6 : p.pit.back + 9.6), S2 = (a, b) => ({ a: Math.max(s * a, s * b), b: Math.min(s * a, s * b) }), on = p => p.pit?.home && p.pit.yard, turn = s > 0 ? Math.PI : 0;
  ribbon(p => (on(p) ? { ...S2(from(p), from(p) + D0), up: .08, color: tone } : null), paved, { raw: true });
  ribbon(p => (on(p) ? { a: s * (from(p) + D0), b: s * (from(p) + D0), ua: .08, ub: -9 } : null), concrete, { raw: true });
  const way = p => w.country?.entries?.some(e => e.i >= 0 && Math.abs(p.i - e.i) < 2);          // the fence opens where the country road comes in
  ribbon(p => (on(p) && !way(p) ? { a: s * (from(p) + D0 - .3), b: s * (from(p) + D0 - .3), ua: 2.5, ub: .08, va: .9, vb: 0 } : null), mesh, { raw: true, shadow: false, uv: 2 });
  for (const p of [home[0], home.at(-1)]) { const m = Math.floor(D0 / 2.4); many(B(.1, 2.4, .1), flat({ color: S }), Array.from({ length: m }, (_, i) => i), (q, i) => put(q, i, onRoad(p, s * (from(p) + i * 2.4 + 1), 1.2), p.h)); }
  const len = home.length, pick = f => home[Math.max(0, Math.min(len - 1, Math.round(f)))], place = (list, k) => (m, q, i) => put(m, i, onRoad(q.p, s * (from(q.p) + q.d), .08), q.p.h + turn + (q.t || 0), k || 1, k || 1, k || 1);
  // hospitality row: medical centre at the pit entry, ten teams, media centre at the far end
  const front = isle ? 9.5 : 12.5, units = [], big = D0 >= 20 && len > 46, a = big ? 7 : 2, b = big ? len - 12 : len - 3, count = Math.min(10, Math.floor((b - a) / 4.6)); if (D0 >= 18) for (let i = 0; i < count; i++) units.push({ p: pick(a + (i + .5) * (b - a) / count), d: front, team: teams[i % teams.length] });
  many(unitKit(), vary, units, place(units)); many(unitTrim(), vary, units, (m, q, i) => { place(units)(m, q, i); m.setColorAt(i, tmp.setHex(q.team)); });
  if (big) { many(medicalKit(), vary, [{ p: pick(3), d: front + 1 }], place()); many(mediaKit(), vary, [{ p: pick(len - 6), d: front + 1.5 }], place()); }
  // trucks backed in side by side, a pair of colours per team
  const trucks = []; if (D0 >= 38) for (let i = 1.2; i < len - 6; i += 1.05) if (Math.floor(i / 1.05) % 7 < 6) trucks.push({ p: pick(i), i, d: front + 18.5, team: teams[Math.floor(i / len * 10) % 10] }); const slide = (m, q, i) => { const v = onRoad(q.p, s * (from(q.p) + q.d), .08), f = (q.i - Math.round(q.i)) * 4; v.x += Math.cos(q.p.h) * f; v.z -= Math.sin(q.p.h) * f; put(m, i, v, q.p.h + turn + Math.PI); };
  many(truckKit(), vary, trucks, slide); many(truckTrim(), vary, trucks, (m, q, i) => { slide(m, q, i); m.setColorAt(i, tmp.setHex(q.team)); });
  const tv = []; if (D0 >= 38) for (const k of [2, 4.6]) tv.push({ p: pick(len - k), d: front + 18, t: 0 }); many(tvKit(), vary, tv, place());
  const cars = []; if (D0 >= 44) for (let i = 1; i < len - 1; i += .68) if (r() < .72 && !way(pick(i))) cars.push({ p: pick(i), i, d: D0 - 3.4, hue: [0xf2f3ef, 0x23292b, 0x8f989a, 0xb3261a, 0x2b4f86, 0xd9d2bd][Math.floor(r() * 6)] }); many(cityCarKit(), vary, cars, (m, q, i) => { const v = onRoad(q.p, s * (from(q.p) + q.d), .1), f = (q.i - Math.round(q.i)) * 4; v.x += Math.cos(q.p.h) * f; v.z -= Math.sin(q.p.h) * f; put(m, i, v, q.p.h + Math.PI / 2 * (r() < .5 ? 1 : -1)); m.setColorAt(i, tmp.setHex(q.hue)); });
  many(gateKit(), vary, [{ p: pick(1), d: Math.min(D0 - 1, front + 11), t: Math.PI / 2 }], place());
  const stacks = []; for (let i = 0; i < len; i += 1) for (let k = 0; k < 3; k++) if (r() < .5) stacks.push({ p: home[i], d: isle ? 1.2 + r() : .9 + r() * .8, x: r() * 4 }); many(stackKit(), vary, stacks, (m, q, i) => { const v = onRoad(q.p, s * (from(q.p) + q.d), .1); v.x += Math.cos(q.p.h) * q.x; v.z -= Math.sin(q.p.h) * q.x; put(m, i, v, 0); });
  const folk = []; for (let i = 0; i < Math.min(260, len * 3.4); i++) folk.push({ p: home[Math.floor(r() * len)], d: r() < .75 ? 2.6 + r() * 3.2 : Math.min(D0 - 2, front + 7 + r() * 3), x: r() * 4, c: r() }); const wear = [0xe23a0f, 0xf4f5f0, 0x2459d3, 0x14211d, 0xf4f5f0, 0x35a37c, 0x5a6468]; const crowd = many(personKit(), vary, folk, (m, q, i) => { const v = onRoad(q.p, s * (from(q.p) + q.d), .1); v.x += Math.cos(q.p.h) * q.x; v.z -= Math.sin(q.p.h) * q.x; put(m, i, v, q.c * 6.28, 1.15, 1.25, 1.15); m.setColorAt(i, tmp.setHex(wear[Math.floor(q.c * 7)])); }); if (crowd) crowd.castShadow = false;
}
