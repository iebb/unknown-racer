// Two advertisers that really exist, eSIM.GG and NekokoLPA, among the invented ones: each has one hoarding somewhere on the lap,
// on a flat roof or in a field at the end of a straight, whole stretches of barrier, and now and then a light box in a tram shelter or the
// sign of a hotel. All of it shines after dark. The other light boxes and hotel signs get a poster or a name of their own. (No file here is called "ads": blockers would stop it, and
// the whole page with it.)
import * as THREE from 'three';
import { merge, SPONSORS } from './props.js';

const B = (x, y, z) => new THREE.BoxGeometry(x, y, z), STEEL = 0x5d6a69, W = 2048, H = 2304;
/** The pictures: where each is on the sheet, x, y, width, height. */
const AT = { esim: [0, 0, 1024, 512], lpa: [1024, 0, 1024, 512], esimSign: [0, 512, 680, 560], lpaSign: [680, 512, 680, 560], esimBox: [0, 1072, 480, 768], lpaBox: [480, 1072, 480, 768], box0: [960, 1072, 480, 768], box1: [1440, 1072, 480, 768], hotel: [1360, 512, 640, 280], casino: [1360, 792, 640, 280] };
const NAMES = ['Lido', 'Regal', 'Miramar', 'Astor', 'Paloma', 'Orient']; NAMES.forEach((_, i) => { AT[`name${i}`] = [(i % 3) * 680, 1840 + Math.floor(i / 3) * 232, 680, 232]; });
const BLUE = '#1f7bf0', INK = '#0e1230';

const logos = {}; let ready = null;
/** The logos, fetched once. Sheets drawn before they are here are drawn again when they come. */
const fetchLogos = () => ready ||= Promise.all([['esim', 'esim-gg.svg'], ['lpa', 'nekokolpa.png']].map(([k, file]) => new Promise(ok => { const i = new Image(); i.onload = () => { logos[k] = i; ok(); }; i.onerror = () => ok(); i.src = new URL(`./logos/${file}`, import.meta.url).href; })));

