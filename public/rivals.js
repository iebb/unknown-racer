// Every car on the road except the player's own: computer drivers, and cars that come in over a network. Also the ghost, the
// brake lights and the start lights.
//
//   const rivals = createRivals(scene);
//   rivals.set(list);              // the plain array of car states described at the top of traffic.js. Entries with `self` or `away`
//                                  // are left out of the drawing, but the array stays as it is in rivals.list, and main.js uses
//                                  // that one array for contact, slipstream, the map and the order.
//   rivals.update(c, dt, camera);  // once per frame, before rendering
//
// Call set() again whenever cars join or leave, or a name, a number or a look changes. Positions are read from the same
// objects every frame, so moving a car is nothing more than changing its x, y, h, v, i and z (follow() in traffic.js fills in the last two).
// Cars near the camera are the full model, the others a simple one; both are instanced, so twenty cost about a dozen draw calls.
import * as THREE from 'three';
import { buildCar, merge } from './props.js';
import { nightify } from './night.js';
import { groundAt, onRoad } from './scene.js';
import { pose as jacked } from './pitcrew.js';
import { wingless } from './wear.js';

const MAX = 24, NEAR = 48, CELL = 64, SHEET = 1024, RED = 0xd92f0a, WHITE = 0xf6f6f2, YELLOW = 0xffc93c, tint = new THREE.Color(), UP = new THREE.Vector3(0, 1, 0);
const B = (x, y, z) => new THREE.BoxGeometry(x, y, z), lying = (a, b, h, n) => new THREE.CylinderGeometry(a, b, h, n).rotateZ(-Math.PI / 2), dull = hex => { tint.setHex(hex); return tint.r * .3 + tint.g * .59 + tint.b * .11 > .3 ? '#14211d' : '#ffffff'; };

/** Which parts take the car's own colours: 1 body, 2 trim, 3 helmet. Found by the colour they have in the model. */
function masked(g) {
  const col = g.attributes.color, m = new Float32Array(col.count), keys = [RED, WHITE, YELLOW].map(h => new THREE.Color(h)); for (let i = 0; i < m.length; i++) keys.forEach((k, j) => { if (Math.abs(col.getX(i) - k.r) + Math.abs(col.getY(i) - k.g) + Math.abs(col.getZ(i) - k.b) < .004) m[i] = j + 1; });
  g.setAttribute('mask', new THREE.BufferAttribute(m, 1)); return g;
}
/** The simple car for the distance, wheels included. */
const farKit = () => { const ink = 0x14191a, carbon = 0x23292b, both = f => [1, -1].flatMap(f); return merge([
  [B(2.9, .08, 1.5), carbon, -.5, .13, 0], [lying(.07, .27, 2.1, 6), RED, 1.75, .38, 0], [B(1.3, .4, .66), RED, .1, .46, 0], [lying(.27, .08, 2, 6), RED, -1.15, .6, 0], [B(.34, .3, .3), RED, -.32, .86, 0], [new THREE.IcosahedronGeometry(.16, 1), YELLOW, .1, .85, 0],
  [B(.06, .05, .44), ink, .55, .96, 0], ...both(s => [[B(.72, .05, .05), ink, .2, .94, s * .24], [B(1.9, .3, .42), RED, -.35, .42, s * .54], [B(.6, .26, .03), RED, 2.66, .2, s * .95], [B(.5, .58, .03), RED, -2.38, .69, s * .49], ...[[1.85, .84, .32], [-1.72, .81, .42]].map(([x, z, w]) => [new THREE.CylinderGeometry(.36, .36, w, 14).rotateX(Math.PI / 2), 0x1a1d1d, x, .36, s * z]), [B(.07, .05, 1.2), ink, s > 0 ? 1.85 : -1.72, .4, 0]]),
  [B(.42, .04, 1.86), WHITE, 2.62, .2, 0], [B(.34, .05, .96), WHITE, -2.42, .91, 0], [B(.2, .1, .7), carbon, -2.3, .48, 0]]); };

