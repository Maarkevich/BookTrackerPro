// @vitest-environment jsdom
import 'fake-indexeddb/auto';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  ensureShelvesConfig,
  buildShelvesData,
  applyDeleteShelfToConfig,
  getBooksMatchingShelfLink,
  layoutSpineAuthor,
  layoutSpineTitle,
  computeShelfBookDimensions,
  computeGarlandLayout,
  renderGarlandHtml,
  computeShelfPerspectiveFactor,
  updateShelvesPerspective,
  measureRowOverflow,
  renderShelvesView,
  openBookShelfSizeModal,
  openSpineCropEditor,
  saveShelfAssetBlob,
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
  {
    id: 'b1',
    title: 'Я еду домой',
    author: 'Андрей Круз',
    series: 'Эпоха мёртвых',
    seriesNumber: 1,
    genre: 'Постапокалипсис',
    tags: ['зомби', 'любимое'],
    pageCount: 380,
    status: 'reading',
  },
  {
    id: 'b2',
    title: 'Москва',
    author: 'Андрей Круз',
    series: 'Эпоха мёртвых',
    seriesNumber: 2,
    genre: 'Постапокалипсис',
    tags: ['зомби'],
    pageCount: 420,
    status: 'finished',
  },
  {
    id: 'b3',
    title: 'Возле Тьмы. Чужой',
    author: 'Андрей и Мария Круз',
    series: 'На пороге тьмы',
    seriesNumber: 3,
    genre: 'Фантастика',
    tags: ['порталы', 'любимое', 'бумажная', 'перечитать'],
    pageCount: 350,
    status: 'finished',
  },
];

const SAMPLE_COLLECTIONS = [
  { id: 'c_fav', name: 'Золотая полка', emoji: '⭐', bookIds: ['b1', 'b3'] },
];

const SAMPLE_TAGS = [
  { id: 't1', name: 'любимое', color: '#e8a33d' },
  { id: 't2', name: 'порталы', color: '#7fb8b0' },
];

