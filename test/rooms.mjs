// Races with real people, end to end: starts the server on this computer (needs npx wrangler, no account) and lets eight players
// built from public/net.js meet, get ready, race, drop out, come back and finish. Then strangers send it rubbish.
//   node test/rooms.mjs            about a minute
import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createNet, describe, pack, unpack, FRAME, LETTERS, VERSION } from '../public/net.js';

const PORT = 8790 + process.pid % 200, URL_ = `ws://127.0.0.1:${PORT}`, HOME = 'http://localhost:4173', state = mkdtempSync(join(tmpdir(), 'rooms-')), wait = ms => new Promise(ok => setTimeout(ok, ms)); let log = '', server, bad = 0, good = 0;
const is = (ok, what, more = '') => { if (ok) good++; else { bad++; console.log('FAIL', what, more); } }, until = async (f, what, ms = 6000) => { const t = Date.now(); while (!f()) { if (Date.now() - t > ms) { is(false, `waited in vain: ${what}`); return false; } await wait(15); } good++; return true; };
async function serve() {
  server = spawn('npx', ['--yes', 'wrangler', 'dev', '--config', fileURLToPath(new URL('../rooms/wrangler.jsonc', import.meta.url)), '--ip', '127.0.0.1', '--port', PORT, '--persist-to', state, '--show-interactive-dev-session=false', '--var', 'HOLD:5000', '--var', 'AWAY:2000', '--var', 'CLOSE:9000'].map(String), { detached: true, env: { ...process.env, WRANGLER_SEND_METRICS: 'false' } });
  server.stdout.on('data', d => { log += d; }); server.stderr.on('data', d => { log += d; });
  for (let i = 0; i < 300; i++) { try { if ((await fetch(`http://127.0.0.1:${PORT}/`)).ok) return; } catch { /* not yet */ } await wait(100); } throw new Error(`The server did not start.\n${log.slice(-1500)}`);
}
const halt = () => new Promise(ok => { server.on('exit', ok); try { process.kill(-server.pid); } catch { ok(); } setTimeout(ok, 4000); });

/** A round track, 300 m, so a lap takes seconds. */
const ring = (seed, R = 300 / 2 / Math.PI) => { const n = 75, points = Array.from({ length: n }, (_, i) => { const a = i / n * 2 * Math.PI; return { x: R * Math.cos(a), y: R * Math.sin(a), z: 2, h: a + Math.PI / 2, s: i * 4, i }; }); return { seed, corners: 14, world: 'mixed', land: 'any', length: 300, points }; };
const track = ring('ring'), other = ring('other', 60), at = (progress, lat = 0) => { const a = progress / 300 * 2 * Math.PI, r = 300 / 2 / Math.PI - lat; return { x: r * Math.cos(a), y: r * Math.sin(a), z: 2, h: a + Math.PI / 2, i: Math.floor((progress % 300 + 300) % 300 / 4), lat, progress }; };
const sockets = (origin, ip, made = []) => Object.assign(function (url) { const w = new WebSocket(url, { headers: { origin, 'cf-connecting-ip': ip } }); made.push(w); return w; }, { made });
const memory = () => { let v = null; return { get: () => v, set: x => { v = x; } }; };
function player(ip, keep = memory()) { const socket = sockets(HOME, ip), net = createNet({ url: URL_, socket, keep }), seen = { start: [], lap: [], results: [], left: [], status: [] }; for (const k in seen) net.on(k, v => seen[k].push(v)); return { net, seen, keep, socket, cut: () => socket.made.at(-1).close(3001) }; }
/** A stranger with a bare socket. */
function raw(path, ip, origin = HOME) { const w = new WebSocket(URL_ + path, { headers: { ...origin && { origin }, 'cf-connecting-ip': ip } }), o = { w, opened: false, got: [], frames: [], end: null }; w.binaryType = 'arraybuffer'; w.onopen = () => { o.opened = true; }; w.onmessage = e => { if (typeof e.data === 'string') { try { o.got.push(JSON.parse(e.data)); } catch { o.got.push(e.data); } if (o.got.at(-1).t === 'hello') o.born = Date.now() - o.got.at(-1).now; } else o.frames.push(unpack(e.data)); }; w.onerror = () => {}; o.closed = new Promise(ok => { w.onclose = e => { o.end = e.reason || e.code; ok(o.end); }; }); o.say = m => w.send(typeof m === 'string' || m instanceof ArrayBuffer ? m : JSON.stringify(m)); o.last = t => o.got.findLast(m => m.t === t); return o; }
const hello = (more = {}) => ({ t: 'join', v: VERSION, name: 'Raw', circuit: describe(track), ...more });
const enter = async (path, ip, more) => { const o = raw(path, ip); await until(() => o.opened, 'socket open'); o.say(hello(more)); await until(() => o.last('room') || o.end, 'in the room'); return o; };

