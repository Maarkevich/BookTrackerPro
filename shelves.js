// 📦 BookTrackerPro — shelves.js
// 🔖 v3.9.11 | 2026-12-13
// 📝 Режим «Полки» для главного экрана:
//    — Корешки книг без лишних полос, адаптивный размер шрифта (крупный для
//      коротких названий, 2 строки для длинных), автор сверху в 2 строки, номер серии снизу
//    — Камера с вертикальной рамкой корешка + интерактивный редактор «Границы снимка» (4 угла + поворот)
//    — Неограниченное число книг на полке с горизонтальной прокруткой и плавной автопрокруткой у края
//    — Свободное помещение любой книги на любую полку, редактирование подписи и цвета таблички (с авто/ручным цветом текста)
//    — Плавная волновая реакция корешков (Гауссов профиль без рывков на границах)
//    — Кинематографичный 3D-разворот книги на 90° с одновременным приближением, размытием фона и появлением кнопок с задержкой
// ─────────────────────────────────────────────
import { loadCovers, saveCover, deleteCover, BOOK_STATUSES } from './db.js';
import { getSeriesList } from './series.js';
import {
  esc, escAttr, safeUrl, showToast, trackOverlay, untrackOverlay,
  coverPlaceholderHtml, applyCoverFallback, makeCardKeyboardAccessible,
} from './utils.js';
import { icon } from './icons.js';
import { showConfirm } from './uikit.js';

// ═══════════════════════════════════════════════
//  1. КОНСТАНТЫ И ПРЕСЕТЫ
// ═══════════════════════════════════════════════
export const SHELF_BACKGROUNDS = [
  { id: 'wood-dark', label: 'Тёмное дерево', preview: 'linear-gradient(180deg,#231710,#170f0a)' },
  { id: 'brick',     label: 'Кирпичная стена', preview: 'linear-gradient(135deg,#3e1f19,#24120e)' },
  { id: 'damask',    label: 'Винтажные обои', preview: 'linear-gradient(180deg,#2c231a,#1d1610)' },
  { id: 'night',     label: 'Ночная библиотека', preview: 'linear-gradient(180deg,#151924,#0d1017)' },
  { id: 'custom',    label: 'Свой фон', preview: 'linear-gradient(135deg,#3a2d22,#241b14)' },
];

export const SHELF_PLANKS = [
  { id: 'oak-dark',  label: 'Тёмный орех', preview: 'linear-gradient(180deg,#6e4a2e,#4a301c 65%,#2b1b0f)' },
  { id: 'oak-light', label: 'Светлый дуб', preview: 'linear-gradient(180deg,#9c7248,#745230 65%,#4a331d)' },
  { id: 'mahogany',  label: 'Красное дерево', preview: 'linear-gradient(180deg,#6d3224,#4a1f16 65%,#2b110c)' },
  { id: 'ebony',     label: 'Графит / Эбен', preview: 'linear-gradient(180deg,#3a3734,#262321 65%,#141210)' },
  { id: 'custom',    label: 'Своя текстура', preview: 'linear-gradient(180deg,#5d422a,#382618)' },
];

export const PLAQUE_COLOR_PRESETS = [
  { id: 'brass',   color: '#b89149', label: 'Латунь' },
  { id: 'gold',    color: '#e0be72', label: 'Золото' },
  { id: 'bronze',  color: '#5a3e24', label: 'Бронза' },
  { id: 'silver',  color: '#b8c0c8', label: 'Серебро' },
  { id: 'emerald', color: '#214d3c', label: 'Изумруд' },
  { id: 'burgundy',color: '#6b2222', label: 'Бордо' },
  { id: 'graphite',color: '#2c2f36', label: 'Графит' },
  { id: 'ivory',   color: '#efe5d1', label: 'Слоновая кость' },
];

export const SHELF_GARLANDS = [
  { id: 'none',   label: 'Без гирлянды' },
  { id: 'warm',   label: 'Тёплые огоньки' },
  { id: 'edison', label: 'Лампы Эдисона' },
  { id: 'ivy',    label: 'Плющ с огоньками' },
  { id: 'stars',  label: 'Звёздная нить' },
];

export const SHELF_DECORS = [
  { id: 'candle', label: 'Свеча в стакане', defaultSize: 56 },
  { id: 'bonsai', label: 'Бонсай', defaultSize: 82 },
  { id: 'orb',    label: 'Хрустальный шар', defaultSize: 70 },
  { id: 'jar',    label: 'Банка со светлячками', defaultSize: 68 },
  { id: 'vase',   label: 'Ваза с сухоцветами', defaultSize: 86 },
  { id: 'stack',  label: 'Стопка мини-книг', defaultSize: 54 },
  { id: 'tassel', label: 'Золотая кисточка', defaultSize: 48 },
];

export const DEFAULT_SHELVES_CONFIG = Object.freeze({
  grouping: 'series',          // 'series' | 'collections' | 'manual'
  background: 'wood-dark',     // SHELF_BACKGROUNDS id
  plankStyle: 'oak-dark',      // SHELF_PLANKS id
  garland: 'warm',             // SHELF_GARLANDS id
  defaultPlaqueColor: '#b89149',
  defaultPlaqueTextColor: '',  // '' = auto contrast
  bookDisplay: {},             // { [bookId]: 'spine' | 'cover' }
  bookShelfMap: {},            // { [bookId]: targetShelfId } — ручной перенос любой книги на любую полку
  shelfOverrides: {},          // { [shelfId]: { title?, plaqueColor?, plaqueTextColor?, bookOrder?: string[] } }
  extraShelves: [],            // [{ id, title }] — доп. пользовательские полки в любом режиме
  manualShelves: [],           // [{ id, title, bookIds: [] }]
  decors: [],                  // [{ id, type, label, customAssetId, shelfId, shelfIndex, position, size }]
});

function sanitizeHexColor(val, fallback = '') {
  const s = String(val || '').trim();
  return /^#[0-9a-fA-F]{6}$/.test(s) ? s.toLowerCase() : fallback;
}

export function contrastColorForHex(hex) {
  const clean = sanitizeHexColor(hex, '#b89149').slice(1);
  const r = parseInt(clean.slice(0, 2), 16);
  const g = parseInt(clean.slice(2, 4), 16);
  const b = parseInt(clean.slice(4, 6), 16);
  const lum = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
  return lum > 0.54 ? '#1e140a' : '#f7efe1';
}

export function ensureShelvesConfig(raw) {
  const src = (raw && typeof raw === 'object' && !Array.isArray(raw)) ? raw : {};
  const grouping = ['series', 'collections', 'manual'].includes(src.grouping) ? src.grouping : 'series';
  const background = SHELF_BACKGROUNDS.some((b) => b.id === src.background) ? src.background : 'wood-dark';
  const plankStyle = SHELF_PLANKS.some((p) => p.id === src.plankStyle) ? src.plankStyle : 'oak-dark';
  const garland = SHELF_GARLANDS.some((g) => g.id === src.garland) ? src.garland : 'warm';
  const defaultPlaqueColor = sanitizeHexColor(src.defaultPlaqueColor, '#b89149');
  const defaultPlaqueTextColor = sanitizeHexColor(src.defaultPlaqueTextColor, '');
  const bookDisplay = (src.bookDisplay && typeof src.bookDisplay === 'object' && !Array.isArray(src.bookDisplay))
    ? { ...src.bookDisplay } : {};
  const bookShelfMap = (src.bookShelfMap && typeof src.bookShelfMap === 'object' && !Array.isArray(src.bookShelfMap))
    ? { ...src.bookShelfMap } : {};
  const shelfOverrides = {};
  if (src.shelfOverrides && typeof src.shelfOverrides === 'object' && !Array.isArray(src.shelfOverrides)) {
    for (const [k, v] of Object.entries(src.shelfOverrides)) {
      if (!v || typeof v !== 'object') continue;
      shelfOverrides[k] = {
        title: typeof v.title === 'string' ? v.title : '',
        plaqueColor: sanitizeHexColor(v.plaqueColor, ''),
        plaqueTextColor: sanitizeHexColor(v.plaqueTextColor, ''),
        bookOrder: Array.isArray(v.bookOrder) ? v.bookOrder.filter((id) => typeof id === 'string') : [],
      };
    }
  }
  const extraShelves = Array.isArray(src.extraShelves)
    ? src.extraShelves.filter((s) => s && typeof s.id === 'string').map((s) => ({
      id: s.id,
      title: String(s.title || 'Новая полка'),
    }))
    : [];
  const manualShelves = Array.isArray(src.manualShelves)
    ? src.manualShelves.filter((s) => s && typeof s.id === 'string').map((s) => ({
      id: s.id,
      title: String(s.title || 'Полка'),
      bookIds: Array.isArray(s.bookIds) ? s.bookIds.filter((id) => typeof id === 'string') : [],
    }))
    : [];
  const decors = Array.isArray(src.decors)
    ? src.decors.filter((d) => d && typeof d.id === 'string').map((d) => ({
      id: d.id,
      type: String(d.type || 'candle'),
      label: String(d.label || ''),
      customAssetId: typeof d.customAssetId === 'string' ? d.customAssetId : '',
      shelfId: String(d.shelfId || ''),
      shelfIndex: Math.max(0, parseInt(d.shelfIndex, 10) || 0),
      position: ['left', 'center', 'right'].includes(d.position) ? d.position : 'right',
      size: Math.max(32, Math.min(150, Number(d.size) || 64)),
    }))
    : [];
  return {
    grouping, background, plankStyle, garland,
    defaultPlaqueColor, defaultPlaqueTextColor,
    bookDisplay, bookShelfMap, shelfOverrides, extraShelves,
    manualShelves, decors,
  };
}

// ═══════════════════════════════════════════════
//  2. КЕШ АССЕТОВ В INDEXEDDB (фон, текстура, декор, корешки)
// ═══════════════════════════════════════════════
const _assetUrls = new Map();

async function ensureValidImageBlob(blob, fallbackW = 320, fallbackH = 480) {
  if (blob && blob.size >= 220 && /^image\/(jpeg|png|webp)/i.test(blob.type || '')) {
    return blob;
  }
  if (typeof document === 'undefined') return blob;
  // Гарантируем >= 200 байт для isValidCoverBlob в db.js даже для однотонных изображений
  const canvas = document.createElement('canvas');
  canvas.width = fallbackW;
  canvas.height = fallbackH;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const grad = ctx.createLinearGradient(0, 0, fallbackW, fallbackH);
    grad.addColorStop(0, '#2a1d15');
    grad.addColorStop(1, '#1a110c');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, fallbackW, fallbackH);
  }
  const pngBlob = await new Promise((r) => canvas.toBlob((b) => r(b), 'image/png'));
  return (pngBlob && pngBlob.size >= 220) ? pngBlob : blob;
}

export async function getShelfAssetUrl(assetKey) {
  if (!assetKey) return '';
  if (_assetUrls.has(assetKey)) return _assetUrls.get(assetKey);
  try {
    const map = await loadCovers([assetKey]);
    const blob = map.get(assetKey);
    if (blob) {
      const url = URL.createObjectURL(blob);
      _assetUrls.set(assetKey, url);
      return url;
    }
  } catch { /* ignore */ }
  return '';
}

export async function loadShelfAssetsMap(keys) {
  const unique = [...new Set((keys || []).filter(Boolean))];
  const missing = unique.filter((k) => !_assetUrls.has(k));
  if (missing.length > 0) {
    try {
      const loaded = await loadCovers(missing);
      for (const [k, blob] of loaded.entries()) {
        if (blob) {
          const url = URL.createObjectURL(blob);
          _assetUrls.set(k, url);
        }
      }
    } catch { /* ignore */ }
  }
  const out = new Map();
  for (const k of unique) {
    if (_assetUrls.has(k)) out.set(k, _assetUrls.get(k));
  }
  return out;
}

export async function saveShelfAssetBlob(assetKey, rawBlob) {
  const blob = await ensureValidImageBlob(rawBlob);
  const ok = await saveCover(assetKey, blob);
  if (ok) {
    const prev = _assetUrls.get(assetKey);
    if (prev) { try { URL.revokeObjectURL(prev); } catch {} }
    _assetUrls.set(assetKey, URL.createObjectURL(blob));
  }
  return ok;
}

export async function removeShelfAsset(assetKey) {
  const prev = _assetUrls.get(assetKey);
  if (prev) {
    try { URL.revokeObjectURL(prev); } catch {}
    _assetUrls.delete(assetKey);
  }
  return deleteCover(assetKey);
}

