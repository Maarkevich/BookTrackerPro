// 📦 BookTrackerPro — shelves.js
// 🔖 v3.9.15 | 2026-12-19
// 📝 Режим «Полки» для главного экрана:
//    — Удаление любых полок (пустая удаляется сразу, для непустой запрашивается целевая полка для переноса книг)
//    — Добавление любых своих полок или полок с привязкой к серии, подборке, тегу, жанру, автору, статусу чтения или издательству
//    — Расширенный редактор фото корешка: боковые точки на прямых линиях слева/справа (и сверху/снизу) + кнопка и шкала тонкого угла поворота (-25°..+25°)
//    — Отображение всех цветных тегов книги и крестика закрытия в правом верхнем углу прямо в 3D-окне книги на полке
//    — Непрерывные гирлянды, вертикальная перспектива верхнего среза страниц при прокрутке и плавный 2-точечный 3D-вылет/возврат
// ─────────────────────────────────────────────
import { loadCovers, saveCover, deleteCover, BOOK_STATUSES } from './db.js';
import { getSeriesList } from './series.js';
import {
  esc, escAttr, safeUrl, sanitizeColor, showToast, trackOverlay, untrackOverlay,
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
  { id: 'brass',    color: '#b89149', label: 'Латунь' },
  { id: 'gold',     color: '#e0be72', label: 'Золото' },
  { id: 'bronze',   color: '#5a3e24', label: 'Бронза' },
  { id: 'silver',   color: '#b8c0c8', label: 'Серебро' },
  { id: 'emerald',  color: '#214d3c', label: 'Изумруд' },
  { id: 'burgundy', color: '#6b2222', label: 'Бордо' },
  { id: 'graphite', color: '#2c2f36', label: 'Графит' },
  { id: 'ivory',    color: '#efe5d1', label: 'Слоновая кость' },
];

export const PAGE_EDGE_PRESETS = [
  { id: 'cream',    color: '#ebe1cf', label: 'Кремовая бумага' },
  { id: 'white',    color: '#f7f6f2', label: 'Белая бумага' },
  { id: 'gold',     color: '#d9ad4b', label: 'Золотой обрез' },
  { id: 'black',    color: '#232326', label: 'Чёрный срез' },
  { id: 'crimson',  color: '#a3242b', label: 'Алый срез' },
  { id: 'burgundy', color: '#5c1926', label: 'Бордовый срез' },
  { id: 'emerald',  color: '#1f5c45', label: 'Изумрудный срез' },
  { id: 'navy',     color: '#234270', label: 'Синий срез' },
  { id: 'lilac',    color: '#8e6bb8', label: 'Лавандовый срез' },
];

export const SHELF_GARLANDS = [
  { id: 'none',   label: 'Без гирлянды' },
  { id: 'warm',   label: 'Тёплые огоньки' },
  { id: 'edison', label: 'Лампы Эдисона' },
  { id: 'ivy',    label: 'Плющ с огоньками' },
  { id: 'stars',  label: 'Звёздная нить' },
];

export const SHELF_DECORS = [
  { id: 'candle', label: 'Свеча в стакане', defaultSize: 64 },
  { id: 'bonsai', label: 'Бонсай', defaultSize: 96 },
  { id: 'orb',    label: 'Хрустальный шар', defaultSize: 78 },
  { id: 'jar',    label: 'Банка со светлячками', defaultSize: 76 },
  { id: 'vase',   label: 'Ваза с сухоцветами', defaultSize: 108 },
  { id: 'stack',  label: 'Стопка мини-книг', defaultSize: 60 },
  { id: 'tassel', label: 'Золотая кисточка', defaultSize: 54 },
];

export const MAX_DECOR_SIZE = 280;
export const FLIP_UI_REVEAL_DELAY_MS = 860;
export const FLIP_CLOSE_DURATION_MS = 680;

let _arrangeMode = false;
export function isShelfArrangeMode() { return _arrangeMode; }
export function setShelfArrangeMode(val) { _arrangeMode = Boolean(val); }

export const SHELF_LINK_TYPES = [
  { id: 'none',       label: 'Своя полка (произвольная)', prefix: '' },
  { id: 'series',     label: 'Привязать к серии',         prefix: 'Серия: ' },
  { id: 'collection', label: 'Привязать к подборке',      prefix: 'Подборка: ' },
  { id: 'tag',        label: 'Привязать к тегу',          prefix: 'Тег: ' },
  { id: 'genre',      label: 'Привязать к жанру',         prefix: 'Жанр: ' },
  { id: 'author',     label: 'Привязать к автору',        prefix: 'Автор: ' },
  { id: 'status',     label: 'Привязать к статусу',       prefix: 'Статус: ' },
  { id: 'publisher',  label: 'Привязать к издательству',  prefix: 'Издательство: ' },
];

export const DEFAULT_SHELVES_CONFIG = Object.freeze({
  grouping: 'series',            // 'series' | 'collections' | 'tags' | 'genres' | 'manual'
  background: 'wood-dark',       // SHELF_BACKGROUNDS id
  plankStyle: 'oak-dark',        // SHELF_PLANKS id
  plankTextureMode: 'stretch',   // 'stretch' | 'cover' | 'repeat'
  plankHeight: 22,               // 18..38 px
  bookScale: 100,                // 70..145 %
  spineWidthScale: 100,          // 55..165 %
  bookSizeOverrides: {},         // { [bookId]: { heightPct?: number, widthPx?: number } }
  bookEdgeColors: {},            // { [bookId]: '#hex' } — цвет среза страниц книги
  bookOffsets: {},               // { [bookId]: number } — свободный сдвиг книги на полке (px)
  garland: 'warm',               // SHELF_GARLANDS id или 'custom:<id>'
  customGarlands: [],
  defaultPlaqueColor: '#b89149',
  defaultPlaqueTextColor: '',
  bookDisplay: {},               // { [bookId]: 'spine' | 'cover' }
  bookShelfMap: {},              // { [bookId]: targetShelfId }
  shelfOverrides: {},            // { [shelfId]: { title?, plaqueColor?, plaqueTextColor?, align?, bookOrder?: string[], link?: { type, value } } }
  extraShelves: [],              // [{ id, title, link?: { type, value } }]
  manualShelves: [],             // [{ id, title, bookIds: string[], link?: { type, value } }]
  hiddenShelves: [],             // string[] — ID удалённых авто-полок
  hiddenShelfTargets: {},        // { [deletedShelfId]: targetShelfId } — куда перенесены книги с удалённой полки
  decors: [],                    // [{ id, type, label, customAssetId, shelfId, shelfIndex, position, afterIndex, size (32..280) }]
});

function sanitizeHexColor(val, fallback = '') {
  const s = String(val || '').trim();
  return /^#[0-9a-fA-F]{6}$/.test(s) ? s.toLowerCase() : fallback;
}

function clampNum(val, min, max, fallback) {
  const n = Number(val);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(min, Math.min(max, n));
}

export function contrastColorForHex(hex) {
  const clean = sanitizeHexColor(hex, '#b89149').slice(1);
  const r = parseInt(clean.slice(0, 2), 16);
  const g = parseInt(clean.slice(2, 4), 16);
  const b = parseInt(clean.slice(4, 6), 16);
  const lum = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
  return lum > 0.54 ? '#1e140a' : '#f7efe1';
}

function normalizeCustomGarland(raw) {
  if (!raw || typeof raw !== 'object' || typeof raw.id !== 'string' || !raw.id) return null;
  const mode = raw.mode === 'strip' ? 'strip' : 'lantern';
  const lanternShape = ['orb', 'drop', 'star', 'bell', 'custom'].includes(raw.lanternShape)
    ? raw.lanternShape : (raw.assetId ? 'custom' : 'orb');
  return {
    id: raw.id,
    name: String(raw.name || (mode === 'lantern' ? 'Мои фонарики' : 'Моя гирлянда')).trim() || 'Моя гирлянда',
    mode,
    assetId: typeof raw.assetId === 'string' ? raw.assetId : '',
    lanternShape,
    lanternColor: sanitizeHexColor(raw.lanternColor, '#ffe399'),
    count: Math.round(clampNum(raw.count, 3, 28, 12)),
    size: Math.round(clampNum(raw.size, 10, 76, mode === 'strip' ? 34 : 22)),
    sag: Math.round(clampNum(raw.sag, 0, 28, 10)),
    offsetY: Math.round(clampNum(raw.offsetY, -20, 32, 16)),
    repeatMode: raw.repeatMode === 'repeat' ? 'repeat' : 'stretch',
    showWire: raw.showWire !== false,
    wireColor: sanitizeHexColor(raw.wireColor, '#1c140e'),
    glow: raw.glow !== false,
    glowColor: sanitizeHexColor(raw.glowColor, '#ffd060'),
    shelfIds: Array.isArray(raw.shelfIds) ? raw.shelfIds.filter((s) => typeof s === 'string' && s) : [],
  };
}

export function normalizeShelfLink(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const type = SHELF_LINK_TYPES.some((t) => t.id === raw.type && t.id !== 'none') ? raw.type : 'none';
  const value = String(raw.value ?? '').trim();
  if (type === 'none' || !value) return null;
  return { type, value };
}

export function ensureShelvesConfig(raw) {
  const src = (raw && typeof raw === 'object' && !Array.isArray(raw)) ? raw : {};
  const grouping = ['series', 'collections', 'tags', 'genres', 'manual'].includes(src.grouping) ? src.grouping : 'series';
  const background = SHELF_BACKGROUNDS.some((b) => b.id === src.background) ? src.background : 'wood-dark';
  const plankStyle = SHELF_PLANKS.some((p) => p.id === src.plankStyle) ? src.plankStyle : 'oak-dark';
  const plankTextureMode = ['stretch', 'cover', 'repeat'].includes(src.plankTextureMode) ? src.plankTextureMode : 'stretch';
  const plankHeight = Math.round(clampNum(src.plankHeight, 18, 38, 22));
  const bookScale = Math.round(clampNum(src.bookScale, 70, 145, 100));
  const spineWidthScale = Math.round(clampNum(src.spineWidthScale, 55, 165, 100));

  const bookSizeOverrides = {};
  if (src.bookSizeOverrides && typeof src.bookSizeOverrides === 'object' && !Array.isArray(src.bookSizeOverrides)) {
    for (const [bid, ov] of Object.entries(src.bookSizeOverrides)) {
      if (!ov || typeof ov !== 'object') continue;
      const entry = {};
      if (Number.isFinite(Number(ov.heightPct)) && Number(ov.heightPct) > 0) {
        entry.heightPct = Math.round(clampNum(ov.heightPct, 65, 150, 100));
      }
      // Абсолютная («выровненная») высота корешка в px при масштабе 100% — одинакова у всех выровненных книг
      if (Number.isFinite(Number(ov.heightPx)) && Number(ov.heightPx) > 0) {
        entry.heightPx = Math.round(clampNum(ov.heightPx, 90, 300, 175));
      }
      if (Number.isFinite(Number(ov.widthPx)) && Number(ov.widthPx) > 0) {
        entry.widthPx = Math.round(clampNum(ov.widthPx, 14, 120, 40));
      }
      if (Object.keys(entry).length > 0) bookSizeOverrides[bid] = entry;
    }
  }

  const bookEdgeColors = {};
  if (src.bookEdgeColors && typeof src.bookEdgeColors === 'object' && !Array.isArray(src.bookEdgeColors)) {
    for (const [bid, col] of Object.entries(src.bookEdgeColors)) {
      const hex = sanitizeHexColor(col, '');
      if (hex) bookEdgeColors[bid] = hex;
    }
  }

  const bookOffsets = {};
  if (src.bookOffsets && typeof src.bookOffsets === 'object' && !Array.isArray(src.bookOffsets)) {
    for (const [bid, off] of Object.entries(src.bookOffsets)) {
      const px = Math.round(clampNum(off, 0, 800, 0));
      if (px > 0) bookOffsets[bid] = px;
    }
  }

  const customGarlands = Array.isArray(src.customGarlands)
    ? src.customGarlands.map(normalizeCustomGarland).filter(Boolean)
    : [];

  const rawGarland = String(src.garland || '');
  const isValidCustomGarland = rawGarland.startsWith('custom:')
    && customGarlands.some((g) => `custom:${g.id}` === rawGarland);
  const garland = (SHELF_GARLANDS.some((g) => g.id === rawGarland) || isValidCustomGarland)
    ? rawGarland : 'warm';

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
      const link = normalizeShelfLink(v.link);
      shelfOverrides[k] = {
        title: typeof v.title === 'string' ? v.title : '',
        plaqueColor: sanitizeHexColor(v.plaqueColor, ''),
        plaqueTextColor: sanitizeHexColor(v.plaqueTextColor, ''),
        align: ['left', 'center', 'right', 'space-around'].includes(v.align) ? v.align : 'left',
        bookOrder: Array.isArray(v.bookOrder) ? v.bookOrder.filter((id) => typeof id === 'string') : [],
        ...(link ? { link } : {}),
      };
    }
  }

  const extraShelves = Array.isArray(src.extraShelves)
    ? src.extraShelves.filter((s) => s && typeof s.id === 'string').map((s) => {
      const link = normalizeShelfLink(s.link);
      return {
        id: s.id,
        title: String(s.title || 'Новая полка'),
        ...(link ? { link } : {}),
      };
    })
    : [];
  const manualShelves = Array.isArray(src.manualShelves)
    ? src.manualShelves.filter((s) => s && typeof s.id === 'string').map((s) => {
      const link = normalizeShelfLink(s.link);
      return {
        id: s.id,
        title: String(s.title || 'Полка'),
        bookIds: Array.isArray(s.bookIds) ? s.bookIds.filter((id) => typeof id === 'string') : [],
        ...(link ? { link } : {}),
      };
    })
    : [];
  const hiddenShelves = Array.isArray(src.hiddenShelves)
    ? [...new Set(src.hiddenShelves.filter((id) => typeof id === 'string' && id))]
    : [];
  const hiddenShelfTargets = {};
  if (src.hiddenShelfTargets && typeof src.hiddenShelfTargets === 'object' && !Array.isArray(src.hiddenShelfTargets)) {
    for (const [fromId, toId] of Object.entries(src.hiddenShelfTargets)) {
      if (typeof fromId === 'string' && fromId && typeof toId === 'string' && toId && fromId !== toId) {
        hiddenShelfTargets[fromId] = toId;
      }
    }
  }
  const decors = Array.isArray(src.decors)
    ? src.decors.filter((d) => d && typeof d.id === 'string').map((d) => {
      const rawPos = String(d.position || 'right');
      const isAfter = /^after:\d+$/.test(rawPos);
      const position = (['left', 'center', 'right'].includes(rawPos) || isAfter) ? rawPos : 'right';
      return {
        id: d.id,
        type: String(d.type || 'candle'),
        label: String(d.label || ''),
        customAssetId: typeof d.customAssetId === 'string' ? d.customAssetId : '',
        shelfId: String(d.shelfId || ''),
        shelfIndex: Math.max(0, parseInt(d.shelfIndex, 10) || 0),
        position,
        afterIndex: isAfter ? parseInt(rawPos.split(':')[1], 10) : Math.max(0, parseInt(d.afterIndex, 10) || 0),
        size: Math.max(32, Math.min(MAX_DECOR_SIZE, Number(d.size) || 64)),
      };
    })
    : [];

  return {
    grouping, background, plankStyle, plankTextureMode, plankHeight,
    bookScale, spineWidthScale, bookSizeOverrides, bookEdgeColors, bookOffsets,
    garland, customGarlands,
    defaultPlaqueColor, defaultPlaqueTextColor,
    bookDisplay, bookShelfMap, shelfOverrides, extraShelves,
    manualShelves, hiddenShelves, hiddenShelfTargets, decors,
  };
}

// ═══════════════════════════════════════════════
//  2. КЕШ АССЕТОВ И ПРОПОРЦИЙ КОРЕШКОВ В INDEXEDDB
// ═══════════════════════════════════════════════
const _assetUrls = new Map();
const _spineAspectCache = new Map();

export function setCachedSpineAspect(assetKey, ratio) {
  if (assetKey && Number.isFinite(ratio) && ratio > 0.04 && ratio < 2.5) {
    _spineAspectCache.set(assetKey, ratio);
  }
}

