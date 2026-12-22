// Airfield circuits, made in the order history made them. First there is a wartime airfield: two or three crossing runways, a
// perimeter road round their ends, dispersal pans and one technical site with its hangars on an apron. Then somebody shuts it down
// and lays out a race on what is there, as at Silverstone, Thruxton, Snetterton or Sebring: along the perimeter road, down a runway,
// off at a crossing, with an infield loop here and there. So the pavement comes first as a small road network, the lap is a closed
// route through it, and real corners are fitted exactly into its junctions. No drawing here.
import { Exact as Math, sq } from './exact.js';
import { trace, streetCorner } from './generator.js';

const TAU = Math.PI * 2, RAD = Math.PI / 180, RUNWAY = 46, CLEAR = 62, PITS = 540;
const wrap = a => Math.atan2(Math.sin(a), Math.cos(a)), pick = (r, l) => l[Math.floor(r() * l.length)], dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y), dir = (a, b) => Math.atan2(b.y - a.y, b.x - a.x);
const meet = (a, b, c, d) => { const o = (p, q, r) => (q.x - p.x) * (r.y - p.y) - (q.y - p.y) * (r.x - p.x); return o(a, b, c) * o(a, b, d) < 0 && o(c, d, a) * o(c, d, b) < 0; };
const toSeg = (p, a, b) => { const dx = b.x - a.x, dy = b.y - a.y, t = Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / (dx * dx + dy * dy || 1))); return Math.hypot(a.x + dx * t - p.x, a.y + dy * t - p.y); };
const apart = (a, b, c, d) => (meet(a, b, c, d) ? 0 : Math.min(toSeg(a, c, d), toSeg(b, c, d), toSeg(c, a, b), toSeg(d, a, b)));
const within = (loop, x, y) => { let odd = false; for (let i = 0, j = loop.length - 1; i < loop.length; j = i++) { const p = loop[i], q = loop[j]; if (p.y > y !== q.y > y && x < (q.x - p.x) * (y - p.y) / (q.y - p.y) + p.x) odd = !odd; } return odd; };