// ═══════════════════════════════════════════════
//  3. ПАЛИТРА КОРЕШКА И АДАПТИВНАЯ ТИПОГРАФИКА НАЗВАНИЯ
// ═══════════════════════════════════════════════
const FALLBACK_SPINE_PALETTES = [
  { bg: '#6e2323', bgDark: '#471414', fg: '#f6e3ba' },
  { bg: '#1e3557', bgDark: '#122038', fg: '#f4e6c8' },
  { bg: '#214d3d', bgDark: '#133025', fg: '#f3e5c5' },
  { bg: '#8f6528', bgDark: '#5e4016', fg: '#fff4da' },
  { bg: '#47362b', bgDark: '#2c2019', fg: '#f2dec0' },
  { bg: '#4a2b4f', bgDark: '#2e1932', fg: '#f5e2f7' },
  { bg: '#30363d', bgDark: '#1c2026', fg: '#e6edf3' },
  { bg: '#5a522a', bgDark: '#3b3519', fg: '#f9f0cf' },
];

const _paletteCache = new Map();

function hashStr(str) {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return Math.abs(h);
}

export function fallbackPaletteForBook(book) {
  const key = `${book?.id || ''}|${book?.title || ''}|${book?.author || ''}`;
  const idx = hashStr(key) % FALLBACK_SPINE_PALETTES.length;
  const p = FALLBACK_SPINE_PALETTES[idx];
  return { bg: p.bg, bgDark: p.bgDark, fg: p.fg };
}

function rgbToHex(r, g, b) {
  const clamp = (v) => Math.max(0, Math.min(255, Math.round(v)));
  return '#' + [clamp(r), clamp(g), clamp(b)].map((x) => x.toString(16).padStart(2, '0')).join('');
}

function contrastTextColor(r, g, b) {
  const lum = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
  return lum > 0.58 ? '#211812' : '#f6e7cb';
}

