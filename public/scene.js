// Turns a generated circuit and its world into a 3D model: landscape, water, banked road, structures, city, car.
import * as THREE from 'three';
import { WIDTH, rngFrom } from './generator.js';
import { PIT, smooth, signpost } from './world.js';
import { placeStands } from './stands.js';
import { buildPaddock } from './paddock.js';
import { drawCity } from './city.js';
import { drawPark } from './parkland.js';
import { drawKarting } from './karting.js';
import { palaceKit } from './landmarks.js';
import { nightify, lightMap } from './night.js';
import { buildHorizon } from './horizon.js';
import { createBeyond } from './beyond.js';
import { planOutland } from './outland.js';
import { buildRoadside } from './roadside.js';
import { createAds, barrierPicture, ROWS } from './hoardings.js';
import { slotAcross } from './drive.js';
import { fillPockets } from './pockets.js';
import { hillside } from './hillside.js';
import { drawCountry, paintCountry, bedRoads } from './village.js';
import { helipadKit } from './skyline.js';
import { natureOf, styleOf } from './settings.js';
import { hotel, drawQuarters } from './quarters.js';
import { FLORA, sortTrees } from './flora.js';
import { STAND, standKit, seatsOf, personKit, garageKit, towerKit, pitPerchKit, pineKit, oakKit, birchKit, palmKit, lampKit, mastLightKit, yachtKit, sailKit, roofPlantKit, boardTexture, signalPostKit, tvTowerKit, cityCarKit, boxVanKit, benchKit, fenceTexture, tyreTexture } from './props.js';

export const COLORS = { f1: 0xe23a0f, us: 0x2459d3, legend: 0xd99100, gp: 0x0c8a63, game: 0x9a35cf };
const V = (x, y, z) => new THREE.Vector3(x, z, -y), E = WIDTH / 2;          // circuit (x, y, height) to three.js axes

/** Point on the road surface: `off` metres to the left of the centre line, `up` above it. */
export function onRoad(p, off, up = 0) {
  const e = p.e ?? E, lift = Math.sin(Math.abs(p.bank)) * e, tilt = -Math.tan(p.bank), o = Math.max(-e - 2, Math.min(e + 2, off));
  return V(p.x - Math.sin(p.h) * off, p.y + Math.cos(p.h) * off, p.z + lift + o * tilt + up);
}
/** Height of the drivable surface under any spot near sample `i`, kerbs included. */
export function groundAt(c, i, x, y) {
  const P = c.points, n = P.length; let bi = i, bd = Infinity; for (let j = -3; j <= 3; j++) { const m = (i + j + n) % n, d = (P[m].x - x) ** 2 + (P[m].y - y) ** 2; if (d < bd) { bd = d; bi = m; } }
  const at = p => { const dx = x - p.x, dy = y - p.y; return [dx * Math.cos(p.h) + dy * Math.sin(p.h), -dx * Math.sin(p.h) + dy * Math.cos(p.h)]; }, p = P[bi], [u, a] = at(p), q = P[(bi + (u < 0 ? n - 1 : 1)) % n], [v, b] = at(q), f = Math.abs(u) / (Math.abs(u) + Math.abs(v) || 1), o = Math.abs(a + (b - a) * f), e = p.e + (q.e - p.e) * f;
  return (onRoad(p, a).y * (1 - f) + onRoad(q, b).y * f) + (o > e - .1 && o < e + 1.6 ? .21 : .16);
}
const flat = o => new THREE.MeshStandardMaterial({ roughness: .95, side: THREE.DoubleSide, ...o });
const shaderAdd = (mat, vars, vert, frag, uni) => { mat.customProgramCacheKey = () => vars + frag; mat.onBeforeCompile = s => {
  if (uni) Object.assign(s.uniforms, uni);
  s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>\n${vars.replace(/float hs.*$/, '')}`).replace('#include <begin_vertex>', `#include <begin_vertex>\n${vert}`);
  s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\n${vars.replace(/attribute .*?;/g, '')}`).replace('#include <color_fragment>', `#include <color_fragment>\n${frag}`); }; return mat; };

/** Paint everything that lies flat on the land into one large map: streets, pavements, parks, fields. */
function groundPaint(c, w, r) {
  const N = natureOf(c);
  const { x0, x1, y0, y1 } = w.box, big = Math.min(innerWidth, innerHeight) < 600 ? 2048 : 4096, W = x1 - x0, H = y1 - y0, k = big / Math.max(W, H), el = document.createElement('canvas'); el.width = Math.round(W * k); el.height = Math.round(H * k);
  const g = el.getContext('2d'); g.setTransform(el.width / W, 0, 0, -el.height / H, -x0 * el.width / W, y1 * el.height / H); g.lineCap = 'butt'; g.lineJoin = 'round';
  const quad = (x, y, a, wd, dp, f) => { g.save(); g.translate(x, y); g.rotate(a); g.fillStyle = f; g.fillRect(-wd / 2, -dp / 2, wd, dp); g.restore(); }, path = (pts, width, color, dash = []) => { g.beginPath(); pts.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y))); g.lineWidth = width; g.strokeStyle = color; g.setLineDash(dash); g.stroke(); };
  // farmland beyond the circuit: neighbouring fields of different crops, with hedges where they meet
  const hedges = [], good = (x, y) => { if (x < x0 + 8 || x > x1 - 8 || y < y0 + 8 || y > y1 - 8 || (w.airfield && w.airfield.inside(x, y)) || w.park?.grounds(x, y)) return false; const h = w.height(x, y); return h.d > 54 && h.city < .02 && h.water > 40 && w.clear(x, y, 4) && w.overhead(x, y) > 14; };
  const fields = []; if (w.form !== 'alpine' && N.fields) { const crops = N.crops || [['#c3b87c', '#b5a96c'], ['#93ac64', '#879f58'], ['#ab9c74', '#9d8d64'], ['#a4b86c', '#97ab5f'], ['#cbc273', '#bdb362'], ['#86a05f', '#7b9455']], taken = fields; for (let t = 0, made = 0; t < 160 && made < 11 * N.fields; t++) {
    const X = x0 + 60 + r() * (W - 120), Y = y0 + 60 + r() * (H - 120), a = r() * Math.PI, co = Math.cos(a), si = Math.sin(a), at = (u, v) => [X + co * u - si * v, Y + si * u + co * v]; if (taken.some(q => Math.hypot(q[0] - X, q[1] - Y) < 300) || !good(X, Y)) continue; const us = [0], vs = [0], skew = (r() - .5) * .5; for (let k = 0; k < 4; k++) us.push(us[k] + 55 + r() * 65); for (let k = 0; k < 4; k++) vs.push(vs[k] + 45 + r() * 55); const mu = us[4] / 2, mv = vs[4] / 2, P4 = (i, j) => at(us[i] - mu + skew * (vs[j] - mv), vs[j] - mv + Math.sin(i * 2.1 + X) * 9); let some = 0; const cell = {};
    for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) { const q = [P4(i, j), P4(i + 1, j), P4(i + 1, j + 1), P4(i, j + 1)], mid = [(q[0][0] + q[2][0]) / 2, (q[0][1] + q[2][1]) / 2], pts = [...q, mid, ...q.map((o, k) => [(o[0] + q[(k + 1) % 4][0]) / 2, (o[1] + q[(k + 1) % 4][1]) / 2])]; if (r() < .1 || !pts.every(o => good(...o))) continue; some++; cell[[i, j]] = 1; const hue = crops[Math.floor(r() * crops.length)]; g.save(); g.beginPath(); q.forEach(([x, y], k) => (k ? g.lineTo(x, y) : g.moveTo(x, y))); g.closePath(); g.fillStyle = hue[0]; g.fill(); g.clip(); g.strokeStyle = hue[1]; g.lineWidth = 2.1; const dir = r() < .5, [A, B2, C2, D2] = dir ? q : [q[1], q[2], q[3], q[0]], m = Math.round(Math.hypot(D2[0] - A[0], D2[1] - A[1]) / 4.6); g.beginPath(); for (let k = 0; k <= m; k++) { const f = k / m; g.moveTo(A[0] + (D2[0] - A[0]) * f, A[1] + (D2[1] - A[1]) * f); g.lineTo(B2[0] + (C2[0] - B2[0]) * f, B2[1] + (C2[1] - B2[1]) * f); } g.stroke(); g.restore(); }
    const rim = (i, j, k, l, on) => { if (!on) return; const p = P4(i, j), q = P4(k, l), m = Math.round(Math.hypot(q[0] - p[0], q[1] - p[1]) / 2.3); path([p, q], 3.4, '#7f9a58'); const gap = .2 + r() * .6; for (let e = 0; e <= m; e++) { const f = e / m; if (Math.abs(f - gap) < 3 / m || hedges.length > 5200) continue; hedges.push([p[0] + (q[0] - p[0]) * f + r() - .5, p[1] + (q[1] - p[1]) * f + r() - .5, .85 + r() * .5 + (r() < .05 ? 1.2 : 0)]); } };
    for (let i = 0; i <= 4; i++) for (let j = 0; j < 4; j++) { rim(i, j, i, j + 1, (cell[[i, j]] || cell[[i - 1, j]]) && r() < .8); rim(j, i, j + 1, i, (cell[[j, i]] || cell[[j, i - 1]]) && r() < .8); } if (some > 2) { made++; taken.push([X, Y, a, mu, mv]); } } }
  const inField = (x, y) => fields.some(([X, Y, a, u, v]) => Math.abs((x - X) * Math.cos(a) + (y - Y) * Math.sin(a)) < u + 6 && Math.abs(-(x - X) * Math.sin(a) + (y - Y) * Math.cos(a)) < v + 8);
  // the service road that follows the barriers all the way round
  { const P = c.points, n = P.length; for (const s of [1, -1]) { let run = []; const flush = () => { if (run.length > 9) { path(run, 4.6, N.way[0]); path(run, 3.4, N.way[1]); path(run, .7, N.way[2]); } run = []; }; for (let i = 0; i <= n; i++) { const p = P[i % n], o = s * ((s > 0 ? p.wl : p.wr) + 12.5), x = p.x - Math.sin(p.h) * o, y = p.y + Math.cos(p.h) * o; if (p.armco && !(p.pit && s === w.side) && p.k * s * (Math.abs(o) + 3) < .9 && w.free(x, y, 2) && (w.clear(x, y, 3) || w.country?.below?.(x, y)) && w.height(x, y).water > (w.river ? w.river.width / 2 + 9 : 9) && !w.isCity(x, y)) run.push([x, y]); else flush(); } flush(); } }
  for (const q of [w.park?.road, w.karting?.road]) if (q) for (const [wd, col] of [[8.4, N.way[0]], [6.8, N.way[1]]]) path(q.slice(-3), wd, col);      // where the lanes of the park and the karting track come out on it
  for (const b of w.lots) quad(b.x, b.y, b.rot, b.w + 5, b.d + 6, '#c4c2b5'); for (const b of w.lots) if (b.row !== 0 && b.tone % 2 === 0) quad(b.x - Math.sin(b.rot) * (b.d / 2 + 5), b.y + Math.cos(b.rot) * (b.d / 2 + 5), b.rot, b.w * .9, 8, '#a5a298');       // back yards
  for (const s of w.streets) path(s.pts, s.w + 6.4, '#c9c6b9');
  paintCountry(quad, path, w, natureOf(c)); for (const q of w.country?.brush || []) hedges.push(q);
  const t = new THREE.CanvasTexture(el); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; t.hedges = hedges; t.inField = inField; t.fields = fields; return t;
}

