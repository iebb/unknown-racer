import { NIGHT, nightify } from './night.js';
import * as THREE from 'three';
import { OrbitControls } from './vendor/OrbitControls.js';
import { prepare, generate } from './generator.js';
import { buildWorld } from './world.js';
import { createMinimap } from './minimap.js';
import { createDrive, autopilot, pitCrew } from './drive.js';
import { brakeAssist } from './line.js';
import { buildCar } from './props.js';
import { buildCircuit, onRoad, groundAt, dispose } from './scene.js';

const $ = id => document.getElementById(id);
const calm = matchMedia('(prefers-reduced-motion: reduce)').matches, narrow = matchMedia('(max-width: 820px)');
const turnText = (q, short) => q.src.chicane ? 'Chicane' : `${q.ang > 0 ? (short ? 'L' : 'Left') : short ? 'R' : 'Right'} ${Math.round(Math.abs(q.ang) * 57.2958)}°`;
const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const mmss = t => `${Math.floor(t / 60)}:${(t % 60).toFixed(1).padStart(4, '0')}`;
const S = { corners: 14, world: 'mixed', land: 'any', time: 'any', seed: '', view: 'orbit', playing: !calm, t: 0, piece: -1, picked: -1 };
const store = { get: k => { try { return localStorage.getItem(k); } catch { return null; } }, set: (k, v) => { try { localStorage.setItem(k, v); } catch { /* private mode */ } } };
const aids = { names: store.get('names') === 'on', route: store.get('route') !== 'off', line: store.get('line') || 'full', brake: store.get('brake') || 'on', keys: store.get('keys') || 'wasd' };
const quiet = q => !!q.src?.plain || (q.type === 'bend' && C?.points[C.points.findIndex(p => p.piece === q.id)]?.place === 'city');      // street corners carry no names
let detail = 1, db, C, model, labels = [], fly = null;

// ---------------------------------------------------------------- stage
const canvas = $('view'), renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap; renderer.shadowMap.autoUpdate = false; renderer.toneMapping = THREE.NoToneMapping;
const scene = new THREE.Scene(); scene.background = new THREE.Color(0xdfe7e6); scene.fog = new THREE.Fog(0xdfe7e6, 1e5, 2e5);
const camera = new THREE.PerspectiveCamera(38, 1, 1, 20000), controls = new OrbitControls(camera, canvas);
controls.mouseButtons = { LEFT: THREE.MOUSE.PAN, MIDDLE: THREE.MOUSE.ROTATE, RIGHT: THREE.MOUSE.ROTATE }; controls.touches = { ONE: THREE.TOUCH.PAN, TWO: THREE.TOUCH.DOLLY_ROTATE }; canvas.addEventListener('mousedown', e => { if (e.button === 1) e.preventDefault(); });      // drag moves the map, middle or right drag turns it
Object.assign(controls, { screenSpacePanning: false, enableDamping: true, dampingFactor: .08, maxPolarAngle: 1.45, minDistance: 60 });
controls.addEventListener('start', () => { fly = null; controls.autoRotate = false; });
const air = new THREE.HemisphereLight(0xffffff, 0x9fb09a, 1.9); scene.add(air);
const sun = new THREE.DirectionalLight(0xfff1dc, 2.4); sun.castShadow = true; sun.shadow.mapSize.set(4096, 4096); sun.shadow.bias = -.0006; sun.shadow.normalBias = 1.2; scene.add(sun, sun.target);
const car = buildCar(); nightify(car); scene.add(car);
const sky = new THREE.Mesh(new THREE.SphereGeometry(1, 32, 20), new THREE.ShaderMaterial({ side: THREE.BackSide, depthWrite: false, depthTest: false, vertexShader: 'varying vec3 d; void main(){ d = position; gl_Position = projectionMatrix * vec4(mat3(modelViewMatrix) * position, 1.); }',
  fragmentShader: `varying vec3 d; uniform float uNight; float h(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); } float n(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f); return mix(mix(h(i), h(i + vec2(1, 0)), f.x), mix(h(i + vec2(0, 1)), h(i + 1.), f.x), f.y); }
  void main(){ vec3 v = normalize(d); vec3 c = mix(vec3(.875, .906, .902), vec3(.36, .58, .76), smoothstep(0., .55, v.y)); vec2 az = normalize(v.xz + 1e-5) + 20.; for (int k = 0; k < 2; k++) { float q = float(k), hl = .012 + .026 * n(az * (3. - q) + 9. * q) + .012 * n(az * 11. + q * 4.) + .004 * n(az * 40.) - q * .008; c = mix(c, mix(vec3(.80, .86, .88), vec3(.72, .81, .84), q), step(v.y, hl) * smoothstep(-.01, .012, v.y) * .8); } if (v.y > .02) { vec2 p = v.xz / (v.y + .12) * 1.6; float q = n(p) * .5 + n(p * 2.1) * .28 + n(p * 4.3) * .15 + n(p * 9.) * .07; c = mix(c, vec3(.98, .98, .96), smoothstep(.5, .74, q) * smoothstep(.02, .2, v.y) * .85); } float s = max(0., dot(v, normalize(vec3(-.75, .95, -.45)))); c += vec3(1., .85, .6) * (pow(s, 400.) + .12 * pow(s, 12.)); if (uNight > .5) { c = mix(vec3(.20, .17, .20), vec3(.02, .035, .075), smoothstep(-.02, .32, v.y)); vec2 g = vec2(atan(v.z, v.x) * 90., v.y * 120.), i = floor(g); float star = step(.985, h(i)) * smoothstep(.45, .0, length(fract(g) - .5)) * smoothstep(.1, .4, v.y); c += star * (.4 + .6 * h(i + 7.)); float m = dot(v, normalize(vec3(-.75, .95, -.45))); c += vec3(.95, .95, .88) * smoothstep(.99955, .9997, m) + vec3(.10, .12, .16) * pow(max(0., m), 60.); } gl_FragColor = vec4(c, 1.); }` })); sky.material.uniforms.uNight = NIGHT.uNight; sky.renderOrder = -10; sky.frustumCulled = false; sky.visible = false; scene.add(sky);
