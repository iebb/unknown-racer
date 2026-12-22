// Links, seeds, saved circuits and presets, without a browser. node test/library.mjs
import { readFileSync } from 'node:fs';
import { prepare, generate, VERSION, CORNERS } from '../public/generator.js';
import { read, write, typed, daily, tidy, suits, moves, moveText, WORLDS, LANDS, TIMES } from '../public/link.js';
import { createLibrary, outline, describe, PRESETS } from '../public/library.js';
let n = 0, bad = 0; const ok = (v, what) => { n++; if (!v) { bad++; console.log('FAIL', what); } }, eq = (a, b, what) => ok(JSON.stringify(a) === JSON.stringify(b), `${what}: ${JSON.stringify(a)} is not ${JSON.stringify(b)}`);
const shelf = (room = 1e9) => { const m = new Map(); return { m, get: k => m.get(k) ?? null, set: (k, v) => { if (v.length <= room) m.set(k, v); } }; };

// a link says everything, whatever is in it
for (const world of WORLDS) for (const land of LANDS) for (const time of TIMES) for (const v of [1, 7]) { const o = tidy({ v, seed: 'Ä b&c=1?#%+', corners: 3 + n % 48, world, land, time }); eq(read(write(o)), o, 'link and back'); ok(o.land === (suits(land, world) ? land : 'any'), `${land} with ${world}`); }
eq(read('?seed=q3&corners=16&world=country'), { v: 1, seed: 'q3', corners: 16, world: 'country', land: 'any', time: 'any', move: '' }, 'a link without a version'); eq(write(read('?seed=q3&corners=16&world=country')), '?seed=q3&corners=16&world=country', 'the first version stays out of the link');
eq(read('?seed=a&world=desert').land, 'desert', 'an old link'); eq(read('?seed=a&world=mountain').land, 'alpine', 'a very old link'); eq(read('?corners=999&world=<b>&land=x&time=7&v=-3'), { v: 1, seed: '', corners: 14, world: 'mixed', land: 'any', time: 'any', move: '' }, 'nonsense');
const now = tidy({ v: 1, seed: 'old', corners: 20, world: 'street', land: 'marina', time: 'night' }); eq(typed('  monza ', now), { ...now, v: VERSION, seed: 'monza' }, 'a typed seed'); eq(typed('https://unknown.ieb.app/?seed=zz&corners=5&world=airport&v=1#top', now), { v: 1, seed: 'zz', corners: 5, world: 'airport', land: 'any', time: 'any', move: '' }, 'a pasted link'); eq(typed('what?', now).seed, 'what?', 'a question mark');
eq(daily(new Date('2027-01-02T23:59:00Z')), daily(new Date('2027-01-02T00:00:00Z')), 'one circuit a day'); { const c = new Set(); for (let d = 0; d < 400; d++) { const o = daily(new Date(Date.UTC(2027, 0, 1 + d))); ok(o.corners >= 8 && o.corners <= 24, 'corners of the day'); c.add(o.corners); } ok(c.size === 17, 'every number of corners comes up'); }

// corners that were dragged elsewhere travel with the link; nothing else gets in that way
{ const o = tidy({ seed: 'm', corners: 12, move: '7.-30.60_3.120.-45' }); eq(o.move, '3.120.-45_7.-30.60', 'in lap order'); eq(read(write(o)), o, 'moved corners and back'); ok(write(o).endsWith('&move=3.120.-45_7.-30.60'), 'readable in the link'); eq(moves(o.move), [[3, 120, -45], [7, -30, 60]], 'as numbers'); eq(moves(''), [], 'none'); eq(moveText([[2, 0, 0], [5, .2, -.4], [4, 10.4, 3]]), '4.10.3', 'a corner that is back home is no move');
  for (const k of ['x', '3.1', '3.1.2_', '3.1e3.2', '99.10.10', '0.10.10', '13.10.10', '3.9999.1', '3.1.1&seed=q', '<b>', '3.0.0', '3.1.1_'.repeat(900) + '3.1.1']) eq(tidy({ seed: 'm', corners: 12, move: k }).move, '', 'refuses ' + k.slice(0, 20)); eq(typed('other', o).move, '', 'another seed starts afresh'); eq(tidy({ move: [3, 1, 2] }).move, '', 'not a text'); }

