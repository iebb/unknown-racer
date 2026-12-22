// What the driver reads: revs, the order of a race, gaps and the result. Only fills in elements; main.js decides when.
import { figures } from './figures.js';
const $ = id => document.getElementById(id), esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
export const put = (el, t) => { if (el.textContent !== t) el.textContent = t; };
export const clock = (t, d = 1) => `${Math.floor(t / 60)}:${(t % 60).toFixed(d).padStart(3 + d, '0')}`;
const css = hex => '#' + (hex ?? 0x6b7a74).toString(16).padStart(6, '0'), last = n => String(n || '').trim().split(/\s+/).at(-1), nth = n => n + (n % 100 > 10 && n % 100 < 14 ? 'th' : ['th', 'st', 'nd', 'rd'][n % 10] || 'th');
export { nth };
/** Figures inside a table that is written as a whole: the same equal slots as figures(). */
const fig = t => `<span class="fig">${[...String(t)].map(ch => `<x-d${/\d/.test(ch) ? '' : ' class="w"'}>${ch}</x-d>`).join('')}</span>`;

const LED = 12; { const el = $('revs'); for (let i = 0; i < LED; i++) el.append(document.createElement('i')); } let lit = -1;
export function revs(rpm) { const n = Math.round(Math.max(0, Math.min(1, (rpm - .5) / .47)) * LED); if (n === lit) return; lit = n; [...$('revs').children].forEach((e, i) => e.classList.toggle('on', i < n)); }

/** Order of the race: everybody when there is room, else the leader and the cars around the player. Gaps are to the leader. */
export function tower(race, rows) {
  const list = race.order(), me = list.findIndex(q => q.self), n = list.length; let pick = list.map((_, i) => i); if (n > rows) { if (rows <= 3) { const a = Math.max(0, Math.min(n - rows, me - 1)); pick = pick.slice(a, a + rows); } else { const a = Math.max(1, Math.min(n - rows + 1, me - Math.floor((rows - 1) / 2))); pick = [0, ...pick.slice(a, a + rows - 1)]; } }
  const near = rows <= 3, mine = list[me], still = race.state === 'lights'; let far = 0; const behind = near ? [] : list.map((q, i) => (far = i ? Math.max(far, race.gap(list[0], q)) : 0));      // measured where each car last passed a mark, so two neighbours can differ by a tenth the wrong way
  const text = pick.map(i => { const q = list[i], gap = q.out ? 'Out' : still ? '' : q.car.parked || q.car.pit ? 'Pits' : q.done && !near ? 'Done' : near ? (i === me || !mine ? '' : (i < me ? '-' : '+') + (i < me ? race.gap(q, mine) : race.gap(mine, q)).toFixed(1)) : i ? '+' + behind[i].toFixed(1) : 'Leader'; return `<li${q.self ? ' class="me"' : q.out ? ' class="gone"' : ''}${i && !pick.includes(i - 1) && i === pick[1] ? ' data-cut' : ''}><b>${fig(i + 1)}</b><i style="background:${css(q.car.look?.a)}"></i><span>${esc(last(q.car.name))}</span><em>${/\d/.test(gap) ? fig(gap) : gap}</em></li>`; }).join(''); const el = $('tower'); if (el.dataset.was !== text) { el.dataset.was = text; el.innerHTML = text; }
  return { list, me };
}
export function gaps(race, list, me) {
  const mine = list[me], still = race.state === 'lights', a = list[me - 1], b = list[me + 1], lapped = (x, y) => { const k = race.behind(x, y); return k > 0 ? `+${k} lap${k > 1 ? 's' : ''}` : null; };
  put($('gAheadName'), a ? last(a.car.name) : 'Nobody'); figures($('gAhead'), a && !still ? lapped(a, mine) || race.gap(a, mine).toFixed(2) : ''); put($('gBehindName'), b ? last(b.car.name) : 'Nobody'); figures($('gBehind'), b && !still ? lapped(mine, b) || race.gap(mine, b).toFixed(2) : '');
}
export function result(race) {
  const list = race.order(), me = list.findIndex(q => q.self), mine = list[me], first = list[0], best = Math.min(...list.map(q => q.best || 1e9)), total = q => q.time + q.penalty;
  put($('resHead'), !mine ? 'Result' : mine.out ? 'Out of the race' : me ? `You finished ${nth(me + 1)}` : 'You won'); const from = mine ? mine.grid - me - 1 : 0; put($('resSub'), !mine ? '' : mine.out ? `You got ${mine.laps.length} of ${race.laps} laps done.` : [`Started ${nth(mine.grid)}${from > 0 ? `, gained ${from}` : from < 0 ? `, lost ${-from}` : ''}.`, mine.served ? `${mine.served} s served in the pits.` : '', mine.penalty ? `${mine.penalty} s added: ${mine.why.toLowerCase()}.` : '', list.some(q => !q.done && !q.out) ? 'Some cars are still racing.' : ''].filter(Boolean).join(' '));
  const text = list.map((q, i) => `<tr${q.self ? ' class="me"' : ''}><td>${fig(i + 1)}</td><td><i style="background:${css(q.car.look?.a)}"></i>${esc(q.car.name)}</td><td>${q.out ? (q.car.out === 'crash' ? 'Crashed' : 'Broke down') : !q.done ? 'Racing' : !i ? fig(clock(total(q), 2)) : q.laps.length < first.laps.length ? `+${first.laps.length - q.laps.length} lap${first.laps.length - q.laps.length > 1 ? 's' : ''}` : fig('+' + (total(q) - total(first)).toFixed(2))}</td><td${q.best && q.best === best ? ' class="fastest"' : ''}>${q.best ? fig(clock(q.best, 2)) : ''}</td><td class="wide">${q.stops ? fig(q.stops) : ''}</td></tr>`).join(''); const el = $('resRows'); if (el.dataset.was !== text) { el.dataset.was = text; el.innerHTML = text; }
}

/** The strip under the next corner: what race control says. */
const FLAGS = { yellow: 'Yellow flag', vsc: 'Virtual safety car', sc: 'Safety car', in: 'Safety car in this lap' };
export function flag(race, car) {
  const el = $('flag'), K = race?.control, on = K && K.phase !== 'green', green = K && !on && K.since < 4 && race.greens > 0; el.hidden = !on && !green; if (el.hidden) return; const w = on && !race.me?.out ? K.wrecks.reduce((m, q) => { const d = ((q.q.car.progress - car.progress) % race.length + race.length) % race.length; return Math.min(m, d); }, 1e9) : 1e9;
  el.className = green ? 'green' : K.owes() || K.fast ? 'warn' : ''; put(el, green ? 'Green flag' : K.owes() ? 'Give the place back' : K.fast ? 'Slow down' : w < 400 ? `Stopped car, ${Math.max(10, Math.round(w / 10) * 10)} m` : FLAGS[K.phase]);
}
