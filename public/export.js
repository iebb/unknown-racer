// Turns the circuit on screen into the plain meshes, pictures and path from which formats.js writes tracks for other games.
//
//   const track = await exportFrom(circuit, model, { step: text => {}, detail: 1 });      // then exportTrack(track, 'assettocorsa')
//     circuit   what the app made, after buildWorld(); model: the group buildCircuit() returned
//     step      hears in a few words what is being done; the page can draw between two steps
//     detail    1 allows the scenery about 600,000 triangles and 45,000 more per km; .3 a third of that. The road itself always stays whole
//
// The games know neither vertex colours nor shaders, so what the app computes per pixel is baked: solid colours into one palette,
// the landscape into pictures taken from above, asphalt, grass, sand and water into small tiles, facades into window tiles.
// Repeated things become plain triangles, those nearest to the road first, in coarser shapes the further away they stand.
// Traffic, trains, the car, the sky, lamp halos and the coloured line that shows the route from above stay behind.
import * as THREE from 'three';
import { onRoad } from './scene.js';

const TOP = .12, SLOTS = 64;                             // the road's surface lies this far above onRoad(); palette of 64 x 64
const srgb = v => (v <= .0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - .055), clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const wallAt = (p, s) => Math.max(p.e + .5, p.pit && Math.sign(p.pit.off) === s ? p.pit.b : s > 0 ? p.wl : p.wr);      // on the pit side the wall behind the lane

/** The lap as formats.js wants it, and the facts for the games' menus. */
export function pathFrom(circuit) {
  const P = circuit.points, w = circuit.scenery, home = P.filter(p => p.pit?.home).length * circuit.length / P.length, room = Math.floor((home - 2 * Math.min(12, home / 10)) / 6);
  const path = P.map(p => { const v = onRoad(p, 0); return { x: v.x, y: v.y + TOP, z: v.z, heading: p.h, half: p.e, left: wallAt(p, 1), right: wallAt(p, -1), speed: p.lv, line: p.line, bank: p.bank, pitOffset: p.pit?.off ?? null, garage: !!p.pit?.home }; });
  const info = { name: circuit.name, length: circuit.length, pits: clamp(room, 2, 24), grid: clamp(room, 2, 24), city: w.city?.name || w.region?.name || '', country: '', author: 'Unknown Racer', description: `${circuit.pieces.filter(p => p.type === 'bend').length} corners, ${(circuit.length / 1000).toFixed(2)} km. Made by Unknown Racer from the seed ${circuit.seed}.` };
  return { path, info };
}

// ---------------------------------------------------------------- where things are

/** Finds the part of the lap beside a spot, and the distance to the lap from anywhere. */
class Lap {
  constructor(P) { this.P = P; this.X = Float64Array.from(P, p => p.x); this.Z = Float64Array.from(P, p => -p.y); this.Y = Float64Array.from(P, p => onRoad(p, 0).y); this.cells = new Map(); this.far = new Map(); P.forEach((p, i) => { const k = this.key(p.x, -p.y); this.cells.has(k) ? this.cells.get(k).push(i) : this.cells.set(k, [i]); }); }
  key(x, z) { return (Math.floor(x / 32) + 2000) * 4000 + Math.floor(z / 32) + 2000; }
  /** Metres from the centre line to a spot, seen from above. */
  distance(x, z) { let d = 1e18; for (let i = 0; i < this.X.length; i += 2) { const e = (this.X[i] - x) ** 2 + (this.Z[i] - z) ** 2; if (e < d) d = e; } return Math.sqrt(d); }
  /** Metres from the edge of the road to a spot. */
  gap(x, z) { let d = 1e18, b = 0; for (let i = 0; i < this.X.length; i += 2) { const e = (this.X[i] - x) ** 2 + (this.Z[i] - z) ** 2; if (e < d) { d = e; b = i; } } return Math.sqrt(d) - this.P[b].e; }
  /** distance() to within 16 m, for large numbers of triangles. */
  about(x, z) { const k = this.key(x, z); let d = this.far.get(k); if (d === undefined) this.far.set(k, d = this.distance((Math.floor(x / 32) + .5) * 32, (Math.floor(z / 32) + .5) * 32)); return d; }
  /** { p, o: metres to the left of the centre line, up: metres above the road's surface there }, or null further than about 32 m away. */
  beside(x, y, z) {
    let b = -1, d = 40 ** 2; const k = this.key(x, z); for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) for (const m of this.cells.get(k + i * 4000 + j) || []) { const e = (this.X[m] - x) ** 2 + (this.Z[m] - z) ** 2 + 9 * (this.Y[m] - y) ** 2; if (e < d) { d = e; b = m; } }
    if (b < 0) return null; const p = this.P[b], dx = x - p.x, dy = -z - p.y, u = dx * Math.cos(p.h) + dy * Math.sin(p.h), o = dy * Math.cos(p.h) - dx * Math.sin(p.h), q = this.P[(b + (u < 0 ? this.P.length - 1 : 1)) % this.P.length], f = clamp(Math.abs(u) / (Math.hypot(q.x - p.x, q.y - p.y) || 1), 0, 1);
    return { p, o, up: y - onRoad(p, o).y * (1 - f) - onRoad(q, o).y * f - TOP };
  }
}
/** Meshes that travel. The scene is run on for a moment; what covers ground at more than 2 m/s is traffic, what only turns is kept as it stands. */
function travellers(model, all) {
  const at = o => { if (!o.isInstancedMesh) return [o.matrixWorld.elements[12], o.matrixWorld.elements[13], o.matrixWorld.elements[14]]; const a = o.instanceMatrix.array, out = new Float32Array(o.count * 3); for (let i = 0; i < o.count; i++) { out[i * 3] = a[i * 16 + 12]; out[i * 3 + 1] = a[i * 16 + 13]; out[i * 3 + 2] = a[i * 16 + 14]; } return out; };
  const before = all.map(at), out = new Set(); for (let i = 0; i < 5; i++) model.userData.drive?.(.1); model.updateMatrixWorld(true);
  all.forEach((o, k) => { const a = before[k], b = at(o); for (let i = 0; i < a.length; i += 3) if (Math.hypot(b[i] - a[i], b[i + 1] - a[i + 1], b[i + 2] - a[i + 2]) > 1) { out.add(o); break; } }); return out;
}

// ---------------------------------------------------------------- pictures

