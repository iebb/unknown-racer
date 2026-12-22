// Films the whole website being used, in 104 seconds with music: places, making a racetrack, day and night, a race, a pit stop, the replay.
//   node tools/showcase.mjs films/showcase.mp4
// Every scene runs in a Chrome of its own, eight at a time, with a clock that moves one picture at a time (tools/showcase-page.js). The
// pictures go to ffmpeg, which has to be installed. ONLY=edit,look makes just those scenes, FPS=60 SIZE=1920x1080 set the film, CRF=21 its
// quality, POOL=8 how many scenes at a time. SHEET=1 also saves two pictures a second of each scene as one sheet beside the film.
// SECS=20 and MORE='{"from":40}' give the scenes another length and other wishes, for trying things out.
import { site } from './serve.mjs';
import { score } from './showcase-music.mjs';
import { mkdtemp, rm, mkdir, writeFile } from 'node:fs/promises';
import { existsSync, readdirSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { spawn } from 'node:child_process';
import { homedir, tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';

const BAY = '/semi/20/33wb5b/bay', EDITED = '/semi/20/33wb5b/bay/night/2.60.-100_18a.7.144.290';      // before the route is edited in the film, and after
const tour = (address, from, text, small, more) => ['tour', address, 2, 1, { from, text, small, ...more }];
const FILM = [      // name, address, seconds, how loud the music is, and what else the scene wants to know: the music has a beat every half second and every cut falls on one
  ['opening', '/country/12/grand1113/alpine', 12, .6],
  tour('/street/14/6227e3/harbour', .565, 'A harbour city', '', { up: 70, turn: .5 }), tour('/street/14/vegas/strip/night', .94, 'A city of neon', '', { back: 60, up: 12, turn: .1, spin: .04 }), tour('/mixed/12/tourd/islands', .672, 'Islands and bridges', '', { up: 40 }), tour('/country/9/b40b56/autumn', .76, 'Autumn woods'),
  tour('/airport/9/f0351e/coast', .553, 'An old airfield'), tour('/country/12/tourq/alpine', .765, 'High mountains'), tour('/mixed/14/tourj/bay/night', .5, 'A funfair at night'), tour('/country/12/touri/tropics', .19, 'The tropics'),
  ['fresh', '/mixed/14/7588pd', 6, .8], ['place', '/mixed/14/33wb5b', 8, .75], ['corners', '/semi/14/33wb5b/bay', 6, .8], ['edit', BAY, 14, .85], ['look', EDITED.replace('/night', ''), 8, .7],
  ['menu', EDITED, 3, .8], ['start', EDITED, 5, 1], ['race', EDITED, 4, 1, { luck: 2 }], ['pit', EDITED, 4, 1], ['replay', '/country/9/b40b56/autumn', 8, 1, { race: { laps: 3, rivals: 11, level: 'normal', stops: 'auto', trouble: 'off', seed: 'film' }, from: 24 }], ['share', EDITED, 10, .8],
];
FILM.forEach((s, i) => { s.key = `${String(i).padStart(2, '0')}-${s[0]}`; });
const E = process.env, out = resolve(process.argv[2] || 'showcase.mp4'), fps = +E.FPS || 60, [W, H] = (E.SIZE || '1920x1080').split('x').map(Number), only = E.ONLY?.split(','), list = FILM.filter(s => !only || only.includes(s[0]) || only.includes(s.key)), work = await mkdtemp(join(tmpdir(), 'showcase-'));
await mkdir(dirname(out), { recursive: true }); const server = site(new URL('../public/', import.meta.url).pathname); await new Promise(ok => server.listen(0, '127.0.0.1', ok)); const base = `http://127.0.0.1:${server.address().port}`, page = await readFile(new URL('./showcase-page.js', import.meta.url), 'utf8');
const cache = join(homedir(), 'Library/Caches/ms-playwright'), found = existsSync(cache) ? readdirSync(cache).filter(d => d.startsWith('chromium_headless_shell')).sort().reverse().flatMap(d => readdirSync(join(cache, d)).map(s => join(cache, d, s, 'chrome-headless-shell'))) : [];
const exe = [E.CHROME, ...found, '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'].find(f => f && existsSync(f)); if (!exe) throw new Error('No Chrome found. Set CHROME to its path.');
const ff = args => { const p = spawn('ffmpeg', ['-y', '-loglevel', 'error', ...args], { stdio: ['pipe', 'inherit', 'inherit'] }); p.done = new Promise((ok, no) => { p.on('error', no); p.on('exit', c => (c ? no(new Error('ffmpeg stopped')) : ok())); }); p.stdin.on('error', () => 0); return p; };

async function film({ key, 0: name, 1: address, 2: seconds, 4: more = {} }) {
  seconds = +E.SECS || seconds;
  const home = await mkdtemp(join(work, `${key}-`)), child = spawn(exe, ['--headless=new', '--remote-debugging-port=0', `--user-data-dir=${home}`, '--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist', '--hide-scrollbars', '--no-first-run', '--mute-audio', 'about:blank'], { stdio: ['ignore', 'ignore', 'pipe'] }), marks = [];
  try {
    const wsUrl = await new Promise((ok, no) => { let s = ''; child.stderr.on('data', d => { s += d; const m = /ws:\/\/\S+/.exec(s); if (m) ok(m[0]); }); child.on('exit', () => no(new Error('Chrome stopped: ' + s.slice(-400)))); setTimeout(() => no(new Error('Chrome did not start')), 20000).unref(); });
    const ws = new WebSocket(wsUrl), waiting = new Map(); let id = 0; await new Promise((ok, no) => { ws.onopen = ok; ws.onerror = no; });
    ws.onmessage = e => { const m = JSON.parse(e.data); if (m.id) { const [ok, no] = waiting.get(m.id); waiting.delete(m.id); m.error ? no(new Error(m.error.message)) : ok(m.result); } else if (m.method === 'Runtime.exceptionThrown') { process.exitCode = 1; console.error(key, 'page error:', m.params.exceptionDetails.exception?.description || m.params.exceptionDetails.text); } };
    const send = (method, params = {}, sessionId) => new Promise((ok, no) => { waiting.set(++id, [ok, no]); ws.send(JSON.stringify({ id, method, params, sessionId })); }), { targetId } = await send('Target.createTarget', { url: 'about:blank' }), { sessionId: s } = await send('Target.attachToTarget', { targetId, flatten: true });
    await send('Runtime.enable', {}, s); await send('Page.enable', {}, s); await send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 720, deviceScaleFactor: W / 1280, mobile: false }, s); await send('Emulation.setFocusEmulationEnabled', { enabled: true }, s); await send('Page.addScriptToEvaluateOnNewDocument', { source: page }, s);
    const run = async expression => { const q = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true }, s); if (q.exceptionDetails) throw new Error(`${key}: ${q.exceptionDetails.exception?.description || q.exceptionDetails.text}`); return q.result.value; };
    await send('Page.navigate', { url: base + address }, s); await run(`(async () => { for (let i = 0; i < 400 && !globalThis.gp?.circuit?.scenery; i++) await new Promise(r => setTimeout(r, 100)); if (!gp.circuit?.scenery) throw new Error('the circuit never appeared'); await new Promise(r => setTimeout(r, 1500)); gp.controls.autoRotate = false; await __show.begin(${JSON.stringify(name)}, ${JSON.stringify({ ...more, ...JSON.parse(E.MORE || '{}') })}); })()`);
    const to = ff(['-f', 'image2pipe', '-framerate', String(fps), '-c:v', 'mjpeg', '-i', '-', '-an', '-c:v', 'libx264', '-preset', 'medium', '-crf', E.CRF || '21', '-pix_fmt', 'yuv420p', '-color_range', 'tv', join(work, `${key}.mp4`)]), need = Math.round(seconds * fps); let n = 0, over = false;
    for (let guard = 0; n < need && guard < 30000; guard++) {
      const r = await run(`__show.tick(${1000 / fps})`); if (typeof r.over === 'string') throw new Error(`${key}: ${r.over}`); if (r.rolling) { for (const m of r.marks) marks.push({ what: m, at: n / fps }); if (r.over && !over) { over = true; console.log(`${key}: done after ${(n / fps).toFixed(2)} of ${seconds} s`); } const { data } = await send('Page.captureScreenshot', { format: 'jpeg', quality: 95, optimizeForSpeed: true }, s); n++; if (!to.stdin.write(Buffer.from(data, 'base64'))) await new Promise(ok => to.stdin.once('drain', ok)); }
      for (const q of r.input) await send('Input.dispatchMouseEvent', q, s);
    }
    if (!over) console.log(`${key}: still busy after ${seconds} s`); console.log(`${key}: ${await run('location.pathname')}`); to.stdin.end(); await to.done; ws.close(); if (E.SHEET) await ff(['-i', join(work, `${key}.mp4`), '-vf', 'fps=2,scale=640:-1,tile=4x6', '-frames:v', '1', `${out.replace(/\.mp4$/, '')}-${key}.jpg`]).done; return marks;
  } finally { child.kill(); }
}
const t0 = Date.now(); try {
  const all = new Map(), queue = [...list].sort((a, b) => b[2] - a[2]), marks = []; let at = 0; await Promise.all(Array.from({ length: +E.POOL || 8 }, async () => { while (queue.length) { const s = queue.shift(); all.set(s, await film(s)); } }));
  const cuts = list.map(s => { for (const m of all.get(s)) marks.push({ what: m.what, at: at + m.at }); const c = { name: s[0], at, sec: s[2], loud: s[3] }; at += c.sec; return c; });
  await writeFile(join(work, 'list.txt'), list.map(s => `file '${join(work, `${s.key}.mp4`)}'`).join('\n')); await writeFile(join(work, 'music.wav'), score(at, cuts, marks));
  await ff(['-f', 'concat', '-safe', '0', '-i', join(work, 'list.txt'), '-i', join(work, 'music.wav'), '-c:v', 'copy', '-c:a', 'aac', '-b:a', '192k', '-shortest', '-movflags', '+faststart', out]).done; console.log(`${out}: ${at} s, made in ${Math.round((Date.now() - t0) / 1000)} s`);
} catch (e) { console.error(String(e.stack || e)); process.exitCode = 1; } finally { server.close(); await new Promise(r => setTimeout(r, 300)); await rm(work, { recursive: true, force: true }).catch(() => 0); process.exit(); }
