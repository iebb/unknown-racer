// Live figures and the arrow for the next turn.

/**
 * Writes a figure into an element with every digit in a slot of the same width, so that nothing moves sideways while it counts. The
 * headline typeface has narrow ones and wide fours; the slots (x-d in style.css) make it behave like a monospaced one.
 */
export function figures(el, text) {
  text = String(text); if (el.shown === text) return; const was = el.shown || ''; el.shown = text;
  if (was.length === text.length && el.children.length === text.length) { for (let i = 0; i < text.length; i++) if (text[i] !== was[i]) { const d = el.children[i]; d.textContent = text[i]; d.classList.toggle('w', !/\d/.test(text[i])); } return; }
  el.classList.add('fig'); el.replaceChildren(...[...text].map(ch => { const d = document.createElement('x-d'); d.textContent = ch; if (!/\d/.test(ch)) d.className = 'w'; return d; }));
}

/** A road-sign arrow that bends as much as the corner does: angle in radians, positive to the left. A chicane gets a double bend. */
export function turnArrow(angle, chicane = 0) {
  const pts = [[0, 0]]; let x = 0, y = 0, h = Math.PI / 2;
  const ahead = d => { x += Math.cos(h) * d; y += Math.sin(h) * d; pts.push([x, y]); }, round = (a, r) => { const n = Math.max(2, Math.ceil(Math.abs(a) / .2)); for (let i = 0; i < n; i++) { h += a / n / 2; ahead(2 * r * Math.sin(Math.abs(a) / n / 2)); h += a / n / 2; } };
  if (chicane) { ahead(7); round(chicane * 1.1, 6); ahead(4); round(-chicane * 1.1, 6); ahead(5); }
  else { const a = Math.sign(angle) * Math.min(3.05, Math.max(.35, Math.abs(angle))); ahead(Math.abs(a) > 2 ? 17 : 12); round(a, Math.abs(a) > 2 ? 7 : 6); ahead(Math.abs(a) > 2 ? 6 : 8); }
  const tip = [x + Math.cos(h) * 10, y + Math.sin(h) * 10], wing = s => [x - Math.sin(h) * 7.5 * s, y + Math.cos(h) * 7.5 * s], all = [...pts, tip, wing(1), wing(-1)], xs = all.map(p => p[0]), ys = all.map(p => p[1]), cx = (Math.min(...xs) + Math.max(...xs)) / 2, cy = (Math.min(...ys) + Math.max(...ys)) / 2, half = Math.max(17, (Math.max(...xs) - Math.min(...xs)) / 2 + 3, (Math.max(...ys) - Math.min(...ys)) / 2 + 3);
  const f = ([a, b]) => `${(a - cx).toFixed(1)} ${(cy - b).toFixed(1)}`;
  return `<svg viewBox="${-half} ${-half} ${half * 2} ${half * 2}" aria-hidden="true"><path d="M${pts.map(f).join('L')}" fill="none" stroke="currentColor" stroke-width="5.4" stroke-linejoin="round"/><path d="M${f(tip)}L${f(wing(1))}L${f(wing(-1))}Z" fill="currentColor"/></svg>`;
}
