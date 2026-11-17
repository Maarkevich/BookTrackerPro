// ═══════════════════════════════════════════════════════════════════
// 🔖 3.9.6 — SEARCH ORCHESTRATOR: детерминированный ranking и дедупликация.
//
// Модуль ЧИСТЫЙ: без сети, без DOM, без IndexedDB. Используется:
//   — app.js: поиск в интернете (searchBooks) и AI-поиск (searchXkiro);
//   — future: OCR-to-search и offline/background sync (единый контракт
//     сравнения ISBN).
//
// Контракт:
//   normalizeIsbn(value)          → валидный ISBN-13 или '' (ISBN-10 → 13)
//   equivalentIsbn(a, b)          → одна и та же книга по ISBN-10/13?
//   extractIsbnFromText(text)     → первый валидный ISBN из текста/URL
//   sourceQuality(result)         → 1..3, качество источника
//   scoreSearchResult(result, q)  → детерминированный score
//   dedupeKey(result)             → ключ дедупликации
//   rankSearchResults(results, q) → новый массив: dedupe + сортировка
//
// Правила ranking:
//   1. точное совпадение ISBN-10/13 — highest priority;
//   2. при ISBN-запросе результат с ЯВНО другим ISBN отбрасывается
//      (та же защита, что в isbn.js / tryGoogleBooks);
//   3. совпадение названия (exact → startsWith → contains → токены);
//   4. качество источника из единого реестра sources.js;
//   5. полнота карточки (обложка/описание/издательство/страницы/ISBN);
//   6. при равенстве score сохраняется исходный порядок (stable).
//
// Функции не мутируют входной массив и объекты результатов.
// ═══════════════════════════════════════════════════════════════════
import { getSourceEntry } from './sources.js';

/** Приоритет типа источника из SOURCE_REGISTRY. */
const TYPE_PRIORITY = Object.freeze({
  shop: 3,
  publisher: 3,
  library: 2,
  catalog: 2,
});

/** Приоритет провайдера, который вернул результат (source). */
const PROVIDER_PRIORITY = Object.freeze({
  litres: 3,
  google: 2,
  openlibrary: 2,
  microlink: 2,
});

/** Поля, которые можно «добрать» из дубликата. */
const MERGE_FIELDS = Object.freeze([
  'title', 'author', 'cover', 'thumbnail', 'description', 'genre', 'publisher',
  'publishedDate', 'pageCount', 'isbn', 'price', 'url', 'snippet', 'source',
]);

const CORE_FIELDS = Object.freeze([
  'title', 'author', 'cover', 'description', 'genre', 'publisher',
  'publishedDate', 'pageCount', 'isbn',
]);

/** Убирает дефисы/пробелы/тире, приводит X к верхнему регистру. */
function compactIsbn(value) {
  return String(value || '').replace(/[\s\-–—]/g, '').toUpperCase();
}

function isValidIsbn10(s) {
  if (!/^\d{9}[\dX]$/.test(s)) return false;
  let sum = 0;
  for (let i = 0; i < 9; i++) sum += Number(s[i]) * (10 - i);
  sum += s[9] === 'X' ? 10 : Number(s[9]);
  return sum % 11 === 0;
}

function isValidIsbn13(s) {
  if (!/^\d{13}$/.test(s)) return false;
  if (!s.startsWith('978') && !s.startsWith('979')) return false;
  let sum = 0;
  for (let i = 0; i < 12; i++) sum += Number(s[i]) * (i % 2 === 0 ? 1 : 3);
  return (10 - (sum % 10)) % 10 === Number(s[12]);
}

function isbn10to13(s) {
  const base = '978' + s.slice(0, 9);
  let sum = 0;
  for (let i = 0; i < 12; i++) sum += Number(base[i]) * (i % 2 === 0 ? 1 : 3);
  return base + String((10 - (sum % 10)) % 10);
}

/**
 * Нормализует ISBN-10/13 (с дефисами, пробелами, en/em dash) к ISBN-13.
 * Невалидная контрольная сумма или не-книжный префикс → ''.
 * @param {*} value
 * @returns {string}
 */
export function normalizeIsbn(value) {
  const s = compactIsbn(value);
  if (isValidIsbn13(s)) return s;
  if (isValidIsbn10(s)) return isbn10to13(s);
  return '';
}

/**
 * Эквивалентны ли два ISBN (10 ↔ 13, дефисы, X).
 * @param {*} a
 * @param {*} b
 * @returns {boolean}
 */
export function equivalentIsbn(a, b) {
  const na = normalizeIsbn(a);
  const nb = normalizeIsbn(b);
  return Boolean(na && nb && na === nb);
}

/** Кандидаты ISBN-подобных последовательностей в тексте. */
const ISBN_TEXT_RE = /(?:97[89][\d\s\-–—]{9,17}\d)|(?:\d[\d\s\-–—]{8,13}[\dXx])/g;

/**
 * Извлекает первый валидный ISBN из произвольного текста/URL.
 * @param {*} text
 * @returns {string}
 */
export function extractIsbnFromText(text) {
  const raw = String(text || '');
  if (!raw) return '';
  const matches = raw.match(ISBN_TEXT_RE) || [];
  for (const match of matches) {
    const isbn = normalizeIsbn(match);
    if (isbn) return isbn;
  }
  return '';
}

/** Все валидные ISBN, которые можно найти в карточке результата. */
function candidateIsbns(result) {
  if (!result || typeof result !== 'object') return [];
  const direct = normalizeIsbn(result.isbn);
  const text = extractIsbnFromText([
    result.title, result.snippet, result.description, result.url,
  ].filter(Boolean).join(' '));
  return [...new Set([direct, text].filter(Boolean))];
}

