// Writers that turn one circuit into tracks for existing racing games. No DOM, no imports: runs in a browser and in Node 20+.
//
// INPUT. Every game writer takes one `track` object and returns { files: [{ path, data }], warnings: [string] }.
//
//   track = { meshes, materials, textures, path, spawns, info, images }
//
//   Axes: metres, right-handed, Y up, X east, -Z north. (The app's own x, y, height become x, height, -y.)
//   heading: radians, counter-clockwise from east. forward = (cos h, 0, -sin h), left = (-sin h, 0, -cos h). This is the app's p.h.
//
//   meshes     [{ name, material, positions: Float32Array xyz, normals: Float32Array|null, uvs: Float32Array|null,
//                 indices: Uint32Array|Uint16Array, kind?, visible?, lodOut? }]
//              Triangles, front faces counter-clockwise. uv (0, 0) is the BOTTOM left of the image (three.js with flipY on).
//              `kind` overrides the material's kind. visible: false makes a collision-only mesh. lodOut hides it beyond n metres.
//   materials  [{ name, texture: textureName|null, color: [r, g, b] 0..1 sRGB, alpha: 'opaque'|'test'|'blend',
//                 kind: 'road'|'pit'|'kerb'|'grass'|'sand'|'wall'|'object', doubleSided?, opacity? }]
//              road, pit, kerb, grass, sand can be driven on; wall stops a car; object is only looked at.
//   textures   [{ name, png: Uint8Array }] or [{ name, width, height, rgba: Uint8Array }] (rows from the top).
//   path       closed loop, one sample about every 4 m, the first one ON the start/finish line, in driving direction:
//              [{ x, y, z, heading, left, right, speed, line, pitOffset, half?, bank?, garage? }]
//              x, y, z is the ROAD SURFACE on the centre line (add any lift that banking gives). left/right: distance to the barrier.
//              half: half the road's width there; without it info.width counts everywhere.
//              line: racing line's offset from the centre, positive = left. speed: m/s on it. pitOffset: signed offset of the pit
//              lane's centre, positive = left, or null where there is no pit lane. bank: radians, positive = left edge lower.
//              garage: true beside the pit boxes; without it, the longest stretch where the lane keeps its distance is taken.
//   spawns     [{ name, x, y, z, heading }] on the ground. Names: grid_0.. , pit_0.. , hotlap_0, gate_0_L, gate_0_R, gate_1_L ..
//              (the Assetto Corsa names AC_START_0, AC_PIT_0, AC_HOTLAP_START_0, AC_TIME_0_L also work). Gate 0 is the finish line,
//              1 and 2 the sector lines. Whatever is missing is worked out from the path by spawnsFromPath().
//   info       { name, length, pits, city, country, author, width?, id?, year?, description?, pitSpeed? }
//              width: road width in metres where the path has no `half` (15 if left out). pits: number of pit boxes. pitSpeed: m/s (22.2).
//   images     optional ready-made PNGs { preview: 355x200, outline, map }; simple ones are drawn when missing.
//
// Sources for each layout are named above its writer. Nothing here has been loaded in the real games yet.

const TAU = Math.PI * 2;
const enc = new TextEncoder();
const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
const fin = (v, d) => Number.isFinite(v) ? v : d;
const wrap = a => { a = (a + Math.PI) % TAU; return (a < 0 ? a + TAU : a) - Math.PI; };
const num = (v, d = 4) => { const s = (+v).toFixed(d); return /^-0\.?0*$/.test(s) ? s.slice(1) : s; };
const sig = v => { const s = String(+(+v).toPrecision(9)); return s === '-0' ? '0' : s; };
const crlf = lines => lines.join('\r\n') + '\r\n';

/** Plain ASCII, for games whose text files know nothing else. */
export function ascii(s) {
  const odd = { ß: 'ss', ø: 'o', Ø: 'O', æ: 'ae', Æ: 'AE', œ: 'oe', ł: 'l', Ł: 'L', đ: 'd', ð: 'd', þ: 'th', ı: 'i', '\u2019': "'", '\u2018': "'", '\u2013': '-', '\u2014': '-' };
  return String(s ?? '').replace(/[^\x20-\x7e]/g, c => odd[c] ?? c).normalize('NFKD').replace(/[^\x20-\x7e]/g, '').trim();
}
/** Folder and file name: at most 32 lower-case letters, digits and underscores (Assetto Corsa's rule, safe everywhere). */
export function trackId(name) { return ascii(name).toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 32).replace(/_+$/, '') || 'track'; }

// ------------------------------------------------------------------------------------------------ bytes, CRC, ZIP

class Bytes {                                       // little endian, grows; big blocks are kept by reference until done()
  constructor() { this.parts = []; this.size = 0; this.buf = new Uint8Array(8192); this.dv = new DataView(this.buf.buffer); this.n = 0; }
  room(k) { if (this.n + k > this.buf.length) this.flush(); }
  flush() { if (this.n) { this.parts.push(this.buf.slice(0, this.n)); this.n = 0; } }
  u8(v) { this.room(1); this.dv.setUint8(this.n, v); this.n += 1; this.size += 1; return this; }
  u16(v) { this.room(2); this.dv.setUint16(this.n, v, true); this.n += 2; this.size += 2; return this; }
  i32(v) { this.room(4); this.dv.setInt32(this.n, v, true); this.n += 4; this.size += 4; return this; }
  u32(v) { this.room(4); this.dv.setUint32(this.n, v, true); this.n += 4; this.size += 4; return this; }
  f32(...a) { for (const v of a) { this.room(4); this.dv.setFloat32(this.n, v, true); this.n += 4; this.size += 4; } return this; }
  raw(a) { const b = a instanceof Uint8Array ? a : new Uint8Array(a.buffer, a.byteOffset, a.byteLength); this.flush(); this.parts.push(b); this.size += b.length; return this; }
  str(s) { const b = enc.encode(s); return this.u32(b.length).raw(b); }                  // length in bytes, then UTF-8
  done() { this.flush(); const out = new Uint8Array(this.size); let o = 0; for (const p of this.parts) { out.set(p, o); o += p.length; } return out; }
}
const toBytes = d => typeof d === 'string' ? enc.encode(d) : d instanceof Uint8Array ? d : d instanceof ArrayBuffer ? new Uint8Array(d) : new Uint8Array(d.buffer, d.byteOffset, d.byteLength);

const CRC = (() => { const t = new Uint32Array(256); for (let i = 0; i < 256; i++) { let c = i; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ c >>> 1 : c >>> 1; t[i] = c; } return t; })();
export function crc32(bytes, crc = 0) { let c = ~crc; for (let i = 0; i < bytes.length; i++) c = CRC[(c ^ bytes[i]) & 255] ^ c >>> 8; return ~c >>> 0; }

/** ZIP archive, UTF-8 names. files: [{ path, data: Uint8Array|ArrayBuffer|string, packed? }]; packed is the same data deflated, without it the file is stored. */
export function makeZip(files, { date = new Date() } = {}) {
  if (files.length > 65534) throw new Error('A ZIP file holds at most 65534 files');
  const time = date.getHours() << 11 | date.getMinutes() << 5 | date.getSeconds() >> 1, day = clamp(date.getFullYear() - 1980, 0, 127) << 9 | date.getMonth() + 1 << 5 | date.getDate();
  const out = new Bytes(), dir = new Bytes(), seen = new Set();
  for (const f of files) {
    const path = f.path.replace(/\\/g, '/').replace(/^\/+/, ''); if (!path || path.split('/').includes('..')) throw new Error(`Bad path in ZIP: ${f.path}`);
    if (seen.has(path)) throw new Error(`Two files share the path ${path}`); seen.add(path);
    const name = enc.encode(path), data = toBytes(f.data), crc = crc32(data), body = f.packed || data, at = out.size;
    if (at + body.length > 0xfffffff0) throw new Error('The ZIP file would pass 4 GB');
    const common = b => b.u16(20).u16(0x0800).u16(f.packed ? 8 : 0).u16(time).u16(day).u32(crc).u32(body.length).u32(data.length).u16(name.length).u16(0);
    common(out.u32(0x04034b50)).raw(name).raw(body);
    common(dir.u32(0x02014b50).u16(20)).u16(0).u16(0).u16(0).u32(0).u32(at).raw(name);
  }
  const at = out.size, d = dir.done(), n = files.length;
  return out.raw(d).u32(0x06054b50).u16(0).u16(0).u16(n).u16(n).u32(d.length).u32(at).u16(0).done();
}
/** Deflates what gets smaller by it, with the browser's or Node's own packer. Where there is none the files stay as they are. */
async function pressed(files) {
  const out = []; for (const f of files) {
    const data = toBytes(f.data); let packed = null; try { packed = new Uint8Array(await new Response(new Blob([data]).stream().pipeThrough(new CompressionStream('deflate-raw'))).arrayBuffer()); } catch {}
    out.push({ path: f.path, data, packed: packed && packed.length < data.length * .98 ? packed : null }); }
  return out;
}

// ------------------------------------------------------------------------------------------------ PNG and DDS images

const LEN = [], DIST = [];                          // deflate's length and distance codes: [base, extra bits]
{ let b = 3; for (let i = 0; i < 28; i++) { const e = i < 8 ? 0 : (i >> 2) - 1; LEN.push([b, e]); b += 1 << e; } LEN.push([258, 0]); b = 1; for (let i = 0; i < 30; i++) { const e = i < 4 ? 0 : (i >> 1) - 1; DIST.push([b, e]); b += 1 << e; } }
const LCODE = new Uint8Array(259); for (let l = 3; l <= 258; l++) { let i = 28; while (LEN[i][0] > l) i--; LCODE[l] = i; }
const rev = (v, n) => { let r = 0; while (n--) { r = r << 1 | v & 1; v >>= 1; } return r; };
const LIT = Array.from({ length: 288 }, (_, i) => i < 144 ? [rev(48 + i, 8), 8] : i < 256 ? [rev(400 + i - 144, 9), 9] : i < 280 ? [rev(i - 256, 7), 7] : [rev(192 + i - 280, 8), 8]);

/** zlib stream: one block, fixed Huffman codes. Plain, but it squeezes flat drawings very well. */
function zlib(src) {
  let out = new Uint8Array(Math.max(256, src.length >> 2)), n = 2, acc = 0, bits = 0; out[0] = 0x78; out[1] = 0x01;
  const put = (v, k) => { acc |= v << bits; bits += k; while (bits >= 8) { if (n + 8 > out.length) { const b = new Uint8Array(out.length * 2); b.set(out); out = b; } out[n++] = acc & 255; acc >>>= 8; bits -= 8; } };
  const head = new Int32Array(65536).fill(-1), N = src.length; put(1, 1); put(1, 2);
  for (let i = 0; i < N;) {
    let len = 0, dist = 0;
    if (i + 3 < N) {
      const h = Math.imul(src[i] | src[i + 1] << 8 | src[i + 2] << 16 | src[i + 3] << 24, 0x9e3779b1) >>> 16, p = head[h]; head[h] = i;
      if (p >= 0 && i - p <= 32768) { const max = Math.min(258, N - i); while (len < max && src[p + len] === src[i + len]) len++; dist = i - p; }
    }
    if (len >= 4) {
      const lc = LCODE[len], [c, k] = LIT[257 + lc]; put(c, k); if (LEN[lc][1]) put(len - LEN[lc][0], LEN[lc][1]);
      let dc = 29; while (DIST[dc][0] > dist) dc--; put(rev(dc, 5), 5); if (DIST[dc][1]) put(dist - DIST[dc][0], DIST[dc][1]); i += len;
    } else { const [c, k] = LIT[src[i++]]; put(c, k); }
  }
  put(LIT[256][0], LIT[256][1]); if (bits) put(0, 8 - bits);
  let a = 1, b = 0; for (let i = 0; i < N;) { const e = Math.min(N, i + 3800); for (; i < e; i++) { a += src[i]; b += a; } a %= 65521; b %= 65521; }
  const z = new Uint8Array(n + 4); z.set(out.subarray(0, n)); new DataView(z.buffer).setUint32(n, (b << 16 | a) >>> 0); return z;
}
function pngFile(width, height, type, rows) {
  const parts = [Uint8Array.of(137, 80, 78, 71, 13, 10, 26, 10)], chunk = (id, d) => { const b = new Uint8Array(d.length + 12), v = new DataView(b.buffer); v.setUint32(0, d.length); b.set(enc.encode(id), 4); b.set(d, 8); v.setUint32(d.length + 8, crc32(b.subarray(4, d.length + 8))); parts.push(b); };
  const ih = new Uint8Array(13), v = new DataView(ih.buffer); v.setUint32(0, width); v.setUint32(4, height); ih[8] = 8; ih[9] = type; chunk('IHDR', ih); chunk('IDAT', zlib(rows)); chunk('IEND', new Uint8Array(0));
  const out = new Uint8Array(parts.reduce((s, p) => s + p.length, 0)); let o = 0; for (const p of parts) { out.set(p, o); o += p.length; } return out;
}
/** PNG from RGBA bytes, rows from the top; the alpha channel goes when nothing is see-through. Never a palette: TORCS drops those (tgfclient/img.cpp). */
export function encodePng({ width, height, rgba }) {
  const N = width * height; if (!(width > 0 && height > 0) || rgba.length !== N * 4) throw new Error(`Image is not ${width} x ${height} RGBA`);
  let solid = true; for (let i = 3; i < rgba.length && solid; i += 4) solid = rgba[i] === 255;
  const c = solid ? 3 : 4, w = width * c, rows = new Uint8Array((w + 1) * height); let prev = new Uint8Array(w), cur = new Uint8Array(w);
  for (let y = 0; y < height; y++) {
    for (let x = 0, o = y * width * 4, p = 0; x < width; x++, o += 4) for (let j = 0; j < c; j++) cur[p++] = rgba[o + j];
    const at = y * (w + 1); let up = 0, left = 0; for (let i = 0; i < w; i++) { up += Math.abs(cur[i] - prev[i] << 24 >> 24); left += Math.abs(cur[i] - (i < c ? 0 : cur[i - c]) << 24 >> 24); }
    rows[at] = up < left ? 2 : 1; for (let i = 0; i < w; i++) rows[at + 1 + i] = cur[i] - (up < left ? prev[i] : i < c ? 0 : cur[i - c]); [prev, cur] = [cur, prev];
  }
  return pngFile(width, height, c === 3 ? 2 : 6, rows);
}
/** Width and height of a PNG file, or null. */
export function pngSize(png) { if (!png || png.length < 24 || png[0] !== 137 || png[1] !== 80) return null; const v = new DataView(png.buffer, png.byteOffset); return { width: v.getUint32(16), height: v.getUint32(20) }; }

