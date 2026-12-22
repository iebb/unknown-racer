// The time of day on circuits raced in daylight: most under a clear midday sky, some in the gold of late afternoon, some in a pale
// morning haze. Only colours change; the sun stays where it is, so shadows and floodlights are untouched. Plain data, no three.js.
const LOOKS = {
  noon: { low: 0xdfe7e6, high: 0x5c94c2, cloud: 0xfafaf5, hills: [0xccdbe0, 0xb8cfd6], flare: 0xffd999, sun: 0xfff1dc, power: 2.4, white: 0xfffaf0, air: 0xffffff, ground: 0x9fb09a, fill: 1.9 },
  gold: { low: 0xf2dcbc, high: 0x7796b8, cloud: 0xffecd2, hills: [0xdcc6b0, 0xc9b5ab], flare: 0xffc470, sun: 0xffd7a3, power: 2.6, white: 0xffedd6, air: 0xfff8f0, ground: 0xa3a184, fill: 1.7 },
  haze: { low: 0xe9ebe6, high: 0x9dbccf, cloud: 0xf6f6f2, hills: [0xd9e1e2, 0xced9db], flare: 0xffeccb, sun: 0xfff4e2, power: 2.05, white: 0xfafaf6, air: 0xf5f9ff, ground: 0xa6b3a4, fill: 2.05 },
};
/** The look of a seed, always the same one: { name, low, high, cloud, hills, flare, sun, power, white, air, ground, fill }. low is also the fog, white is how a white thing looks. */
export function daylight(seed, skies = null) { let h = 2166136261; for (const k of `light${seed}`) h = Math.imul(h ^ k.charCodeAt(0), 16777619) >>> 0; const f = ((h ^ h >>> 15) >>> 0) % 100, name = skies ? skies[f % skies.length] : f < 58 ? 'noon' : f < 82 ? 'gold' : 'haze'; return { name, ...LOOKS[name] }; }

const part = h => [(h >> 16 & 255) / 255, (h >> 8 & 255) / 255, (h & 255) / 255], SWAP = [['vec3(.875, .906, .902)', 'uLow', q => q.low], ['vec3(.36, .58, .76)', 'uHigh', q => q.high], ['vec3(.98, .98, .96)', 'uPuff', q => q.cloud], ['vec3(.80, .86, .88)', 'uHill', q => q.hills[0]], ['vec3(.72, .81, .84)', 'uHill2', q => q.hills[1]], ['vec3(1., .85, .6)', 'uFlare', q => q.flare]];
/** Put a look on the stage of main.js. Call it after the day's colours were set, not at night. Fixed colours in the sky's shader become settings the first time. */
export function dress(look, { scene, sky, air, sun }) {
  const m = sky.material, u = m.uniforms; if (!u.uLow) { let f = m.fragmentShader; for (const [from, name] of SWAP) { u[name] = { value: [0, 0, 0] }; f = `uniform vec3 ${name}; ` + f.replace(from, name); } m.fragmentShader = f; m.needsUpdate = true; } for (const [, name, of] of SWAP) u[name].value = part(of(look));
  scene.background.setHex(look.low); scene.fog.color.setHex(look.low); air.color.setHex(look.air); air.groundColor.setHex(look.ground); air.intensity = look.fill; sun.color.setHex(look.sun); sun.intensity = look.power; return look;
}
