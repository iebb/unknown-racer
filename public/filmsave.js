// Saves a race film as a video file. Every picture is drawn, lettered and handed to the encoder one after the other, however long that
// takes, so a slow computer makes the same film as a fast one. H.264 and AAC go into an MP4 written by mp4.js. A browser without these
// encoders records the film while it plays: MP4 if it can, WebM if not.
import { createMp4 } from './mp4.js';
import { renderSound, createFilmSound } from './filmsound.js';

const CODECS = ['avc1.64002A', 'avc1.640028', 'avc1.4D0028', 'avc1.42E01F'], RATE = 48000, pause = (() => { const { port1, port2 } = new MessageChannel(), q = []; port1.onmessage = () => q.shift()(); return () => new Promise(ok => { q.push(ok); port2.postMessage(0); }); })();      // timers are slowed down in a hidden tab, messages are not
const bits = (w, h, fps) => Math.round(w * h * Math.min(fps, 30) * .2 * (fps > 30 ? 1.5 : 1));
const copy = q => { const b = new Uint8Array(q.byteLength); q.copyTo ? q.copyTo(b) : b.set(new Uint8Array(q.buffer || q, q.byteOffset || 0, q.byteLength)); return b; };

/** Which way this browser can do it: { how: 'frames', codec } or { how: 'live', type } or null. */
export async function howToSave(w, h, fps) {
  if (typeof VideoEncoder !== 'undefined' && typeof VideoFrame !== 'undefined') for (const codec of CODECS) for (const hardwareAcceleration of ['prefer-hardware', 'no-preference']) { const config = { codec, width: w, height: h, framerate: fps, bitrate: bits(w, h, fps), latencyMode: 'quality', hardwareAcceleration, avc: { format: 'avc' } }; try { if ((await VideoEncoder.isConfigSupported(config)).supported) return { how: 'frames', config }; } catch { /* the next one */ } }
  if (typeof MediaRecorder !== 'undefined' && HTMLCanvasElement.prototype.captureStream) for (const type of ['video/mp4;codecs=avc1.640028,mp4a.40.2', 'video/mp4', 'video/webm;codecs=vp9,opus', 'video/webm;codecs=vp8,opus', 'video/webm']) if (MediaRecorder.isTypeSupported(type)) return { how: 'live', type }; return null;
}

async function encodeSound(buffer, stop) {
  if (!buffer || typeof AudioEncoder === 'undefined') return null; let config = null;
  for (const [codec, kind] of [['mp4a.40.2', 'aac'], ['opus', 'opus']]) { const q = { codec, sampleRate: RATE, numberOfChannels: 2, bitrate: 160000 }; try { if ((await AudioEncoder.isConfigSupported(q)).supported) { config = { ...q, kind }; break; } } catch { /* the next one */ } } if (!config) return null;
  const { kind, ...q } = config, out = []; let head = null, bad = null; const enc = new AudioEncoder({ output: (chunk, meta) => { if (meta?.decoderConfig?.description) head ||= copy(meta.decoderConfig.description); out.push({ data: copy(chunk), time: Math.round(chunk.timestamp * RATE / 1e6) }); }, error: e => { bad = e; } }); enc.configure(q);
  const n = buffer.length, step = 9600, l = buffer.getChannelData(0), r = buffer.getChannelData(1); for (let i = 0; i < n && !bad && !stop(); i += step) { const m = Math.min(step, n - i), data = new Float32Array(m * 2); data.set(l.subarray(i, i + m)); data.set(r.subarray(i, i + m), m); const a = new AudioData({ format: 'f32-planar', sampleRate: RATE, numberOfFrames: m, numberOfChannels: 2, timestamp: Math.round(i / RATE * 1e6), data }); enc.encode(a); a.close(); if (enc.encodeQueueSize > 40) await pause(); }
  if (!stop() && !bad) await enc.flush(); if (enc.state !== 'closed') enc.close(); return bad || !head && kind === 'aac' ? null : { kind, head, out };
}

/**
 * film: { tape, plan, seconds, paint(f, dt) } where paint draws the picture f seconds into the film, lettering and all, and returns its canvas.
 * Gives { blob, type, name, frames, sound } or null when it was called off. onstep(share, text) tells how far it is.
 */
