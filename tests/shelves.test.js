// @vitest-environment jsdom
import 'fake-indexeddb/auto';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  ensureShelvesConfig,
  buildShelvesData,
  formatAuthorTwoLines,
  layoutSpineTitle,
  computeShelfBookDimensions,
  measureRowOverflow,
  contrastColorForHex,
  fallbackPaletteForBook,
  renderShelvesView,
  saveShelfAssetBlob,
  setCachedSpineAspect,
  FLIP_UI_REVEAL_DELAY_MS,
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

describe('shelves.js — режим Полки (v3.9.12)', () => {
  it('icons.js: иконка gear является шестерёнкой с зубьями, а не солнцем с лучами', () => {
    const svg = icon('gear', 18);
    expect(svg).toContain('<svg');
    expect(svg).toContain('M19.4 15a1.65 1.65');
    expect(svg).not.toContain('M12 2.8v2.7');
  });

  it('ensureShelvesConfig нормализует размеры книг, режим текстуры доски, кастомные гирлянды и декор', () => {
    const cfg = ensureShelvesConfig({
      grouping: 'invalid',
      bookScale: 125,
      spineWidthScale: 115,
      plankTextureMode: 'stretch',
      plankHeight: 28,
      bookSizeOverrides: { b1: { heightPct: 112, widthPx: 52 } },
      customGarlands: [{ id: 'g1', name: 'Фонарики', mode: 'lantern', count: 14, size: 24 }],
      garland: 'custom:g1',
      defaultPlaqueColor: '#214d3c',
      bookShelfMap: { b3: 'series:Эпоха мёртвых' },
      shelfOverrides: {
        'series:Эпоха мёртвых': { title: 'Любимый цикл', plaqueColor: '#6b2222', plaqueTextColor: '#ffffff' },
      },
      decors: [{ id: 'd1', size: 999, position: 'after:2' }],
    });
    expect(cfg.grouping).toBe('series');
    expect(cfg.bookScale).toBe(125);
    expect(cfg.spineWidthScale).toBe(115);
    expect(cfg.plankTextureMode).toBe('stretch');
    expect(cfg.plankHeight).toBe(28);
    expect(cfg.bookSizeOverrides.b1).toEqual({ heightPct: 112, widthPx: 52 });
    expect(cfg.garland).toBe('custom:g1');
    expect(cfg.customGarlands).toHaveLength(1);
    expect(cfg.customGarlands[0].count).toBe(14);
    expect(cfg.decors[0].size).toBe(150);
    expect(cfg.decors[0].position).toBe('after:2');
  });

  it('layoutSpineTitle переносит названия от 16 символов в 2 строки и длинные (>36 симв.) в 3 строки без обрезки в одну строку', () => {
    const shortLayout = layoutSpineTitle('Странник');
    expect(shortLayout.sizeClass).toBe('is-short');
    expect(shortLayout.lines).toEqual(['Странник']);

    const mediumLayout = layoutSpineTitle('Я еду домой');
    expect(mediumLayout.sizeClass).toBe('is-medium');
    expect(mediumLayout.lines).toEqual(['Я еду домой']);

    // Ранее 17..21 символа («Луна 84. Перерождение») оставались в 1 строке и обрезались с «...»
    const twoLine21 = layoutSpineTitle('Луна 84. Перерождение');
    expect(twoLine21.sizeClass).toBe('is-long');
    expect(twoLine21.lines).toHaveLength(2);
    expect(twoLine21.lines.join(' ')).toBe('Луна 84. Перерождение');

    const threeLineLong = layoutSpineTitle('Удивительные хроники заводной птицы на самом краю далёкого мира');
    expect(threeLineLong.sizeClass).toBe('is-xlong');
    expect(threeLineLong.lines).toHaveLength(3);
    expect(threeLineLong.lines.join(' ')).toBe('Удивительные хроники заводной птицы на самом краю далёкого мира');
  });

  it('computeShelfBookDimensions учитывает масштаб высоты, толщину и реальные пропорции фото корешка', () => {
    const baseCfg = ensureShelvesConfig({ bookScale: 100, spineWidthScale: 100 });
    const thinPhoto = computeShelfBookDimensions(SAMPLE_BOOKS[0], baseCfg, {
      hasCustomSpine: true,
      customSpineAspect: 0.14,
    });
    const thickPhoto = computeShelfBookDimensions(SAMPLE_BOOKS[0], baseCfg, {
      hasCustomSpine: true,
      customSpineAspect: 0.34,
    });
    expect(thickPhoto.width).toBeGreaterThan(thinPhoto.width + 25);

    const tallerCfg = ensureShelvesConfig({
      bookScale: 130,
      bookSizeOverrides: { b1: { widthPx: 64 } },
    });
    const overridden = computeShelfBookDimensions(SAMPLE_BOOKS[0], tallerCfg, { hasCustomSpine: true, customSpineAspect: 0.14 });
    expect(overridden.height).toBeGreaterThan(thinPhoto.height + 35);
    expect(overridden.width).toBe(64);
  });

  it('measureRowOverflow включает прокрутку ТОЛЬКО когда суммарная ширина книг превышает ширину экрана полки', () => {
    const row = document.createElement('div');
    Object.defineProperty(row, 'clientWidth', { value: 380, configurable: true });

    for (let i = 0; i < 3; i++) {
      const b = document.createElement('div');
      b.style.setProperty('--book-w', '40px');
      row.appendChild(b);
    }
    // 3 книги (3 * 40 + отступы = ~160px < 380px) → прокрутка НЕ должна включаться
    expect(measureRowOverflow(row)).toBe(false);

    for (let i = 0; i < 8; i++) {
      const b = document.createElement('div');
      b.style.setProperty('--book-w', '44px');
      row.appendChild(b);
    }
    // 11 книг (> 480px > 380px) → прокрутка включается
    expect(measureRowOverflow(row)).toBe(true);
  });

  it('статичный фон полок рендерится в sticky-слое (без растяжения на все полки) и выбирает альбомный фон 16:9 на широком экране', async () => {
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

      // Эмулируем альбомный экран планшета/ПК (1280x800)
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
          plankHeight: 28,
        },
      });

      const stage = host.querySelector('.shelves-stage');
      const stickyBg = host.querySelector('.shelves-bg-sticky');
      expect(stage.style.backgroundImage).toBe(''); // сам длинный контейнер НЕ растягивает фон
      expect(stickyBg.style.backgroundImage).toContain('blob:https://example.test/bg-2'); // выбран landscape фон

      // Доска полки использует цельную текстуру (100% 100%, no-repeat), а не плитку из нескольких картинок
      const plank = host.querySelector('.shelf-plank');
      expect(plank.style.height).toBe('28px');
      expect(plank.style.backgroundSize).toBe('100% 100%');
      expect(plank.style.backgroundRepeat).toBe('no-repeat');
    } finally {
      URL.createObjectURL = origCreate;
      URL.revokeObjectURL = origRevoke;
      Object.defineProperty(window, 'innerWidth', { value: origW, configurable: true });
      Object.defineProperty(window, 'innerHeight', { value: origH, configurable: true });
    }
  });

  it('конструктор гирлянды клонирует один загруженный фонарик N раз вдоль полки, а клик по декору открывает его редактирование', async () => {
    const origCreate = URL.createObjectURL;
    const origRevoke = URL.revokeObjectURL;
    URL.createObjectURL = () => 'blob:mock-lantern';
    URL.revokeObjectURL = () => {};
    try {
      await saveShelfAssetBlob('shelf_garland_g1', new Blob([new Uint8Array(320).fill(5)], { type: 'image/png' }));
      setCachedSpineAspect('spine_b1', 0.16);
      await saveShelfAssetBlob('spine_b1', new Blob([new Uint8Array(320).fill(8)], { type: 'image/webp' }));
      setCachedSpineAspect('spine_b1', 0.16);

      const host = document.createElement('div');
      document.body.appendChild(host);
      let updatedCfg = null;

      await renderShelvesView(host, SAMPLE_BOOKS, [], {
        shelves: {
          grouping: 'series',
          garland: 'custom:g1',
          customGarlands: [{
            id: 'g1',
            name: 'Бумажные фонарики',
            mode: 'lantern',
            assetId: 'shelf_garland_g1',
            lanternShape: 'custom',
            count: 9,
            size: 24,
            sag: 12,
            shelfIds: ['series:Эпоха мёртвых'],
          }],
          decors: [{
            id: 'd_edit',
            type: 'bonsai',
            label: 'Бонсай',
            shelfId: 'series:Эпоха мёртвых',
            position: 'after:1',
            size: 74,
          }],
        },
      }, {
        onUpdateConfig: async (next) => { updatedCfg = next; },
      });

      // На первой полке ('series:Эпоха мёртвых') ровно 9 клонированных фонариков, на второй ('series:__none__') — 0
      const units = host.querySelectorAll('.shelf-unit');
      expect(units[0].querySelectorAll('.shelf-custom-lantern img.shelf-custom-lantern-img')).toHaveLength(9);
      expect(units[1].querySelectorAll('.shelf-custom-lantern')).toHaveLength(0);

      // Клик по декору на полке открывает модальное окно редактирования декора, где можно поменять размер и место
      const decorEl = units[0].querySelector('.shelf-decor[data-decor-id="d_edit"]');
      expect(decorEl).not.toBeNull();
      decorEl.click();

      const modalTitle = document.querySelector('.overlay-header h2');
      expect(modalTitle?.textContent).toContain('Изменить декоративный элемент');
      const sizeInput = document.querySelector('#dc-size-range');
      sizeInput.value = '110';
      sizeInput.dispatchEvent(new Event('input'));
      const posSelect = document.querySelector('#dc-pos');
      posSelect.value = 'left';
      document.querySelector('#dc-save').click();
      await Promise.resolve();

      expect(updatedCfg).not.toBeNull();
      expect(updatedCfg.decors).toHaveLength(1);
      expect(updatedCfg.decors[0]).toMatchObject({ id: 'd_edit', size: 110, position: 'left' });
    } finally {
      URL.createObjectURL = origCreate;
      URL.revokeObjectURL = origRevoke;
    }
  });

  it('плавная гауссова волна раздвигает соседей, а 3D-разворот держит паузу перед плавным появлением кнопок вокруг обложки', async () => {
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
    await renderShelvesView(host, fiveBooks, [], { shelves: { grouping: 'series' } });

    const booksOnRow = host.querySelectorAll('.shelf-book');
    booksOnRow[2].dispatchEvent(new Event('pointerdown', { bubbles: true }));
    expect(booksOnRow[2].classList.contains('is-focused')).toBe(true);
    expect(parseFloat(booksOnRow[1].style.getPropertyValue('--shelf-shift'))).toBeLessThan(0);
    expect(parseFloat(booksOnRow[3].style.getPropertyValue('--shelf-shift'))).toBeGreaterThan(0);

    booksOnRow[2].click();
    const flipCard = document.querySelector('.shelf-flip-card');
    expect(flipCard).not.toBeNull();
    expect(flipCard.querySelector('.shelf-flip-3d-viewport .shelf-flip-3d-book')).not.toBeNull();

    // На 350 мс книга ещё плавно поворачивается от корешка к обложке — кнопки ещё НЕ появились
    vi.advanceTimersByTime(350);
    expect(flipCard.classList.contains('is-ui-visible')).toBe(false);

    // После завершения основного 90° разворота (~660 мс + rAF) плавно появляется остальной интерфейс
    vi.advanceTimersByTime(FLIP_UI_REVEAL_DELAY_MS);
    expect(flipCard.classList.contains('is-ui-visible')).toBe(true);
    expect(flipCard.textContent).toContain('Размер / толщина');
    expect(flipCard.textContent).toContain('Открыть карточку');
  });

  it('sanitizeSettingsForExport сохраняет все новые настройки полок и гирлянд, не экспортируя секреты', () => {
    const safe = sanitizeSettingsForExport({
      homeViewMode: 'shelves',
      shelves: {
        grouping: 'series',
        bookScale: 120,
        plankTextureMode: 'stretch',
        garland: 'custom:g1',
        customGarlands: [{ id: 'g1', name: 'Фонарики', mode: 'lantern', count: 10 }],
      },
      xkiroApiKey: 'secret-must-not-export',
    });
    expect(safe.homeViewMode).toBe('shelves');
    expect(safe.shelves.bookScale).toBe(120);
    expect(safe.shelves.garland).toBe('custom:g1');
    expect(safe).not.toHaveProperty('xkiroApiKey');
  });
});
