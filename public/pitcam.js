// The pit camera: the player's own stop the way television shows it. Low in front of the box while the car rolls in, along the side while the wheels
// come off, from behind and above until it is let go, and then back to the camera the driver has chosen. No DOM and no three.js.
//
//   const cam = createPitcam();  if (cam.update(dt, camera, crew, cars, on)) …      // true while it holds the camera; crew: the player's own, from pitwork.js
const clamp = (a, lo, hi) => Math.max(lo, Math.min(hi, a)), mix = (a, b, t) => a + (b - a) * t, ease = t => { t = clamp(t, 0, 1); return t * t * (3 - 2 * t); }, RAD = Math.PI / 180;
/** Where the camera stands and what it looks at after t seconds: metres from the middle of the box, forward, towards the garage and up; then how many degrees it sees upwards at least, and across at least. */
const SHOTS = {
  front: (o, t, u, l) => set(o, 5.95 - .4 * ease(t / 4), -.95, .56, clamp(u + 1.2, -9, .6), l * .8 * ease(-u / 2), .56, 38, 44),
  nose: (o, t, u, l) => set(o, 5.1 - .4 * ease(t / 4), -3.75, 2.3, clamp(u + 1.6, -8, 2.3), l * .5, .4, 46, 48),      // where a new nose is brought in, its men stand in front
  side: (o, t) => set(o, mix(-1.7, 1.3, ease(t / 2.6)), -5.5, 1.32, mix(-.7, .7, ease(t / 2.6)), 0, .62, 42, 47),
  rear: (o, t, u, l) => set(o, -6.8 + .4 * ease(t / 3), -1.9, 2.5, Math.max(1.1, u + 1.1), l * .6, .45, 44, 40),
};
function set(o, u, l, z, tu, tl, tz, tall, wide) { o.u = u; o.l = l; o.z = z; o.tu = tu; o.tl = tl; o.tz = tz; o.tall = tall; o.wide = wide; return o; }

export function createPitcam() {
  const me = { shot: null, u: 0, l: 0, z: 0, tu: 0, tl: 0, tz: 0, tall: 40, wide: 40 }, at = [0, 0, 0]; let of = null, stood = false, most = 0, t = 0, shy = 0;
  /** Which view belongs to this moment of the stop. */
  const pick = q => {
    const front = q.car.nose || q.pair ? 'nose' : 'front'; if (q.done) return 'rear'; if (q.serve > 0) return most - q.serve < 1.2 || q.serve < .7 ? front : 'rear';
    if (q.w < .24) return front; if (front === 'nose') return q.n < .3 || q.w > .5 && q.n < .72 ? front : q.w > .5 ? 'rear' : 'side'; return q.w < .62 ? 'side' : 'rear';
  };
  me.update = (dt, camera, q, cars, on) => {
    if (q !== of) { of = q; me.shot = null; stood = false; most = 0; } if (!on || !q) { me.shot = null; return false; }
    if (!q.done && (q.w >= 0 || q.serve > 0)) stood = true; most = Math.max(most, q.serve); const live = q.done ? stood && q.left < .8 : stood || q.here && q.cu > -13 && q.cu < 3 && Math.abs(q.cl) < 4.5; if (!live) { me.shot = null; return false; }
    let shot = pick(q); shy = Math.max(0, shy - dt); if (shot === 'front' && (shy > 0 || near(q, cars, 5.8, -1, 2.4, 5))) { shy ||= 1.2; shot = 'rear'; } if (shot === 'side' && (shy > 0 || near(q, cars, 0, -5.5, 1.25, 5))) { shy ||= 1.2; shot = 'rear'; }      // somebody else drives where the camera would stand
    if (shot !== me.shot) { me.shot = shot; t = 0; } t += dt; SHOTS[shot](me, t, q.cu, q.cl * q.g); if (!camera) return true;
    q.place(me.tu, me.tl * q.g, me.tz, at); const [x, y, z] = at; q.place(me.u, me.l * q.g, me.z, at); camera.position.set(at[0], at[1], at[2]); camera.up.set(0, 1, 0); camera.lookAt(x, y, z);
    const fov = Math.min(80, Math.max(me.tall, 2 * Math.atan(Math.tan(me.wide / 2 * RAD) / camera.aspect) / RAD)); if (Math.abs(camera.fov - fov) > .01) { camera.fov = fov; camera.updateProjectionMatrix(); } return true;
  };
  /** Whether another car is within so many metres of a place beside the box. */
  const near = (q, cars, u, l, wide, long = wide) => { const co = Math.cos(q.h), si = Math.sin(q.h); for (const o of cars) { if (o === q.car || o.away) continue; const x = o.x - q.x, y = o.y - q.y; if (Math.abs(co * x + si * y - u) < long && Math.abs((co * y - si * x) * q.g - l) < wide) return true; } return false; };
  return me;
}
