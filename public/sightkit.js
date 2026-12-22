// Building blocks for the big sights in monuments.js and countrysights.js: arched walls, columns, domes, hipped and swept roofs, lattice
// work, railings, trees and lamps. Local axes as in landmarks.js: x along the front, y up, +z the front. Parts are [geometry, colour, x, y, z, rx, ry, rz].
import * as THREE from 'three';
import { merge, clump } from './props.js';

export const TAU = Math.PI * 2, B = (x, y, z) => new THREE.BoxGeometry(x, y, z), cyl = (a, b, h, n = 12) => new THREE.CylinderGeometry(a, b, h, n), tube = (a, b, h, n = 12) => new THREE.CylinderGeometry(a, b, h, n, 1, true), cone = (r, h, n = 12) => new THREE.ConeGeometry(r, h, n), ball = (r, a = 12, b = 8) => new THREE.SphereGeometry(r, a, b);
export const dome = (r, a = 20, b = 8) => new THREE.SphereGeometry(r, a, b, 0, TAU, 0, Math.PI / 2), ring = (r, t, n = 32, m = 5, arc = TAU) => new THREE.TorusGeometry(r, t, m, n, arc), disc = (r, n = 24) => new THREE.CircleGeometry(r, n).rotateX(-Math.PI / 2), pane = (w, h) => new THREE.PlaneGeometry(w, h);
export const WHITE = 0xf4f3ec, PALE = 0xe4ddca, STONE = 0xcfc3a6, DARK = 0x3a4543, STEEL = 0xc3cac9, LEAD = 0x5d6b74, COPPER = 0x6fa391, TILE = 0xb0583a, BRICK = 0xa85a40, GOLD = 0xd9b53a, WATER = 0x58b4c6, LAWN = 0x8fae68, HEDGE = 0x4f7a45, PATH = 0xddd0ae, WOOD = 0x7a5a3c;
// Colours that mean something after dark: panes that light up, panes that stay dark, lamps and beacons that shine by themselves.
export const LIT = 0x3e5a63, HALL = 0x9fc0c0, PANE = 0x35505a, LAMP = 0xfff1cc, BEACON = 0xff3b24, DIAL = 0xfbf6e2, TINTS = [0xa9c8c4, 0xbdd6d2, 0x93b9ae, 0xb3cfd0, 0x9cc0b2];
const SHINE = new Map([[LIT, 3], [HALL, 2.62], [LAMP, 1.5], [BEACON, 1.4], [DIAL, 1], [PANE, -1], [LAWN, -1], [HEDGE, -1], [WATER, -.6], [PATH, -.6], [0x6f9a55, -1], [0x7fa355, -1], [0x3f6a40, -1], [WOOD, -1], ...[0x91b260, 0x86a35f, 0x9cb45c, 0xaabd66, 0x8a9a62].map(c => [c, -1]), ...[0x97948a, 0xefeadb, 0x9a978c, 0x86877e, 0x8a8b82, 0xa5a498].map(c => [c, -.6]), ...TINTS.map((c, i) => [c, 2.4 + i * .05])]);