export function extractCoverPalette(coverUrl) {
  if (!coverUrl || typeof document === 'undefined') return Promise.resolve(null);
  if (_paletteCache.has(coverUrl)) return Promise.resolve(_paletteCache.get(coverUrl));
  return new Promise((resolve) => {
    const img = new Image();
    if (/^https?:\/\//i.test(coverUrl)) img.crossOrigin = 'anonymous';
    img.onload = () => {
      try {
        const canvas = document.createElement('canvas');
        canvas.width = 12;
        canvas.height = 16;
        const ctx = canvas.getContext('2d');
        if (!ctx) { resolve(null); return; }
        ctx.drawImage(img, 0, 0, 12, 16);
        const data = ctx.getImageData(0, 0, 12, 16).data;
        let rSum = 0; let gSum = 0; let bSum = 0; let count = 0;
        for (let i = 0; i < data.length; i += 4) {
          if (data[i + 3] < 128) continue;
          rSum += data[i];
          gSum += data[i + 1];
          bSum += data[i + 2];
          count++;
        }
        if (count === 0) { resolve(null); return; }
        const r = rSum / count;
        const g = gSum / count;
        const b = bSum / count;
        const palette = {
          bg: rgbToHex(r, g, b),
          bgDark: rgbToHex(r * 0.62, g * 0.62, b * 0.62),
          fg: contrastTextColor(r, g, b),
        };
        _paletteCache.set(coverUrl, palette);
        resolve(palette);
      } catch {
        resolve(null);
      }
    };
    img.onerror = () => resolve(null);
    img.src = coverUrl;
  });
}

export function formatAuthorTwoLines(author) {
  const clean = String(author || '').trim();
  if (!clean) return ['', ''];
  const firstAuthor = clean.split(/[,;]/)[0].trim();
  const words = firstAuthor.split(/\s+/).filter(Boolean);
  if (words.length === 1) return [words[0].slice(0, 12), ''];
  if (words.length === 2) return [words[0].slice(0, 12), words[1].slice(0, 12)];
  return [words.slice(0, -1).join(' ').slice(0, 12), words[words.length - 1].slice(0, 12)];
}

/**
 * Адаптивная раскладка названия книги для корешка:
 *   — короткое (≤ 11 симв.) → крупный шрифт в 1 строку ('short');
 *   — среднее (12..21 симв.) → обычный шрифт в 1 строку ('medium');
 *   — длинное (> 21 симв.) → уменьшенный шрифт в 2 сбалансированные строки ('long').
 */
export function layoutSpineTitle(rawTitle) {
  const title = String(rawTitle || 'Без названия').trim() || 'Без названия';
  const len = title.length;
  if (len <= 11) {
    return { sizeClass: 'is-short', lines: [title] };
  }
  if (len <= 21) {
    return { sizeClass: 'is-medium', lines: [title] };
  }
  const words = title.split(/\s+/).filter(Boolean);
  if (words.length <= 1) {
    const mid = Math.ceil(title.length / 2);
    return { sizeClass: 'is-long', lines: [title.slice(0, mid), title.slice(mid)] };
  }
  const half = title.length / 2;
  let acc = 0;
  let splitIdx = 1;
  let bestDiff = Infinity;
  for (let i = 1; i < words.length; i++) {
    acc += words[i - 1].length + (i > 1 ? 1 : 0);
    const diff = Math.abs(half - acc);
    if (diff < bestDiff) {
      bestDiff = diff;
      splitIdx = i;
    }
  }
  const line1 = words.slice(0, splitIdx).join(' ');
  const line2 = words.slice(splitIdx).join(' ');
  return { sizeClass: 'is-long', lines: [line1, line2] };
}

function spineDimensions(book, isTwoLineTitle = false) {
  const pages = Number(book?.pageCount) || 0;
  let width = pages > 0 ? Math.max(34, Math.min(56, Math.round(30 + pages / 26))) : 40;
  if (isTwoLineTitle) width = Math.max(46, width + 6);
  const hHash = hashStr(String(book?.id || book?.title || '')) % 18;
  const height = 168 + hHash;
  return { width, height };
}

// ═══════════════════════════════════════════════
//  4. ПОСТРОЕНИЕ ПОЛОК (с поддержкой переноса любой книги на любую полку)
// ═══════════════════════════════════════════════
export function buildShelvesData(books, collections, rawConfig) {
  const cfg = ensureShelvesConfig(rawConfig);
  const libBooks = (books || []).filter((b) => b && b.id !== '__no_book__');
  const byId = new Map(libBooks.map((b) => [b.id, b]));
  const rawShelves = [];

  if (cfg.grouping === 'series') {
    const seriesList = getSeriesList(libBooks);
    const inSeries = new Set();
    for (const s of seriesList) {
      s.books.forEach((b) => inSeries.add(b.id));
      rawShelves.push({
        id: `series:${s.name}`,
        defaultTitle: `Серия: ${s.name}`,
        books: [...s.books],
      });
    }
    const standalone = libBooks.filter((b) => !inSeries.has(b.id));
    if (standalone.length > 0 || rawShelves.length === 0) {
      rawShelves.push({
        id: 'series:__none__',
        defaultTitle: seriesList.length > 0 ? 'Вне серий' : 'Все книги',
        books: [...standalone],
      });
    }
  } else if (cfg.grouping === 'collections') {
    const usedIds = new Set();
    for (const col of (collections || [])) {
      const colBooks = (col.bookIds || []).map((id) => byId.get(id)).filter(Boolean);
      colBooks.forEach((b) => usedIds.add(b.id));
      rawShelves.push({
        id: `col:${col.id}`,
        defaultTitle: `${col.emoji ? col.emoji + ' ' : ''}${col.name}`,
        books: [...colBooks],
      });
    }
    const rest = libBooks.filter((b) => !usedIds.has(b.id));
    if (rest.length > 0 || rawShelves.length === 0) {
      rawShelves.push({
        id: 'col:__none__',
        defaultTitle: 'Вне подборок',
        books: [...rest],
      });
    }
  } else {
    const placed = new Set();
    for (const ms of cfg.manualShelves) {
      const shelfBooks = ms.bookIds.map((id) => byId.get(id)).filter(Boolean);
      shelfBooks.forEach((b) => placed.add(b.id));
      rawShelves.push({
        id: ms.id,
        defaultTitle: ms.title,
        books: [...shelfBooks],
        isManual: true,
      });
    }
    const unplaced = libBooks.filter((b) => !placed.has(b.id));
    if (unplaced.length > 0 || rawShelves.length === 0) {
      rawShelves.push({
        id: 'manual:__unassigned__',
        defaultTitle: rawShelves.length > 0 ? 'Нераспределённые' : 'Моя первая полка',
        books: [...unplaced],
        isManual: false,
      });
    }
  }

  // Добавляем дополнительные пользовательские полки (для режима series/collections)
  if (cfg.grouping !== 'manual') {
    for (const ex of cfg.extraShelves) {
      if (!rawShelves.some((s) => s.id === ex.id)) {
        rawShelves.push({
          id: ex.id,
          defaultTitle: ex.title,
          books: [],
          isExtra: true,
        });
      }
    }
  }

  // Применяем bookShelfMap (ручное помещение любой книги на любую полку)
  if (cfg.grouping !== 'manual' && Object.keys(cfg.bookShelfMap).length > 0) {
    const shelfById = new Map(rawShelves.map((s) => [s.id, s]));
    for (const [bookId, targetShelfId] of Object.entries(cfg.bookShelfMap)) {
      const targetShelf = shelfById.get(targetShelfId);
      const bookObj = byId.get(bookId);
      if (!targetShelf || !bookObj) continue;
      for (const s of rawShelves) {
        if (s.id !== targetShelfId) {
          s.books = s.books.filter((b) => b.id !== bookId);
        }
      }
      if (!targetShelf.books.some((b) => b.id === bookId)) {
        targetShelf.books.push(bookObj);
      }
    }
  }

  // Применяем переопределения подписей, цветов табличек и кастомного порядка книг
  return rawShelves.map((s) => {
    const ov = cfg.shelfOverrides[s.id] || {};
    let orderedBooks = s.books;
    if (Array.isArray(ov.bookOrder) && ov.bookOrder.length > 0) {
      const orderIdx = new Map(ov.bookOrder.map((id, i) => [id, i]));
      orderedBooks = [...s.books].sort((a, b) => {
        const ia = orderIdx.has(a.id) ? orderIdx.get(a.id) : 99999;
        const ib = orderIdx.has(b.id) ? orderIdx.get(b.id) : 99999;
        return ia - ib;
      });
    }
    const plaqueColor = ov.plaqueColor || cfg.defaultPlaqueColor || '#b89149';
    const plaqueTextColor = ov.plaqueTextColor || cfg.defaultPlaqueTextColor || contrastColorForHex(plaqueColor);
    return {
      ...s,
      title: (ov.title && ov.title.trim()) ? ov.title.trim() : s.defaultTitle,
      plaqueColor,
      plaqueTextColor,
      books: orderedBooks,
    };
  });
}

// ═══════════════════════════════════════════════
//  5. SVG-ДЕКОР И ГИРЛЯНДЫ
// ═══════════════════════════════════════════════
export function renderDecorSvg(type, size = 64) {
  const h = Math.round(size);
  switch (type) {
    case 'candle':
      return `<svg width="${Math.round(h * 0.72)}" height="${h}" viewBox="0 0 44 60" aria-hidden="true">
        <defs><radialGradient id="cg" cx="50%" cy="22%" r="45%"><stop offset="0%" stop-color="#ffe799" stop-opacity=".9"/><stop offset="100%" stop-color="#ff9900" stop-opacity="0"/></radialGradient></defs>
        <circle cx="22" cy="13" r="13" fill="url(#cg)"/>
        <path d="M22 5c2.4 4.2 3.4 6.6 3.4 8.5a3.4 3.4 0 0 1-6.8 0C18.6 11.6 19.6 9.2 22 5z" fill="#ffd166"/>
        <path d="M22 8.5c1.1 2 1.6 3.3 1.6 4.4a1.6 1.6 0 0 1-3.2 0c0-1.1.5-2.4 1.6-4.4z" fill="#fff8dc"/>
        <rect x="11" y="21" width="22" height="34" rx="4" fill="#f3ebd8" fill-opacity=".22" stroke="#d8cbb8" stroke-opacity=".55" stroke-width="1.5"/>
        <rect x="13" y="27" width="18" height="26" rx="2" fill="#e9dec7"/>
      </svg>`;
    case 'bonsai':
      return `<svg width="${Math.round(h * 1.05)}" height="${h}" viewBox="0 0 72 68" aria-hidden="true">
        <path d="M18 52h36l-4 12H22z" fill="#4b3629" stroke="#2d1f16" stroke-width="1.5"/>
        <path d="M35 52c0-10-4-15-9-20m9 15c2-8 9-12 13-18" fill="none" stroke="#5c3d28" stroke-width="4.5" stroke-linecap="round"/>
        <ellipse cx="22" cy="28" rx="14" ry="9" fill="#3a6b35"/>
        <ellipse cx="38" cy="18" rx="16" ry="10" fill="#4c8444"/>
        <ellipse cx="52" cy="27" rx="13" ry="8" fill="#3e7238"/>
      </svg>`;
    case 'orb':
      return `<svg width="${Math.round(h * 0.85)}" height="${h}" viewBox="0 0 56 66" aria-hidden="true">
        <defs><radialGradient id="og" cx="35%" cy="30%" r="65%"><stop offset="0%" stop-color="#e8f3ff" stop-opacity=".95"/><stop offset="45%" stop-color="#8bb4d9" stop-opacity=".55"/><stop offset="100%" stop-color="#2c4159" stop-opacity=".85"/></radialGradient></defs>
        <circle cx="28" cy="26" r="21" fill="url(#og)" stroke="#b8d4ee" stroke-opacity=".6" stroke-width="1.5"/>
        <path d="M16 56h24l-3-10H19z" fill="#8b6b3e" stroke="#4a351b" stroke-width="1.5"/>
        <ellipse cx="28" cy="57" rx="15" ry="3.5" fill="#634a28"/>
      </svg>`;
    case 'jar':
      return `<svg width="${Math.round(h * 0.72)}" height="${h}" viewBox="0 0 48 64" aria-hidden="true">
        <rect x="13" y="6" width="22" height="6" rx="2" fill="#8c6b43"/>
        <rect x="9" y="12" width="30" height="47" rx="7" fill="#d9ecff" fill-opacity=".15" stroke="#c8d9eb" stroke-opacity=".55" stroke-width="1.5"/>
        <circle cx="18" cy="28" r="2.2" fill="#ffe580"/><circle cx="29" cy="22" r="1.8" fill="#ffe580"/>
        <circle cx="24" cy="39" r="2.5" fill="#ffd24d"/><circle cx="31" cy="46" r="2" fill="#ffe580"/>
        <circle cx="17" cy="48" r="1.6" fill="#ffd24d"/>
      </svg>`;
    case 'vase':
      return `<svg width="${Math.round(h * 0.78)}" height="${h}" viewBox="0 0 54 68" aria-hidden="true">
        <path d="M27 34L17 11M27 34L27 7M27 34L37 12" stroke="#c9b28d" stroke-width="1.6" stroke-linecap="round"/>
        <ellipse cx="16" cy="11" rx="3.5" ry="6" transform="rotate(-20 16 11)" fill="#e3cfa9"/>
        <ellipse cx="27" cy="8" rx="3.5" ry="6" fill="#eddcb9"/>
        <ellipse cx="38" cy="12" rx="3.5" ry="6" transform="rotate(20 38 12)" fill="#dcc39a"/>
        <path d="M21 33h12l5 16c1.5 6-2.5 14-11 14s-12.5-8-11-14z" fill="#c7b59b" stroke="#8f7e65" stroke-width="1.5"/>
      </svg>`;
    case 'stack':
      return `<svg width="${Math.round(h * 1.35)}" height="${h}" viewBox="0 0 80 56" aria-hidden="true">
        <rect x="4" y="38" width="72" height="14" rx="2.5" fill="#6b2b2b" stroke="#3d1515" stroke-width="1.5"/>
        <rect x="8" y="24" width="64" height="14" rx="2.5" fill="#27475e" stroke="#152938" stroke-width="1.5"/>
        <rect x="14" y="11" width="52" height="13" rx="2.5" fill="#5e4926" stroke="#382a13" stroke-width="1.5"/>
        <line x1="12" y1="45" x2="64" y2="45" stroke="#e6c88a" stroke-opacity=".45" stroke-width="1.5"/>
      </svg>`;
    case 'tassel':
    default:
      return `<svg width="${Math.round(h * 0.65)}" height="${h}" viewBox="0 0 40 60" aria-hidden="true">
        <path d="M20 4v14" stroke="#e0b251" stroke-width="3" stroke-linecap="round"/>
        <circle cx="20" cy="20" r="4.5" fill="#d49e35"/>
        <path d="M14 24h12l4 28H10z" fill="#e8b84d"/>
        <path d="M16 25v27M20 25v27M24 25v27" stroke="#9e6d17" stroke-width="1.2"/>
      </svg>`;
  }
}

export function renderGarlandHtml(garlandId) {
  if (!garlandId || garlandId === 'none') return '';
  const bulbCount = 16;
  const bulbs = [];
  for (let i = 0; i < bulbCount; i++) {
    const x = 3 + (i / (bulbCount - 1)) * 94;
    const wave = Math.sin((i % 4) * (Math.PI / 3)) * 12;
    const y = 8 + wave;
    if (garlandId === 'edison') {
      bulbs.push(`<span class="shelf-bulb shelf-bulb-edison" style="left:${x.toFixed(1)}%;top:${y.toFixed(1)}px"></span>`);
    } else if (garlandId === 'stars') {
      bulbs.push(`<span class="shelf-bulb shelf-bulb-star" style="left:${x.toFixed(1)}%;top:${y.toFixed(1)}px">✦</span>`);
    } else if (garlandId === 'ivy') {
      bulbs.push(`<span class="shelf-bulb shelf-bulb-ivy" style="left:${x.toFixed(1)}%;top:${y.toFixed(1)}px"></span>`);
    } else {
      bulbs.push(`<span class="shelf-bulb shelf-bulb-warm" style="left:${x.toFixed(1)}%;top:${y.toFixed(1)}px"></span>`);
    }
  }
  return `
    <div class="shelf-garland shelf-garland-${escAttr(garlandId)}" aria-hidden="true">
      <svg class="shelf-garland-wire" viewBox="0 0 1000 32" preserveAspectRatio="none">
        <path d="M0,4 Q125,28 250,4 T500,4 T750,4 T1000,4" fill="none" stroke="rgba(28,20,14,0.75)" stroke-width="2.5"/>
      </svg>
      ${bulbs.join('')}
    </div>
  `;
}

// ═══════════════════════════════════════════════
//  6. РЕНДЕР ПОЛОК НА ГЛАВНОМ ЭКРАНЕ
// ═══════════════════════════════════════════════
export async function renderShelvesView(container, books, collections, settings, callbacks = {}) {
  const cfg = ensureShelvesConfig(settings?.shelves);
  const shelves = buildShelvesData(books, collections, cfg);

  const neededKeys = ['shelf_bg', 'shelf_plank'];
  for (const d of cfg.decors) {
    if (d.customAssetId) neededKeys.push(d.customAssetId);
  }
  for (const b of (books || [])) {
    if (b?.id) neededKeys.push(`spine_${b.id}`);
  }
  const assets = await loadShelfAssetsMap(neededKeys);

  const renderDecorItem = (d) => {
    const customUrl = d.customAssetId ? assets.get(d.customAssetId) : '';
    return `
      <div class="shelf-decor" data-decor-id="${escAttr(d.id)}" style="height:${d.size}px">
        ${customUrl
          ? `<img class="shelf-decor-img" src="${escAttr(customUrl)}" alt="${escAttr(d.label || 'Декор')}" style="height:${d.size}px"/>`
          : renderDecorSvg(d.type, d.size)}
      </div>
    `;
  };

  const renderShelfBook = (book, idx) => {
    const mode = cfg.bookDisplay[book.id] === 'cover' ? 'cover' : 'spine';
    const spineUrl = assets.get(`spine_${book.id}`) || '';
    const palette = fallbackPaletteForBook(book);
    const titleLayout = layoutSpineTitle(book.title);
    const { width, height } = spineDimensions(book, titleLayout.lines.length > 1);
    const [authorLine1, authorLine2] = formatAuthorTwoLines(book.author);
    const isReading = book.status === 'reading';

    if (mode === 'cover') {
      const coverSrc = safeUrl(book.coverUrl || book.cover || '');
      return `
        <div class="shelf-book shelf-book-face" data-book-id="${escAttr(book.id)}" data-idx="${idx}"
             style="--book-w:104px;--book-h:${Math.max(152, height - 10)}px" role="button" tabindex="0"
             aria-label="${escAttr(book.title)}">
          ${coverSrc
            ? `<img class="shelf-face-img" src="${esc(coverSrc)}" alt="${escAttr(book.title)}" loading="lazy" referrerpolicy="no-referrer" data-cover-fallback data-cover-title="${escAttr(book.title)}" data-cover-placeholder-class="shelf-face-img shelf-face-placeholder"/>`
            : coverPlaceholderHtml(book.title, 'shelf-face-img shelf-face-placeholder')}
          ${isReading ? '<span class="shelf-bookmark-ribbon" aria-hidden="true"></span>' : ''}
        </div>
      `;
    }

    if (spineUrl) {
      return `
        <div class="shelf-book shelf-book-spine has-custom-spine" data-book-id="${escAttr(book.id)}" data-idx="${idx}"
             style="--book-w:${width}px;--book-h:${height}px" role="button" tabindex="0"
             aria-label="${escAttr(book.title)}">
          <img class="shelf-spine-img" src="${escAttr(spineUrl)}" alt="${escAttr(book.title)}" loading="lazy"/>
          ${isReading ? '<span class="shelf-bookmark-ribbon" aria-hidden="true"></span>' : ''}
        </div>
      `;
    }

    const coverSrc = safeUrl(book.coverUrl || book.cover || '');
    return `
      <div class="shelf-book shelf-book-spine" data-book-id="${escAttr(book.id)}" data-idx="${idx}"
           data-cover-palette="${escAttr(coverSrc)}"
           style="--book-w:${width}px;--book-h:${height}px;--spine-bg:${palette.bg};--spine-bg-dark:${palette.bgDark};--spine-fg:${palette.fg}"
           role="button" tabindex="0" aria-label="${escAttr(book.title)}">
        ${isReading ? '<span class="shelf-bookmark-ribbon" aria-hidden="true"></span>' : ''}
        <div class="shelf-spine-author">
          ${authorLine1 ? `<span>${esc(authorLine1)}</span>` : ''}
          ${authorLine2 ? `<span>${esc(authorLine2)}</span>` : ''}
        </div>
        <div class="shelf-spine-title ${titleLayout.sizeClass}">${titleLayout.lines.map((ln) => `<span class="shelf-spine-title-line">${esc(ln)}</span>`).join('')}</div>
        <div class="shelf-spine-num">${book.seriesNumber ? esc(String(book.seriesNumber)) : ''}</div>
      </div>
    `;
  };

  const decorsByShelf = shelves.map(() => ({ left: [], center: [], right: [] }));
  for (const d of cfg.decors) {
    let targetIdx = shelves.findIndex((s) => s.id === d.shelfId);
    if (targetIdx < 0) {
      targetIdx = Math.min(Math.max(0, d.shelfIndex || 0), Math.max(0, shelves.length - 1));
    }
    if (decorsByShelf[targetIdx]) {
      const pos = ['left', 'center', 'right'].includes(d.position) ? d.position : 'right';
      decorsByShelf[targetIdx][pos].push(d);
    }
  }

  container.innerHTML = `
    <div class="shelves-stage shelves-bg-${escAttr(cfg.background)}">
      <div class="shelves-manual-bar">
        <button type="button" id="shelf-any-add" class="btn-secondary btn-small" style="width:auto">
          ${icon('plus', 14)} Новая полка
        </button>
        <span class="text-small text-muted">Нажмите на табличку полки, чтобы изменить подпись, цвет таблички или состав книг</span>
      </div>
      ${shelves.map((shelf, sIdx) => {
        const bucket = decorsByShelf[sIdx] || { left: [], center: [], right: [] };
        let booksMarkup = '';
        if (shelf.books.length === 0) {
          booksMarkup = '<div class="shelf-empty-hint">Полка пуста — нажмите на табличку, чтобы добавить книги</div>';
        } else if (bucket.center.length > 0 && shelf.books.length >= 2) {
          const mid = Math.ceil(shelf.books.length / 2);
          const firstHalf = shelf.books.slice(0, mid).map((b, i) => renderShelfBook(b, i)).join('');
          const secondHalf = shelf.books.slice(mid).map((b, i) => renderShelfBook(b, mid + i)).join('');
          booksMarkup = firstHalf + bucket.center.map(renderDecorItem).join('') + secondHalf;
        } else {
          booksMarkup = shelf.books.map((b, i) => renderShelfBook(b, i)).join('') + bucket.center.map(renderDecorItem).join('');
        }
        return `
          <section class="shelf-unit" data-shelf-id="${escAttr(shelf.id)}">
            <div class="shelf-row">
              ${bucket.left.map(renderDecorItem).join('')}
              ${booksMarkup}
              ${bucket.right.map(renderDecorItem).join('')}
            </div>
            <div class="shelf-plank shelf-plank-${escAttr(cfg.plankStyle)}">
              ${renderGarlandHtml(cfg.garland)}
              <button type="button" class="shelf-plaque is-editable"
                      data-plaque-shelf="${escAttr(shelf.id)}"
                      style="--plaque-bg:${escAttr(shelf.plaqueColor)};--plaque-fg:${escAttr(shelf.plaqueTextColor)}"
                      title="Настроить подпись, цвет таблички и книги на полке">
                <span class="shelf-plaque-text">${esc(shelf.title)}</span>
                <span class="shelf-plaque-count">${shelf.books.length}</span>
              </button>
            </div>
          </section>
        `;
      }).join('')}
    </div>
  `;

  // Применяем кастомные изображения фона и текстуры досок напрямую через DOM CSS-свойства
  // (исключает поломку кавычек в HTML-атрибуте style="...")
  const stageEl = container.querySelector('.shelves-stage');
  const customBgUrl = assets.get('shelf_bg');
  if (stageEl && cfg.background === 'custom' && customBgUrl) {
    stageEl.style.backgroundImage = `url("${customBgUrl}")`;
    stageEl.style.backgroundSize = 'cover';
    stageEl.style.backgroundPosition = 'center top';
  }
  const customPlankUrl = assets.get('shelf_plank');
  if (cfg.plankStyle === 'custom' && customPlankUrl) {
    container.querySelectorAll('.shelf-plank').forEach((pl) => {
      pl.style.backgroundImage = `url("${customPlankUrl}")`;
      pl.style.backgroundSize = 'auto 100%';
      pl.style.backgroundRepeat = 'repeat-x';
    });
  }

  applyCoverFallback(container);

  container.querySelectorAll('.shelf-book-spine[data-cover-palette]').forEach((el) => {
    const src = el.dataset.coverPalette;
    if (!src) return;
    extractCoverPalette(src).then((pal) => {
      if (!pal || !el.isConnected) return;
      el.style.setProperty('--spine-bg', pal.bg);
      el.style.setProperty('--spine-bg-dark', pal.bgDark);
      el.style.setProperty('--spine-fg', pal.fg);
    });
  });

  // Добавление новой полки в любом режиме
  container.querySelector('#shelf-any-add')?.addEventListener('click', () => {
    openShelfPlaqueAndBooksModal(null, shelves, books, cfg, callbacks);
  });

  // Клик по табличке ЛЮБОЙ полки открывает редактор подписи, цвета таблички и книг
  container.querySelectorAll('[data-plaque-shelf]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const sid = btn.dataset.plaqueShelf;
      const shelfObj = shelves.find((s) => s.id === sid);
      if (shelfObj) openShelfPlaqueAndBooksModal(shelfObj, shelves, books, cfg, callbacks);
    });
  });

  bindShelfInteraction(container, books, shelves, cfg, assets, callbacks);
}