describe('shelves.js & drawer UI — режим Полки (v3.9.15)', () => {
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

  it('свои и привязанные полки (к серии, подборке, тегу, жанру, автору, статусу) автоматически наполняются книгами', () => {
    expect(getBooksMatchingShelfLink({ type: 'tag', value: 'любимое' }, SAMPLE_BOOKS).map((b) => b.id)).toEqual(['b1', 'b3']);
    expect(getBooksMatchingShelfLink({ type: 'genre', value: 'Фантастика' }, SAMPLE_BOOKS).map((b) => b.id)).toEqual(['b3']);
    expect(getBooksMatchingShelfLink({ type: 'collection', value: 'c_fav' }, SAMPLE_BOOKS, SAMPLE_COLLECTIONS).map((b) => b.id)).toEqual(['b1', 'b3']);

    // В режиме series добавляем полку, привязанную к тегу «любимое» — она автоматически притягивает b1 и b3
    const shelvesWithLinkedTag = buildShelvesData(SAMPLE_BOOKS, SAMPLE_COLLECTIONS, {
      grouping: 'series',
      extraShelves: [
        { id: 'shelf_fav_tag', title: 'Тег: любимое', link: { type: 'tag', value: 'любимое' } },
      ],
    });
    const linkedShelf = shelvesWithLinkedTag.find((s) => s.id === 'shelf_fav_tag');
    expect(linkedShelf).toBeDefined();
    expect(linkedShelf.books.map((b) => b.id)).toEqual(['b1', 'b3']);

    // Быстрая группировка по жанрам и по тегам
    const byGenre = buildShelvesData(SAMPLE_BOOKS, SAMPLE_COLLECTIONS, { grouping: 'genres' });
    expect(byGenre.map((s) => s.id)).toEqual(['genre:Постапокалипсис', 'genre:Фантастика']);
  });

  it('удаление любых полок: пустая удаляется сразу, а для непустой запрашивается целевая полка и книги переносятся на неё', async () => {
    // 1) Удаление пустой полки (включая авто-полку Вне серий)
    const standaloneEmptyShelves = buildShelvesData([], [], { grouping: 'series' });
    expect(standaloneEmptyShelves).toHaveLength(1);
    const afterEmptyDelCfg = applyDeleteShelfToConfig({ grouping: 'series' }, standaloneEmptyShelves[0]);
    expect(buildShelvesData([], [], afterEmptyDelCfg)).toHaveLength(0);

    // 2) Интерактивное удаление непустой полки в UI с запросом целевой полки для переноса книг
    const host = document.createElement('div');
    document.body.appendChild(host);
    let updatedCfg = { grouping: 'series' };

    await renderShelvesView(host, SAMPLE_BOOKS, SAMPLE_COLLECTIONS, { shelves: updatedCfg }, {
      tags: SAMPLE_TAGS,
      onUpdateConfig: async (next) => { updatedCfg = next; },
    });

    // Открываем настройку непустой авто-полки «Серия: На пороге тьмы» (на ней книга b3)
    const plaqueBtn = host.querySelector('[data-plaque-shelf="series:На пороге тьмы"]');
    expect(plaqueBtn).not.toBeNull();
    plaqueBtn.click();

    const delBtn = document.querySelector('#sp-del');
    expect(delBtn).not.toBeNull();
    delBtn.click();
    await Promise.resolve();

    // Открылось окно выбора целевой полки для переноса книг перед удалением
    const targetSelect = document.querySelector('#dst-shelf-select');
    expect(targetSelect).not.toBeNull();
    targetSelect.value = 'series:Эпоха мёртвых';
    targetSelect.dispatchEvent(new Event('change'));

    document.querySelector('#dst-confirm-del').click();
    await Promise.resolve();

    // Перестраиваем полки с новой конфигурацией: полка «На пороге тьмы» удалена, а книга b3 перенесена на «Эпоха мёртвых»!
    const rebuilt = buildShelvesData(SAMPLE_BOOKS, SAMPLE_COLLECTIONS, updatedCfg);
    expect(rebuilt.map((s) => s.id)).toEqual(['series:Эпоха мёртвых']);
    expect(rebuilt[0].books.map((b) => b.id)).toEqual(['b1', 'b2', 'b3']);
  });

  it('редактор фото корешка: боковые точки на прямых линиях слева и справа (data-h="l"/"r") и кнопка тонкого угла поворота (#sc-tilt-toggle)', async () => {
    const origCreate = URL.createObjectURL;
    const origRevoke = URL.revokeObjectURL;
    const origImage = globalThis.Image;
    const origGetContext = HTMLCanvasElement.prototype.getContext;
    let lastRotatedRad = 0;
    HTMLCanvasElement.prototype.getContext = function mock2d() {
      return {
        fillStyle: '',
        fillRect: () => {},
        save: () => {},
        translate: () => {},
        rotate: (rad) => { lastRotatedRad = rad; },
        drawImage: () => {},
        restore: () => {},
      };
    };
    URL.createObjectURL = () => 'blob:https://example.test/spine-photo';
    URL.revokeObjectURL = () => {};
    globalThis.Image = class MockImage {
      constructor() {
        this.naturalWidth = 400;
        this.naturalHeight = 900;
      }
      set src(_v) {
        setTimeout(() => this.onload?.(), 0);
      }
    };

    try {
      const editorPromise = openSpineCropEditor(new Blob([new Uint8Array(64)], { type: 'image/jpeg' }));
      await new Promise((r) => setTimeout(r, 15));

      const cropOverlay = document.querySelector('.spine-crop-overlay');
      expect(cropOverlay).not.toBeNull();

      // Присутствуют 4 угловых + боковые точки на прямых линиях слева и справа (l, r) + верх/низ (t, b)
      const leftHandle = cropOverlay.querySelector('.sc-handle[data-h="l"]');
      const rightHandle = cropOverlay.querySelector('.sc-handle[data-h="r"]');
      expect(leftHandle).not.toBeNull();
      expect(rightHandle).not.toBeNull();

      const photoCanvas = cropOverlay.querySelector('#sc-photo-canvas');
      photoCanvas.getBoundingClientRect = () => ({ left: 0, top: 0, width: 200, height: 450 });
      const boxEl = cropOverlay.querySelector('#sc-box');
      expect(parseFloat(boxEl.style.left)).toBeCloseTo(36, 2);
      expect(parseFloat(boxEl.style.width)).toBeCloseTo(28, 2);

      // Перетаскиваем правую боковую точку (data-h="r") на +20px (10% от ширины 200px) -> меняется только правая граница!
      rightHandle.dispatchEvent(new MouseEvent('pointerdown', { bubbles: true, clientX: 100, clientY: 200 }));
      boxEl.dispatchEvent(new MouseEvent('pointermove', { bubbles: true, clientX: 120, clientY: 240 }));
      boxEl.dispatchEvent(new MouseEvent('pointerup', { bubbles: true }));
      expect(parseFloat(boxEl.style.left)).toBeCloseTo(36, 2);
      expect(parseFloat(boxEl.style.width)).toBeCloseTo(38, 2);
      expect(parseFloat(boxEl.style.top)).toBeCloseTo(10, 2);

      // Кнопка тонкого угла поворота открывает шкалу выравнивания наклона корешка
      const tiltToggle = cropOverlay.querySelector('#sc-tilt-toggle');
      const tiltPanel = cropOverlay.querySelector('#sc-tilt-panel');
      expect(tiltToggle).not.toBeNull();
      expect(tiltPanel.classList.contains('hidden')).toBe(true);

      tiltToggle.click();
      expect(tiltPanel.classList.contains('hidden')).toBe(false);
      expect(boxEl.classList.contains('is-grid-visible')).toBe(true);

      const tiltRange = cropOverlay.querySelector('#sc-tilt-range');
      tiltRange.value = '3.5';
      tiltRange.dispatchEvent(new Event('input'));
      expect(cropOverlay.querySelector('#sc-tilt-btn-val').textContent).toBe('+3.5°');
      expect(lastRotatedRad).toBeCloseTo((3.5 * Math.PI) / 180, 5);

      cropOverlay.querySelector('#sc-tilt-minus').click();
      expect(cropOverlay.querySelector('#sc-tilt-btn-val').textContent).toBe('+3°');
      expect(lastRotatedRad).toBeCloseTo((3 * Math.PI) / 180, 5);

      cropOverlay.querySelector('.sc-close').click();
      const res = await editorPromise;
      expect(res).toBeNull();
    } finally {
      HTMLCanvasElement.prototype.getContext = origGetContext;
      URL.createObjectURL = origCreate;
      URL.revokeObjectURL = origRevoke;
      globalThis.Image = origImage;
    }
  });

  it('предустановленные гирлянды: нить непрерывна от 0 до 1000 без обрезания дуг, а все огоньки лежат строго на кривой Безье нити по касательной', () => {
    for (const gid of ['warm', 'edison', 'ivy', 'stars']) {
      const layout = computeGarlandLayout(gid);
      expect(layout.pathD.startsWith('M0,')).toBe(true);
      expect(layout.pathD.endsWith(`1000.0,${layout.yPin.toFixed(1)}`)).toBe(true);
      expect(layout.pathD).not.toContain(' T');

      const html = renderGarlandHtml(gid);
      const wrap = document.createElement('div');
      wrap.innerHTML = html;
      const svg = wrap.querySelector('svg.shelf-garland-wire');
      expect(svg).not.toBeNull();
      expect(svg.getAttribute('viewBox')).toBe(`0 0 1000 ${layout.viewH}`);

      const bulbEls = [...wrap.querySelectorAll('.shelf-bulb')];
      expect(bulbEls.length).toBe(layout.bulbs.length);

      bulbEls.forEach((el) => {
        const leftPct = parseFloat(el.style.left);
        const topPx = parseFloat(el.style.top);
        const xSvg = leftPct * 10;
        const archIdx = Math.min(layout.archCount - 1, Math.floor(xSvg / layout.archSpan));
        const u = (xSvg - archIdx * layout.archSpan) / layout.archSpan;
        const expectedWireY = layout.yPin + 4 * u * (1 - u) * layout.sag;
        expect(Math.abs(topPx - expectedWireY)).toBeLessThan(0.05);
        expect(topPx).toBeGreaterThanOrEqual(layout.yPin);
        expect(topPx).toBeLessThan(layout.viewH);
      });
    }
  });

  it('вертикальная перспектива книг при прокрутке: внизу экрана виден верхний срез (--view-above → 1), а при пролистывании вверх остаётся только корешок (--view-above → 0)', async () => {
    expect(computeShelfPerspectiveFactor(160, 844, 56)).toBe(0);
    expect(computeShelfPerspectiveFactor(450, 844, 56)).toBeGreaterThan(0.35);
    expect(computeShelfPerspectiveFactor(450, 844, 56)).toBeLessThan(0.65);
    expect(computeShelfPerspectiveFactor(760, 844, 56)).toBe(1);

    const origH = window.innerHeight;
    Object.defineProperty(window, 'innerHeight', { value: 844, configurable: true });
    try {
      const host = document.createElement('div');
      document.body.appendChild(host);

      await renderShelvesView(host, SAMPLE_BOOKS, [], {
        shelves: {
          grouping: 'series',
          bookEdgeColors: { b3: '#d9ad4b' },
        },
      });

      const units = [...host.querySelectorAll('.shelf-unit')];
      expect(units.length).toBe(2);

      const b3El = host.querySelector('.shelf-book[data-book-id="b3"]');
      expect(b3El.querySelector('.shelf-book-top-edge')).not.toBeNull();
      expect(b3El.style.getPropertyValue('--edge-color')).toBe('#d9ad4b');

      const row0 = units[0].querySelector('.shelf-row');
      const row1 = units[1].querySelector('.shelf-row');
      let scrollOffset = 0;
      row0.getBoundingClientRect = () => ({ top: 140 - scrollOffset, bottom: 376 - scrollOffset, left: 0, right: 390, width: 390, height: 236 });
      row1.getBoundingClientRect = () => ({ top: 650 - scrollOffset, bottom: 886 - scrollOffset, left: 0, right: 390, width: 390, height: 236 });

      updateShelvesPerspective(host);
      expect(parseFloat(units[0].style.getPropertyValue('--view-above'))).toBe(0);
      expect(parseFloat(units[1].style.getPropertyValue('--view-above'))).toBe(1);

      scrollOffset = 510;
      updateShelvesPerspective(host);
      expect(parseFloat(units[1].style.getPropertyValue('--view-above'))).toBe(0);
    } finally {
      Object.defineProperty(window, 'innerHeight', { value: origH, configurable: true });
    }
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
        shelves: { background: 'custom', plankStyle: 'custom', plankTextureMode: 'stretch' },
      });

      const bgFixed = host.querySelector('.shelves-bg-fixed');
      expect(bgFixed).not.toBeNull();
      expect(host.querySelector('.shelves-stage').dataset.activeBgUrl).toBe('blob:https://example.test/bg-2');
      expect(host.querySelector('.shelf-plank').style.backgroundSize).toBe('100% 100%');
    } finally {
      URL.createObjectURL = origCreate;
      URL.revokeObjectURL = origRevoke;
      Object.defineProperty(window, 'innerWidth', { value: origW, configurable: true });
      Object.defineProperty(window, 'innerHeight', { value: origH, configurable: true });
    }
  });

  it('3D-окно книги на полке отображает все цветные теги книги без открытия карточки, а также крестик закрытия в правом верхнем углу (#sf-close-top)', async () => {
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
      tags: SAMPLE_TAGS,
      onSaveConfigSilent: async (next) => { savedSilentCfg = next; },
    });

    // 1) Книга КОРЕШКОМ ВПЕРЁД (b3 — имеет 4 тега)
    const spineBookOnShelf = host.querySelector('.shelf-book[data-book-id="b3"]');
    const shelfSpineInnerHtml = spineBookOnShelf.querySelector('.shelf-spine-body').innerHTML.trim();
    spineBookOnShelf.click();

    expect(spineBookOnShelf.classList.contains('is-flying-away')).toBe(true);

    const flipCard = document.querySelector('.shelf-flip-card');
    expect(flipCard.classList.contains('is-spine-mode')).toBe(true);
    expect(flipCard.classList.contains('is-entering-flight')).toBe(true);
    expect(flipCard.querySelector('#sf-3d-carrier')).not.toBeNull();

    // Крестик закрытия в правом верхнем углу окна присутствует одновременно с нижней кнопкой «Закрыть»
    const topCloseBtn = flipCard.querySelector('#sf-close-top');
    const bottomCloseBtn = flipCard.querySelector('#sf-close');
    expect(topCloseBtn).not.toBeNull();
    expect(bottomCloseBtn).not.toBeNull();

    // Отображаются ВСЕ 4 тега книги b3 прямо в окне полки без открытия карточки книги (с их цветами)
    const tagChips = [...flipCard.querySelectorAll('.shelf-flip-tags .tag-chip')];
    expect(tagChips.map((el) => el.textContent.trim())).toEqual(['порталы', 'любимое', 'бумажная', 'перечитать']);
    expect(tagChips[0].getAttribute('style')).toContain('#7fb8b0');
    expect(tagChips[1].getAttribute('style')).toContain('#e8a33d');

    const cloneSpine = flipCard.querySelector('.shelf-flip-spine-clone');
    expect(cloneSpine.innerHTML.trim()).toBe(shelfSpineInnerHtml);

    const book3d = flipCard.querySelector('#sf-3d-book');
    expect(book3d.style.getPropertyValue('--edge-color')).toBe('#d9ad4b');

    vi.advanceTimersByTime(FLIP_UI_REVEAL_DELAY_MS + 40);
    expect(flipCard.classList.contains('is-ui-visible')).toBe(true);

    const crimsonDot = flipCard.querySelector('[data-sf-edge="#a3242b"]');
    crimsonDot.click();
    await Promise.resolve();
    expect(book3d.style.getPropertyValue('--edge-color')).toBe('#a3242b');
    expect(spineBookOnShelf.style.getPropertyValue('--edge-color')).toBe('#a3242b');
    expect(savedSilentCfg?.bookEdgeColors?.b3).toBe('#a3242b');

    // Закрываем через верхний правый крестик (#sf-close-top) -> запускается плавный обратный улёт на полку
    topCloseBtn.click();
    await Promise.resolve();
    expect(flipCard.classList.contains('is-ui-visible')).toBe(false);
    expect(flipCard.classList.contains('is-closing-flight')).toBe(true);

    vi.advanceTimersByTime(FLIP_CLOSE_DURATION_MS + 35);
    expect(document.querySelector('.shelf-flip-overlay')).toBeNull();
    expect(spineBookOnShelf.classList.contains('is-flying-away')).toBe(false);

    // 2) Книга ОБЛОЖКОЙ ВПЕРЁД (b2)
    vi.advanceTimersByTime(400);
    const faceBookOnShelf = host.querySelector('.shelf-book[data-book-id="b2"]');
    faceBookOnShelf.click();
    const faceFlipCard = document.querySelector('.shelf-flip-card');
    expect(faceFlipCard.classList.contains('is-faceout-mode')).toBe(true);
    faceFlipCard.querySelector('#sf-close').click();
    await Promise.resolve();
    expect(faceFlipCard.classList.contains('is-closing-flight')).toBe(true);

    const faceCarrier = faceFlipCard.querySelector('#sf-3d-carrier');
    faceCarrier.dispatchEvent(new Event('animationend'));
    expect(document.querySelector('.shelf-flip-overlay')).toBeNull();
    expect(faceBookOnShelf.classList.contains('is-flying-away')).toBe(false);
  });

  it('sanitizeSettingsForExport сохраняет цвет среза, привязанные/скрытые полки и отступы без утечки секретов', () => {
    const safe = sanitizeSettingsForExport({
      homeViewMode: 'shelves',
      shelves: {
        grouping: 'series',
        bookEdgeColors: { b1: '#a3242b' },
        bookOffsets: { b1: 80 },
        extraShelves: [{ id: 's1', title: 'Тег: любимое', link: { type: 'tag', value: 'любимое' } }],
        hiddenShelves: ['series:__none__'],
      },
      xkiroApiKey: 'secret-must-not-export',
    });
    expect(safe.shelves.bookEdgeColors.b1).toBe('#a3242b');
    expect(safe.shelves.extraShelves[0].link).toEqual({ type: 'tag', value: 'любимое' });
    expect(safe.shelves.hiddenShelves).toEqual(['series:__none__']);
    expect(safe).not.toHaveProperty('xkiroApiKey');
  });

  it('настройка размера книги: кнопка «Выровнять все книги на этой полке по высоте» задаёт единую АБСОЛЮТНУЮ высоту (heightPx) всем книгам полки, сохраняя индивидуальную толщину', async () => {
    let savedCfg = null;
    const cfg = ensureShelvesConfig({
      bookSizeOverrides: { b2: { widthPx: 46 } },
    });
    const bookA = { ...SAMPLE_BOOKS[0], id: 'book-alpha-tall' };
    const bookB = { ...SAMPLE_BOOKS[1], id: 'b2' };
    // До выравнивания у книг разная базовая высота из-за hashStr(id) % 16
    const beforeA = computeShelfBookDimensions(bookA, cfg).height;
    const beforeB = computeShelfBookDimensions(bookB, cfg).height;
    expect(beforeA).not.toBe(beforeB);

    const shelf = { id: 'series:Эпоха мёртвых', title: 'Серия: Эпоха мёртвых', books: [bookA, bookB] };

    openBookShelfSizeModal(bookA, cfg, {
      onUpdateConfig: async (next) => { savedCfg = next; },
    }, shelf);

    const hRange = document.querySelector('#bsz-h');
    hRange.value = '100';
    hRange.dispatchEvent(new Event('input'));

    const matchBtn = document.querySelector('#bsz-match-shelf-height');
    expect(matchBtn).not.toBeNull();
    matchBtn.click();
    await Promise.resolve();

    expect(savedCfg.bookSizeOverrides[bookA.id].heightPx).toBeGreaterThanOrEqual(90);
    expect(savedCfg.bookSizeOverrides[bookB.id].heightPx).toBe(savedCfg.bookSizeOverrides[bookA.id].heightPx);
    expect(savedCfg.bookSizeOverrides[bookB.id].widthPx).toBe(46);

    // После выравнивания итоговая высота в пикселях у ВСЕХ книг на полке строго одинаковая
    const afterA = computeShelfBookDimensions(bookA, savedCfg).height;
    const afterB = computeShelfBookDimensions(bookB, savedCfg).height;
    expect(afterA).toBe(afterB);
  });

  it('перестановка книг в режиме «↔ Расставить»: перескок через соседние книги с расхождением соседей и тихое сохранение без моргания экрана', async () => {
    const host = document.createElement('div');
    document.body.appendChild(host);
    setShelfArrangeMode(true);
    let silentCfg = null;
    let fullRerenderCalled = false;

    await renderShelvesView(host, SAMPLE_BOOKS, [], {
      shelves: { grouping: 'series' },
    }, {
      onSaveConfigSilent: async (next) => { silentCfg = next; },
      onUpdateConfig: async () => { fullRerenderCalled = true; },
    });

    const epohaRow = host.querySelector('[data-shelf-row="series:Эпоха мёртвых"]');
    const b1El = epohaRow.querySelector('.shelf-book[data-book-id="b1"]');
    const b2El = epohaRow.querySelector('.shelf-book[data-book-id="b2"]');

    b1El.getBoundingClientRect = () => ({ left: 24, right: 56, width: 32, top: 68, bottom: 240, height: 172 });
    b2El.getBoundingClientRect = () => ({ left: 57, right: 89, width: 32, top: 68, bottom: 240, height: 172 });
    epohaRow.getBoundingClientRect = () => ({ left: 0, right: 390, width: 390, top: 0, bottom: 240, height: 240 });

    // Перетаскиваем b1 вправо, перескакивая через b2 (dx = +70px)
    b1El.dispatchEvent(new MouseEvent('pointerdown', { bubbles: true, clientX: 40, clientY: 150 }));
    epohaRow.dispatchEvent(new MouseEvent('pointermove', { bubbles: true, clientX: 110, clientY: 150 }));

    // Соседняя книга b2 сдвинулась в сторону (--arrange-shift), освобождая место для b1
    expect(parseFloat(b2El.style.getPropertyValue('--arrange-shift'))).toBeLessThan(0);

    epohaRow.dispatchEvent(new MouseEvent('pointerup', { bubbles: true, clientX: 110, clientY: 150 }));
    await Promise.resolve();

    // Порядок книг в DOM обновился in-place на ['b2', 'b1'], сохранился тихо (БЕЗ полного перерендера и моргания экрана!)
    const domOrder = [...epohaRow.querySelectorAll('.shelf-book')].map((el) => el.dataset.bookId);
    expect(domOrder).toEqual(['b2', 'b1']);
    expect(silentCfg?.shelfOverrides?.['series:Эпоха мёртвых']?.bookOrder).toEqual(['b2', 'b1']);
    expect(fullRerenderCalled).toBe(false);
  });

  it('app.css: .topbar учитывает безопасную верхнюю зону iPhone (calc(var(--topbar-h) + env(safe-area-inset-top, 0px)))', () => {
    const css = readFileSync(resolve(process.cwd(), 'app.css'), 'utf8');
    expect(css).toContain('height: calc(var(--topbar-h) + env(safe-area-inset-top, 0px));');
  });
});