/** DDS with mipmaps: DXT1 for solid images, DXT5 when there is an alpha channel. Both sides must be multiples of 4. */
export function encodeDds({ width, height, rgba }, { mips = true } = {}) {
  if (width % 4 || height % 4 || width < 4 || height < 4) throw new Error(`DDS needs sides that are multiples of 4, not ${width} x ${height}`);
  let alpha = false; for (let i = 3; i < rgba.length; i += 4) if (rgba[i] !== 255) { alpha = true; break; }
  const levels = [{ width, height, rgba }];
  if (mips) for (let m = levels[0]; m.width > 1 || m.height > 1;) {
    const w = Math.max(1, m.width >> 1), h = Math.max(1, m.height >> 1), d = new Uint8Array(w * h * 4);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const x0 = Math.min(m.width - 1, x * 2), x1 = Math.min(m.width - 1, x * 2 + 1), y0 = Math.min(m.height - 1, y * 2), y1 = Math.min(m.height - 1, y * 2 + 1), q = [y0 * m.width + x0, y0 * m.width + x1, y1 * m.width + x0, y1 * m.width + x1];
      for (let c = 0; c < 4; c++) d[(y * w + x) * 4 + c] = q.reduce((s, i) => s + m.rgba[i * 4 + c], 2) >> 2;
    }
    levels.push(m = { width: w, height: h, rgba: d });
  }
  const block = alpha ? 16 : 8, bytes = m => Math.max(1, m.width + 3 >> 2) * Math.max(1, m.height + 3 >> 2) * block, h = new Bytes();
  h.raw(enc.encode('DDS ')).u32(124).u32(0x1 | 0x2 | 0x4 | 0x1000 | 0x80000 | (mips ? 0x20000 : 0)).u32(height).u32(width).u32(bytes(levels[0])).u32(0).u32(levels.length);
  for (let i = 0; i < 11; i++) h.u32(0); h.u32(32).u32(4).raw(enc.encode(alpha ? 'DXT5' : 'DXT1')); for (let i = 0; i < 5; i++) h.u32(0);
  h.u32(0x1000 | (mips ? 0x400008 : 0)); for (let i = 0; i < 4; i++) h.u32(0);
  const px = new Uint8Array(64);
  for (const m of levels) {
    const out = new Uint8Array(bytes(m)); let o = 0;
    for (let y = 0; y < m.height; y += 4) for (let x = 0; x < m.width; x += 4) {
      for (let j = 0; j < 4; j++) for (let i = 0; i < 4; i++) { const s = (Math.min(m.height - 1, y + j) * m.width + Math.min(m.width - 1, x + i)) * 4, t = (j * 4 + i) * 4; px[t] = m.rgba[s]; px[t + 1] = m.rgba[s + 1]; px[t + 2] = m.rgba[s + 2]; px[t + 3] = m.rgba[s + 3]; }
      if (alpha) { alphaBlock(px, out, o); o += 8; } colourBlock(px, out, o); o += 8;
    }
    h.raw(out);
  }
  return h.done();
}
function colourBlock(px, out, o) {                  // two end colours along the main axis of the 16 pixels, 2 bits each between them
  const mean = [0, 0, 0]; for (let i = 0; i < 16; i++) for (let c = 0; c < 3; c++) mean[c] += px[i * 4 + c] / 16;
  let xx = 0, xy = 0, xz = 0, yy = 0, yz = 0, zz = 0; for (let i = 0; i < 16; i++) { const a = px[i * 4] - mean[0], b = px[i * 4 + 1] - mean[1], c = px[i * 4 + 2] - mean[2]; xx += a * a; xy += a * b; xz += a * c; yy += b * b; yz += b * c; zz += c * c; }
  let ax = [xx + xy + xz, xy + yy + yz, xz + yz + zz]; if (Math.hypot(...ax) < 1e-6) ax = [xx, yy, zz];
  for (let k = 0; k < 4; k++) { const [a, b, c] = ax, m = Math.max(Math.abs(a), Math.abs(b), Math.abs(c)) || 1; ax = [(xx * a + xy * b + xz * c) / m, (xy * a + yy * b + yz * c) / m, (xz * a + yz * b + zz * c) / m]; }
  const l = Math.hypot(...ax) || 1; ax = ax.map(v => v / l); let lo = 1e9, hi = -1e9; for (let i = 0; i < 16; i++) { const t = (px[i * 4] - mean[0]) * ax[0] + (px[i * 4 + 1] - mean[1]) * ax[1] + (px[i * 4 + 2] - mean[2]) * ax[2]; if (t < lo) lo = t; if (t > hi) hi = t; }
  const pack = t => { const c = mean.map((m, j) => clamp(m + ax[j] * t, 0, 255)); return Math.round(c[0] * 31 / 255) << 11 | Math.round(c[1] * 63 / 255) << 5 | Math.round(c[2] * 31 / 255); };
  let a = pack(hi), b = pack(lo); if (a < b) [a, b] = [b, a]; out[o] = a & 255; out[o + 1] = a >> 8; out[o + 2] = b & 255; out[o + 3] = b >> 8; if (a === b) return;       // equal ends: every index stays 0
  const un = v => [(v >> 11) * 255 / 31, (v >> 5 & 63) * 255 / 63, (v & 31) * 255 / 31], p = un(a), q = un(b), pal = [p, q, p.map((v, i) => (2 * v + q[i]) / 3), p.map((v, i) => (v + 2 * q[i]) / 3)];
  for (let i = 0; i < 16; i++) { let best = 0, d = 1e9; for (let k = 0; k < 4; k++) { const e = (px[i * 4] - pal[k][0]) ** 2 + (px[i * 4 + 1] - pal[k][1]) ** 2 + (px[i * 4 + 2] - pal[k][2]) ** 2; if (e < d) { d = e; best = k; } } out[o + 4 + (i >> 2)] |= best << (i & 3) * 2; }
}
function alphaBlock(px, out, o) {                   // DXT5: two end values and 3 bits per pixel, always the eight-step kind
  let hi = 0, lo = 255; for (let i = 0; i < 16; i++) { hi = Math.max(hi, px[i * 4 + 3]); lo = Math.min(lo, px[i * 4 + 3]); } out[o] = hi; out[o + 1] = lo; if (hi === lo) return;
  for (let half = 0; half < 2; half++) { let v = 0; for (let i = 0; i < 8; i++) { const k = Math.round((hi - px[(half * 8 + i) * 4 + 3]) / (hi - lo) * 7); v += (k === 0 ? 0 : k === 7 ? 1 : k + 1) * 2 ** (i * 3); } for (let j = 0; j < 3; j++) { out[o + 2 + half * 3 + j] = v & 255; v = Math.floor(v / 256); } }
}

// ------------------------------------------------------------------------------------------------ the circuit, checked and tidied

const DRIVE = new Set(['road', 'pit', 'kerb', 'grass', 'sand']), KINDS = new Set([...DRIVE, 'wall', 'object']);

/** Checks the input and returns a tidy copy: { name, id, half: the narrowest and most: the widest half road, meshes, mats, path, L, spawns, pit, info, warnings }. */
export function readTrack(track) {
  const warnings = [], info = track.info || {}, name = String(info.name || 'Track').trim() || 'Track', id = trackId(info.id || name), width = fin(info.width, 15);
  let path = (track.path || []).map((p, i) => { for (const k of ['x', 'y', 'z', 'heading']) if (!Number.isFinite(p[k])) throw new Error(`path[${i}].${k} is not a number`); const half = fin(p.half, width / 2); return { ...p, half, left: fin(p.left, half + 6), right: fin(p.right, half + 6), speed: fin(p.speed, 40), line: fin(p.line, 0), bank: fin(p.bank, 0), pitOffset: Number.isFinite(p.pitOffset) ? p.pitOffset : null }; });
  if (path.length > 1 && Math.hypot(path[0].x - path.at(-1).x, path[0].z - path.at(-1).z) < .05) path.pop();
  if (path.length < 8) throw new Error('path needs at least 8 samples'); let s = 0;
  path.forEach((p, i) => { const q = path[(i + 1) % path.length]; p.s = s; p.d = Math.hypot(q.x - p.x, q.z - p.z); if (p.d < 1e-3) throw new Error(`path[${i}] and the next sample are in the same place`); s += p.d; });
  { const p = path[0], q = path[1]; if (Math.cos(p.heading) * (q.x - p.x) - Math.sin(p.heading) * (q.z - p.z) < 0) throw new Error('path headings point against the driving direction'); }
  const mats = new Map((track.materials || []).map(m => [m.name, { color: [1, 1, 1], texture: null, alpha: 'opaque', kind: 'object', ...m }]));
  const meshes = (track.meshes || []).map((m, i) => tidyMesh(m, i, mats, warnings)).filter(Boolean), halves = path.map(p => p.half), t = { name, id, half: Math.min(...halves), most: Math.max(...halves), info, path, L: s, mats, meshes, textures: new Map((track.textures || []).map(x => [x.name, x])), images: track.images || {}, warnings };
  if (meshes.length && !meshes.some(m => m.kind === 'road')) warnings.push('No mesh has the kind "road": there is nothing to drive on.');
  t.pit = pitRun(path); t.spawns = sortSpawns(track.spawns, t); return t;
}
function tidyMesh(m, i, mats, warnings) {
  const mat = mats.get(m.material), label = `Mesh "${m.name ?? i}"`; if (!mat) throw new Error(`${label} uses an unknown material "${m.material}"`);
  const kind = m.kind || mat.kind || 'object'; if (!KINDS.has(kind)) throw new Error(`${label} has an unknown kind "${kind}"`);
  const P = m.positions, n = P.length / 3; if (n % 1 || m.indices.length % 3) throw new Error(`${label} is not made of whole triangles`); if (m.normals && m.normals.length !== n * 3) throw new Error(`${label} has ${m.normals.length / 3} normals for ${n} points`); if (m.uvs && m.uvs.length !== n * 2) throw new Error(`${label} has ${m.uvs.length / 2} uvs for ${n} points`);
  for (let k = 0; k < P.length; k++) if (!Number.isFinite(P[k])) throw new Error(`${label} has a position that is not a number`);
  const keep = new Uint32Array(m.indices.length), N = m.normals ? Float32Array.from(m.normals) : new Float32Array(P.length), drive = DRIVE.has(kind); let k = 0, turned = 0;
  for (let t = 0; t < m.indices.length; t += 3) {
    let a = m.indices[t], b = m.indices[t + 1], c = m.indices[t + 2]; if (a >= n || b >= n || c >= n) throw new Error(`${label} points at vertex ${Math.max(a, b, c)} of ${n}`);
    const ux = P[b * 3] - P[a * 3], uy = P[b * 3 + 1] - P[a * 3 + 1], uz = P[b * 3 + 2] - P[a * 3 + 2], vx = P[c * 3] - P[a * 3], vy = P[c * 3 + 1] - P[a * 3 + 1], vz = P[c * 3 + 2] - P[a * 3 + 2];
    let gx = uy * vz - uz * vy, gy = uz * vx - ux * vz, gz = ux * vy - uy * vx; const l = Math.hypot(gx, gy, gz); if (l < 1e-9) continue;       // no area
    let back = false; if (drive && Math.abs(gy) > .05 * l) back = gy < 0; else if (m.normals) back = gx * (N[a * 3] + N[b * 3] + N[c * 3]) + gy * (N[a * 3 + 1] + N[b * 3 + 1] + N[c * 3 + 1]) + gz * (N[a * 3 + 2] + N[b * 3 + 2] + N[c * 3 + 2]) < 0;
    if (back) { [b, c] = [c, b]; gx = -gx; gy = -gy; gz = -gz; turned++; }
    if (!m.normals) for (const v of [a, b, c]) { N[v * 3] += gx; N[v * 3 + 1] += gy; N[v * 3 + 2] += gz; }
    keep[k++] = a; keep[k++] = b; keep[k++] = c;
  }
  if (!k) { warnings.push(`${label} has no triangles with any area and was left out.`); return null; }
  for (let v = 0; v < N.length; v += 3) { const l = Math.hypot(N[v], N[v + 1], N[v + 2]), f = l > 1e-12 ? (drive && N[v + 1] < -.05 * l ? -1 : 1) / l : 0; if (f) { N[v] *= f; N[v + 1] *= f; N[v + 2] *= f; } else { N[v] = N[v + 2] = 0; N[v + 1] = 1; } }
  if (turned && turned * 20 > k / 3 && turned * 3 < k) warnings.push(`${label}: ${turned} of ${k / 3} triangles faced the wrong way and were turned round.`);
  const out = { name: String(m.name ?? `mesh${i}`), mat, kind, visible: m.visible !== false, lodOut: fin(m.lodOut, 0), positions: P, normals: N, uvs: m.uvs || null, indices: keep.subarray(0, k) };
  if (mat.doubleSided && !drive && out.visible) {                                      // these games draw front faces only, so the back is modelled
    const add = (a, f, w) => { const b = new Float32Array(a.length * 2); b.set(a); for (let j = 0; j < a.length; j++) b[a.length + j] = a[j] * f; return b; }, ix = new Uint32Array(k * 2); ix.set(out.indices); for (let j = 0; j < k; j += 3) { ix[k + j] = keep[j] + n; ix[k + j + 1] = keep[j + 2] + n; ix[k + j + 2] = keep[j + 1] + n; }
    out.positions = add(P, 1); out.normals = add(N, -1); if (out.uvs) out.uvs = add(out.uvs, 1); out.indices = ix;
  }
  return out;
}
/** Cuts a mesh into parts of at most `maxVertices` points, and into squares of `cell` metres so a game can skip what is out of view. */
export function splitMesh(m, { maxVertices = 65535, cell = 400 } = {}) {
  const P = m.positions, I = m.indices, groups = new Map();
  for (let t = 0; t < I.length; t += 3) { const x = P[I[t] * 3], z = P[I[t] * 3 + 2], key = cell ? `${Math.floor(x / cell)},${Math.floor(z / cell)}` : ''; let g = groups.get(key); if (!g) groups.set(key, g = []); g.push(t); }
  const stamp = new Int32Array(P.length / 3).fill(-1), at = new Int32Array(P.length / 3), parts = []; let round = 0;
  for (const tris of groups.values()) {
    let from = [], idx = []; round++;
    const close = () => { if (!idx.length) return; const p = new Float32Array(from.length * 3), n = new Float32Array(from.length * 3), u = m.uvs && new Float32Array(from.length * 2); from.forEach((v, i) => { for (let c = 0; c < 3; c++) { p[i * 3 + c] = P[v * 3 + c]; n[i * 3 + c] = m.normals[v * 3 + c]; } if (u) { u[i * 2] = m.uvs[v * 2]; u[i * 2 + 1] = m.uvs[v * 2 + 1]; } }); parts.push({ ...m, positions: p, normals: n, uvs: u, indices: Uint32Array.from(idx) }); from = []; idx = []; round++; };
    for (const t of tris) {
      let fresh = 0; for (let j = 0; j < 3; j++) if (stamp[I[t + j]] !== round) fresh++; if (from.length + fresh > maxVertices) close();
      for (let j = 0; j < 3; j++) { const v = I[t + j]; if (stamp[v] !== round) { stamp[v] = round; at[v] = from.length; from.push(v); } idx.push(at[v]); }
    }
    close();
  }
  return parts;
}