/** Shadows cover the whole model from above, and only the surroundings of the car at road level, where they can be sharp. */
const lit = new THREE.Vector3(1e9, 0, 0); let near2 = null;
function aimSun(close) {
  const u = model.userData, k = close ? 150 : u.size * .78, t = close ? car.position : u.mid; if (near2 === close && (!close || t.distanceTo(lit) < 45)) return; near2 = close; lit.copy(t);
  sun.target.position.copy(t); sun.position.copy(t).add(v3.set(-.75, .95, -.45).multiplyScalar(close ? 420 : k)); Object.assign(sun.shadow.camera, { left: -k, right: k, top: k, bottom: -k, near: 1, far: close ? 1100 : k * 3.4 }); sun.shadow.camera.updateProjectionMatrix(); sun.shadow.normalBias = close ? .12 : 1.2; renderer.shadowMap.needsUpdate = true;
}
const beacon = new THREE.Mesh(new THREE.SphereGeometry(1, 20, 14), new THREE.MeshBasicMaterial({ color: 0xe23a0f, depthTest: false })); beacon.renderOrder = 9; scene.add(beacon);

/** Part of the window not covered by panels, in CSS pixels. */
function clearArea() {
  const w = innerWidth, h = innerHeight, p = $('panel').getBoundingClientRect(), d = $('deck').getBoundingClientRect();
  return narrow.matches ? { x: 0, y: 0, w, h: d.top } : { x: p.right, y: 0, w: w - p.right, h: d.top, full: h };
}
function resize() {
  if (S.view === 'drive') { renderer.setPixelRatio(Math.min(devicePixelRatio, 2) * detail); renderer.setSize(innerWidth, innerHeight, false); camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix(); return; }
  const w = innerWidth, h = innerHeight, a = clearArea(); renderer.setPixelRatio(Math.min(devicePixelRatio, 2) * detail); renderer.setSize(w, h, false);
  camera.aspect = w / h; camera.setViewOffset(w, h, w / 2 - (a.x + a.w / 2), h / 2 - (a.y + a.h / 2), w, h); camera.updateProjectionMatrix(); drawStrip();
}
function homeView(top) {
  const u = model.userData, a = clearArea(), t = Math.tan(camera.fov * Math.PI / 360), portrait = u.d > u.w * 1.15 && a.w > a.h;
  const w = portrait ? u.d : u.w, d = portrait ? u.w : u.d, tilt = top ? 1.569 : .82, vis = f => 2 * t * f / innerHeight;
  const dist = Math.max(w / (vis(1) * a.w), (d * Math.sin(tilt) + 60) / (vis(1) * a.h)) * (top ? .98 : 1.02), yaw = portrait ? Math.PI / 2 : 0;
  const dir = new THREE.Vector3(Math.sin(yaw) * Math.cos(tilt), Math.sin(tilt), Math.cos(yaw) * Math.cos(tilt));
  return { pos: u.mid.clone().addScaledVector(dir, dist), target: u.mid.clone() };
}
function goTo(v, ms = 900) {
  controls.autoRotate = false;
  if (calm || !ms) { camera.position.copy(v.pos); controls.target.copy(v.target); fly = null; } else fly = { ...v, p0: camera.position.clone(), t0: controls.target.clone(), at: performance.now(), ms };
}

/** Day or night. Left to chance, about four in ten circuits that use city streets race after dark. */
function setTime() {
  let h = 7; for (const k of S.seed + S.world) h = (h * 31 + k.charCodeAt(0)) >>> 0; const dark = S.time === 'night' || (S.time === 'any' && !!C.scenery.city && (h >>> 5) % 10 < 4); NIGHT.uNight.value = +dark; const back = dark ? 0x10161f : 0xdfe7e6;
  scene.background.setHex(back); scene.fog.color.setHex(dark ? 0x2b2730 : back); air.color.setHex(dark ? 0x8fa6d8 : 0xffffff); air.groundColor.setHex(dark ? 0x2a2c33 : 0x9fb09a); air.intensity = dark ? .42 : 1.9; sun.color.setHex(dark ? 0xa9c0f0 : 0xfff1dc); sun.intensity = dark ? .5 : 2.4; model.userData.dark.visible = dark; document.body.classList.toggle('night', dark);
}
// ---------------------------------------------------------------- circuit lifecycle
const newSeed = () => Array.from(crypto.getRandomValues(new Uint8Array(6)), b => 'abcdefghjkmnpqrstuvwxyz23456789'[b % 31]).join('');
function readUrl() {
  const q = new URLSearchParams(location.search), n = parseInt(q.get('corners'), 10);
  for (const k of ['world', 'land', 'time']) { const v = q.get(k), el = $(k); S[k] = [...el.options].some(o => o.value === v) ? v : el.options[0].value; el.value = S[k]; }
  S.seed = (q.get('seed') || '').slice(0, 40); S.corners = n >= 8 && n <= 24 ? n : 14; $('count').value = S.corners; $('countOut').value = S.corners;
}
const link = () => { const q = new URLSearchParams({ seed: S.seed, corners: S.corners }); if (S.world !== 'mixed') q.set('world', S.world); if (S.land !== 'any') q.set('land', S.land); if (S.time !== 'any') q.set('time', S.time); return `${location.pathname}?${q}`; };

