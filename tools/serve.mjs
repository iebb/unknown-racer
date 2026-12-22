// The app on this machine: node tools/serve.mjs [port]. Like the real host it answers an address without a file, /street/12/monza, with the page.
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { join, normalize, extname } from 'node:path';

const TYPE = { '.js': 'text/javascript', '.css': 'text/css', '.html': 'text/html; charset=utf-8', '.json': 'application/json', '.woff2': 'font/woff2', '.svg': 'image/svg+xml', '.png': 'image/png' };
/** A server for the public folder; listen() is up to the caller. */
export const site = root => createServer(async (q, a) => {
  let p = '/'; try { p = normalize(decodeURIComponent(new URL(q.url, 'http://x').pathname)); } catch { /* an address that is no address gets the page */ }
  const send = async (f, type) => { const b = await readFile(join(root, f)); a.writeHead(200, { 'content-type': type || 'application/octet-stream', 'cache-control': 'no-cache' }); a.end(b); };
  try { if (p === '/') throw 0; await send(p, TYPE[extname(p)]); } catch { try { if (TYPE[extname(p)] && p !== '/') throw 0; await send('index.html', TYPE['.html']); } catch { a.writeHead(404); a.end(); } }
});
if (process.argv[1] === new URL(import.meta.url).pathname) { const port = +process.argv[2] || 4173; site(new URL('../public/', import.meta.url).pathname).listen(port, () => console.log(`http://localhost:${port}`)); }
