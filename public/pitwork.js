// The pit crew at work. drive.js says when: car.bay is the place where the crew gets ready while the car is still in the lane, and
// car.work runs from 0 to 1 while the car stands there. Seventeen people come out of the garage, lift the car, swap four wheels and go back.
//
//   const crew = createPitwork(scene, wheels);      // the four wheel meshes of the car model
//   crew.update(c, dt, cars, camera);               // once per frame; pose(car.work) tells whoever draws the car how high it stands and which wheels are off
import * as THREE from 'three';
import { merge } from './props.js';
import { nightify } from './night.js';
import { groundAt } from './scene.js';

const TEAMS = 5, FAR = 260, B = (x, y, z) => new THREE.BoxGeometry(x, y, z), INK = 0x14191a, clamp = (a, lo, hi) => Math.max(lo, Math.min(hi, a)), ramp = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); }, mix = (a, b, t) => a + (b - a) * t;
// moments of a stop: guns on, wheels off, new ones on, guns again, car down
const T = { up: .09, gun: .1, off: .24, away: .42, on: .42, home: .6, tight: .78, down: .84, go: .93 }, late = [0, .012, .02, .006];
const WHEEL = [[1.85, -1, .84], [1.85, 1, .84], [-1.72, -1, .81], [-1.72, 1, .81]];      // along the car, side (left is positive), distance from the middle; in the order of the car model

/** How a car stands at this moment of its stop: metres it is lifted, and which wheels are missing. */
export function pose(work) { if (work === null || work === undefined) return null; return { lift: .14 * (ramp(.01, T.up, work) - ramp(T.down, T.go, work)), off: late.map(d => work > T.off + d && work < T.home + d) }; }

const limbs = (hands, out) => [1, -1].map(s => [B(.52, .11, .11), 0xffffff, .3, hands, s * out, 0, s * .12, .08]);
/** Somebody standing, hands forward, looking along +x. */
const standKit = () => merge([...[1, -1].flatMap(s => [[B(.17, .8, .17), 0xd9dcdc, 0, .44, s * .12], [B(.28, .09, .13), INK, .05, .05, s * .12]]), [B(.27, .62, .46), 0xffffff, 0, 1.13, 0], [B(.28, .07, .47), INK, 0, .85, 0], ...limbs(1.22, .22), [new THREE.SphereGeometry(.165, 12, 9), 0xffffff, .02, 1.61, 0], [B(.12, .09, .24), INK, .13, 1.62, 0]]);
/** Somebody on one knee with a wheel gun. */
const kneelKit = () => merge([[B(.5, .16, .16), 0xd9dcdc, -.12, .1, .14], [B(.18, .42, .17), 0xd9dcdc, .08, .24, .14], [B(.44, .17, .17), 0xd9dcdc, .16, .47, -.14], [B(.16, .44, .16), 0xd9dcdc, .36, .24, -.14], [B(.29, .58, .45), 0xffffff, .06, .74, 0, 0, 0, -.22], ...limbs(.72, .13), [new THREE.SphereGeometry(.165, 12, 9), 0xffffff, .2, 1.17, 0], [B(.12, .09, .24), INK, .31, 1.17, 0],
  [B(.36, .15, .15), 0x30383b, .66, .6, 0], [B(.1, .26, .09), 0x30383b, .56, .45, 0], [B(.16, .09, .09), 0xd8b02c, .88, .6, 0]]);
/** A quick-lift jack: a long handle, two wheels and the plate that goes under the car, which lies towards +x. */
const jackKit = () => merge([[B(1.15, .05, .06), 0xf0c52b, 0, .42, 0, 0, 0, -.55], [B(.44, .08, .46), 0x30383b, .52, .12, 0], [B(.05, .05, .5), 0x30383b, -.5, .75, 0], ...[1, -1].map(s => [new THREE.CylinderGeometry(.09, .09, .05, 10).rotateX(Math.PI / 2), INK, .42, .09, s * .26])]);
const boardKit = () => merge([[B(.05, 1.9, .05), 0xd9dcdc, 0, .95, 0]]), discKit = () => new THREE.CylinderGeometry(.34, .34, .05, 20).rotateZ(Math.PI / 2).translate(0, 1.95, 0);