// ═══════════════════════════════════════════════
//  7. ПЛАВНАЯ ВОЛНОВАЯ ФИЗИКА КОРЕШКОВ + АВТОПРОКРУТКА У КРАЯ + 2-ФАЗНЫЙ 3D FLIP
// ═══════════════════════════════════════════════
function bindShelfInteraction(container, books, shelves, cfg, assets, callbacks) {
  const byId = new Map((books || []).map((b) => [b.id, b]));
  let activeRow = null;
  let focusedEl = null;
  let pointerId = null;
  let startX = 0;
  let startY = 0;
  let lastClientX = 0;
  let movedVertically = false;
  let autoScrollRaf = null;
  let lastOpenTs = 0;

  const stopAutoScroll = () => {
    if (autoScrollRaf) {
      cancelAnimationFrame(autoScrollRaf);
      autoScrollRaf = null;
    }
  };

  const clearRowFocus = (row) => {
    stopAutoScroll();
    if (!row) return;
    row.classList.remove('is-scrubbing');
    row.querySelectorAll('.shelf-book').forEach((el) => {
      el.classList.remove('is-focused');
      el.style.removeProperty('--shelf-shift');
      el.style.removeProperty('--book-lift');
      el.style.removeProperty('--book-scale');
    });
  };

  /**
   * Плавный гауссов профиль реакции корешков на координату пальца clientX:
   * нет резких скачков при переходе через границу между двумя корешками.
   */
  const applySmoothWave = (row, clientX) => {
    if (!row) return;
    if (activeRow && activeRow !== row) clearRowFocus(activeRow);
    activeRow = row;
    row.classList.add('is-scrubbing');

    const items = [...row.querySelectorAll('.shelf-book')];
    if (items.length === 0) return;

    let bestBook = null;
    let bestWeight = -1;
    const sigma = 44; // мягкий радиус реакции вокруг пальца (px)

    // Читаем центры книг до записи стилей (без layout thrashing)
    const centers = items.map((el) => {
      const r = el.getBoundingClientRect();
      // Вычитаем текущий визуальный сдвиг, чтобы опорная координата книги не дрожала!
      const curShift = parseFloat(el.style.getPropertyValue('--shelf-shift')) || 0;
      return (r.left - curShift) + r.width / 2;
    });

    items.forEach((el, i) => {
      const hasRealLayout = centers[i] !== 0 || items.length === 1;
      let dx;
      if (hasRealLayout && Number.isFinite(clientX)) {
        dx = centers[i] - clientX;
      } else {
        // Фолбэк для jsdom (где getBoundingClientRect() возвращает нули)
        const targetIdx = focusedEl ? items.indexOf(focusedEl) : 0;
        dx = (i - targetIdx) * 42;
      }

      const w = Math.exp(-(dx * dx) / (2 * sigma * sigma));
      if (w > bestWeight) {
        bestWeight = w;
        bestBook = el;
      }

      const scale = (1 + 0.135 * w).toFixed(4);
      const lift = (-12 * w).toFixed(2);
      const sign = dx === 0 ? 0 : (dx < 0 ? -1 : 1);
      const shiftVal = sign * 11 * (1 - w) * Math.exp(-Math.abs(dx) / 135);
      const shiftPx = Math.abs(shiftVal) < 0.3 ? 0 : Math.round(shiftVal * 10) / 10;

      el.style.setProperty('--book-scale', scale);
      el.style.setProperty('--book-lift', `${lift}px`);
      el.style.setProperty('--shelf-shift', `${shiftPx}px`);
    });

    items.forEach((el) => el.classList.toggle('is-focused', el === bestBook));
    focusedEl = bestBook;
  };

  /** Плавная автопрокрутка полки, когда палец приближается к левому или правому краю. */
  const updateEdgeAutoScroll = (row) => {
    if (!row || pointerId === null) {
      stopAutoScroll();
      return;
    }
    const rect = row.getBoundingClientRect();
    if (!rect.width) return;
    const edgeZone = Math.min(76, rect.width * 0.22); // ~1–1.5 книги у края экрана
    let speed = 0;
    if (lastClientX > rect.right - edgeZone) {
      const ratio = Math.min(1, (lastClientX - (rect.right - edgeZone)) / edgeZone);
      speed = 2 + ratio * 6.5;
    } else if (lastClientX < rect.left + edgeZone) {
      const ratio = Math.min(1, ((rect.left + edgeZone) - lastClientX) / edgeZone);
      speed = -(2 + ratio * 6.5);
    }

    if (speed === 0) {
      stopAutoScroll();
      return;
    }
    if (!autoScrollRaf) {
      const tick = () => {
        if (!activeRow || pointerId === null) { autoScrollRaf = null; return; }
        const r = activeRow.getBoundingClientRect();
        const ez = Math.min(76, r.width * 0.22);
        let sp = 0;
        if (lastClientX > r.right - ez) {
          sp = 2 + Math.min(1, (lastClientX - (r.right - ez)) / ez) * 6.5;
        } else if (lastClientX < r.left + ez) {
          sp = -(2 + Math.min(1, ((r.left + ez) - lastClientX) / ez) * 6.5);
        }
        if (sp !== 0) {
          const prevScroll = activeRow.scrollLeft;
          activeRow.scrollLeft += sp;
          if (activeRow.scrollLeft !== prevScroll) {
            applySmoothWave(activeRow, lastClientX);
          }
          autoScrollRaf = requestAnimationFrame(tick);
        } else {
          autoScrollRaf = null;
        }
      };
      autoScrollRaf = requestAnimationFrame(tick);
    }
  };

  const openTargetBook = (bookEl) => {
    const now = Date.now();
    if (now - lastOpenTs < 320) return;
    const book = byId.get(bookEl?.dataset?.bookId);
    if (!book) return;
    lastOpenTs = now;
    const originRect = bookEl.getBoundingClientRect?.() || null;
    openBookFlipPreview(book, shelves, cfg, assets, callbacks, originRect);
  };

  container.querySelectorAll('.shelf-row').forEach((row) => {
    row.addEventListener('pointerdown', (e) => {
      const bookEl = e.target.closest('.shelf-book');
      if (!bookEl) return;
      pointerId = e.pointerId;
      startX = e.clientX;
      startY = e.clientY;
      lastClientX = e.clientX;
      movedVertically = false;
      focusedEl = bookEl;
      applySmoothWave(row, e.clientX);
    });

    row.addEventListener('pointermove', (e) => {
      if (e.pointerType === 'mouse' && pointerId === null) {
        if (e.target.closest('.shelf-book')) applySmoothWave(row, e.clientX);
        return;
      }
      if (pointerId !== e.pointerId) return;
      lastClientX = e.clientX;
      if (Math.abs(e.clientY - startY) > 30 && Math.abs(e.clientY - startY) > Math.abs(e.clientX - startX)) {
        movedVertically = true;
        clearRowFocus(row);
        focusedEl = null;
        return;
      }
      applySmoothWave(row, e.clientX);
      updateEdgeAutoScroll(row);
    });

    const onEnd = (e) => {
      if (pointerId !== e.pointerId) return;
      const picked = !movedVertically ? focusedEl : null;
      pointerId = null;
      clearRowFocus(row);
      focusedEl = null;
      if (picked && picked.closest('.shelf-row') === row) {
        openTargetBook(picked);
      }
    };
    row.addEventListener('pointerup', onEnd);
    row.addEventListener('pointercancel', () => {
      pointerId = null;
      clearRowFocus(row);
      focusedEl = null;
    });
    row.addEventListener('mouseleave', () => {
      if (pointerId === null) clearRowFocus(row);
    });
  });

  container.querySelectorAll('.shelf-book').forEach((card) => {
    card.addEventListener('click', () => openTargetBook(card));
    makeCardKeyboardAccessible(card, { label: card.getAttribute('aria-label') || 'Книга' });
  });
}

/**
 * Кинематографичный 2-фазный разворот книги на 90° обложкой вперёд:
 *   Фаза 1 (0..440ms): книга плавно поворачивается на 90° от корешка к обложке
 *                      и одновременно увеличивается из позиции на полке, фон размывается.
 *   Фаза 2 (с задержкой ~300ms): плавно проявляются подложка карточки, название,
 *                                автор, бейджи и кнопки действий.
 */
