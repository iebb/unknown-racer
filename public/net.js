// Races with real people: the client. No DOM, so test/net.mjs and test/rooms.mjs run it in Node. The server is rooms/, the
// panel is lobby.js. Everything that both ends must agree on (message layout, letters, name rules) lives here too: the
// server imports it from this file.
//
//   const net = createNet();                         net.available is false while SERVER below is empty (always true on localhost)
//   await net.create(circuit, name)                  -> the room's code; the first one in is the host
//   await net.join(code, circuit, name)              both reject with an Error that has .why and a readable .message
//   net.ready(true)  net.laps(5)  net.start()  net.again()  net.leave()          laps, start and again: host only
//   net.send(car)                                    every frame while racing; it picks its own moments to send
//   net.lap(done, seconds, over)                     when a lap is completed: laps done, its time (0 if it does not count),
//                                                    seconds since the line was crossed
//   net.cars()                                       every frame: the others, ready to draw (same objects each time)
//   net.order()                                      room.players who race, first to last at this moment
//   net.lights()                                     { on: 0..5, go: true once they are out, left: ms until then }
//   net.time()                                       room clock in ms, the same for everyone
//   net.room                                         null or { code, phase: 'lobby' | 'race' | 'done', host, laps, me, mine,
//                                                    players: [{ id, name, ready, here, racing, grid, lap, best, total, out }],
//                                                    lights: [5 times], go, closeAt, results }           times on the room clock
//   net.on(event, fn) -> function that stops it.     Events:
//     'room'     the room changed                    'status'   'connecting' | 'online' | 'retrying' | 'off'
//     'start'    { laps, grid, lights, go, players, resume }: put the car on its grid place, hold it until go. After a page
//                reload in mid-race `resume` is the last known state of the own car, else null
//     'lap'      { id, name, lap, best, total }, total only on the last lap
//     'results'  [{ id, name, place, total, best, laps }], total 0 = did not finish
//     'left'     { why, message, circuit }, no longer in a room. why 'circuit' brings the seed and settings of the room's circuit

/** Address of the deployed server; empty = races with real people are not set up. On this computer the local one is used. */
export const SERVER = '';
export const VERSION = 1, SEATS = 8, MOST_LAPS = 30, FRAME = 33, LETTERS = 'BCDFGHJKMNPRSTVWXYZ';      // no vowels: no look-alikes of 0 and 1, no words

const lim = (v, a, b) => Math.max(a, Math.min(b, +v || 0)), wrap = a => Math.atan2(Math.sin(a), Math.cos(a)), TURN = 32767 / Math.PI;

/** One car state as 33 bytes: centimetres, 1/10000 of a turn, room clock. The server fills in who it is from. */
export function pack(car, t) {
  const d = new DataView(new ArrayBuffer(FRAME)), cm = (v, top) => Math.round(lim(v * 100, -top, top));
  d.setUint8(0, 1); d.setUint32(2, Math.round(lim(t, 0, 4e9))); d.setInt32(6, cm(car.x, 2e9)); d.setInt32(10, cm(car.y, 2e9)); d.setInt16(14, cm(car.z, 32767));
  d.setInt16(16, Math.round(wrap(+car.h || 0) * TURN)); d.setInt16(18, Math.round(wrap(+car.yaw || 0) * TURN)); d.setInt16(20, cm(car.v, 32767));
  d.setInt8(22, Math.round(lim(car.steer, -1, 1) * 127)); d.setUint8(23, Math.round(lim(car.brake, 0, 1) * 255)); d.setUint16(24, lim(car.i, 0, 65535));
  d.setInt16(26, cm(car.lat, 32767)); d.setInt32(28, cm(car.progress, 2e9)); d.setUint8(32, lim(car.lap, 0, 255)); return d.buffer;
}
export function unpack(buffer) {
  const d = new DataView(buffer);
  return { id: d.getUint8(1), t: d.getUint32(2), x: d.getInt32(6) / 100, y: d.getInt32(10) / 100, z: d.getInt16(14) / 100, h: d.getInt16(16) / TURN, yaw: d.getInt16(18) / TURN, v: d.getInt16(20) / 100,
    steer: Math.max(-1, d.getInt8(22) / 127), brake: d.getUint8(23) / 255, i: d.getUint16(24), lat: d.getInt16(26) / 100, progress: d.getInt32(28) / 100, lap: d.getUint8(32) };
}

