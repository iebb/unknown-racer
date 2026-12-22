// What the race film sounds like: the engine and tyres of the car while the camera rides along, and the field going by a microphone at the
// roadside in every other shot. Uses the instrument of sound.js twice, on whatever audio context it is given, so it plays along with the
// picture and also works out the sound of a saved film faster than it would take to listen to it.
import { createSound, crowdAt } from './sound.js';
import { placeStands } from './stands.js';

const RIDE = new Set(['board', 'back', 'chase', 'front']);
export function createFilmSound(ctx, tape, plan, { volume = .85 } = {}) {
  const c = tape.c, P = c.points, stands = placeStands(c, c.scenery), ride = createSound({ context: ctx }), track = createSound({ context: ctx, voices: 7 }), o = {}, ears = new Map(), { facts } = plan; ride.start(); track.start(); let was = '', lights = 0, last = -1; ride.setVolume(0); track.setVolume(0);
  const cheers = [...facts.passes.filter(p => p.place <= 3 || p.start).map(p => [p.t, p.place === 1 ? .7 : .4]), ...facts.crashes.filter(e => e.out).map(e => [e.t, .5]), ...(facts.go > facts.from ? [[facts.go + .3, .9]] : []), ...facts.done.filter(t => t !== null).map(t => [t, t === facts.flag ? 1 : .35])].sort((a, b) => a[0] - b[0]);
  /** The microphone of a shot stands beside the road where the car is half way through, on the side of the camera. Over the helicopter's shots it goes along. */
  function ear(shot, t, view) { if (shot.kind === 'heli') { if (!tape.spot(shot.who, t, o)) return null; return { x: o.x + 14, y: o.y + 14, z: o.z + 10, h: Math.atan2(view.ty - view.y, view.tx - view.x), v: o.v * .7 }; } let e = ears.get(shot); if (!e) { const m = shot.about?.t > shot.a && shot.about.t < shot.b ? shot.about.t : (shot.a + shot.b) / 2; if (!tape.spot(shot.who, m, o)) return null; const p = P[o.i], side = Math.sign(-(view.x - p.x) * Math.sin(p.h) + (view.y - p.y) * Math.cos(p.h)) || 1; ears.set(shot, e = { x: p.x - Math.sin(p.h) * side * (p.e + 3), y: p.y + Math.cos(p.h) * side * (p.e + 3), z: p.z + 1.5, v: 0 }); } e.h = Math.atan2(view.ty - view.y, view.tx - view.x); return e; }
  return { step(f, dt, V = {}) {
    const { shot, t } = plan.at(f), list = tape.at(t).filter(q => !q.away), on = RIDE.has(shot.kind) && list.find(q => q.id === `film${shot.who}`), mode = on ? 'ride' : 'track'; plan.cams.view(shot, t, V); if (mode !== was) { was = mode; ride.setVolume(on ? volume : 0); track.setVolume(on ? 0 : volume); }
    if (on) { const p = P[on.i]; ride.update(on, dt, { gas: on.gas, brake: on.brake, tunnel: p.tunnel ? (p.open ? .5 : 1) : 0, crowd: crowdAt(stands, on.x, on.y) }); ride.others(list, on); } else { const e = ear(shot, t, V); if (e) track.others(list, e); }
    const n = tape.race(t).lights, inst = on ? ride : track; if (n > lights) inst.event('light', .7); lights = n; if (t > last && t - last < .5) { for (const [at, s] of cheers) if (at > last && at <= t) { const crowd = Math.max(.25, on ? crowdAt(stands, on.x, on.y) : tape.spot(shot.who, t, o) ? crowdAt(stands, o.x, o.y) : 0); inst.event('cheer', s * crowd); } } last = t;
  }, end() { ride.stop(); track.stop(); } };
}

/** The whole sound of a film as an AudioBuffer: the clock of an offline context is stopped for every picture. Null when it cannot be done or was called off. */
export async function renderSound(tape, plan, { rate = 48000, fps = 30, onstep = null, stop = () => false } = {}) {
  if (typeof OfflineAudioContext === 'undefined' || !OfflineAudioContext.prototype.suspend) return null; const n = Math.ceil(plan.length * fps), ctx = new OfflineAudioContext(2, Math.ceil(plan.length * rate), rate), film = createFilmSound(ctx, tape, plan); let k = 0, bad = null;
  const next = () => { if (k >= n) return; const at = k / fps; ctx.suspend(at).then(() => { try { if (!stop() && !bad) { film.step(at, 1 / fps); onstep?.(k / n); k++; next(); } } catch (e) { bad = e; } ctx.resume(); }, () => 0); };
  film.step(0, 1 / fps); k = 1; next(); const out = await ctx.startRendering(); if (bad) throw bad; return stop() ? null : out;
}
