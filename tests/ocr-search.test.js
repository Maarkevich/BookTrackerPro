// ═══════════════════════════════════════════════════════════════════
// 🔖 3.9.8 — OCR → ПОИСК: разбор распознанного текста (ocr-search.js).
//
// Что доказывают тесты (чистые функции, без Tesseract и сети):
//   — ISBN находится в чистом тексте и в тексте с типичными OCR-заменами
//     (O→0, l→1, S→5, B→8, Z→2, T→7), но ПОПРАВКА не изобретает ISBN там,
//     где его нет: контрольная сумма и префикс 978/979 обязательны;
//   — название и автор берутся из типичной титульной страницы, шум
//     («Роман», «стр. 12», «ISBN …», номер страницы) не попадает в query;
//   — confidence отражает полноту распознавания;
//   — searchStrategies даёт только явные сценарии: пустой анализ → пустой
//     список (UI не имеет права запускать поиск по ''), AI-сценарий
//     появляется только при настроенном AI;
//   — модуль чистый: без fetch/DOM/IndexedDB.
// ═══════════════════════════════════════════════════════════════════
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { extractOcrIsbn, analyzeOcrText, searchStrategies } from '../ocr-search.js';

const ISBN13 = '9785170987658';

describe('extractOcrIsbn — ISBN из распознанного текста', () => {
  it('берёт честный ISBN (с дефисами и пробелами)', () => {
    expect(extractOcrIsbn(`Мастер и Маргарита\nISBN 978-5-17-098765-8\nРоман`)).toBe(ISBN13);
    expect(extractOcrIsbn('ISBN 978 5 17 098765 8')).toBe(ISBN13);
  });

  it('исправляет типичные OCR-замены и проверяет контрольную сумму', () => {
    // O вместо 0, l вместо 1, S вместо 5
    expect(extractOcrIsbn('ISBN 978-5-l7-09876S-8')).toBe(ISBN13);
    expect(extractOcrIsbn('978517O987658')).toBe(ISBN13);
  });

  it('не изобретает ISBN из мусора (битая сумма / не-книжный префикс)', () => {
    expect(extractOcrIsbn('9785170987650')).toBe('');     // неверная контрольная сумма
    expect(extractOcrIsbn('4006381333931')).toBe('');     // EAN-13 не книги
    expect(extractOcrIsbn('стр. 450, 2020')).toBe('');
    expect(extractOcrIsbn('')).toBe('');
  });
});

describe('analyzeOcrText — название, автор, запрос', () => {
  it('разбирает титульную страницу: автор, название, ISBN', () => {
    const text = [
      'МИХАИЛ БУЛГАКОВ',
      'Мастер и Маргарита',
      'Роман',
      'стр. 3',
      `ISBN ${ISBN13}`,
    ].join('\n');
    const a = analyzeOcrText(text);
    expect(a.isbn).toBe(ISBN13);
    expect(a.title).toBe('Мастер и Маргарита');
    expect(a.author).toBe('МИХАИЛ БУЛГАКОВ');
    expect(a.query).toContain('Мастер и Маргарита');
    expect(a.query).not.toMatch(/роман|isbn|стр/i);
    expect(a.confidence).toBe(0.9);
  });

  it('работает и когда название стоит выше автора', () => {
    const a = analyzeOcrText('Мастер и Маргарита\nБулгаков Михаил\nАСТ, 2020');
    expect(a.title).toBe('Мастер и Маргарита');
    expect(a.author).toContain('Булгаков');
    expect(a.confidence).toBe(0.7);
  });

  it('без автора даёт меньшую уверенность, без ничего — нулевую', () => {
    const onlyTitle = analyzeOcrText('Мастер и Маргарита\nРоман в двух частях');
    expect(onlyTitle.title).toBe('Мастер и Маргарита');
    expect(onlyTitle.confidence).toBe(0.5);

    const empty = analyzeOcrText('   \n\n  ');
    expect(empty).toMatchObject({ isbn: '', title: '', author: '', query: '', confidence: 0 });
    expect(empty.excerpt).toBe('');
  });

  it('шумовые строки не становятся названием', () => {
    const a = analyzeOcrText('12\nстр. 12\nISBN: 978-5-17\nЦена 899 руб');
    expect(a.title).toBe('');
    expect(a.isbn).toBe(''); // обрезанный ISBN не принимаем
  });

  it('excerpt ограничен по длине (для безопасного превью в UI)', () => {
    const a = analyzeOcrText('А'.repeat(500));
    expect(a.excerpt.length).toBeLessThanOrEqual(240);
  });
});

describe('searchStrategies — только явные сценарии пользователя', () => {
  it('ISBN даёт сценарий isbn + web, AI — только при настроенном AI', () => {
    const analysis = analyzeOcrText('Булгаков Михаил\nМастер и Маргарита\nISBN 978-5-17-098765-8');
    const ids = searchStrategies(analysis, { aiConfigured: true }).map((s) => s.id);
    expect(ids).toEqual(['isbn', 'web', 'ai']);
    expect(searchStrategies(analysis, { aiConfigured: false }).map((s) => s.id)).toEqual(['isbn', 'web']);
  });

  it('AI-сценарий использует ISBN, когда он есть (точность важнее)', () => {
    const analysis = analyzeOcrText('Булгаков Михаил\nМастер и Маргарита\nISBN 978-5-17-098765-8');
    const ai = searchStrategies(analysis, { aiConfigured: true }).find((s) => s.id === 'ai');
    expect(ai.value).toBe(ISBN13);
  });

  it('пустой анализ → пустой список: поиск по "" невозможен', () => {
    expect(searchStrategies(analyzeOcrText(''))).toEqual([]);
    expect(searchStrategies({})).toEqual([]);
    expect(searchStrategies(null)).toEqual([]);
  });

  it('без ISBN остаются только текстовые сценарии', () => {
    const analysis = analyzeOcrText('Булгаков Михаил\nМастер и Маргарита');
    expect(searchStrategies(analysis).map((s) => s.id)).toEqual(['web']);
  });
});

describe('ocr-search.js — чистота модуля', () => {
  /** Только код: комментарии (в т.ч. шапка с названиями технологий) не проверяем. */
  function code() {
    const src = readFileSync(fileURLToPath(new URL('../ocr-search.js', import.meta.url)), 'utf8');
    return src.split('\n').filter((line) => !/^\s*(\/\/|\*|\/\*)/.test(line)).join('\n');
  }

  it('нет сети, DOM и IndexedDB', () => {
    expect(code()).not.toMatch(/\bfetch\s*\(/);
    expect(code()).not.toMatch(/\bdocument\b|\bwindow\b/);
    expect(code()).not.toMatch(/indexedDB|openDB|tesseract/i);
  });

  it('ISBN-контракт не дублируется: используется search-rank.js', () => {
    expect(code()).toMatch(/from '\.\/search-rank\.js'/);
    expect(code()).toMatch(/extractIsbnFromText, normalizeIsbn/);
  });
});
