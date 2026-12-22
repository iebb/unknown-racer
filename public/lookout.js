// What stands in the way of a camera: the height of the highest thing at every spot of a circuit, be it hill, house, tree, grandstand,
// bridge or crane. The graphics card finds it by looking at the finished model straight from above, so nothing that is drawn can be
// forgotten. A line of sight is free when it stays above that skyline; what lies under a bridge counts as hidden, as it is from most places.
//
//   const look = survey(renderer, model, c);      // some fifty milliseconds, once for a circuit
//   look.top(x, y), look.clear(ax, ay, az, bx, by, bz)
// plain(c) is the same from the plan of the world alone, for Node and for a browser that will not hand over the picture.

/** Both kinds of map answer the same questions. top(x, y) is the height in metres, cell how fine the map is. */
function answers(top, cell, box) {
  const inside = (x, y, m = 0) => x > box.x0 + m && x < box.x1 - m && y > box.y0 + m && y < box.y1 - m;
  return { top, cell, box, inside,
    /** Is there nothing between a and b? The last metres before b, the car, do not count, and `slack` metres of roof or leaf are forgiven. */
    clear(ax, ay, az, bx, by, bz, slack = .25, near = 2.5) {
      const dx = bx - ax, dy = by - ay, d = Math.hypot(dx, dy), m = Math.max(1, Math.ceil(d / cell)), end = 1 - near / Math.max(d, near + .01); for (let k = 1; k < m; k++) { const f = k / m; if (f > end) break; if (top(ax + dx * f, ay + dy * f) > az + (bz - az) * f + slack) return false; } return true;
    },
    /** Highest thing within r metres. */
    around(x, y, r) { let h = top(x, y); for (let k = 0; k < 8; k++) h = Math.max(h, top(x + Math.cos(k * Math.PI / 4) * r, y + Math.sin(k * Math.PI / 4) * r)); return h; } };
}
/** The gantry over the start line is a beam on two posts: cameras look through under it. */
function open(c, put) { const p = c.points[0]; for (let u = -3; u <= 3; u += .5) for (let o = -p.e - 1.5; o <= p.e + 1.5; o += .5) put(p.x + Math.cos(p.h) * u - Math.sin(p.h) * o, p.y + Math.sin(p.h) * u + Math.cos(p.h) * o, p.z + .3); }

export function plain(c) {
  const w = c.scenery, { box } = w, cell = 3, nx = Math.ceil((box.x1 - box.x0) / cell), ny = Math.ceil((box.y1 - box.y0) / cell), h = new Float32Array(nx * ny), at = (x, y) => Math.max(0, Math.min(ny - 1, Math.floor((y - box.y0) / cell))) * nx + Math.max(0, Math.min(nx - 1, Math.floor((x - box.x0) / cell)));
  const coarse = 4; for (let j = 0; j < ny; j += coarse) for (let i = 0; i < nx; i += coarse) { const z = w.height(box.x0 + i * cell, box.y0 + j * cell).z; for (let b = j; b < Math.min(ny, j + coarse); b++) h.fill(z, b * nx + i, b * nx + Math.min(nx, i + coarse)); }
  const raise = (b, half, deep, z) => { const co = Math.cos(b.rot || 0), si = Math.sin(b.rot || 0); for (let u = -half; u <= half; u += cell * .7) for (let v = -deep; v <= deep; v += cell * .7) { const k = at(b.x + co * u - si * v, b.y + si * u + co * v); h[k] = Math.max(h[k], z); } };
  for (const p of c.points) for (let o = -p.e - 2; o <= p.e + 2; o += 2) { const k = at(p.x - Math.sin(p.h) * o, p.y + Math.cos(p.h) * o); h[k] = p.tunnel ? Math.max(h[k], p.z + 8) : p.bridge ? Math.max(h[k], p.z) : p.z; }
  for (const b of w.lots || []) raise(b, b.w / 2, b.d / 2, b.top + b.h); for (const b of w.marks || []) raise(b, (b.R || b.w / 2 || 10), (b.R || b.d / 2 || 10), w.height(b.x, b.y).z + (b.tall || 15)); open(c, (x, y, z) => { h[at(x, y)] = z; }); return answers((x, y) => h[at(x, y)], cell, box);
}