function make(push) {
  $('new').disabled = true; $('new').textContent = 'Building…';
  setTimeout(() => {
    const c = generate(db, { seed: S.seed, corners: S.corners, world: S.world, land: S.land }); $('new').disabled = false; $('new').textContent = 'New circuit';
    if (!c) { $('name').textContent = 'No closed lap found. Try another seed or more sources.'; return; }
    if (push !== null) history[push ? 'pushState' : 'replaceState'](null, '', link());
    show(c);
  }, 30);
}
function show(c) {
  if (S.view === 'drive') leave(); c.scenery = buildWorld(c); C = c; if (model) { scene.remove(model); dispose(model); } model = buildCircuit(c); scene.add(model); setTime();
  const u = model.userData; near2 = null; aimSun(false);
  controls.maxDistance = u.size * 3.2; S.t = 0; S.piece = -1; let num = 0;
  c.pieces.forEach(p => { p.num = p.type === 'bend' ? ++num : 0; });
  // lap order: the line sits part-way along the first straight, so that straight opens and closes the lap
  document.title = `${c.name} | Random GP`; $('name').textContent = c.name;
  $('stats').innerHTML = [['Length', `${(c.length / 1000).toFixed(2)} km`], ['Lap', mmss(c.lap)], ['Climb', `${Math.round(c.climb)} m`], ['Top', `${Math.round(c.top * 3.6)} km/h`]].map(([a, b]) => `<div><dt>${a}</dt><dd>${b}</dd></div>`).join('');
  const town = c.scenery.city, where = p => (town?.isles && p.type === 'bend' ? town.isles[c.points.find(q => q.piece === p.id)?.isle] : town?.name) || town?.name || 'City streets';
  $('order').innerHTML = c.pieces.filter(p => p.src).map(p => `<li data-id="${p.id}" data-ids="${p.id}" class="${p.type === 'bend' ? '' : 'line'}" style="--c:var(--${p.src.plain ? 'street' : p.src.cat})"><button><span class="num">${p.num || (p.start ? 'S' : '')}</span><b>${esc(p.name)}</b><span class="deg">${p.type === 'bend' ? turnText(p, true) : `${Math.round(p.len)} m`}</span><small>${p.start && !p.src.plain ? 'Start/finish, ' : ''}${esc(p.src.plain ? where(p) : p.src.origin.name)}</small></button></li>`).join('');
  $('order').scrollTop = 0; $('labels').textContent = '';
  labels = c.pieces.filter(p => p.type === 'bend').map(p => {
    const own = c.points.filter(q => q.piece === p.id), m = own[own.length >> 1], el = document.createElement('button');
    el.dataset.n = p.num; el.tabIndex = -1; el.style.setProperty('--c', `var(--${p.src.cat})`); el.innerHTML = `<span>${esc(p.name)}</span>`; el.onclick = () => select(p.id); $('labels').append(el);
    return { p, el, at: onRoad(m, 0, 16), wide: 0, rank: (p.src.named ? 0 : 2) - Math.abs(p.ang) / 4 };
  }).sort((a, b) => a.rank - b.rank); for (const l of labels) l.wide = l.el.offsetWidth;
  select(-1); resize(); if (S.view !== 'chase') { goTo(homeView(S.view === 'top'), 0); controls.autoRotate = S.view === 'orbit' && !calm; controls.autoRotateSpeed = .35; }
}

// ---------------------------------------------------------------- selection and origin card
function select(id, move = true) {
  S.picked = id; const p = C.pieces[id], card = $('card'); card.hidden = !p;
  for (const l of labels) l.el.classList.toggle('on', l.p.id === id); drawStrip(); if (!p) return;
  const e = p.src, o = e.origin; let svg = '';
  if (o.outline && e.at) {
    const pts = o.outline, n = pts.length, xs = pts.map(q => q[0]), ys = pts.map(q => -q[1]), a = Math.min(...xs), b = Math.min(...ys), w = Math.max(...xs) - a, h = Math.max(...ys) - b, m = Math.max(w, h * 1.6) * .06;
    const path = pts.map(q => `${q[0]},${-q[1]}`).join(' '); let i = Math.floor(e.at[0] * n), j = Math.ceil(e.at[1] * n); if (j <= i) j += e.at[1] < e.at[0] ? n : 1;
    const hot = Array.from({ length: j - i + 1 }, (_, k) => pts[(i + k) % n]).map(q => `${q[0]},${-q[1]}`).join(' ');
    svg = `<svg viewBox="${a - m} ${b - m} ${w + 2 * m} ${h + 2 * m}" role="img" aria-label="Where it sits on ${esc(o.name)}" fill="none" stroke-linejoin="round" stroke-linecap="round"><polygon points="${path}" stroke="#aebbb5" stroke-width="2.5" vector-effect="non-scaling-stroke"/><polyline points="${hot}" stroke="var(--${e.cat})" stroke-width="6" vector-effect="non-scaling-stroke"/></svg>`;
  }
  const rows = p.type === 'bend' ? [['Turns', turnText(p)], ['Tightest radius', `${e.rmin} m`]] : [];
  rows.push(['Length', `${Math.round(p.len)} m`]); if (e.bank) rows.push(['Banking', `${e.bank}°`]); if (e.dz) rows.push([e.dz > 0 ? 'Climbs' : 'Drops', `${Math.abs(e.dz)} m`]);
  const vs = C.points.filter(q => q.piece === id).map(q => q.v * 3.6); rows.push([p.type === 'bend' ? 'Slowest here' : 'Fastest here', `${Math.round(p.type === 'bend' ? Math.min(...vs) : Math.max(...vs))} km/h`]);
  card.innerHTML = `<button class="x" aria-label="Close">×</button><h2>${esc(e.name)}</h2><p>${esc(o.name)}${o.name.includes(o.country) ? '' : `, ${esc(o.country)}`}</p>${svg}<dl>${rows.map(([k, v]) => `<dt>${k}</dt><dd>${v}</dd>`).join('')}</dl><p class="src">${e.plain ? 'An ordinary junction on the city\'s own streets.' : e.src === 'modelled' ? (e.cat === 'game' ? 'Fictional. Modelled by hand, approximate.' : 'Modelled by hand, approximate.') : 'Shape traced from map data.'}</p>`;
  card.querySelector('.x').onclick = () => select(-1);
  if (move && S.view !== 'chase') { const own = C.points.filter(q => q.piece === id), m = own[own.length >> 1], t = onRoad(m, 0), out = camera.position.clone().sub(controls.target); out.setLength(Math.max(230, p.len * 1.7)); if (S.view === 'orbit') out.y = Math.max(out.y, out.length() * .5); goTo({ pos: t.clone().add(out), target: t }); }
}

// ---------------------------------------------------------------- lap strip: elevation by distance, coloured by source
function drawStrip() {
  if (!C) return; const el = $('strip'), w = el.clientWidth, h = el.clientHeight, r = Math.min(devicePixelRatio, 2); if (!w) return; el.width = w * r; el.height = h * r;
  const g = el.getContext('2d', { willReadFrequently: true }), css = getComputedStyle(document.documentElement); g.scale(r, r); const low = Math.min(...C.points.map(p => p.z)), Y = z => h - 10 - ((z - low) / Math.max(C.climb, 12)) * (h - 18), X = s => s / C.length * w;
  g.beginPath(); g.moveTo(0, h); for (const p of C.points) g.lineTo(X(p.s), Y(p.z)); g.lineTo(w, Y(C.points[0].z)); g.lineTo(w, h); g.fillStyle = '#dde6e2'; g.fill();
  for (let i = 0; i < C.points.length - 1; i++) { const p = C.points[i], q = C.points[i + 1], k = C.pieces[p.piece]; g.beginPath(); g.moveTo(X(p.s), Y(p.z)); g.lineTo(X(q.s) + .4, Y(q.z)); g.lineWidth = k.src ? (k.id === S.picked ? 6 : 3) : 1.5; g.strokeStyle = k.src ? css.getPropertyValue(`--${k.src.cat}`) : '#8fa098'; g.stroke(); }
  strip.bg = g.getImageData(0, 0, el.width, el.height); strip.w = w; strip.h = h; strip.g = g;
}
const strip = {};
function drawHead(s) { if (!strip.bg) return; const { g } = strip; g.putImageData(strip.bg, 0, 0); g.fillStyle = '#14211d'; g.fillRect(s / C.length * strip.w - 1, 0, 2, strip.h); }