function drawSheet(g) {
  const cell = (k, fn) => { const [x, y, w, h] = AT[k]; g.save(); g.beginPath(); g.rect(x, y, w, h); g.clip(); g.translate(x, y); fn(w, h); g.restore(); }, text = (t, x, y, font, color, wide, align = 'center') => { g.font = font; g.fillStyle = color; g.textAlign = align; g.textBaseline = 'middle'; g.fillText(t, x, y, wide); };
  const logo = (k, x, y, w) => { const i = logos[k]; if (i) g.drawImage(i, x - w / 2, y - w * i.height / i.width / 2, w, w * i.height / i.width); }, wash = (w, h, a, b) => { const q = g.createLinearGradient(0, 0, w * .4, h); q.addColorStop(0, a); q.addColorStop(1, b); g.fillStyle = q; g.fillRect(0, 0, w, h); };
  const wave = (w, h, y, d, color) => { g.fillStyle = color; g.beginPath(); g.moveTo(0, y); g.bezierCurveTo(w * .3, y - d, w * .6, y + d * 1.4, w, y - d * .4); g.lineTo(w, h); g.lineTo(0, h); g.fill(); }, big = s => `800 ${s}px "Google Sans", sans-serif`, small = s => `600 ${s}px "Google Sans", sans-serif`;
  g.clearRect(0, 0, W, H);
  cell('esim', (w, h) => { wash(w, h, '#ffffff', '#e6f1ff'); wave(w, h, h * .84, 34, '#bfdcff'); wave(w, h, h * .9, 26, BLUE); logo('esim', 262, 226, 380); text('eSIM.GG', 480, 196, big(132), BLUE, 510, 'left'); text('by Nekoko', 486, 304, small(58), INK, 480, 'left'); });
  cell('lpa', (w, h) => { wash(w, h, '#17346f', '#0b1636'); wave(w, h, h * .88, 30, '#2a62c9'); logo('lpa', 214, 238, 330); text('NekokoLPA', 408, 212, big(112), '#ffffff', 580, 'left'); text('Local Profile Assistant', 412, 312, small(42), '#a9ccff', 570, 'left'); });
  cell('esimSign', (w, h) => { wash(w, h, '#ffffff', '#dcebff'); logo('esim', w / 2, 200, 440); text('esim.gg', w / 2, 458, big(140), BLUE, w - 60); });
  cell('lpaSign', (w, h) => { wash(w, h, '#1b3d83', '#0c1a40'); logo('lpa', w / 2, 205, 370); text('NekokoLPA', w / 2, 466, big(108), '#ffffff', w - 50); });
  cell('esimBox', (w, h) => { wash(w, h, '#ffffff', '#dcebff'); wave(w, h, h * .86, 26, '#9cc8ff'); wave(w, h, h * .92, 20, BLUE); logo('esim', w / 2, 270, 380); text('eSIM.GG', w / 2, 500, big(98), BLUE, w - 50); text('by Nekoko', w / 2, 582, small(44), INK, w - 60); });
  cell('lpaBox', (w, h) => { wash(w, h, '#1b3d83', '#0c1a40'); wave(w, h, h * .9, 24, '#2a62c9'); logo('lpa', w / 2, 280, 370); text('NekokoLPA', w / 2, 520, big(80), '#ffffff', w - 40); text('Local Profile Assistant', w / 2, 596, small(32), '#a9ccff', w - 40); });
  [[4, 'Talk all lap.', 0], [6, 'Above it all.', 1]].forEach(([k, line, i]) => cell(`box${i}`, (w, h) => { const [name, bg, fg] = SPONSORS[k]; g.fillStyle = bg; g.fillRect(0, 0, w, h); g.fillStyle = fg; g.globalAlpha = .14; for (let r = 0; r < 5; r++) { g.beginPath(); g.arc(w * (i ? .2 : .85), h * .24, 60 + r * 74, 0, 7); g.fill(); } g.globalAlpha = 1; text(name, w / 2, h * .56, big(96), fg, w - 60); text(line, w / 2, h * .68, small(42), fg, w - 60); }));
  // names are letters alone, dark on whatever colour the sign has
  cell('hotel', (w, h) => text('HOTEL', w / 2, h / 2 + 10, '900 250px "Big Shoulders", sans-serif', '#1a1420', w - 40)); cell('casino', (w, h) => text('CASINO', w / 2, h / 2 + 10, '900 250px "Big Shoulders", sans-serif', '#1a1420', w - 40)); NAMES.forEach((t, i) => cell(`name${i}`, (w, h) => text(t, w / 2, h / 2 + 6, 'italic 800 190px Overpass, sans-serif', '#1a1420', w - 50)));
}

