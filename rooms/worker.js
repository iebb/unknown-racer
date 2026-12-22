// Races with real people: the server, a Cloudflare Worker. One Room (Durable Object) per race, reached over a WebSocket at
// /rooms/new or /rooms/CODE; public/net.js is the other end and explains the messages. A room passes car states on, keeps the
// list of players, the laps and the clock, runs the start and the finish, and is wiped when its last player is gone.
//
// Nothing here can stop a cheat who sends believable lies. It does keep out nonsense, floods and other people's sites. It logs
// nothing. Names live in the room and go with it. Addresses are never stored: see Door.
//
//   npx wrangler dev --config rooms/wrangler.jsonc          local server on port 8787, which the site on localhost uses by itself
//   npx wrangler deploy --config rooms/wrangler.jsonc       publish; then put its wss:// address into SERVER in public/net.js
import { DurableObject } from 'cloudflare:workers';
import { VERSION, SEATS, MOST_LAPS, FRAME, LETTERS, cleanName, unpack } from '../public/net.js';
import { TOP, whole, circuitOf, believable } from './checks.js';

const HOLD = 5 * 60e3, LIFE = 4 * 3600e3, JOIN = 10e3;        // a lost player's seat is kept 5 minutes (long enough to paste a link into a chat on a phone), a room lasts 4 hours at most
const LEAD = 3500, LIGHT = 1000, CLOSE = 90e3, AWAY = 20e3;       // time to settle on the grid; one light a second; time to finish after the winner; patience with a lost player when all others are done. The tests shorten these with --var
const DOORS = 16, OPEN = 10;                                     // open rooms per address

/** No, with a reason. A browser hides the status of a failed upgrade but shows how a socket closed, so open one and close it. */
const refuse = why => { const [a, b] = Object.values(new WebSocketPair()); b.accept(); b.close(4001, why); return new Response(null, { status: 101, webSocket: a }); };
const newCode = () => { let s = ''; while (s.length < 5) for (const b of crypto.getRandomValues(new Uint8Array(8))) if (b < 247 && s.length < 5) s += LETTERS[b % 19]; return s; };      // 247 = 13 * 19: every letter equally likely
const hex = bytes => Array.from(bytes, b => b.toString(16).padStart(2, '0')).join(''), hash = async text => new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text)));
/** Who is asking. Homes get a whole /64 of IPv6 addresses, so those count as one. */
const caller = request => { const a = request.headers.get('cf-connecting-ip') || 'local'; if (!a.includes(':')) return a; const [l, r = ''] = a.split('::'), left = l.split(':').filter(Boolean), right = r.split(':').filter(Boolean); return [...left, ...Array(Math.max(0, 8 - left.length - right.length)).fill('0'), ...right].slice(0, 4).join(':'); };

export default {
  async fetch(request, env) {
    const url = new URL(request.url), path = /^\/rooms\/(new|[A-Z]{1,12})$/.exec(url.pathname); if (url.pathname === '/') return new Response('Rooms for Unknown Racer\n'); if (!path) return new Response('Not found\n', { status: 404 });
    // Only our own pages. A local page may use a local server, never the public one.
    const from = request.headers.get('origin') || '', here = h => h === 'localhost' || h === '127.0.0.1'; let ours = env.SITES.split(' ').includes(from); if (!ours && here(url.hostname)) try { ours = here(new URL(from).hostname); } catch { /* no origin at all */ }
    if (!ours) return new Response('Not from here\n', { status: 403 }); if (request.headers.get('upgrade')?.toLowerCase() !== 'websocket') return new Response('WebSocket only\n', { status: 426 });
    const who = caller(request); if (env.TRIES && !(await env.TRIES.limit({ key: who })).success) return refuse('busy');
    const send = (code, door) => env.ROOMS.getByName(code).fetch(new Request(`https://room/${code}${door === undefined ? '' : `?door=${door}`}`, request));
    if (path[1] !== 'new') { if (path[1].length !== 5 || [...path[1]].some(ch => !LETTERS.includes(ch))) return refuse('gone'); const a = await send(path[1]); return a.status === 101 ? a : refuse(await a.text()); }
    const n = (await hash(who))[0] % DOORS, door = env.DOORS.getByName(`door ${n}`);
    for (let i = 0; i < 4; i++) {
      const code = newCode(); if (!await door.open(code, who)) return refuse('many');
      const a = await send(code, n); if (a.status === 101) return a; await door.shut(code);        // that code is in use, take another
    }
    return refuse('server');
  },
};

