// The traffic on the streets and country roads beyond the edge of the map (outland.js). Nobody can drive there, so nothing depends on
// these cars: they only exist around the place that is looked at, and come and go where it is not noticed. They keep right, queue, stop
// at red, give way when they turn left, and hand over to the traffic of the map wherever a road crosses the edge. No drawing here.
import { D } from './outland.js';

const { min, max, abs, hypot, floor, atan2, sin, cos, exp, sqrt } = Math, TAU = Math.PI * 2, WAYS = [[1, 0], [0, 1], [-1, 0], [0, -1]], KEY = (i, j) => (i + 32768) * 65536 + j + 32768, clamp = (v, a, b) => max(a, min(b, v)), wrap = a => atan2(sin(a), cos(a));
/** Middle to middle, how far a vehicle stays behind another. */
const SIZE = { car: 2.3, van: 3.5, bus: 5.4 }, apart = (a, b) => SIZE[a] + SIZE[b] + 2.4;

/** land: see planOutland. rnd: random numbers. most: how many cars at the same time.
 *  gate: { wants(join, kind), take(join, car) }: may a car like this drive into the map there now, and here it is. Set it before the first tick. */
export function createOutflow(land, rnd, most = 900) {
  const { node, road, bridge, where, joins, box: { x0, x1, y0, y1 } } = land, pieces = new Map(), corners = new Map(), hooks = new Map(), cars = [], busy = [], gate = { wants: () => false, take: () => false };
  let clock = 0, view = null, area = null, goal = 0, hurry = 0; const gapTo = (x, y) => hypot(max(x0 - x, 0, x - x1), max(y0 - y, 0, y - y1));

  /** The road from corner (i, j) to the next one east (axis 0) or north (axis 1), with the cars on it in both directions, or null. */
  function piece(i, j, axis) {
    const k = KEY(i, j) * 2 + axis; let p = pieces.get(k); if (p !== undefined) return p; const h = road(i, j, axis), q = h ? null : bridge(i, j, axis); p = null;
    if (h || q) { const a = node(i, j), b = axis ? node(i, j + 1) : node(i + 1, j), L = hypot(b.x - a.x, b.y - a.y), half = h || q.half; p = { i, j, axis, a, b, L, h: atan2(b.y - a.y, b.x - a.x), half, broad: half > 6, city: a.city && b.city, z0: h ? a.z : q.za + .1, z1: h ? b.z : q.zb + .1, side: half < 2 ? .8 : half < 4 ? 1.7 : 1.4, lanes: [[], []], hooks: [], on: false }; }
    pieces.set(k, p); return p;
  }
  /** Leaving a corner in one of the four directions: the road, and whether it is driven forwards (0) or backwards (1). */
  const leg = (i, j, d) => { const [a, b] = WAYS[d], p = d < 2 ? piece(i, j, d) : piece(i + a, j + b, d - 2); return p && { p, w: d < 2 ? 0 : 1 }; };
  function corner(i, j) { const k = KEY(i, j); let c = corners.get(k); if (c) return c; const legs = [0, 1, 2, 3].map(d => leg(i, j, d)), hook = hooks.get(k) || null, n = legs.filter(Boolean).length + (hook?.join.meet ? 1 : 0); c = { i, j, legs, n, wide: max(0, ...legs.map(l => (l ? l.p.half : 0))), hook, lights: n > 2 && node(i, j).city, by: null, t: 0 }; corners.set(k, c); return c; }
  // where the roads that come out of the map end: in the middle of a street, or at a corner
  const ends = new Map(); for (const l of joins) { if (l.seg) { const p = piece(...l.seg); if (!p) continue; const a = l.pts.at(-2), b = l.pts.at(-1), h = atan2(b[1] - a[1], b[0] - a[0]), q = { join: l, p, u: l.u * p.L, left: sin(p.h - h) > 0 ? 0 : 1 }; p.hooks.push(q); ends.set(l, q); } else if (l.at) { const q = { join: l, i: l.at[0], j: l.at[1], d: l.way }; hooks.set(KEY(...l.at), q); ends.set(l, q); } }

  /** Is this the direction for which a car that comes out of the map has to cross the other lane? One that goes in from there has to as well. */
  const over = (q, w) => q.left === w, seat = (q, w) => (w ? q.p.L - q.u : q.u);
  const clearAt = (p, w, u, back, on) => p.lanes[w].every(o => o.u < u - back || o.u > u + on);
  const seen = (x, y) => !!area && hypot(x - area.x, y - area.y) < area.R + 120, spotOf = l => l.pts.at(-1);
  /** How far short of the middle of the street a turn to the right ends or begins. */
  const inset = (l, way) => { const q = ends.get(l); return !q ? 0 : !q.p ? (l.meet ? 0 : 7) : !over(q, way) ? (q.p.broad ? 6.2 : q.p.side) : 0; };
  /** Which way will a car turn there? Forwards or backwards along the street it meets, or at a corner in one of the four directions. An avenue can only be left and entered on the right. */
  const pick = l => { const q = ends.get(l); if (!q) return 0; if (q.p) return q.p.broad ? 1 - q.left : rnd() < .5 ? 0 : 1; if (!l.meet) return q.d; const list = [0, 1, 2, 3].filter(d => d !== (q.d + 2) % 4 && leg(q.i, q.j, d)); return list.includes(q.d) && rnd() < .5 ? q.d : list[floor(rnd() * list.length)] ?? q.d; };
  /** May a car come out of the map here and go that way? */
  function open(l, way) { const q = ends.get(l); if (!q || !seen(...spotOf(l))) return true; if (!q.p) { const e = leg(q.i, q.j, way), C = corner(q.i, q.j); return !e || !(C.lights && red(q, C)) && clearAt(e.p, e.w, 1, 99, 9); } const u = seat(q, way); return clearAt(q.p, way, u, 13, 7) && (!over(q, way) || clearAt(q.p, 1 - way, q.p.L - u, 15, 5)); }
  /** A car of the map comes out: true once it is on its way out here, or gone because nobody looks. */
  function enter(l, m, way) {
    const q = ends.get(l); if (!q || !seen(...spotOf(l)) || cars.length > most * 1.2) return true; if (!open(l, way)) return false; const e = q.p ? { p: q.p, w: way } : leg(q.i, q.j, way); if (!e) return true; const u = q.p ? seat(q, way) + 1 : 1, d = e.p.axis + e.w * 2, a = e.w ? [e.p.i + WAYS[e.p.axis][0], e.p.j + WAYS[e.p.axis][1]] : [e.p.i, e.p.j];
    const c = { p: e.p, w: e.w, d, i: a[0], j: a[1], u, v: m.v, top: m.top, kind: m.kind, hue: m.hue, fast: false, k: 1, home: 250 + rnd() * 500, next: null, turn: null, look: q, wait: 0, x: m.x, y: m.y, z: m.z, h: m.h, t: m.p || 0 }; cars.push(c); e.p.lanes[e.w].push(c); return true;
  }

  // ---- who is there. Many cars near the edge and near the camera, fewer further out
  function sample() {
    const a = rnd() * TAU, r = area.R * sqrt(rnd()), x = area.x + cos(a) * r, y = area.y + sin(a) * r, g = gapTo(x, y); if (g < 1) return null; const e = hypot(x - view.ex, y - view.ey), q = min(g, max(0, e - 250)) / 450; if (rnd() * (1 + q * q) > 1) return null;
    const [I, J] = where(x, y), p = piece(floor(I), floor(J), rnd() < .5 ? 0 : 1); if (!p || !p.city && rnd() < .45) return null; return { p, g, e };
  }
  function add(now) {
    const q = sample(); if (!q || !now && q.e < 420) return; const { p } = q, w = rnd() < .5 ? 1 : 0, u = 7 + rnd() * (p.L - 14), t = rnd(), kind = t < .82 ? 'car' : t < .97 ? 'van' : 'bus', fast = p.broad && kind === 'car' && rnd() < .5; if (!clearAt(p, w, u, 13, 13)) return;
    const c = { p, w, d: p.axis + w * 2, i: p.i + (w ? WAYS[p.axis][0] : 0), j: p.j + (w ? WAYS[p.axis][1] : 0), u, v: 7, top: 8 + rnd() * 5, kind, hue: floor(rnd() * 8), fast, k: now ? 1 : 0, home: q.g + 150 + rnd() * 450, next: null, turn: null, look: null, wait: 0, x: null, y: 0, z: 0, h: 0, t: 0 }; cars.push(c); p.lanes[w].push(c); if (!p.on) { p.on = true; busy.push(p); }
  }
  const leave = c => { const l = c.p.lanes[c.w], k = l.indexOf(c); if (k >= 0) l.splice(k, 1); c.gone = true; };
  /** Where the camera is (ex, ey), what it looks at (x, y) and how far the land around that matters. */
  function aim(v) {
    view = v; const out = v.x - v.R < x0 || v.x + v.R > x1 || v.y - v.R < y0 || v.y + v.R > y1; if (!out) { if (area) { for (const c of cars) leave(c); cars.length = 0; area = null; goal = 0; } return; }
    if (area && hypot(v.x - area.x, v.y - area.y) < area.R * .08 && v.R / area.R > .85 && v.R / area.R < 1.18) return; const jump = !area || hypot(v.x - area.x, v.y - area.y) > area.R * .5 || v.R / area.R > 1.5 || v.R / area.R < .6; area = { x: v.x, y: v.y, R: v.R };
    let hit = 0; for (let k = 0; k < 240; k++) if (sample()) hit++; goal = min(most, Math.round(Math.PI * v.R * v.R / (D * D) * 2 * hit / 240 * .42)); if (jump) hurry = 40;
  }
  function people(dt) {
    for (let k = cars.length - 1; k >= 0; k--) { const c = cars[k]; if (!c.gone && c.x !== null && hypot(c.x - area.x, c.y - area.y) > area.R + 150) leave(c); if (c.gone) { cars[k] = cars.at(-1); cars.pop(); } else if (c.k < 1) c.k = min(1, c.k + dt * 2); }
    if (cars.length > goal * 1.15 + 8) { const c = cars[floor(rnd() * cars.length)]; if (hypot(c.x - view.ex, c.y - view.ey) > 600) leave(c); } for (let k = hurry > 0 ? 500 : 14; k > 0 && cars.length < goal; k--) add(hurry > 0); if (hurry > 0) hurry--;
    if (pieces.size > 24000) { for (const [k, p] of pieces) if (!p || !p.lanes[0].length && !p.lanes[1].length && !p.hooks.length) pieces.delete(k); corners.clear(); }
  }

  // ---- driving
  /** Room behind a tram, or in front of one that is about to cross. rails: { x, y, h, soon } for every car of every tram; soon: not there yet, only cross traffic has to mind it. */
  let rails = []; const tramRoom = (c, dt) => { let room = 1e9; if (!rails.length || c.x === null) return room; const co = cos(c.h), si = sin(c.h); for (const o of rails) { const dx = o.x - c.x, dy = o.y - c.y; if (abs(dx) > 34 || abs(dy) > 34) continue; const u = dx * co + dy * si, v = abs(dy * co - dx * si), f = abs(sin(o.h - c.h)); if (u < 1 || u > 32 || v > 1.5 + 3 * f || o.soon && f < .6) continue; room = min(room, max(0, u - 4.3 * (1 - f) - 1.4 * f - SIZE[c.kind] - 1.6)); } if (room < 1 && c.v < .3) { c.held = (c.held || 0) + dt; if (c.held > 9) return 1e9; } else if (room > 40) c.held = 0; return room; };
  const red = (c, C) => { const s = clock / 9 + ((C.i * 3 + C.j * 5) % 4) * .5, k = floor(s); return ((k % 2) + 2) % 2 !== c.d % 2 || s - k > .82; };
  /** Straight on more often than not; a car that has gone far enough from home turns back. */
  function choose(c, C, joinToo = true) {
    const back = (c.d + 2) % 4, far = gapTo(c.x ?? c.p.a.x, c.y ?? c.p.a.y) > c.home, q = far ? [clamp(c.x, x0, x1) - c.x, clamp(c.y, y0, y1) - c.y] : null; let sum = 0; const list = []; for (let d = 0; d < 4; d++) { const l = C.legs[d]; if (!l || d === back) continue; let f = d === c.d ? 3 : 1; if (q) { const h = l.p.h + (l.w ? Math.PI : 0); f *= q[0] * cos(h) + q[1] * sin(h) > 0 ? 4 : .4; } list.push([{ d, l }, f]); sum += f; }
    if (joinToo && C.hook && c.d !== C.hook.d && gate.wants(C.hook.join, c.kind)) { list.push([{ hook: C.hook }, 2]); sum += 2; } let r = rnd() * sum; for (const [o, f] of list) if ((r -= f) <= 0) return o; return list.length ? list.at(-1)[0] : { d: back, l: C.legs[back] };
  }
  const last = (l, c, broad) => { for (let k = l.length - 1; k >= 0; k--) if (!broad || l[k].fast === c.fast) return l[k]; return null; };
  function go(c, l, k, dt) {
    const p = c.p, left = p.L - c.u, C = corner(c.i + WAYS[c.d][0], c.j + WAYS[c.d][1]); if (left < 36 && !c.next) c.next = choose(c, C); let top = min(c.top * (p.city ? 1 : 1.35), 15), room = 1e9, j = k - 1; if (p.broad) while (j >= 0 && l[j].fast !== c.fast) j--; if (j >= 0) room = l[j].u - c.u - apart(c.kind, l[j].kind);
    const line = left - C.wide - 4 - SIZE[c.kind]; if (C.lights) { if (line > -1.5 && line < 60 && red(c, C)) room = min(room, max(0, line)); }
    else if (C.n > 2 && left < 24) { if (!C.by || C.by.gone || clock - C.t > 7 || C.by === c) { if (C.by !== c) C.t = clock; C.by = c; } else if (C.by.d % 2 !== c.d % 2 && line > -1) room = min(room, line); }
    if (c.next && left < 36) { const n = c.next, turn = n.hook ? +((n.hook.d + 2) % 4 !== c.d) : (n.d - c.d + 4) % 4; if (turn) top = min(top, sqrt((turn === 2 ? 4 : 27) + 5.5 * max(0, left - 3))); if (n.l && left < 28) { const o = last(n.l.p.lanes[n.l.w], c, n.l.p.broad); if (o && o !== c && o.u < 14) room = min(room, left + o.u - apart(c.kind, o.kind)); }
      // a left turn waits for whoever comes the other way
      const q = turn === 1 && !n.hook && left < 14 && C.legs[c.d], o = q && q.p.lanes[1 - q.w][0]; if (o && q.p.L - o.u < 22 && o.v > 1.5 && c.wait < 7 && !(o.next && (o.next.d - o.d + 4) % 4 === 1)) { room = min(room, max(0, left - 3)); c.wait += dt; } }
    // into the map, where one of its streets comes out on this one
    for (const h of p.hooks) { const d = seat(h, c.w) - c.u; if (d < -2 || d > 36) continue; if (c.look !== h && d > 9) { c.look = h; if (rnd() < .5 && !(p.broad && over(h, c.w)) && gate.wants(h.join, c.kind)) { c.turn = h; c.wait = 0; } } if (c.turn !== h) continue; top = min(top, sqrt(20 + 5.5 * max(0, d - 2))); const cross = over(h, c.w), side = p.lanes[1 - c.w], at = p.L - seat(h, c.w); if (cross && side.some(o => o.u > at - 20 && o.u < at + 5)) { c.wait += dt; if (c.wait > 8) c.turn = null; else room = min(room, max(0, d - 3)); } else if (d < 3) { if (gate.take(h.join, c)) { c.gone = true; return; } c.turn = null; } }
    room = min(room, tramRoom(c, dt)); const want = room < 40 ? min(top, sqrt(max(0, 6 * (room - .5)))) : top; c.v += clamp(want - c.v, -7 * dt, 2.6 * dt); if (c.v < .05 && want < .05) c.v = 0; c.u += c.v * dt; if (c.u < p.L) return;
    let n = c.next || choose(c, C); if (n.hook) { if (gate.take(n.hook.join, c)) { c.gone = true; return; } n = choose(c, C, false); } if (!n.l) { c.gone = true; return; } if (C.by === c) C.by = null; if (n.d !== c.d && n.l.p.broad) c.fast = c.kind === 'car' && rnd() < .5; Object.assign(c, { u: c.u - p.L, p: n.l.p, w: n.l.w, d: n.d, i: C.i, j: C.j, next: null, turn: null, look: null, wait: 0, moved: true });
  }
  function pose(c, dt) {
    const p = c.p, s = clamp((c.w ? p.L - c.u : c.u) / p.L, 0, 1), h = p.h + (c.w ? Math.PI : 0), o = p.broad ? (c.fast ? 2.9 : 6.2) : p.side, x = p.a.x + (p.b.x - p.a.x) * s + sin(h) * o, y = p.a.y + (p.b.y - p.a.y) * s - cos(h) * o, z = p.z0 + (p.z1 - p.z0) * s + .04, t = atan2(p.z1 - p.z0, p.L) * (c.w ? -1 : 1); if (c.x === null) { c.x = x; c.y = y; c.z = z; c.h = h; c.t = t; return; }
    const k = 1 - exp(-dt * 5); c.x += (x - c.x) * k; c.y += (y - c.y) * k; c.z += (z - c.z) * k; c.h += wrap(h - c.h) * k; c.t += (t - c.t) * k;
  }
  function tick(dt) {
    clock += dt; if (!area) return; people(dt); for (const p of busy) { p.on = false; p.lanes[0].length = p.lanes[1].length = 0; } busy.length = 0; for (const c of cars) { if (c.gone) continue; if (!c.p.on) { c.p.on = true; busy.push(c.p); } c.p.lanes[c.w].push(c); }
    for (const p of busy) for (const l of p.lanes) if (l.length > 1) l.sort((a, b) => b.u - a.u); for (const p of busy) for (const l of p.lanes) for (let k = 0; k < l.length; k++) { const c = l[k]; if (!c.gone) go(c, l, k, dt); } for (const c of cars) if (!c.gone) pose(c, dt);
  }
  // should anything go wrong out here, the traffic of the map does not notice: its cars just leave
  let fault = null; const safe = (f, other) => (...a) => { if (fault) return other; try { return f(...a); } catch (e) { fault = e; cars.length = 0; area = null; console.warn('The traffic beyond the map stops here:', e); return other; } };
  return { cars, gate, aim: safe(aim), tick: safe(tick), enter: safe(enter, true), open: safe(open, true), pick: safe(pick, 0), tramRoom: safe(tramRoom, 1e9), set rails(l) { rails = l; }, inset, ends, joins, get fault() { return fault; }, get goal() { return goal; }, get area() { return area; }, /** Would somebody see a car appear at the far end of this road? */ watched: l => seen(...spotOf(l)) && hypot(spotOf(l)[0] - view.ex, spotOf(l)[1] - view.ey) < 700 };
}