// ---------------------------------------------------------------- frame loop
function sample(t) {
  const P = C.points, n = P.length; let a = 0, b = n - 1; while (a < b) { const m = (a + b + 1) >> 1; P[m].t <= t ? a = m : b = m - 1; }
  const p = P[a], q = P[(a + 1) % n], t1 = a === n - 1 ? C.lap : q.t, s1 = a === n - 1 ? C.length : q.s, f = Math.min(1, (t - p.t) / (t1 - p.t)), L = (x, y) => x + (y - x) * f, dh = Math.atan2(Math.sin(q.h - p.h), Math.cos(q.h - p.h));
  return { x: L(p.x, q.x), y: L(p.y, q.y), z: L(p.z, q.z), h: p.h + dh * f, bank: L(p.bank, q.bank), k: L(p.k, q.k), v: L(p.v, q.v), s: L(p.s, s1), piece: p.piece, slope: Math.atan2(q.z - p.z, s1 - p.s), i: a };
}
/** Stand the car on its four wheels: tilt it to fit the ground under them, then lift until none is below the surface. */
function settleCar(i, x, y, h, lift = 0, lean = 0) {
  const co = Math.cos(h), si = Math.sin(h), feet = [[1.85, .95], [1.85, -.95], [-1.72, .95], [-1.72, -.95]].map(([u, l]) => [u, l, groundAt(C, i, x + co * u - si * l, y + si * u + co * l)]);
  const [a, b, c, d] = feet.map(f => f[2]), up = (a + b - c - d) / 2 / 3.57, tilt = (a + c - b - d) / 2 / 1.9, mid = (a + b) / 2 - up * 1.85, z = mid + lift + Math.max(0, ...feet.map(([u, l, g]) => g - mid - up * u - tilt * l));
  const pitch = Math.atan(up); car.position.set(x, z, -y); car.rotation.set(Math.atan(tilt * Math.cos(pitch)) + lean, h, pitch, 'YZX'); return pitch;
}
globalThis.gp = { camera, controls, get circuit() { return C; }, look(x, y, z, back = 160, up = 90, turn = 0) { fly = null; controls.autoRotate = false; controls.target.set(x, z, -y); camera.position.set(x + Math.cos(turn) * back, z + up, -y + Math.sin(turn) * back); } };      // for poking around from the console
globalThis.gp.scene = scene;
const eye = new THREE.Vector3(), look = new THREE.Vector3(), v3 = new THREE.Vector3(); let last = performance.now(), snap = true, slow = 0;
function frame(now) {
  requestAnimationFrame(frame); const dt = Math.min(.1, (now - last) / 1000); last = now; if (!C) return; const low = S.view === 'chase' || S.view === 'drive', D0 = low ? 0 : camera.position.distanceTo(controls.target), ground = low || S.view === 'orbit' && D0 < 1100 && camera.position.y - controls.target.y < D0 * .66; sky.visible = model.userData.far.visible = model.userData.fine.visible = ground; for (const m of model.userData.route) m.visible = aids.route && D0 > 420; scene.fog.near = low ? 500 : ground ? 900 : 1e5; scene.fog.far = low ? 3200 : ground ? 3700 : 2e5; if (S.playing || S.view === 'drive') model.userData.drive(dt); aimSun(low);
  // slower machines get a lower resolution instead of a slideshow
  if (low && document.hasFocus()) { slow = dt > .026 ? slow + dt : Math.max(0, slow - dt * 2); if (slow > 1.5 && detail > .55) { detail *= .8; slow = 0; resize(); } }
  if (S.view === 'drive') { driveFrame(dt); renderer.render(scene, camera); return; }
  if (S.playing) S.t = (S.t + dt) % C.lap;
  const p = sample(S.t); settleCar(p.i, p.x, p.y, p.h); for (const w of car.userData.wheels) w.rotation.z -= p.v * dt / .36 * (S.playing ? 1 : 0);
  const chase = S.view === 'chase'; beacon.visible = !chase; car.visible = true;
  if (chase) {
    const back = 13, ex = p.x - Math.cos(p.h) * back, ey = p.y - Math.sin(p.h) * back, ahead = sample((S.t + .55) % C.lap);
    const e = v3.set(ex, onRoad(p, 0).y + 4.2 - Math.sin(p.slope) * back, -ey), k = snap ? 1 : 1 - Math.exp(-dt * 9); eye.lerp(e, k); look.lerp(onRoad(ahead, 0, 1.4), snap ? 1 : 1 - Math.exp(-dt * 7)); snap = false;
    if (eye.distanceTo(e) > 30) eye.copy(e); camera.position.copy(eye); camera.lookAt(look); camera.rotateZ(p.bank * .45);
  } else {
    if (fly) { const f = Math.min(1, (now - fly.at) / fly.ms), e = 1 - (1 - f) ** 3; camera.position.lerpVectors(fly.p0, fly.pos, e); controls.target.lerpVectors(fly.t0, fly.target, e); if (f === 1) fly = null; }
    controls.update(dt); const D = camera.position.distanceTo(controls.target); camera.near = Math.max(4, D * .12); camera.far = D * 5 + 4000; camera.updateProjectionMatrix(); const d = camera.position.distanceTo(car.position); beacon.position.copy(car.position).y += 1; beacon.scale.setScalar(d * .0062); beacon.visible = d > 170;
  }
  if (p.piece !== S.piece) { S.piece = p.piece; for (const li of $('order').children) li.setAttribute('aria-current', li.dataset.ids.split(',').includes(String(p.piece))); }
  $('speed').textContent = Math.round(p.v * 3.6); $('clock').textContent = mmss(S.t); if (document.activeElement !== $('scrub') || S.playing) $('scrub').value = p.s / C.length * 1000; drawHead(p.s);
  $('mini').hidden = !chase || !$('card').hidden; if (chase) drawMini(p); showLine(chase ? { i: p.i, v: p.v } : null);
  placeLabels(chase); renderer.render(scene, camera);
}
function placeLabels(chase) {
  camera.updateMatrixWorld(); const boxes = [$('views'), $('card')].filter(e => !e.hidden).map(e => e.getBoundingClientRect()).map(b => [b.left, b.right, b.top, b.bottom]), w = innerWidth, h = innerHeight, a = clearArea(), far = chase ? 420 : 1e9;
  if (!aids.names && S.picked < 0) { for (const l of labels) l.el.style.visibility = 'hidden'; return; }
  const list = !aids.names ? labels.filter(l => { const on = l.p.id === S.picked; if (!on) l.el.style.visibility = 'hidden'; return on; }) : S.picked >= 0 ? [...labels].sort((x, y) => (y.p.id === S.picked) - (x.p.id === S.picked)) : labels;
  for (const l of list) {
    v3.copy(l.at); const d = v3.distanceTo(camera.position); v3.project(camera); const x = (v3.x + 1) / 2 * w, y = (1 - v3.y) / 2 * h; let ok = v3.z < 1 && d < far && x > a.x + 14 && x < a.x + a.w - 14 && y > 14 && y < a.h - 14, full = ok;
    const hit = r => boxes.some(b => x - r < b[1] && x + r > b[0] && y - 14 < b[3] && y + 14 > b[2]); if (ok && (hit(l.wide / 2 + 3) || x + l.wide / 2 > w || x - l.wide / 2 < a.x)) { full = false; if (hit(14)) ok = false; }
    l.el.style.visibility = ok ? 'visible' : 'hidden'; if (!ok) continue; const r = full ? l.wide / 2 : 12; boxes.push([x - r, x + r, y - 12, y + 12]); l.el.classList.toggle('dot', !full); l.el.style.transform = `translate(${(x - r).toFixed(1)}px,${(y - 12).toFixed(1)}px)`;
  }
}