/** A profile of [radius, height] spun round the y axis. Sharp corners of the profile stay sharp. */
export const spin = (pts, n = 24, from = 0, arc = TAU) => { const q = []; pts.forEach((p, i) => { q.push(new THREE.Vector2(...p)); const a = pts[i - 1], b = pts[i + 1]; if (a && b) { const t = Math.atan2(b[1] - p[1], b[0] - p[0]) - Math.atan2(p[1] - a[1], p[0] - a[0]); if (Math.cos(t) < .82) q.push(new THREE.Vector2(...p)); } }); return new THREE.LatheGeometry(q, n, from, arc); };
const outline = pts => { const s = new THREE.Shape(); pts.forEach(([x, y], i) => (i ? s.lineTo(x, y) : s.moveTo(x, y))); s.closePath(); return s; };
/** An upright outline in x and y, `depth` thick, centred on z = 0. */
export const prism = (pts, depth) => { const g = new THREE.ExtrudeGeometry(outline(pts), { depth, bevelEnabled: false }); g.translate(0, 0, -depth / 2); return g; };
/** A flat outline in x and z, `h` thick, standing on y = 0. */
export const plate = (pts, h) => { const g = new THREE.ExtrudeGeometry(outline(pts.map(([x, z]) => [x, -z])), { depth: h, bevelEnabled: false }); g.rotateX(-Math.PI / 2); return g; };
export const gable = (w, h, d) => prism([[-w / 2, 0], [w / 2, 0], [0, h]], d);
/** A wall with openings: { x, y, w, h, top } with top 'round', 'point' or flat. y is the sill. The wall's own outline can be given instead of w and h. */
export function wall(w, h, t, holes = [], edge = null, fine = 7) {
  const s = outline(edge || [[-w / 2, 0], [w / 2, 0], [w / 2, h], [-w / 2, h]]); for (const o of holes) { const q = new THREE.Path(), r = o.w / 2, y = Math.max(o.y || 0, .02), top = y + o.h; q.moveTo(o.x - r, y); q.lineTo(o.x + r, y); if (o.top === 'round') { q.lineTo(o.x + r, top - r); q.absarc(o.x, top - r, r, 0, Math.PI, false); } else if (o.top === 'point') { const s0 = top - r * 1.732; q.lineTo(o.x + r, s0); q.absarc(o.x - r, s0, o.w, 0, Math.PI / 3, false); q.absarc(o.x + r, s0, o.w, Math.PI * 2 / 3, Math.PI, false); } else { q.lineTo(o.x + r, top); q.lineTo(o.x - r, top); } q.closePath(); s.holes.push(q); }
  const g = new THREE.ExtrudeGeometry(s, { depth: t, bevelEnabled: false, curveSegments: fine }); g.translate(0, 0, -t / 2); return g;
}
/** The shape of one such opening, as a flat pane. */
export const light = (w, h, top = 'round', fine = 6) => { const s = new THREE.Shape(), r = w / 2; s.moveTo(-r, 0); s.lineTo(r, 0); if (top === 'round') { s.lineTo(r, h - r); s.absarc(0, h - r, r, 0, Math.PI, false); } else if (top === 'point') { const y = h - r * 1.732; s.lineTo(r, y); s.absarc(-r, y, w, 0, Math.PI / 3, false); s.absarc(r, y, w, Math.PI * 2 / 3, Math.PI, false); } else { s.lineTo(r, h); s.lineTo(-r, h); } s.closePath(); return new THREE.ShapeGeometry(s, fine); };
/** A raised frame round such an opening, `t` wide and `d` deep, open at the bottom. */
export function frame(w, h, top, t, d, fine = 6) { const pts = r => { const q = [], k = top === 'point' ? r * 1.732 : top === 'round' ? r : 0, y = h + (r - w / 2) - k; q.push([r, 0], [r, y]); if (k) for (let i = 1; i < fine * 2; i++) { const a = Math.PI * i / fine / 2; if (top === 'round') q.push([Math.cos(a) * r, y + Math.sin(a) * r]); else { const b = i <= fine ? Math.PI / 3 * i / fine : Math.PI / 3 * (2 - i / fine), s = i <= fine ? 1 : -1; q.push([s * (Math.cos(b) * 2 * r - r), y + Math.sin(b) * 2 * r]); } } q.push([-r, y], [-r, 0]); return q; }; return prism([...pts(w / 2 + t), ...pts(w / 2).reverse()], d); }
const solid = v => { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(v.flat(2), 3)); g.computeVertexNormals(); return g; };
/** Hipped roof over w by d; `over` is how much ridge is left, by default what an even pitch gives. */
export function hip(w, d, h, over = Math.abs(w - d) / 2) { const a = w / 2, b = d / 2, [u, v] = w >= d ? [over, 0] : [0, over], c = [[-a, 0, b], [a, 0, b], [a, 0, -b], [-a, 0, -b]], p = [-u, h, v], q = [u, h, v], s = [u, h, -v], t = [-u, h, -v]; return solid([c[0], c[1], q, c[0], q, p, c[1], c[2], s, c[1], s, q, c[2], c[3], t, c[2], t, s, c[3], c[0], p, c[3], p, t, p, q, s, p, s, t, c[0], c[3], c[2], c[0], c[2], c[1]]); }
/** Swept roof of the Far East: hollow slopes and corners that turn up. */
export function sweep(w, d, h, topW, topD, lift = .9, bow = 1.7, nu = 8, nv = 4) {
  const v = [], at = (side, u, t) => { const k = (1 - t), y = h * t ** bow + lift * Math.abs(u) ** 3 * k * k, a = (topW + (w - topW) * k) / 2, b = (topD + (d - topD) * k) / 2; return side === 0 ? [u * a, y, b] : side === 1 ? [a, y, -u * b] : side === 2 ? [-u * a, y, -b] : [-a, y, u * b]; };
  for (let s = 0; s < 4; s++) for (let i = 0; i < nu; i++) { const u0 = i / nu * 2 - 1, u1 = (i + 1) / nu * 2 - 1; for (let j = 0; j < nv; j++) { const a = at(s, u0, j / nv), b = at(s, u1, j / nv), c = at(s, u1, (j + 1) / nv), e = at(s, u0, (j + 1) / nv); v.push(a, b, c, a, c, e); } const a = at(s, u0, 0), b = at(s, u1, 0), f = q => [q[0] * .72, -.25, q[2] * .72]; v.push(b, a, f(a), b, f(a), f(b)); }
  return solid(v);
}
/** A surface y = f(x, z) over a grid; `clip` leaves cells out. */
export function sheet(x0, x1, z0, z1, nx, nz, f) { const p = [], ix = []; for (let j = 0; j <= nz; j++) for (let i = 0; i <= nx; i++) { const x = x0 + (x1 - x0) * i / nx, z = z0 + (z1 - z0) * j / nz; p.push(x, f(x, z), z); } for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) { const a = j * (nx + 1) + i, b = a + 1, c = a + nx + 1; ix.push(a, c, b, b, c, c + 1); } const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setIndex(ix); g.computeVertexNormals(); return g; }
/** A band `w` wide along points [x, y, z], lying flat: paths, chalk lines, rails of a ski jump. */
export function band(pts, w) { const p = [], ix = []; pts.forEach(([x, y, z, k = 1], i) => { const a = pts[Math.max(0, i - 1)], b = pts[Math.min(pts.length - 1, i + 1)], l = Math.hypot(b[0] - a[0], b[2] - a[2]) || 1, u = -(b[2] - a[2]) / l * w * k / 2, v = (b[0] - a[0]) / l * w * k / 2; p.push(x + u, y, z + v, x - u, y, z - v); if (i) { const m = i * 2; ix.push(m - 2, m - 1, m, m, m - 1, m + 1); } }); const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setIndex(ix); g.computeVertexNormals(); return g; }