export async function survey(renderer, model, c) {
  const THREE = await import('three'), { box } = c.scenery, W = box.x1 - box.x0, H = box.y1 - box.y0, most = Math.min(4096, renderer.capabilities.maxTextureSize), k = Math.min(most / Math.max(W, H), 2), w = Math.floor(W * k / 2) * 2, h = Math.floor(H * k / 2) * 2, lo = -60, hi = 440;
  // only what is solid: no glass, fences, halos or clouds, and no posts, which nobody minds in a picture
  const hidden = [], hide = o => { hidden.push(o); o.visible = false; }, size = new THREE.Vector3(); for (const o of [model.userData.far, ...(model.userData.route || [])]) if (o?.visible) hide(o);
  model.traverseVisible(o => { if (o.isPoints || o.isLine || o.isSprite) return hidden.push(o); if (!o.isMesh) return; if ([o.material].flat().every(m => m.transparent)) return hidden.push(o); if (!o.isInstancedMesh) return; o.geometry.boundingBox || o.geometry.computeBoundingBox(); o.geometry.boundingBox.getSize(size); if (Math.max(size.x, size.z) < .35) hidden.push(o); }); for (const o of hidden) o.visible = false;
  const mat = new THREE.ShaderMaterial({ side: THREE.DoubleSide, vertexShader: 'varying float vH; void main(){ vec4 p = vec4(position, 1.);\n#ifdef USE_INSTANCING\np = instanceMatrix * p;\n#endif\np = modelMatrix * p; vH = p.y; gl_Position = projectionMatrix * viewMatrix * p; }',
    fragmentShader: `varying float vH; void main(){ float h = clamp((vH - (${lo}.)) / ${hi - lo}., 0., 1.) * 65535., a = floor(h / 256.); gl_FragColor = vec4(a / 255., (h - a * 256.) / 255., 0., 1.); }` });
  const eye = new THREE.OrthographicCamera(-W / 2, W / 2, H / 2, -H / 2, 1, hi - lo + 20), scene = new THREE.Scene(), target = new THREE.WebGLRenderTarget(w, h, { magFilter: THREE.NearestFilter, minFilter: THREE.NearestFilter, generateMipmaps: false }), was = { target: renderer.getRenderTarget(), auto: renderer.shadowMap.autoUpdate, clear: renderer.getClearColor(new THREE.Color()), alpha: renderer.getClearAlpha() };
  eye.position.set((box.x0 + box.x1) / 2, hi + 10, -(box.y0 + box.y1) / 2); eye.up.set(0, 0, -1); eye.lookAt(eye.position.x, 0, eye.position.z); scene.overrideMaterial = mat; scene.children.push(model);      // the model stays where it hangs, this scene only borrows it
  const nx = w / 2, ny = h / 2, map = new Uint16Array(nx * ny); let some = 0;
  try {
    renderer.setRenderTarget(target); renderer.setClearColor(0, 1); renderer.clear(); renderer.render(scene, eye);
    // two by two points make a cell, and the highest of them counts
    const rows = 256, px = new Uint8Array(w * rows * 4); for (let y = 0; y < h; y += rows) { const n = Math.min(rows, h - y); renderer.readRenderTargetPixels(target, 0, y, w, n, px); for (let j = 0; j < n; j++) { const r = ((y + j) >> 1) * nx; for (let i = 0, o = j * w * 4; i < w; i++, o += 4) { const v = px[o] * 256 + px[o + 1], q = r + (i >> 1); if (v > map[q]) map[q] = v; some |= v; } } }
  } finally { renderer.setRenderTarget(was.target); renderer.setClearColor(was.clear, was.alpha); scene.children.length = 0; for (const o of hidden) o.visible = true; target.dispose(); mat.dispose(); }
  if (!some) return plain(c); const sx = nx / W, sy = ny / H, at = (x, y) => Math.max(0, Math.min(ny - 1, Math.floor((y - box.y0) * sy))) * nx + Math.max(0, Math.min(nx - 1, Math.floor((x - box.x0) * sx))), f = (hi - lo) / 65535;
  open(c, (x, y, z) => { map[at(x, y)] = (z - lo) / f; }); return answers((x, y) => map[at(x, y)] * f + lo, Math.max(W / nx, H / ny), box);
}

/** Catch fences hide nothing, but a race seen through wire mesh is no pleasure, and walls and rails are too thin for the map above.
 *  net(a, b) and rail(a, b) tell whether one of them is in the way between two points. */
export function fences(c) {
  const cell = 1.5, nets = new Map(), rails = new Map(), key = (x, y) => Math.floor(x / cell) * 131072 + Math.floor(y / cell), raise = (map, k, z) => map.set(k, Math.max(map.get(k) ?? -1e9, z)), P = c.points, n = P.length; for (let i = 0; i < n; i++) for (const s of [1, -1]) {
    const p = P[i], q = P[(i + 1) % n], lane = o => o.pit && !o.pit.home && Math.sign(o.pit.off) === s ? o.pit.b : 0, pit = lane(p) && lane(q), a = pit ? lane(p) : s > 0 ? p.wl : p.wr, b = pit ? lane(q) : s > 0 ? q.wl : q.wr; if (!a || !b || p.tunnel) continue; const net = pit || !p.bridge && (p.place === 'oval' || p.place === 'city' || p.piece === 0);      // the lane to the pits has its own
    for (let f = 0; f < 1; f += .2) { const o = s * (a + (b - a) * f + .25), x = p.x + (q.x - p.x) * f, y = p.y + (q.y - p.y) * f, k = key(x - Math.sin(p.h) * o, y + Math.cos(p.h) * o); raise(rails, k, p.z + 1.15); if (net) raise(nets, k, p.z + 4.6); } }
  const through = map => (ax, ay, az, bx, by, bz) => { const d = Math.hypot(bx - ax, by - ay), m = Math.ceil(d / .7); for (let k = 1; k < m; k++) { const f = k / m, z = map.get(key(ax + (bx - ax) * f, ay + (by - ay) * f)); if (z !== undefined && z > az + (bz - az) * f) return true; } return false; }; return { net: through(nets), rail: through(rails) };
}
/** The banner over the start line, its lights and its two posts: does it hide b from a? */
export function behindBanner(c, ax, ay, az, bx, by, bz) { const p = c.points[0], co = Math.cos(p.h), si = Math.sin(p.h), ua = (ax - p.x) * co + (ay - p.y) * si, ub = (bx - p.x) * co + (by - p.y) * si; if (ua * ub >= 0) return false; const f = ua / (ua - ub), z = az + (bz - az) * f - p.z, l = Math.abs(-(ax + (bx - ax) * f - p.x) * si + (ay + (by - ay) * f - p.y) * co); return z > 5.8 && z < 11.6 && l < p.e + 3.4 || z > 0 && z < 11.6 && Math.abs(l - p.e - 2.6) < .9; }
