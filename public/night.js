// Night racing. One low-resolution map says how much floodlight or street light falls on each spot of the ground; every lit
// material reads it, so a floodlit lap through a lit city costs no more lamps than the day does.
import * as THREE from 'three';

export const NIGHT = { uNight: { value: 0 }, uGlow: { value: null }, uBox: { value: new THREE.Vector4(0, 0, 1, 1) } };
/** Red: circuit floodlights. Green: street lamps. */
export function lightMap(c, w) {
  const { x0, x1, y0, y1 } = w.box, W = x1 - x0, H = y1 - y0, S = 1024, el = document.createElement('canvas'); el.width = el.height = S; const g = el.getContext('2d'); g.fillStyle = '#000'; g.fillRect(0, 0, S, S); g.globalCompositeOperation = 'lighter'; g.lineJoin = g.lineCap = 'round'; const X = x => (x - x0) / W * S, Y = y => (y - y0) / H * S, k = S / Math.max(W, H);
  const line = (pts, width, color, close) => { g.beginPath(); pts.forEach(([x, y], i) => (i ? g.lineTo(X(x), Y(y)) : g.moveTo(X(x), Y(y)))); if (close) g.closePath(); g.lineWidth = Math.max(1, width * k); g.strokeStyle = color; g.stroke(); };
  const lap = c.points.filter((_, i) => i % 2 === 0).map(p => [p.x, p.y]); for (let i = 0, was = 0; i < 26; i++) { const f = i / 25, now = 255 * f * f, a = Math.round(now) - was; was += a; if (a) line(lap, 200 - 154 * f, `rgb(${a},0,0)`, true); }        // many thin steps: on bare sand a few wide ones showed as rings
  for (const [wd, a] of [[46, 14], [40, 16], [34, 20], [28, 28], [22, 36]]) { g.beginPath(); for (const s of w.streets) s.pts.forEach(([x, y], i) => (i ? g.lineTo(X(x), Y(y)) : g.moveTo(X(x), Y(y)))); g.lineWidth = Math.max(1, wd * k); g.strokeStyle = `rgb(0,${a},0)`; g.stroke(); } for (const q of w.quays) line(q, 16, 'rgb(0,110,0)'); for (const b of w.marks) line([[b.x, b.y], [b.x + 1, b.y]], b.d * 1.2, 'rgb(0,120,0)');
  const pool = (b, full, ink, wide) => { const co = Math.cos(b.rot) * Math.max(.5, b.w - b.d) / 2, si = Math.sin(b.rot) * Math.max(.5, b.w - b.d) / 2; for (let i = 0, was = 0; i < 24; i++) { const f = i / 23, a = Math.round(full * f * (2 - f)) - was; was += a; if (a > 0) line([[b.x - co, b.y - si], [b.x + co, b.y + si]], Math.min(b.w, b.d) + wide * (.75 - f), ink(a)); } };      // light that fades out toward its edge
  if (w.park) { for (const [wd, a] of [[34, 12], [25, 18], [17, 24], [10, 16]]) for (const q of w.park.paths) line(q, wd, `rgb(0,${a},0)`); for (const b of w.park.rides) if (!w.marks.includes(b)) pool(b, 120, a => `rgb(0,${a},0)`, 34); }      // the theme park glows along its paths and round every ride
  if (w.karting) pool(w.karting.plot, 176, a => `rgb(${a},0,0)`, 110);      // floodlit from edge to edge
  for (const q of w.roads || []) if (q.v !== undefined) { line(q.pts, 34, 'rgb(0,34,0)'); line(q.pts, 18, 'rgb(0,70,0)'); } for (const b of w.country?.aprons || []) line([[b.x, b.y], [b.x + 1, b.y]], b.w, 'rgb(0,110,0)');
  const t = new THREE.CanvasTexture(el); t.flipY = false; t.generateMipmaps = false; t.minFilter = THREE.LinearFilter; NIGHT.uGlow.value?.dispose(); NIGHT.uGlow.value = t; NIGHT.uBox.value.set(x0, y0, 1 / W, 1 / H);
}
/** Teach every standard material under `root` to read the map. material.userData: neon = shines by itself, lit = share of the floodlight it takes. */
export function nightify(root) {
  const seen = new Set(); root.traverse(o => { for (const m of [o.material].flat()) { if (!m?.isMeshStandardMaterial || m.userData.nightly || seen.has(m)) continue; seen.add(m); m.userData.nightly = true;
    const first = m.onBeforeCompile, key = m.customProgramCacheKey.bind(m), own = key(), neon = { value: m.userData.neon || 0 }, lit = { value: m.userData.lit ?? 1 }; m.customProgramCacheKey = () => own + '|night';
    m.onBeforeCompile = function (s, r) { first?.call(m, s, r); Object.assign(s.uniforms, NIGHT, { uNeon: neon, uLit: lit });
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vNW;').replace('#include <project_vertex>', '#include <project_vertex>\nvec4 nw = vec4(transformed, 1.);\n#ifdef USE_INSTANCING\nnw = instanceMatrix * nw;\n#endif\nvNW = (modelMatrix * nw).xyz;');
      s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vNW; uniform float uNight, uNeon, uLit; uniform sampler2D uGlow; uniform vec4 uBox; vec3 glowAdd = vec3(0.); float outGlow = 0.;')
        .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\nif (uNight > 0.) { vec2 gu = vec2(vNW.x - uBox.x, -vNW.z - uBox.y) * uBox.zw, gc = clamp(gu, 0., 1.), go = abs(gu - gc) / uBox.zw; vec4 fl = mix(texture2D(uGlow, gc), vec4(0., outGlow, 0., 1.), smoothstep(0., 45., max(go.x, go.y))); totalEmissiveRadiance += uNight * (diffuseColor.rgb * (uLit * (vec3(1., .97, .90) * fl.r * .95 + vec3(1., .74, .44) * fl.g * .42) + uNeon) + glowAdd); }'); };
    m.needsUpdate = true; } });
}
