// Окружение, от которого зависит остальной код. Воркер подставляет D1 и Bot API,
// GitHub Actions — ту же базу через воркер, тесты — локальный SQLite.
export const rt = {
  db: null,                        // { all(q), get(q), run(q) → { changes } }
  api: null,                       // (method, params) → result
  file: null,                      // (file_id) → Uint8Array
  notify: async () => {},          // (text) → сообщение админам
  build: async () => false,        // запустить пересборку витрины
  fetch: (...a) => globalThis.fetch(...a),
  admins: [],
};
export const api = new Proxy({}, { get: (_, method) => (params) => rt.api(method, params) });

/** Шаблон запроса: значения уходят параметрами, вложенные sql`…` вставляются как есть. */
export function sql(strings, ...values) {
  let text = strings[0]; const params = [];
  values.forEach((v, i) => {
    if (v?.__sql) { text += v.text; params.push(...v.params); } else { text += '?'; params.push(v === undefined ? null : typeof v === 'boolean' ? Number(v) : v); }
    text += strings[i + 1];
  });
  return { __sql: true, text, params };
}
