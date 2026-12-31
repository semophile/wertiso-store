// Раздаёт dist так же, как GitHub Pages: http://127.0.0.1:4180/wertiso-store/
import http from 'node:http'; import fs from 'node:fs'; import path from 'node:path'; import { gzipSync } from 'node:zlib'; import { fileURLToPath } from 'node:url';
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../dist'), BASE = '/wertiso-store/', port = Number(process.argv[2] ?? 4180);
const types = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.json': 'application/json', '.png': 'image/png', '.jpg': 'image/jpeg', '.webp': 'image/webp', '.woff2': 'font/woff2', '.m4a': 'audio/mp4' };
http.createServer((req, res) => {
  const p = new URL(req.url, 'http://x').pathname;
  if (!p.startsWith(BASE)) return res.writeHead(302, { location: BASE }).end();
  let f = path.join(root, p.slice(BASE.length) || 'index.html');
  if (!f.startsWith(root) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) return res.writeHead(404).end();
  const ext = path.extname(f), body = fs.readFileSync(f), gz = ['.html', '.js', '.json'].includes(ext);
  const rg = req.headers.range?.match(/bytes=(\d+)-(\d*)/); // звук телефоны запрашивают частями, как и на GitHub Pages
  if (rg) { const a = +rg[1], z = rg[2] ? Math.min(+rg[2], body.length - 1) : body.length - 1; return res.writeHead(206, { 'content-type': types[ext], 'content-range': `bytes ${a}-${z}/${body.length}`, 'accept-ranges': 'bytes', 'content-length': z - a + 1 }).end(body.subarray(a, z + 1)); }
  res.writeHead(200, { 'content-type': types[ext] ?? 'application/octet-stream', 'cache-control': 'max-age=600', ...(gz ? { 'content-encoding': 'gzip' } : {}) }).end(gz ? gzipSync(body) : body);
}).listen(port, '127.0.0.1', () => console.log(`http://127.0.0.1:${port}${BASE}`));