export function createPitwork(scene, wheels) {
  const group = new THREE.Group(), at = new THREE.Object3D(), tint = new THREE.Color(), crews = new Map(), suit = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .75 });
  const many = (geo, mat, count) => { const m = new THREE.InstancedMesh(geo, mat, count); m.count = 0; m.frustumCulled = false; m.castShadow = true; m.instanceMatrix.setUsage(THREE.DynamicDrawUsage); group.add(m); return m; };
  const people = many(standKit(), suit, TEAMS * 13), knees = many(kneelKit(), suit, TEAMS * 4), jacks = many(jackKit(), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .5 }), TEAMS * 2), poles = many(boardKit(), suit, TEAMS), discs = many(discKit(), new THREE.MeshBasicMaterial({ color: 0xffffff }), TEAMS), tyres = [wheels[0], wheels[2]].map(w => many(w.geometry, w.material, TEAMS * 4));
  for (const m of [people, knees, discs]) m.setColorAt(0, tint.setHex(0xffffff)); nightify(group); group.visible = false; scene.add(group);

  /** Everybody's place: ready before the car comes, at work, and the way they look. u along the car, l to its left; g is the garage side. */
  function hire(car) {
    const g = car.bay.side, door = car.bay.door + 1.2, team = [], add = (role, wheel, ready, work, face) => team.push({ role, wheel, ready, work, face, u: ready[0] * .55 + (Math.random() - .5), l: g * (door + Math.random()), h: 0, step: Math.random() * 6 });
    WHEEL.forEach(([u, s], i) => { const d = i < 2 ? 1 : -1; add('gun', i, [u, s * 2.05], [u, s * 1.72], -s * Math.PI / 2); add('off', i, [u + d * .8, s * 2.15], [u + d * .72, s * 1.62], -s * Math.PI / 2); add('on', i, [u - d * .85, s * 2.2], [u - d * .72, s * 1.62], -s * Math.PI / 2); });
    add('jack', 0, [3.72, g * .1], [3.62, 0], Math.PI); add('jack', 1, [-3.9, g * 1.8], [-3.55, 0], 0); add('steady', 0, [.1, 2.1], [.05, 1.42], -Math.PI / 2); add('steady', 0, [.1, -2.1], [.05, -1.42], Math.PI / 2); add('board', 0, [3.9, g * 2.2], [3.9, g * 2.2], Math.PI); return { team, g, door, left: 0, done: false, was: null, look: car.look?.a ?? 0xd92f0a };
  }

  const me = { group, clear() { crews.clear(); group.visible = false; } };
  me.update = (c, dt, cars, camera) => {
    for (const car of cars) if (car.bay && !car.away && !car.kind && !crews.has(car.bay)) crews.set(car.bay, { car, ...hire(car) });
    const n = { people: 0, knees: 0, jacks: 0, poles: 0, wheels: [0, 0] }; let drawn = 0; dt = Math.min(dt, .1);
    for (const [bay, q] of crews) {
      const here = q.car.bay === bay, work = here ? q.car.work ?? null : null; if (q.was !== null && work === null) q.done = true; q.was = work; if (!here || q.done) q.left += dt; if (q.left > 9) { crews.delete(bay); continue; }
      const co = Math.cos(bay.h), si = Math.sin(bay.h), gx = bay.x - camera.position.x, gz = -bay.y - camera.position.z, show = gx * gx + gz * gz < FAR * FAR && drawn < TEAMS; if (show) drawn++;
      const set = (mesh, i, u, l, up, h) => { const x = bay.x + co * u - si * l, y = bay.y + si * u + co * l; at.position.set(x, groundAt(c, bay.i, x, y) + up, -y); at.rotation.set(0, bay.h + h, 0); at.updateMatrix(); mesh.setMatrixAt(i, at.matrix); }, lift = work === null ? 0 : pose(work).lift;
      for (const p of q.team) {
        const [wu, ws, wl] = WHEEL[p.wheel], d = p.wheel < 2 ? 1 : -1, w = (work ?? 0) - (p.wheel ? late[p.wheel] : 0); let [u, l] = work === null ? p.ready : p.work, pace = 2.6, face = p.face;
        if (work !== null) { pace = 4.2; if (p.role === 'off' && w > T.off + .06) { [u, l] = [wu + d * 1.15, ws * 2.05]; } else if (p.role === 'on' && w > T.home + .05) [u, l] = [wu - d * .8, ws * 2]; else if (p.role === 'gun' && w > T.off && w < T.home) l = ws * 1.95; else if (p.role === 'gun' && w > T.tight) l = ws * 2.1; else if (p.role === 'jack' && w > T.go - .02) [u, l] = p.wheel ? [-3.95, q.g * .8] : [3.6, q.g * 2.1]; else if (p.role === 'steady' && w > T.down) l = Math.sign(l) * 2; }
        if (q.done) { pace = 2.2; if (q.left > 1.6 + p.step * .12) [u, l] = [p.ready[0] * .5, q.g * (q.door + .8)]; else l = Math.sign(l || q.g) * Math.max(Math.abs(l), 2.15); }
        const du = u - p.u, dl = l - p.l, far = Math.hypot(du, dl), go = Math.min(far, pace * dt); if (far > .02) { p.u += du / far * go; p.l += dl / far * go; p.step += go * 4.6; } if (far > .7) face = Math.atan2(dl, du); p.h += Math.atan2(Math.sin(face - p.h), Math.cos(face - p.h)) * Math.min(1, dt * 9);
        if (!show) continue; const bob = far > .1 ? Math.abs(Math.sin(p.step)) * .05 : 0, hot = p.role === 'gun' && work !== null && (w > T.gun && w < T.off || w > T.home && w < T.tight), low = p.role === 'gun' && far < .5 && !q.done, mesh = low ? knees : people, i = low ? n.knees++ : n.people++;
        set(mesh, i, p.u + (hot ? (Math.random() - .5) * .025 : 0), p.l, bob, p.h); mesh.setColorAt(i, tint.setHex(q.look));
        // what they carry
        if (p.role === 'jack') { set(jacks, n.jacks++, p.u + Math.cos(p.h) * .85, p.l + Math.sin(p.h) * .85, 0, p.h); }
        if (p.role === 'board') { set(poles, n.poles, p.u + Math.cos(p.h) * .5, p.l + Math.sin(p.h) * .5, 0, p.h); set(discs, n.poles, p.u + Math.cos(p.h) * .5, p.l + Math.sin(p.h) * .5, 0, p.h); discs.setColorAt(n.poles++, tint.setHex(q.done || work > T.go + .02 ? 0x26c46a : 0xe2301a)); }
        const kind = p.wheel < 2 ? 0 : 1, tyre = (a, b, up, h) => set(tyres[kind], n.wheels[kind]++, a, b, up, h), hu = p.u + Math.cos(p.h) * .46, hl = p.l + Math.sin(p.h) * .46;
        if (p.role === 'on' && !q.done && w < T.home) { const t = ramp(T.on, T.home, w), a = ramp(0, .55, t), b = ramp(.45, 1, t); tyre(mix(hu, wu, a), mix(mix(hl, ws * 1.35, a), ws * wl, b), mix(.62, .36 + lift, a), mix(p.h - Math.PI / 2, 0, a)); }
        if (p.role === 'off' && (q.done || w > T.off)) { const t = q.done ? 1 : ramp(T.off, T.away, w), a = ramp(0, .5, t), b = ramp(.4, 1, t); tyre(mix(wu, hu, b), mix(mix(ws * wl, ws * 1.4, a), hl, b), mix(.36 + lift, .58, b), mix(0, p.h - Math.PI / 2, b)); }
      }
    }
    group.visible = drawn > 0; if (!drawn) return;
    for (const [m, k] of [[people, n.people], [knees, n.knees], [jacks, n.jacks], [poles, n.poles], [discs, n.poles], [tyres[0], n.wheels[0]], [tyres[1], n.wheels[1]]]) { m.count = k; m.instanceMatrix.needsUpdate = true; if (m.instanceColor) m.instanceColor.needsUpdate = true; }
  };
  return me;
}