/** Drives everyone round the ring at their own speed, 40 times a second, and compares what each sees of the others with where they really were. */
function drive(cars, laps) {
  const miss = [], jumps = [], before = new Map(); let on = true;
  const loop = setInterval(() => {
    for (const c of cars) {
      const { net } = c.p, r = net.room; if (!r || r.phase !== 'race') continue; const t = net.time(), T = Math.max(0, (t - r.go) / 1000); c.where = u => c.v * Math.max(0, (u - r.go) / 1000) - 16 - c.grid * 8; const s = c.where(t); net.cars();
      if (!c.quiet) { const done = Math.floor(s / 300); net.send({ ...at(s, c.lat), v: T ? c.v : 0, yaw: 0, steer: .2, brake: 0, lap: Math.max(0, done + 1) }); if (done > c.done && done <= laps) { c.done = done; const over = (s - done * 300) / c.v; net.lap(done, 300 / c.v, over); c.end = t - over * 1000 - r.go; } }
      if (net.time() > r.go + 1000) for (const o of net.cars()) { const q = cars.find(k => k.p.net.room?.me === o.id && !k.quiet); if (!q || o.away || !q.where) continue; const real = at(q.where(net.time() - 110), q.lat); miss.push(Math.hypot(real.x - o.x, real.y - o.y)); const key = `${r.me}>${o.id}`, was = before.get(key); if (was && t > was.t) jumps.push(Math.abs(Math.hypot(o.x - was.x, o.y - was.y) - q.v * (t - was.t) / 1000)); before.set(key, { x: o.x, y: o.y, t }); }
    }
    if (!on) clearInterval(loop);
  }, 25);
  return { miss, jumps, stop() { on = false; } };
}