/** The boards on the barriers: four rows of 48 metres on one picture. Two rows mix all the brands, the other two belong to eSIM.GG and to NekokoLPA alone. */
export const ROWS = { mixed: 0, more: 1, esim: 2, lpa: 3 };
export function barrierPicture() {
  const wd = 4096, h = 96, cv = document.createElement('canvas'); cv.width = wd; cv.height = 4 * h; const g = cv.getContext('2d'), map = new THREE.CanvasTexture(cv); map.colorSpace = THREE.SRGBColorSpace; map.anisotropy = 8; map.wrapS = THREE.RepeatWrapping;
  const FONTS = ['700 58px "Google Sans"', '900 74px "Big Shoulders"', 'italic 800 56px Overpass'], text = (t, x, y, font, color, room, align = 'center') => { g.font = `${font}, sans-serif`; g.fillStyle = color; g.textAlign = align; g.textBaseline = 'middle'; g.fillText(t, x, y, room); }, back = (x, y, w, color) => { g.fillStyle = color; g.fillRect(x, y, w + 1, h); }, seam = (x, y) => { g.fillStyle = 'rgba(0,0,0,.35)'; g.fillRect(x, y, 3, h); };
  const own = (k, x, y, w, light) => { const i = logos[k], tall = 86, wide = i ? tall * i.width / i.height : tall, font = '800 70px "Google Sans"', name = k === 'esim' ? 'eSIM.GG' : 'NekokoLPA'; back(x, y, w, k === 'esim' ? light ? '#ffffff' : BLUE : light ? '#e8f1ff' : '#12285c'); g.font = `${font}, sans-serif`; const long = Math.min(w - wide - 44, g.measureText(name).width), left = x + (w - wide - 14 - long) / 2;
    if (k === 'esim' && !light) { g.fillStyle = '#ffffff'; g.beginPath(); g.roundRect(left - 8, y + 3, wide + 16, h - 6, 14); g.fill(); } if (i) g.drawImage(i, left, y + (h - tall) / 2, wide, tall); text(name, left + wide + 14, y + 52, font, k === 'esim' ? light ? BLUE : '#ffffff' : light ? '#12285c' : '#ffffff', long, 'left'); seam(x, y); };
  const paint = () => {
    [['esim', 0, 1, 2, 3, 'lpa', 4, 5, 6, 7], [8, 9, 5, 0, 'lpa', 3, 6, 1, 'esim', 4]].forEach((row, y) => row.forEach((b, i) => { const w = wd / 10, x = i * w; if (typeof b === 'string') return own(b, x, y * h, w, b === 'esim'); const [t, bg, fg] = SPONSORS[b]; back(x, y * h, w, bg); text(t, x + w / 2, y * h + 51, FONTS[b % 3], fg, 372); seam(x, y * h); }));
    ['esim', 'lpa'].forEach((k, y) => { for (let i = 0; i < 8; i++) own(k, i * 512, (y + 2) * h, 512, i % 2 === 0); }); map.needsUpdate = true;
  };
  paint(); if (!logos.esim || !logos.lpa) fetchLogos().then(paint); return map;
}

/** A frame twelve metres wide for a hoarding, its lower edge at 0; the picture is on the side of +z. */
const frameKit = () => merge([[B(12.5, .3, .45), STEEL, 0, 0, -.12], [B(12.5, .3, .45), STEEL, 0, 6.15, -.12], ...[-6.12, 6.12].map(x => [B(.3, 6.3, .45), STEEL, x, 3.05, -.12]), [B(12, 6, .1), 0x3c4847, 0, 3.05, -.2], ...[-4, 0, 4].map(x => [B(.2, 6, .2), STEEL, x, 3, -.36]), [B(12.4, .08, .8), 0x7b8785, 0, -.35, .5], [B(12.4, .05, .05), STEEL, 0, .45, .88],
  ...[-4.4, -1.5, 1.5, 4.4].flatMap(x => [[B(.07, .07, 1.5), STEEL, x, 6.5, .6], [B(.9, .16, .3), 0xe9ece6, x, 6.45, 1.35]])]);

