// Running water: a main river that finds its own way past the lap, streams that join it, side arms that leave it and come back
// round an island, and on a coast a delta, where the river splits into several mouths on a low tongue of land of its own making.
// Every channel is a list of points 12 m apart going downstream, { x, y, z: water level, w: half its width there }.
// Only planning: world.js cuts the beds into the ground, scene.js draws the water.
import { Exact as Math, sq } from './exact.js';

const TAU = Math.PI * 2, STEP = 12, wrap = a => Math.atan2(Math.sin(a), Math.cos(a)), clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const cross = (a, b, c, d) => { const o = (p, q, r) => (q.x - p.x) * (r.y - p.y) - (q.y - p.y) * (r.x - p.x); return o(a, b, c) * o(a, b, d) < 0 && o(c, d, a) * o(c, d, b) < 0; };

/**
 * o: { c, r, box, land, near, airfield, towns, rural, partTown, coast }. land(x, y) is the ground without water, near(x, y, reach, fn) visits
 * samples of the lap; coast, where there is one: { dir, sea, beyond(x, y): metres out to sea }.
 * Returns null or { pts, width, bridges, sideOf, arms: [main, ...others], lobe }; lobe = { v, A, S } pushes the coast out under a delta.
 */
export function planRivers(o) { const { r } = o, k = sketch(o), again = o.was && !!o.was.lobe === !!o.coast && still(o, k, o.was); if (again) return again; if (o.coast) { let best = null; for (let t = 0; t < 420; t++) { const q = delta(o, k); if (q && (!best || q.bad < best.bad)) best = q; } return best && best.bad < 46 ? best : null; }
  const main = course(o, k); if (!main) return null; const arms = [main.line], add = q => { if (q) { arms.push(q.line); main.line.count = main.bridges += q.bridges; } }; main.line.count = main.bridges;
  // most valleys hold more than one river: streams come in from either side, and the main one may part round an island
  const luck = r(); if (luck > .12) add(best(o.airfield ? 60 : 90, () => side(o, k, arms))); if (luck > .5) add(best(80, () => side(o, k, arms))); if (r() < .55) add(best(90, () => stream(o, k, arms))); if (luck > .8) add(best(70, () => stream(o, k, arms)));
  for (const a of arms) if (a.into) swell(arms[0], a); return { ...main, arms };
}
/** A copy of the rivers that nothing done to the first one can change. */
const copy = a => Object.assign(a.map(q => ({ ...q })), Object.fromEntries(['kind', 'into', 'span', 'stem', 'count', 'sideOf', 'town'].filter(k => a[k] !== undefined).map(k => [k, a[k]])));
export const keepRiver = q => ({ ...q, arms: q.arms.map(copy), pts: null, line: null });
/** The water that was there before a corner moved. Every channel the new lap can live with stays where it is; where the road now lies lower
 *  the water below it is lowered too. Null when the main river is in the way and has to find another course. */
function still({ box, land, coast }, { judge, inBox }, was) {
  const arms = was.arms.map(copy), M = arms[0], j0 = judge(M), most = Math.max(60, M.length * .25); if (j0.bad > most) return null; let bridges = j0.bridges;
  // the map may have grown: a river that ran to its edge runs on to the new one
  const run = (a, first) => { const e = first ? a[0] : a.at(-1), b = first ? a[4] : a.at(-5), h = Math.atan2(e.y - b.y, e.x - b.x), more = []; for (let k = 1; k < 90; k++) { const x = e.x + Math.cos(h) * STEP * k, y = e.y + Math.sin(h) * STEP * k; if (!inBox(x, y, 6)) break; more.push({ ...e, x, y }); } if (first) { a.unshift(...more.reverse()); return more.length; } a.push(...more); return 0; };
  const shift = run(M, true); if (!coast) run(M, false); const out = [M]; for (const a of arms.slice(1)) { if (a.into !== undefined) { a.into += shift; run(a, true); } if (a.span) a.span = a.span.map(v => v + shift); const j = judge(a); if (j.bad > Math.max(24, a.length * .3)) continue; out.push(a); bridges += j.bridges; }
  if (coast && out.length < 3) return null; if (judge(M).bad > most) return null;
  const sea = coast ? coast.sea + .05 : -1e9; for (const a of out) if (a.kind !== 'mouth') { let low = 1e9; const base = a === M ? 4.7 : a.span ? 1.4 : 3.5; for (const q of a) { q.h = land(q.x, q.y).z; low = Math.max(sea, Math.min(low, q.z, q.h - base)); if (!a.span) q.z = low; } if (a.span) a.forEach((q, k) => { q.z = M[Math.min(M.length - 1, a.span[0] + k)].z; }); if (a.into !== undefined) { a.at(-1).z = Math.min(a.at(-1).z, M[a.into].z); for (let k = a.length - 2; k >= 0; k--) a[k].z = Math.min(a[k].z, a[k + 1].z + .9); } }
  M.count = bridges; return { ...was, arms: out, pts: M, line: M, bridges };
}
const best = (n, make) => { let b = null; for (let t = 0; t < n; t++) { const q = make(); if (q && (!b || q.bad < b.bad)) b = q; } return b && b.bad < (b.limit ?? 12) ? b : null; };

