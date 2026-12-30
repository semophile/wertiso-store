-- Замеры вещи (meas), кто их задал (auto — из комментариев, hand — админ) и имя опубликованного фото
ALTER TABLE products ADD COLUMN meas TEXT NOT NULL DEFAULT '';
ALTER TABLE products ADD COLUMN meas_by TEXT NOT NULL DEFAULT '';
ALTER TABLE photos ADD COLUMN nm TEXT NOT NULL DEFAULT '';
-- Уже разобранные комментарии: удалённое админом фото не вернётся
CREATE TABLE IF NOT EXISTS notes (msg TEXT PRIMARY KEY, product_id INTEGER NOT NULL, at INTEGER NOT NULL);
INSERT INTO cats(id, k, title, ord) SELECT 8, 'shorts', 'Шорты', 3 WHERE NOT EXISTS (SELECT 1 FROM cats WHERE k = 'shorts');
INSERT INTO cats(id, k, title, ord) SELECT 9, 'bags', 'Сумки', 7 WHERE NOT EXISTS (SELECT 1 FROM cats WHERE k = 'bags');
UPDATE cats SET ord = CASE k WHEN 'outer' THEN 0 WHEN 'tops' THEN 1 WHEN 'bottoms' THEN 2 WHEN 'shorts' THEN 3 WHEN 'shoes' THEN 4 WHEN 'tees' THEN 5 WHEN 'hats' THEN 6 WHEN 'bags' THEN 7 WHEN 'acc' THEN 8 ELSE ord + 9 END;
UPDATE products SET cat_id = (SELECT id FROM cats WHERE k = 'shorts') WHERE cat_id = 3 AND (title LIKE '%shorts%' OR title LIKE '%шорты%');
UPDATE products SET cat_id = (SELECT id FROM cats WHERE k = 'bags') WHERE cat_id = 6 AND (title LIKE '%сумочк%' OR title LIKE '%сумк%' OR title LIKE '%bag%');
