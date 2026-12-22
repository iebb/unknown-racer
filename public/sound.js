// Everything you hear while driving, made on the spot with Web Audio: no recordings. A V6 turbo hybrid is a loop of forty engine
// cycles with uneven firing, played faster or slower with the revs and sent through fixed exhaust resonances; wind, tyres, kerbs,
// gravel and crowd are shaped noise. Call start() from a click: browsers keep audio silent before one.
import { feel } from './feel.js';

const RATE = 44100, CYCLE = 441, FIRE = [0, 90, 240, 330, 480, 570];        // one cycle is two turns of the crank: 441 samples at 12 000 rpm. A 90 degree V6 fires unevenly
const AIR = 343, clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x)), mix = (a, b, f) => a + (b - a) * f;
const dice = s => () => { s = s + 0x6d2b79f5 | 0; let t = Math.imul(s ^ s >>> 15, 1 | s); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };

// ---------------------------------------------------------------- the raw material, plain arrays: [left, right]
/** Take out the constant part and set the loudness. */
export function level(ch, rms) {
  let sum = 0; for (const c of ch) { let m = 0; for (const x of c) m += x; m /= c.length; for (let i = 0; i < c.length; i++) { c[i] -= m; sum += c[i] * c[i]; } }
  const k = rms / Math.sqrt(sum / ch.length / ch[0].length || 1); for (const c of ch) for (let i = 0; i < c.length; i++) c[i] *= k; return ch;
}
/** Exhaust pulses of six cylinders that are not quite alike. The two banks sit left and right. `soft` is the engine being pushed by the car. */
export function engineWave(soft, seed = 7, cycles = 40) {
  const r = dice(seed), n = CYCLE * cycles, L = new Float32Array(n), R = new Float32Array(n), own = FIRE.map(() => 1 + (r() - .5) * .34), w = soft ? 10 : 4.2;
  for (let k = 0; k < cycles; k++) FIRE.forEach((deg, j) => {
    const at = (k + deg / 720) * CYCLE + (r() - .5) * (soft ? 9 : 4), hit = own[j] * (1 + (r() - .5) * (soft ? .9 : .22)) * (soft && r() < .08 ? 1.9 : 1), l = j % 2 ? .45 : 1;
    for (let i = Math.ceil(at), end = i + 260; i < end; i++) { const x = (i - at) / w, y = x / 3 - 1.7; let s = x * Math.exp(1 - x); if (y > 0) s -= .42 * y * Math.exp(1 - y); s *= hit; const m = (i % n + n) % n; L[m] += s * l; R[m] += s * (1.45 - l); }
  });
  return level([L, R], .25);
}
/** Joins the end of a loop to its beginning: the last `m` samples fade into what came before the start. */
const seam = (c, m) => { const n = c.length - m, o = c.slice(0, n); for (let i = 0; i < m; i++) { const f = i / m; o[i] = c[i] * Math.sqrt(f) + c[n + i] * Math.sqrt(1 - f); } return o; };
export function noiseWave(pink, seconds, seed) {
  const r = dice(seed), n = Math.round(seconds * RATE), m = 3000; return level([0, 1].map(() => {
    const c = new Float32Array(n + m); let a = 0, b = 0, d = 0; for (let i = 0; i < n + m; i++) { const w = r() * 2 - 1; if (!pink) { c[i] = w; continue; } a = .99765 * a + w * .099046; b = .963 * b + w * .2965164; d = .57 * d + w * 1.0526913; c[i] = a + b + d + w * .1848; } return seam(c, m); }), .25);
}
/** Stones against the floor: thousands of tiny rings, most faint, a few loud. */
export function gravelWave(seed = 5, seconds = 2) {
  const r = dice(seed), n = seconds * RATE, ch = [new Float32Array(n), new Float32Array(n)];
  for (let k = 0; k < seconds * 700; k++) { const at = Math.floor(r() * n), f = (900 + 4200 * r() * r()) * 6.2832 / RATE, a = r() ** 5 + .04, long = 60 + r() * 260, p = r(); for (let i = 0; i < long * 4; i++) { const s = a * Math.sin(i * f) * Math.exp(-i / long); ch[0][(at + i) % n] += s * p; ch[1][(at + i) % n] += s * (1 - p); } }
  return level(ch, .2);
}
/** Sixteen blocks of a serrated kerb, a second's worth at rate 1. */
export function kerbWave(seed = 3) {
  const r = dice(seed), n = RATE, c = new Float32Array(n); for (let k = 0; k < 16; k++) { const at = Math.floor((k + (r() - .5) * .08) * n / 16), a = .8 + r() * .4; for (let i = 0; i < 2700; i++) c[(at + i + n) % n] += a * Math.sin(i * .0085) * Math.exp(-i / 620); }
  return level([c], .25);
}
/** Unburnt fuel going off in the exhaust: a thump with a ragged edge. */
export function popWave(seed) {
  const r = dice(seed), n = 4200, c = new Float32Array(n), long = 260 + r() * 520, f = .012 + r() * .02; let a = 0; for (let i = 0; i < n; i++) { a += ((r() * 2 - 1) - a) * .42; c[i] = (a * 1.5 + Math.sin(i * f) * .7) * Math.exp(-i / long) * Math.min(1, i / 12) * Math.min(1, (n - i) / 300); }
  return level([c], .16);
}
/** A few dozen people talking at once, each a buzzing throat behind two mouth resonances. */
export function crowdWave(seed = 11, seconds = 5, people = 28) {
  const r = dice(seed), rate = RATE / 2, n = Math.round(seconds * rate), ch = [new Float32Array(n), new Float32Array(n)];
  for (let p = 0; p < people; p++) {
    const f0 = 95 + r() * 170, pan = r(), loud = .3 + r() * r(); let at = Math.floor(r() * n), end = at + n - 4000;
    while (at < end) {
      const len = Math.floor((.09 + r() * .19) * rate), g0 = f0 * (.86 + r() * .3), F = [280 + r() * 520, 900 + r() * 1400], q = F.map(f => { const w = 6.2832 * f / rate, d = Math.exp(-Math.PI * (70 + f * .06) / rate); return [2 * d * Math.cos(w), -d * d, 0, 0, 1 - d]; }); let ph = 0;
      for (let i = 0; i < len; i++) { ph += g0 * (1 - .12 * i / len) / rate; const buzz = (ph % 1) * 2 - 1 + (r() - .5) * .35; let s = 0; q.forEach((o, j) => { const y = buzz * o[4] + o[0] * o[2] + o[1] * o[3]; o[3] = o[2]; o[2] = y; s += y * (j ? .8 : 1); }); s *= Math.sin(Math.PI * i / len) * loud; const m = (at + i) % n; ch[0][m] += s * pan; ch[1][m] += s * (1 - pan); }
      at += len + Math.floor((r() < .25 ? .1 + r() * .7 : .01 + r() * .04) * rate);
    }
  }
  return level(ch, .16);
}
/** Echo of a concrete tube: a few hard early reflections, then a tail that loses its treble first. Browsers only take an echo made at the rate the device runs at. */
export function tunnelEcho(rate = RATE, seed = 21, seconds = 1.7) {
  const r = dice(seed), n = Math.round(seconds * rate), ch = [0, 1].map(k => { const c = new Float32Array(n); let a = 0; for (let i = 0; i < n; i++) { const t = i / rate; a += ((r() * 2 - 1) - a) * mix(.75, .1, Math.min(1, t * 1.4)); c[i] = a * Math.exp(-t * 3.6) * Math.min(1, t / .012); } for (const [ms, g] of [[9, .9], [17, .7], [26, .6], [38, .45], [55, .35]]) c[Math.floor((ms + k * 1.7) * rate / 1000)] += g * (r() < .5 ? -1 : 1); return c; });
  return level(ch, .05);
}
let stock = null; const material = () => stock ||= { on: engineWave(false), off: engineWave(true, 8), white: noiseWave(false, 3, 1), pink: noiseWave(true, 5, 2), gravel: gravelWave(), kerb: kerbWave(), pops: [31, 32, 33, 34, 35, 36].map(popWave), crowd: crowdWave() };