/** A name others may see: 16 visible characters at most, one line, no invisible or direction-changing ones, nothing that is markup. */
export function cleanName(raw) {
  const s = typeof raw === 'string' ? raw.slice(0, 200).normalize('NFC') : '';
  return Array.from(s.replace(/\s+/gu, ' ').replace(/[^\p{L}\p{M}\p{N}\p{P}\p{S} ]|[<>&"\u115F\u1160\u3164\uFFA0\uFFFC\uFFFD]/gu, '').replace(/(\p{M}{2})\p{M}+/gu, '$1').trim()).slice(0, 16).join('').trim();
}

/** Short hash of seed, settings and road. Two players may only race when it is the same: otherwise one drives through the other's walls. */
export function fingerprint(c) {
  let a = 0x9e3779b9, b = 0x41c6ce57; const eat = v => { a = Math.imul(a ^ v, 2654435761); a ^= a >>> 15; b = Math.imul(b ^ v, 1597334677); b ^= b >>> 13; };
  for (const ch of [c.seed, c.corners, c.world, c.setting || c.land].join('|')) eat(ch.codePointAt(0));
  for (const p of c.points) { eat(Math.round(p.x * 10)); eat(Math.round(p.y * 10)); eat(Math.round(p.z * 10)); }
  return ((b >>> 0) % 2 ** 21 * 2 ** 32 + (a >>> 0)).toString(36).padStart(11, '0');
}
/** What the server needs to know about a circuit: enough to reject positions that cannot be, and to link to it. */
export function describe(c) {
  let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity; for (const p of c.points) { x0 = Math.min(x0, p.x); x1 = Math.max(x1, p.x); y0 = Math.min(y0, p.y); y1 = Math.max(y1, p.y); }
  return { id: fingerprint(c), n: c.points.length, length: Math.round(c.length * 100) / 100, box: [x0 - 200, x1 + 200, y0 - 200, y1 + 200].map(Math.round), seed: String(c.seed), corners: c.corners, world: c.world, land: c.setting || c.land };
}

export const WHY = {
  server: 'The race server does not answer. Try again in a moment.', none: 'Races with real people are not available yet.', gone: 'There is no room with that code.', full: 'That room is full. Eight can race.',
  circuit: 'That room races on another circuit.', version: 'This page is out of date. Reload it and join again.', closed: 'The room has been open for hours and was closed.', many: 'Too many rooms are open from your network. Close one first.',
  busy: 'Too many tries. Wait a minute.', replaced: 'You joined this room in another tab.', lost: 'The connection was lost for too long.', bad: 'The server did not understand this page. Reload it.', fast: 'The connection sent too much and was closed.', you: '' };
const sorry = why => Object.assign(new Error(WHY[why] ?? WHY.server), { why: why in WHY ? why : 'server' });

const session = { get() { try { return JSON.parse(sessionStorage.getItem('room')); } catch { return null; } }, set(v) { try { v ? sessionStorage.setItem('room', JSON.stringify(v)) : sessionStorage.removeItem('room'); } catch { /* private mode: a reload then joins as someone new */ } } };
const local = () => { const h = globalThis.location?.hostname; return h === 'localhost' || h === '127.0.0.1' ? `ws://${h}:8787` : SERVER; };

/** `hz` states a second go out. The others are drawn `delay` ms in the past, so there is usually a newer state to steer towards. */
export function createNet({ url = local(), socket = globalThis.WebSocket, now = () => performance.now(), keep = session, hz = 13, delay = 110 } = {}) {
  const ears = new Map(), tracks = new Map(), shown = []; let ws = null, status = 'off', want = null, room = null, me = 0, n = 0, self = null, begun = -1;
  let base = 0, sure = false, clocks = [], mineAt = 0, burst = 0, pinged = 0, asked = 0, opened = 0, lostAt = 0, tries = 0, retryAt = 0, timer = 0, nextSend = 0, laps = [], waiting = null;
  const emit = (name, data) => { for (const f of [...ears.get(name) || []]) f(data); }, time = () => now() + base;
  const say = m => { if (ws?.readyState === 1) ws.send(typeof m === 'string' ? m : JSON.stringify(m)); }, turn = s => { if (s !== status) { status = s; emit('status', s); } };
  const racing = () => room?.phase === 'race';

  // ---- connection
  function drop() { if (!ws) return; ws.onopen = ws.onmessage = ws.onclose = ws.onerror = null; try { ws.close(1000); } catch { /* it was not open yet */ } ws = null; }
  function open() {
    drop(); opened = now(); asked = 0; turn(lostAt ? 'retrying' : 'connecting');
    try { ws = new socket(`${url}/rooms/${want.code || 'new'}`); } catch { return again(); }
    ws.binaryType = 'arraybuffer'; ws.onerror = () => {}; ws.onclose = e => { ws = null; e.code >= 4000 && !(me && e.reason === 'busy') ? stop(e.reason) : again(); };
    ws.onopen = () => say({ t: 'join', v: VERSION, name: want.name, circuit: want.circuit, token: want.token });
    ws.onmessage = e => { asked = 0; if (typeof e.data !== 'string') return hear(e.data); if (e.data === '!') return; let m; try { m = JSON.parse(e.data); } catch { return; } SAY[m.t]?.(m); };
  }
  function again() {      // lost: try again soon, then less often, and not all players at the same moment
    drop(); if (!want) return; lostAt ||= now(); if (now() - lostAt > (me ? 120000 : 10000)) return stop(me ? 'lost' : 'server');
    retryAt = now() + Math.min(5000, 300 * 2 ** tries++) * (.7 + Math.random() * .6); turn(me ? 'retrying' : 'connecting');
  }
  function stop(why, extra) {
    if (!want) return; const e = sorry(why), w = waiting; if (why === 'you') say({ t: 'leave' }); clearInterval(timer); drop(); keep.set(null);
    want = waiting = room = self = null; me = tries = lostAt = 0; begun = -1; laps = []; tracks.clear(); turn('off'); emit('left', { why: e.why, message: e.message, ...extra }); w?.no(Object.assign(e, extra));
  }
  function enter(code, c, name, token) {
    if (want) stop('you'); if (!url) return Promise.reject(sorry('none'));
    want = { code, name: cleanName(name), circuit: describe(c), token }; n = c.points.length; me = tries = lostAt = 0; timer = setInterval(tick, 200);
    return new Promise((ok, no) => { waiting = { ok, no }; open(); });
  }
  function tick() {
    const t = now(); if (!ws) { if (t >= retryAt) open(); return; } if (status !== 'online') { if (t - opened > 8000) again(); return; }
    if (asked && t - asked > 5000) return again();      // the line is dead, but nobody told us: usual on phones
    if (burst > 0 || (racing() && t - pinged > 2000)) { burst--; say({ t: 'ping', c: t }); } else if (t - pinged > 20000) say('?'); else return;      // "?" is answered without waking the room
    pinged = t; asked ||= t;
  }

  // ---- what the server says
  const SAY = {
    hello(m) {
      me = m.you; want.code = m.code; want.token = m.token; keep.set({ code: m.code, token: m.token }); clocks = []; sure = false; base = m.now - now(); burst = 6; tries = lostAt = 0; nextSend = 0;
      turn('online'); for (const l of laps) say(l);      // laps finished while the line was down
    },
    pong(m) {      // the quickest answer of the last few tells best how far the clocks are apart
      const t = now(), trip = t - m.c; if (!(trip >= 0 && trip < 9000)) return; clocks.push({ trip, base: m.s + trip / 2 - t }); if (clocks.length > 10) clocks.shift();
      const d = clocks.reduce((a, b) => (b.trip < a.trip ? b : a)).base - base; base += !sure || Math.abs(d) > 80 ? d : d / 4; sure = true;
    },
    no(m) { stop(m.why, m.circuit && { circuit: m.circuit }); },
    room(m) {
      const old = room, mine = m.players.find(p => p.id === me); if (!mine) return; room = { ...m, me, mine }; laps = laps.filter(l => l.n > mine.lap);
      for (const id of tracks.keys()) if (!m.players.some(p => p.id === id)) tracks.delete(id);
      const w = waiting; waiting = null; emit('room', room);
      if (racing() && m.at !== begun) { begun = m.at; mineAt = self?.t >= m.at ? self.progress : -mine.grid * 8; laps = []; burst = 6; for (const [id, k] of tracks) if (k.log.at(-1).t < m.at) tracks.delete(id); if (mine.racing) emit('start', { laps: m.laps, grid: mine.grid, lights: m.lights, go: m.go, players: m.players, resume: self?.t >= m.at ? self : null }); }
      if (old && m.at === old.at) for (const p of m.players) if (p.lap > (old.players.find(q => q.id === p.id)?.lap ?? p.lap)) emit('lap', { id: p.id, name: p.name, lap: p.lap, best: p.best, total: p.total });
      if (m.phase === 'done' && old?.phase !== 'done') emit('results', m.results); w?.ok(m.code);
    },
  };

  // ---- the others: kept as a short log of states, drawn between two of them, or a little beyond the last
  function hear(buffer) {
    if (buffer.byteLength !== FRAME) return; const s = unpack(buffer); if (s.id === me) { self = s; return; }
    let k = tracks.get(s.id); if (!k) tracks.set(s.id, k = { log: [], dx: 0, dy: 0, dz: 0, dh: 0, at: 0, raw: {}, car: { id: s.id, name: '', away: false } });
    const last = k.log.at(-1); if (last && s.t <= last.t) return; const t = time() - delay, was = last && where(k, t, {});
    if (last && Math.hypot(s.x - last.x, s.y - last.y) > 30 + 130 * (s.t - last.t) / 1000) k.log.length = 0;      // put back on the road somewhere else: no gliding there
    k.log.push(s); if (k.log.length > 30) k.log.shift(); if (!was) return;
    // The guess beyond the last state was a little off. Keep the difference and let it fade, instead of jumping.
    const is = where(k, t, {}), dx = was.x + k.dx - is.x, dy = was.y + k.dy - is.y, near = Math.hypot(dx, dy) < 12; k.dx = near ? dx : 0; k.dy = near ? dy : 0; k.dz = near ? was.z + k.dz - is.z : 0; k.dh = near ? wrap(was.h + k.dh - is.h) : 0;
  }
  const step = d => (n ? (Math.round(d) % n + n) % n : Math.round(d));
  function where(k, t, o) {
    const log = k.log; while (log.length > 2 && log[1].t <= t) log.shift(); const a = log[0], b = log[1], z = log.at(-1);
    if (!b || t <= a.t) return Object.assign(o, b || t <= a.t ? a : guess(a, a, t));
    if (t >= z.t) return Object.assign(o, guess(log.at(-2), z, t));
    const f = (t - a.t) / (b.t - a.t), mix = q => a[q] + (b[q] - a[q]) * f, di = n ? ((b.i - a.i) % n + n * 1.5) % n - n / 2 : b.i - a.i;
    o.x = mix('x'); o.y = mix('y'); o.z = mix('z'); o.v = mix('v'); o.lat = mix('lat'); o.progress = mix('progress'); o.steer = mix('steer'); o.brake = mix('brake');
    o.h = a.h + wrap(b.h - a.h) * f; o.yaw = a.yaw + wrap(b.yaw - a.yaw) * f; o.i = step(a.i + di * f); o.lap = f < 1 ? a.lap : b.lap; return o;
  }
  function guess(p, a, t) {      // same turn, same braking, for a quarter of a second; then it slows to a stop within another half
    const late = t - a.t, dt = (late < 250 ? late : 250 + 250 * (1 - Math.exp((250 - late) / 250))) / 1000, gap = (a.t - p.t) / 1000, rate = q => (gap ? (a[q] - p[q]) / gap : 0);
    const w = gap ? lim(wrap(a.h - p.h) / gap, -1.6, 1.6) : 0, v = a.v + lim(rate('v'), -45, 15) * dt / 2, d = (a.v > 0 ? Math.max(0, v) : v) * dt, h = a.h + w * dt / 2, ahead = lim(a.v > 1 ? rate('progress') / a.v : 0, -1, 1.1) * d;
    return { ...a, x: a.x + Math.cos(h) * d, y: a.y + Math.sin(h) * d, z: a.z + lim(rate('z'), -12, 12) * dt * (a.v ? lim(d / (a.v * dt || 1), 0, 1) : 0), h: a.h + w * dt, lat: a.lat + lim(rate('lat'), -8, 8) * dt, progress: a.progress + ahead, i: step(a.i + ahead / 4) };
  }
  function cars() {
    shown.length = 0; if (!room) return shown; const t = time() - delay, real = now();
    for (const p of room.players) {
      const k = tracks.get(p.id); if (!k || p.out || p.id === me) continue; const o = where(k, t, k.raw), c = k.car, fade = Math.exp(-(real - k.at) / 120); k.at = real; k.dx *= fade; k.dy *= fade; k.dz *= fade; k.dh *= fade;
      c.name = p.name; c.x = o.x + k.dx; c.y = o.y + k.dy; c.z = o.z + k.dz; c.h = o.h + k.dh; c.yaw = o.yaw; c.v = t - k.log.at(-1).t > 900 ? 0 : o.v; c.steer = o.steer; c.brake = o.brake; c.i = o.i; c.lat = o.lat; c.progress = o.progress; c.lap = o.lap;
      c.away = !p.here || t - k.log.at(-1).t > 2500; shown.push(c);
    }
    return shown;
  }

  function order() {      // home first, by time; then by how far; those who gave up last
    if (!room) return []; const far = p => (p.id === me ? mineAt : tracks.get(p.id)?.log.at(-1).progress ?? -p.grid * 8);
    return room.players.filter(p => p.racing).sort((a, b) => a.out - b.out || (a.total || 1e12) - (b.total || 1e12) || far(b) - far(a) || a.grid - b.grid);
  }

  return {
    /** false = no server is set up: do not offer races with real people. */
    available: !!url,
    get room() { return room; }, get status() { return status; }, get trip() { return clocks.length ? Math.min(...clocks.map(c => c.trip)) : 0; }, time, cars, order,
    on(name, f) { if (!ears.has(name)) ears.set(name, new Set()); ears.get(name).add(f); return () => ears.get(name).delete(f); },
    create: (c, name) => enter('', c, name), join: (code, c, name) => { const k = keep.get(), id = String(code).trim().toUpperCase(); return enter(id, c, name, k?.code === id ? k.token : undefined); },
    /** Code of the room this tab was in before a reload, or ''. join(code) then gives the old place back. */
    get before() { return want ? '' : keep.get()?.code || ''; },
    leave: () => stop('you'), ready: on => say({ t: 'ready', on: !!on }), laps: k => say({ t: 'laps', n: k }), start: () => say({ t: 'start' }), again: () => say({ t: 'again' }),
    /** The page is visible or online again: do not wait for the next try. */
    wake() { if (!want) return; if (!ws) retryAt = 0; else if (status === 'online' && !asked) { say('?'); asked = pinged = now(); } tick(); },
    lights() { if (!racing()) return { on: 0, go: false, left: 0 }; const t = time(), go = t >= room.go; return { on: go ? 0 : room.lights.filter(l => t >= l).length, go, left: Math.max(0, room.go - t) }; },
    send(car) {
      if (!racing() || !room.mine.racing || status !== 'online' || ws.bufferedAmount > 400) return; mineAt = car.progress; const t = now(); if (t < nextSend) return;
      const gap = 1000 / (room.players.some(p => p.id !== me && p.here) ? hz : 1); nextSend = Math.max(nextSend + gap, t + gap / 2); ws.send(pack(car, time()));      // nobody there to see it: once a second will do
    },
    lap(done, seconds, over = 0) { if (!racing() || !room.mine.racing || done > room.laps) return; const l = { t: 'lap', n: done, at: Math.round(time() - over * 1000), time: Math.round(lim(seconds, 0, 36000) * 1000) }; laps.push(l); say(l); },
  };
}