/** Even noise that repeats after `size` metres: layers of [cells per metre, weight, strength]. Grey, to be tinted. */
function noiseTile(size, px, layers, seed = 1) {
  const v = new Float32Array(px * px).fill(1); for (const parts of layers) { const [amp, ...octaves] = parts; for (const [freq, weight] of octaves) { const n = Math.max(1, Math.round(freq * size)), g = new Float32Array(n * n); for (let i = 0; i < g.length; i++) { const q = Math.sin(i * 12.9898 + n * 78.233 + seed * 37.7) * 43758.5453; g[i] = q - Math.floor(q); } const S = f => f * f * (3 - 2 * f);
    for (let y = 0; y < px; y++) { const b = y / px * n, j = Math.floor(b), t = S(b - j), r0 = j * n, r1 = (j + 1) % n * n; for (let x = 0; x < px; x++) { const a = x / px * n, i = Math.floor(a), s = S(a - i), k = (i + 1) % n; v[y * px + x] += amp * weight * ((g[r0 + i] + (g[r0 + k] - g[r0 + i]) * s) * (1 - t) + (g[r1 + i] + (g[r1 + k] - g[r1 + i]) * s) * t - .5); } } } }
  let top = 0; for (const q of v) top = Math.max(top, q); const rgba = new Uint8Array(px * px * 4); for (let i = 0; i < v.length; i++) { const c = Math.round(255 * Math.max(0, v[i] / top) ** (1 / 2.2)); rgba[i * 4] = rgba[i * 4 + 1] = rgba[i * 4 + 2] = c; rgba[i * 4 + 3] = 255; }
  return { width: px, height: px, rgba, gain: top ** (1 / 2.2) };
}
/** A canvas, scaled to sides that are powers of two and at most `most`. */
function canvasPicture(image, most = 2048) {
  const fit = v => Math.min(most, Math.max(4, 2 ** Math.round(Math.log2(v)))), el = document.createElement('canvas'); el.width = fit(image.width); el.height = fit(image.height); const g = el.getContext('2d', { willReadFrequently: true }); g.imageSmoothingQuality = 'high'; g.drawImage(image, 0, 0, el.width, el.height);
  return { width: el.width, height: el.height, rgba: new Uint8Array(g.getImageData(0, 0, el.width, el.height).data.buffer) };
}
/** Takes pictures of materials as they are without any light. */
class Studio {
  constructor() { this.gl = new THREE.WebGLRenderer({ antialias: false, preserveDrawingBuffer: true }); this.gl.toneMapping = THREE.NoToneMapping; this.gl.setPixelRatio(1); this.made = []; }
  /** The app's material with its own shader additions, but unlit. */
  bare(m) { const b = new THREE.MeshBasicMaterial({ color: m.color, map: m.map, vertexColors: m.vertexColors, side: THREE.DoubleSide }); b.onBeforeCompile = (s, r) => m.onBeforeCompile(s, r); b.customProgramCacheKey = () => `${m.customProgramCacheKey()}|bare`; this.made.push(b); return b; }
  /** What lies between left, right, bottom and top, looking down (x and -z) or along -z (x and y). Rows from the top. */
  shoot(objects, [l, r, b, t], w, h, down = false) {
    const scene = new THREE.Scene(), cam = new THREE.OrthographicCamera((l - r) / 2, (r - l) / 2, (t - b) / 2, (b - t) / 2, 1, 20000); for (const [geometry, material, matrix] of objects) { const m = geometry.isMesh ? geometry : new THREE.Mesh(geometry, material); if (matrix) { m.matrixAutoUpdate = false; m.matrix.copy(matrix); } m.frustumCulled = false; scene.add(m); }
    if (down) { cam.up.set(0, 0, -1); cam.position.set((l + r) / 2, 9000, -(b + t) / 2); cam.lookAt((l + r) / 2, 0, -(b + t) / 2); } else { cam.position.set((l + r) / 2, (b + t) / 2, 5000); cam.lookAt((l + r) / 2, (b + t) / 2, 0); }
    this.gl.setSize(w, h, false); this.gl.render(scene, cam); const g = this.gl.getContext(), raw = new Uint8Array(w * h * 4), rgba = new Uint8Array(w * h * 4); g.readPixels(0, 0, w, h, g.RGBA, g.UNSIGNED_BYTE, raw); for (let y = 0; y < h; y++) rgba.set(raw.subarray((h - 1 - y) * w * 4, (h - y) * w * 4), y * w * 4); for (let i = 3; i < rgba.length; i += 4) rgba[i] = 255; return { width: w, height: h, rgba };
  }
  close() { for (const m of this.made) m.dispose(); this.gl.dispose(); this.gl.forceContextLoss(); }
}

// ---------------------------------------------------------------- shapes

class Heap {                                             // a typed array that grows
  constructor(T, n = 4096) { this.a = new T(n); this.n = 0; }
  room(k) { if (this.n + k > this.a.length) { const b = new this.a.constructor(Math.max(this.n + k, this.a.length * 2)); b.set(this.a.subarray(0, this.n)); this.a = b; } }
  add(...v) { this.room(v.length); for (const q of v) this.a[this.n++] = q; }
  done() { return this.a.slice(0, this.n); }
}
class Batch { constructor(name, material, more) { Object.assign(this, { name, material, more, pos: new Heap(Float32Array), nor: new Heap(Float32Array), uv: new Heap(Float32Array), ix: new Heap(Uint32Array) }); }
  point(x, y, z, a, b, c, u, v) { this.pos.add(x, y, z); this.nor.add(a, b, c); this.uv.add(u, v); return this.pos.n / 3 - 1; } }

/**
 * One repeated shape, taken apart into its loose pieces. Closed pieces are turned right side out, open ones that the app shows from
 * both sides get a back. at(g) is the same shape for a viewer to whom g metres look small: pieces below that size are gone, the
 * others have their corners moved onto a grid of about that size, so a round crown turns into a rough one and a pole stays a pole.
 */