/** Rear lamp and the two strips on the wing's end plates. */
const lampKit = () => merge([[B(.06, .17, .12), WHITE, -2.275, .36, 0], [B(.03, .3, .035), WHITE, -2.655, .74, .49], [B(.03, .3, .035), WHITE, -2.655, .74, -.49]]);
let halo; const haloTexture = () => { if (halo) return halo; const el = document.createElement('canvas'); el.width = el.height = 64; const g = el.getContext('2d'), f = g.createRadialGradient(32, 32, 1, 32, 32, 31); f.addColorStop(0, 'rgba(255,255,255,1)'); f.addColorStop(.35, 'rgba(255,255,255,.35)'); f.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = f; g.fillRect(0, 0, 64, 64); return halo = new THREE.CanvasTexture(el); };
const glowKit = () => new THREE.PlaneGeometry(1, 1).rotateY(-Math.PI / 2).translate(-2.34, .38, 0), DIM = 0x4a0d08, LIT = 0xff2a12;
/** Brake light for a car that is a single object: add it to the car, then call set(0..1). */
export function brakeLight() {
  const g = new THREE.Group(), lamp = new THREE.Mesh(lampKit(), new THREE.MeshBasicMaterial({ color: DIM })), glow = new THREE.Mesh(glowKit(), new THREE.MeshBasicMaterial({ color: LIT, map: haloTexture(), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false })); glow.visible = false; g.add(lamp, glow);
  g.set = b => { lamp.material.color.setHex(b > .04 ? LIT : DIM); glow.visible = b > .04; glow.material.opacity = .45 + .4 * b; }; return g;
}

/** Stand a car on its four wheels at x, y and heading h: position and turn go into `out` (an Object3D). */
export function stand(c, out, i, x, y, h, lift = 0) {
  const co = Math.cos(h), si = Math.sin(h), at = (u, l) => groundAt(c, i, x + co * u - si * l, y + si * u + co * l), a = at(1.85, .95), b = at(1.85, -.95), d = at(-1.72, .95), e = at(-1.72, -.95);
  const up = (a + b - d - e) / 2 / 3.57, tilt = (a + d - b - e) / 2 / 1.9, mid = (a + b) / 2 - up * 1.85, over = (u, l, g) => g - mid - up * u - tilt * l, z = mid + lift + Math.max(0, over(1.85, .95, a), over(1.85, -.95, b), over(-1.72, .95, d), over(-1.72, -.95, e)), pitch = Math.atan(up);
  out.position.set(x, z, -y); out.rotation.set(Math.atan(tilt * Math.cos(pitch)), h, pitch, 'YZX'); return pitch;
}