const UP = new THREE.Vector3(0, 1, 0), M4 = new THREE.Matrix4(), QQ = new THREE.Quaternion(), EE = new THREE.Euler(), ONE = new THREE.Vector3(1, 1, 1);
/** A bar between two points: four-sided and open-ended, because lattice work needs hundreds. */
export const bar = (p, a, b, t, color, n = 4) => { const v = new THREE.Vector3(b[0] - a[0], b[1] - a[1], b[2] - a[2]), d = v.length(), g = tube(t, t, d, n); if (n === 4) g.rotateY(Math.PI / 4); g.applyQuaternion(QQ.setFromUnitVectors(UP, v.divideScalar(d))); p.push([g, color, (a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2]); };
/** Parts moved, turned and scaled as one. */
export const moved = (parts, x, y, z, ry = 0, s = 1, rx = 0, rz = 0) => { const out = new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)), new THREE.Vector3(s, s, s)); return parts.map(([g, c, a = 0, b = 0, d = 0, e = 0, f = 0, h = 0]) => { const q = g.clone(); q.applyMatrix4(M4.compose(new THREE.Vector3(a, b, d), QQ.setFromEuler(EE.set(e, f, h)), ONE)); q.applyMatrix4(out); return [q, c]; }); };
/** The same parts on n sides of a centre. */
export const around = (n, parts, from = 0) => Array.from({ length: n }, (_, i) => moved(parts, 0, 0, 0, from + i * TAU / n)).flat();

