// Writes an MP4 file: one picture track (H.264) and one sound track (AAC or Opus), as they come out of the browser's encoders. The table
// of contents stands before the pictures, so the film also starts at once when it is played over a network. No DOM: runs in Node.
//
//   const film = createMp4({ width, height, fps, video: 'avcC bytes', sound: { kind: 'aac' or 'opus', rate, channels, config } or null });
//   film.picture(bytes, isKey, time);  film.sound(bytes, time);        // times in units of the track: frames, sound samples
//   const parts = film.finish();                                       // an array for new Blob(parts, { type: 'video/mp4' })
const enc = new TextEncoder(), u8 = (...a) => Uint8Array.from(a), u16 = (...a) => Uint8Array.from(a.flatMap(v => [v >>> 8 & 255, v & 255])), u32 = (...a) => { const b = new Uint8Array(a.length * 4), d = new DataView(b.buffer); a.forEach((v, i) => d.setUint32(i * 4, v >>> 0)); return b; };
const join = parts => { let n = 0; for (const p of parts) n += p.length; const b = new Uint8Array(n); n = 0; for (const p of parts) { b.set(p, n); n += p.length; } return b; };
const box = (name, ...parts) => { const body = join(parts); return join([u32(body.length + 8), enc.encode(name), body]); }, full = (name, version, flags, ...parts) => box(name, u8(version, flags >> 16 & 255, flags >> 8 & 255, flags & 255), ...parts);
const long = v => u32(Math.floor(v / 2 ** 32), v), SQUARE = u32(0x10000, 0, 0, 0, 0x10000, 0, 0, 0, 0x40000000);
/** Runs of equal values as [count, value] pairs. */
const runs = list => { const out = []; for (const v of list) { const q = out.at(-1); q && q[1] === v ? q[0]++ : out.push([1, v]); } return out; };

/** The header of an AAC stream, wrapped the way MPEG-4 wants it: descriptors in descriptors. */
function esds(config, rate) { const d = (tag, ...parts) => { const body = join(parts); return join([u8(tag, 0x80, 0x80, 0x80, body.length), body]); }; return full('esds', 0, 0, d(3, u16(2), u8(0), d(4, u8(0x40, 0x15, 0, 0, 0), u32(rate * 6, rate * 4), d(5, config)), d(6, u8(2)))); }
/** Opus keeps its header in another order here than in the stream: OpusHead without its name, numbers the other way round. */
function dOps(head, channels, rate) { const d = head?.length >= 19 ? new DataView(head.buffer, head.byteOffset) : null; return box('dOps', u8(0, d ? head[9] : channels), u16(d ? d.getUint16(10, true) : 312), u32(d ? d.getUint32(12, true) : rate), u16(d ? d.getUint16(16, true) : 0), u8(0)); }