const side = (p, off, up = 0) => ({ x: p.x - Math.sin(p.heading) * off, y: p.y + up, z: p.z - Math.cos(p.heading) * off });      // `off` metres to the left
/** The pit lane as one run of samples: { ids, side: 1 left | -1 right, top: its offset beside the garages, first, last: the garages' part of ids }. */
function pitRun(path) {
  const n = path.length, on = path.map(p => p.pitOffset !== null); if (!on.some(Boolean) || on.every(Boolean)) return null; let best = [];
  for (let i = 0; i < n; i++) if (on[i] && !on[(i + n - 1) % n]) { const ids = []; for (let j = i; on[j % n] && ids.length < n; j++) ids.push(j % n); if (ids.length > best.length) best = ids; }
  if (best.length < 6) return null; const off = best.map(i => Math.abs(path[i].pitOffset)), runs = [];
  for (let a = 0; a < off.length; a++) { let lo = off[a], hi = lo, b = a, d = 0; while (b + 1 < off.length && Math.max(hi, off[b + 1]) - Math.min(lo, off[b + 1]) <= .2) { d += path[best[b++]].d; lo = Math.min(lo, off[b]); hi = Math.max(hi, off[b]); } runs.push({ a, b, hi, d }); }
  // the garages stand where the lane keeps its distance for at least 60 m: not at a flick that only touches a wider line, nor where it hugs a corner
  const long = runs.filter(q => q.d >= 60), top = Math.max(...(long.length ? long : runs).map(q => q.hi)), home = (long.length ? long : runs).filter(q => q.hi > top - 1).reduce((m, q) => q.d > m.d ? q : m);
  const a = best.findIndex(i => path[i].garage), b = best.findLastIndex(i => path[i].garage); if (b - a > 4) Object.assign(home, { a, b, hi: Math.max(...off.slice(a, b + 1)) });
  return { ids: best, side: Math.sign(path[best[home.a]].pitOffset) || 1, top: home.hi, first: home.a, last: home.b };
}
const walk = (t, s) => { const { path, L } = t; s = (s % L + L) % L; let a = 0, b = path.length - 1; while (a < b) { const m = a + b + 1 >> 1; if (path[m].s <= s) a = m; else b = m - 1; } const p = path[a], q = path[(a + 1) % path.length], f = (s - p.s) / p.d, m = (u, v) => u + (v - u) * f; return { i: a, x: m(p.x, q.x), y: m(p.y, q.y), z: m(p.z, q.z), heading: p.heading + wrap(q.heading - p.heading) * f, left: m(p.left, q.left), right: m(p.right, q.right), half: m(p.half, q.half), bank: m(p.bank, q.bank), line: m(p.line, q.line) }; };

function madeSpawns(t, want) {
  const { path, L, half, pit } = t, out = {}, put = (p, off) => ({ ...side(p, off, -Math.tan(p.bank) * clamp(off, -p.half, p.half)), heading: p.heading });
  if (want.grid) { const n = clamp(Math.round(fin(t.info.grid, fin(t.info.pits, 24))), 2, Math.max(2, Math.min(60, Math.floor(L * .4 / 8)))), o = p => Math.min(3.2, p.half * .45); out.grid = Array.from({ length: n }, (_, i) => { const p = walk(t, -8 - i * 8); return put(p, i % 2 ? -o(p) : o(p)); }); }
  if (want.pit) {
    const want = clamp(Math.round(fin(t.info.pits, 24)), 2, 60); let a, b, off;
    if (pit) { a = path[pit.ids[pit.first]].s; b = path[pit.ids[pit.last]].s; if (b < a) b += L; const rim = Math.min(12, (b - a) / 10); a += rim; b -= rim; off = pit.side * (pit.top + 3.4); } else { a = 30; b = Math.min(L * .3, 30 + want * 9); off = half - 1.6; }
    const n = clamp(Math.floor((b - a) / 6), 2, want), gap = (b - a) / n; if (n < want) t.warnings.push(`There is room for ${n} pit boxes at 6 m each, not ${want}.`);
    out.pit = Array.from({ length: n }, (_, i) => put(walk(t, a + gap * (i + .5)), off));
  }
  if (want.hotlap) out.hotlap = [put(walk(t, -Math.min(300, L * .2)), 0)];
  if (want.gate) out.gate = [0, L / 3, L * 2 / 3].map(s => { const p = walk(t, s); return { L: { ...side(p, p.left + 1), heading: p.heading }, R: { ...side(p, -p.right - 1), heading: p.heading } }; });
  return out;
}
const SPAWN = /^(AC_START|AC_PIT|AC_HOTLAP_START|AC_TIME|grid|pit|hotlap|gate)_(\d+)(?:_([LR]))?$/i;
function sortSpawns(list, t) {
  const got = { grid: [], pit: [], hotlap: [], gate: [] }, by = (a, b) => a.k - b.k;
  for (const s of list || []) {
    const m = SPAWN.exec(s.name); if (!m || !m[3] !== !/time|gate/i.test(m[1])) { t.warnings.push(`Spawn point "${s.name}" has a name I do not know and was left out.`); continue; } for (const k of ['x', 'y', 'z']) if (!Number.isFinite(s[k])) throw new Error(`Spawn point "${s.name}" has no ${k}`);
    const v = { x: s.x, y: s.y, z: s.z, heading: fin(s.heading, 0), k: +m[2] }, what = { ac_start: 'grid', ac_pit: 'pit', ac_hotlap_start: 'hotlap', ac_time: 'gate' }[m[1].toLowerCase()] || m[1].toLowerCase(); if (what === 'gate') { let g = got.gate.find(q => q.k === v.k); if (!g) got.gate.push(g = { k: v.k }); g[m[3].toUpperCase()] = v; } else got[what].push(v);
  }
  got.gate = got.gate.filter(g => g.L && g.R); for (const k in got) got[k].sort(by);
  const made = madeSpawns(t, { grid: got.grid.length < 2, pit: got.pit.length < 2, hotlap: !got.hotlap.length, gate: got.gate.length < 2 }); for (const k in made) got[k] = made[k]; got.gate.length = Math.min(3, got.gate.length);
  for (const [i, g] of got.gate.entries()) { const p = t.path[nearest(t.path, (g.L.x + g.R.x) / 2, (g.L.y + g.R.y) / 2, (g.L.z + g.R.z) / 2)], lat = q => -(q.x - p.x) * Math.sin(p.heading) - (q.z - p.z) * Math.cos(p.heading); if (lat(g.L) < lat(g.R)) { [g.L, g.R] = [g.R, g.L]; t.warnings.push(`Timing gate ${i} had left and right swapped; corrected.`); } }
  return got;
}
const nearest = (path, x, y, z) => { let b = 0, d = Infinity; path.forEach((p, i) => { const e = (p.x - x) ** 2 + (p.z - z) ** 2 + 9 * (p.y - y) ** 2; if (e < d) { d = e; b = i; } }); return b; };
/** Grid, pit boxes, hotlap start and timing gates worked out from the path alone, in the form `track.spawns` takes. */
export function spawnsFromPath(track) {
  const s = readTrack({ ...track, meshes: [], materials: [], textures: [], spawns: [] }).spawns, o = (name, p) => ({ name, x: p.x, y: p.y, z: p.z, heading: p.heading });
  return [...s.grid.map((p, i) => o(`grid_${i}`, p)), ...s.pit.map((p, i) => o(`pit_${i}`, p)), o('hotlap_0', s.hotlap[0]), ...s.gate.flatMap((g, i) => [o(`gate_${i}_L`, g.L), o(`gate_${i}_R`, g.R)])];
}

const pow2 = v => v > 0 && (v & v - 1) === 0;
/** Picks a file for each material's picture, painting plain colours where there is none. mode: 'kn5' (DDS or PNG), 'png'. */
class Pictures {
  constructor(t, mode) { this.t = t; this.mode = mode; this.files = new Map(); this.byKey = new Map(); }
  add(key, base, make) { let f = this.byKey.get(key); if (!f) { const { ext, data } = make(); let n = `${base}.${ext}`; for (let i = 2; this.files.has(n); i++) n = `${base}_${i}.${ext}`; this.files.set(n, data); this.byKey.set(key, f = n); } return f; }
  of(mat, { prefix = '', plain = true, tint = true } = {}) {
    const { t } = this, src = mat.texture == null ? null : t.textures.get(mat.texture); if (mat.texture != null && !src) this.warn(`Material "${mat.name}" uses the texture "${mat.texture}", which is not there; its plain colour is used.`);
    const rgb = mat.color.map(c => Math.round(clamp(c, 0, 1) * 255)), white = rgb.every(c => c > 252), base = src && prefix + (ascii(src.name).toLowerCase().replace(/\.(png|dds|jpe?g|tga)$/, '').replace(/[^a-z0-9_-]+/g, '_') || 'texture');
    if (!src) { if (!plain) return null; const a = Math.round(clamp(fin(mat.opacity, 1), 0, 1) * 255), hex = [...rgb, ...(a < 255 ? [a] : [])].map(v => v.toString(16).padStart(2, '0')).join(''), px = new Uint8Array(8 * 8 * 4); for (let i = 0; i < px.length; i += 4) px.set([...rgb, a], i); return this.add(`#${hex}`, `${prefix}color_${hex}`, () => ({ ext: 'png', data: encodePng({ width: 8, height: 8, rgba: px }) })); }
    if (src.rgba) return this.add(`${prefix}${src.name}|${tint ? rgb : ''}`, base + (tint && !white ? `_${rgb.map(v => v.toString(16).padStart(2, '0')).join('')}` : ''), () => {
      let img = src; if (tint && !white) { const d = Uint8Array.from(src.rgba); for (let i = 0; i < d.length; i += 4) for (let c = 0; c < 3; c++) d[i + c] = Math.round(d[i + c] * rgb[c] / 255); img = { width: src.width, height: src.height, rgba: d }; }
      return this.mode === 'kn5' && pow2(src.width) && pow2(src.height) && src.width > 3 && src.height > 3 ? { ext: 'dds', data: encodeDds(img) } : { ext: 'png', data: encodePng(img) };
    });
    if (!pngSize(src.png)) throw new Error(`Texture "${src.name}" is neither a PNG file nor RGBA`); if (tint && !white) this.warn(`Material "${mat.name}" tints a finished PNG; the tint is lost. Give the texture as RGBA to keep it.`);
    return this.add(`${prefix}${src.name}`, base, () => ({ ext: 'png', data: src.png }));
  }
  warn(s) { if (!this.t.warnings.includes(s)) this.t.warnings.push(s); }
}

// ------------------------------------------------------------------------------------------------ drawings of the circuit

/** Soft-edged closed line through `pts` ([x, y] in pixels) as a PNG: 16 steps between the two colours. */
function drawLoop(width, height, strokes, back) {
  const mask = new Uint8Array(width * height), pal = [back]; let base = 0;
  for (const { pts, r, color, closed = true } of strokes) {
    const ink = new Float32Array(width * height); for (let i = 0; i < pts.length - (closed ? 0 : 1); i++) { const [ax, ay] = pts[i], [bx, by] = pts[(i + 1) % pts.length], dx = bx - ax, dy = by - ay, q = dx * dx + dy * dy || 1; const x1 = Math.min(width - 1, Math.ceil(Math.max(ax, bx) + r + 1)), y1 = Math.min(height - 1, Math.ceil(Math.max(ay, by) + r + 1)); for (let y = Math.max(0, Math.floor(Math.min(ay, by) - r - 1)); y <= y1; y++) for (let x = Math.max(0, Math.floor(Math.min(ax, bx) - r - 1)); x <= x1; x++) { const f = clamp(((x + .5 - ax) * dx + (y + .5 - ay) * dy) / q, 0, 1), a = r + .5 - Math.hypot(x + .5 - ax - dx * f, y + .5 - ay - dy * f); if (a > ink[y * width + x]) ink[y * width + x] = a; } }
    for (let k = 1; k <= 7; k++) { const f = k / 7, a = color[3] * f + back[3] * (1 - f); pal.push([0, 1, 2].map(c => Math.round(back[3] ? back[c] + (color[c] - back[c]) * f : color[c])).concat(Math.round(a))); }
    for (let i = 0; i < ink.length; i++) if (ink[i] > 0) { const k = Math.round(Math.min(1, ink[i]) * 7); if (k) mask[i] = base + k; } base += 7;
  }
  const rgba = new Uint8Array(width * height * 4); for (let i = 0; i < mask.length; i++) { const c = pal[mask[i]], o = i * 4; rgba[o] = c[0]; rgba[o + 1] = c[1]; rgba[o + 2] = c[2]; rgba[o + 3] = c[3]; } return encodePng({ width, height, rgba });
}
function fitLoop(t, w, h, pad) { const xs = t.path.map(p => p.x), zs = t.path.map(p => p.z), x0 = Math.min(...xs), x1 = Math.max(...xs), z0 = Math.min(...zs), z1 = Math.max(...zs), k = Math.min((w - 2 * pad) / Math.max(1, x1 - x0), (h - 2 * pad) / Math.max(1, z1 - z0)), ox = (w - (x1 - x0) * k) / 2, oy = (h - (z1 - z0) * k) / 2; return t.path.map(p => [ox + (p.x - x0) * k, oy + (p.z - z0) * k]); }
const outlinePng = t => drawLoop(512, 512, [{ pts: fitLoop(t, 512, 512, 24), r: 5, color: [255, 255, 255, 255] }], [255, 255, 255, 0]);
function previewPng(t, w, h) { const pts = fitLoop(t, w, h, h * .14); return drawLoop(w, h, [{ pts, r: h / 50, color: [240, 242, 238, 255] }, { pts: [pts[0], pts[1]], closed: false, r: h / 32, color: [226, 58, 15, 255] }], [38, 62, 52, 255]); }

