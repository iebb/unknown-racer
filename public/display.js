// What the driver reads: the turn ahead, the order of a race, gaps and the result. Only fills in elements; main.js decides when.
const $ = id => document.getElementById(id), esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
export const put = (el, t) => { if (el.textContent !== t) el.textContent = t; };
export const clock = (t, d = 1) => `${Math.floor(t / 60)}:${(t % 60).toFixed(d).padStart(3 + d, '0')}`;
const css = hex => '#' + (hex ?? 0x6b7a74).toString(16).padStart(6, '0'), last = n => String(n || '').trim().split(/\s+/).at(-1), nth = n => n + (n % 100 > 10 && n % 100 < 14 ? 'th' : ['th', 'st', 'nd', 'rd'][n % 10] || 'th');
export { nth };

/** An arrow that bends as much as the road does; a chicane flicks one way and back. Positive angles go left. */
export function arrow(ang, chicane) {
  const s = Math.sign(ang) || 1, a = Math.max(.25, Math.min(2.75, Math.abs(ang))), x0 = 16 + s * 5 * Math.min(1, a / 1.4), head = (x, y, h) => { const p = q => `${(x + Math.sin(h + q) * 7.5).toFixed(1)} ${(y - Math.cos(h + q) * 7.5).toFixed(1)}`; return `M${p(2.45)}L${x.toFixed(1)} ${y.toFixed(1)}L${p(-2.45)}`; }; let d;
  if (chicane) d = `M${16 + s * 5} 28V21Q${16 + s * 5} 16 16 16T${16 - s * 5} 11V5` + head(16 - s * 5, 4.5, 0);
  else { let x = x0, y = 27, h = 0; d = `M${x.toFixed(1)} ${y}`; y = 17; d += `V${y}`; const n = 10, r = a > 1.9 ? 4.4 : 6.5; for (let i = 0; i < n; i++) { h -= s * a / n; const l = r * a / n; x += Math.sin(h) * l; y -= Math.cos(h) * l; d += `L${x.toFixed(1)} ${y.toFixed(1)}`; } const l = a > 1.9 ? 7 : 6.5; x += Math.sin(h) * l; y -= Math.cos(h) * l; d += `L${x.toFixed(1)} ${y.toFixed(1)}` + head(x, y, h); }
  return `<svg viewBox="0 0 32 32" aria-hidden="true"><path d="${d}" fill="none" stroke="currentColor" stroke-width="3.4" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
}

const LED = 12; { const el = $('revs'); for (let i = 0; i < LED; i++) el.append(document.createElement('i')); } let lit = -1;
export function revs(rpm) { const n = Math.round(Math.max(0, Math.min(1, (rpm - .5) / .47)) * LED); if (n === lit) return; lit = n; [...$('revs').children].forEach((e, i) => e.classList.toggle('on', i < n)); }

/** Order of the race: everybody when there is room, else the leader and the cars around the player. Gaps are to the leader. */
export function tower(race, rows) {
  const list = race.order(), me = list.findIndex(q => q.self), n = list.length; let pick = list.map((_, i) => i); if (n > rows) { if (rows <= 3) { const a = Math.max(0, Math.min(n - rows, me - 1)); pick = pick.slice(a, a + rows); } else { const a = Math.max(1, Math.min(n - rows + 1, me - Math.floor((rows - 1) / 2))); pick = [0, ...pick.slice(a, a + rows - 1)]; } }
  const near = rows <= 3, mine = list[me], still = race.state === 'lights'; const text = pick.map(i => { const q = list[i], gap = still ? '' : q.car.parked || q.car.pit ? 'Pits' : q.done && !near ? 'Done' : near ? (i === me || !mine ? '' : (i < me ? '-' : '+') + (i < me ? race.gap(q, mine) : race.gap(mine, q)).toFixed(1)) : i ? '+' + race.gap(list[0], q).toFixed(1) : 'Leader'; return `<li${q.self ? ' class="me"' : ''}${i && !pick.includes(i - 1) && i === pick[1] ? ' data-cut' : ''}><b>${i + 1}</b><i style="background:${css(q.car.look?.a)}"></i><span>${esc(last(q.car.name))}</span><em>${gap}</em></li>`; }).join(''); const el = $('tower'); if (el.dataset.was !== text) { el.dataset.was = text; el.innerHTML = text; }
  return { list, me };
}
export function gaps(race, list, me) {
  const mine = list[me], still = race.state === 'lights', a = list[me - 1], b = list[me + 1], lapped = (x, y) => { const k = race.behind(x, y); return k > 0 ? `+${k} lap${k > 1 ? 's' : ''}` : null; };
  put($('gAheadName'), a ? last(a.car.name) : 'Nobody'); put($('gAhead'), a && !still ? lapped(a, mine) || race.gap(a, mine).toFixed(2) : ''); put($('gBehindName'), b ? last(b.car.name) : 'Nobody'); put($('gBehind'), b && !still ? lapped(mine, b) || race.gap(mine, b).toFixed(2) : '');
}
export function result(race) {
  const list = race.order(), me = list.findIndex(q => q.self), mine = list[me], first = list[0], best = Math.min(...list.map(q => q.best || 1e9)), total = q => q.time + q.penalty;
  put($('resHead'), !mine ? 'Result' : me ? `You finished ${nth(me + 1)}` : 'You won'); const from = mine ? mine.grid - me - 1 : 0; put($('resSub'), !mine ? '' : [`Started ${nth(mine.grid)}${from > 0 ? `, gained ${from}` : from < 0 ? `, lost ${-from}` : ''}.`, mine.penalty ? `${mine.penalty} s added: ${mine.why.toLowerCase()}.` : '', list.some(q => !q.done) ? 'Some cars are still racing.' : ''].filter(Boolean).join(' '));
  const text = list.map((q, i) => `<tr${q.self ? ' class="me"' : ''}><td>${i + 1}</td><td><i style="background:${css(q.car.look?.a)}"></i>${esc(q.car.name)}</td><td>${!q.done ? 'Racing' : !i ? clock(total(q), 2) : q.laps.length < first.laps.length ? `+${first.laps.length - q.laps.length} lap${first.laps.length - q.laps.length > 1 ? 's' : ''}` : '+' + (total(q) - total(first)).toFixed(2)}</td><td${q.best && q.best === best ? ' class="fastest"' : ''}>${q.best ? clock(q.best, 2) : ''}</td><td class="wide">${q.stops || ''}</td></tr>`).join(''); const el = $('resRows'); if (el.dataset.was !== text) { el.dataset.was = text; el.innerHTML = text; }
}