export function openBookFlipPreview(book, shelves, cfg, assets, callbacks = {}, originRect = null) {
  const overlay = document.createElement('div');
  overlay.className = 'overlay shelf-flip-overlay is-backdrop-entering';
  overlay.setAttribute('role', 'dialog');
  overlay.setAttribute('aria-modal', 'true');
  overlay.setAttribute('aria-label', book.title || 'Книга');

  const coverSrc = safeUrl(book.coverUrl || book.cover || '');
  const spineUrl = assets?.get(`spine_${book.id}`) || '';
  const palette = _paletteCache.get(coverSrc) || fallbackPaletteForBook(book);
  const currentMode = cfg.bookDisplay[book.id] === 'cover' ? 'cover' : 'spine';
  const hasSpineImg = Boolean(spineUrl);
  const st = BOOK_STATUSES[book.status] || BOOK_STATUSES.wishlist;

  // Вычисляем стартовое смещение от реального положения корешка на полке до центра экрана
  let startTransform = 'translate3d(0px, 24px, 0px) scale(0.46) rotateY(-88deg)';
  if (originRect && originRect.width > 0 && typeof window !== 'undefined' && window.innerWidth > 0) {
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const targetCenterY = Math.max(150, vh * 0.34);
    const dx = Math.round((originRect.left + originRect.width / 2) - vw / 2);
    const dy = Math.round((originRect.top + originRect.height / 2) - targetCenterY);
    const sc = Math.max(0.32, Math.min(0.75, originRect.height / 320));
    startTransform = `translate3d(${dx}px, ${dy}px, 0px) scale(${sc.toFixed(3)}) rotateY(-88deg)`;
  }

  overlay.innerHTML = `
    <div class="shelf-flip-stage">
      <div class="shelf-flip-card is-flipping">
        <div class="shelf-flip-3d-book" style="--flip-start:${startTransform};--spine-bg:${palette.bg};--spine-fg:${palette.fg}">
          <div class="shelf-flip-3d-spine" aria-hidden="true">
            ${spineUrl ? `<img src="${escAttr(spineUrl)}" alt=""/>` : `<span>${esc((book.title || '').slice(0, 28))}</span>`}
          </div>
          <div class="shelf-flip-cover-wrap">
            ${coverSrc
              ? `<img class="shelf-flip-cover" src="${esc(coverSrc)}" alt="${escAttr(book.title)}" referrerpolicy="no-referrer" data-cover-fallback data-cover-title="${escAttr(book.title)}" data-cover-placeholder-class="shelf-flip-cover shelf-flip-placeholder"/>`
              : coverPlaceholderHtml(book.title, 'shelf-flip-cover shelf-flip-placeholder')}
          </div>
        </div>
        <div class="shelf-flip-meta">
          <div class="shelf-flip-title">${esc(book.title || 'Без названия')}</div>
          ${book.author ? `<div class="shelf-flip-author">${esc(book.author)}</div>` : ''}
          <div class="shelf-flip-badges">
            <span class="badge">${esc(st.label)}</span>
            ${book.series ? `<span class="badge">${esc(book.series)}${book.seriesNumber ? ` #${esc(String(book.seriesNumber))}` : ''}</span>` : ''}
          </div>
          <div class="shelf-flip-actions">
            <button type="button" id="sf-open-detail" class="btn-primary">${icon('bookOpen', 15)} Открыть карточку</button>
            <button type="button" id="sf-toggle-display" class="btn-secondary">
              ${currentMode === 'cover' ? 'На полке: корешком вперёд' : 'На полке: обложкой вперёд'}
            </button>
            ${Array.isArray(shelves) && shelves.length > 0 ? `
              <button type="button" id="sf-move-shelf" class="btn-secondary">${icon('layers', 14)} Переместить на полку...</button>
            ` : ''}
            <div class="flex gap-8" style="width:100%">
              <button type="button" id="sf-spine-capture" class="btn-secondary" style="flex:1">${icon('camera', 14)} Фото корешка</button>
              ${hasSpineImg ? `<button type="button" id="sf-spine-del" class="btn-secondary" style="width:auto">Убрать</button>` : ''}
            </div>
            <button type="button" id="sf-close" class="btn-secondary">Закрыть</button>
          </div>
        </div>
      </div>
    </div>
  `;

  document.body.appendChild(overlay);
  applyCoverFallback(overlay);

  const flipCard = overlay.querySelector('.shelf-flip-card');
  let uiTimer = null;
  if (flipCard) {
    void flipCard.offsetWidth;
    requestAnimationFrame(() => {
      overlay.classList.remove('is-backdrop-entering');
      flipCard.classList.remove('is-flipping');
      // Фаза 2: с небольшой задержкой плавно проявляется карточка и кнопки вокруг обложки
      uiTimer = setTimeout(() => {
        if (flipCard.isConnected) flipCard.classList.add('is-ui-visible');
      }, 290);
    });
  }

  const close = () => {
    if (uiTimer) clearTimeout(uiTimer);
    overlay.remove();
    untrackOverlay(overlay);
  };
  trackOverlay(overlay, { onClose: close });

  overlay.addEventListener('click', (e) => {
    if (e.target === overlay || e.target.classList.contains('shelf-flip-stage')) close();
  });
  overlay.querySelector('#sf-close')?.addEventListener('click', close);
  overlay.querySelector('#sf-open-detail')?.addEventListener('click', () => {
    close();
    callbacks.onOpenBook?.(book.id);
  });
  overlay.querySelector('#sf-toggle-display')?.addEventListener('click', async () => {
    const nextMode = currentMode === 'cover' ? 'spine' : 'cover';
    await callbacks.onUpdateConfig?.({
      ...cfg,
      bookDisplay: { ...cfg.bookDisplay, [book.id]: nextMode },
    });
    close();
    showToast(nextMode === 'cover' ? '📖 Книга поставлена обложкой вперёд' : '📚 Книга поставлена корешком вперёд', 'success');
  });
  overlay.querySelector('#sf-move-shelf')?.addEventListener('click', () => {
    close();
    openMoveBookToShelfModal(book, shelves, cfg, callbacks);
  });
  overlay.querySelector('#sf-spine-capture')?.addEventListener('click', async () => {
    const blob = await openSpineCaptureAndCropModal({ bookTitle: book.title });
    if (!blob) return;
    await saveShelfAssetBlob(`spine_${book.id}`, blob);
    close();
    callbacks.onRerender?.();
    showToast('✅ Корешок подогнан и сохранён', 'success');
  });
  overlay.querySelector('#sf-spine-del')?.addEventListener('click', async () => {
    await removeShelfAsset(`spine_${book.id}`);
    close();
    callbacks.onRerender?.();
    showToast('🗑️ Корешок удалён — используется цвет обложки', 'info');
  });
}

// ═══════════════════════════════════════════════
//  8. КАМЕРА С РАМКОЙ КОРЕШКА + РЕДАКТОР «ГРАНИЦЫ СНИМКА» (4 УГЛА + ПОВОРОТ)
// ═══════════════════════════════════════════════
function loadImageFromBlob(blobOrFile) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(blobOrFile);
    const img = new Image();
    img.onload = () => resolve({ img, url });
    img.onerror = (e) => { URL.revokeObjectURL(url); reject(e); };
    img.src = url;
  });
}

/**
 * Экран 1: Камера с вертикальным прямоугольником корешка («Совмести корешок с рамкой»)
 *          + кнопка «Галерея» → переходит в интерактивный редактор «Границы снимка».
 */
export function openSpineCaptureAndCropModal({ initialFile = null } = {}) {
  if (initialFile) {
    return openSpineCropEditor(initialFile);
  }
  return new Promise((resolve) => {
    const overlay = document.createElement('div');
    overlay.className = 'overlay spine-cam-overlay';
    overlay.setAttribute('role', 'dialog');
    overlay.setAttribute('aria-modal', 'true');

    let stream = null;
    const stopCam = () => {
      if (stream) {
        stream.getTracks().forEach((t) => t.stop());
        stream = null;
      }
    };

    overlay.innerHTML = `
      <div class="spine-cam-screen">
        <div class="spine-cam-topbar">
          <button type="button" class="icon-btn spine-cam-close" aria-label="Закрыть">${icon('close', 18)}</button>
          <div class="spine-cam-pill">Корешок книги</div>
          <span style="width:36px"></span>
        </div>
        <div class="spine-cam-viewport">
          <video id="spine-cam-video" autoplay playsinline muted></video>
          <div class="spine-cam-guide-frame" aria-hidden="true"></div>
          <div id="spine-cam-hint" class="spine-cam-hint">Совмести корешок с рамкой</div>
        </div>
        <div class="spine-cam-bottombar">
          <input type="file" id="spine-cam-gallery" accept="image/*" class="hidden"/>
          <button type="button" id="spine-cam-gallery-btn" class="spine-cam-gal-btn">
            ${icon('image', 20)}
            <span>Галерея</span>
          </button>
          <button type="button" id="spine-cam-shutter" class="spine-cam-shutter" aria-label="Сфотографировать"></button>
          <span style="width:64px"></span>
        </div>
      </div>
    `;

    document.body.appendChild(overlay);
    const finish = (blob) => {
      stopCam();
      overlay.remove();
      untrackOverlay(overlay);
      resolve(blob);
    };
    trackOverlay(overlay, { onClose: () => finish(null) });

    const videoEl = overlay.querySelector('#spine-cam-video');
    const hintEl = overlay.querySelector('#spine-cam-hint');
    const shutterBtn = overlay.querySelector('#spine-cam-shutter');
    const galInp = overlay.querySelector('#spine-cam-gallery');

    const startCam = async () => {
      if (!navigator.mediaDevices?.getUserMedia) {
        hintEl.textContent = 'Камера недоступна — выберите фото из Галереи внизу';
        shutterBtn.disabled = true;
        return;
      }
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: { ideal: 'environment' }, width: { ideal: 1920 }, height: { ideal: 1080 } },
          audio: false,
        });
        if (!overlay.isConnected) { stopCam(); return; }
        videoEl.srcObject = stream;
        await videoEl.play().catch(() => {});
      } catch {
        hintEl.textContent = 'Нет доступа к камере — выберите фото из Галереи';
        shutterBtn.disabled = true;
      }
    };
    startCam();

    overlay.querySelector('.spine-cam-close').addEventListener('click', () => finish(null));
    overlay.querySelector('#spine-cam-gallery-btn').addEventListener('click', () => galInp.click());

    galInp.addEventListener('change', async () => {
      const f = galInp.files?.[0];
      if (!f) return;
      stopCam();
      const cropped = await openSpineCropEditor(f, { allowRetake: true });
      if (cropped === 'retake') {
        galInp.value = '';
        startCam();
        return;
      }
      finish(cropped);
    });

    shutterBtn.addEventListener('click', async () => {
      if (!videoEl.videoWidth || !videoEl.videoHeight) return;
      const c = document.createElement('canvas');
      c.width = videoEl.videoWidth;
      c.height = videoEl.videoHeight;
      c.getContext('2d').drawImage(videoEl, 0, 0);
      const snapBlob = await new Promise((r) => c.toBlob((b) => r(b), 'image/jpeg', 0.92));
      if (!snapBlob) return;
      stopCam();
      // Начальная рамка сразу совпадает с центральным прямоугольником видоискателя
      const cropped = await openSpineCropEditor(snapBlob, {
        allowRetake: true,
        initialBox: { x: 0.40, y: 0.14, w: 0.20, h: 0.72 },
      });
      if (cropped === 'retake') {
        startCam();
        return;
      }
      finish(cropped);
    });
  });
}

/**
 * Экран 2: Интерактивный редактор корешка «Границы снимка» с 4 угловыми маркерами и поворотом 90°.
 */
export async function openSpineCropEditor(fileOrBlob, { allowRetake = false, initialBox = null } = {}) {
  let loaded;
  try {
    loaded = await loadImageFromBlob(fileOrBlob);
  } catch {
    return null;
  }

  return new Promise((resolve) => {
    let rotation = 0; // 0, 90, 180, 270
    // Нормализованные координаты рамки (0..1 относительно отображаемого снимка)
    let box = initialBox
      ? { ...initialBox }
      : { x: 0.36, y: 0.10, w: 0.28, h: 0.80 };

    const overlay = document.createElement('div');
    overlay.className = 'overlay spine-crop-overlay';
    overlay.setAttribute('role', 'dialog');
    overlay.setAttribute('aria-modal', 'true');

    overlay.innerHTML = `
      <div class="spine-cam-screen">
        <div class="spine-cam-topbar">
          <button type="button" class="icon-btn sc-close" aria-label="Отмена">${icon('close', 18)}</button>
          <div class="spine-crop-heading">Границы снимка</div>
          <button type="button" class="icon-btn sc-rotate" aria-label="Повернуть на 90°" title="Повернуть">↻</button>
        </div>
        <div class="spine-crop-workspace">
          <div class="spine-crop-stage" id="sc-stage">
            <canvas id="sc-photo-canvas"></canvas>
            <div class="spine-crop-box" id="sc-box">
              <span class="sc-handle" data-h="tl"></span>
              <span class="sc-handle" data-h="tr"></span>
              <span class="sc-handle" data-h="bl"></span>
              <span class="sc-handle" data-h="br"></span>
            </div>
          </div>
        </div>
        <div class="spine-crop-actions">
          <button type="button" id="sc-retake" class="btn-secondary" style="flex:1">
            ↺ ${allowRetake ? 'Переснять' : 'Отмена'}
          </button>
          <button type="button" id="sc-done" class="btn-primary" style="flex:1.2">
            ${icon('check', 15)} Готово
          </button>
        </div>
      </div>
    `;

    document.body.appendChild(overlay);
    const photoCanvas = overlay.querySelector('#sc-photo-canvas');
    const boxEl = overlay.querySelector('#sc-box');

    const cleanup = (result) => {
      URL.revokeObjectURL(loaded.url);
      overlay.remove();
      untrackOverlay(overlay);
      resolve(result);
    };
    trackOverlay(overlay, { onClose: () => cleanup(null) });

    const drawRotatedPhoto = () => {
      const { img } = loaded;
      const swap = rotation % 180 !== 0;
      const srcW = swap ? img.naturalHeight : img.naturalWidth;
      const srcH = swap ? img.naturalWidth : img.naturalHeight;
      const maxSide = 1400;
      const scale = Math.min(1, maxSide / Math.max(srcW, srcH, 1));
      const w = Math.max(60, Math.round(srcW * scale));
      const h = Math.max(60, Math.round(srcH * scale));
      photoCanvas.width = w;
      photoCanvas.height = h;
      const ctx = photoCanvas.getContext('2d');
      ctx.save();
      ctx.translate(w / 2, h / 2);
      ctx.rotate((rotation * Math.PI) / 180);
      const drawW = swap ? h : w;
      const drawH = swap ? w : h;
      ctx.drawImage(img, -drawW / 2, -drawH / 2, drawW, drawH);
      ctx.restore();
      syncBoxDom();
    };

    const syncBoxDom = () => {
      boxEl.style.left = `${(box.x * 100).toFixed(2)}%`;
      boxEl.style.top = `${(box.y * 100).toFixed(2)}%`;
      boxEl.style.width = `${(box.w * 100).toFixed(2)}%`;
      boxEl.style.height = `${(box.h * 100).toFixed(2)}%`;
    };

    drawRotatedPhoto();

    // Перетаскивание углов и самой рамки корешка
    let dragMode = null; // 'move' | 'tl' | 'tr' | 'bl' | 'br'
    let dragStart = null;

    boxEl.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      e.stopPropagation();
      const handle = e.target.closest('.sc-handle');
      dragMode = handle ? handle.dataset.h : 'move';
      const rect = photoCanvas.getBoundingClientRect();
      dragStart = {
        px: e.clientX,
        py: e.clientY,
        rw: Math.max(1, rect.width),
        rh: Math.max(1, rect.height),
        box: { ...box },
      };
      boxEl.setPointerCapture?.(e.pointerId);
    });

    boxEl.addEventListener('pointermove', (e) => {
      if (!dragMode || !dragStart) return;
      const dx = (e.clientX - dragStart.px) / dragStart.rw;
      const dy = (e.clientY - dragStart.py) / dragStart.rh;
      const b0 = dragStart.box;
      const minW = 0.06;
      const minH = 0.18;

      if (dragMode === 'move') {
        box.x = Math.max(0, Math.min(1 - b0.w, b0.x + dx));
        box.y = Math.max(0, Math.min(1 - b0.h, b0.y + dy));
      } else {
        let left = b0.x;
        let right = b0.x + b0.w;
        let top = b0.y;
        let bottom = b0.y + b0.h;
        if (dragMode.includes('l')) left = Math.max(0, Math.min(right - minW, left + dx));
        if (dragMode.includes('r')) right = Math.min(1, Math.max(left + minW, right + dx));
        if (dragMode.includes('t')) top = Math.max(0, Math.min(bottom - minH, top + dy));
        if (dragMode.includes('b')) bottom = Math.min(1, Math.max(top + minH, bottom + dy));
        box = { x: left, y: top, w: right - left, h: bottom - top };
      }
      syncBoxDom();
    });

    const endDrag = () => { dragMode = null; dragStart = null; };
    boxEl.addEventListener('pointerup', endDrag);
    boxEl.addEventListener('pointercancel', endDrag);

    overlay.querySelector('.sc-rotate').addEventListener('click', () => {
      rotation = (rotation + 90) % 360;
      drawRotatedPhoto();
    });
    overlay.querySelector('.sc-close').addEventListener('click', () => cleanup(null));
    overlay.querySelector('#sc-retake').addEventListener('click', () => cleanup(allowRetake ? 'retake' : null));

    overlay.querySelector('#sc-done').addEventListener('click', async () => {
      const sx = Math.round(box.x * photoCanvas.width);
      const sy = Math.round(box.y * photoCanvas.height);
      const sw = Math.max(24, Math.round(box.w * photoCanvas.width));
      const sh = Math.max(60, Math.round(box.h * photoCanvas.height));
      const out = document.createElement('canvas');
      out.width = 180;
      out.height = Math.max(360, Math.min(820, Math.round(180 * (sh / sw))));
      out.getContext('2d').drawImage(photoCanvas, sx, sy, sw, sh, 0, 0, out.width, out.height);
      const outBlob = await new Promise((r) => out.toBlob((b) => r(b), 'image/jpeg', 0.90));
      cleanup(outBlob);
    });
  });
}