// ------------------------------------------------------------------------------------------------ Assetto Corsa
// KN5 version 5: github.com/moppius/blender-assetto-corsa-tools, github.com/gro-ove/actools (Kn5File), github.com/kimond/maptotrack.
// Names, surfaces, folders: assettocorsamods.net/goto/post?id=17, id=1899, id=22653. AI line version 7: actools (AiFile), maptotrack.
// The game's frame is the input frame. Images start at the top, so v is flipped. A dummy looks along its own Z, Y is up.

/** Row-by-row 4x4 for a node standing at p and looking along its heading. */
export function dummyMatrix(p, up = 0) { const c = Math.cos(p.heading), s = Math.sin(p.heading); return [-s, 0, -c, 0, 0, 1, 0, 0, c, 0, -s, 0, p.x, p.y + up, p.z, 1]; }
const IDENTITY = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];

/** Low-level KN5 writer. textures: [{ name, data }]. materials: [{ name, shader, blend, alphaTested, depth, props: [{ name, a, b?, c?, d? }],
 *  maps: [{ slot, texture }] }]. nodes: [{ name, matrix }] or [{ name, positions, normals, uvs, indices, material: index, visible, castShadows,
 *  transparent, layer, lodIn, lodOut }], all children of one root. */
export function writeKn5({ root = 'track', textures, materials, nodes }) {
  const b = new Bytes().raw(enc.encode('sc6969')).u32(5).i32(textures.length); for (const t of textures) b.i32(1).str(t.name).u32(t.data.length).raw(t.data);
  b.i32(materials.length);
  for (const m of materials) {
    b.str(m.name).str(m.shader).u8(m.blend || 0).u8(m.alphaTested ? 1 : 0).i32(m.depth || 0).u32(m.props.length); for (const p of m.props) b.str(p.name).f32(p.a || 0).f32(...(p.b || [0, 0])).f32(...(p.c || [0, 0, 0])).f32(...(p.d || [0, 0, 0, 0]));
    b.u32(m.maps.length); m.maps.forEach((x, i) => b.str(x.slot).u32(i).str(x.texture));
  }
  b.u32(1).str(root).u32(nodes.length).u8(1).f32(...IDENTITY);
  for (const n of nodes) {
    if (!n.positions) { b.u32(1).str(n.name).u32(0).u8(1).f32(...n.matrix); continue; }
    const P = n.positions, N = n.normals, U = n.uvs, I = n.indices, count = P.length / 3; if (count > 65535) throw new Error(`${n.name} has ${count} points; a KN5 mesh holds 65535`); if (!(n.material < materials.length)) throw new Error(`${n.name} has no material`);
    const T = tangents(P, N, U, I), v = new Float32Array(count * 11), box = [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity];
    for (let i = 0, o = 0; i < count; i++) { for (let c = 0; c < 3; c++) { const p = P[i * 3 + c]; v[o + c] = p; v[o + 3 + c] = N[i * 3 + c]; v[o + 8 + c] = T[i * 3 + c]; if (p < box[c]) box[c] = p; if (p > box[c + 3]) box[c + 3] = p; } if (U) { v[o + 6] = U[i * 2]; v[o + 7] = 1 - U[i * 2 + 1]; } o += 11; }
    const mid = [0, 1, 2].map(c => (box[c] + box[c + 3]) / 2); let r = 0; for (let i = 0; i < count; i++) r = Math.max(r, Math.hypot(P[i * 3] - mid[0], P[i * 3 + 1] - mid[1], P[i * 3 + 2] - mid[2]));
    b.u32(2).str(n.name).u32(0).u8(1).u8(n.castShadows === false ? 0 : 1).u8(1).u8(n.transparent ? 1 : 0).u32(count).raw(v).u32(I.length).raw(Uint16Array.from(I)).u32(n.material).u32(n.layer || 0).f32(n.lodIn || 0, n.lodOut || 0, ...mid, r).u8(n.visible === false ? 0 : 1);
  }
  return b.done();
}
function tangents(P, N, U, I) {
  const T = new Float32Array(P.length);
  if (U) for (let t = 0; t < I.length; t += 3) { const [a, b, c] = [I[t], I[t + 1], I[t + 2]], u1 = U[b * 2] - U[a * 2], v1 = U[b * 2 + 1] - U[a * 2 + 1], u2 = U[c * 2] - U[a * 2], v2 = U[c * 2 + 1] - U[a * 2 + 1], d = u1 * v2 - u2 * v1; if (Math.abs(d) < 1e-14) continue; for (let k = 0; k < 3; k++) { const x = ((P[b * 3 + k] - P[a * 3 + k]) * v2 - (P[c * 3 + k] - P[a * 3 + k]) * v1) / d; T[a * 3 + k] += x; T[b * 3 + k] += x; T[c * 3 + k] += x; } }
  for (let i = 0; i < T.length; i += 3) { const nx = N[i], ny = N[i + 1], nz = N[i + 2], d = T[i] * nx + T[i + 1] * ny + T[i + 2] * nz; let x = T[i] - nx * d, y = T[i + 1] - ny * d, z = T[i + 2] - nz * d, l = Math.hypot(x, y, z); if (!(l > 1e-9)) { [x, y, z] = Math.abs(nx) < .9 ? [1 - nx * nx, -nx * ny, -nx * nz] : [-nz * nx, -nz * ny, 1 - nz * nz]; l = Math.hypot(x, y, z) || 1; } T[i] = x / l; T[i + 1] = y / l; T[i + 2] = z / l; }
  return T;
}
/** Shader set-up for one material. Values follow the open exporters: 0.4 ambient and diffuse, a slight shine on asphalt. */
function acMaterial(name, m, texture) {
  const road = m.kind === 'road' || m.kind === 'pit', v = (n, a) => ({ name: n, a }), props = [v('ksAmbient', .4), v('ksDiffuse', .4), v('ksSpecular', road ? .12 : 0), v('ksSpecularEXP', road ? 30 : 1), { name: 'ksEmissive', a: 0, c: [0, 0, 0] }, v('ksAlphaRef', m.alpha === 'test' ? .5 : 0)];
  return { name, shader: m.alpha === 'test' ? 'ksPerPixelAT' : 'ksPerPixel', blend: m.alpha === 'blend' ? 1 : 0, alphaTested: m.alpha === 'test', depth: m.alpha === 'blend' ? 1 : 0, props, maps: [{ slot: 'txDiffuse', texture }] };
}
const AC_KEY = { road: 'ROAD', pit: 'PITS', kerb: 'KERB', grass: 'GRASS', sand: 'SAND', wall: 'WALL' };

/** The whole circuit as one KN5 file. names(mesh, number) gives each part its name. */
function trackKn5(t, { cell = 400, names, materialName = m => m.name, extra = [] }) {
  const pics = new Pictures(t, 'kn5'), materials = [], index = new Map(), nodes = []; let k = 0;
  const matOf = (mat, kind) => { const key = `${kind}|${mat.name}`; if (!index.has(key)) { index.set(key, materials.length); let n = materialName({ ...mat, kind }, materials.length); while (materials.some(x => x.name === n)) n += '_2'; materials.push(acMaterial(n, { ...mat, kind }, pics.of(mat))); } return index.get(key); };
  for (const m of t.meshes) for (const part of splitMesh(m, { cell })) nodes.push({ ...part, name: names(m, k++), material: matOf(m.mat, m.kind), castShadows: !DRIVE.has(m.kind) && m.mat.alpha !== 'blend', transparent: m.mat.alpha === 'blend' });
  nodes.push(...extra); if (!materials.length) materials.push(acMaterial('plain', { kind: 'object', alpha: 'opaque' }, pics.of({ name: 'plain', color: [.5, .5, .5], texture: null })));
  return { kn5: writeKn5({ root: t.id, textures: [...pics.files].map(([name, data]) => ({ name, data })), materials, nodes }), nodes, materials };
}

/** Smooth points along the closed path, `off(sample)` metres to its left. ids: only these samples, as an open line. */
function spline(t, off, { ids = null, step = 2 } = {}) {
  const closed = !ids, list = (ids || t.path.map((_, i) => i)).map((i, k) => { const p = t.path[i], o = off(p, k); return { ...side(p, o, -Math.tan(p.bank) * clamp(o, -p.half, p.half)), v: p.speed, o, p }; }), n = list.length, out = [], get = i => closed ? list[(i + n) % n] : list[clamp(i, 0, n - 1)];
  for (let i = 0; i < (closed ? n : n - 1); i++) { const a = get(i - 1), b = get(i), c = get(i + 1), d = get(i + 2), k = Math.max(1, Math.round(Math.hypot(c.x - b.x, c.z - b.z) / step)), cr = (q, f) => .5 * (2 * b[q] + (c[q] - a[q]) * f + (2 * a[q] - 5 * b[q] + 4 * c[q] - d[q]) * f * f + (3 * b[q] - a[q] - 3 * c[q] + d[q]) * f * f * f), li = (u, v, f) => u + (v - u) * f; for (let j = 0; j < k; j++) { const f = j / k; out.push({ x: cr('x', f), y: cr('y', f), z: cr('z', f), v: li(b.v, c.v, f), o: li(b.o, c.o, f), half: li(b.p.half, c.p.half, f), bank: li(b.p.bank, c.p.bank, f) }); } }
  if (!closed) { const e = list.at(-1); out.push({ x: e.x, y: e.y, z: e.z, v: e.v, o: e.o, half: e.p.half, bank: e.p.bank }); } return out;
}
/** Assetto Corsa AI line, version 7. pts: [{ x, y, z, v (m/s), l, r (metres to the road's edges) }]. */
export function writeAiLine(pts, { closed = true } = {}) {
  const n = pts.length, at = i => closed ? pts[(i % n + n) % n] : pts[clamp(i, 0, n - 1)], d = pts.map((p, i) => { const q = at(i + 1); return Math.hypot(q.x - p.x, q.y - p.y, q.z - p.z); }), b = new Bytes().i32(7).i32(n).i32(0).i32(n); let s = 0;
  pts.forEach((p, i) => { b.f32(p.x, p.y, p.z, s).i32(i); s += d[i]; }); b.i32(n);
  pts.forEach((p, i) => {
    const a = at(i - 1), c = at(i + 1), fx = c.x - a.x, fy = c.y - a.y, fz = c.z - a.z, l = Math.hypot(fx, fy, fz) || 1, A = at(i - 3), C = at(i + 3), cross = Math.abs((p.x - A.x) * (C.z - A.z) - (p.z - A.z) * (C.x - A.x)), R = cross > 1e-6 ? Math.hypot(p.x - A.x, p.z - A.z) * Math.hypot(C.x - p.x, C.z - p.z) * Math.hypot(C.x - A.x, C.z - A.z) / (2 * cross) : 1e4;
    const acc = d[i] ? (c.v * c.v - p.v * p.v) / (2 * d[i]) : 0, slow = acc < -.6;
    b.f32(p.v, slow ? 0 : 1, slow ? clamp(-acc / 12, .1, 1) : 0, 0, clamp(R, 3, 1e4), p.l, p.r, 0, Math.atan2(fx / l, fz / l), 0, 1, 0, d[i], fx / l, fy / l, fz / l, 0, fy / (Math.hypot(fx, fz) || 1));
  });
  return b.i32(0).done();
}
function pitLine(t) {                               // from 60 m before the lane, through it, to 60 m after: starts and ends on the racing line
  const { path, pit } = t, n = path.length, k = pit.ids.length, a = path[pit.ids[0]].pitOffset, b = path[pit.ids[k - 1]].pitOffset, ease = f => f * f * (3 - 2 * f), lim = fin(t.info.pitSpeed, 22.2);
  // the wider the road, the longer the way across it between racing line and pit lane
  const far = (i, o) => Math.max(15, Math.ceil(Math.abs(o - path[(i + n) % n].line) * 1.2)), lead = far(pit.ids[0] - 15, a), tail = far(pit.ids[k - 1] + 15, b); if (k + lead + tail >= n) return null; const ids = Array.from({ length: k + lead + tail }, (_, i) => (pit.ids[0] - lead + i + n) % n);
  return spline(t, (p, i) => i < lead ? p.line + (a - p.line) * ease(i / lead) : i >= lead + k ? p.line + (b - p.line) * ease((lead + tail + k - 1 - i) / tail) : p.pitOffset, { ids }).map(p => ({ ...p, v: Math.min(p.v, lim), l: 3, r: 3 }));
}