/** What a channel must respect: how it meets the lap, how deep it would have to cut, how near it comes to others. */
function sketch({ c, land, near, airfield, box }) {
  const P = c.points, n = P.length, lvl = c.levels.map(l => P[l.over]), start = P[0];
  const inBox = (x, y, m) => x > box.x0 - m && x < box.x1 + m && y > box.y0 - m && y < box.y1 + m;
  /** Penalty and number of bridges for a run of points; stops at once when something is out of the question. */
  const judge = (pts, strict = false) => { let bad = 0, bridges = 0; const spans = [];
    for (let i = 0; i < pts.length && bad < 1e3; i++) { const q = pts[i], b = pts[i + 1]; if (airfield && airfield.far(q.x, q.y) < 70) bad += 1e3; if (Math.hypot(q.x - start.x, q.y - start.y) < 260) bad += strict ? 1e3 : 3; for (const w of lvl) if (Math.hypot(q.x - w.x, q.y - w.y) < 130) bad += strict ? 1e3 : 9;
      let d2 = 1e9; near(q.x, q.y, 1, p => { d2 = Math.min(d2, sq(p.x - q.x) + sq(p.y - q.y)); if (b && cross(q, b, p, P[(p.i + 1) % n])) { bridges++; spans.push(p.s); if (Math.abs(p.k) > 1 / 90) bad += strict ? 20 : 7; if ([-14, 0, 14].some(j => P[(p.i + j + n) % n].pit)) bad += 1e3; if (Math.abs(Math.sin(Math.atan2(b.y - q.y, b.x - q.x) - p.h)) < .5) bad += 6; } }); if (d2 < 52 * 52) bad += .7; }
    for (let i = 0; i < spans.length; i++) for (let j = 0; j < i; j++) { const d = Math.abs(spans[i] - spans[j]); if (Math.min(d, c.length - d) < 70) bad += 12; } return { bad, bridges }; };
  const ground = pts => { for (const q of pts) q.h ??= land(q.x, q.y).z; };
  /** Points in both lists closer than m, leaving out the first and last `skip` of the first one. */
  const clash = (pts, others, m, skip0, skip1 = 0) => { for (let i = skip0; i < pts.length - skip1; i++) for (const a of others) for (let j = 0; j < a.length; j++) if (Math.abs(a[j].x - pts[i].x) < m && Math.abs(a[j].y - pts[i].y) < m && sq(a[j].x - pts[i].x) + sq(a[j].y - pts[i].y) < m * m) return true; return false; };
  return { inBox, judge, ground, clash };
}