async function ensureValidImageBlob(blob, fallbackW = 320, fallbackH = 480) {
  if (blob && blob.size >= 220 && /^image\/(jpeg|png|webp)/i.test(blob.type || '')) {
    return blob;
  }
  if (typeof document === 'undefined') return blob;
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

export function clearShelfAssetMemoryCache() {
  for (const url of _assetUrls.values()) {
    if (url) {
      try { URL.revokeObjectURL(url); } catch { /* ignore */ }
    }
  }
  _assetUrls.clear();
  _spineAspectCache.clear();
}

export async function getShelfAssetUrl(assetKey) {
  if (!assetKey) return '';
  if (_assetUrls.has(assetKey)) return _assetUrls.get(assetKey) || '';
  try {
    const map = await loadCovers([assetKey]);
    const blob = map.get(assetKey);
    if (blob) {
      const url = URL.createObjectURL(blob);
      _assetUrls.set(assetKey, url);
      return url;
    }
    _assetUrls.set(assetKey, '');
  } catch { /* ignore */ }
  return '';
}

export async function loadShelfAssetsMap(keys) {
  const unique = [...new Set((keys || []).filter(Boolean))];
  const missing = unique.filter((k) => !_assetUrls.has(k));
  if (missing.length > 0) {
    try {
      const loaded = await loadCovers(missing);
      for (const k of missing) {
        const blob = loaded.get(k);
        if (blob) {
          _assetUrls.set(k, URL.createObjectURL(blob));
        } else {
          // Кешируем отсутствие ассета, чтобы не опрашивать IndexedDB на каждом рендере для книг без фото корешка
          _assetUrls.set(k, '');
        }
      }
    } catch { /* ignore */ }
  }
  const out = new Map();
  for (const k of unique) {
    const u = _assetUrls.get(k);
    if (u) out.set(k, u);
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
    _spineAspectCache.delete(assetKey);
  }
  return ok;
}

export async function removeShelfAsset(assetKey) {
  const prev = _assetUrls.get(assetKey);
  if (prev) {
    try { URL.revokeObjectURL(prev); } catch {}
  }
  _assetUrls.set(assetKey, '');
  _spineAspectCache.delete(assetKey);
  return deleteCover(assetKey);
}

// ═══════════════════════════════════════════════
//  3. ПАЛИТРА КОРЕШКА, АДАПТИВНЫЙ АВТОР, НАЗВАНИЯ И РАЗМЕРЫ КНИГ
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

// Сохранено для обратной совместимости
export function formatAuthorTwoLines(author) {
  const clean = String(author || '').trim();
  if (!clean) return ['', ''];
  const firstAuthor = clean.split(/[,;]/)[0].trim();
  const words = firstAuthor.split(/\s+/).filter(Boolean);
  if (words.length === 1) return [words[0].slice(0, 14), ''];
  if (words.length === 2) return [words[0].slice(0, 14), words[1].slice(0, 14)];
  return [words.slice(0, -1).join(' ').slice(0, 14), words[words.length - 1].slice(0, 14)];
}

/**
 * Адаптивная многострочная вёрстка имени автора(ов) для верхней части корешка:
 *   — 1 слово → 1 строка с автоподбором размера шрифта под ширину корешка;
 *   — 2 слова → ровно 2 строки с автоподбором шрифта, чтобы имя и фамилия входили ПОЛНОСТЬЮ без «...»;
 *   — 3+ слов или несколько авторов («Андрей и Мария Круз», «Эрих Мария Ремарк», «Аркадий и Борис Стругацкие»)
 *     → 3–4 компактные строки (короткие союзы «и», «&», «де», «фон» склеиваются со следующим словом)
 *     с автоподбором шрифта под реальную ширину корешка.
 */
export function layoutSpineAuthor(rawAuthor, spineWidthPx = 34) {
  const clean = String(rawAuthor || '')
    .replace(/[,;/]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (!clean) return { lines: [], fontSizePx: 8 };

  const rawWords = clean.split(' ').filter(Boolean);
  if (rawWords.length === 1) {
    const availW = Math.max(18, spineWidthPx - 2);
    const fs = Math.min(9.2, Math.max(5.0, availW / Math.max(1, rawWords[0].length * 0.59)));
    return { lines: [rawWords[0]], fontSizePx: Math.round(fs * 10) / 10 };
  }

  if (rawWords.length === 2) {
    const maxLen = Math.max(rawWords[0].length, rawWords[1].length);
    const availW = Math.max(18, spineWidthPx - 2);
    const fs = Math.min(8.8, Math.max(5.0, availW / Math.max(1, maxLen * 0.59)));
    return { lines: [rawWords[0], rawWords[1]], fontSizePx: Math.round(fs * 10) / 10 };
  }

  // Для 3 и более слов / нескольких авторов: приклеиваем короткие предлоги/союзы (≤ 2 букв) к соседнему слову
  const merged = [];
  for (let i = 0; i < rawWords.length; i++) {
    const w = rawWords[i];
    if (w.length <= 2 && i + 1 < rawWords.length && (w.length + 1 + rawWords[i + 1].length) <= 11) {
      merged.push(`${w} ${rawWords[i + 1]}`);
      i++;
    } else {
      merged.push(w);
    }
  }

  let lines = merged;
  if (lines.length > 4) {
    lines = splitTokensIntoBalancedLines(lines, 3);
    if (lines.some((l) => l.length > 13) && merged.length >= 4) {
      // Раскладываем на 4 компактные строки
      const q = Math.ceil(merged.length / 4);
      lines = [
        merged.slice(0, q).join(' '),
        merged.slice(q, q * 2).join(' '),
        merged.slice(q * 2, q * 3).join(' '),
        merged.slice(q * 3).join(' '),
      ].filter(Boolean);
    }
  }

  const maxLen = Math.max(...lines.map((l) => l.length), 1);
  const availW = Math.max(18, spineWidthPx - 2);
  const maxCap = lines.length >= 4 ? 7.2 : lines.length === 3 ? 7.9 : 8.6;
  const fs = Math.min(maxCap, Math.max(4.8, availW / Math.max(1, maxLen * 0.58)));
  return { lines, fontSizePx: Math.round(fs * 10) / 10 };
}

function splitTokensIntoBalancedLines(tokens, lineCount) {
  if (lineCount <= 1 || tokens.length <= 1) return [tokens.join(' ')];
  if (lineCount === 2) {
    const fullLen = tokens.join(' ').length;
    const target = fullLen / 2;
    let acc = 0;
    let bestIdx = 1;
    let bestDiff = Infinity;
    for (let i = 1; i < tokens.length; i++) {
      acc += tokens[i - 1].length + (i > 1 ? 1 : 0);
      const diff = Math.abs(target - acc);
      if (diff < bestDiff) {
        bestDiff = diff;
        bestIdx = i;
      }
    }
    return [tokens.slice(0, bestIdx).join(' '), tokens.slice(bestIdx).join(' ')];
  }
  const fullLen = tokens.join(' ').length;
  const third = fullLen / 3;
  let bestI = 1;
  let bestJ = Math.max(2, tokens.length - 1);
  let bestScore = Infinity;
  for (let i = 1; i < tokens.length - 1; i++) {
    for (let j = i + 1; j < tokens.length; j++) {
      const l1 = tokens.slice(0, i).join(' ').length;
      const l2 = tokens.slice(i, j).join(' ').length;
      const l3 = tokens.slice(j).join(' ').length;
      const score = Math.abs(l1 - third) + Math.abs(l2 - third) + Math.abs(l3 - third);
      if (score < bestScore) {
        bestScore = score;
        bestI = i;
        bestJ = j;
      }
    }
  }
  return [
    tokens.slice(0, bestI).join(' '),
    tokens.slice(bestI, bestJ).join(' '),
    tokens.slice(bestJ).join(' '),
  ];
}

export function layoutSpineTitle(rawTitle) {
  const title = String(rawTitle || 'Без названия').trim().replace(/\s+/g, ' ') || 'Без названия';
  const len = title.length;
  if (len <= 10) {
    return { sizeClass: 'is-short', lines: [title] };
  }
  if (len <= 15) {
    return { sizeClass: 'is-medium', lines: [title] };
  }
  const words = title.split(' ').filter(Boolean);
  if (words.length <= 1) {
    const mid = Math.ceil(title.length / 2);
    return { sizeClass: 'is-long', lines: [title.slice(0, mid), title.slice(mid)] };
  }
  if (len <= 36 || words.length === 2) {
    return {
      sizeClass: len > 28 ? 'is-xlong' : 'is-long',
      lines: splitTokensIntoBalancedLines(words, 2),
    };
  }
  return {
    sizeClass: 'is-xlong',
    lines: splitTokensIntoBalancedLines(words, 3),
  };
}

/**
 * Компактные, реалистичные размеры корешков без раздувания 2-строчных книг:
 * минимальные боковые поля у текста позволяют 2-строчному названию аккуратно помещаться
 * на естественной ширине корешка (25–34 px).
 */
export function computeShelfBookDimensions(book, cfg, { lineCount = 1, hasCustomSpine = false, customSpineAspect = 0 } = {}) {
  const ov = cfg?.bookSizeOverrides?.[book?.id] || {};
  const globalScale = clampNum(cfg?.bookScale, 70, 145, 100) / 100;
  const bookHeightMul = ov.heightPct ? (ov.heightPct / 100) : 1;

  // Естественный «разнобой» высот (170..185 px по хешу id) НЕ применяется, если книга выровнена по абсолютной высоте (heightPx)
  const hHash = hashStr(String(book?.id || book?.title || '')) % 16;
  const baseHeight = ov.heightPx ? ov.heightPx : (170 + hHash);
  const height = Math.max(112, Math.min(300, Math.round(baseHeight * globalScale * bookHeightMul)));

  if (ov.widthPx) {
    return { width: ov.widthPx, height };
  }

  if (hasCustomSpine) {
    const ratio = (Number.isFinite(customSpineAspect) && customSpineAspect > 0.04)
      ? customSpineAspect
      : 0.20;
    const widthScale = clampNum(cfg?.spineWidthScale, 55, 165, 100) / 100;
    const width = Math.max(14, Math.min(116, Math.round(height * ratio * widthScale)));
    return { width, height };
  }

  const pages = Number(book?.pageCount) || 0;
  let baseWidth = pages > 0 ? Math.max(24, Math.min(50, Math.round(21 + pages / 26))) : 31;
  if (lineCount === 2) baseWidth = Math.max(26, baseWidth);
  if (lineCount >= 3) baseWidth = Math.max(31, baseWidth + 3);

  const widthScale = clampNum(cfg?.spineWidthScale, 55, 165, 100) / 100;
  const width = Math.max(16, Math.min(96, Math.round(baseWidth * widthScale)));
  return { width, height };
}

/**
 * Единая внутренняя разметка корешка — используется И на самой полке, И на 3D-грани летящей книги,
 * чтобы корешок в начале и в конце анимации был 100% идентичен корешку на полке!
 */
export function renderSpineInnerHtml(book, { spineUrl = '', spineWidth = 32, includeBookmark = true } = {}) {
  const isReading = includeBookmark && book?.status === 'reading';
  if (spineUrl) {
    return `
      <img class="shelf-spine-img" src="${escAttr(spineUrl)}" alt="${escAttr(book?.title || '')}" loading="lazy"/>
      ${isReading ? '<span class="shelf-bookmark-ribbon" aria-hidden="true"></span>' : ''}
    `;
  }
  const titleLayout = layoutSpineTitle(book?.title);
  const authorLayout = layoutSpineAuthor(book?.author, spineWidth);
  return `
    ${isReading ? '<span class="shelf-bookmark-ribbon" aria-hidden="true"></span>' : ''}
    <div class="shelf-spine-author" style="font-size:${authorLayout.fontSizePx}px">
      ${authorLayout.lines.map((ln) => `<span>${esc(ln)}</span>`).join('')}
    </div>
    <div class="shelf-spine-title ${titleLayout.sizeClass}">${titleLayout.lines.map((ln) => `<span class="shelf-spine-title-line">${esc(ln)}</span>`).join('')}</div>
    <div class="shelf-spine-num">${book?.seriesNumber ? esc(String(book.seriesNumber)) : ''}</div>
  `;
}

// ═══════════════════════════════════════════════
//  4. ПОСТРОЕНИЕ ПОЛОК (СВОИ, ПРИВЯЗАННЫЕ И УДАЛЯЕМЫЕ ПОЛКИ)
// ═══════════════════════════════════════════════
export function getBooksMatchingShelfLink(rawLink, books, collections = []) {
  const link = normalizeShelfLink(rawLink);
  if (!link) return [];
  const list = (books || []).filter((b) => b && b.id !== '__no_book__');
  const val = link.value;
  switch (link.type) {
    case 'series':
      return list.filter((b) => String(b.series || '').trim() === val);
    case 'collection': {
      const col = (collections || []).find((c) => c && (c.id === val || c.name === val));
      if (!col || !Array.isArray(col.bookIds)) return [];
      const set = new Set(col.bookIds);
      return list.filter((b) => set.has(b.id));
    }
    case 'tag':
      return list.filter((b) => Array.isArray(b.tags) && b.tags.includes(val));
    case 'genre':
      return list.filter((b) => String(b.genre || '').trim() === val);
    case 'author':
      return list.filter((b) => String(b.author || '').trim() === val);
    case 'status':
      return list.filter((b) => String(b.status || '') === val);
    case 'publisher':
      return list.filter((b) => String(b.publisher || '').trim() === val);
    default:
      return [];
  }
}

export function buildShelvesData(books, collections, rawConfig) {
  const cfg = ensureShelvesConfig(rawConfig);
  const libBooks = (books || []).filter((b) => b && b.id !== '__no_book__');
  const byId = new Map(libBooks.map((b) => [b.id, b]));
  const hiddenSet = new Set(cfg.hiddenShelves || []);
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
  } else if (cfg.grouping === 'tags') {
    const tagNames = [...new Set(libBooks.flatMap((b) => (Array.isArray(b.tags) ? b.tags.filter(Boolean) : [])))]
      .sort((a, b) => a.localeCompare(b, 'ru'));
    const usedIds = new Set();
    for (const tg of tagNames) {
      const tgBooks = libBooks.filter((b) => Array.isArray(b.tags) && b.tags.includes(tg) && !usedIds.has(b.id));
      tgBooks.forEach((b) => usedIds.add(b.id));
      rawShelves.push({
        id: `tag:${tg}`,
        defaultTitle: `Тег: ${tg}`,
        books: tgBooks,
      });
    }
    const rest = libBooks.filter((b) => !usedIds.has(b.id));
    if (rest.length > 0 || rawShelves.length === 0) {
      rawShelves.push({
        id: 'tag:__none__',
        defaultTitle: tagNames.length > 0 ? 'Без тегов' : 'Все книги',
        books: [...rest],
      });
    }
  } else if (cfg.grouping === 'genres') {
    const genres = [...new Set(libBooks.map((b) => String(b.genre || '').trim()).filter(Boolean))]
      .sort((a, b) => a.localeCompare(b, 'ru'));
    const usedIds = new Set();
    for (const gn of genres) {
      const gnBooks = libBooks.filter((b) => String(b.genre || '').trim() === gn);
      gnBooks.forEach((b) => usedIds.add(b.id));
      rawShelves.push({
        id: `genre:${gn}`,
        defaultTitle: `Жанр: ${gn}`,
        books: gnBooks,
      });
    }
    const rest = libBooks.filter((b) => !usedIds.has(b.id));
    if (rest.length > 0 || rawShelves.length === 0) {
      rawShelves.push({
        id: 'genre:__none__',
        defaultTitle: genres.length > 0 ? 'Без жанра' : 'Все книги',
        books: [...rest],
      });
    }
  } else {
    const placed = new Set();
    for (const ms of cfg.manualShelves) {
      const activeLink = normalizeShelfLink(ms.link || cfg.shelfOverrides[ms.id]?.link);
      const linkedBooks = activeLink ? getBooksMatchingShelfLink(activeLink, libBooks, collections) : [];
      const manualBooks = ms.bookIds.map((id) => byId.get(id)).filter(Boolean);
      const seen = new Set();
      const shelfBooks = [];
      for (const b of [...linkedBooks, ...manualBooks]) {
        if (!seen.has(b.id) && !placed.has(b.id)) {
          seen.add(b.id);
          placed.add(b.id);
          shelfBooks.push(b);
        }
      }
      rawShelves.push({
        id: ms.id,
        defaultTitle: ms.title,
        books: shelfBooks,
        isManual: true,
        link: activeLink,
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

  if (cfg.grouping !== 'manual') {
    for (const ex of cfg.extraShelves) {
      if (!rawShelves.some((s) => s.id === ex.id)) {
        rawShelves.push({
          id: ex.id,
          defaultTitle: ex.title,
          books: [],
          isExtra: true,
          link: normalizeShelfLink(ex.link || cfg.shelfOverrides[ex.id]?.link),
        });
      }
    }

    // Привязанные полки автоматически притягивают книги по своему правилу (серия, подборка, тег, жанр и т.д.)
    for (const s of rawShelves) {
      const activeLink = normalizeShelfLink(s.link || cfg.shelfOverrides[s.id]?.link);
      if (!activeLink) continue;
      s.link = activeLink;
      const matched = getBooksMatchingShelfLink(activeLink, libBooks, collections);
      for (const bookObj of matched) {
        const mappedTarget = cfg.bookShelfMap[bookObj.id];
        if (mappedTarget && mappedTarget !== s.id) continue;
        for (const other of rawShelves) {
          if (other.id !== s.id) {
            other.books = other.books.filter((b) => b.id !== bookObj.id);
          }
        }
        if (!s.books.some((b) => b.id === bookObj.id)) {
          s.books.push(bookObj);
        }
      }
    }
  }

  const resolveVisibleTarget = (startId) => {
    let cur = startId;
    const visited = new Set();
    while (cur && hiddenSet.has(cur) && cfg.hiddenShelfTargets?.[cur] && !visited.has(cur)) {
      visited.add(cur);
      cur = cfg.hiddenShelfTargets[cur];
    }
    return (cur && !hiddenSet.has(cur)) ? cur : '';
  };

  if (cfg.grouping !== 'manual' && Object.keys(cfg.bookShelfMap).length > 0) {
    const shelfById = new Map(rawShelves.map((s) => [s.id, s]));
    for (const [bookId, rawTargetId] of Object.entries(cfg.bookShelfMap)) {
      const targetShelfId = resolveVisibleTarget(rawTargetId);
      if (!targetShelfId) continue;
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

  // Перенаправляем книги со скрытых/удалённых авто-полок в назначенную пользователем полку и скрываем удалённые полки
  if (hiddenSet.size > 0) {
    const shelfById = new Map(rawShelves.map((s) => [s.id, s]));
    for (const s of rawShelves) {
      if (!hiddenSet.has(s.id) || s.books.length === 0) continue;
      const targetId = resolveVisibleTarget(s.id);
      const destShelf = targetId ? shelfById.get(targetId) : null;
      if (destShelf && destShelf.id !== s.id) {
        for (const b of s.books) {
          if (!destShelf.books.some((x) => x.id === b.id)) destShelf.books.push(b);
        }
        s.books = [];
      }
    }
  }

  const visibleShelves = rawShelves.filter((s) => !(hiddenSet.has(s.id) && s.books.length === 0));

  return visibleShelves.map((s) => {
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
    const align = ['left', 'center', 'right', 'space-around'].includes(ov.align) ? ov.align : 'left';
    const activeLink = normalizeShelfLink(s.link || ov.link);
    return {
      ...s,
      link: activeLink,
      title: (ov.title && ov.title.trim()) ? ov.title.trim() : s.defaultTitle,
      plaqueColor,
      plaqueTextColor,
      align,
      books: orderedBooks,
    };
  });
}

/**
 * Удаляет любую полку (свою, привязанную или автоматическую):
 * — если полка пустая, просто удаляет/скрывает её;
 * — если на полке есть книги, переносит их на выбранную целевую полку (или на создаваемую новую полку).
 */
export function applyDeleteShelfToConfig(rawCfg, shelf, { targetShelfId = '', createNewShelfTitle = '' } = {}) {
  const cfg = ensureShelvesConfig(rawCfg);
  if (!shelf || !shelf.id) return cfg;
  const delId = shelf.id;
  const movingBookIds = (shelf.books || []).map((b) => b.id).filter(Boolean);

  const nextManual = cfg.manualShelves.filter((s) => s.id !== delId).map((s) => ({ ...s, bookIds: [...s.bookIds] }));
  const nextExtra = cfg.extraShelves.filter((s) => s.id !== delId).map((s) => ({ ...s }));
  const nextMap = { ...cfg.bookShelfMap };
  const nextOverrides = { ...cfg.shelfOverrides };
  delete nextOverrides[delId];
  let nextHidden = [...cfg.hiddenShelves];
  const nextTargets = { ...cfg.hiddenShelfTargets };

  let finalTargetId = targetShelfId;
  if (finalTargetId === '__create_new__' || (!finalTargetId && movingBookIds.length > 0 && createNewShelfTitle)) {
    const newId = 'shelf_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 5);
    const title = String(createNewShelfTitle || '').trim() || 'Перенесённые книги';
    if (cfg.grouping === 'manual') {
      nextManual.push({ id: newId, title, bookIds: [...movingBookIds] });
    } else {
      nextExtra.push({ id: newId, title });
    }
    finalTargetId = newId;
  }

  if (finalTargetId && finalTargetId !== delId) {
    nextHidden = nextHidden.filter((id) => id !== finalTargetId);
    delete nextTargets[finalTargetId];
  }

  if (movingBookIds.length > 0 && finalTargetId && finalTargetId !== delId) {
    if (cfg.grouping === 'manual') {
      if (finalTargetId !== 'manual:__unassigned__') {
        const dest = nextManual.find((s) => s.id === finalTargetId);
        if (dest) {
          dest.bookIds = [...new Set([...dest.bookIds, ...movingBookIds])];
        }
      }
      if (!shelf.isManual) {
        if (!nextHidden.includes(delId)) nextHidden.push(delId);
        nextTargets[delId] = finalTargetId;
      }
    } else {
      for (const bid of movingBookIds) {
        nextMap[bid] = finalTargetId;
      }
      for (const [bid, sid] of Object.entries(nextMap)) {
        if (sid === delId) nextMap[bid] = finalTargetId;
      }
      if (!shelf.isExtra) {
        if (!nextHidden.includes(delId)) nextHidden.push(delId);
        nextTargets[delId] = finalTargetId;
      }
    }
  } else {
    for (const [bid, sid] of Object.entries(nextMap)) {
      if (sid === delId) delete nextMap[bid];
    }
    if (!shelf.isManual && !shelf.isExtra) {
      if (!nextHidden.includes(delId)) nextHidden.push(delId);
    }
  }

  const nextDecors = cfg.decors.map((d) => (
    d.shelfId === delId ? { ...d, shelfId: finalTargetId || '' } : d
  ));

  return ensureShelvesConfig({
    ...cfg,
    manualShelves: nextManual,
    extraShelves: nextExtra,
    bookShelfMap: nextMap,
    shelfOverrides: nextOverrides,
    hiddenShelves: nextHidden,
    hiddenShelfTargets: nextTargets,
    decors: nextDecors,
  });
}

// ═══════════════════════════════════════════════
//  5. SVG-ДЕКОР, ПРЕДУСТАНОВЛЕННЫЕ И СОБСТВЕННЫЕ ГИРЛЯНДЫ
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

function renderBuiltInLanternShapeHtml(shape, size, color, glowStyle) {
  const c = escAttr(color || '#ffe399');
  if (shape === 'star') {
    return `<span style="font-size:${Math.round(size)}px;line-height:1;color:${c};${glowStyle}">★</span>`;
  }
  if (shape === 'drop') {
    const w = Math.max(8, Math.round(size * 0.68));
    return `<span style="display:block;width:${w}px;height:${size}px;border-radius:45% 45% 52% 52%;background:radial-gradient(circle at 50% 40%,#fffbe6,${c});${glowStyle}"></span>`;
  }
  if (shape === 'bell') {
    return `<svg width="${size}" height="${size}" viewBox="0 0 24 24" style="${glowStyle}" aria-hidden="true">
      <path d="M12 3a6 6 0 0 0-6 6v4l-2 3h16l-2-3V9a6 6 0 0 0-6-6z" fill="${c}"/>
      <circle cx="12" cy="19" r="2.2" fill="#fff7d6"/>
    </svg>`;
  }
  return `<span style="display:block;width:${size}px;height:${size}px;border-radius:50%;background:radial-gradient(circle at 42% 38%,#fffef2,${c});${glowStyle}"></span>`;
}

export function renderCustomGarlandHtml(cg, assets, shelfId = '') {
  if (!cg) return '';
  if (Array.isArray(cg.shelfIds) && cg.shelfIds.length > 0 && shelfId && !cg.shelfIds.includes(shelfId)) {
    return '';
  }
  const assetUrl = cg.assetId ? (assets?.get(cg.assetId) || '') : '';
  const topPx = Number.isFinite(cg.offsetY) ? cg.offsetY : 16;

  if (cg.mode === 'strip') {
    if (!assetUrl) return '';
    const bgStyle = cg.repeatMode === 'repeat'
      ? `background-image:url('${escAttr(assetUrl)}');background-repeat:repeat-x;background-size:auto 100%;background-position:left top;`
      : `background-image:url('${escAttr(assetUrl)}');background-repeat:no-repeat;background-size:100% 100%;background-position:center top;`;
    return `
      <div class="shelf-garland shelf-garland-custom-strip" data-garland-id="${escAttr(cg.id)}"
           style="top:${topPx}px;height:${cg.size}px;${bgStyle}" aria-hidden="true"></div>
    `;
  }

  const count = Math.max(3, Math.min(28, Number(cg.count) || 12));
  const sag = Math.max(0, Math.min(28, Number(cg.sag) ?? 10));
  const size = Math.max(10, Math.min(76, Number(cg.size) || 22));
  const wireH = Math.max(38, Math.round(sag + size + 14));
  const archCount = Math.max(2, Math.min(6, Math.round(count / 4) || 3));
  const archSpan = 1000 / archCount;
  const yPin = 2.5;
  const glowCss = cg.glow
    ? (assetUrl
      ? `filter:drop-shadow(0 0 ${Math.max(4, Math.round(size * 0.32))}px ${cg.glowColor || '#ffd060'});`
      : `box-shadow:0 0 ${Math.max(6, Math.round(size * 0.45))}px 2px ${cg.glowColor || '#ffd060'};`)
    : '';

  const clones = [];
  for (let i = 0; i < count; i++) {
    const t = count === 1 ? 0.5 : (0.04 + (i / (count - 1)) * 0.92);
    const xSvg = t * 1000;
    const xPct = t * 100;
    const archIdx = Math.min(archCount - 1, Math.floor(xSvg / archSpan));
    const u = (xSvg - archIdx * archSpan) / archSpan;
    // Точная Y-координата квадратичной кривой Безье нити в точке xSvg
    const yWire = yPin + 4 * u * (1 - u) * sag;

    const inner = (assetUrl && cg.lanternShape === 'custom')
      ? `<img class="shelf-custom-lantern-img" src="${escAttr(assetUrl)}" alt="" style="height:${size}px;width:auto;${glowCss}"/>`
      : renderBuiltInLanternShapeHtml(cg.lanternShape, size, cg.lanternColor, glowCss);

    clones.push(`
      <span class="shelf-bulb shelf-custom-lantern" style="left:${xPct.toFixed(2)}%;top:${yWire.toFixed(2)}px">
        ${inner}
      </span>
    `);
  }

  let wireSvg = '';
  if (cg.showWire) {
    let d = `M0,${yPin.toFixed(1)}`;
    for (let k = 0; k < archCount; k++) {
      const x0 = k * archSpan;
      const x1 = (k + 1) * archSpan;
      const xc = (x0 + x1) / 2;
      const yc = yPin + 2 * sag;
      d += ` Q${xc.toFixed(1)},${yc.toFixed(1)} ${x1.toFixed(1)},${yPin.toFixed(1)}`;
    }
    const wireCol = escAttr(cg.wireColor || '#b9935e');
    wireSvg = `
      <svg class="shelf-garland-wire" viewBox="0 0 1000 ${wireH}" preserveAspectRatio="none" style="height:${wireH}px">
        <path d="${d}" fill="none" stroke="rgba(10,6,3,0.72)" stroke-width="2.6" vector-effect="non-scaling-stroke"/>
        <path d="${d}" fill="none" stroke="${wireCol}" stroke-opacity="0.9" stroke-width="1.5" vector-effect="non-scaling-stroke"/>
      </svg>
    `;
  }

  return `
    <div class="shelf-garland shelf-garland-custom-lanterns" data-garland-id="${escAttr(cg.id)}"
         style="top:${topPx}px;height:${wireH}px" aria-hidden="true">
      ${wireSvg}
      ${clones.join('')}
    </div>
  `;
}

/**
 * Рассчитывает непрерывную геометрию предустановленной гирлянды (0..1000 по ширине, 1:1 по высоте в px):
 * — явные квадратичные дуги Q вниз (без команды T, которая отражала контрольную точку вверх за пределы viewBox);
 * — каждый огонёк располагается строго на нити (yWire === B(u).y), крепясь по касательной своей верхней точкой.
 */
export function computeGarlandLayout(garlandId) {
  const viewH = 38;
  const archCount = 4;
  const archSpan = 1000 / archCount; // 250 единиц на дугу (0..250..500..750..1000)
  const yPin = 2.5;
  const sag = garlandId === 'edison' ? 9.0 : 11.0;

  let pathD = `M0,${yPin.toFixed(1)}`;
  for (let k = 0; k < archCount; k++) {
    const x0 = k * archSpan;
    const x1 = (k + 1) * archSpan;
    const xc = (x0 + x1) / 2;
    const yc = yPin + 2 * sag;
    pathD += ` Q${xc.toFixed(1)},${yc.toFixed(1)} ${x1.toFixed(1)},${yPin.toFixed(1)}`;
  }

  // Симметричные позиции огоньков вдоль каждой дуги нити
  const localSlots = garlandId === 'edison'
    ? [0.18, 0.50, 0.82]
    : [0.13, 0.38, 0.62, 0.87];

  const bulbs = [];
  const leaves = [];
  for (let k = 0; k < archCount; k++) {
    for (const u of localSlots) {
      const xSvg = k * archSpan + u * archSpan;
      const xPct = xSvg / 10;
      const yWire = yPin + 4 * u * (1 - u) * sag;
      // Угол касательной нити dy/dx для лёгкого естественного наклона листочков
      const slope = (4 * (1 - 2 * u) * sag) / 96;
      bulbs.push({ xSvg, xPct, yWire, u, slope });
    }
    if (garlandId === 'ivy') {
      for (const lu of [0.05, 0.26, 0.50, 0.74, 0.95]) {
        const lxSvg = k * archSpan + lu * archSpan;
        const lxPct = lxSvg / 10;
        const lyWire = yPin + 4 * lu * (1 - lu) * sag;
        const tiltDeg = Math.round(((lu < 0.5 ? 1 : -1) * 24));
        leaves.push({ xPct: lxPct, yWire: lyWire, tiltDeg });
      }
    }
  }

  return { viewH, archCount, archSpan, yPin, sag, pathD, bulbs, leaves };
}

export function renderGarlandHtml(garlandId, cfg = null, assets = null, shelfId = '') {
  if (!garlandId || garlandId === 'none') return '';
  if (garlandId.startsWith('custom:') && cfg && Array.isArray(cfg.customGarlands)) {
    const targetId = garlandId.slice('custom:'.length);
    const cg = cfg.customGarlands.find((g) => g.id === targetId);
    return renderCustomGarlandHtml(cg, assets, shelfId);
  }

  const layout = computeGarlandLayout(garlandId);
  const bulbsHtml = layout.bulbs.map((b) => {
    const posStyle = `left:${b.xPct.toFixed(2)}%;top:${b.yWire.toFixed(2)}px`;
    if (garlandId === 'edison') {
      return `<span class="shelf-bulb shelf-bulb-edison" data-wire-y="${b.yWire.toFixed(2)}" style="${posStyle}"></span>`;
    }
    if (garlandId === 'stars') {
      return `<span class="shelf-bulb shelf-bulb-star" data-wire-y="${b.yWire.toFixed(2)}" style="${posStyle}">✦</span>`;
    }
    if (garlandId === 'ivy') {
      return `<span class="shelf-bulb shelf-bulb-ivy" data-wire-y="${b.yWire.toFixed(2)}" style="${posStyle}"></span>`;
    }
    return `<span class="shelf-bulb shelf-bulb-warm" data-wire-y="${b.yWire.toFixed(2)}" style="${posStyle}"></span>`;
  }).join('');

  const leavesHtml = layout.leaves.map((lf) => (
    `<span class="shelf-ivy-leaf" style="left:${lf.xPct.toFixed(2)}%;top:${lf.yWire.toFixed(2)}px;--leaf-rot:${lf.tiltDeg}deg"></span>`
  )).join('');

  const mainStroke = garlandId === 'ivy'
    ? '#5a8f49'
    : garlandId === 'stars'
      ? 'rgba(224, 186, 112, 0.88)'
      : 'rgba(186, 148, 94, 0.86)';

  return `
    <div class="shelf-garland shelf-garland-${escAttr(garlandId)}" style="height:${layout.viewH}px" aria-hidden="true">
      <svg class="shelf-garland-wire" viewBox="0 0 1000 ${layout.viewH}" preserveAspectRatio="none" style="height:${layout.viewH}px">
        <path d="${layout.pathD}" fill="none" stroke="rgba(10, 6, 3, 0.78)" stroke-width="2.8" stroke-linecap="round" vector-effect="non-scaling-stroke"/>
        <path d="${layout.pathD}" fill="none" stroke="${mainStroke}" stroke-width="1.55" stroke-linecap="round" vector-effect="non-scaling-stroke"/>
      </svg>
      ${leavesHtml}
      ${bulbsHtml}
    </div>
  `;
}

// ═══════════════════════════════════════════════
//  6. РЕНДЕР ПОЛОК ОТ КРАЯ ДО КРАЯ ЭКРАНА
// ═══════════════════════════════════════════════
/**
 * Вычисляет коэффициент взгляда сверху (0..1) в зависимости от вертикального положения книг на экране:
 *   — 0.00 в верхней части экрана (взгляд прямо на уровне глаз: виден только корешок/обложка);
 *   — плавный переход 0 → 1 от верха к низу экрана;
 *   — 1.00 в нижней части экрана (взгляд немного сверху: помимо корешка виден верхний срез страниц и кант крышек).
 */
export function computeShelfPerspectiveFactor(bookTopY, viewportHeight = 800, topbarBottom = 56) {
  const vh = Math.max(320, Number(viewportHeight) || 800);
  const topBar = Math.max(0, Number(topbarBottom) || 56);
  const usableH = Math.max(220, vh - topBar);
  const eyeLevelY = topBar + usableH * 0.24;
  const bottomZoneY = topBar + usableH * 0.80;
  const raw = (bookTopY - eyeLevelY) / Math.max(120, bottomZoneY - eyeLevelY);
  const clamped = Math.max(0, Math.min(1, raw));
  return Math.round(clamped * 1000) / 1000;
}

function pickResponsiveShelfBackgroundUrl(assets) {
  const portraitUrl = assets.get('shelf_bg') || '';
  const landscapeUrl = assets.get('shelf_bg_landscape') || '';
  const isLandscape = typeof window !== 'undefined'
    && window.innerWidth > window.innerHeight
    && window.innerWidth >= 640;
  if (isLandscape) return landscapeUrl || portraitUrl;
  return portraitUrl || landscapeUrl;
}

export async function renderShelvesView(container, books, collections, settings, callbacks = {}) {
  const cfg = ensureShelvesConfig(settings?.shelves);
  const shelves = buildShelvesData(books, collections, cfg);

  const neededKeys = ['shelf_bg', 'shelf_bg_landscape', 'shelf_plank'];
  for (const d of cfg.decors) {
    if (d.customAssetId) neededKeys.push(d.customAssetId);
  }
  for (const g of cfg.customGarlands) {
    if (g.assetId) neededKeys.push(g.assetId);
  }
  for (const b of (books || [])) {
    if (b?.id) neededKeys.push(`spine_${b.id}`);
  }
  const assets = await loadShelfAssetsMap(neededKeys);

  const renderDecorItem = (d) => {
    const customUrl = d.customAssetId ? assets.get(d.customAssetId) : '';
    return `
      <div class="shelf-decor is-interactive-decor" data-decor-id="${escAttr(d.id)}"
           role="button" tabindex="0" title="Нажмите, чтобы изменить размер и расположение декора"
           aria-label="${escAttr(d.label || 'Декор')}" style="height:${d.size}px">
        ${customUrl
          ? `<img class="shelf-decor-img" src="${escAttr(customUrl)}" alt="${escAttr(d.label || 'Декор')}" style="height:${d.size}px"/>`
          : renderDecorSvg(d.type, d.size)}
      </div>
    `;
  };

  const renderShelfBook = (book, idx) => {
    const mode = cfg.bookDisplay[book.id] === 'cover' ? 'cover' : 'spine';
    const spineKey = `spine_${book.id}`;
    const spineUrl = assets.get(spineKey) || '';
    const palette = fallbackPaletteForBook(book);
    const titleLayout = layoutSpineTitle(book.title);
    const cachedAspect = spineUrl ? (_spineAspectCache.get(spineKey) || 0) : 0;
    const { width, height } = computeShelfBookDimensions(book, cfg, {
      lineCount: titleLayout.lines.length,
      hasCustomSpine: Boolean(spineUrl),
      customSpineAspect: cachedAspect,
    });
    const isReading = book.status === 'reading';
    const offsetPx = cfg.bookOffsets?.[book.id] || 0;
    const offsetStyle = offsetPx > 0 ? `margin-left:${offsetPx}px;` : '';
    const edgeColor = cfg.bookEdgeColors?.[book.id] || '#ebe1cf';

    if (mode === 'cover') {
      const coverSrc = safeUrl(book.coverUrl || book.cover || '');
      const faceH = Math.max(110, height - 8);
      const faceW = Math.round(faceH * 0.67);
      return `
        <div class="shelf-book shelf-book-face" data-book-id="${escAttr(book.id)}" data-idx="${idx}"
             data-book-offset="${offsetPx}"
             style="${offsetStyle}--book-w:${faceW}px;--book-h:${faceH}px;--edge-color:${escAttr(edgeColor)};--spine-bg-dark:${palette.bgDark}" role="button" tabindex="0"
             aria-label="${escAttr(book.title)}">
          <span class="shelf-book-top-edge is-face-edge" aria-hidden="true"></span>
          <div class="shelf-face-body">
            ${coverSrc
              ? `<img class="shelf-face-img" src="${esc(coverSrc)}" alt="${escAttr(book.title)}" loading="lazy" referrerpolicy="no-referrer" data-cover-fallback data-cover-title="${escAttr(book.title)}" data-cover-placeholder-class="shelf-face-img shelf-face-placeholder"/>`
              : coverPlaceholderHtml(book.title, 'shelf-face-img shelf-face-placeholder')}
          </div>
          ${isReading ? '<span class="shelf-bookmark-ribbon" aria-hidden="true"></span>' : ''}
        </div>
      `;
    }

    if (spineUrl) {
      const hasManualWidth = Boolean(cfg.bookSizeOverrides?.[book.id]?.widthPx);
      return `
        <div class="shelf-book shelf-book-spine has-custom-spine" data-book-id="${escAttr(book.id)}" data-idx="${idx}"
             data-book-offset="${offsetPx}" data-spine-key="${escAttr(spineKey)}" data-auto-spine-w="${hasManualWidth ? '0' : '1'}"
             style="${offsetStyle}--book-w:${width}px;--book-h:${height}px;--edge-color:${escAttr(edgeColor)};--spine-bg-dark:${palette.bgDark}" role="button" tabindex="0"
             aria-label="${escAttr(book.title)}">
          <span class="shelf-book-top-edge" aria-hidden="true"></span>
          <div class="shelf-spine-body has-custom-spine">
            ${renderSpineInnerHtml(book, { spineUrl, spineWidth: width })}
          </div>
        </div>
      `;
    }

    const coverSrc = safeUrl(book.coverUrl || book.cover || '');
    return `
      <div class="shelf-book shelf-book-spine" data-book-id="${escAttr(book.id)}" data-idx="${idx}"
           data-book-offset="${offsetPx}" data-cover-palette="${escAttr(coverSrc)}"
           style="${offsetStyle}--book-w:${width}px;--book-h:${height}px;--spine-bg:${palette.bg};--spine-bg-dark:${palette.bgDark};--spine-fg:${palette.fg};--edge-color:${escAttr(edgeColor)}"
           role="button" tabindex="0" aria-label="${escAttr(book.title)}">
        <span class="shelf-book-top-edge" aria-hidden="true"></span>
        <div class="shelf-spine-body">
          ${renderSpineInnerHtml(book, { spineUrl: '', spineWidth: width })}
        </div>
      </div>
    `;
  };

  const decorsByShelf = shelves.map(() => ({ left: [], center: [], right: [], after: new Map() }));
  for (const d of cfg.decors) {
    let targetIdx = shelves.findIndex((s) => s.id === d.shelfId);
    if (targetIdx < 0) {
      targetIdx = Math.min(Math.max(0, d.shelfIndex || 0), Math.max(0, shelves.length - 1));
    }
    const bucket = decorsByShelf[targetIdx];
    if (!bucket) continue;
    if (/^after:\d+$/.test(d.position)) {
      const slot = Math.max(0, parseInt(d.position.split(':')[1], 10) || 0);
      if (!bucket.after.has(slot)) bucket.after.set(slot, []);
      bucket.after.get(slot).push(d);
    } else {
      const pos = ['left', 'center', 'right'].includes(d.position) ? d.position : 'right';
      bucket[pos].push(d);
    }
  }

  // Запас высоты с учётом 68px верхнего headroom, чтобы увеличенный корешок никогда не обрезался!
  const rowMinHeight = Math.max(222, Math.round(184 * (cfg.bookScale / 100)) + 68);

  container.innerHTML = `
    <div class="shelves-stage shelves-bg-${escAttr(cfg.background)} ${_arrangeMode ? 'is-arrange-mode' : ''}">
      <div class="shelves-bg-sticky shelves-bg-fixed shelves-bg-${escAttr(cfg.background)}" aria-hidden="true"></div>
      <div class="shelves-content">
        <div class="shelves-manual-bar">
          <button type="button" id="shelf-any-add" class="btn-secondary btn-small" style="width:auto">
            ${icon('plus', 14)} Новая полка
          </button>
          <button type="button" id="shelf-arrange-toggle" class="btn-secondary btn-small ${_arrangeMode ? 'active' : ''}" style="width:auto">
            ↔ ${_arrangeMode ? 'Готово (расстановка)' : 'Расставить книги'}
          </button>
          <span class="text-small text-muted">
            ${_arrangeMode
              ? 'Перетаскивайте книги влево и вправо в любое свободное место полки'
              : 'Нажмите на табличку для настройки полки или на «↔ Расставить книги» для свободного размещения'}
          </span>
        </div>
        ${shelves.length === 0 ? `
          <div class="shelf-empty-hint text-center" style="padding:48px 18px">
            <div style="margin-bottom:10px">Все полки удалены. Создайте свою полку или привяжите её к серии, подборке, тегу или жанру.</div>
            <button type="button" id="shelf-empty-add-first" class="btn-primary" style="width:auto">
              ${icon('plus', 14)} Добавить полку
            </button>
          </div>
        ` : ''}
        ${shelves.map((shelf, sIdx) => {
          const bucket = decorsByShelf[sIdx] || { left: [], center: [], right: [], after: new Map() };
          const hasCustomOffsets = shelf.books.some((b) => (cfg.bookOffsets?.[b.id] || 0) > 0);
          let booksMarkup = '';
          if (shelf.books.length === 0) {
            booksMarkup = bucket.center.map(renderDecorItem).join('')
              + [...bucket.after.values()].flat().map(renderDecorItem).join('')
              + '<div class="shelf-empty-hint">Полка пуста — нажмите на табличку, чтобы добавить книги</div>';
          } else {
            const mid = Math.ceil(shelf.books.length / 2);
            const parts = [];
            shelf.books.forEach((b, i) => {
              if (i === mid && bucket.center.length > 0) {
                parts.push(bucket.center.map(renderDecorItem).join(''));
              }
              parts.push(renderShelfBook(b, i));
              const afterList = bucket.after.get(i + 1);
              if (afterList?.length) parts.push(afterList.map(renderDecorItem).join(''));
            });
            if (shelf.books.length < 2 && bucket.center.length > 0) {
              parts.push(bucket.center.map(renderDecorItem).join(''));
            }
            for (const [slot, list] of bucket.after.entries()) {
              if (slot > shelf.books.length) parts.push(list.map(renderDecorItem).join(''));
            }
            booksMarkup = parts.join('');
          }
          return `
            <section class="shelf-unit" data-shelf-id="${escAttr(shelf.id)}">
              ${(_arrangeMode && hasCustomOffsets) ? `
                <div class="shelf-arrange-reset-row">
                  <button type="button" class="btn-secondary btn-small" data-reset-shelf-offsets="${escAttr(shelf.id)}" style="width:auto;padding:2px 10px;font-size:.72rem">↺ Сдвинуть книги вместе</button>
                </div>
              ` : ''}
              <div class="shelf-row shelf-align-${escAttr(shelf.align)}" data-shelf-row="${escAttr(shelf.id)}" style="min-height:${rowMinHeight}px">
                ${bucket.left.map(renderDecorItem).join('')}
                ${booksMarkup}
                ${bucket.right.map(renderDecorItem).join('')}
              </div>
              <div class="shelf-plank shelf-plank-${escAttr(cfg.plankStyle)}" style="height:${cfg.plankHeight}px">
                ${renderGarlandHtml(cfg.garland, cfg, assets, shelf.id)}
                <button type="button" class="shelf-plaque is-editable"
                        data-plaque-shelf="${escAttr(shelf.id)}"
                        style="--plaque-bg:${escAttr(shelf.plaqueColor)};--plaque-fg:${escAttr(shelf.plaqueTextColor)}"
                        title="Настроить подпись, выравнивание, цвет таблички и книги на полке">
                  <span class="shelf-plaque-text">${esc(shelf.title)}</span>
                  <span class="shelf-plaque-count">${shelf.books.length}</span>
                </button>
              </div>
            </section>
          `;
        }).join('')}
      </div>
    </div>
  `;

  // Полноэкранный статичный фон от края до края
  const stageEl = container.querySelector('.shelves-stage');
  const bgFixedEl = container.querySelector('.shelves-bg-sticky');
  const applyResponsiveCustomBg = () => {
    const customBgUrl = pickResponsiveShelfBackgroundUrl(assets);
    if (cfg.background === 'custom' && customBgUrl) {
      if (bgFixedEl) {
        bgFixedEl.style.backgroundImage = `url("${customBgUrl}")`;
        bgFixedEl.style.backgroundSize = 'cover';
        bgFixedEl.style.backgroundPosition = 'center center';
      }
      if (stageEl) {
        stageEl.dataset.activeBgUrl = customBgUrl;
        stageEl.style.setProperty('--custom-shelf-bg', `url("${customBgUrl}")`);
      }
    }
  };
  applyResponsiveCustomBg();

  if (typeof window !== 'undefined' && cfg.background === 'custom') {
    if (container._shelfBgResizeHandler) {
      window.removeEventListener('resize', container._shelfBgResizeHandler);
    }
    container._shelfBgResizeHandler = () => {
      if (!stageEl?.isConnected) {
        window.removeEventListener('resize', container._shelfBgResizeHandler);
        return;
      }
      applyResponsiveCustomBg();
    };
    window.addEventListener('resize', container._shelfBgResizeHandler, { passive: true });
  }

  // Текстура досок от края до края
  const customPlankUrl = assets.get('shelf_plank');
  if (cfg.plankStyle === 'custom' && customPlankUrl) {
    container.querySelectorAll('.shelf-plank').forEach((pl) => {
      pl.style.backgroundImage = `url("${customPlankUrl}")`;
      if (cfg.plankTextureMode === 'repeat') {
        pl.style.backgroundSize = 'auto 100%';
        pl.style.backgroundRepeat = 'repeat-x';
      } else if (cfg.plankTextureMode === 'cover') {
        pl.style.backgroundSize = 'cover';
        pl.style.backgroundRepeat = 'no-repeat';
        pl.style.backgroundPosition = 'center center';
      } else {
        pl.style.backgroundSize = '100% 100%';
        pl.style.backgroundRepeat = 'no-repeat';
        pl.style.backgroundPosition = 'center center';
      }
    });
  }

  applyCoverFallback(container);

  const widthScale = clampNum(cfg.spineWidthScale, 55, 165, 100) / 100;
  container.querySelectorAll('.shelf-book-spine.has-custom-spine').forEach((bookEl) => {
    const img = bookEl.querySelector('img.shelf-spine-img');
    if (!img) return;
    const applyNaturalRatio = () => {
      if (!img.naturalWidth || !img.naturalHeight) return;
      const ratio = img.naturalWidth / img.naturalHeight;
      const spineKey = bookEl.dataset.spineKey;
      setCachedSpineAspect(spineKey, ratio);
      if (bookEl.dataset.autoSpineW === '1') {
        const curH = parseFloat(bookEl.style.getPropertyValue('--book-h')) || 174;
        const exactW = Math.max(14, Math.min(116, Math.round(curH * ratio * widthScale)));
        bookEl.style.setProperty('--book-w', `${exactW}px`);
        const row = bookEl.closest('.shelf-row');
        if (row && typeof row._refreshScrollability === 'function') row._refreshScrollability();
      }
    };
    if (img.complete && img.naturalWidth > 0) applyNaturalRatio();
    else img.addEventListener('load', applyNaturalRatio, { once: true });
  });

  // Палитры корешков из обложек: сначала мгновенно применяем кеш, остальные декодируем порциями (max 4), чтобы не тормозить первый кадр полок
  const pendingPalettes = [];
  container.querySelectorAll('.shelf-book-spine[data-cover-palette]').forEach((el) => {
    const src = el.dataset.coverPalette;
    if (!src) return;
    const cached = _paletteCache.get(src);
    if (cached) {
      el.style.setProperty('--spine-bg', cached.bg);
      el.style.setProperty('--spine-bg-dark', cached.bgDark);
      el.style.setProperty('--spine-fg', cached.fg);
    } else if (cached !== null) {
      pendingPalettes.push({ el, src });
    }
  });
  if (pendingPalettes.length > 0) {
    let cursor = 0;
    const CONCURRENCY = 4;
    const runNext = () => {
      if (cursor >= pendingPalettes.length) return;
      const { el, src } = pendingPalettes[cursor++];
      if (!el.isConnected) { runNext(); return; }
      extractCoverPalette(src).then((pal) => {
        if (!pal) {
          _paletteCache.set(src, null);
        } else if (el.isConnected) {
          el.style.setProperty('--spine-bg', pal.bg);
          el.style.setProperty('--spine-bg-dark', pal.bgDark);
          el.style.setProperty('--spine-fg', pal.fg);
        }
      }).finally(runNext);
    };
    const startBatch = () => {
      const count = Math.min(CONCURRENCY, pendingPalettes.length);
      for (let i = 0; i < count; i++) runNext();
    };
    if (typeof requestAnimationFrame === 'function') requestAnimationFrame(startBatch);
    else startBatch();
  }

  const openPlaqueEditor = (shelfObj) => {
    openShelfPlaqueAndBooksModal(shelfObj, shelves, callbacks?.allLibraryBooks || books, cfg, callbacks, collections);
  };

  container.querySelector('#shelf-any-add')?.addEventListener('click', () => openPlaqueEditor(null));
  container.querySelector('#shelf-empty-add-first')?.addEventListener('click', () => openPlaqueEditor(null));

  container.querySelector('#shelf-arrange-toggle')?.addEventListener('click', () => {
    _arrangeMode = !_arrangeMode;
    callbacks.onRerender?.();
  });

  container.querySelectorAll('[data-reset-shelf-offsets]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const sid = btn.dataset.resetShelfOffsets;
      const targetShelf = shelves.find((s) => s.id === sid);
      if (!targetShelf) return;
      const nextOffsets = { ...cfg.bookOffsets };
      targetShelf.books.forEach((b) => { delete nextOffsets[b.id]; });
      await callbacks.onUpdateConfig?.({ ...cfg, bookOffsets: nextOffsets });
      showToast('↺ Книги на полке сдвинуты вместе', 'info');
    });
  });

  container.querySelectorAll('[data-plaque-shelf]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const sid = btn.dataset.plaqueShelf;
      const shelfObj = shelves.find((s) => s.id === sid);
      if (shelfObj) openPlaqueEditor(shelfObj);
    });
  });

  container.querySelectorAll('.shelf-decor[data-decor-id]').forEach((decEl) => {
    const openEdit = (e) => {
      e.stopPropagation();
      const targetDecor = cfg.decors.find((d) => d.id === decEl.dataset.decorId);
      if (targetDecor) openDecorConfigModal(shelves, cfg, callbacks, targetDecor);
    };
    decEl.addEventListener('click', openEdit);
    makeCardKeyboardAccessible(decEl, { label: decEl.getAttribute('aria-label') || 'Декор' });
  });

  if (_arrangeMode) {
    bindFreeShelfArrangeInteraction(container, shelves, cfg, callbacks);
  } else {
    bindShelfInteraction(container, books, shelves, cfg, assets, callbacks);
  }

  bindShelfPerspectiveScroll(container);
}

/**
 * Динамически обновляет вертикальную перспективу книг (--view-above: 0..1) на каждой полке при прокрутке:
 *   — внизу экрана книги видны немного сверху (виден корешок + верхний срез страниц);
 *   — по мере пролистывания полки к верхней части экрана срез плавно сходит на нет и остаётся прямой вид только на корешок.
 */
export function updateShelvesPerspective(container) {
  if (!container) return;
  const units = container.querySelectorAll('.shelf-unit');
  if (!units.length) return;
  const vh = (typeof window !== 'undefined' && window.innerHeight > 0) ? window.innerHeight : 800;
  const topbarEl = typeof document !== 'undefined' ? document.querySelector('.topbar') : null;
  const topbarRect = topbarEl?.getBoundingClientRect?.();
  const topbarBottom = (topbarRect && topbarRect.height > 0) ? topbarRect.bottom : 56;

  // Пакетное чтение геометрии без чередования read/write (исключает forced reflow)
  const measured = [];
  units.forEach((unit, idx) => {
    const row = unit.querySelector('.shelf-row') || unit;
    const rect = row.getBoundingClientRect?.();
    let bookTopY;
    if (rect && (rect.height > 0 || rect.top !== 0 || rect.bottom !== 0)) {
      if (rect.bottom < -360 || rect.top > vh + 360) return;
      bookTopY = rect.top + 68;
    } else {
      bookTopY = topbarBottom + 150 + idx * 235;
    }
    const factor = computeShelfPerspectiveFactor(bookTopY, vh, topbarBottom);
    if (unit._lastViewAbove !== factor) {
      measured.push({ unit, factor });
    }
  });

  for (const { unit, factor } of measured) {
    unit._lastViewAbove = factor;
    unit.style.setProperty('--view-above', String(factor));
    unit.dataset.viewAbove = factor.toFixed(3);
  }
}

function bindShelfPerspectiveScroll(container) {
  updateShelvesPerspective(container);
  if (typeof window === 'undefined') return;

  if (container._shelfPerspectiveCleanup) {
    container._shelfPerspectiveCleanup();
    container._shelfPerspectiveCleanup = null;
  }

  let rafId = null;
  const scheduleUpdate = () => {
    if (!container.isConnected || !container.querySelector('.shelves-stage')) {
      if (container._shelfPerspectiveCleanup) container._shelfPerspectiveCleanup();
      return;
    }
    if (rafId !== null) return;
    if (typeof requestAnimationFrame === 'function') {
      rafId = requestAnimationFrame(() => {
        rafId = null;
        updateShelvesPerspective(container);
      });
    } else {
      updateShelvesPerspective(container);
    }
  };

  window.addEventListener('scroll', scheduleUpdate, { passive: true });
  window.addEventListener('resize', scheduleUpdate, { passive: true });
  container._shelfPerspectiveCleanup = () => {
    if (rafId !== null && typeof cancelAnimationFrame === 'function') {
      cancelAnimationFrame(rafId);
      rafId = null;
    }
    window.removeEventListener('scroll', scheduleUpdate);
    window.removeEventListener('resize', scheduleUpdate);
  };
}

// ═══════════════════════════════════════════════
//  7A. СВОБОДНАЯ ПЕРЕСТАНОВКА КНИГ НА ПОЛКЕ (ПЕРЕСКОК ЧЕРЕЗ СОСЕДЕЙ + РАСХОЖДЕНИЕ + БЕЗ МОРГАНИЯ)
// ═══════════════════════════════════════════════
function bindFreeShelfArrangeInteraction(container, shelves, cfg, callbacks) {
  container.querySelectorAll('.shelf-row').forEach((row) => {
    const shelfId = row.dataset.shelfRow || '';
    let dragState = null;

    const clearNeighborShifts = (booksList) => {
      booksList.forEach((el) => {
        el.style.removeProperty('--arrange-shift');
      });
    };

    row.addEventListener('pointerdown', (e) => {
      const bookEl = e.target.closest('.shelf-book');
      if (!bookEl) return;
      e.preventDefault();
      const allBooks = [...row.querySelectorAll('.shelf-book')];
      const origIdx = allBooks.indexOf(bookEl);
      if (origIdx < 0) return;

      const rowRect = row.getBoundingClientRect?.() || { left: 0, right: 360, width: 360 };
      const bookRect = bookEl.getBoundingClientRect?.() || { left: origIdx * 34, width: 32 };
      const dragW = bookRect.width || parseFloat(bookEl.style.getPropertyValue('--book-w')) || 32;
      const startCenterX = (bookRect.width > 0)
        ? (bookRect.left + bookRect.width / 2)
        : (origIdx * (dragW + 1) + dragW / 2);

      const others = allBooks
        .filter((el) => el !== bookEl)
        .map((el, i) => {
          const r = el.getBoundingClientRect?.() || { left: 0, right: 0, width: 0 };
          const w = r.width || parseFloat(el.style.getPropertyValue('--book-w')) || 32;
          const origOtherIdx = i >= origIdx ? i + 1 : i;
          const left = r.width > 0 ? r.left : (origOtherIdx * (w + 1));
          return { el, w, left, right: left + w, midX: left + w / 2 };
        });

      dragState = {
        pointerId: e.pointerId,
        bookEl,
        bookId: bookEl.dataset.bookId,
        allBooks,
        others,
        origIdx,
        targetSlot: origIdx,
        dragW,
        startClientX: e.clientX,
        startCenterX,
        lastDx: 0,
        rowRect,
      };
      row.classList.add('is-arranging-row');
      bookEl.classList.add('is-arranging-book');
      try { bookEl.setPointerCapture?.(e.pointerId); } catch { /* ignore */ }
    });

    row.addEventListener('pointermove', (e) => {
      if (!dragState || dragState.pointerId !== e.pointerId) return;
      const dx = Math.round(e.clientX - dragState.startClientX);
      dragState.lastDx = dx;
      dragState.bookEl.style.setProperty('--arrange-drag-x', `${dx}px`);

      const curCenterX = dragState.startCenterX + dx;
      let targetSlot = 0;
      for (let i = 0; i < dragState.others.length; i++) {
        if (curCenterX > dragState.others[i].midX) {
          targetSlot = i + 1;
        }
      }
      dragState.targetSlot = targetSlot;

      const step = dragState.dragW + 1;
      const spread = 8; // соседние книги слегка расходятся в стороны, освобождая место под книгу
      dragState.others.forEach((item, i) => {
        let shift = 0;
        if (targetSlot > dragState.origIdx && i >= dragState.origIdx && i < targetSlot) {
          shift -= step;
        } else if (targetSlot < dragState.origIdx && i >= targetSlot && i < dragState.origIdx) {
          shift += step;
        }
        if (i === targetSlot - 1) shift -= spread;
        if (i === targetSlot) shift += spread;
        item.el.style.setProperty('--arrange-shift', shift !== 0 ? `${shift}px` : '0px');
      });
    });

    const finishDrag = async (e) => {
      if (!dragState || dragState.pointerId !== e.pointerId) return;
      const st = dragState;
      dragState = null;

      row.classList.remove('is-arranging-row');
      st.bookEl.classList.remove('is-arranging-book');
      st.bookEl.style.removeProperty('--arrange-drag-x');
      clearNeighborShifts(st.allBooks);
      try { st.bookEl.releasePointerCapture?.(e.pointerId); } catch { /* ignore */ }

      const movedOrder = st.targetSlot !== st.origIdx;
      const significantMove = Math.abs(st.lastDx) > 6;
      if (!movedOrder && !significantMove) return;

      // Переставляем DOM-элемент прямо на месте (in-place) без перерисовки всего экрана — ноль моргания!
      const refNode = st.others[st.targetSlot]?.el || null;
      if (refNode) {
        row.insertBefore(st.bookEl, refNode);
      } else if (st.others.length > 0) {
        const lastOther = st.others[st.others.length - 1].el;
        lastOther.after(st.bookEl);
      }

      // Вычисляем свободный отступ (если книгу поставили на свободное пространство неполной полки)
      const prevNeighbor = st.targetSlot > 0 ? st.others[st.targetSlot - 1] : null;
      const curLeftEdge = (st.startCenterX - st.dragW / 2) + st.lastDx;
      let freeGap = 0;
      if (!movedOrder) {
        const prevStartOffset = parseInt(st.bookEl.style.marginLeft, 10) || Number(cfg.bookOffsets?.[st.bookId] || 0);
        freeGap = Math.max(0, Math.min(600, prevStartOffset + st.lastDx));
      } else if (prevNeighbor) {
        const rawGap = Math.round(curLeftEdge - prevNeighbor.right);
        freeGap = rawGap > 14 ? Math.min(480, rawGap) : 0;
      } else if (st.rowRect.width > 0) {
        const rawGap = Math.round(curLeftEdge - (st.rowRect.left + 24));
        freeGap = rawGap > 14 ? Math.min(480, rawGap) : 0;
      }
      st.bookEl.style.marginLeft = freeGap > 0 ? `${freeGap}px` : '';
      st.bookEl.dataset.bookOffset = String(freeGap);

      const newOrderIds = [...row.querySelectorAll('.shelf-book')].map((el) => el.dataset.bookId).filter(Boolean);
      const nextOffsets = { ...cfg.bookOffsets };
      if (freeGap > 0) nextOffsets[st.bookId] = freeGap;
      else delete nextOffsets[st.bookId];

      const nextOverrides = {
        ...cfg.shelfOverrides,
        [shelfId]: {
          ...(cfg.shelfOverrides[shelfId] || {}),
          bookOrder: newOrderIds,
        },
      };

      const nextCfg = {
        ...cfg,
        bookOffsets: nextOffsets,
        shelfOverrides: nextOverrides,
      };
      if (cfg.grouping === 'manual') {
        nextCfg.manualShelves = cfg.manualShelves.map((ms) => (
          ms.id === shelfId ? { ...ms, bookIds: newOrderIds } : ms
        ));
      }

      // Обновляем локальный cfg in-place и сохраняем тихо без полного перерендера экрана
      cfg.bookOffsets = nextOffsets;
      cfg.shelfOverrides = nextOverrides;
      if (nextCfg.manualShelves) cfg.manualShelves = nextCfg.manualShelves;

      if (typeof callbacks.onSaveConfigSilent === 'function') {
        await callbacks.onSaveConfigSilent(nextCfg);
      } else {
        await callbacks.onUpdateConfig?.(nextCfg);
      }
    };

    row.addEventListener('pointerup', finishDrag);
    row.addEventListener('pointercancel', finishDrag);
  });
}

// ═══════════════════════════════════════════════
//  7B. ТАКТИЛЬНАЯ ВОЛНА ПО КОРЕШКАМ + УМНАЯ ПРОКРУТКА У КРАЯ
// ═══════════════════════════════════════════════
export function measureRowOverflow(row) {
  if (!row) return false;
  const cw = row.clientWidth || 0;
  if (cw <= 0) return false;
  const children = [...row.children];
  if (children.length === 0) return false;
  const gap = 1; // книги стоят плотно друг к другу (1px)
  const padX = 48; // padding: 68px 24px 0
  let contentW = padX;
  for (let i = 0; i < children.length; i++) {
    const ch = children[i];
    const w = ch.offsetWidth || parseFloat(ch.style?.getPropertyValue('--book-w')) || 0;
    const ml = parseFloat(ch.style?.marginLeft) || Number(ch.dataset?.bookOffset || 0) || 0;
    contentW += w + ml + (i > 0 ? gap : 0);
  }
  return contentW > cw + 3;
}

function bindShelfInteraction(container, books, shelves, cfg, assets, callbacks) {
  const byId = new Map((books || []).map((b) => [b.id, b]));
  let activeRow = null;
  let focusedEl = null;
  let pointerId = null;
  let startX = 0;
  let startY = 0;
  let lastClientX = 0;
  let movedVertically = false;
  let capturedHorizontal = false;
  let autoScrollRaf = null;
  let lastOpenTs = 0;

  const stopAutoScroll = () => {
    if (autoScrollRaf) {
      cancelAnimationFrame(autoScrollRaf);
      autoScrollRaf = null;
    }
  };

  const refreshAllRowsScrollability = () => {
    container.querySelectorAll('.shelf-row').forEach((row) => {
      const canScroll = measureRowOverflow(row);
      row.classList.toggle('is-scrollable', canScroll);
      if (!canScroll && row.scrollLeft !== 0) row.scrollLeft = 0;
    });
  };

  const clearRowFocus = (row) => {
    stopAutoScroll();
    if (!row) return;
    row.classList.remove('is-scrubbing');
    row.closest('.shelf-unit')?.classList.remove('is-active-unit');
    row.querySelectorAll('.shelf-book').forEach((el) => {
      el.classList.remove('is-focused');
      el.style.removeProperty('--shelf-shift');
      el.style.removeProperty('--book-lift');
      el.style.removeProperty('--book-scale');
    });
  };

  const applySmoothWave = (row, clientX) => {
    if (!row) return;
    if (activeRow && activeRow !== row) clearRowFocus(activeRow);
    activeRow = row;
    row.classList.add('is-scrubbing');
    row.closest('.shelf-unit')?.classList.add('is-active-unit');

    const items = [...row.querySelectorAll('.shelf-book')];
    if (items.length === 0) return;

    let bestBook = null;
    let bestWeight = -1;
    const sigma = 40;

    const centers = items.map((el) => {
      const r = el.getBoundingClientRect();
      const curShift = parseFloat(el.style.getPropertyValue('--shelf-shift')) || 0;
      return (r.left - curShift) + r.width / 2;
    });

    items.forEach((el, i) => {
      const hasRealLayout = centers[i] !== 0 || items.length === 1;
      let dx;
      if (hasRealLayout && Number.isFinite(clientX)) {
        dx = centers[i] - clientX;
      } else {
        const targetIdx = focusedEl ? items.indexOf(focusedEl) : 0;
        dx = (i - targetIdx) * 34;
      }

      const w = Math.exp(-(dx * dx) / (2 * sigma * sigma));
      if (w > bestWeight) {
        bestWeight = w;
        bestBook = el;
      }

      const scale = (1 + 0.14 * w).toFixed(4);
      const lift = (-13 * w).toFixed(2);
      const sign = dx === 0 ? 0 : (dx < 0 ? -1 : 1);
      const shiftVal = sign * 11.5 * (1 - w) * Math.exp(-Math.abs(dx) / 130);
      const shiftPx = Math.abs(shiftVal) < 0.3 ? 0 : Math.round(shiftVal * 10) / 10;

      el.style.setProperty('--book-scale', scale);
      el.style.setProperty('--book-lift', `${lift}px`);
      el.style.setProperty('--shelf-shift', `${shiftPx}px`);
    });

    items.forEach((el) => el.classList.toggle('is-focused', el === bestBook));
    focusedEl = bestBook;
  };

  const computeEdgeSpeed = (row) => {
    if (!row || pointerId === null || !row.classList.contains('is-scrollable')) return 0;
    const rect = row.getBoundingClientRect();
    if (!rect.width) return 0;
    const maxScroll = Math.max(0, row.scrollWidth - row.clientWidth);
    if (maxScroll <= 2) return 0;

    const edgeZone = Math.min(72, rect.width * 0.20);
    if (lastClientX > rect.right - edgeZone && row.scrollLeft < maxScroll - 1) {
      const ratio = Math.min(1, (lastClientX - (rect.right - edgeZone)) / Math.max(1, edgeZone));
      return 2.2 + ratio * 6.2;
    }
    if (lastClientX < rect.left + edgeZone && row.scrollLeft > 1) {
      const ratio = Math.min(1, ((rect.left + edgeZone) - lastClientX) / Math.max(1, edgeZone));
      return -(2.2 + ratio * 6.2);
    }
    return 0;
  };

  const updateEdgeAutoScroll = (row) => {
    const speed = computeEdgeSpeed(row);
    if (speed === 0) {
      stopAutoScroll();
      return;
    }
    if (!autoScrollRaf) {
      const tick = () => {
        if (!activeRow || pointerId === null) { autoScrollRaf = null; return; }
        const sp = computeEdgeSpeed(activeRow);
        if (sp !== 0) {
          const prevScroll = activeRow.scrollLeft;
          activeRow.scrollLeft += sp;
          if (activeRow.scrollLeft !== prevScroll) {
            applySmoothWave(activeRow, lastClientX);
            autoScrollRaf = requestAnimationFrame(tick);
            return;
          }
        }
        autoScrollRaf = null;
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
    openBookFlipPreview(book, shelves, cfg, assets, callbacks, originRect, bookEl);
  };

  container.querySelectorAll('.shelf-row').forEach((row) => {
    row._refreshScrollability = () => {
      const canScroll = measureRowOverflow(row);
      row.classList.toggle('is-scrollable', canScroll);
      if (!canScroll && row.scrollLeft !== 0) row.scrollLeft = 0;
    };
    row._refreshScrollability();

    row.addEventListener('pointerdown', (e) => {
      if (e.target.closest('.shelf-decor')) return;
      const bookEl = e.target.closest('.shelf-book');
      if (!bookEl) return;
      row._refreshScrollability();
      pointerId = e.pointerId;
      startX = e.clientX;
      startY = e.clientY;
      lastClientX = e.clientX;
      movedVertically = false;
      capturedHorizontal = false;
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
      const dx = e.clientX - startX;
      const dy = e.clientY - startY;

      if (!capturedHorizontal && Math.abs(dy) > 26 && Math.abs(dy) > Math.abs(dx)) {
        movedVertically = true;
        clearRowFocus(row);
        focusedEl = null;
        return;
      }
      if (!capturedHorizontal && Math.abs(dx) > 7 && Math.abs(dx) >= Math.abs(dy)) {
        capturedHorizontal = true;
        try { row.setPointerCapture?.(e.pointerId); } catch { /* ignore */ }
      }
      if (movedVertically) return;

      applySmoothWave(row, e.clientX);
      updateEdgeAutoScroll(row);
    });

    const onEnd = (e) => {
      if (pointerId !== e.pointerId) return;
      const picked = !movedVertically ? focusedEl : null;
      if (capturedHorizontal) {
        try { row.releasePointerCapture?.(e.pointerId); } catch { /* ignore */ }
      }
      pointerId = null;
      capturedHorizontal = false;
      clearRowFocus(row);
      focusedEl = null;
      if (picked && picked.closest('.shelf-row') === row) {
        openTargetBook(picked);
      }
    };
    row.addEventListener('pointerup', onEnd);
    row.addEventListener('pointercancel', (e) => {
      if (capturedHorizontal) {
        try { row.releasePointerCapture?.(e.pointerId); } catch { /* ignore */ }
      }
      pointerId = null;
      capturedHorizontal = false;
      clearRowFocus(row);
      focusedEl = null;
    });
    row.addEventListener('mouseleave', () => {
      if (pointerId === null) clearRowFocus(row);
    });

    row.addEventListener('wheel', (e) => {
      if (!row.classList.contains('is-scrollable')) return;
      if (Math.abs(e.deltaX) > Math.abs(e.deltaY) || e.shiftKey) {
        e.preventDefault();
        row.scrollLeft += (e.deltaX || e.deltaY);
      }
    }, { passive: false });
  });

  if (typeof requestAnimationFrame === 'function') {
    requestAnimationFrame(refreshAllRowsScrollability);
  }

  container.querySelectorAll('.shelf-book').forEach((card) => {
    card.addEventListener('click', () => openTargetBook(card));
    makeCardKeyboardAccessible(card, { label: card.getAttribute('aria-label') || 'Книга' });
  });
}

// ═══════════════════════════════════════════════
//  8. АНАТОМИЧЕСКАЯ 3D-КНИГА СО СРЕЗОМ СТРАНИЦ + ОБРАТНАЯ АНИМАЦИЯ НА ПОЛКУ
// ═══════════════════════════════════════════════
export function openBookShelfSizeModal(book, cfg, callbacks, currentShelf = null) {
  const curOv = cfg.bookSizeOverrides?.[book.id] || {};
  let heightPct = curOv.heightPct || 100;
  let heightPx = curOv.heightPx || 0;      // абсолютная (выровненная) высота при масштабе 100%
  let heightTouched = false;                // пользователь двигал ползунок высоты
  let widthPx = curOv.widthPx || 0;
  const shelfBooks = Array.isArray(currentShelf?.books) ? currentShelf.books : [];
  const globalScale = clampNum(cfg.bookScale, 70, 145, 100) / 100;

  // Высота этой книги (px на экране) с учётом положения ползунка — эталон для выравнивания остальных
  const currentBookHeightPx = () => {
    const entry = { ...(cfg.bookSizeOverrides?.[book.id] || {}) };
    if (heightTouched || !heightPx) {
      delete entry.heightPx;
      if (heightPct !== 100) entry.heightPct = heightPct; else delete entry.heightPct;
    }
    return computeShelfBookDimensions(book, {
      ...cfg,
      bookSizeOverrides: { ...cfg.bookSizeOverrides, [book.id]: entry },
    }).height;
  };

  const overlay = document.createElement('div');
  overlay.className = 'overlay';
  overlay.setAttribute('role', 'dialog');
  overlay.setAttribute('aria-modal', 'true');

  overlay.innerHTML = `
    <div class="overlay-panel" style="width:min(94vw,440px)">
      <div class="overlay-header">
        <h2>${icon('layers', 16)} Размер и толщина книги</h2>
        <button type="button" class="icon-btn bsz-close">${icon('close', 16)}</button>
      </div>
      <div class="overlay-body">
        <div class="text-small text-muted mb-12">Настройка габаритов книги «${esc(book.title)}» на полке:</div>
        <div class="form-group">
          <label>Высота книги: <strong id="bsz-h-val"></strong></label>
          <input type="range" id="bsz-h" min="70" max="140" step="2" value="${heightPct}"/>
          ${shelfBooks.length > 1 ? `
            <button type="button" id="bsz-match-shelf-height" class="btn-secondary btn-small mt-8" style="width:100%"></button>
            <div class="text-small text-muted mt-8">Все книги на полке получат точно такую же высоту в пикселях, как у этой книги (проценты у разных книг дают разную высоту, поэтому выравнивание идёт по абсолютному размеру).</div>
          ` : ''}
        </div>
        <div class="form-group">
          <label>Толщина корешка: <strong id="bsz-w-val">${widthPx > 0 ? `${widthPx} px` : 'Авто (по фото корешка / стр.)'}</strong></label>
          <input type="range" id="bsz-w" min="14" max="100" step="1" value="${widthPx || 32}"/>
          <label class="ai-proxy-check mt-8" style="margin-bottom:0">
            <input type="checkbox" id="bsz-w-auto" ${widthPx === 0 ? 'checked' : ''}/>
            <span>Автоматическая толщина (по пропорциям фото корешка или количеству страниц)</span>
          </label>
        </div>
        <div class="flex gap-8 mt-12">
          <button type="button" id="bsz-reset" class="btn-secondary" style="width:auto">Сбросить</button>
          <button type="button" id="bsz-save" class="btn-primary" style="flex:1">${icon('check', 15)} Сохранить</button>
        </div>
      </div>
    </div>
  `;
  document.body.appendChild(overlay);
  const close = () => { overlay.remove(); untrackOverlay(overlay); };
  trackOverlay(overlay, { onClose: close });

  const hInp = overlay.querySelector('#bsz-h');
  const hVal = overlay.querySelector('#bsz-h-val');
  const matchShelfBtn = overlay.querySelector('#bsz-match-shelf-height');
  const wInp = overlay.querySelector('#bsz-w');
  const wVal = overlay.querySelector('#bsz-w-val');
  const wAuto = overlay.querySelector('#bsz-w-auto');

  const syncUi = () => {
    heightPct = Number(hInp.value) || 100;
    const shownPx = currentBookHeightPx();
    hVal.textContent = (!heightTouched && heightPx > 0)
      ? `выровнена · ${shownPx} px`
      : `${heightPct}% · ${shownPx} px`;
    if (matchShelfBtn) {
      matchShelfBtn.textContent = `📐 Выровнять все книги на полке по высоте этой книги (${shownPx} px)`;
    }
    wInp.disabled = wAuto.checked;
    if (wAuto.checked) {
      widthPx = 0;
      wVal.textContent = 'Авто (по фото корешка / стр.)';
    } else {
      widthPx = Number(wInp.value) || 32;
      wVal.textContent = `${widthPx} px`;
    }
  };
  syncUi();

  hInp.addEventListener('input', () => {
    heightTouched = true;
    heightPx = 0;
    syncUi();
  });
  wInp.addEventListener('input', syncUi);
  wAuto.addEventListener('change', syncUi);
  overlay.querySelector('.bsz-close').addEventListener('click', close);

  matchShelfBtn?.addEventListener('click', async () => {
    // Эталонная высота этой книги (px) → базовое значение без глобального масштаба
    const targetPx = currentBookHeightPx();
    const baseHeightPx = Math.round(clampNum(targetPx / globalScale, 90, 300, 175));
    const nextOverrides = { ...cfg.bookSizeOverrides };
    for (const b of shelfBooks) {
      const nextEntry = { ...(nextOverrides[b.id] || {}) };
      nextEntry.heightPx = baseHeightPx;
      delete nextEntry.heightPct;
      if (b.id === book.id) {
        if (widthPx > 0) nextEntry.widthPx = widthPx;
        else delete nextEntry.widthPx;
      }
      nextOverrides[b.id] = nextEntry;
    }
    await callbacks.onUpdateConfig?.({ ...cfg, bookSizeOverrides: nextOverrides });
    close();
    showToast(`📐 Все книги на полке (${shelfBooks.length} шт.) выровнены по высоте ${targetPx} px`, 'success');
  });

  overlay.querySelector('#bsz-reset').addEventListener('click', async () => {
    const nextOverrides = { ...cfg.bookSizeOverrides };
    delete nextOverrides[book.id];
    await callbacks.onUpdateConfig?.({ ...cfg, bookSizeOverrides: nextOverrides });
    close();
    showToast('↺ Размер книги сброшен к стандартному', 'info');
  });

  overlay.querySelector('#bsz-save').addEventListener('click', async () => {
    const nextOverrides = { ...cfg.bookSizeOverrides };
    const keepAlignedPx = !heightTouched && heightPx > 0;
    if (!keepAlignedPx && heightPct === 100 && widthPx === 0) {
      delete nextOverrides[book.id];
    } else {
      nextOverrides[book.id] = {
        ...(keepAlignedPx ? { heightPx } : (heightPct !== 100 ? { heightPct } : {})),
        ...(widthPx > 0 ? { widthPx } : {}),
      };
    }
    await callbacks.onUpdateConfig?.({ ...cfg, bookSizeOverrides: nextOverrides });
    close();
    showToast('✅ Размер книги на полке обновлён', 'success');
  });
}

/**
 * Полноценный 3D-макет физической книги:
 *   — 100% идентичный корешок с полки (масштабируемый векторный клон с автором, названием, серией и цветами);
 *   — Увеличенная фаза показа корешка при вылете с полки;
 *   — Скруглённый переплётный шарнир между корешком и обложкой (без острого угла коробки 90°);
 *   — Объёмный блок страниц (верхний, боковой и нижний срез под корешком и обложкой) с живым выбором цвета среза;
 *   — Для книг обложкой вперёд — плавный вылет и возврат на полку БЕЗ поворота на 90°;
 *   — При закрытии — обратная анимация: интерфейс исчезает, а книга улетает обратно на своё место на полке!
 */
export function openBookFlipPreview(book, shelves, cfg, assets, callbacks = {}, originRect = null, sourceBookEl = null) {
  const overlay = document.createElement('div');
  overlay.className = 'overlay shelf-flip-overlay is-backdrop-entering';
  overlay.setAttribute('role', 'dialog');
  overlay.setAttribute('aria-modal', 'true');
  overlay.setAttribute('aria-label', book.title || 'Книга');

  const coverSrc = safeUrl(book.coverUrl || book.cover || '');
  const spineKey = `spine_${book.id}`;
  const spineUrl = assets?.get(spineKey) || '';
  const currentMode = cfg.bookDisplay[book.id] === 'cover' ? 'cover' : 'spine';
  const isFaceOutOnShelf = currentMode === 'cover';
  const hasSpineImg = Boolean(spineUrl);
  const st = BOOK_STATUSES[book.status] || BOOK_STATUSES.wishlist;

  // Считываем точные живые цвета корешка прямо с элемента книги на полке (100% совпадение!)
  const fallbackPal = _paletteCache.get(coverSrc) || fallbackPaletteForBook(book);
  const liveBg = sourceBookEl?.style?.getPropertyValue('--spine-bg')?.trim() || fallbackPal.bg;
  const liveBgDark = sourceBookEl?.style?.getPropertyValue('--spine-bg-dark')?.trim() || fallbackPal.bgDark;
  const liveFg = sourceBookEl?.style?.getPropertyValue('--spine-fg')?.trim() || fallbackPal.fg;

  const titleLayout = layoutSpineTitle(book.title);
  const shelfDims = computeShelfBookDimensions(book, cfg, {
    lineCount: titleLayout.lines.length,
    hasCustomSpine: hasSpineImg,
    customSpineAspect: _spineAspectCache.get(spineKey) || 0,
  });
  const actualShelfW = Math.round(parseFloat(sourceBookEl?.style?.getPropertyValue('--book-w')) || shelfDims.width);
  const actualShelfH = Math.round(parseFloat(sourceBookEl?.style?.getPropertyValue('--book-h')) || shelfDims.height);

  // Реальная толщина 3D-книги пропорциональна корешку на полке (при высоте 3D-макета 324px)
  const book3dW = 216;
  const book3dH = 324;
  const spine3dW = Math.max(26, Math.min(72, Math.round(book3dH * (actualShelfW / Math.max(100, actualShelfH)))));
  const spineScaleX = (spine3dW / Math.max(12, actualShelfW)).toFixed(4);
  const spineScaleY = (book3dH / Math.max(100, actualShelfH)).toFixed(4);

  let currentEdgeColor = cfg.bookEdgeColors?.[book.id] || '#ebe1cf';

  // Учитываем текущую вертикальную перспективу полки (внизу экрана книга видна чуть сверху)
  const shelfUnitEl = sourceBookEl?.closest?.('.shelf-unit');
  const viewAboveFactor = clampNum(parseFloat(shelfUnitEl?.style?.getPropertyValue('--view-above')) || 0, 0, 1, 0);
  const originRotXDeg = (viewAboveFactor * 13).toFixed(2);

  // Точные пропорции масштаба книги на полке относительно 3D-макета (0.00px расхождения при старте и посадке)
  const refW = (originRect && originRect.width > 0) ? originRect.width : actualShelfW;
  const refH = (originRect && originRect.height > 0) ? originRect.height : actualShelfH;
  const scY = Number(Math.max(0.26, Math.min(0.88, refH / book3dH)).toFixed(4));
  const scX = isFaceOutOnShelf
    ? Number(Math.max(0.26, Math.min(0.88, refW / book3dW)).toFixed(4))
    : Number(Math.max(0.22, Math.min(0.95, refW / spine3dW)).toFixed(4));

  const bookTags = Array.isArray(book.tags) ? book.tags.filter(Boolean) : [];
  const tagDefs = Array.isArray(callbacks?.tags) ? callbacks.tags : [];
  const tagsMarkup = bookTags.length > 0 ? `
    <div class="shelf-flip-tags" aria-label="Теги книги">
      ${bookTags.map((t) => {
        const tagDef = tagDefs.find((x) => x && x.name === t);
        const color = sanitizeColor(tagDef?.color, 'var(--accent)');
        return `<button type="button" class="tag-chip shelf-flip-tag-chip" data-sf-tag="${escAttr(t)}" style="color:${color};border-color:${color}40">${esc(t)}</button>`;
      }).join('')}
    </div>
  ` : '';

  overlay.innerHTML = `
    <div class="shelf-flip-stage">
      <div class="shelf-flip-card ${isFaceOutOnShelf ? 'is-faceout-mode' : 'is-spine-mode'}"
           style="--flight-dx:0px;--flight-dy:34px;--flight-sc-x:${scX};--flight-sc-y:${scY};--origin-rot-x:${originRotXDeg}deg">
        <button type="button" id="sf-close-top" class="icon-btn shelf-flip-close-top" aria-label="Закрыть" title="Закрыть">
          ${icon('close', 18)}
        </button>
        <div class="shelf-flip-3d-viewport">
          <div class="shelf-flip-3d-carrier" id="sf-3d-carrier">
            <div class="shelf-flip-3d-book" id="sf-3d-book"
                 style="--spine-3d-w:${spine3dW}px;--spine-bg:${escAttr(liveBg)};--spine-bg-dark:${escAttr(liveBgDark)};--spine-fg:${escAttr(liveFg)};--edge-color:${escAttr(currentEdgeColor)}">
              <!-- Задняя крышка переплёта -->
              <div class="shelf-flip-back-cover" aria-hidden="true"></div>

              <!-- Объёмный блок страниц (боковой, верхний и нижний срез под корешком и обложкой) -->
              <div class="shelf-flip-pages shelf-flip-pages-right" aria-hidden="true"></div>
              <div class="shelf-flip-pages shelf-flip-pages-bottom" aria-hidden="true"></div>
              <div class="shelf-flip-pages shelf-flip-pages-top" aria-hidden="true"></div>

              <!-- Скруглённый переплётный шарнир между корешком и обложкой (без острого угла 90°) -->
              <div class="shelf-flip-3d-hinge" aria-hidden="true"></div>

              <!-- Корешок: 100% идентичный корешку на полке -->
              <div class="shelf-flip-3d-spine ${hasSpineImg ? 'has-custom-spine' : ''}" aria-hidden="true">
                <div class="shelf-flip-spine-clone ${hasSpineImg ? 'has-custom-spine' : ''}"
                     style="width:${actualShelfW}px;height:${actualShelfH}px;transform:scale(${spineScaleX}, ${spineScaleY})">
                  ${renderSpineInnerHtml(book, { spineUrl, spineWidth: actualShelfW, includeBookmark: true })}
                </div>
              </div>

              <!-- Передняя обложка с переплётной канавкой у корешка -->
              <div class="shelf-flip-cover-wrap">
                ${coverSrc
                  ? `<img class="shelf-flip-cover" src="${esc(coverSrc)}" alt="${escAttr(book.title)}" referrerpolicy="no-referrer" data-cover-fallback data-cover-title="${escAttr(book.title)}" data-cover-placeholder-class="shelf-flip-cover shelf-flip-placeholder"/>`
                  : coverPlaceholderHtml(book.title, 'shelf-flip-cover shelf-flip-placeholder')}
                <div class="shelf-flip-hinge-groove" aria-hidden="true"></div>
              </div>
            </div>
          </div>
        </div>

        <div class="shelf-flip-meta">
          <div class="shelf-flip-title">${esc(book.title || 'Без названия')}</div>
          ${book.author ? `<div class="shelf-flip-author">${esc(book.author)}</div>` : ''}
          <div class="shelf-flip-badges">
            <span class="badge">${esc(st.label)}</span>
            ${book.series ? `<span class="badge">${esc(book.series)}${book.seriesNumber ? ` #${esc(String(book.seriesNumber))}` : ''}</span>` : ''}
          </div>
          ${tagsMarkup}

          <!-- Выбор цвета среза страниц прямо с живым 3D-предпросмотром -->
          <div class="shelf-edge-picker-bar">
            <span class="text-small text-muted">Срез:</span>
            <div class="shelf-edge-dots">
              ${PAGE_EDGE_PRESETS.map((p) => `
                <button type="button" class="shelf-edge-dot ${p.color.toLowerCase() === currentEdgeColor.toLowerCase() ? 'active' : ''}"
                        data-sf-edge="${p.color}" title="${escAttr(p.label)}" style="background:${p.color}"></button>
              `).join('')}
              <input type="color" id="sf-edge-custom" value="${escAttr(currentEdgeColor)}" title="Свой цвет среза страниц"
                     style="width:24px;height:24px;padding:0;border:none;border-radius:50%;cursor:pointer;background:transparent"/>
            </div>
          </div>

          <div class="shelf-flip-actions">
            <button type="button" id="sf-open-detail" class="btn-primary">${icon('bookOpen', 15)} Открыть карточку</button>
            <button type="button" id="sf-toggle-display" class="btn-secondary">
              ${isFaceOutOnShelf ? 'На полке: корешком вперёд' : 'На полке: обложкой вперёд'}
            </button>
            <div class="flex gap-8" style="width:100%">
              ${Array.isArray(shelves) && shelves.length > 0 ? `
                <button type="button" id="sf-move-shelf" class="btn-secondary" style="flex:1">${icon('layers', 14)} На полку...</button>
              ` : ''}
              <button type="button" id="sf-book-size" class="btn-secondary" style="flex:1">${icon('gear', 14)} Размер / толщина</button>
            </div>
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
  const carrierEl = overlay.querySelector('#sf-3d-carrier');
  const book3dEl = overlay.querySelector('#sf-3d-book');

  // Измеряем реальный центр 3D-носителя в DOM (до старта полёта), чтобы книга вылетала и приземлялась точно в свой слот без скачка!
  if (flipCard && originRect && originRect.width > 0) {
    const carrierRect = carrierEl?.getBoundingClientRect?.();
    let targetCx;
    let targetCy;
    if (carrierRect && carrierRect.width > 0) {
      targetCx = carrierRect.left + carrierRect.width / 2;
      targetCy = carrierRect.top + carrierRect.height / 2;
    } else if (typeof window !== 'undefined' && window.innerWidth > 0) {
      targetCx = window.innerWidth / 2;
      targetCy = Math.max(170, window.innerHeight * 0.35);
    } else {
      targetCx = originRect.left + originRect.width / 2;
      targetCy = originRect.top + originRect.height / 2 - 34;
    }
    const exactDx = Math.round(((originRect.left + originRect.width / 2) - targetCx) * 10) / 10;
    const exactDy = Math.round(((originRect.top + originRect.height / 2) - targetCy) * 10) / 10;
    flipCard.style.setProperty('--flight-dx', `${exactDx}px`);
    flipCard.style.setProperty('--flight-dy', `${exactDy}px`);
  }

  // Прячем исходную книгу на полке синхронно со стартом полёта 3D-копии
  if (sourceBookEl) sourceBookEl.classList.add('is-flying-away');
  flipCard?.classList.add('is-entering-flight');

  let uiTimer = null;
  let closeTimer = null;
  let isClosing = false;

  const revealDelay = isFaceOutOnShelf ? 640 : FLIP_UI_REVEAL_DELAY_MS;

  if (flipCard) {
    void flipCard.offsetWidth;
    requestAnimationFrame(() => {
      overlay.classList.remove('is-backdrop-entering');
      uiTimer = setTimeout(() => {
        if (flipCard.isConnected && !isClosing) {
          flipCard.classList.remove('is-entering-flight');
          flipCard.classList.add('is-ui-visible');
        }
      }, revealDelay);
    });
  }

  const restoreSourceBook = () => {
    if (sourceBookEl) sourceBookEl.classList.remove('is-flying-away');
  };

  const destroyOverlayImmediate = () => {
    if (uiTimer) clearTimeout(uiTimer);
    if (closeTimer) clearTimeout(closeTimer);
    restoreSourceBook();
    overlay.remove();
    untrackOverlay(overlay);
  };

  /**
   * Плавная обратная анимация закрытия без зависания у полки и без резкого скачка:
   *   1) мгновенно плавно гаснет интерфейс вокруг книги (.is-ui-visible снимается);
   *   2) если полка успела сдвинуться, пересчитываем точные координаты посадки книги;
   *   3) непрерывная 2-точечная S-кривая ведёт книгу прямо в слот полки, после чего слот бесшовно проявляется.
   */
  const closeWithReverseAnimation = () => {
    if (isClosing) return;
    isClosing = true;
    if (uiTimer) clearTimeout(uiTimer);
    untrackOverlay(overlay);

    flipCard?.classList.remove('is-ui-visible', 'is-entering-flight');

    // Актуализируем координаты слота на случай ресайза окна во время просмотра
    if (flipCard && sourceBookEl?.isConnected && carrierEl) {
      const liveOrigin = sourceBookEl.getBoundingClientRect?.();
      const liveCarrier = carrierEl.getBoundingClientRect?.();
      if (liveOrigin && liveOrigin.width > 0 && liveCarrier && liveCarrier.width > 0) {
        const dxNow = Math.round(((liveOrigin.left + liveOrigin.width / 2) - (liveCarrier.left + liveCarrier.width / 2)) * 10) / 10;
        const dyNow = Math.round(((liveOrigin.top + liveOrigin.height / 2) - (liveCarrier.top + liveCarrier.height / 2)) * 10) / 10;
        flipCard.style.setProperty('--flight-dx', `${dxNow}px`);
        flipCard.style.setProperty('--flight-dy', `${dyNow}px`);
      }
    }

    void flipCard?.offsetWidth;
    flipCard?.classList.add('is-closing-flight');
    overlay.classList.add('is-backdrop-leaving');

    let finished = false;
    const finishLanding = () => {
      if (finished) return;
      finished = true;
      if (closeTimer) {
        clearTimeout(closeTimer);
        closeTimer = null;
      }
      restoreSourceBook();
      overlay.remove();
    };

    carrierEl?.addEventListener('animationend', (ev) => {
      if (ev.target === carrierEl) finishLanding();
    }, { once: true });

    const dur = isFaceOutOnShelf ? 560 : FLIP_CLOSE_DURATION_MS;
    closeTimer = setTimeout(finishLanding, dur + 20);
  };

  trackOverlay(overlay, { onClose: closeWithReverseAnimation });

  // Живое переключение цвета среза страниц прямо на 3D-макете + мгновенное обновление верхнего среза на полке
  const applyEdgeColor = async (hex) => {
    const clean = sanitizeHexColor(hex, '#ebe1cf');
    currentEdgeColor = clean;
    book3dEl?.style.setProperty('--edge-color', clean);
    sourceBookEl?.style?.setProperty('--edge-color', clean);
    overlay.querySelectorAll('[data-sf-edge]').forEach((d) => {
      d.classList.toggle('active', d.dataset.sfEdge.toLowerCase() === clean.toLowerCase());
    });
    const customInp = overlay.querySelector('#sf-edge-custom');
    if (customInp) customInp.value = clean;

    const nextEdgeMap = { ...cfg.bookEdgeColors };
    if (clean === '#ebe1cf') delete nextEdgeMap[book.id];
    else nextEdgeMap[book.id] = clean;
    cfg.bookEdgeColors = nextEdgeMap;
    // Тихо сохраняем в настройки без закрытия открытого 3D-просмотра
    await callbacks.onSaveConfigSilent?.({ ...cfg, bookEdgeColors: nextEdgeMap });
    if (!callbacks.onSaveConfigSilent) {
      // Фолбэк: обновится при следующем действии или сразу через onUpdateConfig без закрытия
      cfg._dirtyEdge = true;
    }
  };

  overlay.querySelectorAll('[data-sf-edge]').forEach((dot) => {
    dot.addEventListener('click', () => applyEdgeColor(dot.dataset.sfEdge));
  });
  overlay.querySelector('#sf-edge-custom')?.addEventListener('input', (e) => {
    applyEdgeColor(e.target.value);
  });

  const flushDirtyEdgeBeforeClose = async () => {
    if (cfg._dirtyEdge) {
      delete cfg._dirtyEdge;
      await callbacks.onUpdateConfig?.({ ...cfg });
    }
  };

  overlay.addEventListener('click', async (e) => {
    if (e.target === overlay || e.target.classList.contains('shelf-flip-stage')) {
      await flushDirtyEdgeBeforeClose();
      closeWithReverseAnimation();
    }
  });
  overlay.querySelector('#sf-close')?.addEventListener('click', async () => {
    await flushDirtyEdgeBeforeClose();
    closeWithReverseAnimation();
  });
  overlay.querySelector('#sf-close-top')?.addEventListener('click', async () => {
    await flushDirtyEdgeBeforeClose();
    closeWithReverseAnimation();
  });
  overlay.querySelectorAll('[data-sf-tag]').forEach((chip) => {
    chip.addEventListener('click', async (ev) => {
      ev.stopPropagation();
      const tg = chip.dataset.sfTag;
      if (tg && typeof callbacks.onFilterTag === 'function') {
        await flushDirtyEdgeBeforeClose();
        destroyOverlayImmediate();
        callbacks.onFilterTag(tg);
      }
    });
  });
  overlay.querySelector('#sf-open-detail')?.addEventListener('click', async () => {
    await flushDirtyEdgeBeforeClose();
    destroyOverlayImmediate();
    callbacks.onOpenBook?.(book.id);
  });
  overlay.querySelector('#sf-toggle-display')?.addEventListener('click', async () => {
    const nextMode = isFaceOutOnShelf ? 'spine' : 'cover';
    destroyOverlayImmediate();
    await callbacks.onUpdateConfig?.({
      ...cfg,
      bookDisplay: { ...cfg.bookDisplay, [book.id]: nextMode },
    });
    showToast(nextMode === 'cover' ? '📖 Книга поставлена обложкой вперёд' : '📚 Книга поставлена корешком вперёд', 'success');
  });
  overlay.querySelector('#sf-move-shelf')?.addEventListener('click', async () => {
    await flushDirtyEdgeBeforeClose();
    destroyOverlayImmediate();
    openMoveBookToShelfModal(book, shelves, cfg, callbacks);
  });
  overlay.querySelector('#sf-book-size')?.addEventListener('click', async () => {
    await flushDirtyEdgeBeforeClose();
    destroyOverlayImmediate();
    const curShelf = (shelves || []).find((s) => Array.isArray(s.books) && s.books.some((b) => b.id === book.id)) || null;
    openBookShelfSizeModal(book, cfg, callbacks, curShelf);
  });
  overlay.querySelector('#sf-spine-capture')?.addEventListener('click', async () => {
    const blob = await openSpineCaptureAndCropModal({ bookTitle: book.title });
    if (!blob) return;
    await saveShelfAssetBlob(spineKey, blob);
    destroyOverlayImmediate();
    callbacks.onRerender?.();
    showToast('✅ Корешок подогнан и сохранён', 'success');
  });
  overlay.querySelector('#sf-spine-del')?.addEventListener('click', async () => {
    await removeShelfAsset(spineKey);
    destroyOverlayImmediate();
    callbacks.onRerender?.();
    showToast('🗑️ Корешок удалён — используется цвет обложки', 'info');
  });
}

// ═══════════════════════════════════════════════
//  9. КАМЕРА С РАМКОЙ КОРЕШКА + РЕДАКТОР «ГРАНИЦЫ СНИМКА»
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

export async function openSpineCropEditor(fileOrBlob, { allowRetake = false, initialBox = null } = {}) {
  let loaded;
  try {
    loaded = await loadImageFromBlob(fileOrBlob);
  } catch {
    return null;
  }

  return new Promise((resolve) => {
    let rotation = 0;
    let tiltDeg = 0;
    let tiltPanelOpen = false;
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
          <div class="flex items-center gap-4">
            <button type="button" id="sc-tilt-toggle" class="sc-tilt-btn" aria-expanded="false" aria-label="Угол поворота" title="Выровнять наклон фотографии">
              ∠ <span id="sc-tilt-btn-val">0°</span>
            </button>
            <button type="button" class="icon-btn sc-rotate" aria-label="Повернуть на 90°" title="Повернуть на 90°">↻</button>
          </div>
        </div>
        <div class="spine-crop-workspace">
          <div class="spine-crop-stage" id="sc-stage">
            <canvas id="sc-photo-canvas"></canvas>
            <div class="spine-crop-box" id="sc-box">
              <span class="sc-handle" data-h="tl" title="Верхний левый угол"></span>
              <span class="sc-handle" data-h="tr" title="Верхний правый угол"></span>
              <span class="sc-handle" data-h="bl" title="Нижний левый угол"></span>
              <span class="sc-handle" data-h="br" title="Нижний правый угол"></span>
              <span class="sc-handle sc-handle-side" data-h="l" title="Левая граница корешка"></span>
              <span class="sc-handle sc-handle-side" data-h="r" title="Правая граница корешка"></span>
              <span class="sc-handle sc-handle-tb" data-h="t" title="Верхняя граница корешка"></span>
              <span class="sc-handle sc-handle-tb" data-h="b" title="Нижняя граница корешка"></span>
            </div>
          </div>
        </div>
        <div class="spine-tilt-panel hidden" id="sc-tilt-panel">
          <div class="spine-tilt-controls">
            <button type="button" id="sc-tilt-minus" class="btn-secondary btn-small" style="width:auto;padding:4px 10px" aria-label="Повернуть на -0.5°">−0.5°</button>
            <input type="range" id="sc-tilt-range" min="-25" max="25" step="0.5" value="0" aria-label="Тонкий угол поворота корешка"/>
            <button type="button" id="sc-tilt-plus" class="btn-secondary btn-small" style="width:auto;padding:4px 10px" aria-label="Повернуть на +0.5°">+0.5°</button>
            <button type="button" id="sc-tilt-reset" class="btn-secondary btn-small" style="width:auto;padding:4px 10px" aria-label="Сбросить угол">0°</button>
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
    const tiltToggleBtn = overlay.querySelector('#sc-tilt-toggle');
    const tiltBtnVal = overlay.querySelector('#sc-tilt-btn-val');
    const tiltPanel = overlay.querySelector('#sc-tilt-panel');
    const tiltRange = overlay.querySelector('#sc-tilt-range');

    const cleanup = (result) => {
      URL.revokeObjectURL(loaded.url);
      overlay.remove();
      untrackOverlay(overlay);
      resolve(result);
    };
    trackOverlay(overlay, { onClose: () => cleanup(null) });

    const formatTiltLabel = (deg) => {
      const rounded = Math.round(deg * 10) / 10;
      if (rounded === 0) return '0°';
      return `${rounded > 0 ? '+' : ''}${rounded}°`;
    };

    const syncBoxDom = () => {
      boxEl.style.left = `${(box.x * 100).toFixed(2)}%`;
      boxEl.style.top = `${(box.y * 100).toFixed(2)}%`;
      boxEl.style.width = `${(box.w * 100).toFixed(2)}%`;
      boxEl.style.height = `${(box.h * 100).toFixed(2)}%`;
      boxEl.classList.toggle('is-grid-visible', tiltPanelOpen || tiltDeg !== 0);
    };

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
      if (ctx) {
        ctx.fillStyle = '#080605';
        ctx.fillRect(0, 0, w, h);
        ctx.save();
        ctx.translate(w / 2, h / 2);
        ctx.rotate(((rotation + tiltDeg) * Math.PI) / 180);
        const drawW = swap ? h : w;
        const drawH = swap ? w : h;
        ctx.drawImage(img, -drawW / 2, -drawH / 2, drawW, drawH);
        ctx.restore();
      }
      if (tiltBtnVal) tiltBtnVal.textContent = formatTiltLabel(tiltDeg);
      if (tiltRange) tiltRange.value = String(tiltDeg);
      tiltToggleBtn?.classList.toggle('has-tilt', tiltDeg !== 0);
      syncBoxDom();
    };

    drawRotatedPhoto();

    const applyFineTilt = (nextDeg) => {
      tiltDeg = Math.round(clampNum(nextDeg, -25, 25, 0) * 2) / 2;
      drawRotatedPhoto();
    };

    tiltToggleBtn?.addEventListener('click', () => {
      tiltPanelOpen = !tiltPanelOpen;
      tiltPanel?.classList.toggle('hidden', !tiltPanelOpen);
      tiltToggleBtn.classList.toggle('active', tiltPanelOpen);
      tiltToggleBtn.setAttribute('aria-expanded', String(tiltPanelOpen));
      syncBoxDom();
    });
    tiltRange?.addEventListener('input', () => applyFineTilt(Number(tiltRange.value)));
    overlay.querySelector('#sc-tilt-minus')?.addEventListener('click', () => applyFineTilt(tiltDeg - 0.5));
    overlay.querySelector('#sc-tilt-plus')?.addEventListener('click', () => applyFineTilt(tiltDeg + 0.5));
    overlay.querySelector('#sc-tilt-reset')?.addEventListener('click', () => applyFineTilt(0));

    let dragMode = null;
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
      const minW = 0.04;
      const minH = 0.16;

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
      const sw = Math.max(20, Math.round(box.w * photoCanvas.width));
      const sh = Math.max(60, Math.round(box.h * photoCanvas.height));
      const targetH = 640;
      const targetW = Math.max(36, Math.min(480, Math.round(targetH * (sw / sh))));
      const out = document.createElement('canvas');
      out.width = targetW;
      out.height = targetH;
      const outCtx = out.getContext('2d');
      if (outCtx) outCtx.drawImage(photoCanvas, sx, sy, sw, sh, 0, 0, out.width, out.height);
      const outBlob = await new Promise((r) => out.toBlob((b) => r(b), 'image/jpeg', 0.91));
      cleanup(outBlob);
    });
  });
}

// ═══════════════════════════════════════════════
//  10. ОБРЕЗКА ФОНА (ПОРТРЕТ 9:16 + АЛЬБОМ 16:9) И ТЕКСТУРЫ ДОСКИ
// ═══════════════════════════════════════════════
async function resizeImageToBlob(file, maxW, maxH, mime = 'image/jpeg') {
  const { img, url } = await loadImageFromBlob(file);
  try {
    const ratio = Math.min(1, maxW / img.naturalWidth, maxH / img.naturalHeight);
    const w = Math.max(48, Math.round(img.naturalWidth * ratio));
    const h = Math.max(48, Math.round(img.naturalHeight * ratio));
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    canvas.getContext('2d').drawImage(img, 0, 0, w, h);
    return await new Promise((res) => canvas.toBlob((b) => res(b || file), mime, 0.9));
  } finally {
    URL.revokeObjectURL(url);
  }
}

export async function openImageCropModal(file, {
  title = 'Обрезать фон полок',
  aspect = 9 / 16,
  outW = 900,
  outH = 1600,
  initialOrientation = 'portrait',
  allowOrientationSwitch = false,
  returnMeta = false,
  applyLabel = 'Применить',
} = {}) {
  let loaded;
  try {
    loaded = await loadImageFromBlob(file);
  } catch {
    return null;
  }

  return new Promise((resolve) => {
    let orientation = initialOrientation;
    let curAspect = aspect;
    let curOutW = outW;
    let curOutH = outH;

    const syncPresetDimensions = () => {
      if (!allowOrientationSwitch) return;
      if (orientation === 'landscape') {
        curAspect = 16 / 9;
        curOutW = 1600;
        curOutH = 900;
      } else {
        curAspect = 9 / 16;
        curOutW = 900;
        curOutH = 1600;
      }
    };
    syncPresetDimensions();

    const overlay = document.createElement('div');
    overlay.className = 'overlay';
    overlay.setAttribute('role', 'dialog');
    overlay.setAttribute('aria-modal', 'true');
    overlay.innerHTML = `
      <div class="overlay-panel" style="width:min(95vw,520px);max-height:92dvh">
        <div class="overlay-header">
          <h2>${icon('image', 16)} ${esc(title)}</h2>
          <button type="button" class="icon-btn crop-close">${icon('close', 16)}</button>
        </div>
        <div class="overlay-body">
          ${allowOrientationSwitch ? `
            <div class="home-mode-switch mb-8" style="display:flex;width:100%">
              <button type="button" class="home-mode-btn ${orientation === 'portrait' ? 'active' : ''}" data-crop-orient="portrait" style="flex:1">📱 Вертикальный (9:16)</button>
              <button type="button" class="home-mode-btn ${orientation === 'landscape' ? 'active' : ''}" data-crop-orient="landscape" style="flex:1">💻 Альбомный (16:9 · ПК/планшет)</button>
            </div>
          ` : ''}
          <div class="text-small text-muted mb-8" id="crop-hint">
            ${orientation === 'plank'
              ? 'Выделите цельную полосу текстуры доски — она ляжет от края до края полки без склеек.'
              : 'Фон применяется от края до края экрана и остаётся статичным при прокрутке полок.'}
          </div>
          <div class="shelf-crop-portrait-wrap">
            <div class="shelf-crop-frame ${orientation === 'landscape' ? 'is-landscape' : orientation === 'plank' ? 'is-plank' : ''}" id="crop-frame" style="aspect-ratio:${curAspect}">
              <canvas id="crop-live-canvas" width="${curOutW}" height="${curOutH}"></canvas>
            </div>
          </div>
          <div class="form-group mt-12">
            <label>Масштаб</label>
            <input type="range" id="crop-zoom" min="1" max="2.8" step="0.03" value="1"/>
          </div>
          <div class="form-row">
            <div class="form-group"><label>Сдвиг X</label><input type="range" id="crop-x" min="0" max="100" value="50"/></div>
            <div class="form-group"><label>Сдвиг Y</label><input type="range" id="crop-y" min="0" max="100" value="50"/></div>
          </div>
          <div class="flex gap-8 mt-8">
            <button type="button" id="crop-cancel" class="btn-secondary" style="flex:1">Отмена</button>
            <button type="button" id="crop-apply" class="btn-primary" style="flex:1">${icon('check', 15)} ${esc(applyLabel)}</button>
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

    const frameEl = overlay.querySelector('#crop-frame');
    const liveCanvas = overlay.querySelector('#crop-live-canvas');
    const zoomEl = overlay.querySelector('#crop-zoom');
    const xEl = overlay.querySelector('#crop-x');
    const yEl = overlay.querySelector('#crop-y');

    const renderCropCanvas = () => {
      liveCanvas.width = curOutW;
      liveCanvas.height = curOutH;
      frameEl.style.aspectRatio = String(curAspect);
      frameEl.classList.toggle('is-landscape', orientation === 'landscape');
      frameEl.classList.toggle('is-plank', orientation === 'plank');

      const ctx = liveCanvas.getContext('2d');
      const iw = loaded.img.naturalWidth || curOutW;
      const ih = loaded.img.naturalHeight || curOutH;
      const zoom = Number(zoomEl.value) || 1;
      const baseScale = Math.max(curOutW / iw, curOutH / ih) * zoom;
      const drawW = iw * baseScale;
      const drawH = ih * baseScale;
      const dx = -(drawW - curOutW) * (Number(xEl.value) / 100);
      const dy = -(drawH - curOutH) * (Number(yEl.value) / 100);
      ctx.clearRect(0, 0, curOutW, curOutH);
      ctx.drawImage(loaded.img, dx, dy, drawW, drawH);
    };
    renderCropCanvas();

    overlay.querySelectorAll('[data-crop-orient]').forEach((btn) => {
      btn.addEventListener('click', () => {
        orientation = btn.dataset.cropOrient;
        syncPresetDimensions();
        overlay.querySelectorAll('[data-crop-orient]').forEach((b) => b.classList.toggle('active', b === btn));
        renderCropCanvas();
      });
    });

    [zoomEl, xEl, yEl].forEach((el) => el.addEventListener('input', renderCropCanvas));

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
      const blob = await new Promise((res) => liveCanvas.toBlob((b) => res(b), 'image/jpeg', 0.91));
      cleanup(returnMeta ? { blob, orientation } : blob);
    });
  });
}