/** A complete Assetto Corsa track. Options: cell (metres per visual chunk, 400), ai (write the AI lines, true), version. */
export function assettoCorsa(track, { cell = 400, ai = true, version = '1.0' } = {}) {
  const t = readTrack(track), { id, spawns: S, warnings } = t, dir = `content/tracks/${id}/`, files = [], add = (p, data) => files.push({ path: dir + p, data }), dum = (name, p, up) => ({ name, matrix: dummyMatrix(p, up) });
  const extra = [...S.grid.map((p, i) => dum(`AC_START_${i}`, p, 1)), ...S.pit.map((p, i) => dum(`AC_PIT_${i}`, p, 1)), dum('AC_HOTLAP_START_0', S.hotlap[0], 1), ...S.gate.flatMap((g, i) => [dum(`AC_TIME_${i}_L`, g.L, .5), dum(`AC_TIME_${i}_R`, g.R, .5)])];
  if (S.pit.length < S.grid.length) warnings.push(`${S.grid.length} grid slots but ${S.pit.length} pit boxes: the game fills ${S.pit.length} cars.`); const far = Math.max(...t.path.map(p => Math.max(Math.abs(p.x), Math.abs(p.z)))); if (far > 7500) warnings.push(`The circuit reaches ${Math.round(far)} m from the origin; Assetto Corsa's world ends near 8000 m.`);
  // a number and a surface key make ground; WALL anywhere in a name makes a wall; nothing else may contain either
  const visual = s => `vis_${(ascii(s).replace(/[^A-Za-z0-9_]+/g, '_').replace(/wall/gi, 'wal_l').replace(/^AC_/i, 'A_') || 'mesh').slice(0, 40)}`;
  const { kn5 } = trackKn5(t, { cell, extra, names: (m, k) => m.kind === 'object' ? `${visual(m.name)}_${k}` : `${k + 1}${AC_KEY[m.kind]}_${k}` }); add(`${id}.kn5`, kn5);

  const xs = t.path.map(p => p.x), zs = t.path.map(p => p.z), pad = 20 + 2 * t.most, x0 = Math.min(...xs) - pad, z0 = Math.min(...zs) - pad, W = Math.ceil(Math.max(...xs) + pad - x0), H = Math.ceil(Math.max(...zs) + pad - z0);
  add('map.png', t.images.map || drawLoop(W, H, [{ pts: t.path.map(p => [p.x - x0, p.z - z0]), r: Math.max(7, t.most), color: [255, 255, 255, 255] }], [255, 255, 255, 0]));
  add('data/map.ini', crlf(['[PARAMETERS]', `WIDTH=${W}`, `HEIGHT=${H}`, 'MARGIN=20', 'SCALE_FACTOR=1', 'MAX_SIZE=1600', `X_OFFSET=${num(-x0, 3)}`, `Z_OFFSET=${num(-z0, 3)}`, 'DRAWING_SIZE=10']));
  // ROAD, KERB, GRASS and SAND come from the game itself. WALL must never be listed: that would make walls drivable.
  add('data/surfaces.ini', crlf(['[SURFACE_0]', 'KEY=PITS', 'FRICTION=1', 'DAMPING=0', 'WAV=', 'WAV_PITCH=0', 'FF_EFFECT=NULL', 'DIRT_ADDITIVE=0', 'IS_VALID_TRACK=1', 'BLACK_FLAG_TIME=0', 'SIN_HEIGHT=0', 'SIN_LENGTH=0', 'IS_PITLANE=1', 'VIBRATION_GAIN=0', 'VIBRATION_LENGTH=0']));
  add('data/lighting.ini', crlf(['[LIGHTING]', 'SUN_PITCH_ANGLE=35', 'SUN_HEADING_ANGLE=45'])); add('data/cameras.ini', acCameras(t));
  const boxes = Math.min(S.pit.length, S.grid.length), info = t.info, json = { name: t.name, description: info.description || `${t.name}, a generated circuit of ${Math.round(fin(info.length, t.L))} m.`, tags: ['circuit', 'generated', ...(info.country ? [String(info.country).toLowerCase()] : [])], geotags: [], country: info.country || '', city: info.city || '', length: `${Math.round(fin(info.length, t.L))}`, width: [...new Set([t.half, t.most].map(v => Math.round(v * 2)))].join('-'), pitboxes: `${boxes}`, run: 'circuit', author: info.author || '', version, year: fin(info.year, new Date().getFullYear()) };
  add('ui/ui_track.json', JSON.stringify(json, null, 2)); add('ui/preview.png', t.images.preview || previewPng(t, 355, 200)); add('ui/outline.png', t.images.outline || outlinePng(t));
  if (ai) { add('ai/fast_lane.ai', writeAiLine(spline(t, p => p.line).map(p => ({ ...p, l: Math.max(.5, p.half - p.o), r: Math.max(.5, p.half + p.o) })))); const lane = t.pit && pitLine(t); if (lane) add('ai/pit_lane.ai', writeAiLine(lane, { closed: false })); else warnings.push('This circuit has no pit lane, so computer drivers cannot use the pits.'); }
  add('README.txt', crlf([`${t.name} for Assetto Corsa`, '', 'Install: unpack this archive into the game folder (the one with acs.exe), so that', `content\\tracks\\${id}\\${id}.kn5 exists. Content Manager also takes the archive by drag and drop.`, '', 'This track was written by a program and has not been tried in the game by its maker.', '', 'If computer drivers misbehave, or the game stops while loading:', `1. Delete the folder content\\tracks\\${id}\\ai and try again. Driving alone needs no ai folder.`, '2. To give the computer drivers a line of your own, drive a clean lap and a trip through the pits with the',
    "   game's AI recording app, then remove '.candidate' from the names of the files it leaves in the ai folder.", '', `Pit boxes: ${S.pit.length}. Grid slots: ${S.grid.length}. Length: ${Math.round(t.L)} m.`]));
  return { id, files, warnings };
}
function acCameras(t) {                             // one every 250 m or so, just inside the barrier on the outside of the bend, following the car
  const n = clamp(Math.round(t.L / 250), 4, 60), v = a => a.map(x => num(x, 3)).join(' ,'), out = ['[HEADER]', 'VERSION=3', `CAMERA_COUNT=${n}`, 'SET_NAME=TV 1'];
  for (let i = 0; i < n; i++) {
    const a = i / n, b = (i + 1) / n, p = walk(t, t.L * (a + b) / 2), turn = wrap(walk(t, t.L * b).heading - walk(t, t.L * a).heading), left = turn < 0, pos = side(p, left ? Math.max(p.half + 1, p.left - 1) : -Math.max(p.half + 1, p.right - 1), 6), f = [p.x - pos.x, p.y - pos.y, p.z - pos.z], l = Math.hypot(...f);
    out.push('', `[CAMERA_${i}]`, `NAME=CAM_${i}`, `POSITION=${v([pos.x, pos.y, pos.z])}`, `FORWARD=${v(f.map(x => x / l))}`, 'UP=0 ,1 ,0', 'MIN_FOV=10', 'MAX_FOV=45', `IN_POINT=${num(a, 5)}`, `OUT_POINT=${num(b, 5)}`, 'SHADOW_SPLIT0=120', 'SHADOW_SPLIT1=250', 'SHADOW_SPLIT2=600', 'NEAR_PLANE=2', 'FAR_PLANE=15000', 'MIN_EXPOSURE=0.35', 'MAX_EXPOSURE=0.55', 'DOF_FACTOR=0', 'DOF_RANGE=10000', 'DOF_FOCUS=0', 'DOF_MANUAL=0', 'SPLINE=', 'SPLINE_ROTATION=0', 'FOV_GAMMA=1', 'SPLINE_ANIMATION_LENGTH=15', 'IS_FIXED=0');
  }
  return crlf(out);
}

// ------------------------------------------------------------------------------------------------ rFactor 1 and F1 Challenge '99-'02
// Waypoints: github.com/shovas/guitarmaen-aiw-cam-editor (AIWhelp.txt and the editor's own load and save code). Folder, GDB and SCN:
// simwiki.net/files/3dsimed/GPL-to-rFactor-track-conversion-tutorial.pdf. SCN keys: docs.studio-397.com/x/iwFDAg.
// These games are left-handed: ISI (x, y, z) = (x, y, -z) of the input, so Z points north. Ori is (pitch, yaw, roll), forward = (-sin yaw, -cos yaw).
// Their GMT and MTS meshes have no published layout, so the shapes travel as a model that 3DSimED opens and exports.

const isi = (x, y, z) => `(${num(x, 4)},${num(y, 4)},${num(-z, 4)})`, isiYaw = h => Math.atan2(-Math.cos(h), -Math.sin(h));
/** AIW text. game: 'rfactor' or 'f1c'. turn: true turns the circuit half round (x and z negated) to match a model that came out that way. */
export function writeAiw(track, { game = 'rfactor', turn = false } = {}) { return aiw(track.spawns?.grid ? track : readTrack(track), game, turn); }
function aiw(t, game, turn) {
  const f1c = game === 'f1c', { path, L, half, pit, spawns: S } = t, n = path.length, k = turn ? -1 : 1, W = [], P = p => isi(p.x * k, p.y, p.z * k), H = h => turn ? h + Math.PI : h, s1 = L / 3, s2 = L * 2 / 3, sector = s => s < s1 ? 0 : s < s2 ? 1 : 2;
  const grid = S.grid.slice(0, 104), boxes = S.pit.slice(0, 52); if (S.pit.length > 52) t.warnings.push('Only the first 52 pit boxes are used.');
  path.forEach((p, i) => W.push({ ...p, width: [p.half, p.half, p.left, p.right], line: -p.line, prev: (i + n - 1) % n, next: (i + 1) % n, link: -1, id: 0, flag: 0 }));
  const lane = []; if (pit) { const a = path[pit.ids[0]].pitOffset, b = path[pit.ids.at(-1)].pitOffset, m = pit.ids.length, reach = o => Math.abs(o) > 10 ? Math.min(Math.ceil(Math.abs(o) * 1.2), (n - m) >> 2) : 0, lead = reach(a), tail = reach(b), ease = f => f * f * (3 - 2 * f);      // on a runway the way to the pits begins in the middle, well before the lane
    const ids = Array.from({ length: lead + m + tail }, (_, j) => (pit.ids[0] - lead + j + n) % n), before = (ids[0] + n - 1) % n, after = (ids.at(-1) + 1) % n; ids.forEach((i, j) => { const p = path[i], q = side(p, j < lead ? a * ease((j + 1) / (lead + 1)) : j >= lead + m ? b * ease((ids.length - j) / (tail + 1)) : p.pitOffset); lane.push(W.length); W.push({ ...p, ...q, width: [3, 3, 4, 4], line: 0, prev: j ? W.length - 1 : before, next: W.length + 1, link: -1, id: 1, flag: 0 }); }); W[lane.at(-1)].next = after; W[before].link = lane[0]; const g = pitGates(t); if (g) { const j = Math.max(0, ids.indexOf(g.in) - 1); W[lane[j]].event = true; } }
  const free = (list, { x, y, z }, back) => { let b = 0, d = Infinity; list.forEach((w, j) => { const e = (W[w].x - x) ** 2 + (W[w].z - z) ** 2 + 9 * (W[w].y - y) ** 2; if (e < d) { d = e; b = j; } }); const m = list.length, ring = list[0] === 0; for (let j = back; j < m; j++) { const q = b - j; if (q < 0 && !ring) break; const w = list[(q + m) % m]; if (W[w].link === -1) return (q + m) % m; } return -1; };
  const main = path.map((_, i) => i); let lost = 0;
  grid.forEach((g, i) => { const j = free(main, g, 2); if (j < 0) { lost++; return; } W[j].link = W.length; W.push({ ...g, s: W[j].s, width: [2, 2, 2, 2], line: 0, prev: j, next: W.length, link: -1, id: 2 + i, flag: 1 }); });
  boxes.forEach((g, i) => { const list = lane.length ? lane : main, j = free(list, g, 2); if (j < 0) { lost++; return; } const from = list[j]; W[from].link = W.length; W.push({ ...g, s: W[from].s, width: [2, 2, 2, 2], line: 0, prev: from, next: W.length, link: list[Math.min(list.length - 1, j + 4)], id: 106 + i, flag: 1 }); });
  if (lost) t.warnings.push(`${lost} grid or pit places had no free waypoint nearby: computer drivers cannot use them.`);
  const spot = (p, a = 'Pos', b = 'Ori', pre = '') => [`${a}=(${pre}${P(p).slice(1)}`, `${b}=(${pre}0.000,${num(isiYaw(H(p.heading)), 4)},0.000)`], list = (name, l) => [`[${name}]`, ...l.flatMap((p, i) => [`GridIndex=${i}`, ...spot(p)]), ''];
  const gap = boxes.length > 1 ? Math.min(6, Math.hypot(boxes[1].x - boxes[0].x, boxes[1].z - boxes[0].z) / 3) : 5, along = (p, d) => ({ ...p, x: p.x + Math.cos(p.heading) * d, z: p.z - Math.sin(p.heading) * d });
  const out = ['[Features]', `pitlanes=${pit ? 1 : 0}`, `startinggrid=${grid.length}`, `pitspots=${boxes.length}`, 'garagespots=3', '', ...list('GRID', grid)]; if (!f1c) out.push(...list('ALTGRID', grid), ...list('TELEPORT', grid));
  out.push('[PITS]'); boxes.forEach((p, i) => { out.push(`TeamIndex=${i}`, ...spot(p, 'PitPos', 'PitOri')); for (let j = 0; j < 3; j++) out.push(...spot(along(p, (j - 1) * gap), 'GarPos', 'GarOri', `${j},`)); }); if (!f1c) out.push('', '[AUX]');
  const time = path.reduce((s, p) => s + p.d / Math.max(5, p.speed), 0);
  out.push('', '[Waypoint]', 'trackstate=467', ...(f1c ? [] : ['drivinglines=1']), `times=(${num(time)},999.9900)`, `number_waypoints=${W.length}`, `lap_length=${num(L, 6)}`, `sector_1_length=${num(s1, 6)}`, `sector_2_length=${num(s2, 6)}`, `LeftHandedPits=${pit && pit.side > 0 ? 1 : 0}`, 'FuelUse=30038.017578', 'GrooveWidth=4.750000', 'GrooveWidthWet=4.312500');
  if (f1c) out.push('IntermediateFogLevel=(0.1450)', 'IntermediateFogPlanes=(0.0,1500.0)', 'RainyFogPlanes=(0.0,500.0)', 'IntermediateFogColor=(191.3,191.3,191.3)', 'RainyFogColor=(137.5,137.5,137.5)', 'FogDensity=(0.00125,0.01000)', 'RainyDarkness=(0.45000,0.05000)', 'WorstTime=(0.0000)', 'MidTime=(0.0000)', 'BestTime=(0.0000)');
  out.push('WorstAdjust=(0.7000)', 'MidAdjust=(0.9250)', 'BestAdjust=(1.1000)', ...(f1c ? ['RaceQualRatio=(0.9950)', 'CheatDelta=(0.0000,0.0000,0.0000)'] : ['AIRange=(0.1000)', 'AIBrakingStiffness=(1.0000,1.0000,1.0000)', 'AIDraftStickiness=(1.0000)']));
  for (const w of W) {
    const h = H(w.heading), q = W[w.next], [a, b, c, d] = w.width, e = fin(w.half, half), left = clamp(-3, -e + 1.5 - w.line, 0), right = clamp(3, 0, e - 1.5 - w.line);
    out.push(`wp_pos=${P(w)}`, `wp_perp=(${num(Math.sin(h))},0.0000,${num(-Math.cos(h))})`); if (!f1c) out.push(`wp_vect=${q === w ? '(0.0000,0.0000,0.0000)' : isi((q.x - w.x) * k, q.y - w.y, (q.z - w.z) * k)}`);
    out.push(`wp_width=(${num(a, 3)},${num(b, 3)},${num(c, 3)},${num(d, 3)})`, `wp_dwidth=(${num(c, 3)},${num(d, 3)},0.000,0.000)`, `wp_path=(${num(w.line)},${num(w.line)})`); if (!f1c) out.push('wp_lockedLats=(0)', `wp_multipathlat=(${num(w.id ? 0 : left)},${num(w.id ? 0 : right)})`);
    out.push(`wp_galpha=(${w.id ? '0.0000' : '0.4500'})`, `wp_score=(${sector(w.s)},${num(w.s, 3)})`, `wp_groove_lat=(${num(w.line, 6)})`, f1c ? `wp_event=(1.000,${w.event ? '1,18' : '0,0'})` : `wp_wpse=(${w.event ? '1,18' : '0,0'})`, `wp_branchID=(${w.id})`, `wp_bitfields=(${w.flag})`, `WP_PTRS=(${w.prev},${w.next},${w.link},${w.id})`);
  }
  return crlf(out);
}
function pitGates(t) { const { pit, path } = t; if (!pit) return null; const clear = i => Math.abs(path[i].pitOffset) - 4.6 > path[i].half + .3, a = pit.ids.findIndex(clear), b = pit.ids.findLastIndex(clear); return a < 0 || b <= a ? null : { in: pit.ids[a], out: pit.ids[b] }; }
/** The invisible timing gates as upright quads: xfinish, xsector1, xsector2, xpitin, xpitout. */
function isiGates(t) {
  const quad = (name, a, b) => { const p = [a.x, a.y - 2, a.z, b.x, b.y - 2, b.z, b.x, b.y + 8, b.z, a.x, a.y + 8, a.z], w = Math.hypot(b.x - a.x, b.z - a.z) || 1, l = [(a.z - b.z) / w, 0, (b.x - a.x) / w]; return { name, positions: Float32Array.from(p), normals: Float32Array.from([...l, ...l, ...l, ...l]), uvs: new Float32Array(8), indices: Uint32Array.of(0, 1, 2, 0, 2, 3) }; };
  const out = t.spawns.gate.slice(0, 3).map((g, i) => quad(['xfinish', 'xsector1', 'xsector2'][i], g.L, g.R)), p = pitGates(t); if (p) for (const [n, i] of [['xpitin', p.in], ['xpitout', p.out]]) { const q = t.path[i], o = q.pitOffset; out.push(quad(n, { ...side(q, o + 4.6), heading: q.heading }, { ...side(q, o - 4.6), heading: q.heading })); } return out;
}
const ISI_MAT = { road: 'road', pit: 'road', kerb: 'rmbl', grass: 'gras', sand: 'grvl', wall: 'cmwl', object: 'obj' };       // first letters that rFactor's own terrain.tdf knows

