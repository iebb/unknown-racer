// Draws the pit crews at work: people with moving arms and legs, wheels, wheel guns on hoses from a gantry over the box, jacks, a new nose, the light
// that lets the car go, sparks. pitcrew.js decides where everything is. Every kind of part is one instanced mesh, for all crews together.
//
//   const crew = createPitwork(scene, wheels, body);      // the four wheel meshes of the car model and the geometry of its body, which the spare nose is cut from
//   crew.mine();                                          // the player's own crew, for the camera (pitcam.js)
//   crew.update(c, dt, cars, camera);                     // once per frame; pose(car) tells whoever draws the car how high it stands and what has been taken off
import * as THREE from 'three';
import { merge } from './props.js';
import { NIGHT, nightify } from './night.js';
import { groundAt } from './scene.js';
import { bayAt } from './drive.js';
import { createCrew, J, WHEEL } from './pitcrew.js';
export { pose } from './pitcrew.js';

const TEAMS = 5, HEADS = 23, FAR = 260, BOXES = 14, HOSE = 7, SPARKS = 90, HIGH = 3.56, B = (x, y, z) => new THREE.BoxGeometry(x, y, z), tube = (a, b, h, n = 10) => new THREE.CylinderGeometry(a, b, h, n), ball = (r, n = 12) => new THREE.SphereGeometry(r, n, Math.ceil(n * .7)), both = f => [1, -1].flatMap(f);
const RED = { a: 0xe23a0f, b: 0xf6f6f2 }, SUIT = 0xffffff, TRIM = 0xff00ff, INK = 0x14191a, GREY = 0x59646a, STEEL = 0x9aa3a4;      // pure white takes the first colour of the team, magenta the second
/** A limb: rings of a radius at a height, a little deeper or flatter than round. */
const limb = (rings, deep = 1, wide = 1, n = 10) => new THREE.LatheGeometry(rings.map(q => new THREE.Vector2(...q)), n).scale(deep, 1, wide);
const cut = (pts, w) => { const s = new THREE.Shape(); pts.forEach(([x, y], i) => (i ? s.lineTo(x, y) : s.moveTo(x, y))); return new THREE.ExtrudeGeometry(s, { depth: w, bevelEnabled: false }).translate(0, 0, -w / 2); };

