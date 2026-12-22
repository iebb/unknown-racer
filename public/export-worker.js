// Writes the file away from the page, which stays usable meanwhile. export-menu.js sends { track, game } after the first word from here.
import { packTrack } from './formats.js';
onmessage = async ({ data: { track, game } }) => { try { const r = await packTrack(track, game); postMessage(r, [r.data.buffer]); } catch (e) { postMessage({ error: String(e.message || e) }); } };
postMessage('ready');
