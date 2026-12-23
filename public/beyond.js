// Shows the country beyond the edge of the map (outland.js) wherever the camera looks. Blocks are built in square tiles in the few
// milliseconds a frame has left: single houses near by, whole rows further off, nothing but roofs in the distance. Tiles nobody looks at any
// more are thrown away. Further out everything fades into the haze, so the land never ends in an edge. Only a picture: switch it off and
// nothing else changes.
import * as THREE from 'three';
import { planOutland, D } from './outland.js';
import { FLORA } from './flora.js';
import { nightify, NIGHT } from './night.js';
import { smooth } from './pits.js';

const SPLIT = [0, 340, 980, 2800], SIDE = [4, 8, 16, 32], TOP = 3, { max, min, hypot, floor, ceil } = Math;      // how near a tile may be before it is cut in four; blocks along its side
/** What every material out here knows: the edge of the map, the place looked at with the distance at which the land is gone, and the fog. */
const HAZE = { uMap: { value: new THREE.Vector4() }, uFocus: { value: new THREE.Vector3(0, 0, 1) }, uVeil: { value: new THREE.Vector2(1e5, 2e5) } };
const GONE = 'float gone(vec2 p) { return smoothstep(uFocus.z * .42, uFocus.z, min(length(max(max(uMap.xy - p, p - uMap.zw), 0.)), length(p - uFocus.xy))); }', VARS = 'uniform vec4 uMap; uniform vec3 uFocus; uniform vec2 uVeil; ';
/** cut: leave out what lies under the map itself; glow: how much of the street lighting falls on it at night. */
function hazy(m, cut = false, glow = '') {
  const first = m.onBeforeCompile, key = m.customProgramCacheKey.bind(m), own = key(); m.customProgramCacheKey = () => own + '|haze' + cut + glow;
  m.onBeforeCompile = function (s, r) { first?.call(m, s, r); Object.assign(s.uniforms, HAZE); s.fragmentShader = s.fragmentShader.replace('void main() {', `${VARS}${GONE}\nvoid main() {${cut ? '\nif (vNW.x > uMap.x - 5. && vNW.x < uMap.z + 5. && -vNW.z > uMap.y - 5. && -vNW.z < uMap.w + 5. && vSeam < .5) discard;' : ''}${glow && `\noutGlow = ${glow};`}`).replace('#include <fog_fragment>', '#include <fog_fragment>\n{ float g = gone(vec2(vNW.x, -vNW.z)); gl_FragColor.rgb = g > .995 ? fogColor : mix(gl_FragColor.rgb, fogColor, g); }'); }; return m;
}