export function buildCircuit(c) {
  const group = new THREE.Group(), P = c.points, n = P.length, w = c.scenery, N = natureOf(c), r = rngFrom('scenery' + c.seed), tmp = new THREE.Color(), { x0, x1, y0, y1 } = w.box;
  const O = new THREE.Object3D(), put = (m, i, pos, rot, sx = 1, sy = 1, sz = 1) => { O.position.copy(pos); O.rotation.set(0, rot, 0); O.scale.set(sx, sy, sz); O.updateMatrix(); m.setMatrixAt(i, O.matrix); };
  const many = (geo, mat, list, fn, shadow = true) => { if (!list.length) return; const m = new THREE.InstancedMesh(geo, mat, list.length); list.forEach((q, i) => fn(m, q, i)); m.castShadow = m.receiveShadow = shadow; group.add(m); return m; };

  // ---- landscape block
  const cell = Math.max(9, Math.sqrt((x1 - x0) * (y1 - y0) / 60000)), nx = Math.ceil((x1 - x0) / cell), ny = Math.ceil((y1 - y0) / cell);
  const pos = new Float32Array((nx + 1) * (ny + 1) * 3), col = new Float32Array(pos.length), urban = new Float32Array(pos.length / 3), idx = [];
  const noise = 'float hs(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); } float vn(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f); return mix(mix(hs(i), hs(i + vec2(1, 0)), f.x), mix(hs(i + vec2(0, 1)), hs(i + 1.), f.x), f.y); }';
  const pal = { grass: 0x9ab475, verge: 0xa7bf80, high: 0xc2c18c, low: 0x82a578, rock: 0x9d9a8e, pave: 0xbdbab0, slab: 0xaeaca4, snow: 0xf3f5f4, sand: 0xe0d2a8, ...N.pal }; for (const k in pal) pal[k] = new THREE.Color(pal[k]);
  const shade = (t, x, y, h) => {
    const rel = w.airfield ? h.z / 45 : h.z / (c.climb || 1) - .5; t.copy(pal.grass).lerp(rel > 0 ? pal.high : pal.low, Math.min(.75, Math.abs(rel))).lerp(pal.verge, 1 - smooth(14, 46, h.d));
    if (h.city) t.copy(pal.pave).lerp(pal.slab, .5 + .5 * Math.sin(x * .031) * Math.sin(y * .027));      // towns are paved from wall to wall
    return t; };
  // every tunnel as a run of samples; the hills over them are laid on top of the big map in finer steps
  const bores = [], palatial = run => run.some(p => p.palace); for (let i = 0; i < n; i++) if (P[i].tunnel && !P[(i + n - 1) % n].tunnel) { const run = []; for (let j = i; P[j % n].tunnel && run.length < n; j++) run.push(P[j % n]); if (run.length > 1) bores.push(run); }
  const flatLand = (x, y) => { const u = Math.max(0, Math.min(nx - .001, (x - x0) / (x1 - x0) * nx)), v = Math.max(0, Math.min(ny - .001, (y - y0) / (y1 - y0) * ny)), i = Math.floor(u), j = Math.floor(v), f = u - i, g = v - j, z = (a, b) => pos[((j + b) * (nx + 1) + i + a) * 3 + 1]; return f > g ? z(0, 0) + (z(1, 0) - z(0, 0)) * f + (z(1, 1) - z(1, 0)) * g : z(0, 0) + (z(0, 1) - z(0, 0)) * g + (z(1, 1) - z(0, 1)) * f; };
  const soils = [];
  for (let j = 0, m = 0; j <= ny; j++) for (let i = 0; i <= nx; i++, m++) {
    const x = x0 + (x1 - x0) * i / nx, y = y0 + (y1 - y0) * j / ny, h = soils[m] = w.height(x, y); if (w.sea !== null && h.d > 34 && w.softAt(x, y) < .5) { const b = w.beyond(x, y); if (b > -1.4 && b < 40) h.z = Math.min(h.z, w.sea - Math.min(13, (b + 1.4) * 2.1)); }
    pos.set([x, h.z, -y], m * 3); urban[m] = h.city; if (i < nx && j < ny) { const a = m, b = m + 1, d = m + nx + 1, e = d + 1; idx.push(a, b, e, a, e, d); }
  }
  bedRoads(w, { pos, nx, ny });
  const hill = hillside({ w, P, bores: bores.filter(q => !palatial(q)), coarse: flatLand, cell }), bank = w.river ? w.river.width / 2 : 0;
  /** The colour of the soil at a spot whose height, distance to the road and to the water are known. */
  const dye = (t, x, y, h) => { shade(t, x, y, { ...h, d: hill.away(x, y, h.d) }); if (w.form === 'alpine') t.lerp(pal.rock, smooth(c.climb + 14, c.climb + 46, h.z)).lerp(pal.snow, smooth(c.climb + 52, c.climb + 74, h.z)); return h.water < 199 ? t.lerp(pal.sand, 1 - smooth(bank + 3, bank + 15, h.water)) : t; };
  soils.forEach((h, m) => { dye(tmp, pos[m * 3], -pos[m * 3 + 2], h); col.set([tmp.r, tmp.g, tmp.b], m * 3); });
  // No piece of ground may pass through a tunnel: between "cut away" and "closed over" the coarse mesh would slope across the bore.
  { const gone = new Set(), zAt = m => pos[m * 3 + 1]; for (const p of P) if (p.tunnel && !p.palace) { const q = P[(p.i + 1) % n]; for (const t of [0, .5]) for (let o = -p.wr - 2.4; o <= p.wl + 2.4; o += 1.6) {
      const h = p.h, x = p.x + (q.x - p.x) * t - Math.sin(h) * o, y = p.y + (q.y - p.y) * t + Math.cos(h) * o, u = (x - x0) / (x1 - x0) * nx, v = (y - y0) / (y1 - y0) * ny, i = Math.floor(u), j = Math.floor(v); if (i < 0 || j < 0 || i >= nx || j >= ny) continue; const f = u - i, g = v - j, a = j * (nx + 1) + i, A = zAt(a), B = zAt(a + 1), D = zAt(a + nx + 1), K = zAt(a + nx + 2), z = f > g ? A + (B - A) * f + (K - B) * g : A + (D - A) * g + (K - D) * f; if (z > p.z - .3 && z < p.z + 7.4) gone.add((j * nx + i) * 2 + (f > g ? 0 : 1)); } }
    if (gone.size) { const keep = []; for (let t = 0; t < idx.length / 3; t++) if (!gone.has(t)) keep.push(idx[t * 3], idx[t * 3 + 1], idx[t * 3 + 2]); idx.length = 0; for (const v of keep) idx.push(v); } }
  const land = new THREE.BufferGeometry(); land.setAttribute('position', new THREE.BufferAttribute(pos, 3)); land.setAttribute('color', new THREE.BufferAttribute(col, 3)); land.setAttribute('urban', new THREE.BufferAttribute(urban, 1)); land.setIndex(idx); land.computeVertexNormals();
  const F = v => v.toFixed(5), stony = f => (N.pal.rock ? `vec3(${[pal.rock.r, pal.rock.g, pal.rock.b].map(v => F(v * f)).join(', ')})` : f < .7 ? 'vec3(.36, .34, .29)' : 'vec3(.50, .47, .41)');
  // the soil: meadow with broad patches, tufts and wild flowers; dry grass without the flowers; or sand blown into ripples
  const soil = N.ground === 'sand' ? `if (vCity < .5) { vec2 gp = vP.xz; float fw = max(fwidth(gp.x), fwidth(gp.y)), big = vn(gp * .013) * .6 + vn(gp * .041) * .4, small = vn(gp * 2.6) * .55 + vn(gp * 7.) * .45, rip = sin(gp.x * 1.5 + gp.y * .4 + vn(gp * .19) * 8.) * .5 + .5;
      diffuseColor.rgb *= mix(vec3(.95, .93, .89), vec3(1.07, 1.05, 1.01), smoothstep(.2, .8, big)) * (1. + (rip - .5) * .11 * (1. - smoothstep(.2, .9, fw)) + (small - .5) * .16 * (1. - smoothstep(.05, .45, fw))); }`
    : `if (vCity < .5) {
      vec2 gp = vP.xz; float fw = max(fwidth(gp.x), fwidth(gp.y)), big = vn(gp * .013) * .6 + vn(gp * .041) * .4, mid = vn(gp * .17) * .6 + vn(gp * .46 + 7.) * .4, small = vn(gp * 2.6) * .55 + vn(gp * 7.) * .45, near = 1. - smoothstep(.05, .45, fw);
      diffuseColor.rgb *= ${N.ground === 'dry' ? 'mix(vec3(.93, .96, .88), vec3(1.09, 1.03, .92), smoothstep(.25, .75, big))' : 'mix(vec3(.86, .97, .84), vec3(1.13, 1.04, .90), smoothstep(.25, .75, big))'} * (1. + (mid - .5) * .26 * (1. - smoothstep(.6, 3., fw)) + (small - .5) * .34 * near);
      vec2 fc = floor(gp * 1.7); float fl = hs(fc + 3.), patchy = ${N.ground === 'dry' ? '0.' : '1.'} * smoothstep(.60, .74, vn(gp * .06 + 31.)) * step(.72, vUp); vec2 fp = fract(gp * 1.7) - .5 - (vec2(hs(fc), hs(fc + 9.)) - .5) * .5; diffuseColor.rgb = mix(diffuseColor.rgb, hs(floor(gp * .05)) > .5 ? vec3(.93, .90, .80) : vec3(.90, .74, .16), patchy * step(.55, fl) * (1. - smoothstep(.10, .16, length(fp))) * (1. - smoothstep(.06, .22, fw)) * .9); }`;
  const paving = `{ vec2 sp = vP.xz / 2.4, sw = fwidth(sp), sf = abs(fract(sp - .5) - .5) / max(sw, 1e-4); float near = 1. - smoothstep(.12, .45, max(sw.x, sw.y)), id = fract(sin(dot(floor(sp), vec2(12.9898, 78.233))) * 43758.5453); diffuseColor.rgb *= 1. + ((id - .5) * .07 - .16 * (1. - smoothstep(.4, 1.4, min(sf.x, sf.y)))) * near; }`;
  const relief = steep => `
    { float q = fract(sin(dot(floor(vP.xz * .9 + vP.y), vec2(12.98, 78.2))) * 43758.5), band = sin(vP.y * 1.9 + sin(vP.x * .08) * 2.) * .5 + .5; diffuseColor.rgb = mix(diffuseColor.rgb, mix(${stony(.62)}, ${stony(.86)}, band * .7 + q * .3 * (1. - smoothstep(.3, 1.2, fwidth(vP.x)))), (1. - smoothstep(.62, .8, vUp))${steep}); }
    float lines = vP.y / 5., f1 = abs(fract(lines - .5) - .5) / max(fwidth(lines), 1e-5), f2 = abs(fract(lines / 5. - .5) - .5) / max(fwidth(lines / 5.), 1e-5), fade = smoothstep(.0035, .012, fwidth(lines)) * (1. - smoothstep(.12, .5, fwidth(lines)));
    diffuseColor.rgb *= 1. - (.13 * (1. - smoothstep(.1, 1.1, f1)) + .12 * (1. - smoothstep(.4, 1.4, f2))) * fade;
    ${soil}`;
  const paintMap = groundPaint(c, w, r), landMat = shaderAdd(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1 }), 'attribute float urban; varying vec3 vP; varying float vUp; varying float vCity; uniform sampler2D paintMap; ' + noise, 'vP = position; vUp = normal.y; vCity = urban;', `${relief('')}
    else ${paving}
    vec4 pt = texture2D(paintMap, vec2((vP.x - ${F(x0)}) / ${F(x1 - x0)}, (-vP.z - ${F(y0)}) / ${F(y1 - y0)})); if (pt.a > .01) diffuseColor.rgb = mix(diffuseColor.rgb, pt.rgb, pt.a);`, { paintMap: { value: paintMap } });
  // The same soil past the edge of the map, where nothing is painted: see beyond.js. `urban` says more there: below 0 a field with its furrows, 1 paving, 1.2 a pavement, 2 a road.
  const farSoil = () => shaderAdd(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, side: THREE.DoubleSide }), 'attribute float urban; varying vec3 vP; varying float vUp; varying float vCity; varying float vSeam; ' + noise, 'vP = position; vUp = normal.y; vSeam = step(5., urban); vCity = urban - 10. * vSeam;', `${relief(' * step(vCity, .5)')}
    else if (vCity < 1.6) ${paving}
    else { vec2 gp = vP.xz; float near = 1. - smoothstep(.05, .5, max(fwidth(gp.x), fwidth(gp.y))); diffuseColor.rgb *= 1. + (vn(gp * 6.) - .5) * .16 * near + (vn(gp * .09) - .5) * .12; }
    if (vCity < -.5) { float a = (-vCity - 1.) * 3.4907, q = dot(vP.xz, vec2(cos(a), -sin(a))) / 4.2, wide = fwidth(q); diffuseColor.rgb *= 1. - .1 * smoothstep(.34, .5, abs(fract(q) - .5)) * (1. - smoothstep(.25, .8, wide)); }
    outGlow = vCity > 1.6 ? .45 : vCity > 1.1 ? .42 : vCity > .5 ? .13 : .0;`);
  landMat.map2 = paintMap;
  const ground = new THREE.Mesh(land, landMat); ground.receiveShadow = true; ground.castShadow = w.form === 'alpine'; group.add(ground);
  const onLand = (x, y) => Math.max(flatLand(x, y), hill.z(x, y));

  // ---- water
  const waves = () => shaderAdd(flat({ color: 0x4795ab, roughness: .72 }), `varying vec3 vP; ${noise}`, 'vP = position;', `vec2 wp = vP.xz; float wf = max(fwidth(wp.x), fwidth(wp.y)), w0 = vn(wp * .012) * .6 + vn(wp * vec2(.05, .03)) * .4, w1 = vn(wp * vec2(.55, .32) + 3.) * .6 + vn(wp * vec2(1.3, .8)) * .4, w2 = vn(wp * vec2(3.1, 1.7));
    diffuseColor.rgb *= (.86 + .30 * w0) * (1. + (w1 - .5) * .30 * (1. - smoothstep(.5, 2.5, wf)) + (w2 - .5) * .22 * (1. - smoothstep(.1, .5, wf))); diffuseColor.rgb += vec3(.20, .22, .22) * smoothstep(.70, .82, w1 * .6 + w2 * .4) * (1. - smoothstep(.2, 1., wf));`); const water = waves();
  if (w.sea !== null) {                  // only where there is sea: a full sheet would flood the tunnel ramps
    const G = 12, a = x0 + .3, b = y0 + .3, u = (x1 - x0 - .6) / Math.ceil((x1 - x0) / G), v = (y1 - y0 - .6) / Math.ceil((y1 - y0) / G), mx = Math.round((x1 - x0 - .6) / u), my = Math.round((y1 - y0 - .6) / v), vp = [], ix = [], id = new Map(), deepAt = Array.from({ length: (mx + 1) * (my + 1) }, (_, k) => w.beyond(a + (k % (mx + 1)) * u, b + Math.floor(k / (mx + 1)) * v));
    const vert = (i, j) => { const k = j * (mx + 1) + i; if (!id.has(k)) { id.set(k, vp.length / 3); vp.push(a + i * u, w.sea, -(b + j * v)); } return id.get(k); }, skirt = (i0, j0, i1, j1) => { const k = vp.length / 3; for (const [i, j] of [[i0, j0], [i1, j1]]) for (const z of [0, -7]) vp.push(a + i * u, w.sea + z, -(b + j * v)); ix.push(k, k + 1, k + 3, k, k + 3, k + 2); };
    for (let j = 0; j < my; j++) for (let i = 0; i < mx; i++) { const k = j * (mx + 1) + i; if (Math.max(deepAt[k], deepAt[k + 1], deepAt[k + mx + 1], deepAt[k + mx + 2]) < -10) continue; const q = [vert(i, j), vert(i + 1, j), vert(i + 1, j + 1), vert(i, j + 1)]; ix.push(q[0], q[1], q[2], q[0], q[2], q[3]); if (!i) skirt(0, j, 0, j + 1); if (i === mx - 1) skirt(mx, j, mx, j + 1); if (!j) skirt(i, 0, i + 1, 0); if (j === my - 1) skirt(i, my, i + 1, my); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(vp, 3)); g.setIndex(ix); g.computeVertexNormals(); const m = new THREE.Mesh(g, water); m.receiveShadow = true; group.add(m);
  }
  if (w.river) {
    const vp = [], ix = [], inside = (v, a, b) => Math.max(a + .3, Math.min(b - .3, v));
    for (const q of w.river.arms) q.forEach((p, i) => { const a = q[Math.max(0, i - 1)], b = q[Math.min(q.length - 1, i + 1)], l = Math.hypot(b.x - a.x, b.y - a.y) || 1, nxx = -(b.y - a.y) / l * (p.w + 5), nyy = (b.x - a.x) / l * (p.w + 5); for (const s of [1, -1]) vp.push(inside(p.x + nxx * s, x0, x1), p.z, -inside(p.y + nyy * s, y0, y1)); if (i) { const k = vp.length / 3 - 2; ix.push(k - 2, k - 1, k + 1, k - 2, k + 1, k); } });
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(vp, 3)); g.setIndex(ix); g.computeVertexNormals(); const m = new THREE.Mesh(g, water); m.receiveShadow = true; group.add(m);
  }
  const vary = flat({ vertexColors: true }), hull = i => [0xffffff, 0xf3efe2, 0xffffff, 0x9fb7c9][i % 4];
  for (const [kit, pickBoat] of [[yachtKit(), 0], [sailKit(), 1]]) many(kit, vary, w.boats.filter((b, i) => (i % 3 === 0 ? 1 : 0) === pickBoat), (m, b, i) => { put(m, i, V(b.x, b.y, w.sea + .5 * b.s), b.rot, b.s, b.s, b.s); m.setColorAt(i, tmp.setHex(hull(i))); }, false);

  // ---- ribbons that follow the road
  const WHITE = new THREE.Color(1, 1, 1), RED = new THREE.Color(0xd8321a);
  // The samples are 4 m apart, which shows as corners in the white lines of a tight bend. Every strip is therefore cut at the same
  // extra places in between, on a curve through both samples, so that neighbouring strips still meet edge to edge.
  const cuts = P.flatMap((p, i) => {
    const q = P[(i + 1) % n], ds = (q.s - p.s + c.length) % c.length, dh = Math.atan2(Math.sin(q.h - p.h), Math.cos(q.h - p.h)), m = Math.abs(dh) > .2 ? 5 : Math.abs(dh) > .1 ? 4 : Math.abs(dh) > .05 ? 3 : Math.abs(dh) > .018 ? 2 : 1;
    return [{ i, f: 0, p }, ...Array.from({ length: m - 1 }, (_, k) => { const f = (k + 1) / m, g = 1 - f, a = g * g * (1 + 2 * f), b = f * f * (1 + 2 * g), u = f * g * g * ds, v = -f * f * g * ds, mix = (x, y) => x + (y - x) * f;
      return { i, f, p: { x: a * p.x + b * q.x + u * Math.cos(p.h) + v * Math.cos(q.h), y: a * p.y + b * q.y + u * Math.sin(p.h) + v * Math.sin(q.h), z: mix(p.z, q.z), h: p.h + dh * f, k: mix(p.k, q.k), bank: mix(p.bank, q.bank), e: mix(p.e, q.e), s: p.s + ds * f } }; })];
  }); cuts.push({ i: 0, f: 0, p: { ...P[0], s: c.length } });
  const between = (q, r, f) => { if (!q || !r) return null; const mix = k => (q[k] === undefined || r[k] === undefined ? q[k] : q[k] + (r[k] - q[k]) * f), o = { a: mix('a'), b: mix('b'), up: mix('up'), ua: mix('ua'), ub: mix('ub'), va: q.va, vb: q.vb }; if (q.color) o.color = r.color && r.color !== q.color ? q.color.clone().lerp(r.color, f) : q.color; return o; };
  function ribbon(spec, mat, { shadow = true, cast = false, raw = false, uv = 0, flip = false } = {}) {
    const vp = [], vc = [], ix = [], vt = [], rate = uv ? Math.max(1, Math.round(c.length / uv)) / c.length * (flip ? -1 : 1) : 0, S = P.map((p, i) => spec(p, i)); if (!S.some(Boolean)) return; let was = false;
    cuts.forEach(({ i, f, p }, m) => {
      const q = f ? between(S[i], S[(i + 1) % n], f) : S[i]; if (uv) vt.push(p.s * rate, q?.va ?? 1, p.s * rate, q?.vb ?? 0); if (!q) { vp.push(0, 0, 0, 0, 0, 0); vc.push(0, 0, 0, 0, 0, 0); was = false; return; }
      const lim = .8 / Math.max(Math.abs(p.k), 1e-9), cap = o => (raw ? o : p.k > 0 ? Math.min(o, lim) : Math.max(o, -lim)), a = onRoad(p, cap(q.a), q.ua ?? q.up), b = onRoad(p, cap(q.b), q.ub ?? q.up);
      vp.push(a.x, a.y, a.z, b.x, b.y, b.z); const k = q.color || WHITE; vc.push(k.r, k.g, k.b, k.r, k.g, k.b); if (was) { const o = m * 2 - 2; ix.push(o, o + 1, o + 3, o, o + 3, o + 2); } was = true;
    });
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(vp, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(vc, 3)); if (uv) g.setAttribute('uv', new THREE.Float32BufferAttribute(vt, 2)); g.setIndex(ix); g.computeVertexNormals();
    const m = new THREE.Mesh(g, mat); m.receiveShadow = shadow; m.castShadow = cast; group.add(m); return m;
  }
  // The surface folds where the banking ends, so anything laid across a fold is cut there; the road itself is cut finer to follow the twist.
  const laid = (spec, mat, opts, folds = [() => 99, p => p.e + 2, p => -p.e - 2, () => -99]) => { for (let k = 1; k < folds.length; k++) { const part = P.map((p, i) => { const q = spec(p, i), hi = folds[k - 1](p), lo = folds[k](p), fit = o => Math.max(lo, Math.min(hi, o)); return q && { ...q, a: fit(q.a), b: fit(q.b) }; }); if (part.some(q => q && q.a - q.b > .01)) ribbon((p, i) => part[i], mat, opts); } };
  const paint = flat({ color: 0xf6f7f2 }), concrete = flat({ color: 0xc3c7c2 }), dark = flat({ color: 0x14211d }), none = { shadow: false };
  const tar = { runway: new THREE.Color(0x7d7f77), country: new THREE.Color(0x3a4245), city: new THREE.Color(0x474d50), highway: new THREE.Color(0x50565a), oval: new THREE.Color(0x5b5f60) };
  // On an airfield the runway itself is the track: wherever the road covers one, it shows the runway's slabs, swept clean, with sealed joints and sixty years of rubber
  const overRunways = runs => shaderAdd(flat({ vertexColors: true }), `varying vec3 vP; uniform vec4 uRun[${runs.length}]; uniform vec2 uDim[${runs.length}]; ${noise}`, 'vP = position;', `vec2 gp = vP.xz; float fw = max(fwidth(gp.x), fwidth(gp.y)), nA = vn(gp * 22.) * .6 + vn(gp * 51.) * .4, nB = vn(gp * .9) * .6 + vn(gp * .23) * .4; bool old = false;
      for (int i = 0; i < ${runs.length}; i++) { vec2 d = vec2(vP.x, -vP.z) - uRun[i].xy, q = vec2(dot(d, uRun[i].zw), dot(d, vec2(-uRun[i].w, uRun[i].z))), h = uDim[i]; if (old || abs(q.x) > h.x || abs(q.y) > h.y) continue; old = true;
        float lane = floor((q.y + h.y) / 5.), u = q.x / 15. + fract(sin(lane * 12.9898 + float(i)) * 43758.5453) * 3., slab = fract(sin(dot(vec2(floor(u), lane), vec2(41.3, 289.1))) * 43758.5453), jl = abs(fract((q.y + h.y) / 5. + .5) - .5) * 5., ju = abs(fract(u + .5) - .5) * 15., w9 = max(fw, .04), joint = max(1. - smoothstep(.07, .07 + w9, jl), 1. - smoothstep(.07, .07 + w9, ju)) * min(1., .16 / w9);
        diffuseColor.rgb = mix(vec3(.205, .210, .188), vec3(.262, .266, .240), slab) * (1. - .16 * exp(-q.y * q.y / 70.)); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.075, .080, .072), joint * .7); }
      diffuseColor.rgb *= 1. + (nA - .5) * .42 * (1. - smoothstep(.02, .07, fw)) + (nB - .5) * (old ? .3 : .16) * (1. - smoothstep(.5, 2., fw));`, { uRun: { value: runs.map(q => new THREE.Vector4(q.x, q.y, Math.cos(q.h), Math.sin(q.h))) }, uDim: { value: runs.map(q => new THREE.Vector2(q.len / 2, q.w / 2)) } });
  const surf = (amp, patch) => shaderAdd(flat({ vertexColors: true }), `varying vec3 vP; ${noise}`, 'vP = position;', `vec2 gp = vP.xz; float fw = max(fwidth(gp.x), fwidth(gp.y)), nA = vn(gp * 22.) * .6 + vn(gp * 51.) * .4, nB = vn(gp * .9) * .6 + vn(gp * .23) * .4; diffuseColor.rgb *= 1. + (nA - .5) * ${F(amp)} * (1. - smoothstep(.02, .07, fw)) + (nB - .5) * ${F(patch)} * (1. - smoothstep(.5, 2., fw));`), asphalt = w.airfield ? overRunways(w.airfield.runways) : surf(.42, .16), sandy = surf(.34, .24), grassy = surf(.5, .3);
  /** Whether a spot (in scene coordinates) is at least m metres outside the barriers of every part of the lap that runs at about its height; tall is the height of what stands there. */
  const offLap = (v, m, tall = 7.5) => P.every(p => { const dx = v.x - p.x, dy = -v.z - p.y, W = Math.max(p.e, p.wl, p.wr) + 3 + m; if (dx * dx + dy * dy > W * W || v.y - p.z > 7.5 || p.z - v.y > tall) return true; const u = dx * Math.cos(p.h) + dy * Math.sin(p.h), o = dy * Math.cos(p.h) - dx * Math.sin(p.h); return Math.abs(u) > 3 || Math.abs(o) > Math.max(p.e, o > 0 ? p.wl : p.wr) + m; });
  const wallAt = (p, s) => (s > 0 ? p.wl : p.wr), town = p => p.place === 'city' && !p.bridge && !p.tunnel;
  // In town the barriers stand on the carriageway of a normal street, so its surface carries on behind them.
  laid(p => ({ a: town(p) && p.wl ? p.wl + 1.1 : p.e, b: town(p) && p.wr ? -p.wr - 1.1 : -p.e, up: .12, color: p.old ? tar.runway : tar[p.place] }), asphalt, { raw: true }, [() => 99, p => p.e + 2, p => p.e / 2, () => 0, p => -p.e / 2, p => -p.e - 2, () => -99]);
  const marked = p => p.place !== 'city' || p.pit; for (const s of [1, -1]) ribbon(p => marked(p) ? { a: s * (p.e - .42) + .18, b: s * (p.e - .42) - .18, up: .17 } : { a: s * (p.e - 1.9) + .08, b: s * (p.e - 1.9) - .08, up: .17 }, paint, none);
  // an ordinary road underneath: yellow down the middle, white between the two lanes on either side
  const dashed = (p, i) => (p.place === 'highway' || p.place === 'city') && !p.pit && i % 3 < 2 && Math.abs(p.k) < 1 / 60, worn = flat({ color: 0xc9cdc8 }); ribbon((p, i) => dashed(p, i) ? { a: .1, b: -.1, up: .17 } : null, flat({ color: 0xf0d27a }), none); for (const s of [1, -1]) ribbon((p, i) => dashed(p, i) ? { a: s * p.e / 2 + .07, b: s * p.e / 2 - .07, up: .17 } : null, worn, none);
  for (const [half, op] of [[2, .14], [1.2, .16]]) ribbon(p => ({ a: p.line + half, b: p.line - half, up: .15 + op * .05 }), new THREE.MeshStandardMaterial({ color: 0x0d1111, transparent: true, opacity: op, depthWrite: false, side: THREE.DoubleSide, roughness: .8 }), none);       // rubbered-in racing line
  const TURF = new THREE.Color(N.turf), MOWN = new THREE.Color(N.mown), PAVED = new THREE.Color(0xa9aaa3), SAND = new THREE.Color(N.trap), stone = flat({ color: 0xaeb2ab }), yard = flat({ color: 0xb5b2a8 });
  for (const s of [1, -1]) {
    const out = p => p.pit && s === w.side ? p.pit.home ? p.pit.edge - .4 : p.pit.b + .8 : Math.max(p.e, wallAt(p, s) + (p.armco ? .8 : 1.1));
    const edge = (p, d) => ({ a: s > 0 ? out(p) + d : -out(p), b: s > 0 ? out(p) : -out(p) - d });
    const skirt = p => (p.k * s > 1e-4 ? Math.min(9, .8 / p.k * s - out(p)) : 9);          // the bank beside the road narrows inside a corner, where it would fold over itself
    for (const [mat, inTown] of [[grassy, false], [yard, true]]) ribbon(p => p.bridge || w.isCity(p.x, p.y) !== inTown || skirt(p) < 1.2 ? null : { ...edge(p, skirt(p)), [s > 0 ? 'ua' : 'ub']: -skirt(p) / 2, [s > 0 ? 'ub' : 'ua']: .1, color: inTown ? WHITE : pal.verge }, mat);
    laid((p, i) => p.armco || (p.place === 'country' && !p.bridge && !p.tunnel) ? { a: s > 0 ? out(p) : -p.e, b: s > 0 ? p.e : -out(p), up: w.airfield ? 0 : .06, color: w.isCity(p.x, p.y) ? PAVED : i % 6 < 3 ? TURF : MOWN } : null, grassy, { raw: true });
    ribbon(p => town(p) && !(p.pit && s === w.side) ? { a: s > 0 ? p.e + 9.2 : -out(p), b: s > 0 ? out(p) : -p.e - 9.2, up: .3 } : null, stone, { raw: true }); ribbon(p => town(p) && !(p.pit && s === w.side) ? { a: s * out(p), b: s * out(p), ua: .3, ub: .1 } : null, concrete, { raw: true });
    laid(p => p.trap?.s === s ? { a: s > 0 ? p.trap.to : -p.trap.from, b: s > 0 ? p.trap.from : -p.trap.to, up: .1, color: SAND } : null, sandy, { raw: true });
    ribbon(p => p.bridge ? { ...edge(p, 2.1), up: .14 } : null, concrete); ribbon(p => p.bridge ? { a: s * (p.e + 2.1), b: s * (p.e + 2.1), ua: .14, ub: -1.7 } : null, concrete, { raw: true, cast: true });
  }
  ribbon(p => p.bridge ? { a: p.e + 2.1, b: -p.e - 2.1, up: -1.7 } : null, concrete, { raw: true });
  const bend = p => Math.abs(p.k) > 1 / 420;
  const kcv = document.createElement('canvas'); kcv.width = 64; kcv.height = 4; { const g = kcv.getContext('2d'); g.fillStyle = '#f4f4ee'; g.fillRect(0, 0, 64, 4); g.fillStyle = '#d2301a'; g.fillRect(0, 0, 32, 4); } const kerbTex = new THREE.CanvasTexture(kcv); kerbTex.colorSpace = THREE.SRGBColorSpace; kerbTex.wrapS = THREE.RepeatWrapping; kerbTex.anisotropy = 8; const kerb = flat({ map: kerbTex, roughness: .7 });
  // Kerbs, with a painted strip behind the outer ones. kerbs.js decides where they are.
  const astro = flat({ color: 0x4f8f5c }), kerbed = { 1: [], [-1]: [] };
  for (const s of [1, -1]) {
    const { w: wide, on: laidOn, outer } = c.kerbs[s], on = i => laidOn[i], W = i => wide[i], up = i => .13 + .08 * wide[i]; kerbed[s] = laidOn;
    ribbon((p, i) => on(i) ? { a: s * p.e, b: s * (p.e + W(i)), ua: .13, ub: up(i) } : null, kerb, { uv: 3, raw: true }); ribbon((p, i) => on(i) ? { a: s * (p.e + W(i)), b: s * (p.e + W(i)), ua: up(i), ub: 0 } : null, kerb, { uv: 3, raw: true });
    laid((p, i) => on(i) && outer[i] && p.place === 'country' && !(p.pave?.s === s) && !p.old ? { a: s > 0 ? p.e + W(i) * 1.75 : -p.e - W(i), b: s > 0 ? p.e + W(i) : -p.e - W(i) * 1.75, up: .115 } : null, astro, { raw: true });
  }
  laid(p => p.pave ? { a: p.pave.s > 0 ? p.pave.to : -p.e - 1.5, b: p.pave.s > 0 ? p.e + 1.5 : -p.pave.to, up: .11, color: tar.oval } : null, asphalt, { raw: true });
  for (const [k, hue] of [[.36, 0x2b5fa8], [.8, 0xb63a2a]]) laid(p => { if (!p.pave || p.pave.to < p.e + 8) return null; const d = p.pave.to - p.e - 1.5, m = p.e + 1.5 + d * k, h = Math.min(1.1, d * .07); return { a: p.pave.s > 0 ? m + h : -m + h, b: p.pave.s > 0 ? m - h : -m - h, up: .125 }; }, flat({ color: hue }), none);       // painted bands on the paved run-off

  // ---- barriers, catch fences, tunnels and galleries
  const glow = new THREE.MeshBasicMaterial({ color: 0xfff0c4, side: THREE.DoubleSide }), lining = flat({ color: 0xd6d5cb, emissive: 0x4a4638 }), steel = flat({ color: 0xc3cac9, roughness: .42, metalness: .35 });
  const ads = new THREE.MeshStandardMaterial({ map: barrierPicture(), roughness: .7 }), mesh = new THREE.MeshStandardMaterial({ map: fenceTexture(), transparent: true, alphaTest: .04, side: THREE.DoubleSide, depthWrite: false }), tyres = flat({ map: tyreTexture() });
  ads.userData = { neon: .3 }; const inRow = (row, s) => { const hi = 1 - (row + .015) / 4, lo = 1 - (row + .985) / 4; return s > 0 ? { va: hi, vb: lo } : { va: lo, vb: hi }; };
  /** Which row of the picture the barrier shows from this sample to the next, or none. The start straight has boards all along, a street most of the way, a rail half of it. */
  const boards = s => { const { mixed: A, more: B, esim: E, lpa: L } = ROWS, side = s > 0 ? 0 : 3, rows = P.map((p, i) => { const k = Math.floor(i / 12) + side; return p.tunnel ? null : p.piece === 0 ? [A, E, B, L][k % 4] : p.place === 'city' ? (Math.floor(i / 8) % 3 === 1 ? null : [A, E, B, A, L, B][(Math.floor((i + 8) / 24) + side) % 6]) : [A, null, E, B, null, L][k % 6]; });
    for (let i = 1; i < n; i++) { let j = i; while (j < n && rows[j] === rows[i]) j++; if (j - i < 4 && rows[i] !== null) rows.fill(rows[i - 1], i, j); i = j - 1; } return rows; };      // no scraps
  const hot = p => Math.abs(p.k) > 1 / 130 && !p.bridge && !p.tunnel;
  for (const s of [1, -1]) {
    const o = p => s * wallAt(p, s), up = (h, base = 0, dx = 0) => p => ({ a: o(p) - s * dx, b: o(p) - s * dx, ua: h, ub: base }), face = (h, b, dx) => p => (s > 0 ? { ...up(h, b, dx)(p), va: 1, vb: 0 } : { ...up(b, h, dx)(p), va: 0, vb: 1 }), solid = p => wallAt(p, s) && !p.armco && !(p.tunnel && p.open !== s);
    ribbon(p => solid(p) ? up(1.1)(p) : null, concrete, { raw: true, cast: true }); ribbon(p => solid(p) ? up(1.1, 0, -.45)(p) : null, concrete, { raw: true, cast: true }); ribbon(p => solid(p) ? { a: s > 0 ? o(p) + .45 : o(p), b: s > 0 ? o(p) : o(p) - .45, up: 1.1 } : null, concrete, { raw: true });
    for (const y of [.18, .54, .9]) { const beam = p => wallAt(p, s) && p.armco; ribbon(p => beam(p) ? { a: o(p), b: o(p) - s * .09, ua: y + .3, ub: y + .15 } : null, steel, { raw: true, cast: y > .8 }); ribbon(p => beam(p) ? { a: o(p) - s * .09, b: o(p), ua: y + .15, ub: y } : null, steel, { raw: true }); }
    const rows = boards(s); for (const row of Object.values(ROWS)) { const q = inRow(row, s); ribbon((p, i) => wallAt(p, s) && (rows[i % n] === row || rows[(i + n - 1) % n] === row) ? { ...face(1.12, .1, .13)(p), ...q } : null, ads, { raw: true, uv: 48, flip: s < 0 }); }
    ribbon(p => wallAt(p, s) && hot(p) && p.k * s < 0 && wallAt(p, s) > p.e + 2 ? up(1.25, 0, .75)(p) : null, tyres, { raw: true, uv: 2.6, cast: true }); ribbon(p => wallAt(p, s) && hot(p) && p.k * s < 0 && wallAt(p, s) > p.e + 2 ? { a: s > 0 ? o(p) : o(p) + .75, b: s > 0 ? o(p) - .75 : o(p), up: 1.25 } : null, dark, { raw: true });
    const fenced = p => wallAt(p, s) && !p.tunnel && !p.bridge && (p.place === 'oval' || p.place === 'city' || p.piece === 0);
    ribbon(p => fenced(p) ? { ...up(4.1, 1.1, -.25)(p), va: 1.5, vb: 0 } : null, mesh, { raw: true, shadow: false, uv: 2 }); ribbon(p => fenced(p) ? { a: o(p) + s * .25, b: o(p) - s * .6, ua: 4.1, ub: 4.7, va: .5, vb: 0 } : null, mesh, { raw: true, shadow: false, uv: 2 });
    many(new THREE.BoxGeometry(.12, 4.3, .12), steel, P.filter((p, i) => fenced(p) && i % 2 === 0), (m, p, i) => put(m, i, onRoad(p, o(p) + s * .3, 2.1), p.h)); many(new THREE.BoxGeometry(.14, 1.5, .1), steel, P.filter(p => wallAt(p, s) && p.armco), (m, p, i) => put(m, i, onRoad(p, o(p) + s * .08, .5), p.h));
    ribbon(p => p.tunnel && p.open !== s ? up(6.2)(p) : null, lining, { raw: true, cast: true });
    ribbon(p => p.tunnel ? { a: o(p) + s * .5, b: o(p) + s * .5, ua: 7.1, ub: p.open === s ? 5.7 : -.5 } : null, concrete, { raw: true, cast: true });
    ribbon(p => p.tunnel ? { a: o(p) - s * 1.6, b: o(p) - s * 2.1, up: 6.05 } : null, glow, { raw: true, shadow: false });
  }
  ribbon(p => p.tunnel ? { a: p.wl + .5, b: -p.wr - .5, up: 6.2 } : null, lining, { raw: true }); ribbon(p => p.tunnel ? { a: p.wl + .5, b: -p.wr - .5, up: 7.1 } : null, concrete, { raw: true, cast: true });
  const along = p => p.h, posts = P.filter((p, i) => p.tunnel && p.open && i % 2 === 0); many(new THREE.BoxGeometry(.8, 5, .8), concrete, posts, (m, p, i) => put(m, i, onRoad(p, p.open * (p.open > 0 ? p.wl : p.wr), 3.4), along(p)));
  P.forEach((p, i) => { if (!p.tunnel || (P[(i + 1) % n].tunnel && P[(i + n - 1) % n].tunnel)) return; const b = new THREE.Mesh(new THREE.BoxGeometry(.9, 1.9, p.wl + p.wr + 2), dark); b.position.copy(onRoad(p, (p.wl - p.wr) / 2, 6.9)); b.rotation.y = p.h; b.castShadow = true; group.add(b); });
  // no pillar of the lap's own bridge may stand on a lower part of the lap: its corners are checked against every road beneath it
  const onLower = q => [[1.4, 4.9], [1.4, -4.9], [-1.4, 4.9], [-1.4, -4.9], [0, 0]].some(([a, b]) => { const x = q.x + Math.cos(q.h) * a - Math.sin(q.h) * b, y = q.y + Math.sin(q.h) * a + Math.cos(q.h) * b; return P.some(o => { if (o.z > q.z - 4) return false; const dx = x - o.x, dy = y - o.y, u = dx * Math.cos(o.h) + dy * Math.sin(o.h), v = dy * Math.cos(o.h) - dx * Math.sin(o.h); return Math.abs(u) < 3 && Math.abs(v) < Math.max(o.e, v > 0 ? o.wl : o.wr) + .3; }); });
  const piers = P.filter((p, i) => p.bridge && i % 6 === 0 && !onLower(p)).map(p => ({ p, g: w.height(p.x, p.y).z - 3 })).filter(q => q.p.z - q.g > 5 && !c.levels.some(l => Math.hypot(P[l.under].x - q.p.x, P[l.under].y - q.p.y) < 16));
  many(new THREE.BoxGeometry(2, 1, 9), concrete, piers, (m, q, i) => put(m, i, V(q.p.x, q.p.y, (q.p.z - 1.7 + q.g) / 2), q.p.h, 1, q.p.z - 1.7 - q.g, 1));

  // ---- what stands over the tunnels: the hillside itself, the sea bed, or one grand hotel
  const over = [], domes = [], masonry = shaderAdd(flat({ color: 0xb5ab98 }), 'varying vec3 vP;', 'vP = position;', `vec2 b = vec2((vP.x + vP.z) / 1.1, vP.y / .5); b.x += .5 * mod(floor(b.y), 2.); vec2 e = min(fract(b), 1. - fract(b)), w2 = fwidth(b); float j = 1. - min(smoothstep(0., .04 + w2.x, e.x), smoothstep(0., .07 + w2.y, e.y)); diffuseColor.rgb *= (1. - .35 * j * (1. - smoothstep(.4, 1., w2.y))) * (.92 + .16 * fract(sin(dot(floor(b), vec2(12.98, 78.2))) * 43758.5));`), cliff = shaderAdd(flat({ color: N.pal.rock ?? 0x8f897b }), `varying vec3 vP; ${noise}`, 'vP = position;', 'diffuseColor.rgb *= .72 + .55 * vn(vec2((vP.x + vP.z) * .35, vP.y * .9)) * (.6 + .4 * vn((vP.xy + vP.zz) * 2.3));');
  const arch = (p, dir, half, top, mat, ground = 3) => {        // a wall across the road with an arched mouth, seen from outside
    const sh = new THREE.Shape(), { wl, wr } = p; sh.moveTo(-wl - half[0], -ground); sh.lineTo(-wl - half[0], top); sh.lineTo(wr + half[1], top); sh.lineTo(wr + half[1], -ground); sh.lineTo(wr, -ground); sh.lineTo(wr, 4.4); sh.quadraticCurveTo(wr, 6.15, wr - 2.6, 6.15); sh.lineTo(-wl + 2.6, 6.15); sh.quadraticCurveTo(-wl, 6.15, -wl, 4.4); sh.lineTo(-wl, -ground);
    const f = new THREE.ExtrudeGeometry(sh, { depth: 1, bevelEnabled: false }); f.translate(0, 0, -.5); f.rotateY(-Math.PI / 2); const m = new THREE.Mesh(f, mat); m.position.set(p.x + Math.cos(p.h) * dir * .7, p.z + Math.sin(Math.abs(p.bank)) * p.e, -(p.y + Math.sin(p.h) * dir * .7)); m.rotation.y = p.h; m.castShadow = m.receiveShadow = true; group.add(m); };
  for (const run of bores.filter(palatial)) { const ends = [[run[0], -1], [run.at(-1), 1]];
      for (let i = 0; i < run.length; i += 3) { const seg = run.slice(i, i + 3), p = seg[seg.length >> 1], t = (i + 1.5) / run.length, tier = Math.abs(t - .5) < .17 ? 9 : Math.abs(t - .5) > .4 ? 7 : 6; over.push({ p, len: seg.length * 4 + 1.2 + Math.abs(p.k) * 140, floors: tier, open: p.open }); }
      for (const [p, dir] of ends) { arch(p, dir, [p.open === 1 ? .8 : 17, p.open === -1 ? .8 : 17], 8.6, flat({ color: 0xf3e7cc })); for (const s of [1, -1]) if (p.open !== s) domes.push({ p, o: s * ((s > 0 ? p.wl : p.wr) + 10), z: p.z + 7.05 + 7 * 3.6 + .4, in: -dir * 6 });
        const cv = document.createElement('canvas'); cv.width = 1024; cv.height = 128; const g = cv.getContext('2d'); g.fillStyle = '#5a1f1a'; g.fillRect(0, 0, 1024, 128); g.fillStyle = '#f1d9a0'; g.textAlign = 'center'; g.font = '800 100px "Big Shoulders", sans-serif'; g.fillText(w.form === 'coast' || w.form === 'bay' ? 'GRAND CASINO' : 'GRAND HOTEL', 512, 96, 960); const tx = new THREE.CanvasTexture(cv); tx.colorSpace = THREE.SRGBColorSpace; tx.anisotropy = 8;
        const b = new THREE.Mesh(new THREE.PlaneGeometry(15, 1.9), new THREE.MeshStandardMaterial({ map: tx, roughness: .7 })); b.position.copy(V(p.x + Math.cos(p.h) * dir * 1.35, p.y + Math.sin(p.h) * dir * 1.35, p.z + 7.4)); b.rotation.y = p.h + dir * Math.PI / 2; group.add(b); }
    }
  // the hill itself and the slopes beside the mouths come from hillside.js; here a face of rock closes the gap between the two, with the portal in it
  for (const { at, ix } of hill.sheets) { const g = new THREE.BufferGeometry(), N3 = at.length, xyz = new Float32Array(N3 * 3), rgb = new Float32Array(N3 * 3), town3 = new Float32Array(N3); at.forEach(([x, y, z], i) => { const h = w.height(x, y); xyz.set([x, z, -y], i * 3); dye(tmp, x, y, { ...h, z }); rgb.set([tmp.r, tmp.g, tmp.b], i * 3); town3[i] = h.city; }); g.setAttribute('position', new THREE.BufferAttribute(xyz, 3)); g.setAttribute('color', new THREE.BufferAttribute(rgb, 3)); g.setAttribute('urban', new THREE.BufferAttribute(town3, 1)); g.setIndex(ix); g.computeVertexNormals(); const m = new THREE.Mesh(g, landMat); m.castShadow = m.receiveShadow = true; group.add(m); }
  for (const { p, dir, line } of hill.mouths) { const sh = new THREE.Shape(); sh.moveTo(-line[0][0], -4); line.forEach(([o, z]) => sh.lineTo(-o, Math.max(-3.9, z - p.z))); sh.lineTo(-line.at(-1)[0], -4); const hole = new THREE.Path(); hole.moveTo(-p.wl - 1, -3.9); hole.lineTo(-p.wl - 1, 6.9); hole.lineTo(p.wr + 1, 6.9); hole.lineTo(p.wr + 1, -3.9); sh.holes.push(hole);
    const f = new THREE.ShapeGeometry(sh); f.rotateY(-Math.PI / 2); const m = new THREE.Mesh(f, cliff); m.position.set(p.x, p.z, -p.y); m.rotation.y = p.h; m.receiveShadow = true; group.add(m); arch(p, dir, [3.4, 3.4], 8.9 + Math.sin(Math.abs(p.bank)) * 2, p.sub ? concrete : masonry); const cap = new THREE.Mesh(new THREE.BoxGeometry(1.6, .5, p.wl + p.wr + 7.6), concrete); cap.position.set(p.x + Math.cos(p.h) * dir * .7 + Math.sin(p.h) * (p.wr - p.wl) / 2, p.z + 9.1 + Math.sin(Math.abs(p.bank)) * p.e, -(p.y + Math.sin(p.h) * dir * .7 - Math.cos(p.h) * (p.wr - p.wl) / 2)); cap.rotation.y = p.h; cap.castShadow = true; group.add(cap); }

  // ---- the long bridge over the strait: two pylons and a fan of stays
  for (let i = 0; i < n; i++) if (P[i].span && P[i].bridge && !(P[(i + n - 1) % n].span && P[(i + n - 1) % n].bridge)) {
    const run = []; for (let j = i; P[j % n].span && P[j % n].bridge && run.length < n; j++) run.push(P[j % n]); if (run.length < 40) continue; const posts = [], stays = [], tall = 46;
    for (const f of [.27, .73]) { const k = Math.round(run.length * f), t = run[k], reach = Math.round(run.length * .235); for (const s of [1, -1]) { const o = s * (t.e + 3.4), base = w.height(t.x, t.y).z - 4; posts.push([onRoad(t, 0), o, base, t.z + tall, t.h, 2.2]);
        for (let d = 3; d <= reach; d += 3) for (const e of [-d, d]) { const q = run[k + e]; if (!q) continue; const a = new THREE.Vector3(t.x - Math.sin(t.h) * o, t.z + tall - 3 - (reach - d) * .55, -(t.y + Math.cos(t.h) * o)), b = new THREE.Vector3(q.x - Math.sin(q.h) * s * (q.e + 1.9), q.z + .3, -(q.y + Math.cos(q.h) * s * (q.e + 1.9))); stays.push([a, b]); } } posts.push([onRoad(t, 0), 0, t.z + tall - 9, t.z + tall - 6, t.h, 2 * t.e + 6.8]); posts.push([onRoad(t, 0), 0, t.z - 4, t.z - 1.8, t.h, 2 * t.e + 6.8]); }
    many(new THREE.BoxGeometry(1, 1, 1), flat({ color: 0xe9ebe6 }), posts, (m, [v, o, z0, z1, h, dp], k) => { const x = v.x - Math.sin(h) * o, y = -v.z + Math.cos(h) * o; put(m, k, V(x, y, (z0 + z1) / 2), h, 2.6, z1 - z0, dp); });
    const up = new THREE.Vector3(0, 1, 0), dv = new THREE.Vector3(); many(new THREE.CylinderGeometry(.09, .09, 1, 5), flat({ color: 0xf2f3ef }), stays, (m, [a, b], k) => { dv.subVectors(b, a); O.position.addVectors(a, b).multiplyScalar(.5); O.quaternion.setFromUnitVectors(up, dv.clone().normalize()); O.scale.set(1, dv.length(), 1); O.updateMatrix(); m.setMatrixAt(k, O.matrix); }, false);
  }

  // ---- highways: a second carriageway, lamps and overhead signs that name the corner ahead
  const lampAt = [], signs = [];
  for (const q of c.pieces) {
    if (q.place !== 'highway') continue; const own = P.filter(p => p.piece === q.id), s = -w.side, clear = own.every(p => !p.bridge && !p.tunnel && P.every(o => { const d = Math.abs(o.s - p.s); return Math.min(d, c.length - d) < 90 || (o.x - p.x) ** 2 + (o.y - p.y) ** 2 > 42 ** 2; }));
    if (clear) { const set = new Set(own), f = p => Math.min(1, (p.s - own[0].s + c.length) % c.length / 60, (own.at(-1).s - p.s + c.length) % c.length / 60), o1 = p => s * (p.e + 4.6 + 1.4 * f(p)), o2 = p => o1(p) + s * 9 * f(p);
      ribbon(p => set.has(p) ? { a: o1(p), b: o2(p), up: .08, color: tar.highway } : null, vary, { raw: true }); ribbon((p, i) => set.has(p) && i % 3 < 2 ? { a: (o1(p) + o2(p)) / 2 + .12, b: (o1(p) + o2(p)) / 2 - .12, up: .13 } : null, paint, { raw: true, shadow: false }); }
    const sp = own[Math.floor(own.length * .42)]; if (sp && !sp.tunnel && signs.length < 7) signs.push(sp);
  }
  for (const p of signs) {
    const cv = document.createElement('canvas'); cv.width = 1024; cv.height = 256; const g = cv.getContext('2d'); g.fillStyle = '#0b6b4c'; g.fillRect(0, 0, 1024, 256); g.strokeStyle = g.fillStyle = '#fff'; g.lineWidth = 8; g.strokeRect(14, 14, 996, 228); g.textBaseline = 'middle'; signpost(w.region, p.x, p.y, p.h).forEach((o, i, all) => { const y = 128 + (i - (all.length - 1) / 2) * 68; g.textAlign = 'left'; g.font = '700 58px Overpass, sans-serif'; g.fillText({ ahead: '\u2191', left: '\u2190', right: '\u2192' }[o.way], 56, y); g.fillText(o.name, 150, y, 600); g.textAlign = 'right'; g.fillText(o.dist, 968, y); });
    const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; const f = new THREE.Group(); f.position.copy(onRoad(p, 0)); f.rotation.y = p.h; const back = flat({ color: 0x6b7674 }), face = new THREE.MeshStandardMaterial({ map: t, roughness: .8 });
    const b = (x, y, z, sx, sy, sz, m) => { const o = new THREE.Mesh(new THREE.BoxGeometry(sx, sy, sz), m); o.position.set(x, y, z); o.castShadow = true; f.add(o); }; b(0, 4, p.e + 3.6, .5, 9, .5, back); b(0, 4, -p.e - 3.6, .5, 9, .5, back); b(0, 8.4, 0, .4, .4, 2 * p.e + 7.6, back); b(-.3, 8, 0, .2, 3, 12, [back, face, back, back, back, back]); group.add(f);
  }
  P.forEach((p, i) => { if ((p.place === 'city' || p.place === 'highway') && !p.tunnel && !p.pit?.home && i % 9 === 0) { const s = p.pit ? -w.side : Math.floor(i / 9) % 2 ? 1 : -1, o = wallAt(p, s) + (p.place === 'city' ? 2.2 : 1.4); if (o > p.e + 1) lampAt.push([p, s * o, s]); } });
  const railOk = (p, o) => w.overhead(p.x - Math.sin(p.h) * o, p.y + Math.cos(p.h) * o) > 8;
  many(lampKit(), vary, lampAt.filter(([p, o]) => railOk(p, o)), (m, [p, o, s], i) => put(m, i, onRoad(p, o), s > 0 ? p.h + Math.PI : p.h));

  // ---- junctions: crossings on the road, signals and CCTV behind the barriers; parked and moving traffic on open streets
  const cross = w.junctions.flatMap(j => [-3, 3].flatMap(d => { const p = P[(j.i + d + n) % n]; return Array.from({ length: 9 }, (_, k) => [p, (k - 4) * 1.55]); })); many(new THREE.PlaneGeometry(3, .75).rotateX(-Math.PI / 2), flat({ color: 0xe9eae4 }), cross, (m, [p, o], i) => put(m, i, onRoad(p, o, .185), p.h), false);
  // For the race the arms over the road are taken down: only the posts stay, behind the barrier or beyond the pit lane.
  const signals = w.junctions.flatMap(j => j.arms.map(s => { const p = P[(j.i + (s > 0 ? 3 : -3) + n) % n], W = wallAt(p, s), o = s * (p.pit && s === w.side ? p.pit.edge + 1 : W + 1.7); return [p, o, s, (W || !p.pit?.home) && offLap(onRoad(p, o), 1)]; })).filter(q => q[3]); many(signalPostKit(), vary, signals, (m, [p, o, s], i) => put(m, i, onRoad(p, o, .2), s > 0 ? p.h + Math.PI : p.h));
  const seats2 = P.filter((p, i) => town(p) && !p.pit && i % 17 === 8 && wallAt(p, 1) > p.e + 1); many(benchKit(), vary, seats2, (m, p, i) => { const s = i % 2 ? 1 : -1; put(m, i, onRoad(p, s * (p.e + 6.4), .3), s > 0 ? p.h + Math.PI : p.h); });
  const tv = []; for (const q of c.pieces) if (q.type === 'bend' && Math.abs(q.ang) > .9) { const p = P[(P.findIndex(p => p.piece === q.id) + Math.round(q.len / 8)) % n], s = q.ang > 0 ? -1 : 1; if (!p.bridge && !p.tunnel && wallAt(p, s) > p.e + 1 && railOk(p, s * (wallAt(p, s) + 2.6))) tv.push([p, s]); } many(tvTowerKit(), vary, tv, (m, [p, s], i) => put(m, i, onRoad(p, s * (wallAt(p, s) + 2.6), 0), s > 0 ? p.h + Math.PI : p.h));
  // ---- direction signs above the fence in town, and the city's name where the lap enters it
  if (w.city) {
    const sheet = (rows, title) => { const k = document.createElement('canvas'); k.width = 512; k.height = 288; const g = k.getContext('2d'); g.fillStyle = title ? '#f4f5f0' : '#17513a'; g.fillRect(0, 0, 512, 288); g.strokeStyle = title ? '#14211d' : '#f4f5f0'; g.lineWidth = 8; g.strokeRect(12, 12, 488, 264); g.fillStyle = g.strokeStyle; g.textBaseline = 'middle';
      if (title) { let f = 84; g.textAlign = 'center'; do g.font = `800 ${f -= 4}px Overpass, sans-serif`; while (g.measureText(title).width > 440); g.fillText(title, 256, 150); }
      rows.forEach((q, i) => { const y = 144 + (i - (rows.length - 1) / 2) * 78; g.save(); g.translate(58, y); g.rotate({ ahead: 0, left: -Math.PI / 2, right: Math.PI / 2 }[q.way]); g.beginPath(); g.moveTo(0, -27); g.lineTo(21, 0); g.lineTo(7, 0); g.lineTo(7, 26); g.lineTo(-7, 26); g.lineTo(-7, 0); g.lineTo(-21, 0); g.closePath(); g.fill(); g.restore(); g.textAlign = 'right'; g.font = '600 32px Overpass, sans-serif'; g.fillText(q.dist, 482, y); const room = 482 - g.measureText(q.dist).width - 116; g.textAlign = 'left'; let f = 46; do g.font = `700 ${f -= 2}px Overpass, sans-serif`; while (g.measureText(q.name).width > room && f > 18); g.fillText(q.name, 96, y); });
      const t = new THREE.CanvasTexture(k); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t; };
    let since = 40; const boards = []; P.forEach((p, i) => { since++; const was = P[(i + n - 1) % n], enter = town(p) && (was.place !== 'city' || (c.strait && (was.bridge || was.tunnel) && !p.palace)); if (!town(p) || p.pit || p.piece === 0 || since < (enter ? 10 : 42) || boards.length > 26) return; const s = [1, -1].find(s => wallAt(p, s) && railOk(p, s * (wallAt(p, s) + 2.4)) && w.street(p.x - Math.sin(p.h) * s * (wallAt(p, s) + 2.4), p.y + Math.cos(p.h) * s * (wallAt(p, s) + 2.4)) > 1.5); if (!s) return; const rows = enter ? [] : signpost(w.city, p.x, p.y, p.h); if (!enter && rows.length < 2) return; since = 0; boards.push({ p, s, tex: sheet(rows, enter ? (w.city.isles && p.isle >= 0 ? w.city.isles[p.isle] : w.city.name) : '') }); });
    for (const { p, s, tex } of boards) { const m = new THREE.Mesh(new THREE.PlaneGeometry(5.4, 3.04), new THREE.MeshStandardMaterial({ map: tex, roughness: .6, emissive: 0xffffff, emissiveMap: tex, emissiveIntensity: .25 })); m.position.copy(onRoad(p, s * (wallAt(p, s) + 2.4), 6.5)); m.rotation.y = p.h - Math.PI / 2; group.add(m); }
    many(new THREE.BoxGeometry(.1, 3.2, 5.6), flat({ color: 0x8f989a }), boards, (m, { p, s }, i) => { const v = onRoad(p, s * (wallAt(p, s) + 2.4), 6.5); v.x += Math.cos(p.h) * .1; v.z -= Math.sin(p.h) * .1; put(m, i, v, p.h); });
    many(new THREE.CylinderGeometry(.12, .14, 8, 8).translate(0, 4, 0), flat({ color: 0x8f989a }), boards.flatMap(b => [1.8, -1.8].map(o => ({ ...b, o }))), (m, { p, s, o }, i) => { const v = onRoad(p, s * (wallAt(p, s) + 2.4) + o, 0); v.x += Math.cos(p.h) * .25; v.z -= Math.sin(p.h) * .25; put(m, i, v, p.h); });
  }
  const pads = w.lots.filter(b => b.pad).map(b => ({ x: b.x, y: b.y, z: b.top + b.h + .3, rot: b.rot }));
  drawCountry({ c, w, group, many, put, V, onLand, flat, vary, asphalt });
  const plates = createAds({ w, P, r: rngFrom('ads' + c.seed), V, onLand, flat }), outland = planOutland({ c, w, nature: N, style: styleOf(c), rim: flatLand, cells: [nx, ny], tint: (x, y, z, city, water) => dye(tmp, x, y, { z, d: 200, city, water }).toArray() }), drive = drawCity({ land: outland, ads: plates, offLap, pads, c, w, group, many, put, V, onLand, flat, asphalt, vary, r });

  // ---- start/finish straight and pit lane
  const line = document.createElement('canvas'); line.width = 128; line.height = 32; const g2 = line.getContext('2d'); for (let i = 0; i < 16; i++) for (let j = 0; j < 4; j++) { g2.fillStyle = (i + j) % 2 ? '#14211d' : '#fff'; g2.fillRect(i * 8, j * 8, 8, 8); }
  const chk = new THREE.CanvasTexture(line); chk.colorSpace = THREE.SRGBColorSpace; chk.magFilter = THREE.NearestFilter; const chkM = new THREE.MeshStandardMaterial({ map: chk, roughness: .9 }), gate = new THREE.Group(); gate.position.copy(onRoad(P[0], 0)); gate.rotation.y = P[0].h;
  const box = (sx, sy, sz, mat, x, y, z) => { const m = new THREE.Mesh(new THREE.BoxGeometry(sx, sy, sz), mat); m.position.set(x, y, z); m.castShadow = true; gate.add(m); };
  const strip = new THREE.Mesh(new THREE.PlaneGeometry(2 * P[0].e, 3.2), chkM); strip.rotation.set(-Math.PI / 2, 0, Math.PI / 2); strip.position.y = .24; gate.add(strip); box(1, 11, 1, dark, 0, 5, P[0].e + 2.6); box(1, 11, 1, dark, 0, 5, -P[0].e - 2.6); box(1.4, 2.6, 2 * P[0].e + 6.2, [chkM, chkM, dark, dark, dark, dark], 0, 9.6, 0); group.add(gate);
  const slot = new THREE.InstancedMesh(new THREE.PlaneGeometry(.35, 2.6), paint, 20); for (let i = 0; i < 20; i++) { const p = P[(n - 3 - i * 2 + n) % n]; O.position.copy(onRoad(p, slotAcross(p, i), .2)); O.rotation.set(-Math.PI / 2, 0, p.h); O.scale.set(1, 1, 1); O.updateMatrix(); slot.setMatrixAt(i, O.matrix); } group.add(slot);
  const ps = w.side, pits = P.filter(p => p.pit), S2 = (a, b) => ({ a: Math.max(ps * a, ps * b), b: Math.min(ps * a, ps * b) });
  // apron, lane, walls. Where the lane hugs a corner only a painted line keeps it apart from the race, as in Singapore and Las Vegas
  const isle = pits[0]?.pit.island, reachIn = p => (p.pit.wall ? (isle ? p.pit.f : p.pit.w) : p.e - .1), rawPit = { raw: true }, face = p => (isle ? Math.abs(p.pit.off) - PIT.half - 1.4 : p.pit.back), pave = p => (p.place === 'city' ? YARD : APRON), YARD = new THREE.Color(0xb1afa6), APRON = new THREE.Color(0xa9aca6);
  ribbon(p => p.pit ? { ...S2(p.e - .05, p.pit.home ? (isle ? p.pit.b : p.pit.back + 9.8) : p.pit.b), up: .07, color: pave(p) } : null, vary, rawPit);
  laid(p => p.pit ? { ...S2(reachIn(p), p.pit.b), up: .1, color: tar.city } : null, asphalt, rawPit, [() => 99, () => 0, () => -99]);
  const pitWall = (o, on, top) => { ribbon(p => on(p) ? { a: ps * (o(p) - .25), b: ps * (o(p) - .25), ua: 1.2, ub: 0 } : null, flat({ color: 0xf4f5f0 }), { raw: true, cast: true }); ribbon(p => on(p) ? { a: ps * (o(p) + .25), b: ps * (o(p) + .25), ua: 1.2, ub: 0 } : null, flat({ color: 0xe9eae4 }), rawPit); ribbon(p => on(p) ? { ...S2(o(p) - .25, o(p) + .25), up: 1.2 } : null, flat({ color: top }), rawPit); };
  pitWall(p => p.pit.w, p => p.pit?.wall, 0xe23a0f); if (isle) pitWall(p => p.pit.f, p => p.pit?.wall && !p.pit.box, 0xf4f5f0); pitWall(p => p.pit.b, p => p.pit && (isle || !p.pit.home) && Math.abs(p.pit.off) > p.e, 0xd9dcd6);
  { const outer = p => p.pit && !p.pit.home && Math.abs(p.pit.off) > p.e, o = p => ps * (p.pit.b + .3); ribbon(p => outer(p) ? { a: o(p), b: o(p), ua: 4, ub: 1.2, va: 1.5, vb: 0 } : null, mesh, { raw: true, shadow: false, uv: 2 }); many(new THREE.BoxGeometry(.12, 4.1, .12), steel, pits.filter((p, i) => outer(p) && p.i % 2 === 0), (m, p, i) => put(m, i, onRoad(p, o(p), 2.05), p.h));
    for (const row of Object.values(ROWS)) ribbon((p, i) => outer(p) && Math.floor(i / 10) % 2 === 0 && Math.floor(i / 20) % 4 === row ? { a: ps * (p.pit.b - .38), b: ps * (p.pit.b - .38), ...(ps > 0 ? { ua: 1.1, ub: .12 } : { ua: .12, ub: 1.1 }), ...inRow(row, ps) } : null, ads, { raw: true, uv: 48, flip: ps < 0 }); }
  const stripe = (o, on, wd = .1, mat = paint) => ribbon(p => on(p) ? { ...S2(o(p) - wd, o(p) + wd), up: .14 } : null, mat, { raw: true, shadow: false }), away = p => Math.abs(p.pit.off);
  stripe(p => away(p) - PIT.half + .1, p => p.pit && !p.pit.wall && away(p) - PIT.half > p.e - .4, .13); stripe(p => away(p) + PIT.half - .1, p => p.pit && !p.pit.home && away(p) > p.e); stripe(p => away(p) + (isle ? -1.2 : 1.2), p => p.pit?.home);
  { const lane = [...pits].sort((a, b) => a.pit.u - b.pit.u), H = lane.filter(p => p.pit.home), nose = lane.filter((p, i) => p.pit.wall && !lane[i - 1]?.pit.wall || p.pit.wall && !lane[i + 1]?.pit.wall);
    // speed limit starts and ends on a line across the lane, with a board beside it; the tip of every wall gets a crash cushion
    const ends = [H[0], H.at(-1)]; many(new THREE.PlaneGeometry(.5, PIT.half * 2 - .4).rotateX(-Math.PI / 2), paint, ends, (m, p, i) => put(m, i, onRoad(p, p.pit.off, .15), p.h), false);
    const disc = document.createElement('canvas'); disc.width = disc.height = 128; const g = disc.getContext('2d'); g.fillStyle = '#d8321a'; g.beginPath(); g.arc(64, 64, 62, 0, 7); g.fill(); g.fillStyle = '#fff'; g.beginPath(); g.arc(64, 64, 47, 0, 7); g.fill(); g.fillStyle = '#14211d'; g.font = '800 58px Overpass, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('80', 64, 68); const dt = new THREE.CanvasTexture(disc); dt.colorSpace = THREE.SRGBColorSpace;
    many(new THREE.CircleGeometry(.75, 24).rotateY(-Math.PI / 2), new THREE.MeshStandardMaterial({ map: dt, roughness: .6, transparent: true, side: THREE.DoubleSide }), [H[0], H[0]], (m, p, i) => put(m, i, onRoad(p, p.pit.off + (i ? 1 : -1) * (PIT.half + .9), 2.9), p.h)); many(new THREE.CylinderGeometry(.05, .05, 2.6, 6), steel, [H[0], H[0]], (m, p, i) => { const v = onRoad(p, p.pit.off + (i ? 1 : -1) * (PIT.half + .9), 1.3); v.x += Math.cos(p.h) * .12; v.z -= Math.sin(p.h) * .12; put(m, i, v, 0); });
    many(new THREE.BoxGeometry(2.6, 1.05, 1.1), flat({ color: 0xf0c52b }), nose, (m, p, i) => put(m, i, onRoad(p, ps * (isle ? (p.pit.w + p.pit.f) / 2 : p.pit.w), .55), p.h)); many(new THREE.BoxGeometry(2.62, .3, 1.12), flat({ color: 0x14211d }), nose, (m, p, i) => put(m, i, onRoad(p, ps * (isle ? (p.pit.w + p.pit.f) / 2 : p.pit.w), .6), p.h)); }
  const bays = pits.filter(p => p.pit.box).sort((a, b) => a.pit.u - b.pit.u).filter((p, i) => i % 3 === 0), teams = [0xe23a0f, 0x1f4fb8, 0x0c8a63, 0xf0a11a, 0x20262b, 0x35b6c9, 0x9a35cf, 0xd7dbe0, 0x7d1f2c, 0x2d6b3f];
  const inward = (ps > 0 ? Math.PI : 0) + (isle ? Math.PI : 0), step2 = isle ? -1 : 1;      // kits face -z, which is left of the road; Monaco's garages turn their backs on the track
  many(garageKit(), vary, bays, (m, p, i) => put(m, i, onRoad(p, ps * face(p)), p.h + inward)); many(new THREE.BoxGeometry(11.6, .7, .25), flat({}), bays, (m, p, i) => { put(m, i, onRoad(p, ps * (face(p) + .1 * step2), 4.2), p.h); m.setColorAt(i, tmp.setHex(teams[Math.floor(i / 2) % 10])); }, false);
  many(pitPerchKit(), vary, bays.filter((p, i) => i % 2 === 0), (m, p, i) => put(m, i, onRoad(p, ps * (isle ? p.pit.b + 1.2 : p.pit.w + 1.1)), p.h + (ps > 0 ? Math.PI : 0)));
  many(new THREE.PlaneGeometry(4.6, 2.2).rotateX(-Math.PI / 2), flat({}), bays, (m, p, i) => { put(m, i, onRoad(p, ps * (away(p) + 2.5 * step2), .15), p.h); m.setColorAt(i, tmp.setHex(teams[Math.floor(i / 2) % 10])); }, false);
  // people by the pit wall; the space in front of the garages belongs to the crews (pitwork.js)
  const crew = bays.flatMap((p, i) => [0, 1, 2, 3].map(k => ({ p, a: -5.4 + k * 2.1 + (k > 1 ? 3.4 : 0) + r(), o: (isle ? p.pit.b : p.pit.w) + .65 + r() * .9, t: teams[Math.floor(i / 2) % 10] })));
  many(personKit(), vary, crew, (m, q, i) => { const v = onRoad(q.p, ps * q.o, .1); v.x += Math.cos(q.p.h) * q.a; v.z -= Math.sin(q.p.h) * q.a; put(m, i, v, r() * 6, 1.25, 1.35, 1.25); m.setColorAt(i, tmp.setHex(q.t)); });
  const last = bays.at(-1); if (last) { const p = P[(last.i + 4) % n]; if (p.pit?.home) { const m = new THREE.Mesh(towerKit(), vary); m.position.copy(onRoad(p, ps * face(p))); m.rotation.y = p.h + inward; m.castShadow = m.receiveShadow = true; group.add(m); } }
  buildPaddock({ P, w, r, many, put, onRoad, flat, vary, ribbon, tone: undefined, paved: flat({ color: 0x8d918f }), concrete, mesh, teams, tmp, PIT });

  // ---- braking boards before the heaviest stops
  const stops = []; for (const q of c.pieces) if (q.type === 'bend') { const i = P.findIndex(p => p.piece === q.id); let slow = 99; for (let k = 0; k < q.len / 4; k++) slow = Math.min(slow, P[(i + k) % n].v); if (P[(i - 30 + n) % n].v - slow > 24) stops.push([i, q.ang > 0 ? -1 : 1]); }
  for (const dist of [150, 100, 50]) many(new THREE.BoxGeometry(.12, 1.9, 1.5), [0, 1].map(k => (k ? new THREE.MeshStandardMaterial({ map: boardTexture(String(dist)), roughness: .8 }) : dark)).flatMap((m, k, a) => (k ? [] : [a[0], a[1], a[0], a[0], a[0], a[0]])), stops.filter(([i]) => !P[(i - dist / 4 + n + n) % n | 0].pit), (m, [i, sd], k) => { const p = P[(Math.round(i - dist / 4) + n) % n]; put(m, k, onRoad(p, sd * Math.max(p.e + 1.2, (sd > 0 ? p.wl : p.wr) - .4), p.wl || p.wr ? 2.2 : 1.3), p.h); });

  // ---- grandstands: opposite the pits, and outside the slowest corners
  const stands = placeStands(c, w);
  many(standKit(0xe23a0f), vary, stands.filter(s => s.roof), (m, s, i) => put(m, i, V(s.x, s.y, s.z), s.rot)); many(standKit(0), vary, stands.filter(s => !s.roof), (m, s, i) => put(m, i, V(s.x, s.y, s.z), s.rot));
  const crowd = stands.flatMap(s => seatsOf(r, stands.length > 26 ? .52 : .74).map(q => ({ s, q }))), wear = [0xe23a0f, 0xf4f5f0, 0x2459d3, 0xf0b429, 0xf4f5f0, 0x14211d, 0xe23a0f, 0x35a37c, 0xdf7fa0, 0x9fb7c9];
  const fans = many(personKit(), vary, crowd, (m, { s, q }, i) => { const cs = Math.cos(s.rot), sn = Math.sin(s.rot); put(m, i, new THREE.Vector3(s.x + q[0] * cs + q[2] * sn, s.z + q[1], -s.y - q[0] * sn + q[2] * cs), s.rot, 1, .85 + q[3] * .35, 1); m.setColorAt(i, tmp.setHex(wear[Math.floor(q[3] * 10)])); }); if (fans) fans.castShadow = false;

  const fine = new THREE.Group(); group.add(fine);
  buildRoadside({ c, w, P, r: rngFrom('verge' + c.seed), many, put, V, onRoad, onLand, flat, vary, wallAt, railOk, stands, hedges: paintMap.hedges, kerbed, group, fine, tmp });

  if (w.city) group.userData.pockets = fillPockets({ w, r: rngFrom('pocket' + c.seed), many, put, V, onLand, vary, tmp }).length;

  // ---- city blocks with window grids
  // Style 0 is an apartment block, 1 a glass tower, 2 an office block. All have a glazed shop floor at street level.
  const windows = `
    if (abs(vNo.y) < .5) {
      float up = vL.y - vInfo.z, across = abs(vNo.x) > .5 ? vL.z : vL.x; bool shop = up < 4.2; float glassy = step(.5, vInfo.x) * step(vInfo.x, 1.5), office = step(1.5, vInfo.x);
      vec2 size = shop ? vec2(3.4, 4.2) : mix(mix(vec2(2.9, 3.3), vec2(1.5, 3.6), glassy), vec2(4.2, 3.6), office), g = vec2(across, shop ? up : up - 4.2) / size, fw = max(fwidth(g), 1e-4), f = fract(g); vec2 id = floor(g);
      float h1 = fract(sin(dot(id + vInfo.y, vec2(12.9898, 78.233))) * 43758.5453); vec4 edge = shop ? vec4(.07, .93, .05, .74) : mix(mix(vec4(.27, .73, .2, .86), vec4(.05, .95, .06, .97), glassy), vec4(.05, .95, .32, .86), office);
      float win = smoothstep(edge.x - fw.x, edge.x + fw.x, f.x) * (1. - smoothstep(edge.y - fw.x, edge.y + fw.x, f.x)) * smoothstep(edge.z - fw.y, edge.z + fw.y, f.y) * (1. - smoothstep(edge.w - fw.y, edge.w + fw.y, f.y));
      float sill = (1. - glassy) * (1. - win) * smoothstep(edge.z - .1, edge.z - .1 + fw.y, f.y) * (1. - smoothstep(edge.z, edge.z + fw.y, f.y)) * step(edge.x - .05, f.x) * step(f.x, edge.y + .05);
      vec3 pane = mix(vec3(.10, .17, .21), vec3(.36, .50, .56), clamp(f.y * .5 + h1 * .35 + up * .004, 0., 1.)); pane = mix(pane, vec3(.86, .80, .66), step(.86, h1) * (1. - glassy) * .8); if (shop) pane = mix(vec3(.13, .17, .18), vec3(.80, .68, .44), step(.45, h1) * .55);
      float far = smoothstep(.4, 1.2, max(fw.x, fw.y)), cover = (edge.y - edge.x) * (edge.w - edge.z); vec3 body = mix(diffuseColor.rgb, vec3(.55, .63, .66), glassy * .75); body *= 1. - .13 * step(f.y, .06) * (1. - far) + .14 * sill;
      if (shop) { vec3 awn = h1 > .66 ? vec3(.72, .13, .05) : h1 > .33 ? vec3(.06, .30, .22) : vec3(.12, .22, .45); body = mix(vec3(.42, .43, .40), awn, step(.78, f.y)); }
      diffuseColor.rgb = mix(body, pane, mix(win, cover, far)); float warm = .25; float on = shop ? .75 : step(mix(.62, .66, max(glassy, office)), h1); if (!shop && glassy + office > .5) {       // offices are lit by the floor and by the suite, not pane by pane
        float who = fract(vInfo.y * .137), run = floor((id.x + floor(who * 9.)) / (glassy > .5 ? 2. + floor(fract(id.y * .618 + who) * 3.) : 2.)), h2 = fract(sin(dot(vec2(run, id.y) + vInfo.y, vec2(39.346, 11.135))) * 43758.5453), h3 = fract(sin(dot(vec2(id.y, vInfo.y), vec2(27.61, 57.58))) * 43758.5453);
        on = max(step(.95, h3) * .7, step(1. - (.10 + .16 * who), h2) * (.3 + .7 * fract(h2 * 31.7))) * (.72 + .28 * h1); warm = fract(h2 * 17.3 + who); }
      vec3 lamp = shop ? vec3(1., .78, .46) : warm < .7 ? vec3(1., .74, .42) : vec3(.94, .92, .80); glowAdd = lamp * mix(win * on * (.55 + .4 * h1), cover * on * .5, far) * .82; }`;
  const facade = shaderAdd(flat({ roughness: .8 }), 'attribute vec3 info; varying vec3 vL; varying vec3 vNo; varying vec3 vInfo;', 'vL = position * vec3(length(instanceMatrix[0].xyz), length(instanceMatrix[1].xyz), length(instanceMatrix[2].xyz)); vNo = normal; vInfo = info;', windows); facade.userData.lit = .3;
  // the same walls as plain corners instead of boxes, each of which knows its place on the wall
  const farFacade = () => { const m = shaderAdd(flat({ roughness: .8, vertexColors: true }), 'attribute vec2 info; attribute vec2 spot; varying vec3 vL; varying vec3 vNo; varying vec3 vInfo;', 'vL = vec3(spot, 0.); vNo = vec3(0., 0., 1.); vInfo = vec3(info, 0.);', `${windows} outGlow = .34 * (1. - smoothstep(1., 15., vL.y));`); m.userData.lit = .3; return m; };
  const look = styleOf(c), neonBars = [], bodies = [], needles = [], caps = [], plant = [], hips = [], slabs = [], shift = (b, u, v) => [b.x + Math.cos(b.rot) * u - Math.sin(b.rot) * v, b.y + Math.sin(b.rot) * u + Math.cos(b.rot) * v];
  for (const b of w.lots) {
    const g = b.z, tint2 = look.walls[b.tone], total = b.top - b.z + b.h, style = total > 34 ? (b.tone % 2 ? 1 : 2) : b.tone % 3 === 2 ? 2 : 0;
    const add = (z0, h, wd, dp, st) => { bodies.push({ b, z0, h, wd, dp, st, tint2 }); caps.push({ b, z: z0 + h, wd: wd + .7, dp: dp + .7 }); }; let z = g - 2, roof; if (b.hotel !== undefined) { hotel(b, { bodies, caps, plant, bars: neonBars, shift, ads: plates }); continue; }
    if (b.shape !== undefined) {                          // business district: each tower has a silhouette of its own
      const glassT = [0x8fb0bd, 0xa9c0c4, 0x7f9aa8, 0xc2b8a0, 0x9fb8b0, 0x88a0b8][b.tone], part = (u, v, turn, z0, h, wd, dp, st = 1) => { const [x, y] = shift(b, u, v), q = { ...b, x, y, rot: b.rot + turn }; bodies.push({ b: q, z0, h, wd, dp, st, tint2: glassT }); return q; }, top = (q, z0, wd, dp) => caps.push({ b: q, z: z0, wd, dp }), W2 = b.w, D2 = b.d, z9 = g + total; add(z, 12, W2, D2, 2);
      if (b.shape === 1) { const m = 15, h = (total - 10) / m; for (let k = 0; k < m; k++) { const s = .74 - k * .008, q = part(0, 0, k * .062, g + 10 + k * h, h + .02, W2 * s, W2 * s); if (k % 3 === 2 || k === m - 1) top(q, g + 10 + (k + 1) * h, W2 * s + .5, W2 * s + .5); } }
      else if (b.shape === 2) { const s = D2 * .74; for (const t of [0, Math.PI / 4]) top(part(0, 0, t, g + 10, total - 10, s, s), z9, s + .6, s + .6); for (const t of [0, Math.PI / 4]) top(part(0, 0, t, z9, 5, s * .6, s * .6), z9 + 5, s * .64, s * .64); }
      else if (b.shape === 3) { const s = total * .8; top(part(0, 0, 0, g + 10, s - 10, W2 * .84, D2 * .74), g + s, W2 * .85, D2 * .76); for (const o of [-1, 1]) part(o * W2 * .33, 0, 0, g + s, total - s, W2 * .18, D2 * .74); top(part(0, 0, 0, z9 - 6, 6, W2 * .84, D2 * .74), z9, W2 * .85, D2 * .76); }
      else if (b.shape === 4) { for (const o of [-1, 1]) { const h = total * (o > 0 ? 1 : .9); top(part(o * W2 * .29, 0, 0, g + 10, h - 10, W2 * .34, D2 * .72), g + h, W2 * .36, D2 * .74); } part(0, 0, 0, g + total * .55, 5, W2 * .4, D2 * .3); part(0, 0, 0, g + total * .3, 5, W2 * .4, D2 * .3); }
      else if (b.shape === 5) { let lo = 10; [.82, .68, .5, .32].forEach((s, k) => { const hi = total * [.45, .7, .88, 1][k]; top(part(0, 0, 0, g + lo, hi - lo, W2 * s, D2 * s), g + hi, W2 * s + .6, D2 * s + .6); lo = hi; }); needles.push([b, z9, total * .2]); }
      else { top(part(0, 0, 0, g + 10, total * .7 - 10, W2 * .8, D2 * .8), g + total * .7, W2 * .82, D2 * .82); top(part(0, 0, 0, g + total * .7, total * .3, W2 * .64, D2 * .7), z9, W2 * .66, D2 * .72); } continue;
    }
    if (total > 34) { const pod = 9 + b.tone; add(z, pod + 2, b.w, b.d, 2); const mid = total * .62; add(g + pod, mid - pod, b.w * .8, b.d * .8, style); if (total > 55) { add(g + mid, total - mid, b.w * .6, b.d * .6, style); roof = .6; } else { add(g + mid, total - mid, b.w * .72, b.d * .72, style); roof = .72; } z = g + total; }
    else { add(z, total + 2, b.w, b.d, style); roof = 1; z = g + total; if (style === 0 && (b.near || b.tone % 2)) for (let k = 1; k * 3.3 + 4.2 < total - 1.5; k++) slabs.push({ b, z: g + 4.2 + k * 3.3, tint2 }); }
    if (total < 20 && style === 0 && b.seed >= look.flat) hips.push({ b, z: z + .3, tint2 }); else plant.push({ b, z: z + .3, roof });
  }
  for (const { p, len, floors, open } of over) {           // the hotel: one building over the road, with wings down to the street
    const zr = p.z + 7.05, h = floors * 3.6 + .4, wing = 16, base = Math.min(p.z, w.height(p.x, p.y).z), body = (o, dp, z0, z1, st) => { const b = { x: p.x - Math.sin(p.h) * o, y: p.y + Math.cos(p.h) * o, z: base, rot: p.h }; bodies.push({ b, z0, h: z1 - z0, wd: len, dp, st, tint2: 0xf6ead0 }); return b; };
    const L1 = p.wl + .6 + (open === 1 ? .6 : wing), R1 = p.wr + .6 + (open === -1 ? .6 : wing), top = body((L1 - R1) / 2, L1 + R1 - .4, zr, zr + h, 0); caps.push({ b: top, z: zr + h, wd: len, dp: L1 + R1 + 1.4 }); caps.push({ b: top, z: zr - .25, wd: len, dp: L1 + R1 + .7 }); caps.push({ b: top, z: zr + 7.2, wd: len, dp: L1 + R1 + .9 });
    for (const s of [1, -1]) if (open !== s) body(s * ((s > 0 ? p.wl : p.wr) + .7 + wing / 2), wing, p.z - 5, zr + .1, 0);
    for (let k = 1; k < floors; k += 1) slabs.push({ b: { ...top, w: len / .9, d: L1 + R1 }, z: zr + k * 3.6, tint2: 0 });
  }
  many(helipadKit(), vary, pads, (m, q, i) => put(m, i, V(q.x, q.y, q.z), q.rot)); many(new THREE.CylinderGeometry(.12, .9, 1, 8), flat({ color: 0xd5dad8 }), needles, (m, [b, z, h], i) => put(m, i, V(b.x, b.y, z + h / 2), 0, 1, h, 1));
  many(palaceKit(), vary, domes, (m, { p, o, z, in: d }, i) => put(m, i, V(p.x - Math.sin(p.h) * o + Math.cos(p.h) * d, p.y + Math.cos(p.h) * o + Math.sin(p.h) * d, z), p.h));
  const mass = many(new THREE.BoxGeometry(1, 1, 1), facade, bodies, (m, q, i) => { put(m, i, V(q.b.x, q.b.y, q.z0 + q.h / 2), q.b.rot, q.wd, q.h, q.dp); m.setColorAt(i, tmp.setHex(q.tint2)); });
  if (mass) mass.geometry.setAttribute('info', new THREE.InstancedBufferAttribute(new Float32Array(bodies.flatMap(q => [q.st, q.b.x % 97, q.b.z - (q.z0 + q.h / 2)])), 3));
  many(new THREE.BoxGeometry(1, .55, 1), flat({ color: look.deck }), caps, (m, q, i) => put(m, i, V(q.b.x, q.b.y, q.z + .1), q.b.rot, q.wd, 1, q.dp)); many(roofPlantKit(), vary, plant, (m, q, i) => { const [x, y] = shift(q.b, -1.5, 1); put(m, i, V(x, y, q.z), q.b.rot, .8 + q.roof * .4, 1, .8 + q.roof * .4); });
  many(new THREE.BoxGeometry(1, 1, 1), flat({}), slabs, (m, q, i) => { put(m, i, V(q.b.x, q.b.y, q.z), q.b.rot, q.b.w * .82, .24, q.b.d + 2.6); m.setColorAt(i, tmp.setHex(0xf4f2ea)); }); many(new THREE.BoxGeometry(1, 1, 1), flat({ color: 0x55676b, transparent: true, opacity: .5 }), slabs, (m, q, i) => put(m, i, V(q.b.x, q.b.y, q.z + .55), q.b.rot, q.b.w * .82, .9, q.b.d + 2.55), false);
  const hip = new THREE.ConeGeometry(Math.SQRT1_2, 1, 4, 1).rotateY(Math.PI / 4).toNonIndexed(); hip.computeVertexNormals(); many(hip, flat({}), hips, (m, q, i) => { put(m, i, V(q.b.x, q.b.y, q.z + 2.1), q.b.rot, q.b.w + 1.6, 4.2, q.b.d + 1.6); m.setColorAt(i, tmp.setHex(look.roofs[q.b.tone % 3])); });
  drawQuarters({ w, group, many, put, V, flat, vary, bars: neonBars, tmp }); plates.hoardings(stands); plates.draw({ many, put, vary, group, tmp });

  // ---- trees
  const spots = []; for (let k = 0; k < 11000 * Math.min(1.6, N.many) && spots.length < 1700 * N.many; k++) {
    const x = x0 + 14 + r() * (x1 - x0 - 28), y = y0 + 14 + r() * (y1 - y0 - 28); if (Math.sin(x * .011 + c.length) + Math.cos(y * .013) + Math.sin((x - y) * .006) < N.thin + r() * .6 || (w.airfield && (w.airfield.paved(x, y, 6) || w.airfield.inside(x, y))) || !(w.free(x, y, N.near) || hill.top(x, y) && w.overhead(x, y) > 9) || (paintMap.inField(x, y) && r() < .94) || stands.some(s => Math.hypot(s.x - x, s.y - y) < 30)) continue;
    if (w.isCity(x, y) && r() > .1) continue; const g = w.height(x, y); if (!w.clear(x, y, 5) || g.water < (w.river ? w.river.width / 2 + 9 : 14) || (w.form === 'alpine' && g.z > c.climb + 40)) continue; spots.push({ x, y, z: Math.max(g.z, hill.z(x, y)), s: .7 + r() * .9 });
  }
  for (let i = spots.length - 1; i >= 0; i--) if (plates.hides(spots[i].x, spots[i].y)) spots.splice(i, 1);
  const leafy = s => w.isCity(s.x, s.y) || Math.sin(s.x * .02 + 2) + Math.sin(s.y * .017) > (w.form === 'alpine' ? 1.3 : -.15), plantTrees = (kit, list, hues) => many(kit, vary, list, (m, s, i) => { put(m, i, V(s.x, s.y, s.z - .5), i, s.s * .95, s.s * (.8 + (i % 7) * .06), s.s * .95); m.setColorAt(i, tmp.setHex(hues[i % hues.length])); });
  // a plantation: trees in straight rows where other places have their crops
  if (N.rows) for (const [X, Y, a, mu, mv] of paintMap.fields) { const co = Math.cos(a), si = Math.sin(a); for (let u = -mu; u <= mu; u += 9.5) for (let v = -mv; v <= mv; v += 9.5) { const x = X + co * u - si * v, y = Y + si * u + co * v; if (spots.length < 5200 && x > x0 + 8 && x < x1 - 8 && y > y0 + 8 && y < y1 - 8 && w.free(x, y, 24) && w.clear(x, y, 4)) spots.push({ x, y, z: onLand(x, y), s: .85 + r() * .25, row: true }); } }
  if (N.trees) { const wild = spots.filter(s => !s.row); sortTrees(N.trees, wild).forEach((l, k) => plantTrees(FLORA[N.trees[k][0]](), l, N.trees[k][2])); if (N.rows) plantTrees(FLORA[N.rows](), spots.filter(s => s.row), N.trees.find(k => k[0] === N.rows)?.[2] || [0x5c9a45]); }
  else {
  plantTrees(pineKit(), spots.filter(s => !leafy(s)), [0x4d7a5c, 0x5c8a63, 0x3f6b55]); { const soft = spots.filter(leafy); plantTrees(oakKit(), soft.filter((_, i) => i % 4), [0x76a04e, 0x86a955, 0x64904c, 0x9cae52]); plantTrees(birchKit(), soft.filter((_, i) => i % 4 === 0), [0xa3b957, 0x93b45c, 0xb4b650]); } }
  const palms = w.form === 'coast' || c.nature === 'desert' || c.nature === 'tropics', avenue = []; P.forEach((p, i) => { if (town(p) && i % 5 === 2) for (const sd of [1, -1]) { if (p.pit && (sd === w.side || p.pit.home)) continue; const o = sd * (p.e + 7.6), x = p.x - Math.sin(p.h) * o, y = p.y + Math.cos(p.h) * o; if (w.height(x, y).d > p.e + 6.6 && w.clear(x, y, 1.6)) avenue.push({ x, y, z: p.z + .7, s: palms ? .9 : .5 }); } });
  for (const st of w.streets) for (let i = 2; i < st.pts.length - 2; i += 3) { const [a, b] = [st.pts[i], st.pts[i + 1]], h = Math.atan2(b[1] - a[1], b[0] - a[0]); for (const sd of [1, -1]) { const x = a[0] - Math.sin(h) * (st.w / 2 + 1.6) * sd, y = a[1] + Math.cos(h) * (st.w / 2 + 1.6) * sd; if (avenue.length < 2600 && !st.wet[i] && w.street(x, y) > 1.3 && w.height(x, y).d > E + 9 && w.clear(x, y, .7) && !w.decks.some(d => d.pts.some(o => Math.abs(o[0] - x) < 7 && Math.abs(o[1] - y) < 7))) avenue.push({ x, y, z: onLand(x, y) + .6, s: palms ? .8 : .42 }); } }
  plantTrees(palms ? palmKit() : oakKit(), avenue, [0x6a9155, 0x7a9f57]);

  // the route, picked out from above
  const route = [ribbon(p => p.tunnel ? null : { a: 4.6, b: -4.6, up: .9 }, new THREE.MeshBasicMaterial({ color: 0xffffff, side: THREE.DoubleSide }), none), ribbon(p => p.tunnel ? null : { a: 3.1, b: -3.1, up: 1.3 }, new THREE.MeshBasicMaterial({ color: 0xe8380d, side: THREE.DoubleSide }), none), ribbon((p, i) => p.tunnel && i % 4 < 2 ? { a: 2.6, b: -2.6, up: 1 } : null, new THREE.MeshBasicMaterial({ color: 0xe8380d, side: THREE.DoubleSide, depthTest: false, transparent: true, opacity: .75 }), none)].filter(Boolean);
  // ---- after dark: floodlight masts down both sides of the lap, and a halo on every lamp
  const after = new THREE.Group(), heads = [], masts = []; after.visible = false; P.forEach((p, i) => { if (p.tunnel || i % 10) return; const s = i % 20 ? 1 : -1, o = wallAt(p, s) + 2.6; if (o < p.e + 1 || !railOk(p, s * o)) return; const at = onRoad(p, s * o); if (!offLap(at, 1, 18)) return; if (p.place === 'city' || p.place === 'highway' || !w.free || p.bridge || p.span) { heads.push(onRoad(p, s * (o - 2), 9)); return; } masts.push([at, s > 0 ? p.h + Math.PI : p.h]); heads.push(onRoad(p, s * (o - 1.6), 15.2)); });
  for (const [p, o, s] of lampAt) heads.push(onRoad(p, o - s * 2.2, 8.2)); for (const st of w.streets) for (let i = 3; i < st.pts.length - 2 && heads.length < 5200; i += 5) { const a = st.pts[i]; if (w.overhead(a[0], a[1]) > 5) heads.push(V(a[0], a[1], onLand(a[0], a[1]) + 7)); } for (const q of w.quays) q.forEach((a, i) => { if (i % 4 === 2) heads.push(V(a[0], a[1], a[2] + 4.4)); });
  for (const q of w.country?.glow || []) heads.push(V(...q));
  if (masts.length) { const m = new THREE.InstancedMesh(mastLightKit(), vary, masts.length); masts.forEach(([at, h], i) => put(m, i, at, h)); after.add(m); }
  let halo; { const el = document.createElement('canvas'); el.width = el.height = 64; const g = el.getContext('2d'), f = g.createRadialGradient(32, 32, 0, 32, 32, 32); f.addColorStop(0, 'rgba(255,255,255,1)'); f.addColorStop(.18, 'rgba(255,240,205,.75)'); f.addColorStop(1, 'rgba(255,214,150,0)'); g.fillStyle = f; g.fillRect(0, 0, 64, 64); halo = new THREE.CanvasTexture(el); halo.colorSpace = THREE.SRGBColorSpace; const geo = new THREE.BufferGeometry().setFromPoints(heads); after.add(new THREE.Points(geo, new THREE.PointsMaterial({ map: halo, size: 7, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, color: 0xffe9c4 }))); }
  fine.visible = false; let far = null;      // other games get a plain ring of land round the map; it is made when somebody asks for it
  const fun = [drawPark, drawKarting].map(draw => draw({ c, w, group, after, fine, many, put, V, onLand, flat, vary })).filter(Boolean);
  group.add(after); lightMap(c, w); nightify(group);
  for (const [name, m] of Object.entries({ ground: landMat, asphalt, sand: sandy, grass: grassy, kerb, astro, water, facade, masonry, cliff, fence: mesh })) m.name = name;      // export.js goes by these
  const beyond = createBeyond({ w, land: outland, traffic: drive.paint, mats: { soil: farSoil(), facade: farFacade(), plain: flat({ vertexColors: true }), water: waves() }, halo });
  group.userData = { pockets: group.userData.pockets, beyond, traffic: drive, ring() { if (!far) { far = buildHorizon({ w, onLand, shade, pal, flat, grassy, facade, water, r: rngFrom('far' + c.seed), nature: N }); far.visible = false; group.add(far); } return far; }, fine, dark: after, drive, route, paintMap, size: Math.max(x1 - x0, y1 - y0), w: x1 - x0, d: y1 - y0, mid: V((x0 + x1) / 2, (y0 + y1) / 2, c.climb * .4) };
  if (fun.length) { const roads = group.userData.drive; group.userData.drive = dt => { roads(dt); for (const f of fun) f(dt); }; }
  return group;
}

export function dispose(o) { o.userData.beyond?.dispose(); o.userData.paintMap?.dispose(); o.traverse(m => { m.geometry?.dispose(); for (const x of [m.material].flat()) if (x) { x.map?.dispose(); x.dispose(); } if (m.isInstancedMesh) m.dispose(); }); }
