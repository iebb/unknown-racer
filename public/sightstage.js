// Stands the big sights on their plots: ground that meets the land around it, one batch per kind, light after dark, and the few things
// that move: a lighthouse beam, clock hands, the domes of an observatory.
import * as THREE from 'three';
import { NIGHT } from './night.js';
import { MONUMENTS, MONUMENT_GROUND, DIALS, handKit } from './monuments.js';
import { COUNTRY, COUNTRY_GROUND, DOMES, domeKit, LANTERN } from './countrysights.js';

/** What they are made of: floodlit from below, windows lit from inside. `glow` comes from finish() in sightkit.js. */
function stone(vary) {
  const m = vary.clone(); m.customProgramCacheKey = () => 'sights'; m.onBeforeCompile = s => {
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute float glow; varying float vGlow; varying float vHigh; varying float vUp;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvGlow = glow; vHigh = position.y; vUp = normal.y;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vGlow; varying float vHigh; varying float vUp;').replace('#include <color_fragment>', '#include <color_fragment>\nif (vGlow > 1.9) glowAdd = mix(vec3(1., .72, .40), vec3(1., .87, .66), clamp((vGlow - 2.5) * 2., 0., 1.)) * (vGlow - 2.); else if (vGlow > .01) glowAdd = diffuseColor.rgb * vGlow; else glowAdd = diffuseColor.rgb * vec3(1., .87, .66) * (1. + vGlow) * mix(.5, .17, smoothstep(1., 44., vHigh)) * mix(1., .32, smoothstep(.25, .95, vUp));'); }; return m;
}
/** Light that only shows at night: halos and the beam. */
const glowMat = (vert, frag, extra = {}) => new THREE.ShaderMaterial({ uniforms: { uNight: NIGHT.uNight }, vertexShader: vert, fragmentShader: `uniform float uNight; ${frag}`, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, ...extra });

export function drawSights({ marks, many, put, V, onLand, vary, group, tick, isCity }) {
  const kits = { ...MONUMENTS, ...COUNTRY }, floorOf = { ...MONUMENT_GROUND, ...COUNTRY_GROUND }, own = marks.filter(b => kits[b.kind]); if (!own.length) return; const mat = stone(vary), c = new THREE.Color(), turf = new THREE.Color(0x9ab475), halos = [], hues = [], ground = [], tint = [], at = (b, x, z) => [b.x + Math.cos(b.rot) * x + Math.sin(b.rot) * z, b.y + Math.sin(b.rot) * x - Math.cos(b.rot) * z], face = (...q) => { for (const [p, k] of q) { ground.push(p.x, p.y, p.z); tint.push(k.r, k.g, k.b); } };
  const lawn = { p: [], c: [], ix: [] }; for (const b of own) {
    const town = isCity(b.x, b.y), floor = c.setHex(town ? floorOf[b.kind] : COUNTRY_GROUND[b.kind] || 0x9fae78).clone(), top = b.z + .3, X = b.w / 2, Z = b.d / 2;
    if (town) { // a paved plinth with a kerb of paler stone round it
      const edge = floor.clone().lerp(new THREE.Color(0xffffff), .3), wallc = floor.clone().multiplyScalar(.78), rect = (k, y) => [[-X + k, -Z + k], [X - k, -Z + k], [X - k, Z - k], [-X + k, Z - k]].map(([x, z]) => V(...at(b, x, z), y)), o = rect(0, top), i = rect(.6, top), u = rect(0, b.base - 2); face([i[0], floor], [i[2], floor], [i[1], floor], [i[0], floor], [i[3], floor], [i[2], floor]);
      for (let k = 0; k < 4; k++) { const n = (k + 1) % 4; face([o[k], edge], [i[n], edge], [o[n], edge], [o[k], edge], [i[k], edge], [i[n], edge], [o[k], wallc], [o[n], wallc], [u[n], wallc], [o[k], wallc], [u[n], wallc], [u[k], wallc]); }
    } else { // a lawn with rounded corners that runs out into the meadow
      const R = 7, M = 6, rim = [[1, 1], [-1, 1], [-1, -1], [1, -1]].flatMap(([sx, sz], q) => Array.from({ length: M + 1 }, (_, k) => { const a = (q + k / M) * Math.PI / 2; return [sx * (X - R) + Math.cos(a) * R, sz * (Z - R) + Math.sin(a) * R, Math.cos(a), Math.sin(a)]; }).concat(Array.from({ length: 6 }, (_, k) => { const t = (k + 1) / 7, a = (q + 1) * Math.PI / 2, f = q % 2 ? [sx * (X - R) + Math.cos(a) * R, (Z - R) * sz * (1 - 2 * t)] : [(X - R) * sx * (1 - 2 * t), sz * (Z - R) + Math.sin(a) * R]; return [...f, Math.cos(a), Math.sin(a)]; }))), N = rim.length;
      const first = lawn.p.length / 3, outs = [0, .5, 1.6, 3.4, 5.4, 7.4, 9]; [-1, ...outs].forEach(out => rim.forEach(([x, z, u, v]) => { const [px, py] = out < 0 ? [b.x, b.y] : at(b, x + u * out, z + v * out), e = Math.max(0, out / 9), s = e * e * (3 - 2 * e), q = V(px, py, out <= 0 ? top : top + (onLand(px, py) - .25 - top) * s), k = floor.clone().lerp(turf, s).multiplyScalar(.99 + .02 * Math.sin(px * .4 + Math.sin(py * .3) * 2)); lawn.p.push(q.x, q.y, q.z); lawn.c.push(k.r, k.g, k.b); }));
      for (let q = 0; q < outs.length; q++) for (let k = 0; k < N; k++) { const n = (k + 1) % N, i = first + q * N, j = i + N; if (q) lawn.ix.push(i + k, j + k, j + n, i + k, j + n, i + n); else lawn.ix.push(i + k, j + k, j + n); }
    }
  }
  for (const [p, col, ix] of [[ground, tint], [lawn.p, lawn.c, lawn.ix]]) if (p.length) { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); if (ix) g.setIndex(ix); g.computeVertexNormals(); const m = new THREE.Mesh(g, vary); m.receiveShadow = true; group.add(m); }
  const lampHue = new THREE.Color(0xffd9a0), red = new THREE.Color(0xff3a22), sit = (o, b, y = 0) => { o.position.copy(V(b.x, b.y, b.z + .3 + y)); o.rotation.y = b.rot; group.add(o); return o; }, mesh = (geo, parent, m = mat) => { const o = new THREE.Mesh(geo, m); o.castShadow = true; parent.add(o); return o; };
  for (const kind of new Set(own.map(b => b.kind))) {
    const list = own.filter(b => b.kind === kind), geo = kits[kind](); many(geo, mat, list, (m, b, i) => put(m, i, V(b.x, b.y, b.z + .3), b.rot));
    for (const b of list) for (const [x, y, z, warm] of geo.userData.halo) { const [px, py] = at(b, x, z), q = V(px, py, b.z + .3 + y), h = warm ? lampHue : red; halos.push(q.x, q.y, q.z); hues.push(h.r, h.g, h.b); }
    for (const b of list) {
      if (kind === 'clocktower') { const g = sit(new THREE.Group(), b), hands = DIALS.flatMap(([x, y, z, ry]) => { const f = new THREE.Group(); f.position.set(x, y, z); f.rotation.y = ry; g.add(f); return [[mesh(handKit(2.1, .42), f), 12], [mesh(handKit(3.1, .28), f), 1]]; }); let wait = 0; tick(dt => { if ((wait -= dt) > 0) return; wait = 5; const d = new Date(), h = d.getHours() % 12 + d.getMinutes() / 60; for (const [m, k] of hands) m.rotation.z = -(k === 12 ? h / 12 : h % 1) * Math.PI * 2; }); }
      if (kind === 'observatory') { const g = sit(new THREE.Group(), b); DOMES.forEach(([x, y, z, r], i) => { const m = mesh(domeKit(r), g); m.position.set(x, y, z); m.rotation.y = i * 2 + b.seed * 6; let t = i * 9, go = 0; tick(dt => { t += dt; if (t % 26 < 9) go = Math.min(1, go + dt * .5); else go = Math.max(0, go - dt * .5); m.rotation.y += dt * .11 * go * (i % 2 ? -1 : 1); }); }); }
      if (kind === 'lighthouse') { const g = sit(new THREE.Group(), b), beam = new THREE.Mesh(new THREE.ConeGeometry(6.5, 150, 20, 1, true).translate(0, -75, 0).rotateZ(Math.PI / 2).toNonIndexed(), glowMat('varying float d; void main() { d = clamp(1. - abs(position.x) / 150., 0., 1.); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }', 'varying float d; void main() { gl_FragColor = vec4(1., .93, .74, uNight * .24 * d * d); }', { side: THREE.DoubleSide })), two = beam.clone(); two.rotation.y = Math.PI; g.add(beam, two); g.position.y += LANTERN[1]; g.position.add(new THREE.Vector3(LANTERN[0], 0, LANTERN[2]).applyAxisAngle(new THREE.Vector3(0, 1, 0), b.rot)); tick(dt => { g.rotation.y += dt * .55; }); }
    }
  }
  if (halos.length) { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(halos, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(hues, 3)); group.add(new THREE.Points(g, glowMat('attribute vec3 color; varying vec3 k; void main() { k = color; vec4 p = modelViewMatrix * vec4(position, 1.); gl_Position = projectionMatrix * p; gl_PointSize = clamp(2600. / -p.z, 3., 90.); }', 'varying vec3 k; void main() { float d = length(gl_PointCoord - .5) * 2.; if (uNight < .01 || d > 1.) discard; gl_FragColor = vec4(k, uNight * (.75 * exp(-d * d * 14.) + .35 * (1. - d) * (1. - d))); }'))); }
}