/** A window: pane, glazing bars, sill and lintel. ry turns it, d is how far the wall face stands from (x, z). */
export function win(p, x, y, z, w, h, { ry = 0, top = '', color = LIT, trim = WHITE, bars = 1, sill = true } = {}) {
  const q = [[top ? light(w, h, top, 5) : pane(w, h).translate(0, h / 2, 0), color, 0, 0, .06]]; for (let i = 1; i <= bars; i++) q.push([pane(.12, h * (top ? .97 : 1)).translate(0, h / 2, 0), trim, -w / 2 + w * i / (bars + 1), 0, .1]); if (bars) q.push([pane(w, .12), trim, 0, h * (top ? .55 : .5), .1]); if (sill) q.push([B(w + .5, .2, .3), trim, 0, -.1, .12]); if (sill && !top) q.push([B(w + .5, .28, .22), trim, 0, h + .14, .1]); p.push(...moved(q, x, y, z, ry));
}
/** Columns from a to b, each with base and capital. */
export function columns(p, a, b, n, y, h, r, color, m = 8) { for (let i = 0; i < n; i++) { const k = n > 1 ? i / (n - 1) : 0, x = a[0] + (b[0] - a[0]) * k, z = a[1] + (b[1] - a[1]) * k; p.push([tube(r * .84, r, h - r * 1.3, m), color, x, y + h / 2, z], [B(r * 2.5, r * .65, r * 2.5), color, x, y + r * .33, z], [B(r * 2.5, r * .65, r * 2.5), color, x, y + h - r * .33, z]); } }
/** Steps climbing toward -z: the lowest front edge at z, `n` of them. */
export function steps(p, x, y, z, w, n, rise, run, color, ry = 0) { const q = []; for (let i = 0; i < n; i++) q.push([B(w, rise, run * (n - i)), color, 0, rise * (i + .5), -run * (n + i) / 2]); p.push(...moved(q, x, y, z, ry)); }
/** Railing along points [x, y, z]. */
export function railing(p, pts, h, color, gap = 2, bars = 2) { for (let i = 1; i < pts.length; i++) { const a = pts[i - 1], b = pts[i], d = Math.hypot(b[0] - a[0], b[2] - a[2]), m = Math.max(1, Math.round(d / gap)); for (let k = 0; k < bars; k++) { const y = h * (k + 1) / bars; bar(p, [a[0], a[1] + y, a[2]], [b[0], b[1] + y, b[2]], .05, color); } for (let k = i > 1 ? 1 : 0; k <= m; k++) { const t = k / m, x = a[0] + (b[0] - a[0]) * t, y = a[1] + (b[1] - a[1]) * t, z = a[2] + (b[2] - a[2]) * t; p.push([tube(.05, .05, h, 4), color, x, y + h / 2, z]); } } }
export const tree = (p, x, z, s = 1, y = 0, c = 0x7fa355) => { const k = Math.round(x * 7 + z * 3); p.push([tube(.14 * s, .3 * s, 2.8 * s, 6), 0x7a6046, x, y + 1.4 * s, z], [clump(1.9 * s, 1, k, .92), c, x, y + 4 * s, z], [clump(1.25 * s, s > 1.05 ? 1 : 0, k + 5, .9), c === 0x7fa355 ? 0x91b260 : c, x + .9 * s, y + 5 * s, z + .4 * s]); };
export const cypress = (p, x, z, h = 8, y = 0) => p.push([spin([[0, 0], [.35, .2], [h * .115, h * .28], [h * .09, h * .62], [0, h]], 6), 0x3f6a40, x, y, z]);
export const lamp = (p, x, z, h = 4.4, y = 0) => p.push([tube(.06, .12, h, 5), DARK, x, y + h / 2, z], [ball(.3, 6, 4), LAMP, x, y + h + .2, z]);
/** A round floor seen from above only. */
export const floor = (r, h, n = 32) => spin([[r, 0], [r, h], [0, h]], n);
/** A lamp on something, small enough to be cheap. */
export const bulb = (r = .22) => ball(r, 5, 3);
export const flag = (p, x, z, h, color, y = 0) => { const g = new THREE.PlaneGeometry(h * .27, h * .16, 5, 1), v = g.attributes.position; for (let i = 0; i < v.count; i++) { const u = v.getX(i) / (h * .27) + .5; v.setZ(i, Math.sin(u * 6) * u * h * .022); } g.computeVertexNormals(); p.push([tube(.05, .1, h, 5), STEEL, x, y + h / 2, z], [g, color, x + h * .135, y + h * .91, z]); };
/** The same odd number between 0 and 1 for the same k, for rocks, ragged walls and dark windows. */
export const rough = k => { const v = Math.sin(k * 12.9898) * 43758.5453; return v - Math.floor(v); };

