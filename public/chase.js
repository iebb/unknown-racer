// The car that laps the circuit while nobody drives, and the two cameras behind a car: the one that follows that car, which can be
// moved, turned and zoomed like the other views, and the look over the shoulder while driving.
import * as THREE from 'three';

const wrap = a => Math.atan2(Math.sin(a), Math.cos(a));

/** A lap on the racing line at the speed it allows, in the time the circuit's card gives. at(t): where the car is; when(s): the time it passes s. */
export function idealLap(c) {
  const P = c.points, n = P.length, X = P.map(p => p.x - Math.sin(p.h) * (p.line || 0)), Y = P.map(p => p.y + Math.cos(p.h) * (p.line || 0)), next = i => (i + 1) % n, V = P.map(p => Math.max(6, p.lv || p.v)), T = [0];
  for (let i = 0; i < n; i++) T.push(T[i] + Math.hypot(X[next(i)] - X[i], Y[next(i)] - Y[i]) * 2 / (V[i] + V[next(i)])); const slow = c.lap / T[n]; for (let i = 0; i <= n; i++) T[i] *= slow;
  const H = P.map((_, i) => { const a = (i + n - 1) % n, b = next(i); return Math.atan2(Y[b] - Y[a], X[b] - X[a]); }), S = i => (i === n ? c.length : P[i].s);
  return {
    at(t) { t = ((t % c.lap) + c.lap) % c.lap; let a = 0, b = n - 1; while (a < b) { const m = (a + b + 1) >> 1; T[m] <= t ? a = m : b = m - 1; }
      const p = P[a], j = next(a), q = P[j], v0 = V[a], v1 = V[j], g = (t - T[a]) / (T[a + 1] - T[a]), f = g * (v0 + (v1 - v0) * g / 2) / ((v0 + v1) / 2), L = (x, y) => x + (y - x) * f;
      return { x: L(X[a], X[j]), y: L(Y[a], Y[j]), z: L(p.z, q.z), h: H[a] + wrap(H[j] - H[a]) * f, bank: L(p.bank, q.bank), k: L(p.k, q.k), v: L(v0, v1) / slow, s: L(p.s, S(a + 1)), piece: p.piece, slope: Math.atan2(q.z - p.z, S(a + 1) - p.s), tunnel: p.tunnel, i: a }; },
    when(s) { let a = 0, b = n - 1; while (a < b) { const m = (a + b + 1) >> 1; P[m].s <= s ? a = m : b = m - 1; } return Math.min(c.lap - 1e-3, T[a] + (T[a + 1] - T[a]) * (s - P[a].s) / (S(a + 1) - P[a].s)); },
  };
}

