// The land under the minimap: water, fields, town, hills, streets and buildings, painted in square tiles as the car comes near them.
// A tile takes several milliseconds, so each frame only does a few rows; the ones closest to the car come first.
const SIZE = 192, CELL = 4, N = SIZE / CELL, PX = 192;      // metres per tile, metres per ground sample, samples and picture points per tile
const WATER = [122, 184, 214], DEEP = [98, 164, 200], LAND = [208, 224, 186], TOWN = [226, 223, 212], BANK = [232, 222, 188];

export function createMinimap(c) {
  const w = c.scenery, tiles = new Map(), key = (a, b) => `${a},${b}`; let job = null;

  // roads, tracks and roofs as outlines in map metres, sorted into the tiles they touch
  const over = new Map(), add = (x0, y0, x1, y1, item) => { for (let a = Math.floor(x0 / SIZE); a <= Math.floor(x1 / SIZE); a++) for (let b = Math.floor(y0 / SIZE); b <= Math.floor(y1 / SIZE); b++) { const k = key(a, b); over.has(k) ? over.get(k).push(item) : over.set(k, [item]); } };
  const way = (pts, width, color, layer, dash) => { for (let i = 0; i < pts.length - 1; i += 12) { const q = pts.slice(i, i + 13).map(p => (Array.isArray(p) ? p : [p.x, p.y])), path = new Path2D(); q.forEach(([x, y], j) => path[j ? 'lineTo' : 'moveTo'](x, -y)); const xs = q.map(p => p[0]), ys = q.map(p => p[1]); add(Math.min(...xs) - 12, Math.min(...ys) - 12, Math.max(...xs) + 12, Math.max(...ys) + 12, { path, width, color, layer, dash }); } };
  const block = (b, color) => { const co = Math.cos(b.rot), si = Math.sin(b.rot), path = new Path2D(), r = Math.hypot(b.w, b.d) / 2; [[1, 1], [-1, 1], [-1, -1], [1, -1]].forEach(([u, v], j) => { const x = b.x + co * u * b.w / 2 - si * v * b.d / 2, y = b.y + si * u * b.w / 2 + co * v * b.d / 2; path[j ? 'lineTo' : 'moveTo'](x, -y); }); path.closePath(); add(b.x - r, b.y - r, b.x + r, b.y + r, { path, color, layer: 3 }); };
  if (w.airfield) { way(w.airfield.loop, 15, '#d3d5cc', 0); if (w.airfield.apron) block(w.airfield.apron, '#d3d5cc'); }
  for (const q of w.runways || []) way([[q.x - Math.cos(q.h) * q.len / 2, q.y - Math.sin(q.h) * q.len / 2], [q.x + Math.cos(q.h) * q.len / 2, q.y + Math.sin(q.h) * q.len / 2]], q.w, '#c9ccc4', 0);
  for (const st of [...(w.streets || []), ...(w.roads || [])]) { way(st.pts, (st.w || 9) + 4, '#cfcbbd', 1); way(st.pts, st.w || 9, '#ffffff', 2); }
  for (const d of w.decks || []) way(d.pts, d.ramp ? 7 : d.w || 9, '#ffffff', 4);
  for (const v of w.villages || []) for (const b of v.lots) block(b, '#c6c1b2');
  for (const b of w.lots || []) block(b, '#c6c1b2'); for (const b of w.marks || []) block(b, '#b9b39f');
  if (w.park) { const K = w.park, lake = K.rides.find(b => b.kind === 'lake'); for (const b of K.rides) if (!w.marks.includes(b)) block(b, b.kind === 'parking' ? '#cfcbbd' : b === lake ? '#7ab8d6' : '#e3b9c9'); for (const q of K.paths) way(q, 4.6, '#f2e3b8', 2); if (K.road) way(K.road, 6, '#ffffff', 2); for (const [line, color] of [[K.coaster, '#d9553f'], [K.mono, '#6f8fd0']]) if (line) way([...line.pts, line.pts[0]], 3.4, color, 4); for (const l of K.bridges) way([l.a, l.b], 4.6, '#f2e3b8', 4); }
  if (w.karting) { const K = w.karting; block(K.plot, '#c9d8a4'); way(K.road, 6, '#ffffff', 2); way([...K.line, K.line[0]], 9, '#6b7376', 4); }
  const net = w.network || { rails: [], roads: [], decks: [] }, hue = n => '#' + n.toString(16).padStart(6, '0'); for (const l of net.roads) way(l.pts, 15, '#f0d08a', 5); for (const d of net.decks) way(d.pts, 6, '#f0d08a', 5); for (const l of net.rails) way(l.pts, 4.5, '#6f7b78', 6, [9, 6]);
  for (const l of w.transit?.lines || []) if (l.pts) way(l.pts, l.kind === 'tram' ? 2.6 : 3.4, hue(l.color), l.kind === 'tram' ? 3 : 7);

  const wet = g => Math.min(w.sea !== null && w.sea !== undefined ? g.z - w.sea : 9, w.river ? (g.water - w.river.width / 2) * .6 : 9);      // below 0 is water; metres above it otherwise
  function start(a, b) { const el = document.createElement('canvas'); el.width = el.height = PX; return { a, b, el, row: 0, img: new ImageData(N + 1, N + 1), old: null, k: key(a, b) }; }
  /** One row of ground samples: colour by what is there, shade by the slope as if the sun stood in the north-west. */
  function row(t) {
    const y = (t.b + 1) * SIZE - t.row * CELL, z = new Float32Array(N + 2), d = t.img.data;
    for (let i = 0; i <= N; i++) {
      const x = t.a * SIZE + i * CELL, g = w.height(x, y), s = wet(g); z[i] = g.z; let q;
      if (s < 0) { const f = Math.min(1, -s / 9); q = WATER.map((v, k) => v + (DEEP[k] - v) * f); }
      else { q = s < 1.6 && w.sea !== null ? BANK : w.isCity?.(x, y) ? TOWN : LAND; const e = i ? z[i] - z[i - 1] : 0, n = t.old ? t.old[i] - z[i] : 0, m = 1 + Math.max(-.2, Math.min(.12, (e - n) * .05)) - Math.min(.12, Math.max(0, g.z) * .0012); q = q.map(v => v * m); }
      const o = (t.row * (N + 1) + i) * 4; d[o] = q[0]; d[o + 1] = q[1]; d[o + 2] = q[2]; d[o + 3] = 255;
    }
    t.old = z; return ++t.row > N;
  }
  function finish(t) {
    const small = document.createElement('canvas'); small.width = small.height = N + 1; small.getContext('2d').putImageData(t.img, 0, 0);
    const g = t.el.getContext('2d'), k = PX / SIZE; g.imageSmoothingQuality = 'high'; g.drawImage(small, .5, .5, N, N, 0, 0, PX, PX);
    g.setTransform(k, 0, 0, k, -t.a * SIZE * k, (t.b + 1) * SIZE * k); g.lineJoin = g.lineCap = 'round';
    for (const o of (over.get(t.k) || []).sort((p, q) => p.layer - q.layer)) { if (o.width) { g.lineCap = o.dash ? 'butt' : 'round'; g.setLineDash(o.dash || []); g.lineWidth = o.width; g.strokeStyle = o.color; g.stroke(o.path); } else { g.fillStyle = o.color; g.fill(o.path); } }
    t.img = t.old = null; t.done = true;
  }

  return {
    /** Draws the land into g, whose transform maps (x, -y) in metres to the canvas. `reach` is the visible radius in metres, `ms` the time to spend on new tiles. */
    draw(g, x, y, reach, ms = 3) {
      const near = []; for (let a = Math.floor((x - reach) / SIZE); a <= Math.floor((x + reach) / SIZE); a++) for (let b = Math.floor((y - reach) / SIZE); b <= Math.floor((y + reach) / SIZE); b++) near.push([a, b]);
      const t0 = performance.now(); while (performance.now() - t0 < ms) {
        if (!job) { let best = null, bd = Infinity; for (const [a, b] of near) { if (tiles.has(key(a, b))) continue; const d = Math.hypot((a + .5) * SIZE - x, (b + .5) * SIZE - y); if (d < bd) { bd = d; best = [a, b]; } } if (!best) break; job = start(...best); }
        if (row(job)) { finish(job); tiles.set(job.k, job); job = null; }
      }
      for (const [a, b] of near) { const t = tiles.get(key(a, b)); if (t) g.drawImage(t.el, a * SIZE - .3, -(b + 1) * SIZE - .3, SIZE + .6, SIZE + .6); }
    },
  };
}
