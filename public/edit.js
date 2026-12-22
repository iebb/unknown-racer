// Editing the route. Every corner has a numbered handle on the map: pulling one shows at once where the road would go, and letting go builds
// it. The corner last touched also has a ring on the inside of its curve: pulled out the curve gets wider, pushed in tighter. And every longer
// piece of road between two corners has a plus, which goes along with the pointer: dragged away it becomes a corner of its own. The generator
// decides what is possible (alter in generator.js). A corner that cannot move alone takes close neighbours along, and a drag that goes too
// far stops at the last place that works, so what the blue line shows is always what gets built.
import * as THREE from 'three';
import { moves, moveText } from './link.js';
import { GRID, SIZES } from './reroute.js';

const WHY = { tight: who => `${who} would get too tight`, short: who => `No road left before ${who.toLowerCase()}`, grid: () => 'The start straight has to stay longer', far: () => 'That is too far out', cross: () => 'The road would cross itself', near: () => 'Too close to another part of the track', water: () => 'No place left for the bridge', steep: () => 'The road would get too steep' };
const CLOSE = 110, ROOM = 100, ARM = 56;      // corners with less road than this between them may move together; shortest straight that gets a plus, metres; how far the ring is from its corner, pixels
const mmss = t => `${Math.floor(t / 60)}:${(t % 60).toFixed(1).padStart(4, '0')}`, sign = (v, d, unit) => `${v < 0 ? '−' : '+'}${Math.abs(v).toFixed(d)} ${unit}`, base = key => parseInt(key, 10);

