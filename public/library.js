// The circuits and settings somebody keeps, and the dialog that shows them.
//
//   const library = createLibrary(store)             store: { get(key), set(key, value) }
//   library.toggle(circuit, settings)                keeps the circuit, or lets go of it
//   openLibrary(library, { now, build, best })       now: the settings in use; build(settings): make that circuit
//
// Only the settings of a circuit are kept, never the road itself: they build the same lap every time (see VERSION in generator.js).
import { PLACES } from './settings.js';
import { tidy, write, typed, daily } from './link.js';

const KEY = 'circuits', OWN = 'presets', FORMAT = 'unknown-racer', MOST = 500;
export const PRESETS = [
  ['Two hairpins', 'Flat out up one side and down the other, like the Avus', { corners: 2, world: 'country', land: 'flat' }],
  ['Harbour at noon', 'Tight streets on a hillside above the boats', { corners: 19, world: 'street', land: 'harbour', time: 'day' }],
  ['Neon strip', 'Wide avenues between the casinos', { corners: 15, world: 'street', land: 'strip', time: 'night' }],
  ['Marina night race', 'Lamps, water and business towers', { corners: 20, world: 'street', land: 'marina', time: 'night' }],
  ['Island hopping', 'City streets on several islands, joined by bridges', { corners: 16, world: 'semi', land: 'islands' }],
  ['Old airfield', 'Runways as wide as they were built', { corners: 11, world: 'airport' }],
  ['Forest classic', 'Long, fast and hilly between the pines', { corners: 18, world: 'country', land: 'forest', time: 'day' }],
  ['Desert at night', 'A new circuit under floodlights', { corners: 15, world: 'country', land: 'desert', time: 'night' }],
  ['Mountain pass', 'The steepest climbs there are', { corners: 17, world: 'country', land: 'alpine', time: 'day' }],
  ['Walk in the park', 'Around a lake in the middle of town', { corners: 14, world: 'semi', land: 'lake', time: 'day' }],
  ['Fifty corners', 'The longest laps, up to the size of a small Nordschleife', { corners: 50, world: 'country' }],
].map(([name, about, o]) => ({ name, about, ...tidy(o), seed: '' }));

const text = (v, most) => String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, most), figure = (v, most) => (v >= 0 && v <= most ? +v : 0);
/** The lap as a small drawing: about 70 points in a square of 100. */
export function outline(P, count = 70) {
  const own = P.filter((_, i) => i % Math.max(1, Math.round(P.length / count)) === 0), xs = own.map(p => p.x), ys = own.map(p => -p.y), x0 = Math.min(...xs), y0 = Math.min(...ys), w = Math.max(...xs) - x0, h = Math.max(...ys) - y0, k = 100 / Math.max(w, h, 1);
  return own.flatMap((p, i) => [Math.round((xs[i] - x0) * k + (100 - w * k) / 2), Math.round((ys[i] - y0) * k + (100 - h * k) / 2)]);
}
/** Entries come out of storage and out of files, so nothing in them is taken on trust. */
function circuit(q) {
  if (!q || typeof q !== 'object') return null; const o = tidy(q); if (!o.seed) return null;
  const shape = Array.isArray(q.shape) && q.shape.length <= 400 && q.shape.length % 2 === 0 ? q.shape.map(v => figure(v, 100)) : [];
  return { ...o, name: text(q.name, 60) || o.seed, length: figure(q.length, 1e6), at: figure(q.at, 1e14), shape };
}
const preset = q => (q && typeof q === 'object' && text(q.name, 40) ? { ...tidy(q), seed: '', move: '', name: text(q.name, 40) } : null);
const list = (v, clean) => (Array.isArray(v) ? v.map(clean).filter(Boolean).slice(0, MOST) : []), plain = q => write({ ...q, time: 'any' }), same = (a, b) => plain(a) === plain(b);      // by day or by night it is the same circuit

