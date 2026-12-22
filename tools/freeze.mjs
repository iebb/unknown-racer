// Keeps the laps of the current generator for ever: copies generator.js, everything it imports and the corner database to
// public/gen/<VERSION>/ and notes their fingerprints in test/versions.json. The page builds links of older versions with these copies.
//   node tools/freeze.mjs
// The laps of a version that visitors have already seen must not change. --again replaces the copy: while a new version is still in the making,
// or when the generator has learned something links could not say before and every old lap is the same as ever (compare many of them first).
import { readFileSync, writeFileSync, mkdirSync, existsSync, rmSync } from 'node:fs';
import { createHash } from 'node:crypto';
const root = new URL('../public/', import.meta.url), read = f => readFileSync(new URL(f, root)), files = new Set(), todo = ['generator.js'];
while (todo.length) { const f = todo.pop(); if (files.has(f)) continue; files.add(f); for (const m of String(read(f)).matchAll(/(?:from|import)\s*\(?\s*'\.\/([\w-]+\.js)'/g)) todo.push(m[1]); } files.add('corners.json');
const { VERSION } = await import(new URL('generator.js', root)), to = new URL(`gen/${VERSION}/`, root), notes = new URL('../test/versions.json', import.meta.url), all = existsSync(notes) ? JSON.parse(readFileSync(notes)) : {};
if (existsSync(to)) { if (!process.argv.includes('--again')) { console.error(`Version ${VERSION} is frozen already. Raise VERSION in public/generator.js first.`); process.exit(1); } rmSync(to, { recursive: true }); }
mkdirSync(to, { recursive: true }); all[VERSION] = {};
for (const f of [...files].sort()) { const data = read(f); writeFileSync(new URL(f, to), data); all[VERSION][f] = createHash('sha256').update(data).digest('hex'); }
writeFileSync(notes, JSON.stringify(all, null, 1) + '\n'); console.log(`version ${VERSION}: ${[...files].join(', ')}`);
