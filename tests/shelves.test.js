// @vitest-environment jsdom
import 'fake-indexeddb/auto';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  ensureShelvesConfig,
  buildShelvesData,
  formatAuthorTwoLines,
  layoutSpineTitle,
  contrastColorForHex,
  fallbackPaletteForBook,
  renderShelvesView,
  saveShelfAssetBlob,
} from '../shelves.js';
import { sanitizeSettingsForExport } from '../db.js';
import { icon } from '../icons.js';

afterEach(() => {
  document.body.innerHTML = '';
  vi.useRealTimers();
});

const SAMPLE_BOOKS = [
  { id: 'b1', title: 'Я еду домой', author: 'Андрей Круз', series: 'Эпоха мёртвых', seriesNumber: 1, pageCount: 380, status: 'reading' },
  { id: 'b2', title: 'Москва', author: 'Андрей Круз', series: 'Эпоха мёртвых', seriesNumber: 2, pageCount: 420, status: 'finished' },
  { id: 'b3', title: 'Без серии', author: 'Иван Петров Сидоров', series: '', pageCount: 250, status: 'added' },
];

const SAMPLE_COLLECTIONS = [
  { id: 'c1', name: 'Любимые', emoji: '❤️', bookIds: ['b2', 'b3'] },
];

describe('shelves.js — режим Полки (v3.9.11)', () => {
  it('icons.js: иконка gear является шестерёнкой с зубьями, а не солнцем с лучами', () => {
    const svg = icon('gear', 18);
    expect(svg).toContain('<svg');
    expect(svg).toContain('M19.4 15a1.65 1.65');
    expect(svg).not.toContain('M12 2.8v2.7');
  });

  it('ensureShelvesConfig нормализует невалидные значения и сохраняет переопределения табличек и переносы книг', () => {
    const cfg = ensureShelvesConfig({
      grouping: 'invalid',
      defaultPlaqueColor: '#214d3c',
      bookShelfMap: { b3: 'series:Эпоха мёртвых' },
      shelfOverrides: {
        'series:Эпоха мёртвых': { title: 'Любимый цикл', plaqueColor: '#6b2222', plaqueTextColor: '#ffffff' },
      },
      decors: [{ id: 'd1', size: 999, position: 'left' }],
    });
    expect(cfg.grouping).toBe('series');
    expect(cfg.background).toBe('wood-dark');
    expect(cfg.plankStyle).toBe('oak-dark');
    expect(cfg.garland).toBe('warm');
    expect(cfg.defaultPlaqueColor).toBe('#214d3c');
    expect(cfg.bookShelfMap.b3).toBe('series:Эпоха мёртвых');
    expect(cfg.shelfOverrides['series:Эпоха мёртвых'].title).toBe('Любимый цикл');
    expect(cfg.shelfOverrides['series:Эпоха мёртвых'].plaqueColor).toBe('#6b2222');
    expect(cfg.decors[0].size).toBe(150);
    expect(cfg.decors[0].position).toBe('left');
  });

  it('formatAuthorTwoLines форматирует автора в 2 строки для верхней части корешка', () => {
    expect(formatAuthorTwoLines('Андрей Круз')).toEqual(['Андрей', 'Круз']);
    expect(formatAuthorTwoLines('Иван Петров Сидоров')).toEqual(['Иван Петров', 'Сидоров']);
    expect(formatAuthorTwoLines('Толстой')).toEqual(['Толстой', '']);
  });

  it('layoutSpineTitle увеличивает шрифт коротких названий и делит длинные на 2 сбалансированные строки', () => {
    const shortLayout = layoutSpineTitle('Странник');
    expect(shortLayout.sizeClass).toBe('is-short');
    expect(shortLayout.lines).toEqual(['Странник']);

    const mediumLayout = layoutSpineTitle('Возле Тьмы. Чужой');
    expect(mediumLayout.sizeClass).toBe('is-medium');
    expect(mediumLayout.lines).toEqual(['Возле Тьмы. Чужой']);

    const longLayout = layoutSpineTitle('Хроники заводной птицы на краю света');
    expect(longLayout.sizeClass).toBe('is-long');
    expect(longLayout.lines).toHaveLength(2);
    expect(longLayout.lines.join(' ')).toBe('Хроники заводной птицы на краю света');
  });

  it('contrastColorForHex автоматически выбирает читаемый цвет текста для светлых и тёмных табличек', () => {
    expect(contrastColorForHex('#efe5d1')).toBe('#1e140a');
    expect(contrastColorForHex('#214d3c')).toBe('#f7efe1');
    expect(contrastColorForHex('#2c2f36')).toBe('#f7efe1');
  });

  it('fallbackPaletteForBook детерминирован и возвращает bg/bgDark/fg', () => {
    const p1 = fallbackPaletteForBook(SAMPLE_BOOKS[0]);
    const p2 = fallbackPaletteForBook(SAMPLE_BOOKS[0]);
    expect(p1).toEqual(p2);
    expect(p1.bg).toMatch(/^#/);
    expect(p1.fg).toMatch(/^#/);
  });

  it('buildShelvesData позволяет поместить любую книгу на любую полку и вмещает 8+ книг (включая обложкой вперёд) без потери книг', () => {
    const eightBooks = Array.from({ length: 8 }, (_, idx) => ({
      id: `k${idx + 1}`,
      title: `Книга серии номер ${idx + 1}`,
      author: 'Андрей Круз',
      series: 'На пороге тьмы',
      seriesNumber: idx + 1,
    }));
    const extraBook = { id: 'free1', title: 'Отдельная книга', author: 'Автор', series: '' };

    const shelves = buildShelvesData([...eightBooks, extraBook], [], {
      grouping: 'series',
      bookDisplay: { k2: 'cover', k5: 'cover' },
      bookShelfMap: { free1: 'series:На пороге тьмы' },
      extraShelves: [{ id: 'extra_1', title: 'Полка чтения' }],
    });

    const mainShelf = shelves.find((s) => s.id === 'series:На пороге тьмы');
    expect(mainShelf).toBeDefined();
    // Все 8 книг серии + перенесённая книга остаются на одной прокручиваемой полке (не пропадают и не дробятся)
    expect(mainShelf.books.map((b) => b.id)).toEqual(['k1', 'k2', 'k3', 'k4', 'k5', 'k6', 'k7', 'k8', 'free1']);
    expect(shelves.some((s) => s.id === 'extra_1')).toBe(true);
  });

  it('renderShelvesView рендерит корешки без горизонтальных полос, 2-строчные длинные названия и кастомный цвет таблички', async () => {
    const host = document.createElement('div');
    document.body.appendChild(host);

    const books = [
      { id: 'b1', title: 'Бандит', author: 'Андрей Круз', series: 'Цикл', seriesNumber: 1, status: 'reading' },
      { id: 'b2', title: 'Очень длинное название книги в две аккуратные строчки', author: 'Андрей Круз', series: 'Цикл', seriesNumber: 2, status: 'finished' },
      { id: 'b3', title: 'Обложкой', author: 'Андрей Круз', series: 'Цикл', seriesNumber: 3, status: 'added' },
    ];

    await renderShelvesView(host, books, SAMPLE_COLLECTIONS, {
      shelves: {
        grouping: 'series',
        garland: 'edison',
        bookDisplay: { b3: 'cover' },
        shelfOverrides: {
          'series:Цикл': { title: 'Авторская подпись', plaqueColor: '#214d3c' },
        },
        decors: [{ id: 'd1', type: 'candle', label: 'Свеча', shelfId: 'series:Цикл', position: 'right', size: 64 }],
      },
    });

    // Горизонтальных полос на корешках больше нет
    expect(host.querySelectorAll('.shelf-spine-bands')).toHaveLength(0);

    const spines = host.querySelectorAll('.shelf-book-spine');
    expect(spines).toHaveLength(2);
    expect(spines[0].querySelector('.shelf-spine-title')?.classList.contains('is-short')).toBe(true);
    expect(spines[1].querySelector('.shelf-spine-title')?.classList.contains('is-long')).toBe(true);
    expect(spines[1].querySelectorAll('.shelf-spine-title-line')).toHaveLength(2);

    // Табличка применила кастомную подпись, цвет таблички и автоконтрастный светлый цвет текста
    const plaque = host.querySelector('.shelf-plaque');
    expect(plaque?.querySelector('.shelf-plaque-text')?.textContent).toBe('Авторская подпись');
    expect(plaque?.style.getPropertyValue('--plaque-bg')).toBe('#214d3c');
    expect(plaque?.style.getPropertyValue('--plaque-fg')).toBe('#f7efe1');
  });

  it('renderShelvesView корректно применяет пользовательский задний фон полок (регрессия кавычек в style)', async () => {
    const origCreate = URL.createObjectURL;
    const origRevoke = URL.revokeObjectURL;
    URL.createObjectURL = () => 'blob:https://example.test/custom-bg-123';
    URL.revokeObjectURL = () => {};
    try {
      const bgBlob = new Blob([new Uint8Array(400).fill(9)], { type: 'image/jpeg' });
      const saved = await saveShelfAssetBlob('shelf_bg', bgBlob);
      expect(saved).toBe(true);

      const host = document.createElement('div');
      document.body.appendChild(host);
      await renderShelvesView(host, [SAMPLE_BOOKS[0]], [], {
        shelves: { grouping: 'series', background: 'custom' },
      });

      const stage = host.querySelector('.shelves-stage');
      expect(stage).not.toBeNull();
      expect(stage.classList.contains('shelves-bg-custom')).toBe(true);
      expect(stage.style.backgroundImage).toContain('blob:https://example.test/custom-bg-123');
    } finally {
      URL.createObjectURL = origCreate;
      URL.revokeObjectURL = origRevoke;
    }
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

  it('плавная гауссова волна мягко раздвигает соседей, а выбор книги запускает 2-фазный 3D-разворот с отложенным появлением кнопок', async () => {
    vi.useFakeTimers();
    const host = document.createElement('div');
    document.body.appendChild(host);
    const fiveBooks = [
      { id: 's1', title: 'Книга 1', author: 'Автор А', series: 'Цикл', seriesNumber: 1 },
      { id: 's2', title: 'Книга 2', author: 'Автор А', series: 'Цикл', seriesNumber: 2 },
      { id: 's3', title: 'Книга 3', author: 'Автор А', series: 'Цикл', seriesNumber: 3 },
      { id: 's4', title: 'Книга 4', author: 'Автор А', series: 'Цикл', seriesNumber: 4 },
      { id: 's5', title: 'Книга 5', author: 'Автор А', series: 'Цикл', seriesNumber: 5 },
    ];
    await renderShelvesView(host, fiveBooks, [], {
      shelves: { grouping: 'series' },
    });

    const booksOnRow = host.querySelectorAll('.shelf-book');
    expect(booksOnRow).toHaveLength(5);

    // Нажатие на центральную книгу (s3) включает мягкую гауссову волну: левые книги сдвигаются влево (< 0), правые — вправо (> 0)
    booksOnRow[2].dispatchEvent(new Event('pointerdown', { bubbles: true }));
    expect(booksOnRow[2].classList.contains('is-focused')).toBe(true);
    expect(parseFloat(booksOnRow[2].style.getPropertyValue('--book-scale'))).toBeGreaterThan(1.08);
    expect(parseFloat(booksOnRow[1].style.getPropertyValue('--shelf-shift'))).toBeLessThan(0);
    expect(parseFloat(booksOnRow[3].style.getPropertyValue('--shelf-shift'))).toBeGreaterThan(0);

    // Выбор книги запускает Фазу 1: 3D-разворот обложки на размытом фоне БЕЗ видимой панели кнопок (.is-ui-visible ещё нет)
    booksOnRow[2].click();
    const flipOverlay = document.querySelector('.shelf-flip-overlay');
    const flipCard = document.querySelector('.shelf-flip-card');
    expect(flipOverlay).not.toBeNull();
    expect(flipCard).not.toBeNull();
    expect(flipCard.querySelector('.shelf-flip-3d-book')).not.toBeNull();
    expect(flipCard.classList.contains('is-ui-visible')).toBe(false);

    // Фаза 2 (~290 мс после rAF): после завершения основного разворота плавно проявляются подписи и кнопки действий
    vi.advanceTimersByTime(360);
    expect(flipCard.classList.contains('is-ui-visible')).toBe(true);
    expect(flipOverlay.textContent).toContain('Книга 3');
    expect(flipOverlay.textContent).toContain('Открыть карточку');
    expect(flipOverlay.textContent).toContain('Переместить на полку');
    expect(flipOverlay.textContent).toContain('Фото корешка');
  });

  it('sanitizeSettingsForExport сохраняет homeViewMode и shelves (включая таблички и распределение книг), не экспортируя секреты', () => {
    const safe = sanitizeSettingsForExport({
      homeViewMode: 'shelves',
      shelves: {
        grouping: 'series',
        garland: 'stars',
        bookShelfMap: { b3: 'series:Эпоха мёртвых' },
        shelfOverrides: { 'series:Эпоха мёртвых': { title: 'Цикл Круза', plaqueColor: '#214d3c' } },
      },
      xkiroApiKey: 'secret-must-not-export',
    });
    expect(safe.homeViewMode).toBe('shelves');
    expect(safe.shelves.garland).toBe('stars');
    expect(safe.shelves.bookShelfMap.b3).toBe('series:Эпоха мёртвых');
    expect(safe).not.toHaveProperty('xkiroApiKey');
  });
});
