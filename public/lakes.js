// Still water shaped by the lap: a lake in the middle of it, as at Albert Park, or a river that flows round both sides of the island
// the circuit stands on, as in Montréal. Returns how far a place is out in the water (negative on land), or null when there is no room.
import { Exact as Math, sq } from './exact.js';

const G = 14, TAU = Math.PI * 2;
export function planLake({ P, box, kind, r, roomy, spot = null, note = () => 0 }) {
  const nx = Math.ceil((box.x1 - box.x0) / G) + 2, ny = Math.ceil((box.y1 - box.y0) / G) + 2, n = P.length, f = new Float32Array(nx * ny), D = new Float32Array(nx * ny), within = new Uint8Array(nx * ny), p0 = r() * TAU, p1 = r() * TAU;
  const inside = (x, y) => { let odd = false; for (let i = 0, j = n - 2; i < n; j = i, i += 2) { const p = P[i], q = P[j]; if (p.y > y !== q.y > y && x < (q.x - p.x) * (y - p.y) / (q.y - p.y) + p.x) odd = !odd; } return odd; };
  const wave = (x, y) => 9 * Math.sin(x * .012 + p0) * Math.cos(y * .0135 + p1) + 5 * Math.sin((x - y) * .027 + p0);
  for (let j = 0, k = 0; j < ny; j++) for (let i = 0; i < nx; i++, k++) { const x = box.x0 + i * G, y = box.y0 + j * G; let d2 = 1e18; for (let q = 0; q < n; q += 2) { const p = P[q], a = sq(p.x - x) + sq(p.y - y); if (a < d2) d2 = a; } let d = Math.sqrt(d2); for (let q = 0; q < n; q += 4) { const p = P[q]; if (p.pit) d = Math.min(d, Math.hypot(p.x - x, p.y - y) - p.pit.edge + 16); } D[k] = d; within[k] = inside(x, y) ? 1 : 0; }
  const xy = k => [box.x0 + (k % nx) * G, box.y0 + Math.floor(k / nx) * G];
  if (kind === 'isle') { const skirt = 78 + r() * 34, W = 120 + r() * 60; for (let k = 0; k < f.length; k++) { const [x, y] = xy(k), w = wave(x, y); f[k] = within[k] ? -90 : Math.min(D[k] - skirt - w, skirt + W + w * .8 - D[k]); } }
  else {
    const gap = (roomy ? 88 : 46) + r() * 22; for (let k = 0; k < f.length; k++) f[k] = within[k] ? Math.min(60, D[k] - gap + wave(...xy(k)) * .6) : -60;
    // one lake, the biggest there is room for; where the lap leaves none in the middle it lies beside the road instead
    const seen = new Uint8Array(f.length); let most = []; for (let s = 0; s < f.length; s++) { if (seen[s] || f[s] <= 0) continue; const todo = [s], own = []; seen[s] = 1; while (todo.length) { const k = todo.pop(); own.push(k); for (const q of [k - 1, k + 1, k - nx, k + nx]) if (q >= 0 && q < f.length && !seen[q] && f[q] > 0) { seen[q] = 1; todo.push(q); } } if (own.length > most.length) most = own; }
    if (most.length * G * G > 14000) { const keep = new Set(most); for (let k = 0; k < f.length; k++) if (f[k] > 0 && !keep.has(k)) f[k] = -20; }
    else { let best = null; for (let k = 0; k < f.length; k++) { if (within[k]) continue; const [x, y] = xy(k), v = Math.min(D[k] - 44, x - box.x0 + 30, box.x1 - x + 30, y - box.y0 + 30, box.y1 - y + 30); if (!best || v > best.v) best = { v, x, y }; if (spot && v > 60 && Math.hypot(x - spot.x, y - spot.y) < G * .75) { best = { v, x, y }; break; } } if (!best || best.v < 60) return null; note({ x: best.x, y: best.y }); const R = Math.min(best.v - 14, 185); for (let k = 0; k < f.length; k++) { const [x, y] = xy(k); f[k] = Math.max(-60, Math.min(R - Math.hypot(x - best.x, y - best.y) + wave(x, y), D[k] - 40)); } }
  }
  for (let t = 0; t < 3; t++) { const g = f.slice(); for (let j = 1; j < ny - 1; j++) for (let i = 1; i < nx - 1; i++) { const k = j * nx + i; f[k] = (4 * g[k] + g[k - 1] + g[k + 1] + g[k - nx] + g[k + nx]) / 8; } }
  return (x, y) => { const u = Math.max(0, Math.min(nx - 1.001, (x - box.x0) / G)), v = Math.max(0, Math.min(ny - 1.001, (y - box.y0) / G)), i = Math.floor(u), j = Math.floor(v), s = u - i, t = v - j, k = j * nx + i; return (f[k] * (1 - s) + f[k + 1] * s) * (1 - t) + (f[k + nx] * (1 - s) + f[k + nx + 1] * s) * t; };
}
