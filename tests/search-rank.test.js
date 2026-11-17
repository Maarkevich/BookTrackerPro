// ═══════════════════════════════════════════════════════════════════
// 🔖 3.9.6 — SEARCH ORCHESTRATOR (search-rank.js).
//
// Что доказывают тесты (чистые функции, без моков сети):
//   — normalizeIsbn: ISBN-10/13, дефисы, en/em dash, X, контрольная сумма;
//   — equivalentIsbn: ISBN-10 ↔ ISBN-13 — одна и та же книга;
//   — extractIsbnFromText: ISBN из URL/сниппета, мусор не принимается;
//   — exact ISBN match ранжируется выше остальных;
//   — при ISBN-запросе результат с явно ДРУГИМ ISBN отбрасывается;
//   — дедупликация по ISBN и по названию+автору (с добором полей);
//   — одинаковые названия разных авторов не склеиваются;
//   — качество источника учитывается (реестр sources.js);
//   — при равном score сохраняется исходный порядок (детерминизм);
//   — входной массив/объекты не мутируются; пустой вход → [].
// ═══════════════════════════════════════════════════════════════════
import { describe, expect, it } from 'vitest';
import {
  normalizeIsbn,
  equivalentIsbn,
  extractIsbnFromText,
  dedupeKey,
  sourceQuality,
  scoreSearchResult,
  rankSearchResults,
} from '../search-rank.js';

const ISBN13 = '9785170987658';
const ISBN10 = '517098765X';
const OTHER_ISBN13 = '9781566199094';

function deepFreeze(value) {
  if (value && typeof value === 'object') {
    Object.values(value).forEach(deepFreeze);
    Object.freeze(value);
  }
  return value;
}

describe('normalizeIsbn / equivalentIsbn — единый ISBN-контракт', () => {
  it('нормализует ISBN-13 с дефисами, пробелами, en/em dash', () => {
    expect(normalizeIsbn(ISBN13)).toBe(ISBN13);
    expect(normalizeIsbn('978-5-17-098765-8')).toBe(ISBN13);
    expect(normalizeIsbn('978 5 17 098765 8')).toBe(ISBN13);
    expect(normalizeIsbn('978–5–17–098765–8')).toBe(ISBN13);
    expect(normalizeIsbn('978—5—17—098765—8')).toBe(ISBN13);
  });

  it('конвертирует ISBN-10 в ISBN-13 и понимает X', () => {
    expect(normalizeIsbn(ISBN10)).toBe(ISBN13);
    expect(normalizeIsbn('5-17-098765-x')).toBe(ISBN13);
    expect(normalizeIsbn('517 098765 x')).toBe(ISBN13);
  });

  it('невалидная контрольная сумма / не-книжный префикс → пустая строка', () => {
    expect(normalizeIsbn('9785170987650')).toBe(''); // битая контрольная сумма
    expect(normalizeIsbn('4006381333931')).toBe(''); // валидный EAN, но не ISBN
    expect(normalizeIsbn('123')).toBe('');
    expect(normalizeIsbn(null)).toBe('');
  });

  it('equivalentIsbn: 10 и 13 эквивалентны, разные книги — нет', () => {
    expect(equivalentIsbn(ISBN10, ISBN13)).toBe(true);
    expect(equivalentIsbn(ISBN13, '978-5-17-098765-8')).toBe(true);
    expect(equivalentIsbn(ISBN13, OTHER_ISBN13)).toBe(false);
    expect(equivalentIsbn('', ISBN13)).toBe(false);
  });
});

describe('extractIsbnFromText — ISBN из URL и сниппета', () => {
  it('находит ISBN в URL', () => {
    expect(extractIsbnFromText('https://litres.ru/book/978-5-17-098765-8/')).toBe(ISBN13);
  });

  it('находит ISBN в сниппете с подписью', () => {
    expect(extractIsbnFromText('ISBN 978 5 17 098765 8 · 2020')).toBe(ISBN13);
  });

  it('игнорирует мусор и невалидные номера', () => {
    expect(extractIsbnFromText('9785170987650')).toBe('');
    expect(extractIsbnFromText('стр. 450, 2020 год')).toBe('');
    expect(extractIsbnFromText('')).toBe('');
  });
});

describe('sourceQuality / dedupeKey', () => {
  it('качество источника: магазин/издательство > библиотека/каталог > неизвестный', () => {
    expect(sourceQuality({ url: 'https://litres.ru/book/1' })).toBe(3);
    expect(sourceQuality({ url: 'https://eksmo.ru/book/1' })).toBe(3);
    expect(sourceQuality({ url: 'https://rsl.ru/book/1' })).toBe(2);
    expect(sourceQuality({ url: 'https://findbook.ru/book/1' })).toBe(2);
    expect(sourceQuality({ source: 'litres' })).toBe(3);
    expect(sourceQuality({ source: 'google' })).toBe(2);
    expect(sourceQuality({ url: 'https://ozon.ru/book/1' })).toBe(1);
    expect(sourceQuality(null)).toBe(1);
  });

  it('dedupeKey: ISBN приоритетнее названия, иначе название+первый автор', () => {
    expect(dedupeKey({ isbn: ISBN13, title: 'X', author: 'Y' })).toBe(`isbn:${ISBN13}`);
    expect(dedupeKey({ title: 'Мастер и Маргарита', author: 'Булгаков, Михаил' }))
      .toBe('title:мастер и маргарита|author:булгаков');
    expect(dedupeKey({ url: 'https://example.com/a/' })).toBe('url:https://example.com/a');
    expect(dedupeKey({})).toBe('');
  });
});

