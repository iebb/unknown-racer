// The race film: plays the tape of replay.js through the cameras that director.js has chosen, with the bar of buttons under it. Loaded when
// somebody asks for it. The cars are drawn by the same modules as in the game, which only need a list of cars to look at.
//
//   const film = createFilm(stage);                 // stage: what main.js draws with
//   await film.open('replay');                      // what has just been driven
//   await film.open('race', { laps: 3, rivals: 11 });      // a race among robots, driven in a second or two and shown at once
//   film.frame(dt)                                  // from the frame loop; true while the film is on, then nothing else may draw
//   await film.render({ width, height, fps, what })        // { blob, ext, frames, sound }; the button does the same and saves the file
import * as THREE from 'three';
import { createTape } from './replay.js';
import { createRace } from './race.js';
import { wake, jostle } from './traffic.js';
import { survey } from './lookout.js';
import { findPlaces } from './tvcams.js';
import { readRace, createFilmPlan } from './director.js';
import { createCaption } from './caption.js';
import { createFilmSound } from './filmsound.js';
import { howToSave, saveFilm } from './filmsave.js';
import { stand } from './rivals.js';
import { figures } from './figures.js';

const make = (tag, props = {}, ...kids) => { const e = document.createElement(tag); for (const [k, v] of Object.entries(props)) k.startsWith('aria-') || k === 'role' ? e.setAttribute(k, v) : (e[k] = v); e.append(...kids); return e; }, clock = t => `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, '0')}`, clamp = (a, lo, hi) => Math.max(lo, Math.min(hi, a));
const ICON = { play: 'M7 4.5v15l12-7.5z', stop: 'M6.5 5h4v14h-4zM13.5 5h4v14h-4z', next: 'M4 7.5h10v9H4zM15 11l5-3v8l-5-3z', close: 'M6 6l12 12M18 6L6 18' }, icon = k => `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${ICON[k]}" ${k === 'close' ? 'fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round"' : 'fill="currentColor"'}/></svg>`;
const styles = () => (document.querySelector('link[href$="film.css"]') ? null : new Promise(ok => document.head.append(make('link', { rel: 'stylesheet', href: new URL('film.css', import.meta.url).href, onload: ok, onerror: ok })))), SPEEDS = [.5, 1, 2, 4], SUN = new THREE.Vector3(-.75, .95, -.45).normalize(), SIDE = new THREE.Vector3().crossVectors(new THREE.Vector3(0, 1, 0), SUN).normalize(), OVER = new THREE.Vector3().crossVectors(SUN, SIDE), FLAT = { grid: 1, lights: 1 };

