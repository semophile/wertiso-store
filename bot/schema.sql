CREATE TABLE IF NOT EXISTS cats (id INTEGER PRIMARY KEY, k TEXT NOT NULL DEFAULT '', title TEXT NOT NULL, ord INTEGER NOT NULL DEFAULT 0);
-- status: live — в наличии, sold — продано, draft — ждёт публикации, hold — часть альбома без подписи, gone — удалено
CREATE TABLE IF NOT EXISTS products (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  src TEXT NOT NULL,                      -- ключ источника, защищает от дублей
  src_msg INTEGER NOT NULL DEFAULT 0,     -- первый пост в канале наличия, 0 — добавлено вручную
  n INTEGER NOT NULL DEFAULT 1,           -- сколько сообщений занимает пост
  raw TEXT NOT NULL DEFAULT '', title TEXT NOT NULL DEFAULT '', descr TEXT NOT NULL DEFAULT '', size TEXT NOT NULL DEFAULT '',
  price INTEGER NOT NULL DEFAULT 0,       -- рубли, 0 — цена по запросу
  cat_id INTEGER NOT NULL DEFAULT 0, status TEXT NOT NULL DEFAULT 'draft',
  sale INTEGER NOT NULL DEFAULT 0,        -- личная скидка, %: 0 — как у всех, -1 — без скидки
  meas TEXT NOT NULL DEFAULT '', meas_by TEXT NOT NULL DEFAULT '', -- замеры: auto — из комментариев, hand — от админа
  miss INTEGER NOT NULL DEFAULT 0,        -- сколько сверок подряд пост не найден
  at INTEGER NOT NULL, upd INTEGER NOT NULL DEFAULT 0
);
CREATE UNIQUE INDEX IF NOT EXISTS products_src ON products(src);
CREATE INDEX IF NOT EXISTS products_status ON products(status, at);
-- b — имя готового файла в public/p; если пусто, байты лежат в photo_data
CREATE TABLE IF NOT EXISTS photos (
  id INTEGER PRIMARY KEY AUTOINCREMENT, product_id INTEGER NOT NULL, ord INTEGER NOT NULL DEFAULT 0, uniq TEXT NOT NULL,
  b TEXT NOT NULL DEFAULT '', w INTEGER NOT NULL DEFAULT 3, h INTEGER NOT NULL DEFAULT 4, lq TEXT NOT NULL DEFAULT '', file_id TEXT NOT NULL DEFAULT '',
  nm TEXT NOT NULL DEFAULT ''             -- имя файла, под которым фото из базы опубликовано
);
CREATE UNIQUE INDEX IF NOT EXISTS photos_uq ON photos(product_id, uniq);
CREATE TABLE IF NOT EXISTS photo_data (photo_id INTEGER PRIMARY KEY, data TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS notes (msg TEXT PRIMARY KEY, product_id INTEGER NOT NULL, at INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS settings (k TEXT PRIMARY KEY, v TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS sess (user_id INTEGER PRIMARY KEY, json TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS tracks (id INTEGER PRIMARY KEY AUTOINCREMENT, uniq TEXT NOT NULL UNIQUE, file_id TEXT NOT NULL, title TEXT NOT NULL DEFAULT '', artist TEXT NOT NULL DEFAULT '', dur INTEGER NOT NULL DEFAULT 0, ord INTEGER NOT NULL DEFAULT 0, nm TEXT NOT NULL DEFAULT '', bad TEXT NOT NULL DEFAULT '');
