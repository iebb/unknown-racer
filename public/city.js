// Draws what town.js planned: streets with pavements, bypasses and river bridges, road closures,
// landmarks, and traffic that finds its way through the open part of the street network.
import * as THREE from 'three';
import { drawLines } from './lines.js';
import { KITS, GROUND, barrierKit, streetEndKit, ferryKit, dockKit, cargoShipKit, cabinKit, cableStopKit, jetKit } from './landmarks.js';
import { SIGHTS, PAVE, liven } from './attractions.js';
import { CITY_SIGHTS, CITY_PAVE, NEON, livenCity } from './skyline.js';
import { drawSights } from './sightstage.js';
import { rngFrom } from './generator.js';
import { number } from './airfield.js';
import { trafficLightKit, cityCarKit, boxVanKit, palmKit, oakKit, lampKit, benchKit } from './props.js';
import { manners, busKit } from './lanetraffic.js';
import { createOutflow } from './outflow.js';
import { createCars, PAINTS as HUES } from './carfleet.js';
import { hazy, slim } from './haze.js';

const C = new THREE.Color();

/** Collects coloured strips along poly-lines into one mesh. Points are [x, y, z]; a and b are offsets to the left. */
class Strips {
  constructor() { this.p = []; this.c = []; this.i = []; }
  add(pts, a, b, ua, ub, color, on = () => true) {
    C.setHex(color); let prev = -1; for (let i = 0; i < pts.length; i++) {
      if (!on(i)) { prev = -1; continue; } const s = pts[Math.max(0, i - 1)], e = pts[Math.min(pts.length - 1, i + 1)], l = Math.hypot(e[0] - s[0], e[1] - s[1]) || 1, nx = -(e[1] - s[1]) / l, ny = (e[0] - s[0]) / l, [x, y, z] = pts[i], m = this.p.length / 3, val = v => (typeof v === 'function' ? v(i) : v);
      const A = val(a), B = val(b); this.p.push(x + nx * A, z + val(ua), -(y + ny * A), x + nx * B, z + val(ub), -(y + ny * B)); this.c.push(C.r, C.g, C.b, C.r, C.g, C.b); if (prev >= 0) this.i.push(prev, prev + 1, m + 1, prev, m + 1, m); prev = m;
    }
  }
  mesh(mat, cast = false) { if (!this.i.length) return null; const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(this.c, 3)); g.setIndex(this.i); g.computeVertexNormals(); const m = new THREE.Mesh(g, mat); m.receiveShadow = true; m.castShadow = cast; return m; }
}
const finer = (pts, step) => { const out = [pts[0]]; for (let i = 1; i < pts.length; i++) { const a = pts[i - 1], b = pts[i], m = Math.max(1, Math.round(Math.hypot(b[0] - a[0], b[1] - a[1]) / step)); for (let k = 1; k <= m; k++) out.push([a[0] + (b[0] - a[0]) * k / m, a[1] + (b[1] - a[1]) * k / m, (a[2] || 0) + ((b[2] || 0) - (a[2] || 0)) * k / m]); } return out; };