export function createRivals(scene) {
  const model = buildCar(), group = new THREE.Group(), wheels = model.userData.wheels, pose = new THREE.Object3D(), part = new THREE.Object3D(), m4 = new THREE.Matrix4(), q4 = new THREE.Quaternion(), p3 = new THREE.Vector3(), s3 = new THREE.Vector3(), state = new WeakMap(), me = { list: [], tags: true, group };
  const own = new Map(), inst = (geo, mat, count, extra = []) => { const g = new THREE.InstancedMesh(geo, mat, count); g.count = 0; g.frustumCulled = false; for (const [name, size] of extra) geo.setAttribute(name, new THREE.InstancedBufferAttribute(new Float32Array(count * size), size)); g.instanceMatrix.setUsage(THREE.DynamicDrawUsage); group.add(g); return g; };
  const dress = mat => { mat.onBeforeCompile = s => { s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute float mask, bare; attribute vec3 cA, cB, cC;').replace('#include <begin_vertex>', '#include <begin_vertex>\nif (bare > 1.5 && position.x > 2.21) transformed = vec3(2.2, .33, 0.); else if (bare > .5 && position.x > 2.32 && abs(position.z) > .13) transformed = vec3(2.32, .24, 0.);').replace('#include <color_vertex>', '#include <color_vertex>\nif (mask > .5) vColor.rgb = mask < 1.5 ? cA : mask < 2.5 ? cB : cC;'); }; mat.customProgramCacheKey = () => 'livery'; return mat; }, look = [['cA', 3], ['cB', 3], ['cC', 3], ['bare', 1]];
  const paint = dress(new THREE.MeshPhysicalMaterial({ vertexColors: true, roughness: .34, metalness: .05, clearcoat: .7, clearcoatRoughness: .18 })), plain = dress(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .5 }));
  const body = inst(masked(model.children[0].geometry), paint, MAX, look), far = inst(masked(farKit()), plain, MAX, look), front = inst(wheels[0].geometry, wheels[0].material, MAX * 2), rear = inst(wheels[2].geometry, wheels[2].material, MAX * 2);
  const shadow = model.children.find(o => o.material?.isMeshBasicMaterial), shade = inst(shadow.geometry, shadow.material, MAX);
  // numbers and names: one sheet with a row for each car, one geometry with all the stickers of a car
  const sheet = document.createElement('canvas'); sheet.width = SHEET; sheet.height = CELL * MAX; const pen = sheet.getContext('2d'), tex = new THREE.CanvasTexture(sheet); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 8;
  const plane = (w, h, u0, u1, x, y, z, rx, ry, rz = 0) => { const g = new THREE.PlaneGeometry(w, h), uv = g.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setX(i, (u0 + (u1 - u0) * uv.getX(i)) / SHEET); part.position.set(x, y, z); part.rotation.set(rx, ry, rz, 'XYZ'); part.updateMatrix(); return g.applyMatrix4(part.matrix); };
  const join = list => { const g = new THREE.BufferGeometry(); for (const [k, n] of [['position', 3], ['normal', 3], ['uv', 2]]) g.setAttribute(k, new THREE.Float32BufferAttribute(list.flatMap(q => [...q.attributes[k].array]), n)); g.setIndex(list.flatMap((q, i) => [...q.index.array].map(v => v + i * 4))); return g; };
  const stickers = join([plane(.8, .12, 384, 640, -2.655, .915, 0, 0, -Math.PI / 2), plane(.27, .25, 0, 96, 1.72, .546, 0, -Math.PI / 2, 0, -Math.PI / 2), ...[1, -1].flatMap(s => { const t = s > 0 ? 0 : Math.PI; return [plane(.36, .25, 0, 96, -1.38, .775, s * .017, 0, t), plane(.62, .14, 128, 384, -.08, .43, s * .807, 0, t), plane(.36, .16, 128, 384, -2.39, .7, s * .506, 0, t)]; })]);
  const rowed = mat => { const f = s => { s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute float row;').replace('#include <uv_vertex>', `#include <uv_vertex>\nvMapUv.y = (row + vMapUv.y) / ${MAX}.;`); }; mat.onBeforeCompile = f; mat.customProgramCacheKey = () => 'rowed' + mat.type; return mat; };
  const decal = inst(stickers, rowed(new THREE.MeshStandardMaterial({ map: tex, transparent: true, roughness: .4, polygonOffset: true, polygonOffsetFactor: -1 })), MAX, [['row', 1]]), tag = inst(plane(6, 1, 640, 1024, 0, 0, 0, 0, 0), rowed(new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false, fog: false })), MAX, [['row', 1]]); tag.renderOrder = 5;
  const lamp = inst(lampKit(), new THREE.MeshBasicMaterial({ color: 0xffffff }), MAX), glow = inst(glowKit(), new THREE.MeshBasicMaterial({ color: LIT, map: haloTexture(), transparent: true, opacity: .7, blending: THREE.AdditiveBlending, depthWrite: false }), MAX); for (let i = 0; i < MAX; i++) lamp.setColorAt(i, tint.setHex(DIM));
  nightify(group); group.visible = false; scene.add(group);

  function print() {
    pen.clearRect(0, 0, sheet.width, sheet.height); pen.textBaseline = 'middle'; pen.textAlign = 'center'; own.clear();
    me.list.forEach((q, i) => { if (i >= MAX) return; own.set(q, i); const y = CELL * (MAX - 1 - i), look = q.look || { a: 0x6b7a74, b: WHITE }, write = (t, x, w, color, font) => { let f = CELL * .92; do pen.font = `${font} ${f -= 2}px "Google Sans", sans-serif`; while (f > 12 && pen.measureText(t).width > w - 6); pen.fillStyle = color; pen.fillText(t, x + w / 2, y + CELL * .54); };
      write(String(q.num ?? ''), 0, 96, dull(look.a), 'italic 700'); write(String(q.team || q.name || '').toUpperCase(), 128, 256, dull(look.a), 'italic 700'); write(String(q.team || q.name || '').toUpperCase(), 384, 256, dull(look.b), '700');
      pen.font = '700 34px "Google Sans", sans-serif'; const name = String(q.name || '').slice(0, 22), w = Math.min(376, pen.measureText(name).width + 44), x = 832 - w / 2; pen.fillStyle = 'rgba(20,33,29,.78)'; pen.beginPath(); pen.roundRect(x, y + 10, w, 46, 10); pen.fill(); pen.fillStyle = '#' + look.a.toString(16).padStart(6, '0'); pen.beginPath(); pen.roundRect(x + 9, y + 18, 9, 30, 3); pen.fill(); pen.fillStyle = '#fff'; pen.fillText(name, 832 + 9, y + 34, 340); });
    tex.needsUpdate = true;
  }
  me.set = list => { me.list = list; print(); group.visible = list.some(q => !q.self); };
  me.update = (c, dt, camera) => {
    if (!group.visible) return; let a = 0, b = 0, t = 0, k = 0, g = 0;
    for (const q of me.list) {
      if (q.self || q.away || q.kind || !own.has(q) || !Number.isInteger(q.i)) continue; let st = state.get(q); if (!st) state.set(q, st = { spin: 0, lit: 0 }); st.spin = (st.spin - (q.v || 0) * dt / .36 * (1 - .9 * (q.lock || 0))) % (Math.PI * 200); st.lit = Math.max(q.brake > .05 ? 1 : 0, st.lit - dt * 9);
      const up = jacked(q); stand(c, pose, q.i, q.x, q.y, q.h + (q.yaw || 0), up ? up.lift : q.kerb ? Math.sin(q.progress * 2.3) * .018 * q.kerb : 0); pose.updateMatrix(); const d = pose.position.distanceTo(camera.position), look2 = q.look || { a: 0x6b7a74, b: WHITE, c: YELLOW }, on = d < NEAR ? body : far, i = d < NEAR ? a++ : b++, row = own.get(q);
      on.setMatrixAt(i, pose.matrix); for (const [name, hex] of [['cA', look2.a], ['cB', look2.b], ['cC', look2.c ?? YELLOW]]) { tint.setHex(hex); on.geometry.attributes[name].setXYZ(i, tint.r, tint.g, tint.b); } on.geometry.attributes.bare.setX(i, up?.nose ? (up.nose === 1 ? 2 : 0) : wingless(q) ? 1 : 0);
      shade.setMatrixAt(k, pose.matrix); lamp.setMatrixAt(k, pose.matrix); lamp.setColorAt(k, tint.setHex(st.lit > .3 ? LIT : DIM)); k++; if (st.lit > .3 && d < 400) glow.setMatrixAt(g++, pose.matrix);
      if (on === body) { decal.setMatrixAt(i, pose.matrix); decal.geometry.attributes.row.setX(i, row); for (let w = 0; w < 4; w++) { part.position.set(w < 2 ? 1.85 : -1.72, .36, (w % 2 ? -1 : 1) * (w < 2 ? .84 : .81)); part.rotation.set(0, w < 2 ? (q.steer || 0) * .28 : 0, st.spin, 'YXZ'); part.scale.setScalar(up?.off[w] || q.torn === w ? 0 : 1); part.updateMatrix(); part.scale.setScalar(1); (w < 2 ? front : rear).setMatrixAt(i * 2 + w % 2, m4.multiplyMatrices(pose.matrix, part.matrix)); } }
      if (me.tags && d > 14 && d < 100) { const s = Math.max(.32, d * .0125) * (d > 80 ? (100 - d) / 20 : 1); tag.setMatrixAt(t, m4.compose(p3.copy(pose.position).addScaledVector(UP, 1.55 + s * .7), q4.copy(camera.quaternion), s3.setScalar(s))); tag.geometry.attributes.row.setX(t++, row); }
    }
    for (const [mesh, count] of [[body, a], [far, b], [front, a * 2], [rear, a * 2], [decal, a], [shade, k], [lamp, k], [glow, g], [tag, t]]) { mesh.count = count; mesh.instanceMatrix.needsUpdate = true; for (const name of ['cA', 'cB', 'cC', 'bare', 'row']) if (mesh.geometry.attributes[name]) mesh.geometry.attributes[name].needsUpdate = true; } lamp.instanceColor.needsUpdate = true;
  };
  return me;
}

