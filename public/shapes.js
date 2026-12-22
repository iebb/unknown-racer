// Building blocks for things that run along a line or hang between two points: rails, channels, kerbs and footpaths swept along a
// track, struts of a trestle, lettered boards, and the soft light round a lamp. Used by the theme park and the karting track.
import * as THREE from 'three';

const C = new THREE.Color(), UP = new THREE.Vector3(0, 1, 0), O = new THREE.Object3D(), D = new THREE.Vector3();
export const vec = q => (q.isVector3 ? q : new THREE.Vector3(...q));

/** Directions along a polyline that stays upright, for anything that does not bank. */
export function level(list, closed = false) {
  const pts = list.map(vec), n = pts.length, tan = pts.map((_, i) => { const a = pts[closed ? (i + n - 1) % n : Math.max(0, i - 1)], b = pts[closed ? (i + 1) % n : Math.min(n - 1, i + 1)], t = b.clone().sub(a); return t.lengthSq() > 1e-9 ? t.normalize() : t.set(1, 0, 0); });
  const out = tan.map(t => { const o = new THREE.Vector3(-t.z, 0, t.x); return o.lengthSq() > 1e-9 ? o.normalize() : o.set(0, 0, 1); }), up = tan.map((t, i) => out[i].clone().cross(t).normalize()); let len = 0; for (let i = 0; i < n - (closed ? 0 : 1); i++) len += pts[i].distanceTo(pts[(i + 1) % n]); return { pts, tan, out, up, N: n, len, ds: len / (closed ? n : n - 1), closed };
}
/** Points an even distance apart on a line. */
export function evenly(list, step, closed = false) { const src = closed ? [...list, list[0]] : list, pts = src.map(vec), cum = [0]; for (let i = 1; i < pts.length; i++) cum.push(cum[i - 1] + pts[i].distanceTo(pts[i - 1])); const L = cum.at(-1), m = Math.max(1, Math.round(L / step)), out = []; let j = 1; for (let k = 0; k <= m - (closed ? 1 : 0); k++) { const s = L * k / m; while (j < pts.length - 1 && cum[j] < s) j++; out.push(pts[j - 1].clone().lerp(pts[j], Math.max(0, Math.min(1, (s - cum[j - 1]) / (cum[j] - cum[j - 1] || 1))))); } return out; }