const EYE = [-13, 4.2, 0], AIM = [9, 1.1, 0];         // metres ahead of the car, above the road, to its right
/** The camera that goes with the car. The visitor's own hand is on it all the time: OrbitControls moves it as in the other views, and whatever it does is kept in the frame of the car. */
export function createChase(camera, controls) {
  const eye = new THREE.Vector3(...EYE), aim = new THREE.Vector3(...AIM), out = new THREE.Vector3(), at = new THREE.Vector3(); let on = false, head = 0, tilt = 0, fresh = true, homing = 0, before = null, free = false, inside = 0;
  const far = () => eye.distanceTo(aim), lean = () => Math.max(0, Math.min(1, 1.6 - far() / 60)) * Math.tan(tilt);          // from far off the camera no longer rises and falls with the road
  const toWorld = (q, v) => v.set(at.x + q.x * Math.cos(head) + q.z * Math.sin(head), at.y + q.y + q.x * lean(), at.z - q.x * Math.sin(head) + q.z * Math.cos(head));
  const toCar = (v, q, l) => { const x = v.x - at.x, z = v.z - at.z, u = x * Math.cos(head) - z * Math.sin(head); return q.set(u, v.y - at.y - u * l, x * Math.sin(head) + z * Math.cos(head)); };
  controls.addEventListener('start', () => { if (on) { homing = 0; free = true; } }); controls.domElement.addEventListener('wheel', () => { if (on) { homing = 0; free = true; } }, { passive: true });
  const me = {
    get far() { return far(); }, get free() { return free; },
    /** Back to the place right behind the car. */
    home(soft = true) { homing = soft ? 1 : 0; free = false; if (!soft) { eye.set(...EYE); aim.set(...AIM); } },
    set(v) { if (v === on) return; on = v; if (v) { before = { minDistance: controls.minDistance, maxDistance: controls.maxDistance, maxPolarAngle: controls.maxPolarAngle }; Object.assign(controls, { minDistance: 4, maxDistance: 1100, maxPolarAngle: 1.62 }); fresh = true; } else if (before) Object.assign(controls, before); },
    cut() { fresh = true; },
    /** ground(x, z): the height the camera has to stay above, or null. Returns what to call when the picture has been drawn. */
    frame(car, p, dt, ground) {
      if (!fresh) { const l = lean(); toCar(camera.position, eye, l); toCar(controls.target, aim, l); }          // what the hand has done since the last picture
      const k = f => (fresh ? 1 : 1 - Math.exp(-dt * f)); at.copy(car); head += wrap(p.h - head) * k(6); tilt += (p.slope - tilt) * k(5); fresh = false; inside += ((p.tunnel && far() < 140 ? 1 : 0) - inside) * k(6);
      if (homing) { const f = 1 - Math.exp(-dt * 7); eye.lerp(out.set(...EYE), f); aim.lerp(out.set(...AIM), f); homing -= dt; if (homing <= 0) { homing = 0; eye.set(...EYE); aim.set(...AIM); } }
      toWorld(eye, camera.position); toWorld(aim, controls.target); const l = lean(); controls.update(dt); toCar(camera.position, eye, l); toCar(controls.target, aim, l);
      const own = camera.position.clone(), to = controls.target.clone(), y = own.y; if (inside > .01) { camera.position.lerp(toWorld(out.set(...EYE), new THREE.Vector3()), inside); controls.target.lerp(toWorld(out.set(...AIM), new THREE.Vector3()), inside); camera.lookAt(controls.target); }       // in a tunnel there is only one place to look from
      const low = inside > .3 ? null : far() > 26 || free ? ground(camera.position.x, camera.position.z) : null; if (low !== null && y < low) { camera.position.y = low; camera.lookAt(controls.target); }
      if (far() < 60) camera.rotateZ(p.bank * .45 * Math.cos(head - p.h) * Math.max(0, -eye.x / far())); return () => { camera.position.copy(own); controls.target.copy(to); };
    },
  }; return me;
}

/** While driving with the camera behind the car: the wheel (or two fingers) sets how far back it is, a drag looks round, and once the hand is off it swings back. */
export function createLook(canvas, active, keep = () => 0, zoom = 1) {
  const me = { zoom: Math.max(.6, Math.min(6, zoom || 1)), yaw: 0, pitch: 0, update(dt, v) { if (!held.size && performance.now() > rest) { const f = 1 - Math.exp(-dt * (Math.abs(v) > 3 ? 4 : 0)); me.yaw -= wrap(me.yaw) * f; me.pitch -= me.pitch * f; if (Math.abs(me.yaw) + Math.abs(me.pitch) < .002) me.yaw = me.pitch = 0; } } }, held = new Map(); let rest = 0, gap = 0;
  const scale = f => { me.zoom = Math.max(.6, Math.min(6, me.zoom * f)); keep(me.zoom); };
  canvas.addEventListener('wheel', e => { if (!active()) return; e.preventDefault(); scale(Math.exp(Math.max(-60, Math.min(60, e.deltaY)) * .0028)); }, { passive: false });
  canvas.addEventListener('pointerdown', e => { if (active()) { held.set(e.pointerId, [e.clientX, e.clientY]); canvas.setPointerCapture(e.pointerId); gap = 0; } });
  canvas.addEventListener('pointermove', e => { const q = held.get(e.pointerId); if (!q || !active()) return; const dx = e.clientX - q[0], dy = e.clientY - q[1]; q[0] = e.clientX; q[1] = e.clientY; rest = performance.now() + 900;
    if (held.size > 1) { const [a, b] = [...held.values()], d = Math.hypot(a[0] - b[0], a[1] - b[1]); if (gap) scale(gap / Math.max(d, 1)); gap = d; return; } me.yaw = wrap(me.yaw - dx * .006); me.pitch = Math.max(-.25, Math.min(1.1, me.pitch + dy * .005)); });
  for (const k of ['pointerup', 'pointercancel']) canvas.addEventListener(k, e => { held.delete(e.pointerId); gap = 0; });
  canvas.addEventListener('dblclick', () => { if (active()) { me.yaw = me.pitch = 0; me.zoom = 1; keep(1); } }); return me;
}