function isiTrack(track, game, { geometry = 'kn5', cell = 400 } = {}) {
  const t = readTrack(track), { id, warnings } = t, f1c = game === 'f1c', files = [], add = (path, data) => files.push({ path, data }), root = f1c ? `${id}/` : `GameData/Locations/${id}/`, lay = `${root}${id}/`, ext = f1c ? 'mts' : 'gmt', title = ascii(t.name) || id, gates = isiGates(t), shapes = [];
  if (!t.pit) warnings.push('This circuit has no pit lane. These games need one, and may stop while loading without it.');
  const gateMat = { name: 'gate', color: [1, 0, 1], texture: null, alpha: 'opaque', kind: 'object' }, all = { ...t, meshes: [...t.meshes, ...gates.map(g => ({ ...g, mat: gateMat, kind: 'object', visible: true, lodOut: 0, gate: true }))] };
  const names = (m, k) => { const n = m.gate ? m.name : `${ISI_MAT[m.kind]}_${String(k).padStart(3, '0')}`; shapes.push({ n, m }); return n; }, materialName = (m, k) => m.name === 'gate' && m.kind === 'object' ? 'gate' : `${ISI_MAT[m.kind]}_${k}`;
  const src = `${root}model for 3DSimED/`, model = trackKn5(all, { cell: 0, names, materialName });
  if (geometry !== 'obj') add(`${src}${id}.kn5`, model.kn5); if (geometry !== 'kn5') files.push(...objFiles(all, model, src, id));
  const flags = ({ n, m }) => m.gate ? ['  Render=False', `  MeshFile=${n}.${ext} CollTarget=True HATTarget=False`, `  Response=VEHICLE,${/pit/.test(n) ? 'PITSTOP' : 'TIMING'}`] : DRIVE.has(m.kind) ? [...(m.visible ? [] : ['  Render=False']), `  MeshFile=${n}.${ext} CollTarget=True HATTarget=True ShadowReceiver=True`, '  Response=VEHICLE,TERRAIN'] : m.kind === 'wall' ? [...(m.visible ? [] : ['  Render=False']), `  MeshFile=${n}.${ext} CollTarget=True HATTarget=False`, '  Response=VEHICLE,TERRAIN'] : [`  MeshFile=${n}.${ext} CollTarget=False HATTarget=False`];
  add(`${lay}${id}.scn`, crlf(['CUBEASF', '', 'SearchPath=.', `SearchPath=${id}`, `SearchPath=${id}\\${id}`, '', 'MASFile=COMMONMAPS.MAS', '', 'View=mainview', '{', '  Clear=False', '  Color=(0, 0, 0)', '  Size=(1.00, 1.00) Center=(0.5, 0.5)', '  FOV=(77.75, 31.25)', '  ClipPlanes=(0.50, 4000.00)', '  View=rearview', '  {', '    Clear=False', '    Color=(0, 0, 0)', '    Size=(0.200, 0.100) Center=(0.50, 0.01)', '    FOV=(62.5, 62.5)', '    ClipPlanes=(0.50, 750.00)', '  }', '}', '',
    'GroupMethod=Dynamic', 'AmbientColor=(126, 126, 126)', 'FogMode=LINEAR FogIn=(50.00) FogOut=(5000.00) FogDensity=(0.00015) FogColor=(205, 215, 235)', '', 'Light=Direct00', '{', '  Type=Directional Color=(220, 220, 220) Dir=(0.5, -0.9, 0.5)', '}', '', "// Sky: copy the sky instances from one of the game's own tracks to this place.", '', ...shapes.flatMap(s => [`Instance=${s.n}`, '{', ...flags(s), '}', ''])]));
  add(`${lay}${id}.aiw`, aiw(t, game, false)); add(`${root}if the model came out turned round/${id}.aiw`, aiw(t, game, true));
  if (!f1c) {
    const km = fin(t.info.length, t.L) / 1000, place = [t.info.city, t.info.country].map(ascii).filter(Boolean).join(', ') || 'Unknown'; add(`${lay}${id}.gdb`, crlf([title, '{', '  Filter Properties = RoadCourse 2005 SRGrandPrix OWChallenge', '  Attrition = 30', `  TrackName = ${title}`, `  EventName = ${title}`, `  GrandPrixName = ${title}`, `  VenueName = ${title}`, `  Location = ${place}`, `  Length = ${num(km, 3)} km / ${num(km / 1.609344, 3)} miles`, '  TrackType = Permanent Road Course', `  SettingsFolder = ${id}`, '}']));
    add(`${lay}${id}.cam`, isiCameras(t, false)); add(`${root}if the model came out turned round/${id}.cam`, isiCameras(t, true));
  }
  const at = g => { const p = g.positions; return `${g.name.padEnd(9)} X ${num((p[0] + p[3]) / 2, 1)}   Y ${num((p[1] + p[7]) / 2 - 3, 1)}   Z ${num(-(p[2] + p[5]) / 2, 1)}`; };
  add(`${root}README.txt`, crlf([`${title} for ${f1c ? "F1 Challenge '99-'02" : 'rFactor 1'}`, '', `This is not a finished track yet. The game's own mesh files (.${ext.toUpperCase()}) have no published layout, so`, 'the shapes come as a model that you convert once with 3DSimED (sim-garage.co.uk, a Windows program).', 'The text files are ready. None of this has been tried in the game by its maker.', '',
    '1. Unpack this archive' + (f1c ? ' into an empty folder.' : ' into the rFactor folder, the one with rFactor.exe.'), `2. In 3DSimED, open "model for 3DSimED\\${id}.${geometry === 'obj' ? 'obj' : 'kn5'}".`, '3. Check where it lies. The program shows the position under the mouse; these gates must be close to:', ...gates.map(g => `     ${at(g)}`), '   Both X and Z with the opposite sign: the model came out turned half round. Use the files from the',
    '   folder "if the model came out turned round" instead of those with the same names. Only one of the two', '   with the opposite sign: it came out mirrored. Mirror it in 3DSimED before you go on.', `4. Export every object as its own .${ext.toUpperCase()} file under its own name (road_000, xfinish and so on), with the textures as`, `   DDS, into the folder ${f1c ? 'of the new track (step 6)' : `GameData\\Locations\\${id}`}. Keep the material names: the first letters (road, rmbl, gras,`, '   grvl, cmwl) tell the game what the tyres stand on. Do not keep the .scn that 3DSimED writes; use ours.',
    '5. Sky: copy the sky instances from the .scn of one of the game\'s tracks into the marked place in ours.', ...(f1c ? [`6. Copy the complete folder of one of the game's own tracks, give it the name ${id}, and replace its .scn and`, '   .aiw with ours. Rename the other files (.gdb, .cam, pictures) to the same name and change the track name', '   inside the .gdb. There is no .gdb here because we found no reliable description of the one this game uses.'] : ['6. Loading and menu pictures: copy those of the track Toban and rename them, for example.',
      `7. If the track is missing from the menu: its .gdb has a line "Filter Properties". Add the word that your mod`, '   looks for; the .gdb files of tracks that do show up have it.', `8. After every change to the meshes, delete UserData\\LOG\\HAT\\${id}*.`, '   If the game stops while loading, start it with "trace3" and read UserData\\LOG\\trace.txt. A stop at about', '   three quarters usually means the .aiw.']), '', `Grid slots: ${Math.min(104, t.spawns.grid.length)}. Pit boxes: ${Math.min(52, t.spawns.pit.length)}. Length: ${Math.round(t.L)} m.`]));
  return { id, files, warnings };
}
/** rFactor 1: scene, waypoints, cameras and track data as text, plus a model to convert. Options: geometry 'kn5' | 'obj' | 'both'. */
export const rfactor = (track, opts) => isiTrack(track, 'rfactor', opts);
/** F1 Challenge '99-'02: as rFactor, with its own waypoint fields, .mts names and no .gdb. */
export const f1challenge = (track, opts) => isiTrack(track, 'f1c', opts);

function isiCameras(t, turn) {
  const n = clamp(Math.round(t.L / 250), 4, 100), k = turn ? -1 : 1, v = (p, up = 0) => isi(p.x * k, p.y + up, p.z * k), out = [];
  for (let i = 0; i < n; i++) { const p = walk(t, t.L * (i + .5) / n), pos = side(p, Math.max(p.half + 1, p.left - 1)); out.push(`TrackingCam=TRACKING${String(i + 1).padStart(3, '0')}`, '{', '  Fov=(38.000000, 30.000000)', '  Clear=FALSE', '  Color=(0, 0, 0)', '  ClipPlanes=(1.050000, 2500.000000)', '  LODMultiplier=(6.000000)', '  Size=(1.000000, 1.000000)', '  Center=(0.500000, 0.500000)', '  Flags1=(1)', '  Flags2=(0)', `  Position=${v(pos, 5)}`, `  Orientation=(0.0000,${num(isiYaw(p.heading - Math.PI / 2 + (turn ? Math.PI : 0)))},0.0000)`, `  ActivationLocation=${v(p)}`, `  ActivationRadius=(${num(Math.min(200, t.L / n * .75), 4)})`, `  ListenerPos=${v(pos, 5)}`, '  ListenerVol=(1.200000)', '  Groups=1', '  TrackingRate=(0.000000)', '  PositionOffset=(0.000000, 1.000000, 0.000000)', '  MovementRate=(0.000000)', '}', ''); }
  return crlf(out);
}
function objFiles(t, model, dir, id) {              // the same objects as Wavefront OBJ, in the input's axes
  const pics = new Pictures(t, 'png'), mtl = [], out = [`mtllib ${id}.mtl`], done = new Map(); let v0 = 1; for (const m of t.meshes) done.set(m.mat, pics.of(m.mat));
  const parts = model.nodes.filter(n => n.positions); for (const n of parts) { const m = model.materials[n.material]; out.push(`o ${n.name}`); for (let i = 0; i < n.positions.length; i += 3) out.push(`v ${sig(n.positions[i])} ${sig(n.positions[i + 1])} ${sig(n.positions[i + 2])}`); const c = n.positions.length / 3; for (let i = 0; i < c; i++) out.push(n.uvs ? `vt ${sig(n.uvs[i * 2])} ${sig(n.uvs[i * 2 + 1])}` : 'vt 0 0'); for (let i = 0; i < c; i++) out.push(`vn ${num(n.normals[i * 3])} ${num(n.normals[i * 3 + 1])} ${num(n.normals[i * 3 + 2])}`); out.push(`usemtl ${m.name}`); for (let i = 0; i < n.indices.length; i += 3) out.push('f ' + [0, 1, 2].map(j => { const q = n.indices[i + j] + v0; return `${q}/${q}/${q}`; }).join(' ')); v0 += c; m.file = done.get(n.mat); }
  for (const m of model.materials) if (m.file) mtl.push(`newmtl ${m.name}`, 'Ka 1 1 1', 'Kd 1 1 1', 'Ks 0 0 0', 'd 1', `map_Kd ${m.file}`, ''); const chunks = []; for (let i = 0; i < out.length; i += 20000) chunks.push(enc.encode(out.slice(i, i + 20000).join('\n') + '\n'));
  const b = new Bytes(); for (const c of chunks) b.raw(c); return [{ path: `${dir}${id}.obj`, data: b.done() }, { path: `${dir}${id}.mtl`, data: mtl.join('\n') + '\n' }, ...[...pics.files].map(([n, data]) => ({ path: dir + n, data }))];
}

// ------------------------------------------------------------------------------------------------ TORCS and Speed Dreams
// Track XML version 4 as src/modules/track/track4.cpp reads it, and AC3D models as grloadac.cpp reads them (github.com/fmirus/torcs-1.3.7).
// The cars drive on the XML road: straights and arcs laid end to end from the start line, with one flat strip on each side and a wall.
// The model is only looked at. The loader starts at x = 0, y = 0..width, heading along x, and then shifts everything so that no
// coordinate is negative; layRoad() repeats its sums in single precision so that the model can be put exactly on the road.

