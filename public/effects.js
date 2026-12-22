// What a car leaves behind: rubber on the road, smoke, dust, stones, sparks and the white threads off the rear wing. Four meshes with
// a fixed number of slots, each a ring that overwrites its oldest entry. The processor only writes a particle when it is born; the
// graphics card works out where it has got to, so a full grid costs little more than one car.
import * as THREE from 'three';
import { NIGHT, nightify } from './night.js';
import { feel } from './feel.js';

const E = 7.5, EDGE = E + 1.6, MARKS = 6000, PUFFS = 2600, SPARKS = 1000, STONES = 900, WHEELS = [[1.85, .84, .32], [1.85, -.84, .32], [-1.72, .81, .42], [-1.72, -.81, .42]];       // along, left, width
const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x)), rgb = h => { const c = new THREE.Color(h); return [c.r, c.g, c.b]; };
const INK = { road: rgb(0x0b0c0c), grass: rgb(0x55462c), sand: rgb(0x93784a) }, DUST = { grass: rgb(0xcfc3a0), sand: rgb(0xf0dfb8), old: rgb(0xcfcabb) }, SMOKE = rgb(0xe9ebec), DARK = rgb(0x6d7072), GRIT = [0xc9ae76, 0xb79a63, 0xa58a5a, 0xd8c08c].map(rgb), TURF = [0x4f3d26, 0x5f4a2e, 0x5f7d3a, 0x6f8d45].map(rgb), SHARD = [0x14191a, 0x23292b, 0xd92f0a].map(rgb);

/** What falls on a white surface at a spot. Unlit materials ask this, so they follow the floodlights and street lamps like everything else. */
const LIGHT = `uniform float uNight; uniform sampler2D uGlow; uniform vec4 uBox; uniform vec3 uSun;
  vec3 lightAt(vec3 w) { vec4 fl = texture2D(uGlow, vec2(w.x - uBox.x, -w.z - uBox.y) * uBox.zw); return mix(uSun, vec3(.05, .06, .085) + vec3(1., .97, .90) * fl.r * .72 + vec3(1., .74, .44) * fl.g * .4, uNight); }`;
/** Flight with one bounce. The ground is taken as level at height g. */
const FLY = `vec3 fly(vec3 p, vec3 v, float t, float g, float drag) { float h = max(0., p.y - g), T = (v.y + sqrt(v.y * v.y + 19.6 * h)) / 9.8, y = h + v.y * t - 4.9 * t * t; if (t > T) { float u = t - T, w = .32 * (9.8 * T - v.y); y = max(0., w * u - 4.9 * u * u); } vec2 q = p.xz + v.xz * (1. - exp(-drag * t)) / drag; return vec3(q.x, g + y, q.y); }`;

/** Four different cloudlets. Red: how thick. Green: light from above on the lumps. */
function cloudTexture() {
  const S = 96, W = S * 2, d = new Uint8Array(W * W * 4), hash = (x, y) => { let h = Math.imul(x, 374761393) + Math.imul(y, 668265263) | 0; h = Math.imul(h ^ h >>> 13, 1274126177); return ((h ^ h >>> 16) >>> 0) / 4294967296; };
  const vn = (x, y) => { const i = Math.floor(x), j = Math.floor(y), s = t => t * t * (3 - 2 * t), f = s(x - i), g = s(y - j), a = hash(i, j) + (hash(i + 1, j) - hash(i, j)) * f, b = hash(i, j + 1) + (hash(i + 1, j + 1) - hash(i, j + 1)) * f; return a + (b - a) * g; }, fbm = (x, y) => vn(x, y) * .5 + vn(x * 2.1, y * 2.1) * .27 + vn(x * 4.3, y * 4.3) * .15 + vn(x * 8.9, y * 8.9) * .08;
  for (let j = 0; j < W; j++) for (let i = 0; i < W; i++) { const u = (i % S + .5) / S * 2 - 1, v = (j % S + .5) / S * 2 - 1, k = (i < S ? 0 : 40) + (j < S ? 0 : 90), x = u * 2.2 + k, y = v * 2.2 + k, n = fbm(x, y), r = Math.hypot(u, v) + (fbm(x + 17, y) - .5) * .5, edge = clamp((1 - Math.hypot(u, v)) * 5), o = (j * W + i) * 4; d[o] = 255 * clamp(clamp((1 - r) * 1.5) * (.45 + .75 * n) * edge); d[o + 1] = 255 * clamp(.5 + (n - fbm(x, y + .3)) * 1.7); d[o + 3] = 255; }
  const t = new THREE.DataTexture(d, W, W); t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.needsUpdate = true; return t;
}
/** `size` slots of `wide` numbers. Only the part written since the last frame goes to the graphics card. */
function ring(buf, size, wide) {
  const me = { at: 0, fresh: 0, next() { const o = me.at * wide; me.at = (me.at + 1) % size; me.fresh++; return o; }, flush() {
    if (!me.fresh) return; const n = Math.min(size, me.fresh), from = (me.at - n + size) % size; me.fresh = 0; if (n < size) { const first = Math.min(n, size - from); buf.addUpdateRange(from * wide, first * wide); if (first < n) buf.addUpdateRange(0, (n - first) * wide); } else buf.clearUpdateRanges(); buf.needsUpdate = true; } }; return me;
}

