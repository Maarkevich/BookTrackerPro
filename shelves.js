// 📦 BookTrackerPro — shelves.js
// 🔖 v3.9.10 | 2026-12-13
// 📝 Режим «Полки» для главного экрана:
//    — Корешки книг в цветовой палитре обложки (автор сверху в 2 строки,
//      название снизу вверх, номер серии снизу) или загруженное фото корешка
//    — Возможность ставить книги обложкой вперёд
//    — Интерактивное ведение пальцем (увеличение корешка + сдвиг соседей)
//    — Плавный разворот на 90° обложкой вперёд при выборе книги
//    — Сортировка/группировка полок: по сериям, по подборкам, вручную
//    — Настройки полок: фон (с обрезкой), текстура полок, гирлянды,
//      декоративные элементы с интерактивным выбором размера рядом с корешком
// ─────────────────────────────────────────────
import { loadCovers, saveCover, deleteCover, BOOK_STATUSES } from './db.js';
import { getSeriesList } from './series.js';
import {
  esc, escAttr, safeUrl, showToast, trackOverlay, untrackOverlay,
  coverPlaceholderHtml, applyCoverFallback, makeCardKeyboardAccessible, pluralize,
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
  grouping: 'series',      // 'series' | 'collections' | 'manual'
  background: 'wood-dark', // SHELF_BACKGROUNDS id
  plankStyle: 'oak-dark',  // SHELF_PLANKS id
  garland: 'warm',         // SHELF_GARLANDS id
  bookDisplay: {},         // { [bookId]: 'spine' | 'cover' }
  manualShelves: [],       // [{ id, title, bookIds: [] }]
  decors: [],              // [{ id, type, label, customAssetId, shelfId, position: 'left'|'right', size }]
});

export function ensureShelvesConfig(raw) {
  const src = (raw && typeof raw === 'object' && !Array.isArray(raw)) ? raw : {};
  const grouping = ['series', 'collections', 'manual'].includes(src.grouping) ? src.grouping : 'series';
  const background = SHELF_BACKGROUNDS.some((b) => b.id === src.background) ? src.background : 'wood-dark';
  const plankStyle = SHELF_PLANKS.some((p) => p.id === src.plankStyle) ? src.plankStyle : 'oak-dark';
  const garland = SHELF_GARLANDS.some((g) => g.id === src.garland) ? src.garland : 'warm';
  const bookDisplay = (src.bookDisplay && typeof src.bookDisplay === 'object' && !Array.isArray(src.bookDisplay))
    ? { ...src.bookDisplay } : {};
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
  return { grouping, background, plankStyle, garland, bookDisplay, manualShelves, decors };
}

// ═══════════════════════════════════════════════
//  2. КЕШ АССЕТОВ В INDEXEDDB (фон, текстура, декор, корешки)
// ═══════════════════════════════════════════════
const _assetUrls = new Map(); // assetKey -> objectURL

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

