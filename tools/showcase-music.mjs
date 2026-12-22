// The music of the showcase video, worked out sample by sample: nothing is recorded or borrowed. 120 beats a minute, so a beat is half a second.
//   score(seconds, cuts, marks) gives a WAV file. cuts: [{ name, at, sec, loud }], marks: [{ what: 'click' | 'caption' | 'corner' | 'closed' | 'lamp' | 'go', at }]
const R = 44100, TAU = Math.PI * 2, hz = n => 440 * 2 ** ((n - 69) / 12);
const CHORDS = [[45, 57, 60, 64, 67], [41, 57, 60, 65, 69], [48, 55, 60, 64, 67], [43, 55, 59, 62, 67]];      // A minor 7, F, C, G: two seconds each

export function score(seconds, cuts, marks) {
  const n = Math.ceil(seconds * R), L = new Float32Array(n), Q = new Float32Array(n), wet = new Float32Array(n); let seed = 9; const noise = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 2147483648 - 1; };
  /** One sound: f(second, second into its life) for `len` seconds. pan -1 left, 1 right; echo how much of it goes into the room. */
  const lay = (at, len, f, gain = 1, pan = 0, echo = 0) => { const a = Math.max(0, Math.round(at * R)), e = Math.min(n, a + Math.round(len * R)), l = gain * Math.cos((pan + 1) * Math.PI / 4), r = gain * Math.sin((pan + 1) * Math.PI / 4); for (let i = a; i < e; i++) { const v = f((i - a) / R); L[i] += v * l; Q[i] += v * r; wet[i] += v * gain * echo; } };
  const cut = name => cuts.find(c => c.name === name)?.at ?? -1, loud = t => { const c = cuts.findLast(q => q.at <= t); return !c ? .8 : c.name === 'opening' && t - c.at < c.sec * .62 ? .25 : c.name === 'share' && t - c.at >= 4 ? .45 : c.loud ?? .8; };
  const open = cut('opening'), drums = open < 0 ? 0 : cuts.find(c => c.name === 'opening').sec, last = cut('share') < 0 ? seconds : cut('share') + 4, hush = cut('start'), green = marks.find(m => m.what === 'go')?.at ?? hush, still = t => hush >= 0 && t >= hush - .01 && t < green - .06;      // the drums wait for the green light

  for (let bar = 0; bar * 2 < seconds; bar++) {
    const t = bar * 2, C = CHORDS[bar % 4], up = loud(t + .01);
    C.slice(1).forEach((m, k) => { const f = hz(m), d = 1.003 + k * .0007; lay(t, 2.5, s => { const env = Math.min(1, s / .35) * Math.min(1, Math.max(0, (2.5 - s) / .5)); let v = 0; for (let h = 1; h <= 5; h++) v += (Math.sin(TAU * f * h * s) + Math.sin(TAU * f * d * h * s)) / (h * h); return v * env; }, .028, (k - 1.5) * .45, .6); });      // the bed
    for (let q = 0; q < 16; q++) { const at = t + q / 8, on = [1, 0, 0, 1, 0, 0, 1, 0, 1, 0, 0, 1, 0, 1, 0, 0][q]; if (at >= seconds || !on || at >= last + .1) continue; const f = hz(C[1 + (q * 3 + bar) % 4] + 12); lay(at, .5, s => (Math.sin(TAU * f * s) + .35 * Math.sin(TAU * f * 2 * s) * Math.exp(-s * 14)) * Math.exp(-s * 9) * Math.min(1, s / .003), .075 * Math.max(.5, up), q % 4 < 2 ? -.5 : .5, .8); }
    for (let q = 0; q < 4; q++) {
      const at = t + q / 2; if (at < drums || at >= last || at >= seconds || still(at)) continue; const g = loud(at);
      lay(at, .32, s => Math.sin(TAU * (47 * s + 9 * (1 - Math.exp(-s * 34)) / 3.4 * 1.6)) * Math.exp(-s * 11) * Math.min(1, s / .002), .5 * g); if (q % 2) { let b = 0; lay(at, .2, s => { const x = noise(), y = x - b; b = x * .6 + b * .4; return y * Math.exp(-s * 24); }, .11 * g, 0, .5); }
      for (const e of [0, .25]) { let p = 0; lay(at + e, .06, s => { const x = noise(), y = x - p; p = x; return y * Math.exp(-s * (e ? 55 : 95)); }, (e ? .05 : .03) * g, .25); }
      for (const [e, up] of [[0, 0], [.25, 0], [.375, 12]]) { const f = hz(C[0] - 12 + (up || 0) + (C[0] < 43 ? 12 : 0)); lay(at + e, .22, s => { let v = 0; for (let h = 1; h <= 6; h++) v += Math.sin(TAU * f * h * s) / h * Math.exp(-s * h * 3.2); return v * Math.min(1, s / .004) * Math.min(1, Math.max(0, (.22 - s) / .03)); }, .15 * g); }
    }
  }
  // what happens on the screen
  let step = 0; for (const { what, at } of marks) {
    if (what === 'click') lay(at, .05, s => (Math.sin(TAU * 1900 * s) * Math.exp(-s * 190) + noise() * .4 * Math.exp(-s * 420)), .26, .1, .15);
    if (what === 'caption') { let b = 0; lay(at, .3, s => { b += (noise() - b) * (.05 + s * 1.2); return b * Math.sin(Math.PI * Math.min(1, s / .3)); }, .16, -.2, .3); }
    if (what === 'corner') { const f = hz([57, 60, 64, 67, 69, 72, 76, 79, 81, 84, 88, 91][step++ % 12]); lay(at, .7, s => (Math.sin(TAU * f * s) + .3 * Math.sin(TAU * f * 3 * s) * Math.exp(-s * 18)) * Math.exp(-s * 6) * Math.min(1, s / .003), .13, (step % 5 - 2) * .25, .9); }
    if (what === 'lamp') lay(at, .16, s => Math.sin(TAU * 587 * s) * Math.min(1, s / .004) * Math.min(1, Math.max(0, (.16 - s) / .05)), .12, 0, .5);
    if (what === 'go') { lay(at, .5, s => Math.sin(TAU * 1175 * s) * Math.min(1, s / .004) * Math.exp(-s * 6), .12, 0, .6); let p = 0; lay(at, 1.6, s => { const x = noise(), y = x - p; p = x; return y * Math.exp(-s * 3.4); }, .09, 0, .5); }
    if (what === 'closed') { for (const m of [45, 57, 64, 69, 72]) lay(at, 2.4, s => Math.sin(TAU * hz(m) * s) * Math.exp(-s * 1.7) * Math.min(1, s / .005), .1, (m % 5 - 2) * .2, .8); lay(at, .5, s => Math.sin(TAU * (46 * s + 6 * (1 - Math.exp(-s * 20)) / 2)) * Math.exp(-s * 7), .5); }
  }
  for (const c of cuts.slice(1)) { let b = 0; lay(c.at - .5, .5, s => { b += (noise() - b) * (.02 + .5 * (s / .5) ** 3); return b * (s / .5) ** 2; }, .13, 0, .3); }      // a breath into every cut

  // the room: four echoes that feed back, one pair for each side
  for (const [A, ds] of [[L, [.0797, .1131]], [Q, [.0911, .1277]]]) for (const d of ds) { const D = Math.round(d * R), line = new Float32Array(D); let low = 0; for (let i = 0, k = 0; i < n; i++, k = (k + 1) % D) { const v = line[k]; low += (v - low) * .35; line[k] = wet[i] * .5 + low * .72; A[i] += v * .3; } }
  let peak = 0; for (let i = 0; i < n; i++) { const fade = Math.min(1, i / (R * .02)) * Math.min(1, (n - i) / (R * 1.6)); L[i] = Math.tanh(L[i] * 1.15) * fade; Q[i] = Math.tanh(Q[i] * 1.15) * fade; peak = Math.max(peak, Math.abs(L[i]), Math.abs(Q[i])); } const k = .8 / (peak || 1);
  const b = Buffer.alloc(44 + n * 4); b.write('RIFF', 0); b.writeUInt32LE(36 + n * 4, 4); b.write('WAVEfmt ', 8); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(2, 22); b.writeUInt32LE(R, 24); b.writeUInt32LE(R * 4, 28); b.writeUInt16LE(4, 32); b.writeUInt16LE(16, 34); b.write('data', 36); b.writeUInt32LE(n * 4, 40);
  for (let i = 0; i < n; i++) { b.writeInt16LE(Math.round(L[i] * k * 32767), 44 + i * 4); b.writeInt16LE(Math.round(Q[i] * k * 32767), 46 + i * 4); } return b;
}
