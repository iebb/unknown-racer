// What the driver reads about stops and penalties: a big timer while the car stands in its box, a penalty running down below it, and a note as long
// as a penalty is open. It makes its own elements; main.js calls update() once per frame, never while the game is paused.
import { figures } from './figures.js';
const $ = id => document.getElementById(id), make = (tag, id, into, html) => { const e = document.createElement(tag); e.id = id; e.hidden = true; e.innerHTML = html; $(into).append(e); return e; };

export function createPitHud() {
  const box = make('div', 'stop', 'ahead', '<b></b><p>Penalty <i></i></p>'), note = make('p', 'owed', 'left', 'Penalty <b></b>'), [big, row] = box.children, down = row.firstElementChild; box.setAttribute('role', 'timer'); let keep = 0;
  const me = { clear() { keep = 0; box.hidden = note.hidden = true; } };
  /** pit: the stop under way, from pitCrew(); mine: the player's entry in the race. The time stays for two seconds after the car has been let go. */
  me.update = (dt, pit, car, mine) => {
    const on = pit?.state === 'stop'; keep = on ? 2 : pit ? Math.max(0, keep - dt) : 0; box.hidden = !keep; if (keep) { figures(big, pit.stood.toFixed(1)); box.className = on ? '' : 'sent'; row.hidden = !(on && car.serve > 0); if (!row.hidden) figures(down, car.serve.toFixed(1)); }
    const owe = mine && !mine.done && !mine.out ? mine.penalty : 0; note.hidden = !owe; if (owe) figures(note.firstElementChild, `${owe} s`);
  };
  /** What to say when a penalty is given. */
  me.word = (race, why, s) => `${why}\n${s} s penalty, ${race.laps - race.me.laps.length > 1 ? 'serve it at your next stop' : 'added at the finish'}`;
  return me;
}
