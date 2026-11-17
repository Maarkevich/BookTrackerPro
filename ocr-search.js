// ═══════════════════════════════════════════════════════════════════
// 🔖 3.9.8 — OCR → ПОИСК КНИГИ: разбор распознанного текста.
//
// Модуль ЧИСТЫЙ: без сети, без DOM, без IndexedDB, без Tesseract.
// Сюда попадает текст, который приложение получает после
// captureQuoteByPhoto(), — здесь он превращается в кандидата на поиск.
// НИЧЕГО НЕ ИЩЕТ САМ — сценарий (по ISBN / в интернете / через AI)
// выбирает пользователь.
//
// Контракт:
//   extractOcrIsbn(text)      → ISBN-13 после OCR-поправок (или '')
//   analyzeOcrText(text)      → { isbn, title, author, query, confidence, excerpt }
//   searchStrategies(analysis)→ список вариантов поиска для подтверждения
//
// Правила:
//   — ISBN: сначала честное извлечение (search-rank.js), при неудаче —
//     подмена типичных OCR-путаниц (O→0, l→1, S→5, B→8, Z→2, T→7, …)
//     с ОБЯЗАТЕЛЬНОЙ проверкой контрольной суммы. Поэтому поправка не
//     может превратить мусор в «настоящий» ISBN: 1 из 10 случайных
//     последовательностей проходит проверку, а не-книжные префиксы
//     (978/979) отсекаются.
//   — название/автор: построчные эвристики для русских колонтитулов;
//     шум (номера страниц, «стр. 12», цена, «роман», «том 2») отбрасывается.
//   — пустой/nerasпознанный вход → пустые поля и пустой список сценариев
//     (UI обязан показать подсказку, а не молча искать '').
// ═══════════════════════════════════════════════════════════════════
import { extractIsbnFromText, normalizeIsbn } from './search-rank.js';

/** Одна лучшая OCR-поправка на символ (детерминизм важнее полноты). */
const OCR_LOOKALIKE = Object.freeze({
  O: '0', o: '0', Q: '0', q: '0', D: '0', d: '0',
  I: '1', l: '1', L: '1', '|': '1', '!': '1', '[': '1', ']': '1', i: '1',
  Z: '2', z: '2', R: '2', r: '2',
  E: '3', é: '3',
  S: '5', s: '5', '$': '5',
  G: '6', g: '6',
  T: '7', t: '7',
  B: '8', b: '8',
  U: '0',
});

/** Строки, которые никогда не являются названием/автором. */
const NOISE_RE = /^(?:стр\.?\s*\d+|\d{1,4}\s*(?:стр\.?|из\.?)|\d+\/\d+|price|цена|стоимость|isbn[:\s]|год\s*изда|изд-?во\b|издательство)/i;
/** Колонтитулы и служебные маркеры. */
const SERIES_RE = /^(?:роман|повесть|сборник|рассказ|книга|том|часть|серия|пер\.?\s+с\s+|глава)\b/i;