const fr = Math.fround;
/** The loader's own bookkeeping: lays segments and remembers the smallest x and y it has seen. */
class RoadState {
  constructor(w, step) { this.w = fr(w); this.step = step; this.xr = 0; this.yr = 0; this.xl = 0; this.yl = this.w; this.a = 0; this.minX = 0; this.minY = 0; this.s = 0; }
  get x() { return (this.xr + this.xl) / 2; } get y() { return (this.yr + this.yl) / 2; }
  see(x, y) { if (x < this.minX) this.minX = fr(x); if (y < this.minY) this.minY = fr(y); }
  lay(g) {
    const steps = Math.trunc(fr(g.length / this.step)) + 1, w = this.w, len = fr(g.length / steps), arc = fr(fr(g.arc || 0) / steps), sign = g.type === 'lft' ? 1 : -1;
    for (let k = 0; k < steps; k++) {
      const wl = Math.max(g.l0 + (g.l1 - g.l0) * k / steps, g.l0 + (g.l1 - g.l0) * (k + 1) / steps), wr = Math.max(g.r0 + (g.r1 - g.r0) * k / steps, g.r0 + (g.r1 - g.r0) * (k + 1) / steps);
      if (g.type === 'str') { const c = Math.cos(this.a), s = Math.sin(this.a), el = g.l0 + (g.l1 - g.l0) * (k + 1) / steps, er = g.r0 + (g.r1 - g.r0) * (k + 1) / steps; this.xr = fr(this.xr + len * c); this.yr = fr(this.yr + len * s); this.xl = fr(this.xl + len * c); this.yl = fr(this.yl + len * s); this.see(this.xr, this.yr); this.see(this.xl, this.yl); this.see(this.xl - s * el, this.yl + c * el); this.see(this.xr + s * er, this.yr - c * er); this.s += len; continue; }
      const R = fr(g.radius), inner = fr(R - w / 2), s = Math.sin(this.a), c = Math.cos(this.a), cx = fr(sign > 0 ? this.xl - inner * s : this.xr + inner * s), cy = fr(sign > 0 ? this.yl + inner * c : this.yr - inner * c), from = this.a - sign * Math.PI / 2; this.a = fr(this.a + sign * arc); const S = Math.sin(this.a), C = Math.cos(this.a), outer = fr(inner + w);
      if (sign > 0) { this.xl = fr(cx + inner * S); this.yl = fr(cy - inner * C); this.xr = fr(cx + outer * S); this.yr = fr(cy - outer * C); } else { this.xl = fr(cx - outer * S); this.yl = fr(cy + outer * C); this.xr = fr(cx - inner * S); this.yr = fr(cy + inner * C); }
      const rl = R - sign * w / 2 - sign * wl, rr = R + sign * w / 2 + sign * wr; for (let j = 1; j <= 36; j++) { const q = from + sign * arc / 36 * j, X = Math.cos(q), Y = Math.sin(q); for (const r of [inner, outer, rl, rr]) this.see(cx + r * X, cy + r * Y); } this.s += R * arc;
    }
  }
}
/** Two arcs from (0, 0) heading 0 to (x, y) heading h that share a tangent where they meet: returns the meeting point. */
function biarc(x, y, h) { const c = Math.cos(h), s = Math.sin(h), q = 2 * (1 - c), vt = x * (1 + c) + y * s, vv = x * x + y * y, d = Math.abs(q) > 1e-9 ? (-vt + Math.sqrt(vt * vt + q * vv)) / q : vv / (2 * vt); return [(x + d * (1 - c)) / 2, (y - d * s) / 2]; }
function piece(x, y) {                              // straight or arc that leaves (0, 0) along x and ends at (x, y); single precision cannot hold very wide arcs
  const l = Math.hypot(x, y), f = Math.atan2(y, x); if (l < 1e-6) return null; const R = l / (2 * Math.abs(Math.sin(f)) || 1e-12); if (R > 50000 || (Math.abs(y) < .004 && R > 4000)) return { type: 'str', length: x, turn: 0 }; return { type: f > 0 ? 'lft' : 'rgt', radius: R, arc: Math.abs(2 * f), length: R * Math.abs(2 * f), turn: 2 * f, cy: f > 0 ? R : -R };
}
/**
 * Fits straights and arcs to the path within `tol` metres. Returns the segments and where the loader puts the origin.
 * The loader knows one road width for the whole track: that is the narrowest here, and `b` metres of asphalt border on both sides
 * make up the rest, stepwise from segment to segment. l and r are border and side strip together. tilted: borders and sides lie in the
 * plane of the banked road, for tracks where a level border would be too far from the road one sees.
 */
export function fitRoad(track, { tol = .08, step = 4, most = 8 } = {}) {
  const t = track.pit === undefined ? readTrack(track) : track, { path, half, pit } = t, width = 2 * half, n = path.length, h0 = path[0].heading, c0 = Math.cos(h0), s0 = Math.sin(h0), o = path[0], tilted = path.some(p => Math.abs(Math.tan(p.bank)) * (p.half - half) > .15), low = Math.min(...path.map(p => p.y - Math.abs(Math.tan(p.bank)) * (tilted ? Math.max(half, p.left, p.right) + 1 : half))) - 1;
  const Q = path.map((p, i) => { const dx = p.x - o.x, dy = -(p.z - o.z), a = path[(i + n - 1) % n], b = path[(i + 1) % n]; return { x: dx * c0 + dy * s0, y: -dx * s0 + dy * c0 + width / 2, h: p.heading - h0, z: p.y - low, g: (b.y - a.y) / (a.d + p.d), bank: -p.bank, b: p.half - half, l: Math.max(.5, p.left - half), r: Math.max(.5, p.right - half) }; });
  if (pit) for (const i of pit.ids.slice(pit.first, pit.last + 1)) { const k = pit.side > 0 ? 'l' : 'r'; Q[i][k] = Math.max(Q[i][k], pit.top + 2.5 - half); }
  const at = i => Q[i % n], ds = i => path[i % n].d, stop = new Set(pit ? [pit.ids[0], pit.ids[pit.first], pit.ids[pit.last], pit.ids.at(-1)] : []);
  const mix = u => { const i = Math.min(Math.floor(u), 2 * n), f = u - i, a = at(i), b = at(i + 1), d = ds(i), f2 = f * f, f3 = f2 * f, li = k => a[k] + (b[k] - a[k]) * f; return { z: (2 * f3 - 3 * f2 + 1) * a.z + (f3 - 2 * f2 + f) * d * a.g + (3 * f2 - 2 * f3) * b.z + (f3 - f2) * d * b.g, g: li('g'), bank: li('bank'), b: li('b'), l: li('l'), r: li('r') }; };
  const S = new RoadState(width, step), segs = []; let i = 0, tight = Infinity, worst = 0;
  while (i < n) {
    let best = null;
    for (let k = 1; k <= most && i + k <= n; k++) {
      const e = at(i + k); if (k > 1 && Math.abs(e.b - at(i).b) > .5) break; const dx = e.x - S.x, dy = e.y - S.y, c = Math.cos(S.a), s = Math.sin(S.a), x = dx * c + dy * s, y = -dx * s + dy * c, h = wrap(e.h - S.a); if (k > 1 && Math.abs(h) > 1.2) break;
      const [mx, my] = biarc(x, y, h), a = piece(mx, my); if (!a) break; const ta = a.turn, ca = Math.cos(ta), sa = Math.sin(ta), b = piece((x - mx) * ca + (y - my) * sa, -(x - mx) * sa + (y - my) * ca); if (!b) break; let bad = 0, wide = 0;
      for (let j = 1; j < k; j++) {
        const q = at(i + j), ux = (q.x - S.x) * c + (q.y - S.y) * s, uy = -(q.x - S.x) * s + (q.y - S.y) * c, off = (p, X, Y) => p.type === 'str' ? Math.abs(Y) : Math.abs(Math.hypot(X, Y - p.cy) - p.radius), vx = (ux - mx) * ca + (uy - my) * sa, vy = -(ux - mx) * sa + (uy - my) * ca; bad = Math.max(bad, vx < 0 ? off(a, ux, uy) : off(b, vx, vy));
        const f = j / k, z0 = at(i), len = a.length + b.length, H = (2 * f ** 3 - 3 * f * f + 1) * z0.z + (f ** 3 - 2 * f * f + f) * len * z0.g + (3 * f * f - 2 * f ** 3) * e.z + (f ** 3 - f * f) * len * e.g; bad = Math.max(bad, Math.abs(H - q.z), Math.abs(z0.bank + (e.bank - z0.bank) * f * f * (3 - 2 * f) - q.bank) * half); wide = Math.max(wide, 5 * Math.abs(z0.b + (e.b - z0.b) * f - q.b)); for (const m of ['l', 'r']) wide = Math.max(wide, Math.min(z0[m], q[m]) > 40 ? 0 : Math.abs(z0[m] + (e[m] - z0[m]) * f - q[m]));
      }
      if (k > 1 && (bad > tol || wide > .6)) break; best = { k, a, b, bad }; if (stop.has((i + k) % n)) break;
    }
    if (!best) throw new Error(`The road cannot be laid with arcs near path sample ${i}`); worst = Math.max(worst, best.bad); const f = best.a.length / (best.a.length + best.b.length), A = at(i), E = at(i + best.k), M = mix(i + best.k * f);
    for (const [g, p, q] of [[best.a, A, M], [best.b, M, E]]) { const seg = { ...g, name: `s${segs.length + 1}`, i: i % n, z0: p.z, z1: q.z, g0: p.g, g1: q.g, bank0: p.bank, bank1: q.bank, l0: p.l, l1: q.l, r0: p.r, r1: q.r }; seg.b = Math.max(0, Math.min((p.b + q.b) / 2, Math.min(p.l, q.l, p.r, q.r) - .3)); if (seg.b < .05) seg.b = 0; if (seg.type !== 'str') tight = Math.min(tight, seg.radius); S.lay(seg); segs.push(seg); }
    i += best.k;
  }
  if (tight < half + 1) t.warnings.push(`The tightest bend has a radius of ${num(tight, 1)} m, too small for a road ${num(width, 1)} m wide: TORCS would fold it.`);
  const mark = pit && (() => { const first = i => segs.find(s => s.i === i), before = i => segs[(segs.indexOf(first(i)) + segs.length - 1) % segs.length]; return { side: pit.side > 0 ? 'left' : 'right', entry: first(pit.ids[0]), start: first(pit.ids[pit.first]), end: before(pit.ids[pit.last]), exit: before(pit.ids.at(-1)) }; })();
  return { segs, pit: mark, length: S.s, gap: Math.hypot(S.x, S.y - width / 2), shift: { x: -S.minX, y: -S.minY }, low, start: { x: o.x, z: o.z, heading: h0 }, tight, worst, step, width, tilted };
}
/** Input position to the TORCS world (x, y, height). */
const torcsPoint = road => { const c = Math.cos(road.start.heading), s = Math.sin(road.start.heading), { x: X, z: Z } = road.start; return (x, y, z) => { const dx = x - X, dy = Z - z; return [dx * c + dy * s + road.shift.x, -dx * s + dy * c + road.width / 2 + road.shift.y, y - road.low]; }; };