export function createLibrary(store) {
  const load = (key, clean) => { try { return list(JSON.parse(store.get(key)), clean); } catch { return []; } };
  // a full or forbidden storage says nothing, so what was written is read back
  const keep = (key, l) => { const s = JSON.stringify(l.slice(0, MOST)); store.set(key, s); return store.get(key) === s; };
  const lib = {
    circuits: () => load(KEY, circuit), presets: () => load(OWN, preset), has: o => lib.circuits().some(q => same(q, o)),
    add: q => { const c = circuit(q); return !!c && keep(KEY, [c, ...lib.circuits().filter(k => !same(k, c))]); },
    drop: q => keep(KEY, lib.circuits().filter(k => !same(k, q))),
    /** 'saved', 'removed', or null when the browser would not keep it. */
    toggle: (c, o) => (lib.has(o) ? (lib.drop(o) ? 'removed' : null) : lib.add({ ...o, name: c.name, length: Math.round(c.length), at: Date.now(), shape: outline(c.points) }) ? 'saved' : null),
    addPreset: q => { const p = preset(q); return !!p && keep(OWN, [...lib.presets().filter(k => k.name !== p.name), p]); },
    dropPreset: q => keep(OWN, lib.presets().filter(k => k.name !== q.name)),
    pack: () => JSON.stringify({ format: FORMAT, circuits: lib.circuits(), presets: lib.presets() }, null, 1),
    /** Adds what is in a file to what is here. Returns how many circuits and presets were new; throws on a file of another kind. */
    unpack(s) {
      let d; try { d = JSON.parse(s); } catch { d = null; } if (d?.format !== FORMAT) throw new Error('This is not a file of saved circuits.');
      const have = lib.circuits(), own = lib.presets(), more = list(d.circuits, circuit).filter((q, i, l) => !have.some(k => same(k, q)) && l.findIndex(k => same(k, q)) === i), sets = list(d.presets, preset).filter((q, i, l) => !own.some(k => k.name === q.name) && l.findIndex(k => k.name === q.name) === i);
      if (have.length + more.length > MOST) throw new Error(`There is room for ${MOST} circuits.`);
      if ((more.length && !keep(KEY, [...have, ...more])) || (sets.length && !keep(OWN, [...own, ...sets]))) throw new Error('This browser has no room left for them.'); return { circuits: more.length, presets: sets.length };
    },
  };
  return lib;
}

const KIND = { mixed: 'mixed', street: 'street circuit', semi: 'semi-street', country: 'countryside', airport: 'airport' }, LAND = { any: '', flat: 'open plain', river: 'river valley', coast: 'coast', bay: 'bay', islands: 'islands' };
/** "14 corners, street circuit, harbour on a hillside, night" */
export const describe = o => [`${o.corners} corners`, KIND[o.world], LAND[o.land] ?? PLACES[o.land].label.toLowerCase(), o.move ? 'own route' : '', o.time === 'any' ? '' : o.time].filter(Boolean).join(', ');

const make = (tag, props = {}, ...kids) => { const e = document.createElement(tag); for (const [k, v] of Object.entries(props)) k.startsWith('aria-') || k === 'role' ? e.setAttribute(k, v) : (e[k] = v); e.append(...kids); return e; };
const sheet = name => (document.querySelector(`link[href$="${name}"]`) ? null : new Promise(ok => document.head.append(make('link', { rel: 'stylesheet', href: new URL(name, import.meta.url).href, onload: ok, onerror: ok }))));
function drawing(shape) {
  const NS = 'http://www.w3.org/2000/svg', svg = document.createElementNS(NS, 'svg'), path = document.createElementNS(NS, 'path'); svg.setAttribute('viewBox', '-7 -7 114 114'); svg.setAttribute('aria-hidden', 'true');
  path.setAttribute('d', shape.length ? `M${shape.join(' ')}Z` : ''); svg.append(path); return svg;
}