export async function saveFilm(film, { width = 1280, height = 720, fps = 30, sound = true, onstep = () => 0, signal = null } = {}) {
  const how = await howToSave(width, height, fps), stop = () => !!signal?.aborted; if (!how) throw new Error('This browser cannot make videos.'); if (how.how === 'live') return record(film, how.type, { width, height, fps, sound, onstep, stop });
  const n = Math.max(1, Math.round(film.seconds * fps)), heard = sound ? renderSound(film.tape, film.plan, { rate: RATE, stop }).then(b => encodeSound(b, stop)).catch(e => (console.warn('film without sound:', e.message), null)) : null;
  let head = null, bad = null; const pics = [], enc = new VideoEncoder({ output: (chunk, meta) => { if (meta?.decoderConfig?.description) head ||= copy(meta.decoderConfig.description); pics.push([copy(chunk), chunk.type === 'key', Math.round(chunk.timestamp * fps / 1e6)]); }, error: e => { bad = e; } }); enc.configure(how.config);
  for (let k = 0; k < n; k++) {
    if (stop() || bad) break; const f = k / fps, pic = new VideoFrame(film.paint(f, 1 / fps), { timestamp: Math.round(f * 1e6), duration: Math.round(1e6 / fps) }); enc.encode(pic, { keyFrame: k % (fps * 2) === 0 }); pic.close(); while (enc.encodeQueueSize > 6 && !bad && !stop()) await new Promise(ok => { const go = () => { clearTimeout(late); enc.removeEventListener('dequeue', go); ok(); }, late = setTimeout(go, 200); enc.addEventListener('dequeue', go); }); if (k % 8 === 0) onstep(k / n, k, n); await pause();
  }
  if (!bad && !stop()) await enc.flush(); if (enc.state !== 'closed') enc.close(); if (bad) throw bad; if (stop()) return null; const tones = heard && await heard; if (stop()) return null; if (!head) throw new Error('The encoder gave no header.');
  const file = createMp4({ width, height, fps, video: head, sound: tones && { kind: tones.kind, rate: RATE, channels: 2, config: tones.head } }); for (const p of pics) file.picture(...p); if (tones) for (const q of tones.out) file.sound(q.data, q.time);
  onstep(1, n, n); return { blob: new Blob(file.finish(), { type: 'video/mp4' }), ext: 'mp4', frames: n, sound: tones?.kind || null };
}

/** In real time, for browsers without VideoEncoder. */
async function record(film, type, { width, height, fps, sound, onstep, stop }) {
  const first = film.paint(0, 1 / fps), stream = first.captureStream(fps), Ctx = globalThis.AudioContext || globalThis.webkitAudioContext; let ctx = null, ears = null; if (sound && Ctx) { ctx = new Ctx(); await Promise.race([ctx.resume().catch(() => 0), new Promise(ok => setTimeout(ok, 500))]); } if (ctx?.state === 'running') { const to = ctx.createMediaStreamDestination(); stream.addTrack(to.stream.getAudioTracks()[0]); ears = createFilmSound(new Proxy(ctx, { get: (q, k) => { if (k === 'destination') return to; const v = q[k]; return typeof v === 'function' ? v.bind(q) : v; } }), film.tape, film.plan); }
  const rec = new MediaRecorder(stream, { mimeType: type, videoBitsPerSecond: bits(width, height, fps) }), parts = [], done = new Promise((ok, no) => { rec.onstop = ok; rec.onerror = e => no(e.error || new Error('recording failed')); }); rec.ondataavailable = e => e.data.size && parts.push(e.data); rec.start(1000); const t0 = performance.now(); let f = 0;
  while (f < film.seconds && !stop()) { await new Promise(ok => { const late = setTimeout(ok, 100); requestAnimationFrame(() => { clearTimeout(late); ok(); }); }); const g = Math.min(film.seconds, (performance.now() - t0) / 1000), dt = g - f; f = g; film.paint(Math.min(f, film.seconds - .001), dt); ears?.step(Math.min(f, film.seconds - .001), dt); onstep(f / film.seconds, Math.round(f * fps), Math.round(film.seconds * fps)); }
  rec.stop(); await done; ears?.end(); ctx?.close(); for (const q of stream.getTracks()) q.stop(); return stop() ? null : { blob: new Blob(parts, { type: type.split(';')[0] }), ext: type.includes('mp4') ? 'mp4' : 'webm', frames: Math.round(film.seconds * fps), sound: ears ? 'live' : null };
}
