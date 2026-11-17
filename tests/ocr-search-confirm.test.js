// ═══════════════════════════════════════════════════════════════════
// 🔖 3.9.8 — OCR → поиск: подтверждение пользователя (jsdom).
//
// Что доказывают тесты (реальный рендер оверлея + реальный клик):
//   — пока пользователь НЕ нажал кнопку, поиск не запускается (ни одного
//     вызова onWeb/onAi/onIsbn, ни одной сетевой операции);
//   — «По ISBN» → запускается именно ISBN-каскад с распознанным ISBN;
//   — «В интернете» → запускается обычный поиск, запрос можно отредактировать
//     в окне подтверждения (правка пользователя важнее эвристики);
//   — AI-кнопка есть только при настроенном AI и использует ISBN, если он найден;
//   — «Отмена» закрывает окно и ничего не ищет;
//   — пустой запрос → поиска нет (защита от запроса по '');
//   — распознанный текст экранируется (XSS из OCR-текста невозможен);
//   — оверлей снимается из back-стека (нет утечки overlay-состояния).
// ═══════════════════════════════════════════════════════════════════
// @vitest-environment jsdom
import 'fake-indexeddb/auto';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { openOcrSearchConfirm } from '../app.js';
import { analyzeOcrText } from '../ocr-search.js';

const ISBN13 = '9785170987658';
const TITLE_PAGE = `Булгаков Михаил\nМастер и Маргарита\nРоман\nISBN ${ISBN13}`;

function formStub() {
  const els = new Map([
    ['#bf-webquery', { value: '' }],
    ['#bf-ai-query', { value: '' }],
  ]);
  return { els, querySelector: (sel) => els.get(sel) || null };
}

function open(analysis = analyzeOcrText(TITLE_PAGE), hooks = {}, opts = {}) {
  // окно перед каждым вызовом чистим: иначе второй open() найдёт первый оверлей
  document.querySelectorAll('.overlay').forEach((el) => el.remove());
  const fb = formStub();
  const calls = { isbn: [], web: [], ai: [] };
  openOcrSearchConfirm(fb, analysis, {
    aiConfigured: opts.aiConfigured ?? false,
    onIsbn: (v) => calls.isbn.push(v),
    onWeb: (v) => calls.web.push(v),
    onAi: (v) => calls.ai.push(v),
    ...hooks,
  });
  return { fb, calls, overlay: document.querySelector('.overlay') };
}

const click = (el) => el.dispatchEvent(new MouseEvent('click', { bubbles: true }));
const findBtn = (root, sel) => root.querySelector(sel);

afterEach(() => {
  document.querySelectorAll('.overlay').forEach((el) => el.remove());
  vi.unstubAllGlobals();
});

