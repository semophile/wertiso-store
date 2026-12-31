// Бот @wertisobot и база каталога. Витрина лежит на GitHub Pages, сюда покупатели не ходят.
import { rt } from './rt.js';
import { handle } from './update.js';
import { appApi } from './app.js';

const CORS = { 'access-control-allow-origin': 'https://semophile.github.io', 'access-control-allow-headers': 'content-type, x-init', 'access-control-allow-methods': 'POST', 'access-control-max-age': '86400', vary: 'Origin' };

const enc = new TextEncoder();
async function same(a, b) {
  if (!a || !b) return false;
  const [x, y] = await Promise.all([a, b].map((s) => crypto.subtle.digest('SHA-256', enc.encode(s))));
  return crypto.subtle.timingSafeEqual(x, y);
}

function bind(env) {
  const st = (q) => env.DB.prepare(q.text).bind(...q.params);
  rt.db = { all: async (q) => (await st(q).all()).results, get: (q) => st(q).first(), run: async (q) => ({ changes: (await st(q).run()).meta.changes }) };
  rt.admins = (env.ADMINS ?? '').split(',').map(Number).filter(Boolean);
  rt.api = async (method, params) => {
    const r = await (await fetch(`https://api.telegram.org/bot${env.BOT_TOKEN}/${method}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(params ?? {}) })).json();
    if (!r.ok) throw Object.assign(new Error(r.description), { description: r.description, code: r.error_code });
    return r.result;
  };
  rt.file = async (file_id) => {
    const f = await rt.api('getFile', { file_id }); const r = await fetch(`https://api.telegram.org/file/bot${env.BOT_TOKEN}/${f.file_path}`);
    if (!r.ok) throw new Error(`Файл: HTTP ${r.status}`); return new Uint8Array(await r.arrayBuffer());
  };
  // Админ мог ещё не открыть бота — это не ошибка
  rt.notify = async (text) => { for (const chat_id of rt.admins) await rt.api('sendMessage', { chat_id, text, disable_notification: true }).catch(() => {}); };
  rt.build = async () => {
    if (!env.GITHUB_TOKEN) return false;
    const r = await fetch(`https://api.github.com/repos/${env.REPO}/actions/workflows/deploy.yml/dispatches`, { method: 'POST', headers: { authorization: `Bearer ${env.GITHUB_TOKEN}`, accept: 'application/vnd.github+json', 'user-agent': 'wertiso-bot' }, body: JSON.stringify({ ref: 'main' }) });
    if (!r.ok) console.error('build', r.status, await r.text());
    return r.ok;
  };
}

export default {
  async fetch(req, env) {
    const path = new URL(req.url).pathname;
    if (path.startsWith('/app/')) {
      if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: CORS });
      if (req.method === 'POST') { bind(env); const [status, body] = await appApi(req, path, env.BOT_TOKEN); return Response.json(body, { status, headers: CORS }); }
    }
    if (req.method !== 'POST') return new Response('ok');
    if (path === '/tg') {
      if (!(await same(req.headers.get('x-telegram-bot-api-secret-token'), env.HOOK_SECRET))) return new Response(null, { status: 403 });
      bind(env);
      // Всегда 200: иначе Telegram будет бесконечно присылать апдейт, на котором случилась ошибка
      try { await handle(await req.json()); } catch (e) { console.error(e.stack ?? e); }
      return new Response('ok');
    }
    // Служебные вызовы сборки на GitHub Actions
    if (!(await same(req.headers.get('x-key'), env.SYNC_SECRET))) return new Response(null, { status: 403 });
    bind(env); const b = await req.json();
    try {
      if (path === '/sql') {
        const op = { all: async () => ({ rows: await rt.db.all(b.q) }), get: async () => ({ row: await rt.db.get(b.q) }), run: () => rt.db.run(b.q) }[b.mode];
        if (op) return Response.json(await op());
      }
      if (path === '/file') {
        const f = await rt.api('getFile', { file_id: b.file_id }); const r = await fetch(`https://api.telegram.org/file/bot${env.BOT_TOKEN}/${f.file_path}`);
        return new Response(r.body, { status: r.ok ? 200 : 502 });
      }
      if (path === '/ai') return Response.json({ out: await env.AI.run(b.model, b.input) });
      if (path === '/notify') { await rt.notify(String(b.text).slice(0, 3500)); return Response.json({ ok: true }); }
    } catch (e) { return Response.json({ error: String(e.message) }, { status: 500 }); }
    return new Response(null, { status: 404 });
  },
  async scheduled(_e, env, ctx) { bind(env); ctx.waitUntil(rt.build()); },
};