async function race() {
  const names = ['Ann', '<b>Bob</b> the "Fast"', '  ', 'a very long name indeed', 'Zo\u202Eé', '日本 ドライバー', 'Six', 'Seven'], P = names.map((_, i) => player(`198.51.100.${i}`)), [A] = P, code = await A.net.create(track, names[0]); is(code.length === 5 && [...code].every(ch => LETTERS.includes(ch)), 'code', code);
  for (let i = 1; i < 8; i++) await P[i].net.join(i % 2 ? code.toLowerCase() : code, track, names[i]); await until(() => P.every(p => p.net.room?.players.length === 8), 'eight in the room');
  const list = A.net.room.players.map(p => p.name); is(JSON.stringify(list) === JSON.stringify(['Ann', 'bBob/b the Fast', 'Driver 3', 'a very long name', 'Zoé', '日本 ドライバー', 'Six', 'Seven']), 'names', JSON.stringify(list)); is(P.every(p => p.net.room.host === A.net.room.me), 'one host');
  is(!JSON.stringify(A.net.room).includes('token'), 'no secrets in the list');
  const late = player('198.51.100.20'), why = await late.net.join(code, track, 'Nine').catch(e => e.why); is(why === 'full', 'room full', why);
  const lost = await late.net.join(code, other, 'Nine').catch(e => e); is(lost.why === 'circuit' && lost.circuit.seed === 'ring' && lost.message.length > 10, 'other circuit', lost.why);
  P[1].net.laps(9); P[1].net.start(); A.net.laps(99); A.net.laps(2.5); A.net.laps(3); await until(() => P.every(p => p.net.room.laps === 3), 'laps'); is(A.net.room.phase === 'lobby', 'only the host starts');
  const clocks = P.map(p => p.net.time()); is(Math.max(...clocks) - Math.min(...clocks) < 25, 'clocks agree', clocks.map(c => Math.round(c - clocks[0])));

  for (const p of P.slice(0, 7)) p.net.ready(true); await until(() => A.net.room.players.filter(p => p.ready).length === 7, 'seven ready'); is(A.net.room.phase === 'lobby', 'waits for the last'); P[7].net.ready(true); await until(() => P.every(p => p.seen.start.length === 1), 'start for all');
  const S = P.map(p => p.seen.start[0]); is(new Set(S.map(s => s.go)).size === 1 && new Set(S.map(s => s.lights.join())).size === 1 && S[0].lights.length === 5 && S.every(s => !s.resume), 'same lights for all'); is(S.map(s => s.grid).sort().join() === '0,1,2,3,4,5,6,7', 'grid places'); is(A.net.lights().on === 0 && !A.net.lights().go, 'lights are off at first');
  const cars = P.map((p, i) => ({ p, v: 78 - i * 3, lat: i - 3.5, grid: S[i].grid, done: 0 })), D = drive(cars, 3); await until(() => A.net.lights().on === 3, 'three lights', 9000); await until(() => P.every(p => p.net.lights().go), 'go', 9000);
  await wait(1200); is(P.every(p => p.net.cars().length === 7), 'everyone sees seven cars', P.map(p => p.net.cars().length)); const one = P[2].net.cars()[0]; is(['id', 'name', 'x', 'y', 'z', 'h', 'yaw', 'v', 'steer', 'brake', 'i', 'lat', 'progress', 'lap'].every(k => k in one) && one.name === 'Ann' && Math.abs(one.v - 78) < .1, 'shape of a car', JSON.stringify(one));

  is(P.every(p => p.net.order().map(o => o.name).join() === [...S.keys()].sort((a, b) => cars[b].where(A.net.time()) - cars[a].where(A.net.time())).map(i => A.net.room.players[i].name).join()), 'the running order'); const cut = Date.now(); P[4].cut(); await until(() => A.net.room.players[4].here === false, 'the others see the line drop'); await until(() => P[4].net.status === 'online' && A.net.room.players[4].here, 'and come back'); is(Date.now() - cut < 1500, 'within a moment', Date.now() - cut); is(P[4].seen.start.length === 1 && P[4].seen.left.length === 0, 'goes on without a new start');
  const twin = player('198.51.100.5', P[5].keep); is(twin.net.before === code, 'the tab knows its room'); cars[5].quiet = true; await twin.net.join(code, track, ''); cars[5].p = twin; cars[5].quiet = false; const back = twin.seen.start[0]; is(back?.resume && Math.abs(back.resume.progress - cars[5].where(twin.net.time())) < 60 && back.grid === S[5].grid && twin.net.room.mine.name === '日本 ドライバー', 'reload: same seat, last place', JSON.stringify(back?.resume)); await until(() => P[5].seen.left[0]?.why === 'replaced', 'old tab is told');
  P[7].net.leave(); await until(() => A.net.room.players[7].out, 'a leaver is out'); is(A.net.cars().length === 6, 'and not drawn'); const guest = player('198.51.100.21'); is(await guest.net.join(code, track, 'Guest').catch(e => e.why) === 'full', 'no seat during the race');
  cars[6].quiet = true; P[6].net.on('status', () => {}); P[6].cut(); P[6].net.leave();      // lost for good, without saying so
  const all = [A, P[1], P[2], P[3], P[4], twin]; await until(() => all.every(p => p.seen.results.length === 1), 'results', 25000); D.stop(); const R = A.seen.results[0]; is(all.every(p => JSON.stringify(p.seen.results[0]) === JSON.stringify(R)), 'same results for all');
  is(R.map(r => r.id).slice(0, 6).join() === '1,2,3,4,5,6' && R.length === 8 && R.slice(6).every(r => !r.total), 'finish order', JSON.stringify(R)); is(R.slice(0, 6).every((r, i) => Math.abs(r.total - cars[i].end) < 60 && Math.abs(r.best - 300 / cars[i].v * 1000) < 2), 'times', JSON.stringify(R.map((r, i) => [r.total, Math.round(cars[i].end)]))); is(A.seen.lap.filter(l => l.id === 2).map(l => l.lap).join() === '1,2,3' && A.seen.lap.some(l => l.id === 5 && l.total), 'lap news');
  const q = (a, f) => a.sort((x, y) => x - y)[Math.floor(a.length * f)]; console.log(`others drawn ${q(D.miss, .5).toFixed(2)} m off in the middle, ${q(D.miss, .99).toFixed(2)} m in the worst 1 %; steps uneven by ${q(D.jumps, .5).toFixed(2)} m, ${q(D.jumps, .99).toFixed(2)} m in the worst 1 % (${D.miss.length} looks)`); is(q(D.miss, .5) < .3 && q(D.miss, .99) < 3, 'remote cars are where they should be');

  await until(() => A.net.room.phase === 'done', 'done'); P[1].net.again(); await wait(150); is(A.net.room.phase === 'done', 'only the host goes on'); A.net.again(); await until(() => all.every(p => p.net.room.phase === 'lobby'), 'back in the lobby'); is(await guest.net.join(code, track, 'Guest') === code, 'now there is a seat');
  A.net.leave(); await until(() => P[1].net.room.host === P[1].net.room.me, 'the next one is host'); P[1].net.start(); await until(() => guest.seen.start.length === 1 && twin.seen.start.length === 2, 'second race'); is(twin.seen.start[1].grid === 0 && P[1].seen.start[1].grid === 4 && guest.seen.start[0].grid === 5, 'last winner behind, newcomer at the back', [twin.seen.start[1].grid, P[1].seen.start[1].grid, guest.seen.start[0].grid].join());
  for (const p of [P[1], P[2], P[3], P[4], twin, guest]) p.net.leave(); await wait(300); is(await late.net.join(code, track, 'x').catch(e => e.why) === 'gone', 'the room is gone when empty');
}