// ---------------------------------------------------------------- controls
function setView(v) {
  S.view = v; for (const b of $('views').querySelectorAll('[data-view]')) b.setAttribute('aria-pressed', b.dataset.view === v); controls.enabled = v !== 'chase'; controls.enableRotate = v !== 'top'; snap = true; camera.fov = v === 'chase' ? 62 : 38; camera.near = .5; camera.far = 20000; resize();
  if (v === 'chase') { fly = null; setPlay(true); } else goTo(homeView(v === 'top'), 0);
}
function setPlay(on) { S.playing = on; $('play').innerHTML = on ? '<svg viewBox="0 0 16 16"><path d="M3 2h3.6v12H3zM9.4 2H13v12H9.4z"/></svg>' : '<svg viewBox="0 0 16 16"><path d="M4 1.8v12.4L14 8z"/></svg>'; $('play').ariaLabel = on ? 'Pause the lap' : 'Play the lap'; }
const fresh = () => { S.seed = newSeed(); make(true); };
$('new').onclick = fresh; $('play').onclick = () => setPlay(!S.playing);
for (const k of ['world', 'land']) $(k).onchange = e => { S[k] = e.target.value; make(true); };
$('time').onchange = e => { S.time = e.target.value; if (C) { setTime(); history.replaceState(null, '', link()); } };
$('count').oninput = e => { $('countOut').value = e.target.value; }; $('count').onchange = e => { S.corners = +e.target.value; make(true); };
$('copy').onclick = async () => { let ok = true; try { await navigator.clipboard.writeText(location.origin + link()); } catch { ok = false; } $('copy').textContent = ok ? 'Copied' : 'Copy the URL'; setTimeout(() => { $('copy').textContent = 'Copy link'; }, 1600); };
$('views').onclick = e => { if (e.target.dataset.view) setView(e.target.dataset.view); };
$('names').onclick = () => { aids.names = !aids.names; $('names').setAttribute('aria-pressed', aids.names); store.set('names', aids.names ? 'on' : 'off'); }; $('names').setAttribute('aria-pressed', aids.names);
const setRoute = on => { aids.route = on; $('route').setAttribute('aria-pressed', on); store.set('route', on ? 'on' : 'off'); }; setRoute(aids.route); $('route').onclick = () => setRoute(!aids.route);
$('order').onclick = e => { const li = e.target.closest('li'); if (li) select(+li.dataset.id); };
$('scrub').oninput = e => { const s = e.target.value / 1000 * C.length, P = C.points; let i = P.findIndex(p => p.s > s); if (i < 0) i = P.length; S.t = P[Math.max(0, i - 1)].t; snap = true; };
addEventListener('keydown', e => { if (S.view === 'drive' || e.target.closest?.('input,button,select') || e.metaKey || e.ctrlKey || e.altKey) return; if (e.code === 'Space') { e.preventDefault(); setPlay(!S.playing); } else if (e.key === 'n') fresh(); else if (e.key === 'h') setRoute(!aids.route); else if (e.key === 'Escape' && C) select(-1); });
addEventListener('resize', resize); addEventListener('popstate', () => { readUrl(); if (S.seed) make(null); });

// ---------------------------------------------------------------- driving
const keys = new Set(), pads = new Set(), race = {}; let drive, audio;
const LAYOUT = {
  wasd: { ArrowLeft: 'left', KeyA: 'left', ArrowRight: 'right', KeyD: 'right', ArrowUp: 'gas', KeyW: 'gas', ArrowDown: 'brake', KeyS: 'brake', Space: 'brake' },
  azdots: { KeyA: 'gas', KeyZ: 'brake', Comma: 'left', Period: 'right', Space: 'brake' },
  azarrows: { KeyA: 'gas', KeyZ: 'brake', ArrowLeft: 'left', ArrowRight: 'right', Space: 'brake' },
}, HINT = { wasd: 'Arrow keys or WASD to drive', azdots: 'A go, Z brake, comma and full stop to steer', azarrows: 'A go, Z brake, left and right arrows to steer' };
let MAP = LAYOUT[aids.keys] || LAYOUT.wasd;
function setAid(k, v) { aids[k] = v; store.set(k, v); if (k === 'keys') { MAP = LAYOUT[v] || LAYOUT.wasd; keys.clear(); } $('hint').textContent = `${HINT[aids.keys] || HINT.wasd}. P switches auto-drive, B calls a pit stop, R returns to the road, Esc exits.`; }
for (const k of ['line', 'brake', 'keys']) { const el = $(`aid-${k}`); el.value = aids[k]; if (!el.value) el.selectedIndex = 0; setAid(k, el.value); el.onchange = () => { setAid(k, el.value); el.blur(); }; }