/** The main river, from one edge of the map to the other: many courses are tried and the one that meets the road least awkwardly stays. */
function course({ c, r, box, land, airfield, towns, rural, partTown }, { judge, ground }) {
  const rad = Math.hypot(box.x1 - box.x0, box.y1 - box.y0) / 2, cx = (box.x0 + box.x1) / 2, cy = (box.y0 + box.y1) / 2; let river = null;
  for (let k = 0, least = 60; k < (partTown ? 260 : 110); k++) {
    const a = r() * TAU, off = (r() - .5) * rad * 1.3, A = 25 + r() * 60, B = 15 + r() * 35, f = TAU / (500 + r() * 700), g = TAU / (230 + r() * 260), p1 = r() * TAU, p2 = r() * TAU, half = 12 + r() * 7, ca = Math.cos(a), sa = Math.sin(a), pts = [];
    for (let u = -rad; u <= rad; u += STEP) { const v = off + A * Math.sin(u * f + p1) + B * Math.sin(u * g + p2), x = cx + ca * u - sa * v, y = cy + sa * u + ca * v; if (x > box.x0 - 6 && x < box.x1 + 6 && y > box.y0 - 6 && y < box.y1 + 6) pts.push({ x, y }); else if (pts.length > 20) break; else pts.length = 0; }
    if (pts.length < 30) continue; const sideOf = (x, y) => { const u = (x - cx) * ca + (y - cy) * sa, v = -(x - cx) * sa + (y - cy) * ca; return v - (off + A * Math.sin(u * f + p1) + B * Math.sin(u * g + p2)); }; let bad = 0, town = 0;
    if (partTown) { let l = 0, t = 0; for (const p of towns) sideOf(p.x, p.y) > 0 ? l++ : t++; bad += 90 * Math.min(l, t) / towns.length; town = l > t ? 1 : -1; let w = 0; for (const p of rural) w += sideOf(p.x, p.y) * town > 0; bad += 40 * w / (rural.length || 1) - 60; }
    const j = judge(pts); bad += j.bad; if (bad > least + 25 || (airfield ? j.bridges : j.bridges < 1 || j.bridges > 4)) continue; bad -= j.bridges * 5.5; ground(pts);
    if (pts[0].h < pts.at(-1).h) pts.reverse(); let run = 1e9; for (const q of pts) { run = Math.min(run, q.h - 5.2); q.z = run; q.w = half; }
    for (let s = 0; s < 3; s++) { const z = pts.map(q => q.z); pts.forEach((q, i) => { q.z = Math.min(q.z, (z[Math.max(0, i - 3)] + z[i] + z[Math.min(z.length - 1, i + 3)]) / 3); }); }
    bad += Math.max(...pts.map(q => q.h - q.z)) * .9; if (bad < least) { least = bad; pts.kind = 'main'; river = { pts, line: pts, width: half * 2, bridges: j.bridges, sideOf, town }; }
  }
  if (river) Object.assign(river.line, { sideOf: river.sideOf, town: river.town }); return river;
}

// Where a town keeps to one bank, only the other one gets more water.
const inTown = (M, q) => !!M.town && M.sideOf(q.x, q.y) * M.town > 0;

/** A tributary: walked upstream from where it joins, at an acute angle, to the edge of the map. */
function side({ r }, { inBox, judge, ground, clash }, arms) {
  const M = arms[0], n = M.length, i0 = Math.floor(n * (.22 + .62 * r())), q = M[i0], q1 = M[Math.min(n - 1, i0 + 2)], q0 = M[Math.max(0, i0 - 2)], down = Math.atan2(q1.y - q0.y, q1.x - q0.x), s = r() < .5 ? 1 : -1;
  let h = down + Math.PI + s * -(.6 + r() * .55), x = q.x, y = q.y; const goal = down + Math.PI + s * -(.75 + r() * .8), f = .16 + r() * .2, p = r() * TAU, sway = .1 + r() * .16, up = [{ x, y }];
  for (let k = 0; k < 170; k++) { h += clamp(wrap(goal - h) * .06, -.09, .09) + sway * Math.sin(k * f + p) * .55; x += Math.cos(h) * STEP; y += Math.sin(h) * STEP; if (!inBox(x, y, 6)) break; up.push({ x, y }); }
  if (up.length < 16 || up.length > 165 || inTown(M, up[6]) || clash(up, arms, 84, 9)) return null; const j = judge(up, true); if (j.bad > 12 || M.count + j.bridges > 5 || j.bridges > 2) return null; ground(up);
  // It can only run downhill: each point as low as the lowest ground further up allows, never below the river it feeds.
  let low = 1e9; for (let k = up.length - 1; k >= 0; k--) { low = Math.min(low, up[k].h - 4); up[k].z = low; } if (up.some(q2 => q2.h - q.z < 1.6)) return null; const wide = M[i0].w * (.42 + r() * .3); let was = q.z; up.forEach((q2, k) => { q2.z = was = clamp(q2.z, was, was + .9); q2.w = Math.max(5, wide * (1 - .3 * k / up.length)); }); up[0].z = q.z;
  const deep = Math.max(...up.map(q2 => q2.h - q2.z)); const line = up.reverse(); line.kind = 'tributary'; line.into = i0; return { line, bridges: j.bridges, bad: j.bad + Math.max(0, deep - 7) * 1.1 - j.bridges * 3 + (r() - .5) * 4 };
}

