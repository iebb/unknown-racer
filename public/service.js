// Runs the timetable: trains over the railway's routes, trams and monorails to and fro on their lines. No drawing here, so tests can
// run hours of it. Nothing ever drives through anything else: a vehicle follows the one ahead at a distance, and where tracks meet,
// cross or become one it waits outside until it may enter and can also leave on the far side.
import { along, railRoutes } from './network.js';
import { spread } from './transit.js';

const TRAIN = { cars: 6, car: 20.6, pivot: 7, off: 3.4, top: 21, go: .7, brake: .95, dwell: 9 }, TOP = { tram: { top: 10.5, go: 1, brake: 1.15, side: 1.1, dwell: 6, pivot: 2.9 }, monorail: { top: 14, go: .9, brake: 1.05, side: 1.15, dwell: 7, pivot: 3 } };

/** w: the finished world. rnd: random numbers. tick(dt, { red, cars }) moves everything; red(edge, node) says whether a street signal
 *  is against the tram, cars(edge, dir, u) how far ahead of that spot the next car in the tram's lane is. */
export function runNetwork(w, rnd = Math.random) {
  const rail = railService(w.network.rails, rnd), city = cityService(w, rnd);
  return { trains: rail.list, city: city.list, trams: city.list.filter(v => v.line.kind === 'tram'), blocked: city.blocked, tick(dt, hooks = {}) { rail.tick(dt); city.tick(dt, hooks); } };
}
/** Poses of the cars of a vehicle: at(s) gives the track at a distance s along its way, or null where there is none. */
function pose(v, cars, len, pivot, at) {
  for (let k = 0; k < cars; k++) { const c = v.cars[k] ||= { on: false, x: 0, y: 0, z: 0, h: 0, p: 0 }, s = -(k + .5) * len, a = at(s - pivot), b = at(s + pivot); c.on = !!(a && b); if (!c.on) continue; c.x = (a.x + b.x) / 2; c.y = (a.y + b.y) / 2; c.z = (a.z + b.z) / 2; c.h = Math.atan2(b.y - a.y, b.x - a.x); c.p = Math.atan2(b.z - a.z, 2 * pivot); }
}
const steer = (v, k, room, dt) => { const want = room > 60 ? k.cap : Math.min(k.cap, Math.sqrt(Math.max(0, 2 * k.brake * .82 * room))); v.v += Math.max(-2.2 * k.brake * dt, Math.min(k.go * dt, want - v.v)); if (v.v < 0 || room < .02) v.v = 0; return Math.min(v.v * dt, Math.max(0, room)); };