describe('scoreSearchResult — детерминированный ranking', () => {
  it('exact ISBN match даёт решающее преимущество', () => {
    const exact = scoreSearchResult({ isbn: ISBN13, title: 'A' }, { queryIsbn: ISBN13 });
    const noIsbn = scoreSearchResult({ title: 'A' }, { queryIsbn: ISBN13 });
    const other = scoreSearchResult({ isbn: OTHER_ISBN13, title: 'A' }, { queryIsbn: ISBN13 });
    expect(exact).toBeGreaterThan(noIsbn);
    expect(exact).toBeGreaterThan(other);
  });

  it('точное название > частичное > нерелевантное', () => {
    const query = 'Мастер и Маргарита';
    const exact = scoreSearchResult({ title: 'Мастер и Маргарита', author: 'Булгаков' }, { query });
    const partial = scoreSearchResult({ title: 'Мастер и Маргарита. Коллекционное издание', author: 'Булгаков' }, { query });
    const other = scoreSearchResult({ title: 'Другая книга', author: 'Автор' }, { query });
    expect(exact).toBeGreaterThan(partial);
    expect(partial).toBeGreaterThan(other);
  });
});

describe('rankSearchResults — exact ISBN, дедупликация и порядок', () => {
  it('ставит точное ISBN-совпадение на первое место', () => {
    const results = [
      { title: 'Чужая книга', author: 'Автор', isbn: OTHER_ISBN13, source: 'google' },
      { title: 'Нужная книга', author: 'Автор', isbn: ISBN13, source: 'google' },
      { title: 'Без ISBN', author: 'Автор', source: 'google' },
    ];
    const ranked = rankSearchResults(results, { query: '978-5-17-098765-8' });
    expect(ranked[0].isbn).toBe(ISBN13);
  });

  it('при ISBN-запросе отбрасывает результат с явно другим ISBN', () => {
    const results = [
      { title: 'Чужая книга', isbn: OTHER_ISBN13 },
      { title: 'Нужная книга', isbn: ISBN13 },
    ];
    const ranked = rankSearchResults(results, { queryIsbn: ISBN13 });
    expect(ranked).toHaveLength(1);
    expect(ranked[0].isbn).toBe(ISBN13);
  });

  it('дедуплицирует по ISBN и добирает недостающие поля из дубликата', () => {
    const results = [
      { title: 'Мастер и Маргарита', author: 'Булгаков', isbn: ISBN13, description: '', cover: '' },
      { title: 'Мастер и Маргарита', author: 'Булгаков', isbn: '978-5-17-098765-8', description: 'Описание', cover: 'https://cdn/litres.jpg' },
    ];
    const ranked = rankSearchResults(results, { query: 'Мастер и Маргарита' });
    expect(ranked).toHaveLength(1);
    expect(ranked[0]).toMatchObject({ description: 'Описание', cover: 'https://cdn/litres.jpg' });
  });

  it('дедуплицирует по названию+автору, но не склеивает разных авторов', () => {
    const sameBook = [
      { title: 'Мастер и Маргарита', author: 'Михаил Булгаков', description: '' },
      { title: 'Мастер и Маргарита', author: 'Михаил Булгаков', description: 'Описание', source: 'openlibrary' },
    ];
    const differentAuthors = [
      { title: 'Мастер и Маргарита', author: 'Михаил Булгаков' },
      { title: 'Мастер и Маргарита', author: 'Другой Автор' },
    ];
    expect(rankSearchResults(sameBook)).toHaveLength(1);
    expect(rankSearchResults(differentAuthors)).toHaveLength(2);
  });

  it('учитывает качество источника при равенстве названия', () => {
    const results = [
      { title: 'Книга', author: 'Автор А', url: 'https://ozon.ru/book/1' },
      { title: 'Книга', author: 'Автор Б', url: 'https://litres.ru/book/1' },
    ];
    const ranked = rankSearchResults(results, { query: 'Книга' });
    // Разные авторы → разные записи; у книжного магазина score выше.
    expect(ranked).toHaveLength(2);
    expect(ranked[0].url).toBe('https://litres.ru/book/1');
  });

  it('при равном score сохраняет исходный порядок (стабильность)', () => {
    const results = [
      { title: 'Первая', author: 'Автор' },
      { title: 'Вторая', author: 'Автор' },
    ];
    const ranked = rankSearchResults(results, { query: 'Совсем другой запрос' });
    expect(ranked.map((r) => r.title)).toEqual(['Первая', 'Вторая']);
  });

  it('не мутирует входной массив и объекты', () => {
    const results = deepFreeze([
      { title: 'Мастер и Маргарита', author: 'Булгаков', isbn: ISBN13, description: '' },
      { title: 'Мастер и Маргарита', author: 'Булгаков', isbn: '978-5-17-098765-8', description: 'Описание' },
    ]);
    const snapshot = JSON.stringify(results);
    const ranked = rankSearchResults(results, { query: 'Мастер и Маргарита' });
    expect(ranked).toHaveLength(1);
    expect(JSON.stringify(results)).toBe(snapshot);
    expect(ranked[0]).not.toBe(results[0]);
  });

  it('пустой/невалидный вход → []', () => {
    expect(rankSearchResults([])).toEqual([]);
    expect(rankSearchResults(null)).toEqual([]);
    expect(rankSearchResults([null, undefined, 'str', 42])).toEqual([]);
  });
});