class Kit {
  constructor(geometry, material, group) {
    const g = geometry.attributes, P = g.position.array, ix = geometry.index?.array, from = group?.start || 0, to = Math.min(from + (group?.count ?? Infinity), ix ? ix.length : P.length / 3), C = material.vertexColors && g.color?.array, U = material.map && g.uv?.array, N = g.normal?.array;
    const ids = new Map(), id = v => { const k = `${Math.round(P[v * 3] * 2000)},${Math.round(P[v * 3 + 1] * 2000)},${Math.round(P[v * 3 + 2] * 2000)}`; let i = ids.get(k); if (i === undefined) ids.set(k, i = ids.size); return i; }, up = [], find = i => { while (up[i] !== i) i = up[i] = up[up[i]]; return i; }, tris = [];
    for (let t = from; t + 2 < to; t += 3) { const v = [0, 1, 2].map(j => (ix ? ix[t + j] : t + j)), q = v.map(id); for (const i of q) up[i] ??= i; if (q[0] === q[1] || q[1] === q[2] || q[0] === q[2]) continue; up[find(q[0])] = find(q[1]); up[find(q[1])] = find(q[2]); tris.push({ v, q }); }
    const pieces = new Map(); for (const t of tris) { const k = find(t.q[0]); pieces.has(k) ? pieces.get(k).push(t) : pieces.set(k, [t]); } this.min = [1e9, 1e9, 1e9]; this.max = [-1e9, -1e9, -1e9]; this.textured = !!U; this.pieces = []; this.levels = new Map();
    for (const list of pieces.values()) {
      const edges = new Map(), p = { both: false, pos: [], nor: [], col: [], uv: [], min: [1e9, 1e9, 1e9], max: [-1e9, -1e9, -1e9] }; let volume = 0; for (const { v, q } of list) { for (const [a, b] of [[0, 1], [1, 2], [2, 0]]) { const k = q[a] < q[b] ? `${q[a]},${q[b]}` : `${q[b]},${q[a]}`; edges.set(k, (edges.get(k) || 0) + (q[a] < q[b] ? 1 : -1)); } const [a, b, c] = v.map(i => [P[i * 3], P[i * 3 + 1], P[i * 3 + 2]]); volume += a[0] * (b[1] * c[2] - b[2] * c[1]) - a[1] * (b[0] * c[2] - b[2] * c[0]) + a[2] * (b[0] * c[1] - b[1] * c[0]); }
      const closed = [...edges.values()].every(n => n === 0), swap = closed && volume < -1e-5, flat = !closed && list.every(({ v }) => v.every(i => N && Math.abs(N[i * 3 + 1]) > .99)), both = !closed && !flat && material.side === THREE.DoubleSide;
      p.both = both; for (const { v } of list) { const turn = swap || (flat && N[v[0] * 3 + 1] < 0); for (const back of both ? [false, true] : [false]) { const o = turn !== back ? [v[0], v[2], v[1]] : v, f = turn !== back ? -1 : 1; let r = 0, gg = 0, b = 0; for (const i of o) { for (let c = 0; c < 3; c++) { const q = P[i * 3 + c]; p.pos.push(q); p.nor.push(N ? N[i * 3 + c] * f : 0); if (q < p.min[c]) p.min[c] = q; if (q > p.max[c]) p.max[c] = q; } if (U) p.uv.push(U[i * 2], U[i * 2 + 1]); if (C) { r += C[i * 3] / 3; gg += C[i * 3 + 1] / 3; b += C[i * 3 + 2] / 3; } } C ? p.col.push(r, gg, b) : p.col.push(1, 1, 1); } }
      p.size = Math.max(...p.max.map((v, c) => v - p.min[c])); this.pieces.push(p); for (let c = 0; c < 3; c++) { this.min[c] = Math.min(this.min[c], p.min[c]); this.max[c] = Math.max(this.max[c], p.max[c]); }
    }
    this.size = Math.max(0, ...this.pieces.map(p => p.size)); this.whole = this.pieces.reduce((s, p) => s + p.col.length / 3, 0); this.reach = Math.hypot(Math.max(-this.min[0], this.max[0]), Math.max(-this.min[2], this.max[2])); this.low = this.max[1] < 4 && this.min[1] > -.2;      // stands on the ground
  }
  static STEPS = [0, .16, .25, .4, .65, 1, 1.6, 2.6, 4.2, 7];
  /** Triangles without shared points sorted into { pos, nor, uv, col, ix }: col one colour per point, points shared where all of it agrees. */
  at(g) {
    const step = Kit.STEPS.findLastIndex(s => s <= g); if (this.levels.has(step)) return this.levels.get(step); g = Kit.STEPS[step]; const out = { pos: [], nor: [], uv: [], col: [], ix: [] }, seen = new Map();
    const put = (a, n, c, u) => { const k = `${a[0].toFixed(3)},${a[1].toFixed(3)},${a[2].toFixed(3)},${n[0].toFixed(2)},${n[1].toFixed(2)},${n[2].toFixed(2)},${c[0].toFixed(3)},${c[1].toFixed(3)},${c[2].toFixed(3)}${u ? `,${u[0].toFixed(4)},${u[1].toFixed(4)}` : ''}`; let i = seen.get(k); if (i === undefined) { seen.set(k, i = out.pos.length / 3); out.pos.push(...a); out.nor.push(...n); out.col.push(...c); if (u) out.uv.push(...u); } return i; };
    const biggest = this.pieces.reduce((a, b) => (b.size > a.size ? b : a), this.pieces[0]); for (const p of this.pieces) {
      if (g && p.size < g * .9 && p !== biggest) continue; const n = p.col.length / 3, ext = p.max.map((v, c) => v - p.min[c]), cut = ext.map(e => Math.max(1, Math.round(e / g))), rough = g && n > 12 && !this.textured, tris = [];
      for (let t = 0; t < n; t++) {
        const V = [0, 1, 2].map(j => [0, 1, 2].map(c => { const v = p.pos[t * 9 + j * 3 + c]; return rough && ext[c] > 0 ? p.min[c] + Math.round((v - p.min[c]) / ext[c] * cut[c]) / cut[c] * ext[c] : v; })), a = V[1].map((v, c) => v - V[0][c]), b = V[2].map((v, c) => v - V[0][c]), f = [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], l = Math.hypot(...f);
        if (l < 1e-7 || (this.low && f[1] < -.95 * l && p.min[1] < 1.5)) continue; tris.push({ V, f: f.map(v => v / l), t });      // nobody sees the underside of something low
      }
      const pair = new Map(); if (rough && !p.both) for (const q of tris) { const k = q.V.map(v => v.map(x => x.toFixed(3)).join()).sort().join('|'); pair.has(k) ? pair.get(k).push(q) : pair.set(k, [q]); } const kept = rough && !p.both ? [...pair.values()].flatMap(l => (l.length % 2 ? [l[0]] : [])) : tris;      // two faces that fell onto each other are gone
      for (const { V, f, t } of kept) { const c = p.col.slice(t * 3, t * 3 + 3), lit = j => { const a = p.nor.slice(t * 9 + j * 3, t * 9 + j * 3 + 3), d = a[0] * f[0] + a[1] * f[1] + a[2] * f[2]; if (d > .05 || !(Math.hypot(...a) > 0)) return d ? a : f; const b = a.map((v, i) => v + f[i] * (.1 - d)), l = Math.hypot(...b); return b.map(v => v / l); };      // grass is lit as if it lay flat
        out.ix.push(...V.map((v, j) => put(v, rough ? f : lit(j), c, this.textured ? p.uv.slice(t * 6 + j * 2, t * 6 + j * 2 + 2) : null))); }
    }
    const level = { pos: Float32Array.from(out.pos), nor: Float32Array.from(out.nor), uv: Float32Array.from(out.uv), col: Float32Array.from(out.col), ix: Uint32Array.from(out.ix), n: out.ix.length / 3 }; this.levels.set(step, level); return level;
  }
}