/** Нормализует строку для сравнения: регистр, ё→е, пунктуация. */
function normalizeText(value) {
  return String(value || '')
    .normalize('NFKC')
    .toLowerCase()
    .replace(/ё/g, 'е')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();
}

function firstAuthor(value) {
  return normalizeText(String(value || '').split(/[,;&]/)[0]);
}

/**
 * Ключ дедупликации: ISBN → название+первый автор → URL.
 * @param {object} result
 * @returns {string}
 */
export function dedupeKey(result) {
  if (!result || typeof result !== 'object') return '';
  const isbn = normalizeIsbn(result.isbn) || extractIsbnFromText(result.url);
  if (isbn) return `isbn:${isbn}`;
  const title = normalizeText(result.title);
  if (title) return `title:${title}|author:${firstAuthor(result.author)}`;
  const url = String(result.url || '').split(/[?#]/)[0].replace(/\/+$/, '').toLowerCase();
  return url ? `url:${url}` : '';
}

/**
 * Качество источника: 1 — неизвестный, 2 — библиотека/каталог/Google/OL,
 * 3 — книжный магазин/издательство/ЛитРес.
 * @param {object} result
 * @returns {1|2|3}
 */
export function sourceQuality(result) {
  let quality = 1;
  const provider = String(result?.source || '').toLowerCase();
  if (PROVIDER_PRIORITY[provider]) quality = Math.max(quality, PROVIDER_PRIORITY[provider]);
  const entry = getSourceEntry(result?.url || result?.domain || '');
  if (entry && TYPE_PRIORITY[entry.type]) quality = Math.max(quality, TYPE_PRIORITY[entry.type]);
  return quality;
}

/** Сколько значимых полей заполнено (0..CORE_FIELDS.length). */
function completeness(result) {
  if (!result || typeof result !== 'object') return 0;
  return CORE_FIELDS.reduce((count, field) => {
    const value = result[field];
    if (field === 'pageCount') return count + (Number(value) > 0 ? 1 : 0);
    return count + (value ? 1 : 0);
  }, 0);
}

/**
 * Детерминированный score результата. Чистая функция.
 * @param {object} result
 * @param {{query?:string, queryIsbn?:string}} [opts]
 * @returns {number}
 */
export function scoreSearchResult(result, { query = '', queryIsbn = '' } = {}) {
  if (!result || typeof result !== 'object') return Number.NEGATIVE_INFINITY;
  const wantIsbn = normalizeIsbn(queryIsbn) || extractIsbnFromText(query);
  const wantText = normalizeText(query);
  const resultIsbn = normalizeIsbn(result.isbn);
  const candidates = candidateIsbns(result);
  let score = 0;

  if (wantIsbn) {
    if (resultIsbn && resultIsbn === wantIsbn) score += 1000;
    else if (candidates.includes(wantIsbn)) score += 800;
  }
  if (resultIsbn) score += 15;

  const title = normalizeText(result.title);
  if (wantText && title) {
    if (title === wantText) score += 120;
    else if (title.startsWith(wantText)) score += 80;
    else if (title.includes(wantText)) score += 50;
    else {
      const tokens = wantText.split(' ').filter(Boolean);
      const hits = tokens.filter((token) => title.includes(token)).length;
      score += tokens.length && hits === tokens.length
        ? 30
        : Math.floor((hits / Math.max(1, tokens.length)) * 20);
    }
  }

  const author = normalizeText(result.author);
  if (wantText && author && author.includes(wantText)) score += 20;
  const snippet = normalizeText(result.snippet);
  if (wantText && snippet && snippet.includes(wantText)) score += 10;

  score += sourceQuality(result) * 10;
  score += completeness(result) * 2;
  if (result.cover || result.thumbnail) score += 3;
  return score;
}

/** Добирает недостающие поля из дубликата, не перезаписывая найденное. */
function mergeRecords(base, extra) {
  const merged = { ...base };
  for (const field of MERGE_FIELDS) {
    if (!merged[field] && extra?.[field]) merged[field] = extra[field];
  }
  return merged;
}

/**
 * Дедуплицирует и ранжирует результаты поиска.
 *
 * @param {object[]} results
 * @param {{query?:string, queryIsbn?:string}} [opts]
 * @returns {object[]} новый массив (входные объекты не мутируются)
 */
export function rankSearchResults(results, { query = '', queryIsbn = '' } = {}) {
  const list = Array.isArray(results) ? results : [];
  const wantIsbn = normalizeIsbn(queryIsbn) || extractIsbnFromText(query);
  const opts = { query, queryIsbn: wantIsbn };
  const groups = new Map();

  list.forEach((result, index) => {
    if (!result || typeof result !== 'object') return;
    const explicitIsbn = normalizeIsbn(result.isbn);
    // Защита от чужой книги: при ISBN-запросе явно другой ISBN отбрасываем.
    if (wantIsbn && explicitIsbn && explicitIsbn !== wantIsbn) return;
    const key = dedupeKey(result) || `index:${index}`;
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push({ result, index });
  });

  const entries = [];
  for (const group of groups.values()) {
    // База — лучший по score элемент группы; при равенстве — первый.
    const best = group.reduce((acc, current) => (
      scoreSearchResult(current.result, opts) > scoreSearchResult(acc.result, opts) ? current : acc
    ));
    let merged = { ...best.result };
    for (const item of group) {
      if (item !== best) merged = mergeRecords(merged, item.result);
    }
    entries.push({ result: merged, index: best.index, score: scoreSearchResult(merged, opts) });
  }

  entries.sort((a, b) => b.score - a.score || a.index - b.index);
  return entries.map((entry) => entry.result);
}
