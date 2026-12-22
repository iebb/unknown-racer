// The car seen from above on the dashboard: a ring for the wear of each tyre, the tyres coloured by their temperature, and the
// wings and sides coloured by the damage they have taken. show(car) only touches what has changed.
const NS = 'http://www.w3.org/2000/svg', R = 20, ROUND = 2 * Math.PI * R, AT = [[-1, -34], [1, -34], [-1, 33], [1, 33]];      // front left, front right, rear left, rear right; the nose points up
const hsl = (h, s = 88, l = 56) => `hsl(${Math.round(h)} ${s}% ${l}%)`, mix = (x, a, b, u, v) => u + (v - u) * Math.max(0, Math.min(1, (x - a) / (b - a)));
/** Green while there is plenty left, amber around half, red when it is nearly gone. */
const wearHue = w => (w < .55 ? mix(w, .05, .55, 112, 42) : mix(w, .55, .9, 42, 4)), bentHue = d => (d < .02 ? 112 : mix(d, .02, .8, 52, 2)), heatHue = t => (t < .92 ? mix(t, .76, .9, 205, 112) : mix(t, 1.1, 1.36, 112, 2));

const PARTS = [      // the five parts of wear.js, drawn for the left; the right-hand ones are mirrored
  ['M-3 -61 L-23 -54 L-25 -43 L-19 -44 L-6 -50 L-3 -50 Z', 0], ['M-3 -61 L-23 -54 L-25 -43 L-19 -44 L-6 -50 L-3 -50 Z', 1],
  ['M-8 -13 L-15 -7 L-18 9 L-14 30 L-8 38 L-6 36 L-6 -6 Z', 0], ['M-8 -13 L-15 -7 L-18 9 L-14 30 L-8 38 L-6 36 L-6 -6 Z', 1],
  ['M-18 50 L18 50 L18 60 L-18 60 Z M-4 44 L4 44 L4 50 L-4 50 Z', 0]];

export function createDiagram(host) {
  const el = (tag, at, into = svg) => { const e = document.createElementNS(NS, tag); for (const k in at) e.setAttribute(k, at[k]); into.append(e); return e; };
  const svg = document.createElementNS(NS, 'svg'); svg.setAttribute('viewBox', '-106 -64 212 128'); svg.setAttribute('role', 'img'); host.append(svg);
  // nose, cockpit and engine cover stay neutral; suspension arms and dotted leaders join the wheels to their rings
  el('path', { d: 'M-2.5 -61 L2.5 -61 L5 -30 L7.5 -12 L6 -4 L6 40 L3 47 L-3 47 L-6 40 L-6 -4 L-7.5 -12 L-5 -30 Z', class: 'shell' }); el('path', { d: 'M-3.6 -10 Q0 -17 3.6 -10 L3 2 L-3 2 Z M0 6 L0 36', class: 'line' });
  const parts = PARTS.map(([d, flip]) => el('path', { d, class: 'part', ...(flip && { transform: 'scale(-1 1)' }) }));
  const wheels = AT.map(([s, y], i) => {
    const w = i < 2 ? 8 : 10.5, x = s * (i < 2 ? 23.5 : 23); el('path', { d: `M${s * 6} ${y - 4} L${x - s * w / 2} ${y - 1} M${s * 6} ${y + 5} L${x - s * w / 2} ${y + 1}`, class: 'line' }); el('path', { d: `M${s * 31} ${y} L${s * 58} ${y}`, class: 'leader' });
    const tyre = el('rect', { x: x - w / 2, y: y - 9, width: w, height: 18, rx: 2.4, class: 'part' }), g = el('g', { transform: `translate(${s * 82} ${y})` }); el('circle', { r: R + 2.4, class: 'well' }, g);
    const track = el('circle', { r: R, class: 'track' }, g), arc = el('circle', { r: R, class: 'arc', transform: 'rotate(-90)', 'stroke-dasharray': `0 ${ROUND}` }, g), text = el('text', { y: 5.6 }, g); return { tyre, track, arc, text };
  });
  const seen = new Map(), set = (e, k, v) => { let m = seen.get(e); if (!m) seen.set(e, m = {}); if (m[k] === v) return; m[k] = v; if (k === 'text') e.textContent = v; else if (k === 'color') e.style.color = v; else e.setAttribute(k, v); };
  return {
    show(car) {
      wheels.forEach((q, i) => { const w = car.tyres[i], c = hsl(wearHue(w)); set(q.text, 'text', `${Math.round(w * 100)}%`); set(q.arc, 'stroke-dasharray', `${(Math.max(w, .001) * ROUND).toFixed(1)} ${ROUND.toFixed(1)}`); set(q.arc, 'color', c); set(q.track, 'color', c); set(q.tyre, 'color', hsl(heatHue(car.temps[i]))); });
      parts.forEach((q, i) => set(q, 'color', hsl(bentHue(car.bent[i]))));
      set(svg, 'aria-label', `Tyre wear ${car.tyres.map(w => Math.round(w * 20) * 5).join(', ')} %${car.damage > .1 ? ', car damaged' : ''}`);
    }
  };
}
