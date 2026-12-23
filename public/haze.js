// How the land beyond the edge of the map fades away: everything that can be seen out there, on the ground or moving, asks here.
import * as THREE from 'three';

/** What every material out here knows: the edge of the map, the place looked at with the distance at which the land is gone, and the fog. */
export const HAZE = { uMap: { value: new THREE.Vector4() }, uFocus: { value: new THREE.Vector3(0, 0, 1) }, uVeil: { value: new THREE.Vector2(1e5, 2e5) } };
export const GONE = 'float gone(vec2 p) { return smoothstep(uFocus.z * .42, uFocus.z, min(length(max(max(uMap.xy - p, p - uMap.zw), 0.)), length(p - uFocus.xy))); }';
export const VARS = 'uniform vec4 uMap; uniform vec3 uFocus; uniform vec2 uVeil; ';
/** cut: leave out what lies under the map itself; glow: how much of the street lighting falls on it at night. */
export function hazy(m, cut = false, glow = '') {
  const first = m.onBeforeCompile, key = m.customProgramCacheKey.bind(m), own = key(); m.customProgramCacheKey = () => own + '|haze' + cut + glow;
  m.onBeforeCompile = function (s, r) { first?.call(m, s, r); Object.assign(s.uniforms, HAZE); s.fragmentShader = s.fragmentShader.replace('void main() {', `${VARS}${GONE}\nvoid main() {${cut ? '\nif (vNW.x > uMap.x - 5. && vNW.x < uMap.z + 5. && -vNW.z > uMap.y - 5. && -vNW.z < uMap.w + 5. && vSeam < .5) discard;' : ''}${glow && `\noutGlow = ${glow};`}`).replace('#include <fog_fragment>', '#include <fog_fragment>\n{ float g = gone(vec2(vNW.x, -vNW.z)); gl_FragColor.rgb = g > .995 ? fogColor : mix(gl_FragColor.rgb, fogColor, g); }'); }; return m;
}
/** Small screens and small machines get less of all this. */
export const slim = () => Math.min(innerWidth, innerHeight) < 600 || (navigator.hardwareConcurrency || 8) < 5;