/** The airfield on its own: nodes are runway ends, crossings and bends of the perimeter road; links join them. */
function drawField(r, S) {
  const nodes = [], links = [], runways = [], node = (x, y, kind) => { nodes.push({ x, y, kind, id: nodes.length, out: [] }); return nodes.at(-1); }, link = (a, b, kind, w = -1) => { const l = { a, b, kind, w, len: dist(a, b) }; links.push(l); a.out.push(l); b.out.push(l); };
  const strip = (x, y, h, back, on) => runways.push({ x: x + Math.cos(h) * (on - back) / 2, y: y + Math.sin(h) * (on - back) / 2, h, len: back + on, w: RUNWAY });
  if (r() < .72) {                          // the standard bomber station: a long main runway and two shorter ones that cross it and each other, like a letter A
    const L = S * (1620 + r() * 340), a = L * (.15 + r() * .17), b = L * (.15 + r() * .17), al = (50 + r() * 19) * RAD, be = (50 + r() * 19) * RAD, side = Math.sin(al + be) || 1; strip(0, 0, 0, L / 2, L / 2);
    strip(-a, 0, al, S * (190 + r() * 210), (a + b) * Math.sin(be) / side + S * (210 + r() * 240)); strip(b, 0, Math.PI - be, S * (190 + r() * 210), (a + b) * Math.sin(al) / side + S * (210 + r() * 240));
  } else {                                  // a fighter station: two runways crossing somewhere near the middle
    const L = S * (1620 + r() * 340), M = S * (1250 + r() * 330), t = .5 + (r() - .5) * .24; strip(0, 0, 0, L / 2, L / 2); strip(L * (r() - .5) * .3, 0, (54 + r() * 72) * RAD, M * t, M * (1 - t));
  }
  const at = runways.map(q => { q.on = [-1, 1].map(s => ({ u: s * q.len / 2, n: node(q.x + Math.cos(q.h) * q.len / 2 * s, q.y + Math.sin(q.h) * q.len / 2 * s, 'end') })); return q.on.map(o => o.n); });
  for (let i = 0; i < runways.length; i++) for (let j = i + 1; j < runways.length; j++) { const p = runways[i], q = runways[j], s = Math.sin(q.h - p.h), dx = q.x - p.x, dy = q.y - p.y, u = (dx * Math.sin(q.h) - dy * Math.cos(q.h)) / s, v = (dx * Math.sin(p.h) - dy * Math.cos(p.h)) / s; if (Math.abs(u) > p.len / 2 - 130 || Math.abs(v) > q.len / 2 - 130) return null; const n = node(p.x + Math.cos(p.h) * u, p.y + Math.sin(p.h) * u, 'cross'); p.on.push({ u, n }); q.on.push({ u: v, n }); }
  runways.forEach((q, w) => { q.on.sort((a, b) => a.u - b.u); for (let i = 1; i < q.on.length; i++) { if (q.on[i].u - q.on[i - 1].u < 130) q.tight = true; link(q.on[i - 1].n, q.on[i].n, 'runway', w); } }); if (runways.some(q => q.tight)) return null;
  // the perimeter road goes from end to end; where that is far it swings out a little
  const ends = at.flat(), cx = ends.reduce((s, p) => s + p.x, 0) / ends.length, cy = ends.reduce((s, p) => s + p.y, 0) / ends.length; ends.sort((a, b) => Math.atan2(a.y - cy, a.x - cx) - Math.atan2(b.y - cy, b.x - cx)); const loop = [];
  ends.forEach((a, i) => { const b = ends[(i + 1) % ends.length], d = dist(a, b); loop.push(a); if (d > 560 && r() < .7) { const o = d * (.13 + r() * .1), t = .4 + r() * .2, h = dir(a, b); loop.push(node(a.x + (b.x - a.x) * t + Math.sin(h) * o, a.y + (b.y - a.y) * t - Math.cos(h) * o, 'bend')); } });
  const n = loop.length; for (let i = 0; i < n; i++) { const a = loop[i], b = loop[(i + 1) % n], c = loop[(i + 2) % n], t = Math.abs(wrap(dir(b, c) - dir(a, b))); if (dist(a, b) < 210 || t < 22 * RAD || t > 140 * RAD) return null; for (const q of runways) if (meet(a, b, q.on[0].n, q.on.at(-1).n)) return null; for (let j = i + 2; j < n; j++) if (!(i === 0 && j === n - 1) && apart(a, b, loop[j], loop[(j + 1) % n]) < 150) return null; }
  for (let i = 0; i < n; i++) link(loop[i], loop[(i + 1) % n], 'peri'); return { nodes, links, runways, loop };
}

/** Every closed route through the airfield that a race could use, with the number of real corners on it. */
function routes(F) {
  const out = [], seen = [], walk = (from, n, path) => { if (out.length > 1500) return; for (const l of n.out) { const m = l.a === n ? l.b : l.a; if (m === from && path.length > 2) { if (path[1].to.id < path.at(-1).to.id) out.push([...path.slice(1), { to: from, l }]); continue; } if (m.id <= from.id || seen[m.id]) continue; seen[m.id] = true; path.push({ to: m, l }); walk(from, m, path); path.pop(); seen[m.id] = false; } };
  for (const n of F.nodes) { seen[n.id] = true; walk(n, n, [{ to: n }]); seen[n.id] = false; }
  return out.map(q => { const V = [], n = q.length; let len = 0, runs = 0; for (let i = 0; i < n; i++) { const a = q[(i + n - 1) % n].to, b = q[i].to, c = q[(i + 1) % n].to, t = Math.abs(wrap(dir(b, c) - dir(a, b))), l = q[(i + 1) % n].l; len += l.len; if (l.kind === 'runway') runs += l.len; if (t < .02) continue; if (t < 21 * RAD || t > 148 * RAD) return null; V.push({ x: b.x, y: b.y, kind: l.kind, w: l.w }); } return { V, len, runs: runs / len }; }).filter(Boolean);
}