// Each part hangs from the joint at its upper end, except the body, which stands on the hips. +x is forward, +y up, +z to the right.
const bodyKit = () => merge([[limb([[0, -.12], [.09, -.11], [.145, -.04], [.15, .05], [.132, .14], [.15, .27], [.168, .38], [.15, .455], [.09, .5], [0, .52]], .8, 1.14, 16), SUIT], [limb([[.151, .045], [.156, .05], [.153, .095], [.146, .1]], .82, 1.15, 16), INK], [limb([[.163, .315], [.169, .32], [.176, .365], [.17, .37]], .815, 1.15, 16), TRIM], ...both(s => [[ball(.078), SUIT, 0, .445, s * .165]]), [B(.02, .075, .2), TRIM, -.125, .2, 0], [B(.05, .09, .06), INK, -.12, .07, .1], [tube(.05, .062, .1), INK, 0, .53, 0]]);
const headKit = () => merge([[ball(.142, 18).scale(1.1, 1.04, .96), SUIT, .012, .2, 0], [new THREE.SphereGeometry(.146, 18, 6, Math.PI * .64, Math.PI * .72, 1.18, .52).scale(1.1, 1.04, .97), INK, .012, .2, 0], [new THREE.SphereGeometry(.1445, 6, 14, 0, Math.PI, 0, Math.PI).rotateX(-Math.PI / 2).scale(1.1, 1.04, .24), TRIM, .012, .2, 0], [B(.09, .055, .15), SUIT, .1, .115, 0], [B(.02, .02, .08), INK, .147, .115, 0], ...both(s => [[tube(.035, .035, .015, 10).rotateX(Math.PI / 2), INK, .03, .185, s * .136]])]);
const upperKit = () => merge([[limb([[0, .06], [.05, .045], [.064, 0], [.058, -.12], [.05, -.25], [.047, -.3], [0, -.33]]), SUIT], [limb([[.0605, -.1], [.064, -.105], [.062, -.14], [.0575, -.145]]), TRIM]]);
const foreKit = () => merge([[limb([[0, .045], [.045, .02], [.05, -.03], [.043, -.16], [.039, -.22], [0, -.23]]), SUIT], [limb([[.041, -.185], [.049, -.19], [.046, -.235], [.034, -.25]]), INK], [ball(.045).scale(.62, 1.15, 1), INK, .004, -.278, 0], [B(.045, .062, .078), INK, .012, -.308, 0], [B(.03, .07, .024), INK, .03, -.262, -.036]]);
const thighKit = () => merge([[limb([[0, .09], [.07, .07], [.092, 0], [.084, -.16], [.066, -.36], [.06, -.43], [0, -.47]], 1.02, .96, 12), SUIT], [B(.012, .3, .03), TRIM, 0, -.2, .083, .06], [B(.012, .3, .03), TRIM, 0, -.2, -.083, -.06]]);
const shinKit = () => merge([[limb([[0, .06], [.05, .045], [.063, 0], [.066, -.1], [.053, -.27], [.047, -.38], [0, -.4]], 1.04, .96, 12), SUIT], [ball(.052).scale(.55, 1.25, 1), INK, .042, -.005, 0]]);
const bootKit = () => merge([[cut([[-.075, -.07], [.19, -.07], [.192, -.045], [.12, -.015], [.055, .03], [.045, .075], [-.055, .075], [-.066, 0]], .092), INK], [cut([[-.08, -.085], [.196, -.085], [.196, -.068], [-.08, -.068]], .1), 0xe9ebe6]]);
/** A wheel gun: the end of its socket is the origin, and it points along +x. The socket turns, so it is a part of its own. */
const gunKit = () => merge([[tube(.046, .052, .2, 12).rotateZ(Math.PI / 2), STEEL, -.17, 0, 0], [tube(.058, .058, .14, 12).rotateZ(Math.PI / 2), INK, -.33, 0, 0], [tube(.059, .059, .025, 12).rotateZ(Math.PI / 2), TRIM, -.285, 0, 0], [B(.06, .15, .045), INK, -.4, -.1, 0, 0, 0, -.18], [B(.03, .05, .03), GREY, -.352, -.07, 0], [tube(.02, .02, .05, 8), STEEL, -.415, -.19, 0]]);
const socketKit = () => merge([[tube(.034, .034, .09, 6).rotateZ(Math.PI / 2), STEEL, -.045, 0, 0], [B(.05, .02, .078), 0xf0c52b, -.04, 0, 0], [tube(.04, .04, .02, 12).rotateZ(Math.PI / 2), GREY, -.085, 0, 0]]);
/** A quick-lift jack stands on its axle: the plate that goes under the car lies towards -x, the handle is a part of its own because it folds. */
const jackKit = () => merge([[B(.17, .03, .36), 0xe8671b, -.4, .012, 0], ...both(s => [[B(.42, .045, .04), 0x30383b, -.2, -.005, s * .12], [tube(.085, .085, .045, 14).rotateX(Math.PI / 2), INK, 0, 0, s * .2], [tube(.05, .05, .05, 10).rotateX(Math.PI / 2), 0xf0c52b, 0, 0, s * .2]]), [tube(.02, .02, .4, 8).rotateX(Math.PI / 2), STEEL]]);
const handleKit = () => merge([[tube(.021, .025, 1.25, 8).rotateZ(-Math.PI / 2), 0xf0c52b, .625, 0, 0], [tube(.019, .019, .46, 8).rotateX(Math.PI / 2), INK, 1.25, 0, 0], ...both(s => [[B(.3, .025, .025), 0xf0c52b, .14, .005, s * .06, 0, s * .38]])]);
/** The gantry over a box, held by the garage: hoses and the light hang from it. High enough for the camera behind a car to go under it. The garage is towards -z; it is the same seen from either end. */
const gantryKit = () => merge([...both(s => [[B(6.9, .07, .07), 0xdfe4e0, 0, HIGH, s * 1.45], [B(.07, .1, 5), 0xdfe4e0, s * 2.6, HIGH + .08, -.55], [B(.05, .05, 2.9), 0xdfe4e0, s * 3.36, HIGH, 0], [B(.035, .035, 2.42), GREY, s * 2.6, HIGH + .45, -1.85, .32]]), ...[1.85, -1.72, -1.85, 1.72].flatMap(x => both(s => [[tube(.07, .07, .05, 12), INK, x, HIGH - .055, s * 1.45]]))]);
const lampKit = () => merge([[B(.14, .52, .3), INK, 0, 2.27, 0], [B(.03, HIGH - 2.5, .03), GREY, 0, HIGH / 2 + 1.25, 0], ...both(s => [2.39, 2.15].map(y => [new THREE.TorusGeometry(.092, .014, 6, 16).rotateY(Math.PI / 2), GREY, s * .072, y, 0]))]), bulbKit = y => merge(both(s => [[new THREE.CircleGeometry(.088, 18).rotateY(s * Math.PI / 2), SUIT, s * .074, y, 0]]));
/** Painted on the ground: where the front wheels stop. */
const marksKit = () => merge(both(s => [[B(.09, .004, .62), 0xf6f7f2, 2.33, 0, s * .84], [B(.7, .004, .07), 0xf6f7f2, 2.02, 0, s * 1.13], [B(.09, .004, .62), 0xf6f7f2, -2.2, 0, s * .84]]));
/** The nose with the front wing, cut off the body of the car where the crew takes it off. Its paint is that of the team. */
function noseKit(body) {
  const { position: p, normal: n, color: c } = body.attributes, red = new THREE.Color(0xd92f0a), white = new THREE.Color(0xf6f6f2), keep = [], is = (i, k) => Math.abs(c.getX(i) - k.r) + Math.abs(c.getY(i) - k.g) + Math.abs(c.getZ(i) - k.b) < .004; for (let i = 0; i < p.count; i += 3) if (p.getX(i) > 2.19 && p.getX(i + 1) > 2.19 && p.getX(i + 2) > 2.19) keep.push(i, i + 1, i + 2);
  const g = new THREE.BufferGeometry(), take = (a, f) => new THREE.Float32BufferAttribute(keep.flatMap(i => f(a, i)), 3), xyz = (a, i) => [a.getX(i), a.getY(i), a.getZ(i)]; g.setAttribute('position', take(p, (a, i) => [a.getX(i) - 2.6, a.getY(i), a.getZ(i)])); g.setAttribute('normal', take(n, xyz)); g.setAttribute('color', take(c, (a, i) => (is(i, red) ? [1, 1, 1] : is(i, white) ? [1, 0, 1] : xyz(a, i))));
  const cap = merge([[new THREE.CircleGeometry(1, 20).rotateY(-Math.PI / 2).scale(1, .098, .168), INK, -.39, .33, 0], [tube(.012, .012, .09, 6).rotateZ(Math.PI / 2), STEEL, -.42, .38, .11], [tube(.012, .012, .09, 6).rotateZ(Math.PI / 2), STEEL, -.42, .38, -.11], [tube(.012, .012, .09, 6).rotateZ(Math.PI / 2), STEEL, -.42, .27, .09], [tube(.012, .012, .09, 6).rotateZ(Math.PI / 2), STEEL, -.42, .27, -.09]]);
  for (const k of ['position', 'normal', 'color']) { const a = g.attributes[k].array, b = cap.attributes[k].array, all = new Float32Array(a.length + b.length); all.set(a); all.set(b, a.length); g.setAttribute(k, new THREE.BufferAttribute(all, 3)); } return g;
}
const blob = () => { const el = document.createElement('canvas'); el.width = el.height = 64; const g = el.getContext('2d'), f = g.createRadialGradient(32, 32, 2, 32, 32, 31); f.addColorStop(0, 'rgba(255,255,255,1)'); f.addColorStop(.45, 'rgba(255,255,255,.55)'); f.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = f; g.fillRect(0, 0, 64, 64); return new THREE.CanvasTexture(el); };