/** How loud the grandstands are at a spot, 0 to 1. `stands` as placeStands of stands.js returns them. */
export function crowdAt(stands, x, y) { let near = 1e9; for (const s of stands || []) near = Math.min(near, Math.hypot(s.mx - x, s.my - y)); return clamp(1 - (near - 18) / 95); }

/** Doppler factor for a source moving at (sx, sy) and an ear moving at (ex, ey); (nx, ny) points from the source to the ear. */
export const doppler = (nx, ny, sx, sy, ex, ey) => clamp((AIR - (ex * nx + ey * ny)) / (AIR - (sx * nx + sy * ny)), .5, 2);

// ---------------------------------------------------------------- the instrument
/**
 * createSound() returns
 *   start()                      from a click; builds everything and fades in. False where there is no Web Audio
 *   stop()                       fades out, then ends every source and closes the audio device. Promise
 *   update(car, dt, extra)       each frame. extra: { gas, brake, tunnel: 0..1, crowd: 0..1 }, all optional
 *   others(list, listener)       each frame: the other cars, { x, y, z, h, v, gear?, rpm?, gas? }, and who hears them, { x, y, z, h, v? }, in map coordinates
 *   hold(on)                     silence while the game is paused, without losing anything
 *   event(name, strength)        'light' | 'go' | 'hit' | 'cheer' | 'gun' | 'best' | 'shift' | 'backfire'
 *   setVolume(0..1), playing     may be used before start()
 * Options: top is the limiter, the revs that car.rpm 1 stands for, and idle the least the engine turns; voices is how many other cars sound at once.
 */
