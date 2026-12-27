import test, { beforeEach } from 'node:test'; import assert from 'node:assert/strict'; import fs from 'node:fs'; import { DatabaseSync } from 'node:sqlite'; import { execFileSync } from 'node:child_process';
import { rt, sql } from '../bot/src/rt.js'; import { parsePost, parseList, guessCat } from '../bot/src/parse.js'; import { ITEMS, CATS } from '../data/seed_data.js';
import { syncStock, parsePage } from '../bot/src/sync.js'; import { exportCatalog, setStatus } from '../bot/src/catalog.js'; import { handle } from '../bot/src/update.js'; import worker from '../bot/src/worker.js';
import { STOCK_CHANNEL_ID } from '../bot/src/config.js'; import { getSettings, setSetting, parseManager, parsePercent, cut } from '../bot/src/settings.js';

const SCHEMA = fs.readFileSync(new URL('../bot/schema.sql', import.meta.url), 'utf8'), SEED = execFileSync(process.execPath, ['scripts/seed-sql.mjs'], { encoding: 'utf8' });
const calls = [], replies = {}; let lite, builds = 0, canBuild = true; const said = [];
const seed = () => lite.exec(SEED); const db = { get: (q) => rt.db.get(q), run: (q) => rt.db.run(q) };
const live = async () => (await exportCatalog()).items.filter((i) => !i.x);
const onMessage = (message) => handle({ message }), onQuery = (callback_query) => handle({ callback_query }), onPost = (channel_post) => handle({ channel_post }), onEdit = (edited_channel_post) => handle({ edited_channel_post });

const JPG = new Uint8Array(fs.readFileSync(new URL('./fixtures/photo.jpg', import.meta.url)));
const POSTS = JSON.parse(fs.readFileSync(new URL('./fixtures/posts.json', import.meta.url)));
const ADMIN = 1001;
const one = (q) => db.get(q); const byTitle = (t) => one(sql`SELECT * FROM products WHERE title = ${t}`);
const sizes = (u) => [{ file_id: `${u}s`, file_unique_id: `${u}us`, width: 240, height: 320 }, { file_id: `${u}m`, file_unique_id: `${u}um`, width: 600, height: 800 }, { file_id: u, file_unique_id: `${u}u`, width: 960, height: 1280 }];
beforeEach(() => {
  lite = new DatabaseSync(':memory:'); lite.exec(SCHEMA); calls.length = said.length = builds = 0; canBuild = true;
  const st = (q) => lite.prepare(q.text), row = (r) => (r ? { ...r } : null);
  rt.db = { all: async (q) => st(q).all(...q.params).map(row), get: async (q) => row(st(q).get(...q.params)), run: async (q) => ({ changes: Number(st(q).run(...q.params).changes) }) };
  rt.api = async (method, params) => { calls.push({ method, params }); return { message_id: calls.length }; }; rt.file = async () => JPG; rt.admins = [ADMIN];
  rt.build = async () => { if (canBuild) builds++; return canBuild; }; rt.notify = async (t) => { said.push(t); };
});

const html = (posts) => posts.map((p) => `<div class="tgme_widget_message_wrap"><div data-post="nalichwertiso/${p.id}">${(p.msgs ?? [p.id]).map((m) => `<a class="tgme_widget_message_photo_wrap x" href="https://t.me/nalichwertiso/${m}" style="width:1px;background-image:url('https://cdn/${m}.jpg')"></a>`).join('')}<div class="tgme_widget_message_text js" dir="auto">${p.text.replace(/&/g, '&amp;').replace(/\n/g, '<br/>')}</div><time datetime="${p.date}"></time></div></div>`).join('');
const net = (posts, { fail } = {}) => async (url) => {
  if (url.startsWith('https://cdn/')) return { ok: true, body: (async function* () { yield JPG.slice(0, 5000); yield JPG.slice(5000); })() };
  if (fail) return { ok: false, status: 503 };
  const before = Number(url.match(/before=(\d+)/)?.[1] ?? 1e9);
  return { ok: true, text: async () => html(posts.filter((p) => p.id < before).slice(-20)) };
};