// options that are not given count as the usual ones; the same seed gives the same lap
const db = prepare(JSON.parse(readFileSync(new URL('../public/corners.json', import.meta.url)))), lap = o => { const c = generate(db, o); return c && [c.name, c.length, c.lap, ...c.points.slice(0, 40).flatMap(p => [p.x, p.y, p.z])]; };
eq(lap({ seed: 'k0', world: undefined, land: undefined, corners: undefined }), lap({ seed: 'k0' }), 'undefined options'); eq(lap({ seed: 'k0' }), lap({ seed: 'k0', corners: 14, world: 'mixed', land: 'any' }), 'the usual options');

// keeping, letting go, by day and by night, a full storage
const s = shelf(), lib = createLibrary(s), c = generate(db, now); eq(lib.toggle(c, now), 'saved', 'save'); ok(lib.has(now) && lib.has({ ...now, time: 'day' }) && !lib.has({ ...now, corners: 21 }) && !lib.has({ ...now, move: '3.40.10' }), 'has'); ok(describe({ ...now, move: '3.40.10' }).includes('own route'), 'says that it is an own route'); const kept = lib.circuits()[0]; eq([kept.name, kept.seed, kept.length], [c.name, 'old', Math.round(c.length)], 'entry'); ok(kept.shape.length > 100 && kept.shape.length <= 400 && kept.shape.every(v => Number.isInteger(v) && v >= 0 && v <= 100), 'drawing');
eq(lib.toggle(c, { ...now, time: 'any' }), 'removed', 'let go'); eq(lib.circuits().length, 0, 'empty'); eq(createLibrary(shelf(5)).toggle(c, now), null, 'no room');
for (const k of ['null', '{', '7', '{"a":1}', '[null,1,"x",{"name":"no seed"}]']) { s.set('circuits', k); s.set('presets', k); eq([lib.circuits().length, lib.presets().length], [0, k.includes('no seed') ? 1 : 0], 'broken storage ' + k); } s.m.clear();

// files: there and back, twice, and hostile ones
for (let i = 0; i < 5; i++) lib.add({ ...now, seed: 's' + i, name: 'C' + i, length: 5000, shape: [1, 2, 3, 4] }); lib.addPreset({ ...now, name: 'Mine' }); ok(!lib.addPreset({ ...now, name: '  ' }), 'a preset needs a name'); eq(lib.presets()[0].seed, '', 'a preset has no seed'); lib.addPreset({ ...now, move: '3.40.10', name: 'Moved' }); eq(lib.presets()[1].move, '', 'nor moved corners'); lib.dropPreset({ name: 'Moved' });
const file = lib.pack(), other = createLibrary(shelf()); eq(other.unpack(file), { circuits: 5, presets: 1 }, 'first time'); eq(other.unpack(file), { circuits: 0, presets: 0 }, 'second time'); eq(other.circuits(), lib.circuits(), 'the same circuits');
for (const k of ['', '[]', '{"circuits":[]}', 'PNG']) { let e = null; try { other.unpack(k); } catch (x) { e = x; } ok(e, 'refuses ' + k); }
other.unpack(JSON.stringify({ format: 'unknown-racer', circuits: [{ seed: 'x', name: '<img src=x onerror=alert(1)>'.repeat(9), corners: 1e9, length: 'NaN', shape: ['"/><script>', -5, 1e9, null] }, 5, null], presets: 'x' })); { const q = other.circuits().find(k => k.seed === 'x'); ok(q.name.length <= 60 && q.corners === 14 && q.length === 0 && q.shape.every(v => v === 0), 'nothing on trust'); }
{ const many = createLibrary(shelf()); let e = null; try { many.unpack(JSON.stringify({ format: 'unknown-racer', circuits: Array.from({ length: 500 }, (_, i) => ({ seed: 'm' + i })) })); many.unpack(JSON.stringify({ format: 'unknown-racer', circuits: [{ seed: 'one more' }] })); } catch (x) { e = x; } ok(e && many.circuits().length === 500, 'says when it is full'); }

// every preset builds what it says
for (const p of PRESETS) { ok(p.corners >= CORNERS[0] && p.corners <= CORNERS[1] && suits(p.land, p.world) && !p.seed && describe(p), p.name); let made = 0; for (let i = 0; i < 3; i++) { const q = generate(db, { ...p, seed: 'preset' + i }); if (q && q.pieces.filter(k => k.type === 'bend').length) made++; } eq(made, 3, `circuits for ${p.name}`); }
ok(outline([{ x: 0, y: 0 }, { x: 0, y: 0 }]).every(Number.isFinite), 'a drawing of nothing'); console.log(`library.mjs  ${n} checks, ${bad} failed`); process.exit(bad ? 1 : 0);