export function createFilm(stage) {
  const { renderer, scene, camera, sun, rivals } = stage; let near = [], lod = 0, ui = null, on = false, tape = null, plan = null, caption = null, facts = null, places = null, look = null, f = 0, playing = true, speed = 1, what = 'short', busy = null, job = null, ears = null, noise = null, drawn = null, ticket = 0, surveyed = null, shaded = null;
  const V = {}, eye = new THREE.Vector3(), aim = new THREE.Vector3(), up = new THREE.Vector3(), body = new THREE.Object3D(), far = { position: new THREE.Vector3(1e6, 0, 0), quaternion: camera.quaternion }, smoke = { position: new THREE.Vector3(1e6, 0, 0) }, spot = {}, p3 = new THREE.Vector3(), sheet = document.createElement('canvas'), pen = sheet.getContext('2d', { alpha: false });
  /** A point fixed to car k, in map coordinates: [ahead, left, up] metres from the middle of its floor. */
  const mount = (k, t, [u, l, h]) => { if (!tape.spot(k, t, spot)) return null; stand(tape.c, body, spot.i, spot.x, spot.y, spot.h + spot.yaw); body.updateMatrix(); p3.set(u, h, -l).applyMatrix4(body.matrix); return [p3.x, -p3.z, p3.y]; };

  // ---------------------------------------------------------------- the picture
  /** Shadows: a standing camera gets one map for its whole shot, big enough for everything it will see, so that nothing on the ground flickers. */
  function shade(shot, t) {
    let x = 0, y = 0, z = 0, r = 150; const own = shot.kind === 'place' || FLAT[shot.kind] || shot.kind === 'pit';
    if (own) { if (shaded?.shot === shot) return; const q = shot.place, a = [1e9, 1e9, 1e9], b = [-1e9, -1e9, -1e9], put = (...p) => p.forEach((v, i) => { a[i] = Math.min(a[i], v); b[i] = Math.max(b[i], v); }); put(q.x, q.y, q.z); if (FLAT[shot.kind]) put(q.tx, q.ty, q.tz); for (let k = 0; k <= 6; k++) if (tape.spot(shot.who, shot.a + (shot.b - shot.a) * k / 6, spot)) put(spot.x, spot.y, spot.z); [x, y, z] = a.map((v, i) => (v + b[i]) / 2); r = clamp(Math.hypot(b[0] - a[0], b[1] - a[1]) / 2 + 45, 90, 330); }
    else { const d = Math.hypot(V.tx - V.x, V.ty - V.y) || 1, ahead = Math.min(80, d); x = V.x + (V.tx - V.x) / d * (shot.kind === 'heli' ? d : ahead); y = V.y + (V.ty - V.y) / d * (shot.kind === 'heli' ? d : ahead); z = V.tz; r = 190; if (shaded?.shot === shot && Math.hypot(shaded.x - x, shaded.y - y) < 60) return; }
    // the map moves in whole points of its own, or every edge would crawl
    const c = p3.set(x, z, -y), step = 2 * r / sun.shadow.mapSize.x, u = Math.round(c.dot(SIDE) / step) * step, v = Math.round(c.dot(OVER) / step) * step, w = c.dot(SUN); c.copy(SIDE).multiplyScalar(u).addScaledVector(OVER, v).addScaledVector(SUN, w); sun.target.position.copy(c); sun.position.copy(c).addScaledVector(SUN, 560); Object.assign(sun.shadow.camera, { left: -r, right: r, top: r, bottom: -r, near: 1, far: 1500 }); sun.shadow.camera.updateProjectionMatrix(); sun.shadow.normalBias = r > 200 ? .22 : .14; renderer.shadowMap.needsUpdate = true; shaded = { shot, x, y };
  }
  function aimAt(shot, t, aspect) {
    plan.cams.view(shot, t, V); eye.set(V.x, V.z, -V.y); aim.set(V.tx, V.tz, -V.ty); camera.position.copy(eye); up.set(0, 1, 0); if (shot.kind === 'board' || shot.kind === 'back') { const a = mount(shot.who, t, [0, 0, 0]), b = a && mount(shot.who, t, [0, 0, 1]); if (b) up.set(b[0] - a[0], b[2] - a[2], a[1] - b[1]).normalize(); } camera.up.copy(up); camera.lookAt(aim); camera.up.set(0, 1, 0);
    const tall = V.angle ? 2 * Math.atan(Math.tan(V.angle / 2) / Math.max(.75, aspect)) * 57.2958 : aspect < 1 ? Math.min(74, V.tall * 1.35) : V.tall; camera.fov = tall; camera.near = V.near; camera.far = 9000; camera.aspect = aspect; camera.updateProjectionMatrix(); camera.updateMatrixWorld();
    // a long lens brings a car close although the camera is far away: the detailed models go to where they fill most of the picture
    const lens = Math.tan(tall / 114.6), d = eye.distanceTo(aim), n = Math.min(14, Math.ceil(d / 24)); up.copy(aim).sub(eye).normalize(); let best = -1, pick = 0; for (const [i, q] of near.entries()) q.on = tape.spot(i, t, q) && (q.d = Math.hypot(q.x - V.x, q.y - V.y, q.z - V.z), (q.x - V.x) * up.x - (q.y - V.y) * up.z > -4);
    for (let k = 0; k <= n; k++) { const s = d * k / n; p3.copy(eye).addScaledVector(up, s); let sum = k === lod ? .02 : 0; for (const q of near) if (q.on && Math.hypot(q.x - p3.x, -q.y - p3.z, q.z - p3.y) < 46) sum += Math.min(.4, 1 / Math.max(3, q.d) / lens); if (sum > best) { best = sum; pick = k; } } lod = pick; far.position.copy(eye).addScaledVector(up, d * pick / Math.max(1, n)); if (smoke.position.distanceTo(far.position) > 25) smoke.position.copy(far.position);
  }
  /** Everything that moves, dt seconds of the race later. */
  function move(t, dt, first = false) {
    const list = tape.at(t); if (first) rivals.set(list); rivals.tags = false; rivals.update(tape.c, dt, far); const race = tape.race(t); stage.pitwork.update(tape.c, dt, list, far); stage.marshals.update(tape.c, dt, tape.mode === 'race' ? race : null); if (dt > 0) stage.effects.update(list.filter(q => !q.away), dt, smoke); stage.gantry.visible = tape.mode === 'race'; if (race.lights !== drawn?.lights) stage.gantry.set(race.lights); return race.lights;
  }
  /** The picture g seconds into the film, on the canvas of the game. dt: film time since the picture before, 0 while it stands still. */
  function paint(g, dt, w, h) {
    const { k, shot, t } = plan.at(g), size = renderer.getDrawingBufferSize(p3), jump = !drawn || t < drawn.t - .001 || t > drawn.t + Math.max(.35, dt * 2.5); if (size.x !== w || size.y !== h) { renderer.setPixelRatio(1); renderer.setSize(w, h, false); } const cut = drawn?.shot !== shot; aimAt(shot, t, w / h); if (cut) smoke.position.copy(far.position);
    // after a jump: let smoke, marks and the crew in the pits get to where they would be by now
    if (jump) { stage.effects.clear(); stage.pitwork.clear(); const first = drawn?.tape !== tape, from = Math.max(tape.from, t - 2.5); for (let s = from; s < t; s += .05) move(s, .05, first && s === from); if (first && from >= t) move(t, 0, true); drawn = { lights: -1 }; }
    const lights = move(t, dt); if (dt) stage.model.userData.drive(dt); const u = stage.model.userData; stage.sky.visible = u.fine.visible = true; for (const m of u.route) m.visible = false; stage.beacon.visible = stage.car.visible = stage.ghostCar.visible = false; const high = shot.kind === 'heli' || V.z > 40 + V.tz; scene.fog.near = high ? 900 : 500; scene.fog.far = high ? 3700 : 3200; shade(shot, t); u.beyond.update(camera, camera.position, { near: scene.fog.near, sight: scene.fog.far, dt, ms: cut || !dt ? Infinity : 9 }); renderer.render(scene, camera); drawn = { t, k, shot, tape, lights }; return shot;
  }
  /** The same with the lettering drawn into it, on a canvas of its own: this is what goes into a file. */
  function compose(g, dt, w, h, fine = 1) { paint(g, dt, Math.round(w * fine), Math.round(h * fine)); if (sheet.width !== w || sheet.height !== h) { sheet.width = w; sheet.height = h; } pen.setTransform(1, 0, 0, 1, 0, 0); pen.imageSmoothingQuality = 'high'; pen.drawImage(renderer.domElement, 0, 0, w, h); caption.draw(pen, w, h, g); return sheet; }

  // ---------------------------------------------------------------- the buttons
  function build() {
    const $ = {}, button = (key, label, props, inner) => { const b = $[key] = make('button', { type: 'button', ...props }); if (inner) { b.innerHTML = inner; b.setAttribute('aria-label', label); b.title = label; } else b.textContent = label; return b; };
    $.over = make('canvas', { className: 'over' }); $.note = make('div', { className: 'note', role: 'status', hidden: true });
    $.line = make('input', { type: 'range', min: 0, max: 1000, value: 0, 'aria-label': 'Position in the film', oninput: e => { f = e.target.value / 1000 * plan.length; still = true; } }); $.time = make('span', { className: 'time' }); $.cuts = make('span', { className: 'cuts' });
    $.speed = make('div', { className: 'tabs', role: 'group', 'aria-label': 'Speed' }, ...SPEEDS.map(v => make('button', { type: 'button', className: 'tab', textContent: `${v === .5 ? '½' : v}×`, value: v, 'aria-pressed': v === 1, onclick: () => pace(v) })));
    $.what = make('div', { className: 'tabs', role: 'group', 'aria-label': 'Length' }, ...[['short', 'Highlights'], ['whole', 'Whole race']].map(([v, label]) => make('button', { type: 'button', className: 'tab', textContent: label, value: v, 'aria-pressed': v === what, onclick: () => cut(v) })));
    $.bar = make('div', { className: 'bar', role: 'toolbar', 'aria-label': 'Film' }, button('play', 'Pause', { className: 'icon', onclick: () => run(!playing) }, icon('stop')), make('div', { className: 'track' }, $.cuts, $.line), $.time, make('hr'), $.speed, make('hr'), $.what, make('hr'), button('next', 'Next camera', { onclick: other }), button('save', 'Save video', { onclick: () => ask(), 'aria-expanded': 'false' }), button('close', 'Close', { className: 'icon', onclick: () => me.close() }, icon('close')));
    const pick = (key, label, list) => make('label', {}, make('span', { textContent: label }), $[key] = make('select', {}, ...list.map(([value, textContent]) => make('option', { value, textContent }))));
    $.form = make('div', { className: 'save', hidden: true, role: 'dialog', 'aria-label': 'Save video' }, $.head = make('h3', { textContent: 'Save video' }), $.picks = make('div', { className: 'picks' }, pick('part', 'Show', [['short', 'Highlights'], ['whole', 'Whole race']]), pick('size', 'Size', [['720', '1280 × 720'], ['1080', '1920 × 1080']]), pick('fps', 'Pictures a second', [['30', '30'], ['60', '60']]), pick('sound', 'Sound', [['on', 'On'], ['off', 'Off']])), $.word = make('p', {}), $.meter = make('div', { className: 'meter', hidden: true }, $.fill = make('i')), make('div', { className: 'row' }, $.go = make('button', { type: 'button', className: 'hot', textContent: 'Save', onclick: () => store() }), $.stop = make('button', { type: 'button', textContent: 'Cancel', onclick: () => { if (job) job.abort(); else ask(false); } })));
    for (const s of [$.part, $.size, $.fps]) s.onchange = guess; $.root = make('section', { id: 'film', hidden: true, 'aria-label': 'Race film' }, $.over, $.note, $.form, $.bar); document.body.append($.root); $.root.addEventListener('pointermove', wakeBar); $.root.addEventListener('pointerdown', wakeBar); $.over.onclick = () => { if (!job && $.form.hidden) run(!playing); }; return $;
  }
  let still = true, idle = 0; const wakeBar = () => { idle = 0; ui.root.classList.remove('quiet'); };
  function run(v) { playing = v; if (v && f >= plan.length - .05) f = 0; ui.play.innerHTML = icon(v ? 'stop' : 'play'); ui.play.setAttribute('aria-label', v ? 'Pause' : 'Play'); ui.play.title = v ? 'Pause' : 'Play'; wakeBar(); }
  function pace(v) { speed = v; for (const b of ui.speed.children) b.setAttribute('aria-pressed', +b.value === v); run(true); }
  function other() { if (!plan) return; plan.other(plan.at(f).k); shaded = null; still = true; }
  function note(text) { ui.note.hidden = !text; ui.note.textContent = text || ''; }
  const planFor = v => createFilmPlan(tape, look, { what: v, mount, facts, places }), seconds = v => (v === what ? plan : planFor(v)).length;
  /** Highlights or everything. Stays at the same moment of the race where the new cut shows it. */
  function cut(v) { const t = plan ? plan.at(f).t : null; what = v; plan = planFor(v); caption = createCaption(tape, plan, { title: facts.racing ? (v === 'short' ? 'Highlights' : 'The whole race') : v === 'short' ? 'The last minute' : '' }); f = t === null ? 0 : Math.max(0, plan.film(t) - .01); still = true; shaded = null; if (drawn) drawn.shot = null; for (const b of ui.what.children) b.setAttribute('aria-pressed', b.value === v); ui.part.value = v; ui.cuts.replaceChildren(...plan.shots.filter(s => s.about && s.about.kind !== 'start').map(s => { const i = make('i', { className: s.about.kind }); i.style.left = `${(s.f + Math.max(0, s.about.t - s.a)) / plan.length * 100}%`; return i; })); hush(); }
  function hush() { ears?.end(); ears = null; }

  function ask(open = true) { if (job) return; ui.form.hidden = !open; ui.save.setAttribute('aria-expanded', String(open)); if (!open) return; run(false); ui.head.textContent = 'Save video'; ui.picks.hidden = false; ui.go.hidden = false; ui.go.textContent = 'Save'; ui.meter.hidden = true; ui.stop.textContent = 'Cancel'; guess(); ui.go.focus({ preventScroll: true }); }
  const wanted = () => { const h = +ui.size.value; return { what: ui.part.value, width: h * 16 / 9, height: h, fps: +ui.fps.value, sound: ui.sound.value === 'on' }; };
  async function guess() { const q = wanted(), how = await howToSave(q.width, q.height, q.fps); ui.go.disabled = !how; ui.word.textContent = !how ? 'This browser cannot make videos. Chrome, Edge and Safari can.' : how.how === 'live' ? `${clock(seconds(q.what))} long. This browser records while the film plays, so it takes that long.` : `${clock(seconds(q.what))} long, about ${Math.max(1, Math.round(how.config.bitrate * seconds(q.what) / 8e6))} MB, as MP4.`; }
  async function store() {
    if (job) return; const q = wanted(); ui.picks.hidden = ui.go.hidden = true; ui.meter.hidden = false; ui.head.textContent = 'Saving the video'; ui.root.classList.add('saving'); const t0 = performance.now();
    try { const r = await me.render({ ...q, onstep: (s, k, n) => { ui.fill.style.transform = `scaleX(${s})`; const left = s > .03 ? (performance.now() - t0) / 1000 * (1 - s) / s : 0; ui.word.textContent = `Picture ${k} of ${n}${left > 1 ? `, ${clock(left)} left` : ''}`; } }); if (r) { const name = `${tape.c.name.replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-|-$/g, '').toLowerCase() || 'race'}-${q.what === 'whole' ? 'race' : 'highlights'}.${r.ext}`, url = URL.createObjectURL(r.blob); make('a', { href: url, download: name }).click(); setTimeout(() => URL.revokeObjectURL(url), 60000); ui.head.textContent = 'Saved'; ui.word.textContent = `${name}, ${Math.max(1, Math.round(r.blob.size / 1e6))} MB${r.sound || !q.sound ? '' : ', without sound: this browser cannot encode it'}.`; } else { ui.head.textContent = 'Stopped'; ui.word.textContent = 'Nothing was saved.'; } }
    catch (e) { console.error(e); ui.head.textContent = 'That did not work'; ui.word.textContent = e.message; } ui.root.classList.remove('saving'); ui.meter.hidden = true; ui.stop.textContent = 'Close'; ui.stop.focus({ preventScroll: true });
  }

  // ---------------------------------------------------------------- on and off
  const KEYS = { Escape: () => (job ? job.abort() : ui.form.hidden ? me.close() : ask(false)), Space: () => run(!playing), ArrowLeft: () => { f = Math.max(0, f - 5); still = true; }, ArrowRight: () => { f = Math.min(plan.length, f + 5); still = true; }, KeyC: other };
  function key(e) { if (!on || e.metaKey || e.ctrlKey || e.altKey) return; e.stopImmediatePropagation(); if (e.type !== 'keydown') return; const typing = e.target.matches?.('select, input'), press = e.target.matches?.('button') && (e.code === 'Space' || e.code === 'Enter'); wakeBar(); if (KEYS[e.code] && plan && (!typing || e.code === 'Escape') && !press && (!job || e.code === 'Escape')) { e.preventDefault(); KEYS[e.code](); } else if (e.code === 'Escape' && !plan) me.close(); }
  const breathe = () => new Promise(ok => setTimeout(ok, 0));
  /** A race among robots, as fast as the computer can drive it. */
  async function perform({ laps = 3, rivals: field = 11, level = 'normal', stops = 'auto', trouble = 'on', seed = null } = {}, mine) {
    const c = stage.circuit, n = clamp(+laps || 3, 1, 99), race = createRace(c, { player: null, rivals: clamp(+field + 1 || 12, 2, 20), laps: n, level, stops, trouble: trouble === 'on' || trouble === true, seed: seed ?? Math.random().toString(36).slice(2, 8) }), tape = createTape(c), dt = 1 / 120, most = 120 * 890; let after = 0;
    for (let k = 0, t = performance.now(); k < most && race.state !== 'over'; k++) { race.step(dt); race.news.length = 0; wake(race.cars, dt); jostle(race.cars, dt); tape.step(race.cars, race); if (race.flag && (after += dt) > 25) break; if (k % 60 === 0 && performance.now() - t > 40) { const lead = Math.max(...race.cars.map(q => q.progress)); note(`Racing, lap ${clamp(Math.floor(lead / c.length) + 1, 1, n)} of ${n}`); await breathe(); if (mine !== ticket) return null; t = performance.now(); } } return tape;
  }

  const me = {
    get on() { return on; }, get plan() { return plan; }, get tape() { return tape; }, get facts() { return facts; }, get look() { return look; }, get view() { return V; }, seek(s) { f = clamp(s, 0, plan.length - .01); still = true; }, get at() { return f; }, play: v => run(v), cut,
    /** kind: 'replay' or 'race'. o for a race: laps, rivals, level, stops, trouble, seed; what: 'short' or 'whole'. True when there is a film. */
    async open(kind = 'replay', o = {}) {
      const mine = ++ticket; await styles(); if (mine !== ticket) return false; ui ||= build(); on = true; plan = null; drawn = null; stage.hide(); document.body.classList.add('filming'); ui.root.hidden = false; ui.root.classList.add('waiting'); ui.form.hidden = true; for (const e of ['keydown', 'keyup']) addEventListener(e, key, true); wakeBar(); note(kind === 'race' ? 'To the grid' : 'Rewinding'); await breathe();
      const got = kind === 'race' ? await perform(o, mine) : stage.tape; if (mine !== ticket) return false; if (!got || got.length - got.from < 5 || !got.cast.length) { note('Nothing to show yet. Drive for a few seconds first.'); setTimeout(() => mine === ticket && me.close(), 2600); return false; }
      note('Placing the cameras'); await breathe(); tape = got; near = tape.cast.map(() => ({})); if (surveyed !== stage.model) { look = await survey(renderer, stage.model, tape.c); places = findPlaces(tape.c, look); surveyed = stage.model; } if (mine !== ticket) return false; facts = readRace(tape); what = o.what || (facts.racing && tape.length > 75 ? 'short' : 'whole'); f = 0; cut(what); ui.what.hidden = !facts.racing && tape.length < 60; const names = facts.racing ? ['Highlights', 'Whole race'] : ['Last minute', 'Everything']; for (const box of [ui.what, ui.part]) [...box.children].forEach((b, i) => { b.textContent = names[i]; }); f = 0; speed = 1; pace(1); note(''); ui.root.classList.remove('waiting'); return true;
    },
    close() { if (!on) return; ticket++; job?.abort(); on = false; hush(); noise?.close(); noise = null; for (const e of ['keydown', 'keyup']) removeEventListener(e, key, true); ui.root.hidden = true; document.body.classList.remove('filming'); rivals.tags = true; stage.effects.clear(); stage.pitwork.clear(); stage.marshals.clear(); stage.gantry.set(0); shaded = drawn = plan = tape = null; stage.back(); },
    frame(dt) {
      if (!on) return false; if (job || !plan) return true; const { root, over } = ui; if (playing) { f += dt * speed; if (f >= plan.length) { f = plan.length - .01; run(false); } } const dpr = Math.min(devicePixelRatio, 2), w = Math.round(innerWidth * dpr), h = Math.round(innerHeight * dpr); if (over.width !== w || over.height !== h) { over.width = w; over.height = h; still = true; } if (!playing && !still) return true;
      paint(f, playing ? dt * speed : 0, w, h); still = false; const g = over.getContext('2d'); g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, w, h); caption.draw(g, w, h, f, { foot: (innerHeight - ui.bar.getBoundingClientRect().top) * dpr }); ui.line.value = f / plan.length * 1000; ui.line.style.setProperty('--at', `${f / plan.length * 100}%`); figures(ui.time, `${clock(f)} / ${clock(plan.length)}`); idle += dt; if (idle > 3.5 && playing && ui.form.hidden) root.classList.add('quiet');
      if (stage.sound.playing && playing && speed === 1) { if (!noise) { const Ctx = globalThis.AudioContext || globalThis.webkitAudioContext; noise = new Ctx({ latencyHint: 'interactive' }); } if (noise.state === 'suspended') noise.resume().catch(() => 0); ears ||= createFilmSound(noise, tape, plan); ears.step(f, dt); } else if (noise?.state === 'running') noise.suspend().catch(() => 0); return true;
    },
    /** Makes the file. Resolves to { blob, ext, frames, sound }, or null when called off. */
    async render({ what: part = what, width = 1280, height = 720, fps = 30, sound = true, fine = null, onstep } = {}) {
      if (!plan || job) return null; job = new AbortController(); hush(); noise?.suspend().catch(() => 0); const was = f; if (part !== what) cut(part); drawn = shaded = null; const k = fine ?? (height <= 720 ? 1.5 : 1);
      try { return await saveFilm({ tape, plan, seconds: plan.length, paint: (g, dt) => compose(g, dt, width, height, k) }, { width, height, fps, sound, onstep, signal: job.signal }); } finally { job = null; f = Math.min(was, plan ? plan.length - .01 : 0); still = true; drawn = shaded = null; }
    } };
  return me;
}