async function doors() {
  for (const o of ['https://evil.example', '', 'null', 'https://unknown-racer.pages.dev.evil.example', 'http://unknown-racer.pages.dev', 'https://x.unknown-racer.pages.dev', 'http://localhost.evil.example']) { const s = raw('/rooms/new', '203.0.113.1', o); await s.closed; is(!s.opened, `origin ${o}`); }
  for (const o of ['https://unknown-racer.pages.dev', 'https://unknown.ieb.app', 'http://127.0.0.1:5000']) { const s = raw('/rooms/new', '203.0.113.2', o); is(await until(() => s.opened, `origin ${o}`), o); s.w.close(); }
  for (const p of ['/rooms/BCDFG', '/rooms/AAAAA', '/rooms/BCD']) is(await raw(p, '203.0.113.3').closed === 'gone', p); for (const p of ['/', '/rooms/new']) { const a = await fetch(`http://127.0.0.1:${PORT}${p}`, { headers: { origin: HOME } }); is(a.status === (p === '/' ? 200 : 426), `plain request ${p}`, a.status); }
  const mine = []; for (let i = 0; i < 10; i++) mine.push(await enter('/rooms/new', '2001:db8:1:2::' + i)); is(mine.every(m => m.last('hello')), 'ten rooms from one address'); is(await raw('/rooms/new', '2001:db8:1:2:9:9:9:9').closed === 'many', 'not eleven'); mine[0].say({ t: 'leave' }); await mine[0].closed; await wait(200); const again = await enter('/rooms/new', '2001:db8:1:2::1'); is(again.last('hello'), 'one closed, one more allowed'); for (const m of [...mine.slice(1), again]) if (!m.end) m.say({ t: 'leave' });
  let busy = 0; for (let i = 0; i < 70; i++) busy += await raw('/rooms/BCDFG', '203.0.113.4').closed === 'busy'; is(busy >= 5 && busy <= 20, 'tries per minute', busy);
}