export function createMp4({ width, height, fps, video, sound = null }) {
  const pics = [], tones = [], frame = 1000, scale = fps * frame, ticks = 1000; let bytes = 0;
  const me = { get bytes() { return bytes; }, get frames() { return pics.length; },
    picture(data, key, time) { pics.push({ data, key, time }); bytes += data.length; }, sound(data, time) { tones.push({ data, time }); bytes += data.length; } };

  me.finish = () => {
    // half a second of pictures, then the sound that goes with it, and so on: whoever plays it never has to jump
    const order = [], chunks = { p: [], t: [] }, half = Math.max(1, Math.round(fps / 2)); let j = 0; const step = tones.length > 1 ? tones[1].time - tones[0].time || 1024 : 1024;
    for (let i = 0; i < pics.length || j < tones.length; i += half) {
      const a = pics.slice(i, i + half), upto = i + half >= pics.length ? Infinity : (i + half) / fps * (sound?.rate || 1), from = j; while (j < tones.length && tones[j].time < upto) j++; const b = tones.slice(from, j);
      if (a.length) { order.push(a); chunks.p.push(a); } if (b.length) { order.push(b); chunks.t.push(b); }
    }
    const seconds = pics.length / fps, heard = tones.length * step / (sound?.rate || 1), at = new Map();
    const stsc = list => { const out = []; list.forEach((q, i) => { if (!i || q.length !== list[i - 1].length) out.push(i + 1, q.length, 1); }); return full('stsc', 0, 0, u32(out.length / 3, ...out)); }, big = bytes > 4e9;
    const sizes = list => full('stsz', 0, 0, u32(0, list.length), join(list.map(q => u32(q.data.length)))), offsets = list => (big ? full('co64', 0, 0, u32(list.length), join(list.map(q => long(at.get(q) || 0)))) : full('stco', 0, 0, u32(list.length), join(list.map(q => u32(at.get(q) || 0)))));
    const media = (rate, length, kind, name, head, table) => box('mdia', full('mdhd', 0, 0, u32(0, 0, rate, length), u16(0x55c4, 0)), full('hdlr', 0, 0, u32(0), enc.encode(kind), u32(0, 0, 0), enc.encode(name + '\0')), box('minf', head, box('dinf', full('dref', 0, 0, u32(1), full('url ', 0, 1))), box('stbl', ...table)));
    const trak = (id, length, loud, w, h, m) => box('trak', full('tkhd', 0, 3, u32(0, 0, id, 0, length, 0, 0), u16(0, loud ? 1 : 0, loud ? 0x100 : 0, 0), SQUARE, u32(w * 65536, h * 65536)), m);
    const moov = () => {
      const entry = box('avc1', u32(0), u16(0, 1), u32(0, 0, 0, 0), u16(width, height), u32(0x480000, 0x480000, 0), u16(1), new Uint8Array(32), u16(24, 0xffff), box('avcC', video), box('colr', enc.encode('nclx'), u16(1, 1, 1), u8(0)));
      // encoders that look ahead hand over pictures in another order than they are shown in
      const shift = pics.map((q, i) => (q.time - i) * frame), keys = pics.flatMap((q, i) => (q.key ? [i + 1] : [])), table = [full('stsd', 0, 0, u32(1), entry), full('stts', 0, 0, u32(1, pics.length, frame)), full('stss', 0, 0, u32(keys.length, ...keys)), ...(shift.some(Boolean) ? [full('ctts', 1, 0, u32(runs(shift).length, ...runs(shift).flat()))] : []), stsc(chunks.p), sizes(pics), offsets(chunks.p)];
      const list = [trak(1, Math.round(seconds * ticks), false, width, height, media(scale, pics.length * frame, 'vide', 'Pictures', full('vmhd', 0, 1, u16(0, 0, 0, 0)), table))];
      if (tones.length) { const aac = sound.kind === 'aac', e = box(aac ? 'mp4a' : 'Opus', u32(0), u16(0, 1), u32(0, 0), u16(sound.channels, 16, 0, 0), u32(sound.rate * 65536), aac ? esds(sound.config, sound.rate) : dOps(sound.config, sound.channels, sound.rate));
        list.push(trak(2, Math.round(heard * ticks), true, 0, 0, media(sound.rate, tones.length * step, 'soun', 'Sound', full('smhd', 0, 0, u16(0, 0)), [full('stsd', 0, 0, u32(1), e), full('stts', 0, 0, u32(1, tones.length, step)), stsc(chunks.t), sizes(tones), offsets(chunks.t)]))); }
      return box('moov', full('mvhd', 0, 0, u32(0, 0, ticks, Math.round(Math.max(seconds, tones.length ? heard : 0) * ticks), 0x10000), u16(0x100, 0), u32(0, 0), SQUARE, u32(0, 0, 0, 0, 0, 0, list.length + 1)), ...list);
    };
    const ftyp = box('ftyp', enc.encode('isom'), u32(0x200), enc.encode('isomiso2avc1mp41')), wide = bytes + 16 > 4e9; let to = ftyp.length + moov().length + (wide ? 16 : 8);
    for (const q of order) { at.set(q, to); for (const s of q) to += s.data.length; }
    return [ftyp, moov(), wide ? join([u32(1), enc.encode('mdat'), long(bytes + 16)]) : join([u32(bytes + 8), enc.encode('mdat')]), ...order.flatMap(q => q.map(s => s.data))];
  };
  return me;
}

/** The boxes of a file as a tree, for the tests: { name, start, size, kids }. */
export function boxes(b, from = 0, to = b.length) {
  const d = new DataView(b.buffer, b.byteOffset), out = []; while (from + 8 <= to) { let size = d.getUint32(from), head = 8; const name = String.fromCharCode(...b.subarray(from + 4, from + 8)); if (size === 1) { size = d.getUint32(from + 8) * 2 ** 32 + d.getUint32(from + 12); head = 16; } if (size < head || from + size > to) throw new Error(`box ${name} at ${from} does not fit`);
    out.push({ name, start: from + head, size: size - head, kids: ['moov', 'trak', 'mdia', 'minf', 'stbl'].includes(name) ? boxes(b, from + head, from + size) : [] }); from += size; } return out;
}
