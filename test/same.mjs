// A link must build the same circuit and the same world in every browser. Builds each one here and in headless Chrome and compares
// fingerprints of the lap, the width, the racing line, the streets, the buildings, the landmarks and the rivers.
// node test/same.mjs [circuits]
import { readFileSync } from 'node:fs';
import { execFile } from 'node:child_process';
const N = +process.argv[2] || 30, at = new URL('../', import.meta.url);
const body = `const h = l => { const f = new Float64Array(1), u = new Uint32Array(f.buffer); let v = 7; for (const x of l) { f[0] = x; v = (Math.imul(v, 31) + u[0]) >>> 0; v = (Math.imul(v, 31) + u[1]) >>> 0; } return v.toString(16); }, out = [];
for (let i = 0; i < N; i++) { const o = { seed: 'same' + i, corners: [8, 2, 14, 24, 11, 40, 5, 9, 18, 32][i % 10], world: ['mixed', 'street', 'semi', 'country', 'airport', 'street'][i % 6], land: ['any', 'river', 'coast', 'bay', 'islands', 'alpine'][Math.floor(i / 6) % 6] }, c = generate(db, o), w = buildWorld(c), P = c.points;
out.push([i, o.world, o.land, c.name, 'lap', h(P.flatMap(p => [p.x, p.y, p.z, p.h])), 'width', h(P.flatMap(p => [p.e, p.wl, p.wr])), 'line', h(P.map(p => p.line)), 'streets', h(w.streets.flatMap(s => s.pts.flatMap(q => [q[0], q[1]]))), 'houses', w.lots.length, h(w.lots.flatMap(b => [b.x, b.y, b.w, b.h || 0])), 'marks', h(w.marks.flatMap(b => [b.x, b.y, b.rot])), 'water', h((w.river ? w.river.arms.flat() : []).flatMap(q => [q.x, q.y, q.z, q.w]))].join(' ')); }`;
const here = async () => { const { prepare, generate } = await import('../public/generator.js'), { buildWorld } = await import('../public/world.js'), db = prepare(JSON.parse(readFileSync(new URL('public/corners.json', at)))); return new Function('N', 'db', 'generate', 'buildWorld', body + ' return out;')(N, db, generate, buildWorld); };
const there = () => new Promise((ok, no) => execFile(process.execPath, [new URL('tools/shot.mjs', at).pathname, 'seed=same&corners=8', '-', `(async () => { const { prepare, generate } = await import('/generator.js'), { buildWorld } = await import('/world.js'), db = prepare(await (await fetch('/corners.json')).json()), N = ${N}; ${body} return out.join('\\n'); })()`], { maxBuffer: 1e8 }, (e, a, b) => (e ? no(new Error(b || e.message)) : ok(a.trim().split('\n')))));
const [a, b] = await Promise.all([here(), there()]); let bad = 0; a.forEach((v, i) => { if (v !== b[i]) { bad++; console.log('FAIL differs\n  node   ' + v + '\n  chrome ' + b[i]); } });
console.log(`same.mjs  ${a.length} circuits built here and in Chrome, ${bad} different`); process.exit(bad ? 1 : 0);
