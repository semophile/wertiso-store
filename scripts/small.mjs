// Лёгкие превью для мгновенного первого показа: public/p/<имя>.s.webp. Запускается перед каждой сборкой.
import fs from 'node:fs'; import sharp from 'sharp';
const D = 'public/p'; const all = fs.readdirSync(D); let n = 0, size = 0;
await Promise.all(all.filter((f) => f.endsWith('.jpg')).map(async (f) => { const out = `${D}/${f.slice(0, -4)}.s.webp`; if (!fs.existsSync(out)) { await sharp(`${D}/${f}`).resize({ width: 320 }).webp({ quality: 68, effort: 5, smartSubsample: true }).toFile(out); } n++; size += fs.statSync(out).size; }));
// Логотип шапки — те же контуры, что в заставке: вектор в несколько раз легче PNG и всегда чёткий
const sp = fs.readFileSync('src/generated/splash.html', 'utf8').replace(/<defs>[\s\S]*?<\/defs>/, '');
const d = [...sp.matchAll(/<path[^>]* d="([^"]+)"/g)].map((m) => m[1]); if (d.length !== 8) throw new Error(`Ожидалось 8 контуров логотипа, есть ${d.length}`);
fs.writeFileSync('src/generated/logo.svg', `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${sp.match(/viewBox="([^"]+)"/)[1]}" fill="#f4f6f7">${d.map((x) => `<path fill-rule="evenodd" d="${x}"/>`).join('')}</svg>`);
// Меч на снимке завален на 1,2° — выпрямляем. Фото уже приглушено, чтобы белый логотип читался и не нужен был фильтр в браузере
if (!fs.existsSync('src/generated/hero.webp')) await sharp(await sharp('brand/client/avatar-source.jpg').rotate(-1.19).toBuffer().then(async (b) => { const m = await sharp(b).metadata(); return sharp(b).extract({ left: Math.round((m.width - 612) / 2), top: Math.round((m.height - 612) / 2), width: 612, height: 612 }).toBuffer(); })).modulate({ brightness: 0.74, saturation: 0.85 }).linear(1.06, -4).webp({ quality: 84, effort: 6 }).toFile('src/generated/hero.webp');
console.log(`лёгких превью: ${n}, в среднем ${(size / n / 1024).toFixed(1)} КБ`);