export function createSound({ context = null, random = Math.random, idle = 4000, top = 12500, voices = 5 } = {}) {
  const revs = r => top * (r ** 8 + (idle / top) ** 8) ** .125; let rig = null, volume = .8, me = {}; const loud = () => volume * volume;

  function build(ctx) {
    const src = [], M = material(), t0 = ctx.currentTime, buffer = (ch, rate = RATE) => { const b = ctx.createBuffer(ch.length, ch[0].length, rate); ch.forEach((c, i) => b.getChannelData(i).set(c)); return b; };
    const gain = (v, ...to) => { const g = ctx.createGain(); g.gain.value = v; for (const x of to) g.connect(x); return g; };
    const filter = (type, f, q, to, db = 0) => { const b = ctx.createBiquadFilter(); b.type = type; b.frequency.value = f; b.Q.value = q; b.gain.value = db; b.connect(to); return b; };
    const pan = (p, to) => { if (!ctx.createStereoPanner) return gain(1, to); const n = ctx.createStereoPanner(); n.pan.value = p; n.connect(to); return n; };
    const loop = (b, to, rate = 1, at = 0) => { const s = ctx.createBufferSource(); s.buffer = b; s.loop = true; s.playbackRate.value = rate; for (const x of [to].flat()) s.connect(x); s.start(t0, at); src.push(s); return s; };
    const tone = (type, f, ...to) => { const o = ctx.createOscillator(); o.type = type; o.frequency.value = f; for (const x of to) o.connect(x); o.start(t0); src.push(o); return o; };
    const bend = (fn, over = 'none') => { const s = ctx.createWaveShaper(), c = new Float32Array(2049); for (let i = 0; i < 2049; i++) c[i] = fn(i / 1024 - 1); s.curve = c; s.oversample = over; return s; };
    const B = { on: buffer(M.on), off: buffer(M.off), white: buffer(M.white), pink: buffer(M.pink), gravel: buffer(M.gravel), kerb: buffer(M.kerb), pops: M.pops.map(p => buffer(p)), crowd: buffer(M.crowd, RATE / 2), echo: buffer(tunnelEcho(ctx.sampleRate), ctx.sampleRate) };

    // out: tunnel colour, compressor, volume, and a rounded ceiling that nothing gets past
    const guard = bend(x => { const y = Math.abs(x * 2); return Math.sign(x) * (y < .7 ? y : .7 + .27 * Math.tanh((y - .7) / .27)); }); guard.connect(ctx.destination);
    const master = gain(0, guard), squash = ctx.createDynamicsCompressor(); Object.entries({ threshold: -15, knee: 12, ratio: 9, attack: .004, release: .19 }).forEach(([k, v]) => { squash[k].value = v; }); squash.connect(master);
    const boom = filter('peaking', 430, .9, squash), low = filter('lowshelf', 170, .7, boom), dry = gain(1, low), wet = gain(0, squash), echo = ctx.createConvolver(); echo.buffer = B.echo; echo.connect(wet);
    const hall = gain(0, echo), near = gain(1, dry, hall), air = gain(1, dry), crowd = gain(0, dry), fx = gain(1, dry);

    // engine: pulses, a little overload, the pipes, then a gate for gear changes and one for the pit limiter
    const stutter = gain(1, gain(.3, near)), cut = gain(1, stutter), lp = filter('lowpass', 2500, .6, cut), pipes = [[2950, 1.5, 7], [1280, 1.4, 6], [600, 1.1, 5]].reduce((to, [f, q, db]) => filter('peaking', f, q, to, db), filter('highshelf', 1700, .7, lp, 6)), hp = filter('highpass', 120, .8, pipes);
    const heat = bend(x => Math.tanh(x * 2.4) / 1.4, '2x'); heat.connect(hp); const gOn = gain(0, heat), gOff = gain(0, heat), rasp = gain(0, filter('bandpass', 2600, .7, cut)), bite = gain(0, rasp.gain);
    const on = loop(B.on, [gOn, bite]), off = loop(B.off, gOff); loop(B.white, rasp, 1, .4); const beat = gain(0, stutter.gain); tone('square', 13.5, filter('lowpass', 160, .5, beat));
    // turbo and electric motors
    const whistle = gain(0, near), spool = tone('sine', 2600, whistle), spool2 = tone('sine', 2618, gain(.6, whistle)), hiss = gain(0, near), hissF = filter('bandpass', 4200, 5, hiss); loop(B.white, hissF, 1, 1.1); const motor = gain(0, near), motorA = tone('triangle', 400, motor), motorB = tone('sine', 808, gain(.35, motor));
    // wind and road
    const wind = gain(0, air), windF = filter('lowpass', 500, .4, wind); loop(B.pink, filter('highpass', 110, .5, windF)); const road = gain(0, near); loop(B.pink, filter('lowpass', 230, .5, road), .8, 2);
    // tyres: a howl of three reeds whose pitch shivers, and the scrub of rubber
    const howl = gain(0, near), howlF = filter('bandpass', 1050, .9, howl), shiver = gain(70), reeds = [['sawtooth', 1, .5], ['triangle', 1.497, .55], ['sawtooth', 2.21, .22]].map(([type, k, g]) => { const o = tone(type, 700 * k, gain(g, howlF)); shiver.connect(o.detune); return [o, k]; }); loop(B.white, gain(9, filter('lowpass', 22, .5, shiver)), .7);
    const scrub = gain(0, near), scrubF = filter('bandpass', 420, .8, scrub); loop(B.pink, scrubF, 1.1, 1.3); const shriek = gain(0, near), shriekF = filter('bandpass', 1500, 7, shriek); loop(B.white, shriekF, 1, 2);
    // under the floor
    const kerb = gain(0, near), rattle = gain(0, filter('bandpass', 1700, 1.2, near)), kerbs = loop(B.kerb, [filter('lowpass', 950, .7, kerb), gain(1, rattle.gain)]), rattled = gain(0, rattle); loop(B.white, rattled, .9);
    const grass = gain(0, near); loop(B.pink, filter('lowpass', 480, .6, grass), .7); loop(B.white, filter('bandpass', 3300, .7, gain(.16, grass)), .8); const sand = gain(0, near), stones = loop(B.gravel, sand); loop(B.pink, filter('lowpass', 260, .6, gain(.8, sand)), .6);
    const scrape = gain(0, near); loop(B.white, filter('bandpass', 2150, 1.4, scrape), .8, .9);
    // people
    loop(B.crowd, crowd); loop(B.crowd, gain(.7, crowd), .83, 2.3); const roar = gain(0, crowd); loop(B.pink, filter('bandpass', 900, .7, roar), 1, 3);
    // other cars
    const pack = Array.from({ length: voices }, (_, i) => { const p = pan(0, near), g = gain(0, p), f = filter('lowpass', 2000, .5, g), form = filter('peaking', 620, 1.1, f, 6), whoosh = gain(0, p); return { of: null, free: 0, pan: p, g, f, whoosh, s: loop(B.on, form, 1, i * .07), w: loop(B.pink, filter('bandpass', 700, .6, whoosh), 1, i * .6) }; });
    return { ctx, src, B, gain, filter, pan, near, fx, dry, low, boom, wet, hall, master, stutter, cut, lp, hp, gOn, gOff, rasp, bite, on, off, beat, whistle, spool, spool2, hiss, hissF, motor, motorA, motorB, wind, windF, road, howl, howlF, reeds, scrub, scrubF, shriek, shriekF, kerb, kerbs, rattled, grass, sand, stones, scrape, crowd, roar, pack, gust: 0, turbo: 0, blip: 0, over: 0, gear: 0, was: 0, struck: -1, gas: 0, tunnel: 0 };
  }
  /** Glide a setting to a value. Unchanged ones are left alone, which is most of them. */
  const to = (p, v, tau = .04) => { if (!Number.isFinite(v) || Math.abs(v - (p.was ?? 1e9)) < Math.abs(v) * .002 + 1e-6) return; p.was = v; p.setTargetAtTime(v, rig.ctx.currentTime, tau); };
  /** One-shots clear up after themselves. */
  const shot = (buf, into, g, { rate = 1, at = 0, from = 0, len, fade } = {}) => { const { ctx } = rig, s = ctx.createBufferSource(), a = rig.gain(g, into), t = ctx.currentTime + at; s.buffer = buf; s.playbackRate.value = rate; s.connect(a); if (fade) { a.gain.setValueAtTime(g, t); a.gain.setTargetAtTime(0, t, fade); } s.start(t, from, len ?? (fade ? fade * 7 : undefined)); s.onended = () => { s.disconnect(); a.disconnect(); }; };
  const note = (type, f, g, len, { at = 0, end = f, into = rig.fx, soft = .004 } = {}) => { const { ctx } = rig, o = ctx.createOscillator(), a = rig.gain(0, into), t = ctx.currentTime + at; o.type = type; o.frequency.setValueAtTime(f, t); if (end !== f) o.frequency.exponentialRampToValueAtTime(end, t + len); a.gain.setValueAtTime(0, t); a.gain.linearRampToValueAtTime(g, t + soft); a.gain.setValueAtTime(g, t + Math.max(soft, len * .4)); a.gain.exponentialRampToValueAtTime(g * .001, t + len); o.connect(a); o.start(t); o.stop(t + len + .02); o.onended = () => { o.disconnect(); a.disconnect(); }; };
  const pop = (g, at = 0) => shot(rig.B.pops[Math.floor(random() * 6)], rig.near, g, { rate: .75 + random() * .7, at });

  function crash(s) {
    const { B, near, filter } = rig, f = filter('lowpass', 900 + s * 3200, .6, near); note('sine', 135, .5 * s + .12, .16 + s * .2, { end: 38, into: near }); shot(B.pink, f, .9 * s + .1, { from: random() * 3, fade: .05 + s * .07 });
    for (let i = 0; i < 2 + s * 7; i++) shot(B.pops[i % 6], near, (.25 + random() * .5) * s, { rate: 1.6 + random() * 2.2, at: random() * random() * .35 }); if (s > .35) for (const k of [1, 1.79, 2.87]) note('triangle', 395 * k * (.95 + random() * .1), .05 * s / k, .22 + .2 * random(), { into: near });
    setTimeout?.(() => f.disconnect(), 1500);
  }
  function shift(up) {
    const { cut, ctx } = rig, t = ctx.currentTime, g = cut.gain; g.cancelScheduledValues(t); g.setTargetAtTime(up ? .08 : .3, t, .004); g.setTargetAtTime(1, t + (up ? .042 : .028), .011);
    if (up) pop(.1 + .13 * rig.gas, .012); else { rig.blip = 1; rig.over = Math.max(rig.over, .8); pop(.16, .03); }
  }
  const EVENTS = {
    light: s => { note('sine', 660, .2 * s, .2); note('triangle', 1320, .05 * s, .16); }, go: s => { note('sine', 990, .22 * s, .55); note('triangle', 1980, .06 * s, .5); note('sine', 1485, .07 * s, .5); },
    hit: s => crash(clamp(s, .1, 1)), shift: s => shift(s > 0), backfire: s => pop(.6 * s),
    best: s => [[784, 0], [1047, .1], [1319, .2]].forEach(([f, at]) => note('sine', f, .13 * s, .34, { at })),
    gun: s => { for (let k = 0; k < 4; k++) { const at = k * .06 + random() * .05; note('sawtooth', 310, .05 * s, .3, { at, end: 520, into: rig.near }); shot(rig.B.white, rig.near, .05 * s, { at, from: random(), fade: .09 }); for (let i = 0; i < 9; i++) shot(rig.B.pops[i % 6], rig.near, .16 * s, { rate: 2.6, at: at + i * .031 }); } },
    cheer: s => { const g = rig.roar.gain, c = rig.crowd.gain, t = rig.ctx.currentTime; g.cancelScheduledValues(t); g.setTargetAtTime(1.5 * s, t, .25); g.setTargetAtTime(0, t + 1.6, .9); if ((c.was || 0) < .3) to(c, .3, .2); },
  };

  function update(car, dt, extra = {}) {
    if (!car) return; const m = feel(car, dt, me, extra), wall = !rig; if (wall) return; const R = rig, t = R.ctx.currentTime, V = m.v, fast = Math.min(1.1, V / 90), roll = Math.min(1, V / 10), tun = clamp(+extra.tunnel || 0), load = m.gas;
    R.self = car; dt = clamp(dt || 0, 0, .1);
    // gear changes, the blip going down, the bangs after lifting off
    if (R.gear && m.gear !== R.gear && V > 4) shift(m.gear > R.gear); R.gear = m.gear; R.blip *= Math.exp(-dt * 10); if (R.gas > .5 && load < .2 && m.rpm > .3) { R.over = 1; if (R.turbo > .45) { shot(R.B.white, R.hissF, .5 * R.turbo, { from: random() * 2, fade: .07 }); } } R.gas = load; R.over = load > .3 ? 0 : R.over * Math.exp(-dt * (m.brake > .3 ? .55 : 1.3));
    const bang = (1 - load) * R.over * m.rpm * 17 + (m.limited ? 5 : 0); if (random() < bang * dt) pop((.07 + .24 * random() * random()) * (.5 + m.rpm * .6), random() * dt);
    // revs: car.rpm runs from tickover to the limiter. Spinning wheels let the engine run ahead of the road
    const rpm = revs(clamp(m.rpm + R.blip * .04 + (car.rpm === undefined ? m.spin * .08 : 0), 0, 1.04)) + Math.sin(t * 31) * 22, rate = rpm / 12000, power = .25 + .75 * m.rpm;
    to(R.on.playbackRate, rate, .016); to(R.off.playbackRate, rate, .016); to(R.gOn.gain, (.1 + .8 * load + R.blip * .3) * (.62 + .38 * m.rpm), .02); to(R.gOff.gain, (1 - load) * (.34 + .22 * m.rpm), .03); to(R.lp.frequency, 1300 + load * (2400 + 5200 * m.rpm) + 1900 * m.rpm + R.blip * 1800, .025); to(R.hp.frequency, 60 + 190 * m.rpm, .05); to(R.bite.gain, (.2 + 1.1 * load) * power, .03);
    to(R.beat.gain, m.limited * .42, .02); to(R.stutter.gain, 1 - m.limited * .42, .02);
    // turbo lags behind the pedal; the electric motor sings when it brakes the car
    R.turbo += (load * (.25 + .75 * m.rpm) - R.turbo) * (1 - Math.exp(-dt * (load > .3 ? 2.6 : 3.8))); const w = 2300 + R.turbo * 5200; to(R.spool.frequency, w, .05); to(R.spool2.frequency, w * 1.007, .05); to(R.whistle.gain, .024 * R.turbo ** 1.6, .06); to(R.hissF.frequency, w * .82, .05); to(R.hiss.gain, .05 * R.turbo ** 2 + .02, .06);
    to(R.motorA.frequency, 160 + V * 31, .04); to(R.motorB.frequency, 325 + V * 62.7, .04); to(R.motor.gain, roll * (.004 + .03 * m.brake * Math.min(1, V / 25) + .008 * load), .06);
    // wind with gusts, less of it in a tunnel
    R.gust += (random() - .5) * dt * 9 - R.gust * dt * 1.4; to(R.wind.gain, fast * fast * .62 * (1 + clamp(R.gust, -.35, .35)) * (1 - .35 * tun), .09); to(R.windF.frequency, 320 + V * 17 + R.gust * 250, .09); to(R.road.gain, .34 * Math.min(1, V / 60), .08);
    // tyres
    const slip = m.slip ** 1.4, lock = m.lock ** 1.2, spin = m.spin, hard = m.sand || m.grass ? .15 : 1, pitch = (610 + 190 * m.slip + 300 * m.lock + V * 1.6 - 130 * spin) * (1 + R.gust * .05); for (const [o, k] of R.reeds) to(o.frequency, pitch * k, .05);
    to(R.howlF.frequency, pitch * 1.45, .05); to(R.howl.gain, hard * Math.min(.62, slip * .46 + lock * .5 + spin * .32) * Math.min(1, V / 7 + spin), .04); to(R.scrub.gain, hard * Math.min(1.1, slip * .95 + lock * .7 + spin * .75 + m.turn * .1) * Math.max(roll, spin), .045); to(R.scrubF.frequency, 330 + V * 3.5, .08); to(R.shriek.gain, hard * lock * .85 * Math.min(1, V / 14), .03); to(R.shriekF.frequency, 1450 + V * 7, .06);
    // kerbs every 62 cm, grass, sand, and walls
    to(R.kerbs.playbackRate, clamp(V / .62 / 16, .05, 9), .03); to(R.kerb.gain, m.kerb * roll * .95, .02); to(R.rattled.gain, m.kerb * roll * .5, .02);
    to(R.grass.gain, m.grass * Math.min(1, V / 28) * 1.5, .06); to(R.sand.gain, m.sand * Math.min(1, V / 16) * .95, .05); to(R.stones.playbackRate, .55 + V / 55, .06);
    if (m.hit > R.was + .05 && t - R.struck > .13) { R.struck = t; crash(clamp(m.hit * .9, .12, 1)); } R.was = m.hit; to(R.scrape.gain, Math.max(car.scrape ? .22 * roll : 0, m.hit > .02 ? Math.min(.3, m.hit * .8) * roll : 0), .03);
    // tunnel: echo, more bass, and the engine thrown back by the walls
    R.tunnel = tun; to(R.hall.gain, tun, .09); to(R.wet.gain, tun * 1.7, .09); to(R.low.gain, tun * 5.5, .1); to(R.boom.gain, tun * 3.5, .1); to(R.crowd.gain, clamp(+extra.crowd || 0) ** 1.3 * .62 * (1 - tun), .25);
  }

  /** The nearest few cars get a voice each and keep it while they stay near, so nothing jumps from one car to another. */
  function others(list, ear) {
    if (!rig || !ear) return; const R = rig, t = R.ctx.currentTime, h = ear.h || 0; let ex = 0, ey = 0;
    if (Number.isFinite(ear.v)) { ex = ear.v * Math.cos(h); ey = ear.v * Math.sin(h); } else { const p = R.ear, s = p ? t - p.t : 0; if (s > .004 && s < .5) { const k = 1 - Math.exp(-s * 12), d = Math.hypot(ear.x - p.x, ear.y - p.y) / s; if (d < 150) { p.vx += ((ear.x - p.x) / s - p.vx) * k; p.vy += ((ear.y - p.y) / s - p.vy) * k; } } if (!p || s > .004) R.ear = { x: ear.x, y: ear.y, t, vx: p?.vx || 0, vy: p?.vy || 0 }; ex = R.ear.vx; ey = R.ear.vy; }
    const close = []; for (const o of list || []) { if (!o || o === R.self || o === ear || o.gone) continue; const d = Math.hypot(o.x - ear.x, o.y - ear.y, ((o.z || 0) - (ear.z || 0)) * 2); if (d < 280) close.push([d, o.id ?? o, o]); } close.sort((a, b) => a[0] - b[0]); close.length = Math.min(close.length, R.pack.length);
    for (const q of R.pack) if (q.of !== null && !close.some(c => c[1] === q.of)) { q.of = null; q.free = t + .22; to(q.g.gain, 0, .045); to(q.whoosh.gain, 0, .045); }
    for (const [d, key, o] of close) {
      let q = R.pack.find(p => p.of === key); if (!q) { q = R.pack.find(p => p.of === null && p.free <= t); if (!q) continue; q.of = key; q.m = {}; q.seen = t; }
      const m = feel(o, t - q.seen, q.m, o); q.seen = t; const nx = (ear.x - o.x) / (d || 1), ny = (ear.y - o.y) / (d || 1), oh = o.h || 0, shiftBy = doppler(nx, ny, o.v * Math.cos(oh) || 0, o.v * Math.sin(oh) || 0, ex, ey), tail = .5 - .5 * (Math.cos(oh) * nx + Math.sin(oh) * ny), side = Math.sin(Math.atan2(-ny, -nx) - h);
      const far = 1 / (1 + (d / 9) ** 1.35), rpm = revs(m.rpm); if (q.gear && q.gear !== m.gear) q.dip = t + .05; q.gear = m.gear;
      to(q.s.playbackRate, rpm / 12000 * shiftBy, .022); to(q.g.gain, (t < (q.dip || 0) ? .25 : 1) * far * (.3 + .5 * m.gas) * (.72 + .5 * tail), .03); to(q.f.frequency, clamp((700 + 5200 * m.gas * (.4 + m.rpm)) * (.45 + .75 * tail) / (1 + d / 95), 260, 9000), .04);
      to(q.whoosh.gain, .75 * (m.v / 90) ** 2 / (1 + (d / 6) ** 2), .03); to(q.w.playbackRate, clamp(.7 * shiftBy + m.v / 200, .4, 2), .05); if (q.pan.pan) to(q.pan.pan, clamp(-side * Math.min(1, d / 5) * .85, -1, 1), .03);
    }
  }

  // ---------------------------------------------------------------- on and off
  const doc = globalThis.document, run = (ctx, on = true) => ctx[on ? 'resume' : 'suspend']().catch(() => 0), wake = () => { if (rig?.ctx.state === 'suspended' && !doc.hidden && !held) run(rig.ctx); }, blink = () => { if (rig) run(rig.ctx, !doc.hidden && !held); }; let held = false;       // a hidden page gets no frames, so its engine would drone on
  function start() {
    if (rig) return true; const Ctx = globalThis.AudioContext || globalThis.webkitAudioContext; if (!context && !Ctx) return false;
    const ctx = context || new Ctx({ latencyHint: 'interactive' }); me = {}; rig = build(ctx); rig.master.gain.setTargetAtTime(loud() * .5, ctx.currentTime + .03, .16);
    if (!context) { run(ctx); doc?.addEventListener('visibilitychange', blink); for (const e of ['pointerdown', 'keydown']) doc?.addEventListener(e, wake); } return true;
  }
  async function stop() {
    if (!rig) return; const R = rig, { ctx } = R, t = ctx.currentTime, g = R.master.gain; rig = null; g.cancelScheduledValues(t); g.setTargetAtTime(0, t, .045); doc?.removeEventListener('visibilitychange', blink); for (const e of ['pointerdown', 'keydown']) doc?.removeEventListener(e, wake);
    for (const s of R.src) s.stop(t + .3); if (context) return; await new Promise(ok => setTimeout(ok, 340)); R.master.disconnect(); await ctx.close().catch(() => 0);
  }
  return { start, stop, update, others, hold(on) { if (held === !!on) return; held = !!on; if (rig && !context) blink(); }, get playing() { return !!rig; }, get context() { return rig?.ctx || null; },
    event(name, strength = 1) { if (rig) EVENTS[name]?.(strength); },
    setVolume(v) { volume = clamp(+v || 0); if (rig) { const g = rig.master.gain, t = rig.ctx.currentTime; g.cancelScheduledValues(t); g.setTargetAtTime(loud() * .5, t, .05); } } };
}