// ---------------------------------------------------------------- racing line: chevrons on the road ahead, coloured by what the speed calls for
const LINE = 78, chev = document.createElement('canvas'); chev.width = 64; chev.height = 64; { const g = chev.getContext('2d'); g.fillStyle = '#fff'; g.beginPath(); g.moveTo(8, 4); g.lineTo(34, 4); g.lineTo(58, 32); g.lineTo(34, 60); g.lineTo(8, 60); g.lineTo(32, 32); g.closePath(); g.fill(); }
const chevTex = new THREE.CanvasTexture(chev); chevTex.wrapS = THREE.RepeatWrapping; chevTex.anisotropy = 8; const lineGeo = new THREE.BufferGeometry(); for (const [k, n] of [['position', 3], ['color', 4], ['uv', 2]]) lineGeo.setAttribute(k, new THREE.BufferAttribute(new Float32Array(LINE * 2 * n), n));
lineGeo.setIndex(Array.from({ length: LINE - 1 }, (_, i) => [i * 2, i * 2 + 1, i * 2 + 3, i * 2, i * 2 + 3, i * 2 + 2]).flat()); const lineMesh = new THREE.Mesh(lineGeo, new THREE.MeshBasicMaterial({ map: chevTex, vertexColors: true, transparent: true, depthWrite: false, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4 })); lineMesh.frustumCulled = false; lineMesh.visible = false; scene.add(lineMesh);
const GO = new THREE.Color(0x21d36b), EASE = new THREE.Color(0xffc21a), STOP = new THREE.Color(0xff2e17), hue = new THREE.Color();
function showLine(at) {
  lineMesh.visible = !!at && aids.line !== 'off'; if (!lineMesh.visible) return; const P = C.points, n = P.length, { position: a, color: b, uv: t } = lineGeo.attributes;
  for (let k = 0; k < LINE; k++) {
    const p = P[(at.i + 1 + k) % n], over = at.v / Math.max(p.lv, 1); hue.copy(GO).lerp(EASE, Math.min(1, Math.max(0, (over - .93) / .06))); if (over > .99) hue.copy(EASE).lerp(STOP, Math.min(1, (over - .99) / .08));
    const fade = Math.min(1, k / 2) * Math.min(1, (LINE - 1 - k) / 14) * .88 * (aids.line === 'corners' ? Math.min(1, Math.max(0, (over - .93) / .05)) : 1), s = (at.i + 1 + k) * 4 / 2;
    for (const e of [0, 1]) { const v = onRoad(p, p.line + (e ? -.55 : .55), .19), m = k * 2 + e; a.setXYZ(m, v.x, v.y, v.z); b.setXYZW(m, hue.r, hue.g, hue.b, fade); t.setXY(m, s, e); }
  } a.needsUpdate = b.needsUpdate = t.needsUpdate = true;
}
const bestKey = () => `randomgp:${link()}`;
function enter() {
  if (!C) return; select(-1); setView('orbit'); S.view = 'drive'; fly = null; controls.enabled = false; controls.autoRotate = false; drive = createDrive(C); drive.car.best = +store.get(bestKey()) || 0; keys.clear(); pads.clear();
  document.body.classList.add('driving'); $('race').hidden = false; $('mini').hidden = false; $('rGoal').textContent = mmss(C.lap * 1.07); beacon.visible = false; snap = true; setAuto(false, false); race.pit = null; $('box').setAttribute('aria-pressed', false); race.helped = false; race.acc = 0; race.go = performance.now() + 2600; race.say = 0; for (const l of labels) l.el.style.visibility = 'hidden';
  camera.fov = 66; camera.near = .3; camera.far = 9000; camera.clearViewOffset(); camera.updateProjectionMatrix(); document.activeElement?.blur(); tell('');
}
function leave() { showAids(false); $('mini').hidden = true; showLine(null); document.body.classList.remove('driving'); $('race').hidden = true; car.rotation.set(0, 0, 0); hush(); setView('orbit'); }
function tell(t, ms = 2200) { $('say').textContent = t; race.say = performance.now() + ms; }
function input() {
  const on = k => keys.has(k) || pads.has(k), o = { steer: (on('left') ? 1 : 0) - (on('right') ? 1 : 0), gas: on('gas') ? 1 : 0, brake: on('brake') ? 1 : 0 };
  for (const g of navigator.getGamepads?.() || []) if (g?.connected) { const x = g.axes[0] || 0; if (Math.abs(x) > .08) o.steer = -Math.sign(x) * Math.abs(x) ** 1.6; o.gas = Math.max(o.gas, g.buttons[7]?.value || 0); o.brake = Math.max(o.brake, g.buttons[6]?.value || 0); break; } return o;
}
/** Auto-drive. Any driving input hands the car back; a lap it had a hand in never becomes the player's best. */
function setAuto(on, say = true) { race.auto = on; race.stuck = 0; if (on) { race.helped = true; keys.clear(); pads.clear(); } $('auto').setAttribute('aria-pressed', on); if (say) tell(on ? 'Auto-drive on' : 'You have control', 1400); }
/** Pit stop on request: the crew takes the wheel at the entry and hands it back after the exit. Calling again cancels. */
function callPit(on) { race.pit = on ? pitCrew(C) : null; $('box').setAttribute('aria-pressed', !!race.pit); tell(race.pit ? 'Box this lap' : on ? 'No pit lane here' : 'Pit stop cancelled', 1600); }
function driveFrame(dt) {
  const now = performance.now(), d = drive.car, wait = race.go - now; let I = wait > 0 ? { steer: 0, gas: 0, brake: 0 } : input(); race.acc += dt;
  const crew = !!race.pit && race.pit.state !== 'called';
  if (race.auto && !crew && (Math.abs(I.steer) > .3 || I.gas > .3 || I.brake > .3)) setAuto(false);
  const auto = race.auto && wait <= 0; if (auto) { race.stuck = d.v < 1.5 ? race.stuck + dt : 0; if (race.stuck > 4 && !crew) { race.stuck = 0; drive.recover(); snap = true; } }
  if (!auto && !crew && aids.brake === 'on' && !d.off && d.v > 0) { const b = brakeAssist(C, d); if (b > I.brake) { I.brake = b; I.gas = 0; } }
  while (race.acc > 1 / 120) { race.acc -= 1 / 120; if (auto) I = autopilot(C, d); if (race.pit && wait <= 0) { const from = race.pit.state, q = race.pit.step(d, 1 / 120), to = race.pit.state; if (q) I = q; if (to !== from) { if (to === 'in') tell('Pit entry', 1500); if (to === 'stop') tell('Tyres', 2600); if (to === 'out') tell('Go', 1200); if (to === 'done') { race.pit = null; $('box').setAttribute('aria-pressed', false); if (!race.auto) tell('You have control', 1500); } } if (to !== 'called') race.helped = true; } const was = d.best, u = drive.step(I, 1 / 120); if (u.event) event(u.event, was); }
  if (wait > 0) { $('say').textContent = Math.ceil(wait / 870); race.lit = true; } else if (race.lit) { race.lit = false; tell('Go', 900); } else if (now > race.say) $('say').textContent = '';
  const p = C.points[d.i], jolt = (d.sand ? -.06 : 0) + (d.off && Math.abs(d.v) > 3 ? .05 + Math.sin(now * .05) * .05 : 0);
  const rel = d.h - p.h, sl = settleCar(d.i, d.x, d.y, d.h, jolt), y = car.position.y; car.userData.wheels.forEach((w, i) => { w.rotation.z -= d.v * dt / .36; w.rotation.y = i < 2 ? d.steer * .28 : 0; });
  const back = 8.6 + d.v * .03, k = f => (snap ? 1 : 1 - Math.exp(-dt * f)), e = v3.set(d.x - Math.cos(d.h) * back, y + 3 - Math.sin(sl) * back, -(d.y - Math.sin(d.h) * back));
  if (snap) { race.h = d.h; } race.h += Math.atan2(Math.sin(d.h - race.h), Math.cos(d.h - race.h)) * k(7); e.set(d.x - Math.cos(race.h) * back, e.y, -(d.y - Math.sin(race.h) * back)); eye.set(e.x, eye.y + (e.y - eye.y) * k(8), e.z); if (snap) eye.y = e.y;
  if (p.wl || p.wr) { const c0 = -(eye.x - p.x) * Math.sin(p.h) + (-eye.z - p.y) * Math.cos(p.h), hi = p.wl ? p.wl - .5 : 99, lo = p.wr ? .5 - p.wr : -99, m = Math.max(lo, Math.min(hi, c0)) - c0; if (Math.abs(p.k) < 1 / 90) { eye.x -= Math.sin(p.h) * m; eye.z -= Math.cos(p.h) * m; } }
  const shake = d.hit * .16; camera.position.set(eye.x + (Math.random() - .5) * shake, eye.y + (Math.random() - .5) * shake, eye.z); look.set(d.x + Math.cos(d.h) * 9, y + 1.3 + Math.sin(sl) * 9, -(d.y + Math.sin(d.h) * 9)); camera.lookAt(look); camera.rotateZ(d.bank * .45 * Math.cos(rel)); const fov = 64 + d.v * .16; if (Math.abs(camera.fov - fov) > .1) { camera.fov += (fov - camera.fov) * k(4); camera.updateProjectionMatrix(); } snap = false;
  $('rTime').textContent = d.started ? mmss(d.time) : '0:00.0'; $('rBest').textContent = d.best ? mmss(d.best) : 'none'; $('rSpeed').textContent = Math.round(Math.abs(d.v) * 3.6); const g = d.v < -.2 ? 'R' : d.v < 1 ? 'N' : Math.min(8, 1 + Math.floor(d.v / 11)); $('gear').textContent = g;
  // corner ahead, with a warning when the entry speed is too high to make it
  let i = d.i, q = C.pieces[p.piece], hop = 0; const here = p.piece; while (hop++ < C.points.length && (C.points[i].piece === here || C.pieces[C.points[i].piece].type !== 'bend')) i = (i + 1) % C.points.length; q = C.pieces[C.points[i].piece]; const along = p.s + (d.x - p.x) * Math.cos(p.h) + (d.y - p.y) * Math.sin(p.h), gap = Math.max(0, ((C.points[i].s - along) + C.length * 1.5) % C.length - C.length / 2), soon = C.points[(d.i + 2) % C.points.length].v;
  const text = d.pit ? 'Pit lane|Limited to 80 km/h' : spoken(q), far = d.pit ? '' : `${Math.round(gap)}`; if (text !== race.text) { race.text = text; const [a, b] = text.split('|'); $('next').innerHTML = `${esc(a)}<small>${b}<span class="far"></span>${d.pit ? '' : ' m'}</small>`; race.far = $('next').querySelector('.far'); } if (race.far.textContent !== far) race.far.textContent = far;
  $('next').classList.toggle('slow', d.v > soon * 1.06 && d.v > 12); finish(d, I);
}
/** Title and small line for a corner. One known only by its number is named after its circuit: "Bend 2" alone means nothing on another lap. */
const spoken = q => (/^\D+ \d+\w?$/.test(q.name) && q.src?.origin?.name && !q.src.plain ? `${q.src.origin.name}|${q.name}, ${turnText(q).toLowerCase()}, ` : `${q.name}|${turnText(q)}, `);
function finish(d, I) {
  drawMini(d); showLine(d.v < -.5 ? null : { i: d.i, v: d.v }); hum(d, I);
}
function event(e, was) {
  const d = drive.car, helped = race.helped; if (e === 'best' || e === 'lap' || e === 'void') race.helped = race.auto;
  if (helped && (e === 'best' || e === 'lap')) { d.best = was; return tell(`Auto-drive lap ${mmss(d.last)}`, 3000); }
  if (e === 'best') { store.set(bestKey(), d.best); tell(`Best lap ${mmss(d.best)}`, 3500); } else if (e === 'lap') tell(`Lap ${mmss(d.last)}`, 3000); else if (e === 'void') tell('Lap not counted', 2600); else if (e === 'cut') tell('Corner cut', 1500); else if (e === 'reset') { snap = true; tell('Back on the road', 1400); }
}
/** Map around the car: the car stays in the centre pointing up, the circuit turns beneath it, and speed widens the view. */
function drawMini(car) {
  const el = $('mini'), g = race.g ||= el.getContext('2d'), W = 300, s = .82 - Math.min(80, Math.abs(car.v)) * .0045;       // canvas pixels per metre
  if (race.of !== C) { race.of = C; race.land = createMinimap(C); const P = C.points;
    const trace = keep => { const q = new Path2D(); let on = false; for (let i = 0; i <= P.length; i++) { const p = P[i % P.length]; if (!keep(p)) { on = false; continue; } q[on ? 'lineTo' : 'moveTo'](p.x, -p.y); on = true; } return q; };
    race.path = trace(() => true); race.dark = trace(p => p.tunnel); race.pits = new Path2D(); P.filter(p => p.pit).sort((u, v) => u.pit.u - v.pit.u).forEach((p, i) => race.pits[i ? 'lineTo' : 'moveTo'](p.x - Math.sin(p.h) * p.pit.off * 1.6, -(p.y + Math.cos(p.h) * p.pit.off * 1.6))); }
  g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, W, W); g.translate(W / 2, W / 2); g.rotate(car.h - Math.PI / 2); g.scale(s, s); g.translate(-car.x, car.y); race.land.draw(g, car.x, car.y, W * .72 / s); g.lineJoin = g.lineCap = 'round';
  const line = (q, w, c, dash = []) => { g.setLineDash(dash.map(v => v / s)); g.lineWidth = w / s; g.strokeStyle = c; g.stroke(q); };
  line(race.pits, 6, '#8fa098'); line(race.path, 18, '#fff'); line(race.path, 12, '#14211d'); line(race.dark, 12, '#8fa098', [1, 18]);
  const p = C.points[0], m = new Path2D(), nx = Math.sin(p.h) * 13 / s, ny = Math.cos(p.h) * 13 / s; m.moveTo(p.x - nx, -(p.y + ny)); m.lineTo(p.x + nx, -(p.y - ny)); line(m, 6, '#e23a0f');
  g.setTransform(1, 0, 0, 1, W / 2, W / 2); g.beginPath(); g.moveTo(0, -19); g.lineTo(12, 12); g.lineTo(0, 6); g.lineTo(-12, 12); g.closePath(); g.lineWidth = 6; g.strokeStyle = '#fff'; g.stroke(); g.fillStyle = '#e23a0f'; g.fill();
}
function hum(d, I) {
  if (!audio) return; const t = audio.ctx.currentTime, gear = Math.min(7, Math.floor(d.v / 11)), rev = .35 + .65 * ((d.v - gear * 11) / 11 + (gear === 7 ? 0 : 0)), f = 70 + 150 * Math.min(1.5, rev);
  audio.a.frequency.setTargetAtTime(f, t, .03); audio.b.frequency.setTargetAtTime(f * 1.506, t, .03); audio.gain.gain.setTargetAtTime(.035 + I.gas * .05, t, .05); audio.lp.frequency.setTargetAtTime(700 + I.gas * 1500 + d.v * 12, t, .05);
}
function hush() { audio?.ctx.close(); audio = null; $('sound').textContent = 'Sound on'; $('sound').ariaPressed = 'false'; }
$('sound').onclick = e => {
  e.target.blur(); if (audio) return hush(); const ctx = new AudioContext(), gain = ctx.createGain(), lp = ctx.createBiquadFilter(), a = ctx.createOscillator(), b = ctx.createOscillator(); a.type = 'sawtooth'; b.type = 'square'; lp.type = 'lowpass'; gain.gain.value = 0; a.connect(lp); b.connect(lp); lp.connect(gain); gain.connect(ctx.destination); a.start(); b.start(); audio = { ctx, gain, lp, a, b }; e.target.textContent = 'Sound off'; e.target.ariaPressed = 'true';
};
function showAids(on) { $('aids').hidden = !on; $('cog').setAttribute('aria-expanded', on); }
$('cog').onclick = e => { e.currentTarget.blur(); showAids($('aids').hidden); };
$('auto').onclick = e => { e.currentTarget.blur(); setAuto(!race.auto); };
$('box').onclick = e => { e.currentTarget.blur(); callPit(!race.pit); };
$('drive').onclick = enter; $('quit').onclick = leave; $('again').onclick = e => { e.target.blur(); drive.restart(); race.pit = null; $('box').setAttribute('aria-pressed', false); race.helped = race.auto; snap = true; race.go = performance.now() + 2600; };
addEventListener('keydown', e => { if (S.view !== 'drive' || e.metaKey || e.ctrlKey || e.altKey) return; if (e.key === 'Escape') return $('aids').hidden ? leave() : showAids(false); if (e.code === 'KeyP' && !e.repeat) setAuto(!race.auto); if (e.code === 'KeyB' && !e.repeat) callPit(!race.pit); if (e.code === 'KeyR') { drive.recover(); snap = true; } const k = MAP[e.code]; if (k && !(e.code === 'Space' && e.target.closest?.('button'))) { e.preventDefault(); keys.add(k); } });
addEventListener('keyup', e => { if (MAP[e.code]) keys.delete(MAP[e.code]); }); addEventListener('blur', () => { keys.clear(); pads.clear(); });
for (const b of document.querySelectorAll('[data-pad]')) { const k = b.dataset.pad, up = () => { pads.delete(k); b.classList.remove('down'); }; b.addEventListener('pointerdown', e => { e.preventDefault(); b.setPointerCapture(e.pointerId); pads.add(k); b.classList.add('down'); }); b.addEventListener('pointerup', up); b.addEventListener('pointercancel', up); b.addEventListener('contextmenu', e => e.preventDefault()); }

setPlay(S.playing); readUrl(); resize(); requestAnimationFrame(frame);
// signs and sponsor boards are drawn with the web font, so it has to be there first; a slow network does not hold up the circuit
const letters = Promise.race([Promise.all(['400 20px "Google Sans"', '700 20px "Google Sans"', '700 20px Overpass', '900 20px "Big Shoulders"'].map(f => document.fonts.load(f))).catch(() => 0), new Promise(ok => setTimeout(ok, 2500))]);
try { const res = await fetch('corners.json'); if (!res.ok) throw 0; db = prepare(await res.json()); await letters; if (!S.seed) S.seed = newSeed(); make(false); }
catch { $('name').textContent = 'The corner database did not load. Serve this folder over HTTP and reload.'; }
