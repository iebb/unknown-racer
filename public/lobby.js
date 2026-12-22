// The panel for races with real people: make or join a room, pass the link on, get ready, start, see the result. It draws into the
// element it is given, talks to the server through net.js and to the app through these callbacks only. Needs lobby.css.
//
//   import { createNet } from './net.js'; import { createLobby } from './lobby.js';
//   const net = createNet(), lobby = createLobby({ root, net, circuit: () => C, onStart, onEnd, onLeave, onCircuit });
//     root                     an empty element directly in <body>; the lobby shows and hides it
//     circuit                  the circuit on screen, or a function that returns it
//     link                     optional function returning the full address of that circuit; without it the address bar is used
//     onStart(start)           lights in 3.5 s. `start` is described in net.js. The panel has hidden itself: go to the grid
//     onEnd(results)           the race is over and the panel is back with the finishing order: stop driving when it suits
//     onLeave({ why, message })   not in a room any more. why 'you' = left on purpose; anything else is explained in the panel
//     onCircuit(settings, code)   the room races on another circuit { seed, corners, world, land }: build it, then call lobby.open(code).
//                              Without this callback the page is loaded again with that circuit
//   lobby.open(code)           show the panel. Pass the `room` value of the address, if there is one: it then offers to join that room.
//                              After a reload in the middle of a race it goes straight back in; test `net.before` to know when to call it
//   lobby.close()              hide it; the room stays
// Before showing another circuit while net.room is set, and when the driver gives up in a race, call net.leave().
import { cleanName, describe, LETTERS, MOST_LAPS } from './net.js';

const make = (tag, props = {}, ...kids) => { const e = document.createElement(tag); for (const [k, v] of Object.entries(props)) k.startsWith('aria-') || k === 'role' ? e.setAttribute(k, v) : (e[k] = v); e.append(...kids); return e; };
const button = (text, cls, onclick) => make('button', { type: 'button', className: cls, textContent: text, onclick });
export const lapTime = ms => `${Math.floor(ms / 60000)}:${(ms % 60000 / 1000).toFixed(2).padStart(5, '0')}`;