/** A real corner bent by a few degrees to turn by exactly t, and how much of the straight before and after it needs. */
function fit(e, t, step) {
  const d = t - e.ang, dk = e.dk.map(v => v + d * Math.abs(v) / e.work), shape = trace(dk, step), ang = dk.reduce((a, b) => a + b, 0), dx = shape.x[shape.n], dy = shape.y[shape.n], s = Math.sin(t);
  return { src: e, dk, ang, dx, dy, shape, tin: Math.abs(t) < .02 ? 0 : dx - dy * Math.cos(t) / s, tout: Math.abs(t) < .02 ? 0 : dy / s };
}

/**
 * One attempt at an airfield lap. Returns what the generator's lay() needs plus the airfield itself in the lap's own coordinates
 * (the lap starts at the origin and heads along +x), or null when this draw does not work out. A small choice of corners does not
 * cover every angle, so later attempts bend them a little more, use one twice, make the
 * airfield larger and at last keep the odd nameless taxiway bend.
 */
export function airfieldLap(db, r, o, attempt = 1) {
  const N = o.corners, wide = attempt < 120 ? 1 : attempt < 240 ? 1.35 : 1.7, S = wide * (N < 14 ? .7 + N * .022 : .84 + N * .0125) * (.93 + r() * .14); let F = null; for (let t = 0; t < 80 && !F; t++) F = drawField(r, S); if (!F) return null;
  const want = N < 14 ? 2200 + N * 270 : 4200 + N * 130, all = routes(F).filter(q => q.V.length <= N && (q.V.length < N || N > 0) && q.len > 1500); if (!all.length) return null;
  const cats = new Set(o.cats), bends = db.bends.filter(e => e.usable && e.place !== 'oval' && cats.has(e.cat)), quick = bends.filter(e => e.chicane && Math.abs(e.ang) < 15 * RAD).map(e => fit(e, 0, db.step)).filter(q => Math.abs(q.dy) < 46 && q.dx > 40 && q.dx < 330);
  const score = q => Math.abs(q.len / want - 1) * 2.2 + Math.max(0, N - q.V.length - 3) * .05 - q.runs * .9 + r() * .7, base = all.map(q => [score(q), q]).sort((a, b) => a[0] - b[0])[0][1];
  let V = base.V.map(v => ({ ...v })); if (r() < .6 === area(V) > 0) { V.reverse(); V = V.map((v, i) => { const q = V[(i + 1) % V.length]; return { ...v, kind: q.kind, w: q.w }; }); }
  const inner = area(V) > 0 ? 1 : -1, out = v => ({ x: v.X ?? v.x, y: v.Y ?? v.y }), next = i => V[(i + 1) % V.length], prev = i => V[(i + V.length - 1) % V.length], long = i => dist(out(V[i]), next(i));
  // the pit straight: a runway if there is one of the right length on the lap, else the longest piece of perimeter road
  { const l = V.map((v, i) => [long(i), i]).filter(q => q[0] > PITS + 60), run = l.filter(q => V[q[1]].kind === 'runway'); if (!l.length) return null; const i = pick(r, run.length && r() < .72 ? run : l)[1]; V = [...V.slice(i), ...V.slice(0, i)]; }

  // Not enough corners yet: chicanes, sidesteps on to a parallel road and loops through the infield, each checked against the rest.
  const clear = (list, skip) => { const E = []; V.forEach((v, i) => { const a = out(v), b = next(i); if (!skip.has(i)) E.push([a, b, i === 0 ? 120 : CLEAR]); }); for (let i = 1; i < list.length; i++) { if (!list[i].on) for (const p of [list[i]]) if (!within(F.loop, p.x, p.y) || F.loop.some((q, k) => toSeg(p, q, F.loop[(k + 1) % F.loop.length]) < 24)) return false; for (const [a, b, m] of E) if (apart(list[i - 1], list[i], a, b) < m) return false; for (let j = i + 2; j < list.length; j++) if (apart(list[i - 1], list[i], list[j - 1], list[j]) < CLEAR) return false; } return true; };
  let need = N - V.length, chics = 0; const most = quick.length ? Math.max(1, Math.round(N * .11)) : 0;
  for (let t = 0; t < 900 && need > 0; t++) {
    const w = V.map((v, i) => (i ? Math.max(0, long(i) - 170) : 0)), sum = w.reduce((a, b) => a + b, 0); if (!sum) break; let q = r() * sum, i = 0; while (q >= w[i]) q -= w[i++]; const a = out(V[i]), b = next(i), L = dist(a, b), h = dir(a, b), co = Math.cos(h), si = Math.sin(h), at = (u, v) => ({ x: a.x + co * u - si * v, y: a.y + si * u + co * v }), c = out(b).x === b.x ? next((i + 1) % V.length) : null;
    const kinds = [need >= 4 && 'loop', need >= 4 && 'loop', need >= 3 && 'dart', need >= 2 && need !== 3 && 'step', chics < most && 'chicane', need === 1 && 'chicane'].filter(Boolean), kind = pick(r, kinds), s = V[i].kind === 'peri' || r() < .7 ? inner : -inner, after = v => ({ x: v.x, y: v.y, kind: V[i].kind, w: V[i].w });
    if (kind === 'loop' || kind === 'dart') {
      const W = Math.min(L - 130, (110 + r() * 330) * wide), D = s * wide * (95 + r() * (kind === 'loop' ? 260 : 150)); if (W < 110) continue; const u = 65 + r() * (L - 130 - W), k1 = (r() - .35) * .7 * Math.abs(D), k2 = (r() - .35) * .7 * Math.abs(D), pts = kind === 'loop' ? [at(u, 0), at(u + k1, D * (.75 + r() * .5)), at(u + W - k2, D), at(u + W, 0)] : [at(u, 0), at(u + W * (.3 + r() * .4), D), at(u + W, 0)]; pts[0].on = pts.at(-1).on = true;
      if (pts.some((p, j) => j && dist(p, pts[j - 1]) < 95)) continue; const line = [a, ...pts, b]; let fine = true; for (let j = 1; j < line.length - 1; j++) { const g = Math.abs(wrap(dir(line[j], line[j + 1]) - dir(line[j - 1], line[j]))); if (g < 24 * RAD || g > 142 * RAD) fine = false; } if (!fine || !clear(pts, new Set([i])) || pts.some((p, j) => j > 0 && j < pts.length - 1 && Math.min(dist(p, a), dist(p, b)) < 70)) continue;
      V.splice(i + 1, 0, ...pts.map((p, j) => ({ x: p.x, y: p.y, kind: j < pts.length - 1 ? 'infield' : V[i].kind, w: j < pts.length - 1 ? -1 : V[i].w }))); need -= pts.length; continue;
    }
    // both of these move the rest of the straight sideways, so the junction at its end slides along the next road
    if (!c || (i + 1) % V.length === 0 && need === 0) continue; const f = kind === 'chicane' ? pick(r, quick) : null, off = f ? f.dy : s * wide * (62 + r() * 90), run = f ? f.dx : Math.abs(off) * (.15 + r() * .9); if (L < run + 150) continue; const u = 60 + r() * (L - run - 130), h2 = dir(b, c), across = Math.sin(h2 - h), g = Math.abs(wrap(h2 - h)); if (Math.abs(across) < .36) continue;
    const slide = off / across, B = { x: b.x + Math.cos(h2) * slide, y: b.y + Math.sin(h2) * slide }, last = (i + 1) % V.length === 0; if ((dist(b, c) - slide < (last ? PITS + 40 : 120)) || g > 142 * RAD) continue; const p1 = at(u, 0), p2 = at(u + run, off); if (dist(p2, B) < 80 || (B.x - p2.x) * co + (B.y - p2.y) * si < 80) continue;
    if (f && Math.abs(off) < 12) { if (f.dx + 90 > L) continue; } else { const near = new Set([i, (i + 1) % V.length]), test = [p1, p2, B].map((p, j) => ({ ...p, on: j !== 1 || !!f })); if (!clear(test, near)) continue; }
    if (V[i].kind === 'peri' && off * inner < -12) continue; const rest = Math.abs(off) < 12 ? after(p2) : { kind: 'infield', w: -1 }; b.x = B.x; b.y = B.y; if (f) { V.splice(i + 1, 0, { x: p1.x, y: p1.y, X: p2.x, Y: p2.y, chic: f, kind: rest.kind, w: rest.w }); quick.splice(quick.indexOf(f), 1); chics++; need--; } else { V.splice(i + 1, 0, { ...p1, kind: 'infield', w: -1 }, { ...p2, kind: 'infield', w: -1 }); need -= 2; }
  }
  if (need) return null;

  // real corners for the junctions, each with room for itself on both roads
  const ease = attempt < 40 ? 1 : attempt < 90 ? 1.5 : attempt < 150 ? 2.2 : attempt < 250 ? 3.2 : 4.4, n = V.length, used = new Set(), room = i => (i === 0 ? (long(0) - PITS + 40) / 2 : long(i) / 2 - 15), fits = V.map((v, i) => {
    if (v.chic) return v.chic; const t = wrap(dir(v, next(i)) - dir(out(prev(i)), v)), a = room((i + n - 1) % n), b = room(i), slack = Math.min(12 * RAD, Math.max(5 * RAD, Math.abs(t) * .14)), some = (more, fresh, least = 0) => bends.filter(e => !e.chicane && Math.abs(e.ang - t) < slack * more && (!fresh || !used.has(e.id)) && e.rmin >= least); let best = null, got = 0;
    // A road as wide as a runway needs a bend to match: a tight one from a narrow circuit would leave most of the concrete unused. Real corners of
    // that size come first; where none fits, the junction gets a wide arc of its own.
    const big = [V[(i + n - 1) % n], V[i]].some(v => v.kind === 'runway'), want = Math.min(big ? (Math.abs(t) > 1.4 ? 50 : 64) : 30, Math.min(a, b) * .8 / Math.tan(Math.max(.2, Math.abs(t)) / 2));
    for (const list of [() => some(ease, ease <= 1.3, want * .9), () => some(Math.max(2.4, ease), false, want * .9), () => some(ease, false, want * .7)]) { if (best) break; const near = list(); got = 0;
      for (let k = 0; k < 90 && near.length && got < 7; k++) { const e = near.splice(Math.floor(r() * near.length), 1)[0], q = fit(e, t, db.step); if (q.tin > a || q.tout > b || q.tin < -30 || q.tout < -30) continue; const R = db.step / q.dk.reduce((a, v) => Math.max(a, Math.abs(v)), 1e-9); if (Math.abs(t) > .35 && R < want * .72) continue; got++; const m = (e.named ? .55 : 0) + r() * .6 + Math.min(260, e.rmin) / 260 * .8 - (e.kind === 'sequence' ? .25 : 0) - Math.max(0, 1 - R / want) * 3; if (!best || m > best.m) best = { ...q, m }; } }
    if (best) used.add(best.src.id); else if (Math.abs(t) > .1) { const f = Math.tan(Math.abs(t) / 2), e = streetCorner(t, Math.max(13, Math.min(big ? 64 : 40, Math.min(a, b) * .72 / f)), db.step); Object.assign(e, { name: 'Taxiway bend', place: 'country', origin: { name: 'The old airfield', country: '' } }); best = fit(e, t, db.step); if (best.tin > a || best.tout > b) best = null; } return best; });
  if (fits.some(q => !q)) return null;
  // lay() starts on the first straight: gap i runs from junction i to junction i + 1, and corner i ends it
  const L = V.map((v, i) => long(i) - (v.chic ? 0 : fits[i].tout) - (next(i).chic ? 0 : fits[(i + 1) % n].tin)); if (L.some(v => v < 24) || L[0] < 430) return null;
  const h = dir(out(V[0]), V[1 % n]), sx = out(V[0]).x + Math.cos(h) * (V[0].chic ? 0 : fits[0].tout), sy = out(V[0]).y + Math.sin(h) * (V[0].chic ? 0 : fits[0].tout), turn = p => ({ x: (p.x - sx) * Math.cos(h) + (p.y - sy) * Math.sin(h), y: -(p.x - sx) * Math.sin(h) + (p.y - sy) * Math.cos(h) });
  const runways = F.runways.map(q => ({ ...turn(q), h: wrap(q.h - h), len: q.len + 40, w: q.w, z: 0, old: true })), loop = F.loop.map(turn);
  const names = V.map(v => (v.kind === 'runway' ? `Runway ${number(runways[v.w].h)}` : v.kind === 'peri' ? 'Perimeter road' : 'Infield road')), at = new Map(); const taken = db.straights.filter(q => cats.has(q.cat) && q.named); V.forEach((v, i) => { if (L[i] < 420 || (i && r() < .45)) return; const l = taken.filter(q => Math.abs(q.len / L[i] - 1) < .09); if (l.length) at.set(i, pick(r, l)); }); if (!at.has(0)) at.set(0, { name: names[0], plain: true, cat: 'street', origin: { name: 'The old airfield', country: '' }, len: L[0] });
  const lapOn = loop.map((p, i) => { const q = loop[(i + 1) % loop.length], m = { x: (p.x + q.x) / 2, y: (p.y + q.y) / 2 }; return Math.min(...V.map((v, k) => toSeg(m, turn(out(v)), turn(next(k))))) < 90; });
  return { bends: V.map((_, i) => fits[(i + 1) % n]), order: V.map((_, i) => i), at, L, step: db.step, names, bow: V.map(v => (v.kind === 'runway' ? 0 : v.kind === 'peri' ? 5 : 16)), field: site({ runways, loop, lapOn }, r) };
}
const area = V => V.reduce((s, p, i) => { const q = V[(i + 1) % V.length]; return s + p.x * q.y - q.x * p.y; }, 0);
/** What is painted on a runway: its heading in tens of degrees from north, from both ends. */
export const number = h => { const a = Math.round((((90 - h / RAD) % 180) + 180) % 180 / 10) || 18, f = v => String(v).padStart(2, '0'); return `${f(a > 18 ? a - 18 : a)}/${f(a > 18 ? a : a + 18)}`; };

