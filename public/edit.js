// Dragging corners. Every corner gets a numbered handle on the map; pulling one shows at once where the road would go, and letting go
// builds it. The generator decides what is possible (alter in generator.js). A corner that cannot move alone takes close neighbours along,
// and a drag that goes too far stops at the last place that works, so what the blue line shows is always what gets built.
import * as THREE from 'three';
import { moves, moveText } from './link.js';

const WHY = { tight: n => `Corner ${n} would get too tight`, short: n => `No road left before corner ${n}`, grid: () => 'The start straight has to stay longer', far: () => 'That is too far out', cross: () => 'The road would cross itself', near: () => 'Too close to another part of the track', water: () => 'No place left for the bridge', steep: () => 'The road would get too steep' };
const CLOSE = 110;      // corners with less road than this between them may move together, metres
const mmss = t => `${Math.floor(t / 60)}:${(t % 60).toFixed(1).padStart(4, '0')}`, sign = (v, d, unit) => `${v < 0 ? '−' : '+'}${Math.abs(v).toFixed(d)} ${unit}`;

/** o: { camera, canvas, area() free part of the window, circuit(), alter(circuit, moves), state() the text of the moves now, apply(text), busy() } */
export function createEditor(o) {
  const $ = id => document.getElementById(id), host = $('handles'), draft = $('draft'), g = draft.getContext('2d'), tip = $('tip'), ray = new THREE.Raycaster(), v = new THREE.Vector3(), ground = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0), hit = new THREE.Vector3(), nd = new THREE.Vector2();
  let on = false, C = null, handles = [], drag = null, past = [], word = '', left = null;
  const say = (text, bad = false) => { if (text === word) return; word = text; $('tipText').textContent = text; tip.classList.toggle('bad', bad); }, idle = () => say(o.state() ? 'Drag any corner. The dashed line is the first route.' : 'Drag a corner to propose another route.');
  const buttons = () => { $('undo').disabled = !past.length; $('reset').disabled = !o.state(); };
  /** The ground under a point of the window, at the height of the corner that is being dragged. */
  const under = (x, y, z) => { nd.set(x / innerWidth * 2 - 1, 1 - y / innerHeight * 2); ray.setFromCamera(nd, o.camera); ground.constant = -z; return ray.ray.intersectPlane(ground, hit) ? { x: hit.x, y: -hit.z } : null; };

  /** Which corners could move as one with corner n: itself first, then with neighbours only a short way off. */
  function groups(n) {
    const N = C.pieces.length / 2, link = k => C.pieces[2 * ((k - 1 + N) % N)].len, wrap = k => (k - 1 + N) % N + 1, out = [[n]]; let up = 0, down = 0; while (up < 2 && link(wrap(n + up + 1)) < CLOSE) up++; while (down < 2 && link(wrap(n - down)) < CLOSE) down++;
    for (const [a, b] of [[0, 1], [1, 0], [1, 1], [0, 2], [2, 0], [2, 2]]) if (a <= down && b <= up && a + b + 1 < N) out.push(Array.from({ length: a + b + 1 }, (_, i) => wrap(n - a + i))); return out;
  }
  function attempt(dx, dy, sets) {
    let first = null; for (const set of sets) { const m = new Map(drag.from); for (const k of set) { const [x, y] = m.get(k) || [0, 0]; m.set(k, [x + dx, y + dy]); } const text = moveText([...m].map(([k, [x, y]]) => [k, x, y])), c = o.alter(C, moves(text)); if (!c.error) return { c, text, dx, dy }; first ||= c; } return first;
  }
  /** Looks for a road with the corner this far from where it is now. */
  function pull(dx, dy) {
    dx = Math.round(dx); dy = Math.round(dy); if (drag.at && drag.at[0] === dx && drag.at[1] === dy) return; drag.at = [dx, dy]; if (!dx && !dy) { drag.good = null; drag.wrong = null; return idle(); }
    let q = attempt(dx, dy, drag.sets); drag.wrong = q.error ? q : null;
    if (q.error) { let lo = 0, hi = 1; const a = drag.good?.dx || 0, b = drag.good?.dy || 0; for (let i = 0; i < 4; i++) { const f = (lo + hi) / 2, x = Math.round(a + (dx - a) * f), y = Math.round(b + (dy - b) * f), t = x || y ? attempt(x, y, drag.sets.slice(0, 1)) : null; if (t && !t.error) { drag.good = t; lo = f; } else hi = f; } return say(WHY[q.error](q.at), true); }
    drag.good = q; const k = C.quicker || 1; say(`Corner ${drag.n}: ${(q.c.length / 1000).toFixed(2)} km, ${sign(q.c.length - C.length, 0, 'm')}. Lap ${mmss(q.c.lap * k)}, ${sign(q.c.lap * k - C.lap, 1, 's')}.`);
  }
  function drop(keep) {
    if (!drag) return; const { good, h } = drag; h.el.classList.remove('held', 'bad'); drag = null; if (!keep || !good) return idle(); past.push(o.state()); if (past.length > 60) past.shift(); say('Building…'); o.apply(good.text); buttons();
  }
  const grab = h => { drag = { h, n: h.n, from: new Map(moves(o.state()).map(([n, x, y]) => [n, [x, y]])), sets: groups(h.n), good: null, wrong: null, at: null }; h.el.classList.add('held'); };

  function handle(p, n) {
    const own = C.points.filter(q => q.piece === p.id), m = own[own.length >> 1], el = document.createElement('button'), h = { el, n, m, moved: false }; el.textContent = n; el.setAttribute('aria-label', `Corner ${n}, ${p.name}. Arrow keys move it, Enter builds it.`);
    el.addEventListener('pointerdown', e => { if (e.button || o.busy() || drag) return; e.preventDefault(); el.focus({ focusVisible: false }); el.setPointerCapture(e.pointerId); const at = under(e.clientX, e.clientY, m.z); if (!at) return; grab(h); Object.assign(drag, { start: at, sx: e.clientX, sy: e.clientY, px: e.clientX, py: e.clientY, pointer: e.pointerId }); say(`Corner ${n}, ${p.name}`); });
    el.addEventListener('pointermove', e => { if (drag?.pointer !== e.pointerId) return; drag.px = e.clientX; drag.py = e.clientY; if (Math.hypot(e.clientX - drag.sx, e.clientY - drag.sy) > 4) drag.live = drag.fresh = true; });
    for (const k of ['pointerup', 'pointercancel']) el.addEventListener(k, e => { if (drag?.pointer !== e.pointerId) return; follow(); drop(k === 'pointerup'); });
    el.addEventListener('keydown', e => {
      const way = { ArrowRight: [1, 0], ArrowLeft: [-1, 0], ArrowUp: [0, 1], ArrowDown: [0, -1] }[e.key]; if (e.key === 'Escape' && drag) { e.stopPropagation(); return drop(false); } if (e.key === 'Enter' && drag) { e.preventDefault(); return drop(true); } if (!way || o.busy() || drag?.pointer !== undefined) return; e.preventDefault(); e.stopPropagation(); if (!drag) grab(h);
      const s = e.shiftKey ? 50 : 10, a = Math.atan2(-o.camera.matrixWorld.elements[2], o.camera.matrixWorld.elements[0]), [x, y] = drag.at || [0, 0]; pull(x + (way[0] * Math.cos(a) - way[1] * Math.sin(a)) * s, y + (way[0] * Math.sin(a) + way[1] * Math.cos(a)) * s);
    });
    el.addEventListener('blur', () => { if (drag?.h === h && drag.pointer === undefined) drop(true); }); host.append(el); return h;
  }
  const follow = () => { if (!drag?.fresh) return; drag.fresh = false; const at = under(drag.px, drag.py, drag.h.m.z); if (at) pull(at.x - drag.start.x, at.y - drag.start.y); };

  const spot = (x, y, z) => { v.set(x, z, -y).project(o.camera); return v.z < 1 ? [(v.x + 1) / 2 * innerWidth, (1 - v.y) / 2 * innerHeight] : null; };
  function line(P, looks) { const q = new Path2D(); let pen = false; for (let i = 0; i <= P.length; i += 2) { const p = P[i >= P.length ? 0 : i], s = p && spot(p.x, p.y, p.z + 1); if (!s) { pen = false; continue; } q[pen ? 'lineTo' : 'moveTo'](...s); pen = true; } for (const [w, color, dash = []] of looks) { g.lineWidth = w; g.strokeStyle = color; g.setLineDash(dash); g.stroke(q); } }
  /** The parts of the first route that the road no longer takes. */
  const old = () => { const cells = new Set(), k = (x, y) => Math.round(x / 9) * 65536 + Math.round(y / 9); for (const p of C.points) for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) cells.add(k(p.x + i * 9, p.y + j * 9)); return C.plan.home.points.map(p => (cells.has(k(p.x, p.y)) ? null : p)); };
  const editor = {
    get on() { return on; },
    /** A circuit has been built: new handles, same mode. */
    show(c) { C = c; drag = null; handles = []; host.textContent = ''; if (!on) return; const now = new Set(moves(o.state()).map(m => m[0])); handles = c.pieces.filter(p => p.type === 'bend').map((p, i) => handle(p, i + 1)); for (const h of handles) h.el.classList.toggle('moved', now.has(h.n)); left = o.state() && c.plan ? old() : null; idle(); buttons(); },
    toggle(to = !on) { if (to === on) return; on = to; document.body.classList.toggle('editing', on); if (!on) { drag = null; past = []; host.textContent = ''; handles = []; g.clearRect(0, 0, draft.width, draft.height); } else { word = ''; if (C) editor.show(C); } },
    /** Once a frame, after the camera has moved. */
    frame() {
      if (!on || !C) return; follow(); const r = Math.min(2, devicePixelRatio || 1), w = innerWidth, h = innerHeight, a = o.area(); if (draft.width !== Math.round(w * r) || draft.height !== Math.round(h * r)) { draft.width = Math.round(w * r); draft.height = Math.round(h * r); }
      g.setTransform(r, 0, 0, r, 0, 0); g.clearRect(0, 0, w, h); g.lineJoin = g.lineCap = 'round'; o.camera.updateMatrixWorld();
      if (left) line(left, [[6, '#101a17b0', [3, 11]], [3.4, '#ffffff', [3, 11]]]); if (drag?.good) line(drag.good.c.points, [[9, '#ffffff'], [5, '#1f63ff']]);
      for (const q of handles) { let s; if (drag?.h === q && drag.live) s = [drag.px, drag.py]; else { const at = drag?.h === q && drag.at ? drag.at : [0, 0]; s = spot(q.m.x + at[0], q.m.y + at[1], q.m.z + 1); } const ok = s && s[0] > a.x + 8 && s[0] < a.x + a.w - 8 && s[1] > 8 && s[1] < a.h - 8 || drag?.h === q; q.el.style.visibility = ok ? 'visible' : 'hidden'; if (ok) q.el.style.transform = `translate(${s[0].toFixed(1)}px,${s[1].toFixed(1)}px)`; if (drag?.h === q) q.el.classList.toggle('bad', !!drag.wrong); }
    },
  };
  $('undo').onclick = () => { if (!past.length || o.busy()) return; const t = past.pop(); say('Building…'); o.apply(t); buttons(); };
  $('reset').onclick = () => { if (!o.state() || o.busy()) return; past.push(o.state()); say('Building…'); o.apply(''); buttons(); };
  return editor;
}
