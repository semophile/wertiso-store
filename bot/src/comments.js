// Замеры и дополнительные фото из комментариев продавца под постами основного канала.
import { rt, sql } from './rt.js';
import { all, first, run, now } from './util.js';
import { MAIN_CHANNEL } from './config.js';
import { getSettings } from './settings.js';
import { parsePost } from './parse.js';
import { decode, download, norm, parsePage } from './sync.js';
import { savePhoto } from './ingest.js';

const MODEL = '@cf/google/gemma-4-26b-a4b-it';
const NUM = '(\\d{2,3}(?:[.,]\\d)?(?:\\s*[-–/]\\s*\\d{2,3}(?:[.,]\\d)?)?)';
const W = '(?<![а-яёa-z])', E = '(?![а-яёa-z])';
// Порядок важен: длинные слова раньше однобуквенных сокращений
const LABELS = [['Полупояс', 'пп|полупояс|пояс|талия'], ['Грудь', 'грудь|груди|пог|г'], ['Плечи', 'плечи|плеч'], ['Рукав', 'рукава|рукав|р'], ['Длина', 'длина|длинна|дл|д'], ['Выход', 'выход|выхлд|вых|низ|в'], ['Бёдра', 'бедра|бёдра'], ['Посадка', 'посадка'], ['Стелька', 'стелька|по стельке']];
const ORDER = LABELS.map((l) => l[0]);
const BARE = { bottoms: ['Полупояс', 'Длина', 'Выход'], shorts: ['Полупояс', 'Длина', 'Выход'], outer: ['Грудь', 'Длина', 'Рукав'], tops: ['Грудь', 'Длина', 'Рукав'], tees: ['Грудь', 'Длина', 'Рукав'] };
const show = (m) => ORDER.filter((k) => m[k]).map((k) => `${k}: ${m[k]}`).join('\n');

/** Замеры из текста по правилам. '' — если это не замеры или уверенности нет. */
export function parseMeasures(text, cat = '') {
  const m = {}; const lines = String(text).toLowerCase().split('\n').map((l) => l.trim()).filter(Boolean);
  const bare = lines.every((l) => new RegExp(`^${NUM}$`).test(l)) && lines.length === 3 ? BARE[cat] : null;
  if (bare) { bare.forEach((k, i) => { m[k] = lines[i]; }); return show(m); }
  for (const l of lines) {
    const h = l.match(/(?:на\s+)?рост\w*\s*(\d{3}\s*[-–]\s*\d{3})/); if (h) { m.Рост = h[1].replace(/\s/g, ''); continue; }
    if (/₽|руб|\$|ставк|обмен/.test(l)) continue;
    const s = l.replace(/сзади|спереди|от горла/g, (x) => (x === 'от горла' ? '' : ' '));
    for (const [k, re] of LABELS) { if (m[k]) continue; const f = s.match(new RegExp(`${W}(?:${re})\\s*[:-]?\\s*${NUM}`)) ?? s.match(new RegExp(`${NUM}\\s*(?:см\\s*)?(?:${re})${E}`)); if (f) { m[k] = f[1].replace(/\s/g, '').replace('/', '–').replace('-', '–'); break; } }
  }
  if (Object.keys(m).filter((k) => k !== 'Рост').length < 2) return '';
  return show(m) + (m.Рост ? `\nНа рост: ${m.Рост.replace('-', '–')}` : '');
}