/** Counts the open rooms of each address. It knows addresses only as a hash salted with a random number of its own, and forgets all when its last room closes. */
export class Door extends DurableObject {
  async open(code, who) {
    const kv = this.ctx.storage.kv, now = Date.now(); let d = kv.get('door'); if (!d) kv.put('door', d = { salt: crypto.randomUUID(), rooms: {} });
    const me = hex((await hash(d.salt + who)).slice(0, 12)); d = kv.get('door') || d; for (const [k, r] of Object.entries(d.rooms)) if (r.until < now) delete d.rooms[k];
    const ok = Object.values(d.rooms).filter(r => r.me === me).length < OPEN; if (ok) d.rooms[code] = { me, until: now + LIFE + 60e3 };
    kv.put('door', d); if (ok) await this.ctx.storage.setAlarm(now + LIFE + 120e3); return ok;
  }
  async shut(code) { const d = this.ctx.storage.kv.get('door'); if (!d) return; delete d.rooms[code]; if (Object.keys(d.rooms).length) this.ctx.storage.kv.put('door', d); else await this.ctx.storage.deleteAll(); }
  async alarm() { await this.ctx.storage.deleteAll(); }          // later than the last room can live
}

const clamp = (v, a, b) => Math.max(a, Math.min(b, v)), random = () => crypto.getRandomValues(new Uint32Array(1))[0] / 2 ** 32;
/** All times inside are the room's own clock: milliseconds since it was made. `r` is the whole room and is stored after every change, because the object sleeps between messages. */
export class Room extends DurableObject {
  constructor(ctx, env) { super(ctx, env); this.r = ctx.storage.kv.get('room') || null; this.last = new Map(); this.meters = new WeakMap(); this.wait = { hold: +env.HOLD || HOLD, close: +env.CLOSE || CLOSE, away: +env.AWAY || AWAY }; ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair('?', '!')); }
  clock() { return Date.now() - this.r.born; }

  async fetch(request) {
    const url = new URL(request.url), door = url.searchParams.get('door');
    if (door !== null) { if (this.r) return new Response('taken', { status: 409 }); this.r = { code: url.pathname.slice(1), door: +door, born: Date.now(), phase: 'lobby', laps: 3, at: 0, lights: [], go: 0, cap: 0, closeAt: 0, results: [], circuit: null, players: [], wake: 0 }; }
    if (!this.r) return new Response('gone', { status: 409 }); if (this.ctx.getWebSockets().length >= SEATS * 3) return new Response('busy', { status: 409 });
    const [client, server] = Object.values(new WebSocketPair()); this.ctx.acceptWebSocket(server); server.serializeAttachment({ id: 0, by: this.clock() + JOIN }); this.save(); return new Response(null, { status: 101, webSocket: client });
  }

  /** What is known about a socket: its player (0 = has not joined yet) and how much it may still send. */
  meter(ws) { let k = this.meters.get(ws); if (!k) this.meters.set(ws, k = { id: 0, by: 0, ...ws.deserializeAttachment(), cars: 60, words: 40, over: 0, at: Date.now() }); return k; }
  shut(ws, why) { try { ws.close(4001, why); } catch { /* gone already */ } }
  sockets(joined = true) { return this.ctx.getWebSockets().filter(s => s.readyState === 1 && !!this.meter(s).id === joined); }

  async webSocketMessage(ws, m) {
    const r = this.r; if (ws.readyState !== 1) return; if (!r) return this.shut(ws, 'gone');
    const k = this.meter(ws), now = Date.now(), dt = now - k.at; k.at = now; k.cars = Math.min(60, k.cars + dt * .02); k.words = Math.min(40, k.words + dt * .004);
    if (typeof m !== 'string') {
      if (m.byteLength !== FRAME || !k.id) return this.shut(ws, 'bad'); if (k.cars < 1) { if (++k.over > 400) this.shut(ws, 'fast'); return; } k.cars--; return this.car(k.id, m);
    }
    if (m.length > 2000) return this.shut(ws, 'bad'); if (k.words < 1) return this.shut(ws, 'fast'); k.words--;
    let q; try { q = JSON.parse(m); } catch { /* below */ } if (!q || typeof q !== 'object') return this.shut(ws, 'bad');
    if (q.t === 'join') return k.id ? undefined : this.join(ws, k, q);
    const p = r.players.find(p => p.id === k.id && !p.out); if (!p) return this.shut(ws, 'bad'); const host = p.id === this.host();
    if (q.t === 'ping') { if (Number.isFinite(q.c)) ws.send(JSON.stringify({ t: 'pong', c: q.c, s: this.clock() })); return; }
    if (q.t === 'lap') return this.lap(p, q);
    if (q.t === 'leave') { this.leave(p); ws.close(1000); return this.settle(); }
    if (q.t === 'ready') { if (r.phase !== 'lobby' || p.ready === (q.on === true)) return; p.ready = q.on === true; const all = r.players.filter(p => p.here); if (all.length > 1 && all.every(p => p.ready)) this.begin(); return this.settle(); }
    if (q.t === 'laps') { if (host && r.phase === 'lobby' && whole(q.n, 1, MOST_LAPS) && q.n !== r.laps) { r.laps = q.n; return this.settle(); } return; }
    if (q.t === 'start') { if (host && r.phase === 'lobby') { this.begin(); return this.settle(); } return; }
    if (q.t === 'again') { if (host && r.phase === 'done') { r.phase = 'lobby'; r.results = []; for (const p of r.players) { p.ready = p.racing = false; } return this.settle(); } return; }
    this.shut(ws, 'bad');
  }
  // Sleeping sockets do not get their close frame answered by the runtime, whatever the compatibility date says; without an answer the other side waits for seconds.
  async webSocketClose(ws) { try { ws.close(); } catch { /* closed from both sides */ } if (this.r) { this.census(ws); return this.settle(); } }
  async webSocketError(ws) { if (this.r) { this.census(ws); return this.settle(); } }

  // ---- players
  host() { return (this.r.players.find(p => p.here && !p.out) || this.r.players.find(p => !p.out))?.id || 0; }      // the longest here; a host whose line drops gets the room back on return
  join(ws, k, q) {
    const r = this.r, no = (why, more) => { ws.send(JSON.stringify({ t: 'no', why, ...more })); this.shut(ws, why); }; if (q.v !== VERSION) return no('version'); const c = circuitOf(q.circuit); if (!c) return no('bad');
    if (r.circuit && r.circuit.id !== c.id) { const { seed, corners, world, land } = r.circuit; return no('circuit', { circuit: { seed, corners, world, land } }); }
    let p = typeof q.token === 'string' ? r.players.find(p => p.token === q.token && !p.out) : null; const now = this.clock(), name = cleanName(q.name);
    if (!p) {
      if (r.players.length >= SEATS && r.phase !== 'race') { const idle = r.players.find(p => !p.here && now - p.gone > this.wait.away); if (idle) this.leave(idle); } if (r.players.length >= SEATS) return no('full');
      let id = 1; while (r.players.some(p => p.id === id)) id++; p = { id, token: hex(crypto.getRandomValues(new Uint8Array(16))), name: '', ready: false, here: true, racing: false, grid: 0, lap: 0, best: 0, total: 0, crossed: 0, out: false, gone: 0, place: 0, last: null }; r.players.push(p);
    } else for (const s of this.sockets()) if (s !== ws && this.meter(s).id === p.id) this.shut(s, 'replaced');
    r.circuit ||= c; p.name = name || p.name || `Driver ${p.id}`; p.here = true; k.id = p.id; ws.serializeAttachment({ id: p.id });
    ws.send(JSON.stringify({ t: 'hello', you: p.id, code: r.code, token: p.token, now: this.clock() })); if (r.phase === 'race') for (const o of r.players) { const s = this.last.get(o.id) || o.last; if (s) ws.send(s); }
    return this.settle();
  }
  leave(p) { const r = this.r; if (r.phase === 'race' && p.racing) { p.last = this.last.get(p.id) || p.last; Object.assign(p, { out: true, here: false, ready: false, token: '', gone: this.clock() }); } else r.players = r.players.filter(o => o !== p); }
  /** Who still has a line? `lost` is the socket that just closed. */
  census(lost) { const live = new Set(this.sockets().filter(s => s !== lost).map(s => this.meter(s).id)); for (const p of this.r.players) if (p.here && !live.has(p.id)) { p.here = p.ready = false; p.gone = this.clock(); p.last = this.last.get(p.id) || p.last; } }

  // ---- the race
  begin() {
    const r = this.r, now = this.clock(), grid = r.players.filter(p => p.here).sort((a, b) => b.place - a.place); this.last.clear();      // the last winner starts behind those they beat, newcomers at the back
    r.phase = 'race'; r.at = now; r.lights = [0, 1, 2, 3, 4].map(i => now + LEAD + i * LIGHT); r.go = r.lights[4] + 700 + Math.floor(random() * 1800); r.cap = r.closeAt = 0; r.results = [];
    for (const p of r.players) Object.assign(p, { ready: false, racing: grid.includes(p), grid: Math.max(0, grid.indexOf(p)), lap: 0, best: 0, total: 0, crossed: r.go, place: 0, last: null });
  }
  car(id, m) {
    const r = this.r, p = r.players.find(p => p.id === id); if (r.phase !== 'race' || !p?.racing || p.out) return;
    const b = this.last.get(id) || p.last, s = unpack(m); if (!believable(s, b && unpack(b), r, this.clock())) return; const d = new Uint8Array(m); d[0] = 1; d[1] = id; this.last.set(id, m);
    for (const o of this.sockets()) if (this.meter(o).id !== id) o.send(m);
  }
  lap(p, q) {
    const r = this.r, now = this.clock(), least = r.circuit.length / TOP * 1000; if (r.phase !== 'race' || !p.racing || p.total || q.n !== p.lap + 1 || !Number.isFinite(q.at) || now < p.crossed + least) return;
    const at = Math.round(clamp(q.at, p.crossed + least, now)); if (whole(q.time, Math.ceil(least), at - p.crossed + 1500) && (!p.best || q.time < p.best)) p.best = q.time;      // 0 = a cut corner: the lap counts, its time does not
    p.crossed = at; if (++p.lap === r.laps) { p.total = at - r.go; r.cap ||= now + this.wait.close; } return this.settle();
  }
  finish() {
    const r = this.r, far = p => { const b = this.last.get(p.id) || p.last; return b ? unpack(b).progress : -1e9; }, all = r.players.filter(p => p.racing).sort((a, b) => (a.total || Infinity) - (b.total || Infinity) || b.lap - a.lap || far(b) - far(a) || a.id - b.id);
    all.forEach((p, i) => { p.place = i + 1; }); r.phase = 'done'; r.cap = r.closeAt = 0; r.results = all.map(p => ({ id: p.id, name: p.name, place: p.place, total: p.total, best: p.best, laps: p.lap })); r.players = r.players.filter(p => !p.out); for (const p of r.players) p.last = null; this.last.clear();
  }
  /** Is the race over? All home; or 90 s after the winner; or sooner when only lost players are missing. While nobody has finished the lost may come back. */
  judge() {
    const r = this.r; if (r.phase !== 'race') return; const on = r.players.filter(p => p.racing && !p.out && !p.total); if (!on.length) return this.finish();
    r.closeAt = !r.cap ? 0 : on.every(p => !p.here) ? Math.min(r.cap, Math.max(...on.map(p => p.gone)) + this.wait.away) : r.cap; if (r.closeAt && r.closeAt <= this.clock()) this.finish();
  }

  // ---- after every change: judge, store, tell everyone; or wipe the room when nobody is left
  async settle() {
    this.judge(); const r = this.r; if (!r.players.some(p => !p.out) && !this.sockets(false).length) return this.end('gone'); this.save();
    const open = ({ id, name, ready, here, racing, grid, lap, best, total, out }) => ({ id, name, ready, here, racing, grid, lap, best, total, out }), text = JSON.stringify({ t: 'room', code: r.code, phase: r.phase, host: this.host(), laps: r.laps, at: r.at, lights: r.lights, go: r.go, closeAt: r.closeAt, results: r.results, players: r.players.map(open) });
    for (const s of this.sockets()) s.send(text);
  }
  save() {
    const r = this.r, due = [LIFE, ...r.players.filter(p => !p.here && !p.out).map(p => p.gone + this.wait.hold), ...this.sockets(false).map(s => this.meter(s).by)]; if (r.closeAt) due.push(r.closeAt);
    const wake = Math.max(this.clock() + 50, Math.min(...due)); if (Math.abs(wake - r.wake) > 1) { r.wake = wake; void this.ctx.storage.setAlarm(r.born + wake); } this.ctx.storage.kv.put('room', r);
  }
  async alarm() {
    const r = this.r; if (!r) return this.ctx.storage.deleteAll(); r.wake = 0; const now = this.clock() + 20; if (now >= LIFE) return this.end('closed');
    for (const s of this.sockets(false)) if (this.meter(s).by <= now) this.shut(s, 'bad'); this.census(); for (const p of r.players.filter(p => !p.here && !p.out && p.gone + this.wait.hold <= now)) this.leave(p); return this.settle();
  }
  async end(why) { const { code, door } = this.r; this.r = null; this.last.clear(); for (const s of this.ctx.getWebSockets()) this.shut(s, why); await this.ctx.storage.deleteAll(); await this.env.DOORS.getByName(`door ${door}`).shut(code); }
}