/** Surfaces swept along lines, collected into one mesh. A line has pts, out (to the right of the way it runs) and up. */
export class Sweep {
  constructor() { this.p = []; this.n = []; this.c = []; this.i = []; }
  vert(q, S, U, x, y, nx, ny) { this.p.push(q.x + S.x * x + U.x * y, q.y + S.y * x + U.y * y, q.z + S.z * x + U.z * y); this.n.push(S.x * nx + U.x * ny, S.y * nx + U.y * ny, S.z * nx + U.z * ny); this.c.push(C.r, C.g, C.b); }
  /** `prof` is a row of [right, up] corners, clockwise seen along the line; each pair of neighbours makes a face. `on(i)` can leave gaps. */
  along(T, prof, color, { closed = T.closed ?? true, on = () => true } = {}) {
    C.setHex(color); const n = T.pts.length; for (let k = 1; k < prof.length; k++) { const val = (q, i) => (typeof q === 'function' ? q(i) : q); let prev = -1, first = -1; for (let i = 0; i < n + (closed ? 1 : 0); i++) { const j = i % n; if (!on(j)) { prev = -1; continue; }
      const [ax, ay] = val(prof[k - 1], j), [bx, by] = val(prof[k], j), l = Math.hypot(bx - ax, by - ay) || 1, nx = -(by - ay) / l, ny = (bx - ax) / l, m = this.p.length / 3; this.vert(T.pts[j], T.out[j], T.up[j], ax, ay, nx, ny); this.vert(T.pts[j], T.out[j], T.up[j], bx, by, nx, ny); if (prev >= 0) this.i.push(prev, prev + 1, m + 1, prev, m + 1, m); prev = m; } }
    return this;
  }
  /** A round pipe whose middle runs beside the line. */
  pipe(T, x, y, r, color, sides = 6, { closed = T.closed ?? true, on = () => true } = {}) {
    C.setHex(color); const n = T.pts.length; let prev = -1; for (let i = 0; i < n + (closed ? 1 : 0); i++) { const j = i % n; if (!on(j)) { prev = -1; continue; } const m = this.p.length / 3; for (let k = 0; k < sides; k++) { const a = -k / sides * Math.PI * 2, co = Math.cos(a), si = Math.sin(a); this.vert(T.pts[j], T.out[j], T.up[j], x + co * r, y + si * r, co, si); } if (prev >= 0) for (let k = 0; k < sides; k++) { const q = (k + 1) % sides; this.i.push(prev + k, prev + q, m + q, prev + k, m + q, m + k); } prev = m; }
    return this;
  }
  /** A path or road laid over the land. `line` is on the map, [x, y]; `onLand` gives the drawn height there. It has an edging on both sides and
   *  a skirt that runs into the ground. Returns its points with the slope at each, so that steps can be cut where it is steep. */
  over(line, onLand, { half = 2.1, rim = .3, color = 0xd9caa6, edge = 0xb7a684, lift = .1, step = 1.5 } = {}) {
    const q = evenly(line.map(([x, y]) => [x, y, 0]), step), n = q.length, offs = [-half, -half, -half + rim, -half + rim, -half * .33, half * .33, half - rim, half - rim, half, half], ink = [edge, edge, edge, color, color, color, color, edge, edge, edge].map(c => new THREE.Color(c)), out = []; let was = -1;
    for (let i = 0; i < n; i++) { const a = q[Math.max(0, i - 1)], b = q[Math.min(n - 1, i + 1)], l = Math.hypot(b.x - a.x, b.y - a.y) || 1, tx = (b.x - a.x) / l, ty = (b.y - a.y) / l, m = this.p.length / 3, z = offs.map((o, k) => onLand(q[i].x - ty * o, q[i].y + tx * o) + (k === 0 || k === 9 ? -.35 : k < 3 || k > 6 ? lift - .03 : lift)), rise = (onLand(b.x, b.y) - onLand(a.x, a.y)) / l, tilt = (z[8] - z[1]) / (2 * half), N = D.set(-rise * tx + tilt * ty, 1, rise * ty + tilt * tx).normalize();
      offs.forEach((o, k) => { this.p.push(q[i].x - ty * o, z[k], -(q[i].y + tx * o)); this.n.push(N.x, N.y, N.z); this.c.push(ink[k].r, ink[k].g, ink[k].b); }); if (was >= 0) for (let k = 0; k < 9; k++) if (k !== 2 && k !== 6) this.i.push(was + k + 1, was + k, m + k, was + k + 1, m + k, m + k + 1); was = m; out.push({ x: q[i].x, y: q[i].y, rise }); }
    return out;
  }
  /** A round place where paths meet, laid over the land as they are. Its middle lies a little higher than a path and its rim a little lower. */
  spread(x, y, onLand, { r = 3.1, rim = .3, color = 0xd9caa6, edge = 0xb7a684, lift = .13, sides = 24 } = {}) {
    const m = this.p.length / 3, N = D.set(onLand(x - r, y) - onLand(x + r, y), 2 * r, onLand(x, y + r) - onLand(x, y - r)).normalize(), rings = [[r * .4, lift, color], [r * .75, lift, color], [r - rim, lift, color], [r - rim, lift - .05, edge], [r, lift - .05, edge], [r, -.35, edge]], dot = (u, v, h, ink) => { C.setHex(ink); this.p.push(u, onLand(u, v) + h, -v); this.n.push(N.x, N.y, N.z); this.c.push(C.r, C.g, C.b); }; dot(x, y, lift, color);
    for (const [q, h, ink] of rings) for (let k = 0; k < sides; k++) { const a = k / sides * Math.PI * 2; dot(x + Math.cos(a) * q, y + Math.sin(a) * q, h, ink); } for (let k = 0; k < sides; k++) { const e = (k + 1) % sides; this.i.push(m, m + 1 + k, m + 1 + e); for (let j = 1; j < rings.length; j++) { const a = m + 1 + (j - 1) * sides, b = a + sides; this.i.push(a + k, b + k, b + e, a + k, b + e, a + e); } }
  }
  mesh(mat, cast = true) { if (!this.i.length) return null; const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(this.n, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(this.c, 3)); g.setIndex(this.i); const m = new THREE.Mesh(g, mat); m.castShadow = cast; m.receiveShadow = true; return m; }
}