/** One geometry out of the parts, each corner knowing how it behaves after dark, with the places of the lamps noted. `flood` is 0 for a
 *  floodlit building and -1 for things nobody lights up. Slivers without area and faces buried inside a solid block (backs of sills,
 *  undersides of storeys) are left out: nobody sees them. */
export function finish(parts, flood = 0) {
  const raw = merge(parts), pos = raw.attributes.position.array, nor = raw.attributes.normal.array, col = raw.attributes.color.array, runs = [], blocks = [], halo = [], P = [], N = [], C = [], G = []; let i = 0, k = 0;
  for (const [geo, color] of parts) {
    const m = geo.index ? geo.index.count : geo.attributes.position.count; let v = SHINE.has(color) ? SHINE.get(color) : flood; if (color === LIT) v = rough(++k) < .2 ? -1 : 2.55 + .45 * rough(k * 1.7); runs.push([i, m, v]);
    const lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9]; for (let j = i * 3; j < (i + m) * 3; j++) { const a = j % 3; if (pos[j] < lo[a]) lo[a] = pos[j]; if (pos[j] > hi[a]) hi[a] = pos[j]; }
    if (color === LAMP || color === BEACON) halo.push([(lo[0] + hi[0]) / 2, (lo[1] + hi[1]) / 2, (lo[2] + hi[2]) / 2, color === LAMP]);
    if (m === 36 && Math.min(hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]) > .35 && (hi[0] - lo[0]) * (hi[1] - lo[1]) * (hi[2] - lo[2]) > 12) { let square = true; for (let j = i * 3; square && j < (i + m) * 3; j++) { const a = j % 3; square = Math.min(pos[j] - lo[a], hi[a] - pos[j]) < .002; } if (square) blocks.push([lo, hi, i]); } i += m; }
  const inside = (j, [lo, hi]) => { for (let a = 0; a < 9; a++) { const v = pos[j + a], q = a % 3; if (v < lo[q] - .003 || v > hi[q] + .003) return false; } return true; };
  for (const [from, m, v] of runs) for (let t = from; t < from + m; t += 3) {
    const j = t * 3, ax = pos[j + 3] - pos[j], ay = pos[j + 4] - pos[j + 1], az = pos[j + 5] - pos[j + 2], bx = pos[j + 6] - pos[j], by = pos[j + 7] - pos[j + 1], bz = pos[j + 8] - pos[j + 2]; if (Math.hypot(ay * bz - az * by, az * bx - ax * bz, ax * by - ay * bx) < 1e-5) continue;
    if (blocks.some(b => b[2] !== from && inside(j, b))) continue; for (let a = 0; a < 9; a++) { P.push(pos[j + a]); N.push(nor[j + a]); C.push(col[j + a]); } G.push(v, v, v); }
  const g = new THREE.BufferGeometry(); for (const [name, a, n] of [['position', P, 3], ['normal', N, 3], ['color', C, 3], ['glow', G, 1]]) g.setAttribute(name, new THREE.Float32BufferAttribute(a, n)); raw.dispose(); g.userData.halo = halo; return g;
}