/** One long triangle strip through all triangles; joins repeat points, which draws nothing. */
export function stripify(I) {
  const T = I.length / 3, edge = new Map(), used = new Uint8Array(T), out = [], key = (a, b) => a * 4194304 + b; for (let t = 0; t < T; t++) for (let j = 0; j < 3; j++) { const k = key(I[t * 3 + j], I[t * 3 + (j + 1) % 3]), e = edge.get(k); if (e === undefined) edge.set(k, t); else if (typeof e === 'number') edge.set(k, [e, t]); else e.push(t); }
  const find = (a, b) => { const e = edge.get(key(a, b)); if (e === undefined) return -1; if (typeof e === 'number') return used[e] ? -1 : e; for (const t of e) if (!used[t]) return t; return -1; }, other = (t, a, b) => { for (let j = 0; j < 3; j++) { const v = I[t * 3 + j]; if (v !== a && v !== b) return v; } return a; };
  const run = (t, r) => { const s = [I[t * 3 + r], I[t * 3 + (r + 1) % 3], I[t * 3 + (r + 2) % 3]], took = [t]; used[t] = 1; for (;;) { const p = s[s.length - 2], q = s[s.length - 1], u = s.length % 2 ? find(q, p) : find(p, q); if (u < 0) break; used[u] = 1; took.push(u); s.push(other(u, p, q)); } return [s, took]; };
  for (let t = 0; t < T; t++) { if (used[t]) continue; let best = null; for (let r = 0; r < 3; r++) { const [s, took] = run(t, r); for (const u of took) used[u] = 0; if (!best || s.length > best[0].length) best = [s, took]; } for (const u of best[1]) used[u] = 1; const s = best[0]; if (out.length) { out.push(out[out.length - 1], s[0]); if (out.length % 2) out.push(s[0]); } for (const v of s) out.push(v); }
  return out;
}
const xml = s => ascii(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

/** TORCS (game: 'torcs') or Speed Dreams (game: 'speed-dreams'). Options: cell, tol (how closely the arcs follow the path, metres). */
export function torcs(track, { game = 'torcs', cell = 300, tol = .08 } = {}) {
  const t = readTrack(track), sd = game === 'speed-dreams', cat = sd ? 'circuit' : 'road', { id, warnings } = t, road = fitRoad(t, { tol }), { width } = road, dir = `tracks/${cat}/${id}/`, files = [], add = (p, data) => files.push({ path: dir + p, data }), to = torcsPoint(road), pics = new Pictures(t, 'png');
  const S = (d, name, body) => [`${'\t'.repeat(d)}<section name="${name}">`, ...body, `${'\t'.repeat(d)}</section>`], N = (d, name, v, unit) => `${'\t'.repeat(d)}<attnum name="${name}"${unit ? ` unit="${unit}"` : ''} val="${sig(v)}"/>`, A = (d, name, v) => `${'\t'.repeat(d)}<attstr name="${name}" val="${xml(v)}"/>`;
  const surf = (name, fric, roll, rough, wave, more = []) => S(2, name, [N(3, 'friction', fric), N(3, 'rolling resistance', roll), N(3, 'roughness', rough, 'm'), N(3, 'roughness wavelength', wave, 'm'), ...more]);
  const inPits = i => { if (!t.pit) return false; const j = t.pit.ids.indexOf(i); return j >= 0 && j < t.pit.ids.length - 1; }, sideName = { l: 'Left Side', r: 'Right Side' }, edged = road.segs.some(g => g.b), pk = t.pit && (t.pit.side > 0 ? 'l' : 'r');
  const seg = g => S(3, g.name, [A(4, 'type', g.type), ...(g.type === 'str' ? [N(4, 'lg', g.length, 'm')] : [N(4, 'radius', g.radius, 'm'), N(4, 'arc', g.arc * 180 / Math.PI, 'deg')]), N(4, 'z start', g.z0, 'm'), N(4, 'z end', g.z1, 'm'), A(4, 'profil', 'spline'), N(4, 'profil start tangent', g.g0), N(4, 'profil end tangent', g.g1), N(4, 'banking start', g.bank0 * 180 / Math.PI, 'deg'), N(4, 'banking end', g.bank1 * 180 / Math.PI, 'deg'),
    ...['l', 'r'].flatMap(k => [...S(4, sideName[k], [N(5, 'start width', g[`${k}0`] - g.b, 'm'), N(5, 'end width', g[`${k}1`] - g.b, 'm'), A(5, 'surface', k === pk && inPits(g.i) ? 'asphalt' : 'grass')]), ...(edged ? S(4, k === 'l' ? 'Left Border' : 'Right Border', [N(5, 'width', g.b, 'm'), N(5, 'height', 0, 'm'), A(5, 'surface', 'asphalt'), A(5, 'style', 'plan')]) : [])])]);
  const barrier = side => S(2, `${side} Barrier`, [A(3, 'style', 'wall'), N(3, 'height', 1, 'm'), N(3, 'width', .3, 'm'), A(3, 'surface', 'barrier')]), P = road.pit, want = Math.max(2, Math.round(fin(t.info.pits, 16))); let pits = [], room = 0;
  if (P) { let a = 0, i = road.segs.indexOf(P.start); for (;;) { a += road.segs[i].length; if (road.segs[i] === P.end) break; i = (i + 1) % road.segs.length; } const len = clamp(a / want, 10, 15); room = Math.floor((a + len / 2) / len); pits = S(2, 'Pits', [A(3, 'side', P.side), A(3, 'entry', P.entry.name), A(3, 'start', P.start.name), A(3, 'end', P.end.name), A(3, 'exit', P.exit.name), N(3, 'length', len, 'm'), N(3, 'width', 5, 'm'), N(3, 'speed limit', fin(t.info.pitSpeed, 22.2))]); if (room < want) warnings.push(`TORCS finds room for ${room} pit boxes here, not ${want}.`); } else warnings.push('No pit lane in the path, so this track has no pits.');
  const rgb = (n, r, g, b) => [N(2, `${n} R`, r), N(2, `${n} G`, g), N(2, `${n} B`, b)];
  add(`${id}.xml`, ['<?xml version="1.0" encoding="UTF-8"?>', `<params name="${id}" type="param" mode="mw">`, ...S(1, 'Surfaces', [...surf('asphalt', 1.2, .001, 0, 1), ...surf('grass', .4, .01, .05, .5), ...surf('sand', .6, .1, .03, 4), ...surf('barrier', 0, .001, .03, 4, [N(3, 'dammage', 10)])]),
    ...S(1, 'Header', [A(2, 'name', t.name), A(2, 'category', cat), N(2, 'version', 4), A(2, 'author', t.info.author || 'unknown'), A(2, 'description', t.info.description || `Generated circuit, ${Math.round(t.L)} m`)]),
    ...S(1, 'Graphic', [A(2, '3d description', `${id}.acc`), A(2, 'background image', 'background.png'), N(2, 'background type', 0), ...rgb('background color', .62, .74, .86), ...rgb('ambient color', .35, .35, .35), ...rgb('diffuse color', 1, 1, 1), ...rgb('specular color', .1, .1, .1), N(2, 'light position x', -4000), N(2, 'light position y', 3000), N(2, 'light position z', 6000)]),
    ...S(1, 'Main Track', [N(2, 'width', width, 'm'), A(2, 'surface', 'asphalt'), N(2, 'profil steps length', road.step, 'm'), ...['Left', 'Right'].flatMap(q => [...S(2, `${q} Side`, [N(3, 'width', 5, 'm'), A(3, 'surface', 'grass'), A(3, 'banking type', road.tilted ? 'tangent' : 'level')]), ...barrier(q)]), ...pits, ...S(2, 'Track Segments', road.segs.flatMap(seg))]), ...S(1, 'Cameras', torcsCameras(t, road, S, N, A)), '</params>', ''].join('\n'));

  const mats = [], index = new Map(), objs = []; let count = 0;
  for (const m of t.meshes) {
    if (!m.visible) continue; if (!index.has(m.mat)) { const [r, g, b] = m.mat.color.map(c => num(clamp(c, 0, 1), 3)), tex = pics.of(m.mat, { prefix: m.mat.alpha === 'test' ? 'trans-' : '', plain: false, tint: false }), solid = m.mat.alpha !== 'blend' ? 0 : clamp(1 - fin(m.mat.opacity, 1), .02, 1); index.set(m.mat, { i: mats.length, tex }); mats.push(`MATERIAL "m${mats.length}" rgb ${r} ${g} ${b}  amb 0.5 0.5 0.5  emis 0 0 0  spec 0 0 0  shi 10  trans ${num(solid, 3)}`); }
    const { i, tex } = index.get(m.mat); for (const part of splitMesh(m, { cell, maxVertices: 20000 })) {
      const n = part.positions.length / 3, c = Math.cos(road.start.heading), s = Math.sin(road.start.heading), out = ['OBJECT poly', `name "g${count++}"`]; if (tex) out.push(`texture "${tex}"`); out.push(`numvert ${n}`);
      for (let k = 0; k < n; k++) { const [x, y, z] = to(part.positions[k * 3], part.positions[k * 3 + 1], part.positions[k * 3 + 2]), nx = part.normals[k * 3], ny = -part.normals[k * 3 + 2]; out.push(`${num(x, 3)} ${num(z, 3)} ${num(-y, 3)} ${num(nx * c + ny * s, 3)} ${num(part.normals[k * 3 + 1], 3)} ${num(nx * s - ny * c, 3)}`); }
      const strip = stripify(part.indices); out.push('numsurf 1', 'SURF 0x14', `mat ${i}`, `refs ${strip.length}`); for (const v of strip) out.push(part.uvs ? `${v} ${sig(part.uvs[v * 2])} ${sig(part.uvs[v * 2 + 1])}` : `${v} 0 0`); out.push('kids 0'); objs.push(enc.encode(out.join('\n') + '\n'));
    }
  }
  const ac = new Bytes().raw(enc.encode(['AC3Db', ...(mats.length ? mats : ['MATERIAL "m0" rgb 1 1 1  amb 0.5 0.5 0.5  emis 0 0 0  spec 0 0 0  shi 10  trans 0']), 'OBJECT world', `kids ${objs.length}`, ''].join('\n'))); for (const o of objs) ac.raw(o); add(`${id}.acc`, ac.done());      // .acc: the kind of AC3D file that may hold triangle strips; both games' own tracks use it
  for (const [n, data] of pics.files) { const q = pngSize(data); if (!pow2(q.width) || !pow2(q.height)) pics.warn(`${n} is ${q.width} x ${q.height}: TORCS only shows pictures whose sides are powers of two.`); if (data[25] === 3) pics.warn(`${n} is a PNG with a palette: TORCS cannot show it. Save it in true colour.`); add(n, data); }
  add('background.png', skyPng()); add(`${id}.png`, t.images.preview || previewPng(t, 512, 512)); if (sd) add('outline.png', t.images.outline || outlinePng(t));
  add('README.txt', [`${t.name} for ${sd ? 'Speed Dreams' : 'TORCS'}`, '', `Install: unpack this archive into the game's data folder, the one that already has a folder "tracks", so that`, `${dir}${id}.xml exists. It then appears under ${sd ? 'Circuit' : 'Road'} tracks.`, '', 'This track was written by a program and has not been tried in the game by its maker.', '', 'What the cars drive on is a simpler road than the one you see: straights and arcs with a strip of grass and a wall on each side.', 'Computer drivers use the width of the narrowest place all the way round. Kerbs, gravel and the wall between track and pits are only painted scenery here.', ''].join('\n'));
  return { id, files, warnings, road };
}
function torcsCameras(t, road, S, N, A) { const n = clamp(Math.round(t.L / 250), 3, 40), G = road.segs, out = []; for (let i = 0; i < n; i++) { const a = Math.floor(G.length * i / n), b = Math.floor(G.length * (i + 1) / n) % G.length, m = Math.floor((a + (b || G.length)) / 2), g = G[m]; out.push(...S(2, `cam${i + 1}`, [A(3, 'segment', g.name), N(3, 'to right', road.width + Math.max(1, Math.min(g.l0, g.l1) - 1), 'm'), N(3, 'to start', 0, 'm'), N(3, 'height', 6, 'm'), A(3, 'fov start', G[a].name), A(3, 'fov end', G[b].name)])); } return out; }
function skyPng() { const width = 64, height = 256, rgba = new Uint8Array(width * height * 4); for (let y = 0, o = 0; y < height; y++) { const f = y / 255; for (let x = 0; x < width; x++, o += 4) rgba.set([Math.round(96 + 118 * f), Math.round(150 + 76 * f), Math.round(214 + 22 * f), 255], o); } return encodePng({ width, height, rgba }); }

// ------------------------------------------------------------------------------------------------ glTF 2.0 binary
// registry.khronos.org/glTF/specs/2.0/glTF-2.0.html. Right-handed, Y up, images from the top: only v changes.

/** The circuit as one .glb with its pictures, plus empty nodes for grid, pits and gates. Returns { id, files, warnings }. */
export function gltf(track) {
  const t = readTrack(track), S = t.spawns, bin = new Bytes(), J = { asset: { version: '2.0', generator: 'formats.js' }, scene: 0, scenes: [{ name: t.name, nodes: [] }], nodes: [], meshes: [], materials: [], accessors: [], bufferViews: [], buffers: [] };
  const view = (data, target) => { while (bin.size % 4) bin.u8(0); J.bufferViews.push({ buffer: 0, byteOffset: bin.size, byteLength: data.byteLength, ...(target && { target }) }); bin.raw(data); return J.bufferViews.length - 1; }, acc = (data, type, componentType, target, more) => { J.accessors.push({ bufferView: view(data, target), componentType, count: data.length / { SCALAR: 1, VEC2: 2, VEC3: 3 }[type], type, ...more }); return J.accessors.length - 1; };
  const lin = c => { c = clamp(c, 0, 1); return +(c <= .04045 ? c / 12.92 : ((c + .055) / 1.055) ** 2.4).toFixed(5); }, images = new Map(), mats = new Map(), pics = new Pictures(t, 'png');
  const matOf = m => { if (!mats.has(m)) { const file = pics.of(m, { plain: false, tint: false }), pbr = { baseColorFactor: [...m.color.map(lin), clamp(fin(m.opacity, 1), 0, 1)], metallicFactor: 0, roughnessFactor: .9 }; if (file) { if (!images.has(file)) { (J.images ||= []).push({ name: file, mimeType: 'image/png', bufferView: view(pics.files.get(file)) }); J.samplers ||= [{ magFilter: 9729, minFilter: 9987, wrapS: 10497, wrapT: 10497 }]; (J.textures ||= []).push({ sampler: 0, source: J.images.length - 1 }); images.set(file, J.textures.length - 1); } pbr.baseColorTexture = { index: images.get(file) }; } mats.set(m, J.materials.length); J.materials.push({ name: m.name, pbrMetallicRoughness: pbr, ...(m.alpha === 'test' ? { alphaMode: 'MASK', alphaCutoff: .5 } : m.alpha === 'blend' ? { alphaMode: 'BLEND' } : {}), ...(m.doubleSided && DRIVE.has(m.kind) ? { doubleSided: true } : {}), extras: { kind: m.kind } }); } return mats.get(m); };
  const node = n => { J.scenes[0].nodes.push(J.nodes.length); J.nodes.push(n); };
  for (const m of t.meshes) {
    if (!m.visible) continue; const P = m.positions, lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity]; for (let i = 0; i < P.length; i++) { const c = i % 3; if (P[i] < lo[c]) lo[c] = P[i]; if (P[i] > hi[c]) hi[c] = P[i]; }
    const at = { POSITION: acc(P instanceof Float32Array ? P : Float32Array.from(P), 'VEC3', 5126, 34962, { min: lo.map(fr), max: hi.map(fr) }), NORMAL: acc(m.normals, 'VEC3', 5126, 34962) }; if (m.uvs) at.TEXCOORD_0 = acc(Float32Array.from(m.uvs, (v, i) => i % 2 ? 1 - v : v), 'VEC2', 5126, 34962);
    const small = P.length / 3 < 65535; J.meshes.push({ name: m.name, primitives: [{ attributes: at, indices: acc(small ? Uint16Array.from(m.indices) : Uint32Array.from(m.indices), 'SCALAR', small ? 5123 : 5125, 34963), material: matOf(m.mat) }] }); node({ name: m.name, mesh: J.meshes.length - 1, extras: { kind: m.kind } });
  }
  const empty = (name, p) => { const a = (p.heading + Math.PI / 2) / 2; node({ name, translation: [p.x, p.y, p.z], rotation: [0, Math.sin(a), 0, Math.cos(a)] }); }; S.grid.forEach((p, i) => empty(`grid_${i}`, p)); S.pit.forEach((p, i) => empty(`pit_${i}`, p)); empty('hotlap_0', S.hotlap[0]); S.gate.forEach((g, i) => { empty(`gate_${i}_L`, g.L); empty(`gate_${i}_R`, g.R); });
  while (bin.size % 4) bin.u8(0); const body = bin.done(); J.buffers.push({ byteLength: body.length }); for (const k of ['meshes', 'materials', 'accessors', 'bufferViews']) if (!J[k].length) delete J[k]; if (!body.length) delete J.buffers;
  let json = enc.encode(JSON.stringify(J)); if (json.length % 4) { const p = new Uint8Array(json.length + 4 - json.length % 4).fill(32); p.set(json); json = p; }
  const out = new Bytes().u32(0x46546c67).u32(2).u32(12 + 8 + json.length + (body.length ? 8 + body.length : 0)).u32(json.length).u32(0x4e4f534a).raw(json); if (body.length) out.u32(body.length).u32(0x004e4942).raw(body);
  return { id: t.id, files: [{ path: `${t.id}.glb`, data: out.done() }], warnings: t.warnings };
}

// ------------------------------------------------------------------------------------------------ all of them

/** What can be offered. ready: the player only has to unpack it; otherwise the README inside lists steps with another program. */
export const GAMES = [
  { id: 'assettocorsa', name: 'Assetto Corsa', ready: true, write: assettoCorsa },
  { id: 'speed-dreams', name: 'Speed Dreams', ready: true, write: (t, o) => torcs(t, { ...o, game: 'speed-dreams' }) },
  { id: 'torcs', name: 'TORCS', ready: true, write: (t, o) => torcs(t, { ...o, game: 'torcs' }) },
  { id: 'rfactor', name: 'rFactor 1', ready: false, write: rfactor },
  { id: 'f1c', name: "F1 Challenge '99-'02", ready: false, write: f1challenge },
  { id: 'gltf', name: '3D model (glTF)', ready: true, write: gltf },
];
const write = (track, game, options) => { const g = GAMES.find(x => x.id === game); if (!g) throw new Error(`Unknown game "${game}"`); return g.write(track, options); };
const wrapped = (game, { id, files, warnings }) => (game === 'gltf' ? { filename: `${id}.glb`, data: files[0].data, warnings } : { filename: `${id}_${game.replace(/-/g, '_')}.zip`, data: makeZip(files), warnings });
/** One call for the download button: { filename, data: Uint8Array, warnings }. A .glb comes as itself, everything else as a ZIP. */
export const exportTrack = (track, game, options) => wrapped(game, write(track, game, options));
/** The same with a compressed ZIP, about a quarter of the size. Returns a promise. */
export async function packTrack(track, game, options) { const r = write(track, game, options); return wrapped(game, game === 'gltf' ? r : { ...r, files: await pressed(r.files) }); }