/**
 * createEffects(scene, { onRoad, circuit }) returns { update(cars, dt, camera), clear(), quality(q), sunlight(color), dispose() }.
 * onRoad is the one from scene.js and circuit a function returning the circuit on show; without it marks lie on a plane through the car.
 * cars: { x, y, z, h, v, ... } in map coordinates. The same object each frame, or an `id`, tells one car from another. The body points along
 * h + yaw. Optional: steer, slip, lock, spin, kerb, sand, off, hit, lat, i, slope, bank, and wheels, the four contact points { x, y }.
 */
export function createEffects(scene, { onRoad = null, circuit = null, random = Math.random } = {}) {
  const own = { uTime: { value: 0 }, uEye: { value: new THREE.Vector3() }, uSun: { value: new THREE.Color(1, .98, .94) }, uCloud: { value: cloudTexture() } }, uni = () => Object.assign(THREE.UniformsUtils.clone(THREE.UniformsLib.fog), NIGHT, own), group = new THREE.Group(); group.name = 'effects'; scene.add(group);
  const add = (geo, mat, order) => { const m = new THREE.Mesh(geo, mat); m.frustumCulled = false; m.renderOrder = order; m.visible = false; group.add(m); return m; };
  const swarm = (shape, size, names) => { const g = new THREE.InstancedBufferGeometry(), wide = names.length * 4, data = new Float32Array(size * wide), buf = new THREE.InstancedInterleavedBuffer(data, wide, 1); buf.setUsage(THREE.DynamicDrawUsage); g.index = shape.index; for (const [k, a] of Object.entries(shape.attributes)) g.setAttribute(k, a); names.forEach((k, i) => g.setAttribute(k, new THREE.InterleavedBufferAttribute(buf, 4, i * 4))); g.instanceCount = size; for (let i = 0; i < size; i++) data[i * wide + 3] = -1e6; return { g, data, buf, wide, size, ring: ring(buf, size, wide), until: -1 }; };

  // ---- marks: ordinary lit material, so shadows, floodlights and fog treat them like the road they lie on
  const mg = new THREE.BufferGeometry(), mp = new Float32Array(MARKS * 12), mc = new Float32Array(MARKS * 16), pa = new THREE.BufferAttribute(mp, 3), ca = new THREE.BufferAttribute(mc, 4), ix = new Uint32Array(MARKS * 6); for (let i = 0; i < MARKS; i++) ix.set([0, 1, 3, 0, 3, 2].map(k => i * 4 + k), i * 6); for (const a of [pa, ca]) a.setUsage(THREE.DynamicDrawUsage); mg.setAttribute('position', pa); mg.setAttribute('color', ca); mg.setIndex(new THREE.BufferAttribute(ix, 1));
  const head = { value: 0 }, mm = new THREE.MeshStandardMaterial({ vertexColors: true, transparent: true, depthWrite: false, roughness: .92, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4 }); mm.customProgramCacheKey = () => 'marks'; mm.onBeforeCompile = s => { s.uniforms.uHead = head;
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nuniform float uHead; varying float vAge, vSide;').replace('#include <beginnormal_vertex>', 'vec3 objectNormal = vec3(0., 1., 0.);').replace('#include <begin_vertex>', `#include <begin_vertex>\nvAge = mod(uHead - 1. - float(gl_VertexID / 4) + ${MARKS}., ${MARKS}.) / ${MARKS}.; vSide = float(gl_VertexID & 1) * 2. - 1.;`);
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vAge, vSide;').replace('#include <color_fragment>', '#include <color_fragment>\ndiffuseColor.a *= (1. - smoothstep(.7, 1., vAge)) * (1. - smoothstep(.8, 1., abs(vSide))) * (.82 + .18 * smoothstep(.1, .55, abs(vSide)));'); };
  const marks = add(mg, mm, -1); marks.receiveShadow = true; const rp = ring(pa, MARKS, 12), rc = ring(ca, MARKS, 16);

  // ---- smoke and dust: cards that face the camera. Each fades out where it meets the ground and close to the lens, so no card shows an edge
  const card = new THREE.PlaneGeometry(1, 1), puffs = swarm(card, PUFFS, ['a0', 'a1', 'a2', 'a3', 'a4']);
  const puffM = add(puffs.g, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, fog: true, uniforms: uni(),
    vertexShader: `${LIGHT} attribute vec4 a0, a1, a2, a3, a4; uniform float uTime; varying vec2 vUv; varying vec4 vCol; varying float vLow, vOld;
      #include <fog_pars_vertex>
      void main() { float t = uTime - a0.w, f = t / a1.w; if (f < 0. || f >= 1.) { gl_Position = vec4(2., 2., 2., 1.); return; }
        float size = mix(a2.x, a2.y, 1. - (1. - f) * (1. - f)), g = a3.w, thin = dot(a4.xyz, a4.xyz); vec3 p = a0.xyz + a1.xyz * (1. - exp(-2.4 * t)) / 2.4, w; p.y += a4.w * t; p += vec3(.5, 0., .3) * t * step(thin, 0.); if (thin == 0.) p.y = max(p.y, g + size * .3);
        vec3 eye = p - cameraPosition; vec2 c = position.xy; float far = length(eye);
        if (thin > 0.) w = p + a4.xyz * c.x * 1.7 + normalize(cross(a4.xyz, eye)) * c.y * size;
        else { float a = (a2.z - .5) * 1.6 + (fract(a2.z * 7.) - .5) * t, co = cos(a), si = sin(a); c = vec2(c.x * co - c.y * si, c.x * si + c.y * co) * size; w = p + vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]) * c.x + vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]) * c.y; }
        vLow = w.y - g; vOld = f; vUv = (uv + vec2(step(.5, fract(a2.z * 13.)), step(.5, fract(a2.z * 29.)))) * .5; vCol = vec4(a3.rgb * lightAt(p), a2.w * (1. - f) * (thin > 0. ? smoothstep(3., 9., far) : smoothstep(0., .06, f) * smoothstep(2., 7., far)));
        vec4 mvPosition = viewMatrix * vec4(w, 1.); gl_Position = projectionMatrix * mvPosition;
        #include <fog_vertex>
      }`,
    fragmentShader: `uniform sampler2D uCloud; varying vec2 vUv; varying vec4 vCol; varying float vLow, vOld;
      #include <fog_pars_fragment>
      void main() { vec4 q = texture2D(uCloud, vUv); float a = vCol.a * smoothstep(vOld * .3, vOld * .3 + .62, q.r) * smoothstep(0., .4, vLow); if (a < .003) discard; gl_FragColor = vec4(vCol.rgb * (.74 + .34 * q.g), a);
        #include <colorspace_fragment>
        #include <fog_fragment>
      }` }), 5);

  // ---- sparks: streaks as long as the shutter is open, seen from a moving camera. They shine, so night does not dim them
  const sparks = swarm(card, SPARKS, ['b0', 'b1', 'b2']);
  const sparkM = add(sparks.g, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, uniforms: uni(),
    vertexShader: `${FLY} attribute vec4 b0, b1, b2; uniform float uTime; uniform vec3 uEye; varying vec2 vUv; varying vec4 vCol;
      void main() { float t = uTime - b0.w, f = t / b1.w; if (f < 0. || f >= 1.) { gl_Position = vec4(2., 2., 2., 1.); return; }
        float s = min(t, .02); vec3 p = fly(b0.xyz, b1.xyz, t, b2.z, 1.1), q = fly(b0.xyz, b1.xyz, t - s, b2.z, 1.1) + uEye * s, eye = p - cameraPosition, d = p - q; float far = length(eye), l = length(d); d = l > .03 ? d : vec3(0., .03, 0.);
        vec3 side = cross(d, eye); side /= max(length(side), 1e-4); vec3 w = mix(q, p, uv.x) + side * position.y * max(b2.x, far * .003); vUv = uv; float heat = b2.y * (1. - f); vCol = vec4(mix(vec3(1., .16, .02), vec3(1., .72, .32), heat) * (1. + 1.6 * heat), smoothstep(1., .55, f) * (1. - smoothstep(180., 420., far))); gl_Position = projectionMatrix * viewMatrix * vec4(w, 1.); }`,
    fragmentShader: `varying vec2 vUv; varying vec4 vCol; void main() { float y = abs(vUv.y * 2. - 1.); gl_FragColor = vec4(vCol.rgb, vCol.a * (1. - y * y) * smoothstep(0., .7, vUv.x));
        #include <colorspace_fragment>
      }` }), 6);

  // ---- gravel, clods of turf and bits of bodywork
  const stones = swarm(new THREE.OctahedronGeometry(1, 0), STONES, ['c0', 'c1', 'c2', 'c3']);
  const stoneM = add(stones.g, new THREE.ShaderMaterial({ fog: true, uniforms: uni(),
    vertexShader: `${LIGHT} ${FLY} attribute vec4 c0, c1, c2, c3; uniform float uTime; varying vec3 vCol;
      #include <fog_pars_vertex>
      vec3 turn(vec3 v, vec3 k, float a) { return v * cos(a) + cross(k, v) * sin(a) + k * dot(k, v) * (1. - cos(a)); }
      void main() { float t = uTime - c0.w, f = t / c1.w; if (f < 0. || f >= 1.) { gl_Position = vec4(2., 2., 2., 1.); return; }
        float s = c2.w; vec3 k = normalize(vec3(fract(s * 5.) - .5, fract(s * 11.) - .5, fract(s * 23.) - .49)), p = fly(c0.xyz, c1.xyz, t, c3.x, 1.2), v = turn(position * vec3(1., .75 + .3 * fract(s * 37.), .85) * c3.y * smoothstep(1., .85, f), k, s * 6. + min(t, 1.3) * (8. + 14. * s)), n = turn(normal, k, s * 6. + min(t, 1.3) * (8. + 14. * s)); vec3 w = p + v + vec3(0., c3.y * .4, 0.);
        vCol = c2.rgb * lightAt(p) * (.62 + .42 * max(0., dot(n, normalize(vec3(-.75, .95, -.45))))); vec4 mvPosition = viewMatrix * vec4(w, 1.); gl_Position = projectionMatrix * mvPosition;
        #include <fog_vertex>
      }`,
    fragmentShader: `varying vec3 vCol;
      #include <fog_pars_fragment>
      void main() { gl_FragColor = vec4(vCol, 1.);
        #include <colorspace_fragment>
        #include <fog_fragment>
      }` }), 0);
  nightify(group);

  // ---------------------------------------------------------------- births. Map coordinates in, scene coordinates out
  let now = 0, rich = 1, share = 1, born = 0, flow = 0; const R = (a, b) => a + random() * (b - a), any = list => list[Math.floor(random() * list.length)];
  function write(kind, life, ...v) { const { data, ring } = kind, o = ring.next(); data.set(v, o); data[o + 3] = now; data[o + 7] = life; kind.until = Math.max(kind.until, now + life); }
  const puff = (x, y, z, g, vx, vy, vz, life, s0, s1, alpha, c, dim, rise = .3, ax = 0, ay = 0, az = 0) => { born++; write(puffs, life, x, z, -y, 0, vx, vz, -vy, 0, s0, s1, random(), alpha, c[0] * dim, c[1] * dim, c[2] * dim, g, ax, az, -ay, rise); };
  const spark = (x, y, z, g, vx, vy, vz, life, heat = 1) => write(sparks, life, x, z, -y, 0, vx, vz, -vy, 0, .02, heat, g, 0);
  const stone = (x, y, z, g, vx, vy, vz, life, size, c, dim) => write(stones, life, x, z, -y, 0, vx, vz, -vy, 0, c[0] * dim, c[1] * dim, c[2] * dim, random(), g, size, 0, 0);

  /** The ground under a spot: height, distance from the centre line, and what it is made of. */
  const spot = { z: 0, o: 0, e: E, kind: 'road', old: false, dim: 1 };
  function under(s, car, x, y) {
    const c = onRoad && circuit?.();
    if (!c) { const dx = x - car.x, dy = y - car.y, co = Math.cos(car.h), si = Math.sin(car.h), b = car.bank || 0, o = (car.lat || 0) - dx * si + dy * co; spot.o = o; spot.kind = car.sand ? 'sand' : car.off ? 'grass' : 'road'; spot.z = (car.z || 0) + (car.slope || 0) * (dx * co + dy * si) + Math.sin(Math.abs(b)) * E - Math.tan(b) * clamp(o, -EDGE, EDGE) + (spot.kind === 'road' ? .175 : .11); return spot; }
    const P = c.points, n = P.length, away = i => (P[i].x - x) ** 2 + (P[i].y - y) ** 2; let bi = 0, bd = Infinity; if (s.of !== c) { s.of = c; s.i = Number.isInteger(car.i) ? car.i % n : -1; }
    if (s.i >= 0) for (let j = -4; j <= 4; j++) { const i = (s.i + j + n) % n, d = away(i); if (d < bd) { bd = d; bi = i; } } if (bd > 1600) for (let i = 0; i < n; i++) { const d = away(i); if (d < bd) { bd = d; bi = i; } }
    const side = p => -(x - p.x) * Math.sin(p.h) + (y - p.y) * Math.cos(p.h), along = p => (x - p.x) * Math.cos(p.h) + (y - p.y) * Math.sin(p.h), p = P[bi], u = along(p), q = P[(bi + (u < 0 ? n - 1 : 1)) % n], v = along(q), f = Math.abs(u) / (Math.abs(u) + Math.abs(v) || 1), a = side(p), b = side(q), o = a + (b - a) * f, w = Math.abs(o), pave = p.pave && p.pave.s * o > 0 ? Math.max(0, p.pave.to - p.e - 1.6) : 0, e = p.e ?? E;
    s.i = bi; spot.o = o; spot.e = e; spot.old = !!p.old; spot.dim = p.tunnel && !p.open ? .45 : 1; spot.kind = p.trap && o * p.trap.s > p.trap.from && o * p.trap.s < p.trap.to ? 'sand' : w > e + 1.6 + pave && !p.pit && p.place !== 'city' && !p.bridge && !p.tunnel ? 'grass' : 'road';
    if (spot.kind === 'grass' && c.scenery?.airfield?.paved(x, y)) { spot.kind = 'road'; spot.old = true; }
    spot.z = onRoad(p, a).y * (1 - f) + onRoad(q, b).y * f + (spot.kind === 'sand' ? .13 : spot.kind === 'grass' ? .09 : w > e && w < e + 1.6 ? .16 + .075 * (w - e) : .175); return spot;
  }

  const cars = new Map(); let frame = 0;
  function one(car, dt, eye) {
    const key = car.id ?? car; let s = cars.get(key); if (!s) cars.set(key, s = { m: {}, i: -1, wheel: WHEELS.map(() => ({ x: 0, y: 0, on: false, a: 0, was: 0, L: [0, 0, 0], R: [0, 0, 0], c: INK.road, smoke: 0, dust: 0, grit: 0 })), tip: [null, null], hit: 0, scrape: 0, floor: 0, fire: 0, slope: car.slope || 0, x: car.x, y: car.y }); s.seen = frame;
    const m = feel(car, dt, s.m, car), v = m.v, h = car.h, face = h + (car.yaw || 0), cb = Math.cos(face), sb = Math.sin(face), vx = Math.cos(h) * m.raw, vy = Math.sin(h) * m.raw, far = Math.hypot(car.x - eye.x, car.y + eye.z), lod = rich * share * clamp(1.35 - far / 240); if (Math.hypot(car.x - s.x, car.y - s.y) > v * dt * 2 + 3) { for (const w of s.wheel) w.on = false; s.tip = [null, null]; s.i = -1; s.of = null; } s.x = car.x; s.y = car.y; if (far > 700) { for (const w of s.wheel) w.on = false; return; }
    const at = (u, l) => [car.x + cb * u - sb * l, car.y + sb * u + cb * l]; let dim = 1, ground = 0;

    for (let k = 0; k < 4; k++) {
      const w = s.wheel[k], [u, l, wide] = WHEELS[k], front = k < 2, given = car.wheels?.[k], [x, y] = Number.isFinite(given?.x) && Number.isFinite(given.y) ? [given.x, given.y] : at(u, l), outer = l * (car.steer || 0) < 0, g = under(s, car, x, y), kind = g.kind, z = g.z; dim = g.dim; ground = z;
      const push = clamp((m.slip - .3) / .6) * (outer ? 1 : .4) * (front ? .7 : 1), hot = Math.max(push, front ? m.lock * (outer ? .55 : 1) : m.spin * .9);
      const want = kind === 'road' ? hot * .74 * Math.min(1, v / 3 + m.spin) : (kind === 'sand' ? .62 : .42) * Math.min(1, v / 4); w.a += (want - w.a) * Math.min(1, dt * 16);
      const dx = x - w.x, dy = y - w.y, go = Math.hypot(dx, dy);
      if (!w.on || go > .45) {
        if (go > 1e-6 || !w.on) { const nx = go > 1e-6 && w.on ? -dy / go : -Math.sin(h), ny = go > 1e-6 && w.on ? dx / go : Math.cos(h), half = wide / 2 * (1 + .7 * Math.abs(cb * nx + sb * ny)), c = INK[kind], a = w.a > .035 ? w.a : 0, zl = under(s, car, x + nx * half, y + ny * half).z, zr = under(s, car, x - nx * half, y - ny * half).z, L = [x + nx * half, zl, -(y + ny * half)], Rr = [x - nx * half, zr, -(y - ny * half)];
          if (w.on && (a || w.was)) { const o = rp.next(), q = rc.next(); mp.set(w.L, o); mp.set(w.R, o + 3); mp.set(L, o + 6); mp.set(Rr, o + 9); for (let e = 0; e < 4; e++) { const old = e < 2, t = old ? w.c : c; mc[q + e * 4] = t[0]; mc[q + e * 4 + 1] = t[1]; mc[q + e * 4 + 2] = t[2]; mc[q + e * 4 + 3] = old ? w.was : a; } }
          w.L = L; w.R = Rr; w.was = w.on ? a : 0; w.c = c; }
        w.x = x; w.y = y; w.on = true;
      }
      if (lod <= 0) continue; const back = () => R(-1.2, .1) * v * dt, spread = () => R(-.18, .18);
      // rubber smoke
      const fume = kind === 'road' ? clamp((Math.max(push * 1.15 - .12, front ? m.lock * (outer ? .5 : 1) : m.spin) - .12) / .8) : 0; w.smoke += fume * (50 + v * 2.2) * lod * dt; for (; w.smoke > 1; w.smoke--) { const b = back(); puff(x + Math.cos(h) * b + spread(), y + Math.sin(h) * b + spread(), z + .12, z, vx * R(.12, .34) + R(-.8, .8), vy * R(.12, .34) + R(-.8, .8), R(.2, 1), R(.9, 2.1), R(.5, .8) + Math.min(.5, v * .012), R(2.3, 4), (.2 + .34 * fume) * (1 - Math.min(.35, v * .008)), SMOKE, dim, R(.3, .8)); }
      // dust and dirt; a kerb gives a little of the dust that lies on it
      const loose = kind !== 'road' ? Math.min(1, v / (kind === 'sand' ? 14 : 30)) * (front ? .45 : 1) : m.kerb && Math.abs(g.o) > g.e - .3 ? .16 * Math.min(1, v / 40) : 0; if (!loose) continue; const sand = kind === 'sand', hue = sand ? DUST.sand : g.old || kind === 'road' ? DUST.old : DUST.grass;
      w.dust += loose * (sand ? 70 : 46) * lod * dt; for (; w.dust > 1; w.dust--) { const b = back(); puff(x + Math.cos(h) * b + spread(), y + Math.sin(h) * b + spread(), z + .1, z, vx * R(.1, .4) + R(-1.2, 1.2), vy * R(.1, .4) + R(-1.2, 1.2), R(.3, 1.8), R(.8, sand ? 2.3 : 1.7), R(.6, 1), R(2.2, sand ? 4.6 : 3.4), (sand ? .56 : .36) * (.5 + .5 * loose), hue, dim, R(.05, .4)); }
      if (kind === 'road') continue; w.grit += loose * (sand ? 60 : 14) * lod * dt; for (; w.grit > 1; w.grit--) stone(x + spread(), y + spread(), z + .06, z, vx * R(.25, .8) + R(-2.6, 2.6), vy * R(.25, .8) + R(-2.6, 2.6), R(1.2, sand ? 5 : 4) * (.4 + .6 * loose), R(.7, 1.7), sand ? R(.018, .055) : R(.03, .09), any(sand ? GRIT : g.old ? GRIT : TURF), dim);
    }

    if (lod <= 0) { s.hit = m.hit; return; } const flash = (n, make) => { for (; n > 0; n--) if (n >= 1 || random() < n) make(); };
    // a car that is out: a blown engine smokes for a good while, a wreck steams a little
    s.out = car.out ? (s.out || 0) + dt : 0; if (car.out) { const blown = car.out === 'engine', left = clamp(1 - s.out / (blown ? 20 : 9)); flash((blown ? 34 : 9) * left * lod * dt, () => { const [x, y] = at(R(-1.9, -.9), R(-.3, .3)); puff(x, y, ground + R(.5, .8), ground, vx * R(.15, .5) + R(-.4, .4), vy * R(.15, .5) + R(-.4, .4), R(.6, 1.8), R(1.8, 3.6), R(.4, .8), R(2.6, 5), (blown ? .62 : .3) * (.45 + .55 * left), blown && random() < .35 ? DARK : SMOKE, dim, R(.5, 1.3)); }); }
    // the plank meets the road: where the ground rises under a fast car, on a kerb, and now and then flat out
    const rise = ((car.slope || 0) - s.slope) * v; s.slope += ((car.slope || 0) - s.slope) * Math.min(1, dt * 5); if (!m.sand && !m.grass && v > 45) { if (rise > 1.5) s.floor = Math.max(s.floor, .12); if (random() < dt * (.55 * clamp((v - 68) / 14) + 1.4 * m.kerb * clamp((v - 45) / 25))) s.floor = Math.max(s.floor, R(.05, .28)); }
    if (s.floor > 0) { s.floor -= dt; flash(260 * dt * lod, () => { const [x, y] = at(R(-1.9, -.4) , R(-.38, .38)), b = random() * dt; spark(x - vx * b, y - vy * b, ground + .03, ground, vx * R(.5, .92) + R(-2.4, 2.4), vy * R(.5, .92) + R(-2.4, 2.4), R(.4, 4.2), R(.18, .75), R(.5, 1)); }); }
    // a wall: a burst for the blow, a stream while the side drags along it
    const jolt = m.hit - s.hit; s.hit = m.hit; if (m.hit > .02 && v > 2 || jolt > .06) { const side = Math.sign(car.lat || (car.steer || 0) || 1), nx = Math.sin(h) * side, ny = -Math.cos(h) * side, blow = jolt > .06 ? clamp(jolt) : 0;
      flash((blow * 90 + Math.min(1, v / 25) * 170 * dt) * lod, () => { const [x, y] = at(R(-2, 2.5), side * .96), out = R(.3, 5); spark(x, y, ground + R(.05, .7), ground, vx * R(.45, .95) + nx * out, vy * R(.45, .95) + ny * out, R(-.5, 4), R(.25, .9), R(.55, 1)); });
      if (blow > .12) { flash(blow * 16 * lod, () => { const [x, y] = at(R(-1, 2.6), side * .9); stone(x, y, ground + R(.2, .7), ground, vx * R(.3, .8) + nx * R(1, 7), vy * R(.3, .8) + ny * R(1, 7), R(1, 6), R(1, 2.2), R(.02, .08), any(SHARD), dim); }); flash(blow * 14 * lod, () => { const [x, y] = at(R(-1.5, 2.4), side * .9); puff(x, y, ground + R(.1, .6), ground, vx * R(.1, .35) + nx * R(0, 2), vy * R(.1, .35) + ny * R(0, 2), R(.3, 1.6), R(.6, 1.3), .4, R(1.4, 2.6), .3, DUST.old, dim, .3); }); } }
    // damp air wrung out by the tips of the rear wing, thickest in fast corners
    const mist = dim < 1 ? 0 : clamp((v - 54) / 24) * (.14 + .86 * clamp(m.turn * 1.6)) * (far < 130 ? 1 : 0) * Math.min(1, rich * 1.5); for (const k of [0, 1]) { const p = at(-2.55, k ? -.49 : .49), z = ground + .95 - .17, was = s.tip[k]; if (mist > .06 && was) puff((p[0] + was[0]) / 2, (p[1] + was[1]) / 2, (z + was[2]) / 2, ground - 9, vx * .02, vy * .02, 0, R(.16, .3), .05, .26, .34 * mist, SMOKE, 1, .1, p[0] - was[0], p[1] - was[1], z - was[2]); s.tip[k] = mist > .06 ? [...p, z] : null; }
  }

  const lens = new THREE.Vector3(); let looked = false;
  function update(list, dt, camera) {
    if (!(dt > 0)) return; dt = Math.min(dt, .1); now += dt; own.uTime.value = now; frame++; born = 0; const eye = camera.position; if (looked) { own.uEye.value.subVectors(eye, lens).divideScalar(dt); if (own.uEye.value.length() > 160) own.uEye.value.set(0, 0, 0); } lens.copy(eye); looked = true;
    for (const car of list) if (car) one(car, dt, eye); if (frame % 120 === 0) for (const [k, s] of cars) if (frame - s.seen > 120) cars.delete(k);
    // too much smoke for the slots: make all of it a little thinner instead of cutting off the oldest
    flow += (born / dt - flow) * Math.min(1, dt * 3); share = clamp(share * (flow * 1.5 > PUFFS * .9 ? 1 - dt : 1 + dt), .25, 1);
    head.value = rp.at; marks.visible ||= rp.fresh > 0; rp.flush(); rc.flush(); for (const [k, mesh] of [[puffs, puffM], [sparks, sparkM], [stones, stoneM]]) { mesh.visible = now < k.until; k.ring.flush(); }
  }
  /** Wipe everything: a new circuit, a restart. */
  function clear() { now = 0; own.uTime.value = 0; cars.clear(); looked = false; mp.fill(0); mc.fill(0); marks.visible = false; for (const [b, r] of [[pa, rp], [ca, rc]]) { r.at = r.fresh = 0; b.clearUpdateRanges(); b.needsUpdate = true; } for (const k of [puffs, sparks, stones]) { for (let i = 0; i < k.size; i++) k.data[i * k.wide + 3] = -1e6; k.until = -1; k.ring.at = k.ring.fresh = 0; k.buf.clearUpdateRanges(); k.buf.needsUpdate = true; } for (const m of [puffM, sparkM, stoneM]) m.visible = false; }
  return { update, clear, group, quality(q) { rich = clamp(+q || 0); }, sunlight(c) { own.uSun.value.set(c); }, stats: () => { const live = k => { let n = 0; for (let i = 0; i < k.size; i++) { const b = k.data[i * k.wide + 3]; if (now >= b && now - b < k.data[i * k.wide + 7]) n++; } return n; }; let laid = 0; for (let i = 0; i < MARKS; i++) if (mc[i * 16 + 3] || mc[i * 16 + 11]) laid++; return { marks: laid, puffs: live(puffs), sparks: live(sparks), stones: live(stones), share, cars: cars.size }; },
    dispose() { scene.remove(group); own.uCloud.value.dispose(); for (const m of group.children) { m.geometry.dispose(); m.material.dispose(); } } };
}
