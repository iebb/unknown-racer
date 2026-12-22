// Stands the big sights on their plots: ground that meets the land around it, one batch per kind, light after dark, and the few things
// that move: a lighthouse beam, clock hands, the domes of an observatory.
import * as THREE from 'three';
import { merge } from './props.js';
import { NIGHT } from './night.js';
import { MONUMENTS, MONUMENT_GROUND } from './monuments.js';
import { COUNTRY, COUNTRY_GROUND, DOMES, domeKit, LANTERN } from './countrysights.js';
import { DIALS, handKit } from './monuments.js';

/** What they are made of: floodlit from below, windows lit from inside. `glow` comes from finish() in sightkit.js. */
function stone(vary) {
  const m = vary.clone(); m.customProgramCacheKey = () => 'sights'; m.onBeforeCompile = s => {
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute float glow; varying float vGlow; varying float vHigh;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvGlow = glow; vHigh = position.y;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vGlow; varying float vHigh;').replace('#include <color_fragment>', '#include <color_fragment>\nif (vGlow > 1.9) glowAdd = mix(vec3(1., .72, .40), vec3(1., .87, .66), clamp((vGlow - 2.5) * 2., 0., 1.)) * (vGlow - 2.); else if (vGlow > .01) glowAdd = diffuseColor.rgb * vGlow; else glowAdd = diffuseColor.rgb * vec3(1., .87, .66) * (1. + vGlow) * mix(.58, .24, smoothstep(2., 46., vHigh));'); }; return m;
}
/** Light that only shows at night: halos and the beam. */
const glowMat = (vert, frag, extra = {}) => new THREE.ShaderMaterial({ uniforms: { uNight: NIGHT.uNight }, vertexShader: vert, fragmentShader: `uniform float uNight; ${frag}`, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, ...extra });

export function drawSights({ marks, many, put, V, onLand, vary, group, tick, isCity }) {
  const kits = { ...MONUMENTS, ...COUNTRY }, floorOf = { ...MONUMENT_GROUND, ...COUNTRY_GROUND }, own = marks.filter(b => kits[b.kind]); if (!own.length) return; const mat = stone(vary), c = new THREE.Color(), turf = new THREE.Color(0x9ab475), halos = [], hues = [], ground = [], tint = [], at = (b, x, z) => [b.x + Math.cos(b.rot) * x + Math.sin(b.rot) * z, b.y + Math.sin(b.rot) * x - Math.cos(b.rot) * z], face = (...q) => { for (const [p, k] of q) { ground.push(p.x, p.y, p.z); tint.push(k.r, k.g, k.b); } };
  for (const b of own) {
    const floor = c.setHex(floorOf[b.kind]).clone(), top = b.z + .3, X = b.w / 2, Z = b.d / 2;
    if (isCity(b.x, b.y)) { // a paved plinth with a kerb of paler stone round it
      const edge = floor.clone().lerp(new THREE.Color(0xffffff), .3), wallc = floor.clone().multiplyScalar(.78), rect = (k, y) => [[-X + k, -Z + k], [X - k, -Z + k], [X - k, Z - k], [-X + k, Z - k]].map(([x, z]) => V(...at(b, x, z), y)), o = rect(0, top), i = rect(.6, top), u = rect(0, b.base - 2); face([i[0], floor], [i[2], floor], [i[1], floor], [i[0], floor], [i[3], floor], [i[2], floor]);
      for (let k = 0; k < 4; k++) { const n = (k + 1) % 4; face([o[k], edge], [i[n], edge], [o[n], edge], [o[k], edge], [i[k], edge], [i[n], edge], [o[k], wallc], [o[n], wallc], [u[n], wallc], [o[k], wallc], [u[n], wallc], [u[k], wallc]); }
    } else { // a lawn with rounded corners that runs out into the meadow
      const N = 52, R = 7, rim = k => { const a = (k % N) / N * Math.PI * 2 + .001, q = Math.floor(a / (Math.PI / 2)), sx = q === 0 || q === 3 ? 1 : -1, sz = q < 2 ? 1 : -1, t = (a % (Math.PI / 2)) / (Math.PI / 2), f = t * 3, up = q % 2 === 0; const run = up ? [[X, Z * 0], [X, Z - R], [X - R, Z], [0, Z]] : [[0, Z], [X - R, Z], [X, Z - R], [X, 0]], j = Math.min(2, Math.floor(f)), g = f - j; let x = run[j][0] + (run[j + 1][0] - run[j][0]) * g, z = run[j][1] + (run[j + 1][1] - run[j][1]) * g; if (j === 1) { const th = (up ? g : 1 - g) * Math.PI / 2; x = X - R + R * Math.cos(th); z = Z - R + R * Math.sin(th); } return [x * sx, z * sz, Math.sign(x * sx) * (Math.abs(x) > X - R - .01 ? 1 : 0), Math.sign(z * sz) * (Math.abs(z) > Z - R - .01 ? 1 : 0)]; };
      const rings = [.02, .3, .55, .78, 1, 1.6, 3.6, 6, 8.5].map(q => Array.from({ length: N }, (_, k) => { const [x, z, u, v] = rim(k), l = Math.hypot(u, v) || 1, out = Math.max(0, q - 1), [px, py] = q <= 1 ? at(b, x * q, z * q) : at(b, x + u / l * out, z + v / l * out), g = onLand(px, py), e = out / 7.5, s = e * e * (3 - 2 * e), y = q <= 1 ? top : top + (g - .22 - top) * s; return [V(px, py, y), floor.clone().lerp(turf, s).multiplyScalar(.96 + .08 * Math.sin(px * .9 + Math.sin(py * .7) * 2))]; }));
      for (let q = 1; q < rings.length; q++) for (let k = 0; k < N; k++) { const n = (k + 1) % N; face(rings[q - 1][k], rings[q][k], rings[q][n], rings[q - 1][k], rings[q][n], rings[q - 1][n]); }
    }
  }
  { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(ground, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(tint, 3)); g.computeVertexNormals(); const m = new THREE.Mesh(g, vary); m.receiveShadow = true; group.add(m); }
  const lampHue = new THREE.Color(0xffd9a0), red = new THREE.Color(0xff3a22), sit = (o, b, y = 0) => { o.position.copy(V(b.x, b.y, b.z + .3 + y)); o.rotation.y = b.rot; group.add(o); return o; }, mesh = (geo, parent, m = mat) => { const o = new THREE.Mesh(geo, m); o.castShadow = true; parent.add(o); return o; };
  for (const kind of new Set(own.map(b => b.kind))) {
    const list = own.filter(b => b.kind === kind), geo = kits[kind](); many(geo, mat, list, (m, b, i) => put(m, i, V(b.x, b.y, b.z + .3), b.rot));
    for (const b of list) for (const [x, y, z, warm] of geo.userData.halo) { const [px, py] = at(b, x, z), q = V(px, py, b.z + .3 + y), h = warm ? lampHue : red; halos.push(q.x, q.y, q.z); hues.push(h.r, h.g, h.b); }
    for (const b of list) {
      if (kind === 'clocktower') { const g = sit(new THREE.Group(), b), hands = DIALS.flatMap(([x, y, z, ry]) => { const f = new THREE.Group(); f.position.set(x, y, z); f.rotation.y = ry; g.add(f); return [[mesh(handKit(2.1, .42), f), 12], [mesh(handKit(3.1, .28), f), 1]]; }); let wait = 0; tick(dt => { if ((wait -= dt) > 0) return; wait = 5; const d = new Date(), h = d.getHours() % 12 + d.getMinutes() / 60; for (const [m, k] of hands) m.rotation.z = -(k === 12 ? h / 12 : h % 1) * Math.PI * 2; }); }
      if (kind === 'observatory') { const g = sit(new THREE.Group(), b); DOMES.forEach(([x, y, z, r], i) => { const m = mesh(domeKit(r), g); m.position.set(x, y, z); m.rotation.y = i * 2 + b.seed * 6; let t = i * 9, go = 0; tick(dt => { t += dt; if (t % 26 < 9) go = Math.min(1, go + dt * .5); else go = Math.max(0, go - dt * .5); m.rotation.y += dt * .11 * go * (i % 2 ? -1 : 1); }); }); }
      if (kind === 'lighthouse') { const g = sit(new THREE.Group(), b), beam = new THREE.Mesh(new THREE.ConeGeometry(9, 150, 20, 1, true).translate(0, -75, 0).rotateZ(Math.PI / 2).toNonIndexed(), glowMat('varying float d; void main() { d = clamp(1. - abs(position.x) / 150., 0., 1.); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }', 'varying float d; void main() { gl_FragColor = vec4(1., .93, .74, uNight * .30 * d * d); }', { side: THREE.DoubleSide })), two = beam.clone(); two.rotation.y = Math.PI; g.add(beam, two); g.position.y += LANTERN[1]; g.position.add(new THREE.Vector3(LANTERN[0], 0, LANTERN[2]).applyAxisAngle(new THREE.Vector3(0, 1, 0), b.rot)); tick(dt => { g.rotation.y += dt * .55; }); }
    }
  }
  if (halos.length) { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(halos, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(hues, 3)); group.add(new THREE.Points(g, glowMat('attribute vec3 color; varying vec3 k; void main() { k = color; vec4 p = modelViewMatrix * vec4(position, 1.); gl_Position = projectionMatrix * p; gl_PointSize = clamp(2600. / -p.z, 3., 90.); }', 'varying vec3 k; void main() { float d = length(gl_PointCoord - .5) * 2.; if (uNight < .01 || d > 1.) discard; gl_FragColor = vec4(k, uNight * (.75 * exp(-d * d * 14.) + .35 * (1. - d) * (1. - d))); }'))); }
}