export function createPitwork(scene, wheels, body) {
  const group = new THREE.Group(), tint = new THREE.Color(), crews = [], shown = [], meshes = [], boxes = [];
  /** Materials whose white and magenta parts take the two colours of a team. The floodlights of night.js come from nowhere in particular, so at night the upper sides are made lighter than the lower ones. */
  const team = mat => { mat.onBeforeCompile = s => { s.uniforms.uNight = NIGHT.uNight; s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec3 trim; uniform float uNight;').replace('#include <color_vertex>', '#include <color_vertex>\nvColor.rgb = color.g > .999 && color.r > .999 && color.b > .999 ? instanceColor : color.r > .999 && color.g < .001 && color.b > .999 ? trim : color; vColor.rgb *= 1. - uNight * (.62 - .52 * smoothstep(-.9, 1., dot(normalize(mat3(modelMatrix) * mat3(instanceMatrix) * normal), vec3(.3, .86, .41))));'); }; mat.customProgramCacheKey = () => 'pitcrew'; return mat; };
  const many = (geo, mat, count, look = false) => { const m = new THREE.InstancedMesh(geo, mat, count); m.count = 0; m.frustumCulled = false; m.instanceMatrix.setUsage(THREE.DynamicDrawUsage); if (look) { m.setColorAt(0, tint.setHex(0xffffff)); m.trim = new THREE.InstancedBufferAttribute(new Float32Array(count * 3), 3); geo.setAttribute('trim', m.trim); } m.n = 0; group.add(m); meshes.push(m); return m; };
  const cloth = team(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .72 })), gloss = team(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .3 })), plain = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .5 }), P = TEAMS * HEADS;
  const torso = many(bodyKit(), cloth, P, true), head = many(headKit(), gloss, P, true), upper = many(upperKit(), cloth, P * 2, true), fore = many(foreKit(), cloth, P * 2, true), thigh = many(thighKit(), cloth, P * 2, true), shin = many(shinKit(), cloth, P * 2, true), boot = many(bootKit(), plain, P * 2);
  const gun = many(gunKit(), gloss, BOXES * 4, true), socket = many(socketKit(), plain, BOXES * 4), hose = many(tube(.015, .015, 1, 6).translate(0, .5, 0), new THREE.MeshStandardMaterial({ color: 0x262d2f, roughness: .6 }), BOXES * 4 * HOSE), jack = many(jackKit(), plain, TEAMS * 2), handle = many(handleKit(), plain, TEAMS * 2), nose = many(noseKit(body), gloss, TEAMS * 2, true), tyres = [wheels[0], wheels[2]].map(w => { const m = many(w.geometry.clone(), w.material, TEAMS * 8); m.setColorAt(0, tint.setHex(0xffffff)); return m; });
  const gantry = many(gantryKit(), plain, BOXES), lamp = many(lampKit(), plain, BOXES), bulbs = [2.39, 2.15].map(y => { const m = many(bulbKit(y), new THREE.MeshBasicMaterial({ color: 0xffffff }), BOXES); m.setColorAt(0, tint.setHex(0)); return m; }), marks = many(marksKit(), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .9, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }), BOXES);
  const shade = many(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0x0c1412, map: blob(), transparent: true, opacity: .5, depthWrite: false }), P * 2), spark = many(B(1, .012, .012), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }), SPARKS); spark.setColorAt(0, tint.setHex(0xffffff)); shade.renderOrder = 1;
  const fly = new Float32Array(SPARKS * 7); let next = 0, of = null, spin = 0, sign = 0;      // sparks: place, speed and seconds left
  nightify(group); group.visible = false; scene.add(group);

  // ---- one crew's own axes: u forward, l left, z up, put into the world without making any objects
  let co = 1, si = 0, ox = 0, oy = 0, land = null; const high = u => { const f = Math.max(0, Math.min(7.999, (u + 8) / 2)), i = Math.floor(f); return land[i] + (land[i + 1] - land[i]) * (f - i); };
  const lay = (c, i, x, y, h) => { const a = new Float32Array(9); for (let k = 0; k < 9; k++) { const u = k * 2 - 8; a[k] = groundAt(c, i, x + Math.cos(h) * u, y + Math.sin(h) * u); } return a; };
  const frame = (x, y, h, g) => { co = Math.cos(h); si = Math.sin(h); ox = x; oy = y; land = g; };
  /** The next instance of m at (u, l, z), its axes X forward and Y up given in the crew's directions; sx and sy stretch it along them. */
  function put(m, u, l, z, xu, xl, xz, yu, yl, yz, sx = 1, sy = 1, sz = 1) {
    const a = m.instanceMatrix.array, e = m.n++ * 16, zu = xl * yz - xz * yl, zl = xz * yu - xu * yz, zz = xu * yl - xl * yu;
    a[e] = (co * xu - si * xl) * sx; a[e + 1] = xz * sx; a[e + 2] = -(si * xu + co * xl) * sx; a[e + 3] = 0; a[e + 4] = (co * yu - si * yl) * sy; a[e + 5] = yz * sy; a[e + 6] = -(si * yu + co * yl) * sy; a[e + 7] = 0; a[e + 8] = (co * zu - si * zl) * sz; a[e + 9] = zz * sz; a[e + 10] = -(si * zu + co * zl) * sz; a[e + 11] = 0;
    a[e + 12] = ox + co * u - si * l; a[e + 13] = high(u) + z; a[e + 14] = -(oy + si * u + co * l); a[e + 15] = 1;
  }
  /** A part between two joints, hanging from the first (or standing on it), its front turned towards (fu, fl, fz). */
  function bone(m, A, i, k, fu, fl, fz, stand = false) {
    let yu = A[i] - A[k], yl = A[i + 1] - A[k + 1], yz = A[i + 2] - A[k + 2]; const n = (stand ? -1 : 1) / (Math.hypot(yu, yl, yz) || 1); yu *= n; yl *= n; yz *= n; const d = fu * yu + fl * yl + fz * yz; fu -= yu * d; fl -= yl * d; fz -= yz * d; const f = 1 / (Math.hypot(fu, fl, fz) || 1); put(m, A[i], A[i + 1], A[i + 2], fu * f, fl * f, fz * f, yu, yl, yz);
  }
  const level = (m, u, l, z, yaw, tilt = 0, s = 1) => { const a = Math.cos(yaw), b = Math.sin(yaw), t = Math.cos(tilt), v = Math.sin(tilt); put(m, u, l, z, a * t, b * t, v, -a * v, -b * v, t, s, s, s); };

  function person(p, outside) {
    const A = p.J, a = Math.cos(p.h), b = Math.sin(p.h); bone(torso, A, J.hip, J.chest, Math.cos(p.yaw), Math.sin(p.yaw), 0, true);
    const y = p.h + p.eye[0], t = p.eye[1], ha = Math.cos(y), hb = Math.sin(y), hc = Math.cos(t), hs = Math.sin(t), off = .035; put(head, A[3] + (A[3] - A[0]) * off, A[4] + (A[4] - A[1]) * off, A[5] + (A[5] - A[2]) * off, ha * hc, hb * hc, hs, -ha * hs, -hb * hs, hc);
    for (let k = 0; k < 2; k++) { const i = k * 3, S = J.shoulder + i, E = J.elbow + i, H = J.hand + i, L = J.leg + i, K = J.knee + i, N = J.ankle + i; bone(upper, A, S, E, a, b, .3); bone(fore, A, E, H, a, b, .6); bone(thigh, A, L, K, a, b, .01); bone(shin, A, K, N, a, b, .01); level(boot, A[N], A[N + 1], A[N + 2], p.feet[i ? 2 : 0], -p.feet[i ? 3 : 1]); }
    if (outside) put(shade, (A[J.ankle] + A[J.ankle + 3]) / 2, (A[J.ankle + 1] + A[J.ankle + 4]) / 2, .012, a, b, 0, 0, 0, 1, 1.05, 1, .8);
  }
  /** Four guns on their hoses, the gantry and the light over one box. q: the crew there, if anybody is drawn. */
  const idle = { u: 0, l: 0, z: 1.62, ay: 0, az: -1, held: 0, hot: false };
  function rig(b, q) {
    const g = b.bay.side; level(gantry, 0, 0, 0, g > 0 ? 0 : Math.PI); level(lamp, 3.36, g * .8, 0, 0); level(marks, 0, 0, .003, 0); const on = q ? q.light : 0; for (const k of [0, 1]) { level(bulbs[k], 3.36, g * .8, 0, 0); bulbs[k].setColorAt(bulbs[k].n - 1, tint.setHex(k ? (on === 2 ? 0x2bff7e : 0x0b2e1a) : on === 1 ? 0xff2a14 : 0x3a100b)); }
    for (let i = 0; i < 4; i++) { const [wu, s] = WHEEL[i], o = q ? q.guns[i] : idle; if (!q) { idle.u = wu; idle.l = s * 1.72; } const n = Math.hypot(o.ay, o.az) || 1, ay = o.ay / n, az = o.az / n, back = Math.abs(ay) < .05; paint(gun, gun.n, 1, q?.look); const shake = o.hot ? Math.sin(spin * 7 + i) * .004 : 0, up = back ? 0 : Math.sqrt(1 - az * az) || 1;
      // the handle hangs down from the gun; on the hook it points away from the car
      const yl = back ? s : -az * Math.sign(ay), yz = back ? 0 : Math.abs(ay); put(gun, o.u + shake, o.l, o.z + shake, 0, ay, az, 0, yl, yz); const t = o.hot ? spin + i : i, c2 = Math.cos(t), s2 = Math.sin(t), side = ay * yz - az * yl; put(socket, o.u + shake, o.l, o.z + shake, 0, ay, az, side * s2, yl * c2, yz * c2);
      // the hose: out of the handle, round behind, up to the gantry
      const h0u = o.u, h0l = o.l - ay * .415 - yl * .2, h0z = o.z - az * .415 - yz * .2, h2l = s * 1.45, e = o.held, m = up * e, mu = wu + (i < 2 ? -.42 : .42) * m, ml = (h0l + h2l) / 2 * (1 - m) + s * 2.05 * m, mz = (h0z + HIGH) / 2 * (1 - m) + .5 * m; let pu = h0u, pl = h0l, pz = h0z;
      for (let k = 1; k <= HOSE; k++) { const f = k / HOSE, r = 1 - f, x = r * r * h0u + 2 * r * f * mu + f * f * wu, y = r * r * h0l + 2 * r * f * ml + f * f * h2l, z = r * r * h0z + 2 * r * f * mz + f * f * (HIGH - .08), du = x - pu, dl = y - pl, dz = z - pz, d = Math.hypot(du, dl, dz) || 1, a = Math.hypot(du, dl) / d, q1 = a > .01 ? dl / d / a : 1, q2 = a > .01 ? -du / d / a : 0; put(hose, pu, pl, pz, q1, q2, 0, du / d, dl / d, dz / d, 1, d * 1.04, 1); pu = x; pl = y; pz = z; } }
  }
  function crew(q) {
    q.heads = 0; for (const p of q.team) { if (p.l * q.g > q.bay.door + 2.2) continue; q.heads++; person(p, p.l * q.g < q.bay.door); }
    const wheel = (o, i, old) => { if (!o.on || o.l * q.g > q.bay.door + 2) return; const m = tyres[i < 2 ? 0 : 1]; level(m, o.u, o.l, o.z, o.yaw); m.setColorAt(m.n - 1, tint.setHex(old ? 0x8d8578 : 0xffffff)); put(shade, o.u, o.l, .011, Math.cos(o.yaw), Math.sin(o.yaw), 0, 0, 0, 1, .75, 1, .45); }; for (let i = 0; i < 4; i++) { wheel(q.old[i], i, true); wheel(q.fresh[i], i, false); }
    for (const o of q.jacks) if (o.on && o.l * q.g < q.bay.door + 1.5) { const u = o.u + Math.cos(o.yaw) * .4, l = o.l + Math.sin(o.yaw) * .4; level(jack, u, l, .09, o.yaw, -o.tilt); level(handle, u, l, .09, o.yaw, o.arm); }
    for (const o of q.noses) if (o.on && o.l * q.g < q.bay.door + 2) { level(nose, o.u, o.l, o.z, 0); paint(nose, nose.n - 1, 1, q.look); }
  }

  function burn(dt) {
    for (const q of shown) { let any = false; for (const o of q.guns) any ||= o.hot; if (!any) continue; frame(q.x, q.y, q.h, q.land); for (const o of q.guns) if (o.hot && Math.random() < dt * 70) { const e = next++ % SPARKS * 7, s = Math.sign(o.l), a = Math.random() * 6.28, v = 1 + Math.random() * 2.4, du = Math.cos(a) * v, dl = s * (.4 + Math.random() * 1.2); fly[e] = ox + co * o.u - si * (o.l - s * .03); fly[e + 1] = high(o.u) + o.z; fly[e + 2] = -(oy + si * o.u + co * (o.l - s * .03)); fly[e + 3] = co * du - si * dl; fly[e + 4] = Math.sin(a) * v + .6; fly[e + 5] = -(si * du + co * dl); fly[e + 6] = .12 + Math.random() * .26; } }
    const A = spark.instanceMatrix.array; for (let i = 0; i < SPARKS; i++) { const e = i * 7; if (fly[e + 6] <= 0) continue; fly[e + 6] -= dt; fly[e + 4] -= 9.8 * dt; for (let k = 0; k < 3; k++) fly[e + k] += fly[e + 3 + k] * dt; const x = fly[e + 3], y = fly[e + 4], z = fly[e + 5], n = Math.hypot(x, y, z) || 1, b = Math.hypot(x, z) || 1, m = spark.n++ * 16, s = .018 * n + .02;
      A[m] = x / n * s; A[m + 1] = y / n * s; A[m + 2] = z / n * s; A[m + 3] = 0; A[m + 4] = -x * y / (n * b); A[m + 5] = b / n; A[m + 6] = -z * y / (n * b); A[m + 7] = 0; A[m + 8] = -z / b; A[m + 9] = 0; A[m + 10] = x / b; A[m + 11] = 0; A[m + 12] = fly[e]; A[m + 13] = fly[e + 1]; A[m + 14] = fly[e + 2]; A[m + 15] = 1; const f = Math.min(1, fly[e + 6] * 6); spark.setColorAt(spark.n - 1, tint.setRGB(1.6 * f, .95 * f * f, .35 * f * f)); }
  }
  /** The two colours of a team for the next `many` instances of m. */
  const paint = (m, i, many, look) => { const { array: a } = m.instanceColor, { array: t } = m.trim; tint.setHex(look?.a ?? 0x59646a); const { r, g, b } = tint; tint.setHex(look?.b ?? 0xf0c52b); for (let e = i * 3; e < (i + many) * 3; e += 3) { a[e] = r; a[e + 1] = g; a[e + 2] = b; t[e] = tint.r; t[e + 1] = tint.g; t[e + 2] = tint.b; } m.instanceColor.needsUpdate = m.trim.needsUpdate = true; };
  /** Everybody in the colours of the team: only written again when other people are drawn than last time. */
  function dress() {
    let now = 7; for (const q of shown) now = (now * 31 + q.id * 64 + q.heads) % 1e9; if (now === sign) return; sign = now; let i = 0; for (const q of shown) { for (const m of [torso, head]) paint(m, i, q.heads, q.look); for (const m of [upper, fore, thigh, shin]) paint(m, i * 2, q.heads * 2, q.look); i += q.heads; }
  }

  const spot = (c, bay) => { const b = { i: bay.i, bay, x: bay.x, y: bay.y, h: bay.h, land: lay(c, bay.i, bay.x, bay.y, bay.h) }; boxes.push(b); return b; };
  /** From the axes of a crew to a point in the scene. */
  const place = q => (u, l, z, to) => { frame(q.x, q.y, q.h, q.land); to[0] = ox + co * u - si * l; to[1] = high(u) + z; to[2] = -(oy + si * u + co * l); return to; };
  const me = { group, crews, mine: () => crews.findLast(q => q.self) || null, clear() { crews.length = shown.length = 0; group.visible = false; fly.fill(0); of = null; } }; let id = 0;
  me.update = (c, dt, cars, camera) => {
    if (of !== c) { of = c; boxes.length = 0; for (let k = 0; k < 10; k++) { const bay = bayAt(c, (k + .5) / 10); if (bay && !boxes.some(b => b.i === bay.i)) spot(c, bay); } }
    for (const car of cars) if (car.bay && !car.away && !car.kind && !crews.some(q => q.bay === car.bay)) { const q = createCrew(car.bay, car); q.id = ++id; q.self = !!car.self; q.look = car.look || (car.self ? RED : null); q.box = boxes.find(b => b.i === car.bay.i) || spot(c, { ...car.bay }); q.land = q.box.land; q.place = place(q); crews.push(q); }
    // the nearest crews are drawn, the player's own always; the others only keep the time
    const eye = camera.position, away = (x, y) => (x - eye.x) ** 2 + (-y - eye.z) ** 2; shown.length = 0; for (const q of crews) { q.far = q.self ? 0 : away(q.x, q.y); if (q.far > FAR * FAR) continue; let i = shown.length; while (i > 0 && shown[i - 1].far > q.far) i--; if (i < TEAMS) { shown.splice(i, 0, q); if (shown.length > TEAMS) shown.length = TEAMS; } }
    for (const m of meshes) m.n = 0; spin += dt * 34; for (let i = crews.length - 1; i >= 0; i--) { const q = crews[i], on = shown.includes(q); q.step(dt, on); if (q.away) { crews.splice(i, 1); if (on) shown.splice(shown.indexOf(q), 1); } }
    for (const q of shown) { frame(q.x, q.y, q.h, q.land); crew(q); }
    for (const b of boxes) { if (away(b.x, b.y) > FAR * FAR || gantry.n >= BOXES) continue; const q = shown.find(o => o.box === b && (o.here || !shown.some(p => p !== o && p.box === b && p.here))); q ? frame(q.x, q.y, q.h, b.land) : frame(b.x, b.y, b.h, b.land); rig(b, q); }
    burn(dt); dress(); let any = 0; for (const m of meshes) { any += m.count = m.n; if (!m.n) continue; m.instanceMatrix.needsUpdate = true; } for (const m of [...tyres, ...bulbs, spark]) if (m.n) m.instanceColor.needsUpdate = true;
    group.visible = any > 0;
  };
  return me;
}