// ═══════════════════════════════════════════════
//  9. ОБРЕЗКА ФОНА ПОЛОК (ВЕРТИКАЛЬНЫЙ ПРЯМОУГОЛЬНИК) И ТЕКСТУРЫ
// ═══════════════════════════════════════════════
async function resizeImageToBlob(file, maxW, maxH, mime = 'image/jpeg') {
  const { img, url } = await loadImageFromBlob(file);
  try {
    const ratio = Math.min(1, maxW / img.naturalWidth, maxH / img.naturalHeight);
    const w = Math.max(60, Math.round(img.naturalWidth * ratio));
    const h = Math.max(60, Math.round(img.naturalHeight * ratio));
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    canvas.getContext('2d').drawImage(img, 0, 0, w, h);
    return await new Promise((res) => canvas.toBlob((b) => res(b || file), mime, 0.9));
  } finally {
    URL.revokeObjectURL(url);
  }
}

/** Вертикальный прямоугольный кроппер заднего фона книжного шкафа (9:16). */
export async function openImageCropModal(file, { title = 'Обрезать фон полок', aspect = 9 / 16, outW = 900, outH = 1600 } = {}) {
  let loaded;
  try {
    loaded = await loadImageFromBlob(file);
  } catch {
    return null;
  }

  return new Promise((resolve) => {
    const overlay = document.createElement('div');
    overlay.className = 'overlay';
    overlay.setAttribute('role', 'dialog');
    overlay.setAttribute('aria-modal', 'true');
    overlay.innerHTML = `
      <div class="overlay-panel" style="width:min(95vw,440px);max-height:92dvh">
        <div class="overlay-header">
          <h2>${icon('image', 16)} ${esc(title)}</h2>
          <button type="button" class="icon-btn crop-close">${icon('close', 16)}</button>
        </div>
        <div class="overlay-body">
          <div class="text-small text-muted mb-8">Вертикальный формат шкафа: сдвигайте изображение пальцем/ползунками и выберите масштаб.</div>
          <div class="shelf-crop-portrait-wrap">
            <div class="shelf-crop-frame" id="crop-frame" style="aspect-ratio:${aspect}">
              <canvas id="crop-live-canvas" width="${outW}" height="${outH}"></canvas>
            </div>
          </div>
          <div class="form-group mt-12">
            <label>Масштаб</label>
            <input type="range" id="crop-zoom" min="1" max="2.6" step="0.03" value="1"/>
          </div>
          <div class="form-row">
            <div class="form-group"><label>Сдвиг X</label><input type="range" id="crop-x" min="0" max="100" value="50"/></div>
            <div class="form-group"><label>Сдвиг Y</label><input type="range" id="crop-y" min="0" max="100" value="50"/></div>
          </div>
          <div class="flex gap-8 mt-8">
            <button type="button" id="crop-cancel" class="btn-secondary" style="flex:1">Отмена</button>
            <button type="button" id="crop-apply" class="btn-primary" style="flex:1">${icon('check', 15)} Применить фон</button>
          </div>
        </div>
      </div>
    `;
    document.body.appendChild(overlay);
    const cleanup = (val) => {
      URL.revokeObjectURL(loaded.url);
      overlay.remove();
      untrackOverlay(overlay);
      resolve(val);
    };
    trackOverlay(overlay, { onClose: () => cleanup(null) });

    const liveCanvas = overlay.querySelector('#crop-live-canvas');
    const zoomEl = overlay.querySelector('#crop-zoom');
    const xEl = overlay.querySelector('#crop-x');
    const yEl = overlay.querySelector('#crop-y');

    const renderCropCanvas = () => {
      const ctx = liveCanvas.getContext('2d');
      const iw = loaded.img.naturalWidth || outW;
      const ih = loaded.img.naturalHeight || outH;
      const zoom = Number(zoomEl.value) || 1;
      const baseScale = Math.max(outW / iw, outH / ih) * zoom;
      const drawW = iw * baseScale;
      const drawH = ih * baseScale;
      const dx = -(drawW - outW) * (Number(xEl.value) / 100);
      const dy = -(drawH - outH) * (Number(yEl.value) / 100);
      ctx.clearRect(0, 0, outW, outH);
      ctx.drawImage(loaded.img, dx, dy, drawW, drawH);
    };
    renderCropCanvas();

    [zoomEl, xEl, yEl].forEach((el) => el.addEventListener('input', renderCropCanvas));

    // Перетаскивание картинки пальцем/мышью прямо внутри вертикальной рамки
    let drag = null;
    liveCanvas.addEventListener('pointerdown', (e) => {
      drag = { x: e.clientX, y: e.clientY, vx: Number(xEl.value), vy: Number(yEl.value) };
      liveCanvas.setPointerCapture?.(e.pointerId);
    });
    liveCanvas.addEventListener('pointermove', (e) => {
      if (!drag) return;
      const rect = liveCanvas.getBoundingClientRect();
      const nx = Math.max(0, Math.min(100, drag.vx - ((e.clientX - drag.x) / Math.max(1, rect.width)) * 100));
      const ny = Math.max(0, Math.min(100, drag.vy - ((e.clientY - drag.y) / Math.max(1, rect.height)) * 100));
      xEl.value = String(Math.round(nx));
      yEl.value = String(Math.round(ny));
      renderCropCanvas();
    });
    const stopDrag = () => { drag = null; };
    liveCanvas.addEventListener('pointerup', stopDrag);
    liveCanvas.addEventListener('pointercancel', stopDrag);

    overlay.querySelector('.crop-close').addEventListener('click', () => cleanup(null));
    overlay.querySelector('#crop-cancel').addEventListener('click', () => cleanup(null));
    overlay.querySelector('#crop-apply').addEventListener('click', async () => {
      renderCropCanvas();
      const blob = await new Promise((res) => liveCanvas.toBlob((b) => res(b), 'image/jpeg', 0.9));
      cleanup(blob);
    });
  });
}

// ═══════════════════════════════════════════════
//  10. РЕДАКТОР ПОЛКИ: ПОДПИСЬ, ЦВЕТ ТАБЛИЧКИ (+АВТО/РУЧНОЙ ТЕКСТ) И КНИГИ НА ПОЛКЕ
// ═══════════════════════════════════════════════
function openMoveBookToShelfModal(book, shelves, cfg, callbacks) {
  const overlay = document.createElement('div');
  overlay.className = 'overlay';
  overlay.setAttribute('role', 'dialog');
  overlay.setAttribute('aria-modal', 'true');
  overlay.innerHTML = `
    <div class="overlay-panel" style="width:min(94vw,420px)">
      <div class="overlay-header">
        <h2>${icon('layers', 16)} Переместить на полку</h2>
        <button type="button" class="icon-btn mv-close">${icon('close', 16)}</button>
      </div>
      <div class="overlay-body">
        <div class="text-small text-muted mb-12">Выберите полку для книги «${esc(book.title)}»:</div>
        <div class="flex" style="flex-direction:column;gap:8px">
          ${shelves.map((s) => {
            const onThis = s.books.some((b) => b.id === book.id);
            return `
              <button type="button" class="btn-secondary" data-mv-shelf="${escAttr(s.id)}" style="justify-content:space-between">
                <span>${esc(s.title)}</span>
                ${onThis ? '<span class="badge">сейчас здесь</span>' : ''}
              </button>
            `;
          }).join('')}
        </div>
      </div>
    </div>
  `;
  document.body.appendChild(overlay);
  const close = () => { overlay.remove(); untrackOverlay(overlay); };
  trackOverlay(overlay, { onClose: close });
  overlay.querySelector('.mv-close').addEventListener('click', close);

  overlay.querySelectorAll('[data-mv-shelf]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const targetId = btn.dataset.mvShelf;
      if (cfg.grouping === 'manual') {
        const nextManual = cfg.manualShelves.map((ms) => ({
          ...ms,
          bookIds: ms.id === targetId
            ? [...new Set([...ms.bookIds, book.id])]
            : ms.bookIds.filter((id) => id !== book.id),
        }));
        await callbacks.onUpdateConfig?.({ ...cfg, manualShelves: nextManual });
      } else {
        const nextMap = { ...cfg.bookShelfMap, [book.id]: targetId };
        await callbacks.onUpdateConfig?.({ ...cfg, bookShelfMap: nextMap });
      }
      close();
      showToast('✅ Книга перемещена на выбранную полку', 'success');
    });
  });
}

