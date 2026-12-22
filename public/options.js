// Menus the way games have them: a settings line shows its name and its value between two arrows, and a list of choices can be walked
// through with the arrow keys or a gamepad. The select stays in the line, so it keeps its value, its events and its own list on a click.

/** Puts arrows round every select in a panel. */
export function gameOptions(root) {
  for (const line of root.querySelectorAll('label')) {
    const s = line.querySelector('select'), name = line.firstChild.textContent.trim(); line.classList.add('opt'); line.firstChild.remove(); line.prepend(Object.assign(document.createElement('span'), { textContent: name }));
    for (const [way, sign, word] of [[-1, '‹', 'previous'], [1, '›', 'next']]) { const b = Object.assign(document.createElement('button'), { type: 'button', textContent: sign, tabIndex: -1 }); b.setAttribute('aria-label', `${name}: ${word}`); b.onclick = e => { e.preventDefault(); step(s, way); b.blur(); }; way < 0 ? s.before(b) : s.after(b); }
  }
}
export function step(select, way) { const n = select.options.length; select.selectedIndex = (select.selectedIndex + way + n) % n; select.dispatchEvent(new Event('change')); }

/** Moves through a menu. way: 'up', 'down', 'left' or 'right'. */
export function walk(root, way) {
  const list = [...root.querySelectorAll('nav button, select')].filter(e => e.offsetParent && !e.disabled), i = list.indexOf(document.activeElement);
  if (way === 'left' || way === 'right') { if (list[i]?.tagName === 'SELECT') step(list[i], way === 'left' ? -1 : 1); return; }
  list[i < 0 ? 0 : (i + (way === 'up' ? -1 : 1) + list.length) % list.length]?.focus({ focusVisible: true });
}
