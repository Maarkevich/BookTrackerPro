// @vitest-environment jsdom
import 'fake-indexeddb/auto';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  ensureShelvesConfig,
  buildShelvesData,
  layoutSpineAuthor,
  layoutSpineTitle,
  computeShelfBookDimensions,
  measureRowOverflow,
  renderShelvesView,
  saveShelfAssetBlob,
  setCachedSpineAspect,
  setShelfArrangeMode,
  MAX_DECOR_SIZE,
  FLIP_UI_REVEAL_DELAY_MS,
  FLIP_CLOSE_DURATION_MS,
} from '../shelves.js';
import { sanitizeSettingsForExport } from '../db.js';
import { icon } from '../icons.js';

afterEach(() => {
  document.body.innerHTML = '';
  setShelfArrangeMode(false);
  vi.useRealTimers();
});

const SAMPLE_BOOKS = [
  { id: 'b1', title: 'Я еду домой', author: 'Андрей Круз', series: 'Эпоха мёртвых', seriesNumber: 1, pageCount: 380, status: 'reading' },
  { id: 'b2', title: 'Москва', author: 'Андрей Круз', series: 'Эпоха мёртвых', seriesNumber: 2, pageCount: 420, status: 'finished' },
  { id: 'b3', title: 'Возле Тьмы. Чужой', author: 'Андрей и Мария Круз', series: 'На пороге тьмы', seriesNumber: 3, pageCount: 350, status: 'finished' },
];

