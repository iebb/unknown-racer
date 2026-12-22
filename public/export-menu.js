// The export dialog: choose a game, get the circuit on screen as a track for it.
//
//   openExport(circuit, model)      circuit after buildWorld(), model from buildCircuit(); call it from a click
//
// It loads its own stylesheet, export.css. export.js turns the scene into meshes, formats.js (in export-worker.js) writes the file.
import { GAMES } from './formats.js';

const make = (tag, props = {}, ...kids) => { const e = document.createElement(tag); for (const [k, v] of Object.entries(props)) k.startsWith('aria-') || k === 'role' ? e.setAttribute(k, v) : (e[k] = v); e.append(...kids); return e; };
// how: what the player does with the file. after: what to know once it is there. detail: share of the scenery; these two games read their model as text
const ABOUT = {
  assettocorsa: { how: 'Unpack it into the game folder, or drag the ZIP onto Content Manager.', after: 'If computer drivers misbehave, delete the folder “ai” inside the track.' },
  'speed-dreams': { how: 'Unpack it into the data folder that already has “tracks”. Look for it under Circuit.', after: 'Cars feel a simpler road than the one you see: kerbs and gravel are only for show, and there is less scenery.', detail: .3 },
  torcs: { how: 'Unpack it into the data folder that already has “tracks”. Look for it under Road.', after: 'Cars feel a simpler road than the one you see: kerbs and gravel are only for show, and there is less scenery.', detail: .3 },
  rfactor: { how: 'Unpack it into the rFactor folder, then convert the model once with 3DSimED, a Windows program.', after: 'The track does not load before you convert the model with 3DSimED. The README in the ZIP has the steps.' },
  f1c: { how: 'Unpack it, convert the model once with 3DSimED, a Windows program, and copy the rest from a stock track.', after: 'The track does not load before you convert the model with 3DSimED. The README in the ZIP has the steps.' },
  gltf: { how: 'One .glb file that opens in Blender and other 3D programs.', after: '' },
}, STEPS = 7;

const styles = () => document.querySelector('link[href$="export.css"]') ? null : new Promise(ok => document.head.append(make('link', { rel: 'stylesheet', href: new URL('export.css', import.meta.url).href, onload: ok, onerror: ok })));
/** formats.js in a worker, or here where the browser has no such workers. Stops when `signal` says so. */
function write(track, game, signal) {
  return new Promise((ok, no) => {
    const here = () => import('./formats.js').then(m => m.packTrack(track, game)).then(ok, no); let w; try { w = new Worker(new URL('export-worker.js', import.meta.url), { type: 'module' }); } catch { return here(); }
    let sent = false; const end = () => w.terminate(); signal.addEventListener('abort', () => { end(); no(new Error('stopped')); });
    w.onmessage = ({ data }) => { if (data === 'ready') { sent = true; return w.postMessage({ track, game }, [...new Set([...track.meshes.flatMap(m => [m.positions, m.normals, m.uvs, m.indices]), ...track.textures.map(t => t.rgba)].filter(Boolean).map(a => a.buffer))]); } end(); data.error ? no(new Error(data.error)) : ok(data); };
    w.onerror = e => { e.preventDefault(); end(); sent ? no(new Error(e.message || 'the browser ran out of memory')) : here(); };
  });
}
const save = ({ filename, data }) => { const url = URL.createObjectURL(new Blob([data], { type: filename.endsWith('.glb') ? 'model/gltf-binary' : 'application/zip' })); make('a', { href: url, download: filename }).click(); setTimeout(() => URL.revokeObjectURL(url), 60000); };

let box = null;
export async function openExport(circuit, model) {
  if (!circuit || !model || box) return; box = make('dialog', { className: 'export', 'aria-labelledby': 'export-title' }); await styles(); let job = null;
  const rows = GAMES.map(({ id, name }) => { const how = make('p', { textContent: ABOUT[id].how }), note = make('div', { className: 'note', role: 'status' }), go = make('button', { type: 'button', className: 'primary', textContent: 'Download', 'aria-label': `Download for ${name}`, onclick: () => run(id) }); return { id, go, note, li: make('li', {}, make('div', {}, make('h3', { textContent: name }), how), go, note) }; });
  const run = async id => {
    const { note, li } = rows.find(r => r.id === id), about = ABOUT[id], bar = make('i'), word = make('span'); let k = 0; job = new AbortController(); const { signal } = job, step = text => { word.textContent = `${text}…`; bar.style.transform = `scaleX(${++k / (STEPS + 1)})`; };
    for (const r of rows) { r.go.disabled = true; r.note.replaceChildren(); r.li.className = ''; } li.className = 'busy'; note.replaceChildren(word, make('b', { className: 'bar' }, bar)); note.scrollIntoView({ block: 'nearest' });
    try {
      const { exportFrom } = await import('./export.js'), track = await exportFrom(circuit, model, { detail: about.detail || 1, step: text => { if (signal.aborted) throw new Error('stopped'); step(text); } }); step('Writing the file'); const { warnings } = track, r = await write(track, id, signal); if (signal.aborted) return;
      save(r); li.className = 'done'; note.replaceChildren(make('p', {}, make('b', { textContent: 'Saved' }), ` as ${r.filename}, ${Math.max(1, Math.round(r.data.length / 1e6))} MB.`), ...[about.after, ...new Set([...warnings, ...r.warnings])].filter(Boolean).map(textContent => make('p', { textContent })));
    } catch (e) { if (signal.aborted) return; console.warn(e); li.className = 'failed'; note.replaceChildren(make('p', { textContent: `No file was made: ${e.message}. Close other tabs and try again, or choose another circuit.` })); }
    for (const r of rows) r.go.disabled = false; job = null; note.scrollIntoView({ block: 'nearest' });
  };
  const close = () => box.close(); box.append(make('div', { className: 'inside' }, make('button', { type: 'button', className: 'x', textContent: '×', 'aria-label': 'Close', onclick: close }), make('h2', { id: 'export-title', textContent: 'Export', tabIndex: -1, autofocus: true }),
    make('p', { className: 'lead', textContent: `${circuit.name} as a track for another game. Nobody has tried these files in the real games yet, so expect rough edges.` }), make('ul', {}, ...rows.map(r => r.li))));
  box.onclick = e => { if (e.target === box) close(); }; for (const t of ['keydown', 'keyup']) box.addEventListener(t, e => e.stopPropagation());      // the app listens to single keys
  box.onclose = () => { job?.abort(); box.remove(); box = null; }; document.body.append(box); box.showModal();
}