describe('openOcrSearchConfirm — подтверждение перед поиском', () => {
  it('без клика поиск не запускается', () => {
    const fetchSpy = vi.fn();
    vi.stubGlobal('fetch', fetchSpy);
    const { calls, overlay } = open();
    expect(overlay).toBeTruthy();
    expect(calls.isbn).toEqual([]);
    expect(calls.web).toEqual([]);
    expect(calls.ai).toEqual([]);
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it('показывает распознанные ISBN, название и автора', () => {
    const { overlay } = open();
    expect(overlay.textContent).toContain(ISBN13);
    expect(overlay.textContent).toContain('Мастер и Маргарита');
    expect(overlay.textContent).toContain('Булгаков Михаил');
    expect(findBtn(overlay, '#ocrs-query').value).toBe(ISBN13);
  });

  it('кнопка «По ISBN» запускает ISBN-каскад с распознанным ISBN и закрывает окно', () => {
    const { calls, overlay } = open();
    click(findBtn(overlay, '[data-strategy="isbn"]'));
    expect(calls.isbn).toEqual([ISBN13]);
    expect(calls.web).toEqual([]);
    expect(document.querySelector('.overlay')).toBeNull();
  });

  it('правка запроса в окне важнее эвристики: «В интернете» ищет отредактированное', () => {
    const { calls, overlay } = open();
    const input = findBtn(overlay, '#ocrs-query');
    input.value = 'Мастер и Маргарита Булгаков';
    click(findBtn(overlay, '[data-strategy="web"]'));
    expect(calls.web).toEqual(['Мастер и Маргарита Булгаков']);
    expect(document.querySelector('.overlay')).toBeNull();
  });

  it('без правки «В интернете» использует собранный запрос (название + автор)', () => {
    const analysis = analyzeOcrText('Булгаков Михаил\nМастер и Маргарита');
    const { calls, overlay } = open(analysis);
    click(findBtn(overlay, '[data-strategy="web"]'));
    expect(calls.web).toEqual(['Мастер и Маргарита Булгаков Михаил']);
  });

  it('AI-кнопка появляется только при настроенном AI и берёт ISBN', () => {
    const withoutAi = open();
    expect(findBtn(withoutAi.overlay, '[data-strategy="ai"]')).toBeNull();

    const withAi = open(analyzeOcrText(TITLE_PAGE), {}, { aiConfigured: true });
    click(findBtn(withAi.overlay, '[data-strategy="ai"]'));
    expect(withAi.calls.ai).toEqual([ISBN13]);
  });

  it('Enter в поле запроса запускает первый сценарий (и только его)', () => {
    const { calls, overlay } = open();
    findBtn(overlay, '#ocrs-query')
      .dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    expect(calls.isbn).toEqual([ISBN13]);
    expect(calls.web).toEqual([]);
  });

  it('«Отмена» закрывает окно и ничего не ищет', () => {
    const { calls, overlay } = open();
    click(findBtn(overlay, '.ocrs-cancel'));
    expect(calls.isbn.concat(calls.web, calls.ai)).toEqual([]);
    expect(document.querySelector('.overlay')).toBeNull();
  });

  it('пустой распознанный текст: сценариев нет, поиск по "" не запускается', () => {
    const fetchSpy = vi.fn();
    vi.stubGlobal('fetch', fetchSpy);
    const { calls, overlay } = open(analyzeOcrText('   '));
    expect(overlay.textContent).toMatch(/не распознаны/i);
    const btn = findBtn(overlay, '[data-strategy="web"]');
    expect(btn).toBeTruthy();               // оставить можно только ручной путь
    click(btn);                             // поле пустое
    expect(calls.web).toEqual([]);
    expect(calls.isbn).toEqual([]);
    expect(fetchSpy).not.toHaveBeenCalled();
    expect(document.querySelector('.overlay')).toBeTruthy(); // окно не закрыто
  });

  it('кастомный запрос без ISBN: кнопка «По ISBN» отсутствует', () => {
    const { overlay } = open(analyzeOcrText('Булгаков Михаил\nМастер и Маргарита'));
    expect(findBtn(overlay, '[data-strategy="isbn"]')).toBeNull();
    expect(findBtn(overlay, '[data-strategy="web"]')).toBeTruthy();
  });

  it('распознанный текст безопасен: разметка из OCR не выполняется', () => {
    const malicious = analyzeOcrText('<img src=x onerror=alert(1)>\n<title>Книга</title>');
    const { overlay } = open(malicious);
    expect(overlay.innerHTML).not.toContain('<img src=x');
    expect(overlay.innerHTML).not.toContain('<title>');
    expect(overlay.querySelectorAll('img')).toHaveLength(0);
    expect(overlay.textContent).toContain('<img src=x onerror=alert(1)>');
  });

  it('закрытие через крестик и клик по фону тоже ничего не ищут', () => {
    const a = open();
    click(findBtn(a.overlay, '.ocrs-close'));
    expect(document.querySelector('.overlay')).toBeNull();
    expect(a.calls.isbn.concat(a.calls.web, a.calls.ai)).toEqual([]);

    const b = open();
    click(b.overlay); // клик по самому оверлею = фон
    expect(document.querySelector('.overlay')).toBeNull();
    expect(b.calls.isbn.concat(b.calls.web, b.calls.ai)).toEqual([]);
  });
});

// ── Контракт подключения OCR → поиска в app.js (текст модуля) ──
// В jsdom-окружении vitest import.meta.url не file:// — читаем от cwd
// (паттерн tests/background-sync.test.js).
const APP_SRC = readFileSync(path.resolve(process.cwd(), 'app.js'), 'utf8');

describe('3.9.8: OCR-поиск подключён к форме книги', () => {
  it('в форме есть кнопка, ведущая в handleOcrBookSearch', () => {
    expect(APP_SRC).toContain('id="bf-ocr-search"');
    expect(APP_SRC).toContain("querySelector('#bf-ocr-search')");
    expect(APP_SRC).toContain("addEventListener('click', () => handleOcrBookSearch(fb))");
  });

  it('поток: проверка OCR → распознавание → только окно подтверждения', () => {
    const start = APP_SRC.indexOf('async function handleOcrBookSearch(');
    expect(start).toBeGreaterThan(-1);
    const body = APP_SRC.slice(start, APP_SRC.indexOf('\n}', start));
    expect(body).toMatch(/checkOcrSupport\(\)/);
    // оффлайн: OCR работает, если комплект ресурсов уже в runtime-кеше
    expect(body).toMatch(/isOcrReadyOffline\(\)/);
    expect(body).toMatch(/captureQuoteByPhoto\(\)/);
    expect(body).toMatch(/openOcrSearchConfirm\(fb, analyzeOcrText\(text\)\)/);
    // сам поиск за пределы окна подтверждения не уходит
    expect(body).not.toMatch(/handleWebSearch\(|handleAiBookSearch\(|handleIsbnLookup\(/);
  });

  it('отмена распознавания не запускает сеть', () => {
    const start = APP_SRC.indexOf('async function handleOcrBookSearch(');
    const body = APP_SRC.slice(start, APP_SRC.indexOf('\n}', start));
    expect(body).toMatch(/if \(!text\) return;/);
  });
});