// ═══════════════════════════════════════════════
//  11. РЕДАКТОР ПОЛКИ, ТАБЛИЧКИ И ВЫРАВНИВАНИЯ КНИГ НА ПОЛКЕ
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

function openDeleteShelfTransferModal(shelf, otherShelves) {
  return new Promise((resolve) => {
    const bookCount = (shelf?.books || []).length;
    const hasOthers = Array.isArray(otherShelves) && otherShelves.length > 0;
    const defaultTarget = hasOthers ? otherShelves[0].id : '__create_new__';

    const overlay = document.createElement('div');
    overlay.className = 'overlay';
    overlay.setAttribute('role', 'dialog');
    overlay.setAttribute('aria-modal', 'true');
    overlay.innerHTML = `
      <div class="overlay-panel" style="width:min(94vw,440px)">
        <div class="overlay-header">
          <h2>${icon('trash', 16)} Удаление полки с книгами</h2>
          <button type="button" class="icon-btn dst-close">${icon('close', 16)}</button>
        </div>
        <div class="overlay-body">
          <div class="text-small mb-12">
            На полке <strong>«${esc(shelf?.title || 'Полка')}»</strong> сейчас <strong>${bookCount}</strong> кн.
            Выберите, на какую полку переместить книги перед удалением:
          </div>
          <div class="form-group">
            <label for="dst-shelf-select">Целевая полка для книг</label>
            <select id="dst-shelf-select">
              ${(otherShelves || []).map((s) => `
                <option value="${escAttr(s.id)}">${esc(s.title)} (${s.books.length} кн.)</option>
              `).join('')}
              <option value="__create_new__" ${!hasOthers ? 'selected' : ''}>➕ Создать новую полку для этих книг...</option>
            </select>
          </div>
          <div class="form-group ${defaultTarget === '__create_new__' ? '' : 'hidden'}" id="dst-new-shelf-wrap">
            <label for="dst-new-shelf-title">Название новой полки</label>
            <input type="text" id="dst-new-shelf-title" value="Перенесённые книги" placeholder="Например: Архивная полка"/>
          </div>
          <div class="flex gap-8 mt-12">
            <button type="button" id="dst-cancel" class="btn-secondary" style="flex:1">Отмена</button>
            <button type="button" id="dst-confirm-del" class="btn-primary" style="flex:1.3">
              ${icon('check', 15)} Переместить и удалить
            </button>
          </div>
        </div>
      </div>
    `;
    document.body.appendChild(overlay);

    const finish = (val) => {
      overlay.remove();
      untrackOverlay(overlay);
      resolve(val);
    };
    trackOverlay(overlay, { onClose: () => finish(null) });

    const sel = overlay.querySelector('#dst-shelf-select');
    const newWrap = overlay.querySelector('#dst-new-shelf-wrap');
    const newTitleInp = overlay.querySelector('#dst-new-shelf-title');

    sel?.addEventListener('change', () => {
      newWrap?.classList.toggle('hidden', sel.value !== '__create_new__');
    });
    overlay.querySelector('.dst-close')?.addEventListener('click', () => finish(null));
    overlay.querySelector('#dst-cancel')?.addEventListener('click', () => finish(null));
    overlay.querySelector('#dst-confirm-del')?.addEventListener('click', () => {
      finish({
        targetShelfId: sel?.value || defaultTarget,
        createNewShelfTitle: newTitleInp?.value?.trim() || 'Перенесённые книги',
      });
    });
  });
}