export function createAds({ w, P, r, V, onLand, flat }) {
  const faces = [], frames = [], legs = [], clear = []; let hotels = Math.floor(r() * 5), boxes = Math.floor(r() * 9);
  /** One picture: its middle, the way it faces as an angle on the map, its size and the colour it is tinted with. */
  const face = (kind, x, y, z, n, wd, h, hue = 0xffffff) => faces.push([kind, x, y, z, n, wd, h, hue]);

  /** The end of a straight is where drivers look straight ahead: the first flat roof or free field in that direction. */
  const hoardings = stands => {
    const n = P.length, finds = [], G = 40, grid = new Map(), key = (x, y) => `${Math.floor(x / G)},${Math.floor(y / G)}`; for (const b of w.lots) { const R = Math.hypot(b.w, b.d) / 2; for (let x = b.x - R; x < b.x + R + G; x += G) for (let y = b.y - R; y < b.y + R + G; y += G) { const k = key(Math.min(x, b.x + R), Math.min(y, b.y + R)); if (!grid.has(k)) grid.set(k, new Set()); grid.get(k).add(b); } }
    const house = (x, y) => { for (const b of grid.get(key(x, y)) || []) { const dx = x - b.x, dy = y - b.y, co = Math.cos(b.rot), si = Math.sin(b.rot); if (Math.abs(dx * co + dy * si) < b.w / 2 && Math.abs(-dx * si + dy * co) < b.d / 2) return b; } return null; };
    for (let i = 0; i < n; i += 3) { const p = P[i]; if (p.tunnel || Math.abs(p.k) > 1 / 500 || P[(i + 8) % n].tunnel) continue; let bend = 0; for (let j = 8; j < 70; j++) bend = Math.max(bend, Math.abs(P[(i + j) % n].k)); if (bend < 1 / 260) continue;
      for (const turn of [0, .07, -.07, .14, -.14]) { const h = p.h + turn, co = Math.cos(h), si = Math.sin(h), eye = p.z + 1.2, worth = t => p.v / 40 - Math.abs(t - 120) / 70 - Math.abs(turn) * 3 + r() * .8;
        for (let t = 45; t < 260; t += 6) { const x = p.x + co * t, y = p.y + si * t, b = house(x, y), g = onLand(x, y);
          if (b) { const tall = b.top - b.z + b.h, flatTop = b.hotel === undefined && b.shape === undefined && tall < 34 && !b.pad, side = Math.min(b.w, b.d); if (!flatTop || side < 9.5 || tall > t * .5 || tall < 6 || (tall < 20 && b.tone % 3 !== 2)) break; finds.push({ x: b.x, y: b.y, z: b.top + b.h + 1.6, foot: b.top + b.h, n: h + Math.PI, s: Math.min(1.15, side * .92 / 12.5), v: worth(t) + .6, i, b }); break; }
          if (g > eye + t * .035) break; if (t < 60 || w.isCity(x, y) || g < eye - 9 || w.overhead(x, y) < 22 || !w.free(x, y, 15) || stands.some(q => Math.hypot(q.x - x, q.y - y) < 42)) continue; let lo = 1e9, hi = -1e9, ok = true; for (let u = -7; u <= 7 && ok; u += 3.5) { const X = x - si * u, Y = y + co * u, q = w.height(X, Y); if (!w.free(X, Y, 11) || !w.clear(X, Y, 3) || (q.water !== undefined && q.water < (w.river ? w.river.width / 2 + 8 : 12)) || (w.beyond && w.beyond(X, Y) > -8)) ok = false; const z = onLand(X, Y); lo = Math.min(lo, z); hi = Math.max(hi, z); } if (!ok || hi - lo > 4) continue;
          finds.push({ x, y, z: hi + 3.2, foot: lo - 1.5, n: h + Math.PI, s: 1, v: worth(t), i, from: p, t }); break; } } }
    finds.sort((a, b) => b.v - a.v); const put = []; for (const q of finds) { if (put.length === 2) break; if (put.some(o => Math.hypot(o.x - q.x, o.y - q.y) < 160 || Math.min(Math.abs(o.i - q.i), n - Math.abs(o.i - q.i)) < n * .12)) continue; put.push(q); }
    const first = r() < .5 ? 0 : 1; put.forEach((q, k) => { const co = Math.cos(q.n), si = Math.sin(q.n); face((k + first) % 2 ? 'lpa' : 'esim', q.x + co * .03, q.y + si * .03, q.z + 3.05 * q.s, q.n, 12 * q.s, 6 * q.s); frames.push(q); for (const u of q.b ? [-4.6, 0, 4.6] : [-3.6, 3.6]) legs.push({ x: q.x - si * u * q.s - co * .4, y: q.y + co * u * q.s - si * .4, z0: q.foot, z1: q.z + 4 * q.s, wide: q.b ? .26 : .5, rot: q.n }); if (q.from) clear.push(q); }); return put;
  };

  return {
    hoardings,
    /** Is this spot in the line of sight to a hoarding? Trees stay out of it. */
    hides: (x, y) => clear.some(q => { const u = (x - q.x) * Math.cos(q.n) + (y - q.y) * Math.sin(q.n), v = -(x - q.x) * Math.sin(q.n) + (y - q.y) * Math.cos(q.n); return u > -5 && u < q.t && Math.abs(v) < 9 + (1 - u / q.t) * 1; }),
    /** The light box at the end of a tram shelter: x, y, z of its middle, the way it faces, width and height. */
    shelter(x, y, z, h, wd, hi) { const k = boxes++ % 9, kind = ['esimBox', 'box0', 'box1', 'lpaBox', 'box1', 'box0', 'box1', 'box0', 'box1'][k]; for (const s of [0, 1]) face(kind, x + Math.cos(h + s * Math.PI) * .085, y + Math.sin(h + s * Math.PI) * .085, z, h + s * Math.PI, wd, hi); },
    /** The two panels of a hotel's sign: q has the pole's place, both panels' heights and colours. */
    hotel(q) { const k = hotels++ % 5, own = k === 0 ? 'esimSign' : k === 2 ? 'lpaSign' : null, name = `name${Math.floor(q.seed * 97) % NAMES.length}`; for (const s of [1, -1]) { const n = q.rot + s * Math.PI / 2, go = d => [q.x + Math.cos(n) * d, q.y + Math.sin(n) * d]; face(q.seed * 10 % 1 < .3 ? 'casino' : 'hotel', ...go(.57), q.crown, n, 4.7, 2.05, q.other); own ? face(own, ...go(.52), q.panel, n, 6.4, 5.27) : face(name, ...go(.52), q.panel, n, 6.2, 2.1, q.glow); } },
    /** Everything collected so far, as one mesh for the pictures and two for the steel. */
    draw({ many, put, vary, group, tmp }) {
      if (!faces.length) return; const cv = document.createElement('canvas'); cv.width = W; cv.height = H; const g = cv.getContext('2d'), map = new THREE.CanvasTexture(cv); map.colorSpace = THREE.SRGBColorSpace; map.anisotropy = 8; drawSheet(g); if (!logos.esim || !logos.lpa) fetchLogos().then(() => { drawSheet(g); map.needsUpdate = true; });
      const p = [], no = [], uv = [], co = [], ix = []; for (const [kind, x, y, z, n, wd, h, hue] of faces) { const [X, Y, A, C] = AT[kind], rx = -Math.sin(n) * wd / 2, ry = Math.cos(n) * wd / 2, i = p.length / 3; tmp.setHex(hue); for (const [a, b] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) { const q = V(x + rx * a, y + ry * a, z + h / 2 * b); p.push(q.x, q.y, q.z); no.push(Math.cos(n), 0, -Math.sin(n)); uv.push((X + 2 + (a + 1) / 2 * (A - 4)) / W, 1 - (Y + 2 + (1 - b) / 2 * (C - 4)) / H); co.push(tmp.r, tmp.g, tmp.b); } ix.push(i, i + 1, i + 2, i, i + 2, i + 3); }
      const geo = new THREE.BufferGeometry(); for (const [k, a, s] of [['position', p, 3], ['normal', no, 3], ['uv', uv, 2], ['color', co, 3]]) geo.setAttribute(k, new THREE.Float32BufferAttribute(a, s)); geo.setIndex(ix); const mat = new THREE.MeshStandardMaterial({ map, vertexColors: true, roughness: .6, emissive: 0xffffff, emissiveMap: map, emissiveIntensity: .24, transparent: true, alphaTest: .35 }); mat.name = 'adverts'; mat.userData = { neon: .74 }; const m = new THREE.Mesh(geo, mat); m.name = 'adverts'; m.userData.from = frames.map(q => q.i); group.add(m);
      many(frameKit(), vary, frames, (m, q, i) => put(m, i, V(q.x, q.y, q.z), q.n + Math.PI / 2, q.s, q.s, q.s)); many(B(1, 1, 1), flat({ color: STEEL }), legs, (m, q, i) => put(m, i, V(q.x, q.y, (q.z0 + q.z1) / 2), q.rot, q.wide, q.z1 - q.z0, q.wide));
    },
  };
}
