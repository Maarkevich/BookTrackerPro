// @vitest-environment jsdom
import 'fake-indexeddb/auto';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  ensureShelvesConfig,
  layoutSpineAuthor,
  layoutSpineTitle,
  computeShelfBookDimensions,
  computeGarlandLayout,
  renderGarlandHtml,
  computeShelfPerspectiveFactor,
  updateShelvesPerspective,
  measureRowOverflow,
  renderShelvesView,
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
  { id: 'b1', title: 'Я еду домой', author: 'Андрей Круз', series: 'Эпоха мёртвых', seriesNumber: 1, pageCount: 380, status: 'reading' },
  { id: 'b2', title: 'Москва', author: 'Андрей Круз', series: 'Эпоха мёртвых', seriesNumber: 2, pageCount: 420, status: 'finished' },
  { id: 'b3', title: 'Возле Тьмы. Чужой', author: 'Андрей и Мария Круз', series: 'На пороге тьмы', seriesNumber: 3, pageCount: 350, status: 'finished' },
];

describe('shelves.js & drawer UI — режим Полки (v3.9.14)', () => {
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

  it('предустановленные гирлянды: нить непрерывна от 0 до 1000 без обрезания дуг, а все огоньки лежат строго на кривой Безье нити по касательной', () => {
    for (const gid of ['warm', 'edison', 'ivy', 'stars']) {
      const layout = computeGarlandLayout(gid);
      expect(layout.pathD.startsWith('M0,')).toBe(true);
      expect(layout.pathD.endsWith(`1000.0,${layout.yPin.toFixed(1)}`)).toBe(true);
      // Нет команды T (которая отражала контрольные точки в отрицательный Y и обрезала половину нити)
      expect(layout.pathD).not.toContain(' T');

      const html = renderGarlandHtml(gid);
      const wrap = document.createElement('div');
      wrap.innerHTML = html;
      const svg = wrap.querySelector('svg.shelf-garland-wire');
      expect(svg).not.toBeNull();
      expect(svg.getAttribute('viewBox')).toBe(`0 0 1000 ${layout.viewH}`);

      const bulbEls = [...wrap.querySelectorAll('.shelf-bulb')];
      expect(bulbEls.length).toBe(layout.bulbs.length);

      // Проверяем, что каждый огонёк расположен точно на квадратичной кривой Безье нити y(x) в своей точке left%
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

      // Каждая книга на полке содержит верхний срез (.shelf-book-top-edge) с цветом обреза книги
      const b3El = host.querySelector('.shelf-book[data-book-id="b3"]');
      expect(b3El.querySelector('.shelf-book-top-edge')).not.toBeNull();
      expect(b3El.style.getPropertyValue('--edge-color')).toBe('#d9ad4b');

      // Изначально верхняя полка у верха экрана (Y=140 -> bookTopY=208 -> прямой взгляд 0), вторая полка внизу экрана (Y=650 -> bookTopY=718 -> взгляд сверху 1)
      const row0 = units[0].querySelector('.shelf-row');
      const row1 = units[1].querySelector('.shelf-row');
      let scrollOffset = 0;
      row0.getBoundingClientRect = () => ({ top: 140 - scrollOffset, bottom: 376 - scrollOffset, left: 0, right: 390, width: 390, height: 236 });
      row1.getBoundingClientRect = () => ({ top: 650 - scrollOffset, bottom: 886 - scrollOffset, left: 0, right: 390, width: 390, height: 236 });

      updateShelvesPerspective(host);
      expect(parseFloat(units[0].style.getPropertyValue('--view-above'))).toBe(0);
      expect(parseFloat(units[1].style.getPropertyValue('--view-above'))).toBe(1);

      // Пролистываем страницу вниз на 510px: нижняя полка поднимается в верхнюю часть экрана -> её верхний срез плавно исчезает до 0!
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

  it('бесшовный 2-точечный 3D-носитель (#sf-3d-carrier) + идентичный корешок, живая смена цвета среза (включая книгу на полке) и плавный возврат без зависания', async () => {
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

    // 1) Книга КОРЕШКОМ ВПЕРЁД (b3)
    const spineBookOnShelf = host.querySelector('.shelf-book[data-book-id="b3"]');
    const shelfSpineInnerHtml = spineBookOnShelf.querySelector('.shelf-spine-body').innerHTML.trim();
    spineBookOnShelf.click();

    expect(spineBookOnShelf.classList.contains('is-flying-away')).toBe(true);

    const flipCard = document.querySelector('.shelf-flip-card');
    expect(flipCard.classList.contains('is-spine-mode')).toBe(true);
    expect(flipCard.classList.contains('is-entering-flight')).toBe(true);
    expect(flipCard.querySelector('#sf-3d-carrier')).not.toBeNull();

    // Внутренность корешка 3D-книги 100% совпадает с телом корешка на полке
    const cloneSpine = flipCard.querySelector('.shelf-flip-spine-clone');
    expect(cloneSpine.innerHTML.trim()).toBe(shelfSpineInnerHtml);

    expect(flipCard.querySelector('.shelf-flip-3d-hinge')).not.toBeNull();
    expect(flipCard.querySelectorAll('.shelf-flip-pages')).toHaveLength(3);
    const book3d = flipCard.querySelector('#sf-3d-book');
    expect(book3d.style.getPropertyValue('--edge-color')).toBe('#d9ad4b');

    vi.advanceTimersByTime(FLIP_UI_REVEAL_DELAY_MS + 40);
    expect(flipCard.classList.contains('is-ui-visible')).toBe(true);

    // Смена цвета среза сразу обновляет и 3D-макет, и верхний срез книги на полке
    const crimsonDot = flipCard.querySelector('[data-sf-edge="#a3242b"]');
    crimsonDot.click();
    await Promise.resolve();
    expect(book3d.style.getPropertyValue('--edge-color')).toBe('#a3242b');
    expect(spineBookOnShelf.style.getPropertyValue('--edge-color')).toBe('#a3242b');
    expect(savedSilentCfg?.bookEdgeColors?.b3).toBe('#a3242b');

    flipCard.querySelector('#sf-close').click();
    await Promise.resolve();
    expect(flipCard.classList.contains('is-ui-visible')).toBe(false);
    expect(flipCard.classList.contains('is-closing-flight')).toBe(true);

    vi.advanceTimersByTime(FLIP_CLOSE_DURATION_MS + 35);
    expect(document.querySelector('.shelf-flip-overlay')).toBeNull();
    expect(spineBookOnShelf.classList.contains('is-flying-away')).toBe(false);

    // 2) Книга ОБЛОЖКОЙ ВПЕРЁД (b2) — мгновенное бесшовное завершение по animationend на носителе без зависания у полки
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