/** A see-through car for the ghost: bright at the edges, clear in the middle, fading when the camera is right on top of it. */
export function createGhostCar() {
  const model = buildCar(), parts = [model.children[0], ...model.userData.wheels].map(m => { m.updateMatrix(); const g = m.geometry.index ? m.geometry.toNonIndexed() : m.geometry.clone(); return g.applyMatrix4(m.matrix); }), geo = new THREE.BufferGeometry(); for (const k of ['position', 'normal']) { const a = new Float32Array(parts.reduce((s, g) => s + g.attributes[k].array.length, 0)); let at = 0; for (const g of parts) { a.set(g.attributes[k].array, at); at += g.attributes[k].array.length; } geo.setAttribute(k, new THREE.BufferAttribute(a, 3)); }
  const solid = new THREE.MeshBasicMaterial({ colorWrite: false }), skin = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: { near: { value: 0 } }, vertexShader: 'varying vec3 n, e; void main(){ vec4 p = modelViewMatrix * vec4(position, 1.); n = normalMatrix * normal; e = -p.xyz; gl_Position = projectionMatrix * p; }',
    fragmentShader: 'varying vec3 n, e; void main(){ float r = pow(1. - abs(dot(normalize(n), normalize(e))), 1.6), d = length(e); gl_FragColor = vec4(mix(vec3(.30, .72, 1.), vec3(.93, .98, 1.), r), (.22 + .62 * r) * smoothstep(3., 9., d) * (1. - smoothstep(260., 420., d))); }' });
  const car = new THREE.Group(), under = new THREE.Mesh(geo, solid), over = new THREE.Mesh(geo, skin); under.renderOrder = 3; over.renderOrder = 4; skin.depthFunc = THREE.LessEqualDepth; car.add(under, over); car.visible = false; return car;
}