async function rubbish() {
  const ip = i => `192.0.2.${i}`, big = 'x'.repeat(3000); let i = 1; const bare = async (m, more) => { const s = raw('/rooms/new', ip(i++)); await until(() => s.opened, 'open'); if (more !== undefined) { s.say(hello()); await until(() => s.last('room'), 'joined'); } s.say(m); return Promise.race([s.closed, wait(1500).then(() => 'still open')]); };
  for (const [name, m] of [['no JSON', 'hello'], ['null', 'null'], ['a number', '5'], ['a list', '[]'], ['unknown', { t: 'constructor' }], ['too long', big], ['a megabyte', 'y'.repeat(1 << 20)], ['short binary', new ArrayBuffer(5)], ['long binary', new ArrayBuffer(70000)]]) { is(await bare(m) === 'bad', `${name} before joining`); is(await bare(m, 1) === 'bad', `${name} after joining`); }
  is(await bare(new ArrayBuffer(FRAME)) === 'bad', 'a car before joining'); is(await bare({ t: 'start' }) === 'bad', 'start before joining'); is(await bare(hello({ v: 0 })) === 'version', 'old page');
  for (const [k, v] of [['id', '<script>'], ['id', ['aaaaaaaaaaa']], ['n', 1e9], ['length', 'long'], ['length', null], ['box', [0, 0, 0, 0]], ['box', 'box']]) is(await bare(hello({ circuit: { ...describe(track), [k]: v } })) === 'bad', `circuit ${k}`, v); is(await bare(hello({ circuit: null })) === 'bad', 'no circuit');
  { const s = await enter('/rooms/new', ip(60)); s.say({ t: 'ping', c: '<img>' }); s.say({ t: 'ping', c: 7 }); s.say('?'); await until(() => s.got.includes('!'), 'ping'); await until(() => s.last('pong'), 'pong'); is(s.got.filter(m => m.t === 'pong').length === 1 && s.last('pong').c === 7 && !JSON.stringify(s.got).includes('img'), 'nothing unchecked comes back'); for (let k = 0; k < 80 && !s.end; k++) s.say({ t: 'ready', on: k % 2 }); is(await s.closed === 'fast', 'flood of words'); }
  { const s = await enter('/rooms/new', ip(61), { circuit: { ...describe(track), seed: '<img src=x>' } }), t = await enter(`/rooms/${s.last('hello').code}`, ip(62), { circuit: describe(other) }); is(t.last('no')?.why === 'circuit' && t.last('no').circuit.seed === '', 'a strange seed is not passed on', JSON.stringify(t.last('no'))); }

  // states that cannot be, sent into a running race
  const a = await enter('/rooms/new', ip(63)), code = a.last('hello').code, b = await enter(`/rooms/${code}`, ip(64)); a.say({ t: 'start' }); await until(() => b.last('room').phase === 'race', 'race'); const r = b.last('room'), now = () => Date.now() - a.born, ok = { ...at(0), v: 50, lap: 1 };
  const put = async (car, t = now()) => { const n = b.frames.length; await wait(70); a.say(pack(car, t)); await wait(70); return b.frames.length - n; }; const clean = await put(ok, now()); is(clean === 1 && b.frames[0].id === 1, 'a good state arrives', clean); is(!a.frames.length, 'not back to the sender');
  for (const [name, car, t] of [['outside the map', { ...ok, x: 9000 }], ['under the ground', { ...ok, z: -320 }], ['too fast', { ...ok, v: 200 }], ['off the list', { ...ok, i: 75 }], ['far from the road', { ...ok, lat: 200 }], ['laps ahead', { ...ok, progress: 90000 }], ['a jump', { ...ok, x: -ok.x - 60, y: 90 }], ['tomorrow', ok, now() + 60000], ['yesterday', ok, 1]]) is(await put(car, t) === 0, name);
  { const m = pack({ ...at(6), v: 50, lap: 1 }, now()); new Uint8Array(m)[1] = 2; const n = b.frames.length; a.say(m); await wait(100); is(b.frames.length === n + 1 && b.frames.at(-1).id === 1, 'nobody can pose as another'); }
  a.say({ t: 'lap', n: 1, at: now(), time: 1000 }); a.say({ t: 'lap', n: 3, at: 'x', time: {} }); await wait(200); is(b.last('room').players[0].lap === 0, 'no lap before the start'); await until(() => now() > r.go + 3200, 'race under way', 15000); a.say({ t: 'lap', n: 1, at: 0, time: 5 }); await until(() => b.last('room').players[0].lap === 1, 'a lap'); is(b.last('room').players[0].best === 0, 'an impossible time does not count'); a.say({ t: 'lap', n: 2, at: now(), time: 0 }); a.say({ t: 'lap', n: 1, at: now(), time: 0 }); await wait(150); is(b.last('room').players[0].lap === 1, 'no second lap at once');
  { const frame = pack(ok, now()); for (let k = 0; k < 600; k++) if (!a.end) a.say(frame.slice()); is(await Promise.race([a.closed, wait(3000)]) === 'fast', 'flood of states'); } b.say({ t: 'leave' }); await b.closed;
}

