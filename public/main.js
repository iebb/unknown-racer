import { NIGHT, nightify } from './night.js';
import * as THREE from 'three';
import { OrbitControls } from './vendor/OrbitControls.js';
import { idealLap, createChase, createLook } from './chase.js';
import { prepare, generate, alter, anchor, VERSION } from './generator.js';
import { find, address, write, typed, suits, moves } from './link.js';
import { createEditor } from './edit.js';
import { createLibrary, openLibrary } from './library.js';
import { buildWorld, smooth } from './world.js';
import { createMinimap } from './minimap.js';
import { figures, turnArrow } from './figures.js';
import { createDrive, autopilot, pitCrew } from './drive.js';
import { brakeAssist } from './line.js';
import { createRace, stopsFor } from './race.js';
import { HARM, mended, wingless } from './wear.js';
import { createMarshals } from './marshals.js';
import { createDiagram } from './carstate.js';
import { createPitwork, pose as jacked } from './pitwork.js';
import { beat, T as WORK } from './pitcrew.js';
import { createPitcam } from './pitcam.js';
import { createPitHud } from './pithud.js';
import { createPilot, queue, passing } from './pilot.js';
import { wake, jostle } from './traffic.js';
import { createRecorder, createGhost, ghostShelf } from './ghost.js';
import { createTape } from './replay.js';
import { createRivals, createGhostCar, createStartLights, brakeLight, stand } from './rivals.js';
import { put, revs, tower, gaps, flag, result, clock, nth } from './display.js';
import { createSound, crowdAt } from './sound.js';
import { gameOptions, walk, step } from './options.js';
import { createSectors } from './sectors.js';
import { createEffects } from './effects.js';
import { daylight, dress } from './weather.js';
import { natureOf, PLACES } from './settings.js';
import { placeStands } from './stands.js';
import { buildCar } from './props.js';
import { buildCircuit, onRoad, groundAt, dispose } from './scene.js';

const $ = id => document.getElementById(id);
const calm = matchMedia('(prefers-reduced-motion: reduce)').matches, narrow = matchMedia('(max-width: 820px)');
const turnText = (q, short) => q.src.chicane ? 'Chicane' : `${q.ang > 0 ? (short ? 'L' : 'Left') : short ? 'R' : 'Right'} ${Math.round(Math.abs(q.ang) * 57.2958)}°`;
const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const mmss = t => `${Math.floor(t / 60)}:${(t % 60).toFixed(1).padStart(4, '0')}`;
const S = { v: VERSION, corners: 14, world: 'mixed', land: 'any', time: 'any', move: '', seed: '', view: 'orbit', playing: !calm, t: 0, piece: -1, picked: -1 };
const store = { get: k => { try { return localStorage.getItem(k); } catch { return null; } }, set: (k, v) => { try { localStorage.setItem(k, v); } catch { /* private mode */ } } };
const aids = { names: store.get('names') === 'on', route: store.get('route') !== 'off', line: store.get('line') || 'full', brake: { on: 'high' }[store.get('brake')] || store.get('brake') || 'high', damage: store.get('damage') || 'medium', keys: { azdots: 'az', azarrows: 'az' }[store.get('keys')] || store.get('keys') || 'wasd', help: store.get('help') || 'on', cam: store.get('cam') || 'chase', pitcam: store.get('pitcam') || 'on', ghost: store.get('ghost') || 'on', map: store.get('map') || 'medium' };
const MAPS = { small: 150, medium: 210, large: 290, huge: 390, off: 0 };
const quiet = q => !!q.src?.plain || (q.type === 'bend' && C?.points[C.points.findIndex(p => p.piece === q.id)]?.place === 'city');      // street corners carry no names
let detail = 1, db, C, model, labels = [], fly = null, film = null;

// ---------------------------------------------------------------- stage
const canvas = $('view'), renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap; renderer.shadowMap.autoUpdate = false; renderer.toneMapping = THREE.NoToneMapping;
const scene = new THREE.Scene(); scene.background = new THREE.Color(0xdfe7e6); scene.fog = new THREE.Fog(0xdfe7e6, 1e5, 2e5);
const camera = new THREE.PerspectiveCamera(38, 1, 1, 20000), controls = new OrbitControls(camera, canvas);
controls.mouseButtons = { LEFT: THREE.MOUSE.PAN, MIDDLE: THREE.MOUSE.ROTATE, RIGHT: THREE.MOUSE.ROTATE }; controls.touches = { ONE: THREE.TOUCH.PAN, TWO: THREE.TOUCH.DOLLY_ROTATE }; canvas.addEventListener('mousedown', e => { if (e.button === 1) e.preventDefault(); });      // drag moves the map, middle or right drag turns it
Object.assign(controls, { screenSpacePanning: false, enableDamping: true, dampingFactor: .08, maxPolarAngle: 1.45, minDistance: 60 });
controls.addEventListener('start', () => { fly = null; controls.autoRotate = false; });
const chaser = createChase(camera, controls), shoulder = createLook(canvas, () => S.view === 'drive' && aids.cam === 'chase' && !race.halt, v => store.set('zoom', v), +store.get('zoom')); canvas.addEventListener('dblclick', () => { if (S.view === 'chase') chaser.home(); });
const air = new THREE.HemisphereLight(0xffffff, 0x9fb09a, 1.9); scene.add(air);
const sun = new THREE.DirectionalLight(0xfff1dc, 2.4); sun.castShadow = true; sun.shadow.mapSize.set(4096, 4096); sun.shadow.bias = -.0006; sun.shadow.normalBias = 1.2; scene.add(sun, sun.target);
const car = buildCar(); nightify(car); scene.add(car); const tail = brakeLight(); car.add(tail);
const rivals = createRivals(scene), ghostCar = createGhostCar(), gantry = createStartLights(), pitwork = createPitwork(scene, car.userData.wheels, car.children[0].geometry), diagram = createDiagram($('wheels')), pitcam = createPitcam(), pithud = createPitHud(), marshals = createMarshals(scene); nightify(gantry); scene.add(ghostCar, gantry);
const sound = createSound(), effects = createEffects(scene, { onRoad, circuit: () => C }); let stands = [];
const sky = new THREE.Mesh(new THREE.SphereGeometry(1, 32, 20), new THREE.ShaderMaterial({ side: THREE.BackSide, depthWrite: false, depthTest: false, vertexShader: 'varying vec3 d; void main(){ d = position; gl_Position = projectionMatrix * vec4(mat3(modelViewMatrix) * position, 1.); gl_Position.z = gl_Position.w * .999; }',
  fragmentShader: `varying vec3 d; uniform float uNight; uniform vec3 uDusk; float h(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); } float n(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f); return mix(mix(h(i), h(i + vec2(1, 0)), f.x), mix(h(i + vec2(0, 1)), h(i + 1.), f.x), f.y); }
  void main(){ vec3 v = normalize(d); vec3 c = mix(vec3(.875, .906, .902), vec3(.36, .58, .76), smoothstep(0., .55, v.y)); vec2 az = normalize(v.xz + 1e-5) + 20.; for (int k = 0; k < 2; k++) { float q = float(k), hl = .012 + .026 * n(az * (3. - q) + 9. * q) + .012 * n(az * 11. + q * 4.) + .004 * n(az * 40.) - q * .008; c = mix(c, mix(vec3(.80, .86, .88), vec3(.72, .81, .84), q), step(v.y, hl) * smoothstep(-.01, .012, v.y) * .8); } if (v.y > .02) { vec2 p = v.xz / (v.y + .12) * 1.6; float q = n(p) * .5 + n(p * 2.1) * .28 + n(p * 4.3) * .15 + n(p * 9.) * .07; c = mix(c, vec3(.98, .98, .96), smoothstep(.5, .74, q) * smoothstep(.02, .2, v.y) * .85); } float s = max(0., dot(v, normalize(vec3(-.75, .95, -.45)))); c += vec3(1., .85, .6) * (pow(s, 400.) + .12 * pow(s, 12.)); if (uNight > .5) { c = mix(uDusk, vec3(.02, .035, .075), smoothstep(-.02, .32, v.y)); vec2 g = vec2(atan(v.z, v.x) * 90., v.y * 120.), i = floor(g); float star = step(.985, h(i)) * smoothstep(.45, .0, length(fract(g) - .5)) * smoothstep(.1, .4, v.y); c += star * (.4 + .6 * h(i + 7.)); float m = dot(v, normalize(vec3(-.75, .95, -.45))); c += vec3(.95, .95, .88) * smoothstep(.99955, .9997, m) + vec3(.10, .12, .16) * pow(max(0., m), 60.); } gl_FragColor = vec4(c, 1.); }` })); sky.material.uniforms.uNight = NIGHT.uNight; sky.material.uniforms.uDusk = { value: new THREE.Color(.169, .153, .188) }; sky.renderOrder = -10; sky.frustumCulled = false; sky.visible = false; scene.add(sky);