/** Five pairs of red lights under the start gantry, facing the grid. set(n): the first n are on. */
export function createStartLights() {
  const g = new THREE.Group(), case_ = new THREE.MeshStandardMaterial({ color: 0x14191a, roughness: .7 }), off = new THREE.MeshBasicMaterial({ color: 0x3a1210 }), on = new THREE.MeshBasicMaterial({ color: 0xff2414 }), disc = new THREE.CircleGeometry(.36, 20).rotateY(-Math.PI / 2), lamps = [];
  const beam = new THREE.Mesh(B(.3, .3, 9), case_); beam.position.y = 8.2; g.add(beam); for (let i = 0; i < 5; i++) { const z = (i - 2) * 1.7, box = new THREE.Mesh(B(.4, 2, 1.1), case_); box.position.set(0, 7.2, z); g.add(box); lamps.push([.45, -.45].map(y => { const m = new THREE.Mesh(disc, off); m.position.set(-.215, 7.2 + y, z); g.add(m); return m; })); }
  g.visible = false; g.place = c => { const p = c.points[0]; g.position.copy(onRoad(p, 0)); g.rotation.y = p.h; g.position.x -= Math.cos(p.h) * 1; g.position.z += Math.sin(p.h) * 1; }; g.set = n => { lamps.forEach((l, i) => { for (const m of l) m.material = i < n ? on : off; }); }; return g;
}