export async function saveShelfAssetBlob(assetKey, blob) {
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
//  3. ЦВЕТОВАЯ ПАЛИТРА КОРЕШКА ПО ОБЛОЖКЕ + ФОРМАТ ТЕКСТА
// ═══════════════════════════════════════════════
const FALLBACK_SPINE_PALETTES = [
  { bg: '#6e2323', bgDark: '#471414', fg: '#f6e3ba' }, // бордовый
  { id: 'navy', bg: '#1e3557', bgDark: '#122038', fg: '#f4e6c8' }, // сапфир
  { bg: '#214d3d', bgDark: '#133025', fg: '#f3e5c5' }, // изумруд
  { bg: '#8f6528', bgDark: '#5e4016', fg: '#fff4da' }, // охра
  { bg: '#47362b', bgDark: '#2c2019', fg: '#f2dec0' }, // шоколад
  { bg: '#4a2b4f', bgDark: '#2e1932', fg: '#f5e2f7' }, // сливовый
  { bg: '#30363d', bgDark: '#1c2026', fg: '#e6edf3' }, // графит
  { bg: '#5a522a', bgDark: '#3b3519', fg: '#f9f0cf' }, // оливковый
];

const _paletteCache = new Map(); // coverUrl -> { bg, bgDark, fg }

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
    if (/^https?:\/\//i.test(coverUrl)) {
      img.crossOrigin = 'anonymous';
    }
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

/** Разбивает имя автора ровно на 2 компактные строки для верхней части корешка. */
export function formatAuthorTwoLines(author) {
  const clean = String(author || '').trim();
  if (!clean) return ['', ''];
  const firstAuthor = clean.split(/[,;]/)[0].trim();
  const words = firstAuthor.split(/\s+/).filter(Boolean);
  if (words.length === 1) return [words[0].slice(0, 12), ''];
  if (words.length === 2) return [words[0].slice(0, 12), words[1].slice(0, 12)];
  return [words.slice(0, -1).join(' ').slice(0, 12), words[words.length - 1].slice(0, 12)];
}

/** Вычисляет высоту и толщину корешка по страницам и названию (для живого силуэта). */
function spineDimensions(book) {
  const pages = Number(book?.pageCount) || 0;
  const width = pages > 0 ? Math.max(30, Math.min(54, Math.round(28 + pages / 28))) : 38;
  const hHash = hashStr(String(book?.id || book?.title || '')) % 18;
  const height = 166 + hHash; // 166..183 px
  return { width, height };
}

// ═══════════════════════════════════════════════
//  4. ПОСТРОЕНИЕ ПОЛОК (series / collections / manual)
// ═══════════════════════════════════════════════
export function buildShelvesData(books, collections, rawConfig) {
  const cfg = ensureShelvesConfig(rawConfig);
  const libBooks = (books || []).filter((b) => b && b.id !== '__no_book__');
  const byId = new Map(libBooks.map((b) => [b.id, b]));
  const shelves = [];

  if (cfg.grouping === 'series') {
    const seriesList = getSeriesList(libBooks);
    const inSeries = new Set();
    for (const s of seriesList) {
      s.books.forEach((b) => inSeries.add(b.id));
      shelves.push({
        id: `series:${s.name}`,
        title: `Серия: ${s.name}`,
        books: s.books,
      });
    }
    const standalone = libBooks.filter((b) => !inSeries.has(b.id));
    if (standalone.length > 0 || shelves.length === 0) {
      shelves.push({
        id: 'series:__none__',
        title: seriesList.length > 0 ? 'Вне серий' : 'Все книги',
        books: standalone,
      });
    }
  } else if (cfg.grouping === 'collections') {
    const usedIds = new Set();
    for (const col of (collections || [])) {
      const colBooks = (col.bookIds || []).map((id) => byId.get(id)).filter(Boolean);
      colBooks.forEach((b) => usedIds.add(b.id));
      shelves.push({
        id: `col:${col.id}`,
        title: `${col.emoji ? col.emoji + ' ' : ''}${col.name}`,
        books: colBooks,
      });
    }
    const rest = libBooks.filter((b) => !usedIds.has(b.id));
    if (rest.length > 0 || shelves.length === 0) {
      shelves.push({
        id: 'col:__none__',
        title: 'Вне подборок',
        books: rest,
      });
    }
  } else {
    // manual
    const placed = new Set();
    for (const ms of cfg.manualShelves) {
      const shelfBooks = ms.bookIds.map((id) => byId.get(id)).filter(Boolean);
      shelfBooks.forEach((b) => placed.add(b.id));
      shelves.push({
        id: ms.id,
        title: ms.title,
        books: shelfBooks,
        isManual: true,
      });
    }
    const unplaced = libBooks.filter((b) => !placed.has(b.id));
    if (unplaced.length > 0 || shelves.length === 0) {
      shelves.push({
        id: 'manual:__unassigned__',
        title: shelves.length > 0 ? 'Нераспределённые' : 'Моя первая полка',
        books: unplaced,
        isManual: false,
      });
    }
  }

  return shelves;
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
function splitShelvesToFitWidth(rawShelves, cfg, containerWidth) {
  const availWidth = containerWidth > 180 ? (containerWidth - 32) : 440;
  const out = [];
  for (const shelf of rawShelves) {
    if (!shelf.books || shelf.books.length <= 1) {
      out.push({ ...shelf, baseId: shelf.id });
      continue;
    }
    let currentBooks = [];
    let usedW = 0;
    let part = 0;
    for (const b of shelf.books) {
      const isFace = cfg.bookDisplay[b.id] === 'cover';
      const itemW = (isFace ? 104 : spineDimensions(b).width) + 4;
      if (currentBooks.length > 0 && (usedW + itemW > availWidth)) {
        out.push({
          ...shelf,
          id: part === 0 ? shelf.id : `${shelf.id}__part${part}`,
          baseId: shelf.id,
          books: currentBooks,
        });
        part++;
        currentBooks = [b];
        usedW = itemW;
      } else {
        currentBooks.push(b);
        usedW += itemW;
      }
    }
    if (currentBooks.length > 0) {
      out.push({
        ...shelf,
        id: part === 0 ? shelf.id : `${shelf.id}__part${part}`,
        baseId: shelf.id,
        books: currentBooks,
      });
    }
  }
  return out;
}

export async function renderShelvesView(container, books, collections, settings, callbacks = {}) {
  const cfg = ensureShelvesConfig(settings?.shelves);
  const logicalShelves = buildShelvesData(books, collections, cfg);
  const shelves = splitShelvesToFitWidth(logicalShelves, cfg, container?.clientWidth || 0);

  // Собираем все нужные Blob-ассеты из IndexedDB одной транзакцией
  const neededKeys = [];
  if (cfg.background === 'custom') neededKeys.push('shelf_bg');
  if (cfg.plankStyle === 'custom') neededKeys.push('shelf_plank');
  for (const d of cfg.decors) {
    if (d.customAssetId) neededKeys.push(d.customAssetId);
  }
  for (const b of (books || [])) {
    if (b?.id) neededKeys.push(`spine_${b.id}`);
  }
  const assets = await loadShelfAssetsMap(neededKeys);

  const bgStyle = cfg.background === 'custom' && assets.get('shelf_bg')
    ? `background-image:url("${assets.get('shelf_bg')}");background-size:cover;background-position:center;`
    : '';
  const plankStyle = cfg.plankStyle === 'custom' && assets.get('shelf_plank')
    ? `background-image:url("${assets.get('shelf_plank')}");background-size:auto 100%;background-repeat:repeat-x;`
    : '';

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
    const { width, height } = spineDimensions(book);
    const [authorLine1, authorLine2] = formatAuthorTwoLines(book.author);
    const isReading = book.status === 'reading';

    if (mode === 'cover') {
      const coverSrc = safeUrl(book.coverUrl || book.cover || '');
      return `
        <div class="shelf-book shelf-book-face" data-book-id="${escAttr(book.id)}" data-idx="${idx}"
             style="--book-w:104px;--book-h:${Math.max(150, height - 10)}px" role="button" tabindex="0"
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
        <div class="shelf-spine-bands" aria-hidden="true"></div>
        <div class="shelf-spine-author">
          ${authorLine1 ? `<span>${esc(authorLine1)}</span>` : ''}
          ${authorLine2 ? `<span>${esc(authorLine2)}</span>` : ''}
        </div>
        <div class="shelf-spine-title">${esc(book.title || 'Без названия')}</div>
        <div class="shelf-spine-num">${book.seriesNumber ? esc(String(book.seriesNumber)) : ''}</div>
      </div>
    `;
  };

  container.innerHTML = `
    <div class="shelves-stage shelves-bg-${escAttr(cfg.background)}" style="${bgStyle}">
      ${cfg.grouping === 'manual' ? `
        <div class="shelves-manual-bar">
          <button type="button" id="shelf-manual-add" class="btn-secondary btn-small" style="width:auto">
            ${icon('plus', 14)} Новая полка
          </button>
          <span class="text-small text-muted">Нажмите на табличку полки, чтобы переименовать или расставить книги</span>
        </div>
      ` : ''}
      ${(() => {
        const shelfIds = new Set(shelves.map((s) => s.id));
        const decorsByShelf = shelves.map(() => ({ left: [], center: [], right: [] }));
        for (const d of cfg.decors) {
          let targetIdx = shelves.findIndex((s) => s.id === d.shelfId);
          if (targetIdx < 0 && d.shelfId) {
            targetIdx = shelves.findIndex((s) => s.baseId === d.shelfId);
          }
          if (targetIdx < 0) {
            targetIdx = Math.min(Math.max(0, d.shelfIndex || 0), Math.max(0, shelves.length - 1));
          }
          if (decorsByShelf[targetIdx]) {
            const pos = ['left', 'center', 'right'].includes(d.position) ? d.position : 'right';
            decorsByShelf[targetIdx][pos].push(d);
          }
        }

        return shelves.map((shelf, sIdx) => {
          const bucket = decorsByShelf[sIdx] || { left: [], center: [], right: [] };
          let booksMarkup = '';
          if (shelf.books.length === 0) {
            booksMarkup = '<div class="shelf-empty-hint">Полка пуста</div>';
          } else if (bucket.center.length > 0 && shelf.books.length >= 2) {
            const mid = Math.ceil(shelf.books.length / 2);
            const firstHalf = shelf.books.slice(0, mid).map((b, i) => renderShelfBook(b, i)).join('');
            const secondHalf = shelf.books.slice(mid).map((b, i) => renderShelfBook(b, mid + i)).join('');
            booksMarkup = firstHalf + bucket.center.map(renderDecorItem).join('') + secondHalf;
          } else {
            booksMarkup = shelf.books.map((b, i) => renderShelfBook(b, i)).join('') + bucket.center.map(renderDecorItem).join('');
          }
          const plaqueTargetId = shelf.baseId || shelf.id;
          return `
            <section class="shelf-unit" data-shelf-id="${escAttr(shelf.id)}">
              <div class="shelf-row">
                ${bucket.left.map(renderDecorItem).join('')}
                ${booksMarkup}
                ${bucket.right.map(renderDecorItem).join('')}
              </div>
              <div class="shelf-plank shelf-plank-${escAttr(cfg.plankStyle)}" style="${plankStyle}">
                ${renderGarlandHtml(cfg.garland)}
                <button type="button" class="shelf-plaque ${cfg.grouping === 'manual' ? 'is-editable' : ''}"
                        data-plaque-shelf="${escAttr(plaqueTargetId)}"
                        title="${cfg.grouping === 'manual' ? 'Настроить полку' : escAttr(shelf.title)}">
                  <span class="shelf-plaque-text">${esc(shelf.title)}</span>
                  <span class="shelf-plaque-count">${shelf.books.length}</span>
                </button>
              </div>
            </section>
          `;
        }).join('');
      })()}
    </div>
  `;

  applyCoverFallback(container);

  // Подстраиваем цвет корешков под реальную палитру обложек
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

  // Клики по табличкам полок в ручном режиме
  if (cfg.grouping === 'manual') {
    container.querySelector('#shelf-manual-add')?.addEventListener('click', () => {
      openManualShelfEditor(null, books, cfg, callbacks);
    });
    container.querySelectorAll('[data-plaque-shelf]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const sid = btn.dataset.plaqueShelf;
        const target = cfg.manualShelves.find((s) => s.id === sid) || null;
        openManualShelfEditor(target, books, cfg, callbacks);
      });
    });
  }

  bindShelfInteraction(container, books, cfg, assets, callbacks);
}

