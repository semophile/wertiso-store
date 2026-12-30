// Вход для админки: workers.dev у части провайдеров не открывается, pages.dev — открывается.
// Сам ничего не решает, только передаёт запрос боту по внутренней связи.
export default {
  async fetch(req, env) {
    return new URL(req.url).pathname.startsWith('/app/') ? env.BOT.fetch(req) : new Response('ok');
  },
};
