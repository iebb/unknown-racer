// Runs both suites split over the machine's cores: node test/run.mjs [loops] [drives]
import { spawn } from 'node:child_process';
import { availableParallelism } from 'node:os';
import { fileURLToPath } from 'node:url';
const [loops, drives] = [+process.argv[2] || 100, +process.argv[3] || 60], cores = Math.max(1, availableParallelism() - 4), here = f => fileURLToPath(new URL(f, import.meta.url));
const jobs = [...Array.from({ length: Math.min(cores, 6) }, (_, i, a) => ['loops.mjs', loops, i, Math.min(cores, 6)]), ...Array.from({ length: Math.min(drives, cores * 2) }, (_, i) => ['drive.mjs', drives, i, Math.min(drives, cores * 2)])], t0 = Date.now(), sum = { 'loops.mjs': [0, 0], 'drive.mjs': [0, 0] }, notes = []; let failed = 0;
const one = async () => { while (jobs.length) { const job = jobs.shift(); await new Promise(done => { const p = spawn(process.execPath, [here(job[0]), ...job.slice(1).map(String)]); let out = ''; p.stdout.on('data', d => { out += d; }); p.stderr.on('data', d => { out += d; }); p.on('close', code => {
  const bad = out.split('\n').filter(l => /FAIL|Error|at .*\.js/.test(l)); if (code) { failed++; console.log(bad.slice(0, 6).join('\n') || out.slice(-600)); } const m = /(\d+) circuits/.exec(out); sum[job[0]][0] += m ? +m[1] : 0; sum[job[0]][1] += bad.length;
  const r = /simulated lap: ([\d.]+) to ([\d.]+)\nauto.*: ([\d.]+) to ([\d.]+)\nworld built in \d+ ms median, (\d+) max (\{[^}]*\})/.exec(out); if (r) notes.push(r); done(); }); }); } };
await Promise.all(Array.from({ length: cores }, one)); const span = k => `${Math.min(...notes.map(r => +r[k]))} to ${Math.max(...notes.map(r => +r[k + 1]))}`, styles = {}; for (const r of notes) for (const [k, v] of Object.entries(JSON.parse(r[6]))) styles[k] = (styles[k] || 0) + v;
for (const [k, [n, b]] of Object.entries(sum)) console.log(k.padEnd(10), n, 'circuits,', b, 'failures'); if (notes.length) console.log('robot lap / simulated', span(1), '| auto-drive', span(3), '| slowest world', Math.max(...notes.map(r => +r[5])), 'ms | pit lanes', JSON.stringify(styles));
console.log(`${((Date.now() - t0) / 1000).toFixed(0)} s on ${cores} cores`); process.exit(failed ? 1 : 0);