function openShelfPlaqueAndBooksModal(shelf, allShelves, books, cfg, callbacks) {
  const libBooks = (books || []).filter((b) => b && b.id !== '__no_book__');
  const isNew = !shelf;
  const shelfId = shelf?.id || ('shelf_' + Date.now().toString(36));
  const ov = cfg.shelfOverrides[shelfId] || {};

  let currentColor = ov.plaqueColor || shelf?.plaqueColor || cfg.defaultPlaqueColor || '#b89149';
  let customTextColor = ov.plaqueTextColor || '';
  let useAutoText = !customTextColor;
  const selectedIds = new Set((shelf?.books || []).map((b) => b.id));

  const overlay = document.createElement('div');
  overlay.className = 'overlay';
  overlay.setAttribute('role', 'dialog');
  overlay.setAttribute('aria-modal', 'true');

  overlay.innerHTML = `
    <div class="overlay-panel" style="width:min(95vw,540px);max-height:90dvh">
      <div class="overlay-header">
        <h2>${icon('layers', 16)} ${isNew ? 'Новая полка' : 'Настройка полки и таблички'}</h2>
        <button type="button" class="icon-btn sp-close">${icon('close', 16)}</button>
      </div>
      <div class="overlay-body">
        <div class="form-group">
          <label>Подпись на табличке</label>
          <input type="text" id="sp-title" value="${escAttr(shelf?.title || '')}" placeholder="Например: Любимая фантастика"/>
        </div>

        <div class="form-group">
          <label>Предпросмотр и цвет таблички</label>
          <div class=" mb-8" style="display:flex;justify-content:center;padding:10px;background:#261a12;border-radius:10px">
            <span id="sp-live-plaque" class="shelf-plaque" style="--plaque-bg:${escAttr(currentColor)};--plaque-fg:${escAttr(useAutoText ? contrastColorForHex(currentColor) : customTextColor)}">
              <span class="shelf-plaque-text" id="sp-live-text">${esc(shelf?.title || 'Название полки')}</span>
              <span class="shelf-plaque-count">${selectedIds.size}</span>
            </span>
          </div>
          <div class="plaque-color-presets">
            ${PLAQUE_COLOR_PRESETS.map((p) => `
              <button type="button" class="plaque-color-dot ${p.color.toLowerCase() === currentColor.toLowerCase() ? 'active' : ''}"
                      data-plaque-preset="${p.color}" title="${escAttr(p.label)}" style="background:${p.color}"></button>
            `).join('')}
            <input type="color" id="sp-plaque-color" value="${escAttr(currentColor)}" title="Свой цвет таблички" style="width:34px;height:30px;padding:1px;border-radius:6px;cursor:pointer"/>
          </div>
          <div class="flex items-center gap-8 mt-8" style="flex-wrap:wrap">
            <label class="ai-proxy-check" style="margin:0">
              <input type="checkbox" id="sp-auto-text" ${useAutoText ? 'checked' : ''}/>
              <span>Авто-цвет текста (адаптивный контраст)</span>
            </label>
            <input type="color" id="sp-text-color" value="${escAttr(customTextColor || contrastColorForHex(currentColor))}"
                   ${useAutoText ? 'disabled' : ''} title="Цвет текста таблички" style="width:34px;height:28px;padding:1px;border-radius:6px"/>
          </div>
          <label class="ai-proxy-check mt-8" style="margin-bottom:0">
            <input type="checkbox" id="sp-apply-all-plaques"/>
            <span>Применить этот цвет таблички ко всем полкам</span>
          </label>
        </div>

        <div class="form-group">
          <label>Книги на этой полке (можно поместить любую книгу)</label>
          <input type="search" id="sp-book-filter" placeholder="Быстрый поиск книги..." class="mb-8"/>
          <div class="ms-book-list" id="sp-book-list">
            ${libBooks.map((b) => `
              <label class="ms-book-row" data-btitle="${escAttr((b.title + ' ' + (b.author || '')).toLowerCase())}">
                <input type="checkbox" value="${escAttr(b.id)}" ${selectedIds.has(b.id) ? 'checked' : ''}/>
                <span><strong>${esc(b.title)}</strong>${b.author ? ` — ${esc(b.author)}` : ''}</span>
              </label>
            `).join('') || '<div class="text-small text-muted">В библиотеке пока нет книг</div>'}
          </div>
        </div>

        ${shelf?.isManual ? `
          <div class="flex gap-8 mt-8">
            <button type="button" id="sp-up" class="btn-secondary btn-small" style="flex:1">↑ Полку выше</button>
            <button type="button" id="sp-down" class="btn-secondary btn-small" style="flex:1">↓ Полку ниже</button>
          </div>
        ` : ''}

        <div class="flex gap-8 mt-12">
          <button type="button" id="sp-save" class="btn-primary" style="flex:1">${icon('check', 15)} Сохранить</button>
          ${(shelf?.isManual || shelf?.isExtra) ? `<button type="button" id="sp-del" class="btn-secondary" style="width:auto">Удалить полку</button>` : ''}
        </div>
      </div>
    </div>
  `;

  document.body.appendChild(overlay);
  const close = () => { overlay.remove(); untrackOverlay(overlay); };
  trackOverlay(overlay, { onClose: close });

  const titleInp = overlay.querySelector('#sp-title');
  const livePlaque = overlay.querySelector('#sp-live-plaque');
  const liveText = overlay.querySelector('#sp-live-text');
  const colorInp = overlay.querySelector('#sp-plaque-color');
  const autoTextCb = overlay.querySelector('#sp-auto-text');
  const textColorInp = overlay.querySelector('#sp-text-color');

  const refreshLive = () => {
    const fg = useAutoText ? contrastColorForHex(currentColor) : (textColorInp.value || contrastColorForHex(currentColor));
    livePlaque.style.setProperty('--plaque-bg', currentColor);
    livePlaque.style.setProperty('--plaque-fg', fg);
    liveText.textContent = titleInp.value.trim() || shelf?.defaultTitle || 'Название полки';
    if (useAutoText) textColorInp.value = fg;
  };

  titleInp.addEventListener('input', refreshLive);
  overlay.querySelectorAll('[data-plaque-preset]').forEach((btn) => {
    btn.addEventListener('click', () => {
      currentColor = btn.dataset.plaquePreset;
      colorInp.value = currentColor;
      overlay.querySelectorAll('[data-plaque-preset]').forEach((b) => b.classList.toggle('active', b === btn));
      refreshLive();
    });
  });
  colorInp.addEventListener('input', () => {
    currentColor = colorInp.value;
    overlay.querySelectorAll('[data-plaque-preset]').forEach((b) => b.classList.remove('active'));
    refreshLive();
  });
  autoTextCb.addEventListener('change', () => {
    useAutoText = autoTextCb.checked;
    textColorInp.disabled = useAutoText;
    refreshLive();
  });
  textColorInp.addEventListener('input', () => {
    customTextColor = textColorInp.value;
    refreshLive();
  });

  const filterInp = overlay.querySelector('#sp-book-filter');
  filterInp?.addEventListener('input', () => {
    const q = filterInp.value.trim().toLowerCase();
    overlay.querySelectorAll('#sp-book-list .ms-book-row').forEach((row) => {
      row.style.display = !q || (row.dataset.btitle || '').includes(q) ? '' : 'none';
    });
  });

  overlay.querySelector('.sp-close').addEventListener('click', close);

  overlay.querySelector('#sp-save').addEventListener('click', async () => {
    const newTitle = titleInp.value.trim();
    const checkedBookIds = [...overlay.querySelectorAll('#sp-book-list input:checked')].map((cb) => cb.value);
    const applyAll = overlay.querySelector('#sp-apply-all-plaques')?.checked;
    const fgToSave = useAutoText ? '' : textColorInp.value;

    const nextCfg = {
      ...cfg,
      shelfOverrides: { ...cfg.shelfOverrides },
      bookShelfMap: { ...cfg.bookShelfMap },
      extraShelves: [...cfg.extraShelves],
      manualShelves: [...cfg.manualShelves],
    };

    if (applyAll) {
      nextCfg.defaultPlaqueColor = currentColor;
      nextCfg.defaultPlaqueTextColor = fgToSave;
      for (const k of Object.keys(nextCfg.shelfOverrides)) {
        nextCfg.shelfOverrides[k] = { ...nextCfg.shelfOverrides[k], plaqueColor: '', plaqueTextColor: '' };
      }
    }

    if (cfg.grouping === 'manual') {
      const idx = nextCfg.manualShelves.findIndex((s) => s.id === shelfId);
      if (idx >= 0) {
        nextCfg.manualShelves[idx] = { ...nextCfg.manualShelves[idx], title: newTitle || 'Полка', bookIds: checkedBookIds };
      } else {
        nextCfg.manualShelves.push({ id: shelfId, title: newTitle || 'Полка', bookIds: checkedBookIds });
      }
      // Удаляем перенесённые сюда книги из других ручных полок
      nextCfg.manualShelves = nextCfg.manualShelves.map((ms) => (
        ms.id === shelfId ? ms : { ...ms, bookIds: ms.bookIds.filter((id) => !checkedBookIds.includes(id)) }
      ));
    } else {
      if (isNew) {
        nextCfg.extraShelves.push({ id: shelfId, title: newTitle || 'Новая полка' });
      }
      // Назначаем выбранные книги на эту полку через bookShelfMap
      for (const bid of checkedBookIds) {
        nextCfg.bookShelfMap[bid] = shelfId;
      }
      // Если книгу сняли с этой полки и она была привязана через bookShelfMap — освобождаем
      for (const prevBook of (shelf?.books || [])) {
        if (!checkedBookIds.includes(prevBook.id) && nextCfg.bookShelfMap[prevBook.id] === shelfId) {
          delete nextCfg.bookShelfMap[prevBook.id];
        }
      }
    }

    nextCfg.shelfOverrides[shelfId] = {
      ...(nextCfg.shelfOverrides[shelfId] || {}),
      title: (!isNew && newTitle === shelf?.defaultTitle) ? '' : (newTitle || ''),
      plaqueColor: applyAll ? '' : currentColor,
      plaqueTextColor: applyAll ? '' : fgToSave,
      bookOrder: checkedBookIds,
    };

    await callbacks.onUpdateConfig?.(nextCfg);
    close();
    showToast('✅ Полка обновлена', 'success');
  });

  const moveManual = async (dir) => {
    const list = [...cfg.manualShelves];
    const idx = list.findIndex((s) => s.id === shelfId);
    const swap = idx + dir;
    if (idx < 0 || swap < 0 || swap >= list.length) return;
    [list[idx], list[swap]] = [list[swap], list[idx]];
    await callbacks.onUpdateConfig?.({ ...cfg, manualShelves: list });
    close();
  };
  overlay.querySelector('#sp-up')?.addEventListener('click', () => moveManual(-1));
  overlay.querySelector('#sp-down')?.addEventListener('click', () => moveManual(1));

  overlay.querySelector('#sp-del')?.addEventListener('click', async () => {
    const ok = await showConfirm('Удалить эту полку? Книги останутся в библиотеке.', { danger: true });
    if (!ok) return;
    const nextManual = cfg.manualShelves.filter((s) => s.id !== shelfId);
    const nextExtra = cfg.extraShelves.filter((s) => s.id !== shelfId);
    const nextMap = { ...cfg.bookShelfMap };
    for (const [bid, sid] of Object.entries(nextMap)) {
      if (sid === shelfId) delete nextMap[bid];
    }
    await callbacks.onUpdateConfig?.({ ...cfg, manualShelves: nextManual, extraShelves: nextExtra, bookShelfMap: nextMap });
    close();
  });
}