/** The slow ones, side by side: nobody joins, everybody lost, asleep, a finisher waiting for someone lost, and a restart of the server. */
async function patience() {
  const mute = raw('/rooms/new', '192.0.2.200'), t0 = Date.now(); const drop = (async () => { const s = await enter('/rooms/new', '192.0.2.201'), code = s.last('hello').code; s.w.close(); await wait(3000); const back = await enter(`/rooms/${code}`, '192.0.2.201', { token: s.last('hello').token }); is(back.last('hello')?.you === 1, 'a lone player may come back'); back.w.close(); await wait(8000); is(await raw(`/rooms/${code}`, '192.0.2.201').closed === 'gone', 'a room nobody returns to is gone'); })();
  const nap = (async () => { const a = await enter('/rooms/new', '192.0.2.202'), b = await enter(`/rooms/${a.last('hello').code}`, '192.0.2.203'); await wait(14000); a.say({ t: 'laps', n: 7 }); await until(() => b.last('room').laps === 7, 'a room that slept goes on'); a.say({ t: 'leave' }); b.say({ t: 'leave' }); })();
  const lone = (async () => { const a = await enter('/rooms/new', '192.0.2.204'), b = await enter(`/rooms/${a.last('hello').code}`, '192.0.2.205'); a.say({ t: 'laps', n: 1 }); a.say({ t: 'start' }); await until(() => a.last('room').phase === 'race', 'race'); const { go } = a.last('room'), now = () => Date.now() - a.born; await until(() => now() > go + 2900, 'time for a lap', 15000); b.w.close(); a.say({ t: 'lap', n: 1, at: now(), time: 2800 }); const t = Date.now(); await until(() => a.last('room').phase === 'done', 'result without the lost one', 6000); is(Date.now() - t > 1000 && Date.now() - t < 4000 && a.last('room').results.map(r => !!r.total).join() === 'true,false', 'a short wait for the lost', Date.now() - t); a.say({ t: 'leave' }); })();
  is(await mute.closed === 'bad' && Date.now() - t0 > 8000, 'who never joins is shown out'); await Promise.all([drop, nap, lone]);
  const A = player('192.0.2.210'), B = player('192.0.2.211'), code = await A.net.create(track, 'Ann'); await B.net.join(code, track, 'Bob'); A.net.laps(4); await until(() => B.net.room.laps === 4, 'laps'); await halt(); await until(() => A.net.status === 'retrying' && B.net.status === 'retrying', 'both notice'); await serve();
  await until(() => A.net.status === 'online' && B.net.status === 'online' && B.net.room.players.every(p => p.here), 'both are back after a restart', 12000); is(B.net.room.laps === 4 && B.net.room.me === 2 && B.net.room.code === code && !A.seen.left.length, 'the room survived'); A.net.leave(); B.net.leave();
}

try { await serve(); await race(); console.log('race done'); await doors(); await rubbish(); console.log('rubbish done'); await patience(); } catch (e) { bad++; console.log('FAIL', e.stack); }
await halt(); rmSync(state, { recursive: true, force: true }); const plain = log.replace(/\x1b\[[0-9;]*m/g, ''), errors = plain.split('\n').filter(l => /error/i.test(l) && !/Network connection lost/.test(l));      // wrangler's own proxy says that after every closed socket
if (errors.length) { bad++; console.log('FAIL errors in the server log', errors.slice(0, 5)); } console.log(`${good} checks passed, ${bad} failed`); process.exit(bad ? 1 : 0);