// ---------------------------------------------------------------- the export

export async function exportFrom(circuit, model, { step = () => {}, detail = 1 } = {}) {
  const breathe = async text => { step(text); await new Promise(ok => setTimeout(ok, 20)); }, w = circuit.scenery, u = model.userData, { path, info } = pathFrom(circuit), lap = new Lap(circuit.points), limit = (p, o) => wallAt(p, o < 0 ? -1 : 1);
  const materials = new Map(), textures = new Map(), batches = new Map(), warnings = [];
  const material = (name, texture, color = [1, 1, 1], more = {}) => { if (!materials.has(name)) materials.set(name, { name, texture, color, alpha: 'opaque', kind: 'object', ...more }); return name; };
  const batch = (name, mat, more = {}) => { const k = `${name}|${mat}`; let b = batches.get(k); if (!b) batches.set(k, b = new Batch(name, mat, more)); return b; };

  // ---- the palette: every solid colour is one block of 4 x 4 pixels, which survives the games' compression
  const slots = new Map(), hues = []; const slot = (r, g, b) => { const c = [r, g, b].map(v => Math.round(clamp(srgb(v), 0, 1) * 255)), k = (c[0] >> 2) << 12 | (c[1] >> 2) << 6 | c[2] >> 2; let i = slots.get(k); if (i === undefined) { if (hues.length < SLOTS * SLOTS) { i = hues.length; hues.push(c); } else { let d = 1e9; hues.forEach((q, j) => { const e = (q[0] - c[0]) ** 2 + (q[1] - c[1]) ** 2 + (q[2] - c[2]) ** 2; if (e < d) { d = e; i = j; } }); } slots.set(k, i); } return i; };
  const slotU = i => (i % SLOTS + .5) / SLOTS, slotV = i => 1 - (Math.floor(i / SLOTS) + .5) / SLOTS; material('colours', 'colours');

  // ---- what there is
  await breathe('Looking round'); model.updateMatrixWorld(true); const inside = (o, g) => { for (let q = o; q; q = q.parent) if (q === g) return true; return false; }, all = [];      // beams and halos of light have shaders of their own, which no other game knows
  model.traverse(o => { if (o.isMesh && o.geometry.attributes.position && !o.material.isShaderMaterial && !u.route.includes(o) && !(inside(o, u.dark) && !u.dark.visible)) all.push(o); });
  const moving = travellers(model, all), solids = m => { const dull = 1 - (m.metalness || 0), c = m.color ? [m.color.r * dull, m.color.g * dull, m.color.b * dull] : [1, 1, 1], e = m.emissive && !m.emissiveMap ? [m.emissive.r, m.emissive.g, m.emissive.b] : [0, 0, 0]; return { c, e }; }, hexOf = m => m.color.getHexString(), clear = m => m.transparent && !m.map;
  const tiles = { asphalt: [8, 512, [[.42, [22, .6], [32, .4]], [.1, [.875, .6], [.25, .4]]]], grass: [8, 512, [[.5, [22, .6], [32, .4]], [.16, [.875, .6], [.25, .4]]]], sand: [8, 512, [[.34, [22, .6], [32, .4]], [.1, [.875, .6], [.25, .4]]]], water: [64, 512, [[.3, [1 / 64, .6], [3 / 64, .4]], [.3, [.55, .6], [1.3, .4]], [.22, [3.1, 1]]]], cliff: [16, 512, [[.5, [.35, .6], [1, .4]], [.22, [2.3, 1]]]] };
  const tile = name => { if (!textures.has(name)) { const [size, px, layers] = tiles[name]; textures.set(name, { name, size, ...noiseTile(size, px, layers, name.length) }); } return textures.get(name); };
  const mats = o => [o.material].flat().map((m, i) => ({ m, group: Array.isArray(o.material) ? o.geometry.groups.filter(g => g.materialIndex === i) : [undefined] })), studio = new Studio();
  try {
    // ---- pictures of the landscape from above: the land in up to four squares, the country around it in one
    await breathe('Painting the landscape'); const [land, ...hills] = all.filter(o => o.material.name === 'ground'), ring = all.find(o => o.material.name === 'grass' && inside(o, u.far));
    const lay = (o, name, nx, ny, px, rim, more = []) => {      // more: finer ground on top of it, the hills over the tunnels
      o.geometry.computeBoundingBox(); const b = o.geometry.boundingBox, x0 = b.min.x, y0 = -b.max.z, W = (b.max.x - b.min.x) / nx, H = (b.max.z - b.min.z) / ny, bare = studio.bare(o.material), sheets = [];
      for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) { const box = [x0 + i * W - rim, x0 + (i + 1) * W + rim, y0 + j * H - rim, y0 + (j + 1) * H + rim], id = nx * ny > 1 ? `${name}_${j * nx + i + 1}` : name; textures.set(id, { name: id, ...studio.shoot([o, ...more].map(q => [q.geometry, bare]), box, px, px, true) }); material(id, id); sheets.push({ id, box, near: new Map(), far: new Map() }); }
      for (const { geometry: g } of [o, ...more]) { const P = g.attributes.position.array, N = g.attributes.normal.array, ix = g.index.array; for (const q of sheets) { q.near.clear(); q.far.clear(); }
      for (let t = 0; t < ix.length; t += 3) { const v = [ix[t], ix[t + 1], ix[t + 2]], x = (P[v[0] * 3] + P[v[1] * 3] + P[v[2] * 3]) / 3, z = (P[v[0] * 3 + 2] + P[v[1] * 3 + 2] + P[v[2] * 3 + 2]) / 3, q = sheets[clamp(Math.floor((-z - y0) / H), 0, ny - 1) * nx + clamp(Math.floor((x - x0) / W), 0, nx - 1)], close = name === 'land' && lap.about(x, z) < 90, B = batch(close ? `${q.id}_near` : q.id, q.id, { kind: close ? 'grass' : 'object' }), had = close ? q.near : q.far;
        B.ix.add(...v.map(k => { let n = had.get(k); if (n === undefined) had.set(k, n = B.point(P[k * 3], P[k * 3 + 1], P[k * 3 + 2], N[k * 3], N[k * 3 + 1], N[k * 3 + 2], (P[k * 3] - q.box[0]) / (q.box[1] - q.box[0]), (-P[k * 3 + 2] - q.box[2]) / (q.box[3] - q.box[2]))); return n; })); } }
    };
    // height of the land under any spot: its corners stand in rows of equal steps
    const lp = land.geometry.attributes.position.array, cols = (() => { let i = 1; while (lp[i * 3 + 2] === lp[2]) i++; return i; })(), rows = lp.length / 3 / cols, landAt = (x, z) => { const a = clamp((x - lp[0]) / (lp[(cols - 1) * 3] - lp[0]) * (cols - 1), 0, cols - 1.001), b = clamp((z - lp[2]) / (lp[lp.length - 1] - lp[2]) * (rows - 1), 0, rows - 1.001), i = Math.floor(a), j = Math.floor(b), f = a - i, g = b - j, y = (c, d) => lp[((j + d) * cols + i + c) * 3 + 1]; return f > g ? y(0, 0) + (y(1, 0) - y(0, 0)) * f + (y(1, 1) - y(1, 0)) * g : y(0, 0) + (y(0, 1) - y(0, 0)) * g + (y(1, 1) - y(0, 1)) * f; };
    { const W = u.w, H = u.d; lay(land, 'land', W > H * .6 ? 2 : 1, H > W * .6 ? 2 : 1, 2048, 16, hills); } if (ring) lay(ring, 'country', 1, 1, 1024, 0);

    // ---- sheets: everything that is laid out along the road, the streets and the water
    await breathe('Laying the road'); const V = [0, 1, 2].map(() => new THREE.Vector3()), n3 = new THREE.Matrix3();
    const tints = {}, tint = (name, c) => {            // asphalt, grass and sand come in a few shades; a shade close to one that is there already uses that one
      const rgb = c.map(v => Math.round(clamp(srgb(v), 0, 1) * 255)), list = tints[name] ||= []; let best = null, d = 1e9; for (const q of list) { const e = Math.hypot(...q.map((v, i) => v - rgb[i])); if (e < d) { d = e; best = q; } } if (d > (list.length < 6 ? 14 : 1e9)) list.push(best = rgb);
      const t = tile(name); return material(`${name}_${best.map(v => v.toString(16).padStart(2, '0')).join('')}`, name, best.map(v => Math.min(1, v / 255 * t.gain))); };
    // Paint floats 3 to 12 cm above the road in the app, which shows from a cockpit: each kind of marking comes down as a whole to 1 or 2 cm.
    const sink = (ups, air = .006) => { if (!ups.length) return 0; ups.sort((a, b) => a - b); const up = ups[ups.length >> 1]; return up > .004 && up < .16 ? up - (air + up * .12) : 0; };
    const sheet = (o, m) => {
      const g = o.geometry, a = g.attributes, P = a.position.array, C = m.vertexColors && a.color?.array, U = m.map && a.uv?.array, N = a.normal.array, ix = g.index?.array || Uint32Array.from({ length: P.length / 3 }, (_, i) => i), M = o.matrixWorld, { c: base, e: glow } = solids(m), special = m.name, tiled = tiles[special] ? special : '', stone = special === 'masonry', had = new Map(); n3.getNormalMatrix(M); let tex = '', only = ''; if (stone) stones(m);
      const ups = []; for (let t = 0; t < ix.length && !tiled && !U; t += 3 * Math.ceil(ix.length / 900)) { V[0].fromArray(P, ix[t] * 3).applyMatrix4(M); const q = lap.beside(V[0].x, V[0].y, V[0].z); if (q && Math.abs(q.o) < q.p.e + .1 && Math.abs(q.up) < .3) ups.push(q.up); } const paint = Math.max(0, sink(ups, clear(m) ? .022 : .006));      // the dark racing line is wide: it needs more air where the road twists
      if (U) { tex = picture(m); only = material(tex, tex, [1, 1, 1], look(m)); }
      for (let t = 0; t < ix.length; t += 3) {
        const v = [ix[t], ix[t + 1], ix[t + 2]]; v.forEach((q, j) => V[j].fromArray(P, q * 3).applyMatrix4(M)); const [A, B, D] = V, ax = B.x - A.x, ay = B.y - A.y, az = B.z - A.z, bx = D.x - A.x, by = D.y - A.y, bz = D.z - A.z; let fx = ay * bz - az * by, fy = az * bx - ax * bz, fz = ax * by - ay * bx; const area = Math.hypot(fx, fy, fz); if (area < 1e-6) continue; fx /= area; fy /= area; fz /= area;
        const x = (A.x + B.x + D.x) / 3, y = (A.y + B.y + D.y) / 3, z = (A.z + B.z + D.z) / 3, off = lap.about(x, z), long = Math.max(Math.hypot(ax, ay, az), Math.hypot(bx, by, bz), B.distanceTo(D)); if (off > 40 && area / long < (off - 20) / 150 / detail) continue;      // kerbstones and lane markings of streets far from the race
        const q = off < 80 ? lap.beside(x, y, z) : null; if (!stone && special !== 'cliff' && !(q && Math.abs(q.o) < limit(q.p, q.o) + 4) && V.every(e => e.y < landAt(e.x, e.z) - .12)) continue;      // buried
        const lies = Math.abs(fy) > (m.metalness ? .8 : .5), track = q && Math.abs(q.o) < limit(q.p, q.o) + .35, pits = q?.p.pit && Math.sign(q.o) === Math.sign(q.p.pit.off) && Math.abs(q.o) > (q.p.pit.wall ? q.p.pit.w : q.p.e), rgb = [0, 1, 2].map(i => (C ? (C[v[0] * 3 + i] + C[v[1] * 3 + i] + C[v[2] * 3 + i]) / 3 : 1) * base[i] + glow[i]);
        let kind = 'object', mat, name, lower = 0, turn = false, back = false, side = 0; if (track && lies && !clear(m)) { if (special === 'grass' || special === 'astro') kind = q.up < .1 && q.up > -4 ? 'grass' : 'object'; else if (special === 'sand') kind = Math.abs(q.up) < 1 ? 'sand' : 'object'; else if (Math.abs(q.up) < .35 && (special === 'asphalt' || q.up < .004)) kind = pits && !q.p.pave ? 'pit' : 'road'; } if (special === 'kerb' && q) kind = 'kerb';
        if (paint && track && kind !== 'kerb' && lies) { kind = 'object'; lower = paint; }
        if (lies) { const seenBelow = q ? q.up > 2.4 || (q.p.bridge && q.up < -.6) : false; turn = fy < 0; back = seenBelow; } else if (q && Math.abs(Math.abs(q.o) - limit(q.p, q.o)) < 1 && q.up > -2 && m.side !== THREE.FrontSide && !U && Math.abs(side = (-Math.sin(q.p.h) * fx - Math.cos(q.p.h) * fz) * Math.sign(q.o)) > .7) { turn = side * (Math.abs(q.o) < limit(q.p, q.o) + .2 ? -1 : 1) < 0; back = m.metalness > 0 || q.p.bridge; } else back = m.side === THREE.DoubleSide && kind !== 'kerb'; if (kind === 'kerb') turn = lies ? fy < 0 : (-Math.sin(q.p.h) * fx - Math.cos(q.p.h) * fz) * Math.sign(q.o) < 0;
        let sl = 0; if (U) { mat = only; name = tex; } else if (stone) { mat = name = special; } else if (tiled) { mat = tint(tiled, rgb); name = tiled; } else if (clear(m)) { mat = material(`clear_${hexOf(m)}_${Math.round(m.opacity * 100)}`, null, base.map(srgb), { alpha: 'blend', opacity: m.opacity }); name = 'clear'; } else { sl = slot(...rgb); mat = 'colours'; name = 'sheets'; }
        const S = stone ? 8.8 : tiled && tile(tiled).size, T = batch(`${name}_${kind}`, mat, { kind }); for (const over of back ? [turn, !turn] : [turn]) {
          const f = over ? -1 : 1, pts = (over ? [0, 2, 1] : [0, 1, 2]).map(j => { const i = v[j], key = `${T.name}|${mat}|${i}|${sl}|${f}|${lower > 0}`; let n = had.get(key); if (n === undefined) { const e = V[j], nx = N[i * 3], ny = N[i * 3 + 1], nz = N[i * 3 + 2]; let a = n3.elements[0] * nx + n3.elements[3] * ny + n3.elements[6] * nz, b = n3.elements[1] * nx + n3.elements[4] * ny + n3.elements[7] * nz, c = n3.elements[2] * nx + n3.elements[5] * ny + n3.elements[8] * nz; const l = Math.hypot(a, b, c); if (l < .1 || Math.abs(a * fx + b * fy + c * fz) < .3 * l) { a = fx; b = fy; c = fz; } else { const h = (a * fx + b * fy + c * fz < 0 ? -1 : 1) / l; a *= h; b *= h; c *= h; }
            n = T.point(e.x, e.y - lower, e.z, a * f, b * f, c * f, U ? U[i * 2] : S ? (lies || special === 'water' ? e.x : e.x + e.z) / S : slotU(sl), U ? U[i * 2 + 1] : S ? (lies || special === 'water' ? -e.z : e.y) / (stone ? 4 : S) : slotV(sl)); had.set(key, n); } return n; }); T.ix.add(...pts); }
      }
    };
    // pictures the app has drawn itself: advertising, fences, tyres, kerbs, signs
    const drawn = new Map(), picture = m => { let n = drawn.get(m.map); if (!n) { const image = m.map.image, base = m.name || { 4096: 'sponsors', 256: 'tyres' }[image.width] || 'sign'; n = base; for (let i = 2; textures.has(n); i++) n = `${base}_${i}`; const p = canvasPicture(image); if (!m.transparent) for (let i = 3; i < p.rgba.length; i += 4) p.rgba[i] = 255; textures.set(n, { name: n, ...p }); drawn.set(m.map, n); } return n; };
    const look = m => ({ alpha: m.name === 'fence' ? 'blend' : m.transparent ? 'test' : 'opaque', kind: m.name === 'kerb' ? 'kerb' : 'object' });
    // stonework over the tunnel mouths: eight stones by eight rows, straight from the app's shader
    const stones = m => { if (!textures.has('masonry')) { textures.set('masonry', { name: 'masonry', ...studio.shoot([[new THREE.PlaneGeometry(8.8, 4).translate(4.4, 2, 0), studio.bare(m)]], [0, 8.8, 0, 4], 512, 256) }); material('masonry', 'masonry'); } };

    const loose = [], kits = [], fronts = []; for (const o of all) { if (moving.has(o) || o === land || o === ring || hills.includes(o)) continue; const m = [o.material].flat()[0]; if (m.name === 'edge') continue; if (m.name === 'facade') fronts.push(o); else if (m.name === 'masonry' || m.name === 'cliff' || (o.geometry.index && o.geometry.type === 'BufferGeometry' && !o.isInstancedMesh && !Array.isArray(o.material))) loose.push(o); else kits.push(o); }
    for (const o of loose) { sheet(o, o.material); } await breathe('Building the scenery');

    // ---- facades: walls with windows from three kinds of tile, a shop floor below, a plain roof
    const SIZE = [[2.9, 3.3, 8, 8], [1.5, 3.6, 16, 8], [4.2, 3.6, 8, 8]], front = (m, style, rgb, shop) => {
      const rows = SIZE[style], W = shop ? 3.4 * 16 : rows[0] * rows[2], H = shop ? 4.2 : rows[1] * rows[3], c = rgb.map(v => Math.round(clamp(srgb(v), 0, 1) * 31)), id = shop ? 'shops' : `windows_${style}_${style === 1 ? 0 : c.join('_')}`; if (textures.has(id)) return id;
      const box = new THREE.BoxGeometry(1, 1, 1); box.setAttribute('info', new THREE.InstancedBufferAttribute(new Float32Array([style, 11, 0]), 3)); const one = new THREE.InstancedMesh(box, studio.bare(m), 1); one.setMatrixAt(0, new THREE.Matrix4().makeScale(2 * W, 2 * (H + 4.2), 1)); one.setColorAt(0, new THREE.Color(...rgb));
      textures.set(id, { name: id, ...studio.shoot([[one]], shop ? [0, W, 0, H] : [0, W, 4.2, 4.2 + H], shop ? 1024 : 512, shop ? 128 : 512) }); material(id, id); one.dispose(); box.dispose(); return id; };
    const M = new THREE.Matrix4(), X = new THREE.Vector3(), Y = new THREE.Vector3(), Z = new THREE.Vector3(), O = new THREE.Vector3();
    for (const o of fronts) for (let i = 0; i < o.count; i++) {
      o.getMatrixAt(i, M); M.premultiply(o.matrixWorld); M.extractBasis(X, Y, Z); O.setFromMatrixPosition(M); const sx = X.length(), sy = Y.length(), sz = Z.length(); if (sx * sy * sz < 1e-3) continue; X.divideScalar(sx); Z.divideScalar(sz); const a = o.geometry.attributes.info.array, style = Math.round(a[i * 3]), ground = a[i * 3 + 2], rgb = o.instanceColor ? [...o.instanceColor.array.slice(i * 3, i * 3 + 3)] : [1, 1, 1], lo = -sy / 2 - ground, hi = sy / 2 - ground, [cw, ch, nw, nh] = SIZE[style], far = lap.distance(O.x, O.z) > 700, shift = Math.floor(a[i * 3 + 1] * 7) % nw;
      const wall = (ax, az, nx, nz, half, deep, y0, y1, id, u0, uw, v0, v1) => { const B = batch('facades', id), p = (s, y, v) => B.point(O.x + ax * half * s + nx * deep, O.y + ground + y, O.z + az * half * s + nz * deep, nx, 0, nz, u0 + half * s / uw, v), q = [p(-1, y0, v0), p(1, y0, v0), p(1, y1, v1), p(-1, y1, v1)]; B.ix.add(q[0], q[1], q[2], q[0], q[2], q[3]); };
      const split = far ? -1e9 : 4.2, id = hi > 4.2 ? front(o.material, style, rgb) : null; for (const [ax, az, nx, nz, half, deep] of [[X.x, X.z, Z.x, Z.z, sx / 2, sz / 2], [-X.x, -X.z, -Z.x, -Z.z, sx / 2, sz / 2], [-Z.x, -Z.z, X.x, X.z, sz / 2, sx / 2], [Z.x, Z.z, -X.x, -X.z, sz / 2, sx / 2]]) {
        if (lo < split) wall(ax, az, nx, nz, half, deep, lo, Math.min(split, hi), front(o.material, style, rgb, true), shift / 16, 3.4 * 16, Math.max(-1, lo) / 4.2 + .004, Math.min(split, hi) / 4.2 - .004); if (id && hi > split) { const y0 = Math.max(lo, split); wall(ax, az, nx, nz, half, deep, y0, hi, id, shift / nw, cw * nw, (y0 - 4.2) / ch / nh, (hi - 4.2) / ch / nh); } }
      const B = batch('sheets_object', 'colours', { kind: 'object' }), s = slot(...rgb), c = [[-1, 1], [1, 1], [1, -1], [-1, -1]].map(([e, f]) => B.point(O.x + X.x * sx / 2 * e + Z.x * sz / 2 * f, O.y + sy / 2, O.z + X.z * sx / 2 * e + Z.z * sz / 2 * f, 0, 1, 0, slotU(s), slotV(s))); B.ix.add(c[0], c[1], c[2], c[0], c[2], c[3]);
    }
    await breathe('Placing trees, stands and people');

    // ---- repeated things and single models, the nearest first and the further the coarser
    const jobs = []; for (const o of kits) for (const { m, group } of mats(o)) for (const part of group) {
      const kit = new Kit(o.geometry, m, part), n = o.isInstancedMesh ? o.count : 1, list = []; if (!kit.pieces.length) continue;
      for (let i = 0; i < n; i++) { const at = new THREE.Matrix4(); if (o.isInstancedMesh) o.getMatrixAt(i, at); at.premultiply(o.matrixWorld); const e = at.elements, s = Math.cbrt(Math.abs(at.determinant())); if (!(s > 1e-3)) continue; list.push({ at, s, d: Math.max(0, lap.gap(e[12], e[14]) - kit.reach * s * .7), rgb: o.instanceColor ? [o.instanceColor.array[i * 3], o.instanceColor.array[i * 3 + 1], o.instanceColor.array[i * 3 + 2]] : [1, 1, 1] }); }
      list.sort((a, b) => a.d - b.d); jobs.push({ kit, m, list, small: kit.size < 1.3, share: inside(o, u.fine) ? .4 : 1, whole: list.length === 1 || kit.whole * list.length <= 9000 * detail }); }
    const grain = (q, k) => q.d / 150 * k * Math.min(1, (q.d + 10) / 90) / q.s, cost = (job, k) => job.whole ? job.kit.at(0).n * job.list.length : job.list.reduce((s, q) => s + job.kit.at(grain(q, k)).n, 0), STEPS = [1, 1.3, 1.7, 2.2, 3, 4, 5.5, 7.5, 10], p3 = new THREE.Vector3();
    for (const job of jobs) { job.costs = []; job.cost = i => (job.costs[i] ??= cost(job, STEPS[i])); }      // the same coarseness for all; a kind that still takes too much goes further, and only then loses some: its most distant ones, or among people and grass one here and there
    const budget = detail * (600000 + 45 * circuit.length); let level = 0, most = budget / 6; const fit = job => { let i = level; while (i < STEPS.length - 1 && job.cost(i) > most * job.share) i++; job.k = STEPS[i]; job.part = Math.min(1, most * job.share / (job.cost(i) || 1)); return job.cost(i) * job.part; }; while (jobs.reduce((s, job) => s + fit(job), 0) > budget) if (level < 6) level++; else most *= .8;
    for (const { kit, m, list, small, share, whole, k, part } of jobs) {
      let left = most * share, turn = 0; const { c: base, e: glow } = solids(m), tex = kit.textured ? picture(m) : '', see = clear(m), mat = tex ? material(tex, tex, [1, 1, 1], look(m)) : see ? material(`clear_${hexOf(m)}_${Math.round(m.opacity * 100)}`, null, base.map(srgb), { alpha: 'blend', opacity: m.opacity }) : 'colours', B = batch(tex ? 'signs' : see ? 'clear_object' : small ? 'small things' : 'things', mat, small ? { lodOut: 600 } : {}), paints = new Map(), flat = kit.max[1] - kit.min[1] < .02, air = m.transparent ? .025 : .014;      // crossings and skid marks follow the road corner by corner
      for (const q of list) {
        const g = whole ? 0 : grain(q, k), L = kit.at(g); if (!L.n || (small && (turn += .618034) % 1 > part)) continue; if (L.n > left && !small) break; left -= L.n; n3.getNormalMatrix(q.at); const flip = q.at.determinant() < 0, first = B.pos.n / 3, n = L.pos.length / 3, key = `${Kit.STEPS.findLastIndex(s => s <= g)}|${q.rgb.map(v => v.toFixed(3))}`; let paint = paints.get(key); if (!paint && !tex) { paint = new Float32Array(n * 2); for (let i = 0; i < n; i++) { const s = slot(...[0, 1, 2].map(c => L.col[i * 3 + c] * base[c] * q.rgb[c] + glow[c])); paint[i * 2] = slotU(s); paint[i * 2 + 1] = slotV(s); } paints.set(key, paint); }
        const F = tex ? L.uv : paint; for (let i = 0; i < n; i++) { p3.fromArray(L.pos, i * 3).applyMatrix4(q.at); const x = p3.x, z = p3.z; let y = p3.y; if (flat && q.d < 1) { const r = lap.beside(x, y, z); if (r && Math.abs(r.o) < r.p.e && Math.abs(r.up) < .3) y += air - r.up; } p3.fromArray(L.nor, i * 3).applyNormalMatrix(n3); B.point(x, y, z, p3.x, p3.y, p3.z, F[i * 2], F[i * 2 + 1]); }
        B.ix.room(L.ix.length); for (let i = 0; i < L.ix.length; i += 3) B.ix.add(first + L.ix[i], first + L.ix[i + (flip ? 2 : 1)], first + L.ix[i + (flip ? 1 : 2)]);
      }
    }
  } finally { studio.close(); }

  // ---- unseen helpers: barriers the car hits, and a floor under the slits between two surfaces
  await breathe('Putting up barriers'); const P = circuit.points, n = P.length, barrier = batch('barriers', 'unseen', { kind: 'wall', visible: false }), floor = batch('floor', 'unseen', { kind: 'road', visible: false }); material('unseen', null, [.5, .5, .5]);
  const fence = (i, j, a, b, face) => { const p = onRoad(P[i], a), q = onRoad(P[j], b), l = Math.hypot(q.x - p.x, q.z - p.z) || 1, nx = -(q.z - p.z) / l * face, nz = (q.x - p.x) / l * face, k = [[p, -.6], [q, -.6], [q, 3.4], [p, 3.4]].map(([v, h]) => barrier.point(v.x, v.y + h, v.z, nx, 0, nz, 0, 0)), o = face > 0 ? [0, 1, 2, 0, 2, 3] : [0, 2, 1, 0, 3, 2]; barrier.ix.add(...o.map(m => k[m])); };
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n, p = P[i], q = P[j]; for (const s of [1, -1]) { const inner = (p2, k) => (p2.pit && Math.sign(p2.pit.off) === s && p2.pit.wall ? s * (k > 0 ? (p2.pit.island ? p2.pit.f : p2.pit.w) + .25 : p2.pit.w - .25) : null);
      fence(i, j, s * wallAt(p, s), s * wallAt(q, s), -s); const a = inner(p, -1), b = inner(q, -1); if (a !== null && b !== null) { fence(i, j, a, b, -s); fence(i, j, inner(p, 1), inner(q, 1), s); } else if (a !== null || b !== null) { const m = a !== null ? i : j, e = m === i ? p : q, r = [onRoad(e, inner(e, -1)), onRoad(e, inner(e, 1))], d = m === i ? 1 : -1, k = [[r[0], -.6], [r[1], -.6], [r[1], 1.4], [r[0], 1.4]].map(([v, h]) => barrier.point(v.x, v.y + h, v.z, Math.cos(e.h) * d, 0, -Math.sin(e.h) * d, 0, 0)); barrier.ix.add(k[0], k[1], k[2], k[0], k[2], k[3]); } }
    const at = p2 => [-wallAt(p2, -1), -Math.min(p2.e + 2, wallAt(p2, -1)), 0, Math.min(p2.e + 2, wallAt(p2, 1)), wallAt(p2, 1)].map(o => onRoad(p2, o, .02)), a = at(p), b = at(q); for (let k = 0; k < 4; k++) { const v = [a[k], b[k], b[k + 1], a[k + 1]].map(e => floor.point(e.x, e.y, e.z, 0, 1, 0, 0, 0)); floor.ix.add(v[0], v[1], v[2], v[0], v[2], v[3]); }
  }
  { const px = SLOTS * 4, rgba = new Uint8Array(px * px * 4).fill(255); hues.forEach((c, i) => { for (let y = 0; y < 4; y++) for (let x = 0; x < 4; x++) rgba.set(c, ((Math.floor(i / SLOTS) * 4 + y) * px + i % SLOTS * 4 + x) * 4); }); textures.set('colours', { name: 'colours', width: px, height: px, rgba }); }

  const meshes = [...batches.values()].filter(b => b.ix.n).map(b => ({ name: b.name, material: b.material, ...b.more, positions: b.pos.done(), normals: b.nor.done(), uvs: materials.get(b.material).texture ? b.uv.done() : null, indices: b.ix.done() })), used = new Set(meshes.map(m => m.material)), list = [...materials.values()].filter(m => used.has(m.name)), needed = new Set(list.map(m => m.texture));
  return { path, info, meshes, materials: list, textures: [...textures.values()].filter(t => needed.has(t.name)).map(({ name, width, height, rgba }) => ({ name, width, height, rgba })), images: {}, warnings };
}