test('парсер совпадает с ручной разметкой на всех постах канала', () => {
  const bad = [];
  for (const it of ITEMS) {
    const post = POSTS.find((p) => p.id === it.src); if (!post || !it.raw) continue;
    const r = parsePost(post.text);
    if (r.price !== (it.p ?? 0) && it.src !== 1596) bad.push([it.src, 'цена', r.price, it.p]);
    if (r.size !== it.s) bad.push([it.src, 'размер', r.size, it.s]);
    // 1361, 1441, 1596: из текста тип вещи не понять, категорию выбирает админ
    if (guessCat(r.title, r.descr) !== it.c && ![1361, 1441, 1596].includes(it.src)) bad.push([it.src, 'категория', guessCat(r.title, r.descr), it.c, r.title]);
    if (/@xx3uew|^[\d. ]+₽$/m.test(r.descr)) bad.push([it.src, 'описание', r.descr]);
  }
  assert.deepEqual(bad, []);
});
test('список из одного поста разбивается на вещи', () => {
  const r = parseList(POSTS.find((p) => p.id === 1655).text, 9);
  assert.equal(r.length, 9); assert.deepEqual([r[0].title, r[0].size, r[6].size], ['dolce gabbana hightops', '43', '37']);
  assert.equal(parseList('просто текст', 1), null);
});
test('стартовый каталог: 60 вещей, повторная загрузка ничего не дублирует', async () => {
  seed(); seed(); const s = await exportCatalog();
  assert.equal(s.items.length, 60); assert.equal(s.cats.length, CATS.length); assert.equal(s.items[0].t, 'True Religion Rare Structure Shorts'); assert.equal(s.items.flatMap((i) => i.ph).length, 75);
  for (const p of s.items.flatMap((i) => i.ph)) for (const e of ['jpg', 'webp']) assert.ok(fs.existsSync(`public/p/${p.b}.${e}`));
  await setStatus(3, 'sold'); assert.equal((await exportCatalog()).items.find((i) => i.id === 3).x, 1); assert.equal((await live()).length, 59);
});
test('сверка: без изменений ничего не трогает', async () => {
  seed(); const r = await syncStock({ get: net(POSTS) });
  assert.equal(r.ok, true); assert.deepEqual([r.added.length, r.sold.length, r.changed, r.moved], [0, 0, 0, 0]);
  assert.equal((await live()).length, 60);
});
test('сверка: удалённый пост уходит в «продано» со второй проверки', async () => {
  seed(); const left = POSTS.filter((p) => p.id !== 1666);
  await syncStock({ get: net(left) }); assert.equal((await byTitle('True Religion Snake Jeans')).status, 'live');
  const r = await syncStock({ get: net(left) }); assert.equal(r.sold.length, 1); assert.equal((await byTitle('True Religion Snake Jeans')).status, 'sold');
  assert.ok(said.some((t) => /продано: True Religion Snake/.test(t)));
});
test('сверка: сбой или массовая пропажа ничего не убирают', async () => {
  seed();
  for (let i = 0; i < 3; i++) assert.equal((await syncStock({ get: net(POSTS, { fail: true }) })).ok, false);
  for (let i = 0; i < 3; i++) assert.ok((await syncStock({ get: net(POSTS.slice(-20)) })).suspicious);
  assert.equal((await live()).length, 60);
});
test('сверка: новый пост появляется с фото, перевыложенный остаётся той же вещью', async () => {
  seed(); const jeans = await byTitle('True Religion Snake Jeans');
  const old = POSTS.find((p) => p.id === 1666);
  const next = [...POSTS.filter((p) => p.id !== 1666), { id: 1680, msgs: [1680, 1681], date: '2026-12-27T10:00:00+00:00', text: old.text }, { id: 1682, date: '2026-12-27T10:00:00+00:00', text: 'Number (N)ine Skull Tee\nSize M\n7.000₽\n@xx3uew' }, { id: 1683, date: '2026-12-27T10:00:00+00:00', text: 'завтра дроп, не пропустите' }];
  const r = await syncStock({ get: net(next) }); assert.deepEqual([r.moved, r.added.length], [1, 1]);
  const moved = await byTitle('True Religion Snake Jeans'); assert.deepEqual([moved.src_msg, moved.id, moved.status], [1680, jeans.id, 'live']);
  const tee = (await live()).find((i) => i.t === 'Number (N)ine Skull Tee'); assert.deepEqual([tee.p, tee.s, tee.c], [7000, 'M', 5]);
  const ph = await one(sql`SELECT data FROM photo_data WHERE photo_id = ${tee.ph[0].i}`); assert.equal(Buffer.from(ph.data, 'base64').compare(Buffer.from(JPG)), 0);
  assert.equal((await syncStock({ get: net(next) })).added.length, 0);
});
test('сверка: новая цена в посте обновляется, ручная правка названия остаётся', async () => {
  seed(); await db.run(sql`UPDATE products SET title = 'Моё имя' WHERE src_msg = 1670`);
  const next = POSTS.map((p) => (p.id === 1670 ? { ...p, text: p.text.replace('3.500₽', '2.900₽') } : p));
  assert.equal((await syncStock({ get: net(next) })).changed, 1); const p = await byTitle('Моё имя'); assert.equal(p.price, 2900);
});
test('канал: альбом собирается в одну вещь в любом порядке, правка sold убирает', async () => {
  seed(); const base = { chat: { id: STOCK_CHANNEL_ID }, date: 1798400000, media_group_id: 'A' };
  await onPost({ ...base, message_id: 1701, photo: sizes('b') }); assert.equal((await live()).length, 60);
  await onPost({ ...base, message_id: 1700, photo: sizes('a'), caption: 'Undercover Parka\nSize L\n12.000₽\n@xx3uew' });
  const it = (await live()).find((i) => i.t === 'Undercover Parka'); assert.deepEqual([it.ph.length, it.p, it.c, it.m], [2, 12000, 1, 1700]);
  await onPost({ chat: { id: STOCK_CHANNEL_ID }, message_id: 1702, date: 1, photo: sizes('c'), caption: 'скоро дроп' }); assert.equal((await live()).length, 61);
  await onEdit({ chat: { id: STOCK_CHANNEL_ID }, message_id: 1700, caption: 'sold!' }); assert.equal((await live()).length, 60);
});
test('бот: админ добавляет вещь, меняет цену, публикует и отмечает проданной', async () => {
  seed(); calls.length = 0; const msg = (x) => ({ chat: { id: ADMIN, type: 'private' }, from: { id: ADMIN }, message_id: 10, date: 1798400000, ...x });
  const tap = (data, m = {}) => onQuery({ id: 'q', from: { id: ADMIN }, data, message: { message_id: 1, chat: { id: ADMIN, type: 'private' }, ...m } });
  await onMessage(msg({ photo: sizes('z'), caption: 'Худи Undercover\nразмер м-л\nплотный хлопок\n8000₽' }));
  const p = await byTitle('Худи Undercover'); assert.deepEqual([p.status, p.size, p.price, p.cat_id, p.descr], ['draft', 'M-L', 8000, 2, 'плотный хлопок']);
  assert.equal(calls.at(-1).method, 'sendPhoto'); assert.equal((await live()).length, 60);
  await tap(`e:${p.id}:price`); await onMessage(msg({ text: '7 500' })); assert.equal((await byTitle('Худи Undercover')).price, 7500);
  await tap(`s:${p.id}:live`); assert.equal((await live())[0].t, 'Худи Undercover');
  await tap(`c:${p.id}:5`); assert.equal((await byTitle('Худи Undercover')).cat_id, 5);
  await tap(`s:${p.id}:sold`); assert.equal((await live()).length, 60);
  await tap('kn'); await onMessage(msg({ text: 'Костюмы' })); assert.equal((await exportCatalog()).cats.at(-1).t, 'Костюмы');
  for (const d of ['a', 'l:live:0:0', 'l:live:1:1', 'l:draft:0:0', 'k', 'k:1', 'ku:2', `p:${p.id}`, `f:${p.id}`, `d:${p.id}`, `d:${p.id}:y`, 'y']) await tap(d);
  assert.equal(await one(sql`SELECT id FROM photos WHERE product_id = ${p.id}`), null); assert.ok(builds >= 7, `сборок ${builds}`);
  for (const c of calls) for (const row of c.params.reply_markup?.inline_keyboard ?? []) for (const b of row) if (b.callback_data) assert.ok(Buffer.byteLength(b.callback_data) <= 64);
});
test('бот: пересланный из канала пост не создаёт дубль, покупатель в админку не попадает', async () => {
  seed();
  await onMessage({ chat: { id: ADMIN, type: 'private' }, from: { id: ADMIN }, message_id: 5, date: 1, photo: sizes('q'), caption: 'x', forward_origin: { type: 'channel', chat: { id: STOCK_CHANNEL_ID }, message_id: 1667 } });
  assert.equal((await one(sql`SELECT count(*) AS c FROM products`)).c, 60);
  calls.length = 0; await onQuery({ id: 'q', from: { id: 5 }, data: 's:1:sold', message: { message_id: 1, chat: { id: 5, type: 'private' } } });
  assert.equal((await one(sql`SELECT status FROM products WHERE id = 1`)).status, 'live');
  await onMessage({ chat: { id: 5, type: 'private' }, from: { id: 5 }, message_id: 1, text: '/admin' }); assert.ok(!JSON.stringify(calls).includes('Админка'));
  await onMessage({ chat: { id: 5, type: 'private' }, from: { id: 5 }, message_id: 1, text: '/start p_60' }); assert.match(calls.at(-1).params.caption, /Rare Structure/);
});
test('без ключа GitHub бот честно предупреждает, что правка появится позже, и не спамит', async () => {
  seed(); canBuild = false; const tap = (data) => onQuery({ id: 'q', from: { id: ADMIN }, data, message: { message_id: 1, chat: { id: ADMIN, type: 'private' } } });
  await tap('s:5:sold'); await tap('s:6:sold'); assert.equal(calls.filter((c) => /со следующей сборкой/.test(c.params.text ?? '')).length, 1);
});
const admin = () => { let mid = 100; return {
  tap: (data) => onQuery({ id: `q${mid++}`, from: { id: ADMIN }, data, message: { message_id: 1, chat: { id: ADMIN, type: 'private' } } }),
  say: (x) => onMessage({ chat: { id: ADMIN, type: 'private' }, from: { id: ADMIN }, message_id: mid++, date: 1798400000, ...(typeof x === 'string' ? { text: x } : x) }),
  last: () => calls.filter((c) => /^(send|edit)/.test(c.method)).at(-1).params, buttons: () => calls.filter((c) => c.params?.reply_markup).at(-1).params.reply_markup.inline_keyboard.flat(),
}; };
test('скидки: общая, личная, исключение, округление, вещи без цены', async () => {
  seed(); const { tap, say } = admin(); const by = async (id) => (await exportCatalog()).items.find((i) => i.id === id);
  const jeans = (await byTitle('True Religion Snake Jeans')).id, hoodie = (await byTitle('Maison Mihara Yasuhiro x GU Hoodie')).id, shoes = (await byTitle('Balenciaga')).id;
  assert.equal((await by(jeans)).o, undefined); await tap('sl:20'); let j = await by(jeans); assert.deepEqual([j.p, j.o, j.k], [4800, 6000, 20]); assert.equal((await exportCatalog()).set.sale, 20);
  await tap(`v:${hoodie}:own`); await say('15%'); j = await by(hoodie); assert.deepEqual([j.p, j.o, j.k], [3320, 3900, 15]);
  await tap(`v:${jeans}:-1`); j = await by(jeans); assert.deepEqual([j.p, j.o], [6000, undefined]); j = await by(shoes); assert.deepEqual([j.p, j.o, j.k], [null, undefined, undefined]);
  await tap('sl:0'); assert.equal((await by(hoodie)).k, 15); await tap('sl:reset'); assert.equal((await exportCatalog()).items.filter((i) => i.k).length, 0);
  await tap('sl:own'); await say('много'); assert.equal((await getSettings()).sale, 0); await say('7'); assert.equal((await getSettings()).sale, 7);
  assert.equal(cut(3900, 15), 3320); assert.equal(cut(0, 50), 0); assert.equal(cut(10, 90), 10); assert.deepEqual(['20', '-20 %', '95', '0', 'x'].map(parsePercent), [20, 20, null, null, null]);
});
test('настройки: снег, автодобавление, менеджер', async () => {
  seed(); const { tap, say } = admin(); assert.deepEqual((await exportCatalog()).set, { snow: true, manager: 'xx3uew', sale: 0 });
  await tap('st:snow:0'); await tap('st:manager'); await say('не ник!'); assert.equal((await getSettings()).manager, 'xx3uew'); await say('https://t.me/new_seller');
  assert.deepEqual((await exportCatalog()).set, { snow: false, manager: 'new_seller', sale: 0 }); calls.length = 0;
  await onMessage({ chat: { id: 5, type: 'private' }, from: { id: 5 }, message_id: 1, text: '/start' }); assert.match(calls.at(-1).params.caption, /@new_seller/); assert.equal(parseManager('ab'), null);
  await tap('st:auto:0'); const fresh = { id: 1690, date: '2026-12-27T10:00:00+00:00', text: 'Новая куртка\nSize M\n7.000₽' }, gone = POSTS.filter((p) => p.id !== 1670);
  assert.equal((await syncStock({ get: net([...gone, fresh]) })).added.length, 0); assert.equal((await syncStock({ get: net([...gone, fresh]) })).sold.length, 1);
  await onPost({ chat: { id: STOCK_CHANNEL_ID }, message_id: 1691, date: 1, photo: sizes('p'), caption: 'Худи\nSize M\n1.000₽' }); assert.equal(await byTitle('Худи'), null);
  await tap('st:auto:1'); assert.equal((await syncStock({ get: net([...gone, fresh]) })).added.length, 1);
});
test('ручное добавление: альбом, все шаги, новая категория, публикация', async () => {
  seed(); const { tap, say, buttons } = admin(); await tap('n'); const id = Number(buttons()[0].callback_data.split(':')[1]);
  await tap(`n:${id}:next`); assert.equal(calls.at(-1).params.text, 'Сначала пришли хотя бы одно фото'); const before = calls.length;
  for (const u of ['x', 'y', 'z']) await say({ photo: sizes(u), media_group_id: 'M1' }); assert.equal(calls.slice(before).filter((c) => /Фото есть/.test(c.params.text ?? '')).length, 1);
  await tap(`n:${id}:next`); await say('Кожанка Undercover'); await say('м-л'); await say('дорого'); assert.match(calls.at(-1).params.text, /Нужно число/); await say('12 500'); await tap(`n:${id}:skip`);
  assert.equal(buttons()[0].text, 'Куртки'); await tap(`kn:${id}`); await say('Кожа'); const p = await byTitle('Кожанка Undercover');
  assert.deepEqual([p.size, p.price, p.status, p.src_msg, (await one(sql`SELECT title FROM cats WHERE id = ${p.cat_id}`)).title], ['M-L', 12500, 'draft', 0, 'Кожа']); assert.equal((await live()).length, 60);
  await tap(`s:${id}:live`); const it = (await live()).find((i) => i.id === id); assert.deepEqual([it.ph.length, it.p], [3, 12500]);
  for (let i = 0; i < 3; i++) await syncStock({ get: net(POSTS) }); assert.equal((await byTitle('Кожанка Undercover')).status, 'live');
});
test('ручное добавление: подпись разбирается сама, отмена и брошенные заготовки не копятся', async () => {
  seed(); const { tap, say, buttons } = admin(); await tap('n'); let id = Number(buttons()[0].callback_data.split(':')[1]); await say({ photo: sizes('x'), caption: 'Худи Number Nine\nSize L\n5.000₽' });
  assert.deepEqual([(await byTitle('Худи Number Nine')).price, (await byTitle('Худи Number Nine')).cat_id], [5000, 2]);
  await tap('n'); await tap('n'); await tap('n'); assert.equal((await one(sql`SELECT count(*) AS c FROM products WHERE title = '' AND status = 'draft'`)).c, 1);
  id = Number(buttons()[0].callback_data.split(':')[1]); await tap(`n:${id}:x`); assert.equal((await one(sql`SELECT count(*) AS c FROM products WHERE title = '' AND status = 'draft'`)).c, 0);
});
test('головные уборы определяются сами', () => { for (const [t, k] of [['Кепка Von Dutch', 'hats'], ['Balaclava Raf', 'hats'], ['Шапка Carhartt', 'hats'], ['Сумка Prada', 'acc'], ['Ремень Diesel', 'acc'], ['Winter Jacket', 'outer']]) assert.equal(guessCat(t), k, t); });
test('категории: порядок, переименование, удаление', async () => {
  seed(); const { tap, say } = admin(); const names = async () => (await exportCatalog()).cats.map((c) => c.t); await tap('kw:1'); assert.deepEqual((await names()).slice(0, 2), ['Худи и кофты', 'Куртки']); await tap('ku:1'); assert.equal((await names())[0], 'Куртки');
  await tap('ku:1'); assert.equal((await names())[0], 'Куртки'); await tap('kr:5'); await say('Футболки и лонги'); assert.ok((await names()).includes('Футболки и лонги')); await tap('kd:6:y'); assert.equal((await names()).length, 6); assert.equal((await live()).length, 60);
});
test('кнопки: все подписи влезают в лимит Telegram, каждый экран открывается', async () => {
  seed(); const { tap } = admin(); await tap('v:60:30'); for (const d of ['a', 'st', 'sl', 'l:sale:0:0', 'l:live:0:0', 'l:draft:0:0', 'k', 'k:1', 'v:60', 'p:60', 'c:60', 'st:manager', 'sl:own', 'v:60:own']) { const n = calls.length; await tap(d); assert.ok(calls.slice(n).some((c) => /^(send|edit)/.test(c.method)), d); }
  for (const c of calls) for (const b of (c.params.reply_markup?.inline_keyboard ?? []).flat()) { assert.ok(!b.callback_data || Buffer.byteLength(b.callback_data) <= 64); assert.ok(b.text && !/undefined|NaN|null/.test(b.text)); assert.ok(!/undefined|NaN/.test(c.params.text ?? c.params.caption ?? '')); }
});
test('воркер: чужие запросы не проходят', async () => {
  const env = { HOOK_SECRET: 'h', SYNC_SECRET: 's' }; const post = (p, headers = {}) => worker.fetch(new Request('https://x' + p, { method: 'POST', headers, body: '{}' }), env);
  crypto.subtle.timingSafeEqual ??= (a, b) => Buffer.from(a).equals(Buffer.from(b));
  assert.equal((await post('/tg')).status, 403); assert.equal((await post('/sql')).status, 403); assert.equal((await post('/sql', { 'x-key': 'no' })).status, 403); assert.equal((await post('/tg', { 'x-telegram-bot-api-secret-token': 's' })).status, 403);
  assert.equal((await worker.fetch(new Request('https://x/sql', { method: 'POST', headers: { 'x-key': 's' }, body: '{}' }), { HOOK_SECRET: 'h' })).status, 403);
});
test('разбор страницы t.me', () => { const r = parsePage(html(POSTS.slice(-3))); assert.equal(r.length, 3); assert.equal(r[2].text, POSTS.at(-1).text.trim()); });
