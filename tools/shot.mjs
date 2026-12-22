// Pictures of the app without opening a browser window, for checking scenery by eye.
//   node tools/shot.mjs "seed=q3&corners=16&world=country" out.png "gp.look(0, 0, 0, 200, 90, 1)" [out2.png "expression" ...]
// Serves this checkout's public folder on a free port, waits for the circuit, runs each expression in the page (it may return a
// promise; its value is printed), waits a moment, saves a picture. "-" as the file name runs the expression without a picture.
// SIZE=1200x800 sets the window, PANEL=1 keeps the side panel. Page errors are printed and make the exit code 1.
import { createServer } from 'node:http';
import { readFile, writeFile, mkdtemp, rm } from 'node:fs/promises';
import { existsSync, readdirSync } from 'node:fs';
import { spawn } from 'node:child_process';
import { homedir, tmpdir } from 'node:os';
import { join, normalize, extname } from 'node:path';

const root = new URL('../public/', import.meta.url).pathname, [query = '', ...jobs] = process.argv.slice(2), [W, H] = (process.env.SIZE || '1200x800').split('x').map(Number);
const TYPE = { '.js': 'text/javascript', '.css': 'text/css', '.html': 'text/html', '.json': 'application/json', '.woff2': 'font/woff2' };
const server = createServer(async (q, a) => { const p = normalize(decodeURIComponent(new URL(q.url, 'http://x').pathname)); try { const b = await readFile(join(root, p === '/' ? 'index.html' : p)); a.writeHead(200, { 'content-type': TYPE[extname(p)] || (p === '/' ? 'text/html' : 'application/octet-stream') }); a.end(b); } catch { a.writeHead(404); a.end(); } });
await new Promise(ok => server.listen(0, '127.0.0.1', ok));
const cache = join(homedir(), 'Library/Caches/ms-playwright'), found = existsSync(cache) ? readdirSync(cache).filter(d => d.startsWith('chromium_headless_shell')).sort().reverse().flatMap(d => readdirSync(join(cache, d)).map(s => join(cache, d, s, 'chrome-headless-shell'))) : [];
const exe = [process.env.CHROME, ...found, '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'].find(f => f && existsSync(f)); if (!exe) throw new Error('No Chrome found. Set CHROME to its path.');
const home = await mkdtemp(join(tmpdir(), 'shot-')), child = spawn(exe, ['--headless=new', '--remote-debugging-port=0', `--user-data-dir=${home}`, `--window-size=${W},${H}`, '--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist', '--hide-scrollbars', '--no-first-run', '--mute-audio', 'about:blank'], { stdio: ['ignore', 'ignore', 'pipe'] });
const wsUrl = await new Promise((ok, no) => { let s = ''; child.stderr.on('data', d => { s += d; const m = /ws:\/\/\S+/.exec(s); if (m) ok(m[0]); }); child.on('exit', () => no(new Error('Chrome stopped: ' + s.slice(-400)))); setTimeout(() => no(new Error('Chrome did not start')), 20000).unref(); });
const ws = new WebSocket(wsUrl); await new Promise((ok, no) => { ws.onopen = ok; ws.onerror = no; }); let id = 0, errors = 0; const wait = new Map();
ws.onmessage = e => { const m = JSON.parse(e.data); if (m.id) { const [ok, no] = wait.get(m.id); wait.delete(m.id); m.error ? no(new Error(m.error.message)) : ok(m.result); return; } if (m.method === 'Runtime.exceptionThrown') { errors++; console.error('page error:', m.params.exceptionDetails.exception?.description || m.params.exceptionDetails.text); } if (m.method === 'Runtime.consoleAPICalled' && m.params.type === 'error') { errors++; console.error('console error:', m.params.args.map(a => a.value ?? a.description).join(' ').slice(0, 1500)); } };
const send = (method, params = {}, sessionId) => new Promise((ok, no) => { wait.set(++id, [ok, no]); ws.send(JSON.stringify({ id, method, params, sessionId })); });
let code = 0; try {
  const { targetId } = await send('Target.createTarget', { url: 'about:blank' }), { sessionId: s } = await send('Target.attachToTarget', { targetId, flatten: true });
  await send('Runtime.enable', {}, s); await send('Page.enable', {}, s); await send('Emulation.setDeviceMetricsOverride', { width: W, height: H, deviceScaleFactor: 1, mobile: W < 600 }, s); await send('Emulation.setFocusEmulationEnabled', { enabled: true }, s);
  const run = async expression => { const q = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true }, s); if (q.exceptionDetails) throw new Error(q.exceptionDetails.exception?.description || q.exceptionDetails.text); return q.result.value; };
  await send('Page.navigate', { url: `http://127.0.0.1:${server.address().port}/?${query}` }, s);
  await run(`(async () => { for (let i = 0; i < 400 && !globalThis.gp?.circuit?.scenery; i++) await new Promise(r => setTimeout(r, 100)); if (!globalThis.gp?.circuit?.scenery) throw new Error('the circuit never appeared'); gp.controls.autoRotate = false; ${process.env.PANEL ? '' : "document.querySelector('#panel').style.display = 'none';"} await new Promise(r => setTimeout(r, 900)); })()`);
  for (let i = 0; i < jobs.length; i += 2) { const v = await run(`(async () => (${jobs[i + 1] || '0'}))()`); if (v !== undefined && v !== null) console.log(typeof v === 'string' ? v : JSON.stringify(v)); if (jobs[i] === '-') continue; await run('new Promise(r => setTimeout(r, 700))'); const { data } = await send('Page.captureScreenshot', { format: 'png' }, s); await writeFile(jobs[i], Buffer.from(data, 'base64')); console.log('saved', jobs[i]); }
} catch (e) { console.error(String(e.message || e)); code = 1; }
ws.close(); child.kill(); server.close(); await new Promise(r => setTimeout(r, 200)); await rm(home, { recursive: true, force: true }).catch(() => 0); await new Promise(r => process.stdout.write('', r)); process.exit(code || (errors ? 1 : 0));