// ═══════════════════════════════════════════════
//  7. ИНТЕРАКТИВНОЕ ВЕДЕНИЕ ПАЛЬЦЕМ И РАЗВОРОТ НА 90°
// ═══════════════════════════════════════════════
function bindShelfInteraction(container, books, cfg, assets, callbacks) {
  const byId = new Map((books || []).map((b) => [b.id, b]));
  let activeRow = null;
  let focusedEl = null;
  let pointerId = null;
  let startX = 0;
  let startY = 0;
  let movedVertically = false;

  const clearRowFocus = (row) => {
    if (!row) return;
    row.querySelectorAll('.shelf-book').forEach((el) => {
      el.classList.remove('is-focused');
      el.style.removeProperty('--shelf-shift');
    });
  };

  const applyFocus = (row, targetBook) => {
    if (!row || !targetBook) return;
    if (activeRow && activeRow !== row) clearRowFocus(activeRow);
    activeRow = row;
    focusedEl = targetBook;
    const items = [...row.querySelectorAll('.shelf-book')];
    const targetIdx = items.indexOf(targetBook);
    items.forEach((el, i) => {
      if (i === targetIdx) {
        el.classList.add('is-focused');
        el.style.setProperty('--shelf-shift', '0px');
      } else {
        el.classList.remove('is-focused');
        const dist = i - targetIdx;
        const mag = Math.abs(dist) === 1 ? 10 : Math.abs(dist) === 2 ? 5 : 2;
        el.style.setProperty('--shelf-shift', `${dist < 0 ? -mag : mag}px`);
      }
    });
  };

  const findBookAtPoint = (x, y) => {
    const hit = document.elementFromPoint(x, y);
    return hit ? hit.closest('.shelf-book') : null;
  };

  let lastOpenTs = 0;
  const openTargetBook = (bookEl) => {
    const now = Date.now();
    if (now - lastOpenTs < 320) return;
    const book = byId.get(bookEl?.dataset?.bookId);
    if (!book) return;
    lastOpenTs = now;
    openBookFlipPreview(book, cfg, assets, callbacks);
  };

  // Pointer / Touch scrubbing по полке
  container.querySelectorAll('.shelf-row').forEach((row) => {
    row.addEventListener('pointerdown', (e) => {
      const bookEl = e.target.closest('.shelf-book');
      if (!bookEl) return;
      pointerId = e.pointerId;
      startX = e.clientX;
      startY = e.clientY;
      movedVertically = false;
      applyFocus(row, bookEl);
    });

    row.addEventListener('pointermove', (e) => {
      if (e.pointerType === 'mouse' && pointerId === null) {
        const bookEl = e.target.closest('.shelf-book');
        if (bookEl) applyFocus(row, bookEl);
        return;
      }
      if (pointerId !== e.pointerId) return;
      if (Math.abs(e.clientY - startY) > 28 && Math.abs(e.clientY - startY) > Math.abs(e.clientX - startX)) {
        movedVertically = true;
        clearRowFocus(row);
        focusedEl = null;
        return;
      }
      const bookEl = findBookAtPoint(e.clientX, e.clientY);
      if (bookEl && bookEl.closest('.shelf-row') === row) {
        applyFocus(row, bookEl);
      }
    });

    const onEnd = (e) => {
      if (pointerId !== e.pointerId) return;
      const picked = !movedVertically ? (findBookAtPoint(e.clientX, e.clientY) || focusedEl) : null;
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

  // Клик и клавиатурная доступность (с защитой от двойного открытия после pointerup)
  container.querySelectorAll('.shelf-book').forEach((card) => {
    card.addEventListener('click', () => openTargetBook(card));
    makeCardKeyboardAccessible(card, { label: card.getAttribute('aria-label') || 'Книга' });
  });
}

/**
 * Поворот на 90° обложкой вперёд до крупного размера при выборе книги на полке.
 */
export function openBookFlipPreview(book, cfg, assets, callbacks = {}) {
  const overlay = document.createElement('div');
  overlay.className = 'overlay shelf-flip-overlay';
  overlay.setAttribute('role', 'dialog');
  overlay.setAttribute('aria-modal', 'true');
  overlay.setAttribute('aria-label', book.title || 'Книга');

  const coverSrc = safeUrl(book.coverUrl || book.cover || '');
  const currentMode = cfg.bookDisplay[book.id] === 'cover' ? 'cover' : 'spine';
  const hasSpineImg = Boolean(assets?.get(`spine_${book.id}`));
  const st = BOOK_STATUSES[book.status] || BOOK_STATUSES.wishlist;

  overlay.innerHTML = `
    <div class="shelf-flip-stage">
      <div class="shelf-flip-card is-entering">
        <div class="shelf-flip-cover-wrap">
          ${coverSrc
            ? `<img class="shelf-flip-cover" src="${esc(coverSrc)}" alt="${escAttr(book.title)}" referrerpolicy="no-referrer" data-cover-fallback data-cover-title="${escAttr(book.title)}" data-cover-placeholder-class="shelf-flip-cover shelf-flip-placeholder"/>`
            : coverPlaceholderHtml(book.title, 'shelf-flip-cover shelf-flip-placeholder')}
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
            <div class="flex gap-8" style="width:100%">
              <input type="file" id="sf-spine-file" accept="image/*" class="hidden"/>
              <button type="button" id="sf-spine-upload" class="btn-secondary" style="flex:1">${icon('image', 14)} Фото корешка</button>
              ${hasSpineImg ? `<button type="button" id="sf-spine-del" class="btn-secondary" style="width:auto">Убрать корешок</button>` : ''}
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
  if (flipCard) {
    // Force initial layout at rotateY(-90deg) before transitioning to 0deg
    void flipCard.offsetWidth;
    requestAnimationFrame(() => {
      flipCard.classList.remove('is-entering');
    });
  }

  const close = () => {
    overlay.remove();
    untrackOverlay(overlay);
  };
  trackOverlay(overlay, { onClose: close });

  overlay.addEventListener('click', (e) => { if (e.target === overlay || e.target.classList.contains('shelf-flip-stage')) close(); });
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
  const spineInput = overlay.querySelector('#sf-spine-file');
  overlay.querySelector('#sf-spine-upload')?.addEventListener('click', () => spineInput?.click());
  spineInput?.addEventListener('change', async () => {
    const file = spineInput.files?.[0];
    if (!file) return;
    const blob = await resizeImageToBlob(file, 160, 520, 'image/webp');
    await saveShelfAssetBlob(`spine_${book.id}`, blob);
    close();
    callbacks.onRerender?.();
    showToast('✅ Изображение корешка сохранено', 'success');
  });
  overlay.querySelector('#sf-spine-del')?.addEventListener('click', async () => {
    await removeShelfAsset(`spine_${book.id}`);
    close();
    callbacks.onRerender?.();
    showToast('🗑️ Корешок удалён — используется цвет обложки', 'info');
  });
}

// ═══════════════════════════════════════════════
//  8. ОБРЕЗКА ИЗОБРАЖЕНИЯ (ФОН ПОЛОК / ТЕКСТУРА / КОРЕШОК)
// ═══════════════════════════════════════════════
async function resizeImageToBlob(file, maxW, maxH, mime = 'image/jpeg') {
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise((resolve, reject) => {
      const i = new Image();
      i.onload = () => resolve(i);
      i.onerror = reject;
      i.src = url;
    });
    const ratio = Math.min(1, maxW / img.width, maxH / img.height);
    const w = Math.max(40, Math.round(img.width * ratio));
    const h = Math.max(40, Math.round(img.height * ratio));
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d');
    ctx.drawImage(img, 0, 0, w, h);
    return await new Promise((res) => canvas.toBlob((b) => res(b || file), mime, 0.88));
  } finally {
    URL.revokeObjectURL(url);
  }
}

/** Интерактивная обрезка загруженного фото под размер фона для полок. */
export function openImageCropModal(file, { title = 'Обрезать фон полок', aspect = 9 / 14, outW = 900, outH = 1400 } = {}) {
  return new Promise((resolve) => {
    const srcUrl = URL.createObjectURL(file);
    const overlay = document.createElement('div');
    overlay.className = 'overlay';
    overlay.setAttribute('role', 'dialog');
    overlay.setAttribute('aria-modal', 'true');
    overlay.innerHTML = `
      <div class="overlay-panel" style="width:min(95vw,460px);max-height:90dvh">
        <div class="overlay-header">
          <h2>${icon('image', 16)} ${esc(title)}</h2>
          <button type="button" class="icon-btn crop-close">${icon('close', 16)}</button>
        </div>
        <div class="overlay-body">
          <div class="text-small text-muted mb-8">Настройте область фона: выберите масштаб и сдвиг по горизонтали/вертикали.</div>
          <div class="shelf-crop-frame" style="aspect-ratio:${aspect}">
            <img id="crop-preview-img" src="${escAttr(srcUrl)}" alt="Предпросмотр"/>
          </div>
          <div class="form-group mt-12">
            <label>Масштаб</label>
            <input type="range" id="crop-zoom" min="1" max="2.5" step="0.05" value="1"/>
          </div>
          <div class="form-row">
            <div class="form-group"><label>Сдвиг X</label><input type="range" id="crop-x" min="0" max="100" value="50"/></div>
            <div class="form-group"><label>Сдвиг Y</label><input type="range" id="crop-y" min="0" max="100" value="50"/></div>
          </div>
          <div class="flex gap-8 mt-8">
            <button type="button" id="crop-cancel" class="btn-secondary" style="flex:1">Отмена</button>
            <button type="button" id="crop-apply" class="btn-primary" style="flex:1">${icon('check', 15)} Обрезать и сохранить</button>
          </div>
        </div>
      </div>
    `;
    document.body.appendChild(overlay);
    const cleanup = (val) => {
      URL.revokeObjectURL(srcUrl);
      overlay.remove();
      untrackOverlay(overlay);
      resolve(val);
    };
    trackOverlay(overlay, { onClose: () => cleanup(null) });

    const imgEl = overlay.querySelector('#crop-preview-img');
    const zoomEl = overlay.querySelector('#crop-zoom');
    const xEl = overlay.querySelector('#crop-x');
    const yEl = overlay.querySelector('#crop-y');
    const updatePreview = () => {
      imgEl.style.objectPosition = `${xEl.value}% ${yEl.value}%`;
      imgEl.style.transform = `scale(${zoomEl.value})`;
    };
    [zoomEl, xEl, yEl].forEach((el) => el.addEventListener('input', updatePreview));

    overlay.querySelector('.crop-close').addEventListener('click', () => cleanup(null));
    overlay.querySelector('#crop-cancel').addEventListener('click', () => cleanup(null));
    overlay.querySelector('#crop-apply').addEventListener('click', async () => {
      const canvas = document.createElement('canvas');
      canvas.width = outW;
      canvas.height = outH;
      const ctx = canvas.getContext('2d');
      const iw = imgEl.naturalWidth || outW;
      const ih = imgEl.naturalHeight || outH;
      const zoom = Number(zoomEl.value) || 1;
      const baseScale = Math.max(outW / iw, outH / ih) * zoom;
      const drawW = iw * baseScale;
      const drawH = ih * baseScale;
      const dx = -(drawW - outW) * (Number(xEl.value) / 100);
      const dy = -(drawH - outH) * (Number(yEl.value) / 100);
      ctx.drawImage(imgEl, dx, dy, drawW, drawH);
      const blob = await new Promise((res) => canvas.toBlob((b) => res(b), 'image/jpeg', 0.88));
      cleanup(blob);
    });
  });
}

// ═══════════════════════════════════════════════
//  9. РУЧНОЕ УПРАВЛЕНИЕ ПОЛКАМИ
// ═══════════════════════════════════════════════
function openManualShelfEditor(existingShelf, books, cfg, callbacks) {
  const libBooks = (books || []).filter((b) => b && b.id !== '__no_book__');
  const selectedIds = new Set(existingShelf?.bookIds || []);

  const overlay = document.createElement('div');
  overlay.className = 'overlay';
  overlay.setAttribute('role', 'dialog');
  overlay.setAttribute('aria-modal', 'true');
  overlay.innerHTML = `
    <div class="overlay-panel" style="width:min(95vw,520px);max-height:88dvh">
      <div class="overlay-header">
        <h2>${icon('layers', 16)} ${existingShelf ? 'Редактировать полку' : 'Новая полка'}</h2>
        <button type="button" class="icon-btn ms-close">${icon('close', 16)}</button>
      </div>
      <div class="overlay-body">
        <div class="form-group">
          <label>Подпись полки (на табличке)</label>
          <input type="text" id="ms-title" value="${escAttr(existingShelf?.title || '')}" placeholder="Например: Любимая фантастика"/>
        </div>
        <div class="form-group">
          <label>Книги на этой полке (${selectedIds.size})</label>
          <div class="ms-book-list">
            ${libBooks.map((b) => `
              <label class="ms-book-row">
                <input type="checkbox" value="${escAttr(b.id)}" ${selectedIds.has(b.id) ? 'checked' : ''}/>
                <span><strong>${esc(b.title)}</strong>${b.author ? ` — ${esc(b.author)}` : ''}</span>
              </label>
            `).join('') || '<div class="text-small text-muted">В библиотеке пока нет книг</div>'}
          </div>
        </div>
        ${existingShelf ? `
          <div class="flex gap-8 mt-12">
            <button type="button" id="ms-up" class="btn-secondary btn-small" style="flex:1">↑ Выше</button>
            <button type="button" id="ms-down" class="btn-secondary btn-small" style="flex:1">↓ Ниже</button>
          </div>
        ` : ''}
        <div class="flex gap-8 mt-12">
          <button type="button" id="ms-save" class="btn-primary" style="flex:1">${icon('check', 15)} Сохранить</button>
          ${existingShelf ? `<button type="button" id="ms-del" class="btn-secondary" style="width:auto">Удалить</button>` : ''}
        </div>
      </div>
    </div>
  `;
  document.body.appendChild(overlay);
  const close = () => { overlay.remove(); untrackOverlay(overlay); };
  trackOverlay(overlay, { onClose: close });

  overlay.querySelector('.ms-close').addEventListener('click', close);
  overlay.querySelector('#ms-save').addEventListener('click', async () => {
    const title = overlay.querySelector('#ms-title').value.trim() || 'Полка';
    const bookIds = [...overlay.querySelectorAll('.ms-book-row input:checked')].map((cb) => cb.value);
    const list = [...cfg.manualShelves];
    if (existingShelf) {
      const idx = list.findIndex((s) => s.id === existingShelf.id);
      if (idx >= 0) list[idx] = { ...list[idx], title, bookIds };
    } else {
      list.push({ id: 'shelf_' + Date.now().toString(36), title, bookIds });
    }
    await callbacks.onUpdateConfig?.({ ...cfg, manualShelves: list });
    close();
    showToast('✅ Полка сохранена', 'success');
  });
  const moveShelf = async (dir) => {
    if (!existingShelf) return;
    const list = [...cfg.manualShelves];
    const idx = list.findIndex((s) => s.id === existingShelf.id);
    const swap = idx + dir;
    if (idx < 0 || swap < 0 || swap >= list.length) return;
    [list[idx], list[swap]] = [list[swap], list[idx]];
    await callbacks.onUpdateConfig?.({ ...cfg, manualShelves: list });
    close();
  };
  overlay.querySelector('#ms-up')?.addEventListener('click', () => moveShelf(-1));
  overlay.querySelector('#ms-down')?.addEventListener('click', () => moveShelf(1));
  overlay.querySelector('#ms-del')?.addEventListener('click', async () => {
    const ok = await showConfirm('Удалить эту полку? Книги останутся в библиотеке.', { danger: true });
    if (!ok) return;
    const list = cfg.manualShelves.filter((s) => s.id !== existingShelf.id);
    await callbacks.onUpdateConfig?.({ ...cfg, manualShelves: list });
    close();
  });
}

// ═══════════════════════════════════════════════
//  10. НАСТРОЙКА ПОЛОК (секция в Настройках + модалка + размер декора)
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
                   style="--book-w:38px;--book-h:172px;--spine-bg:#6e2323;--spine-bg-dark:#471414;--spine-fg:#f6e3ba">
                <div class="shelf-spine-bands"></div>
                <div class="shelf-spine-author"><span>Михаил</span><span>Булгаков</span></div>
                <div class="shelf-spine-title">Мастер и Маргарита</div>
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
      <h3>${icon('layers', 15)} Настройка полок <span class="badge">фон · текстура · гирлянды · декор</span></h3>
      <p class="hint">Персонализируйте книжный шкаф: фон за полками, текстуру досок, гирлянды по всей длине и декоративные предметы.</p>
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
          <button type="button" id="set-shelf-bg-upload" class="btn-secondary" style="flex:1">${icon('upload', 14)} Загрузить свой фон (с обрезкой)</button>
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

  const bgInp = root.querySelector('#set-shelf-bg-file');
  root.querySelector('#set-shelf-bg-upload')?.addEventListener('click', () => bgInp?.click());
  bgInp?.addEventListener('change', async () => {
    const file = bgInp.files?.[0];
    if (!file) return;
    const cropped = await openImageCropModal(file, { title: 'Обрезать фон полок' });
    if (!cropped) return;
    await saveShelfAssetBlob('shelf_bg', cropped);
    await update({ background: 'custom' });
    showToast('✅ Фон полок обновлён', 'success');
  });

  const plankInp = root.querySelector('#set-shelf-plank-file');
  root.querySelector('#set-shelf-plank-upload')?.addEventListener('click', () => plankInp?.click());
  plankInp?.addEventListener('change', async () => {
    const file = plankInp.files?.[0];
    if (!file) return;
    const blob = await resizeImageToBlob(file, 960, 140, 'image/jpeg');
    await saveShelfAssetBlob('shelf_plank', blob);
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
        await callbacks.onUpdateConfig?.(nextCfg);
        rerenderBody();
      },
    });
  };
  rerenderBody();
}
