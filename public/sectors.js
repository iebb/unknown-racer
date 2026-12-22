// Three timed thirds of a lap, coloured as on television: purple for the best there is, green for your own best, yellow for slower.
// tick(car) once a frame; cells holds what to show: { t, how } for each third, or null.
export function createSectors(length, alone = true) {
  const best = [0, 0, 0], cells = [null, null, null]; let lap = 0, k = 0, from = 0, seen = 0, fresh = true;
  const close = (t, valid) => { const good = valid && (!best[k] || t < best[k]); if (fresh) { cells.fill(null); fresh = false; } cells[k] = { t, how: good ? (alone ? 'top' : 'good') : 'slow' }; if (good) best[k] = t; };
  return { cells, tick(car) {
    let news = false; if (car.lap < lap) { lap = car.lap; k = 0; from = seen = 0; cells.fill(null); news = true; }
    if (car.lap > lap) { if (lap && k === 2) { const all = Math.abs(car.last - seen) < .3 ? car.last : seen; close(all - from, Math.abs(car.last - seen) < .3); news = true; } lap = car.lap; k = 0; from = 0; fresh = true; }
    const at = Math.min(2, Math.floor((car.progress - length * (car.lap - 1)) / length * 3)); if (car.started && lap && at === k + 1) { close(car.time - from, car.valid); from = car.time; k = at; news = true; } seen = car.time; return news;
  } };
}