/** Hangars, apron, watch office and huts stand together on the outside of one stretch of perimeter road. */
function site(F, r) {
  const n = F.loop.length; let best = null; for (let i = 0; i < n; i++) { const a = F.loop[i], b = F.loop[(i + 1) % n], L = dist(a, b); if (L < 330) continue; const h = dir(a, b), c = Math.cos(h), s = Math.sin(h), o = area(F.loop) > 0 ? -1 : 1, mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2, spot = (u, v) => ({ x: mx + c * u - s * v * o, y: my + s * u + c * v * o });
    const box = [spot(-190, 30), spot(190, 30), spot(190, 330), spot(-190, 330)]; if (box.some(p => within(F.loop, p.x, p.y))) continue; const v = (F.lapOn[i] ? 0 : 1.2) + Math.min(1, Math.hypot(mx - 300, my) / 1500) + r() * .4; if (!best || v > best.v) best = { v, x: mx, y: my, h, o, lap: F.lapOn[i] }; }
  F.site = best; return F;
}
/** An airfield for a lap that was not drawn on one: two hairpins fit a runway with its taxiway beside it, and nothing else. */
export function airfieldAround(sol, r) {
  const L = sol.L[0], a = sol.bends[0], x = L + a.dx, y = a.dy, h = a.ang, far = { x: x + Math.cos(h) * sol.L[1], y: y + Math.sin(h) * sol.L[1] }, back = { x: far.x + Math.cos(h) * 160, y: far.y + Math.sin(h) * 160 }, front = { x: x - Math.cos(h) * 160, y: y - Math.sin(h) * 160 };
  const loop = [{ x: -330, y: 0 }, { x: L + 330, y: 0 }, front, back], runways = [{ x: L / 2, y: 0, h: 0, len: L + 700, w: RUNWAY, z: 0, old: true }];
  sol.names = [`Runway ${number(0)}`, 'Taxiway']; sol.bow = [0, 5]; sol.field = site({ runways, loop, lapOn: [true, false, true, false] }, r); return sol;
}