// ---- the railway. Every route runs from one edge of the map to another; a train that has left comes back on some other route
function railService(rails, rnd) {
  const T = TRAIN, len = T.cars * T.car, list = [], groups = rails.filter(l => !l.fork).map(main => ({ main, lines: [main, ...rails.filter(l => l.fork?.line === main)] }));
  for (const g of groups) {
    // the forks of a line, and all three corners of a triangle, are one signalled area
    const branch = g.lines.find(l => l.fork && !l.join), link = g.lines.find(l => l.join), ends = []; for (const l of [branch, link]) if (l) ends.push(l.fork.s - 18 * l.fork.dir, l.fork.s + (l.fork.clear + 14) * l.fork.dir);
    const area = new Map(); if (ends.length) { area.set(g.main, [Math.min(...ends), Math.max(...ends)]); area.set(branch, [-1, link ? link.join.s + 18 : branch.fork.clear + 14]); if (link) area.set(link, [-1, 1e9]); }
    g.lock = new Set(); g.queue = []; g.routes = railRoutes(rails).filter(q => q.every(([l]) => g.lines.includes(l))).map(pieces => {
      const q = { pieces, start: [], length: 0, stops: [], main: pieces.length === 1, z0: 1e9, z1: -1e9 }; for (const [l, a, b] of pieces) { const d = Math.sign(b - a), n = Math.abs(b - a); q.start.push(q.length); for (const s of l.stops) { const u = (s.s - a) * d; if (u > 0 && u < n) q.stops.push(q.length + u); } const z = area.get(l); if (z) { const u = [(z[0] - a) * d, (z[1] - a) * d].map(v => Math.max(0, Math.min(n, v))); if (Math.abs(u[0] - u[1]) > 1) { q.z0 = Math.min(q.z0, q.length + Math.min(...u)); q.z1 = Math.max(q.z1, q.length + Math.max(...u)); } } q.length += n; }
      q.stops.sort((a, b) => a - b); return q; });
    const n = Math.min(4, 2 + (g.routes.length > 2 ? 1 : 0) + (g.main.length > 1700 ? 1 : 0)), through = g.routes.filter(q => q.main);
    for (let k = 0; k < n; k++) { const v = { kind: 'rail', g, route: null, S: 0, v: 0, wait: 0, off: 4 + k * 9 + rnd() * 12, next: 0, cars: [], held: false, asked: 0, served: 0, idle: 0 }; list.push(v); g.trains = [...(g.trains || []), v]; if (k < 2) { v.off = 0; v.route = through[k]; v.S = v.route.length * (.22 + .5 * rnd()); v.v = 12; v.next = v.route.stops.findIndex(s => s > v.S - len / 2 + 30); if (v.next < 0) v.next = 99; if (v.S > v.route.z0 - 90 && v.S - len < v.route.z1) { g.lock.add(v); v.held = true; } } }
  }
  const spots = v => { const out = []; if (!v.route || v.off > 0) return out; for (let k = 0; k <= T.cars; k++) { const S = v.S - k * T.car; v.route.pieces.forEach(([l, a, b], i) => { const u = S - v.route.start[i], n = Math.abs(b - a); if (u >= 0 && u <= n) out.push({ line: l, way: Math.sign(b - a), s: a + Math.sign(b - a) * u }); }); } return out; };
  const ahead = (v, route, S, all) => { let room = 1e9; for (const [o, marks] of all) if (o !== v) for (const q of marks) route.pieces.forEach(([l, a, b], i) => { const d = Math.sign(b - a), u = (q.s - a) * d; if (q.line !== l || q.way !== d || u < -.5 || u > Math.abs(b - a) + .5) return; const gap = route.start[i] + u - S; if (gap > -4 && gap < room) room = gap; }); return room; };
  const suits = (g, v) => [...g.lock].every(o => o === v || (o.route.main && v.route.main) || o.route === v.route);
  function tick(dt) {
    for (const g of groups) { const all = g.trains.map(v => [v, spots(v)]);
      // only the train next to the area may ask: one behind it could be let in and never get there. Whoever has asked first goes first, but a train on the main line counts as having asked 25 seconds earlier
      g.clock = (g.clock || 0) + dt; g.queue.sort((a, b) => a.asked - b.asked); while (g.queue.length && suits(g, g.queue[0])) { const v = g.queue.shift(); v.held = true; g.lock.add(v); }
      for (const v of g.trains) {
        if (v.off > 0) { v.off -= dt; if (v.off <= 0) { const pool = g.routes.filter(q => ahead(v, q, 0, all) > 190), main = pool.filter(q => q.main), side = pool.filter(q => !q.main), from = side.length && (!main.length || rnd() < .55) ? side : main; if (!from.length) { v.off = 3; continue; } v.route = from[Math.floor(rnd() * from.length)]; v.S = 0; v.v = 17; v.next = 0; all.find(q => q[0] === v)[1] = spots(v); } else { for (const c of v.cars) c.on = false; continue; } }
        const R = v.route; v.idle = v.v > .1 || v.wait > 0 ? 0 : v.idle + dt; if (v.wait > 0) { v.wait -= dt; v.v = 0; } else {
          let room = Math.max(0, ahead(v, R, v.S, all) - 26), call = 1e9; if (v.next < R.stops.length) call = R.stops[v.next] + len / 2 - v.S; if (!v.held && v.S < R.z0 + 1) { const d = R.z0 - v.S; if (d < 330 && !g.queue.includes(v) && ahead(v, R, v.S, all) > d) { v.asked = g.clock - (R.main ? 25 : 0); g.queue.push(v); } room = Math.min(room, Math.max(0, d)); }
          v.S += steer(v, { cap: T.top, go: T.go, brake: T.brake }, Math.min(room, Math.max(0, call)), dt); if (call < .12) { v.wait = T.dwell; v.v = 0; v.next++; v.served++; } }
        if (v.held && v.S - len > R.z1 + 2) { v.held = false; g.lock.delete(v); }
        if (v.S - len > R.length + 4) { v.off = 5 + rnd() * 16; if (v.held) { v.held = false; g.lock.delete(v); } }
        pose(v, T.cars, T.car, T.pivot, s => { const S = v.S + s; if (S < .5 || S > R.length - .5) return null; let i = 0; while (i < R.pieces.length - 1 && S > R.start[i + 1]) i++; const [l, a, b] = R.pieces[i], d = Math.sign(b - a), q = along(l.pts, a + d * (S - R.start[i])), h = q.h + (d < 0 ? Math.PI : 0); return { x: q.x + Math.sin(h) * T.off, y: q.y - Math.cos(h) * T.off, z: q.z }; });
      } }
  }
  return { list, tick };
}