/** o: { camera, canvas, area() free part of the window, circuit(), alter(circuit, moves), anchor(circuit, corner), state() the text of the moves now, apply(text), busy() } */
export function createEditor(o) {
  const $ = id => document.getElementById(id), host = $('handles'), draft = $('draft'), g = draft.getContext('2d'), tip = $('tip'), ray = new THREE.Raycaster(), v = new THREE.Vector3(), ground = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0), hit = new THREE.Vector3(), nd = new THREE.Vector2();
  let on = false, C = null, handles = [], pluses = [], drag = null, past = [], word = '', left = null, chosen = null, over = null;
  const say = (text, bad = false) => { if (text === word) return; word = text; $('tipText').textContent = text; tip.classList.toggle('bad', bad); }, held = () => handles.find(h => h.key === chosen);
  const idle = () => { const h = held(); say(h ? `${name(h.key)}. Pull the ring to change its curve.` : o.state() ? 'Drag a corner, or a + to add one. The dashed line is the first route.' : 'Drag a corner to move it, or a + to add one.'); };
  /** What a link says now: corner, metres east and north, size of the curve. */
  const state = () => new Map(moves(o.state()).map(([k, x, y, s = 100]) => [k, [x, y, s]])), written = m => moveText([...m].map(([k, q]) => [k, ...q])), name = key => { const h = handles.find(h => h.key === key); return h ? `Corner ${h.n}` : 'The new corner'; };
  const buttons = () => { const h = held(), own = typeof chosen === 'string'; $('undo').disabled = !past.length; $('reset').disabled = !o.state(); $('drop').hidden = !h || !own && !h.moved; $('drop').textContent = own ? 'Remove' : 'Put back'; };
  /** The ground under a point of the window, at the height of the corner that is being dragged. */
  const under = (x, y, z) => { nd.set(x / innerWidth * 2 - 1, 1 - y / innerHeight * 2); ray.setFromCamera(nd, o.camera); ground.constant = -z; return ray.ray.intersectPlane(ground, hit) ? { x: hit.x, y: -hit.z } : null; };
  const spot = (x, y, z) => { v.set(x, z, -y).project(o.camera); return v.z < 1 ? [(v.x + 1) / 2 * innerWidth, (1 - v.y) / 2 * innerHeight] : null; };

  /** Which corners could move as one with the i-th: itself first, then with neighbours only a short way off. */
  function groups(i) {
    const N = handles.length, link = k => C.pieces[2 * ((k + N) % N)].len, key = k => handles[(k + N) % N].key, out = [[key(i)]]; let up = 0, down = 0; while (up < 2 && link(i + up + 1) < CLOSE) up++; while (down < 2 && link(i - down) < CLOSE) down++;
    for (const [a, b] of [[0, 1], [1, 0], [1, 1], [0, 2], [2, 0], [2, 2]]) if (a <= down && b <= up && a + b + 1 < N) out.push(Array.from({ length: a + b + 1 }, (_, j) => key(i - a + j))); return out;
  }
  /** The corners added after corner k get their letters in the order of the lap; `put` takes a place among them, `gone` leaves its own. Returns the key of the new one. */
  function letters(m, k, put = null, after = null, gone = null) {
    const list = [...m.keys()].filter(q => typeof q === 'string' && base(q) === k).sort(), rest = list.filter(q => q !== gone).map(q => [q, m.get(q)]); list.forEach(q => m.delete(q)); let mine = null; if (put) { const at = typeof after === 'string' ? rest.findIndex(q => q[0] === after) + 1 : 0; rest.splice(at, 0, [null, put]); }
    rest.forEach(([was, q], i) => { const key = k + String.fromCharCode(97 + i); m.set(key, q); if (was === null) mine = key; }); return mine;
  }

  // ---------------------------------------------------------------- one drag. at: how far it has gone, [east, north] or [size of the curve]
  function attempt(at, sets) {
    let first = null; for (const set of sets) { const m = new Map(drag.from); if (drag.kind === 'curve') { const [x, y] = m.get(drag.key) || [0, 0]; m.set(drag.key, [x, y, at[0]]); } else for (const k of set) { const [x, y, s] = m.get(k) || [0, 0, 100]; m.set(k, [x + at[0], y + at[1], s]); }
      const text = written(m), c = o.alter(C, moves(text)); if (!c.error) return { c, text, at }; first ||= c; } return first;
  }
  /** Looks for a road that goes along with the drag as far as it can. */
  function pull(to) {
    const at = to.map(Math.round); if (drag.at?.every((q, i) => q === at[i])) return; drag.at = at; if (drag.kind !== 'new' && at.every((q, i) => q === drag.zero[i])) { drag.good = null; drag.wrong = null; return idle(); }
    const q = attempt(at, drag.sets), wide = drag.kind === 'curve' && at[0] > drag.zero[0]; drag.wrong = q.error ? q : null;
    if (q.error) { const a = drag.good?.at || drag.zero; let lo = 0, hi = 1; for (let i = 0; i < 4; i++) { const f = (lo + hi) / 2, p = at.map((q, j) => Math.round(a[j] + (q - a[j]) * f)), t = p.some((q, j) => q !== drag.zero[j]) ? attempt(p, drag.sets.slice(0, 1)) : null; if (t && !t.error) { drag.good = t; lo = f; } else hi = f; } return say(wide && (q.error === 'tight' || q.error === 'short') ? 'No room for a wider curve' : WHY[q.error](name(q.at)), true); }
    drag.good = q; const k = C.quicker || 1, turns = q.c.pieces.filter(p => p.type === 'bend'), mine = turns.find((p, i) => (p.key ?? i + 1) === drag.key), R = drag.kind === 'curve' && mine ? `, radius ${radius(q.c, mine)} m` : '';
    say(`${name(drag.key)}${R}: ${(q.c.length / 1000).toFixed(2)} km, ${sign(q.c.length - C.length, 0, 'm')}. Lap ${mmss(q.c.lap * k)}, ${sign(q.c.lap * k - C.lap, 1, 's')}.`);
  }
  function drop(keep) {
    if (!drag) return; if (keep && drag.kind === 'new' && !drag.good) pull(drag.zero); const { good, el, kind, key } = drag; el.classList.remove('held', 'bad'); drag = null; if (!keep || !good) { if (kind === 'new') buttons(); return idle(); } chosen = key; commit(good.text);
  }
  function commit(text) { past.push(o.state()); if (past.length > 60) past.shift(); say('Building…'); o.apply(text); buttons(); }
  const grab = (kind, el, key, more) => { drag = { kind, el, key, from: state(), sets: [[key]], zero: [0, 0], good: null, wrong: null, at: null, ...more }; el.classList.add('held'); if (kind !== 'new') { chosen = key; buttons(); } };
  /** Takes the corner away again if it was added, or puts it back where the seed had it. */
  function undoCorner() {
    const h = held(); if (!h || o.busy() || drag) return; const m = state(); if (typeof h.key === 'string') letters(m, base(h.key), null, null, h.key); else m.delete(h.key); const text = written(m), c = text ? o.alter(C, moves(text)) : null; if (c?.error) return say(`Not without a change beside it: ${WHY[c.error](name(c.at)).toLowerCase()}`, true); chosen = null; commit(text);
  }

  /** Pointer and keys for anything that can be dragged. take(event) starts it, way(x, y) says how far it goes, step(x, y, big) is one press of an arrow key. */
  function draggable(el, take, way, step) {
    el.addEventListener('pointerdown', e => { if (e.button || o.busy() || drag) return; e.preventDefault(); el.focus({ focusVisible: false }); el.setPointerCapture(e.pointerId); if (!take(e)) return; Object.assign(drag, { way, sx: e.clientX, sy: e.clientY, px: e.clientX, py: e.clientY, pointer: e.pointerId }); });
    el.addEventListener('pointermove', e => { if (drag?.pointer !== e.pointerId) return; drag.px = e.clientX; drag.py = e.clientY; if (Math.hypot(e.clientX - drag.sx, e.clientY - drag.sy) > 4) drag.live = drag.fresh = true; });
    for (const k of ['pointerup', 'pointercancel']) el.addEventListener(k, e => { if (drag?.pointer !== e.pointerId) return; follow(); drop(k === 'pointerup'); });
    el.addEventListener('keydown', e => {
      const q = { ArrowRight: [1, 0], ArrowLeft: [-1, 0], ArrowUp: [0, 1], ArrowDown: [0, -1] }[e.key], mine = drag?.el === el; if (e.key === 'Escape' && drag) { e.stopPropagation(); return drop(false); } if (e.key === 'Enter') { e.preventDefault(); if (o.busy() || drag?.pointer !== undefined) return; if (mine || el.classList.contains('plus') && take()) return drop(true); return; }
      if ((e.key === 'Delete' || e.key === 'Backspace') && !el.classList.contains('plus')) { e.preventDefault(); return undoCorner(); } if (!q || o.busy() || drag?.pointer !== undefined) return; e.preventDefault(); e.stopPropagation(); if (!mine && !take()) return; pull(step(...q, e.shiftKey));
    });
    el.addEventListener('blur', () => { if (drag?.el === el && drag.pointer === undefined) drop(true); }); host.append(el); return el;
  }
  const follow = () => { if (!drag?.fresh) return; drag.fresh = false; const to = drag.way(drag.px, drag.py); if (to) pull(to); };
  const east = (x, y, big) => { const s = big ? 50 : 10, a = Math.atan2(-o.camera.matrixWorld.elements[2], o.camera.matrixWorld.elements[0]), [X, Y] = drag.at || [0, 0]; return [X + (x * Math.cos(a) - y * Math.sin(a)) * s, Y + (x * Math.sin(a) + y * Math.cos(a)) * s]; };
  const make = (cls, text, label) => { const el = document.createElement('button'); el.className = cls; el.textContent = text; el.setAttribute('aria-label', label); return el; }, across = () => { const at = under(drag.px, drag.py, drag.z); return at && [at.x - drag.start.x, at.y - drag.start.y]; };
  const begin = (e, z) => (e ? under(e.clientX, e.clientY, z) : {});

  function handle(p, i) {
    const own = C.points.filter(q => q.piece === p.id), m = own[own.length >> 1], n = i + 1, h = { key: p.key ?? n, n, i, m, p, own, moved: false }; h.el = draggable(make('', n, `Corner ${n}, ${p.name}. Arrow keys move it, Enter builds it, Delete takes back what was changed.`), e => { const start = begin(e, m.z); if (!start) return false; grab('move', h.el, h.key, { sets: groups(i), start, z: m.z }); say(`Corner ${n}, ${p.name}`); return true; }, across, east); return h;
  }
  /** The plus on the straight before corner i. It starts in the middle and slides along the road under the pointer. The start straight keeps room for the grid. */
  function plus(p, i) {
    const from = q => (q.s - p.s0 + C.length) % C.length, cut = Math.max(36, p.len * .12), own = C.points.filter(q => q.piece === p.id && from(q) > cut && from(q) < p.len - (i ? cut : GRID + 60)).sort((a, b) => from(a) - from(b)); if (p.len < ROOM || own.length < 3) return null; const q = { own, home: own[own.length >> 1], at: own[own.length >> 1] }, before = handles[(i + handles.length - 1) % handles.length].key;
    q.el = draggable(make('plus', '+', `Add a corner between corner ${(i + handles.length - 1) % handles.length + 1} and corner ${i + 1}. Enter adds it, arrow keys move it.`), e => { const m = q.at, start = begin(e, m.z); if (!start) return false; const [x, y] = o.anchor(C, base(before)), from = state(), key = letters(from, base(before), [Math.round(m.x - x), Math.round(m.y - y), 100], before); grab('new', q.el, key, { from, start, z: m.z, m }); chosen = null; say('Drag it to where the new corner should be'); return true; }, across, east); return q;
  }
  // the ring: the size goes with the square of its distance, so that a quarter and four times the radius are both within reach
  let ring = null; const arm = s => ARM * Math.sqrt(s / 100), size = h => state().get(h.key)?.[2] ?? 100, radius = (c, p) => { let k = 0; for (const q of c.points) if (q.piece === p.id) k = Math.max(k, Math.abs(q.k)); return Math.round(1 / Math.max(k, 1e-4)); };
  const five = s => Math.max(SIZES[0], Math.min(SIZES[1], Math.round(s / 5) * 5));
  function inward(h) { const a = spot(h.m.x, h.m.y, h.m.z), k = Math.sign(h.own.reduce((s, q) => s + q.k, 0)) || 1, b = spot(h.m.x - Math.sin(h.m.h) * k * 12, h.m.y + Math.cos(h.m.h) * k * 12, h.m.z); if (!a || !b) return null; const d = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1; return { a, u: [(b[0] - a[0]) / d, (b[1] - a[1]) / d] }; }
  function hoop() {
    ring?.remove(); ring = draggable(make('ring', '', 'Curve of the chosen corner. Arrow keys make it wider or tighter, Enter builds it.'), () => { const h = held(), s = h && size(h); if (!h) return false; grab('curve', ring, h.key, { zero: [s], h, dir: inward(h), far: arm(s) }); say(`Corner ${h.n}, radius ${radius(C, h.p)} m`); return true; },
      (x, y) => { const { u } = drag.dir, d = drag.far + (x - drag.sx) * u[0] + (y - drag.sy) * u[1]; return [five(100 * (Math.max(d, 4) / ARM) ** 2)]; }, (x, y, big) => [five((drag.at || drag.zero)[0] + (x + y) * (big ? 50 : 10))]);
  }

  function line(P, looks) { const q = new Path2D(); let pen = false; for (let i = 0; i <= P.length; i += 2) { const p = P[i >= P.length ? 0 : i], s = p && spot(p.x, p.y, p.z + 1); if (!s) { pen = false; continue; } q[pen ? 'lineTo' : 'moveTo'](...s); pen = true; } for (const [w, color, dash = []] of looks) { g.lineWidth = w; g.strokeStyle = color; g.setLineDash(dash); g.stroke(q); } }
  /** The parts of the first route that the road no longer takes. */
  const old = () => { const cells = new Set(), k = (x, y) => Math.round(x / 9) * 65536 + Math.round(y / 9); for (const p of C.points) for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) cells.add(k(p.x + i * 9, p.y + j * 9)); return C.plan.home.points.map(p => (cells.has(k(p.x, p.y)) ? null : p)); };
  const at = (el, s) => { el.style.visibility = s ? 'visible' : 'hidden'; if (s) el.style.transform = `translate(${s[0].toFixed(1)}px,${s[1].toFixed(1)}px)`; };
  const editor = {
    get on() { return on; },
    /** A circuit has been built: new handles, same mode. */
    show(c) { C = c; drag = null; handles = []; pluses = []; host.textContent = ''; if (!on) return; const now = state(); hoop(); c.pieces.filter(p => p.type === 'bend').forEach((p, i) => handles.push(handle(p, i))); for (const h of handles) h.el.classList.toggle('moved', h.moved = now.has(h.key)); pluses = c.pieces.filter(p => p.type === 'straight').map(plus).filter(Boolean); if (!held()) chosen = null; left = o.state() && c.plan ? old() : null; idle(); buttons(); },
    toggle(to = !on) { if (to === on) return; on = to; document.body.classList.toggle('editing', on); if (!on) { drag = null; past = []; host.textContent = ''; handles = []; pluses = []; chosen = null; g.clearRect(0, 0, draft.width, draft.height); } else { word = ''; if (C) editor.show(C); } },
    /** Once a frame, after the camera has moved. */
    frame() {
      if (!on || !C) return; follow(); const r = Math.min(2, devicePixelRatio || 1), w = innerWidth, h = innerHeight, a = o.area(), free = s => s && s[0] > a.x + 8 && s[0] < a.x + a.w - 8 && s[1] > 8 && s[1] < a.h - 8, apart = (s, l, d) => l.every(q => !q || Math.hypot(q[0] - s[0], q[1] - s[1]) > d); if (draft.width !== Math.round(w * r) || draft.height !== Math.round(h * r)) { draft.width = Math.round(w * r); draft.height = Math.round(h * r); }
      g.setTransform(r, 0, 0, r, 0, 0); g.clearRect(0, 0, w, h); g.lineJoin = g.lineCap = 'round'; o.camera.updateMatrixWorld();
      if (left) line(left, [[6, '#101a17b0', [3, 11]], [3.4, '#ffffff', [3, 11]]]); if (drag?.good) line(drag.good.c.points, [[9, '#ffffff'], [5, '#1f63ff']]);
      const taken = handles.map(q => { let s; if (drag?.el === q.el && drag.live) s = [drag.px, drag.py]; else { const [x, y] = drag?.el === q.el && drag.at ? drag.at : [0, 0]; s = spot(q.m.x + x, q.m.y + y, q.m.z + 1); } if (!free(s) && drag?.el !== q.el) s = null; at(q.el, s); q.el.classList.toggle('chosen', q.key === chosen); if (drag?.el === q.el) q.el.classList.toggle('bad', !!drag.wrong); return s; });
      // the ring and the stretch of road it is about
      const c = held(), dir = c && (!drag || drag.kind === 'curve') && taken[c.i] && (drag?.dir || inward(c)); if (dir) {
        const s = drag?.at?.[0] ?? size(c), d = arm(s), [x, y] = [dir.a[0] + dir.u[0] * d, dir.a[1] + dir.u[1] * d]; if (!drag?.good) { g.beginPath(); c.own.forEach((q, i) => { const p = spot(q.x, q.y, q.z + 1); if (p) g[i ? 'lineTo' : 'moveTo'](...p); }); g.setLineDash([]); g.lineWidth = 9; g.strokeStyle = '#ffffff'; g.stroke(); g.lineWidth = 5; g.strokeStyle = '#1f63ff'; g.stroke(); }
        g.beginPath(); g.moveTo(...dir.a); g.lineTo(x, y); g.setLineDash([]); g.lineWidth = 6; g.strokeStyle = '#ffffff'; g.stroke(); g.lineWidth = 3; g.strokeStyle = '#1f63ff'; g.stroke(); at(ring, [x, y]); ring.classList.toggle('bad', !!drag?.wrong); taken.push([x, y]);
      } else if (ring) at(ring, null);
      // the pluses, out of the way of everything else
      let near = null, best = 17; if (over && !drag && apart(over, taken, 24)) for (const q of pluses) for (let i = 0; i < q.own.length; i += 2) { const p = q.own[i], s = spot(p.x, p.y, p.z + 1), d = s ? Math.hypot(s[0] - over[0], s[1] - over[1]) : 99; if (d < best) { best = d; near = q; q.at = p; } }
      for (const q of pluses) { if (drag) { const mine = drag.el === q.el; let s = null; if (mine) { const [x, y] = drag.at || [0, 0]; s = drag.live ? [drag.px, drag.py] : spot(drag.m.x + x, drag.m.y + y, drag.m.z + 1); q.el.classList.toggle('bad', !!drag.wrong); } at(q.el, s); continue; } if (q !== near && document.activeElement !== q.el) q.at = q.home; const s = spot(q.at.x, q.at.y, q.at.z + 1), ok = free(s) && (q === near || apart(s, taken, 27)); at(q.el, ok ? s : null); if (ok) taken.push(s); }
    },
  };
  addEventListener('pointermove', e => { over = on && (e.target === o.canvas || host.contains(e.target)) ? [e.clientX, e.clientY] : null; }, { passive: true });
  $('undo').onclick = () => { if (!past.length || o.busy()) return; const t = past.pop(); say('Building…'); o.apply(t); buttons(); };
  $('reset').onclick = () => { if (!o.state() || o.busy()) return; past.push(o.state()); chosen = null; say('Building…'); o.apply(''); buttons(); }; $('drop').onclick = undoCorner;
  return editor;
}