/** Moves the plan along with the lap and adds everything the world needs: smooth roads, pans, plots, and how far a place is from it all. */
export function shiftField(F, dx, dy) { for (const q of [...F.runways, ...F.loop, F.site].filter(Boolean)) { q.x -= dx; q.y -= dy; } return F; }
export function settleField(F, P, r) {
  const { loop, runways, site: S } = F, n = loop.length, road = [];
  for (let i = 0; i < n; i++) { const a = loop[(i + n - 1) % n], b = loop[i], c = loop[(i + 1) % n], la = dist(a, b), lc = dist(b, c), t = Math.min(75, la * .3, lc * .3), p = { x: b.x + (a.x - b.x) * t / la, y: b.y + (a.y - b.y) * t / la }, q = { x: b.x + (c.x - b.x) * t / lc, y: b.y + (c.y - b.y) * t / lc }; for (let k = 0; k <= 10; k++) { const u = k / 10, v = 1 - u; road.push([p.x * v * v + 2 * b.x * u * v + q.x * u * u, p.y * v * v + 2 * b.y * u * v + q.y * u * u]); } const m = Math.max(1, Math.round((lc - t - Math.min(75, lc * .3)) / 7)), d = { x: c.x + (b.x - c.x) * Math.min(75, lc * .3, dist(c, loop[(i + 2) % n]) * .3) / lc, y: c.y + (b.y - c.y) * Math.min(75, lc * .3, dist(c, loop[(i + 2) % n]) * .3) / lc }; for (let k = 1; k < m; k++) road.push([q.x + (d.x - q.x) * k / m, q.y + (d.y - q.y) * k / m]); }
  road.push(road[0]); const near = (x, y, d) => P.some(p => Math.abs(p.x - x) < d && Math.abs(p.y - y) < d && Math.hypot(p.x - x, p.y - y) < d), onRun = (x, y, m) => runways.some(q => { const c = Math.cos(q.h), s = Math.sin(q.h), u = (x - q.x) * c + (y - q.y) * s, v = -(x - q.x) * s + (y - q.y) * c; return Math.abs(u) < q.len / 2 + m && Math.abs(v) < q.w / 2 + m; });
  // the technical site in its own frame: u along the perimeter road, v away from it
  const o = area(loop) > 0 ? -1 : 1, plan = S && (() => { const c = Math.cos(S.h), s = Math.sin(S.h), spot = (u, v) => ({ x: S.x + c * u - s * v * S.o, y: S.y + s * u + c * v * S.o }); let v0 = 11; while (v0 < 90 && P.some(p => { const dx = p.x - S.x, dy = p.y - S.y, u = dx * c + dy * s, v = (-dx * s + dy * c) * S.o; return Math.abs(u) < 200 && v > -40 && v + (S.lap ? 38 : 24) > v0 && v < 120; })) v0 += 4; return { spot, v0, rot: S.h + (S.o > 0 ? 0 : Math.PI) }; })();
  const inSite = (x, y, m) => { if (!plan) return false; const dx = x - S.x, dy = y - S.y, u = dx * Math.cos(S.h) + dy * Math.sin(S.h), v = (-dx * Math.sin(S.h) + dy * Math.cos(S.h)) * S.o; return Math.abs(u) < 215 + m && v > -m && v < plan.v0 + 300 + m; };
  // Pans hang off the outside of the perimeter road in groups, each squadron with its own.
  const pans = []; for (let i = 0, group = 0; i < road.length - 1; i++) { if (i % 13) continue; if (i % 91 === 0) group = r() < .72 ? 1 : 0; const [x, y] = road[i], [x2, y2] = road[i + 1], h = Math.atan2(y2 - y, x2 - x), d = 40 + r() * 18, X = x - Math.sin(h) * d * o, Y = y + Math.cos(h) * d * o; if (!group || r() < .2 || inSite(X, Y, 30) || onRun(X, Y, 26) || near(X, Y, 58) || road.some(q => Math.hypot(q[0] - X, q[1] - Y) < 31) || pans.some(q => Math.hypot(q.x - X, q.y - Y) < 50)) continue; pans.push({ x: X, y: Y, h: Math.atan2(y - Y, x - X), d }); }
  const plots = !plan ? [] : [['hangars', -112, 113], ['hangars', 0, 113], ['hangars', 112, 113], ['watch', 188, 28], ['relic', -118, 40], ['relic', 52, 38], ['huts', -92, 190], ['huts', 0, 196], ['huts', 92, 190], ['huts', -48, 250], ['huts', 52, 254]].map(([kind, u, v]) => ({ kind, ...plan.spot(u, v + plan.v0), rot: plan.rot })), gate = plan && { ...plan.spot(182, plan.v0 + 292), h: S.h + S.o * Math.PI / 2 };
  const apron = plan && { ...plan.spot(0, plan.v0 + 40), w: 344, d: 80 + 2 * 4, rot: S.h }, link = plan && [-120, 120].map(u => ({ ...plan.spot(u, plan.v0 / 2), w: 16, d: plan.v0 + 8, rot: S.h })), drive = plan && [plan.spot(166, plan.v0 + 60), plan.spot(178, plan.v0 + 70), plan.spot(182, plan.v0 + 90), plan.spot(182, plan.v0 + 292)].map(q => [q.x, q.y]);
  const far = (x, y) => { if (within(loop, x, y) || inSite(x, y, 0)) return 0; let d = 1e9; for (let i = 0; i < n; i++) d = Math.min(d, toSeg({ x, y }, loop[i], loop[(i + 1) % n])); if (plan) { const dx = x - S.x, dy = y - S.y, u = Math.abs(dx * Math.cos(S.h) + dy * Math.sin(S.h)) - 215, v = (-dx * Math.sin(S.h) + dy * Math.cos(S.h)) * S.o - plan.v0 - 300; d = Math.min(d, Math.hypot(Math.max(0, u), Math.max(0, v))); } return d; };
  const roads = new Map(); road.forEach((q, i) => { const e = road[Math.min(road.length - 1, i + 1)], v = { x: q[0], y: q[1], a: { x: q[0], y: q[1] }, b: { x: e[0], y: e[1] } }, k = Math.floor(q[0] / 60) * 65536 + Math.floor(q[1] / 60); roads.has(k) ? roads.get(k).push(v) : roads.set(k, [v]); });
  const onLoop = (x, y, m) => { const a = Math.floor(x / 60), b = Math.floor(y / 60); for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) for (const q of roads.get((a + i) * 65536 + b + j) || []) if (sq(q.x - x) + sq(q.y - y) < sq(26 + m) && toSeg({ x, y }, q.a, q.b) < 7.5 + m) return true; return false; };
  const paved = (x, y, m = 0) => onRun(x, y, m) || onLoop(x, y, m) || pans.some(q => Math.hypot(q.x - x, q.y - y) < 19 + m) || (!!apron && inSite(x, y, m) && (() => { const dx = x - apron.x, dy = y - apron.y, c = Math.cos(apron.rot), s = Math.sin(apron.rot); return Math.abs(dx * c + dy * s) < apron.w / 2 + m && Math.abs(-dx * s + dy * c) < apron.d / 2 + m; })());
  const all = [...loop.map(p => [p.x, p.y]), ...runways.flatMap(q => [1, -1].map(s => [q.x + Math.cos(q.h) * q.len / 2 * s, q.y + Math.sin(q.h) * q.len / 2 * s])), ...(plan ? [[-215, 0], [215, 0], [-215, plan.v0 + 300], [215, plan.v0 + 300]].map(([u, v]) => { const q = plan.spot(u, v); return [q.x, q.y]; }) : [])];
  return { rim: [...all, ...road], runways, loop: road, pans, plots, gate, apron, link, drive, far, paved, onRun, inside: (x, y) => far(x, y) < 40, x0: Math.min(...all.map(p => p[0])), x1: Math.max(...all.map(p => p[0])), y0: Math.min(...all.map(p => p[1])), y1: Math.max(...all.map(p => p[1])) };
}
