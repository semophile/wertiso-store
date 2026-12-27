import { readFileSync } from 'node:fs';
import { defineConfig, type Plugin } from 'vite';
import preact from '@preact/preset-vite';

// Страница собирается в один файл: код, стили, SDK Telegram и каталог приходят одним запросом.
// Через VPN каждый лишний запрос стоит до полусекунды, поэтому цепочки «HTML → скрипт → данные» здесь нет.
// Обновить SDK: curl https://telegram.org/js/telegram-web-app.js -o vendor/telegram-web-app.js
const BASE = '/wertiso-store/';
const safe = (js: string) => js.replace(/<\/(script)/gi, '<\\/$1').replace(/<!--/g, '<\\!--');
type Cat = { items: { x?: 1; ph: { b: string }[] }[] };
const shell = (): Plugin => ({
  name: 'shell',
  apply: 'build',
  transformIndexHtml: {
    order: 'post',
    handler(html, ctx) {
      const files = Object.values(ctx.bundle ?? {});
      const css = files.map((f) => (f.type === 'asset' && f.fileName.endsWith('.css') ? String(f.source) : '')).join('');
      const js = files.map((f) => (f.type === 'chunk' && f.isEntry ? f.code : '')).join('');
      const raw = readFileSync('public/catalog.json', 'utf8'), cat = JSON.parse(raw) as Cat;
      // При повторных входах фото отдаёт service worker, предзагрузка тогда только мешает
      const first = `<script>if(!(navigator.serviceWorker||{}).controller)${JSON.stringify(cat.items.filter((i) => !i.x).slice(0, 6).map((i) => `${BASE}p/${i.ph[0].b}.s.webp`))}.forEach(function(u){var l=document.createElement('link');l.rel='preload';l.as='image';l.fetchPriority='high';l.href=u;document.head.appendChild(l)})</script>`;
      const inline = `<script>${safe(readFileSync('vendor/telegram-web-app.js', 'utf8'))}</script><script>window.__cat=${raw.replace(/</g, '\\u003c')}</script><script type="module">${safe(js)}</script>`;
      return html
        .replace(/<link rel="stylesheet"[^>]*>/g, '').replace(/<script type="module"[^>]*src=[^>]*><\/script>/, '')
        .replace('</head>', () => `<style>${css}</style></head>`)
        .replace('<!--first-->', () => first).replace('<!--sdk-->', () => inline)
        .replace('<!--splash-->', () => readFileSync('src/generated/splash.html', 'utf8'));
    },
  },
});
export default defineConfig({ base: BASE, plugins: [preact(), shell()], build: { outDir: 'dist', target: 'es2020', assetsInlineLimit: 0, modulePreload: { polyfill: false } } });
