// @vitest-environment jsdom
import 'fake-indexeddb/auto';
import { afterEach, describe, expect, it } from 'vitest';
import {
  ensureShelvesConfig,
  buildShelvesData,
  formatAuthorTwoLines,
  fallbackPaletteForBook,
  renderShelvesView,
  saveShelfAssetBlob,
} from '../shelves.js';
import { sanitizeSettingsForExport } from '../db.js';

afterEach(() => {
  document.body.innerHTML = '';
});

const SAMPLE_BOOKS = [
  { id: 'b1', title: 'Я еду домой', author: 'Андрей Круз', series: 'Эпоха мёртвых', seriesNumber: 1, pageCount: 380, status: 'reading' },
  { id: 'b2', title: 'Москва', author: 'Андрей Круз', series: 'Эпоха мёртвых', seriesNumber: 2, pageCount: 420, status: 'finished' },
  { id: 'b3', title: 'Без серии', author: 'Иван Петров Сидоров', series: '', pageCount: 250, status: 'added' },
];

const SAMPLE_COLLECTIONS = [
  { id: 'c1', name: 'Любимые', emoji: '❤️', bookIds: ['b2', 'b3'] },
];

describe('shelves.js — режим Полки', () => {
  it('ensureShelvesConfig нормализует невалидные значения к безопасным дефолтам', () => {
    const cfg = ensureShelvesConfig({ grouping: 'invalid', decors: [{ id: 'd1', size: 999, position: 'left' }] });
    expect(cfg.grouping).toBe('series');
    expect(cfg.background).toBe('wood-dark');
    expect(cfg.plankStyle).toBe('oak-dark');
    expect(cfg.garland).toBe('warm');
    expect(cfg.decors[0].size).toBe(150);
    expect(cfg.decors[0].position).toBe('left');
  });

  it('formatAuthorTwoLines форматирует автора в 2 строки для верхней части корешка', () => {
    expect(formatAuthorTwoLines('Андрей Круз')).toEqual(['Андрей', 'Круз']);
    expect(formatAuthorTwoLines('Иван Петров Сидоров')).toEqual(['Иван Петров', 'Сидоров']);
    expect(formatAuthorTwoLines('Толстой')).toEqual(['Толстой', '']);
  });

  it('fallbackPaletteForBook детерминирован и возвращает bg/bgDark/fg', () => {
    const p1 = fallbackPaletteForBook(SAMPLE_BOOKS[0]);
    const p2 = fallbackPaletteForBook(SAMPLE_BOOKS[0]);
    expect(p1).toEqual(p2);
    expect(p1.bg).toMatch(/^#/);
    expect(p1.fg).toMatch(/^#/);
  });

  it('buildShelvesData группирует полки по сериям, подборкам и вручную', () => {
    const bySeries = buildShelvesData(SAMPLE_BOOKS, SAMPLE_COLLECTIONS, { grouping: 'series' });
    expect(bySeries).toHaveLength(2);
    expect(bySeries[0].title).toContain('Эпоха мёртвых');
    expect(bySeries[0].books.map((b) => b.id)).toEqual(['b1', 'b2']);
    expect(bySeries[1].title).toBe('Вне серий');

    const byCols = buildShelvesData(SAMPLE_BOOKS, SAMPLE_COLLECTIONS, { grouping: 'collections' });
    expect(byCols[0].books.map((b) => b.id)).toEqual(['b2', 'b3']);
    expect(byCols[1].title).toBe('Вне подборок');

    const byManual = buildShelvesData(SAMPLE_BOOKS, SAMPLE_COLLECTIONS, {
      grouping: 'manual',
      manualShelves: [{ id: 'ms1', title: 'Моя полка', bookIds: ['b3'] }],
    });
    expect(byManual[0].title).toBe('Моя полка');
    expect(byManual[0].books.map((b) => b.id)).toEqual(['b3']);
    expect(byManual[1].title).toBe('Нераспределённые');
  });

  it('renderShelvesView рендерит корешки (автор в 2 строки, название, номер серии), обложкой вперёд, гирлянду и декор', async () => {
    const host = document.createElement('div');
    document.body.appendChild(host);

    await renderShelvesView(host, SAMPLE_BOOKS, SAMPLE_COLLECTIONS, {
      shelves: {
        grouping: 'series',
        garland: 'edison',
        bookDisplay: { b2: 'cover' },
        decors: [{ id: 'd1', type: 'candle', label: 'Свеча', shelfId: 'series:Эпоха мёртвых', position: 'right', size: 64 }],
      },
    });

    const spines = host.querySelectorAll('.shelf-book-spine');
    const faces = host.querySelectorAll('.shelf-book-face');
    expect(spines.length).toBe(2);
    expect(faces.length).toBe(1);
    expect(spines[0].querySelector('.shelf-spine-author')?.textContent).toContain('Андрей');
    expect(spines[0].querySelector('.shelf-spine-title')?.textContent).toBe('Я еду домой');
    expect(spines[0].querySelector('.shelf-spine-num')?.textContent).toBe('1');
    expect(host.querySelectorAll('.shelf-bulb-edison').length).toBeGreaterThan(0);
    expect(host.querySelectorAll('.shelf-decor').length).toBe(1);
  });

  it('renderShelvesView использует загруженное фото корешка из IndexedDB', async () => {
    const origCreate = URL.createObjectURL;
    const origRevoke = URL.revokeObjectURL;
    URL.createObjectURL = () => 'blob:mock-spine-url';
    URL.revokeObjectURL = () => {};
    try {
      const blob = new Blob([new Uint8Array(300).fill(7)], { type: 'image/webp' });
      await saveShelfAssetBlob('spine_b1', blob);

      const host = document.createElement('div');
      await renderShelvesView(host, [SAMPLE_BOOKS[0]], [], { shelves: { grouping: 'series' } });
      const customSpine = host.querySelector('.shelf-book-spine.has-custom-spine img.shelf-spine-img');
      expect(customSpine).not.toBeNull();
    } finally {
      URL.createObjectURL = origCreate;
      URL.revokeObjectURL = origRevoke;
    }
  });

  it('клик / выбор книги открывает крупную обложку с 3D-разворотом, а наведение раздвигает соседей', async () => {
    const host = document.createElement('div');
    document.body.appendChild(host);
    const threeInSeries = [
      { id: 's1', title: 'Книга 1', author: 'Автор А', series: 'Цикл', seriesNumber: 1 },
      { id: 's2', title: 'Книга 2', author: 'Автор А', series: 'Цикл', seriesNumber: 2 },
      { id: 's3', title: 'Книга 3', author: 'Автор А', series: 'Цикл', seriesNumber: 3 },
    ];
    await renderShelvesView(host, threeInSeries, [], {
      shelves: {
        grouping: 'series',
        decors: [{ id: 'dc_mid', type: 'bonsai', label: 'Бонсай', position: 'center', size: 72 }],
      },
    });

    const booksOnRow = host.querySelectorAll('.shelf-book');
    expect(booksOnRow).toHaveLength(3);
    expect(host.querySelectorAll('.shelf-decor')).toHaveLength(1);

    // Наведение пальцем на среднюю книгу увеличивает её (.is-focused) и раздвигает соседей влево/вправо
    booksOnRow[1].dispatchEvent(new Event('pointerdown', { bubbles: true }));
    expect(booksOnRow[1].classList.contains('is-focused')).toBe(true);
    expect(booksOnRow[0].style.getPropertyValue('--shelf-shift')).toBe('-10px');
    expect(booksOnRow[2].style.getPropertyValue('--shelf-shift')).toBe('10px');

    // Клик / Enter открывает 3D-разворот на 90° обложкой вперёд
    booksOnRow[1].click();
    const flipOverlay = document.querySelector('.shelf-flip-overlay');
    expect(flipOverlay).not.toBeNull();
    expect(flipOverlay.textContent).toContain('Книга 2');
    expect(flipOverlay.textContent).toContain('Открыть карточку');
  });

  it('sanitizeSettingsForExport сохраняет homeViewMode и shelves, не теряя безопасность', () => {
    const safe = sanitizeSettingsForExport({
      homeViewMode: 'shelves',
      shelves: { grouping: 'manual', garland: 'stars', manualShelves: [{ id: 's1', title: 'Полка 1', bookIds: ['b1'] }] },
      xkiroApiKey: 'secret-must-not-export',
    });
    expect(safe.homeViewMode).toBe('shelves');
    expect(safe.shelves.garland).toBe('stars');
    expect(safe).not.toHaveProperty('xkiroApiKey');
  });
});