// ═══════════════════════════════════════════════
//  11. НАСТРОЙКА ПОЛОК (секция в Настройках + модалка + размер декора)
// ═══════════════════════════════════════════════
export function openDecorConfigModal(shelves, cfg, callbacks) {
  const overlay = document.createElement('div');
  overlay.className = 'overlay';
  overlay.setAttribute('role', 'dialog');
  overlay.setAttribute('aria-modal', 'true');

  let chosenType = SHELF_DECORS[0].id;
  let customBlob = null;
  let customPreviewUrl = '';
  let size = 68;

  overlay.innerHTML = `
    <div class="overlay-panel" style="width:min(95vw,520px);max-height:90dvh">
      <div class="overlay-header">
        <h2>${icon('sparkles', 16)} Добавить декоративный элемент</h2>
        <button type="button" class="icon-btn dc-close">${icon('close', 16)}</button>
      </div>
      <div class="overlay-body">
        <div class="form-group">
          <label>Выберите предустановленный декор или загрузите свой</label>
          <div class="dc-presets-grid">
            ${SHELF_DECORS.map((d) => `
              <button type="button" class="dc-preset-btn ${d.id === chosenType ? 'active' : ''}" data-dc-type="${d.id}">
                ${renderDecorSvg(d.id, 38)}
                <span>${esc(d.label)}</span>
              </button>
            `).join('')}
          </div>
          <div class="mt-8">
            <input type="file" id="dc-custom-file" accept="image/*" class="hidden"/>
            <button type="button" id="dc-custom-btn" class="btn-secondary">${icon('upload', 14)} Загрузить своё изображение декора</button>
          </div>
        </div>

        <div class="form-group">
          <label>Интерактивный выбор размера рядом с корешком книги (<span id="dc-size-val">${size}</span> px)</label>
          <div class="dc-size-stage">
            <div class="dc-size-shelf">
              <div class="shelf-book shelf-book-spine dc-ref-book"
                   style="--book-w:40px;--book-h:172px;--spine-bg:#6e2323;--spine-bg-dark:#471414;--spine-fg:#f6e3ba">
                <div class="shelf-spine-author"><span>Михаил</span><span>Булгаков</span></div>
                <div class="shelf-spine-title is-medium"><span class="shelf-spine-title-line">Мастер и Маргарита</span></div>
                <div class="shelf-spine-num">1</div>
              </div>
              <div id="dc-preview-box" class="dc-preview-box">${renderDecorSvg(chosenType, size)}</div>
            </div>
            <div class="shelf-plank shelf-plank-oak-dark" style="height:14px"></div>
          </div>
          <input type="range" id="dc-size-range" min="32" max="150" value="${size}" class="mt-8"/>
        </div>

        <div class="form-row">
          <div class="form-group">
            <label>На какую полку</label>
            <select id="dc-shelf">
              ${shelves.map((s) => `<option value="${escAttr(s.id)}">${esc(s.title)}</option>`).join('')}
            </select>
          </div>
          <div class="form-group">
            <label>Сторона полки</label>
            <select id="dc-pos">
              <option value="right">Справа</option>
              <option value="center">Между книгами</option>
              <option value="left">Слева</option>
            </select>
          </div>
        </div>

        <button type="button" id="dc-add" class="btn-primary mt-8">${icon('plus', 15)} Поставить на полку</button>
      </div>
    </div>
  `;

  document.body.appendChild(overlay);
  const close = () => {
    if (customPreviewUrl) URL.revokeObjectURL(customPreviewUrl);
    overlay.remove();
    untrackOverlay(overlay);
  };
  trackOverlay(overlay, { onClose: close });

  const previewBox = overlay.querySelector('#dc-preview-box');
  const sizeValEl = overlay.querySelector('#dc-size-val');
  const sizeRange = overlay.querySelector('#dc-size-range');
  const renderPreview = () => {
    sizeValEl.textContent = String(size);
    previewBox.style.height = `${size}px`;
    previewBox.innerHTML = customPreviewUrl
      ? `<img src="${escAttr(customPreviewUrl)}" alt="Декор" style="height:${size}px;width:auto;object-fit:contain"/>`
      : renderDecorSvg(chosenType, size);
  };

  overlay.querySelectorAll('[data-dc-type]').forEach((btn) => {
    btn.addEventListener('click', () => {
      chosenType = btn.dataset.dcType;
      customBlob = null;
      if (customPreviewUrl) { URL.revokeObjectURL(customPreviewUrl); customPreviewUrl = ''; }
      const preset = SHELF_DECORS.find((d) => d.id === chosenType);
      if (preset) { size = preset.defaultSize; sizeRange.value = String(size); }
      overlay.querySelectorAll('[data-dc-type]').forEach((b) => b.classList.toggle('active', b === btn));
      renderPreview();
    });
  });

  const fileInp = overlay.querySelector('#dc-custom-file');
  overlay.querySelector('#dc-custom-btn').addEventListener('click', () => fileInp.click());
  fileInp.addEventListener('change', async () => {
    const file = fileInp.files?.[0];
    if (!file) return;
    customBlob = await resizeImageToBlob(file, 360, 360, 'image/png');
    if (customPreviewUrl) URL.revokeObjectURL(customPreviewUrl);
    customPreviewUrl = URL.createObjectURL(customBlob);
    chosenType = 'custom';
    overlay.querySelectorAll('[data-dc-type]').forEach((b) => b.classList.remove('active'));
    renderPreview();
  });

  sizeRange.addEventListener('input', () => {
    size = Number(sizeRange.value) || 64;
    renderPreview();
  });

  overlay.querySelector('.dc-close').addEventListener('click', close);
  overlay.querySelector('#dc-add').addEventListener('click', async () => {
    const id = 'dec_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 5);
    let customAssetId = '';
    if (customBlob) {
      customAssetId = `shelf_decor_${id}`;
      await saveShelfAssetBlob(customAssetId, customBlob);
    }
    const presetLabel = SHELF_DECORS.find((d) => d.id === chosenType)?.label || 'Свой декор';
    const nextDecors = [
      ...cfg.decors,
      {
        id,
        type: chosenType,
        label: presetLabel,
        customAssetId,
        shelfId: overlay.querySelector('#dc-shelf').value || '',
        shelfIndex: Math.max(0, overlay.querySelector('#dc-shelf').selectedIndex || 0),
        position: ['left', 'center', 'right'].includes(overlay.querySelector('#dc-pos').value)
          ? overlay.querySelector('#dc-pos').value : 'right',
        size,
      },
    ];
    await callbacks.onUpdateConfig?.({ ...cfg, decors: nextDecors });
    close();
    showToast('✅ Декор добавлен на полку', 'success');
  });
}

export function renderShelvesSettingsMarkup(settings) {
  const cfg = ensureShelvesConfig(settings?.shelves);
  return `
    <div class="settings-section" id="set-shelves-section">
      <h3>${icon('layers', 15)} Настройка полок <span class="badge">фон · текстура · таблички · декор</span></h3>
      <p class="hint">Персонализируйте книжный шкаф: фон за полками, текстуру досок, цвет табличек, гирлянды по всей длине и декоративные предметы.</p>
      <div class="form-group">
        <label>Сортировка полок по умолчанию</label>
        <select id="set-shelf-grouping">
          <option value="series" ${cfg.grouping === 'series' ? 'selected' : ''}>По сериям</option>
          <option value="collections" ${cfg.grouping === 'collections' ? 'selected' : ''}>По подборкам</option>
          <option value="manual" ${cfg.grouping === 'manual' ? 'selected' : ''}>Вручную (свои полки и подписи)</option>
        </select>
      </div>
      <div class="form-group">
        <label>Фон полок</label>
        <div class="shelf-swatch-row">
          ${SHELF_BACKGROUNDS.map((b) => `
            <button type="button" class="shelf-swatch ${cfg.background === b.id ? 'active' : ''}"
                    data-shelf-bg="${b.id}" style="background:${b.preview}">
              <span>${esc(b.label)}</span>
            </button>
          `).join('')}
        </div>
        <div class="flex gap-8 mt-8">
          <input type="file" id="set-shelf-bg-file" accept="image/*" class="hidden"/>
          <button type="button" id="set-shelf-bg-upload" class="btn-secondary" style="flex:1">${icon('upload', 14)} Загрузить свой фон (вертикальная обрезка)</button>
        </div>
      </div>
      <div class="form-group">
        <label>Стиль / текстура полок</label>
        <div class="shelf-swatch-row">
          ${SHELF_PLANKS.map((p) => `
            <button type="button" class="shelf-swatch ${cfg.plankStyle === p.id ? 'active' : ''}"
                    data-shelf-plank="${p.id}" style="background:${p.preview}">
              <span>${esc(p.label)}</span>
            </button>
          `).join('')}
        </div>
        <div class="flex gap-8 mt-8">
          <input type="file" id="set-shelf-plank-file" accept="image/*" class="hidden"/>
          <button type="button" id="set-shelf-plank-upload" class="btn-secondary" style="flex:1">${icon('upload', 14)} Загрузить свою текстуру полки</button>
        </div>
      </div>
      <div class="form-group">
        <label>Цвет табличек полок по умолчанию</label>
        <div class="plaque-color-presets">
          ${PLAQUE_COLOR_PRESETS.map((p) => `
            <button type="button" class="plaque-color-dot ${p.color.toLowerCase() === cfg.defaultPlaqueColor.toLowerCase() ? 'active' : ''}"
                    data-set-plaque-preset="${p.color}" title="${escAttr(p.label)}" style="background:${p.color}"></button>
          `).join('')}
          <input type="color" id="set-shelf-plaque-color" value="${escAttr(cfg.defaultPlaqueColor)}" title="Свой цвет таблички" style="width:34px;height:30px;padding:1px;border-radius:6px;cursor:pointer"/>
        </div>
        <div class="form-hint mt-4">Текст на табличке автоматически адаптируется по контрасту. Нажмите на любую табличку на полке для индивидуальной настройки.</div>
      </div>
      <div class="form-group">
        <label>Гирлянда на полках</label>
        <select id="set-shelf-garland">
          ${SHELF_GARLANDS.map((g) => `<option value="${g.id}" ${cfg.garland === g.id ? 'selected' : ''}>${esc(g.label)}</option>`).join('')}
        </select>
      </div>
      <div class="form-group">
        <label>Декоративные элементы (${cfg.decors.length})</label>
        <div id="set-shelf-decors-list" class="mb-8">
          ${cfg.decors.map((d) => `
            <div class="flex items-center gap-8 mb-8">
              <span class="flex-1 text-small">${esc(d.label || d.type)} · ${d.size}px · ${d.position === 'left' ? 'слева' : d.position === 'center' ? 'между книгами' : 'справа'}</span>
              <button type="button" class="icon-btn" data-shelf-decor-del="${escAttr(d.id)}" aria-label="Удалить декор">${icon('trash', 14)}</button>
            </div>
          `).join('') || '<div class="text-small text-muted">Пока нет декоративных элементов на полках.</div>'}
        </div>
        <button type="button" id="set-shelf-decor-add" class="btn-secondary">${icon('plus', 14)} Добавить декор (с выбором размера)</button>
      </div>
    </div>
  `;
}

export function bindShelvesSettingsEvents(root, books, collections, settings, callbacks) {
  const getCfg = () => ensureShelvesConfig(settings?.shelves);
  const update = async (patch) => {
    const next = { ...getCfg(), ...patch };
    await callbacks.onUpdateConfig?.(next);
  };

  root.querySelector('#set-shelf-grouping')?.addEventListener('change', (e) => {
    update({ grouping: e.target.value });
  });
  root.querySelector('#set-shelf-garland')?.addEventListener('change', (e) => {
    update({ garland: e.target.value });
  });
  root.querySelectorAll('[data-shelf-bg]').forEach((btn) => {
    btn.addEventListener('click', () => update({ background: btn.dataset.shelfBg }));
  });
  root.querySelectorAll('[data-shelf-plank]').forEach((btn) => {
    btn.addEventListener('click', () => update({ plankStyle: btn.dataset.shelfPlank }));
  });
  root.querySelectorAll('[data-set-plaque-preset]').forEach((btn) => {
    btn.addEventListener('click', () => update({ defaultPlaqueColor: btn.dataset.setPlaquePreset, defaultPlaqueTextColor: '' }));
  });
  root.querySelector('#set-shelf-plaque-color')?.addEventListener('change', (e) => {
    update({ defaultPlaqueColor: e.target.value, defaultPlaqueTextColor: '' });
  });

  const bgInp = root.querySelector('#set-shelf-bg-file');
  root.querySelector('#set-shelf-bg-upload')?.addEventListener('click', () => bgInp?.click());
  bgInp?.addEventListener('change', async () => {
    const file = bgInp.files?.[0];
    bgInp.value = '';
    if (!file) return;
    const cropped = await openImageCropModal(file, { title: 'Обрезать фон полок (9:16)' });
    if (!cropped) return;
    const saved = await saveShelfAssetBlob('shelf_bg', cropped);
    if (!saved) {
      showToast('❌ Не удалось сохранить изображение фона', 'error');
      return;
    }
    await update({ background: 'custom' });
    showToast('✅ Фон полок применён', 'success');
  });

  const plankInp = root.querySelector('#set-shelf-plank-file');
  root.querySelector('#set-shelf-plank-upload')?.addEventListener('click', () => plankInp?.click());
  plankInp?.addEventListener('change', async () => {
    const file = plankInp.files?.[0];
    plankInp.value = '';
    if (!file) return;
    const blob = await resizeImageToBlob(file, 960, 140, 'image/jpeg');
    const saved = await saveShelfAssetBlob('shelf_plank', blob);
    if (!saved) {
      showToast('❌ Не удалось сохранить текстуру полки', 'error');
      return;
    }
    await update({ plankStyle: 'custom' });
    showToast('✅ Текстура полок обновлена', 'success');
  });

  root.querySelector('#set-shelf-decor-add')?.addEventListener('click', () => {
    const cfg = getCfg();
    const shelves = buildShelvesData(books, collections, cfg);
    openDecorConfigModal(shelves, cfg, callbacks);
  });

  root.querySelectorAll('[data-shelf-decor-del]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const id = btn.dataset.shelfDecorDel;
      const cfg = getCfg();
      const target = cfg.decors.find((d) => d.id === id);
      if (target?.customAssetId) await removeShelfAsset(target.customAssetId);
      await update({ decors: cfg.decors.filter((d) => d.id !== id) });
    });
  });
}

export function openShelvesSettingsModal(books, collections, settings, callbacks) {
  const overlay = document.createElement('div');
  overlay.className = 'overlay';
  overlay.setAttribute('role', 'dialog');
  overlay.setAttribute('aria-modal', 'true');
  overlay.innerHTML = `
    <div class="overlay-panel" style="width:min(96vw,560px);max-height:90dvh">
      <div class="overlay-header">
        <h2>${icon('gear', 16)} Настройка полок</h2>
        <button type="button" class="icon-btn ss-close">${icon('close', 16)}</button>
      </div>
      <div class="overlay-body" id="ss-body"></div>
    </div>
  `;
  document.body.appendChild(overlay);
  const close = () => { overlay.remove(); untrackOverlay(overlay); };
  trackOverlay(overlay, { onClose: close });
  overlay.querySelector('.ss-close').addEventListener('click', close);

  const rerenderBody = () => {
    const body = overlay.querySelector('#ss-body');
    if (!body) return;
    body.innerHTML = renderShelvesSettingsMarkup(settings);
    bindShelvesSettingsEvents(body, books, collections, settings, {
      onUpdateConfig: async (nextCfg) => {
        settings.shelves = ensureShelvesConfig(nextCfg);
        await callbacks.onUpdateConfig?.(settings.shelves);
        rerenderBody();
      },
    });
  };
  rerenderBody();
}