/** A side arm that leaves the river and returns to it further down, with an island in between. */
function stream({ r }, { judge, ground, clash }, arms) {
  const M = arms[0], n = M.length, len = 26 + Math.floor(r() * 40), i0 = 3 + Math.floor(r() * (n - len - 6)), s = r() < .5 ? 1 : -1, D = (58 + r() * 80) * s, p = r() * TAU; if (i0 < 3 || i0 + len > n - 3 || arms.slice(1).some(a => a.span && a.span[0] < i0 + len + 6 && a.span[1] > i0 - 6) || arms.some(a => a.into > i0 - 5 && a.into < i0 + len + 5)) return null;
  const own = []; for (let k = 0; k <= len; k++) { const t = k / len, a = M[Math.max(0, i0 + k - 4)], b = M[Math.min(n - 1, i0 + k + 4)], h = Math.atan2(b.y - a.y, b.x - a.x), v = D * Math.sin(Math.PI * t) * (1 + .18 * Math.sin(t * 9 + p)), q = M[i0 + k]; own.push({ x: q.x - Math.sin(h) * v, y: q.y + Math.cos(h) * v, z: q.z, w: q.w * (.5 + .2 * Math.sin(p)) }); }
  if (own.some((q, k) => k && Math.hypot(q.x - own[k - 1].x, q.y - own[k - 1].y) > 24) || inTown(M, own[len >> 1]) || clash(own, arms.slice(1), 70, 0)) return null; const j = judge(own, true); if (j.bad > 12 || M.count + j.bridges > 5 || j.bridges > 2) return null; ground(own); if (own.some((q, k) => k > 2 && k < len - 2 && q.h - q.z < 1.6)) return null;
  own.kind = 'arm'; own.span = [i0, i0 + len]; return { line: own, bridges: j.bridges, bad: j.bad + Math.max(0, Math.max(...own.map(q => q.h - q.z)) - 9) * 1.1 - j.bridges * 3 + (r() - .5) * 4 };
}
/** Below a confluence the river carries both waters and is wider for it. */
function swell(M, a) { const add = a.at(-1).w; for (let i = a.into; i < M.length; i++) M[i].w += add * .4 * Math.min(1, (i - a.into) / 8); }