/** Shadows cover the whole model from above, and only the surroundings of the car at road level, where they can be sharp. */
const lit = new THREE.Vector3(1e9, 0, 0); let near2 = null, shown0 = '';
function aimSun(close, D0 = 1e9) {
  const u = model.userData, whole = u.size * .78, k = close ? 150 : Math.min(whole, Math.max(240, D0 * 1.2)), t = close ? car.position : k < whole * .8 ? controls.target : u.mid, tiles = u.beyond.near; if (near2 && near2 / k > .72 && near2 / k < 1.4 && t.distanceTo(lit) < k * .3 && tiles === shown0) return; near2 = k; lit.copy(t); shown0 = tiles;
  sun.target.position.copy(t); sun.position.copy(t).add(v3.set(-.75, .95, -.45).multiplyScalar(Math.max(420, k))); Object.assign(sun.shadow.camera, { left: -k, right: k, top: k, bottom: -k, near: 1, far: Math.max(1100, k * 3.4) }); sun.shadow.camera.updateProjectionMatrix(); sun.shadow.normalBias = Math.min(1.2, k * .0008); renderer.shadowMap.needsUpdate = true;
}
const beacon = new THREE.Mesh(new THREE.SphereGeometry(1, 20, 14), new THREE.MeshBasicMaterial({ color: 0xe23a0f, depthTest: false })); beacon.renderOrder = 9; scene.add(beacon);