const answer = (r) => { const t = r?.response ?? r?.choices?.[0]?.message?.content ?? r; if (t && typeof t === 'object') return t; const j = String(t ?? '').match(/\{[\s\S]*\}/); try { return j ? JSON.parse(j[0]) : null; } catch { return null; } };
/** Нестандартный текст разбирает нейронка. Любое число, которого в тексте нет, отбрасываем вместе с ответом. */
export async function aiMeasures(text, title) {
  if (!rt.ai || (String(text).match(/\d{2,3}/g) ?? []).length < 1 || /₽|руб|\$|ставк|обмен|есть$/i.test(text)) return '';
  const r = answer(await rt.ai(MODEL, { max_tokens: 1200, temperature: 0, messages: [{ role: 'user', content: `Продавец одежды написал комментарий под вещью «${title}»:\n"""${String(text).slice(0, 500)}"""\nЕсли это замеры САМОЙ вещи в сантиметрах, верни JSON {"measures":{"Название замера":"число"}}. Допустимые названия: ${ORDER.join(', ')}. Рост и вес человека, цены, годы, размеры S/M/L — не замеры. Если замеров нет, верни {"measures":{}}. Только JSON.` }] }));
  const m = {}; for (const [k, v] of Object.entries(r?.measures ?? {})) { const n = String(v).trim(); if (!ORDER.includes(k) || !/^\d{1,3}([.,]\d)?(\s*[-–/]\s*\d{1,3}([.,]\d)?)?$/.test(n) || !n.match(/\d+/g).every((d) => String(text).includes(d))) return ''; m[k] = n; }
  return show(m);
}
const b64 = (u) => `data:image/jpeg;base64,${Buffer.from(u).toString('base64')}`;
/** Та ли вещь на фото из комментария. Нет ответа — считаем, что не уверены. */
export async function aiSame(main, extra, title, note) {
  if (!rt.ai) return null;
  const r = answer(await rt.ai(MODEL, { max_tokens: 1500, temperature: 0, messages: [{ role: 'user', content: [{ type: 'text', text: `Первое фото — вещь из объявления «${title}». Второе фото продавец прислал в комментарии${note ? ` с текстом «${note.slice(0, 200)}»` : ''}. На втором фото та же самая вещь (целиком, на человеке, деталь, бирка, дефект или замер)? Верни только JSON {"same":true|false}.` }, { type: 'image_url', image_url: { url: b64(main) } }, { type: 'image_url', image_url: { url: b64(extra) } }] }] }));
  return typeof r?.same === 'boolean' ? r.same : null;
}