function openShelfPlaqueAndBooksModal(shelf, allShelves, books, cfg, callbacks, collections = []) {
  const libBooks = (books || []).filter((b) => b && b.id !== '__no_book__');
  const isNew = !shelf;
  const shelfId = shelf?.id || ('shelf_' + Date.now().toString(36));
  const ov = cfg.shelfOverrides[shelfId] || {};
  const existingLink = normalizeShelfLink(shelf?.link || ov.link);

  let currentColor = ov.plaqueColor || shelf?.plaqueColor || cfg.defaultPlaqueColor || '#b89149';
  let customTextColor = ov.plaqueTextColor || '';
  let useAutoText = !customTextColor;
  let currentAlign = ov.align || shelf?.align || 'left';
  let linkType = existingLink?.type || 'none';
  let linkValue = existingLink?.value || '';
  let lastAutoSuggestedTitle = '';
  const selectedIds = new Set((shelf?.books || []).map((b) => b.id));

  const tagDefs = Array.isArray(callbacks?.tags) ? callbacks.tags : [];
  const uniqSorted = (arr) => [...new Set(arr.map((x) => String(x || '').trim()).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'ru'));

  const getLinkOptionsForType = (type) => {
    switch (type) {
      case 'series':
        return uniqSorted(libBooks.map((b) => b.series)).map((v) => ({ value: v, label: v }));
      case 'collection':
        return (collections || []).filter((c) => c && c.id).map((c) => ({
          value: c.id,
          label: `${c.emoji ? c.emoji + ' ' : ''}${c.name}`,
          rawName: c.name,
        }));
      case 'tag':
        return uniqSorted([
          ...tagDefs.map((t) => t?.name),
          ...libBooks.flatMap((b) => (Array.isArray(b.tags) ? b.tags : [])),
        ]).map((v) => ({ value: v, label: `#${v}` }));
      case 'genre':
        return uniqSorted(libBooks.map((b) => b.genre)).map((v) => ({ value: v, label: v }));
      case 'author':
        return uniqSorted(libBooks.map((b) => b.author)).map((v) => ({ value: v, label: v }));
      case 'status':
        return Object.entries(BOOK_STATUSES).map(([k, info]) => ({ value: k, label: info.label }));
      case 'publisher':
        return uniqSorted(libBooks.map((b) => b.publisher)).map((v) => ({ value: v, label: v }));
      default:
        return [];
    }
  };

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
          <label>Тип полки / привязка</label>
          <div class="form-row">
            <div class="form-group" style="margin-bottom:0">
              <select id="sp-link-type" aria-label="Тип привязки полки">
                ${SHELF_LINK_TYPES.map((lt) => `
                  <option value="${lt.id}" ${linkType === lt.id ? 'selected' : ''}>${esc(lt.label)}</option>
                `).join('')}
              </select>
            </div>
            <div class="form-group ${linkType === 'none' ? 'hidden' : ''}" id="sp-link-val-wrap" style="margin-bottom:0">
              <select id="sp-link-val-select" aria-label="Значение привязки"></select>
              <input type="text" id="sp-link-val-custom" class="mt-8 hidden" placeholder="Введите своё значение..."/>
            </div>
          </div>
        </div>

        <div class="form-group">
          <label>Подпись на табличке</label>
          <input type="text" id="sp-title" value="${escAttr(shelf?.title || '')}" placeholder="Например: Любимая фантастика"/>
        </div>

        <div class="form-group">
          <label>Расположение книг на полке (если полка заполнена не полностью)</label>
          <select id="sp-align">
            <option value="left" ${currentAlign === 'left' ? 'selected' : ''}>Слева (или свободная расстановка «↔ Расставить»)</option>
            <option value="center" ${currentAlign === 'center' ? 'selected' : ''}>По центру полки</option>
            <option value="right" ${currentAlign === 'right' ? 'selected' : ''}>У правого края полки</option>
            <option value="space-around" ${currentAlign === 'space-around' ? 'selected' : ''}>Равномерно по всей ширине полки</option>
          </select>
        </div>

        <div class="form-group">
          <label>Предпросмотр и цвет таблички</label>
          <div class="mb-8" style="display:flex;justify-content:center;padding:10px;background:#261a12;border-radius:10px">
            <span id="sp-live-plaque" class="shelf-plaque" style="--plaque-bg:${escAttr(currentColor)};--plaque-fg:${escAttr(useAutoText ? contrastColorForHex(currentColor) : customTextColor)}">
              <span class="shelf-plaque-text" id="sp-live-text">${esc(shelf?.title || 'Название полки')}</span>
              <span class="shelf-plaque-count" id="sp-live-count">${selectedIds.size}</span>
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
          ${!isNew ? `<button type="button" id="sp-del" class="btn-secondary" style="width:auto">${icon('trash', 14)} Удалить полку</button>` : ''}
        </div>
      </div>
    </div>
  `;

  document.body.appendChild(overlay);
  const close = () => { overlay.remove(); untrackOverlay(overlay); };
  trackOverlay(overlay, { onClose: close });

  const titleInp = overlay.querySelector('#sp-title');
  const alignSel = overlay.querySelector('#sp-align');
  const livePlaque = overlay.querySelector('#sp-live-plaque');
  const liveText = overlay.querySelector('#sp-live-text');
  const liveCount = overlay.querySelector('#sp-live-count');
  const colorInp = overlay.querySelector('#sp-plaque-color');
  const autoTextCb = overlay.querySelector('#sp-auto-text');
  const textColorInp = overlay.querySelector('#sp-text-color');
  const linkTypeSel = overlay.querySelector('#sp-link-type');
  const linkValWrap = overlay.querySelector('#sp-link-val-wrap');
  const linkValSel = overlay.querySelector('#sp-link-val-select');
  const linkValCustom = overlay.querySelector('#sp-link-val-custom');

  const refreshCheckedCount = () => {
    const cnt = overlay.querySelectorAll('#sp-book-list input:checked').length;
    if (liveCount) liveCount.textContent = String(cnt);
  };

  const refreshLive = () => {
    const fg = useAutoText ? contrastColorForHex(currentColor) : (textColorInp.value || contrastColorForHex(currentColor));
    livePlaque.style.setProperty('--plaque-bg', currentColor);
    livePlaque.style.setProperty('--plaque-fg', fg);
    liveText.textContent = titleInp.value.trim() || shelf?.defaultTitle || 'Название полки';
    if (useAutoText) textColorInp.value = fg;
    refreshCheckedCount();
  };

  const resolveCurrentLink = () => {
    if (!linkType || linkType === 'none') return null;
    const rawVal = (linkValSel?.value === '__custom__')
      ? (linkValCustom?.value || '').trim()
      : (linkValSel?.value || '').trim();
    return normalizeShelfLink({ type: linkType, value: rawVal });
  };

  const applyLinkAutoSelection = (shouldAutoName = true) => {
    const activeLink = resolveCurrentLink();
    if (!activeLink) return;
    const matched = getBooksMatchingShelfLink(activeLink, libBooks, collections);
    const matchedIds = new Set(matched.map((b) => b.id));
    overlay.querySelectorAll('#sp-book-list input[type="checkbox"]').forEach((cb) => {
      if (matchedIds.has(cb.value)) cb.checked = true;
    });

    if (shouldAutoName) {
      const typeInfo = SHELF_LINK_TYPES.find((t) => t.id === activeLink.type);
      const opts = getLinkOptionsForType(activeLink.type);
      const foundOpt = opts.find((o) => o.value === activeLink.value);
      const displayVal = foundOpt?.rawName || foundOpt?.label?.replace(/^#/, '') || activeLink.value;
      const suggested = `${typeInfo?.prefix || ''}${displayVal}`;
      const curTitle = titleInp.value.trim();
      if (!curTitle || curTitle === lastAutoSuggestedTitle) {
        titleInp.value = suggested;
        lastAutoSuggestedTitle = suggested;
      }
    }
    refreshLive();
  };

  const populateLinkValueOptions = (triggerSelection = false) => {
    if (!linkType || linkType === 'none') {
      linkValWrap?.classList.add('hidden');
      linkValCustom?.classList.add('hidden');
      return;
    }
    linkValWrap?.classList.remove('hidden');
    const opts = getLinkOptionsForType(linkType);
    const allowCustomText = !['collection', 'status'].includes(linkType);
    const hasExistingInOpts = opts.some((o) => o.value === linkValue);

    let html = opts.map((o) => (
      `<option value="${escAttr(o.value)}" ${o.value === linkValue ? 'selected' : ''}>${esc(o.label)}</option>`
    )).join('');
    if (allowCustomText) {
      const selectCustom = (!hasExistingInOpts && Boolean(linkValue)) || opts.length === 0;
      html += `<option value="__custom__" ${selectCustom ? 'selected' : ''}>✏️ Своё значение...</option>`;
    }
    linkValSel.innerHTML = html;

    const isCustomMode = linkValSel.value === '__custom__';
    linkValCustom?.classList.toggle('hidden', !isCustomMode);
    if (isCustomMode && linkValue && !hasExistingInOpts) {
      linkValCustom.value = linkValue;
    }
    if (triggerSelection) applyLinkAutoSelection(true);
  };

  populateLinkValueOptions(false);

  linkTypeSel?.addEventListener('change', () => {
    linkType = linkTypeSel.value;
    linkValue = '';
    populateLinkValueOptions(true);
  });
  linkValSel?.addEventListener('change', () => {
    const isCustom = linkValSel.value === '__custom__';
    linkValCustom?.classList.toggle('hidden', !isCustom);
    if (!isCustom) linkValue = linkValSel.value;
    applyLinkAutoSelection(true);
  });
  linkValCustom?.addEventListener('input', () => {
    linkValue = linkValCustom.value.trim();
    applyLinkAutoSelection(true);
  });
  overlay.querySelector('#sp-book-list')?.addEventListener('change', refreshCheckedCount);

  titleInp.addEventListener('input', refreshLive);
  alignSel.addEventListener('change', () => { currentAlign = alignSel.value; });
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
    const activeLink = resolveCurrentLink();

    const nextCfg = {
      ...cfg,
      shelfOverrides: { ...cfg.shelfOverrides },
      bookShelfMap: { ...cfg.bookShelfMap },
      extraShelves: [...cfg.extraShelves],
      manualShelves: [...cfg.manualShelves],
      hiddenShelves: (cfg.hiddenShelves || []).filter((id) => id !== shelfId),
    };

    if (applyAll) {
      nextCfg.defaultPlaqueColor = currentColor;
      nextCfg.defaultPlaqueTextColor = fgToSave;
      for (const k of Object.keys(nextCfg.shelfOverrides)) {
        nextCfg.shelfOverrides[k] = { ...nextCfg.shelfOverrides[k], plaqueColor: '', plaqueTextColor: '' };
      }
    }

    if (cfg.grouping === 'manual') {
      const entry = {
        id: shelfId,
        title: newTitle || 'Полка',
        bookIds: checkedBookIds,
        ...(activeLink ? { link: activeLink } : {}),
      };
      const idx = nextCfg.manualShelves.findIndex((s) => s.id === shelfId);
      if (idx >= 0) nextCfg.manualShelves[idx] = entry;
      else nextCfg.manualShelves.push(entry);
      nextCfg.manualShelves = nextCfg.manualShelves.map((ms) => (
        ms.id === shelfId ? ms : { ...ms, bookIds: ms.bookIds.filter((id) => !checkedBookIds.includes(id)) }
      ));
    } else {
      if (isNew) {
        nextCfg.extraShelves.push({
          id: shelfId,
          title: newTitle || 'Новая полка',
          ...(activeLink ? { link: activeLink } : {}),
        });
      } else {
        const exIdx = nextCfg.extraShelves.findIndex((s) => s.id === shelfId);
        if (exIdx >= 0) {
          const nextEx = { id: shelfId, title: newTitle || nextCfg.extraShelves[exIdx].title };
          if (activeLink) nextEx.link = activeLink;
          nextCfg.extraShelves[exIdx] = nextEx;
        }
      }
      for (const bid of checkedBookIds) {
        nextCfg.bookShelfMap[bid] = shelfId;
      }
      for (const prevBook of (shelf?.books || [])) {
        if (!checkedBookIds.includes(prevBook.id) && nextCfg.bookShelfMap[prevBook.id] === shelfId) {
          delete nextCfg.bookShelfMap[prevBook.id];
        }
      }
    }

    const nextOverride = {
      ...(nextCfg.shelfOverrides[shelfId] || {}),
      title: (!isNew && newTitle === shelf?.defaultTitle) ? '' : (newTitle || ''),
      plaqueColor: applyAll ? '' : currentColor,
      plaqueTextColor: applyAll ? '' : fgToSave,
      align: currentAlign,
      bookOrder: checkedBookIds,
    };
    if (activeLink) nextOverride.link = activeLink;
    else delete nextOverride.link;
    nextCfg.shelfOverrides[shelfId] = nextOverride;

    await callbacks.onUpdateConfig?.(nextCfg);
    close();
    showToast(isNew ? '✅ Новая полка добавлена' : '✅ Полка обновлена', 'success');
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
    const shelfBooks = shelf?.books || [];
    if (shelfBooks.length === 0) {
      const ok = await showConfirm(`Удалить пустую полку «${shelf?.title || 'Полка'}»?`, { okText: 'Удалить', danger: true });
      if (!ok) return;
      const nextCfg = applyDeleteShelfToConfig(cfg, shelf);
      await callbacks.onUpdateConfig?.(nextCfg);
      close();
      showToast('🗑️ Пустая полка удалена', 'info');
      return;
    }

    const otherShelves = (allShelves || []).filter((s) => s && s.id !== shelfId);
    const transferChoice = await openDeleteShelfTransferModal(shelf, otherShelves);
    if (!transferChoice) return;
    const nextCfg = applyDeleteShelfToConfig(cfg, shelf, transferChoice);
    await callbacks.onUpdateConfig?.(nextCfg);
    close();
    showToast('✅ Книги перемещены, полка удалена', 'success');
  });
}

// ═══════════════════════════════════════════════
//  12. ДОБАВЛЕНИЕ И РЕДАКТИРОВАНИЕ ДЕКОРА (ДО 280 PX)
// ═══════════════════════════════════════════════
export function openDecorConfigModal(shelves, cfg, callbacks, existingDecor = null) {
  const isEdit = Boolean(existingDecor && existingDecor.id);
  const overlay = document.createElement('div');
  overlay.className = 'overlay';
  overlay.setAttribute('role', 'dialog');
  overlay.setAttribute('aria-modal', 'true');

  let chosenType = existingDecor?.type || SHELF_DECORS[0].id;
  let customBlob = null;
  let existingAssetUrl = '';
  let tempBlobUrl = '';
  let size = existingDecor?.size || 78;
  const initialShelfId = existingDecor?.shelfId
    || shelves[existingDecor?.shelfIndex || 0]?.id
    || shelves[0]?.id
    || '';
  const initialPos = existingDecor?.position || 'right';

  const buildPositionOptions = (shelfId, selectedPos) => {
    const sh = shelves.find((s) => s.id === shelfId);
    const baseOpts = [
      { value: 'left', label: 'Слева (в начале полки)' },
      { value: 'center', label: 'По центру (между книгами)' },
      { value: 'right', label: 'Справа (в конце полки)' },
    ];
    if (sh && Array.isArray(sh.books) && sh.books.length > 1) {
      sh.books.forEach((b, idx) => {
        if (idx < sh.books.length - 1) {
          const shortTitle = (b.title || `Книга ${idx + 1}`).slice(0, 24);
          baseOpts.push({ value: `after:${idx + 1}`, label: `После кн. ${idx + 1} («${shortTitle}»)` });
        }
      });
    }
    return baseOpts.map((o) => `<option value="${escAttr(o.value)}" ${o.value === selectedPos ? 'selected' : ''}>${esc(o.label)}</option>`).join('');
  };

  overlay.innerHTML = `
    <div class="overlay-panel" style="width:min(95vw,520px);max-height:90dvh">
      <div class="overlay-header">
        <h2>${icon('sparkles', 16)} ${isEdit ? 'Изменить декоративный элемент' : 'Добавить декоративный элемент'}</h2>
        <button type="button" class="icon-btn dc-close">${icon('close', 16)}</button>
      </div>
      <div class="overlay-body">
        <div class="form-group">
          <label>Вид декора (предустановленный или своё изображение)</label>
          <div class="dc-presets-grid">
            ${SHELF_DECORS.map((d) => `
              <button type="button" class="dc-preset-btn ${(!existingDecor?.customAssetId && d.id === chosenType) ? 'active' : ''}" data-dc-type="${d.id}">
                ${renderDecorSvg(d.id, 38)}
                <span>${esc(d.label)}</span>
              </button>
            `).join('')}
          </div>
          <div class="mt-8">
            <input type="file" id="dc-custom-file" accept="image/*" class="hidden"/>
            <button type="button" id="dc-custom-btn" class="btn-secondary">
              ${icon('upload', 14)} ${existingDecor?.customAssetId ? 'Заменить своё изображение декора' : 'Загрузить своё изображение декора'}
            </button>
          </div>
        </div>

        <div class="form-group">
          <label>Размер рядом с корешком книги (<span id="dc-size-val">${size}</span> px, макс. ${MAX_DECOR_SIZE} px)</label>
          <div class="dc-size-stage">
            <div class="dc-size-shelf" style="min-height:240px">
              <div class="shelf-book shelf-book-spine dc-ref-book"
                   style="--book-w:32px;--book-h:172px;--spine-bg:#6e2323;--spine-bg-dark:#471414;--spine-fg:#f6e3ba">
                <div class="shelf-spine-author" style="font-size:6.8px"><span>Михаил</span><span>Булгаков</span></div>
                <div class="shelf-spine-title is-long">
                  <span class="shelf-spine-title-line">Мастер и</span>
                  <span class="shelf-spine-title-line">Маргарита</span>
                </div>
                <div class="shelf-spine-num">1</div>
              </div>
              <div id="dc-preview-box" class="dc-preview-box" style="height:${size}px">${renderDecorSvg(chosenType, size)}</div>
            </div>
            <div class="shelf-plank shelf-plank-oak-dark" style="height:14px"></div>
          </div>
          <input type="range" id="dc-size-range" min="32" max="${MAX_DECOR_SIZE}" value="${size}" class="mt-8"/>
        </div>

        <div class="form-row">
          <div class="form-group">
            <label>На какую полку</label>
            <select id="dc-shelf">
              ${shelves.map((s) => `<option value="${escAttr(s.id)}" ${s.id === initialShelfId ? 'selected' : ''}>${esc(s.title)}</option>`).join('')}
            </select>
          </div>
          <div class="form-group">
            <label>Расположение на полке</label>
            <select id="dc-pos">
              ${buildPositionOptions(initialShelfId, initialPos)}
            </select>
          </div>
        </div>

        <div class="flex gap-8 mt-8">
          ${isEdit ? `<button type="button" id="dc-delete" class="btn-secondary" style="width:auto">${icon('trash', 14)} Удалить</button>` : ''}
          <button type="button" id="dc-save" class="btn-primary" style="flex:1">
            ${icon(isEdit ? 'check' : 'plus', 15)} ${isEdit ? 'Сохранить изменения' : 'Поставить на полку'}
          </button>
        </div>
      </div>
    </div>
  `;

  document.body.appendChild(overlay);
  const close = () => {
    if (tempBlobUrl) URL.revokeObjectURL(tempBlobUrl);
    overlay.remove();
    untrackOverlay(overlay);
  };
  trackOverlay(overlay, { onClose: close });

  const previewBox = overlay.querySelector('#dc-preview-box');
  const sizeValEl = overlay.querySelector('#dc-size-val');
  const sizeRange = overlay.querySelector('#dc-size-range');
  const shelfSel = overlay.querySelector('#dc-shelf');
  const posSel = overlay.querySelector('#dc-pos');

  const renderPreview = () => {
    sizeValEl.textContent = String(size);
    previewBox.style.height = `${size}px`;
    const activeImgUrl = tempBlobUrl || existingAssetUrl;
    previewBox.innerHTML = activeImgUrl
      ? `<img src="${escAttr(activeImgUrl)}" alt="Декор" style="height:${size}px;width:auto;object-fit:contain"/>`
      : renderDecorSvg(chosenType, size);
  };

  if (existingDecor?.customAssetId) {
    getShelfAssetUrl(existingDecor.customAssetId).then((url) => {
      if (url && overlay.isConnected && !tempBlobUrl && chosenType === 'custom') {
        existingAssetUrl = url;
        renderPreview();
      }
    }).catch(() => {});
  }

  shelfSel?.addEventListener('change', () => {
    const prevPos = posSel.value;
    posSel.innerHTML = buildPositionOptions(shelfSel.value, prevPos);
  });

  overlay.querySelectorAll('[data-dc-type]').forEach((btn) => {
    btn.addEventListener('click', () => {
      chosenType = btn.dataset.dcType;
      customBlob = null;
      existingAssetUrl = '';
      if (tempBlobUrl) { URL.revokeObjectURL(tempBlobUrl); tempBlobUrl = ''; }
      if (!isEdit) {
        const preset = SHELF_DECORS.find((d) => d.id === chosenType);
        if (preset) { size = preset.defaultSize; sizeRange.value = String(size); }
      }
      overlay.querySelectorAll('[data-dc-type]').forEach((b) => b.classList.toggle('active', b === btn));
      renderPreview();
    });
  });

  const fileInp = overlay.querySelector('#dc-custom-file');
  overlay.querySelector('#dc-custom-btn').addEventListener('click', () => fileInp.click());
  fileInp.addEventListener('change', async () => {
    const file = fileInp.files?.[0];
    if (!file) return;
    customBlob = await resizeImageToBlob(file, 460, 460, 'image/png');
    if (tempBlobUrl) URL.revokeObjectURL(tempBlobUrl);
    tempBlobUrl = URL.createObjectURL(customBlob);
    chosenType = 'custom';
    overlay.querySelectorAll('[data-dc-type]').forEach((b) => b.classList.remove('active'));
    renderPreview();
  });

  sizeRange.addEventListener('input', () => {
    size = Number(sizeRange.value) || 78;
    renderPreview();
  });

  overlay.querySelector('.dc-close').addEventListener('click', close);

  overlay.querySelector('#dc-delete')?.addEventListener('click', async () => {
    if (!existingDecor) return;
    if (existingDecor.customAssetId) await removeShelfAsset(existingDecor.customAssetId);
    await callbacks.onUpdateConfig?.({
      ...cfg,
      decors: cfg.decors.filter((d) => d.id !== existingDecor.id),
    });
    close();
    showToast('🗑️ Декор удалён с полки', 'info');
  });

  overlay.querySelector('#dc-save').addEventListener('click', async () => {
    const id = isEdit ? existingDecor.id : ('dec_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 5));
    let customAssetId = (isEdit && chosenType === 'custom') ? (existingDecor.customAssetId || '') : '';

    if (customBlob) {
      if (customAssetId && customAssetId !== `shelf_decor_${id}`) {
        await removeShelfAsset(customAssetId);
      }
      customAssetId = `shelf_decor_${id}`;
      await saveShelfAssetBlob(customAssetId, customBlob);
    } else if (isEdit && existingDecor.customAssetId && chosenType !== 'custom') {
      await removeShelfAsset(existingDecor.customAssetId);
      customAssetId = '';
    }

    const presetLabel = SHELF_DECORS.find((d) => d.id === chosenType)?.label
      || (isEdit && existingDecor.label ? existingDecor.label : 'Свой декор');
    const rawPos = posSel.value || 'right';
    const updatedItem = {
      id,
      type: chosenType,
      label: presetLabel,
      customAssetId,
      shelfId: shelfSel?.value || '',
      shelfIndex: Math.max(0, shelfSel?.selectedIndex || 0),
      position: rawPos,
      size,
    };

    const nextDecors = isEdit
      ? cfg.decors.map((d) => (d.id === id ? updatedItem : d))
      : [...cfg.decors, updatedItem];

    await callbacks.onUpdateConfig?.({ ...cfg, decors: nextDecors });
    close();
    showToast(isEdit ? '✅ Декор обновлён' : '✅ Декор поставлен на полку', 'success');
  });
}

// ═══════════════════════════════════════════════
//  13. КОНСТРУКТОР СОБСТВЕННЫХ ГИРЛЯНД
// ═══════════════════════════════════════════════
export function openGarlandBuilderModal(shelves, cfg, callbacks, existingGarland = null) {
  const isEdit = Boolean(existingGarland && existingGarland.id);
  const gId = isEdit ? existingGarland.id : ('gar_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 5));

  const state = normalizeCustomGarland(existingGarland || {
    id: gId,
    name: 'Мои фонарики',
    mode: 'lantern',
    lanternShape: 'orb',
    lanternColor: '#ffe399',
    count: 12,
    size: 22,
    sag: 10,
    offsetY: 16,
    repeatMode: 'stretch',
    showWire: true,
    wireColor: '#1c140e',
    glow: true,
    glowColor: '#ffd060',
    shelfIds: [],
  });

  let pendingBlob = null;
  let previewUrl = '';

  const overlay = document.createElement('div');
  overlay.className = 'overlay';
  overlay.setAttribute('role', 'dialog');
  overlay.setAttribute('aria-modal', 'true');

  overlay.innerHTML = `
    <div class="overlay-panel" style="width:min(96vw,560px);max-height:92dvh">
      <div class="overlay-header">
        <h2>${icon('sparkles', 16)} ${isEdit ? 'Редактировать гирлянду' : 'Конструктор своей гирлянды'}</h2>
        <button type="button" class="icon-btn gb-close">${icon('close', 16)}</button>
      </div>
      <div class="overlay-body">
        <div class="home-mode-switch mb-12" style="display:flex;width:100%">
          <button type="button" class="home-mode-btn ${state.mode === 'lantern' ? 'active' : ''}" data-gb-mode="lantern" style="flex:1">🏮 1 фонарик → клонировать</button>
          <button type="button" class="home-mode-btn ${state.mode === 'strip' ? 'active' : ''}" data-gb-mode="strip" style="flex:1">🎗️ Готовая лента гирлянды</button>
        </div>

        <div class="form-group">
          <label>Живой предпросмотр на полке</label>
          <div class="gb-live-stage">
            <div class="gb-live-books">
              <div class="shelf-book shelf-book-spine" style="--book-w:30px;--book-h:104px;--spine-bg:#6e2323;--spine-bg-dark:#471414"></div>
              <div class="shelf-book shelf-book-spine" style="--book-w:32px;--book-h:112px;--spine-bg:#1e3557;--spine-bg-dark:#122038"></div>
              <div class="shelf-book shelf-book-spine" style="--book-w:28px;--book-h:98px;--spine-bg:#214d3d;--spine-bg-dark:#133025"></div>
              <div class="shelf-book shelf-book-spine" style="--book-w:34px;--book-h:110px;--spine-bg:#8f6528;--spine-bg-dark:#5e4016"></div>
            </div>
            <div class="shelf-plank shelf-plank-oak-dark" id="gb-live-plank" style="height:22px">
              <div id="gb-live-garland"></div>
              <span class="shelf-plaque" style="--plaque-bg:#b89149;--plaque-fg:#1e140a">
                <span class="shelf-plaque-text" id="gb-live-plaque-name">${esc(state.name)}</span>
              </span>
            </div>
          </div>
        </div>

        <div class="form-group">
          <label>Название гирлянды</label>
          <input type="text" id="gb-name" value="${escAttr(state.name)}" placeholder="Например: Тёплые бумажные фонарики"/>
        </div>

        <div id="gb-lantern-controls" class="${state.mode === 'lantern' ? '' : 'hidden'}">
          <div class="form-group">
            <label>Изображение одного фонарика (будет клонировано вдоль полки)</label>
            <div class="flex gap-8" style="flex-wrap:wrap">
              <button type="button" class="btn-secondary btn-small gb-shape-btn ${state.lanternShape === 'orb' ? 'active' : ''}" data-gb-shape="orb" style="width:auto">● Шар</button>
              <button type="button" class="btn-secondary btn-small gb-shape-btn ${state.lanternShape === 'drop' ? 'active' : ''}" data-gb-shape="drop" style="width:auto">💧 Лампа</button>
              <button type="button" class="btn-secondary btn-small gb-shape-btn ${state.lanternShape === 'star' ? 'active' : ''}" data-gb-shape="star" style="width:auto">★ Звезда</button>
              <button type="button" class="btn-secondary btn-small gb-shape-btn ${state.lanternShape === 'bell' ? 'active' : ''}" data-gb-shape="bell" style="width:auto">🔔 Колокольчик</button>
              <input type="color" id="gb-lantern-color" value="${escAttr(state.lanternColor)}" title="Цвет фонарика" style="width:36px;height:32px;padding:1px;border-radius:6px;cursor:pointer"/>
            </div>
            <div class="mt-8">
              <input type="file" id="gb-lantern-file" accept="image/*" class="hidden"/>
              <button type="button" id="gb-lantern-upload" class="btn-secondary">${icon('upload', 14)} Загрузить свой фонарик (PNG/WebP/JPG)</button>
            </div>
          </div>

          <div class="form-row">
            <div class="form-group">
              <label>Кол-во клонов на полке: <strong id="gb-count-val">${state.count}</strong></label>
              <input type="range" id="gb-count" min="3" max="24" value="${state.count}"/>
            </div>
            <div class="form-group">
              <label>Провисание дуг: <strong id="gb-sag-val">${state.sag} px</strong></label>
              <input type="range" id="gb-sag" min="0" max="26" value="${state.sag}"/>
            </div>
          </div>

          <div class="flex items-center gap-12 mb-12" style="flex-wrap:wrap">
            <label class="ai-proxy-check" style="margin:0">
              <input type="checkbox" id="gb-wire" ${state.showWire ? 'checked' : ''}/>
              <span>Нить гирлянды</span>
            </label>
            <input type="color" id="gb-wire-color" value="${escAttr(state.wireColor)}" title="Цвет нити" style="width:32px;height:28px;padding:1px;border-radius:6px"/>
            <label class="ai-proxy-check" style="margin:0">
              <input type="checkbox" id="gb-glow" ${state.glow ? 'checked' : ''}/>
              <span>Свечение</span>
            </label>
            <input type="color" id="gb-glow-color" value="${escAttr(state.glowColor)}" title="Цвет свечения" style="width:32px;height:28px;padding:1px;border-radius:6px"/>
          </div>
        </div>

        <div id="gb-strip-controls" class="${state.mode === 'strip' ? '' : 'hidden'}">
          <div class="form-group">
            <label>Изображение готовой гирлянды</label>
            <input type="file" id="gb-strip-file" accept="image/*" class="hidden"/>
            <button type="button" id="gb-strip-upload" class="btn-secondary">${icon('upload', 14)} Загрузить изображение гирлянды</button>
          </div>
          <div class="form-group">
            <label>Распределение вдоль полки</label>
            <select id="gb-repeat-mode">
              <option value="stretch" ${state.repeatMode === 'stretch' ? 'selected' : ''}>Растянуть одну гирлянду от края до края</option>
              <option value="repeat" ${state.repeatMode === 'repeat' ? 'selected' : ''}>Повторять секции вдоль всей полки</option>
            </select>
          </div>
        </div>

        <div class="form-row">
          <div class="form-group">
            <label>Размер / высота: <strong id="gb-size-val">${state.size} px</strong></label>
            <input type="range" id="gb-size" min="10" max="72" value="${state.size}"/>
          </div>
          <div class="form-group">
            <label>Высота крепления: <strong id="gb-offset-val">${state.offsetY} px</strong></label>
            <input type="range" id="gb-offset" min="-16" max="30" value="${state.offsetY}"/>
          </div>
        </div>

        <details class="mt-4 mb-12">
          <summary class="text-small" style="cursor:pointer;font-weight:700">
            Отображение по полкам (${state.shelfIds.length === 0 ? 'на всех полках' : `выбрано: ${state.shelfIds.length}`})
          </summary>
          <div class="form-hint mt-4 mb-8">Если не отмечена ни одна конкретная полка — гирлянда украшает все полки.</div>
          <div class="ms-book-list" id="gb-shelves-list" style="max-height:150px">
            ${shelves.map((s) => `
              <label class="ms-book-row">
                <input type="checkbox" value="${escAttr(s.id)}" ${state.shelfIds.includes(s.id) ? 'checked' : ''}/>
                <span>${esc(s.title)}</span>
              </label>
            `).join('')}
          </div>
        </details>

        <div class="flex gap-8 mt-8">
          ${isEdit ? `<button type="button" id="gb-del" class="btn-secondary" style="width:auto">${icon('trash', 14)} Удалить</button>` : ''}
          <button type="button" id="gb-save" class="btn-primary" style="flex:1">${icon('check', 15)} Сохранить и включить</button>
        </div>
      </div>
    </div>
  `;

  document.body.appendChild(overlay);
  const close = () => {
    if (previewUrl && pendingBlob) URL.revokeObjectURL(previewUrl);
    overlay.remove();
    untrackOverlay(overlay);
  };
  trackOverlay(overlay, { onClose: close });

  const liveGarlandHost = overlay.querySelector('#gb-live-garland');
  const renderLive = () => {
    const mockAssets = new Map();
    if (previewUrl) mockAssets.set('preview_asset', previewUrl);
    const previewState = { ...state, assetId: previewUrl ? 'preview_asset' : '' };
    if (previewState.mode === 'strip' && !previewUrl) {
      liveGarlandHost.innerHTML = '<div class="text-small text-muted" style="position:absolute;top:24px;left:0;right:0;text-align:center">Загрузите изображение ленты гирлянды ниже</div>';
      return;
    }
    liveGarlandHost.innerHTML = renderCustomGarlandHtml(previewState, mockAssets, '');
    overlay.querySelector('#gb-live-plaque-name').textContent = state.name || 'Моя гирлянда';
    overlay.querySelector('#gb-count-val').textContent = String(state.count);
    overlay.querySelector('#gb-sag-val').textContent = `${state.sag} px`;
    overlay.querySelector('#gb-size-val').textContent = `${state.size} px`;
    overlay.querySelector('#gb-offset-val').textContent = `${state.offsetY} px`;
  };

  if (state.assetId) {
    getShelfAssetUrl(state.assetId).then((url) => {
      if (url && overlay.isConnected && !pendingBlob) {
        previewUrl = url;
        renderLive();
      }
    }).catch(() => {});
  }
  renderLive();

  overlay.querySelectorAll('[data-gb-mode]').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.mode = btn.dataset.gbMode;
      overlay.querySelectorAll('[data-gb-mode]').forEach((b) => b.classList.toggle('active', b === btn));
      overlay.querySelector('#gb-lantern-controls').classList.toggle('hidden', state.mode !== 'lantern');
      overlay.querySelector('#gb-strip-controls').classList.toggle('hidden', state.mode !== 'strip');
      renderLive();
    });
  });

  overlay.querySelectorAll('[data-gb-shape]').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.lanternShape = btn.dataset.gbShape;
      overlay.querySelectorAll('[data-gb-shape]').forEach((b) => b.classList.toggle('active', b === btn));
      renderLive();
    });
  });

  overlay.querySelector('#gb-name').addEventListener('input', (e) => {
    state.name = e.target.value.trim() || 'Моя гирлянда';
    renderLive();
  });
  overlay.querySelector('#gb-lantern-color').addEventListener('input', (e) => {
    state.lanternColor = e.target.value;
    if (state.lanternShape === 'custom' && !previewUrl) state.lanternShape = 'orb';
    renderLive();
  });
  overlay.querySelector('#gb-count').addEventListener('input', (e) => { state.count = Number(e.target.value) || 12; renderLive(); });
  overlay.querySelector('#gb-sag').addEventListener('input', (e) => { state.sag = Number(e.target.value) || 0; renderLive(); });
  overlay.querySelector('#gb-size').addEventListener('input', (e) => { state.size = Number(e.target.value) || 22; renderLive(); });
  overlay.querySelector('#gb-offset').addEventListener('input', (e) => { state.offsetY = Number(e.target.value) || 16; renderLive(); });
  overlay.querySelector('#gb-wire').addEventListener('change', (e) => { state.showWire = e.target.checked; renderLive(); });
  overlay.querySelector('#gb-wire-color').addEventListener('input', (e) => { state.wireColor = e.target.value; renderLive(); });
  overlay.querySelector('#gb-glow').addEventListener('change', (e) => { state.glow = e.target.checked; renderLive(); });
  overlay.querySelector('#gb-glow-color').addEventListener('input', (e) => { state.glowColor = e.target.value; renderLive(); });
  overlay.querySelector('#gb-repeat-mode').addEventListener('change', (e) => { state.repeatMode = e.target.value; renderLive(); });

  const handleImagePick = async (file, maxW, maxH) => {
    if (!file) return;
    const blob = await resizeImageToBlob(file, maxW, maxH, 'image/png');
    if (previewUrl && pendingBlob) URL.revokeObjectURL(previewUrl);
    pendingBlob = blob;
    previewUrl = URL.createObjectURL(blob);
    if (state.mode === 'lantern') {
      state.lanternShape = 'custom';
      overlay.querySelectorAll('[data-gb-shape]').forEach((b) => b.classList.remove('active'));
    }
    renderLive();
  };

  const lanternFile = overlay.querySelector('#gb-lantern-file');
  overlay.querySelector('#gb-lantern-upload').addEventListener('click', () => lanternFile.click());
  lanternFile.addEventListener('change', () => handleImagePick(lanternFile.files?.[0], 180, 180));

  const stripFile = overlay.querySelector('#gb-strip-file');
  overlay.querySelector('#gb-strip-upload').addEventListener('click', () => stripFile.click());
  stripFile.addEventListener('change', () => handleImagePick(stripFile.files?.[0], 1200, 220));

  overlay.querySelector('.gb-close').addEventListener('click', close);

  overlay.querySelector('#gb-del')?.addEventListener('click', async () => {
    if (state.assetId) await removeShelfAsset(state.assetId);
    const nextList = cfg.customGarlands.filter((g) => g.id !== gId);
    const nextGarland = cfg.garland === `custom:${gId}` ? 'warm' : cfg.garland;
    await callbacks.onUpdateConfig?.({ ...cfg, customGarlands: nextList, garland: nextGarland });
    close();
    showToast('🗑️ Гирлянда удалена', 'info');
  });

  overlay.querySelector('#gb-save').addEventListener('click', async () => {
    if (state.mode === 'strip' && !pendingBlob && !state.assetId) {
      showToast('⚠️ Загрузите изображение гирлянды или переключитесь в режим клонирования фонарика', 'error');
      return;
    }
    let assetId = state.assetId || '';
    if (pendingBlob) {
      assetId = `shelf_garland_${gId}`;
      await saveShelfAssetBlob(assetId, pendingBlob);
    }
    const checkedShelves = [...overlay.querySelectorAll('#gb-shelves-list input:checked')].map((cb) => cb.value);
    const savedGarland = normalizeCustomGarland({
      ...state,
      id: gId,
      assetId,
      shelfIds: checkedShelves,
    });

    const nextList = isEdit
      ? cfg.customGarlands.map((g) => (g.id === gId ? savedGarland : g))
      : [...cfg.customGarlands, savedGarland];

    await callbacks.onUpdateConfig?.({
      ...cfg,
      customGarlands: nextList,
      garland: `custom:${gId}`,
    });
    close();
    showToast('✅ Собственная гирлянда сохранена и включена', 'success');
  });
}

// ═══════════════════════════════════════════════
//  14. СЕКЦИЯ «НАСТРОЙКА ПОЛОК» В НАСТРОЙКАХ И МОДАЛКЕ
// ═══════════════════════════════════════════════
export function renderShelvesSettingsMarkup(settings) {
  const cfg = ensureShelvesConfig(settings?.shelves);
  return `
    <div class="settings-section" id="set-shelves-section">
      <h3>${icon('layers', 15)} Настройка полок <span class="badge">фон · доски · книги · гирлянды · декор</span></h3>
      <p class="hint">Полноэкранные полки от края до края: статичный фон (портрет и альбом), цельная текстура досок, размер и толщина книг, конструктор гирлянд из фонариков и крупный декор до ${MAX_DECOR_SIZE} px.</p>

      <div class="form-group">
        <label>Сортировка полок по умолчанию</label>
        <select id="set-shelf-grouping">
          <option value="series" ${cfg.grouping === 'series' ? 'selected' : ''}>По сериям</option>
          <option value="collections" ${cfg.grouping === 'collections' ? 'selected' : ''}>По подборкам</option>
          <option value="tags" ${cfg.grouping === 'tags' ? 'selected' : ''}>По тегам</option>
          <option value="genres" ${cfg.grouping === 'genres' ? 'selected' : ''}>По жанрам</option>
          <option value="manual" ${cfg.grouping === 'manual' ? 'selected' : ''}>Вручную (свои и привязанные полки)</option>
        </select>
        ${cfg.hiddenShelves.length > 0 ? `
          <button type="button" id="set-shelf-restore-hidden" class="btn-secondary btn-small mt-8" style="width:auto">
            ↺ Восстановить удалённые авто-полки (${cfg.hiddenShelves.length})
          </button>
        ` : ''}
      </div>

      <div class="form-row">
        <div class="form-group">
          <label>Высота (размер) книг: <strong id="set-book-scale-val">${cfg.bookScale}%</strong></label>
          <input type="range" id="set-shelf-book-scale" min="70" max="145" step="5" value="${cfg.bookScale}"/>
        </div>
        <div class="form-group">
          <label>Толщина корешков: <strong id="set-spine-width-val">${cfg.spineWidthScale}%</strong></label>
          <input type="range" id="set-shelf-spine-width" min="55" max="165" step="5" value="${cfg.spineWidthScale}"/>
        </div>
      </div>

      <div class="form-group">
        <label>Статичный задний фон от края до края</label>
        <div class="shelf-swatch-row">
          ${SHELF_BACKGROUNDS.map((b) => `
            <button type="button" class="shelf-swatch ${cfg.background === b.id ? 'active' : ''}"
                    data-shelf-bg="${b.id}" style="background:${b.preview}">
              <span>${esc(b.label)}</span>
            </button>
          `).join('')}
        </div>
        <input type="file" id="set-shelf-bg-file" accept="image/*" class="hidden"/>
        <div class="flex gap-8 mt-8" style="flex-wrap:wrap">
          <button type="button" id="set-shelf-bg-upload" class="btn-secondary" style="flex:1;min-width:170px">${icon('upload', 14)} Свой фон: Портрет (9:16)</button>
          <button type="button" id="set-shelf-bg-upload-landscape" class="btn-secondary" style="flex:1;min-width:170px">${icon('upload', 14)} Свой фон: Альбом (16:9 · ПК/планшет)</button>
        </div>
      </div>

      <div class="form-group">
        <label>Стиль / текстура досок полок</label>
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
          <button type="button" id="set-shelf-plank-upload" class="btn-secondary" style="flex:1">${icon('upload', 14)} Загрузить и вырезать свою текстуру полки</button>
        </div>
        <div class="form-row mt-8">
          <div class="form-group">
            <label>Наложение своей текстуры</label>
            <select id="set-shelf-plank-mode">
              <option value="stretch" ${cfg.plankTextureMode === 'stretch' ? 'selected' : ''}>Цельная на всю полку (1 изображение)</option>
              <option value="cover" ${cfg.plankTextureMode === 'cover' ? 'selected' : ''}>Заполнение по ширине без искажения</option>
              <option value="repeat" ${cfg.plankTextureMode === 'repeat' ? 'selected' : ''}>Повтор текстуры (плитка)</option>
            </select>
          </div>
          <div class="form-group">
            <label>Толщина полки: <strong id="set-plank-h-val">${cfg.plankHeight} px</strong></label>
            <input type="range" id="set-shelf-plank-height" min="18" max="38" step="1" value="${cfg.plankHeight}"/>
          </div>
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
      </div>

      <div class="form-group">
        <label>Гирлянда на полках</label>
        <select id="set-shelf-garland">
          ${SHELF_GARLANDS.map((g) => `<option value="${g.id}" ${cfg.garland === g.id ? 'selected' : ''}>${esc(g.label)}</option>`).join('')}
          ${cfg.customGarlands.map((cg) => `<option value="custom:${escAttr(cg.id)}" ${cfg.garland === `custom:${cg.id}` ? 'selected' : ''}>✨ ${esc(cg.name)} (${cg.mode === 'lantern' ? `${cg.count} фонариков` : 'лента'})</option>`).join('')}
        </select>
        ${cfg.customGarlands.length > 0 ? `
          <div class="mt-8">
            ${cfg.customGarlands.map((cg) => `
              <div class="flex items-center gap-8 mb-8">
                <span class="flex-1 text-small">✨ <strong>${esc(cg.name)}</strong> · ${cg.mode === 'lantern' ? `${cg.count} шт. × ${cg.size}px` : `лента ${cg.size}px`}</span>
                <button type="button" class="btn-secondary btn-small" data-shelf-garland-edit="${escAttr(cg.id)}" style="width:auto">Изменить</button>
                <button type="button" class="icon-btn" data-shelf-garland-del="${escAttr(cg.id)}" aria-label="Удалить гирлянду">${icon('trash', 14)}</button>
              </div>
            `).join('')}
          </div>
        ` : ''}
        <button type="button" id="set-shelf-garland-create" class="btn-secondary mt-8">
          ${icon('sparkles', 14)} Создать свою гирлянду / клонировать фонарик
        </button>
      </div>

      <div class="form-group">
        <label>Декоративные элементы (${cfg.decors.length}, макс. ${MAX_DECOR_SIZE} px)</label>
        <div id="set-shelf-decors-list" class="mb-8">
          ${cfg.decors.map((d) => {
            const posLabel = d.position === 'left' ? 'слева'
              : d.position === 'center' ? 'по центру'
                : /^after:\d+$/.test(d.position) ? `после кн. ${d.position.split(':')[1]}`
                  : 'справа';
            return `
              <div class="flex items-center gap-8 mb-8">
                <span class="flex-1 text-small">${esc(d.label || d.type)} · ${d.size}px · ${posLabel}</span>
                <button type="button" class="btn-secondary btn-small" data-shelf-decor-edit="${escAttr(d.id)}" style="width:auto">Изменить</button>
                <button type="button" class="icon-btn" data-shelf-decor-del="${escAttr(d.id)}" aria-label="Удалить декор">${icon('trash', 14)}</button>
              </div>
            `;
          }).join('') || '<div class="text-small text-muted">Пока нет декоративных элементов на полках.</div>'}
        </div>
        <button type="button" id="set-shelf-decor-add" class="btn-secondary">${icon('plus', 14)} Добавить декор (размер до ${MAX_DECOR_SIZE} px)</button>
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

  root.querySelector('#set-shelf-grouping')?.addEventListener('change', (e) => update({ grouping: e.target.value }));
  root.querySelector('#set-shelf-restore-hidden')?.addEventListener('click', () => {
    update({ hiddenShelves: [], hiddenShelfTargets: {} });
    showToast('↺ Удалённые авто-полки восстановлены', 'info');
  });
  root.querySelector('#set-shelf-garland')?.addEventListener('change', (e) => update({ garland: e.target.value }));
  root.querySelector('#set-shelf-plank-mode')?.addEventListener('change', (e) => update({ plankTextureMode: e.target.value }));

  const bookScaleInp = root.querySelector('#set-shelf-book-scale');
  bookScaleInp?.addEventListener('input', () => {
    const lbl = root.querySelector('#set-book-scale-val');
    if (lbl) lbl.textContent = `${bookScaleInp.value}%`;
  });
  bookScaleInp?.addEventListener('change', () => update({ bookScale: Number(bookScaleInp.value) || 100 }));

  const spineWInp = root.querySelector('#set-shelf-spine-width');
  spineWInp?.addEventListener('input', () => {
    const lbl = root.querySelector('#set-spine-width-val');
    if (lbl) lbl.textContent = `${spineWInp.value}%`;
  });
  spineWInp?.addEventListener('change', () => update({ spineWidthScale: Number(spineWInp.value) || 100 }));

  const plankHInp = root.querySelector('#set-shelf-plank-height');
  plankHInp?.addEventListener('input', () => {
    const lbl = root.querySelector('#set-plank-h-val');
    if (lbl) lbl.textContent = `${plankHInp.value} px`;
  });
  plankHInp?.addEventListener('change', () => update({ plankHeight: Number(plankHInp.value) || 22 }));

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
  let requestedBgOrientation = 'portrait';
  root.querySelector('#set-shelf-bg-upload')?.addEventListener('click', () => {
    requestedBgOrientation = 'portrait';
    bgInp?.click();
  });
  root.querySelector('#set-shelf-bg-upload-landscape')?.addEventListener('click', () => {
    requestedBgOrientation = 'landscape';
    bgInp?.click();
  });
  bgInp?.addEventListener('change', async () => {
    const file = bgInp.files?.[0];
    bgInp.value = '';
    if (!file) return;
    const res = await openImageCropModal(file, {
      title: 'Обрезать статичный фон полок',
      initialOrientation: requestedBgOrientation,
      allowOrientationSwitch: true,
      returnMeta: true,
      applyLabel: 'Применить фон',
    });
    if (!res?.blob) return;
    const targetKey = res.orientation === 'landscape' ? 'shelf_bg_landscape' : 'shelf_bg';
    const saved = await saveShelfAssetBlob(targetKey, res.blob);
    if (!saved) {
      showToast('❌ Не удалось сохранить изображение фона', 'error');
      return;
    }
    await update({ background: 'custom' });
    showToast(
      res.orientation === 'landscape'
        ? '✅ Альбомный фон полок (16:9) сохранён и применён'
        : '✅ Вертикальный фон полок (9:16) сохранён и применён',
      'success'
    );
  });

  const plankInp = root.querySelector('#set-shelf-plank-file');
  root.querySelector('#set-shelf-plank-upload')?.addEventListener('click', () => plankInp?.click());
  plankInp?.addEventListener('change', async () => {
    const file = plankInp.files?.[0];
    plankInp.value = '';
    if (!file) return;
    const cropped = await openImageCropModal(file, {
      title: 'Вырезать текстуру доски полки',
      aspect: 8 / 1,
      outW: 1200,
      outH: 150,
      initialOrientation: 'plank',
      allowOrientationSwitch: false,
      applyLabel: 'Применить текстуру',
    });
    if (!cropped) return;
    const saved = await saveShelfAssetBlob('shelf_plank', cropped);
    if (!saved) {
      showToast('❌ Не удалось сохранить текстуру полки', 'error');
      return;
    }
    await update({ plankStyle: 'custom' });
    showToast('✅ Цельная текстура полок применена', 'success');
  });

  root.querySelector('#set-shelf-garland-create')?.addEventListener('click', () => {
    const cfg = getCfg();
    const shelves = buildShelvesData(books, collections, cfg);
    openGarlandBuilderModal(shelves, cfg, callbacks, null);
  });
  root.querySelectorAll('[data-shelf-garland-edit]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const cfg = getCfg();
      const target = cfg.customGarlands.find((g) => g.id === btn.dataset.shelfGarlandEdit);
      if (!target) return;
      const shelves = buildShelvesData(books, collections, cfg);
      openGarlandBuilderModal(shelves, cfg, callbacks, target);
    });
  });
  root.querySelectorAll('[data-shelf-garland-del]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const id = btn.dataset.shelfGarlandDel;
      const cfg = getCfg();
      const target = cfg.customGarlands.find((g) => g.id === id);
      if (target?.assetId) await removeShelfAsset(target.assetId);
      const nextList = cfg.customGarlands.filter((g) => g.id !== id);
      const nextActive = cfg.garland === `custom:${id}` ? 'warm' : cfg.garland;
      await update({ customGarlands: nextList, garland: nextActive });
    });
  });

  root.querySelector('#set-shelf-decor-add')?.addEventListener('click', () => {
    const cfg = getCfg();
    const shelves = buildShelvesData(books, collections, cfg);
    openDecorConfigModal(shelves, cfg, callbacks, null);
  });
  root.querySelectorAll('[data-shelf-decor-edit]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const cfg = getCfg();
      const target = cfg.decors.find((d) => d.id === btn.dataset.shelfDecorEdit);
      if (!target) return;
      const shelves = buildShelvesData(books, collections, cfg);
      openDecorConfigModal(shelves, cfg, callbacks, target);
    });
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
    <div class="overlay-panel" style="width:min(96vw,580px);max-height:90dvh">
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
