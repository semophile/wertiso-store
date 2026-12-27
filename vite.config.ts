import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { defineConfig, type Plugin } from 'vite';
import preact from '@preact/preset-vite';

// SDK Telegram раздаём со своего хоста: без лишнего домена аппка стартует быстрее.
// Обновить копию: curl https://telegram.org/js/telegram-web-app.js -o vendor/telegram-web-app.js
const sdk = readFileSync('vendor/telegram-web-app.js');
const sdkFile = `assets/tg-${createHash('sha256').update(sdk).digest('hex').slice(0, 8)}.js`;

const BASE = '/wertiso-store/';
const shell = (): Plugin => ({
  name: 'shell',
  apply: 'build',
  buildStart() { this.emitFile({ type: 'asset', fileName: sdkFile, source: sdk }); },
  transformIndexHtml: {
    order: 'post',
    handler(html, ctx) {
      // Стили внутри HTML: экран загрузки рисуется с первого байта, без отдельного запроса
      const css = Object.values(ctx.bundle ?? {}).filter((f) => f.type === 'asset' && f.fileName.endsWith('.css'));
      const text = css.map((f) => (f.type === 'asset' ? String(f.source) : '')).join('');
      return html
        .replace(/<link rel="stylesheet"[^>]*>/g, '')
        .replace('</head>', () => `<style>${text}</style></head>`)
        .replace('<!--sdk-->', `<script defer src="${BASE}${sdkFile}"></script>`)
        .replace('<!--splash-->', () => readFileSync('src/generated/splash.html', 'utf8'));
    },
  },
});
export default defineConfig({ base: BASE, plugins: [preact(), shell()], build: { outDir: 'dist', target: 'es2020', assetsInlineLimit: 0, modulePreload: { polyfill: false } } });