let box = null;
export async function openLibrary(lib, { now, build, best, tab = lib.circuits().length ? 'saved' : 'presets' }) {
  if (box) return; box = make('dialog', { className: 'export library', 'aria-labelledby': 'library-title' }); await Promise.all([sheet('export.css'), sheet('library.css')]);
  const close = () => box.close(), pick = o => { close(); build(o); }, body = make('div'), said = make('p', { className: 'said', role: 'status' }), say = (s, undo) => said.replaceChildren(...(s ? [s, ...(undo ? [' ', make('button', { type: 'button', className: 'quiet', textContent: 'Undo', onclick: undo })] : [])] : []));
  const row = ({ name, about, picture, open, label, copy, drop }) => {
    const main = make('button', { type: 'button', className: 'open', onclick: open, 'aria-label': label }, ...(picture ? [picture] : []), make('span', {}, make('b', { textContent: name }), make('small', { textContent: about })));
    return make('li', {}, main, ...(copy ? [make('button', { type: 'button', className: 'quiet', textContent: 'Copy link', 'aria-label': `Copy the link to ${name}`, onclick: async e => { const b = e.currentTarget; let ok = true; try { await navigator.clipboard.writeText(copy); } catch { ok = false; } b.textContent = ok ? 'Copied' : 'Not copied'; setTimeout(() => { b.textContent = 'Copy link'; }, 1600); } })] : []),
      ...(drop ? [make('button', { type: 'button', className: 'quiet bin', textContent: '×', title: 'Remove', 'aria-label': `Remove ${name}`, onclick: drop })] : []));
  };
  const tabs = make('div', { className: 'levels', role: 'group', 'aria-label': 'Library' }, ...[['saved', 'Saved circuits'], ['presets', 'Presets']].map(([id, textContent]) => make('button', { type: 'button', textContent, id: `tab-${id}`, onclick: () => { tab = id; say(''); draw(); } })));
  const here = location.origin + location.pathname;
  function saved() {
    const own = lib.circuits(), file = make('input', { type: 'file', accept: '.json,application/json', hidden: true, onchange: async () => { const f = file.files[0]; if (!f) return; let word; try { if (f.size > 5e6) throw new Error('This file is too large.'); const n = lib.unpack(await f.text()); word = n.circuits || n.presets ? `Added ${[n.circuits && `${n.circuits} circuit${n.circuits > 1 ? 's' : ''}`, n.presets && `${n.presets} preset${n.presets > 1 ? 's' : ''}`].filter(Boolean).join(' and ')}.` : 'Everything in this file was here already.'; } catch (e) { word = e.message; } draw(); say(word); } });
    return [own.length ? make('ul', {}, ...own.map(q => { const t = best(q); return row({ name: q.name, about: [q.length ? `${(q.length / 1000).toFixed(2)} km` : '', describe(q), t ? `best lap ${t}` : ''].filter(Boolean).join(', '), picture: drawing(q.shape), label: `Open ${q.name}`, open: () => pick(q), copy: here + write(q), drop: () => { lib.drop(q); draw(); say(`${q.name} is removed.`, () => { lib.add(q); draw(); say(''); }); } }); }))
      : make('p', { className: 'none', textContent: 'No circuits yet. Press Save below a circuit to keep it here, in this browser.' }),
    make('div', { className: 'foot' }, make('button', { type: 'button', textContent: 'Save to a file', disabled: !own.length && !lib.presets().length, onclick: () => { const url = URL.createObjectURL(new Blob([lib.pack()], { type: 'application/json' })); make('a', { href: url, download: 'circuits.json' }).click(); setTimeout(() => URL.revokeObjectURL(url), 60000); } }), make('button', { type: 'button', textContent: 'Add from a file', onclick: () => file.click() }), file)];
  }
  function presets() {
    const today = daily(), name = make('input', { type: 'text', maxLength: 40, required: true, placeholder: 'Name', 'aria-label': 'Name of the preset', autocomplete: 'off' }), one = (q, drop) => row({ name: q.name, about: q.about || describe(q), label: `New circuit: ${q.name}`, open: () => pick(typed('', q)), copy: here + write({ ...q, seed: '' }).replace('seed=&', ''), drop });
    return [make('ul', {}, row({ name: 'Circuit of the day', about: `Seed ${today.seed}, the same for everybody`, label: 'Open the circuit of the day', open: () => pick(today), copy: here + write(today) }),
      ...lib.presets().map(q => one(q, () => { lib.dropPreset(q); draw(); say(`${q.name} is removed.`, () => { lib.addPreset(q); draw(); say(''); }); })), ...PRESETS.map(q => one(q))),
    make('form', { className: 'foot', onsubmit: e => { e.preventDefault(); const kept = lib.addPreset({ ...now, name: name.value }); draw(); say(kept ? 'The preset is saved.' : 'This browser would not save it.'); } }, make('p', { textContent: `Your settings now: ${describe(now)}` }), name, make('button', { type: 'submit', textContent: 'Save as preset' }))];
  }
  function draw() { for (const b of tabs.children) b.setAttribute('aria-pressed', b.id === `tab-${tab}`); body.replaceChildren(...(tab === 'saved' ? saved() : presets())); }
  box.append(make('div', { className: 'inside' }, make('button', { type: 'button', className: 'x', textContent: '×', 'aria-label': 'Close', onclick: close }), make('h2', { id: 'library-title', textContent: 'Library', tabIndex: -1, autofocus: true }), tabs, said, body)); draw();
  box.onclick = e => { if (e.target === box) close(); }; for (const t of ['keydown', 'keyup']) box.addEventListener(t, e => e.stopPropagation());      // the app listens to single keys
  const shut = new Promise(ok => { box.onclose = () => { box.remove(); box = null; ok(); }; }); document.body.append(box); box.showModal(); return shut;
}