/** A river that reaches the sea: down from the inland edge, then parting again and again on the flat ground it has built up. */
function delta(o, { inBox, judge, ground, clash }) {
  const { r, box, coast: { dir, sea, beyond } } = o, co = Math.cos(dir), si = Math.sin(dir), rad = Math.hypot(box.x1 - box.x0, box.y1 - box.y0) / 2, cx = (box.x0 + box.x1) / 2, cy = (box.y0 + box.y1) / 2;
  const v0 = (r() - .5) * rad * 1.5, slant = (r() - .5) * .7, A = 20 + r() * 50, f = TAU / (420 + r() * 600), p = r() * TAU, half = 13 + r() * 6, main = []; let mouth = -1;
  for (let u = -rad * 1.4; u < rad * 1.4; u += STEP) { const v = v0 + u * slant + A * Math.sin(u * f + p), x = cx + co * u - si * v, y = cy + si * u + co * v; if (!inBox(x, y, 6)) { if (main.length > 14) return null; main.length = 0; continue; } main.push({ x, y }); if (beyond(x, y) > 0) { mouth = main.length - 1; break; } } if (mouth < 26) return null;
  // the river parts somewhere near the old shoreline; from there every arm bends its own way across the new land
  const back = Math.floor(r() * 9), top = main[mouth - back], M = main.slice(0, mouth - back + 1), m = M.length, h0 = Math.atan2(top.y - M[m - 4].y, top.x - M[m - 4].x), at = main[mouth], lobe = { v: -at.x * si + at.y * co, A: 165 + r() * 65, S: 190 + r() * 90 };
  const out = (x, y) => beyond(x, y) - lobe.A / sq(1 + sq((-x * si + y * co - lobe.v) / lobe.S)), all = [], N = 3 + Math.floor(r() * 1.6), fan = .95 + r() * .4;
  const walk = (from, h, goal, w, level) => { const pts = [{ x: from.x, y: from.y, w }], f2 = .25 + r() * .2, p2 = r() * TAU; let { x, y } = from; for (let k = 0; k < 60; k++) { h += clamp(wrap(goal - h) * .2, -.17, .17) + .05 * Math.sin(k * f2 + p2); x += Math.cos(h) * STEP; y += Math.sin(h) * STEP; if (!inBox(x, y, -14)) return null; pts.push({ x, y, w }); if (out(x, y) > 14) { const m = pts.length; pts.forEach((q, i) => { q.w = w * (1 + .7 * Math.max(0, 1 - (m - 1 - i) / 7)); }); return pts; } } return null; };
  for (let k = 0; k < N; k++) { const g = dir + ((k + .5) / N - .5) * 2 * fan + (r() - .5) * .16, big = Math.abs(k + .5 - N / 2) < .6, a = walk(top, h0 + wrap(g - h0) * .5, g, half * (big ? .74 : .44 + r() * .14)); if (!a || a.length < 9) continue; a.kind = 'mouth'; if (all.some(b => clash(a, [b], 46, 8))) continue; all.push(a); }
  if (all.length < 3) return null; for (const a of all.slice()) if (a.length > 16 && r() < .6) { const i = 6 + Math.floor(r() * 4), s = r() < .5 ? 1 : -1, h = Math.atan2(a[i].y - a[i - 1].y, a[i].x - a[i - 1].x), b = walk(a[i], h + s * .35, h + s * .75, a[i].w * .7); if (b && b.length > 6 && !clash(b, all.filter(q => q !== a), 44, 0) && !clash(b, [a], 40, 7)) { b.kind = 'mouth'; b.stem = a[i].w; all.push(b); } }
  let bad = 0, bridges = 0; const seen = judge(M, false); bad += seen.bad; bridges += seen.bridges; for (const a of all) { const q = judge(a, true); bad += q.bad; bridges += q.bridges; } if (bad > 1e3 || bridges > (o.airfield ? 0 : 6)) return null; ground(M); let run = 1e9;
  M.forEach((q, i) => { run = Math.max(sea + .05, Math.min(run, q.h - 5.2, sea + .5 + (m - 1 - i) * STEP * .05)); q.z = run; q.w = half * (1 + .25 * i / m); }); for (const a of all) { const w0 = a[0].x === top.x && a[0].y === top.y ? half * 1.25 : a.stem, w1 = a[0].w; a.forEach((q, i) => { q.z = sea + .05; if (i < 7) q.w = Math.max(q.w, w1 + (w0 - w1) * (1 - i / 7)); }); } M.at(-1).z = sea + .05; M.kind = 'main';
  bad += Math.max(0, Math.max(...M.map(q => q.h - q.z)) - 8) * .9 - Math.min(4, bridges) * 5 - all.length * 3; return { pts: M, width: half * 2, bridges, bad, sideOf: null, arms: [M, ...all], lobe, islands: between(all, top, h0) };
}
/** The ground between the outermost mouths: islands no road reaches. */
function between(all, top, h0) {
  const own = all.filter(a => a[0].x === top.x && a[0].y === top.y).map(a => [wrap(Math.atan2(a.at(-1).y - top.y, a.at(-1).x - top.x) - h0), a]).sort((a, b) => a[0] - b[0]), tip = a => { const e = a.at(-1), b = a.at(-4), l = Math.hypot(e.x - b.x, e.y - b.y) || 1; return { x: e.x + (e.x - b.x) / l * 160, y: e.y + (e.y - b.y) / l * 160 }; }, ring = [...own[0][1], tip(own[0][1]), tip(own.at(-1)[1]), ...own.at(-1)[1].slice(1).reverse()]; let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9; for (const q of ring) { x0 = Math.min(x0, q.x); x1 = Math.max(x1, q.x); y0 = Math.min(y0, q.y); y1 = Math.max(y1, q.y); }
  return (x, y) => { if (x < x0 || x > x1 || y < y0 || y > y1) return false; let odd = false; for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) { const p = ring[i], q = ring[j]; if (p.y > y !== q.y > y && x < (q.x - p.x) * (y - p.y) / (q.y - p.y) + p.x) odd = !odd; } return odd; };
}