export function createLobby({ root, net, circuit, link = () => location.href, onStart = () => {}, onEnd = () => {}, onLeave = () => {}, onCircuit }) {
  const C = () => (typeof circuit === 'function' ? circuit() : circuit); let invited = '', busy = false, trouble = null, copied = 0, wish = 0, wished = 0;
  const address = (code, c) => { const u = new URL(c ? location.pathname : link(), location.href); if (c) { u.search = new URLSearchParams({ seed: c.seed, corners: c.corners }); if (c.world !== 'mixed') u.searchParams.set('world', c.world); if (c.land !== 'any') u.searchParams.set('land', c.land); } u.searchParams.set('room', code); return u.href; };

  // ---- outside a room
  const name = make('input', { type: 'text', maxLength: 16, autocomplete: 'off', spellcheck: false, placeholder: 'Shown to the others' }), codeIn = make('input', { type: 'text', maxLength: 5, autocomplete: 'off', autocapitalize: 'characters', spellcheck: false, className: 'code', 'aria-label': 'Room code' });
  const go = make('button', { type: 'submit', className: 'hot' }), other = button('Make a new room', 'plain', () => { invited = ''; trouble = null; draw(); }), byCode = make('button', { type: 'submit', className: 'plain', textContent: 'Join' });
  const first = make('form', { onsubmit: e => { e.preventDefault(); enter(invited); } }, make('label', {}, 'Your name', name), go, other), second = make('form', { className: 'by' }, make('span', { textContent: 'Got a code?' }), codeIn, byCode);
  codeIn.oninput = () => { const v = codeIn.value.toUpperCase().replace(/[^A-Z]/g, ''); if (v !== codeIn.value) codeIn.value = v; };
  second.onsubmit = e => { e.preventDefault(); const v = codeIn.value; if (v.length === 5 && [...v].every(ch => LETTERS.includes(ch))) enter(v); else { trouble = { message: 'A code has five letters, like BKTRW.' }; draw(); } };
  const door = make('div', { className: 'door' }, first, second, make('p', { className: 'fine', textContent: 'Up to eight people, each on their own device. Names are only kept while the room is open.' }));

  // ---- inside
  const code = make('b', {}), copy = button('Copy invitation link', 'plain', share), bar = make('div', { className: 'invite' }, make('span', {}, 'Room', code), copy), url = make('input', { type: 'text', readOnly: true, hidden: true, 'aria-label': 'Invitation link', onfocus: () => url.select() });
  const list = make('ol'), note = make('p', { className: 'note' }), less = button('−', 'step', () => step(-1)), more = button('+', 'step', () => step(1)), laps = make('output'), length = make('div', { className: 'laps' }, make('span', { textContent: 'Laps' }), less, laps, more);
  less.setAttribute('aria-label', 'Fewer laps'); more.setAttribute('aria-label', 'More laps');
  const ready = button('', 'hot', () => net.ready(!net.room.mine.ready)), start = button('Start now', 'plain', () => net.start()), again = button('Race again', 'hot', () => net.again()), leave = button('Leave room', 'plain', () => net.leave());
  const inside = make('div', { className: 'inside' }, bar, url, list, length, note, make('div', { className: 'acts' }, ready, again, start, leave));

  const title = make('h2'), x = button('×', 'x', () => close()), line = make('p', { className: 'trouble', role: 'status' }), fix = button('', 'hot', () => fix.act()); x.setAttribute('aria-label', 'Close');
  root.classList.add('lobby'); root.setAttribute('role', 'region'); root.setAttribute('aria-label', 'Race with friends'); root.hidden = true; root.replaceChildren(make('header', {}, title, x), line, fix, door, inside);

  async function enter(id, quiet) {
    if (busy || !C()) return; busy = true; trouble = null; draw(); if (id) invited = id;
    try { id ? await net.join(id, C(), cleanName(name.value)) : await net.create(C(), cleanName(name.value)); codeIn.value = ''; } catch (e) { trouble = quiet ? null : e; if (e.why === 'gone') invited = ''; } busy = false; draw();
  }
  async function share() {
    const text = address(net.room.code); let ok = true; try { await navigator.clipboard.writeText(text); } catch { ok = false; } url.hidden = ok; url.value = text; if (!ok) { url.focus(); url.select(); }      // no clipboard: show the link to copy by hand
    copy.textContent = ok ? 'Copied' : 'Copy the link below'; clearTimeout(copied); copied = setTimeout(() => { copy.textContent = 'Copy invitation link'; }, 2500);
  }

  function step(d) { wish = Math.max(1, Math.min(MOST_LAPS, (wish || net.room.laps) + d)); net.laps(wish); clearTimeout(wished); wished = setTimeout(() => { wish = 0; draw(); }, 1500); draw(); }      // several quick presses count, also on a slow line

  // ---- drawing
  const who = p => (p.id === net.room.me ? `${p.name} (you)` : p.name), row = (cls, mark, p, small, right) => { const li = make('li', { className: cls }, make('i', { textContent: mark, 'aria-hidden': 'true' }), make('b', { textContent: who(p) }), make('small', { textContent: small })); if (right) li.append(make('span', { textContent: right })); return li; };
  const seconds = ms => `${Math.max(0, Math.ceil(ms / 1000))} s`;
  function rows(r) {
    if (r.phase === 'done') { const best = r.results[0]?.total; return r.results.map(p => row(p.id === r.me ? 'me' : '', p.place, p, p.best ? `Best lap ${lapTime(p.best)}` : 'No timed lap', !p.total ? 'Not finished' : p.place === 1 ? lapTime(p.total) : `+${((p.total - best) / 1000).toFixed(2)}`)); }
    if (r.phase === 'race') return [...net.order(), ...r.players.filter(p => !p.racing)].map((p, i) => row(p.id === r.me ? 'me' : '', p.racing ? i + 1 : '', p, !p.racing ? 'In the next race' : p.out ? 'Gave up' : !p.here ? 'Connection lost' : p.total ? 'Finished' : `Lap ${Math.min(p.lap + 1, r.laps)} of ${r.laps}`, p.total ? lapTime(p.total) : ''));
    return r.players.map(p => row(`${p.ready ? 'ok' : ''} ${p.here ? '' : 'away'}`, p.ready ? '✓' : '', p, !p.here ? 'Connection lost' : p.ready ? 'Ready' : 'Not ready yet', p.id === r.host ? 'Host' : ''));
  }
  function words(r) {
    if (net.status === 'retrying') return 'Connection lost. Trying again…'; const boss = r.players.find(p => p.id === r.host)?.name || 'the host', left = r.closeAt - net.time();
    if (r.phase === 'race') return r.closeAt ? `The race closes in ${seconds(left)}.` : r.mine.racing ? '' : 'A race is on. You are in the next one.'; if (r.phase === 'done') return r.host === r.me ? '' : `${boss} can start the next race.`;
    return r.players.filter(p => p.here).length < 2 ? 'Send the link to a friend. The race starts when everyone is ready.' : r.host === r.me ? 'The race starts when everyone is ready, or when you press Start now.' : `The race starts when everyone is ready, or when ${boss} starts it.`;
  }
  function draw() {
    const r = net.room, host = r && r.host === r.me, t = trouble; door.hidden = !!r; inside.hidden = !r; line.textContent = r ? '' : t?.message || ''; line.hidden = !line.textContent; fix.hidden = true;
    if (!r) {
      title.textContent = invited ? 'Join the race' : 'Race with friends'; go.textContent = busy ? 'Connecting…' : invited ? `Join room ${invited}` : 'Make a room'; for (const b of [go, other, byCode]) b.disabled = busy; other.hidden = !invited; second.hidden = !!invited;
      if (t?.why === 'circuit' && t.circuit) {      // another circuit: offer to go there. The same settings but another road: this page is older or newer than theirs
        const k = t.circuit, mine = describe(C()), same = ['seed', 'corners', 'world', 'land'].every(q => mine[q] === k[q]); if (same) line.textContent = 'Your page is a different version from theirs. Reload it and join again.'; else if (!k.seed) line.textContent = 'That room races on another circuit. Ask for the invitation link.';
        if (same || k.seed) { fix.hidden = false; fix.textContent = same ? 'Reload' : 'Go to that circuit'; fix.act = () => { trouble = null; if (same) location.reload(); else if (onCircuit) { draw(); onCircuit(k, invited); } else location.assign(address(invited, k)); }; go.hidden = true; } else go.hidden = false;
      } else go.hidden = false; return;
    }
    const lobby = r.phase === 'lobby', win = r.results[0]; title.textContent = lobby ? 'Race with friends' : r.phase === 'race' ? 'Race under way' : !win?.total ? 'Nobody finished' : win.id === r.me ? 'You win' : `${win.name} wins`;
    code.textContent = r.code; bar.hidden = r.phase === 'race'; if (bar.hidden) url.hidden = true; list.replaceChildren(...rows(r)); length.hidden = r.phase !== 'lobby'; less.hidden = more.hidden = !host; const n = wish || r.laps; less.disabled = n <= 1; more.disabled = n >= MOST_LAPS; laps.textContent = n;
    ready.hidden = start.hidden = !lobby; ready.textContent = r.mine.ready ? 'You are ready' : 'I am ready'; ready.classList.toggle('on', r.mine.ready); ready.setAttribute('aria-pressed', r.mine.ready); ready.title = r.mine.ready ? 'Press again to take it back' : ''; start.hidden ||= !host; start.disabled = r.players.filter(p => p.here).length < 2; again.hidden = r.phase !== 'done' || !host; ready.disabled = again.disabled = false; if (net.status !== 'online') for (const b of [ready, start, again, less, more]) b.disabled = true; tick();
  }
  function tick() { if (net.room) { if (net.room.phase === 'race') list.replaceChildren(...rows(net.room)); const s = words(net.room); if (note.textContent !== s) note.textContent = s; note.hidden = !s; } }
  setInterval(() => { if (!root.hidden) tick(); }, 500);

  function open(id = '') { const c = String(id || '').toUpperCase(); if (c && !net.room) invited = c.replace(/[^A-Z]/g, '').slice(0, 5); root.hidden = false; const old = net.before; if (old && (!c || c === old)) enter(old, true); else draw(); }
  function close() { root.hidden = true; }
  net.on('room', () => { trouble = null; draw(); }); net.on('status', () => { if (net.room) draw(); });
  net.on('start', s => { close(); onStart(s); }); net.on('results', r => { root.hidden = false; draw(); onEnd(r); });
  net.on('left', e => { url.hidden = true; if (busy) return; invited = ''; trouble = e.why === 'you' ? null : e; if (trouble) root.hidden = false; draw(); onLeave(e); });
  addEventListener('online', () => net.wake()); document.addEventListener('visibilitychange', () => { if (!document.hidden) net.wake(); });
  draw(); return { open, close };
}