/** Схлопывает пробелы и вычищает управляющие символы строки. */
function cleanLine(line) {
  return String(line || '')
    .replace(/[\u0000-\u001f\u007f]/g, ' ')
    .replace(/[«»"“”]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function letterCount(value) {
  return (String(value || '').match(/\p{L}/gu) || []).length;
}

/**
 * Символы, которые могут попасть в «ISBN-подобный» участок OCR-текста:
 * цифры, разделители и буквы, похожие на цифры (см. OCR_LOOKALIKE).
 */
const ISBN_CHARS = "\\d\\s\\-\\u2013\\u2014.,:OoQqDdIiLl!|ZzRrSsBbGgTtEe$";
const ISBN_FRAGMENT_RE = new RegExp(
  `(?:97[89OoQqDdZzRrSsBbGgTtEe][${ISBN_CHARS}]{6,26})|(?:\\d[${ISBN_CHARS}]{7,16}[Xx])`,
  'g',
);

/** Кандидатные «ISBN-подобные» участки текста. */
function isbnFragments(text) {
  return String(text || '').match(ISBN_FRAGMENT_RE) || [];
}

function applyOcrFixes(fragment) {
  return [...fragment].map((ch) => (/[0-9Xx]/.test(ch) ? ch : (OCR_LOOKALIKE[ch] || ch))).join('');
}

/**
 * ISBN из OCR-текста: сначала честное извлечение, затем поправка
 * типичных замен Tesseract с проверкой контрольной суммы.
 * @param {string} text
 * @returns {string} ISBN-13 или ''
 */
export function extractOcrIsbn(text) {
  const direct = extractIsbnFromText(text);
  if (direct) return direct;
  for (const fragment of isbnFragments(text)) {
    const fixed = applyOcrFixes(fragment);
    const isbn = normalizeIsbn(fixed);
    if (isbn) return isbn;
    // иногда OCR «склеивает» фрагмент с шумом — перебираем окна по 13
    const compact = fixed.replace(/[\s\-–—.,]/g, '');
    for (let i = 0; i + 13 <= compact.length; i++) {
      const candidate = normalizeIsbn(compact.slice(i, i + 13));
      if (candidate) return candidate;
    }
  }
  return '';
}

/** Имя+фамилия (± отчество): 2–4 слова с заглавной буквы, без цифр. */
const AUTHOR_RE = /^[А-ЯЁA-Z][\p{L}'’-]{1,}(?:\s+[А-ЯЁA-Z][\p{L}'’-]{1,}){1,3}$/u;

function looksLikeAuthor(line) {
  const value = cleanLine(line);
  if (!value || /\d/.test(value)) return false;
  if (!AUTHOR_RE.test(value)) return false;
  return !SERIES_RE.test(value) && !NOISE_RE.test(value);
}

function looksLikeTitle(line) {
  const value = cleanLine(line);
  if (!value || value.length < 4 || letterCount(value) < 4) return false;
  if (/^\d/.test(value)) return false;
  if (NOISE_RE.test(value) || SERIES_RE.test(value)) return false;
  return true;
}

/**
 * Разбирает распознанный текст в кандидата на поиск.
 * @param {string} text — текст после OCR (и после правки пользователем)
 * @returns {{isbn:string,title:string,author:string,query:string,confidence:number,excerpt:string}}
 */
export function analyzeOcrText(text) {
  const raw = String(text || '');
  const lines = raw.split(/\r?\n/).map(cleanLine).filter(Boolean);
  const isbn = extractOcrIsbn(raw);

  let author = '';
  let title = '';
  for (let i = 0; i < Math.min(lines.length, 8); i++) {
    const line = lines[i];
    if (!author && looksLikeAuthor(line)) { author = line; continue; }
    if (!title && !looksLikeAuthor(line) && looksLikeTitle(line)) title = line;
  }
  // название обычно печатается крупнее автора: если первая содержательная
  // строка — фамилия, а вторая похожа на заголовок, порядок соблюдён выше.

  const query = [title, author].filter(Boolean).join(' ').trim();
  let confidence = 0;
  if (isbn) confidence = 0.9;
  else if (query && title && author) confidence = 0.7;
  else if (query) confidence = 0.5;

  return {
    isbn,
    title,
    author,
    query: query || isbn,
    confidence,
    excerpt: raw.replace(/\s+/g, ' ').trim().slice(0, 240),
  };
}

/**
 * Сценарии поиска для ПОДТВЕРЖДЕНИЯ пользователем.
 * Пустой массив — значит распознавать нечего: UI должен попросить
 * ввести запрос вручную, а не запускать поиск по ''.
 *
 * @param {object} analysis — analyzeOcrText()
 * @param {{aiConfigured?:boolean}} [opts]
 * @returns {Array<{id:string,label:string,value:string}>}
 */
export function searchStrategies(analysis, { aiConfigured = false } = {}) {
  const found = analysis || {};
  const list = [];
  if (found.isbn) list.push({ id: 'isbn', label: 'Искать по ISBN', value: found.isbn });
  if (found.query) list.push({ id: 'web', label: 'Искать в интернете', value: found.query });
  if (found.query && aiConfigured) {
    list.push({ id: 'ai', label: 'AI-поиск', value: found.isbn || found.query });
  }
  return list;
}