/** mats: { soil, facade, plain, water }, made for this place only; halo: picture of a lamp at night; rim, tint, cells: see planOutland. */
export function createBeyond({ c, w, nature, style, rim, tint, cells, mats, halo }) {
  const group = new THREE.Group(), land = planOutland({ c, w, nature, style, rim, tint, cells }), { x0, x1, y0, y1 } = w.box, size = max(x1 - x0, y1 - y0), kits = new Map(), tiles = new Map(), O = new THREE.Object3D(), tint3 = new THREE.Color(), view = new THREE.Frustum(), pv = new THREE.Matrix4(), ball = new THREE.Sphere();
  const lit = '.14 * (1. - smoothstep(700., 1700., length(max(max(uMap.xy - vec2(vNW.x, -vNW.z), vec2(vNW.x, -vNW.z) - uMap.zw), 0.))))'; hazy(mats.soil, true); hazy(mats.facade, false, '.14'); hazy(mats.plain, false, w.city ? lit : ''); hazy(mats.water); const holder = new THREE.Group(); for (const k in mats) holder.add(new THREE.Mesh(new THREE.BufferGeometry(), mats[k])); nightify(holder);
  const glow = new THREE.PointsMaterial({ map: halo, size: 7, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, color: 0xffe9c4, fog: false }); glow.onBeforeCompile = s => { Object.assign(s.uniforms, HAZE); s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vAt;').replace('#include <project_vertex>', '#include <project_vertex>\nvAt = vec3(position.x, -position.z, -mvPosition.z);'); s.fragmentShader = s.fragmentShader.replace('void main() {', `varying vec3 vAt; ${VARS}${GONE}\nvoid main() {`).replace('#include <fog_fragment>', 'gl_FragColor.rgb *= (1. - gone(vAt.xy)) * (1. - smoothstep(uVeil.x, uVeil.y, vAt.z));'); };
  const slim = min(innerWidth, innerHeight) < 600 || (navigator.hardwareConcurrency || 8) < 5, Q = slim ? .62 : 1, far = Math.min(slim ? 1700 : 2700, max(1300, size * .95));       // small screens get less of it

  const geometry = (q, extra) => { const g = new THREE.BufferGeometry(); for (const k of ['position', 'normal', 'color']) if (q[k]) g.setAttribute(k, new THREE.BufferAttribute(q[k], 3)); if (extra) extra(g, q.more); g.setIndex(new THREE.BufferAttribute(q.index, 1)); return g; };
  const mesh = (into, g, m, near) => { const o = new THREE.Mesh(g, m); o.castShadow = o.receiveShadow = near; o.matrixAutoUpdate = false; into.add(o); return o; };
  /** Turns the arrays of a tile into things the screen can show. */
  function unpack(q, near) {
    const t = new THREE.Group(); t.matrixAutoUpdate = false; if (q.ground) { const o = mesh(t, geometry(q.ground, (g, e) => g.setAttribute('urban', new THREE.BufferAttribute(e, 1))), mats.soil, near); o.castShadow = false; }
    if (q.walls) mesh(t, geometry(q.walls, (g, e) => { const b = new THREE.InterleavedBuffer(e, 4); g.setAttribute('spot', new THREE.InterleavedBufferAttribute(b, 2, 0)); g.setAttribute('info', new THREE.InterleavedBufferAttribute(b, 2, 2)); }), mats.facade, near); if (q.solids) mesh(t, geometry(q.solids), mats.plain, near);
    for (const [kind, l] of Object.entries(q.trees || {})) { if (!kits.has(kind)) kits.set(kind, FLORA[kind]()); const n = l.length / 8, m = new THREE.InstancedMesh(kits.get(kind), mats.plain, n); for (let i = 0; i < n; i++) { const o = i * 8, s = l[o + 3], v = l[o + 4]; O.position.set(l[o], l[o + 2], -l[o + 1]); O.rotation.set(0, v * 40, 0); O.scale.set(s * .95, s * (.8 + v * .36), s * .95); O.updateMatrix(); m.setMatrixAt(i, O.matrix); m.setColorAt(i, tint3.setRGB(l[o + 5], l[o + 6], l[o + 7])); } m.castShadow = m.receiveShadow = near; m.matrixAutoUpdate = false; t.add(m); }
    if (q.lamps) { const g = new THREE.BufferGeometry(), p = new Float32Array(q.lamps.length); for (let i = 0; i < p.length; i += 3) { p[i] = q.lamps[i]; p[i + 1] = q.lamps[i + 2]; p[i + 2] = -q.lamps[i + 1]; } g.setAttribute('position', new THREE.BufferAttribute(p, 3)); const m = new THREE.Points(g, glow); m.name = 'glow'; m.matrixAutoUpdate = false; t.add(m); }
    for (const e of q.water || []) { const g = geometry({ position: e.position, index: e.index }); g.computeVertexNormals(); mesh(t, g, mats.water, false).receiveShadow = true; } return t;
  }
  const drop = t => { t.traverse(o => { if (o.isInstancedMesh) o.dispose(); else o.geometry?.dispose(); }); group.remove(t); };

  // ---- which tiles are wanted from here, and in what order
  let queue = [], job = null, stamp = 0, laid = 0, seen = 0, shown = [], first = [['seam', () => land.seam()], ['frame', () => land.frame()]], open = 0, was = null, close = ''; const eye = new THREE.Vector3(), spot = { x: 0, y: 0, reach: far, sight: 1e9 };
  const away = (x, y) => hypot(max(x0 - x, 0, x - x1), max(y0 - y, 0, y - y1)), get = (lv, i, j) => { const k = `${lv}/${i}/${j}`; let t = tiles.get(k); if (!t) { const n = SIDE[lv], [x, y] = land.place(i + n / 2, j + n / 2); tiles.set(k, t = { k, lv, i, j, x, y, r: n * D * .74 + 30, ready: false, group: null, used: 0 }); } t.used = stamp; return t; };
  const gapTo = t => max(0, hypot(t.x - eye.x, t.y + eye.z, max(0, eye.y - 40)) - t.r), wanted = t => min(away(t.x, t.y), hypot(t.x - spot.x, t.y - spot.y)) - t.r < spot.reach && gapTo(t) < spot.sight, buried = t => t.x - t.r > x0 && t.x + t.r < x1 && t.y - t.r > y0 && t.y + t.r < y1;
  function cover(t) {
    if (t.lv < TOP && !wanted(t)) return true; const gap = gapTo(t), n = t.lv ? SIDE[t.lv - 1] : 0, kids = () => [[0, 0], [n, 0], [0, n], [n, n]].map(([a, b]) => [t.lv - 1, t.i + a, t.j + b]);
    if (t.lv && gap < SPLIT[t.lv] * Q) { const mark = shown.length; let all = true; for (const k of kids()) if (!cover(get(...k))) all = false; if (all) return true; if (t.ready) { shown.length = mark; shown.push(t); return true; } return false; }
    if (t.ready) { shown.push(t); return true; } t.gap = gap; queue.push(t); if (t.lv) { const l = kids().map(k => tiles.get(k.join('/'))); if (l.every(k => k?.ready)) { for (const k of l) { k.used = stamp; shown.push(k); } return true; } } return false;
  }
  function survey(camera) {
    stamp++; queue = []; const old = shown; shown = []; pv.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse); view.setFromProjectionMatrix(pv); const R = spot.reach + 700, seenKeys = new Set(), round = (ax, ay, bx, by) => { const l = [[ax, ay], [bx, ay], [bx, by], [ax, by]].map(([x, y]) => land.where(x, y)), S = SIDE[TOP], is = l.map(q => q[0] / S), js = l.map(q => q[1] / S); for (let i = floor(min(...is)); i <= max(...is); i++) for (let j = floor(min(...js)); j <= max(...js); j++) { const k = i * 4096 + j; if (seenKeys.has(k)) continue; seenKeys.add(k); const t = get(TOP, i * S, j * S); if (wanted(t) && !buried(t)) cover(t); } };
    round(x0 - R, y0 - R, x1 + R, y1 + R); if (away(spot.x, spot.y) > 300) round(spot.x - R, spot.y - R, spot.x + R, spot.y + R);
    for (const t of old) if (t.group) t.group.visible = false; for (const t of shown) if (t.group) t.group.visible = true; close = shown.filter(t => !t.lv).map(t => t.k).join(); for (const t of queue) { ball.center.set(t.x, 0, -t.y); ball.radius = t.r * 1.2; t.rank = t.gap + (view.intersectsSphere(ball) ? 0 : 5000); } queue.sort((a, b) => b.rank - a.rank);
    if (tiles.size > 420) for (const [k, t] of tiles) if (t.used < stamp - 3) { if (t.group) drop(t.group); tiles.delete(k); if (tiles.size < 300) break; }
  }
  /** Goes on building until `ms` have passed. True once nothing is missing. */
  function work(ms) {
    const t0 = performance.now(); for (;;) {
      if (!job) { const f = first.shift(); if (f) job = { gen: f[1](), name: f[0] }; else { let t; do t = queue.pop(); while (t && t.ready); if (!t) return true; job = { gen: land.tile(t.i, t.j, SIDE[t.lv], t.lv), t }; } }
      const q = job.gen.next(); if (q.done) { const { t, name } = job, near = !t || t.lv === 0, g = unpack(q.value, near); job = null; laid++; if (t) { t.ready = true; if (g.children.length) { t.group = g; g.visible = false; group.add(g); } } else { g.name = name; group.add(g); } for (const o of g.children) if (o.name === 'glow') o.visible = NIGHT.uNight.value > 0; was = null; }
      if (performance.now() - t0 > ms) return false;
    }
  }
  const glowing = on => { for (const g of group.children) for (const o of g.children) if (o.name === 'glow') o.visible = on; };

  /** Should anything go wrong out here, the circuit does not suffer: what is there stays, and nothing more is built. */
  let broken = false; const update = (...a) => { if (broken) return; try { paint(...a); } catch (e) { broken = true; open = spot.reach; HAZE.uFocus.value.set(spot.x, spot.y, max(1, far * .3)); console.warn('The land beyond the map stops here:', e); } };

  /** camera; focus: what it looks at; sight: how far one can see before the fog closes; ms: time to spend. Call it before every picture. */
  function paint(camera, focus, { sight = 1e9, near = 1e5, ms = 6, dt = .016 } = {}) {
    eye.copy(camera.position); spot.x = focus.x; spot.y = -focus.z; spot.sight = sight; spot.reach = min(slim ? 4400 : 8000, max(far, sight < 1e5 ? min(sight + 200, slim ? 2600 : 3900) : 0, ceil(eye.distanceTo(focus) * 1.05 / 250) * 250)); const night = NIGHT.uNight.value; if (night !== seen) glowing(night > 0); seen = night;
    const done = ms === Infinity; for (let k = 0; k < (done ? 40 : 1); k++) { const d = eye.y * .02 + 9; if (!was || was.eye.distanceTo(eye) > d || hypot(was.x - spot.x, was.y - spot.y) > d || was.reach !== spot.reach || was.sight !== spot.sight || (performance.now() - was.at > 700 && queue.length)) { survey(camera); was = { eye: eye.clone(), x: spot.x, y: spot.y, reach: spot.reach, sight: spot.sight, at: performance.now() }; } if (queue.length || first.length || job) { if (work(ms) && !was) continue; } else break; if (!done) break; }
    // the land comes out of the haze as it is finished, and never jumps back
    const t0 = first.length || job?.name ? 0 : queue.length ? min(...queue.map(t => max(0, min(away(t.x, t.y), hypot(t.x - spot.x, t.y - spot.y)) - t.r))) : 1e9, goal = min(spot.reach, max(open * .999, 200 + t0 * 1.4)); open = done ? spot.reach : open > spot.reach ? open + (spot.reach - open) * min(1, dt * 3) : open + (goal - open) * min(1, dt * 2.6);
    HAZE.uMap.value.set(x0, y0, x1, y1); HAZE.uFocus.value.set(spot.x, spot.y, max(1, open)); HAZE.uVeil.value.set(near, sight);
  }
  function dispose() { for (const g of [...group.children]) drop(g); for (const g of kits.values()) g.dispose(); for (const k in mats) mats[k].dispose(); glow.dispose(); tiles.clear(); queue = []; job = null; first = []; }
  return { group, land, update, dispose, reach: far, get near() { return close; }, get state() { return { ...(broken && { broken }), waiting: queue.length + first.length + (job ? 1 : 0), shown: shown.length, tiles: tiles.size, laid, open: Math.round(open), levels: SIDE.map((_, l) => l).map(l => shown.filter(t => t.lv === l).length) }; } };
}