// ---- trams and monorails. s is the middle of the vehicle on its line, way the direction it goes
function cityService(w, rnd) {
  const lines = w.transit?.lines.filter(l => l.kind !== 'rail') || [], net = w.net, list = [], locks = new Map(), trams = lines.filter(l => l.kind === 'tram'), lockOf = id => { if (!locks.has(id)) locks.set(id, new Map()); return locks.get(id); };
  for (const l of lines) {
    const K = l.sort, len = K.cars * K.car, k = TOP[l.kind], q = l.pts, L = l.length; l.zones = []; l.nodes = [];
    // speed in curves, and early enough before them, for both directions
    const base = q.map(p => Math.min(k.top, Math.sqrt(k.side / Math.max(1e-4, Math.abs(p.k))))); l.cap = [1, -1].map(d => { const c = base.slice(), n = c.length; for (let t = 0; t < (l.loop ? 2 : 1); t++) for (let j = 1; j < (l.loop ? n + 60 : n); j++) { const i = d > 0 ? ((n - 1 - j) % n + n) % n : j % n, o = d > 0 ? (i + 1) % n : (i - 1 + n) % n; c[i] = Math.min(c[i], Math.sqrt(c[o] * c[o] + 2 * k.brake * .8 * K.step)); } return c; });
    for (const [i, end] of l.ends.entries()) if (end === 'stop') l.zones.push({ id: `${l.name}/${i}`, key: null, s0: i ? L - K.end - K.join - 1 : -99, s1: i ? L + 99 : K.end + K.join + 1 });
    if (l.kind !== 'tram') continue;
    // where along each edge of the street network every sample lies
    const size = net.edges.map(() => null), cum = e => size[e] ||= net.edges[e].pts.reduce((a, p, i, all) => { a.push(i ? a[i - 1] + Math.hypot(p[0] - all[i - 1][0], p[1] - all[i - 1][1]) : 0); return a; }, []); l.u = q.map(p => { const e = net.edges[p.e].pts, c = cum(p.e); let best = 1e9, u = 0; for (let i = 1; i < e.length; i++) { const dx = e[i][0] - e[i - 1][0], dy = e[i][1] - e[i - 1][1], f = Math.max(0, Math.min(1, ((p.x - e[i - 1][0]) * dx + (p.y - e[i - 1][1]) * dy) / (dx * dx + dy * dy || 1))), d = Math.hypot(e[i - 1][0] + dx * f - p.x, e[i - 1][1] + dy * f - p.y); if (d < best) { best = d; u = c[i - 1] + (c[i] - c[i - 1]) * f; } } return u; });
    for (let j = 1; j < l.states.length; j++) { const a = l.states[j - 1], b = l.states[j], id = a & 1 ? net.edges[a >> 1].a : net.edges[a >> 1].b, nd = net.nodes[id], at = q.findIndex(p => p.st === b); if (at < 0 || !nd) continue; let i = at, d0 = 1e9; for (let t = Math.max(0, at - 14); t < Math.min(q.length, at + 15); t++) { const d = Math.hypot(q[t].x - nd.x, q[t].y - nd.y); if (d < d0) { d0 = d; i = t; } } const wide = Math.max(...nd.e.map(e => (net.edges[e].ramp ? 0 : net.edges[e].half || 4.5))); // a tram that turns here leaves its lane well before the corner and is back in one well after it
      let u = i, z = i; for (let t = -3; t <= 3; t++) if (q[i + t]?.bend) { u = z = i + t; break; } while (u > 0 && q[u - 1].bend && q[i].s - q[u].s < 45) u--; while (z < q.length - 1 && q[z + 1].bend && q[z].s - q[i].s < 45) z++;
      l.nodes.push({ id, s: q[i].s, wide, from: [a >> 1, b >> 1], bend: [q[i].s - q[u].s, q[z].s - q[i].s] }); }
    // junctions a few metres apart are one to a tram: it waits before the first and then clears them all
    l.nodes.sort((a, b) => a.s - b.s).forEach((n, i, all) => { n.halt = [!i || n.s - all[i - 1].s > 24, i === all.length - 1 || all[i + 1].s - n.s > 24]; });
  }
  // Where two lines share a track, a vehicle on one of them is seen from the other. Where their tracks come close in any other way, at
  // a fork or a crossing, the stretch belongs to one line at a time.
  for (const l of trams) l.same = new Map(); trams.forEach((l, x) => trams.forEach((o, y) => { if (x === y) return;
    let some = false; const shared = l.pts.map(p => { for (const v of o.pts) if (Math.abs(v.x - p.x) < 1.4 && Math.abs(v.y - p.y) < 1.4) { const f = Math.cos(v.h - p.h); if (Math.abs(f) > .998 && Math.abs(-(p.x - v.x) * Math.sin(v.h) + (p.y - v.y) * Math.cos(v.h)) < .35) { some = true; return [v.s, Math.sign(f)]; } } return null; }); if (some) l.same.set(o, shared); if (x > y) return;
    let run = null, k = 0; const close = () => { if (!run) return; const id = `${l.name}x${o.name}/${k++}`; for (const [c, [a, b]] of [[l, run.a], [o, run.b]]) { let s0 = a - 2.5, s1 = b + 2.5; for (const n of c.nodes) if (n.s > a - 4 && n.s < b + 4) { s0 = Math.min(s0, n.s - n.wide - 6); s1 = Math.max(s1, n.s + n.wide + 6); } c.zones.push({ id, key: c.name, s0, s1 }); } run = null; };
    l.pts.forEach((p, i) => { if (run && p.s - run.a[1] > 7) close(); if (shared[i]) return; for (const v of o.pts) if (Math.abs(v.x - p.x) < 5.8 && Math.abs(v.y - p.y) < 5.8 && Math.hypot(v.x - p.x, v.y - p.y) < 5.8) { run ||= { a: [p.s, p.s], b: [v.s, v.s] }; run.a[1] = p.s; run.b = [Math.min(run.b[0], v.s), Math.max(run.b[1], v.s)]; } }); close(); }));
  const lenOf = l => l.sort.cars * l.sort.car, gapOf = (l, a, b, way) => { let d = (b - a) * way; if (l.loop) { d %= l.length; if (d < 0) d += l.length; } return d; }, idx = (l, s) => { if (l.loop) s = ((s % l.length) + l.length) % l.length; return Math.max(0, Math.min(l.pts.length - 1, Math.round(s / l.length * (l.pts.length - 1)))); };
  const marksOf = v => { const l = v.line, n = lenOf(l), out = []; for (let k = -4; k <= 4; k++) { const s = v.s + k * n / 8; out.push([l, s, v.way]); if (l.same && s > 0 && s < l.length) for (const [o, m] of l.same) { const e = m[idx(l, s)]; if (e) out.push([o, e[0], v.way * e[1]]); } } return out; };
  const free = (v, z) => { for (const [o, key] of lockOf(z.id)) if (o !== v && (z.key === null || key !== z.key)) return false; return true; }, span = (z, way) => (way > 0 ? [z.s0, z.s1] : [z.s1, z.s0]);
  const touching = (l, s, way) => l.zones.filter(z => { const n = lenOf(l) / 2; return s + n > z.s0 && s - n < z.s1; });
  for (const l of lines) {
    const L = l.length, n = l.loop ? 2 * Math.max(1, Math.round(L / 1000)) : Math.max(2, Math.min(l.kind === 'tram' ? 3 : 4, Math.round(L / 560))), seats = []; l.at.forEach((s, i) => { for (const d of [1, -1]) if (l.loop || !(l.ends[0] === 'stop' && i === 0 && d > 0) && !(l.ends[1] === 'stop' && i === l.at.length - 1 && d < 0)) seats.push({ s, d, i, t: l.loop ? s : d > 0 ? s : 2 * L - s }); }); seats.sort((a, b) => a.t - b.t);
    for (let k = 0; k < n; k++) { const pool = l.loop ? seats.filter(q => q.d === (k % 2 ? -1 : 1)) : seats, base = Math.floor((l.loop ? Math.floor(k / 2) / Math.max(1, n / 2) : k / n) * pool.length); for (let t = 0; t < pool.length; t++) { const q = pool[(base + t) % pool.length], v = { kind: l.kind, line: l, s: q.s, way: q.d, v: 0, wait: 2 + rnd() * 9, last: q.i, off: 0, cars: [], locks: new Map(), served: 0, idle: 0 }; const own = marksOf(v), zs = touching(l, v.s, v.way); if (list.some(o => marksOf(o).some(([a, s, d]) => own.some(([b, u, e]) => a === b && d === e && Math.abs(s - u) < lenOf(l) + 8))) || !zs.every(z => z.key === null && free(v, z))) continue; for (const z of zs) { v.locks.set(z.id, z); lockOf(z.id).set(v, z.key); } list.push(v); break; }
      if (list.filter(v => v.line === l).length <= k && l.ends.includes('map')) { const d = l.ends[0] === 'map' ? 1 : -1; list.push({ kind: l.kind, line: l, s: d > 0 ? -99 : L + 99, way: d, v: 0, wait: 0, last: -1, off: 3 + k * 15, cars: [], locks: new Map(), served: 0, idle: 0 }); } }
  }
  let spots = []; const front = (v, way = v.way) => v.s + way * lenOf(v.line) / 2;
  const seen = (v, from) => { let room = 1e9; const l = v.line; for (const [o, marks] of spots) if (o !== v) for (const [a, s, d] of marks) { if (a !== l || d !== v.way) continue; const g = gapOf(l, from, s, v.way); if (g > -2 && g < room) room = g; } return room; };
  function tick(dt, { red = () => false, cars = () => 1e9 }) {
    spots = list.filter(v => v.off <= 0).map(v => [v, marksOf(v)]); for (const v of list) {
      const l = v.line, K = l.sort, k = TOP[l.kind], len = lenOf(l), L = l.length; if (v.off > 0) { v.off -= dt; if (v.off <= 0) { const s = v.way > 0 ? -len / 2 : L + len / 2, from = s - v.way * len / 2; if (seen(v, from) < len * 1.6 + 12) { v.off = 2; continue; } v.s = s; v.v = 7; v.last = -1; spots.push([v, marksOf(v)]); } else { for (const c of v.cars) c.on = false; continue; } }
      v.idle = v.v > .05 || v.wait > 0 ? 0 : v.idle + dt; if (v.wait > 0) { v.wait -= dt; v.v = 0; if (v.wait <= 0 && !l.loop && (v.last === 0 && l.ends[0] === 'stop' || v.last === l.at.length - 1 && l.ends[1] === 'stop')) v.way = v.last ? -1 : 1; } else {
        const f = front(v), tail = f - v.way * len; let room = seen(v, f) - 4, call = 1e9, stop = -1; l.at.forEach((s, i) => { if (i === v.last) return; const d = gapOf(l, v.s, s, v.way); if (d > -.05 && d < call) { call = d; stop = i; } });
        // signals and street traffic
        if (l.nodes.length) { for (const n of l.nodes) { let d = (n.s - f) * v.way - Math.max(n.wide + 5.6, n.bend[v.way > 0 ? 0 : 1] + 2); if (d < -1.2) d = (n.s - f) * v.way - n.wide - 5.6; if (n.halt[v.way > 0 ? 0 : 1] && d > -1.2 && d < 70 && red(n.from[v.way > 0 ? 0 : 1], n.id)) room = Math.min(room, Math.max(0, d)); } const i = idx(l, f), p = l.pts[i], e = net.edges[p.e]; if (!e.closed && f > 0 && f < L) room = Math.min(room, Math.max(0, cars(p.e, (p.st & 1) ^ (v.way < 0 ? 1 : 0), l.u[i], p.st, v) - 2.4)); }
        // areas where tracks meet: ask for the next one together with all that the vehicle would still stand in after it
        const next = l.zones.filter(z => !v.locks.has(z.id)).map(z => [(span(z, v.way)[0] - f) * v.way, z]).filter(q => q[0] > -1 && q[0] < 400).sort((a, b) => a[0] - b[0]); if (next.length && next[0][0] < 110) { const want = [next[0][1]]; let reach = (span(next[0][1], v.way)[1] - f) * v.way + len + 5; for (const [d, z] of next.slice(1)) if (d < reach) { want.push(z); reach = Math.max(reach, (span(z, v.way)[1] - f) * v.way + len + 5); }
          const dead = want.some(z => z.key === null); if (next[0][0] < 14 + v.v * v.v / k.brake && want.every(z => free(v, z)) && (dead ? seen(v, f) > next[0][0] + 4 : seen(v, f) > reach) && !(room < next[0][0] + 1)) for (const z of want) { v.locks.set(z.id, z); lockOf(z.id).set(v, z.key); } else room = Math.min(room, Math.max(0, next[0][0] - .2)); }
        const c = l.cap[v.way > 0 ? 0 : 1], cap = Math.min(c[idx(l, f)], ...[0, .5, 1].map(t => c[idx(l, tail + (f - tail) * t)] + (t ? 0 : .4))); v.s += v.way * steer(v, { cap: Math.max(1.2, cap), go: k.go, brake: k.brake }, Math.max(0, Math.min(room, Math.max(0, call))), dt); if (l.loop) v.s = ((v.s % L) + L) % L;
        if (call < .1 && stop >= 0) { v.last = stop; v.wait = k.dwell + (stop % (l.at.length - 1) ? 0 : 3); v.v = 0; v.served++; }
        if (!l.loop && (v.way > 0 && l.ends[1] === 'map' && v.s > L + len / 2 + 1 || v.way < 0 && l.ends[0] === 'map' && v.s < -len / 2 - 1)) { v.off = 6 + rnd() * 14; v.way = -v.way; for (const id of v.locks.keys()) lockOf(id).delete(v); v.locks.clear(); } }
      if (v.locks.size && v.off <= 0) { const f = front(v), tail = f - v.way * len; for (const [id, z] of v.locks) if (Math.min(f, tail) > z.s1 || Math.max(f, tail) < z.s0) { const d = (span(z, v.way)[0] - f) * v.way; if (d > 0 && d < 400) continue; v.locks.delete(id); lockOf(id).delete(v); } }
      pose(v, K.cars, K.car, k.pivot, s => { let u = v.s + v.way * (s + len / 2); if (l.loop) u = ((u % L) + L) % L; else if (u < .2 || u > L - .2) return null; const p = along(l.pts, u), o = -v.way * spread(l, u); return { x: p.x - Math.sin(p.h) * o, y: p.y + Math.cos(p.h) * o, z: p.z }; });
      if (l.u && v.off <= 0) for (let j = 0; j < K.cars; j++) { const u = v.s + v.way * (len / 2 - (j + .5) * K.car), i = idx(l, u), p = l.pts[i], c = v.cars[j]; c.e = p.e; c.d = (p.st & 1) ^ (v.way < 0 ? 1 : 0); c.u = l.u[i]; }
    }
  }
  /** Is a tram standing on this junction, about to roll onto it or only just past it? Cars wait then. */
  const near = new Map(); for (const l of trams) for (const n of l.nodes) (near.get(n.id) || near.set(n.id, []).get(n.id)).push([l, n]);
  const blocked = id => { for (const [l, n] of near.get(id) || []) for (const v of list) if (v.line === l && v.off <= 0) { const f = front(v), a = Math.min(f, f - v.way * lenOf(l)), b = Math.max(f, f - v.way * lenOf(l)), [pre, post] = v.way > 0 ? n.bend : [n.bend[1], n.bend[0]], soon = v.v > .8 ? Math.max(n.wide, pre) + 2 + v.v * 3 : n.wide + 2, gone = Math.max(n.wide + 9, post + 4); if (b > n.s - (v.way > 0 ? soon : gone) && a < n.s + (v.way > 0 ? gone : soon)) return true; } return false; };
  return { list, tick, blocked };
}