/** Part of the window not covered by panels, in CSS pixels. */
function clearArea() {
  const w = innerWidth, h = innerHeight; if (narrow.matches && document.body.classList.contains('editing')) return { x: 0, y: 0, w, h: $('tip').getBoundingClientRect().top || h }; const p = $('panel').getBoundingClientRect(), d = $('deck').getBoundingClientRect();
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

/** Day or night. Left to chance, about four in ten circuits that use city streets race after dark; some places have their own habit. */
function setTime() {
  let h = 7; for (const k of S.seed + S.world) h = (h * 31 + k.charCodeAt(0)) >>> 0; const dark = S.time === 'night' || (S.time === 'any' && (h >>> 5) % 10 < 10 * (PLACES[C.setting]?.night ?? (C.scenery.city ? .4 : 0))); NIGHT.uNight.value = +dark; for (const b of $('sky').children) b.setAttribute('aria-pressed', (b.dataset.time === 'night') === dark); const back = dark ? 0x10161f : 0xdfe7e6;
  scene.background.setHex(back); scene.fog.color.setHex(dark ? 0x2b2730 : back); air.color.setHex(dark ? 0x8fa6d8 : 0xffffff); air.groundColor.setHex(dark ? 0x2a2c33 : 0x9fb09a); air.intensity = dark ? .42 : 1.9; sun.color.setHex(dark ? 0xa9c0f0 : 0xfff1dc); sun.intensity = dark ? .5 : 2.4; model.userData.dark.visible = dark; document.body.classList.toggle('night', dark);
  if (!dark) effects.sunlight(dress(daylight(S.seed, natureOf(C).sky), { scene, sky, air, sun }).white);
}
// ---------------------------------------------------------------- circuit lifecycle
const newSeed = () => Array.from(crypto.getRandomValues(new Uint8Array(6)), b => 'abcdefghjkmnpqrstuvwxyz23456789'[b % 31]).join('');
/** Old towns, neon strips and the like are on offer only where the circuit has a town in it. */
const cities = $('cities'); function terrains() { const land = $('land'), was = land.value; if (S.world === 'country' || S.world === 'airport') cities.remove(); else if (!cities.isConnected) land.append(cities); if (land.value !== was) land.value = 'any'; if (!suits(S.land, S.world)) S.land = 'any'; }
/** Takes over the settings of a link, a saved circuit or a preset, and shows them in the menus. */
function adopt(o) { Object.assign(S, o); $('world').value = S.world; terrains(); $('land').value = S.land; $('count').value = S.corners; $('countOut').value = S.corners; $('seed').value = S.seed; }
const readUrl = () => adopt(find(location.pathname, location.search)), link = () => address(S);
/** The generator that made the laps of this version: today's, or the copy that was kept of an older one. */
const makers = new Map(); function maker(v) {
  if (v === VERSION) return { generate, alter, anchor, db }; if (!makers.has(v)) makers.set(v, (async () => { const [m, res] = await Promise.all([import(`./gen/${v}/generator.js`), fetch(`gen/${v}/corners.json`)]); if (!res.ok) throw new Error('missing'); return { generate: m.generate, alter: m.alter, anchor: m.anchor, db: m.prepare(await res.json()) }; })()); return makers.get(v);
}

let turn = 0, made = null; function make(push) {
  const mine = ++turn, done = () => { $('new').disabled = false; $('new').textContent = 'New circuit'; }; $('new').disabled = true; $('new').textContent = 'Building…'; if (!S.seed) { S.seed = newSeed(); S.v = VERSION; S.move = ''; } $('seed').value = S.seed;
  setTimeout(async () => {
    let from; try { from = await maker(S.v); } catch { makers.delete(S.v); if (mine !== turn) return; done(); const word = S.v > VERSION ? 'This circuit was made by a newer version of this page. Reload to get it.' : 'This older circuit did not load. Reload to try again.'; if (made) adopt(made); $('name').textContent = word; return; } if (mine !== turn) return;
    laws = from; const list = moves(S.move), near = list.length && made && C?.plan && write({ ...made, time: 'any', move: '' }) === write({ ...S, time: 'any', move: '' }) ? from.alter(C, list) : null;      // only a corner has moved: the search for the lap can be skipped
    const c = near && !near.error ? near : from.generate(from.db, { seed: S.seed, corners: S.corners, world: S.world, land: S.land, moves: list }); done(); if (c && !c.moved) S.move = '';
    if (!c) { $('name').textContent = 'No closed lap found. Try another seed.'; return; }
    if (push !== null) history[push ? 'pushState' : 'replaceState'](null, '', link());
    show(c); made = (({ v, seed, corners, world, land, time, move }) => ({ v, seed, corners, world, land, time, move }))(S); kept(); editor.show(c);
  }, 30);
}
const build = o => { adopt(o); make(true); };
function show(c) {
  if (S.view === 'drive') leave(); c.scenery = buildWorld(c); C = c; if (model) { scene.remove(model, model.userData.beyond.group); dispose(model); } model = buildCircuit(c); scene.add(model, model.userData.beyond.group); effects.clear(); stands = placeStands(c, c.scenery); setTime();
  const u = model.userData; near2 = null; aimSun(false);
  controls.maxDistance = u.size * 3.2; S.t = 0; S.piece = -1; let num = 0;
  c.pieces.forEach(p => { p.num = p.type === 'bend' ? ++num : 0; });
  // lap order: the line sits part-way along the first straight, so that straight opens and closes the lap
  document.title = `${c.name} | Unknown Racer`; $('name').textContent = c.name;
  $('stats').innerHTML = [['Length', `${(c.length / 1000).toFixed(2)} km`], ['Lap', mmss(c.lap)], ['Climb', `${Math.round(c.climb)} m`], ['Top', `${Math.round(c.top * 3.6)} km/h`]].map(([a, b]) => `<div><dt>${a}</dt><dd>${b}</dd></div>`).join('');
  const town = c.scenery.city, where = p => (town?.isles && p.type === 'bend' ? town.isles[c.points.find(q => q.piece === p.id)?.isle] : town?.name) || town?.name || 'City streets';
  $('order').innerHTML = c.pieces.filter(p => p.src).map(p => `<li data-id="${p.id}" data-ids="${p.id}" class="${p.type === 'bend' ? '' : 'line'}" style="--c:var(--${p.src.plain ? 'street' : p.src.cat})"><button><span class="num">${p.num || (p.start ? 'S' : '')}</span><b>${esc(p.name)}</b><span class="deg">${p.type === 'bend' ? turnText(p, true) : `${Math.round(p.len)} m`}</span><small>${p.start && !p.src.plain ? 'Start/finish, ' : ''}${esc(p.src.plain ? where(p) : p.src.origin.name)}</small></button></li>`).join('');
  $('order').scrollTop = 0; $('labels').textContent = '';
  labels = c.pieces.filter(p => p.type === 'bend').map(p => {
    const own = c.points.filter(q => q.piece === p.id), m = own[own.length >> 1], el = document.createElement('button');
    el.dataset.n = p.num; el.tabIndex = -1; el.style.setProperty('--c', `var(--${p.src.cat})`); el.innerHTML = `<span>${esc(p.name)}</span>`; el.onclick = () => select(p.id); $('labels').append(el);
    return { p, el, at: onRoad(m, 0, 16), wide: 0, rank: (p.src.named ? 0 : 2) - Math.abs(p.ang) / 4 };
  }).sort((a, b) => a.rank - b.rank); for (const l of labels) l.wide = l.el.offsetWidth;
  select(-1); resize(); if (S.view !== 'chase' && !editor.on) { goTo(homeView(S.view === 'top'), 0); controls.autoRotate = S.view === 'orbit' && !calm; controls.autoRotateSpeed = .35; }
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
  const rows = p.type === 'bend' ? [['Turns', turnText(p)], ['Tightest radius', `${C.moved ? Math.round(1 / Math.max(1e-4, ...C.points.filter(q => q.piece === id).map(q => Math.abs(q.k)))) : e.rmin} m`]] : [];
  rows.push(['Length', `${Math.round(p.len)} m`]); if (e.bank) rows.push(['Banking', `${e.bank}°`]); if (e.dz) rows.push([e.dz > 0 ? 'Climbs' : 'Drops', `${Math.abs(e.dz)} m`]);
  const vs = C.points.filter(q => q.piece === id).map(q => q.v * 3.6); rows.push([p.type === 'bend' ? 'Slowest here' : 'Fastest here', `${Math.round(p.type === 'bend' ? Math.min(...vs) : Math.max(...vs))} km/h`]);
  card.innerHTML = `<button class="x" aria-label="Close">×</button><h2>${esc(e.name)}</h2><p>${esc(o.name)}${o.name.includes(o.country) ? '' : `, ${esc(o.country)}`}</p>${svg}<dl>${rows.map(([k, v]) => `<dt>${k}</dt><dd>${v}</dd>`).join('')}</dl><p class="src">${e.plain ? 'An ordinary junction on the city\'s own streets.' : e.own ? '' : e.src === 'modelled' ? (e.cat === 'game' ? 'Fictional. Modelled by hand, approximate.' : 'Modelled by hand, approximate.') : 'Shape traced from map data.'}</p>`;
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
let lapOf = null; const sample = t => { if (lapOf?.c !== C) lapOf = { c: C, run: idealLap(C) }; return lapOf.run.at(t); };          // the lap on the racing line
/** Stand the car on its four wheels: tilt it to fit the ground under them, then lift until none is below the surface. */
function settleCar(i, x, y, h, lift = 0, lean = 0) {
  const co = Math.cos(h), si = Math.sin(h), feet = [[1.85, .95], [1.85, -.95], [-1.72, .95], [-1.72, -.95]].map(([u, l]) => [u, l, groundAt(C, i, x + co * u - si * l, y + si * u + co * l)]);
  const [a, b, c, d] = feet.map(f => f[2]), up = (a + b - c - d) / 2 / 3.57, tilt = (a + c - b - d) / 2 / 1.9, mid = (a + b) / 2 - up * 1.85, z = mid + lift + Math.max(0, ...feet.map(([u, l, g]) => g - mid - up * u - tilt * l));
  const pitch = Math.atan(up); car.position.set(x, z, -y); car.rotation.set(Math.atan(tilt * Math.cos(pitch)) + lean, h, pitch, 'YZX'); return pitch;
}
globalThis.gp = { camera, controls, get beyond() { return model?.userData.beyond; }, get circuit() { return C; }, look(x, y, z, back = 160, up = 90, turn = 0) { fly = null; controls.autoRotate = false; controls.target.set(x, z, -y); camera.position.set(x + Math.cos(turn) * back, z + up, -y + Math.sin(turn) * back); } };      // for poking around from the console
globalThis.gp.scene = scene;
Object.assign(globalThis.gp, { rivals, go: (mode, o) => { if (S.view !== 'drive') enter(); begin(mode, o); } }); Object.defineProperties(globalThis.gp, { drive: { get: () => drive }, contest: { get: () => contest } });      // gp.go('race', { laps: 3, rivals: 11, level: 'hard', slot: 'back' }) skips the menu
const eye = new THREE.Vector3(), look = new THREE.Vector3(), v3 = new THREE.Vector3(); let last = performance.now(), snap = true, slow = 0;
/** Fog on the ground. From higher up it lifts, and the land fades with its distance from the map instead: see beyond.js. After dark the haze is darker from above. */
const dusk = new THREE.Color(), murk = new THREE.Color();
function veil(low, D0) {
  const t = low ? 1 : S.view === 'top' ? 0 : 1 - smooth(600, 1700, D0); scene.fog.near = low ? 500 : 900 / Math.max(1e-3, t); scene.fog.far = low ? 3200 : 3700 / Math.max(1e-3, t);
  if (NIGHT.uNight.value) { scene.fog.color.copy(dusk.setHex(0x10161f)).lerp(murk.setHex(0x2b2730), low ? 1 : t); scene.background.copy(scene.fog.color); scene.fog.color.getRGB(sky.material.uniforms.uDusk.value, THREE.SRGBColorSpace); }
}
const around = (dt, ms) => model.userData.beyond.update(camera, S.view === 'drive' || S.view === 'chase' ? car.position : controls.target, { near: scene.fog.near, sight: scene.fog.far, dt, ms });

function frame(now) {
  requestAnimationFrame(frame); const dt = Math.min(.1, (now - last) / 1000); last = now; if (!C) return;
  if (film?.frame(dt)) return;      // a replay or a race film is on
  const low = S.view === 'drive' || S.view === 'chase' && chaser.far < 240, D0 = low ? 0 : camera.position.distanceTo(controls.target), ground = low || S.view !== 'top' && D0 < 1100 && camera.position.y - controls.target.y < D0 * .66; sky.visible = S.view !== 'top'; model.userData.fine.visible = ground; for (const m of model.userData.route) m.visible = (aids.route || editor.on) && D0 > 420; veil(low, D0); if (S.view === 'drive' ? !race.halt : S.playing) model.userData.drive(dt); aimSun(low, D0);
  // slower machines get a lower resolution instead of a slideshow
  if (low && document.hasFocus()) { slow = dt > .026 ? slow + dt : Math.max(0, slow - dt * 2); if (slow > 1.5 && detail > .55) { detail *= .8; slow = 0; effects.quality(detail); resize(); } }
  if (S.view === 'drive') { padPause(); if (!race.halt || race.peek) { race.peek = false; driveFrame(race.halt ? 0 : dt); if (!race.halt) feedback(dt); } around(dt, 4); renderer.render(scene, camera); return; }
  if (S.playing) S.t = (S.t + dt) % C.lap;
  const p = sample(S.t); settleCar(p.i, p.x, p.y, p.h); for (const w of car.userData.wheels) w.rotation.z -= p.v * dt / .36 * (S.playing ? 1 : 0); tail.set(S.playing && sample((S.t + .1) % C.lap).v < p.v - .8 ? 1 : 0);
  const chase = S.view === 'chase'; beacon.visible = !chase; car.visible = true; let settled = null;
  if (chase) {
    if (snap) { chaser.cut(); snap = false; } settled = chaser.frame(car.position, p, dt, (x, z) => (p.tunnel ? null : C.scenery.height(x, -z).z + 1.2)); const near = Math.max(.5, chaser.far * .04); if (Math.abs(camera.near - near) > near * .1) { camera.near = near; camera.updateProjectionMatrix(); }
  } else {
    if (fly) { const f = Math.min(1, (now - fly.at) / fly.ms), e = 1 - (1 - f) ** 3; camera.position.lerpVectors(fly.p0, fly.pos, e); controls.target.lerpVectors(fly.t0, fly.target, e); if (f === 1) fly = null; }
    controls.update(dt); const D = camera.position.distanceTo(controls.target); camera.near = Math.max(4, D * .12); camera.far = D * 5 + 4000; camera.updateProjectionMatrix(); const d = camera.position.distanceTo(car.position); beacon.position.copy(car.position).y += 1; const seen = 5.5 * innerHeight / (2 * Math.tan(camera.fov * Math.PI / 360) * d), small = Math.max(0, Math.min(1, (10 - seen) / 3)); beacon.scale.setScalar(Math.max(1e-4, d * .0062 * small)); beacon.visible = small > 0;      // a dot marks the place only while the car itself is too small to be seen
  }
  if (p.piece !== S.piece) { S.piece = p.piece; for (const li of $('order').children) li.setAttribute('aria-current', li.dataset.ids.split(',').includes(String(p.piece))); }
  figures($('speed'), Math.round(p.v * 3.6)); figures($('clock'), mmss(S.t)); if (document.activeElement !== $('scrub') || S.playing) $('scrub').value = p.s / C.length * 1000; drawHead(p.s);
  $('mini').hidden = !chase || !$('card').hidden || aids.map === 'off'; if (chase) drawMini(p); showLine(chase && chaser.far < 240 ? { i: p.i, v: p.v } : null);
  placeLabels(chase); around(dt, low ? 4 : 8); renderer.render(scene, camera); settled?.(); editor.frame();
}
function placeLabels(chase) {
  camera.updateMatrixWorld(); const boxes = [$('views'), $('card')].filter(e => !e.hidden).map(e => e.getBoundingClientRect()).map(b => [b.left, b.right, b.top, b.bottom]), w = innerWidth, h = innerHeight, a = clearArea(), far = chase && chaser.far < 240 ? 420 : 1e9;
  if (!aids.names && S.picked < 0) { for (const l of labels) l.el.style.visibility = 'hidden'; return; }
  const list = !aids.names ? labels.filter(l => { const on = l.p.id === S.picked; if (!on) l.el.style.visibility = 'hidden'; return on; }) : S.picked >= 0 ? [...labels].sort((x, y) => (y.p.id === S.picked) - (x.p.id === S.picked)) : labels;
  for (const l of list) {
    v3.copy(l.at); const d = v3.distanceTo(camera.position); v3.project(camera); const x = (v3.x + 1) / 2 * w, y = (1 - v3.y) / 2 * h; let ok = v3.z < 1 && d < far && x > a.x + 14 && x < a.x + a.w - 14 && y > 14 && y < a.h - 14, full = ok;
    const hit = r => boxes.some(b => x - r < b[1] && x + r > b[0] && y - 14 < b[3] && y + 14 > b[2]); if (ok && (hit(l.wide / 2 + 3) || x + l.wide / 2 > w || x - l.wide / 2 < a.x)) { full = false; if (hit(14)) ok = false; }
    l.el.style.visibility = ok ? 'visible' : 'hidden'; if (!ok) continue; const r = full ? l.wide / 2 : 12; boxes.push([x - r, x + r, y - 12, y + 12]); l.el.classList.toggle('dot', !full); l.el.style.transform = `translate(${(x - r).toFixed(1)}px,${(y - 12).toFixed(1)}px)`;
  }
}

// ---------------------------------------------------------------- editing the route
let laws = { alter, anchor }; const editor = createEditor({ camera, canvas, area: clearArea, circuit: () => C, alter: (c, m) => laws.alter(c, m), anchor: (c, k) => laws.anchor(c, k), state: () => S.move, busy: () => $('new').disabled, apply: text => { S.move = text; make(true); } });
async function edit(on = !editor.on) { if (on && !C) return; if (on) { laws = await maker(S.v); if (S.view === 'chase') setView('top'); fly = null; controls.autoRotate = false; select(-1); } const was = editor.on; editor.toggle(on); $('edit').setAttribute('aria-pressed', on); if (narrow.matches && was !== on && S.view !== 'drive') { resize(); goTo(homeView(S.view === 'top'), 0); } }
$('edit').onclick = () => edit(); $('done').onclick = () => edit(false);

// ---------------------------------------------------------------- controls
function setView(v) {
  if (v === 'chase' && editor.on) edit(false); S.view = v; for (const b of $('views').querySelectorAll('[data-view]')) b.setAttribute('aria-pressed', b.dataset.view === v); controls.enabled = true; controls.enableRotate = v !== 'top'; chaser.set(v === 'chase'); if (v === 'chase') chaser.home(false); snap = true; camera.fov = v === 'chase' ? 62 : 38; camera.near = .5; camera.far = 20000; resize();
  if (v === 'chase') { fly = null; setPlay(true); } else goTo(homeView(v === 'top'), 0);
}
function setPlay(on) { S.playing = on; $('play').innerHTML = on ? '<svg viewBox="0 0 16 16"><path d="M3 2h3.6v12H3zM9.4 2H13v12H9.4z"/></svg>' : '<svg viewBox="0 0 16 16"><path d="M4 1.8v12.4L14 8z"/></svg>'; $('play').ariaLabel = on ? 'Pause the lap' : 'Play the lap'; }
const fresh = () => { S.seed = ''; make(true); };
// a circuit that is made here and now comes from today's generator, whatever version the last one was
const change = o => { Object.assign(S, o, { v: VERSION, move: '' }); make(true); };
$('new').onclick = fresh; $('play').onclick = () => setPlay(!S.playing);
for (const k of ['world', 'land']) $(k).onchange = e => { S[k] = e.target.value; terrains(); change({}); };
// day or night is how a circuit is looked at, not which circuit it is: until somebody chooses, each place has its own
$('sky').onclick = e => { const b = e.target.closest('[data-time]'); if (!b || !C) return; S.time = b.dataset.time; setTime(); history.replaceState(null, '', link()); };
$('seed').onchange = e => { const o = typed(e.target.value, S); if (write(o) !== write(S)) build(o); else e.target.value = S.seed; }; $('seed').onfocus = e => e.target.select(); $('seed').onkeydown = e => { if (e.key === 'Enter') e.target.blur(); };
const library = createLibrary(store), kept = () => { const on = library.has(S); $('save').textContent = on ? 'Saved' : 'Save'; $('save').setAttribute('aria-pressed', on); };
$('save').onclick = () => { if (!C) return; if (library.toggle(C, S)) kept(); else { $('save').textContent = 'No room'; setTimeout(kept, 1600); } };
$('library').onclick = async () => { await openLibrary(library, { now: { ...S }, build, best: o => { const t = +store.get(bestKey(o)); return t ? clock(t, 2) : ''; } }); kept(); };
$('count').oninput = e => { $('countOut').value = e.target.value; }; $('count').onchange = e => change({ corners: +e.target.value });
$('export').onclick = () => import('./export-menu.js').then(m => m.openExport(C, model));
$('copy').onclick = async () => { let ok = true; try { await navigator.clipboard.writeText(location.origin + link()); } catch { ok = false; } $('copy').textContent = ok ? 'Copied' : 'Copy the URL'; setTimeout(() => { $('copy').textContent = 'Copy link'; }, 1600); };
$('views').onclick = e => { if (e.target.dataset.view) setView(e.target.dataset.view); };
$('names').onclick = () => { aids.names = !aids.names; $('names').setAttribute('aria-pressed', aids.names); store.set('names', aids.names ? 'on' : 'off'); }; $('names').setAttribute('aria-pressed', aids.names);
const setRoute = on => { aids.route = on; $('route').setAttribute('aria-pressed', on); store.set('route', on ? 'on' : 'off'); }; setRoute(aids.route); $('route').onclick = () => setRoute(!aids.route);
$('order').onclick = e => { const li = e.target.closest('li'); if (li) select(+li.dataset.id); };
$('scrub').oninput = e => { const s = e.target.value / 1000 * C.length; S.t = (sample(S.t), lapOf.run.when(s)); snap = true; };
addEventListener('keydown', e => { if (S.view === 'drive' || e.target.closest?.('input,button,select') || e.metaKey || e.ctrlKey || e.altKey) return; if (e.code === 'Space') { e.preventDefault(); setPlay(!S.playing); } else if (e.key === 'n') fresh(); else if (e.key === 'h') setRoute(!aids.route); else if (e.key === 'e') edit(); else if (e.key === 'Escape' && C) S.picked >= 0 ? select(-1) : edit(false); });
addEventListener('resize', resize); addEventListener('popstate', () => { readUrl(); if (S.seed) make(null); });

// ---------------------------------------------------------------- driving
const keys = new Set(), pads = new Set(), race = {}; let drive, contest = null, recorder = null, ghost = null;
const num = (k, d, a, b) => { const v = parseInt(store.get(k), 10); return v >= a && v <= b ? v : d; }, one = (k, list) => (list.includes(store.get(k)) ? store.get(k) : list[0]);
const choice = { mode: one('mode', ['race', 'trial', 'free']), laps: num('laps', 3, 1, 10), rivals: num('rivals', 11, 3, 19), level: one('level', ['normal', 'easy', 'hard', 'legend']), slot: one('slot', ['back', 'middle', 'front']), stops: one('stops', ['auto', '0', '1', '2', '3']), trouble: one('trouble', ['on', 'off']) }, shelf = ghostShelf({ get: store.get, set: store.set, del: k => { try { localStorage.removeItem(k); } catch { /* private mode */ } } });
const LAYOUT = {
  wasd: { KeyW: 'gas', KeyA: 'left', KeyS: 'brake', KeyD: 'right', ArrowUp: 'gas', ArrowLeft: 'left', ArrowDown: 'brake', ArrowRight: 'right', Space: 'brake' },
  az: { KeyA: 'gas', KeyZ: 'brake', Comma: 'left', Period: 'right', ArrowLeft: 'left', ArrowRight: 'right', Space: 'brake' },
  arrows: { ArrowUp: 'gas', ArrowLeft: 'left', ArrowDown: 'brake', ArrowRight: 'right', Space: 'brake' },
}, HINT = { wasd: 'W A S D to drive', az: 'A go, Z brake, steer with , and . or ← and →', arrows: 'Arrow keys to drive' };
let MAP = LAYOUT[aids.keys] || LAYOUT.wasd;
function setAid(k, v) { aids[k] = v; store.set(k, v); if (k === 'keys') { MAP = LAYOUT[v] || LAYOUT.wasd; keys.clear(); } if (k === 'help' && drive) drive.car.help = v === 'off' ? 0 : 1; if (k === 'damage' && drive) for (const q of contest ? contest.cars : [drive.car]) { q.harm = HARM[v] ?? 1; if (!q.harm) Object.assign(q, mended()); } if (k === 'cam') { snap = true; race.peek = true; } if (k === 'map') { document.documentElement.style.setProperty('--map', `${MAPS[v] ?? 210}px`); race.mapped = false; race.peek = true; if (S.view === 'drive') $('mini').hidden = v === 'off'; } $('hint').textContent = `${HINT[aids.keys] || HINT.wasd}. P calls a pit stop, T switches auto-drive, C changes the camera, M the size of the map, R returns to the road, Esc pauses.`; }
for (const k of ['line', 'brake', 'damage', 'help', 'cam', 'pitcam', 'map', 'ghost', 'keys']) { const el = $(`aid-${k}`); el.value = aids[k]; if (!el.value) el.selectedIndex = 0; setAid(k, el.value); el.onchange = () => { setAid(k, el.value); if (!race.halt) el.blur(); }; } gameOptions($('aids'));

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
const bestKey = (o = S) => `randomgp:/${write({ ...o, time: 'any' })}`;
/** Into the car. The menu asks what to drive; begin() starts it. */
function enter() {
  if (!C) return; edit(false); select(-1); setView('orbit'); S.view = 'drive'; fly = null; controls.enabled = false; controls.autoRotate = false;
  document.body.classList.add('driving'); $('race').hidden = false; $('mini').hidden = aids.map === 'off'; race.mapped = false; beacon.visible = false; for (const l of labels) l.el.style.visibility = 'hidden';
  camera.fov = 66; camera.near = .3; camera.far = 9000; camera.clearViewOffset(); camera.updateProjectionMatrix(); gantry.place(C); effects.clear(); if (store.get('sound') === 'on') noise(true); seat(null); store.get('asked') || matchMedia('(pointer: coarse)').matches ? menu() : ask();
}
/** The very first time: which keys to drive with. */
function ask() { document.body.classList.add('choosing'); $('ask').hidden = false; ($('ask').querySelector(`[data-keys=${aids.keys}]`) || $('ask').querySelector('[data-keys]')).focus({ preventScroll: true, focusVisible: false }); }
$('ask').onclick = e => { const b = e.target.closest('[data-keys]'); if (!b) return; setAid('keys', b.dataset.keys); $('aid-keys').value = aids.keys; store.set('asked', 'keys'); $('ask').hidden = true; menu(); };
/** Back onto the road. A wreck is swapped for a sound car, and that lap does not count. */
function afresh() { const d = drive.car; if (d.out) { Object.assign(d, mended()); d.valid = false; } drive.recover(); snap = true; }
/** The player's nose: 0 whole, 1 without the front wing, which folds into it, 2 taken off by the pit crew. */
const nose = car.children[0].geometry.attributes.position, whole = nose.array.slice(); let nosed = 0;
function wing(how) { if (how === nosed) return; nosed = how; nose.array.set(whole); if (how) for (let i = 0; i < nose.count; i++) if (how > 1 ? nose.getX(i) > 2.21 : nose.getX(i) > 2.32 && Math.abs(nose.getZ(i)) > .13) nose.setXYZ(i, how > 1 ? 2.2 : 2.32, how > 1 ? .33 : .24, 0); nose.needsUpdate = true; }
/** A fresh car on the grid, alone or with others. `mode` null just parks it there while the menu is open. */
function seat(mode) {
  drive = createDrive(C); drive.car.help = aids.help === 'off' ? 0 : 1; contest = null; keys.clear(); pads.clear(); showAids(false);
  if (mode === 'race') { contest = createRace(C, { ...choice, trouble: choice.trouble === 'on', harm: HARM[aids.damage] ?? 1, player: { drive }, seed: newSeed() }); rivals.set(contest.cars); } else { Object.assign(drive.car, { id: 'me', self: true, best: +store.get(bestKey()) || 0, harm: HARM[aids.damage] ?? 1 }); rivals.set([drive.car]); }
  pitwork.clear(); pithud.clear(); marshals.clear(); wing(0); race.tape = mode ? createTape(C, mode) : null;
  race.thirds = createSectors(C.length, !contest); third.forEach(e => { e.className = ''; e.replaceChildren(); }); recorder = createRecorder(C); const kept = shelf.load(bestKey()); ghost = kept && createGhost(C, kept); race.mate = mode === 'trial' ? ghost : null; ghostCar.visible = false;
  Object.assign(race, { pit: null, helped: false, acc: 0, say: 0, next: null, over: 0, mode, tick: 0, co: null, lit: false, go: performance.now() + (mode && mode !== 'race' ? 2600 : 0) }); snap = true; setAuto(false, false); $('box').setAttribute('aria-pressed', false);
  const on = !!contest; document.body.classList.toggle('racing', on); for (const k of ['rank', 'tower', 'gaps']) $(k).hidden = !on; $('lights').hidden = !on; gantry.visible = on; gantry.set(0); $('delta').hidden = true; $('result').hidden = true;
  put($('rGoalName'), on ? (contest.stops ? 'Pit stop' : 'Grid') : mode === 'trial' ? 'Ghost' : 'Target'); figures($('rGoal'), on ? (contest.stops ? (contest.stops > 1 ? `0/${contest.stops}` : 'to do') : nth(contest.me.grid)) : mode === 'trial' ? (ghost ? clock(ghost.time, 2) : 'none yet') : mmss(C.lap * 1.07)); tell('');
}
function begin(mode, o = {}) { pause(false); $('ask').hidden = true; Object.assign(choice, o, { mode }); for (const [k, v] of Object.entries(choice)) store.set(k, v); $('start').hidden = true; document.body.classList.remove('choosing'); seat(mode); document.activeElement?.blur(); }
function menu() {
  $('result').hidden = true; $('start').hidden = false; document.body.classList.add('choosing'); const m = choice.mode, kept = shelf.load(bestKey());
  for (const b of $('start').querySelectorAll('[data-mode]')) b.setAttribute('aria-pressed', b.dataset.mode === m); for (const b of $('start').querySelectorAll('[data-level]')) b.setAttribute('aria-pressed', b.dataset.level === choice.level);
  $('raceset').hidden = m !== 'race'; $('m-laps').value = choice.laps; $('m-lapsOut').value = choice.laps; $('m-rivals').value = choice.rivals; $('m-rivalsOut').value = choice.rivals; $('m-slot').value = choice.slot; $('m-stops').value = choice.stops; $('m-trouble').value = choice.trouble; $('go').textContent = m === 'race' ? 'To the grid' : 'Start';
  $('m-note').textContent = m === 'race' ? `About ${Math.max(1, Math.round(C.lap * 1.09 * choice.laps / 60))} min. ${((n, want) => (n ? `${['', 'One pit stop is', 'Two pit stops are', 'Three pit stops are'][n]} compulsory${want > n ? `, more do not fit into ${choice.laps} laps` : ''}; each one missed costs 25 s.` : want > 0 ? 'Pit stops need at least 3 laps.' : 'No pit stop needed.'))(stopsFor(C, choice.laps, choice.stops), +choice.stops || 0)} Wait for the lights to go out.` : m === 'trial' ? (kept ? `Your ghost did ${clock(kept.time, 2)}.` : 'No ghost here yet. Your first clean lap becomes one.') : 'Lap times count, nobody is in the way.'; $('go').focus({ preventScroll: true, focusVisible: false });
}
function leave() { film?.close(); pause(false); showAids(false); $('mini').hidden = true; showLine(null); rivals.set([]); ghostCar.visible = gantry.visible = false; contest = null; pitwork.clear(); marshals.clear(); wing(0); tail.set(0); for (const w of car.userData.wheels) w.visible = true; car.visible = true; $('start').hidden = $('result').hidden = $('ask').hidden = true; document.body.classList.remove('driving', 'racing', 'choosing'); $('race').hidden = true; car.rotation.set(0, 0, 0); noise(false); effects.clear(); setView('orbit'); }
function tell(t, ms = 2200) { $('say').textContent = t; race.say = performance.now() + ms; }
function input() {
  const on = k => keys.has(k) || pads.has(k), o = { steer: (on('left') ? 1 : 0) - (on('right') ? 1 : 0), gas: on('gas') ? 1 : 0, brake: on('brake') ? 1 : 0 };
  for (const g of navigator.getGamepads?.() || []) if (g?.connected) { const x = g.axes[0] || 0; if (Math.abs(x) > .08) o.steer = -Math.sign(x) * Math.abs(x) ** 1.6; o.gas = Math.max(o.gas, g.buttons[7]?.value || 0); o.brake = Math.max(o.brake, g.buttons[6]?.value || 0); break; } return o;
}
/** Auto-drive. Any driving input hands the car back; a lap it had a hand in never becomes the player's best. */
function setAuto(on, say = true) { race.auto = on; race.stuck = 0; if (on) { race.helped = true; keys.clear(); pads.clear(); } $('auto').setAttribute('aria-pressed', on); if (say) tell(on ? 'Auto-drive on' : 'You have control', 1400); }
/** Pit stop on request: the crew takes the wheel at the entry and hands it back after the exit. Calling again cancels. */
function callPit(on) { if (on && (contest?.me.done || drive.car.out)) return; race.pit = on ? pitCrew(C, 2.1 + Math.random() * .9, contest ? .05 : .5) : null; if (!on) Object.assign(drive.car, { bay: null, work: null, parked: false, serve: 0, nose: false }); if (race.pit && contest) race.pit.busy = () => race.pit.wait > -6 && passing(C, drive.car, rivals.list); $('box').setAttribute('aria-pressed', !!race.pit); tell(race.pit ? 'Box this lap' : on ? 'No pit lane here' : 'Pit stop cancelled', 1600); }
const FIX = 1 / 120, jobs = d => (d.nose ? 'Tyres and a new nose' : d.extra > 0 ? 'Tyres and repairs' : 'Tyres');
function driveFrame(dt) {
  const now = race.halt || performance.now(), d = drive.car, idle = !race.mode, held = contest?.state === 'lights', wait = contest || idle ? 0 : race.go - now; let I = wait > 0 || idle ? { steer: 0, gas: 0, brake: 0 } : input(); race.acc = Math.min(.25, race.acc + dt); if (held && !I.gas) I.brake = 0;
  const crew = !!race.pit && race.pit.state !== 'called', over = !!contest?.me.done;
  if (race.auto && !crew && !over && (Math.abs(I.steer) > .3 || I.gas > .3 || I.brake > .3)) setAuto(false);
  const auto = (race.auto && !contest?.me.out || over) && wait <= 0 && !held; if (auto && !contest) { race.stuck = d.v < 1.5 ? race.stuck + dt : 0; if (race.stuck > 4 && !crew) { race.stuck = 0; afresh(); } }
  if (auto && contest && !race.co) { race.co = createPilot(C, drive, { seed: 'co', pace: .97, slips: 0, nerve: .5 }); } if (!auto) race.co = null; if (race.co) race.co.hold = contest.control.limit(d); if (over && race.co && !race.co.calm) { race.co.calm = true; race.co.pace = .75; }      // in a race auto-drive has to mind the others
  if (!auto && !crew && aids.brake !== 'off' && (!d.off || d.hard) && d.v > 0) { const b = brakeAssist(C, d, aids.brake); if (b > I.brake) { I.brake = b; I.gas = 0; } }
  while (race.acc > FIX && !idle) {
    race.acc -= FIX; if (auto) I = race.co ? race.co.think(rivals.list, FIX) : autopilot(C, d);
    if (race.pit && wait <= 0) { const from = race.pit.state, q = race.pit.step(d, FIX), to = race.pit.state; if (q) I = contest ? queue(C, d, q, rivals.list) : q; if (to !== from) { if (to === 'in') tell('Pit entry', 1500); if (to === 'stop') { tell(d.serve > 0 ? 'Penalty first' : jobs(d), 1500); race.gun = 0; } if (to === 'out') tell('Go', 1300); if (to === 'done') { race.pit = null; $('box').setAttribute('aria-pressed', false); if (!race.auto) tell('You have control', 1500); } } if (d.work > 0 && beat(d) > [WORK.gun, WORK.home][race.gun]) { race.gun++; sound.event('gun'); } d.boxing = to === 'in' ? Math.sign(race.pit?.box.pit.off || 0) : 0; if (to !== 'called') race.helped = true; }
    const was = d.best, u = drive.step(I, FIX); recorder.tick(d); if (u.event) event(u.event, was);
    if (contest) { contest.step(FIX); for (const q of contest.news.splice(0)) report(q); } if (rivals.list.length > 1) { wake(rivals.list, FIX); jostle(rivals.list, FIX); }      // cars from a network are in the same list
    race.tape?.step(rivals.list, contest);
  }
  if (idle) { d.v = 0; race.acc = 0; } if (wait > 0) { const n = String(Math.ceil(wait / 870)); if ($('say').textContent !== n) { $('say').textContent = n; sound.event('light'); } race.lit = true; } else if (race.lit) { race.lit = false; sound.event('go'); tell('Go', 900); } else if (now > race.say) put($('say'), '');
  const p = C.points[d.i], jolt = (d.sand ? -.06 : 0) + (d.off && Math.abs(d.v) > 3 ? (.05 + Math.sin(now * .05) * .05) * (d.hard ? .25 : 1) : 0) + d.kerb * Math.sin(d.progress * 2.3) * .018, up = jacked(d);
  const rel = d.h - p.h, sl = settleCar(d.i, d.x, d.y, d.h + d.yaw, up ? up.lift : jolt), y = car.position.y; car.userData.wheels.forEach((w, i) => { w.rotation.z -= d.v * dt / .36 * (1 - .92 * d.lock) * (i > 1 ? 1 + d.spin * 1.4 : 1) + (i > 1 && d.v < 8 ? d.spin * dt * 40 : 0); w.rotation.y = i < 2 ? d.steer * .28 - d.yaw * .6 : 0; w.visible = !up?.off[i] && d.torn !== i; }); wing(up?.nose ? (up.nose === 1 ? 2 : 0) : wingless(d) ? 1 : 0); tail.set(d.brake);
  rivals.update(C, dt, camera); pitwork.update(C, dt, rivals.list, camera); marshals.update(C, dt, contest); haunt(d); const near = aids.cam !== 'chase' && !idle; if (snap) race.h = d.h; const k = f => (snap ? 1 : 1 - Math.exp(-dt * f)), tremble = calm ? 0 : d.hit * .16 + d.kerb * .02 + (d.off && Math.abs(d.v) > 3 ? d.hard ? .012 : .03 : 0), rnd = () => (Math.random() - .5) * tremble;
  const shot = pitcam.update(dt, camera, idle ? null : pitwork.mine(), rivals.list, aids.pitcam === 'on' && !calm); pithud.update(dt, race.pit, d, contest?.me);
  if (shot) { /* the pit camera has it */ } else if (near) {      // fixed to the car: above the driver, or low on the nose
    const nose = aids.cam === 'nose'; car.updateMatrixWorld(); camera.position.set(...(nose ? [1.62, .78, 0] : [-.21, 1.24, 0])).applyMatrix4(car.matrixWorld); eye.copy(camera.position); const to = v3.set(12, nose ? .55 : .35, 0).applyMatrix4(car.matrixWorld); look.lerp(to, k(26)); camera.position.x += rnd() * .4; camera.position.y += rnd() * .5; camera.up.set(0, 1, 0).applyQuaternion(car.quaternion); camera.lookAt(look); camera.up.set(0, 1, 0);
  } else {
    shoulder.update(dt, d.v); const away = (8.6 + d.v * .03) * shoulder.zoom, back = away * Math.cos(shoulder.pitch), e = v3.set(0, y + 3 * shoulder.zoom ** .9 + Math.sin(shoulder.pitch) * away - Math.sin(sl) * back * Math.cos(shoulder.yaw), 0); race.h += Math.atan2(Math.sin(d.h - race.h), Math.cos(d.h - race.h)) * k(7); const way = race.h + shoulder.yaw; e.set(d.x - Math.cos(way) * back, e.y, -(d.y - Math.sin(way) * back)); eye.set(e.x, eye.y + (e.y - eye.y) * k(8), e.z); if (snap) eye.y = e.y;
    if ((p.wl || p.wr) && shoulder.zoom < 1.6 && !shoulder.yaw) { const c0 = -(eye.x - p.x) * Math.sin(p.h) + (-eye.z - p.y) * Math.cos(p.h), hi = p.wl ? p.wl - .5 : 99, lo = p.wr ? .5 - p.wr : -99, m = Math.max(lo, Math.min(hi, c0)) - c0; if (Math.abs(p.k) < 1 / 90) { eye.x -= Math.sin(p.h) * m; eye.z -= Math.cos(p.h) * m; } }
    camera.position.set(eye.x + rnd(), eye.y + rnd(), eye.z); { const f = 9 * Math.max(0, Math.cos(shoulder.yaw)); look.set(d.x + Math.cos(d.h) * f, y + 1.3 + Math.sin(sl) * f, -(d.y + Math.sin(d.h) * f)); } camera.lookAt(look); camera.rotateZ(d.bank * .45 * Math.cos(rel));
  }
  const fov = near ? 68 + d.v * .1 : 64 + d.v * .16; if (!shot && Math.abs(camera.fov - fov) > .1) { camera.fov += (fov - camera.fov) * k(4); camera.updateProjectionMatrix(); } snap = shot;
  figures($('rTime'), contest ? (contest.time ? mmss(over ? contest.me.time : contest.time - contest.me.from) : '0:00.0') : d.started ? mmss(d.time) : '0:00.0'); const best = contest ? contest.me.best : d.best; figures($('rBest'), best ? clock(best, 2) : 'none'); figures($('rSpeed'), Math.round(Math.abs(d.v) * 3.6)); figures($('gear'), d.v < -.2 ? 'R' : d.v < .5 ? 'N' : d.gear); revs(d.rpm); board(d);
  // corner ahead, with a warning when the entry speed is too high to make it
  let i = d.i, q = C.pieces[p.piece], hop = 0; const here = p.piece; while (hop++ < C.points.length && (C.points[i].piece === here || C.pieces[C.points[i].piece].type !== 'bend')) i = (i + 1) % C.points.length; q = C.pieces[C.points[i].piece]; const along = p.s + (d.x - p.x) * Math.cos(p.h) + (d.y - p.y) * Math.sin(p.h), left = (C.points[i].s - along + C.length * 2) % C.length, gap = left > C.length - 40 ? 0 : left, soon = C.points[(d.i + 2) % C.points.length].v;
  const key = d.pit ? 'pit' : q.id; if (key !== race.next) { race.next = key; $('next').innerHTML = d.pit ? '<em class="limit">80</em><span>Pit lane</span>' : `${turnArrow(q.ang, q.src.chicane ? Math.sign(C.points[i].k || q.src.dk?.find(v => v) || 1) : 0)}<b></b><small></small>`; if (!d.pit) figures($('next').querySelector('small'), q.src.chicane ? '' : `${Math.round(Math.abs(q.ang) * 57.2958)}°`); }
  if (!d.pit) figures($('next').querySelector('b'), `${Math.round(gap)}m`);
  $('next').classList.toggle('slow', d.v > soon * 1.06 && d.v > 12); finish(d, I);
}
const third = [...$('sectors').children], foot = { onGas: -1, onBrake: -1 };
function finish(d, I) {
  if (race.thirds.tick(d)) third.forEach((e, i) => { const q = race.thirds.cells[i]; e.className = q ? q.how : ''; q ? figures(e, clock(q.t, 1).replace(/^0:0?/, '')) : e.replaceChildren(); });
  for (const [k, v] of [['onGas', I.gas], ['onBrake', I.brake]]) { const q = Math.round((v || 0) * 20) / 20; if (q !== foot[k]) { foot[k] = q; $(k).style.setProperty('--by', q); } }
  drawMini(d); showLine(d.v < -.5 ? null : { i: d.i, v: d.v });
}
/** Lap by lap in free drive and time trial. In a race the race itself keeps the times. */
function event(e, was) {
  if (e === 'cut') return tell('Corner cut', 1500); if (e === 'wide') return contest ? 0 : tell('Off the track, lap not counted', 2000); if (e === 'reset') { snap = true; return tell('Back on the road', 1400); } const d = drive.car, helped = race.helped; race.helped = race.auto; if (contest) return;
  if (e === 'void') { race.mate = race.mode === 'trial' ? ghost : null; return tell('Lap not counted', 2600); }
  if (helped) { d.best = was; return tell(`Auto-drive lap ${clock(d.last, 2)}`, 3000); }
  const lap = recorder.take(d.last); if (lap && (!ghost || d.last < ghost.time)) { const g = createGhost(C, lap); if (g) { shelf.save(bestKey(), lap); ghost = g; if (race.mode === 'trial') figures($('rGoal'), clock(g.time, 2)); } } race.mate = race.mode === 'trial' ? ghost : null;
  if (e === 'best') { store.set(bestKey(), d.best); sound.event('best'); tell(`Best lap ${clock(d.best, 2)}`, 3500); } else tell(`Lap ${clock(d.last, 2)}`, 3000);
}
/** News from the race worth a word on the screen. */
function report({ kind, who, t, why, s }) {
  if (kind === 'yellow') return sound.event('light'); if (kind === 'sc') return tell('Safety car', 2600); if (kind === 'vsc') return tell('Virtual safety car', 2600); if (kind === 'in') return tell('Safety car in this lap', 2600); if (kind === 'green') { sound.event('go'); return tell('Green flag', 1500); }
  if (kind === 'go') { sound.event('go'); return tell('Go', 900); } if (!who?.self) return; if (kind === 'back') return tell('Give the place back', 2600); if (kind === 'fine') return tell(pithud.word(contest, why, s), 3400); if (kind === 'served') return tell(jobs(who.car), 1300); if (kind === 'out') { race.over = performance.now() + 4200; setAuto(false, false); race.pit = null; $('box').setAttribute('aria-pressed', false); return tell('Out of the race', 3800); } const left = contest.laps - who.laps.length;
  if (kind === 'jump') tell(pithud.word(contest, 'Jump start', s), 3400); else if (kind === 'stop') figures($('rGoal'), !contest.stops ? nth(who.grid) : who.stops >= contest.stops ? 'done' : `${who.stops}/${contest.stops}`); else if (kind === 'lap' && !who.done && left > 0) tell(contest.stops > who.stops && left < 3 + contest.stops - who.stops ? 'Pit stop still to do' : left === 1 ? 'Last lap' : clock(t, 2), 2600);
  else if (kind === 'finish') { sound.event('cheer'); race.over = performance.now() + 2600; setAuto(false, false); race.pit = null; $('box').setAttribute('aria-pressed', false); const at = contest.order().indexOf(who) + 1; tell(at === 1 ? 'You won' : nth(at), 2600); }
}
/** Position, order, gaps, tyres and lights: a few times a second is plenty for most of it. */
function board(d) {
  const now = performance.now(); flag(contest, d); if (!contest && d.out && now > race.say) tell('Car wrecked, R for a new one', 3000); if (contest) { $('lights').hidden = contest.state !== 'lights'; if (race.bulbs !== contest.lights) { if (contest.lights) sound.event('light'); race.bulbs = contest.lights; gantry.set(contest.lights); [...$('lights').children].forEach((e, i) => e.classList.toggle('on', i < contest.lights)); } }
  if (now < race.tick) return; race.tick = now + 200; diagram.show(d); figures($('rLast'), contest ? (contest.me.laps.length ? clock(contest.me.laps.at(-1), 2) : 'none') : d.last ? clock(d.last, 2) : 'none'); const left = Math.round((1 - d.wear) * 100), worn = d.heat < .8 ? 'cold' : d.heat > 1.18 ? 'hot' : ''; put($('tyres'), `Tyres ${left}%`); $('tyres').className = worn || (left < 45 ? 'worn' : ''); put($('extra'), d.damage > .1 ? 'Damaged' : d.tow > .25 && !d.pit ? 'Slipstream' : worn === 'cold' ? 'Cold' : worn === 'hot' ? 'Hot' : d.dirty > .4 && !d.pit ? 'Dirty air' : ''); $('extra').className = d.damage > .1 ? 'bad' : '';
  if (!contest) return; const small = narrow.matches || innerHeight < 560 || matchMedia('(pointer: coarse)').matches, { list, me } = tower(contest, small ? 3 : Math.max(3, Math.min(list0(), Math.floor((innerHeight - (MAPS[aids.map] ?? 210) - 168) / 23)))); figures($('rPos'), me + 1); figures($('rOf'), `/${list.length}`); figures($('rLap'), contest.me.done ? 'Finished' : `Lap ${Math.min(contest.laps, Math.max(1, d.lap))}/${contest.laps}`); gaps(contest, list, me);
  if (race.over && now > race.over) { result(contest); if ($('result').hidden) { $('result').hidden = false; document.body.classList.add('choosing'); $('resAgain').focus({ preventScroll: true, focusVisible: false }); } }
}
const list0 = () => contest.field.length;
/** The ghost runs from the moment the line is crossed; the difference compares the same spot on the road. */
function haunt(d) {
  const g = aids.ghost === 'on' && d.started && d.lap > 0 ? race.mate : null; ghostCar.visible = false; $('delta').hidden = !g; if (!g) return; const q = g.at(d.time); if (!q.over) { stand(C, ghostCar, q.i, q.x, q.y, q.h); ghostCar.visible = true; }
  const diff = d.time - g.timeAt(d.progress - C.length * (d.lap - 1)); figures($('delta'), `${diff < 0 ? '-' : '+'}${Math.abs(diff).toFixed(2)}`); $('delta').className = diff < 0 ? 'up' : 'down';
}
/** Map around the car: the car stays in the centre pointing up, the circuit turns beneath it, and speed widens the view. */
function drawMini(car) {
  const el = $('mini'); if (el.hidden) return; if (!race.mapped) { race.mapped = true; el.width = el.height = Math.round(Math.max(120, el.clientWidth) * Math.min(2, devicePixelRatio || 1)); }
  const g = race.g ||= el.getContext('2d'), W = el.width, u = W / 300, s = (.82 - Math.min(80, Math.abs(car.v)) * .0045) * u;       // canvas pixels per metre; u: how much larger than the drawing was made for
  if (race.of !== C) { race.of = C; race.land = createMinimap(C); const P = C.points;
    const trace = keep => { const q = new Path2D(); let on = false; for (let i = 0; i <= P.length; i++) { const p = P[i % P.length]; if (!keep(p)) { on = false; continue; } q[on ? 'lineTo' : 'moveTo'](p.x, -p.y); on = true; } return q; };
    race.path = trace(() => true); race.dark = trace(p => p.tunnel); race.pits = new Path2D(); P.filter(p => p.pit).sort((u, v) => u.pit.u - v.pit.u).forEach((p, i) => race.pits[i ? 'lineTo' : 'moveTo'](p.x - Math.sin(p.h) * p.pit.off * 1.6, -(p.y + Math.cos(p.h) * p.pit.off * 1.6))); }
  g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, W, W); g.translate(W / 2, W / 2); g.rotate(car.h - Math.PI / 2); g.scale(s, s); g.translate(-car.x, car.y); race.land.draw(g, car.x, car.y, W * .72 / s); g.lineJoin = g.lineCap = 'round';
  const line = (q, w, c, dash = []) => { g.setLineDash(dash.map(v => v * u / s)); g.lineWidth = w * u / s; g.strokeStyle = c; g.stroke(q); };
  line(race.pits, 6, '#8fa098'); line(race.path, 18, '#fff'); line(race.path, 12, '#14211d'); line(race.dark, 12, '#8fa098', [1, 18]);
  const p = C.points[0], m = new Path2D(), nx = Math.sin(p.h) * 13 * u / s, ny = Math.cos(p.h) * 13 * u / s; m.moveTo(p.x - nx, -(p.y + ny)); m.lineTo(p.x + nx, -(p.y - ny)); line(m, 6, '#e23a0f');
  if (S.view === 'drive') { const dot = (q, r, fill, edge) => { g.beginPath(); g.arc(q.x, -q.y, r * u / s, 0, 7); g.fillStyle = fill; g.fill(); g.lineWidth = 3 * u / s; g.strokeStyle = edge; g.setLineDash([]); g.stroke(); }; for (const q of rivals.list) if (!q.self && !q.away) dot(q, 9, '#' + (q.look?.a ?? 0x6b7a74).toString(16).padStart(6, '0'), '#fff'); if (ghostCar.visible) dot({ x: ghostCar.position.x, y: -ghostCar.position.z }, 8, '#fff', '#2459d3'); }
  g.setTransform(u, 0, 0, u, W / 2, W / 2); g.beginPath(); g.moveTo(0, -19); g.lineTo(12, 12); g.lineTo(0, 6); g.lineTo(-12, 12); g.closePath(); g.lineWidth = 6; g.strokeStyle = '#fff'; g.stroke(); g.fillStyle = '#e23a0f'; g.fill();
}
/** What the car does to the road, the air and the ears, once a frame after everybody has moved. */
function feedback(dt) {
  const d = drive.car, p = C.points[d.i], others = rivals.list.filter(q => q !== d && !q.away); effects.update([d, ...others], dt, camera); if (!sound.playing) return;
  sound.update(d, dt, { tunnel: p.tunnel ? (p.open ? .5 : 1) : 0, crowd: crowdAt(stands, d.x, d.y) }); sound.others(others, d);
}
/** Sound needs a click first, so a remembered choice takes effect with the click on Drive. */
function noise(on) { if (on) on = sound.start(); else sound.stop(); $('sound').setAttribute('aria-pressed', on); }
$('sound').onclick = e => { e.currentTarget.blur(); const on = !sound.playing; store.set('sound', on ? 'on' : 'off'); noise(on); };
function showAids(on) { $('aids').hidden = !on; $('cog').setAttribute('aria-expanded', on); }
$('cog').onclick = e => { e.currentTarget.blur(); showAids($('aids').hidden); };
/** Everything stands still: cars, clocks, trains and sound. The countdown and messages go on from where they were. */
function pause(on) {
  if (on === !!race.halt || on && (S.view !== 'drive' || !race.mode || document.body.classList.contains('choosing'))) return; const now = performance.now(), aidsBox = $('aids');
  if (on) { race.halt = now; keys.clear(); pads.clear(); showAids(false); $('p-side').append(aidsBox); $('pauseInfo').textContent = `${C.name}, ${contest ? `lap ${Math.min(contest.laps, Math.max(1, drive.car.lap))} of ${contest.laps}` : race.mode === 'trial' ? 'time trial' : 'free drive'}`; }
  else { const gone = now - race.halt; for (const k of ['go', 'say', 'over', 'tick']) if (race[k]) race[k] += gone; race.halt = 0; race.peek = false; showAids(false); $('pause').before(aidsBox); document.activeElement?.blur(); }
  sound.hold(on); $('pause').hidden = !on; $('p-set').setAttribute('aria-expanded', false); if (on) $('p-go').focus({ preventScroll: true, focusVisible: true });
}
/** A gamepad pauses with Start and walks the menu with its cross. */
function padPause() { let now = 0; for (const g of navigator.getGamepads?.() || []) if (g?.connected) { [9, 12, 13, 14, 15, 0].forEach((b, i) => { if (g.buttons[b]?.pressed) now |= 1 << i; }); break; } const hit = now & ~(race.held || 0); race.held = now; if (hit & 1) return pause(!race.halt); if (!race.halt) return; ['up', 'down', 'left', 'right'].forEach((w, i) => { if (hit & 2 << i) walk($('pause'), w); }); if (hit & 32) document.activeElement?.click?.(); }
$('halt').onclick = () => pause(true); $('p-go').onclick = () => pause(false); $('p-again').onclick = () => begin(choice.mode); $('p-menu').onclick = () => { pause(false); seat(null); menu(); }; $('p-exit').onclick = leave;
$('p-set').onclick = () => { showAids($('aids').hidden); $('p-set').setAttribute('aria-expanded', !$('aids').hidden); };
$('auto').onclick = e => { e.currentTarget.blur(); setAuto(!race.auto); };
$('box').onclick = e => { e.currentTarget.blur(); callPit(!race.pit); };
$('drive').onclick = enter; $('m-exit').onclick = $('resExit').onclick = leave; $('resAgain').onclick = e => { e.currentTarget.blur(); begin(choice.mode); }; $('go').onclick = () => begin(choice.mode); $('resMenu').onclick = () => { seat(null); menu(); };
const CAMS = ['chase', 'onboard', 'nose'], turnCam = () => { const v = CAMS[(CAMS.indexOf(aids.cam) + 1) % 3]; setAid('cam', v); $('aid-cam').value = v; tell({ chase: 'Behind the car', onboard: 'On board', nose: 'Nose' }[v], 900); }; $('cam').onclick = e => { e.currentTarget.blur(); turnCam(); };
$('start').addEventListener('click', e => { const b = e.target.closest('[data-mode],[data-level]'); if (!b) return; if (b.dataset.mode) choice.mode = b.dataset.mode; else choice.level = b.dataset.level; menu(); b.focus({ focusVisible: false }); }); for (const k of ['laps', 'rivals', 'slot', 'stops', 'trouble']) $(`m-${k}`).oninput = e => { choice[k] = e.target.tagName === 'SELECT' ? e.target.value : +e.target.value; menu(); e.target.focus(); };
addEventListener('keydown', e => { if (S.view !== 'drive' || e.metaKey || e.ctrlKey || e.altKey) return; if (!$('ask').hidden && /^Arrow/.test(e.key)) { e.preventDefault(); return walk($('ask'), /Up|Left/.test(e.key) ? 'up' : 'down'); } if (e.key === 'Escape') { if (e.repeat) return; if (document.body.classList.contains('choosing')) return leave(); if (race.halt) return pause(false); return $('aids').hidden ? pause(true) : showAids(false); } if (document.body.classList.contains('choosing')) return; if (race.halt) { const way = { ArrowUp: 'up', ArrowDown: 'down', ArrowLeft: 'left', ArrowRight: 'right', KeyW: 'up', KeyS: 'down', KeyA: 'left', KeyD: 'right' }[e.code]; if (way) { e.preventDefault(); walk($('pause'), way); } return; } if (e.code === 'KeyC' && !e.repeat) turnCam(); if (e.code === 'KeyM' && !e.repeat) step($('aid-map'), 1); if (e.code === 'KeyP' && !e.repeat) callPit(!race.pit); if (e.code === 'KeyT' && !e.repeat) setAuto(!race.auto); if (e.code === 'KeyR' && !e.repeat && contest?.state !== 'lights' && !contest?.me.out && !drive.car.parked) afresh(); const k = MAP[e.code]; if (k && !(e.code === 'Space' && e.target.closest?.('button'))) { e.preventDefault(); keys.add(k); } });
addEventListener('keyup', e => { if (MAP[e.code]) keys.delete(MAP[e.code]); }); addEventListener('blur', () => { keys.clear(); pads.clear(); });
for (const b of document.querySelectorAll('[data-pad]')) { const k = b.dataset.pad, up = () => { pads.delete(k); b.classList.remove('down'); }; b.addEventListener('pointerdown', e => { e.preventDefault(); b.setPointerCapture(e.pointerId); pads.add(k); b.classList.add('down'); }); b.addEventListener('pointerup', up); b.addEventListener('pointercancel', up); b.addEventListener('contextmenu', e => e.preventDefault()); }

// ---------------------------------------------------------------- watching it again: the tape runs along while somebody drives, film.js is loaded when it is asked for
const stage = { renderer, scene, camera, sun, sky, car, beacon, rivals, ghostCar, gantry, pitwork, marshals, effects, sound, onRoad, groundAt, get circuit() { return C; }, get model() { return model; }, get tape() { return race.tape; }, get seed() { return S.seed; },
  hide() { showLine(null); $('mini').hidden = true; sound.hold(true); }, back() { car.visible = true; sound.hold(!!race.halt); rivals.set(contest ? contest.cars : drive ? [drive.car] : []); $('mini').hidden = aids.map === 'off'; camera.near = .3; camera.far = 9000; near2 = null; snap = race.peek = true; gantry.visible = !!contest; resize(); } };
async function watch(what, o) { if (!C) return; film ||= (await import('./film.js')).createFilm(stage); if (S.view !== 'drive') enter(); return film.open(what, o); }
$('resFilm').onclick = $('p-film').onclick = () => watch('replay'); $('m-film').onclick = () => watch('race', { ...choice }); Object.assign(globalThis.gp, { watch, stage, film: () => film });

setPlay(S.playing); readUrl(); resize(); requestAnimationFrame(frame);
// signs and sponsor boards are drawn with the web font, so it has to be there first; a slow network does not hold up the circuit
const letters = Promise.race([Promise.all(['400 20px "Google Sans"', '700 20px "Google Sans"', '700 20px Overpass', '900 20px "Big Shoulders"'].map(f => document.fonts.load(f))).catch(() => 0), new Promise(ok => setTimeout(ok, 2500))]);
// a font file that did not arrive is asked for once more; until then the page reads in one of the others
setTimeout(() => { for (const [name, file, weight] of [['Google Sans', 'text-latin', '400 700'], ['Overpass', 'overpass-latin', '400 900'], ['Big Shoulders', 'big-shoulders-latin', '500 900']]) if ([...document.fonts].some(f => f.family.replace(/"/g, '') === name && f.status === 'error')) new FontFace(name, `url(vendor/${file}.woff2?again)`, { weight }).load().then(f => document.fonts.add(f)).catch(() => 0); }, 4000);
try { const res = await fetch('corners.json'); if (!res.ok) throw 0; db = prepare(await res.json()); await letters; make(false); }
catch { $('name').textContent = 'The corner database did not load. Serve this folder over HTTP and reload.'; }