export function parseComments(html, seller) {
  const out = [];
  for (const p of html.split('js-widget_message_wrap"').slice(1)) {
    const id = Number(p.match(/data-post-id="(\d+)"/)?.[1]), who = p.match(/tgme_widget_message_author_name" href="https:\/\/t\.me\/([A-Za-z0-9_]+)"/)?.[1]; if (!id || who?.toLowerCase() !== seller.toLowerCase()) continue;
    const body = p.replace(/<div class="tgme_widget_message_reply_template[\s\S]*?<\/div>\s*<div class="tgme_widget_message_metatext[\s\S]*?<\/div>\s*<\/div>/, '');
    out.push({ id, text: decode(body.match(/js-message_text[^>]*>([\s\S]*?)<\/div>/)?.[1] ?? ''), photos: [...body.matchAll(/<a class="tgme_widget_message_photo_wrap[^>]*>/g)].map((m) => ({ url: m[0].match(/url\('([^']+)'\)/)?.[1], id: Number(m[0].match(/\/(\d+)\?/)?.[1]) || id })).filter((x) => x.url) });
  }
  return out;
}

/** load(photo) → байты фото вещи, hash(bytes) → отпечаток, far(a, b) → насколько картинки разные. */
export async function readComments({ get = rt.fetch, load, hash, far, pages = 5, budget = 150_000 } = {}) {
  const from = Date.now(), late = () => Date.now() - from > budget; // остальное разберём в следующую сборку
  const set = await getSettings(), stat = { posts: 0, measures: [], photos: [], skipped: 0 }; if (!set.comments) return { off: true };
  const posts = []; let before = 0;
  for (let i = 0; i < pages; i++) { const r = await get(`https://t.me/s/${MAIN_CHANNEL}${before ? `?before=${before}` : ''}`); if (!r.ok) break; const page = parsePage(await r.text()); if (!page.length) break; posts.push(...page); before = Math.min(...page.map((p) => p.id)); if (before <= 1) break; }
  posts.sort((a, b) => b.id - a.id);
  const goods = await all(sql`SELECT p.id, p.title, p.size, p.meas, p.meas_by, c.k AS cat FROM products p LEFT JOIN cats c ON c.id = p.cat_id WHERE p.status = 'live'`), done = new Set((await all(sql`SELECT msg FROM notes`)).map((r) => r.msg));
  for (const g of goods) {
    if (late()) { stat.more = true; break; }
    const post = posts.find((p) => { const x = parsePost(p.text); return !x.sold && x.title && norm(x.title) === norm(g.title) && (!x.size || !g.size || norm(x.size) === norm(g.size)); });
    if (!post || (now() - post.at > 21 * 86400)) continue;
    const res = await get(`https://t.me/${MAIN_CHANNEL}/${post.id}?embed=1&discussion=1&comments_limit=50`); if (!res.ok) continue; stat.posts++;
    let have = null, main = null, count = 0;
    // Продавец сам загрузил детали (часто кадрирует и поворачивает) — его набор не дополняем, чтобы не было повторов
    const own = Number((await first(sql`SELECT count(*) AS c FROM photos WHERE product_id = ${g.id} AND uniq NOT LIKE 'k:%'`)).c) >= 3;
    for (const c of parseComments(await res.text(), set.manager)) {
      if (c.text && !done.has(`t:${c.id}`)) {
        let m = parseMeasures(c.text, g.cat), ok = true; if (!m) try { m = await aiMeasures(c.text, g.title); } catch (e) { ok = false; console.warn('нейронка, текст:', e.message); }
        if (m && g.meas_by !== 'hand' && m !== g.meas) { await run(sql`UPDATE products SET meas = ${m}, meas_by = 'auto', upd = ${now()} WHERE id = ${g.id} AND meas_by != 'hand'`); g.meas = m; stat.measures.push(g.title); }
        if (ok) await run(sql`INSERT OR IGNORE INTO notes(msg, product_id, at) VALUES(${`t:${c.id}`}, ${g.id}, ${now()})`);
      }
      for (const ph of c.photos) {
        if (own || done.has(`p:${ph.id}`) || late()) continue;
        try {
          if (!have) { have = []; const rows = await all(sql`SELECT id, b FROM photos WHERE product_id = ${g.id} ORDER BY ord, id`); for (const r of rows) { const u = await load(r); if (!u) continue; main ??= u; have.push(await hash(u)); } count = rows.length; }
          const bytes = await download(ph.url, get), h = await hash(bytes); let add = main && count < 12 && !have.some((x) => far(x, h) <= 9);
          if (add) { const same = await aiSame(main, bytes, g.title, c.text); if (same === null) throw new Error('нет ответа'); add = same; }
          if (add) { const o = await first(sql`SELECT coalesce(max(ord), 0) + 1 AS o FROM photos WHERE product_id = ${g.id}`); await savePhoto(g.id, o.o, `k:${ph.id}`, bytes); have.push(h); count++; stat.photos.push(g.title); } else stat.skipped++;
          await run(sql`INSERT OR IGNORE INTO notes(msg, product_id, at) VALUES(${`p:${ph.id}`}, ${g.id}, ${now()})`);
        } catch (e) { console.warn('фото из комментария:', g.title, e.message); } // попробуем в следующий раз
      }
    }
  }
  const n = (a) => [...new Set(a)].map((t) => `· ${t}${a.filter((x) => x === t).length > 1 ? ` (${a.filter((x) => x === t).length})` : ''}`).join('\n');
  if (stat.measures.length || stat.photos.length) await rt.notify(`Взял из комментариев:${stat.measures.length ? `\n\nЗамеры\n${n(stat.measures)}` : ''}${stat.photos.length ? `\n\nФото\n${n(stat.photos)}` : ''}\n\nЕсли что-то лишнее, убери в админке, само оно не вернётся.`);
  return stat;
}