/** Struts between two points: posts, ledgers, braces and columns, all copies of one box or one pipe. */
export class Beams {
  constructor(round = false) { this.l = []; this.round = round; }
  add(a, b, t, color, u = t) { this.l.push([vec(a), vec(b), t, color, u]); return this; }
  mesh(mat, cast = true) {
    if (!this.l.length) return null; const g = this.round ? new THREE.CylinderGeometry(.5, .5, 1, 10, 1, true) : new THREE.BoxGeometry(1, 1, 1); g.setAttribute('color', new THREE.Float32BufferAttribute(new Float32Array(g.attributes.position.count * 3).fill(1), 3)); const m = new THREE.InstancedMesh(g, mat, this.l.length);
    this.l.forEach(([a, b, t, color, u], i) => { D.copy(b).sub(a); const d = D.length() || 1e-3; O.position.copy(a).add(b).multiplyScalar(.5); O.quaternion.setFromUnitVectors(UP, D.divideScalar(d)); O.scale.set(t, d, u); O.updateMatrix(); m.setMatrixAt(i, O.matrix); m.setColorAt(i, C.setHex(color)); }); m.castShadow = cast; m.receiveShadow = true; return m;
  }
}

/** Lettered boards that share one texture. `m` puts the middle of the board into the scene; it faces +z there, and -z as well when `both`. */
export class Boards {
  constructor() { this.l = []; }
  add(text, w, h, m, bg = '#14305c', fg = '#fff', both = true) { this.l.push({ text, w, h, m: m.clone(), bg, fg, both }); return this; }
  mesh() {
    if (!this.l.length) return null; const R = 72, W = 1024, cv = document.createElement('canvas'), n = this.l.length, cols = Math.ceil(n / 28), rows = Math.ceil(n / cols), cw = Math.min(W, 2048 / cols); cv.width = Math.ceil(cols * cw); cv.height = rows * R; const g = cv.getContext('2d'), p = [], uv = [], nor = [], q = new THREE.Vector3(), N = new THREE.Vector3(); g.textAlign = 'center'; g.textBaseline = 'middle';
    this.l.forEach((b, i) => { const x = Math.floor(i / rows) * cw, y = i % rows * R, wide = Math.min(cw, (R - 4) * b.w / b.h); g.fillStyle = b.bg; g.fillRect(x, y, wide, R); g.strokeStyle = g.fillStyle = b.fg; g.lineWidth = 3; g.strokeRect(x + 5, y + 5, wide - 10, R - 10); let f = 50; do g.font = `900 ${f}px "Big Shoulders", Overpass, sans-serif`; while (g.measureText(b.text).width > wide - 30 && (f -= 2) > 10); g.fillText(b.text, x + wide / 2, y + R / 2 + 3);
      const u0 = (x + 1) / cv.width, u1 = (x + wide - 1) / cv.width, v0 = 1 - (y + R - 1) / cv.height, v1 = 1 - (y + 1) / cv.height; for (const s of b.both ? [1, -1] : [1]) { N.set(0, 0, s).transformDirection(b.m); for (const [a, c] of [[0, 0], [1, 0], [1, 1], [0, 0], [1, 1], [0, 1]]) { q.set((a - .5) * b.w * s, (c - .5) * b.h, s * .06).applyMatrix4(b.m); p.push(q.x, q.y, q.z); nor.push(N.x, N.y, N.z); uv.push(u0 + (u1 - u0) * a, v0 + (v1 - v0) * c); } } });
    const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); geo.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; const mat = new THREE.MeshStandardMaterial({ map: t, roughness: .7 }); mat.userData = { neon: .55 }; return new THREE.Mesh(geo, mat);
  }
}

/** Halos round lamps and bulbs, for after dark only. `list` holds [x, y, z, colour]. */
export function halos(list, size) {
  if (!list.length) return null; const el = document.createElement('canvas'); el.width = el.height = 64; const g = el.getContext('2d'), f = g.createRadialGradient(32, 32, 0, 32, 32, 32); f.addColorStop(0, 'rgba(255,255,255,1)'); f.addColorStop(.2, 'rgba(255,255,255,.6)'); f.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = f; g.fillRect(0, 0, 64, 64); const map = new THREE.CanvasTexture(el); map.colorSpace = THREE.SRGBColorSpace;
  const geo = new THREE.BufferGeometry(), col = []; for (const q of list) { C.setHex(q[3] ?? 0xffe2b0); col.push(C.r, C.g, C.b); } geo.setAttribute('position', new THREE.Float32BufferAttribute(list.flatMap(q => [q[0], q[1], q[2]]), 3)); geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); return new THREE.Points(geo, new THREE.PointsMaterial({ map, size, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, vertexColors: true }));
}