/** land: what lies beyond the edge of the map (outland.js); the traffic drives on out there. Returns drive(dt), which moves everything, with drive.paint(view), to be called before every picture. */
export function drawCity({ land, ads, offLap, pads = [], c, w, group, many, put, V, onLand, flat, asphalt, vary, r }) {
  const O2 = new THREE.Object3D(), tmp = new THREE.Color(), P = c.points, solid = new Strips(), tar = new Strips(), mark = new Strips(), H = 4.5;
  const at = (q, i) => { const a = q[Math.max(0, i - 1)], b = q[Math.min(q.length - 1, i + 1)]; return Math.atan2(b[1] - a[1], b[0] - a[0]); };
  const side = (p, h, o) => [p[0] - Math.sin(h) * o, p[1] + Math.cos(h) * o];

  // trams run in some streets and monorails above others: what would stand in their way is left out
  const T = w.transit, tramAt = T.tram || (() => 1e9), beamAt = T.beam || (() => 1e9), held = (x, y, m) => (T.spots || []).some(q => q.r < 2 && Math.abs(q.x - x) < q.r + m && Math.abs(q.y - y) < q.r + m);
  // ---- streets: carriageway, kerbs, pavements, centre line
  const planted = [], joins = new Map(), cellOf = (x, y) => Math.floor(x / 30) * 65536 + Math.floor(y / 30); for (const nd of w.net.nodes) if (!nd.exit) { const k = cellOf(nd.x, nd.y), l = joins.get(k); l ? l.push(nd) : joins.set(k, [nd]); }
  const crossing = (x, y, d) => { for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) for (const o of joins.get(cellOf(x + i * 30, y + j * 30)) || []) if ((o.x - x) ** 2 + (o.y - y) ** 2 < d * d) return true; return false; };
  const lapCells = new Set(); for (const p of P) for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) lapCells.add(cellOf(p.x + a * 24, p.y + b * 24));      // a pavement never reaches over the race road
  for (const st of w.streets) {
    const H = st.w / 2, broad = H > 6, q = finer(st.pts, 3), where = [0]; for (let i = 1; i < st.pts.length; i++) { const m = Math.max(1, Math.round(Math.hypot(st.pts[i][0] - st.pts[i - 1][0], st.pts[i][1] - st.pts[i - 1][1]) / 3)); for (let k = 1; k <= m; k++) where.push(i - 1 + k / m); }
    // a bridge draws its own surface; the street runs right up to both ends of it
    q.forEach((p, i) => { const h = at(q, i), l = side(p, h, H), rr = side(p, h, -H); p[2] = Math.max(onLand(p[0], p[1]), onLand(...l), onLand(...rr)) + .12; p[3] = (st.over || []).some(([a, b]) => where[i] > a + .01 && where[i] < b - .01); });
    const land = i => !q[i][3], rails = q.map(p => tramAt(p[0], p[1]) < 2), bare = i => !rails[i]; tar.add(q, H, -H, 0, 0, broad ? 0x464c4f : 0x4a5053, land);
    for (const s of [1, -1]) { const free = i => { if (!land(i)) return false; const [x, y] = side(q[i], at(q, i), s * (H + 1.5)); const far = side(q[i], at(q, i), s * (H + 2.8)); return w.street(x, y) > 1.2 && tramAt(x, y) > 3.9 && (!lapCells.has(cellOf(...far)) || offLap(V(far[0], far[1], q[i][2]), .6)); }, o = H, e = H + 2.8; solid.add(q, s > 0 ? e : -o, s > 0 ? o : -e, .17, .17, 0xc9c5b7, free); solid.add(q, s * o, s * o, .17, -.1, 0x9d9d95, free); solid.add(q, s * e, s * e, .17, -1.2, 0xb5b2a6, free);
      if (!broad) mark.add(q, s * 2.52 + .05, s * 2.52 - .05, .03, .03, 0xc9ccc6, i => free(i) && i % 4 < 2 && bare(i)); else { mark.add(q, s * 4.5 + .07, s * 4.5 - .07, .03, .03, 0xe9e9e2, i => free(i) && i % 3 < 1.5); mark.add(q, s * 7.9 + .06, s * 7.9 - .06, .03, .03, 0xe9e9e2, free); } }
    if (!broad) { mark.add(q, .08, -.08, .03, .03, 0xe6e6de, i => land(i) && i % 4 < 2 && bare(i)); continue; }
    // the central reservation, broken at every crossing
    const kept = q.map((p, i) => land(i) && i > 2 && i < q.length - 3 && !crossing(p[0], p[1], 15) && tramAt(p[0], p[1]) > 4), isle = i => kept[i]; solid.add(q, .95, -.95, .2, .2, 0xbcb8aa, isle); for (const s of [1, -1]) { solid.add(q, s * .95, s * .95, .2, -.1, 0xdedbd0, isle); mark.add(q, s * 1.25 + .06, s * 1.25 - .06, .03, .03, 0xf0d27a, isle); }
    q.forEach((p, i) => { if (kept[i] && i % 4 === 1 && kept[i + 1] && planted.length < 700 && beamAt(p[0], p[1]) > 7 && w.network.gap(p[0], p[1]) > 8) planted.push([p[0], p[1], p[2] + .1]); });
  }
  many(w.form === 'coast' ? palmKit() : oakKit(), vary, planted, (m, [x, y, z], i) => { const k = w.form === 'coast' ? .72 : .4; put(m, i, V(x, y, z), i * 1.7, k, k * (1 + (i % 5) * .05), k); m.setColorAt(i, tmp.setHex(i % 3 ? 0x6a9155 : 0x7a9f57)); });

  // ---- bypasses over the closed circuit, and river bridges
  const piers = [];
  for (const d of [...w.decks, ...w.network.decks]) {
    const H = d.ramp ? i => d.pts[i][3] : () => d.w / 2, q = d.pts, gr = q.map(p => (d.river ? -1e3 : onLand(p[0], p[1]))), tall = i => q[i][2] - gr[i] > 4.6; tar.add(q, H, i => -H(i), .02, .02, 0x50565a); solid.add(q, i => H(i) + .5, i => -H(i) - .5, -1.1, -1.1, 0xb4b8b2);
    for (const s of [1, -1]) { const e = k => i => s * (H(i) + k), open = i => !d.ramp || (q[i][2] - gr[i] > .55 && (s !== -d.s * d.t || q[i][4])); solid.add(q, e(0), e(0), 1.05, -.1, 0xd9dbd4, open); solid.add(q, e(.5), e(.5), 1.05, -1.1, 0xc3c7c2, open); solid.add(q, s > 0 ? e(.5) : e(0), s > 0 ? e(0) : e(.5), 1.05, 1.05, 0xe4e4dc, open); if (d.ramp) mark.add(q, i => s * (H(i) - .45) + .07, i => s * (H(i) - .45) - .07, .05, .05, 0xf2f2ea, i => i > 6 && H(i) > .6 && (s !== -d.s * d.t || q[i][4])); if (!d.river) solid.add(q, e(.45), e(.45), -1, i => gr[i] - q[i][2] - .5, 0xaeb2ab, i => !tall(i)); }
    if (!d.ramp) mark.add(q, .08, -.08, .05, .05, d.rural ? 0xecece4 : 0xf0d27a, i => i % 4 < 2); if (d.w > 12) for (const s of [1, -1]) mark.add(q, s * 4.5 + .07, s * 4.5 - .07, .05, .05, 0xe9e9e2, i => i % 4 < 2);
    if (d.link) continue; const every = d.river ? 2 : d.ramp ? 14 : 6; q.forEach((p, i) => { if (i % every || !i || i > q.length - 2 || H(i) < 3) return; const g = d.river ? w.height(p[0], p[1]).z - 2 : gr[i] - 1; if (p[2] - g < 4) return; if (P.some(o => !(o.sub && o.tunnel) && (o.x - p[0]) ** 2 + (o.y - p[1]) ** 2 < (Math.max(o.wl, o.wr) + 1.6) ** 2) || tramAt(p[0], p[1]) < 6) return; piers.push({ x: p[0], y: p[1], z: p[2] - 1.1, g, h: at(q, i) }); });
  }

  if (w.park) for (let i = piers.length; i--;) if (w.park.pathGap(piers[i].x, piers[i].y) < 3.6) piers.splice(i, 1);          // people walk under the ramps

  // ---- crossings with zebra stripes and signals where open streets meet
  const nodes = [...w.net.nodes], stripes = [], lights = [], ends = [];
  const girth = new Map(); for (const e of w.net.edges) for (const id of [e.a, e.b]) if (nodes[id]) girth.set(nodes[id], Math.max(girth.get(nodes[id]) || 0, e.ramp ? 0 : e.half || 4.5));
  for (const e of w.net.edges) if (!e.deck) for (const k of [0, 1]) { const id = k ? e.b : e.a, nd = nodes[id]; if (!nd || nd.exit) continue; const q = k ? [...e.pts].reverse() : e.pts; let left = 3.5 + girth.get(nd), x = q[0][0], y = q[0][1], i = 1; while (i < q.length) { const l = Math.hypot(q[i][0] - x, q[i][1] - y); if (l >= left) break; left -= l; [x, y] = q[i++]; } if (i >= q.length - 1) continue; const h = Math.atan2(q[i][1] - y, q[i][0] - x); x += Math.cos(h) * left; y += Math.sin(h) * left; ends.push({ nd, x, y, h, half: e.half || 4.5 }); }
  const degree = new Map(); for (const e of ends) degree.set(e.nd, (degree.get(e.nd) || 0) + 1);
  for (const e of ends) if (degree.get(e.nd) > 2 && stripes.length < 9000) { const m = Math.floor((e.half - .9) / 1.2); for (let k = -m; k <= m; k++) { const [x, y] = side([e.x, e.y], e.h, k * 1.2); stripes.push([x, y, e.h]); } if (lights.length < 420) { const [x, y] = side([e.x, e.y], e.h, e.half + 1.2); if (w.street(x, y) > .8 && tramAt(x, y) > 3.3 && !held(x, y, .5) && offLap(V(x, y, onLand(x, y)), 6)) lights.push([x, y, e.h]); } }
  many(new THREE.PlaneGeometry(2.6, .62).rotateX(-Math.PI / 2), flat({ color: 0xe4e5df }), stripes, (m, [x, y, h], i) => put(m, i, V(x, y, Math.max(onLand(x, y), onLand(x + 1.5, y), onLand(x, y + 1.5)) + .18), h), false);
  many(trafficLightKit(), vary, lights, (m, [x, y, h], i) => put(m, i, V(x, y, onLand(x, y) + .2), h));

  // ---- closed streets: barriers across the road where the race takes over
  many(barrierKit(), vary, w.closures.filter(q => !q.end), (m, q, i) => put(m, i, V(q.x, q.y, onLand(q.x, q.y) + .15), q.h, 1, 1, (q.wide || 4.5) / 4.5));

  many(streetEndKit(), vary, w.closures.filter(q => q.end), (m, q, i) => put(m, i, V(q.x, q.y, Math.max(onLand(q.x, q.y), onLand(q.x - Math.sin(q.h) * 4, q.y + Math.cos(q.h) * 4), onLand(q.x + Math.sin(q.h) * 4, q.y - Math.cos(q.h) * 4)) + .12), q.h, 1, 1, (q.wide || 4.5) / 4.5));

  // ---- landmarks
  const kits = { ...KITS, ...SIGHTS, ...CITY_SIGHTS }, floorOf = { ...GROUND, ...PAVE, ...CITY_PAVE }, neon = vary.clone(); neon.userData = { neon: .62 }; for (const kind of Object.keys(kits)) { const own = w.marks.filter(b => b.kind === kind); if (!own.length) continue; const s = kind === 'castle' ? .1 : .3; many(new THREE.BoxGeometry(1, 1, 1), flat({ color: floorOf[kind] }), kind === 'castle' ? [] : own, (m, b, i) => { const z0 = b.base - 2; put(m, i, V(b.x, b.y, (z0 + b.z + s) / 2), b.rot, b.w, b.z + s - z0, b.d); }); many(kits[kind](), NEON.has(kind) ? neon : vary, own, (m, b, i) => put(m, i, V(b.x, b.y, b.z + (kind === 'castle' ? 3 : s)), b.rot)); }

  const trains = []; { const tick = f => trains.push(f), b = w.box; liven({ marks: w.marks, group, mat: vary, neon, tick, at: V }); livenCity({ marks: w.marks, pads: pads.map(q => ({ ...q, z: q.z + .7 })), group, mat: vary, neon, tick, at: V, middle: { x: (b.x0 + b.x1) / 2, y: (b.y0 + b.y1) / 2, z: c.climb }, reach: Math.min(b.x1 - b.x0, b.y1 - b.y0) }); drawSights({ marks: w.marks, many, put, V, onLand, vary, group, tick, isCity: w.isCity }); }
  // ---- promenade: quay wall, paving, railing, palms, lamps and benches facing the water (which lies to the right)
  for (const q of w.quays) { const s0 = 3.4, s1 = -3.4; solid.add(q, s0, s1, 0, 0, 0xd9cfb8); solid.add(q, .5, -.5, .02, .02, 0xb98f6a); solid.add(q, s1, s1, 0, -7, 0xa9a699); solid.add(q, s0, s0, 0, -2, 0xb9b5a6); solid.add(q, s1 + .25, s1 + .15, 1.05, 1.05, 0xf4f3ec); solid.add(q, s1 + .2, s1 + .2, 1.05, .98, 0xf4f3ec); solid.add(q, s1 + .2, s1 + .2, .6, .54, 0xf4f3ec); }
  { const all = w.quays.flatMap(q => q.map((p, i) => ({ p, i, h: at(q, i) }))), spot = (e, o) => { const [x, y] = side(e.p, e.h, o); return V(x, y, e.p[2]); }; many(palmKit(), vary, all.filter(e => e.i % 3 === 1), (m, e, i) => { put(m, i, spot(e, 2.4), i, .85, .85 + (i % 4) * .08, .85); m.setColorAt(i, tmp.setHex(i % 2 ? 0x7a9f57 : 0x6a9155)); }); many(lampKit(), vary, all.filter(e => e.i % 4 === 2), (m, e, i) => put(m, i, spot(e, 2.9), e.h + Math.PI, .6, .55, .6)); many(benchKit(), vary, all.filter(e => e.i % 4 === 0), (m, e, i) => put(m, i, spot(e, 1), e.h + Math.PI)); }
  // ---- railways, freeways, trams and monorails with everything that runs on them
  const small = slim(), rolling = hazy(vary.clone(), false, '.14'), lines = drawLines({ outer: land.lines, tramways: land.tramways, astride: land.astride, far: small ? 1500 : 3000, more: rngFrom('outer' + c.seed), rolling, ads, w, group, many, put, V, onLand, flat, vary, neon, solid, tar, mark, r, rnd: rngFrom('service' + c.seed), crossing });
  many(cargoShipKit(), vary, w.marks.filter(b => b.kind === 'port'), (m, b, i) => put(m, i, V(b.x + Math.cos(b.sea) * 37, b.y + Math.sin(b.sea) * 37, w.sea), b.rot));
  // ---- runways; every so often something lands or takes off on the ones still in use
  const SLAB = [0x8f9187, 0x989a90, 0x86897f, 0x93948c, 0x9c9d92], ghost = text => { const el = document.createElement('canvas'); el.width = 84; el.height = 128; const g = el.getContext('2d'); g.fillStyle = 'rgba(196,197,187,.75)'; g.font = '900 78px Overpass, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.save(); g.translate(42, 70); g.scale(.88, 1.5); g.fillText(text, 0, 0); g.restore(); g.globalCompositeOperation = 'destination-out'; for (let i = 0; i < 90; i++) { g.globalAlpha = r(); g.fillRect(r() * 84, r() * 128, 2 + r() * 7, 1 + r() * 3); } const t = new THREE.CanvasTexture(el); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return flat({ map: t, transparent: true, depthWrite: false }); };
  for (const q of w.runways) {
    const co = Math.cos(q.h), si = Math.sin(q.h), line = []; for (let u = -q.len / 2; u <= q.len / 2; u += 4) line.push([q.x + co * u, q.y + si * u]); const open = (x, y) => q.own || q.old || w.free(x, y, 0) || !P.some(p => { const dx = x - p.x, dy = y - p.y; if (dx * dx + dy * dy > 7000) return false; const v = -dx * Math.sin(p.h) + dy * Math.cos(p.h), a = dx * Math.cos(p.h) + dy * Math.sin(p.h); return Math.abs(a) < 4 && v < (p.wl || 12) + 1.5 && v > -(p.wr || 12) - 1.5; });
    const strip = (S, a, b, z, color, on = () => true) => S.add(line.map(([x, y]) => [x, y, q.old ? .05 : q.own ? q.z : Math.max(onLand(x - si * a, y + co * a), onLand(x - si * b, y + co * b)) + .05]), a, b, z, z, color, i => on(i) && open(line[i][0] - si * (a + b) / 2, line[i][1] + co * (a + b) / 2));
    if (q.old) {                                     // sixty years of weather: pale patched concrete, grass in the joints, ghosts of the paint, a cross at each end to say closed. The race road lies on top
      const n0 = Math.ceil(q.w / 5); for (let k = 0; k < n0; k++) { const o = -q.w / 2 + k * 5, a = Math.min(q.w / 2, o + 5), rough = r() * 9; for (let v = 0; v < 3; v++) strip(tar, a, o, 0, SLAB[(k * 2 + v * 3) % 5], i => { const slab = j => Math.floor((j + rough) / 11) % 3; return (slab(i) === v || slab(i - 1) === v); }); if (k) strip(mark, o + .14, o - .14, .008, 0x7d9460, i => (i * 5 + k * 11) % 17 > 4); }
      strip(mark, .4, -.4, .01, 0xb4b5ab, i => i % 12 < 6 && (i * 3) % 7 > 1); const [low, high] = number(q.h).split('/'), east = Math.cos(q.h) >= 0;
      for (const s of [1, -1]) { const e = s * (q.len / 2 - 40), turn = q.h + (s > 0 ? Math.PI : 0), at = u => V(q.x + co * u, q.y + si * u, .062); if (!P.some(p => Math.hypot(p.x - q.x - co * e, p.y - q.y - si * e) < 30)) for (const t of [.7, -.7]) { const m = new THREE.Mesh(new THREE.BoxGeometry(26, .02, 2.2), flat({ color: 0xc3c4ba })); m.position.copy(at(e)); m.rotation.y = q.h + t; m.receiveShadow = true; group.add(m); }
        for (let o = -q.w / 2 + 4; o < q.w / 2 - 3; o += 3.6) strip(mark, o + 1.6, o, .01, 0xb4b5ab, i => (s < 0 ? i > 1 && i < 6 : i < line.length - 2 && i > line.length - 7) && (i * 3 + Math.round(o)) % 5); const m = new THREE.Mesh(new THREE.PlaneGeometry(13, 20).rotateX(-Math.PI / 2).rotateY(-Math.PI / 2), ghost(s < 0 === east ? low : high)); m.position.copy(at(s * (q.len / 2 - 78))); m.rotation.y = turn; m.receiveShadow = true; group.add(m); } continue;
    }
    for (let o = -q.w / 2; o < q.w / 2 - .01; o += 3.5) strip(tar, Math.min(q.w / 2, o + 3.5), o, .04, 0x565b5d); for (const o of [-1, 1]) strip(mark, o * (q.w / 2 - 1.5) + .4, o * (q.w / 2 - 1.5) - .4, .07, 0xeeeeea); strip(mark, .45, -.45, .07, 0xeeeeea, i => i % 12 < 7 && i > 14 && i < line.length - 14); for (let o = -q.w / 2 + 4; o < q.w / 2 - 3; o += 3.6) strip(mark, o + 1.8, o, .07, 0xeeeeea, i => (i > 1 && i < 9) || (i < line.length - 2 && i > line.length - 10));
  }
  if (w.airfield) { const A = w.airfield, q = finer(A.loop.map(([x, y]) => [x, y, .02]), 6);
    tar.add(q, 7.5, 0, .01, .01, 0x8b8d83); tar.add(q, 0, -7.5, .01, .01, 0x92948a); mark.add(q, .13, -.13, .018, .018, 0x7d9460, i => i % 7 > 1);
    many(new THREE.CylinderGeometry(18, 18, .1, 28), flat({ color: 0x8f9187 }), A.pans, (m, p, i) => put(m, i, V(p.x, p.y, -.03), 0), false); many(new THREE.BoxGeometry(1, .1, 9), flat({ color: 0x8f9187 }), A.pans, (m, p, i) => { const u = (p.d + 10) / 2; put(m, i, V(p.x + Math.cos(p.h) * u, p.y + Math.sin(p.h) * u, -.034), p.h, p.d - 22); }, false);
    const slab = (b, wide) => { const c2 = Math.cos(b.rot), s2 = Math.sin(b.rot), n0 = Math.max(1, Math.round(b.d / wide)), d = b.d / n0, l = Array.from({ length: Math.round(b.w / 8) + 1 }, (_, i) => -b.w / 2 + b.w * i / (Math.round(b.w / 8))); for (let k = 0; k < n0; k++) { const v = -b.d / 2 + d * k; for (let t = 0; t < 3; t++) tar.add(l.map(u => [b.x + c2 * u - s2 * v, b.y + s2 * u + c2 * v, .012]), d, 0, 0, 0, SLAB[(k * 2 + t) % 5], i => { const j = Math.floor((i + k * 5) / 3) % 3; return j === t || Math.floor((i - 1 + k * 5) / 3) % 3 === t; }); if (k) mark.add(l.map(u => [b.x + c2 * u - s2 * v, b.y + s2 * u + c2 * v, .02]), .1, -.1, 0, 0, 0x7d9460, i => (i * 5 + k * 3) % 11 > 3); } };
    if (A.apron) { slab(A.apron, 8); for (const l of A.link) slab(l, 8); const d = finer(A.drive.map(([x, y]) => [x, y, 0]), 6).map(([x, y]) => [x, y, onLand(x, y)]); tar.add(d, 3.6, -3.6, .05, .05, 0x5d6263); }
  }
  if (w.runways[0]?.own) { const q = w.runways[0], m = many(jetKit(), vary, [0], () => {}); m.frustumCulled = false; let t = 20; const z0 = q.own ? q.z : onLand(q.x, q.y) + .1; trains.push(dt => { t = (t + dt) % 64; const land = t < 26, u = land ? t : t - 32; let s = -9e3, z = 0, pitch = 0; if (land) { s = u < 13 ? -q.len / 2 - 620 + u * 58 : -q.len / 2 - 620 + 754 + (u - 13) * 46 - (u - 13) ** 2 * 1.75; z = Math.max(0, (-q.len / 2 + 60 - s) * .075); pitch = z > .3 ? .05 : 0; } else if (u > 0) { s = -q.len / 2 + 40 + 1.6 * u * u; z = Math.max(0, s - q.len * .22) * .2; pitch = z > 0 ? .17 : 0; } O2.position.copy(V(q.x + Math.cos(q.h) * s, q.y + Math.sin(q.h) * s, s < -8e3 ? -500 : z0 + z)); O2.rotation.set(0, q.h, pitch, 'YZX'); O2.updateMatrix(); m.setMatrixAt(0, O2.matrix); m.instanceMatrix.needsUpdate = true; }); }
  // ---- cable car: two terminals, masts, sagging cables and cabins going round
  if (w.cable) {
    const K = w.cable, co = Math.cos(K.h), si = Math.sin(K.h), { lift } = K, spotC = (u, o) => V(K.a.x + co * u - si * o, K.a.y + si * u + co * o, lift(u));
    for (const o of [2.6, -2.6]) { const pts = []; for (let u = 8; u <= K.d - 8; u += 6) pts.push(spotC(u, o)); group.add(new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), pts.length * 2, .07, 4), flat({ color: 0x2f3638 }))); }
    many(cableStopKit(), vary, [[K.a, K.h], [K.b, K.h + Math.PI]], (m, [q, h], i) => put(m, i, V(q.x, q.y, q.z - .4), h)); many(new THREE.CylinderGeometry(.55, 1.1, 1, 12), flat({ color: 0xc3cac9 }), K.masts, (m, q, i) => put(m, i, V(q.x, q.y, (q.g + q.z) / 2), K.h, 1, q.z - q.g + .4, 1)); many(new THREE.BoxGeometry(1.4, .7, 7), flat({ color: 0xd9302c }), K.masts, (m, q, i) => put(m, i, V(q.x, q.y, q.z + .3), K.h));
    const N = Math.max(4, Math.round(K.d / 90)) * 2, m = many(cabinKit(), vary, Array.from({ length: N }, (_, i) => i), () => {}); m.frustumCulled = false; let go = 0; trains.push(dt => { go += dt * 6; const lap = 2 * (K.d - 16); for (let i = 0; i < N; i++) { const t = (go + i * lap / N) % lap, back = t > lap / 2; put(m, i, spotC(8 + (back ? lap - t : t), back ? 2.6 : -2.6), K.h); } m.instanceMatrix.needsUpdate = true; });
  }
  // ---- ferries: shuttle between two landings, wait to load, and run back without turning round
  if (w.ferries.length) {
    many(dockKit(), vary, w.ferries.flatMap(f => [[f.a, f.h], [f.b, f.h + Math.PI]]), (m, [q, h], i) => put(m, i, V(q.x, q.y, w.sea + 2.3), h));
    const ships = w.ferries.map((f, i) => ({ f, u: r(), way: i % 2 ? 1 : -1, wait: 0, v: 0 })), m = many(ferryKit(), vary, ships, () => {}); m.frustumCulled = false; let clock = 0;
    trains.push(dt => { clock += dt; ships.forEach((q, i) => { const lo = 42, span = q.f.d - 84; if (q.wait > 0) q.wait -= dt; else { const left = (q.way > 0 ? 1 - q.u : q.u) * span, want = Math.min(7.5, Math.sqrt(2 * .35 * Math.max(0, left)) + .15); q.v += Math.max(-.8 * dt, Math.min(.5 * dt, want - q.v)); q.u += q.way * q.v * dt / Math.max(1, span); if (q.u >= 1 || q.u <= 0) { q.u = Math.max(0, Math.min(1, q.u)); q.way *= -1; q.wait = 10; q.v = 0; } } const s = lo + q.u * span; put(m, i, V(q.f.a.x + Math.cos(q.f.h) * s, q.f.a.y + Math.sin(q.f.h) * s, w.sea + .1 * Math.sin(clock * .9 + i)), q.f.h); }); m.instanceMatrix.needsUpdate = true; });
  }
  many(new THREE.BoxGeometry(1, 1, 1), flat({ color: 0xb9bdb6 }), piers, (m, q, i) => put(m, i, V(q.x, q.y, (q.z + q.g) / 2), q.h, 1.3, Math.max(.1, q.z - q.g), 5.5));
  for (const [s, mat, cast] of [[tar, asphalt, false], [solid, vary, true], [mark, vary, false]]) { const m = s.mesh(mat, cast); if (m) group.add(m); }

  // ---- parked cars
  const parked = []; for (const st of w.streets) { const q = finer(st.pts, 6.2); for (let i = 2; i < q.length - 2; i++) for (const s of [1, -1]) { if (st.w > 12 || r() > .4 || parked.length > 1500) continue; const h = at(q, i), [x, y] = side(q[i], h, s * (st.w / 2 - .95)); if (tramAt(x, y) < 4.6 || w.height(x, y).water < 24 || nodes.some(o => Math.abs(o.x - x) < 14 && Math.abs(o.y - y) < 14) || w.closures.some(o => Math.hypot(o.x - x, o.y - y) < 8) || w.decks.some(d => d.pts.some(o => Math.abs(o[0] - x) < 6 && Math.abs(o[1] - y) < 6))) continue; parked.push([x, y, h + (s > 0 ? Math.PI : 0)]); } }
  many(cityCarKit(), vary, parked, (m, [x, y, h], i) => { put(m, i, V(x, y, onLand(x, y) + .14), h); m.setColorAt(i, tmp.setHex(HUES[Math.floor(r() * 8)])); });

  // ---- traffic: drives from junction to junction on open streets only, keeps right, queues, and stops at red
  const wetZ = w.decks.filter(d => d.river).flatMap(d => d.pts), onRails = new Set((T.lines || []).filter(l => l.kind === 'tram').flatMap(l => l.states.map(s => w.net.edges[s >> 1])));
  // the ramps of an interchange join the network as one-way roads between two places where cars come and go
  const slips = w.network.decks.map(d => { nodes.push({ x: NaN, y: NaN, exit: true, e: [] }, { x: NaN, y: NaN, exit: true, e: [] }); return { a: nodes.length - 2, b: nodes.length - 1, way: 'down', deck: true, pts: [...d.pts].reverse() }; });
  const roads = [...w.net.edges, ...slips].filter(e => !e.closed && e.pts.length > 1).map(e => {
    const q = finer(e.pts.map(p => [p[0], p[1], e.deck ? p[2] : 0]), 5), wet = !e.deck && e.pts.some(p => p[3]); q.forEach(p => { if (e.deck) { p[2] += .04; return; } p[2] = onLand(p[0], p[1]) + .14; if (wet) { let d = 1e9, z = 0; for (const o of wetZ) { const l = (o[0] - p[0]) ** 2 + (o[1] - p[1]) ** 2; if (l < d) { d = l; z = o[2]; } } if (d < 16) p[2] = z + .05; } });
    const cum = [0]; for (let i = 1; i < q.length; i++) cum.push(cum[i - 1] + Math.hypot(q[i][0] - q[i - 1][0], q[i][1] - q[i - 1][1])); return { from: e, src: e, tram: onRails.has(e), a: e.a, b: e.b, way: e.way, broad: e.half > 6, q, cum, L: cum.at(-1), lanes: [[], []] }; }).filter(e => e.L > 6 || e.src.rural);
  // The roads that go on past the edge (outland.js) belong to the network too. At the end of one a car passes into the traffic out there (outflow.js), and others come in the same way.
  const further = new Map(), count = roads.length, exitAt = (x, y) => { let best = -1, d = 1; nodes.forEach((o, i) => { const e = o.exit ? Math.hypot(o.x - x, o.y - y) : 1e9; if (e < d) { d = e; best = i; } }); return best; }; for (const l of land.joins) {
    const [, s] = l.pts, id = exitAt(s[0], s[1]), e = id < 0 || further.has(id) ? null : roads.find(e => !e.way && (e.a === id || e.b === id)), bit = id < 0 || e || further.has(id) ? null : w.net.edges.find(e => !e.closed && !e.ramp && (e.a === id || e.b === id)); if (!e && !bit) continue;
    // the last few metres after a crossing are no road of their own: the way on starts at the crossing then
    const lead = bit ? (bit.b === id ? bit.pts : [...bit.pts].reverse()).slice(0, -1).map(p => [p[0], p[1], onLand(p[0], p[1]) + .14]) : [], from = bit ? (bit.b === id ? bit.a : bit.b) : id, src = bit || e.src, q = finer([...lead, ...l.pts.slice(1).map(p => [p[0], p[1], p[2] + .21])], 5), cum = [0]; if (e) q[0][2] = (e.b === id ? e.q.at(-1) : e.q[0])[2]; for (let i = 1; i < q.length; i++) cum.push(cum[i - 1] + Math.hypot(q[i][0] - q[i - 1][0], q[i][1] - q[i - 1][1])); if (cum.at(-1) < (l.onto ? 2 : 12)) continue;
    nodes.push({ x: NaN, y: NaN, exit: true, e: [] }); const f = { join: l, from: l, src: { rural: !!src.rural, half: l.half, pace: src.pace }, tram: false, a: from, b: nodes.length - 1, broad: l.half > 6, q, cum, L: cum.at(-1), lanes: [[], []] }; further.set(id, f); roads.push(f); }
  // a few of them only lead to one of the others: a car that takes one drives on along that
  for (const f of further.values()) { const l = f.join.onto, g = l && [...further.values()].find(o => o.join === l); if (!g) continue; const [x, y] = f.q.at(-1); let u = 0, d = 1e9; g.q.forEach((p, i) => { const o = g.q[i - 1]; if (!o) return; const a = p[0] - o[0], b = p[1] - o[1], t = Math.max(0, Math.min(1, ((x - o[0]) * a + (y - o[1]) * b) / (a * a + b * b || 1))), e = Math.hypot(o[0] + a * t - x, o[1] + b * t - y); if (e < d) { d = e; u = g.cum[i - 1] + (g.cum[i] - g.cum[i - 1]) * t; } }); f.into = { e: g, u }; }
  // and at a few there is nothing but water ahead: there a car turns round
  const blind = new Set(land.closed.map(q => exitAt(q.x, q.y)));
  const leaves = id => nodes[id].exit && !further.has(id) && !blind.has(id), links = nodes.map(() => []); roads.forEach(e => { links[e.a]?.push(e); links[e.b]?.push(e); }); const gates = roads.filter(e => leaves(e.b) || leaves(e.a)), axis = e => { const a = e.q[0], b = e.q.at(-1); return Math.abs(Math.round(Math.atan2(b[1] - a[1], b[0] - a[0]) / (Math.PI / 2))) % 2; };
  roads.forEach(e => { e.axis = axis(e); }); let clock = 0;
  const movers = Array.from({ length: count > 3 ? Math.min(260, Math.round(count * .5)) : 0 }, (_, i) => { let e = roads[Math.floor(r() * count)]; for (let t = 0; t < 9 && e.tram; t++) e = roads[Math.floor(r() * count)]; return { e, d: e.way ? +(e.way === 'down') : r() < .5 ? 0 : 1, u: r() * e.L, v: 0, top: 8 + r() * 5, van: i % 7 === 0, fast: i % 7 > 0 && i % 2 === 0, x: null }; });
  const rural = manners({ roads, links, nodes, movers, r, chance: () => chance(), zebras: w.country?.zebras, folk: () => w.park?.folk || [] });          // country roads have rules of their own: giving way, circles, bends
  const own = rngFrom('out' + c.seed), inmates = movers.length; if (inmates) for (const e of further.values()) for (const d of [0, 1]) if (own() < .4 && e.L > 40) movers.push({ e, d, u: own() * (e.L - 30), v: 0, top: 8 + own() * 5, van: own() < .14, fast: own() < .4, x: null });
  const spot = (e, d, u, o) => { const s = d ? e.L - u : u; let a = 0, b = e.cum.length - 1; while (b - a > 1) { const k = (a + b) >> 1; e.cum[k] <= s ? a = k : b = k; } const A = e.q[a], B = e.q[b], f = Math.max(0, Math.min(1, (s - e.cum[a]) / (e.cum[b] - e.cum[a] || 1))), h = Math.atan2(B[1] - A[1], B[0] - A[0]) + (d ? Math.PI : 0); return [A[0] + (B[0] - A[0]) * f + Math.sin(h) * o, A[1] + (B[1] - A[1]) * f - Math.cos(h) * o, A[2] + (B[2] - A[2]) * f, h, (B[2] - A[2]) / (e.cum[b] - e.cum[a] || 1) * (d ? -1 : 1)]; };
  const hue = rngFrom('hue' + c.seed), fleet = [false, true, 'bus'].map(v => { const own = movers.filter(m => m.van === v), m = many(v === 'bus' ? busKit() : v ? boxVanKit() : cityCarKit(), rolling, own, (m, q, i) => { q.kind = v === 'bus' ? 'bus' : v ? 'van' : 'car'; q.hue = Math.floor((movers.indexOf(q) < inmates ? r : hue)() * 8); q.mesh = m; q.slot = i; m.setColorAt(i, tmp.setHex(HUES[q.hue])); }); if (m) m.frustumCulled = false; return [m, own]; }), O = new THREE.Object3D();
  // What trams and street traffic see of each other: a tram stops at red and behind the cars in its lane, cars queue behind a tram and
  // keep a junction free while one is on it. Down the middle of an avenue trams have a track of their own.
  const roadOf = new Map(roads.map(e => [e.from, e])), service = lines.service, red = (i, id) => { const e = roadOf.get(w.net.edges[i]); return !!e && links[id].length > 2 && (e.axis !== Math.floor(clock / 9) % 2 || clock % 9 > 7.4); };
  const nextCar = (e, d, u) => { let gap = 1e9; if (e && !e.broad) for (const m of e.lanes[d]) if (!m.tram && m.u > u - 1) gap = Math.min(gap, m.u - u - 2.4); return gap; }, cars = (i, d, a, st, v) => {
    const e = roadOf.get(w.net.edges[i]); if (!e) return 1e9; const u = d ? e.L - a : a, gap = nextCar(e, d, u); if (gap < 1e9 || e.L - u > 40) return gap; const l = v.line.states, k = l.indexOf(st), on = l[k + v.way]; if (on === undefined) return 1e9; const o = roadOf.get(w.net.edges[on >> 1]); return nextCar(o, (on & 1) ^ (v.way < 0 ? 1 : 0), 0) + e.L - u; };
  // how far from either end of a street the trams swing out of their lane to turn: cars that let one pass wait clear of that
  for (const l of T.lines || []) if (l.kind === 'tram') l.pts.forEach((p, i) => { const e = p.bend && roadOf.get(w.net.edges[p.e]); if (!e) return; const t = e.turn ||= [0, 0], u = l.u[i]; if (u < e.L / 2) t[0] = Math.max(t[0], u); else t[1] = Math.max(t[1], e.L - u); });
  const chance = rngFrom('cars' + c.seed);
  // ---- the cars past the edge, and those on their way from there to here and back
  const out = createOutflow(land, rngFrom('flow' + c.seed), small ? 240 : 900), carRoom = lines.flows.length + (small ? 300 : 1100), cars2 = createCars({ group, mat: rolling, room: { car: carRoom, van: Math.ceil(carRoom * .4), bus: 90 } }), away = [], ways = gates.filter(e => e.way !== 'up').map(e => [e, leaves(e.b) ? 1 : 0]).concat([...further.values()].filter(e => !e.join.onto).map(e => [e, 1])), roadTo = new Map([...further.values()].map(e => [e.join, e]));
  const roomy = (e, d) => e.lanes[d].every(o => o.u > 9), arrive = (m, e, d, q) => { away.splice(away.indexOf(m), 1); Object.assign(m, { away: false, e, d, u: q ? Math.max(1, out.inset(e.join, q.w)) : 0, v: q ? q.v : 6, turn: null, x: null }); if (q) Object.assign(m, { x: q.x, y: q.y, z: q.z, h: q.h, p: q.t }); e.lanes[d].push(m); };
  out.gate.wants = (l, kind) => { const e = roadTo.get(l); return !!e && roomy(e, 1) && away.some(m => m.kind === kind); };
  out.gate.take = (l, q) => { const e = roadTo.get(l), m = e && roomy(e, 1) && away.find(m => m.kind === q.kind); if (!m) return false; arrive(m, e, 1, q); if (m.hue !== q.hue) { m.hue = q.hue; m.mesh.setColorAt(m.slot, tmp.setHex(HUES[q.hue])); m.mesh.instanceColor.needsUpdate = true; } return true; };
  /** What is in the way of a tram that runs outside the map? */
  const block = (x, y, h) => { let room = 1e9; const co = Math.cos(h), si = Math.sin(h), look = q => { const dx = q.x - x, dy = q.y - y; if (q.x === null || Math.abs(dx) > 45 || Math.abs(dy) > 45) return; const u = dx * co + dy * si, v = Math.abs(dy * co - dx * si); if (u > 0 && u < 42 && v < 2) room = Math.min(room, u - (q.kind === 'car' ? 2.3 : 4)); }; for (const q of out.cars) if (!q.gone) look(q); for (const m of movers) if (m.e.join && !m.away) look(m); return room; };
  const onRoad = () => { const l = []; for (const v of service.trams) if (v.off <= 0 && v.line.inner) v.cars.forEach((k, i) => { if (!k.on || k.e !== undefined) return; l.push({ x: k.x, y: k.y, h: k.h }); if (!i && v.v > 1) for (const a of [7, 13]) l.push({ x: k.x + Math.cos(k.h) * a, y: k.y + Math.sin(k.h) * a, h: k.h, soon: true }); }); return l; };
  /** Free road for a car that is about to leave the map for good: up to the street it wants to turn into. */
  const merge = (f, left) => { const { e, u } = f.into, line = left - f.join.meet - 6.3; return left < 34 && line > -1.5 && e.lanes.some((l, d) => l.some(o => { const v = d ? e.L - o.u : o.u, k = (v - u) * (d ? -1 : 1); return k > -16 && k < 7; })) ? Math.max(0, line) : 1e9; };
  const exit = m => { const l = m.e.join, left = m.e.L - m.u, line = left - (l.meet || 0) - 6.3; if (left > 34) return 1e9; if (m.e.into) return merge(m.e, left); m.out ??= out.pick(l); return line > -1.5 && !out.open(l, m.out) ? Math.max(0, line) : 1e9; };
  function drive(dt) {
    rural.cross(dt);
    for (const t of trains) t(dt); lines.tick(dt, { red, cars, block }); out.rails = onRoad(); clock += dt; const green = Math.floor(clock / 9) % 2, amber = clock % 9 > 7.4; for (const e of roads) e.lanes[0].length = e.lanes[1].length = 0; for (const m of movers) if (!m.away) m.e.lanes[m.d].push(m); for (const v of service.trams) if (v.off <= 0) for (const k of v.cars) { const e = k.on && roadOf.get(w.net.edges[k.e]); if (e && !e.broad) e.lanes[k.d].push({ tram: true, u: (k.d ? e.L - k.u : k.u) - 2 }); } for (const e of roads) for (const l of e.lanes) if (l.length > 1) l.sort((a, b) => b.u - a.u);
    for (const e of roads) for (const l of e.lanes) l.forEach((m, k) => {
      if (m.tram) return;
      const to = m.d ? e.a : e.b, nd = links[to], stop = nd && (nd.length > 2 && !nodes[to].calm && (e.axis !== green || amber) || service.blocked(to)) ? e.L - Math.max(e.broad ? 13 : 10, e.turn ? Math.min(e.turn[m.d ? 0 : 1] + 6, e.L * .6) : 0) - m.u : 1e9; let room = stop > -1.5 ? stop : 1e9, j = k - 1; if (e.broad && !e.tram) while (j >= 0 && l[j].fast !== m.fast) j--; if (j >= 0) room = Math.min(room, l[j].u - m.u - 7);
      if (e.join) room = Math.min(room, m.d ? 1e9 : exit(m), out.tramRoom(m, dt)); else { const f = nodes[to].exit && further.get(to); if (f?.into && f.L < 16) room = Math.min(room, merge(f, e.L - m.u + f.L)); } if (e.src.rural || nodes[to].calm) room = rural.room(m, room, dt); const top = Math.min(m.top * (e.src.rural ? 1.4 : 1), rural.pace(m), e.join?.meet && !m.d ? Math.sqrt(22 + 5.5 * Math.max(0, e.L - m.u - 4)) : blind.has(to) ? Math.sqrt(5 + 5 * Math.max(0, e.L - m.u - 2)) : 99), want = room < 40 ? Math.min(top, Math.sqrt(Math.max(0, 2 * 3 * (room - .5)))) : top; m.v += Math.max(-7 * dt, Math.min(2.6 * dt, want - m.v)); if (m.v < .05 && want < .05) m.v = 0; m.u += m.v * dt;
    });
    for (const m of movers) if (!m.away && m.u >= m.e.L - (m.e.join && !m.d ? out.inset(m.e.join, m.out ?? 0) : 0)) {
      if (m.e.into && !m.d) { const { e, u } = m.e.into; Object.assign(m, { e, u, d: 0, turn: null }); continue; } if (m.e.join && !m.d) { if (out.enter(m.e.join, m, m.out ??= out.pick(m.e.join))) { m.away = true; m.wait = 2 + chance() * 6; m.out = null; away.push(m); } else { m.u = m.e.L - .01; m.v = 0; } continue; }
      const id = m.d ? m.e.a : m.e.b, opts = (links[id] || []).filter(e => e !== m.e && !(e.way === 'down' && e.a === id)); let e = (nodes[id].calm && rural.next(m)) || (opts.length ? opts[Math.floor(chance() * opts.length)] : m.e), from = id; if (leaves(id) && ways.length) { const [f, d] = ways[Math.floor(chance() * ways.length)]; e = f; from = d ? e.b : e.a; m.x = null; }
      if (blind.has(id)) { m.v = Math.min(m.v, 1.6); m.spin = 2.6; } m.u = Math.min(e.L * .4, Math.max(0, m.u - m.e.L)); m.d = e.b === from ? 1 : 0; m.e = e; m.turn = null;
    }
    // whoever has been away long enough comes back even if nobody took their place, and rather not in full view
    for (const m of [...away]) if ((m.wait -= dt) < 0) { const [e, d] = ways[Math.floor(chance() * ways.length)]; if (roomy(e, d) && (!e.join || !out.watched(e.join) || m.wait < -25)) arrive(m, e, d); }
    out.tick(dt);
    for (const [mesh, own] of fleet) { if (!mesh) continue; own.forEach((m, i) => { if (m.away) { O.position.set(0, -500, 0); O.updateMatrix(); mesh.setMatrixAt(i, O.matrix); return; } const [x, y, z, h, sl] = spot(m.e, m.d, m.u, m.e.way ? 0 : m.e.broad ? (m.fast && !m.e.tram ? 2.8 : 6.2) : m.e.lane ?? 1.35), k = m.x === null ? 1 : 1 - Math.exp(-dt * (m.spin > 0 ? 1.5 : 5)); if (m.spin > 0) m.spin -= dt; if (m.x === null) Object.assign(m, { x, y, z, h, p: 0 }); m.x += (x - m.x) * k; m.y += (y - m.y) * k; m.z += (z - m.z) * k; m.h += Math.atan2(Math.sin(h - m.h), Math.cos(h - m.h)) * k; m.p += (Math.atan(sl) - m.p) * k; O.position.copy(V(m.x, m.y, m.z)); O.rotation.set(0, m.h, m.p, 'YZX'); O.updateMatrix(); mesh.setMatrixAt(i, O.matrix); }); mesh.instanceMatrix.needsUpdate = true; }
  }
  /** view: { eye, x, y, R }: the camera, the place on the map it looks at and how far around it things matter. */
  drive.paint = ({ eye, x, y, R }) => { out.aim({ ex: eye.x, ey: -eye.z, x, y, R }); cars2.begin(eye); lines.paint(cars2); for (const q of out.cars) if (q.x !== null && !q.gone) cars2.put(q.kind, q.hue, q.x, q.y, q.z, q.h, q.t, q.k); cars2.end(); };
  Object.assign(drive, { out, movers, away, further, lines, cars: cars2 }); drive(.01); return drive;
}
