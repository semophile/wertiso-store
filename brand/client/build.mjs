// Логотип клиента (logo-source.webp): чистим ореол, режем на буквы, собираем PNG для шапки и слои для заставки.
import fs from 'node:fs'; import sharp from 'sharp'; import potrace from 'potrace';
const SRC = 'brand/client/logo-source.webp', INK = [244, 246, 247];
const { data, info: { width: W, height: H } } = await sharp(SRC).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
const mask = Buffer.alloc(W * H);
for (let i = 0; i < W * H; i++) { const t = Math.min(1, Math.max(0, (data[i * 4 + 3] - 80) / 110)); mask[i] = Math.round(255 * t * t * (3 - 2 * t)); }
// Отдельные соринки: оставляем только крупные связные пятна
const seen = new Uint8Array(W * H);
for (let s = 0; s < W * H; s++) {
  if (seen[s] || mask[s] < 8) continue; const q = [s]; seen[s] = 1;
  for (let k = 0; k < q.length; k++) { const p = q[k], x = p % W; for (const n of [p - W, p + W, x ? p - 1 : -1, x < W - 1 ? p + 1 : -1]) if (n >= 0 && n < W * H && !seen[n] && mask[n] >= 8) { seen[n] = 1; q.push(n); } }
  if (q.length < 900) for (const p of q) mask[p] = 0;
}
let x0 = W, x1 = 0, y0 = H, y1 = 0; const col = new Int32Array(W);
for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (mask[y * W + x] > 100) { col[x]++; x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
const runs = []; for (let x = x0, st = -1; x <= x1 + 1; x++) { if (col[x] > 0 && st < 0) st = x; if (!(col[x] > 0) && st >= 0) { runs.push([st, x]); st = -1; } }
console.log('рамка', x0, y0, x1, y1, 'буквы', JSON.stringify(runs)); if (runs.length !== 7) throw new Error('Ожидалось 7 знаков');
const P = 8, B = { left: x0 - P, top: y0 - P, width: x1 - x0 + 2 * P, height: y1 - y0 + 2 * P };
const rgba = Buffer.alloc(W * H * 4); for (let i = 0; i < W * H; i++) { rgba.set(INK, i * 4); rgba[i * 4 + 3] = mask[i]; }
const full = await sharp(rgba, { raw: { width: W, height: H, channels: 4 } }).extract(B).png().toBuffer();
await sharp(full).toFile('brand/client/logo-clean.png');
await sharp(full).resize(1080).png({ compressionLevel: 9, palette: true, colours: 48 }).toFile('public/brand/logo.png');
const trace = async ([a, b]) => {
  const g = Buffer.alloc(W * H, 255); for (let y = 0; y < H; y++) for (let x = a; x < b; x++) g[y * W + x] = 255 - mask[y * W + x];
  const png = await sharp(g, { raw: { width: W, height: H, channels: 1 } }).png().toBuffer();
  const d = await new Promise((ok, no) => potrace.trace(png, { threshold: 128, turdSize: 60, optTolerance: 0.6 }, (e, svg) => (e ? no(e) : ok(svg.match(/ d="([^"]+)"/)[1]))));
  return d.replace(/(\d+\.\d)\d+/g, '$1').replace(/\s+/g, ' ');
};
const d = await Promise.all(runs.map(trace)); const NAMES = ['w', 'e', 'r', 't', 'i', 's', 'o'], DIST = [2, 1, 0, 0, 0, 1, 2];
const sx = (runs[3][0] + runs[3][1]) / 2, tip = Math.max(...[...Array(H).keys()].filter((y) => mask[y * W + Math.round(sx)] > 100));
// Акут над s — отдельный контур, падает последним
const parts = d[5].split(/(?=M)/); const yOf = (s) => { const n = s.match(/-?\d+(\.\d+)?/g).map(Number).filter((_, i) => i % 2); return Math.max(...n); };
const acute = parts.filter((s) => yOf(s) < y0 + 160).join(''), ess = parts.filter((s) => yOf(s) >= y0 + 160).join('');
const letters = NAMES.map((n, i) => (n === 't' ? '' : `<path class="lt" style="--s:${i < 3 ? 1 : -1};--n:${DIST[i]}" fill-rule="evenodd" d="${n === 's' ? ess : d[i]}"/>`)).join('');
const snow = Array.from({ length: 18 }, (_, i) => { const a = Math.PI * (1.06 + 0.88 * i / 17), r = 120 + ((i * 73) % 5) * 46; return `<circle r="${4 + ((i * 37) % 4) * 2}" style="--x:${Math.round(Math.cos(a) * r * 1.6)}px;--y:${Math.round(Math.sin(a) * r * 0.75)}px;--d:${(i * 29) % 90}ms"/>`; }).join('');
const ink = `rgb(${INK})`;
fs.writeFileSync('src/generated/splash.html', `<svg id="sp-logo" viewBox="${B.left} ${B.top} ${B.width} ${B.height}" fill="${ink}" aria-hidden="true"><defs><clipPath id="sc"><path d="${d[3]}"/></clipPath><linearGradient id="gl" x2="0" y2="1"><stop stop-color="#7d8a94" stop-opacity="0"/><stop offset=".5" stop-color="#7d8a94"/><stop offset="1" stop-color="#7d8a94" stop-opacity="0"/></linearGradient></defs>${letters}<g class="ac"><path d="${acute}"/></g><g class="sn" transform="translate(${sx} ${tip})">${snow}</g><g class="sw"><g class="sh" style="transform-origin:${sx}px ${tip}px"><path d="${d[3]}" fill-rule="evenodd"/><g clip-path="url(#sc)"><rect class="gl" x="${runs[3][0] - 20}" y="${y0 - 160}" width="${runs[3][1] - runs[3][0] + 40}" height="130" fill="url(#gl)"/></g></g></g></svg>`);
const on = (w, h, lw, out) => sharp(full).resize(lw).png().toBuffer().then((l) => sharp({ create: { width: w, height: h, channels: 3, background: '#0a0a0a' } }).composite([{ input: l, gravity: 'centre' }]).jpeg({ quality: 94, chromaSubsampling: '4:4:4' }).toFile(out));
const cut = await sharp(rgba, { raw: { width: W, height: H, channels: 4 } }).extract({ left: runs[3][0] - 4, top: y0, width: runs[3][1] - runs[3][0] + 8, height: tip - y0 + 8 }).png().toBuffer();
await Promise.all([on(1280, 520, 900, 'public/brand/banner.jpg'), on(640, 640, 540, 'brand/client/avatar.jpg'), sharp(cut).resize({ width: 60, height: 60, fit: 'contain', background: '#0a0a0a' }).flatten({ background: '#0a0a0a' }).png().toFile('public/brand/icon.png'), on(1400, 480, 1300, 'shots/logo-new.jpg')]);
const svg = fs.readFileSync('src/generated/splash.html', 'utf8').replace('<svg ', '<svg xmlns="http://www.w3.org/2000/svg" width="1300" ').replace(/<g class="sn"[\s\S]*?<\/g>/, '').replace(/<rect class="gl"[^>]*>/, '');
await sharp({ create: { width: 1400, height: 480, channels: 3, background: '#0a0a0a' } }).composite([{ input: Buffer.from(svg), gravity: 'centre' }]).jpeg().toFile('shots/logo-trace.jpg');
console.log('слои', fs.statSync('src/generated/splash.html').size, 'png', fs.statSync('public/brand/logo.png').size, 'пропорция', (B.width / B.height).toFixed(2), 'центр меча', ((sx - B.left) / B.width).toFixed(3));
