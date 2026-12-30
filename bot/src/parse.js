// Разбор подписи поста в поля товара. Формат канала: название, размер, описание, цена, контакт.
const CYR = { х: 'x', Х: 'X', с: 's', С: 'S', м: 'm', М: 'M', л: 'l', Л: 'L' };
const LETTER = '(?:\\d?X{0,4}[SL]|M)';
const RE_LETTERS = new RegExp(`^${LETTER}(?:\\s*[-–/,]\\s*${LETTER})*$`, 'i');
const RE_NUM = /^(?:3[4-9]|4[0-9]|50)(?:[.,]5)?(?:\s*[-–/,]\s*(?:3[4-9]|4[0-9]|50)(?:[.,]5)?)*$/;
const RE_PRICE = /(\d{1,3}(?:[.\s ]\d{3})+|\d{3,6})\s*(?:₽|руб|р(?![а-яёa-z]))/i;

const latin = (s) => s.replace(/[хХсСмМлЛ]/g, (c) => CYR[c]);
const tidy = (s) => s.trim().replace(/\s*[-–/]\s*/g, '-').replace(/\s*,\s*/g, ', ').toUpperCase();

/** Строка → { size, note } или null, если это не размер. */
export function parseSize(line) {
  let s = line.trim().replace(/[.;]+$/, '');
  const marked = /^(?:size|размер|разм|р-р)\b|^(?:размер)/i.test(s);
  s = s.replace(/^(?:size|размер|разм\.?|р-р)\s*:?\s*/i, '');
  const paren = s.match(/\(([^)]*)\)/);
  const core = s.replace(/\([^)]*\)/g, '').trim();
  if (!core) return null;
  const lat = latin(core);
  if (RE_LETTERS.test(lat) || RE_NUM.test(core)) return { size: tidy(RE_LETTERS.test(lat) ? lat : core), note: paren ? paren[1].trim() : '' };
  return marked && core.length <= 24 ? { size: core, note: paren ? paren[1].trim() : '' } : null;
}

export function parsePost(input) {
  const text = String(input ?? '').replace(/\r/g, '');
  const out = { title: '', size: '', price: 0, descr: '', sold: false };
  const lines = text.split('\n').map((l) => l.replace(/\s+/g, ' ').trim()).filter(Boolean);
  if (lines.length && /^(?:sold\b|продано)/i.test(lines[0])) out.sold = true;
  const rest = [];
  for (const line of lines) {
    if (/^(?:dm|лс|писать|пишите)?\s*:?\s*@\w{4,}$/i.test(line)) continue;
    const price = line.match(RE_PRICE);
    if (price && !out.price && line.replace(RE_PRICE, '').replace(/^(?:цена|price)\s*:?/i, '').trim().length <= 14) {
      out.price = Number(price[1].replace(/\D/g, '')); continue;
    }
    if (!out.size && (out.title || /^(?:size|размер)/i.test(line))) {
      const s = parseSize(line);
      if (s) { out.size = s.size; if (s.note) rest.push(s.note); continue; }
    }
    if (!out.title) { out.title = line.slice(0, 120); continue; }
    rest.push(line.replace(/\s*@xx3uew\s*$/i, ''));
  }
  out.descr = rest.filter(Boolean).join('\n').slice(0, 1500);
  return out;
}

/** Пост-список «1. … 2. …», где каждому пункту соответствует своё фото. */
export function parseList(text, photoCount) {
  const rows = String(text ?? '').split('\n').map((l) => l.trim().match(/^\d{1,2}[.)]\s*(.+)$/)?.[1]).filter(Boolean);
  if (rows.length < 3 || rows.length !== photoCount) return null;
  return rows.map((r) => {
    const m = r.match(/^(.*?)\s+((?:3[4-9]|4\d|50)(?:\s*[-–]\s*(?:3[4-9]|4\d|50))?|(?:\d?X{0,3}[SL]|M)(?:\s*-\s*(?:\d?X{0,3}[SL]|M))?)$/i);
    return { title: (m ? m[1] : r).trim(), size: m ? tidy(m[2]) : '', price: 0, descr: 'цену уточняйте', sold: false };
  });
}

const RULES = [
  ['shoes', /ботин|(?<![а-яё])боты|сапог|кроссов|кеды|туфл|лофер|хайтоп|обувь|полубот|shoe|boot(?!cut)|sneaker|hightop|vans|superstar|rift|loafer|derby/i],
  ['hats', /шапк|кепк|панам|балаклав|ушанк|берет(?![а-яё])|бейсболк|головн[а-я]+ убор|\bhat\b|\bcap\b|beanie|snapback|balaclava|trucker|bucket hat/i],
  ['bags', /сумк|сумочк|рюкзак|портфель|барсетк|\bbag\b|backpack|\btote\b|messenger/i],
  ['acc', /ремень|очки|цепь|кольц|браслет|шарф|перчат|belt|scarf|glasses|\bring\b|chain/i],
  ['shorts', /шорт(?!сл)|\bshorts\b|\bjorts\b/i],
  ['bottoms', /джинс|штан|брюк|карго|jean|pant|trouser|cargo|denim|трули|true religion (?:billy|ricky|joey)/i],
  ['tees', /футболк|тишк|майк|лонг|рубашк|поло(?![а-яё])|\btee\b|t-shirt|tank|longsleeve|double sleeve|shirt(?!.*sweat)|polo/i],
  ['tops', /худи|худак|свитер|свитш|кофт|толстовк|мастерк|зипк|кардиган|водолазк|hoodie|sweat|zip ?up|knit|turtleneck|cardigan|sweater|crewneck/i],
  ['outer', /куртк|пальто|пухов|пухан|парка|бомбер|ветровк|плащ|кожан|кожак|шуб|дублён|дублен|жилет|jacket|coat|parka|bomber|windbreaker|puffer|vest|alaska|аляск|leather/i],
];
/** Ключ категории: сначала по названию, затем по описанию. */
export function guessCat(title, descr = '') {
  for (const s of [title, descr]) {
    if (/sweatshirt|свитшот/i.test(s)) return 'tops';
    if (/jacket|coat|куртк|пальто/i.test(s)) return 'outer';
    for (const [k, re] of RULES) if (re.test(s)) return k;
  }
  return '';
}