describe('shelves.js & drawer UI — режим Полки (v3.9.13)', () => {
  it('index.html: списки Подборки, Серии и Фильтры в левом меню скрыты (.hidden) по умолчанию', () => {
    const html = readFileSync(resolve(process.cwd(), 'index.html'), 'utf8');
    const doc = new DOMParser().parseFromString(html, 'text/html');
    for (const id of ['drawer-collections', 'drawer-series', 'drawer-filters']) {
      const el = doc.getElementById(id);
      expect(el).not.toBeNull();
      expect(el.classList.contains('hidden')).toBe(true);
    }
    for (const tid of ['drawer-title-collections', 'drawer-title-series', 'drawer-title-filters']) {
      expect(doc.getElementById(tid)?.getAttribute('aria-expanded')).toBe('false');
    }
    expect(icon('gear', 18)).toContain('M19.4 15a1.65 1.65');
  });

  it('ensureShelvesConfig поддерживает декор до 280 px, цвет среза страниц, свободные отступы и выравнивание полки', () => {
    const cfg = ensureShelvesConfig({
      bookScale: 120,
      bookEdgeColors: { b1: '#d9ad4b' },
      bookOffsets: { b2: 145 },
      shelfOverrides: { 'series:Эпоха мёртвых': { align: 'center', plaqueColor: '#214d3c' } },
      decors: [{ id: 'd1', size: 999, position: 'after:2' }],
    });
    expect(MAX_DECOR_SIZE).toBe(280);
    expect(cfg.decors[0].size).toBe(280);
    expect(cfg.bookEdgeColors.b1).toBe('#d9ad4b');
    expect(cfg.bookOffsets.b2).toBe(145);
    expect(cfg.shelfOverrides['series:Эпоха мёртвых'].align).toBe('center');
  });

  it('layoutSpineAuthor размещает 2 слова в 2 строки полностью с подгонкой шрифта, а 3+ слов / соавторов — в несколько строк', () => {
    const twoWords = layoutSpineAuthor('Ислам Ханипаев', 31);
    expect(twoWords.lines).toEqual(['Ислам', 'Ханипаев']);
    expect(twoWords.fontSizePx).toBeLessThan(8.5);
    expect(twoWords.fontSizePx).toBeGreaterThanOrEqual(5);

    const coAuthors = layoutSpineAuthor('Андрей и Мария Круз', 31);
    expect(coAuthors.lines.length).toBeGreaterThanOrEqual(3);
    expect(coAuthors.lines.join(' ')).toBe('Андрей и Мария Круз');

    const threeWords = layoutSpineAuthor('Эрих Мария Ремарк', 30);
    expect(threeWords.lines).toEqual(['Эрих', 'Мария', 'Ремарк']);
  });

  it('computeShelfBookDimensions не раздувает ширину книг с 2-строчным названием и учитывает пропорции фото корешка', () => {
    const cfg = ensureShelvesConfig({});
    const oneLineBook = computeShelfBookDimensions({ id: 'x1', pageCount: 320 }, cfg, { lineCount: 1 });
    const twoLineBook = computeShelfBookDimensions({ id: 'x1', pageCount: 320 }, cfg, { lineCount: 2 });
    expect(twoLineBook.width).toBe(oneLineBook.width);
    expect(twoLineBook.width).toBeLessThanOrEqual(36);

    const twoLineTitle = layoutSpineTitle('Луна 84. Перерождение');
    expect(twoLineTitle.lines).toHaveLength(2);

    const thinPhoto = computeShelfBookDimensions(SAMPLE_BOOKS[0], cfg, { hasCustomSpine: true, customSpineAspect: 0.14 });
    const thickPhoto = computeShelfBookDimensions(SAMPLE_BOOKS[0], cfg, { hasCustomSpine: true, customSpineAspect: 0.34 });
    expect(thickPhoto.width).toBeGreaterThan(thinPhoto.width + 25);
  });

  it('свободное расположение книг на неполной полке: bookOffsets применяет отступ, align выравнивает полку, а прокрутка включается только при переполнении', async () => {
    const host = document.createElement('div');
    document.body.appendChild(host);
    setShelfArrangeMode(true);

    await renderShelvesView(host, SAMPLE_BOOKS, [], {
      shelves: {
        grouping: 'series',
        bookOffsets: { b2: 110 },
        shelfOverrides: { 'series:Эпоха мёртвых': { align: 'center' } },
      },
    });

    expect(host.querySelector('.shelves-stage.is-arrange-mode')).not.toBeNull();
    const epohaRow = host.querySelector('[data-shelf-row="series:Эпоха мёртвых"]');
    expect(epohaRow.classList.contains('shelf-align-center')).toBe(true);
    const b2El = host.querySelector('.shelf-book[data-book-id="b2"]');
    expect(b2El.style.marginLeft).toBe('110px');

    Object.defineProperty(epohaRow, 'clientWidth', { value: 420, configurable: true });
    expect(measureRowOverflow(epohaRow)).toBe(false);
  });

  it('статичный полноэкранный фон (.shelves-bg-fixed) выбирает альбомный 16:9 на широком экране, а текстура доски цельная (100% 100%)', async () => {
    const origCreate = URL.createObjectURL;
    const origRevoke = URL.revokeObjectURL;
    let seq = 0;
    URL.createObjectURL = () => `blob:https://example.test/bg-${++seq}`;
    URL.revokeObjectURL = () => {};
    const origW = window.innerWidth;
    const origH = window.innerHeight;
    try {
      await saveShelfAssetBlob('shelf_bg', new Blob([new Uint8Array(400).fill(1)], { type: 'image/jpeg' }));
      await saveShelfAssetBlob('shelf_bg_landscape', new Blob([new Uint8Array(400).fill(2)], { type: 'image/jpeg' }));
      await saveShelfAssetBlob('shelf_plank', new Blob([new Uint8Array(400).fill(3)], { type: 'image/jpeg' }));

      Object.defineProperty(window, 'innerWidth', { value: 1280, configurable: true });
      Object.defineProperty(window, 'innerHeight', { value: 800, configurable: true });

      const host = document.createElement('div');
      document.body.appendChild(host);
      await renderShelvesView(host, SAMPLE_BOOKS, [], {
        shelves: {
          grouping: 'series',
          background: 'custom',
          plankStyle: 'custom',
          plankTextureMode: 'stretch',
        },
      });

      const fixedBg = host.querySelector('.shelves-bg-fixed');
      expect(fixedBg.style.backgroundImage).toContain('blob:https://example.test/bg-2');
      const plank = host.querySelector('.shelf-plank');
      expect(plank.style.backgroundSize).toBe('100% 100%');
      expect(plank.style.backgroundRepeat).toBe('no-repeat');
    } finally {
      URL.createObjectURL = origCreate;
      URL.revokeObjectURL = origRevoke;
      Object.defineProperty(window, 'innerWidth', { value: origW, configurable: true });
      Object.defineProperty(window, 'innerHeight', { value: origH, configurable: true });
    }
  });

  it('3D-книга имеет идентичный корешок с полки, скруглённый шарнир, объёмный срез страниц с живой сменой цвета и обратную анимацию закрытия (+ режим без поворота для книг обложкой)', async () => {
    vi.useFakeTimers();
    const host = document.createElement('div');
    document.body.appendChild(host);
    let savedSilentCfg = null;

    await renderShelvesView(host, SAMPLE_BOOKS, [], {
      shelves: {
        grouping: 'series',
        bookDisplay: { b2: 'cover' },
        bookEdgeColors: { b3: '#d9ad4b' },
      },
    }, {
      onSaveConfigSilent: async (next) => { savedSilentCfg = next; },
    });

    // 1) Книга КОРЕШКОМ ВПЕРЁД (b3 — «Возле Тьмы. Чужой», «Андрей и Мария Круз», #3)
    const spineBookOnShelf = host.querySelector('.shelf-book[data-book-id="b3"]');
    const shelfSpineInnerHtml = spineBookOnShelf.innerHTML.trim();
    spineBookOnShelf.click();

    // Исходный корешок на полке скрыт (.is-flying-away), пока его 3D-копия вылетает с полки
    expect(spineBookOnShelf.classList.contains('is-flying-away')).toBe(true);

    const flipCard = document.querySelector('.shelf-flip-card');
    expect(flipCard.classList.contains('is-spine-mode')).toBe(true);
    expect(flipCard.classList.contains('is-entering-flight')).toBe(true);

    // Корешок 3D-книги 100% идентичен корешку на полке (автор, многострочное название, номер серии)
    const cloneSpine = flipCard.querySelector('.shelf-flip-spine-clone');
    expect(cloneSpine.innerHTML.trim()).toBe(shelfSpineInnerHtml);

    // Присутствуют скруглённый переплётный шарнир и 3 грани среза страниц с золотым обрезом
    expect(flipCard.querySelector('.shelf-flip-3d-hinge')).not.toBeNull();
    expect(flipCard.querySelectorAll('.shelf-flip-pages')).toHaveLength(3);
    const book3d = flipCard.querySelector('#sf-3d-book');
    expect(book3d.style.getPropertyValue('--edge-color')).toBe('#d9ad4b');

    // После вылета проявляется интерфейс, где можно вживую сменить цвет среза страниц
    vi.advanceTimersByTime(FLIP_UI_REVEAL_DELAY_MS + 40);
    expect(flipCard.classList.contains('is-ui-visible')).toBe(true);

    const crimsonDot = flipCard.querySelector('[data-sf-edge="#a3242b"]');
    crimsonDot.click();
    await Promise.resolve();
    expect(book3d.style.getPropertyValue('--edge-color')).toBe('#a3242b');
    expect(savedSilentCfg?.bookEdgeColors?.b3).toBe('#a3242b');

    // Закрытие запускает ОБРАТНУЮ анимацию: UI вокруг обложки исчезает сразу, книга улетает на полку корешком вперёд
    flipCard.querySelector('#sf-close').click();
    await Promise.resolve();
    expect(flipCard.classList.contains('is-ui-visible')).toBe(false);
    expect(flipCard.classList.contains('is-closing-flight')).toBe(true);
    expect(document.querySelector('.shelf-flip-overlay')).not.toBeNull();

    vi.advanceTimersByTime(FLIP_CLOSE_DURATION_MS + 30);
    expect(document.querySelector('.shelf-flip-overlay')).toBeNull();
    expect(spineBookOnShelf.classList.contains('is-flying-away')).toBe(false);

    // 2) Книга ОБЛОЖКОЙ ВПЕРЁД (b2) — вылетает и улетает обратно БЕЗ поворота на 90° (.is-faceout-mode)
    vi.advanceTimersByTime(400);
    const faceBookOnShelf = host.querySelector('.shelf-book[data-book-id="b2"]');
    faceBookOnShelf.click();
    const faceFlipCard = document.querySelector('.shelf-flip-card');
    expect(faceFlipCard.classList.contains('is-faceout-mode')).toBe(true);
    faceFlipCard.querySelector('#sf-close').click();
    await Promise.resolve();
    expect(faceFlipCard.classList.contains('is-closing-flight')).toBe(true);
    vi.advanceTimersByTime(700);
    expect(document.querySelector('.shelf-flip-overlay')).toBeNull();
  });

  it('sanitizeSettingsForExport сохраняет цвет среза, свободные отступы и гирлянды без утечки секретов', () => {
    const safe = sanitizeSettingsForExport({
      homeViewMode: 'shelves',
      shelves: {
        grouping: 'series',
        bookEdgeColors: { b1: '#a3242b' },
        bookOffsets: { b1: 80 },
      },
      xkiroApiKey: 'secret-must-not-export',
    });
    expect(safe.shelves.bookEdgeColors.b1).toBe('#a3242b');
    expect(safe.shelves.bookOffsets.b1).toBe(80);
    expect(safe).not.toHaveProperty('xkiroApiKey');
  });
});
