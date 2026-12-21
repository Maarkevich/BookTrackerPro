// 📦 BookTrackerPro — app.js
// 🔖 v3.8.8 | 2026-09-25
// 📝 Точка входа: навигация, рендеринг, события
//
//    Новое в 3.8.8:
//      — AI: прозрачное окно предпросмотра ответа — что применить в
//        карточку (чекбоксы полей + «сырой» ответ AI), как в Microlink
//      — AI: добавление книги — принимает ссылки http(s).:
//        Microlink → AI-обогащение → предпросмотр (фолбэк: web-поиск xKiro)
//      — AI: обложки — thumbnail поиска попадает в промпт и используется
//        как фолбэк; при недоступном CORS сохраняется http(s)-ссылка (P1-3)
//      — Извлечение: максимум полей — серия (название/номер/всего в серии),
//        цена с валютой, возраст, теги, обложка
//      — FAB → «AI функции»: AI-рекомендации с выбором контекста
//        (вся библиотека/статус/жанр/автор/издательство/серия/подборка/тег)
//        и «AI-отзыв по книге» (выбор книги → краткое мнение → развёрнутый
//        отзыв с опорой на книгу)
//
//    Новое в 3.8.7:
//      — AI (xKiro): исправлен CORS. Прямой вызов api.xkiro.com из браузера
//        невозможен (нет Access-Control-Allow-*), добавлена настройка
//        «URL CORS-прокси»; исправлены поля моделей (display_name) и
//        результатов поиска (faviconUrl/thumbnailUrl/publishedDate)
//
//    Новое в 3.8.6:
//      — Офлайн: добавление книги при отсутствии сети ставится
//        в очередь фоновой синхронизации (maybeEnqueueOfflineSync)
//      — «Удалить всё» (clearAllData) очищает и store pending-sync
//      — Установка: синхронные install-слушатели на уровне модуля +
//        подсказка «На экран Домой» для iPhone/iPad (iosInstallDecision)
//      — A11y: клавиатурная доступность карточек/модалок
//
//    Сохранено из 3.8.5:
//      — restoreCoverUrls, shelfMark, SVG-иконки, аккордеон drawer,
//        янтарные заголовки, разрыв циклов через utils.js
// ─────────────────────────────────────────────
import {
  openDB, loadBooks, putBook, deleteBookCascade, loadSettings, saveSettings,
  saveCover, loadCovers, changeBookStatus, applyStatusTransition,
  saveCoverFromUrl, getCover,
  BOOK_STATUSES, CURRENCIES,
  loadCollections, loadChallenges, loadTags, putTag, delTag,
  moveCollection, getNextCollectionOrder,
  exportAll, importAll, getDBSize,
  inspectIndexedDbCovers, deleteCoversByKeys, requestPersistentStorage,
  repairCovers, isValidCoverBlob,
  repairDanglingRefs, DBBlockedError,
  putPendingSync, getPendingSync, saveReviewForBook
} from './db.js';
import {
  validateISBN, cleanISBN, fetchBookByIsbn, searchBooks,
  isRussianISBN, formatISBN
} from './isbn.js';
import { startScanner, stopScanner } from './scanner.js';
import {
  renderContentTab, openContentForm, openContentDetail,
  deleteContentItem, updateContentStatus,
  platformIcon, CONTENT_TYPES, CONTENT_STATUSES
} from './content.js';
import { renderReviewsTab, openReviewForm, deleteReview, AI_REVIEW_FIX_SYSTEM } from './review.js';
import { renderStatsTab, renderCalendarTab, getPrevStatsSub } from './stats.js';
import {
  renderCollectionsList, renderCollectionDetail, openCollectionForm,
  openBookCollectionsPicker, openAddBooksToCollection,
  createCollection, updateCollection, deleteCollection,
  removeBookFromCol, renderDrawerFilters
} from './collections.js';
import {
  renderChallengesList, renderChallengeDetail, openChallengeForm,
  openAddBooksToChallenge, createChallenge, updateChallenge,
  deleteChallengeById, addChallengeNote, removeChallengeNote
} from './challenges.js';
import {
  getSeriesList, renderSeriesList, renderSeriesDetail,
  attachSeriesAutocomplete, getSeriesTotal
} from './series.js';
import {
  DEFAULT_SHELVES_CONFIG, PAGE_EDGE_PRESETS, ensureShelvesConfig, renderShelvesView,
  renderShelvesSettingsMarkup, bindShelvesSettingsEvents,
  openShelvesSettingsModal, saveShelfAssetBlob, removeShelfAsset, getShelfAssetUrl,
  openSpineCaptureAndCropModal, clearShelfAssetMemoryCache,
} from './shelves.js';
import { captureQuoteByPhoto, checkOcrSupport, prepareOcrOffline, isOcrReadyOffline, isOcrActive } from './ocr.js';
import {
  extractBookPreview, checkMicrolinkStatus, clearPreviewCache, setMicrolinkApiKey
} from './microlink.js';
// 🔖 3.8.7: AI через xKiro исправлен — настраиваемый URL CORS-прокси
// (xKiro не отдаёт Access-Control-Allow-*: из браузера нужен прокси).
// Используем namespace-импорт для совместимости с уже установленными SW/HTTP-кешами:
// старый ai.js без fetchPageViaWorker не должен ломать загрузку всего приложения.
import * as AiClient from './ai.js';
const {
  isAiConfigured, isAiModelConfigured, extractJson,
  getAiClient, migrateAiSettings, getActiveAiProfile, AI_BASE,
  AI_PROVIDER_DEFAULT_ENDPOINTS
} = AiClient;
const AiApiError = AiClient.AiApiError || class AiApiError extends Error {};
const getAiClientForTask = AiClient.getAiClientForTask || ((settings) => getAiClient(settings));
const resolveAiTaskConfig = AiClient.resolveAiTaskConfig || ((settings, _taskId, defPrompt = '') => ({
  profile: getActiveAiProfile(settings),
  prompt: defPrompt,
  isCustomPrompt: false,
  isCustomModel: false,
  isCustomProfile: false,
}));
const fetchPageViaWorker = AiClient.fetchPageViaWorker || (async () => {
  throw new AiApiError('AI-клиент устарел. Обновите приложение и повторите попытку.');
});
const onAiUsage = AiClient.onAiUsage || (() => () => {});
const normalizeAiUsageStats = AiClient.normalizeAiUsageStats || ((raw) => ({
  requests: Number(raw?.requests) || 0,
  promptTokens: Number(raw?.promptTokens) || 0,
  completionTokens: Number(raw?.completionTokens) || 0,
  totalTokens: Number(raw?.totalTokens) || 0,
  costUsd: Number(raw?.costUsd) || 0,
  byModel: (raw?.byModel && typeof raw.byModel === 'object') ? raw.byModel : {},
  updatedAt: raw?.updatedAt || '',
}));
const accumulateAiUsage = AiClient.accumulateAiUsage || ((prev) => normalizeAiUsageStats(prev));
const formatAiCostUsd = AiClient.formatAiCostUsd || ((v) => '$' + (Number(v) || 0).toFixed(4));
// 🔖 3.9.1 этап 5–6: клиентский extractor + AI-нормализация результата
import { extractPage, PAGE_QUALITY_STATUSES } from './extract.js';
import {
  AI_NORMALIZE_SYSTEM, normalizeAiResult, toPreviewData, isRussianSourceUrl, sourceTypeByDomain,
} from './normalize.js';
// 🔖 3.9.5: единый реестр источников для отчёта о загрузке страниц.
import { getSourceEntry, normalizeSourceHost } from './sources.js';
// 🔖 3.9.6: детерминированный ranking/дедупликация результатов поиска.
import { rankSearchResults } from './search-rank.js';
// 🔖 3.9.8: OCR → поиск книги (разбор распознанного текста + подтверждение).
import { analyzeOcrText, searchStrategies } from './ocr-search.js';
import { registerSW, setupOnlineIndicator, registerPendingSync } from './sw-register.js';
import { showConfirm, attachCustomSelect, attachDatePicker } from './uikit.js';
import { icon, statusIcon, contentTypeIcon, CONTENT_TYPE_ICONS, CONTENT_STATUS_ICONS } from './icons.js';
import {
   esc, safeUrl, safeLinkUrl, escAttr, showToast, debounce, sanitizeColor,
   coverPlaceholderHtml, applyCoverFallback,

  trackOverlay, untrackOverlay,
  consumePoppingState, hasOverlays, pushSentinel, closeTopOverlay, closeTopOverlayForBack,
  makeCardKeyboardAccessible,
  formatPrice, convertToDefault
} from './utils.js';

export { esc, showToast, trackOverlay, untrackOverlay, formatPrice, convertToDefault };
// 🔖 3.8.8: экспорт для тестов (прозрачное AI-превью, заполнение, обложки)
export { openAiDataPreview, fillFormFromAi, attachAiCover, AI_BOOK_FIELDS_SYSTEM };
// 🔖 3.9.1 этап 7: AI-отзыв (структура + раздельное применение частей)
export { AI_REVIEW_SYSTEM, openAiReviewWriter, AI_TASK_DEFINITIONS, openAiModelPickerModal, formatModelContext, formatModelPricing, renderAiUsagePanelHtml };

// ═══════════════════════════════════════════════
//  СОСТОЯНИЕ
// ═══════════════════════════════════════════════
// 🆕 P2-7: размер «окна» списка книг (полная пересборка без лимитов →
// рендер окна + «Показать ещё», сохранение scroll/focus)
export const BOOKS_PAGE_SIZE = 50;
let _booksListKey = null; // последний filter-ключ книжного списка

const S = {
  books: [], collections: [], challenges: [], tags: [],
  booksLimit: BOOKS_PAGE_SIZE,
  settings: {
    lrAppId: '', lrSecret: '', lrPartnerId: '', lrPartnerSecret: '',
    microlinkApiKey: '',
    xkiroApiKey: '', xkiroModel: '', xkiroBaseUrl: '', // 🔖 3.8.7: xkiroBaseUrl — URL CORS-прокси
    confetti: true, sound: true,
    defaultPlatform: 'youtube',
    bloggerMode: true,
    defaultCurrency: 'RUB',
    showPriceInCards: true, showPriceInDetail: true, showPriceInStats: true,
    showSaleInCards: true, showSaleInDetail: true, showSaleInStats: true, // 🆕 v3.9.1
    exchangeRates: { USD: 90, EUR: 98, KZT: 0.18, UAH: 2.2, GBP: 115 },
    ratesUpdated: '',
    homeViewMode: 'list',
    shelves: { ...DEFAULT_SHELVES_CONFIG },
    aiUsage: { requests: 0, promptTokens: 0, completionTokens: 0, totalTokens: 0, costUsd: 0, byModel: {}, updatedAt: '' },
  },
  currentTab: 'books',
  bookFilter: 'all',
  searchQuery: '', searchScope: 'all', searchBookTag: null,
  editingBookId: null,
  activeFilter: null,
  openSeries: null, openCollection: null, openChallenge: null,
  deferredPrompt: null,
};

// 🆕 v3.8.5: «Контент» вместо «Контент-план»
const SEARCH_SCOPES = [
  { id: 'all', icon: 'search', label: 'Всё' },
  { id: 'books', icon: 'library', label: 'Книги' },
  { id: 'content', icon: 'film', label: 'Контент' },
  { id: 'reviews', icon: 'pen', label: 'Отзывы' },
  { id: 'quotes', icon: 'quote', label: 'Цитаты' },
  { id: 'collections', icon: 'folder', label: 'Подборки' },
  { id: 'challenges', icon: 'trophy', label: 'Челленджи' },
  { id: 'series', icon: 'layers', label: 'Серии' },
  { id: 'tags', icon: 'tag', label: 'Теги' },
];

const BOOK_FORMATS = {
  paper: { icon: 'bookClosed', label: 'Бумажная' },
  ebook: { icon: 'smartphone', label: 'Электронная' },
  audio: { icon: 'headphones', label: 'Аудиокнига' },
};

// 🆕 v3.8.5: доп.оценки — SVG-иконки и новые имена
const EXTRA_RATINGS = [
  { id: 'bf-pepper',    icon: 'pepper',   label: 'Горячесть',   color: 'var(--red)' },
  { id: 'bf-tear',      icon: 'droplet',  label: 'Слезливость', color: 'var(--cyan)' },
  { id: 'bf-intrigue',  icon: 'mystery',  label: 'Интрига',     color: 'var(--purple)' },
  { id: 'bf-horror',    icon: 'facePalm', label: 'Жуткость',    color: 'var(--orange)' },
];

const TAB_TITLES = {
  books: 'Мои книги', content: 'Контент', reviews: 'Отзывы',
  calendar: 'Календарь', challenges: 'Челленджи', stats: 'Статистика',
  settings: 'Настройки', series: 'Серии', collections: 'Подборки',
};
const TAB_ICONS = {
  books: 'library', content: 'film', reviews: 'pen', calendar: 'calendar',
  challenges: 'trophy', stats: 'chart', settings: 'gear',
  series: 'layers', collections: 'folder',
};
const NAV_ICON_SIZES = {
  books: 22, content: 22, reviews: 20, calendar: 20, challenges: 20,
  stats: 20, settings: 18, series: 20, collections: 20,
};

// 🆕 v3.8.5: FAB-меню создания (🔖 3.8.8: + «AI функции»)
const FAB_ITEMS = [
  { id: 'book',       icon: 'bookClosed', label: 'Книга' },
  { id: 'content',    icon: 'film',       label: 'Контент' },
  { id: 'review',     icon: 'pen',        label: 'Отзыв' },
  { id: 'challenge',  icon: 'trophy',     label: 'Челлендж' },
  { id: 'series',     icon: 'layers',     label: 'Серия' },
  { id: 'collection', icon: 'folder',     label: 'Подборка' },
  { id: 'ai',         icon: 'sparkles',   label: 'AI функции' },
];

// ═══════════════════════════════════════════════
//  DOM
// ═══════════════════════════════════════════════
const $ = (s) => document.querySelector(s);
const $$ = (s) => document.querySelectorAll(s);
const DOM = {};
function camel(s) { return s.replace(/-([a-z])/g, (_, c) => c.toUpperCase()); }
function cacheDom() {
  ['backdrop','drawer','drawer-close','menu-btn','page-title','main-content',
   'search-toggle','search-bar','search-input','search-close',
   'search-scopes','search-book-tags','search-results',
   'add-btn','scan-btn',
   'form-overlay','form-title','form-back','form-close','form-body',
   'detail-overlay','detail-title','detail-back','detail-close','detail-body',
   'scanner-overlay','scanner-video','scanner-status','scanner-close',
   'scanner-manual-input','scanner-manual-btn',
   'content-overlay','content-form-title','content-form-close','content-form-body',
   'review-overlay','review-form-title','review-form-close','review-form-body',
   'cover-overlay','cover-close','cover-viewer-img','cover-viewer-title',
   'cover-photo-btn','cover-photo-input','cover-gallery-btn','cover-gallery-input',
   'toast','confetti-canvas','update-banner','install-banner','install-ios-banner',
   'drawer-version','drawer-offline','active-filters',
   'drawer-collections','drawer-series','drawer-filters','drawer-add-collection',
   'drawer-title-collections','drawer-title-series','drawer-title-filters',
   'nav-count-books','nav-count-content','nav-count-reviews','nav-count-challenges'
  ].forEach(id => { DOM[camel(id)] = document.getElementById(id); });
}

// ═══════════════════════════════════════════════
//  HISTORY API — жест «назад»
// ═══════════════════════════════════════════════
let _exitArmed = false;
let _exitTimer = null;

function setupBackGesture() {
  try {
    history.replaceState({ btpBase: true }, '');
    pushSentinel();
  } catch (e) {}
  window.addEventListener('popstate', () => {
    if (consumePoppingState()) return;
    // 🆕 P2-17: жест «назад» при открытом оверлее закрывает ВЕРХНИЙ
    // через его onClose (DOM-очистка, фокус/скролл) — но БЕЗ повторного
    // history.back(), чтобы не сделать двойную навигацию.
    if (hasOverlays()) { closeTopOverlayForBack(); return; }
    if (S.currentTab === 'stats') {
      const mc = DOM.mainContent;
      const prev = getPrevStatsSub(mc._statsSub || 'books');
      if (prev) { mc._statsSub = prev; renderTab('stats'); return; }
      mc._statsSub = 'books';
      S.currentTab = 'books';
      renderTab('books');
      pushSentinel();
      return;
    }
    if (!_exitArmed) {
      _exitArmed = true;
      showToast('🚪 Нажмите ещё раз для выхода', 'info');
      clearTimeout(_exitTimer);
      _exitTimer = setTimeout(() => {
        _exitArmed = false;
        if (!hasOverlays()) pushSentinel();
      }, 2000);
    }
  });
}

// ═══════════════════════════════════════════════
//  🆕 P2-4: экран «закрыта другая вкладка» (blocked IDB upgrade)
//  Вместо бесконечного скелетона при заблокированной миграции БД:
//  убираем skeleton, объясняем пользователю причину и даём кнопку retry.
//  Когда старая вкладка закроется, повторное открытие БД пройдёт успешно.
// ═══════════════════════════════════════════════
function showBlockedScreen() {
  const skeleton = document.getElementById('skeleton');
  if (skeleton) skeleton.remove();
  const mc = DOM.mainContent;
  if (mc) {
    mc.innerHTML = `
      <div class="empty-state">
        <div class="blocked-icon" aria-hidden="true">⏳</div>
        <div class="blocked-title">Обновление базы данных заблокировано</div>
        <p class="blocked-text">Другая вкладка BookTrackerPro всё ещё открыта.<br/>
        Закройте её или обновите, затем нажмите «Повторить».</p>
        <button id="blocked-retry-btn" class="btn btn-primary">Повторить</button>
      </div>`;
    setTimeout(() => {
      mc.querySelector('#blocked-retry-btn')?.addEventListener('click', () => window.location.reload());
    }, 0);
  }
}

// ═══════════════════════════════════════════════
//  ИНИЦИАЛИЗАЦИЯ
// ═══════════════════════════════════════════════
async function init() {
  cacheDom();
  bindEvents();

  // 🆕 v3.8.5: убираем «+ Новая подборка» из drawer
  DOM.drawerAddCollection?.remove();

// 🆕 P2-4: blocked upgrade больше НЕ оставляет skeleton навсегда.
  // Другая вкладка держит старую версию БД → показываем экран
  // «закройте другие вкладки» с кнопкой retry вместо бесконечного ожидания.
  try {
    await openDB();
  } catch (err) {
    if (err instanceof DBBlockedError) {
      showBlockedScreen();
      return;
    }
    // иная ошибка открытия БД (не из-за блокировки) — общий экран ошибки
    console.error('[DB] init open error:', err);
    const skeleton = document.getElementById('skeleton');
    if (skeleton) skeleton.remove();
    const mc = DOM.mainContent;
    if (mc) mc.innerHTML = '<div class="empty-state">⚠️ Не удалось открыть базу данных<br><span class="small text-muted">Обновите страницу и попробуйте ещё раз.</span></div>';
    return;
  }
  // 🆕 v3.9.17: просим браузер сделать хранилище ПОСТОЯННЫМ, чтобы он не удалял базу при нехватке места
  // (на планшетах Xiaomi иначе возможна полная потеря данных: приложение выглядит «как только установленное»)
  requestPersistentStorage().then((st) => { S.storageStatus = st; }).catch(() => {});
  const repaired = await repairCovers();
  if (repaired > 0) console.log('[Cover] Удалено битых обложек: ' + repaired);
  // 🆕 P1-8: чистим dangling bookIds в подборках/челленджах (ссылки на удалённые книги)
  const repairedRefs = await repairDanglingRefs();
  if (repairedRefs > 0) console.log('[Refs] Исправлено коллекций/челленджей: ' + repairedRefs);

  // 🆕 P1-5: ошибка чтения IndexedDB больше НЕ маскируется пустой библиотекой —
  // показываем явное сообщение вместо «успешно загруженной» пустоты.
  try {
    S.books = await loadBooks();
    await restoreCoverUrls(S.books);
    S.collections = await loadCollections();
    S.challenges = await loadChallenges();
    S.tags = await loadTags();

    const saved = await loadSettings();
    if (saved) Object.assign(S.settings, migrateAiSettings(saved));
    if (S.settings.microlinkApiKey) setMicrolinkApiKey(S.settings.microlinkApiKey);
  } catch (err) {
    console.error('[DB] init data load error:', err);
    const skeleton = document.getElementById('skeleton');
    if (skeleton) skeleton.remove();
    const mc = DOM.mainContent;
    if (mc) mc.innerHTML = '<div class="empty-state">⚠️ Не удалось загрузить данные<br><span class="small text-muted">Ошибка базы данных. Попробуйте обновить страницу.</span></div>';
    return;
  }

  try {
    const v = await (await fetch('version.json')).json();
    if (DOM.drawerVersion) DOM.drawerVersion.textContent = 'v' + v.version;
  } catch { /* offline */ }

  registerSW();
  setupOnlineIndicator(showToast);
  maybeShowInstallBanner();
  setupBackGesture();
  updateOfflineIndicator();
  injectNavIcons();
  bindDrawerAccordion();
  renderDrawer();

  const skeleton = document.getElementById('skeleton');
  if (skeleton) skeleton.remove();

  renderTab('books');
  document.addEventListener('data-changed', refreshData);
  handleManifestShortcuts();
  setTimeout(() => { try { maybeShowBackupReminder(); } catch { /* ignore */ } }, 4000);
}

// ═══════════════════════════════════════════════
//  🆕 v3.9.17: РЕЗЕРВНАЯ КОПИЯ — единый экспорт и напоминание
// ═══════════════════════════════════════════════
const LS_LAST_EXPORT = 'btp_last_export_at';
const LS_BACKUP_SNOOZE = 'btp_backup_snooze_until';
const BACKUP_REMINDER_DAYS = 7;

export async function runExportBackup() {
  try {
    // 🆕 P2-1: exportAll отклоняется при сбое чтения ЛЮБОГО store —
    // неполный backup не скачивается и не показывается «успех».
    const data = await exportAll();
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
    // 🆕 P2-9: triggerDownload revoke'ит object URL после click/tick
    const url = triggerDownload(blob, `booktracker-backup-${new Date().toISOString().slice(0, 10)}.json`);
    if (!url) { console.error('[export] no download url'); return false; }
    try { localStorage.setItem(LS_LAST_EXPORT, String(Date.now())); } catch { /* ignore */ }
    showToast('📤 Экспортировано', 'success');
    return true;
  } catch (e) {
    console.error('[export]', e);
    showToast('❌ Ошибка экспорта: данные не выгружены (неполный backup не создаётся)', 'error');
    return false;
  }
}

export function shouldShowBackupReminder(bookCount, lastExportMs, snoozeUntilMs, nowMs = Date.now()) {
  if (bookCount < 5) return false;
  if (snoozeUntilMs && nowMs < snoozeUntilMs) return false;
  if (!lastExportMs) return true;
  return (nowMs - lastExportMs) > BACKUP_REMINDER_DAYS * 86400000;
}

function maybeShowBackupReminder() {
  if (document.getElementById('backup-reminder')) return;
  let last = 0;
  let snooze = 0;
  try {
    last = Number(localStorage.getItem(LS_LAST_EXPORT)) || 0;
    snooze = Number(localStorage.getItem(LS_BACKUP_SNOOZE)) || 0;
  } catch { /* ignore */ }
  const count = S.books.filter((b) => b.id !== '__no_book__').length;
  if (!shouldShowBackupReminder(count, last, snooze)) return;

  const bar = document.createElement('div');
  bar.id = 'backup-reminder';
  bar.className = 'backup-reminder';
  bar.setAttribute('role', 'status');
  bar.innerHTML = `
    <div class="backup-reminder-text">💾 ${last ? 'Давно не было резервной копии' : 'Резервной копии ещё нет'} — сохраните библиотеку в файл, чтобы не потерять данные.</div>
    <div class="backup-reminder-actions">
      <button type="button" class="btn-primary btn-small" data-br="save" style="width:auto">Сохранить</button>
      <button type="button" class="btn-secondary btn-small" data-br="later" style="width:auto">Позже</button>
    </div>
  `;
  document.body.appendChild(bar);
  bar.querySelector('[data-br="save"]')?.addEventListener('click', async () => {
    if (await runExportBackup()) bar.remove();
  });
  bar.querySelector('[data-br="later"]')?.addEventListener('click', () => {
    try { localStorage.setItem(LS_BACKUP_SNOOZE, String(Date.now() + 3 * 86400000)); } catch { /* ignore */ }
    bar.remove();
  });
}

// ═══════════════════════════════════════════════
//  🆕 v3.8.5: АККОРДЕОН DRAWER (Подборки/Серии/Фильтры)
// ═══════════════════════════════════════════════
function collapseDrawerAccordions() {
  const pairs = [
    ['drawerTitleCollections', 'drawerCollections'],
    ['drawerTitleSeries', 'drawerSeries'],
    ['drawerTitleFilters', 'drawerFilters'],
  ];
  pairs.forEach(([t, l]) => {
    const title = DOM[t];
    const list = DOM[l];
    if (!title || !list) return;
    list.classList.add('hidden');
    title.classList.remove('open');
    title.setAttribute('aria-expanded', 'false');
  });
}

function bindDrawerAccordion() {
  const pairs = [
    ['drawerTitleCollections', 'drawerCollections'],
    ['drawerTitleSeries', 'drawerSeries'],
    ['drawerTitleFilters', 'drawerFilters'],
  ];
  pairs.forEach(([t, l]) => {
    let title = DOM[t];
    const list = DOM[l];
    if (!title || !list) return;

    // Клонируем узел, чтобы сбросить старые обработчики
    // (навигация из 3.8.4), если они остались в bindEvents
    const clone = title.cloneNode(true);
    title.replaceWith(clone);
    DOM[t] = clone;

    // По умолчанию списки подборок, серий и фильтров всегда скрыты
    list.classList.add('hidden');
    clone.classList.remove('open');
    clone.setAttribute('aria-expanded', 'false');

    clone.addEventListener('click', () => {
      const nowOpen = list.classList.toggle('hidden') === false;
      clone.classList.toggle('open', nowOpen);
      clone.setAttribute('aria-expanded', String(nowOpen));
    });
  });
}

// 🆕 v3.8.4: восстановление Object URL обложек из IndexedDB
const _coverUrlCache = new Map();
// 🆕 P2-8: batch-загрузка обложек одной транзакцией вместо N вызовов
// getCover() (N+1 старт). loadCovers заполняет Map<bookId, Blob> один раз.
export async function restoreCoverUrls(books) {
  if (!Array.isArray(books) || books.length === 0) return;
  const pending = [];
  for (const book of books) {
    if (_coverUrlCache.has(book.id)) {
      book.coverUrl = _coverUrlCache.get(book.id);
    } else {
      pending.push(book);
    }
  }
  if (pending.length === 0) return;
  const covers = await loadCovers(pending.map((b) => b.id));
  for (const book of pending) {
    const blob = covers.get(book.id);
    if (blob) {
      const url = URL.createObjectURL(blob);
      cacheCoverUrl(book.id, url);
      book.coverUrl = url;
    } else if (book.coverUrl && book.coverUrl.startsWith('blob:')) {
      book.coverUrl = '';
    }
  }
}
// 🆕 P2-9: централизованный lifecycle object URL обложек/экспорта.
function safeRevoke(url) {
  if (typeof url === 'string' && url.startsWith('blob:')) {
    try { URL.revokeObjectURL(url); } catch { /* noop */ }
  }
}
// При замене обложки предыдущий URL книги отзывается, а не копится в кэше.
export function cacheCoverUrl(bookId, url) {
  if (!bookId || !url) return;
  const prev = _coverUrlCache.get(bookId);
  if (prev && prev !== url) safeRevoke(prev);
  _coverUrlCache.set(bookId, url);
}
// Удаление книги: освобождаем её object URL из кэша.
export function revokeCoverUrlForBook(bookId) {
  const url = _coverUrlCache.get(bookId);
  if (!url) return false;
  safeRevoke(url);
  _coverUrlCache.delete(bookId);
  return true;
}
// Выгрузка всех закэшированных URL (unload/controlled refresh).
export function revokeAllCoverUrls() {
  const urls = Array.from(_coverUrlCache.values());
  _coverUrlCache.clear();
  for (const url of urls) safeRevoke(url);
  return urls.length;
}
// 🆕 P2-9: экспорт JSON — object URL отзываем после click/download tick.
export function triggerDownload(blob, filename) {
  const a = document.createElement('a');
  const url = URL.createObjectURL(blob);
  a.href = url;
  a.download = filename;
  a.click();
  setTimeout(() => safeRevoke(url), 0);
  return url;
}
// 🆕 P2-9: при выгрузке страницы не оставляем blob: URL висеть в памяти.
window.addEventListener('pagehide', () => revokeAllCoverUrls());

async function refreshData() {
  // 🆕 P1-5: ошибка чтения не маскируется пустым состоянием
  try {
    S.books = await loadBooks();
    await restoreCoverUrls(S.books);
    S.collections = await loadCollections();
    S.challenges = await loadChallenges();
    S.tags = await loadTags();
  } catch (err) {
    console.error('[DB] refreshData error:', err);
    showToast('⚠️ Не удалось обновить данные: ошибка базы данных', 'error');
    return;
  }
  renderDrawer();
  renderTab(S.currentTab);
}

function updateOfflineIndicator() {
  if (!DOM.drawerOffline) return;
  DOM.drawerOffline.classList.toggle('hidden', navigator.onLine);
  window.addEventListener('offline', () => DOM.drawerOffline.classList.remove('hidden'));
  window.addEventListener('online', () => DOM.drawerOffline.classList.add('hidden'));
}

// ═══════════════════════════════════════════════
//  СОБЫТИЯ
// ═══════════════════════════════════════════════
function bindEvents() {
  DOM.menuBtn.addEventListener('click', () => toggleDrawer(true));
  DOM.backdrop.addEventListener('click', () => toggleDrawer(false));
  DOM.drawerClose.addEventListener('click', () => toggleDrawer(false));

  $$('.nav-item[data-tab]').forEach(btn => {
    btn.addEventListener('click', () => {
      S.activeFilter = null;
      S.openSeries = null; S.openCollection = null; S.openChallenge = null;
      renderTab(btn.dataset.tab);
      toggleDrawer(false);
    });
  });

  DOM.drawerTitleCollections?.addEventListener('click', () => {
    S.openCollection = null; renderTab('collections'); toggleDrawer(false);
  });
  DOM.drawerTitleSeries?.addEventListener('click', () => {
    S.openSeries = null; renderTab('series'); toggleDrawer(false);
  });
  DOM.drawerTitleFilters?.addEventListener('click', () => {
    S.activeFilter = null; renderTab('books'); toggleDrawer(false);
  });
  // 🆕 v3.8.5: drawerAddCollection удалён — обработчик не нужен

  // Глобальный поиск
  DOM.searchToggle.addEventListener('click', () => {
    if (DOM.searchBar.classList.contains('hidden')) openGlobalSearch();
    else closeGlobalSearch();
  });
  DOM.searchClose.addEventListener('click', closeGlobalSearch);
  DOM.searchInput.addEventListener('input', debounce(() => {
    S.searchQuery = DOM.searchInput.value.trim().toLowerCase();
    performGlobalSearch();
  }, 250));

  // 🆕 v3.8.5: FAB «+» → меню создания
  DOM.addBtn.addEventListener('click', () => toggleFabMenu());
  DOM.scanBtn.addEventListener('click', () => openScanner());

  // Закрытие оверлеев
  DOM.formClose.addEventListener('click', () => closeOverlay(DOM.formOverlay));
  DOM.formBack?.addEventListener('click', () => closeOverlay(DOM.formOverlay));
  DOM.detailClose.addEventListener('click', () => closeOverlay(DOM.detailOverlay));
  DOM.detailBack?.addEventListener('click', () => closeOverlay(DOM.detailOverlay));
  DOM.scannerClose.addEventListener('click', () => closeScanner());
  DOM.contentFormClose.addEventListener('click', () => closeOverlay(DOM.contentOverlay));
  DOM.reviewFormClose.addEventListener('click', () => closeOverlay(DOM.reviewOverlay));
  DOM.coverClose.addEventListener('click', () => closeOverlay(DOM.coverOverlay));

  [DOM.formOverlay, DOM.detailOverlay, DOM.scannerOverlay,
   DOM.contentOverlay, DOM.reviewOverlay].forEach(ov => {
    ov.addEventListener('click', (e) => {
      if (e.target === ov) (ov === DOM.scannerOverlay ? closeScanner() : closeOverlay(ov));
    });
  });
  DOM.coverOverlay.addEventListener('click', (e) => {
    if (e.target === DOM.coverOverlay) closeOverlay(DOM.coverOverlay);
  });

  // Сканер: ручной ввод
  DOM.scannerManualBtn.addEventListener('click', () => {
    const v = DOM.scannerManualInput.value.trim();
    if (v) handleIsbnLookup(v);
  });
  DOM.scannerManualInput.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') { const v = DOM.scannerManualInput.value.trim(); if (v) handleIsbnLookup(v); }
  });

  // Обложка: камера + галерея
  DOM.coverPhotoBtn.addEventListener('click', () => DOM.coverPhotoInput.click());
  DOM.coverPhotoInput.addEventListener('change', handleCoverPhotoChange);
  DOM.coverGalleryBtn.addEventListener('click', () => DOM.coverGalleryInput.click());
  DOM.coverGalleryInput.addEventListener('change', handleCoverPhotoChange);

  document.addEventListener('btp-stats-sub', () => { pushSentinel(); });

  // PWA установка
  $('#install-apply')?.addEventListener('click', () => {
    if (S.deferredPrompt) { S.deferredPrompt.prompt(); S.deferredPrompt = null; DOM.installBanner.classList.add('hidden'); }
  });
  $('#install-dismiss')?.addEventListener('click', () => DOM.installBanner.classList.add('hidden'));
  $('#install-ios-dismiss')?.addEventListener('click', () => dismissIosInstallBanner());

  // Escape (🆕 v3.8.5: сначала закрываем FAB-меню)
  // 🆕 P2-17: единый lifecycle — все оверлеи (статические и динамические)
  // закрываются через верхний элемент back-стека (closeTopOverlay),
  // а не по chain из захардкоженных ID (это чинило «закрытие не того слоя»
  // при вложенных оверлеях).
  document.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape') return;
    if (document.querySelector('.fab-menu')) { closeFabMenu(); return; }
    if (hasOverlays()) { closeTopOverlay(); return; }
    if (!DOM.searchBar.classList.contains('hidden')) closeGlobalSearch();
    else if (DOM.drawer.classList.contains('open')) toggleDrawer(false);
    closeStatusDropdown();
  });

  // Клик вне — закрыть FAB-меню и dropdown статуса
  document.addEventListener('click', (e) => {
    if (!e.target.closest('.fab-menu') && !e.target.closest('#add-btn')) closeFabMenu();
    if (!e.target.closest('.status-dropdown') && !e.target.closest('.status-btn')) closeStatusDropdown();
  });
}

// ═══════════════════════════════════════════════
//  SVG-ИКОНКИ В ХРОМЕ + ШОРТКАТЫ МАНИФЕСТА
// ═══════════════════════════════════════════════
function injectNavIcons() {
  $$('.nav-item[data-tab]').forEach(btn => {
    const ic = btn.querySelector('.nav-icon');
    const name = TAB_ICONS[btn.dataset.tab];
    const size = NAV_ICON_SIZES[btn.dataset.tab] || 20;
    if (ic && name) ic.innerHTML = icon(name, size);
  });

  // 🆕 v3.8.5: переименование «Контент-план» → «Контент» в drawer
  const contentNav = document.querySelector('.nav-item[data-tab="content"]');
  if (contentNav) {
    contentNav.innerHTML = `<span class="nav-icon">${icon('film', 22)}</span> Контент <span class="nav-count" id="nav-count-content"></span>`;
  }

  const logo = $('.drawer-logo');
  if (logo) logo.innerHTML = icon('bookOpen', 26);

  DOM.searchToggle.innerHTML = icon('search', 20);
  DOM.scanBtn.innerHTML = icon('camera', 20);
  DOM.addBtn.innerHTML = icon('plus', 22);
  DOM.menuBtn.innerHTML = icon('menu', 20);
  DOM.drawerClose.innerHTML = icon('close', 18);

  if (DOM.drawerTitleCollections) DOM.drawerTitleCollections.innerHTML = icon('folder', 13) + ' Подборки <span class="drawer-arrow">' + icon('chevronRight', 11) + '</span>';
  if (DOM.drawerTitleSeries) DOM.drawerTitleSeries.innerHTML = icon('layers', 13) + ' Серии <span class="drawer-arrow">' + icon('chevronRight', 11) + '</span>';
  if (DOM.drawerTitleFilters) DOM.drawerTitleFilters.innerHTML = icon('filter', 13) + ' Фильтры <span class="drawer-arrow">' + icon('chevronRight', 11) + '</span>';

  if (DOM.formBack) DOM.formBack.innerHTML = icon('arrowLeft', 18);
  if (DOM.detailBack) DOM.detailBack.innerHTML = icon('arrowLeft', 18);

  ['form-close','detail-close','scanner-close','content-form-close',
   'review-form-close','cover-close'].forEach(id => {
    const el = document.getElementById(id);
    if (el) el.innerHTML = icon('close', 18);
  });

  const backBtn = document.getElementById('back-btn');
  if (backBtn) backBtn.innerHTML = icon('arrowLeft', 20);
  const searchClose = document.getElementById('search-close');
  if (searchClose) searchClose.innerHTML = icon('close', 18);
  ['microlink-preview-close', 'sync-close'].forEach(id => {
    const el = document.getElementById(id);
    if (el) el.innerHTML = icon('close', 18);
  });
  ['update-dismiss', 'install-dismiss'].forEach(id => {
    const el = document.getElementById(id);
    if (el) el.innerHTML = icon('close', 16);
  });
}

function handleManifestShortcuts() {
  const params = new URLSearchParams(location.search);
  const action = params.get('action');
  const tab = params.get('tab');
  if (action === 'add') setTimeout(() => openBookForm(), 300);
  else if (action === 'scan') setTimeout(() => openScanner(), 300);
  else if (tab && TAB_TITLES[tab]) renderTab(tab);
  if (action || tab) history.replaceState({}, '', location.pathname);
}

// ═══════════════════════════════════════════════
//  ГЛОБАЛЬНЫЙ ПОИСК
// ═══════════════════════════════════════════════
function openGlobalSearch() {
  DOM.mainContent.classList.add('hidden');
  DOM.searchBar.classList.remove('hidden');
  renderSearchScopes();
  renderSearchBookTags();
  performGlobalSearch();
  setTimeout(() => DOM.searchInput.focus(), 50);
}
function closeGlobalSearch() {
  DOM.searchBar.classList.add('hidden');
  DOM.searchResults.classList.add('hidden');
  DOM.mainContent.classList.remove('hidden');
  DOM.searchInput.value = '';
  S.searchQuery = '';
  S.searchBookTag = null;
}
function renderSearchScopes() {
  DOM.searchScopes.innerHTML = SEARCH_SCOPES.map(s => `
    <button class="scope-chip ${S.searchScope === s.id ? 'active' : ''}" data-scope="${s.id}">
      ${icon(s.icon, 13)} ${s.label}
    </button>
  `).join('');
  DOM.searchScopes.querySelectorAll('[data-scope]').forEach(chip => {
    chip.addEventListener('click', () => {
      S.searchScope = chip.dataset.scope;
      if (S.searchScope !== 'books') S.searchBookTag = null;
      renderSearchScopes();
      renderSearchBookTags();
      performGlobalSearch();
    });
  });
}
function renderSearchBookTags() {
  if (S.searchScope !== 'books') {
    DOM.searchBookTags.classList.add('hidden');
    DOM.searchBookTags.innerHTML = '';
    return;
  }
  DOM.searchBookTags.classList.remove('hidden');
  if (S.tags.length === 0) {
    DOM.searchBookTags.innerHTML = '<span class="text-small text-muted" style="padding:2px 4px">Тегов пока нет — добавьте в форме книги</span>';
    return;
  }
  DOM.searchBookTags.innerHTML = S.tags.map(t => {
    const color = sanitizeColor(t.color);
    return `
      <button class="booktag-chip ${S.searchBookTag === t.name ? 'active' : ''}"
              data-booktag="${esc(t.name)}"
              style="color:${color};border-color:${color}55">
        ${icon('tag', 11)} ${esc(t.name)}
      </button>`;
  }).join('');
  DOM.searchBookTags.querySelectorAll('[data-booktag]').forEach(chip => {
    chip.addEventListener('click', () => {
      S.searchBookTag = S.searchBookTag === chip.dataset.booktag ? null : chip.dataset.booktag;
      renderSearchBookTags();
      performGlobalSearch();
    });
  });
}
// 🆕 P2-5: экспорт чистой функции поиска — уменьшение дублирования
// для тестов и единая точка правды глобального поиска.
export function matchesBook(b, q) {
  if (!q) return true;
  // 🆕 P2-5: ISBN-подобный запрос сравнивается после нормализации:
  // cleanISBN убирает пробелы/дефисы/en-em dash и нормализует регистр X,
  // поэтому форматированный ввод находит чистую запись и наоборот.
  const isbnHit = (b.isbn || '').includes(q) || isIsbnLike(q) && cleanIsbnMatch(b.isbn, q);
  return b.title.toLowerCase().includes(q) ||
    b.author.toLowerCase().includes(q) ||
    isbnHit ||
    (b.genre || '').toLowerCase().includes(q) ||
    (b.publisher || '').toLowerCase().includes(q) ||
    (b.series || '').toLowerCase().includes(q) ||
    (b.tags || []).some(t => t.toLowerCase().includes(q)) ||
    (b.tropes || []).some(t => t.toLowerCase().includes(q));
}
// 🆕 P2-5: запрос похож на ISBN, если после cleanISBN остаются
// только цифры и/или X и длина достаточно осмысленна (≥ 4 символов).
function isIsbnLike(q) {
  const s = cleanISBN(q);
  return s.length >= 4 && /^[0-9X]+$/.test(s);
}
// 🆕 P2-5: нормализованное сравнение ISBN — чистая запись находит
// форматированную и наоборот (включая X vs x и en/em dash).
function cleanIsbnMatch(bookIsbn, q) {
  const cleanQ = cleanISBN(q);
  const cleanB = cleanISBN(bookIsbn);
  if (!cleanB) return false;
  return cleanB === cleanQ || cleanB.includes(cleanQ);
}
function performGlobalSearch() {
  const q = S.searchQuery;
  const scope = S.searchScope;
  const hasQuery = !!q || !!S.searchBookTag;
  const results = { books: [], content: [], reviews: [], quotes: [], collections: [], challenges: [], series: [], tags: [] };
  if (hasQuery) {
    if (scope === 'all' || scope === 'books') {
      results.books = S.books.filter(b => matchesBook(b, q));
      if (S.searchBookTag) results.books = results.books.filter(b => (b.tags || []).includes(S.searchBookTag));
    }
    if (scope === 'all' || scope === 'content') {
      for (const b of S.books) for (const c of (b.contentItems || [])) {
        if (!q || (c.title || '').toLowerCase().includes(q) || b.title.toLowerCase().includes(q)) {
          results.content.push({ ...c, bookId: b.id, bookTitle: b.title });
        }
      }
    }
    if (scope === 'all' || scope === 'reviews') {
      results.reviews = S.books.filter(b => {
        const r = b.review || {};
        if (!(r.text || r.rating > 0)) return false;
        if (!q) return true;
        return (r.text || '').toLowerCase().includes(q) ||
          (r.pros || '').toLowerCase().includes(q) ||
          (r.cons || '').toLowerCase().includes(q) ||
          b.title.toLowerCase().includes(q);
      });
    }
    if (scope === 'all' || scope === 'quotes') {
      for (const b of S.books) for (const qt of (b.review?.quotes || [])) {
        if (!q || qt.text.toLowerCase().includes(q)) {
          results.quotes.push({ ...qt, bookId: b.id, bookTitle: b.title });
        }
      }
    }
    if (scope === 'all' || scope === 'collections') {
      results.collections = S.collections.filter(c => !q || c.name.toLowerCase().includes(q));
    }
    if (scope === 'all' || scope === 'challenges') {
      results.challenges = S.challenges.filter(c => !q || c.name.toLowerCase().includes(q));
    }
    if (scope === 'all' || scope === 'series') {
      results.series = getSeriesList(S.books).filter(s => !q || s.name.toLowerCase().includes(q));
    }
    if (scope === 'all' || scope === 'tags') {
      results.tags = S.tags.filter(t => !q || t.name.toLowerCase().includes(q));
    }
  }
  renderSearchResults(results, hasQuery);
}
function renderSearchResults(results, hasQuery) {
  const el = DOM.searchResults;
  el.classList.remove('hidden');
  DOM.mainContent.classList.add('hidden');
  if (!hasQuery) {
    el.innerHTML = `<div class="search-hint">${icon('search', 16)} Начните вводить — поиск идёт по всем разделам сразу</div>`;
    return;
  }
  const total = Object.values(results).reduce((s, arr) => s + arr.length, 0);
  if (total === 0) {
    el.innerHTML = `<div class="search-hint">Ничего не найдено${S.searchQuery ? ` по «${esc(S.searchQuery)}»` : ''}</div>`;
    return;
  }
  let html = '';
  if (results.books.length) {
    html += searchSection(icon('library', 13) + ' Книги', results.books.length, results.books.map(b => `
      <div class="sr-item" data-sr-book="${b.id}">
        ${b.coverUrl ? `<img class="sr-cover" src="${esc(safeUrl(b.coverUrl))}" alt="" loading="lazy" referrerpolicy="no-referrer"/>` : `<div class="sr-cover ph">${icon('bookClosed', 16)}</div>`}
        <div class="sr-info">
          <div class="sr-title">${esc(b.title)}</div>
          <div class="sr-sub">${esc(b.author)}${b.series ? ' · ' + esc(b.series) : ''}</div>
        </div>
      </div>`).join(''));
  }
  if (results.content.length) {
    html += searchSection(icon('film', 13) + ' Контент', results.content.length, results.content.map(c => `
      <div class="sr-item" data-sr-content-book="${c.bookId}" data-sr-content-id="${c.id}">
        <div class="sr-icon">${icon(CONTENT_TYPE_ICONS[c.type] || 'film', 20)}</div>
        <div class="sr-info">
          <div class="sr-title">${esc(c.title || CONTENT_LABELS[c.type] || c.type)}</div>
          <div class="sr-sub">${icon('bookClosed', 11)} ${esc(c.bookTitle)}</div>
        </div>
      </div>`).join(''));
  }
  if (results.reviews.length) {
    html += searchSection(icon('pen', 13) + ' Отзывы', results.reviews.length, results.reviews.map(b => `
      <div class="sr-item" data-sr-book="${b.id}">
        <div class="sr-icon">${icon('pen', 20)}</div>
        <div class="sr-info">
          <div class="sr-title">${esc(b.title)}</div>
          <div class="sr-sub">${starsRow(b.review?.rating || 0)} ${esc((b.review?.text || '').slice(0, 60))}</div>
        </div>
      </div>`).join(''));
  }
  if (results.quotes.length) {
    html += searchSection(icon('quote', 13) + ' Цитаты', results.quotes.length, results.quotes.map(qt => `
      <div class="sr-item" data-sr-book="${qt.bookId}">
        <div class="sr-icon">${icon('quote', 20)}</div>
        <div class="sr-info">
          <div class="sr-title">«${esc(qt.text.slice(0, 70))}»</div>
          <div class="sr-sub">${icon('bookClosed', 11)} ${esc(qt.bookTitle)}${qt.page ? ' · с. ' + qt.page : ''}</div>
        </div>
      </div>`).join(''));
  }
  if (results.collections.length) {
    html += searchSection(icon('folder', 13) + ' Подборки', results.collections.length, results.collections.map(c => `
      <div class="sr-item" data-sr-collection="${c.id}">
        <div class="sr-icon" aria-hidden="true">${c.emoji}</div>
        <div class="sr-info">
          <div class="sr-title">${esc(c.name)}</div>
          <div class="sr-sub">${c.bookIds.length} книг</div>
        </div>
      </div>`).join(''));
  }
  if (results.challenges.length) {
    html += searchSection(icon('trophy', 13) + ' Челленджи', results.challenges.length, results.challenges.map(c => `
      <div class="sr-item" data-sr-challenge="${c.id}">
        <div class="sr-icon" aria-hidden="true">${c.emoji || '🏆'}</div>
        <div class="sr-info">
          <div class="sr-title">${esc(c.name)}</div>
          <div class="sr-sub">${c.status === 'active' ? 'Активен' : c.status}</div>
        </div>
      </div>`).join(''));
  }
  if (results.series.length) {
    html += searchSection(icon('layers', 13) + ' Серии', results.series.length, results.series.map(s => `
      <div class="sr-item" data-sr-series="${esc(s.name)}">
        <div class="sr-icon" aria-hidden="true">${s.emoji}</div>
        <div class="sr-info">
          <div class="sr-title">${esc(s.name)}</div>
          <div class="sr-sub">${s.read} из ${s.effectiveTotal} прочитано</div>
        </div>
      </div>`).join(''));
  }
  if (results.tags.length) {
    html += searchSection(icon('tag', 13) + ' Теги', results.tags.length, results.tags.map(t => {
      const color = sanitizeColor(t.color, 'var(--accent)');
      return `
        <div class="sr-item" data-sr-tag="${esc(t.name)}">
          <div class="sr-icon" style="color:${color}">${icon('tag', 20)}</div>
          <div class="sr-info">
            <div class="sr-title" style="color:${sanitizeColor(t.color, 'var(--text-primary)')}">${esc(t.name)}</div>
            <div class="sr-sub">Нажмите, чтобы отфильтровать книги</div>
          </div>
        </div>`;
    }).join(''));
  }
  el.innerHTML = html;
  bindSearchResultEvents(el);
}
function searchSection(title, count, inner) {
  return `
    <div class="sr-section">
      <div class="sr-section-title">${title} <span class="sr-count">${count}</span></div>
      ${inner}
    </div>`;
}
function bindSearchResultEvents(el) {
  const go = (fn) => { closeGlobalSearch(); fn(); };
  // 🆕 P2-18: все кликабельные результаты поиска доступны с клавиатуры
  el.querySelectorAll('[data-sr-book]').forEach(item => {
    item.addEventListener('click', () => go(() => openBookDetail(item.dataset.srBook)));
    makeCardKeyboardAccessible(item);
  });
  // 🆕 v3.8.5: контент из поиска → read-only карточка
  el.querySelectorAll('[data-sr-content-book]').forEach(item => {
    item.addEventListener('click', () => {
      const book = S.books.find(b => b.id === item.dataset.srContentBook);
      const contentItem = (book?.contentItems || []).find(c => c.id === item.dataset.srContentId);
      go(() => openContentDetail(contentItem, book, { settings: S.settings }));
    });
    makeCardKeyboardAccessible(item);
  });
  el.querySelectorAll('[data-sr-collection]').forEach(item => {
    item.addEventListener('click', () => go(() => { S.openCollection = item.dataset.srCollection; renderTab('collections'); }));
    makeCardKeyboardAccessible(item);
  });
  el.querySelectorAll('[data-sr-challenge]').forEach(item => {
    item.addEventListener('click', () => go(() => { S.openChallenge = item.dataset.srChallenge; renderTab('challenges'); }));
    makeCardKeyboardAccessible(item);
  });
  el.querySelectorAll('[data-sr-series]').forEach(item => {
    item.addEventListener('click', () => go(() => { S.openSeries = item.dataset.srSeries; renderTab('series'); }));
    makeCardKeyboardAccessible(item);
  });
  el.querySelectorAll('[data-sr-tag]').forEach(item => {
    item.addEventListener('click', () => go(() => { S.activeFilter = { type: 'tag', value: item.dataset.srTag }; renderTab('books'); }));
    makeCardKeyboardAccessible(item);
  });
}
// ═══════════════════════════════════════════════
//  ХЕЛПЕР: ряд SVG-звёзд (рейтинг)
// ═══════════════════════════════════════════════
function starsRow(n, size = 11) {
  let out = '';
  for (let i = 0; i < 5; i++) {
    const filled = i < n;
    out += `<svg class="ic" width="${size}" height="${size}" viewBox="0 0 24 24" ` +
      `fill="${filled ? 'currentColor' : 'none'}" stroke="currentColor" stroke-width="1.6" ` +
      `aria-hidden="true" style="color:${filled ? 'var(--accent)' : 'var(--text-muted)'};vertical-align:middle">` +
      `<path d="M12 3.5l2.6 5.4 5.9.8-4.3 4.1 1 5.8-5.2-2.8-5.2 2.8 1-5.8-4.3-4.1 5.9-.8z"/></svg>`;
  }
  return out;
}

// ═══════════════════════════════════════════════
//  НАВИГАЦИЯ / ТАБЫ (🆕 контент → read-only карточка)
// ═══════════════════════════════════════════════
function renderTab(tab) {
  S.currentTab = tab;
  DOM.pageTitle.innerHTML = icon(TAB_ICONS[tab] || 'bookOpen', 20) + '<span>' + esc(TAB_TITLES[tab] || tab) + '</span>';
  $$('.nav-item[data-tab]').forEach(b => b.classList.toggle('active', b.dataset.tab === tab));
  if (!DOM.searchBar.classList.contains('hidden')) closeGlobalSearch();
  renderActiveFilters();
  const mc = DOM.mainContent;
  if (tab !== 'books') mc.classList.remove('is-shelves-mode');

  switch (tab) {
    case 'books': renderBooksTab(); break;
    case 'content': renderContentTab(mc, S.books, S.settings, {
      // 🆕 v3.8.5: клик по контенту → read-only карточка, не редактор
      onEdit: (item, bookId) => {
        const book = S.books.find(b => b.id === bookId);
        openContentDetail(item, book, { settings: S.settings });
      },
      onDelete: handleDeleteContent,
      onStatusChange: handleContentStatus,
      onAdd: () => openContentForm(null, null, S.settings),
    }); break;
    case 'reviews': renderReviewsTab(mc, S.books, {
      onEdit: openReviewForm, onDelete: handleDeleteReview, onOpenBook: openBookDetail,
    }); break;
    case 'calendar': renderCalendarTab(mc, S.books, {
      onDayClick: showDayContent,
      // 🆕 v3.8.5: клик по контенту в календаре → read-only карточка
      onOpenContent: (item, bookId) => {
        const book = S.books.find(b => b.id === bookId);
        openContentDetail(item, book, { settings: S.settings });
      },
      onAdd: () => openContentForm(null, null, S.settings),
    }); break;
    case 'challenges': renderChallenges(); break;
    case 'stats': renderStatsTab(mc, S.books, S.settings, S.challenges); break;
    case 'settings': renderSettingsTab(); break;
    case 'series': renderSeriesScreen(); break;
    case 'collections': renderCollectionsScreen(); break;
  }
}

// ═══════════════════════════════════════════════
//  DRAWER (🆕 без «+ Новая подборка»)
// ═══════════════════════════════════════════════
function renderDrawer() {
  // 🆕 v3.8.5: считываем счётчики свежими (content-узел пересоздаётся в injectNavIcons)
  const ncBooks = document.getElementById('nav-count-books');
  const ncContent = document.getElementById('nav-count-content');
  const ncReviews = document.getElementById('nav-count-reviews');
  const ncCh = document.getElementById('nav-count-challenges');
  if (ncBooks) ncBooks.textContent = S.books.filter(b => b.id !== '__no_book__').length || '';
  if (ncContent) ncContent.textContent = S.books.reduce((s, b) => s + (b.contentItems || []).length, 0) || '';
  if (ncReviews) ncReviews.textContent = S.books.filter(b => b.review?.text || b.review?.rating > 0).length || '';
  if (ncCh) ncCh.textContent = S.challenges.filter(c => c.status === 'active').length || '';

  DOM.drawerCollections.innerHTML = S.collections.map(c => `
    <button class="nav-item sub" data-collection="${c.id}">
      <span class="nav-icon" aria-hidden="true">${c.emoji}</span> ${esc(c.name)}
      <span class="nav-count">${c.bookIds.length}</span>
    </button>
  `).join('');
  DOM.drawerCollections.querySelectorAll('[data-collection]').forEach(btn => {
    btn.addEventListener('click', () => {
      S.openCollection = btn.dataset.collection;
      S.currentTab = 'collections';
      renderTab('collections');
      toggleDrawer(false);
    });
  });

  const series = getSeriesList(S.books);
  DOM.drawerSeries.innerHTML = series.length === 0
    ? '<div style="padding:4px 14px 8px;font-size:.78rem;color:var(--text-muted)">Нет серий</div>'
    : series.map(s => `
      <button class="nav-item sub" data-series="${esc(s.name)}">
        <span class="nav-icon" aria-hidden="true">${s.emoji}</span> <span class="truncate" style="flex:1">${esc(s.name)}</span>
        <span class="nav-count">${s.read}/${s.effectiveTotal}</span>
      </button>
    `).join('');
  DOM.drawerSeries.querySelectorAll('[data-series]').forEach(btn => {
    btn.addEventListener('click', () => {
      S.openSeries = btn.dataset.series;
      S.currentTab = 'series';
      renderTab('series');
      toggleDrawer(false);
    });
  });

  DOM.drawerFilters.innerHTML = renderDrawerFilters(S.books);
  DOM.drawerFilters.querySelectorAll('.drawer-filter-toggle').forEach(t => {
    t.addEventListener('click', () => {
      t.classList.toggle('open');
      const items = DOM.drawerFilters.querySelector(`[data-fitems="${t.dataset.ftoggle}"]`);
      if (items) items.classList.toggle('hidden');
    });
  });
  DOM.drawerFilters.querySelectorAll('.drawer-filter-item').forEach(item => {
    item.addEventListener('click', () => {
      S.activeFilter = { type: item.dataset.filterType, value: item.dataset.filterValue };
      S.currentTab = 'books';
      renderTab('books');
      toggleDrawer(false);
    });
  });
}

// ═══════════════════════════════════════════════
//  АКТИВНЫЕ ФИЛЬТРЫ (🆕 SVG)
// ═══════════════════════════════════════════════
function renderActiveFilters() {
  const el = DOM.activeFilters;
  if (!S.activeFilter) { el.classList.add('hidden'); el.innerHTML = ''; return; }
  const labels = {
    tag: icon('tag', 12), collection: icon('folder', 12), series: icon('layers', 12),
    genre: icon('folder', 12) + ' Жанр', author: icon('users', 12) + ' Автор', publisher: icon('library', 12),
  };
  el.classList.remove('hidden');
  el.innerHTML = `
    <span class="active-filter-chip">
      ${labels[S.activeFilter.type] || ''} ${esc(S.activeFilter.value)}
      <button id="clear-filter" aria-label="Сбросить фильтр">${icon('close', 11)}</button>
    </span>
  `;
  el.querySelector('#clear-filter').addEventListener('click', () => {
    S.activeFilter = null;
    renderTab(S.currentTab);
  });
}

// ═══════════════════════════════════════════════
//  ВКЛАДКА: КНИГИ (🆕 SVG-фильтры)
// ═══════════════════════════════════════════════
// 🆕 P2-7: рендер книг через «окно» (BOOKS_PAGE_SIZE) + «Показать ещё»,
// вместо полной пересборки всех карточек. Экспортируется для тестов.
export function renderBookList(container, books, limit, handlers = {}) {
  const visible = books.slice(0, limit);
  const hasMore = books.length > limit;
  const moreFocusedBefore = document.activeElement?.id === 'books-load-more';

  container.innerHTML = `
    <div class="book-list">
      ${visible.length === 0 ? renderEmptyBooks() : visible.map(renderBookCard).join('')}
    </div>
    ${hasMore ? `
      <button id="books-load-more" class="btn-secondary load-more-btn" data-hidden="${books.length - limit}">
        ${icon('chevronDown', 14)} Показать ещё (${books.length - limit})
      </button>
    ` : ''}
  `;

  container.querySelectorAll('.book-card').forEach(card => {
    card.addEventListener('click', (e) => {
      if (e.target.closest('.status-btn')) return;
      if (e.target.closest('.tag-chip')) return;
      if (e.target.closest('.tag-more-btn')) return;
      (handlers.onOpenBook || openBookDetail)(card.dataset.id);
    });
    // 🆕 P2-18: keyboard-доступность карточки (Enter/Space)
    makeCardKeyboardAccessible(card);
  });

  container.querySelectorAll('.status-btn').forEach(btn => {
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      (handlers.onStatus || openStatusDropdown)(btn, btn.dataset.bookId);
    });
  });

  container.querySelectorAll('.tag-chip').forEach(chip => {
    chip.addEventListener('click', (e) => {
      e.stopPropagation();
      (handlers.onTag || ((chipEl) => {
        S.activeFilter = { type: 'tag', value: chipEl.dataset.tag };
        renderBooksTab();
      }))(chip);
    });
  });

  container.querySelectorAll('.tag-more-btn').forEach(btn => {
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      (handlers.onOpenBook || openBookDetail)(btn.dataset.id);
    });
  });

  const moreBtn = container.querySelector('#books-load-more');
  if (moreBtn) {
    moreBtn.addEventListener('click', () => {
      const next = limit + BOOKS_PAGE_SIZE;
      (handlers.onMore || ((n) => {
        S.booksLimit = n;
        renderBooksTab();
      }))(next);
    });
    if (moreFocusedBefore) moreBtn.focus();
  }
}

function renderBooksTab() {
  const mc = DOM.mainContent;
  let books = S.books.filter(b => b.id !== '__no_book__');

  const filters = [
    { id: 'all', label: 'Все', ic: '' },
    { id: 'wishlist', label: 'Wishlist', ic: 'star' },
    { id: 'added', label: 'Добавлено', ic: 'box' },
    { id: 'reading', label: 'Читаю', ic: 'bookOpen' },
    { id: 'finished', label: 'Прочитано', ic: 'checkCircle' },
    { id: 'paused', label: 'Пауза', ic: 'pause' },
    { id: 'dropped', label: 'Брошено', ic: 'xCircle' },
    { id: 'sold', label: 'Продано', ic: 'coin' },
    { id: 'pr', label: 'PR', ic: 'box' },
  ];

  if (S.activeFilter) {
    const { type, value } = S.activeFilter;
    if (type === 'tag') books = books.filter(b => (b.tags || []).includes(value));
    else if (type === 'genre') books = books.filter(b => b.genre === value);
    else if (type === 'author') books = books.filter(b => b.author === value);
    else if (type === 'publisher') books = books.filter(b => b.publisher === value);
    else if (type === 'series') books = books.filter(b => b.series === value);
    else if (type === 'collection') {
      const col = S.collections.find(c => c.id === value);
      books = col ? books.filter(b => col.bookIds.includes(b.id)) : [];
    }
  }
  else if (S.bookFilter === 'pr') books = books.filter(b => b.isPR);
  else if (S.bookFilter !== 'all') books = books.filter(b => b.status === S.bookFilter);

  books.sort((a, b) => (b.dateAdded || '').localeCompare(a.dateAdded || ''));

  // 🆕 P2-7: окно книг сбрасывается при смене фильтра, scroll сохраняется
  // при повторной пересборке того же списка (после смены статуса и т.п.).
  const filterKey = JSON.stringify([S.bookFilter, S.activeFilter]);
  const filterChanged = _booksListKey !== filterKey;
  if (filterChanged) {
    _booksListKey = filterKey;
    S.booksLimit = BOOKS_PAGE_SIZE;
  }
  const prevScrollY = window.scrollY || document.documentElement.scrollTop || 0;

  const homeMode = S.settings.homeViewMode === 'shelves' ? 'shelves' : 'list';
  const shelfCfg = ensureShelvesConfig(S.settings.shelves);
  mc.classList.toggle('is-shelves-mode', homeMode === 'shelves');

  mc.innerHTML = `
    <div class="home-mode-bar no-scrollbar">
      <div class="home-mode-switch" role="tablist" aria-label="Режим главного экрана">
        <button type="button" class="home-mode-btn ${homeMode === 'list' ? 'active' : ''}" data-home-mode="list" role="tab" aria-selected="${homeMode === 'list'}">Список</button>
        <button type="button" class="home-mode-btn ${homeMode === 'shelves' ? 'active' : ''}" data-home-mode="shelves" role="tab" aria-selected="${homeMode === 'shelves'}">Полки</button>
      </div>
      ${homeMode === 'shelves' ? `
        <select id="home-shelf-grouping" class="home-shelf-select" aria-label="Сортировка полок">
          <option value="series" ${shelfCfg.grouping === 'series' ? 'selected' : ''}>По сериям</option>
          <option value="collections" ${shelfCfg.grouping === 'collections' ? 'selected' : ''}>По подборкам</option>
          <option value="tags" ${shelfCfg.grouping === 'tags' ? 'selected' : ''}>По тегам</option>
          <option value="genres" ${shelfCfg.grouping === 'genres' ? 'selected' : ''}>По жанрам</option>
          <option value="manual" ${shelfCfg.grouping === 'manual' ? 'selected' : ''}>Вручную</option>
        </select>
        <button type="button" id="home-shelf-settings" class="icon-btn home-shelf-gear" aria-label="Настройка полок" title="Настройка полок">
          ${icon('gear', 16)}
        </button>
      ` : ''}
    </div>
    <div class="filter-bar no-scrollbar">
      ${filters.map(f => `
        <button class="filter-chip ${S.bookFilter === f.id && !S.activeFilter ? 'active' : ''}"
                data-filter="${f.id}">${f.ic ? icon(f.ic, 13) + ' ' : ''}${f.label}</button>
      `).join('')}
      ${isAiConfigured(S.settings) ? `
        <button class="filter-chip" id="ai-recs-btn" title="Подобрать книги с помощью AI">
          ${icon('sparkles', 13)} Рекомендации${S.activeFilter ? '⋯' : ''}
        </button>` : ''}
    </div>
  `;

  mc.querySelectorAll('[data-home-mode]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const mode = btn.dataset.homeMode === 'shelves' ? 'shelves' : 'list';
      if (S.settings.homeViewMode === mode) return;
      S.settings.homeViewMode = mode;
      await saveAppSettings();
      renderBooksTab();
    });
  });

  const updateShelvesConfig = async (nextCfg) => {
    S.settings.shelves = ensureShelvesConfig(nextCfg);
    await saveAppSettings();
    renderBooksTab();
  };

  mc.querySelector('#home-shelf-grouping')?.addEventListener('change', (e) => {
    updateShelvesConfig({ ...shelfCfg, grouping: e.target.value });
  });
  mc.querySelector('#home-shelf-settings')?.addEventListener('click', () => {
    openShelvesSettingsModal(S.books, S.collections, S.settings, {
      onUpdateConfig: updateShelvesConfig,
    });
  });

  // 🔖 3.8.6: AI-рекомендации на основе библиотеки / текущего фильтра
  const aiRecsBtn = mc.querySelector('#ai-recs-btn');
  if (aiRecsBtn) {
    aiRecsBtn.addEventListener('click', () => openAiRecommendations());
  }

  const listHost = document.createElement('div');
  mc.appendChild(listHost);
  if (homeMode === 'shelves') {
    renderShelvesView(listHost, books, S.collections, S.settings, {
      allLibraryBooks: S.books,
      tags: S.tags,
      onFilterTag: (tagName) => {
        S.activeFilter = { type: 'tag', value: tagName };
        renderBooksTab();
      },
      onOpenBook: (id) => openBookDetail(id),
      onUpdateConfig: updateShelvesConfig,
      onSaveConfigSilent: async (nextCfg) => {
        S.settings.shelves = ensureShelvesConfig(nextCfg);
        await saveAppSettings();
      },
      onRerender: () => renderBooksTab(),
    });
  } else {
    renderBookList(listHost, books, S.booksLimit);
    applyCoverFallback(listHost);
  }

   mc.querySelectorAll('.filter-chip').forEach(chip => {

    chip.addEventListener('click', () => {
      S.activeFilter = null;
      S.bookFilter = chip.dataset.filter;
      renderBooksTab();
    });
  });

  // 🆕 P2-7: восстановление позиции прокрутки при пересборке без смены фильтра
  if (!filterChanged && (prevScrollY > 0)) {
    try { window.scrollTo(0, prevScrollY); } catch (e) { /* скролл недоступен (jsdom) */ }
  }
}

function renderEmptyBooks() {
  return `
    <div class="empty-state">
      <div class="empty-icon">${icon('library', 56)}</div>
      <div class="empty-title">Пока нет книг</div>
      <div class="empty-text">
        Нажмите ＋ чтобы добавить книгу, 📷 чтобы
        отсканировать ISBN, или найдите книгу в интернете
      </div>
    </div>
  `;
}

// ═══════════════════════════════════════════════
//  🔖 3.8.6: AI-РЕКОМЕНДАЦИИ (xKiro)
// ═══════════════════════════════════════════════
function openAiRecommendations() {
  if (!isAiConfigured(S.settings, 'recommendations')) { showToast('⚠️ AI не настроен: откройте Настройки → AI-провайдер', 'error'); return; }
  if (!isAiModelConfigured(S.settings, 'recommendations')) { showToast('⚠️ Выберите AI-модель в Настройках', 'error'); return; }
  const lib = S.books.filter(b => b.id !== '__no_book__');
  if (lib.length === 0) { showToast('⚠️ Сначала добавьте книги в библиотеку', 'error'); return; }

  // 🔖 3.8.8: выбор контекста подбора — вся библиотека или конкретный срез
  // (статус/жанр/автор/издательство/серия/подборка/тег).
  const REC_CTX = [
    { id: 'all', label: 'Вся библиотека' },
    { id: 'status', label: 'Статус' },
    { id: 'genre', label: 'Жанр' },
    { id: 'author', label: 'Автор' },
    { id: 'publisher', label: 'Издательство' },
    { id: 'series', label: 'Серия' },
    { id: 'collection', label: 'Подборка' },
    { id: 'tag', label: 'Тег' },
  ];

  // Пред-выбор из активного фильтра/статуса (сохранение старого поведения).
  let pre = null;
  if (S.activeFilter) {
    const { type, value } = S.activeFilter;
    if (type === 'tag') pre = { ctx: 'tag', val: value };
    else if (type === 'genre') pre = { ctx: 'genre', val: value };
    else if (type === 'author') pre = { ctx: 'author', val: value };
    else if (type === 'publisher') pre = { ctx: 'publisher', val: value };
    else if (type === 'series') pre = { ctx: 'series', val: value };
    else if (type === 'collection') pre = { ctx: 'collection', val: value };
  } else if (S.bookFilter !== 'all') pre = { ctx: 'status', val: S.bookFilter };

  const modal = document.createElement('div');
  modal.className = 'ai-prompt-modal';
  modal.innerHTML = `
    <div class="ai-prompt-panel" style="width:min(94vw,560px);max-height:86vh;overflow:auto">
      <div class="ai-prompt-title">${icon('sparkles', 20)} AI-рекомендации</div>
      <div class="ai-prompt-text">Подбор книг, которых нет в вашей библиотеке, на основе выбранного контекста.</div>
      <div class="flex gap-8 mt-8">
        <select id="ai-rec-ctx" class="ai-prompt-input" style="flex:1;min-width:0" aria-label="Контекст подбора">
          ${REC_CTX.map(c => `<option value="${c.id}">${c.label}</option>`).join('')}
        </select>
        <select id="ai-rec-val" class="ai-prompt-input" style="flex:1.4;min-width:0" hidden aria-label="Значение контекста"></select>
      </div>
      <div class="text-small text-muted" id="ai-rec-scope" style="margin-top:8px"></div>
      <input type="text" id="ai-rec-extra" class="ai-prompt-input" style="margin-top:10px" placeholder="Уточнение: «похоже на Ремарка», «лёгкие романы»... (необязательно)"/>
      <div class="btn-group" style="margin-top:12px">
        <button id="ai-rec-go" class="btn-primary">Подобрать</button>
        <button id="ai-rec-close" class="btn-secondary">Закрыть</button>
      </div>
      <div id="ai-rec-results"></div>
    </div>
  `;
  document.body.appendChild(modal);

  const ctxSel = modal.querySelector('#ai-rec-ctx');
  const valSel = modal.querySelector('#ai-rec-val');
  const scopeEl = modal.querySelector('#ai-rec-scope');

  function ctxValues(ctxId) {
    const uniq = (arr) => [...new Set(arr.filter(Boolean))].sort((a, b) => a.localeCompare(b, 'ru'));
    switch (ctxId) {
      case 'status': return Object.entries(BOOK_STATUSES).map(([v, s]) => ({ v, l: s.label }));
      case 'genre': return uniq(lib.map(b => b.genre)).map(v => ({ v, l: v }));
      case 'author': return uniq(lib.map(b => b.author)).map(v => ({ v, l: v }));
      case 'publisher': return uniq(lib.map(b => b.publisher)).map(v => ({ v, l: v }));
      case 'series': return uniq(lib.map(b => b.series)).map(v => ({ v, l: v }));
      case 'collection': return S.collections.map(c => ({ v: c.id, l: c.name }));
      case 'tag': return uniq(lib.flatMap(b => b.tags || [])).map(v => ({ v, l: v }));
      default: return [];
    }
  }

  function countPool(ctxId, val) {
    if (ctxId === 'all') return lib.length;
    if (!val) return 0;
    switch (ctxId) {
      case 'status': return lib.filter(b => b.status === val).length;
      case 'genre': return lib.filter(b => b.genre === val).length;
      case 'author': return lib.filter(b => b.author === val).length;
      case 'publisher': return lib.filter(b => b.publisher === val).length;
      case 'series': return lib.filter(b => b.series === val).length;
      case 'collection': { const col = S.collections.find(c => c.id === val); return col ? col.bookIds.filter(id => lib.some(b => b.id === id)).length : 0; }
      case 'tag': return lib.filter(b => (b.tags || []).includes(val)).length;
      default: return 0;
    }
  }

  function refreshScope() {
    const ctxId = ctxSel.value;
    const list = ctxValues(ctxId);
    valSel.innerHTML = list.map(o => `<option value="${esc(o.v)}">${esc(o.l)}</option>`).join('');
    valSel.hidden = ctxId === 'all';
    if (!valSel.hidden && !valSel.value) valSel.selectedIndex = 0;
    const val = valSel.hidden ? '' : valSel.value;
    const ctxLbl = REC_CTX.find(c => c.id === ctxId)?.label || '';
    scopeEl.textContent = (ctxId !== 'all' && val)
      ? `Контекст: ${ctxLbl} «${val}» — в выборке ${countPool(ctxId, val)} кн.`
      : (ctxId === 'all' ? `Контекст: вся библиотека — в выборке ${lib.length} кн.` : '');
  }

  ctxSel.addEventListener('change', refreshScope);
  refreshScope();
  if (pre) {
    ctxSel.value = pre.ctx;
    refreshScope();
    if (!valSel.hidden && pre.val) valSel.value = pre.val;
    refreshScope();
  }

  modal.querySelector('#ai-rec-close').addEventListener('click', () => modal.remove());
  modal.querySelector('#ai-rec-extra').addEventListener('keydown', (e) => { if (e.key === 'Enter') go(); });
  modal.querySelector('#ai-rec-go').addEventListener('click', go);
  modal.addEventListener('click', (e) => { if (e.target === modal) modal.remove(); });
  setTimeout(() => modal.querySelector('#ai-rec-ctx')?.focus(), 50);

  async function go() {
    const resultsEl = modal.querySelector('#ai-rec-results');
    const extra = modal.querySelector('#ai-rec-extra').value.trim();
    const ctxId = ctxSel.value;
    const val = valSel.hidden ? '' : valSel.value;
    if (ctxId !== 'all' && !val) { showToast('⚠️ Выберите значение контекста', 'error'); return; }

    let scopeLabel = 'вся библиотека';
    let pool = lib;
    switch (ctxId) {
      case 'status': pool = lib.filter(b => b.status === val); scopeLabel = `статус «${BOOK_STATUSES[val]?.label || val}»`; break;
      case 'genre': pool = lib.filter(b => b.genre === val); scopeLabel = `жанр «${val}»`; break;
      case 'author': pool = lib.filter(b => b.author === val); scopeLabel = `автор «${val}»`; break;
      case 'publisher': pool = lib.filter(b => b.publisher === val); scopeLabel = `издательство «${val}»`; break;
      case 'series': pool = lib.filter(b => b.series === val); scopeLabel = `серия «${val}»`; break;
      case 'collection': { const col = S.collections.find(c => c.id === val); pool = col ? lib.filter(b => col.bookIds.includes(b.id)) : []; scopeLabel = `подборка «${col?.name || val}»`; break; }
      case 'tag': pool = lib.filter(b => (b.tags || []).includes(val)); scopeLabel = `тег «${val}»`; break;
    }
    if (pool.length === 0) { showToast('⚠️ Нет книг по этому контексту', 'error'); return; }

    const samples = [...pool].sort(() => Math.random() - 0.5).slice(0, 40);
    const listText = samples.map(b =>
      `- «${b.title}» автор: ${b.author || '—'} жанр: ${b.genre || '—'}${(b.tags || []).length ? ' теги: ' + b.tags.join(', ') : ''}${b.review?.rating ? ' оценка: ' + b.review.rating + '/5' : ''}${b.status ? ' статус: ' + b.status : ''}`
    ).join('\n');

    resultsEl.innerHTML = '<div class="text-center text-muted text-small" style="padding:14px"><div class="spinner" style="margin:0 auto 8px;width:26px;height:26px"></div>Подбираю книги...</div>';
    try {
      const { prompt: baseRecPrompt } = resolveAiTaskConfig(S.settings, 'recommendations', AI_RECOMMENDATIONS_SYSTEM);
      const system = baseRecPrompt + (extra ? ' Учти пожелание: ' + extra : '');
      const user = `Книги пользователя (контекст: ${scopeLabel}):\n${listText}`;
      const content = await getAiClientForTask(S.settings, 'recommendations').complete({
        messages: [{ role: 'system', content: system }, { role: 'user', content: user }],
        json: true,
        maxTokens: 4096,
      });
      const data = extractJson(content);
      const recs = Array.isArray(data?.recommendations) ? data.recommendations : [];
      if (recs.length === 0) throw new AiApiError('AI не вернул рекомендации');
      resultsEl.innerHTML = recs.map((r, i) => `
        <div class="web-result" style="align-items:flex-start">
          <div class="web-result-info" style="flex:1">
            <div class="web-result-title">${i + 1}. ${esc(r.title || '')}${r.author ? ' — ' + esc(r.author) : ''}</div>
            ${r.genre ? `<div class="web-result-meta">жанр: ${esc(r.genre)}</div>` : ''}
            ${r.why ? `<div class="text-small" style="color:var(--text-muted);margin-top:4px">${esc(r.why)}</div>` : ''}
            <div class="mt-8"><button class="btn-secondary" data-rec-add="${i}" style="padding:4px 10px;font-size:.75rem">＋ В библиотеку</button></div>
          </div>
        </div>
      `).join('');
      recs.forEach((r, i) => {
        const btn = resultsEl.querySelector(`[data-rec-add="${i}"]`);
        if (!btn) return;
        btn.addEventListener('click', async () => {
          const b = {
            id: 'bk_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 8),
            title: r.title || 'Без названия', author: r.author || '', genre: r.genre || '',
            status: 'wishlist', dateAdded: new Date().toISOString(),
            contentItems: [], review: {}, readingForContent: {},
            source: 'ai',
          };
          await putBook(b);
          btn.textContent = '✅ Добавлена';
          btn.disabled = true;
          await refreshData();
          showToast('✨ Книга добавлена в «Хочу прочитать»', 'success');
        });
      });
    } catch (e) {
      resultsEl.innerHTML = `<div class="text-center text-muted text-small" style="padding:14px">❌ ${esc(e instanceof AiApiError ? e.message : 'Ошибка')}</div>`;
    }
  }
}

// ═══════════════════════════════════════════════
//  КАРТОЧКА КНИГИ (🆕 метка полки + SVG-бейджи)
// ═══════════════════════════════════════════════
function renderBookCard(book) {
  const st = BOOK_STATUSES[book.status] || BOOK_STATUSES.wishlist;
  const statusClass = {
    wishlist: 'badge-wishlist', added: 'badge-added', reading: 'badge-reading',
    paused: 'badge-paused', finished: 'badge-finished', dropped: 'badge-dropped',
    sold: 'badge-sold', // 🆕 v3.9.1
  }[book.status] || 'badge-status';

  const contentCount = (book.contentItems || []).length;
  const publishedCount = (book.contentItems || []).filter(c => c.status === 'published').length;
  const progress = book.pageCount > 0 ? Math.round((book.currentPage / book.pageCount) * 100) : 0;

  const coverUrl = safeUrl(book.coverUrl);
  const coverHtml = coverUrl
    ? `<img class="book-cover" src="${esc(coverUrl)}" alt="" loading="lazy" referrerpolicy="no-referrer" data-cover-fallback data-cover-title="${escAttr(book.title || '')}" data-cover-placeholder-class="book-cover-placeholder"/>`
    : coverPlaceholderHtml(book.title);

  const priceHtml = (S.settings.showPriceInCards && book.price?.amount > 0)
    ? `<span class="book-badge badge-price">${icon('coin', 11)} ${formatPrice(book.price)}</span>` : '';
  // 🆕 v3.9.1: бейдж продажи в карточке (настройка showSaleInCards)
  const saleHtml = (book.status === 'sold' && book.sale && S.settings.showSaleInCards)
    ? `<span class="book-badge badge-sale">${icon('coin', 11)} ${book.sale.amount > 0
        ? formatPrice({ amount: Number(book.sale.amount), currency: book.sale.currency || 'RUB' })
        : 'Продана'}</span>` : '';
  const seriesHtml = book.series
    ? `<span class="book-badge badge-series">${icon('layers', 11)} ${esc(book.series)}${book.seriesNumber ? ' #' + book.seriesNumber : ''}</span>` : '';
  const formatsHtml = (book.formats || []).map(f => {
    const fmt = BOOK_FORMATS[f];
    return fmt ? `<span class="book-badge badge-format-${f}">${icon(fmt.icon, 11)} ${fmt.label}</span>` : '';
  }).join('');

  // 🆕 v3.8.5: метка полки (круг → пилюля) в строке заголовка
  const markHtml = (book.shelfMark?.text)
    ? `<span class="shelf-mark" style="background:${sanitizeColor(book.shelfMark.color, 'var(--accent)')}">${esc(book.shelfMark.text)}</span>`
    : '';

  const allTags = book.tags || [];
  const visible = allTags.slice(0, 3);
  const tagsHtml = visible.map(t => {
    const tag = S.tags.find(x => x.name === t);
    const color = sanitizeColor(tag?.color);
    return `<span class="tag-chip" data-tag="${esc(t)}" style="color:${color};border-color:${color}40">${esc(t)}</span>`;
  }).join('') + (allTags.length > 3
    ? `<button class="tag-more-btn" data-id="${book.id}">+${allTags.length - 3}</button>` : '');

  return `
    <div class="book-card" data-id="${book.id}">
      ${coverHtml}
      <div class="book-info">
        <div class="book-title-row">
          <div class="book-title">${esc(book.title)}</div>
          ${markHtml}
        </div>
        <div class="book-author">${esc(book.author)}</div>
        <div class="book-meta">
          <button class="book-badge ${statusClass} status-btn" data-book-id="${book.id}" aria-label="Статус: ${st.label}">
            ${statusIcon(book.status, 12)} ${st.label} ${icon('chevronDown', 10)}
          </button>
          ${book.isPR ? `<span class="book-badge badge-pr">${icon('box', 11)} PR</span>` : ''}
          ${seriesHtml}
          ${priceHtml}
          ${saleHtml}
          ${formatsHtml}
          ${contentCount > 0 ? `<span class="book-badge badge-content">${icon('film', 11)} ${contentCount}${publishedCount ? ' · ' + icon('send', 10) + publishedCount : ''}</span>` : ''}
          ${book.review?.rating > 0 ? `<span class="book-badge badge-rating">${starsRow(book.review.rating)}</span>` : ''}
          ${book.jointReading?.active ? `<span class="book-badge badge-content">${icon('users', 11)} совместно</span>` : ''}
        </div>
        ${tagsHtml ? `<div class="book-meta">${tagsHtml}</div>` : ''}
        ${book.status === 'reading' && book.pageCount > 0 ? `
          <div class="book-progress"><div class="book-progress-fill" style="width:${progress}%"></div></div>
        ` : ''}
      </div>
    </div>
  `;
}

// ═══════════════════════════════════════════════
//  DROPDOWN СТАТУСА (🆕 SVG)
// ═══════════════════════════════════════════════
let _statusDropdown = null;

// 🆕 v3.9.1 §13: форма быстрой продажи при выборе статуса «Продана».
// Возвращает:
//   sale    — { amount, currency, date, note } (сумма может быть 0/пустой);
//   null    — «Пропустить» (продажа без указанных полей);
//   undefined — отмена (статус НЕ меняется).
function openSaleModal(book) {
  return new Promise((resolve) => {
    const cur = book.sale?.currency || S.settings.defaultCurrency || 'RUB';
    const modal = document.createElement('div');
    modal.className = 'ui-confirm-overlay'; // reuse: центрированный оверлей
    modal.setAttribute('role', 'dialog');
    modal.setAttribute('aria-modal', 'true');
    modal.setAttribute('aria-label', 'Быстрая продажа');
    modal.innerHTML = `
      <div class="ui-confirm-panel" style="max-width:340px;width:100%">
        <div class="ui-confirm-icon" style="background:var(--green-dim);color:var(--green)">${icon('coin', 36)}</div>
        <div class="ui-confirm-msg"><b>Продажа книги</b><div class="text-small text-muted mt-4" style="font-weight:400">«${esc(book.title)}»</div></div>
        <div class="sale-modal-fields">
          <label class="form-group" style="margin-bottom:8px"><label>Сумма (${cur})</label>
          <input id="sale-amount" type="number" min="0" step="0.01" inputmode="decimal" placeholder="0" value="${book.sale?.amount ? Number(book.sale.amount) : ''}"/>
          <label class="form-group" style="margin-bottom:8px"><label>Валюта</label>
          <select id="sale-currency">
            ${Object.entries(CURRENCIES).map(([k, c]) => `<option value="${k}" ${cur === k ? 'selected' : ''}>${c.symbol} ${c.name}</option>`).join('')}
          </select>
          <label class="form-group" style="margin-bottom:8px"><label>Дата продажи</label>
          <input id="sale-date" type="date" value="${book.sale?.date || new Date().toISOString().slice(0, 10)}"/>
          <label class="form-group" style="margin-bottom:8px"><label>Заметка (необязательно)</label>
          <textarea id="sale-note" rows="2" placeholder="Кому продали, где..."></textarea>
        </div>
        <div class="btn-group" style="margin-top:0">
          <button type="button" class="ui-confirm-cancel" id="sale-skip">Без полей</button>
          <button type="button" class="ui-confirm-ok" id="sale-save" style="background:var(--green);color:#fff">${icon('check', 13)} Сохранить</button>
        </div>
        <div class="text-small text-muted" style="text-align:center;margin-top:8px">Пропуск просто сменит статус на «Продана»</div>
      </div>
    `;
    document.body.appendChild(modal);

    const lastFocused = document.activeElement;
    const onKey = (e) => {
      if (e.key === 'Escape') { e.preventDefault(); done(undefined); }
      if (e.key === 'Enter' && e.target.tagName !== 'TEXTAREA' && e.target.tagName !== 'BUTTON') {
        e.preventDefault(); save();
      }
    };
    const cleanup = () => {
      modal.remove();
      document.removeEventListener('keydown', onKey);
      if (lastFocused && lastFocused.focus) lastFocused.focus();
    };
    const done = (val) => { cleanup(); resolve(val !== undefined && (val ?? null)); };
    const save = () => {
      const amount = Math.max(0, parseFloat(modal.querySelector('#sale-amount').value) || 0);
      const currency = modal.querySelector('#sale-currency').value || cur;
      const date = modal.querySelector('#sale-date').value || new Date().toISOString().slice(0, 10);
      const note = modal.querySelector('#sale-note').value.trim();
      done({ amount, currency, date, note });
    };

    modal.querySelector('#sale-amount').focus();
    modal.querySelector('#sale-save').addEventListener('click', save);
    modal.querySelector('#sale-skip').addEventListener('click', () => done(null));
    modal.addEventListener('click', (e) => { if (e.target === modal) done(undefined); });
    document.addEventListener('keydown', onKey);
  });
}

function openStatusDropdown(anchor, bookId) {
  closeStatusDropdown();
  const book = S.books.find(b => b.id === bookId);
  if (!book) return;

  const dd = document.createElement('div');
  dd.className = 'status-dropdown';
  dd.innerHTML = Object.entries(BOOK_STATUSES).map(([key, st]) => `
    <button class="status-dropdown-item ${book.status === key ? 'current' : ''}" data-status="${key}">
      ${statusIcon(key, 14)} ${st.label}
      ${book.status === key ? `<span style="margin-left:auto">${icon('check', 12)}</span>` : ''}
    </button>
  `).join('');
  document.body.appendChild(dd);
  _statusDropdown = dd;

  const rect = anchor.getBoundingClientRect();
  const ddH = dd.offsetHeight;
  let top = rect.bottom + 6;
  if (top + ddH > window.innerHeight - 10) top = rect.top - ddH - 6;
  dd.style.top = top + 'px';
  dd.style.left = Math.min(rect.left, window.innerWidth - 210) + 'px';

  dd.querySelectorAll('.status-dropdown-item').forEach(item => {
    item.addEventListener('click', async (e) => {
      e.stopPropagation();
      const newStatus = item.dataset.status;
      closeStatusDropdown();
      if (newStatus === book.status) return;

      // 🆕 v3.9.1 §13: при выборе статуса «Продана» — форма быстрой продажи.
      // Сумма необязательна: отмена/пропуск → статус меняется без sale-полей.
      let sale = null;
      if (newStatus === 'sold') {
        sale = await openSaleModal(book);
        if (sale === undefined) return; // отмена → статус не меняется
      }

      // 🆕 P1-5: при ошибке IndexedDB — нет success toast
      let result;
      try {
        result = await changeBookStatus(bookId, newStatus, sale);
      } catch (err) {
        console.error('[DB] changeBookStatus error:', err);
        showToast('❌ Не удалось обновить статус: ошибка базы данных', 'error');
        return;
      }
      if (!result) return;
      await refreshData();
      if (result.confetti && S.settings.confetti) fireConfetti();
      if (result.askRating) openRatingModal(result.book);
      else showToast(`Статус: ${BOOK_STATUSES[newStatus].label}`, 'success');
    });
  });
}
function closeStatusDropdown() {
  if (_statusDropdown) { _statusDropdown.remove(); _statusDropdown = null; }
}

// ═══════════════════════════════════════════════
//  МОДАЛКА ОЦЕНКИ (🆕 SVG)
// ═══════════════════════════════════════════════
function openRatingModal(book) {
  const isDropped = book.status === 'dropped';
  const modal = document.createElement('div');
  modal.className = 'rating-modal';
  modal.innerHTML = `
    <div class="rating-modal-panel">
      <div class="rating-modal-emoji">${isDropped ? icon('bookClosed', 44) : icon('trophy', 44)}</div>
      <div class="rating-modal-title">${isDropped ? 'Книга брошена' : 'Поздравляю, прочитано!'}</div>
      <div class="rating-modal-book">«${esc(book.title)}»${book.readingDays ? ` · ${book.readingDays} дн.` : ''}</div>
      <div class="star-rating" id="rm-stars">
        ${[1,2,3,4,5].map(i => `<span class="star" data-star="${i}">★</span>`).join('')}
      </div>
      <div class="btn-group" style="margin-top:0">
        <button id="rm-review" class="btn-primary">
          ${book.review?.text || book.review?.rating > 0 ? 'Дополнить отзыв' : 'Написать отзыв'}
        </button>
      </div>
      <button id="rm-later" class="btn-secondary mt-8" style="width:100%">Позже</button>
    </div>
  `;
  document.body.appendChild(modal);

  let rating = 0;
  const stars = modal.querySelector('#rm-stars');
  stars.querySelectorAll('.star').forEach(star => {
    star.addEventListener('click', async () => {
      rating = parseInt(star.dataset.star);
      stars.querySelectorAll('.star').forEach(s =>
        s.classList.toggle('filled', parseInt(s.dataset.star) <= rating));
      book.review = book.review || {};
      book.review.rating = rating;
      await putBook(book);
    });
    star.addEventListener('mouseenter', () => {
      const v = parseInt(star.dataset.star);
      stars.querySelectorAll('.star').forEach(s =>
        s.classList.toggle('filled', parseInt(s.dataset.star) <= v));
    });
  });
  stars.addEventListener('mouseleave', () => {
    stars.querySelectorAll('.star').forEach(s =>
      s.classList.toggle('filled', parseInt(s.dataset.star) <= rating));
  });

  const close = () => { modal.remove(); refreshData(); };
  modal.querySelector('#rm-later').addEventListener('click', close);
  modal.querySelector('#rm-review').addEventListener('click', () => {
    modal.remove();
    openReviewForm(book.id);
  });
  modal.addEventListener('click', (e) => { if (e.target === modal) close(); });
}

// ═══════════════════════════════════════════════
//  🆕 v3.8.5: ДОП.ОЦЕНКИ — SVG-иконки
// ═══════════════════════════════════════════════
function extraRowHtml(cfg, value) {
  return `
    <div class="form-group">
      <label>${cfg.label}</label>
      <div class="extra-rating-row" data-rating-id="${cfg.id}" style="color:${cfg.color}">
        ${[1,2,3,4,5].map(i => `<span class="extra-star${value >= i ? ' filled' : ''}" data-val="${i}">${icon(cfg.icon, 18)}</span>`).join('')}
        <input type="hidden" id="${cfg.id}" value="${value}"/>
      </div>
    </div>
  `;
}
function bindExtraRatings(fb) {
  fb.querySelectorAll('.extra-rating-row').forEach(row => {
    const inputId = row.dataset.ratingId;
    const input = fb.querySelector('#' + inputId);
    const stars = row.querySelectorAll('.extra-star');
    let currentVal = parseInt(input?.value || 0);
    const update = (v) => stars.forEach((s, i) => s.classList.toggle('filled', i < v));
    stars.forEach(s => {
      s.addEventListener('click', () => {
        const v = parseInt(s.dataset.val);
        currentVal = (currentVal === v) ? 0 : v;
        if (input) input.value = currentVal;
        update(currentVal);
      });
      s.addEventListener('mouseenter', () => update(parseInt(s.dataset.val)));
      s.addEventListener('mouseleave', () => update(currentVal));
    });
  });
}

// ═══════════════════════════════════════════════
//  ФОРМА КНИГИ (🆕 метка полки + SVG доп.оценки + дата-пикер PR)
// ═══════════════════════════════════════════════
function openBookForm(book = null) {
  S.editingBookId = book?.id || null;
  DOM.formTitle.innerHTML = book ? `${icon('edit', 18)} Редактировать книгу` : `${icon('library', 18)} Новая книга`;
  const b = book || {};
  const cur = b.price?.currency || S.settings.defaultCurrency;
  const selectedTags = new Set(b.tags || []);
  const selectedFormats = new Set(b.formats || []);

  const extraValues = {
    'bf-pepper': b.pepperRating || 0,
    'bf-tear': b.tearRating || 0,
    'bf-intrigue': b.intrigueRating || 0,
    'bf-horror': b.horrorRating || 0,
  };

  DOM.formBody.innerHTML = `
    <div class="form-group">
      <label>${icon('search', 13)} Найти по ISBN</label>
      <div class="flex gap-8">
        <input type="text" id="bf-isbn" value="${esc(b.isbn || '')}" placeholder="978-5-17-098765-8" inputmode="numeric"/>
        <button id="bf-scan" class="btn-secondary" style="width:auto;flex-shrink:0">${icon('camera', 15)}</button>
        <button id="bf-find" class="btn-secondary" style="width:auto;flex-shrink:0">Найти</button>
      </div>
    </div>
    <div class="form-group">
      <label>${icon('globe', 13)} Поиск книги в интернете</label>
      <div class="flex gap-8">
        <input type="text" id="bf-webquery" placeholder="Название и автор, напр. «Мастер и Маргарита Булгаков»"/>
        <button id="bf-websearch" class="btn-secondary" style="width:auto;flex-shrink:0">${icon('search', 14)} Искать</button>
      </div>
      <div id="bf-webresults" class="web-search-results"></div>
      <button type="button" id="bf-ocr-search" class="btn-secondary" style="width:100%;margin-top:8px">${icon('scan', 14)} Распознать текст с фото и найти книгу</button>
      <div class="form-hint">Сфотографируйте титульную страницу или разворот — приложение извлечёт ISBN/название/автора и спросит, где искать.</div>
    </div>
    ${isAiConfigured(S.settings) ? `
    <div class="form-group">
      <label>${icon('sparkles', 13)} ✨ AI-поиск</label>
      <div class="flex gap-8">
        <input type="text" id="bf-ai-query" placeholder="Запрос, ISBN или ссылка http(s):// на книгу"/>
        <button id="bf-ai-search" class="btn-secondary" style="width:auto;flex-shrink:0">${icon('sparkles', 14)} Искать</button>
      </div>
      <div id="bf-ai-results" class="web-search-results"></div>
      <div class="form-hint">Найдёт в интернете, покажет найденные поля и даст выбрать, что применить: название, автор, жанр, серия, цена, обложка и др.</div>
    </div>
    ` : `
    <div class="form-group">
      <label>${icon('sparkles', 13)} ✨ AI-поиск</label>
      <div class="form-hint">Не настроен. Добавьте ключ в Настройки → AI-провайдеры и агенты.</div>
    </div>
    `}
    <div class="form-group">
      <label>${icon('link', 13)} Или вставьте ссылку на страницу книги</label>
      <div class="flex gap-8">
        <input type="url" id="bf-page-url" placeholder="https://www.litres.ru/book/..."/>
        <button id="bf-page-extract" class="btn-secondary" style="width:auto;flex-shrink:0">${icon('download', 14)}</button>
      </div>
      <div class="form-hint">ЛитРес, Book24, Ozon — данные извлекутся автоматически (Microlink)</div>
    </div>
    <div class="divider"></div>
    <div class="form-group">
      <label>Название *</label>
      <input type="text" id="bf-title" value="${esc(b.title || '')}" placeholder="Мастер и Маргарита" required/>
    </div>
    <div class="form-group">
      <label>Автор</label>
      <input type="text" id="bf-author" value="${esc(b.author || '')}" placeholder="Михаил Булгаков"/>
    </div>
    <div class="form-row">
      <div class="form-group"><label>Жанр</label><input type="text" id="bf-genre" value="${esc(b.genre || '')}" placeholder="Классика"/></div>
      <div class="form-group"><label>Издательство</label><input type="text" id="bf-publisher" value="${esc(b.publisher || '')}" placeholder="АСТ"/></div>
    </div>
    <div class="form-row-3">
      <div class="form-group"><label>Год</label><input type="text" id="bf-year" value="${esc(b.publishedDate || '')}" placeholder="2024"/></div>
      <div class="form-group"><label>Страниц</label><input type="number" id="bf-pages" value="${b.pageCount || ''}" placeholder="480" min="0"/></div>
      <div class="form-group"><label>Возраст</label><input type="text" id="bf-age" value="${esc(b.ageRating || '')}" placeholder="16+"/></div>
    </div>
    <div class="form-group"><label>Описание</label><textarea id="bf-desc" rows="3" placeholder="Аннотация...">${esc(b.description || '')}</textarea></div>
    <div class="form-group">
      <label>Обложка</label>
      <div class="flex gap-8 mb-8">
        <input type="file" id="bf-cover-gallery" accept="image/*" class="hidden"/>
        <input type="file" id="bf-cover-camera" accept="image/*" capture="environment" class="hidden"/>
        <button type="button" id="bf-cover-gallery-btn" class="btn-secondary" style="flex:1">${icon('image', 14)} Из галереи</button>
        <button type="button" id="bf-cover-camera-btn" class="btn-secondary" style="flex:1">${icon('camera', 14)} Камера</button>
      </div>
      <input type="url" id="bf-cover" value="${escAttr(b.cover || b.coverUrl || '')}" placeholder="https://... или загрузите выше"/>
      <div id="bf-cover-preview" class="cover-preview hidden">
        <img id="bf-cover-preview-img" src="" alt="Предпросмотр обложки"/>
      </div>
    </div>

    <div class="form-section">
      <h3>${icon('layers', 15)} Вид на книжной полке</h3>
      <div class="form-group">
        <label>Как ставить книгу на полку</label>
        <select id="bf-shelf-display">
          <option value="spine" ${ensureShelvesConfig(S.settings.shelves).bookDisplay[b.id] !== 'cover' ? 'selected' : ''}>Корешком вперёд</option>
          <option value="cover" ${ensureShelvesConfig(S.settings.shelves).bookDisplay[b.id] === 'cover' ? 'selected' : ''}>Обложкой вперёд</option>
        </select>
      </div>
      <div class="form-group">
        <label>Изображение корешка (опционально)</label>
        <div class="flex gap-8 items-center" style="flex-wrap:wrap">
          <button type="button" id="bf-spine-btn" class="btn-secondary" style="flex:1">${icon('camera', 14)} Снять или подогнать корешок</button>
          <button type="button" id="bf-spine-clear" class="btn-secondary hidden" style="width:auto">Убрать</button>
        </div>
        <div id="bf-spine-status" class="form-hint">Если фото не загружено, корешок автоматически окрашивается в цвета обложки.</div>
      </div>
      <div class="form-group">
        <label>Цвет среза страниц (3D-объём книги)</label>
        <div class="plaque-color-presets">
          ${(() => {
            const curEdge = ensureShelvesConfig(S.settings.shelves).bookEdgeColors?.[b.id] || '#ebe1cf';
            return PAGE_EDGE_PRESETS.map((p) => `
              <button type="button" class="plaque-color-dot ${p.color.toLowerCase() === curEdge.toLowerCase() ? 'active' : ''}"
                      data-bf-edge-preset="${p.color}" title="${escAttr(p.label)}" style="background:${p.color}"></button>
            `).join('') + `<input type="color" id="bf-edge-color" value="${escAttr(curEdge)}" title="Свой цвет среза" style="width:34px;height:30px;padding:1px;border-radius:6px;cursor:pointer"/>`;
          })()}
        </div>
        <div class="form-hint mt-4">Подарочный или цветной обрез отображается на страницах 3D-книги под обложкой и корешком.</div>
      </div>
    </div>

    <!-- 🆕 v3.8.5: Метка полки -->
    <div class="form-section">
      <h3>${icon('tag', 15)} Метка полки</h3>
      <div class="form-hint mb-8">Цветная метка, чтобы знать, на какой полке стоит книга</div>
      <div class="shelf-mark-row">
        <input type="color" id="bf-shelf-color" value="${sanitizeColor(b.shelfMark?.color, '#e8a33d').replace('var(--accent)','#e8a33d')}" aria-label="Цвет метки"/>
        <input type="text" id="bf-shelf-text" value="${esc(b.shelfMark?.text || '')}" maxlength="4" placeholder="А1" aria-label="Текст метки"/>
        <span class="shelf-mark-preview" id="bf-shelf-preview"
              style="background:${sanitizeColor(b.shelfMark?.color, 'var(--accent)')}">${esc(b.shelfMark?.text || '')}</span>
        <button type="button" id="bf-shelf-clear" class="icon-btn" aria-label="Убрать метку">${icon('close', 14)}</button>
      </div>
    </div>

    <div class="form-section">
      <h3>${icon('bookClosed', 15)} Формат книги</h3>
      <div class="form-group">
        <div class="tags-chips" id="bf-formats">
          ${Object.entries(BOOK_FORMATS).map(([key, fmt]) => `
            <button class="tag-pick-chip ${selectedFormats.has(key) ? 'active' : ''}" data-format="${key}">
              ${icon(fmt.icon, 13)} ${fmt.label}
            </button>
          `).join('')}
        </div>
      </div>
    </div>
    <div class="form-section">
      <h3>${icon('layers', 15)} Серия</h3>
      <div class="form-group"><label>Название серии</label><input type="text" id="bf-series" value="${esc(b.series || '')}" placeholder="Гарри Поттер" autocomplete="off"/></div>
      <div class="form-row">
        <div class="form-group"><label>Номер в серии</label><input type="number" id="bf-series-num" value="${b.seriesNumber || ''}" min="1" placeholder="1"/></div>
        <div class="form-group"><label>Всего книг в серии</label><input type="number" id="bf-series-total" value="${b.seriesTotal || ''}" min="1" placeholder="7"/></div>
      </div>
    </div>
    <div class="form-section">
      <h3>${icon('coin', 15)} Цена</h3>
      <input type="hidden" id="bf-price-offers" value="${escAttr(JSON.stringify(Array.isArray(b.priceOffers) ? b.priceOffers : []))}"/>
      <input type="hidden" id="bf-source-urls" value="${escAttr(JSON.stringify(Array.isArray(b.sourceUrls) ? b.sourceUrls : []))}"/>
      <input type="hidden" id="bf-sources" value="${escAttr(JSON.stringify(Array.isArray(b.sources) ? b.sources : []))}"/>
      <input type="hidden" id="bf-price-meta" value="${escAttr(JSON.stringify(b.price && typeof b.price === 'object' ? { source: b.price.source || '', label: b.price.label || '', type: b.price.type || 'unknown', url: b.price.url || '', collectedAt: b.price.collectedAt || '' } : {}))}"/>
      <div class="form-row">
        <div class="form-group"><label>Цена</label><input type="number" id="bf-price" value="${b.price?.amount || ''}" min="0" placeholder="599"/></div>
        <div class="form-group"><label>Валюта</label>
          <select id="bf-currency">
            ${Object.entries(CURRENCIES).map(([k, c]) => `<option value="${k}" ${cur === k ? 'selected' : ''}>${c.symbol} ${c.name}</option>`).join('')}
          </select>
        </div>
      </div>
    </div>
    <div class="form-section">
      <h3>${icon('bookOpen', 15)} Статус</h3>
      <div class="form-group"><label>Статус</label>
        <select id="bf-status">
          ${Object.entries(BOOK_STATUSES).map(([k, st]) => `<option value="${k}" ${(b.status || 'wishlist') === k ? 'selected' : ''}>${st.label}</option>`).join('')}
        </select>
      </div>
      <div class="form-row">
        <div class="form-group"><label>Текущая страница</label><input type="number" id="bf-page" value="${b.currentPage || 0}" min="0"/></div>
        <div class="form-group"><label>Оценка (1–5)</label><input type="number" id="bf-rating" value="${b.rating || b.review?.rating || 0}" min="0" max="5"/></div>
      </div>
      <div id="bf-sale-fields" class="${(b.status || 'wishlist') === 'sold' ? '' : 'hidden'}">
        <div class="form-hint mb-8" style="margin-top:10px">${icon('coin', 13)} Продажа (сумма не обязательна)</div>
        <div class="form-row">
          <div class="form-group"><label>Сумма</label><input type="number" id="bf-sale-amount" value="${b.sale?.amount || ''}" min="0" step="0.01" placeholder="1200"/></div>
          <div class="form-group"><label>Валюта</label>
            <select id="bf-sale-currency">
              ${Object.entries(CURRENCIES).map(([k, c]) => `<option value="${k}" ${(b.sale?.currency || 'RUB') === k ? 'selected' : ''}>${c.symbol} ${c.name}</option>`).join('')}
            </select>
          </div>
        </div>
        <div class="form-row">
          <div class="form-group"><label>Дата продажи</label><input type="date" id="bf-sale-date" value="${b.sale?.date || ''}"/></div>
          <div class="form-group"><label>Заметка</label><input type="text" id="bf-sale-note" value="${esc(b.sale?.note || '')}" placeholder="Продано на Авито"/></div>
        </div>
      </div>
    </div>
    <div class="form-section">
      <h3>${icon('fire', 15)} Дополнительные оценки</h3>
      <div class="form-hint mb-8">Оценки от 0 до 5 по каждому параметру</div>
      <div class="form-row-2">
        ${EXTRA_RATINGS.map(cfg => extraRowHtml(cfg, extraValues[cfg.id])).join('')}
      </div>
    </div>
    <div class="form-section">
      <h3>${icon('users', 15)} Герои книги</h3>
      <div class="form-hint mb-8">Добавьте персонажей и оцените их</div>
      <div id="bf-characters-list">
        ${(b.characters || []).map((ch, i) => `
          <div class="character-row" data-char-idx="${i}">
            <input type="text" class="char-name-input" value="${esc(ch.name || '')}" placeholder="Имя персонажа" style="flex:1"/>
            <div class="char-stars">
              ${[1,2,3,4,5].map(s => `<span class="char-star${(ch.rating || 0) >= s ? ' filled' : ''}" data-star="${s}">★</span>`).join('')}
              <input type="hidden" class="char-rating" value="${ch.rating || 0}"/>
            </div>
            <button type="button" class="icon-btn char-del" title="Удалить" aria-label="Удалить">${icon('close', 14)}</button>
          </div>`).join('')}
      </div>
      <button type="button" id="bf-add-char" class="btn-secondary mt-8" style="width:100%">＋ Добавить персонажа</button>
    </div>
    <div class="form-section">
      <h3>${icon('tag', 15)} Теги</h3>
      <div class="form-group">
        <label>Существующие теги</label>
        <div id="bf-tags-chips" class="tags-chips">
          ${S.tags.length === 0
            ? '<span class="text-small text-muted">Тегов пока нет — добавьте новые ниже</span>'
            : S.tags.map(t => {
                const color = sanitizeColor(t.color);
                return `<button class="tag-pick-chip ${selectedTags.has(t.name) ? 'active' : ''}"
                        data-tag="${esc(t.name)}"
                        style="color:${color};border-color:${color}55">${esc(t.name)}</button>`;
              }).join('')}
        </div>
      </div>
      <div class="form-group"><label>Добавить новые (через запятую)</label>
        <input type="text" id="bf-tags" value="" placeholder="фэнтези, бумажная, перечитать"/>
      </div>
    </div>
    <div class="form-section">
      <h3>${icon('sparkles', 15)} Тропы</h3>
      <div class="form-group">
        <label>Тропы книги (через запятую)</label>
        <input type="text" id="bf-tropes" value="${esc((b.tropes || []).join(', '))}" placeholder="enemies to lovers, slow burn, академия магии"/>
        <div class="form-hint">Тропы помогают находить книги по сюжетным паттернам</div>
      </div>
    </div>
    <div class="form-section">
      <h3>${icon('film', 15)} Для блога</h3>
      <div class="toggle-row">
        <span class="toggle-label">${icon('box', 13)} Получена от издательства (PR)</span>
        <div class="toggle ${b.isPR ? 'active' : ''}" id="bf-pr-toggle" role="switch" aria-checked="${!!b.isPR}" tabindex="0"></div>
      </div>
      <div id="bf-pr-fields" class="${b.isPR ? '' : 'hidden'}">
        <div class="form-group"><label>От кого</label><input type="text" id="bf-received-from" value="${esc(b.receivedFrom || '')}" placeholder="Издательство ЭКСМО"/></div>
        <div class="form-group"><label>Дата получения</label><input type="date" id="bf-received-date" value="${b.receivedDate || ''}"/></div>
      </div>
    </div>
    <div class="form-section">
      <h3>${icon('users', 15)} Совместное чтение</h3>
      <div class="toggle-row">
        <span class="toggle-label">Читаем вместе с кем-то</span>
        <div class="toggle ${b.jointReading?.active ? 'active' : ''}" id="bf-joint-toggle" role="switch" aria-checked="${!!b.jointReading?.active}" tabindex="0"></div>
      </div>
      <div id="bf-joint-fields" class="${b.jointReading?.active ? '' : 'hidden'}">
        <div class="form-group"><label>Участники (через запятую)</label><input type="text" id="bf-joint-people" value="${esc((b.jointReading?.participants || []).join(', '))}" placeholder="Аня, Маша, Катя"/></div>
        <div class="form-group"><label>Ссылка на чат</label><input type="url" id="bf-joint-chat" value="${escAttr(b.jointReading?.chatLink || '')}" placeholder="https://t.me/+..."/></div>
        <div class="form-group"><label>Заметки</label><input type="text" id="bf-joint-notes" value="${esc(b.jointReading?.notes || '')}" placeholder="Читаем по 3 главы в день"/></div>
      </div>
    </div>
    <div class="form-section">
      <h3>${icon('edit', 15)} Заметки</h3>
      <div class="form-group"><textarea id="bf-notes" rows="3" placeholder="Личные заметки...">${esc(b.notes || '')}</textarea></div>
    </div>
    <div class="btn-group">
      <button id="bf-save" class="btn-primary">${icon('check', 15)} Сохранить</button>
      ${book ? `<button id="bf-delete" class="btn-danger">${icon('trash', 14)} Удалить</button>` : ''}
    </div>
  `;

  const fb = DOM.formBody;
  fb.querySelector('#bf-scan').addEventListener('click', () => { closeOverlay(DOM.formOverlay); openScanner(); });
  fb.querySelector('#bf-find').addEventListener('click', () => {
    const isbn = fb.querySelector('#bf-isbn').value.trim();
    if (isbn) handleIsbnLookup(isbn);
  });
  fb.querySelector('#bf-websearch').addEventListener('click', () => handleWebSearch());
  // 🔖 3.9.8: OCR → поиск книги (сценарий выбирает пользователь).
  fb.querySelector('#bf-ocr-search')?.addEventListener('click', () => handleOcrBookSearch(fb));
  fb.querySelector('#bf-webquery').addEventListener('keydown', (e) => { if (e.key === 'Enter') handleWebSearch(); });

  // 🔖 3.8.6: AI-поиск книги (xKiro).
  const aiQuery = fb.querySelector('#bf-ai-query');
  const aiSearchBtn = fb.querySelector('#bf-ai-search');
  if (aiQuery && aiSearchBtn) {
    aiSearchBtn.addEventListener('click', () => handleAiBookSearch(fb));
    aiQuery.addEventListener('keydown', (e) => { if (e.key === 'Enter') handleAiBookSearch(fb); });
  }

  fb.querySelector('#bf-page-extract').addEventListener('click', async () => {
    const url = fb.querySelector('#bf-page-url').value.trim();
    if (!url) { showToast('⚠️ Вставьте ссылку на страницу книги', 'error'); return; }
    const btn = fb.querySelector('#bf-page-extract');
    btn.disabled = true;
    try {
      const migrated = migrateAiSettings(S.settings);
      const hasWorker = Boolean(migrated.ai?.corsProxyUrl);
      if (isRussianSourceUrl(url) && hasWorker) {
        const { pages, report } = await loadSourcePages([{ url }], 1);
        const page = pages[0] || null;
        if (page) {
          if (isAiConfigured(S.settings, 'parse') && isAiModelConfigured(S.settings, 'parse')) {
            const queryIsbn = (page.isbnCandidates || [])[0] || '';
            const normRes = await aiNormalizeBookFromSources({ query: url, pages: [page], queryIsbn, sourceReport: report });
            const preview = toPreviewData(normRes, { queryIsbn });
            await openAiDataPreview(fb, preview, {
              fallbackCover: page.meta?.['og:image'] || page.images?.[0]?.url || '',
              normalized: normRes,
            });
            return;
          }
          const localRes = extractPageToMicrolinkResult(page);
          if (localRes?.merged?.title) {
            openMicrolinkPreview(localRes, fb);
            return;
          }
        }
      }
      const result = await extractBookPreview(url);
      if (result && result.merged && result.merged.title) {
        openMicrolinkPreview(result, fb);
      } else {
        showToast('❌ Не удалось извлечь данные', 'error');
      }
    } catch (e) {
      showToast(`❌ ${e instanceof AiApiError ? e.message : 'Не удалось извлечь данные'}`, 'error');
    } finally {
      btn.disabled = false;
    }
  });

  function updateCoverPreview() {
    const url = fb.querySelector('#bf-cover').value.trim();
    const box = fb.querySelector('#bf-cover-preview');
    const img = fb.querySelector('#bf-cover-preview-img');
    const safe = safeUrl(url);
    if (safe) { img.src = safe; box.classList.remove('hidden'); }
    else { box.classList.add('hidden'); img.src = ''; }
  }
  fb.querySelector('#bf-cover').addEventListener('input', debounce(updateCoverPreview, 400));
  updateCoverPreview();

  // Изображение корешка в форме книги
  fb._pendingSpineBlob = null;
  fb._removeSpine = false;
  const spineClearBtn = fb.querySelector('#bf-spine-clear');
  const spineStatusEl = fb.querySelector('#bf-spine-status');
  if (b.id) {
    getShelfAssetUrl(`spine_${b.id}`).then((url) => {
      if (url && spineClearBtn && spineStatusEl) {
        spineClearBtn.classList.remove('hidden');
        spineStatusEl.textContent = '✅ Для этой книги сохранено своё изображение корешка.';
      }
    }).catch(() => {});
  }
  fb.querySelector('#bf-spine-btn')?.addEventListener('click', async () => {
    const blob = await openSpineCaptureAndCropModal();
    if (!blob) return;
    fb._pendingSpineBlob = blob;
    fb._removeSpine = false;
    spineClearBtn?.classList.remove('hidden');
    if (spineStatusEl) spineStatusEl.textContent = '✅ Корешок подогнан (сохранится вместе с книгой)';
  });
  spineClearBtn?.addEventListener('click', () => {
    fb._pendingSpineBlob = null;
    fb._removeSpine = true;
    spineClearBtn.classList.add('hidden');
    if (spineStatusEl) spineStatusEl.textContent = 'Корешок будет окрашен автоматически по обложке.';
  });
  const bfEdgeInp = fb.querySelector('#bf-edge-color');
  fb.querySelectorAll('[data-bf-edge-preset]').forEach((btn) => {
    btn.addEventListener('click', () => {
      if (bfEdgeInp) bfEdgeInp.value = btn.dataset.bfEdgePreset;
      fb.querySelectorAll('[data-bf-edge-preset]').forEach((el) => el.classList.toggle('active', el === btn));
    });
  });
  bfEdgeInp?.addEventListener('input', () => {
    fb.querySelectorAll('[data-bf-edge-preset]').forEach((el) => el.classList.remove('active'));
  });

  // 🆕 v3.8.5: живой предпросмотр метки полки
  const shelfColor = fb.querySelector('#bf-shelf-color');
  const shelfText = fb.querySelector('#bf-shelf-text');
  const shelfPrev = fb.querySelector('#bf-shelf-preview');
  const updateShelfPreview = () => {
    shelfPrev.style.background = shelfColor.value;
    shelfPrev.textContent = shelfText.value.trim();
  };
  shelfColor.addEventListener('input', updateShelfPreview);
  shelfText.addEventListener('input', updateShelfPreview);
  fb.querySelector('#bf-shelf-clear').addEventListener('click', () => {
    shelfText.value = '';
    updateShelfPreview();
  });

  async function handleFormCoverFile(e) {
    const file = e.target.files[0];
    if (!file) return;
    e.target.value = '';
    try {
      const bitmap = await createImageBitmap(file);
      const MAX = 800;
      const scale = Math.min(1, MAX / Math.max(bitmap.width, bitmap.height));
      const canvas = document.createElement('canvas');
      canvas.width = Math.round(bitmap.width * scale);
      canvas.height = Math.round(bitmap.height * scale);
      canvas.getContext('2d').drawImage(bitmap, 0, 0, canvas.width, canvas.height);
      bitmap.close();
      const dataUrl = canvas.toDataURL('image/jpeg', 0.88);
      fb.querySelector('#bf-cover').value = dataUrl;
      fb.querySelector('#bf-cover-preview-img').src = dataUrl;
      fb.querySelector('#bf-cover-preview').classList.remove('hidden');
      showToast('✅ Обложка загружена', 'success');
    } catch (err) { showToast('❌ Не удалось загрузить: ' + err.message, 'error'); }
  }
  fb.querySelector('#bf-cover-gallery-btn').addEventListener('click', () => fb.querySelector('#bf-cover-gallery').click());
  fb.querySelector('#bf-cover-camera-btn').addEventListener('click', () => fb.querySelector('#bf-cover-camera').click());
  fb.querySelector('#bf-cover-gallery').addEventListener('change', handleFormCoverFile);
  fb.querySelector('#bf-cover-camera').addEventListener('change', handleFormCoverFile);

  fb.querySelectorAll('#bf-formats .tag-pick-chip').forEach(chip => {
    chip.addEventListener('click', () => {
      const f = chip.dataset.format;
      if (selectedFormats.has(f)) selectedFormats.delete(f); else selectedFormats.add(f);
      chip.classList.toggle('active');
    });
  });
  fb.querySelectorAll('#bf-tags-chips .tag-pick-chip').forEach(chip => {
    chip.addEventListener('click', () => {
      const t = chip.dataset.tag;
      if (selectedTags.has(t)) selectedTags.delete(t); else selectedTags.add(t);
      chip.classList.toggle('active');
    });
  });

  attachSeriesAutocomplete(fb.querySelector('#bf-series'), S.books, (name) => {
    const total = getSeriesTotal(S.books, name);
    if (total && !fb.querySelector('#bf-series-total').value) {
      fb.querySelector('#bf-series-total').value = total;
    }
  });
  attachCustomSelect(fb.querySelector('#bf-currency'), {});
  // 🆕 v3.8.5: статус — кастомный селект с SVG
  attachCustomSelect(fb.querySelector('#bf-status'), {
    renderOption: (opt) => `<span style="display:flex;align-items:center;gap:8px">${statusIcon(opt.value, 14)} ${esc(BOOK_STATUSES[opt.value]?.label || opt.textContent)}</span>`,
    renderTrigger: (opt) => `<span style="display:flex;align-items:center;gap:8px">${statusIcon(opt.value, 14)} ${esc(BOOK_STATUSES[opt.value]?.label || opt.textContent)}</span>`,
  });
  // 🆕 v3.9.1: пристатус «Продана» — показываем поля продажи
  const statusSel = fb.querySelector('#bf-status');
  const updateSaleFields = () => {
    const show = statusSel.value === 'sold';
    const saleFields = fb.querySelector('#bf-sale-fields');
    if (saleFields) saleFields.classList.toggle('hidden', !show);
  };
  statusSel.addEventListener('change', updateSaleFields);
  updateSaleFields();
  // 🆕 v3.8.5: дата-пикер для даты получения PR
  attachDatePicker(fb.querySelector('#bf-received-date'));

  const prToggle = fb.querySelector('#bf-pr-toggle');
  const togglePr = function() {
    this.classList.toggle('active');
    this.setAttribute('aria-checked', this.classList.contains('active'));
    fb.querySelector('#bf-pr-fields').classList.toggle('hidden');
  };
  prToggle.addEventListener('click', togglePr);
  prToggle.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); togglePr.call(prToggle); }
  });

  const jointToggle = fb.querySelector('#bf-joint-toggle');
  const toggleJoint = function() {
    this.classList.toggle('active');
    this.setAttribute('aria-checked', this.classList.contains('active'));
    fb.querySelector('#bf-joint-fields').classList.toggle('hidden');
  };
  jointToggle.addEventListener('click', toggleJoint);
  jointToggle.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); toggleJoint.call(jointToggle); }
  });

  bindExtraRatings(fb);

  function refreshCharList() {
    const list = fb.querySelector('#bf-characters-list');
    if (!list) return;
    list.querySelectorAll('.char-del').forEach(btn => {
      btn.onclick = () => btn.closest('.character-row').remove();
    });
    list.querySelectorAll('.char-star').forEach(star => {
      const row = star.closest('.char-stars');
      const ratingInput = row.querySelector('.char-rating');
      const allStars = row.querySelectorAll('.char-star');
      let cv = parseInt(ratingInput?.value || 0);
      const update = (v) => allStars.forEach((s, i) => s.classList.toggle('filled', i < v));
      star.onclick = () => {
        const v = parseInt(star.dataset.star);
        cv = (cv === v) ? 0 : v;
        if (ratingInput) ratingInput.value = cv;
        update(cv);
      };
      star.onmouseenter = () => update(parseInt(star.dataset.star));
      star.onmouseleave = () => update(cv);
    });
  }
  refreshCharList();
  fb.querySelector('#bf-add-char')?.addEventListener('click', () => {
    const list = fb.querySelector('#bf-characters-list');
    const row = document.createElement('div');
    row.className = 'character-row';
    row.innerHTML = `
      <input type="text" class="char-name-input" placeholder="Имя персонажа" style="flex:1"/>
      <div class="char-stars">
        ${[1,2,3,4,5].map(s => `<span class="char-star" data-star="${s}">★</span>`).join('')}
        <input type="hidden" class="char-rating" value="0"/>
      </div>
      <button type="button" class="icon-btn char-del" title="Удалить" aria-label="Удалить">${icon('close', 14)}</button>
    `;
    list.appendChild(row);
    refreshCharList();
  });

  fb.querySelector('#bf-save').addEventListener('click', () => saveBookForm(selectedTags, selectedFormats));
  const delBtn = fb.querySelector('#bf-delete');
  if (delBtn) delBtn.addEventListener('click', async () => {
    const ok = await showConfirm('Удалить эту книгу?', { danger: true, okText: 'Удалить' });
    if (ok) {
      // 🆕 P1-5: success toast только после подтверждённого удаления
      // 🆕 P1-8: атомарный каскад — книга, обложка и ссылки в подборках/челленджах
      try {
        await deleteBookCascade(S.editingBookId);
        revokeCoverUrlForBook(S.editingBookId); // 🆕 P2-9: освобождаем object URL удалённой книги
      } catch (err) {
        console.error('[DB] delete book error:', err);
        showToast('❌ Не удалось удалить книгу: ошибка базы данных', 'error');
        return;
      }
      closeOverlay(DOM.formOverlay);
      await refreshData();
      showToast('🗑️ Книга удалена', 'info');
    }
  });

  openOverlay(DOM.formOverlay);
}

// ═══════════════════════════════════════════════
//  СОХРАНЕНИЕ ФОРМЫ (🆕 shelfMark)
// ═══════════════════════════════════════════════
async function saveBookForm(selectedTags, selectedFormats) {
  const f = DOM.formBody;
  const title = f.querySelector('#bf-title').value.trim();
  if (!title) { showToast('⚠️ Введите название книги', 'error'); return; }

  const now = new Date().toISOString();
  const isPR = f.querySelector('#bf-pr-toggle').classList.contains('active');
  const isJoint = f.querySelector('#bf-joint-toggle').classList.contains('active');
  const freeTags = f.querySelector('#bf-tags').value.split(',').map(t => t.trim()).filter(Boolean);
  const tags = [...new Set([...(selectedTags ? [...selectedTags] : []), ...freeTags])];
  const tropes = f.querySelector('#bf-tropes').value.split(',').map(t => t.trim()).filter(Boolean);
  const formats = selectedFormats ? [...selectedFormats] : [];

  // 🆕 v3.8.5: метка полки
  const shelfText = f.querySelector('#bf-shelf-text').value.trim();
  const shelfMark = shelfText
    ? { color: f.querySelector('#bf-shelf-color').value, text: shelfText }
    : { color: '', text: '' };

  const bookData = {
    id: S.editingBookId || `book_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
    title,
    author: f.querySelector('#bf-author').value.trim(),
    cover: f.querySelector('#bf-cover').value.trim(),
    description: f.querySelector('#bf-desc').value.trim(),
    genre: f.querySelector('#bf-genre').value.trim(),
    publisher: f.querySelector('#bf-publisher').value.trim(),
    publishedDate: f.querySelector('#bf-year').value.trim(),
    pageCount: parseInt(f.querySelector('#bf-pages').value) || 0,
    isbn: cleanISBN(f.querySelector('#bf-isbn').value),
    ageRating: f.querySelector('#bf-age').value.trim(),
    series: f.querySelector('#bf-series').value.trim(),
    seriesNumber: parseInt(f.querySelector('#bf-series-num').value) || null,
    seriesTotal: parseInt(f.querySelector('#bf-series-total').value) || null,
    price: (() => {
      const meta = parseJsonObjectField(f.querySelector('#bf-price-meta')?.value);
      return {
        amount: parseFloat(f.querySelector('#bf-price').value) || 0,
        currency: f.querySelector('#bf-currency').value,
        // 🔖 3.9.1 §8: метаданные выбранной цены (источник/тип/URL/дата сбора)
        source: String(meta.source || ''),
        label: String(meta.label || ''),
        type: String(meta.type || 'unknown'),
        url: meta.url ? safeLinkUrl(meta.url) : '',
        collectedAt: String(meta.collectedAt || ''),
      };
    })(),
    priceOffers: parseJsonArrayField(f.querySelector('#bf-price-offers')?.value)
      .filter(p => Number(p.amount) > 0)
      .map(p => ({ amount: Number(p.amount), currency: String(p.currency || 'RUB').toUpperCase(), type: String(p.type || 'unknown'), source: String(p.source || ''), url: safeLinkUrl(p.url || '') })),
    sourceUrls: parseJsonArrayField(f.querySelector('#bf-source-urls')?.value).map(u => safeLinkUrl(u)).filter(Boolean),
    // 🔖 3.9.1 §9: источники книги с метаданными (url/domain/type/fields/...)
    sources: parseJsonArrayField(f.querySelector('#bf-sources')?.value),
    status: f.querySelector('#bf-status').value,
    // 🆕 v3.9.1: продажа книги (статус «Продана»)
    sale: {
      amount: parseFloat(f.querySelector('#bf-sale-amount')?.value) || 0,
      currency: f.querySelector('#bf-sale-currency')?.value || 'RUB',
      date: f.querySelector('#bf-sale-date')?.value || '',
      note: f.querySelector('#bf-sale-note')?.value.trim() || '',
    },
    currentPage: parseInt(f.querySelector('#bf-page').value) || 0,
    rating: parseInt(f.querySelector('#bf-rating').value) || 0,
    tags, tropes, formats, shelfMark,
    isPR,
    receivedFrom: isPR ? f.querySelector('#bf-received-from').value.trim() : '',
    receivedDate: isPR ? f.querySelector('#bf-received-date').value : '',
    jointReading: {
      active: isJoint,
      participants: isJoint ? f.querySelector('#bf-joint-people').value.split(',').map(p => p.trim()).filter(Boolean) : [],
      chatLink: isJoint ? safeLinkUrl(f.querySelector('#bf-joint-chat').value.trim()) : '',
      notes: isJoint ? f.querySelector('#bf-joint-notes').value.trim() : '',
      startDate: isJoint ? (S.books.find(b => b.id === S.editingBookId)?.jointReading?.startDate || now.slice(0, 10)) : '',
    },
    notes: f.querySelector('#bf-notes').value.trim(),
    pepperRating: parseInt(f.querySelector('#bf-pepper')?.value) || 0,
    tearRating: parseInt(f.querySelector('#bf-tear')?.value) || 0,
    intrigueRating: parseInt(f.querySelector('#bf-intrigue')?.value) || 0,
    horrorRating: parseInt(f.querySelector('#bf-horror')?.value) || 0,
    characters: [...(f.querySelectorAll('#bf-characters-list .character-row') || [])].map(row => ({
      name: row.querySelector('.char-name-input')?.value.trim() || '',
      rating: parseInt(row.querySelector('.char-rating')?.value) || 0,
    })).filter(ch => ch.name),
    dateAdded: S.editingBookId ? (S.books.find(b => b.id === S.editingBookId)?.dateAdded || now) : now,
    updatedAt: now,
  };

  // 🆕 P2-10: единый переход статуса вызывается и из формы, и из dropdown —
  // side effects (даты, readingDays, confetti, rating prompt) больше не дублируются.
  // Старые значения формы сохраняются, переход применяется только при реальной смене.
  let statusFx = { confetti: false, askRating: false };
  if (S.editingBookId) {
    const ex = S.books.find(b => b.id === S.editingBookId);
    if (ex) {
      bookData.contentItems = ex.contentItems || [];
      bookData.review = ex.review || {};
      bookData.readingForContent = ex.readingForContent || {};
      bookData.dateStarted = ex.dateStarted || '';
      bookData.dateFinished = ex.dateFinished || '';
      bookData.readingDays = ex.readingDays;
      bookData.source = ex.source || 'manual';
      if (ex.status !== bookData.status) {
        statusFx = applyStatusTransition(bookData, ex.status, bookData.status, now);
      }
    }
  } else {
    bookData.contentItems = []; bookData.review = {}; bookData.readingForContent = {};
    bookData.source = 'manual';
    // 🆕 P2-10: для новой книги тоже единый переход — даты/readingDays/confetti/rating
    // не зависят от того, открыли книгу через форму или через dropdown.
    statusFx = applyStatusTransition(bookData, '', bookData.status, now);
  }

  try {
    for (const t of tags) {
      if (!S.tags.find(x => x.name === t)) {
        await putTag({ name: t, color: pickTagColor(S.tags.length) });
      }
    }
  } catch (err) {
    console.error('[DB] saveBookForm tags error:', err);
    showToast('❌ Не удалось сохранить книгу: ошибка базы данных', 'error');
    return;
  }

  const coverVal = bookData.cover;
  if (coverVal && coverVal.startsWith('data:')) {
    try {
      const arr = coverVal.split(',');
      const mime = arr[0].match(/:(.*?);/)?.[1] || 'image/jpeg';
      const bytes = atob(arr[1]);
      const buf = new Uint8Array(bytes.length);
      for (let i = 0; i < bytes.length; i++) buf[i] = bytes.charCodeAt(i);
      const blob = new Blob([buf], { type: mime });
      if (isValidCoverBlob(blob)) {
        await saveCover(bookData.id, blob);
        bookData.coverUrl = URL.createObjectURL(blob);
        cacheCoverUrl(bookData.id, bookData.coverUrl);
        bookData.cover = '';
      } else {
        bookData.cover = '';
      }
    } catch (err) { console.warn('[Cover] dataURL save failed:', err); bookData.cover = ''; }
  } else if (coverVal && /^https?:\/\//i.test(coverVal)) {
    const safeCover = safeUrl(coverVal);
    try {
      const blob = await (await fetch(safeCover)).blob();
      if (isValidCoverBlob(blob)) {
        await saveCover(bookData.id, blob);
        bookData.coverUrl = URL.createObjectURL(blob);
        cacheCoverUrl(bookData.id, bookData.coverUrl);
        // 🆕 P1-3: сохраняем исходный http(s)-текст как фолбэк в бэкапе
        // (сам coverUrl — сессионный blob:, мёртвый после reload).
        // safeCover уже нормализован safeUrl() — только http/https.
        bookData.cover = safeCover;
      } else {
        bookData.coverUrl = safeCover;
      }
    } catch { bookData.coverUrl = safeCover || coverVal; }
  } else if (coverVal) {
    // Не http(s)/data: — оставляем только безопасную схему обложки (blob/http/https) или ''.
    // javascript:, custom:, file: и пр. в IndexedDB не попадают.
    bookData.cover = safeUrl(coverVal);
  }

  // 🆕 P3-2: офлайн-сохранение книги с ISBN → отложенная досинхронизация
  // метаданных (Background Sync). Маркер ставится ДО записи, чтобы книга
  // с первой же версии «знала» о pending-синхронизации.
  const needOfflineSync = !navigator.onLine && validateISBN(bookData.isbn);
  if (needOfflineSync) bookData.pendingSync = true;

  // 🆕 P1-5: подтверждённый commit только после успешной записи.
  // Ошибка IndexedDB → НЕ закрываем форму (введённое сохраняется),
  // НЕ показываем success toast.
  try {
    await putBook(bookData);
  } catch (err) {
    console.error('[DB] saveBookForm error:', err);
    showToast('❌ Не удалось сохранить книгу: ошибка базы данных', 'error');
    return;
  }

  // Сохраняем режим отображения на полке, цвет среза и фото корешка (если менялись в форме)
  try {
    const shelfDisp = f.querySelector('#bf-shelf-display')?.value === 'cover' ? 'cover' : 'spine';
    const edgeCol = (f.querySelector('#bf-edge-color')?.value || '').trim().toLowerCase();
    const curShelves = ensureShelvesConfig(S.settings.shelves);
    let shelvesDirty = false;
    if ((curShelves.bookDisplay[bookData.id] || 'spine') !== shelfDisp) {
      curShelves.bookDisplay[bookData.id] = shelfDisp;
      shelvesDirty = true;
    }
    const prevEdge = (curShelves.bookEdgeColors[bookData.id] || '#ebe1cf').toLowerCase();
    if (edgeCol && edgeCol !== prevEdge) {
      if (edgeCol === '#ebe1cf') delete curShelves.bookEdgeColors[bookData.id];
      else curShelves.bookEdgeColors[bookData.id] = edgeCol;
      shelvesDirty = true;
    }
    if (shelvesDirty) {
      S.settings.shelves = curShelves;
      await saveAppSettings();
    }
    if (f._pendingSpineBlob) {
      await saveShelfAssetBlob(`spine_${bookData.id}`, f._pendingSpineBlob);
    } else if (f._removeSpine) {
      await removeShelfAsset(`spine_${bookData.id}`);
    }
  } catch (err) {
    console.warn('[Shelves] Не удалось сохранить параметры корешка:', err);
  }

  // 🆕 P3-2: реальное наполнение очереди Background Sync + регистрация.
  // Best-effort: сбой очереди не отменяет уже сохранённую книгу.
  if (needOfflineSync) await maybeEnqueueOfflineSync(bookData);
  closeOverlay(DOM.formOverlay);
  await refreshData();
  // 🆕 P2-10: confetti и rating prompt — только от реально случившегося
  // перехода (единая семантика с dropdown), а не от повторного сохранения
  // формы уже-finished книги.
  if (statusFx.confetti && S.settings.confetti) fireConfetti();
  if (statusFx.askRating) {
    const saved = S.books.find(b => b.id === bookData.id);
    openRatingModal(saved || bookData);
  }
  showToast(S.editingBookId ? '✅ Книга обновлена' : '✅ Книга добавлена', 'success');
  S.editingBookId = null;
}

/**
 * 🆕 P3-2: кладёт книгу в очередь отложенной досинхронизации метаданных
 * (Background Sync, tag 'sync-book-metadata'). Вызывается из saveBookForm
 * ПОСЛЕ успешной записи книги, только при офлайн-режиме и валидном ISBN.
 *
 * Идемпотентность: повторный вызов для уже поставленной в очередь книги
 * (повторное сохранение формы / редактирование) НЕ дублирует запись.
 *
 * Сбой очереди НЕ бросает исключение: книга уже сохранена, теряется только
 * «досинхронизация» — логируем warning (fail-loud, а не тихое проглатывание).
 *
 * @param {{ id: string, isbn: string }} book
 * @returns {Promise<boolean>} true — книга в очереди (или уже стояла)
 */
export async function maybeEnqueueOfflineSync(book) {
  if (navigator.onLine || !validateISBN(book?.isbn)) return false;
  try {
    const queued = await getPendingSync();
    if (queued.some(x => x.bookId === book.id)) return true;
    await putPendingSync({ id: `ps_${book.id}`, bookId: book.id, isbn: cleanISBN(book.isbn) });
    registerPendingSync('sync-book-metadata').catch(err =>
      console.warn('[Sync] Не удалось зарегистрировать background sync:', err.message));
    return true;
  } catch (err) {
    console.warn('[Sync] Отложенная синхронизация недоступна:', err.message);
    return false;
  }
}

function pickTagColor(i) {
  const colors = ['#e8a33d','#94b878','#d98aa8','#7fb8b0','#b092d6','#8aa3c9','#e0955c','#d97b6c'];
  return colors[i % colors.length];
}
// ═══════════════════════════════════════════════
//  MICROLINK ПРЕДПРОСМОТР (маппинг полей)
// ═══════════════════════════════════════════════
function openMicrolinkPreview(result, fb) {
  const { merged, fields } = result;
  const TARGETS = [
    { value: '', label: '— Не использовать —' },
    { value: 'title', label: 'Название' }, { value: 'author', label: 'Автор' },
    { value: 'isbn', label: 'ISBN' }, { value: 'publisher', label: 'Издательство' },
    { value: 'year', label: 'Год' }, { value: 'pages', label: 'Страницы' },
    { value: 'genre', label: 'Жанр' }, { value: 'desc', label: 'Описание' },
    { value: 'cover', label: 'Обложка' }, { value: 'price', label: 'Цена' },
    { value: 'age', label: 'Возраст' }, { value: 'series', label: 'Серия' },
  ];
  const SOURCE_LABELS = { 'json-ld': 'JSON-LD', 'open-graph': 'Open Graph', 'microdata': 'Microdata', 'microlink': 'Microlink' };
  const cleanFields = (fields || []).filter((f) => {
    const k = String(f.key || '').toLowerCase();
    return k !== 'og:locale' && k !== 'locale' && k !== 'og:site_name' && k !== 'site_name' && k !== 'og:type' && k !== 'type';
  });
  const mapping = {};
  cleanFields.forEach((f) => {
    let target = f.target || '';
    const k = String(f.key || '').toLowerCase();
    if (!target && (k === 'og:description' || k === 'description')) target = 'desc';
    mapping[f.id] = target;
  });

  const overlay = document.createElement('div');
  overlay.className = 'overlay';
  overlay.innerHTML = `
    <div class="overlay-panel" style="max-height:88dvh">
      <div class="overlay-header">
        <h2>${icon('download', 16)} Предпросмотр данных</h2>
        <button class="icon-btn ml-close">${icon('close', 16)}</button>
      </div>
      <div class="overlay-body">
        <div class="text-small text-muted mb-16">
          Найдено полей: <strong>${cleanFields.length}</strong>.
          Назначьте, куда подставить каждое поле, затем «Применить».
        </div>
        <div id="ml-fields">
          ${cleanFields.map(f => `
            <div class="ml-field" data-field-id="${f.id}">
              <div class="ml-field-head">
                <span class="badge">${SOURCE_LABELS[f.source] || f.source}</span>
                <span class="text-small text-muted">${esc(f.key)}</span>
              </div>
              <div class="text-small" style="margin:6px 0">${esc(f.value || '—')}</div>
              <select class="ml-target" data-field-id="${f.id}">
                ${TARGETS.map(t => `<option value="${t.value}" ${mapping[f.id] === t.value ? 'selected' : ''}>${t.label}</option>`).join('')}
              </select>
            </div>
          `).join('')}
        </div>
        <button id="ml-apply" class="btn-primary mt-16">${icon('check', 15)} Применить</button>
      </div>
    </div>
  `;
  document.body.appendChild(overlay);
  trackOverlay(overlay, { onClose: () => close() });

  overlay.querySelectorAll('.ml-target').forEach(sel => {
    sel.addEventListener('change', () => { mapping[sel.dataset.fieldId] = sel.value; });
  });

  const close = () => {
    overlay.remove();
    untrackOverlay(overlay);
  };
  overlay.querySelector('.ml-close').addEventListener('click', close);
  overlay.addEventListener('click', (e) => { if (e.target === overlay) close(); });

  overlay.querySelector('#ml-apply').addEventListener('click', () => {
    const values = {};
    cleanFields.forEach(f => {
      const target = mapping[f.id];
      if (target && f.value && !values[target]) values[target] = f.value;
    });
    const set = (id, val) => { const el = fb.querySelector(id); if (el && val) el.value = val; };
    if (values.title) set('#bf-title', values.title);
    if (values.author) set('#bf-author', values.author);
    if (values.isbn) set('#bf-isbn', values.isbn);
    if (values.publisher) set('#bf-publisher', values.publisher);
    if (values.year) set('#bf-year', values.year);
    if (values.pages) set('#bf-pages', values.pages);
    if (values.genre) set('#bf-genre', values.genre);
    if (values.desc) set('#bf-desc', values.desc);
    if (values.cover) set('#bf-cover', values.cover);
    if (values.age) set('#bf-age', values.age);
    if (values.series) set('#bf-series', values.series);
    if (values.price) {
      const pm = values.price.match(/([\d.]+)\s*([A-Za-zА-Яа-я]*)/);
      if (pm) { set('#bf-price', pm[1]); if (pm[2]) set('#bf-currency', pm[2].toUpperCase()); }
    }
    close();
    showToast('✅ Данные применены', 'success');
  });
}

// ═══════════════════════════════════════════════
//  ПОИСК В ИНТЕРНЕТЕ (🆕 SVG-бейджи источников)
// ═══════════════════════════════════════════════
async function handleWebSearch() {
  const fb = DOM.formBody;
  const query = fb.querySelector('#bf-webquery').value.trim();
  const resultsEl = fb.querySelector('#bf-webresults');
  if (!query) { showToast('⚠️ Введите название или автора', 'error'); return; }

  resultsEl.innerHTML = '<div class="text-center text-muted text-small" style="padding:14px"><div class="spinner" style="margin:0 auto 8px;width:26px;height:26px"></div>Ищу в интернете...</div>';

  const litresKeys = S.settings.lrAppId && S.settings.lrSecret
    ? { appId: S.settings.lrAppId, secretKey: S.settings.lrSecret } : null;
  // 🔖 3.9.6: детерминированный ranking и дедупликация (exact ISBN первым).
  const results = rankSearchResults(await searchBooks(query, litresKeys), { query });

  if (results.length === 0) {
    resultsEl.innerHTML = '<div class="text-center text-muted text-small" style="padding:14px">Ничего не найдено. Попробуйте другой запрос или заполните вручную.</div>';
    return;
  }

  const sourceMeta = {
    google: { label: 'Google Books', cls: 'badge-reading', ic: 'bookOpen' },
    openlibrary: { label: 'Open Library', cls: 'badge-status', ic: 'library' },
    litres: { label: 'ЛитРес', cls: 'badge-pr', ic: 'bookClosed' },
    microlink: { label: 'Microlink', cls: 'badge-content', ic: 'link' },
  };

  resultsEl.innerHTML = results.map((r, i) => {
    const src = sourceMeta[r.source] || { label: r.source, cls: 'badge-source', ic: 'globe' };
    return `
      <div class="web-result" data-idx="${i}">
         ${safeUrl(r.cover)
           ? `<img class="web-result-cover" src="${esc(safeUrl(r.cover))}" alt="" loading="lazy" referrerpolicy="no-referrer" data-cover-fallback data-cover-title="${escAttr(r.title || '')}" data-cover-placeholder-class="web-result-cover web-result-cover-placeholder"/>`
           : coverPlaceholderHtml(r.title, 'web-result-cover web-result-cover-placeholder')}

        <div class="web-result-info">
          <div class="web-result-title">${esc(r.title)}</div>
          <div class="web-result-meta">${esc(r.author)}${r.publisher ? ' · ' + esc(r.publisher) : ''}${r.pageCount ? ' · ' + r.pageCount + ' стр.' : ''}</div>
          <span class="web-result-source book-badge ${src.cls}">${icon(src.ic, 11)} ${src.label}</span>
        </div>
      </div>
    `;
  }).join('');

  resultsEl.querySelectorAll('.web-result').forEach(el => {
    el.addEventListener('click', () => {
      const r = results[parseInt(el.dataset.idx)];
      fillFormFromResult(r);
      showToast(`✅ Выбрано: ${sourceMeta[r.source]?.label || r.source}`, 'success');
    });
  });
}

function fillFormFromResult(r) {
  const fb = DOM.formBody;
  const set = (id, val) => { const el = fb.querySelector(id); if (el && val) el.value = val; };
  set('#bf-title', r.title); set('#bf-author', r.author); set('#bf-genre', r.genre);
  set('#bf-publisher', r.publisher); set('#bf-year', r.publishedDate); set('#bf-pages', r.pageCount);
  set('#bf-desc', r.description); set('#bf-cover', r.cover); set('#bf-isbn', r.isbn);
  if (r.litresSeries?.length > 0) { set('#bf-series', r.litresSeries[0].name); set('#bf-series-num', r.litresSeries[0].number); }
  if (r.litresMinAge) set('#bf-age', r.litresMinAge + '+');
  if (r.price?.amount > 0) { set('#bf-price', r.price.amount); set('#bf-currency', r.price.currency); }
}

/**
 * 🔖 3.9.1 §3B: оставляет результаты только из включённых российских
 * источников. Если настройка `aiEnabledSources` задана — по ней, иначе по
 * встроенному allowlist. Если ни один результат не подошёл — возвращает все
 * (не ломаем поиск, когда источник вне списка).
 * @param {Array<{url:string}>} results
 */
function filterSourceResults(results) {
  const enabled = Array.isArray(S.settings.aiEnabledSources) && S.settings.aiEnabledSources.length
    ? S.settings.aiEnabledSources.map((d) => String(d).toLowerCase().replace(/^www\./, ''))
    : null;
  const hostOf = (u) => { try { return new URL(u).hostname.toLowerCase().replace(/^www\./, ''); } catch { return ''; } };
  const matches = (r) => {
    const host = hostOf(r.url || '');
    if (!host) return false;
    if (enabled) return enabled.some((d) => host === d || host.endsWith('.' + d));
    return isRussianSourceUrl(r.url);
  };
  const preferred = results.filter(matches);
  return preferred.length ? preferred : results;
}

// ═══════════════════════════════════════════════
//  🔖 3.9.8: OCR → ПОИСК КНИГИ (с подтверждением)
// ═══════════════════════════════════════════════
let _ocrSearchBusy = false;

/**
 * Фото страницы → OCR (пользователь правит распознанный текст в оверлее
 * ocr.js) → извлечение ISBN/названия/автора (ocr-search.js) → СПРАШИВАЕМ,
 * где искать. Автоматического поиска «по умолчанию» нет: сеть вызывается
 * только после явного выбора пользователя.
 * @param {HTMLElement} fb — тело формы книги
 */
async function handleOcrBookSearch(fb) {
  if (_ocrSearchBusy) return;
  _ocrSearchBusy = true;
  try {
    // checkOcrSupport ходит в сеть (HEAD) — оффлайн это не показатель:
    // если полный комплект OCR-ресурсов уже в runtime-кеше, OCR работает.
    const support = await checkOcrSupport();
    if (!support || support.ok === false) {
      const cached = await isOcrReadyOffline();
      if (!cached || cached.ok === false) {
        showToast(`⚠️ OCR недоступен: ${(support && support.error) || 'ресурсы не загружены'}`, 'error');
        return;
      }
    }
    const text = await captureQuoteByPhoto();
    if (!text) return;                        // отменено — ничего не ищем
    openOcrSearchConfirm(fb, analyzeOcrText(text));
  } finally {
    _ocrSearchBusy = false;
  }
}

/**
 * Окно подтверждения: что увидели в тексте + варианты поиска.
 * Кнопки соответствуют сценариям из searchStrategies(); при пустом
 * анализе остаётся только ручной запрос.
 *
 * @param {HTMLElement} fb — контейнер формы (нужны #bf-webquery/#bf-ai-query)
 * @param {ReturnType<typeof analyzeOcrText>} analysis
 * @param {{onIsbn?:Function,onWeb?:Function,onAi?:Function,aiConfigured?:boolean}} [hooks]
 *   onIsbn/onWeb/onAi — способ запустить поиск; по умолчанию используются
 *   штатные обработчики формы. Нужны для тестов и для единой точки запуска.
 */
export function openOcrSearchConfirm(fb, analysis, hooks = {}) {
  const found = analysis || {};
  const aiReady = hooks.aiConfigured !== undefined
    ? Boolean(hooks.aiConfigured)
    : (isAiConfigured(S.settings) && isAiModelConfigured(S.settings));
  const strategies = searchStrategies(found, { aiConfigured: aiReady });
  const onIsbn = hooks.onIsbn || ((value) => handleIsbnLookup(value));
  const onWeb = hooks.onWeb || ((value) => {
    const webInput = fb.querySelector('#bf-webquery');
    if (webInput) webInput.value = value;
    handleWebSearch();
  });
  const onAi = hooks.onAi || ((value) => {
    const aiInput = fb.querySelector('#bf-ai-query');
    if (aiInput) aiInput.value = value;
    handleAiBookSearch(fb);
  });
  const detected = [
    found.isbn ? `<div class="ocr-search-row"><span class="badge">ISBN</span> <strong>${esc(found.isbn)}</strong></div>` : '',
    found.title ? `<div class="ocr-search-row"><span class="badge">Название</span> ${esc(found.title)}</div>` : '',
    found.author ? `<div class="ocr-search-row"><span class="badge">Автор</span> ${esc(found.author)}</div>` : '',
  ].filter(Boolean).join('');
  // Кнопки — ровно сценарии из searchStrategies(); если распознано ничего,
  // остаётся ручной запрос (поиск по '' не запускается никогда).
  const actions = strategies.length
    ? strategies.map((s) => `<button type="button" class="btn-${s.id === 'isbn' ? 'primary' : 'secondary'} ocrs-go" data-strategy="${escAttr(s.id)}">${esc(s.label)}</button>`).join('')
    : `<button type="button" class="btn-secondary ocrs-go" data-strategy="web">${icon('search', 14)} Искать в интернете</button>`;

  const overlay = document.createElement('div');
  overlay.className = 'overlay';
  overlay.innerHTML = `
    <div class="overlay-panel" style="max-height:88dvh">
      <div class="overlay-header">
        <h2>${icon('scan', 16)} Найти книгу по фото</h2>
        <button class="icon-btn ocrs-close" aria-label="Закрыть">${icon('close', 16)}</button>
      </div>
      <div class="overlay-body">
        ${detected || `<div class="form-hint">ISBN и название не распознаны. Проверьте текст или введите запрос вручную — поиск запустится только после нажатия кнопки.</div>`}
        ${found.excerpt ? `<details class="mt-8"><summary class="text-small text-muted" style="cursor:pointer">Показать распознанный текст</summary><div class="text-small" style="margin-top:6px;white-space:pre-wrap">${esc(found.excerpt)}</div></details>` : ''}
        <div class="form-group" style="margin-top:12px">
          <label for="ocrs-query">Запрос</label>
          <input type="text" id="ocrs-query" value=""/>
        </div>
        <div class="btn-group ocr-search-actions" style="flex-wrap:wrap">
          ${actions}
          <button type="button" class="btn-secondary ocrs-cancel">Отмена</button>
        </div>
      </div>
    </div>`;
  document.body.appendChild(overlay);
  trackOverlay(overlay, { onClose: () => close() });

  const close = () => { overlay.remove(); untrackOverlay(overlay); };
  const input = overlay.querySelector('#ocrs-query');
  // Значение ставим свойством DOM, а не через атрибут: разметка из
  // распознанного текста не может «раскрыться» в innerHTML оверлея.
  input.value = found.isbn || found.query || '';
  const currentQuery = () => (input.value || '').trim();

  function run(strategyId) {
    const typed = currentQuery();
    const value = strategyId === 'isbn'
      ? (found.isbn || typed)
      : (typed || found.query || '');
    if (!value) { showToast('⚠️ Введите запрос для поиска', 'error'); return; }
    close();
    if (strategyId === 'isbn') onIsbn(value);
    else if (strategyId === 'ai') onAi(value);
    else onWeb(value);
  }

  overlay.querySelector('.ocrs-close').addEventListener('click', close);
  overlay.querySelector('.ocrs-cancel').addEventListener('click', close);
  overlay.addEventListener('click', (e) => { if (e.target === overlay) close(); });
  input.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') { e.preventDefault(); run(strategies[0]?.id || 'web'); }
  });
  overlay.querySelectorAll('.ocrs-go').forEach((btn) => {
    btn.addEventListener('click', () => run(btn.dataset.strategy));
  });
  setTimeout(() => input.focus(), 60);
}

// ═══════════════════════════════════════════════
//  🔖 3.9.5: единый отчёт об источниках
// ═══════════════════════════════════════════════
/**
 * Человекочитаемые состояния источника (source report). `tone` задаёт цвет
 * в UI: ok — зелёный, warn — оранжевый, bad — красный, muted — серый.
 */
export const SOURCE_REPORT_STATUS = Object.freeze({
  ok: Object.freeze({ icon: '✅', label: 'загружено', tone: 'ok' }),
  partial: Object.freeze({ icon: '⚠️', label: 'неполная страница', tone: 'warn' }),
  requires_js: Object.freeze({ icon: '⚠️', label: 'нужен JavaScript', tone: 'warn' }),
  captcha: Object.freeze({ icon: '🚫', label: 'CAPTCHA', tone: 'bad' }),
  cloudflare: Object.freeze({ icon: '🚫', label: 'Cloudflare', tone: 'bad' }),
  blocked: Object.freeze({ icon: '🚫', label: 'доступ закрыт', tone: 'bad' }),
  network_error: Object.freeze({ icon: '❌', label: 'ошибка загрузки', tone: 'bad' }),
  unsupported: Object.freeze({ icon: '—', label: 'вне списка источников', tone: 'muted' }),
});

/** Только http(s)-URL попадают в отчёт и ссылки «открыть». */
function reportUrl(value) {
  const raw = String(value || '').trim();
  return /^https?:\/\//i.test(raw) ? raw : '';
}

/** Нормализует и дедуплицирует предупреждения отчёта. */
function reportWarnings(list) {
  return [...new Set((Array.isArray(list) ? list : []).map((w) => String(w || '').trim()).filter(Boolean))].slice(0, 8);
}

/**
 * Одна запись отчёта об источнике. Чистая функция: не ходит в сеть и не
 * трогает DOM. Принимает либо распарсенную страницу (page.quality), либо
 * ошибку загрузки, либо признак «домен вне реестра».
 *
 * @param {{url?:string}} result — результат поиска
 * @param {{page?:object|null, error?:Error|null, unsupported?:boolean}} [opts]
 * @returns {{url:string, domain:string, type:string, label:string,
 *   status:string, httpStatus:number, usable:boolean, needsManual:boolean,
 *   reason:string, warnings:string[]}}
 */
export function buildSourceReportEntry(result = {}, { page = null, error = null, unsupported = false } = {}) {
  const url = reportUrl(result?.url || page?.url || '');
  const directEntry = getSourceEntry(url);
  const domain = String(page?.domain || directEntry?.domain || normalizeSourceHost(url) || '').toLowerCase();
  const entry = getSourceEntry(domain) || directEntry;
  const quality = page?.quality || null;
  const type = entry?.type || sourceTypeByDomain(domain || url);
  const label = entry?.label || domain || String(result?.source || '').trim();

  let status = 'network_error';
  let httpStatus = 0;
  let usable = false;
  let needsManual = true;
  let reason = '';

  if (unsupported) {
    status = 'unsupported';
    reason = 'Источник вне списка поддерживаемых книжных сайтов — автоматическая загрузка недоступна.';
  } else if (error) {
    const code = Number(error.status) || 0;
    httpStatus = code;
    const message = String(error.message || '').trim();
    // 403/429/451/503 от Worker — это блокировка источника, а не сеть.
    status = [403, 429, 451, 503].includes(code) || /captcha|блокиров|cloudflare/i.test(message)
      ? 'blocked'
      : 'network_error';
    reason = message || 'Не удалось загрузить источник.';
  } else if (page) {
    const qStatus = String(quality?.status || '');
    status = PAGE_QUALITY_STATUSES.includes(qStatus) ? qStatus : (page.text ? 'ok' : 'requires_js');
    httpStatus = Number(quality?.httpStatus ?? page.status) || 0;
    usable = quality?.usable !== false;
    needsManual = Boolean(quality?.needsManual);
    reason = String(quality?.reason || '').trim();
  }

  return {
    url,
    domain,
    type,
    label,
    status,
    httpStatus,
    usable,
    needsManual,
    reason,
    warnings: reportWarnings(page?.warnings),
  };
}

/**
 * HTML-отчёт об источниках: статус каждой страницы, причина и ссылка
 * «открыть» для ручного сценария. Все данные экранируются, URL проходят
 * через safeLinkUrl (javascript:/data: не попадают в href).
 *
 * @param {Array<object>} report — записи buildSourceReportEntry
 * @param {{title?:string}} [opts]
 * @returns {string}
 */
export function renderSourceReport(report, { title = 'Источники' } = {}) {
  const list = (Array.isArray(report) ? report : []).filter(Boolean);
  if (!list.length) return '';
  const rows = list.map((s) => {
    const meta = SOURCE_REPORT_STATUS[s.status] || { icon: '•', label: s.status || 'неизвестно', tone: 'muted' };
    const label = s.label || s.domain || 'источник';
    const href = safeLinkUrl(s.url);
    const open = href ? ` · <a href="${escAttr(href)}" target="_blank" rel="noopener noreferrer">открыть</a>` : '';
    const http = s.httpStatus ? ` · HTTP ${esc(String(s.httpStatus))}` : '';
    const reason = s.reason ? `<div class="source-report-reason">${esc(s.reason)}</div>` : '';
    return `<div class="source-report-row" data-tone="${escAttr(meta.tone)}">
      <div class="source-report-head">
        <span class="source-report-name">${meta.icon} ${esc(label)}</span>
        <span class="source-report-state">${esc(meta.label)}${http}${open}</span>
      </div>${reason}</div>`;
  }).join('');
  const manualCount = list.filter((s) => s.needsManual && s.status !== 'unsupported').length;
  const hint = manualCount
    ? `<div class="source-report-hint">${manualCount} источник(ов) недоступны автоматически — откройте страницу вручную и заполните форму.</div>`
    : '';
  return `<div class="source-report" role="status">
    <div class="source-report-title">${icon('link', 12)} ${esc(title)} (${list.length})</div>
    ${hint}${rows}
  </div>`;
}

/**
 * 🔖 3.9.1 §3B: подгружает страницы найденных источников через Worker и
 * парсит их клиентским extractor. Возвращает пригодные для AI страницы и
 * единый отчёт по ВСЕМ проверенным источникам (включая заблокированные):
 * недоступные страницы больше не пропадают молча.
 * @param {Array<{url:string}>} results
 * @param {number} [limit]
 * @returns {Promise<{pages: object[], report: object[]}>}
 */
export async function loadSourcePages(results, limit = 4) {
  const pages = [];
  const report = [];
  const list = Array.isArray(results) ? results.slice(0, Math.max(0, limit)) : [];
  for (const r of list) {
    const url = String(r?.url || '');
    if (!isRussianSourceUrl(url)) {
      report.push(buildSourceReportEntry(r, { unsupported: true }));
      continue;
    }
    try {
      const env = await getAiClientForTask(S.settings, 'parse').fetchPage({ url });
      const page = extractPage(env);
      const entry = buildSourceReportEntry(r, { page });
      report.push(entry);
      if (entry.usable) pages.push(page);
    } catch (e) {
      report.push(buildSourceReportEntry(r, { error: e }));
    }
  }
  return { pages, report };
}

// ═══════════════════════════════════════════════
//  🔖 3.8.6: AI-ПОИСК КНИГИ (xKiro)
// ═══════════════════════════════════════════════
async function handleAiBookSearch(fb, options = {}) {
  const query = (fb.querySelector('#bf-ai-query')?.value || '').trim();
  const resultsEl = fb.querySelector('#bf-ai-results');
  const previewOptions = options.previewOptions || {};
  if (!query) { showToast('⚠️ Введите запрос', 'error'); return; }
  if (!isAiConfigured(S.settings, 'search')) { showToast('⚠️ AI не настроен: откройте Настройки → AI-провайдер', 'error'); return; }
  if (!isAiModelConfigured(S.settings, 'search')) { showToast('⚠️ Выберите AI-модель в Настройках', 'error'); return; }

  // 🔖 3.8.8: ссылка http(s): обрабатывается через Microlink + AI-обогащение
  if (/^https?:\/\//i.test(query) || /^www\./i.test(query)) {
    await handleAiBookLink(fb, /^https?:\/\//i.test(query) ? query : 'https://' + query, previewOptions);
    return;

  }

  resultsEl.innerHTML = '<div class="text-center text-muted text-small" style="padding:14px"><div class="spinner" style="margin:0 auto 8px;width:26px;height:26px"></div>Ищу через AI...</div>';
  try {
    const isIsbnQuery = /^\d{10,13}$/.test(cleanISBN(query));
    // Для ISBN ищем шире: каталоги и магазины часто дают разные поля и цены.
    const { prompt: searchPrompt } = resolveAiTaskConfig(S.settings, 'search', AI_SEARCH_SYSTEM);
    let results = await getAiClientForTask(S.settings, 'search').search({ query, maxResults: 10, systemPrompt: searchPrompt });
    // 🔖 3.9.1 §3B: поиск ограничиваем включёнными российскими источниками.
    results = filterSourceResults(results);
    // 🔖 3.9.6: exact ISBN и качество источника — выше; дубликаты убираются.
    results = rankSearchResults(results, { query, queryIsbn: isIsbnQuery ? cleanISBN(query) : '' });
    if (results.length === 0) {
      resultsEl.innerHTML = '<div class="text-center text-muted text-small" style="padding:14px">Ничего не найдено. Попробуйте другой запрос.</div>';
      return;
    }
    resultsEl.innerHTML = `
      ${isIsbnQuery ? `<div class="form-hint" style="padding:8px 10px">ISBN найден в ${results.length} источниках. Нажмите «Собрать данные из всех источников», чтобы получить сводную карточку и все цены.</div>
      <button type="button" id="bf-ai-merge" class="btn-primary" style="width:100%;margin:6px 0 10px">${icon('sparkles', 14)} Собрать данные из всех источников</button>` : ''}
      ${results.map((r, i) => {
        const srcHost = r.source || (() => { try { return new URL(r.url).hostname.replace(/^www\./, ''); } catch { return ''; } })();
        return `
      <div class="web-result" data-idx="${i}" role="button" tabindex="0">
         ${safeUrl(r.thumbnail)
           ? `<img class="web-result-cover" src="${esc(safeUrl(r.thumbnail))}" alt="" loading="lazy" referrerpolicy="no-referrer" data-cover-fallback data-cover-title="${escAttr(r.title || '')}" data-cover-placeholder-class="web-result-cover web-result-cover-placeholder"/>`
           : coverPlaceholderHtml(r.title, 'web-result-cover web-result-cover-placeholder')}

        <div class="web-result-info">
          <div class="web-result-title">${esc(r.title)}</div>
          <div class="web-result-meta" style="display:flex;flex-wrap:wrap;gap:6px;align-items:center;margin-top:3px">
            ${srcHost ? `<span class="badge">${esc(srcHost)}</span>` : ''}
            ${r.publicationDate ? `<span class="text-small text-muted">${esc(r.publicationDate)}</span>` : ''}
          </div>
          ${r.snippet ? `<div class="web-result-meta" style="margin-top:3px">${esc(r.snippet).slice(0, 160)}</div>` : ''}
        </div>
      </div>
    `;
      }).join('')}
    <div id="bf-ai-report"></div>`;

    applyCoverFallback(resultsEl);
    // Подгружаем обложки из каталогов (Google Books / Open Library), если поиск не вернул thumbnail
    if (results.some((r) => !safeUrl(r.thumbnail))) {
      searchBooks(query).then((catalogHits) => {
        if (!Array.isArray(catalogHits) || catalogHits.length === 0) return;
        const fallbackThumb = catalogHits.map((h) => safeUrl(h.cover || h.coverUrl || '')).find(Boolean);
        if (!fallbackThumb) return;
        resultsEl.querySelectorAll('.web-result').forEach((card) => {
          const idx = parseInt(card.dataset.idx, 10);
          const item = results[idx];
          if (!item || safeUrl(item.thumbnail)) return;
          item.thumbnail = fallbackThumb;
          const ph = card.querySelector('.web-result-cover-placeholder');
          if (ph) {
            const img = document.createElement('img');
            img.className = 'web-result-cover';
            img.src = fallbackThumb;
            img.alt = '';
            img.loading = 'lazy';
            img.referrerPolicy = 'no-referrer';
            ph.replaceWith(img);
          }
        });
      }).catch(() => {});
    }
    resultsEl.querySelector('#bf-ai-merge')?.addEventListener('click', async () => {

      const mergeBtn = resultsEl.querySelector('#bf-ai-merge');
      mergeBtn.disabled = true;
      mergeBtn.textContent = '⏳ Собираю данные и цены...';
      try {
        const queryIsbn = isIsbnQuery ? cleanISBN(query) : '';
        const { pages, report } = await loadSourcePages(results);
        const result = await aiNormalizeBookFromSources({ query, searchResults: results, pages, queryIsbn, sourceReport: report });
        const data = toPreviewData(result, { queryIsbn });
        const applied = await openAiDataPreview(fb, data, { fallbackCover: results.find(r => r.thumbnail)?.thumbnail || '', normalized: result, ...previewOptions });

        // 🔖 3.9.5: единый отчёт показывает, какие источники загрузились,
        // а какие требуют ручного открытия.
        const statusHtml = applied
          ? '<div class="text-center text-small" style="padding:10px;color:var(--green)">✅ Сводные данные применены — проверьте и сохраните.</div>'
          : '<div class="text-center text-muted text-small" style="padding:10px">Предпросмотр закрыт, данные не изменены.</div>';
        const reportEl = resultsEl.querySelector('#bf-ai-report');
        if (reportEl) reportEl.innerHTML = renderSourceReport(report, { title: 'Источники' }) + statusHtml;
      } catch (e) {
        mergeBtn.disabled = false;
        mergeBtn.textContent = '✨ Собрать данные из всех источников';
        showToast(`❌ ${e instanceof AiApiError ? e.message : 'Ошибка сводного парсинга'}`, 'error');
      }
    });
    resultsEl.querySelectorAll('.web-result').forEach(el => {
      const pick = () => {
        const r = results[parseInt(el.dataset.idx)];
        fillAiFormFromSearch(fb, r, query, previewOptions);

      };
      el.addEventListener('click', pick);
      el.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); pick(); } });
    });
  } catch (e) {
    resultsEl.innerHTML = `<div class="text-center text-muted text-small" style="padding:14px">❌ ${esc(e instanceof AiApiError ? e.message : 'Ошибка сети')}</div>`;
  }
}

/**
 * 🔖 3.8.8: обработка ссылки на страницу книги в AI-поиске.
 * 🔖 3.9.5: основной путь — Worker /fetch + extractor + AI-нормализация с
 * единым отчётом об источнике. Заблокированные страницы (CAPTCHA,
 * Cloudflare, HTTP 403) не отбрасываются молча: пользователь видит причину,
 * ссылку «открыть» и может переключиться на резервный путь Microlink + AI.
 * Для доменов вне реестра сразу используется резервный путь.
 */
async function handleAiBookLink(fb, url, previewOptions = {}) {
  const resultsEl = fb.querySelector('#bf-ai-results');

  if (!isRussianSourceUrl(url)) {
    await handleAiBookLinkFallback(fb, url, previewOptions);
    return;
  }

  resultsEl.innerHTML = '<div class="text-center text-muted text-small" style="padding:14px"><div class="spinner" style="margin:0 auto 8px;width:26px;height:26px"></div>Загружаю страницу (Worker) и извлекаю данные...</div>';
  const { pages, report } = await loadSourcePages([{ url }], 1);
  const reportHtml = renderSourceReport(report, { title: 'Источник' });
  const page = pages[0] || null;

  const showManualFallback = (messageHtml = '') => {
    resultsEl.innerHTML = `${reportHtml}
      ${messageHtml}
      <div class="source-report-actions">
        <button type="button" id="bf-ai-manual-fallback" class="btn-secondary">Попробовать Microlink + AI</button>
      </div>
      <div class="text-center text-muted text-small" style="padding:10px">Страница не загружена автоматически — откройте её вручную и заполните поля.</div>`;
    resultsEl.querySelector('#bf-ai-manual-fallback')?.addEventListener('click', () => {
      handleAiBookLinkFallback(fb, url, previewOptions);
    });
  };

  if (!page) {
    showManualFallback();
    return;
  }

  try {
    const queryIsbn = (page.isbnCandidates || [])[0] || '';
    const result = await aiNormalizeBookFromSources({ query: url, pages: [page], queryIsbn, sourceReport: report });
    const preview = toPreviewData(result, { queryIsbn });
    const applied = await openAiDataPreview(fb, preview, {
      fallbackCover: page.meta?.['og:image'] || page.images?.[0]?.url || '',
      normalized: result,
      ...previewOptions,
    });
    const statusHtml = applied
      ? '<div class="text-center text-small" style="padding:10px;color:var(--green)">✅ Поля заполнены — проверьте и сохраните.</div>'
      : '<div class="text-center text-muted text-small" style="padding:10px">Предпросмотр закрыт, ничего не изменено.</div>';
    resultsEl.innerHTML = reportHtml + statusHtml;
  } catch (e) {
    if (!(e instanceof AiApiError)) throw e;
    showManualFallback(`<div class="text-center text-muted text-small" style="padding:10px">❌ ${esc(e.message)}</div>`);
  }
}

/**
 * Резервный путь обработки ссылки: Microlink извлекает поля со страницы →
 * AI обогащает (серия, возраст, цена, теги...) → прозрачный предпросмотр.
 * Если Microlink не справился — фолбэк на web-поиск по адресу.
 */
async function handleAiBookLinkFallback(fb, url, previewOptions = {}) {
  const resultsEl = fb.querySelector('#bf-ai-results');
  resultsEl.innerHTML = '<div class="text-center text-muted text-small" style="padding:14px"><div class="spinner" style="margin:0 auto 8px;width:26px;height:26px"></div>Обрабатываю ссылку (Microlink + AI)...</div>';
  try {
    const mic = await extractBookPreview(url);
    let pseudo = null;
    if (mic?.merged && (mic.merged.title || mic.merged.author || mic.merged.isbn)) {
      pseudo = {
        title: mic.merged.title || url,
        url,
        snippet: mic.merged.description || mic.merged.genre || mic.merged.author || '',
        source: mic.source || 'Microlink',
        publicationDate: mic.merged.publishedDate || '',
        thumbnail: mic.merged.cover || '',
      };
    }
    if (!pseudo) {
      // Фолбэк: xKiro web-поиск по адресу страницы
      const { prompt: searchPrompt } = resolveAiTaskConfig(S.settings, 'search', AI_SEARCH_SYSTEM);
      const res = await getAiClientForTask(S.settings, 'search').search({ query: url, maxResults: 3, systemPrompt: searchPrompt });
      if (res.length === 0) throw new AiApiError('По ссылке ничего не найдено');
      pseudo = res[0];
    }
    const data = await aiExtractBookFields(url, pseudo);
    if (!data) throw new AiApiError('AI вернул данные, которые не удалось разобрать');
    const applied = await openAiDataPreview(fb, data, { fallbackCover: pseudo.thumbnail, ...previewOptions });

    resultsEl.innerHTML = applied
      ? '<div class="text-center text-small" style="padding:10px;color:var(--green)">✅ Поля заполнены — проверьте и сохраните.</div>'
      : '<div class="text-center text-muted text-small" style="padding:10px">Предпросмотр закрыт, ничего не изменено.</div>';
  } catch (e) {
    resultsEl.innerHTML = `<div class="text-center text-muted text-small" style="padding:14px">❌ ${esc(e instanceof AiApiError ? e.message : 'Ошибка при обработке ссылки')}</div>`;
  }
}

async function fillAiFormFromSearch(fb, result, query, previewOptions = {}) {
  const resultsEl = fb.querySelector('#bf-ai-results');
  resultsEl.innerHTML = '<div class="text-center text-muted text-small" style="padding:14px"><div class="spinner" style="margin:0 auto 8px;width:26px;height:26px"></div>Извлекаю данные книги...</div>';
  try {
    const queryIsbn = /^\d{10,13}$/.test(cleanISBN(query)) ? cleanISBN(query) : '';
    const { pages, report } = await loadSourcePages([result], 1);
    const norm = await aiNormalizeBookFromSources({ query, searchResults: [result], pages, queryIsbn, sourceReport: report });
    const data = toPreviewData(norm, { queryIsbn });
    // 🔖 3.8.8: прозрачность — показываем, что AI нашёл, и что применить
    const applied = await openAiDataPreview(fb, data, { fallbackCover: result.thumbnail, normalized: norm, ...previewOptions });
    const statusHtml = applied
      ? '<div class="text-center text-small" style="padding:10px;color:var(--green)">✅ Поля заполнены — проверьте и сохраните.</div>'
      : '<div class="text-center text-muted text-small" style="padding:10px">Предпросмотр закрыт, ничего не изменено.</div>';
    resultsEl.innerHTML = renderSourceReport(report, { title: 'Источник' }) + statusHtml;
  } catch (e) {
    resultsEl.innerHTML = `<div class="text-center text-muted text-small" style="padding:14px">❌ ${esc(e instanceof AiApiError ? e.message : 'Ошибка')}</div>`;
  }
}

/**
 * Заполняет форму книги полями из ответа AI.
 * @param {object} opts {chosen:Object|null, cover:string}
 *   chosen — id полей (title/author/isbn/...) для применения (null = все);
 *   cover — готовый URL обложки (fallback из результата поиска).
 * 🔖 3.8.8: прозрачное применение выбранных в предпросмотре полей.
 */
function parseJsonArrayField(value) {
  try {
    const parsed = JSON.parse(value || '[]');
    return Array.isArray(parsed) ? parsed : [];
  } catch { return []; }
}

function parseJsonObjectField(value) {
  try {
    const parsed = JSON.parse(value || '{}');
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : {};
  } catch { return {}; }
}

function normalizeAiPriceOffers(offers) {
  if (!Array.isArray(offers)) return [];
  const seen = new Set();
  return offers.map(p => ({
    amount: Number(p?.amount) || 0,
    currency: String(p?.currency || 'RUB').toUpperCase(),
    type: String(p?.type || 'unknown'),
    source: String(p?.source || ''),
    url: safeLinkUrl(p?.url || ''),
  })).filter(p => p.amount > 0 && (p.currency || p.source)).filter(p => {
    const key = `${p.amount}|${p.currency}|${p.type}|${p.source}|${p.url}`;
    if (seen.has(key)) return false;
    seen.add(key); return true;
  }).slice(0, 30);
}

function normalizeAiSourceUrls(urls) {
  if (!Array.isArray(urls)) return [];
  return [...new Set(urls.map(u => safeLinkUrl(u)).filter(Boolean))].slice(0, 30);
}

function fillFormFromAi(fb, d, opts = {}) {
  const chosen = opts.chosen || null;
  const want = (id) => !chosen || chosen[id];
  const set = (id, val) => { const el = fb.querySelector(id); if (el && val !== undefined && val !== null && val !== '') el.value = val; };
  if (want('title')) set('#bf-title', d.title);
  if (want('author')) set('#bf-author', d.author);
  if (want('isbn')) set('#bf-isbn', d.isbn);
  if (want('genre')) set('#bf-genre', d.genre);
  if (want('publisher')) set('#bf-publisher', d.publisher);
  if (want('publishedDate')) set('#bf-year', d.publishedDate);
  if (want('pageCount')) set('#bf-pages', d.pageCount || '');
  if (want('ageRating')) set('#bf-age', d.ageRating);
  if (want('description')) set('#bf-desc', d.description);
  if (want('series')) {
    set('#bf-series', d.series);
    set('#bf-series-num', d.seriesNumber || '');
    set('#bf-series-total', d.seriesTotal || '');
  }
  // 🔖 3.9.1 §8: основная цена — выбранный кандидат (если указан индекс).
  let priceAmount = d.priceAmount;
  let priceCurrency = d.priceCurrency;
  let chosenPrice = null;
  if (Array.isArray(d.priceCandidates) && d.priceCandidates.length) {
    const idx = Number.isFinite(opts.priceIndex) ? opts.priceIndex : 0;
    chosenPrice = d.priceCandidates[idx] || d.priceCandidates[0];
    if (chosenPrice) { priceAmount = chosenPrice.amount; priceCurrency = chosenPrice.currency; }
  }
  if (want('price') && Number(priceAmount) > 0) {
    set('#bf-price', Number(priceAmount));
    if (priceCurrency) set('#bf-currency', priceCurrency);
  }
  // §8: метаданные выбранной цены для сохранения (source/label/type/url).
  if (chosenPrice) {
    const metaEl = fb.querySelector('#bf-price-meta');
    if (metaEl) metaEl.value = JSON.stringify({
      source: chosenPrice.source || '', label: chosenPrice.label || '',
      type: chosenPrice.type || 'unknown', url: chosenPrice.url || '',
      collectedAt: chosenPrice.collectedAt || '',
    });
  }
  // Все найденные цены сохраняются в метаданные формы и попадут в книгу
  // при сохранении; основная цена остаётся совместимой со старой схемой.
  if (want('prices')) {
    const pricesEl = fb.querySelector('#bf-price-offers');
    if (pricesEl) pricesEl.value = JSON.stringify(normalizeAiPriceOffers(d.priceOffers));
  }
  if (want('sourceUrls')) {
    const sourcesEl = fb.querySelector('#bf-source-urls');
    if (sourcesEl) sourcesEl.value = JSON.stringify(normalizeAiSourceUrls(d.sourceUrls));
  }
  // 🔖 3.9.1 §9: сохраняем источники с метаданными (не зависит от чекбоксов).
  if (Array.isArray(d.sourcesInfo) && d.sourcesInfo.length) {
    const sInfoEl = fb.querySelector('#bf-sources');
    if (sInfoEl) sInfoEl.value = JSON.stringify(d.sourcesInfo);
  }
  // 🔖 3.9.1 §10: обложка — выбранный кандидат, если задан индекс.
  let coverSrc = opts.cover !== undefined ? opts.cover : d.coverUrl;
  if (Array.isArray(d.coverCandidates) && d.coverCandidates.length && Number.isFinite(opts.coverIndex)) {
    const c = d.coverCandidates[opts.coverIndex] || d.coverCandidates[0];
    if (c?.url) coverSrc = c.url;
  }
  if (want('cover')) {
    if (coverSrc) set('#bf-cover', coverSrc);
    const img = fb.querySelector('#bf-cover-preview-img');
    const box = fb.querySelector('#bf-cover-preview');
    if (img && coverSrc) { img.src = coverSrc; box?.classList.remove('hidden'); }
    else if (box) box.classList.add('hidden');
  }
}

/**
 * 🔖 3.8.8: Прозрачное окно ответа AI (аналог Microlink-превью).
 * Пользователь видит ВСЕ извлечённые AI поля, чекбоксами выбирает, что
 * применить в форму книги, и может посмотреть «сырой» ответ модели.
 * @param {HTMLElement} fb — корень формы книги (querySelector по id полей).
 * @param {object} data — извлечённый AI объект.
 * @param {object} opts {fallbackCover:string} — обложка из результата поиска.
 * @returns {Promise<boolean>} true — применено, false — закрыто без применения.
 */
function openAiDataPreview(fb, data, opts = {}) {
  return new Promise((resolve) => {
    const fallbackCover = opts.fallbackCover || '';
    const cover = data.coverUrl || fallbackCover || '';
    const allowedFields = opts.allowedFields || null;
    const fieldAllowed = (id) => !allowedFields || Boolean(allowedFields[id]);
    // 🔖 3.9.1 §7: нормализованные блоки (кандидаты/конфликты/источники).
    const priceCandidates = Array.isArray(data.priceCandidates) ? data.priceCandidates : [];
    const coverCandidates = Array.isArray(data.coverCandidates) ? data.coverCandidates : [];
    const multiPrice = priceCandidates.length > 1;
    const multiCover = coverCandidates.length > 1 && fieldAllowed('cover');
    const FIELDS = [

      { id: 'title', label: 'Название', value: data.title },
      { id: 'author', label: 'Автор', value: data.author },
      { id: 'isbn', label: 'ISBN', value: data.isbn },
      { id: 'genre', label: 'Жанр', value: data.genre },
      { id: 'publisher', label: 'Издательство', value: data.publisher },
      { id: 'publishedDate', label: 'Год', value: data.publishedDate },
      { id: 'pageCount', label: 'Страницы', value: data.pageCount ? String(data.pageCount) : '' },
      { id: 'ageRating', label: 'Возраст', value: data.ageRating },
      { id: 'series', label: 'Серия', value: data.series ? `${data.series}${data.seriesNumber ? ' · №' + data.seriesNumber : ''}${data.seriesTotal ? ' из ' + data.seriesTotal : ''}` : '' },
      { id: 'price', label: 'Цена', value: Number(data.priceAmount) > 0 ? `${data.priceAmount} ${data.priceCurrency || 'RUB'}` : '' },
      { id: 'prices', label: 'Все цены', value: Array.isArray(data.priceOffers) && data.priceOffers.length ? data.priceOffers.map(p => `${p.amount || 0} ${p.currency || ''}${p.type && p.type !== 'unknown' ? ` · ${p.type}` : ''}${p.source ? ` · ${p.source}` : ''}`).join(' | ') : '' },
      { id: 'sourceUrls', label: 'Источники', value: Array.isArray(data.sourceUrls) ? data.sourceUrls.join(' | ') : '' },
      { id: 'description', label: 'Описание', value: data.description },
    ].filter(f => fieldAllowed(f.id) && f.value !== undefined && f.value !== null && f.value !== ''
      // 3.9.1 §7: не дублируем строки, если ниже есть нормализованные блоки
      && !(f.id === 'price' && multiPrice)
      && !(f.id === 'prices' && priceCandidates.length)
      && !(f.id === 'sourceUrls' && Array.isArray(data.sourcesInfo) && data.sourcesInfo.length));
    const hasCover = !multiCover && fieldAllowed('cover') && Boolean(cover) && /^https?:\/\//i.test(cover);

    // 🔖 3.9.1 §8: выбор основной цены, когда кандидатов несколько.
    const priceChooserHtml = multiPrice && fieldAllowed('price') ? `
      <div class="ml-field">
        <span class="text-small text-muted" style="display:block">Цены — выберите основную</span>
        ${priceCandidates.map((p, i) => `
          <label style="display:flex;gap:8px;align-items:center;padding:3px 0;cursor:pointer">
            <input type="radio" class="ai-prev-price-radio" name="ai-prev-price" data-price-idx="${i}" ${i === 0 ? 'checked' : ''}/>
            <span class="text-small">${esc(`${p.amount} ${p.currency}`)}${p.type && p.type !== 'unknown' ? ` · ${esc(p.type)}` : ''}${p.source ? ` · ${esc(p.source)}` : ''}${p.label ? ` (${esc(p.label)})` : ''}</span>
          </label>`).join('')}
      </div>` : '';

    // 🔖 3.9.1 §10: галерея обложек-кандидатов.
    const coverGalleryHtml = multiCover ? `
      <div class="ml-field">
        <span class="text-small text-muted" style="display:block">Обложки — выберите одну</span>
        <div style="display:flex;gap:8px;flex-wrap:wrap">
          ${coverCandidates.map((c, i) => `
            <label style="cursor:pointer;text-align:center">
              <input type="radio" class="ai-prev-cover-radio" name="ai-prev-cover" data-cover-idx="${i}" ${i === 0 ? 'checked' : ''}/>
              ${safeUrl(c.url)
                ? `<img src="${esc(safeUrl(c.url))}" alt="" referrerpolicy="no-referrer" loading="lazy" data-cover-fallback data-cover-title="${escAttr(data.title || '')}" data-cover-placeholder-class="ai-preview-cover-placeholder" style="max-width:64px;max-height:86px;border-radius:6px;box-shadow:2px 2px 8px rgba(0,0,0,.35);display:block;margin:4px auto 0"/>`
                : coverPlaceholderHtml(data.title, 'ai-preview-cover-placeholder')}
            </label>`).join('')}
        </div>
      </div>` : '';

    // 🔖 3.9.1 §6/§9: конфликты, предупреждения и подтверждённые источники.
    const conflicts = Array.isArray(data.conflicts) ? data.conflicts : [];
    const warnings = Array.isArray(data.warnings) ? data.warnings : [];
    const sourcesInfo = Array.isArray(data.sourcesInfo) ? data.sourcesInfo : [];
    const confirmedSet = new Set(Array.isArray(data.confirmedSources) ? data.confirmedSources : []);
    const conflictsHtml = conflicts.length ? `
      <div class="mt-16" style="padding:10px;border-radius:8px;background:rgba(255,170,0,.12)">
        <div class="text-small" style="font-weight:600;color:var(--yellow,#f5a623)">⚠️ Расхождения источников (проверьте)</div>
        ${conflicts.map(c => `<div class="text-small text-muted">${esc(c.field)}: ${esc(c.values.map(v => `${v.value}${v.source ? ` (${v.source})` : ''}`).join(' / '))}</div>`).join('')}
      </div>` : '';
    const warningsHtml = warnings.length ? `
      <div class="mt-16" style="padding:10px;border-radius:8px;background:rgba(255,170,0,.08)">
        <div class="text-small" style="font-weight:600">Предупреждения</div>
        ${warnings.map(w => `<div class="text-small text-muted">${esc(w)}</div>`).join('')}
      </div>` : '';
    const sourcesHtml = sourcesInfo.length ? `
      <details class="mt-16">
        <summary class="text-small text-muted" style="cursor:pointer">Источники (${sourcesInfo.length})</summary>
        <div style="margin-top:8px">
          ${sourcesInfo.map(s => {
            const state = SOURCE_REPORT_STATUS[s.status];
            const blocked = state && state.tone === 'bad';
            const mark = confirmedSet.has(s.url) ? '✅' : blocked ? state.icon : '⚠️';
            const stateText = state && s.status !== 'ok' ? ` · ${state.icon} ${esc(state.label)}` : '';
            return `<div class="text-small" style="padding:4px 0;border-bottom:1px solid var(--border-color,#333)">
            <span>${mark}</span>
            <span class="text-muted">${esc(s.domain || '')}${s.type ? ` · ${esc(s.type)}` : ''}${stateText}</span>
            ${s.url ? ` <a href="${escAttr(safeLinkUrl(s.url))}" target="_blank" rel="noopener noreferrer">открыть</a>` : ''}
          </div>`;
          }).join('')}
        </div>
      </details>` : '';
    const confidenceHtml = Number(data.confidence) > 0 ? `<span class="text-small text-muted"> · уверенность ~${Math.round(Number(data.confidence) * 100)}%</span>` : '';



    const overlay = document.createElement('div');
    overlay.className = 'overlay';
    overlay.innerHTML = `
      <div class="overlay-panel" style="max-height:88dvh;width:min(94vw,620px)">
        <div class="overlay-header">
          <h2>${icon('sparkles', 16)} Ответ AI — что применить</h2>
          <button class="icon-btn ai-prev-close">${icon('close', 16)}</button>
        </div>
        <div class="overlay-body">
          <div class="text-small text-muted mb-16">
            Найдено полей: <strong>${FIELDS.length + (hasCover ? 1 : 0)}</strong>${confidenceHtml}.
            Отметьте, что добавить в карточку, и нажмите «Применить выбранное».
          </div>
          <div id="ai-prev-fields">
            ${FIELDS.map(f => `
              <div class="ml-field">
                <label class="ai-prev-row" style="display:flex;gap:8px;align-items:flex-start;cursor:pointer">
                  <input type="checkbox" class="ai-prev-check" checked data-prev-id="${f.id}" style="margin-top:3px"/>
                  <span style="flex:1">
                    <span class="text-small text-muted" style="display:block">${esc(f.label)}</span>
                    <span class="text-small" style="color:var(--text-color)">${esc(f.value)}</span>
                  </span>
                </label>
              </div>
            `).join('')}
            ${hasCover ? `
              <div class="ml-field">
                <label class="ai-prev-row" style="display:flex;gap:8px;align-items:flex-start;cursor:pointer">
                  <input type="checkbox" class="ai-prev-check" checked data-prev-id="cover" style="margin-top:3px"/>
                  <span style="flex:1">
                    <span class="text-small text-muted" style="display:block">Обложка</span>
                     ${safeUrl(cover)
                       ? `<img src="${esc(safeUrl(cover))}" alt="" referrerpolicy="no-referrer" loading="lazy" data-cover-fallback data-cover-title="${escAttr(data.title || '')}" data-cover-placeholder-class="ai-preview-cover-placeholder" style="max-width:96px;max-height:128px;border-radius:6px;box-shadow:2px 2px 8px rgba(0,0,0,.35)"/>`
                       : coverPlaceholderHtml(data.title, 'ai-preview-cover-placeholder')}

                  </span>
                </label>
              </div>` : ''}
            ${priceChooserHtml}
            ${coverGalleryHtml}
          </div>
          ${conflictsHtml}
          ${warningsHtml}
          ${sourcesHtml}
          <details class="mt-16">
            <summary class="text-small text-muted" style="cursor:pointer">Показать «сырой» ответ AI</summary>
            <pre style="max-height:180px;overflow:auto;background:var(--bg-input,#111);padding:10px;border-radius:8px;font-size:.72rem;white-space:pre-wrap;word-break:break-word;margin-top:8px">${esc(JSON.stringify(data, null, 2))}</pre>
          </details>
          <div class="btn-group mt-16">
            <button id="ai-prev-apply" class="btn-primary">${icon('check', 15)} Применить выбранное</button>
            <button id="ai-prev-cancel" class="btn-secondary">Отмена</button>
          </div>
        </div>
      </div>
    `;
     document.body.appendChild(overlay);
     applyCoverFallback(overlay);
     trackOverlay(overlay, { onClose: () => done(false) });


    const done = (ok) => {
      overlay.remove();
      untrackOverlay(overlay);
      resolve(ok);
    };
    overlay.querySelector('.ai-prev-close').addEventListener('click', () => done(false));
    overlay.querySelector('#ai-prev-cancel').addEventListener('click', () => done(false));
    overlay.addEventListener('click', (e) => { if (e.target === overlay) done(false); });

    overlay.querySelector('#ai-prev-apply').addEventListener('click', () => {
      const chosen = {};
      overlay.querySelectorAll('.ai-prev-check').forEach(cb => {
        if (cb.checked) chosen[cb.dataset.prevId] = true;
      });
      const applyOpts = { chosen, cover: cover || undefined };
      const pricePick = overlay.querySelector('.ai-prev-price-radio:checked');
      if (pricePick) { applyOpts.priceIndex = Number(pricePick.dataset.priceIdx); chosen.price = true; }
      const coverPick = overlay.querySelector('.ai-prev-cover-radio:checked');
      if (coverPick && Array.isArray(data.coverCandidates)) {
        applyOpts.coverIndex = Number(coverPick.dataset.coverIdx);
        applyOpts.cover = data.coverCandidates[applyOpts.coverIndex]?.url || applyOpts.cover;
        chosen.cover = true;
      }
      fillFormFromAi(fb, data, applyOpts);
      done(true);
      showToast('✨ AI: выбранные поля применены', 'success');
    });
  });
}

// ═══════════════════════════════════════════════
//  🔖 3.8.6: ЗАПОЛНЕНИЕ КАРТОЧКИ ЧЕРЕЗ AI (xKiro)
// ═══════════════════════════════════════════════

/** Промпт для извлечения полей книги (общий для формы и карточки).
 *  🔖 3.8.8: максимум информации — серия (название/номер/всего), цена с
 *  валютой, возраст, теги, обложка. */
const AI_BOOK_FIELDS_SYSTEM = 'Ты — помощник книжного каталога и библиографический парсер. По ВСЕМ данным веб-поиска вытащи МАКСИМУМ проверяемой информации и верни ТОЛЬКО JSON (без пояснений и markdown-ограждений) по схеме: {"title":"","author":"","isbn":"","genre":"","publisher":"","publishedDate":"","pageCount":0,"ageRating":"","description":"","series":"","seriesNumber":0,"seriesTotal":0,"priceAmount":0,"priceCurrency":"","priceOffers":[],"coverUrl":"","sourceUrls":[],"tags":[]}. priceOffers — массив всех найденных предложений о покупке/электронной/аудиоверсии: [{"amount":0,"currency":"RUB","type":"paper|ebook|audio|unknown","source":"","url":""}]. Не объединяй разные цены в одну: сохраняй каждую цену отдельным элементом, дубли удаляй. sourceUrls — URL страниц-источников, на которых найдены данные. title — название; author — автор(ы); isbn — ISBN-13/ISBN-10; genre — жанр; publisher — издательство; publishedDate — год выпуска или дата; pageCount — количество страниц; ageRating — возрастное ограничение (напр. «16+»); description — аннотация; series — название серии, ЕСЛИ книга входит в серию (иначе пустая строка); seriesNumber — номер книги в серии; seriesTotal — сколько всего книг в серии (если известно); priceAmount/priceCurrency — основная цена для совместимости; coverUrl — прямая ссылка на обложку из данных поиска; tags — до 5 тегов. Если данных нет — пустая строка, 0 или []; используй ТОЛЬКО факты из данных поиска, ничего не выдумывай. Если источники противоречат друг другу, не угадывай: выбери значение, подтверждённое большинством, а сомнительное оставь пустым.';

/**
 * 🔖 3.9.1 этап 7 (§12): промпт AI-отзыва. AI возвращает отдельно текст,
 * плюсы, минусы, рекомендацию и оценку, чтобы пользователь мог применить
 * каждую часть независимо.
 */
const AI_REVIEW_SYSTEM = 'Ты — профессиональный книжный критик и редактор. Пользователь дал краткое мнение о книге и/или черновик отзыва. На основе КОНКРЕТНОЙ книги (автор, жанр, описание, темы, особенности) напиши развёрнутый, яркий, живой отзыв: погрузи читателя в атмосферу, отметь сильные стороны, уместно упомяни сюжет БЕЗ спойлеров развязки. Сохрани интонацию и оценку пользователя. Верни ТОЛЬКО JSON (без пояснений и markdown-ограждений) по схеме: {"text":"","pros":"","cons":"","recommendation":"","rating":0}. text — связный текст отзыва, 150–300 слов; pros — сильные стороны кратко, через запятую или короткими фразами; cons — слабые стороны или недостатки; recommendation — строго одна из строк: "Да, рекомендую", "Нет, не рекомендую", "С оговорками"; rating — целое число от 1 до 5. Если данных недостаточно — оставь соответствующее поле пустой строкой, а rating = 0. Не выдумывай факты о книге.';

const AI_SEARCH_SYSTEM = 'Найди в интернете актуальные страницы книг на официальных сайтах издательств и книжных магазинов (eksmo.ru, ast.ru, mann-ivanov-ferber.ru, rosman.ru, litres.ru, chitai-gorod.ru, bookvoed.ru, rsl.ru). Верни ссылки и краткое описание найденного.';

const AI_RECOMMENDATIONS_SYSTEM = 'Ты — рекомендатель книг. По книгам пользователя предложи 5 книг, которых НЕТ в его библиотеке. Верни ТОЛЬКО JSON без пояснений и markdown по схеме: {"recommendations":[{"title":"","author":"","genre":"","why":""}]}.';

const AI_TASK_DEFINITIONS = [
  {
    id: 'search',
    title: 'Веб-поиск книг в интернете',
    desc: 'Поиск страниц книг в сети (OpenRouter web-search / xKiro).',
    defaultPrompt: AI_SEARCH_SYSTEM,
  },
  {
    id: 'parse',
    title: 'Парсинг и нормализация страниц',
    desc: 'Разбор HTML, JSON-LD, цен, обложек и разрешение конфликтов источников.',
    defaultPrompt: AI_NORMALIZE_SYSTEM,
  },
  {
    id: 'fill',
    title: 'Заполнение карточки книги',
    desc: 'Извлечение названия, автора, ISBN, серии, цены и описания из найденных результатов.',
    defaultPrompt: AI_BOOK_FIELDS_SYSTEM,
  },
  {
    id: 'recommendations',
    title: 'Рекомендации книг',
    desc: 'Подбор 5 новых книг по вашей библиотеке и пожеланиям.',
    defaultPrompt: AI_RECOMMENDATIONS_SYSTEM,
  },
  {
    id: 'review',
    title: 'Написание развёрнутого отзыва',
    desc: 'Генерация текста отзыва, плюсов, минусов, рекомендации и оценки.',
    defaultPrompt: AI_REVIEW_SYSTEM,
  },
  {
    id: 'reviewFix',
    title: 'Редактирование текста отзыва',
    desc: 'Исправление ошибок, пунктуации и формулировок в готовом тексте отзыва.',
    defaultPrompt: AI_REVIEW_FIX_SYSTEM,
  },
];

/** Сопоставляет свободный ответ AI с одной из допустимых рекомендаций. */
function matchRecommendation(value) {
  const s = String(value || '').toLowerCase();
  if (!s) return '';
  if (s.includes('не рекоменд')) return 'Нет, не рекомендую';
  if (s.includes('оговорк')) return 'С оговорками';
  if (s.includes('рекоменд')) return 'Да, рекомендую';
  return '';
}

/**
 * 🔖 3.9.1 этап 7: нормализует свободный/JSON-ответ AI об отзыве в
 * стабильную структуру {text, pros, cons, recommendation, rating}.
 * Принимает как уже разобранный объект, так и строку (в т.ч. markdown-фенс).
 * Никогда не бросает: при мусоре возвращает пустую структуру.
 */
export function normalizeAiReview(raw) {
  let obj = raw;
  if (typeof raw === 'string') obj = extractJson(raw) || raw;
  if (!obj || typeof obj !== 'object' || Array.isArray(obj)) obj = {};
  const text = typeof obj.text === 'string' ? obj.text.trim() : '';
  const pros = typeof obj.pros === 'string' ? obj.pros.trim() : '';
  const cons = typeof obj.cons === 'string' ? obj.cons.trim() : '';
  const recommendation = matchRecommendation(obj.recommendation);
  let rating = Number(obj.rating);
  rating = Number.isFinite(rating) ? Math.max(0, Math.min(5, Math.round(rating))) : 0;
  return { text, pros, cons, recommendation, rating };
}

/**
 * 🔖 3.9.1 этап 7: HTML-предпросмотр AI-отзыва с независимыми чекбоксами
 * применения каждой части. Оценка по умолчанию ОТКЛЮЧЕНА (§12) — она не
 * меняется без явного выбора пользователя; остальные части включены.
 */
export function aiReviewPreviewHtml(ai) {
  const stars = (n) => [1, 2, 3, 4, 5].map(i => `<span class="star ${i <= n ? 'filled' : ''}">★</span>`).join('');
  const row = (id, label, checked, body) => `
    <div class="ai-rv-row" style="border:1px solid var(--border);border-radius:8px;padding:10px;margin-bottom:10px">
      <label style="display:flex;align-items:center;gap:8px;cursor:pointer;font-weight:600">
        <input type="checkbox" class="ai-rv-check" data-rv="${id}" ${checked ? 'checked' : ''}/>
        ${icon(id === 'rating' ? 'star' : id === 'recommendation' ? 'target' : id === 'pros' ? 'check' : id === 'cons' ? 'close' : 'pen', 13)} ${esc(label)}
      </label>
      <div style="margin-top:8px">${body}</div>
    </div>`;
  return row('text', 'Текст отзыва', true, `<div style="white-space:pre-wrap;font-size:.9rem;line-height:1.55">${esc(ai.text || '—')}</div>`)
    + row('pros', 'Плюсы', true, `<div class="text-small">${esc(ai.pros || '—')}</div>`)
    + row('cons', 'Минусы', true, `<div class="text-small">${esc(ai.cons || '—')}</div>`)
    + row('recommendation', 'Рекомендация', true, `<div class="text-small">${esc(ai.recommendation || '—')}</div>`)
    + row('rating', 'Оценка (не меняется, пока не выберете)', false, `<div class="star-rating">${stars(ai.rating || 0)} ${ai.rating ? esc(String(ai.rating)) + '/5' : '—'}</div>`);
}

/** 🔖 3.9.1 этап 7: считывает выбор пользователя в предпросмотре отзыва. */
export function readAiReviewChosen(root) {
  const out = {};
  root.querySelectorAll('.ai-rv-check').forEach(cb => { out[cb.dataset.rv] = cb.checked; });
  return out;
}

/**
 * 🔖 3.9.1 этап 7: применяет только выбранные части AI-отзыва к существующему
 * отзыву. Остальные поля (цитаты, «для кого», без спойлеров, createdAt)
 * сохраняются. Пустые поля AI не затирают уже введённые значения.
 */
export function buildReviewWithAi(existing, ai, chosen = {}) {
  const base = { ...(existing || {}) };
  const out = { ...base };
  if (chosen.text && ai.text) out.text = ai.text;
  if (chosen.pros && ai.pros) out.pros = ai.pros;
  if (chosen.cons && ai.cons) out.cons = ai.cons;
  if (chosen.recommendation && ai.recommendation) out.recommendation = ai.recommendation;
  if (chosen.rating && ai.rating > 0) out.rating = ai.rating;
  out.createdAt = base.createdAt || new Date().toISOString();
  out.updatedAt = new Date().toISOString();
  return out;
}

/** Извлекает поля книги из JSON-LD / meta / цен страницы без участия AI (надёжный фолбэк). */
function extractBookFieldsFromPage(pg) {
  if (!pg) return null;
  const ldList = Array.isArray(pg.jsonLd) ? pg.jsonLd : [];
  const bookLd = ldList.find((x) => {
    const t = Array.isArray(x?.['@type']) ? x['@type'].join(' ') : String(x?.['@type'] || '');
    return /book|product/i.test(t);
  }) || ldList[0] || {};
  const textOf = (v) => {
    if (!v) return '';
    if (typeof v === 'string') return v.trim();
    if (Array.isArray(v)) return v.map(textOf).filter(Boolean).join(', ');
    if (typeof v === 'object') return String(v.name || v.value || '').trim();
    return '';
  };
  const title = textOf(bookLd.name) || String(pg.meta?.['og:title'] || pg.title || '').trim();
  const author = textOf(bookLd.author);
  const publisher = textOf(bookLd.publisher);
  const description = textOf(bookLd.description) || String(pg.meta?.['og:description'] || pg.meta?.description || '').trim();
  const isbn = textOf(bookLd.isbn) || (pg.isbnCandidates || [])[0] || '';
  const publishedDate = textOf(bookLd.datePublished);
  const pageCount = parseInt(bookLd.numberOfPages, 10) || 0;
  const coverUrl = (Array.isArray(bookLd.image) ? textOf(bookLd.image[0]) : textOf(bookLd.image))
    || String(pg.meta?.['og:image'] || pg.images?.[0]?.url || '').trim();
  const priceCandidates = (pg.priceCandidates || []).map((p) => ({
    amount: p.amount,
    currency: p.currency || 'RUB',
    type: p.type || 'unknown',
    source: pg.domain || '',
    label: p.raw || '',
    url: pg.canonicalUrl || pg.url || '',
  }));
  return {
    title, author, isbn, publisher, publishedDate, pageCount, description, coverUrl,
    priceCandidates,
    coverCandidates: coverUrl ? [{ url: coverUrl, source: pg.domain || '' }] : [],
  };
}

function extractPageToMicrolinkResult(pg) {
  const d = extractBookFieldsFromPage(pg);
  if (!d) return null;
  const fields = [];
  const add = (key, value, target) => {
    if (value) fields.push({ id: `ext_${fields.length}`, source: 'json-ld', key, value: String(value), target });
  };
  add('title', d.title, 'title');
  add('author', d.author, 'author');
  add('isbn', d.isbn, 'isbn');
  add('publisher', d.publisher, 'publisher');
  add('publishedDate', d.publishedDate, 'year');
  add('pageCount', d.pageCount || '', 'pages');
  add('description', d.description, 'desc');
  add('coverUrl', d.coverUrl, 'cover');
  if (d.priceCandidates[0]) add('price', `${d.priceCandidates[0].amount} ${d.priceCandidates[0].currency}`, 'price');
  return {
    merged: {
      title: d.title, author: d.author, isbn: d.isbn, publisher: d.publisher,
      publishedDate: d.publishedDate, pageCount: d.pageCount, description: d.description, cover: d.coverUrl,
    },
    fields,
  };
}

function buildDeterministicBookFallback({ query, pages = [], searchResults = [], queryIsbn = '' }) {
  const pg = pages.find(Boolean);
  const fromPage = extractBookFieldsFromPage(pg);
  if (fromPage && (fromPage.title || fromPage.isbn || fromPage.author)) {
    return {
      book: {
        title: fromPage.title,
        author: fromPage.author,
        isbn: fromPage.isbn || queryIsbn || '',
        genre: '',
        publisher: fromPage.publisher,
        publishedDate: fromPage.publishedDate,
        pageCount: fromPage.pageCount,
        ageRating: '',
        description: fromPage.description,
        series: '',
        seriesNumber: null,
        seriesTotal: null,
        coverUrl: fromPage.coverUrl,
      },
      priceCandidates: fromPage.priceCandidates,
      coverCandidates: fromPage.coverCandidates,
      sources: [],
      conflicts: [],
      warnings: ['Использованы структурированные данные страницы без AI-перефразирования.'],
      confidence: 0.7,
    };
  }
  const sr = searchResults.find(Boolean);
  if (sr && (sr.title || sr.snippet)) {
    return {
      book: {
        title: sr.title || query || '',
        author: '',
        isbn: queryIsbn || '',
        genre: '',
        publisher: '',
        publishedDate: sr.publicationDate || '',
        pageCount: 0,
        ageRating: '',
        description: sr.snippet || '',
        series: '',
        seriesNumber: null,
        seriesTotal: null,
        coverUrl: sr.thumbnail || '',
      },
      priceCandidates: [],
      coverCandidates: sr.thumbnail ? [{ url: sr.thumbnail, source: sr.source || '' }] : [],
      sources: sr.url ? [{ url: sr.url, domain: sr.source || '', type: sourceTypeByDomain(sr.source || ''), fields: ['title', 'description'], warnings: [], snippet: sr.snippet || '' }] : [],
      conflicts: [],
      warnings: ['Заполнено по сниппету поиска.'],
      confidence: 0.4,
    };
  }
  return null;
}

/** Вызывает AI и надёжно разбирает JSON-ответ модели. */
async function aiExtractBookFields(query, searchResult, extraHints = '') {
  const results = Array.isArray(searchResult) ? searchResult : [searchResult];
  const blocks = results.filter(Boolean).map((r, i) => {
    const thumb = r.thumbnail ? '\nURL обложки: ' + r.thumbnail : '';
    return `Источник #${i + 1}:\nНазвание: ${r.title || ''}\nURL: ${r.url || ''}\nОписание: ${r.snippet || ''}\nИсточник: ${r.source || ''}${r.publicationDate ? '\nДата: ' + r.publicationDate : ''}${thumb}`;
  }).join('\n\n');
  const user = `Запрос: ${query}\n\nДанные веб-поиска (используй ВСЕ источники):\n${blocks}${extraHints ? '\n\nДополнительно: ' + extraHints : ''}`;
  const { prompt: fillPrompt } = resolveAiTaskConfig(S.settings, 'fill', AI_BOOK_FIELDS_SYSTEM);
  const content = await getAiClientForTask(S.settings, 'fill').complete({
    messages: [{ role: 'system', content: fillPrompt }, { role: 'user', content: user }],
    temperature: 0.2,
    json: true,
    maxTokens: 4096,
  });
  const data = extractJson(content);
  if (!data) throw new AiApiError('AI вернул данные, которые не удалось разобрать');
  return data;
}

/**
 * 🔖 3.9.1 этап 6 (§3, §6, §9): AI-нормализация по распарсенным страницам
 * и/или результатам поиска. Возвращает каноническую схему normalizeAiResult
 * с источниками (url/domain/тип/ISBN), кандидатами цен и обложек.
 * 🔖 3.9.5: sourceReport добавляет в §9 недоступные источники (CAPTCHA,
 * Cloudflare, HTTP-блокировка, сеть) — они видны в предпросмотре, а не
 * исчезают молча.
 * @param {{query:string, pages?:object[], searchResults?:object[], queryIsbn?:string, sourceReport?:object[]}} p
 */
async function aiNormalizeBookFromSources({ query, pages = [], searchResults = [], queryIsbn = '', sourceReport = [] }) {
  const blocks = [];
  pages.filter(Boolean).forEach((pg, i) => {
    const isbns = (pg.isbnCandidates || []).slice(0, 5).join(', ');
    const prices = (pg.priceCandidates || []).slice(0, 15)
      .map((x) => `${x.amount} ${x.currency}${x.type && x.type !== 'unknown' ? '/' + x.type : ''}`).join(', ');
    blocks.push(
      `Источник #${i + 1} (страница):\nURL: ${pg.canonicalUrl || pg.url || ''}\nДомен: ${pg.domain || ''}\n` +
      `Заголовок: ${pg.title || ''}\nISBN-кандидаты: ${isbns}\nЦены на странице: ${prices}\n` +
      `JSON-LD: ${JSON.stringify(pg.jsonLd || []).slice(0, 4000)}\nТекст: ${(pg.text || '').slice(0, 6000)}`
    );
  });
  searchResults.filter(Boolean).forEach((r, i) => {
    blocks.push(
      `Источник #${pages.length + i + 1} (поиск):\nНазвание: ${r.title || ''}\nURL: ${r.url || ''}\n` +
      `Описание: ${r.snippet || ''}\nИсточник: ${r.source || ''}`
    );
  });
  const user = `Запрос: ${query}\n${queryIsbn ? `Запрошенный ISBN: ${queryIsbn}\n` : ''}\n` +
    `Данные (используй ВСЕ источники, каждый — отдельный источник):\n${blocks.join('\n\n')}`;
  const { prompt: parsePrompt } = resolveAiTaskConfig(S.settings, 'parse', AI_NORMALIZE_SYSTEM);
  let raw = null;
  let aiError = null;
  try {
    const content = await getAiClientForTask(S.settings, 'parse').complete({
      messages: [{ role: 'system', content: parsePrompt }, { role: 'user', content: user }],
      temperature: 0.2,
      json: true,
      maxTokens: 4096,
    });
    raw = extractJson(content);
  } catch (e) {
    aiError = e;
  }
  if (!raw) {
    raw = buildDeterministicBookFallback({ query, pages, searchResults, queryIsbn });
    if (!raw) {
      if (aiError instanceof AiApiError) throw aiError;
      throw new AiApiError('AI вернул данные, которые не удалось разобрать');
    }
  }

  // §9: подмешиваем сами страницы как источники, чтобы сохранить url/domain,
  // ISBN (для подтверждения §3) и предупреждения экстрактора.
  const pageSources = pages.filter(Boolean).map((pg) => ({
    url: pg.canonicalUrl || pg.url,
    originalUrl: pg.url,
    domain: pg.domain,
    type: sourceTypeByDomain(pg.domain),
    isbn: (pg.isbnCandidates || [])[0] || '',
    snippet: (pg.title || '').slice(0, 200),
    fields: ['page'],
    warnings: pg.warnings || [],
  }));
  // 🔖 3.9.5: источники, которые не удалось прочитать автоматически, тоже
  // попадают в §9 — с причиной и предупреждением. Это делает предпросмотр
  // честным: пользователь видит, что часть источников пропущена.
  const reportSources = (Array.isArray(sourceReport) ? sourceReport : [])
    .filter((r) => r && r.url && r.usable === false)
    .map((r) => ({
      url: r.url,
      originalUrl: r.url,
      domain: r.domain,
      type: r.type || sourceTypeByDomain(r.domain),
      status: r.status || 'network_error',
      snippet: String(r.reason || '').slice(0, 300),
      fields: [],
      warnings: [r.reason, ...(r.warnings || [])].filter(Boolean),
    }));
  const combined = {
    ...raw,
    book: raw.book || raw,
    sources: [
      ...(Array.isArray(raw.sources) ? raw.sources : []),
      ...pageSources,
      ...reportSources,
    ],
  };
  return normalizeAiResult(combined);
}

/** Применяет извлечённые поля к объекту книги (не сохраняет в БД). */
function applyAiFieldsToBook(book, d, searchResult) {
  const define = (key, val, fb) => {
    if (val !== undefined && val !== null && val !== '') book[key] = fb(val);
  };
  define('title', d.title || searchResult?.title, (v) => v);
  define('author', d.author, (v) => v);
  define('isbn', d.isbn, (v) => v);
  define('genre', d.genre, (v) => v);
  define('publisher', d.publisher, (v) => v);
  define('publishedDate', d.publishedDate, (v) => String(v));
  const pages = Number(d.pageCount);
  if (Number.isFinite(pages) && pages > 0) book.pageCount = pages;
  define('ageRating', d.ageRating, (v) => String(v));
  define('description', d.description, (v) => v);
  define('series', d.series, (v) => v);
  const sn = Number(d.seriesNumber);
  if (Number.isFinite(sn) && sn > 0) book.seriesNumber = sn;
  // 🔖 3.8.8: сколько всего книг в серии (если модель вернула)
  const st = Number(d.seriesTotal);
  if (Number.isFinite(st) && st > 0) book.seriesTotal = st;
  const amount = Number(d.priceAmount);
  if (Number.isFinite(amount) && amount > 0) {
    book.price = { amount, currency: d.priceCurrency || 'RUB' };
  }
  const offers = normalizeAiPriceOffers(d.priceOffers);
  if (offers.length) book.priceOffers = offers;
  const sources = normalizeAiSourceUrls(d.sourceUrls);
  if (sources.length) book.sourceUrls = sources;
  return book;
}

/** Скачивает обложку в covers-стор; устанавливает сессионный blob: URL.
 *  🔖 3.8.8: сразу кладём http(s)-фолбэк (паттерн P1-3) — обложка
 *  показывается и когда CDN блокирует CORS-скачивание (403/блокировка
 *  hotlink), т.к. <img> с referrerpolicy="no-referrer" грузит внешний URL. */
async function attachAiCover(book, url) {
  const src = url || book.cover;
  if (!src || !/^https?:\/\//i.test(src)) return;
  book.cover = src;
  book.coverUrl = src;
  try {
    const ok = await saveCoverFromUrl(book.id, src);
    if (ok) {
      const blob = await getCover(book.id);
      if (blob) {
        const u = URL.createObjectURL(blob);
        cacheCoverUrl(book.id, u);
        book.coverUrl = u;
      }
    }
  } catch { /* remote-фолбэк остаётся */ }
}

/** Простой ввод-диалог для пустой карточки (без ключевого имени книги). */
function askAiPrompt(question) {
  return new Promise((resolve) => {
    const modal = document.createElement('div');
    modal.className = 'ai-prompt-modal';
    modal.innerHTML = `
      <div class="ai-prompt-panel">
        <div class="ai-prompt-title">${icon('sparkles', 20)} Заполнить через AI</div>
        <div class="ai-prompt-text">${esc(question)}</div>
        <input type="text" id="ai-prompt-input" class="ai-prompt-input" placeholder="Напр. «Три товарища Ремарк»" autofocus/>
        <div class="btn-group" style="margin-top:12px">
          <button id="ai-prompt-ok" class="btn-primary">Заполнить</button>
          <button id="ai-prompt-cancel" class="btn-secondary">Отмена</button>
        </div>
      </div>
    `;
    document.body.appendChild(modal);
    const close = (val) => { modal.remove(); resolve(val); };
    modal.querySelector('#ai-prompt-ok').addEventListener('click', () => close(modal.querySelector('#ai-prompt-input').value.trim()));
    modal.querySelector('#ai-prompt-cancel').addEventListener('click', () => close(''));
    modal.querySelector('#ai-prompt-input').addEventListener('keydown', (e) => {
      if (e.key === 'Enter') close(modal.querySelector('#ai-prompt-input').value.trim());
      if (e.key === 'Escape') close('');
    });
    modal.addEventListener('click', (e) => { if (e.target === modal) close(''); });
    setTimeout(() => modal.querySelector('#ai-prompt-input')?.focus(), 50);
  });
}

/** Главная точка входа для кнопки «✨ AI» на карточке книги. */
async function fillBookViaAi(bookId) {
  if (!isAiConfigured(S.settings, 'search')) { showToast('⚠️ AI не настроен: откройте Настройки → AI-провайдер', 'error'); return; }
  if (!isAiModelConfigured(S.settings, 'search')) { showToast('⚠️ Выберите AI-модель в Настройках', 'error'); return; }
  const book = S.books.find(b => b.id === bookId);
  if (!book) return;

  const hint = [book.title, book.author, book.isbn].filter(Boolean).join(' — ');
  let query = hint;
  if (!query) {
    query = await askAiPrompt('В карточке нет данных о книге. Что это за книга?');
    if (!query) return;
  }

  showToast('✨ Заполняю карточку через AI...', 'info');
  try {
    const hasFields = Boolean(book.title || book.author || book.genre || book.description || book.isbn);
    const { prompt: searchPrompt } = resolveAiTaskConfig(S.settings, 'search', AI_SEARCH_SYSTEM);
    const results = await getAiClientForTask(S.settings, 'search').search({ query, maxResults: 3, systemPrompt: searchPrompt });
    const top = results[0];
    if (!top) { showToast('⚠️ AI ничего не нашёл по этому запросу', 'error'); return; }
    const data = await aiExtractBookFields(query, top, hasFields ? JSON.stringify({
      existingTitle: book.title, existingAuthor: book.author, isbn: book.isbn,
    }) : '');

    applyAiFieldsToBook(book, data, top);
    await putBook(book);
    if (data.coverUrl || top.thumbnail) await attachAiCover(book, data.coverUrl || top.thumbnail);
    await refreshData();
    showToast('✅ Карточка заполнена через AI', 'success');
  } catch (e) {
    showToast(`❌ ${e instanceof AiApiError ? e.message : 'Не удалось заполнить карточку'}`, 'error');
  }
}

// ═══════════════════════════════════════════════
//  AI-ПОИСК ИЗ ДЕТАЛЕЙ
// ═══════════════════════════════════════════════
function openDetailAiFieldPicker(book) {
  const fields = [
    ['title', 'Название'], ['author', 'Автор'], ['isbn', 'ISBN'],
    ['genre', 'Жанр'], ['publisher', 'Издательство'], ['publishedDate', 'Год'],
    ['pageCount', 'Страницы'], ['description', 'Описание'], ['series', 'Серия'],
    ['price', 'Цена'], ['cover', 'Обложка'],
  ];
  const modal = document.createElement('div');
  modal.className = 'overlay';
  modal.innerHTML = `
    <div class="overlay-panel ai-detail-picker-panel" role="dialog" aria-modal="true">
      <div class="overlay-header">
        <h2>${icon('sparkles', 16)} Обновить через AI</h2>
        <button class="icon-btn detail-ai-picker-close" aria-label="Закрыть">${icon('close', 16)}</button>
      </div>
      <div class="overlay-body">
        <p class="text-small text-muted">Выберите поля, которые нужно найти и показать в предпросмотре. Книга не будет сохранена автоматически.</p>
        <div class="ai-detail-fields">
          ${fields.map(([id, label]) => `<label><input type="checkbox" data-detail-ai-field="${id}" checked/> <span>${label}</span></label>`).join('')}
        </div>
        <div class="form-group mt-16">
          <label for="detail-ai-query">Запрос</label>
          <input id="detail-ai-query" type="text" value="${escAttr([book.title, book.author, book.isbn].filter(Boolean).join(' — '))}" />
        </div>
        <div class="btn-group mt-16">
          <button id="detail-ai-go" class="btn-primary">${icon('search', 14)} Найти и показать</button>
          <button id="detail-ai-cancel" class="btn-secondary">Отмена</button>
        </div>
      </div>
    </div>
  `;
  document.body.appendChild(modal);
  trackOverlay(modal, { onClose: () => modal.remove() });

  const close = () => {
    untrackOverlay(modal);
    modal.remove();
  };
  modal.querySelector('.detail-ai-picker-close').addEventListener('click', close);
  modal.querySelector('#detail-ai-cancel').addEventListener('click', close);
  modal.addEventListener('click', (e) => { if (e.target === modal) close(); });
  modal.querySelector('#detail-ai-query').addEventListener('keydown', (e) => {
    if (e.key === 'Enter') modal.querySelector('#detail-ai-go').click();
    if (e.key === 'Escape') close();
  });
  modal.querySelector('#detail-ai-go').addEventListener('click', () => {
    const chosen = {};
    modal.querySelectorAll('[data-detail-ai-field]').forEach(input => {
      if (input.checked) chosen[input.dataset.detailAiField] = true;
    });
    const query = modal.querySelector('#detail-ai-query').value.trim();
    close();
    if (!query) { showToast('⚠️ Введите запрос', 'error'); return; }
    closeOverlay(DOM.detailOverlay);
    openBookForm(book);
    setTimeout(() => {
      const queryEl = document.querySelector('#bf-ai-query');
      const aiBtn = document.querySelector('#bf-ai-search');
      if (!queryEl || !aiBtn || !DOM.formBody) return;
      queryEl.value = query;
      handleAiBookSearch(DOM.formBody, { previewOptions: { allowedFields: chosen } });
    }, 250);
  });
  setTimeout(() => modal.querySelector('#detail-ai-query')?.focus(), 50);
}

// ═══════════════════════════════════════════════
//  ISBN ПОИСК
// ═══════════════════════════════════════════════
async function handleIsbnLookup(isbnInput) {
  const isbn = cleanISBN(isbnInput);
  if (!validateISBN(isbn)) { showToast('❌ Неверный формат ISBN', 'error'); return; }
  // 🆕 P2-13: единый AbortController для всего каскада.
  // Кнопка «Отменить» на loading-overlay прерывает lookup;
  // после разблокировки checked сигнал — поздний результат не применяется.
  const lookupCtrl = new AbortController();
  showLoading('🔍 Ищу книгу...', () => lookupCtrl.abort());
  if (isRussianISBN(isbn)) updateLoading('Российский ISBN — ищу в базах...');
  const litresKeys = S.settings.lrAppId && S.settings.lrSecret
    ? { appId: S.settings.lrAppId, secretKey: S.settings.lrSecret } : null;
  try {
    const book = await fetchBookByIsbn(isbn, litresKeys, { signal: lookupCtrl.signal });
    if (lookupCtrl.signal.aborted) return; // отменено/expired — UI не трогаем
    const sourceLabels = { google: 'Google Books', openlibrary: 'Open Library', litres: 'ЛитРес', cover: 'Только обложка', microlink: 'Microlink' };
    if (book) {
      showToast(`Найдено: ${sourceLabels[book.source] || book.source}`, 'success');
      openBookForm({ ...book, isbn: book.isbn || isbn, status: 'wishlist' });
    } else {
      showToast('Не найдено — заполните вручную', 'info');
      openBookForm({ isbn, title: '', author: '', status: 'wishlist' });
    }
  } finally {
    hideLoading();
    closeScanner();
  }
}

// ═══════════════════════════════════════════════
//  🆕 v3.8.5: SVG-характеристики (Горячесть/Слезливость/...)
// ═══════════════════════════════════════════════
function extraDotsSvg(iconName, value, color) {
  let out = '';
  for (let i = 1; i <= 5; i++) {
    out += `<span style="opacity:${i <= value ? 1 : .25};color:${color};display:inline-flex">${icon(iconName, 12)}</span>`;
  }
  return out;
}
function extraDisplayHtml(book) {
  const items = [
    { icon: 'pepper',   label: 'Горячесть',   color: 'var(--red)',    value: book.pepperRating || 0 },
    { icon: 'droplet',  label: 'Слезливость', color: 'var(--cyan)',   value: book.tearRating || 0 },
    { icon: 'mystery',  label: 'Интрига',     color: 'var(--purple)', value: book.intrigueRating || 0 },
    { icon: 'facePalm', label: 'Жуткость',    color: 'var(--orange)', value: book.horrorRating || 0 },
  ].filter(x => x.value > 0);
  if (items.length === 0) return '';
  return `
    <div class="detail-section">
      <h3>${icon('fire', 14)} Характеристики</h3>
      <div class="extra-ratings-display">
        ${items.map(x => `
          <div class="extra-rating-item">
            <span class="extra-label" style="color:${x.color}">${icon(x.icon, 12)} ${x.label}</span>
            <span class="extra-dots">${extraDotsSvg(x.icon, x.value, x.color)}</span>
          </div>
        `).join('')}
      </div>
    </div>
  `;
}

// ═══════════════════════════════════════════════
//  КАРТОЧКА КНИГИ (🆕 метка полки + SVG-характеристики)
// ═══════════════════════════════════════════════
function openBookDetail(bookId) {
  const book = S.books.find(b => b.id === bookId);
  if (!book) return;
  DOM.detailTitle.innerHTML = icon('bookOpen', 18) + ' ' + esc(book.title || 'Книга');
  const st = BOOK_STATUSES[book.status] || BOOK_STATUSES.wishlist;
  const progress = book.pageCount > 0 ? Math.round((book.currentPage / book.pageCount) * 100) : 0;
  const contentItems = book.contentItems || [];
  const review = book.review || {};
  const quotes = review.quotes || [];
  const jr = book.jointReading || {};

  // 🆕 v3.8.5: метка полки в строке заголовка
  const markHtml = (book.shelfMark?.text)
    ? `<span class="shelf-mark" style="background:${sanitizeColor(book.shelfMark.color, 'var(--accent)')}">${esc(book.shelfMark.text)}</span>`
    : '';

  const tagsHtml = (book.tags || []).length > 0 ? `
    <div class="detail-section">
      <h3>${icon('tag', 14)} Теги</h3>
      <div class="book-meta">
        ${(book.tags || []).map(t => {
          const tag = S.tags.find(x => x.name === t);
          const color = sanitizeColor(tag?.color);
          return `<span class="tag-chip" data-tag="${esc(t)}" style="color:${color};border-color:${color}40">${esc(t)}</span>`;
        }).join('')}
      </div>
    </div>` : '';

  const tropesHtml = (book.tropes || []).length > 0 ? `
    <div class="detail-section">
      <h3>${icon('sparkles', 14)} Тропы</h3>
      <div class="book-meta">${(book.tropes || []).map(t => `<span class="trope-chip">${esc(t)}</span>`).join('')}</div>
    </div>` : '';

  const formatsHtml = (book.formats || []).length > 0 ? `
    <div class="detail-section">
      <h3>${icon('bookClosed', 14)} Формат</h3>
      <div class="book-meta">
        ${(book.formats || []).map(f => {
          const fmt = BOOK_FORMATS[f];
          return fmt ? `<span class="book-badge badge-format-${f}">${icon(fmt.icon, 11)} ${fmt.label}</span>` : '';
        }).join('')}
      </div>
    </div>` : '';

  DOM.detailBody.innerHTML = `
    <div class="detail-hero">
      ${safeUrl(book.coverUrl)
        ? `<img class="detail-cover" id="detail-cover-img" src="${esc(safeUrl(book.coverUrl))}" alt="" style="cursor:zoom-in" referrerpolicy="no-referrer" data-cover-fallback data-cover-title="${escAttr(book.title || '')}" data-cover-placeholder-class="detail-cover-placeholder"/>`
        : `<div class="detail-cover-placeholder" id="detail-cover-ph" style="cursor:pointer" title="Добавить обложку">${coverPlaceholderHtml(book.title, 'detail-cover-placeholder-inner')}</div>`}
      <div style="flex:1;min-width:0">
        <div class="detail-title-row">
          <div class="detail-title">${esc(book.title)}</div>
          ${markHtml}
          ${isAiConfigured(S.settings) ? `
            <button id="detail-ai" class="book-badge badge-ai" aria-label="Заполнить через AI" title="Найти данные о книге через AI">${icon('sparkles', 12)} AI</button>` : ''}
        </div>
        <div class="detail-author">${esc(book.author)}</div>
        <div class="book-meta">
          <button class="book-badge badge-status status-btn" data-book-id="${book.id}">${statusIcon(book.status, 12)} ${st.label} ${icon('chevronDown', 10)}</button>
          ${book.isPR ? `<span class="book-badge badge-pr">${icon('box', 11)} ${esc(book.receivedFrom || 'PR')}</span>` : ''}
          ${book.ageRating ? `<span class="book-badge badge-status">${esc(book.ageRating)}</span>` : ''}
        </div>
        ${book.readingDays ? `<div class="text-small text-muted mt-8">${icon('clock', 11)} Прочитана за ${book.readingDays} дн.</div>` : ''}
      </div>
    </div>
    <div class="detail-meta-grid">
      ${book.genre ? meta('Жанр', book.genre) : ''}
      ${book.publisher ? meta('Издательство', book.publisher) : ''}
      ${book.publishedDate ? meta('Год', book.publishedDate) : ''}
      ${book.pageCount ? meta('Страниц', book.pageCount) : ''}
      ${book.isbn ? meta('ISBN', formatISBN(book.isbn)) : ''}
      ${book.series ? meta('Серия', book.series + (book.seriesNumber ? ' #' + book.seriesNumber : '')) : ''}
      ${(S.settings.showPriceInDetail && book.price?.amount > 0) ? meta('Цена', formatPrice(book.price)) : ''}
      ${book.status === 'sold' && book.sale && S.settings.showSaleInDetail ? (
        book.sale.amount > 0
          ? meta('Продана за', `${formatPrice({ amount: Number(book.sale.amount), currency: book.sale.currency || 'RUB' })}${book.sale.date ? ' · ' + book.sale.date : ''}`)
          : meta('Продана', book.sale.date || 'сумма не указана')
      ) : ''}
    </div>
    ${book.status === 'sold' && book.sale && S.settings.showSaleInDetail ? `
      <div class="detail-section">
        <h3>${icon('coin', 14)} Продажа</h3>
        <div class="book-meta">
          ${book.sale.amount > 0 ? `<span class="book-badge badge-price">${esc(formatPrice({ amount: Number(book.sale.amount), currency: book.sale.currency || 'RUB' }))}</span>` : '<span class="text-muted text-small">Сумма не указана</span>'}
          ${book.sale.date ? `<span class="text-small text-muted">${icon('calendar', 11)} ${esc(book.sale.date)}</span>` : ''}
          ${book.sale.note ? `<span class="text-small text-muted">${icon('message', 11)} ${esc(book.sale.note)}</span>` : ''}
        </div>
      </div>` : ''}
    ${(S.settings.showPriceInDetail && Array.isArray(book.priceOffers) && book.priceOffers.length) ? `
      <div class="detail-section">
        <h3>${icon('coin', 14)} Найденные цены</h3>
        <div class="book-meta">
          ${book.priceOffers.map(p => `<span class="book-badge badge-price">${esc(formatPrice({ amount: Number(p.amount), currency: p.currency }))}${p.type && p.type !== 'unknown' ? ' · ' + esc(p.type) : ''}${p.source ? ' · ' + esc(p.source) : ''}</span>`).join('')}
        </div>
      </div>` : ''}
    ${Array.isArray(book.sourceUrls) && book.sourceUrls.length ? `
      <div class="detail-section">
        <h3>${icon('link', 14)} Источники</h3>
        <div class="book-meta">${book.sourceUrls.map(u => `<a class="text-small" href="${esc(safeLinkUrl(u))}" target="_blank" rel="noopener noreferrer">${esc(new URL(u).hostname)}</a>`).join(' · ')}</div>
      </div>` : ''}
    ${formatsHtml}
    <div class="detail-section detail-pages-tracker">
      <h3>${icon('bookOpen', 14)} Прочитанные страницы</h3>
      ${book.pageCount > 0 ? `
        <div class="reading-progress mb-8">
          <div class="reading-progress-bar"><div class="reading-progress-fill" id="dp-bar-fill" style="width:${Math.min(100, progress)}%"></div></div>
          <div class="reading-progress-text" id="dp-progress-text">Стр. ${book.currentPage || 0} из ${book.pageCount} (${Math.min(100, progress)}%)</div>
        </div>
      ` : `
        <div class="text-small text-muted mb-8" id="dp-progress-text">Прочитано стр.: ${book.currentPage || 0} (укажите всего страниц для расчёта %)</div>
      `}
      <div class="dp-controls-row">
        <input type="number" id="dp-current" value="${book.currentPage || 0}" min="0" inputmode="numeric" aria-label="Прочитано страниц" placeholder="Стр."/>
        <span class="text-muted text-small">из</span>
        <input type="number" id="dp-total" value="${book.pageCount || ''}" min="0" inputmode="numeric" aria-label="Всего страниц" placeholder="Всего"/>
        <button type="button" id="dp-save" class="btn-primary btn-small" style="width:auto">${icon('check', 13)} ОК</button>
      </div>
      <div class="dp-quick-row mt-8">
        <button type="button" class="btn-secondary btn-small" data-dp-add="10" style="width:auto">+10 стр.</button>
        <button type="button" class="btn-secondary btn-small" data-dp-add="25" style="width:auto">+25 стр.</button>
        <button type="button" class="btn-secondary btn-small" data-dp-add="50" style="width:auto">+50 стр.</button>
        ${book.pageCount > 0 ? `<button type="button" class="btn-secondary btn-small" id="dp-finish-pages" style="width:auto">Все (${book.pageCount})</button>` : ''}
      </div>
    </div>
    ${book.description ? `<div class="detail-section"><h3>${icon('edit', 14)} Описание</h3><div class="detail-description">${esc(book.description)}</div></div>` : ''}
    ${tagsHtml}
    ${tropesHtml}
    <div class="detail-section">
      <h3>${icon('film', 14)} Контент по книге (${contentItems.length})</h3>
      ${contentItems.length === 0 ? '<div class="text-muted text-small">Пока нет контента</div>'
        : contentItems.map(c => {
            const cs = CONTENT_STATUSES[c.status] || { label: c.status, class: '' };
            return `
            <div class="content-list-item content-clickable" data-content-id="${c.id}" title="Открыть контент">
              <span class="content-list-icon">${icon(CONTENT_TYPE_ICONS[c.type] || 'film', 20)}</span>
              <div class="content-list-info">
                <div class="content-list-title">${esc(c.title || CONTENT_LABELS[c.type] || c.type)}</div>
                <div class="content-list-sub">${platformIcon(c.platform, 11)} ${PLATFORM_LABELS[c.platform] || c.platform}${c.publishedDate ? ' · ' + c.publishedDate : ''}</div>
              </div>
              <span class="content-list-status ${cs.class}">${icon(CONTENT_STATUS_ICONS[c.status] || 'film', 12)} ${cs.label}</span>
            </div>`;
          }).join('')}
      <button id="detail-add-content" class="btn-secondary mt-8" style="width:100%">＋ Добавить контент</button>
    </div>
    <div class="detail-section">
      <h3>${icon('quote', 14)} Цитаты (${quotes.length})</h3>
      <div id="detail-quotes">
        ${quotes.map(q => `
          <div class="quote-item">
            <span>«${esc(q.text)}»</span>
            ${q.page ? `<span class="quote-page">с. ${q.page}</span>` : ''}
            ${q.used ? `<span class="quote-used">${icon('check', 11)}</span>` : ''}
          </div>`).join('')}
      </div>
      <div class="flex gap-8 mt-8">
        <input type="text" id="dq-text" placeholder="Новая цитата..." style="flex:1"/>
        <input type="number" id="dq-page" placeholder="Стр." style="width:70px" min="0"/>
        <button id="dq-add" class="btn-secondary" style="width:auto;flex-shrink:0">＋</button>
      </div>
      <button id="dq-ocr" class="btn-secondary mt-8" style="width:100%">${icon('camera', 14)} Сфотографировать цитату (OCR)</button>
    </div>
    ${extraDisplayHtml(book)}
    ${(book.characters || []).length > 0 ? `
      <div class="detail-section">
        <h3>${icon('users', 14)} Герои книги</h3>
        <div class="characters-list">
          ${(book.characters || []).map(ch => `
            <div class="character-item">
              <span class="character-name">${esc(ch.name)}</span>
              <span class="character-stars">${starsRow(ch.rating || 0, 12)}</span>
            </div>`).join('')}
        </div>
      </div>` : ''}
    <div class="detail-section">
      <h3>${icon('pen', 14)} Отзыв</h3>
      ${review.text || review.rating > 0 ? `
        <div class="review-stars">${starsRow(review.rating || 0, 14)}</div>
        ${review.pros ? `<div class="review-pros">${icon('check', 12)} ${esc(review.pros)}</div>` : ''}
        ${review.cons ? `<div class="review-cons">${icon('close', 12)} ${esc(review.cons)}</div>` : ''}
        ${review.text ? `<div class="detail-description mt-8">${esc(review.text)}</div>` : ''}
        ${review.recommendation ? `<div class="mt-8 text-small">${icon('target', 12)} ${esc(review.recommendation)}</div>` : ''}
      ` : '<div class="text-muted text-small">Отзыв ещё не написан</div>'}
      <button id="detail-edit-review" class="btn-secondary mt-8" style="width:100%">
        ${review.text || review.rating > 0 ? 'Редактировать отзыв' : 'Написать отзыв'}
      </button>
    </div>
    ${jr.active ? `
      <div class="detail-section">
        <h3>${icon('users', 14)} Совместное чтение</h3>
        <div class="text-small">${icon('users', 12)} ${esc((jr.participants || []).join(', '))}</div>
        ${jr.chatLink ? `<div class="text-small mt-8">${icon('link', 12)} <a href="${esc(safeLinkUrl(jr.chatLink))}" target="_blank" rel="noopener">${esc(jr.chatLink)}</a></div>` : ''}
        ${jr.notes ? `<div class="text-small text-muted mt-8">${esc(jr.notes)}</div>` : ''}
      </div>` : ''}
    ${book.notes ? `<div class="detail-section"><h3>${icon('edit', 14)} Заметки</h3><div class="detail-description">${esc(book.notes)}</div></div>` : ''}
    <div class="btn-group mt-16">
      <button id="detail-collections" class="btn-secondary">${icon('folder', 13)} В подборку</button>
      <button id="detail-edit" class="btn-secondary">${icon('edit', 13)} Изменить</button>
      <button id="detail-delete" class="btn-danger">${icon('trash', 13)}</button>
    </div>
  `;

  function meta(label, value) {
    return `<div class="detail-meta-item"><div class="detail-meta-label">${label}</div><div class="detail-meta-value">${esc(String(value))}</div></div>`;
  }

  const db = DOM.detailBody;
  const coverImg = db.querySelector('#detail-cover-img');
  if (coverImg) coverImg.addEventListener('click', () => openCoverViewer(book));
   const coverPh = db.querySelector('#detail-cover-ph');
   if (coverPh) coverPh.addEventListener('click', () => openCoverViewer(book));
   applyCoverFallback(db);

  const dpCurrent = db.querySelector('#dp-current');
  const dpTotal = db.querySelector('#dp-total');
  const saveDetailPages = async (nextCur, nextTot) => {
    let total = Math.max(0, parseInt(nextTot, 10) || 0);
    let cur = Math.max(0, parseInt(nextCur, 10) || 0);
    if (total > 0 && cur > total) cur = total;
    book.currentPage = cur;
    if (total > 0 || String(nextTot).trim() === '0') book.pageCount = total;
    book.updatedAt = new Date().toISOString();
    try {
      await putBook(book);
      await refreshData();
      openBookDetail(book.id);
      showToast(`📖 Прочитано: ${cur}${book.pageCount > 0 ? ' из ' + book.pageCount : ''} стр.`, 'success');
    } catch {
      showToast('❌ Не удалось сохранить страницы', 'error');
    }
  };
  db.querySelector('#dp-save')?.addEventListener('click', () => {
    saveDetailPages(dpCurrent?.value, dpTotal?.value);
  });
  [dpCurrent, dpTotal].forEach((inp) => {
    inp?.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') { e.preventDefault(); saveDetailPages(dpCurrent?.value, dpTotal?.value); }
    });
  });
  db.querySelectorAll('[data-dp-add]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const delta = parseInt(btn.dataset.dpAdd, 10) || 0;
      const cur = (parseInt(dpCurrent?.value, 10) || 0) + delta;
      saveDetailPages(cur, dpTotal?.value);
    });
  });
  db.querySelector('#dp-finish-pages')?.addEventListener('click', () => {
    saveDetailPages(book.pageCount, book.pageCount);
  });

  db.querySelector('.status-btn').addEventListener('click', (e) => {
    e.stopPropagation();
    openStatusDropdown(e.currentTarget, book.id);
  });
  db.querySelector('#detail-edit').addEventListener('click', () => { closeOverlay(DOM.detailOverlay); openBookForm(book); });
  // 🔖 3.9.1: AI-кнопка в деталях книги (справа сверху).
  // Поток «выбор полей → поиск → предпросмотр» реализуется в v3.9.1 (этап 6);
  // сейчас ведёт на существующий AI-поиск с предпросмотром применяемых полей.
  const detailAiBtn = db.querySelector('#detail-ai');
  if (detailAiBtn) {
    detailAiBtn.addEventListener('click', () => openDetailAiFieldPicker(book));
  }
  db.querySelector('#detail-delete').addEventListener('click', async () => {
    const ok = await showConfirm('Удалить эту книгу?', { danger: true, okText: 'Удалить' });
    if (ok) {
      // 🆕 P1-5: success toast только после подтверждённого удаления
      // 🆕 P1-8: атомарный каскад — книга, обложка и ссылки в подборках/челленджах
      try {
        await deleteBookCascade(book.id);
        revokeCoverUrlForBook(book.id); // 🆕 P2-9: освобождаем object URL удалённой книги
      } catch (err) {
        console.error('[DB] detail delete book error:', err);
        showToast('❌ Не удалось удалить книгу: ошибка базы данных', 'error');
        return;
      }
      closeOverlay(DOM.detailOverlay);
      await refreshData();
      showToast('🗑️ Книга удалена', 'info');
    }
  });
  db.querySelector('#detail-add-content').addEventListener('click', () => { closeOverlay(DOM.detailOverlay); openContentForm(null, book.id, S.settings); });
  db.querySelector('#detail-edit-review').addEventListener('click', () => { closeOverlay(DOM.detailOverlay); openReviewForm(book.id); });
  db.querySelector('#detail-collections').addEventListener('click', () => {
    openBookCollectionsPicker(book.id, S.books, S.collections, refreshData);
  });
  db.querySelectorAll('.tag-chip').forEach(chip => {
    chip.addEventListener('click', (e) => {
      e.stopPropagation();
      S.activeFilter = { type: 'tag', value: chip.dataset.tag };
      closeOverlay(DOM.detailOverlay);
      renderTab('books');
    });
  });
  // 🆕 v3.8.5: контент → read-only карточка
  db.querySelectorAll('.content-clickable').forEach(el => {
    el.addEventListener('click', () => {
      const item = contentItems.find(c => c.id === el.dataset.contentId);
      closeOverlay(DOM.detailOverlay);
      openContentDetail(item, book, { settings: S.settings });
    });
  });

  const addQuote = async (text, page) => {
    if (!text) return;
    book.review = book.review || {};
    book.review.quotes = book.review.quotes || [];
    book.review.quotes.push({ text, page: page || 0, used: false });
    // 🆕 P1-5: success toast только после успешной записи
    try {
      await putBook(book);
    } catch (err) {
      console.error('[DB] addQuote error:', err);
      showToast('❌ Не удалось сохранить цитату: ошибка базы данных', 'error');
      return;
    }
    await refreshData();
    openBookDetail(book.id);
    showToast('💬 Цитата добавлена', 'success');
  };
  db.querySelector('#dq-add').addEventListener('click', () => {
    addQuote(db.querySelector('#dq-text').value.trim(), parseInt(db.querySelector('#dq-page').value) || 0);
  });
  db.querySelector('#dq-text').addEventListener('keydown', (e) => {
    if (e.key === 'Enter') addQuote(db.querySelector('#dq-text').value.trim(), parseInt(db.querySelector('#dq-page').value) || 0);
  });
  db.querySelector('#dq-ocr').addEventListener('click', async () => {
    closeOverlay(DOM.detailOverlay);
    const text = await captureQuoteByPhoto();
    if (text) await addQuote(text, 0);
    else openBookDetail(book.id);
  });

  openOverlay(DOM.detailOverlay);
}

// ═══════════════════════════════════════════════
//  ПРОСМОТР ОБЛОЖКИ
// ═══════════════════════════════════════════════
let _coverBookId = null;
function openCoverViewer(book) {
  _coverBookId = book.id;
  if (book.coverUrl) {
    DOM.coverViewerImg.src = safeUrl(book.coverUrl);
    DOM.coverViewerImg.style.display = '';
    const existingPh = DOM.coverOverlay.querySelector('.cover-viewer-empty');
    if (existingPh) existingPh.style.display = 'none';
  } else {
    DOM.coverViewerImg.src = '';
    DOM.coverViewerImg.style.display = 'none';
    let emptyPh = DOM.coverOverlay.querySelector('.cover-viewer-empty');
    if (!emptyPh) {
      emptyPh = document.createElement('div');
      emptyPh.className = 'cover-viewer-empty';
      emptyPh.innerHTML = `${icon('bookClosed', 64)}<span>Обложка не добавлена</span><span class="text-small">Нажмите «Из галереи» или «Заменить фото»</span>`;
      DOM.coverOverlay.querySelector('.cover-viewer').insertBefore(emptyPh, DOM.coverViewerImg.nextSibling);
    }
    emptyPh.style.display = '';
  }
  DOM.coverViewerTitle.textContent = `${book.title} — ${book.author}`;
  openOverlay(DOM.coverOverlay);
}

async function handleCoverPhotoChange(e) {
  const file = e.target.files[0];
  if (!file || !_coverBookId) return;
  e.target.value = '';
  showLoading('Сохраняю обложку...');
  try {
    const bitmap = await createImageBitmap(file);
    const MAX = 800;
    const scale = Math.min(1, MAX / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(bitmap.width * scale);
    canvas.height = Math.round(bitmap.height * scale);
    canvas.getContext('2d').drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    bitmap.close();
    const blob = await new Promise(res => canvas.toBlob(res, 'image/jpeg', 0.88));
    if (!isValidCoverBlob(blob)) { hideLoading(); showToast('❌ Не удалось обработать изображение', 'error'); return; }
    await saveCover(_coverBookId, blob);
    cacheCoverUrl(_coverBookId, URL.createObjectURL(blob));
    hideLoading();
    closeOverlay(DOM.coverOverlay);
    await refreshData();
    openBookDetail(_coverBookId);
    showToast('✅ Обложка обновлена', 'success');
  } catch (err) {
    hideLoading();
    showToast('❌ Ошибка: ' + err.message, 'error');
  }
}

// ═══════════════════════════════════════════════
//  СКАНЕР
// ═══════════════════════════════════════════════
async function openScanner() {
  // 🆕 P2-15: запрет одновременного camera flow — если OCR-оверлей уже
  // захватил камеру, сканер не запускаем (пользователь вернётся к OCR).
  if (isOcrActive()) return;
  DOM.scannerOverlay.classList.remove('hidden');
  trackOverlay(DOM.scannerOverlay, { onClose: () => closeScanner() });
  DOM.scannerManualInput.value = '';
  const result = await startScanner(DOM.scannerVideo, (status, msg) => {
    DOM.scannerStatus.textContent = msg;
    DOM.scannerStatus.className = 'scanner-status' + (status === 'scanning' ? ' scanning' : '');
  });
  if (result) handleIsbnLookup(result);
}
function closeScanner() {
  stopScanner();
  DOM.scannerOverlay.classList.add('hidden');
  untrackOverlay(DOM.scannerOverlay);
}

// ═══════════════════════════════════════════════
//  КОНТЕНТ / ОТЗЫВЫ
// ═══════════════════════════════════════════════
async function handleDeleteContent(itemId, bookId) {
  const ok = await showConfirm('Удалить этот контент?', { danger: true, okText: 'Удалить' });
  if (!ok) return;
  try {
    await deleteContentItem(bookId, itemId);
  } catch (err) {
    console.error('[DB] handleDeleteContent error:', err);
    showToast('❌ Не удалось удалить контент: ошибка базы данных', 'error');
    return;
  }
  await refreshData();
  showToast('🗑️ Контент удалён', 'info');
}
async function handleContentStatus(itemId, bookId, status) {
  try {
    await updateContentStatus(bookId, itemId, status);
  } catch (err) {
    console.error('[DB] handleContentStatus error:', err);
    showToast('❌ Не удалось обновить статус: ошибка базы данных', 'error');
    return;
  }
  await refreshData();
  if (status === 'published' && S.settings.confetti) {
    fireConfetti();
    showToast('📤 Контент опубликован! 🎉', 'success');
  }
}
async function handleDeleteReview(bookId) {
  const ok = await showConfirm('Удалить отзыв?', { danger: true, okText: 'Удалить' });
  if (!ok) return;
  try {
    await deleteReview(bookId);
  } catch (err) {
    console.error('[DB] handleDeleteReview error:', err);
    showToast('❌ Не удалось удалить отзыв: ошибка базы данных', 'error');
    return;
  }
  await refreshData();
  showToast('🗑️ Отзыв удалён', 'info');
}

// ═══════════════════════════════════════════════
//  🆕 v3.8.5: FAB-МЕНЮ «+»
// ═══════════════════════════════════════════════
function toggleFabMenu() {
  if (document.querySelector('.fab-menu')) closeFabMenu();
  else openFabMenu();
}
function closeFabMenu() {
  document.querySelector('.fab-menu')?.remove();
}
function openFabMenu() {
  closeFabMenu();
  const menu = document.createElement('div');
  menu.className = 'fab-menu';
  menu.innerHTML = FAB_ITEMS.map(it => `
    <button class="fab-menu-item" data-fab="${it.id}">
      ${icon(it.icon, 16)} ${it.label}
    </button>
  `).join('');
  document.body.appendChild(menu);

  menu.querySelectorAll('[data-fab]').forEach(btn => {
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      closeFabMenu();
      fabAction(btn.dataset.fab);
    });
  });
}
function fabAction(id) {
  switch (id) {
    case 'book': openBookForm(); break;
    case 'content': openContentForm(null, null, S.settings); break;
    case 'review': openBookPicker(b => openReviewForm(b.id), 'Выберите книгу для отзыва'); break;
    case 'challenge': openChallengeForm(null, S.books, async (data) => {
      if (!(await dbSafe(() => createChallenge(data), 'Не удалось создать челлендж'))) return false;
      await refreshData();
      showToast('✅ Челлендж создан', 'success');
      return true;
    }); break;
    case 'series': openBookPicker(b => {
      openBookForm(b);
      showToast('Укажите серию в форме', 'info');
    }, 'Выберите книгу для серии'); break;
    case 'collection': openCollectionForm(null, async (data) => {
      const ok = await dbSafe(async () => {
        data.order = await getNextCollectionOrder();
        await createCollection(data);
      }, 'Не удалось создать подборку');
      if (!ok) return false;
      await refreshData();
      showToast('✅ Подборка создана', 'success');
      return true;
    }); break;
    // 🔖 3.8.8: FAB → AI-функции (рекомендации с контекстом / AI-отзыв)
    case 'ai': openAiFunctionsMenu(); break;
  }
}

/** 🔖 3.8.8: подменю «AI функции» из FAB. */
function openAiFunctionsMenu() {
  const hasAny = isAiConfigured(S.settings) || isAiConfigured(S.settings, 'recommendations') || isAiConfigured(S.settings, 'review');
  const hasModel = isAiModelConfigured(S.settings) || isAiModelConfigured(S.settings, 'recommendations') || isAiModelConfigured(S.settings, 'review');
  if (!hasAny) { showToast('⚠️ AI не настроен: откройте Настройки → AI-провайдер', 'error'); return; }
  if (!hasModel) { showToast('⚠️ Выберите AI-модель в Настройках', 'error'); return; }
  const overlay = document.createElement('div');
  overlay.className = 'overlay';
  overlay.innerHTML = `
    <div class="overlay-panel" style="max-height:86dvh;width:min(94vw,520px)">
      <div class="overlay-header">
        <h2>${icon('sparkles', 16)} AI функции</h2>
        <button class="icon-btn ai-fn-close">${icon('close', 16)}</button>
      </div>
      <div class="overlay-body" style="text-align:left">
        <button class="fab-menu-item" id="ai-fn-recs" style="width:100%;justify-content:flex-start;font-size:.95rem">
          ${icon('sparkles', 16)} AI-рекомендации
        </button>
        <div class="form-hint mt-8" style="margin-bottom:16px">Подбор книг по вашей библиотеке: серии, жанры, авторы, статус, подборки, теги...</div>
        <button class="fab-menu-item" id="ai-fn-review" style="width:100%;justify-content:flex-start;font-size:.95rem">
          ${icon('pen', 16)} AI-отзыв по книге
        </button>
        <div class="form-hint mt-8">Выберите книгу → напишите краткое мнение → AI развернёт его в яркий отзыв с опорой на книгу.</div>
      </div>
    </div>
  `;
  document.body.appendChild(overlay);
  trackOverlay(overlay, { onClose: () => close() });
  const close = () => { overlay.remove(); untrackOverlay(overlay); };
  overlay.querySelector('.ai-fn-close').addEventListener('click', close);
  overlay.addEventListener('click', (e) => { if (e.target === overlay) close(); });
  overlay.querySelector('#ai-fn-recs').addEventListener('click', () => { close(); openAiRecommendations(); });
  overlay.querySelector('#ai-fn-review').addEventListener('click', () => {
    close();
    openBookPicker(b => openAiReviewWriter(b), 'Выберите книгу для AI-отзыва');
  });
}

// 🆕 v3.8.5: выбор книги (для отзыва / серии)
function openBookPicker(onPick, titleText = 'Выберите книгу') {
  const overlay = document.createElement('div');
  overlay.className = 'overlay';
  overlay.innerHTML = `
    <div class="overlay-panel" style="max-height:80dvh">
      <div class="overlay-header">
        <h2>${icon('bookClosed', 16)} ${esc(titleText)}</h2>
        <button class="icon-btn bp-close">${icon('close', 16)}</button>
      </div>
      <div class="overlay-body">
        <div class="form-group">
          <input type="text" id="bp-search" placeholder="Поиск по названию или автору..." autocomplete="off"/>
        </div>
        <div id="bp-list">
          ${S.books.filter(b => b.id !== '__no_book__').map(b => `
            <label class="picker-row" data-search="${(b.title + ' ' + b.author).toLowerCase()}" data-bp-id="${b.id}" style="cursor:pointer">
              ${b.coverUrl
                ? `<img src="${esc(safeUrl(b.coverUrl))}" referrerpolicy="no-referrer" alt="" style="width:32px;height:48px;border-radius:4px;object-fit:cover"/>`
                : `<span style="width:32px;height:48px;display:flex;align-items:center;justify-content:center;background:var(--bg-input);border-radius:4px">${icon('bookClosed', 18)}</span>`}
              <span class="picker-name" style="flex:1">${esc(b.title)}</span>
            </label>
          `).join('')}
        </div>
      </div>
    </div>
  `;
  document.body.appendChild(overlay);
  trackOverlay(overlay, { onClose: () => close() });

  const close = () => {
    overlay.remove();
    untrackOverlay(overlay);
  };
  overlay.querySelector('.bp-close').addEventListener('click', close);
  overlay.addEventListener('click', (e) => { if (e.target === overlay) close(); });

  const search = overlay.querySelector('#bp-search');
  search.addEventListener('input', () => {
    const q = search.value.toLowerCase().trim();
    overlay.querySelectorAll('#bp-list .picker-row').forEach(row => {
      row.style.display = row.dataset.search.includes(q) ? '' : 'none';
    });
  });

  overlay.querySelectorAll('#bp-list .picker-row').forEach(row => {
    row.addEventListener('click', () => {
      const book = S.books.find(b => b.id === row.dataset.bpId);
      close();
      if (book) onPick(book);
    });
    // 🆕 P2-18: keyboard-доступность строки выбора книги
    makeCardKeyboardAccessible(row);
  });
}

/**
 * 🔖 3.8.8 / 3.9.1: AI-отзыв по книге (§12). Пользователь выбирает книгу и
 * пишет краткое мнение (или оставляет черновик из отзыва). AI возвращает
 * отдельно текст, плюсы, минусы, рекомендацию и оценку. Предпросмотр
 * позволяет применить каждую часть независимо; оценка не меняется без
 * явного выбора. Сохранение — через saveReviewForBook (форма откроется для
 * проверки и редактирования).
 */
function openAiReviewWriter(book) {
  if (!isAiConfigured(S.settings, 'review')) { showToast('⚠️ AI не настроен: откройте Настройки → AI-провайдер', 'error'); return; }
  if (!isAiModelConfigured(S.settings, 'review')) { showToast('⚠️ Выберите AI-модель в Настройках', 'error'); return; }
  if (!book) return;

  const r = book.review || {};
  const overlay = document.createElement('div');
  overlay.className = 'overlay';
  overlay.innerHTML = `
    <div class="overlay-panel" style="max-height:88dvh;width:min(94vw,620px)">
      <div class="overlay-header">
        <h2>${icon('sparkles', 16)} AI-отзыв: ${esc(book.title)}</h2>
        <button class="icon-btn ai-rw-close">${icon('close', 16)}</button>
      </div>
      <div class="overlay-body" style="text-align:left">
        <div class="text-small text-muted mb-16">
          ${esc([book.author, book.genre, book.series && 'серия «' + book.series + '»', book.seriesNumber && 'кн. №' + book.seriesNumber, book.publishedDate, book.pageCount && book.pageCount + ' стр.'].filter(Boolean).join(' · '))}
        </div>
        <div class="form-group">
          <label>${icon('pen', 13)} Ваше краткое мнение</label>
          <textarea id="ai-rw-brief" rows="3" placeholder="Напр.: «Эта книга меня зацепила, но вторая половина провисает»">${esc(r.text || '')}</textarea>
          <div class="form-hint">AI развернёт мнение в отзыв и предложит плюсы, минусы, рекомендацию и оценку. Каждую часть можно применить отдельно.</div>
        </div>
        <button id="ai-rw-go" class="btn-primary">${icon('sparkles', 14)} Написать отзыв</button>
        <div id="ai-rw-out" style="margin-top:14px"></div>
      </div>
    </div>
  `;
  document.body.appendChild(overlay);
  trackOverlay(overlay, { onClose: () => close() });
  const close = () => { overlay.remove(); untrackOverlay(overlay); };
  overlay.querySelector('.ai-rw-close').addEventListener('click', close);
  overlay.addEventListener('click', (e) => { if (e.target === overlay) close(); });

  const outEl = overlay.querySelector('#ai-rw-out');
  const briefEl = overlay.querySelector('#ai-rw-brief');

  async function generate() {
    const brief = briefEl.value.trim() || 'напиши развёрнутый отзыв об этой книге';
    outEl.innerHTML = '<div class="text-center text-muted text-small" style="padding:14px"><div class="spinner" style="margin:0 auto 8px;width:26px;height:26px"></div>Пишу отзыв...</div>';
    try {
      const context = [
        `Книга: «${book.title}»${book.author ? ' — ' + book.author : ''}`,
        book.genre ? `Жанр: ${book.genre}` : '',
        book.series ? `Серия: «${book.series}»${book.seriesNumber ? ' (кн. №' + book.seriesNumber + ')' : ''}` : '',
        book.publishedDate ? `Год: ${book.publishedDate}` : '',
        book.pageCount ? `Страниц: ${book.pageCount}` : '',
        book.description ? `Описание: ${book.description.slice(0, 900)}` : '',
        (book.tags || []).length ? `Теги: ${book.tags.join(', ')}` : '',
      ].filter(Boolean).join('\n');
      const current = [
        r.text ? `Текущий текст отзыва: ${r.text}` : '',
        r.pros ? `Текущие плюсы: ${r.pros}` : '',
        r.cons ? `Текущие минусы: ${r.cons}` : '',
        r.recommendation ? `Текущая рекомендация: ${r.recommendation}` : '',
        r.rating ? `Текущая оценка: ${r.rating}` : '',
      ].filter(Boolean).join('\n');
      const { prompt: reviewPrompt } = resolveAiTaskConfig(S.settings, 'review', AI_REVIEW_SYSTEM);
      const content = await getAiClientForTask(S.settings, 'review').complete({
        messages: [
          { role: 'system', content: reviewPrompt },
          { role: 'user', content: `Краткое мнение пользователя: ${brief}${current ? '\n\n' + current : ''}\n\nДанные о книге:\n${context}` },
        ],
        temperature: 0.7,
        json: true,
        maxTokens: 1600,
      });
      const ai = normalizeAiReview(content);
      if (!ai.text && !ai.pros && !ai.cons) throw new AiApiError('AI вернул пустой отзыв');
      renderResult(ai);
    } catch (e) {
      outEl.innerHTML = `<div class="text-center text-muted text-small" style="padding:14px">❌ ${esc(e instanceof AiApiError ? e.message : 'Ошибка при обращении к AI')}</div>`;
    }
  }

  function renderResult(ai) {
    outEl.innerHTML = `
      <div class="text-small text-muted mb-8">Отзыв готов — отметьте, что применить, и сохраните:</div>
      <div id="ai-rw-preview">${aiReviewPreviewHtml(ai)}</div>
      <div class="btn-group mt-8" style="flex-wrap:wrap">
        <button id="ai-rw-apply" class="btn-primary" style="width:auto">${icon('check', 14)} Применить к отзыву</button>
        <button id="ai-rw-copy" class="btn-secondary" style="width:auto">${icon('quote', 13)} Скопировать</button>
        <button id="ai-rw-retry" class="btn-secondary" style="width:auto">${icon('refresh', 13)} Перегенерировать</button>
      </div>
    `;
    const preview = outEl.querySelector('#ai-rw-preview');
    outEl.querySelector('#ai-rw-apply').addEventListener('click', async () => {
      const chosen = readAiReviewChosen(preview);
      const review = buildReviewWithAi(book.review, ai, chosen);
      try {
        const saved = await saveReviewForBook(book.id, review);
        if (!saved) throw new Error('book not found');
        await refreshData();
        close();
        openReviewForm(book.id);
        showToast('✅ Отзыв сохранён — проверьте и отредактируйте', 'success');
      } catch { showToast('❌ Не удалось сохранить отзыв: база данных', 'error'); }
    });
    outEl.querySelector('#ai-rw-copy').addEventListener('click', async () => {
      const parts = [
        ai.text ? ai.text : '',
        ai.pros ? '👍 Плюсы: ' + ai.pros : '',
        ai.cons ? '👎 Минусы: ' + ai.cons : '',
        ai.recommendation ? '🎯 Рекомендация: ' + ai.recommendation : '',
        ai.rating ? '⭐ ' + ai.rating + '/5' : '',
      ].filter(Boolean).join('\n\n');
      try { await navigator.clipboard.writeText(parts); showToast('📋 Отзыв скопирован', 'success'); }
      catch { showToast('❌ Не удалось скопировать', 'error'); }
    });
    outEl.querySelector('#ai-rw-retry').addEventListener('click', generate);
  }

  overlay.querySelector('#ai-rw-go').addEventListener('click', generate);
  briefEl.addEventListener('keydown', (e) => { if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) generate(); });
  setTimeout(() => briefEl.focus(), 50);
}

// ═══════════════════════════════════════════════
//  СЕРИИ / ПОДБОРКИ / ЧЕЛЛЕНДЖИ
// ═══════════════════════════════════════════════
function renderSeriesScreen() {
  const mc = DOM.mainContent;
  if (S.openSeries) {
    renderSeriesDetail(mc, S.openSeries, S.books, {
      onOpenBook: openBookDetail,
      onAddBook: (seriesName, total) => openBookForm({ series: seriesName, seriesTotal: total, status: 'wishlist' }),
      onBack: () => { S.openSeries = null; renderSeriesScreen(); },
    });
  } else {
    renderSeriesList(mc, S.books, {
      onOpenSeries: (name) => { S.openSeries = name; renderSeriesScreen(); },
    });
  }
}

function renderCollectionsScreen() {
  const mc = DOM.mainContent;
  const col = S.collections.find(c => c.id === S.openCollection);
  if (col) {
    renderCollectionDetail(mc, col, S.books, {
      onOpenBook: openBookDetail,
      onRemoveBook: async (colId, bookId) => {
        if (!(await dbSafe(() => removeBookFromCol(colId, bookId), 'Не удалось убрать книгу из подборки'))) return;
        await refreshData();
        showToast('Убрано из подборки', 'info');
      },
      onAddBook: (colId) => openAddBooksToCollection(colId, S.books, col, refreshData),
      onBack: () => { S.openCollection = null; renderCollectionsScreen(); },
      onEdit: (c) => openCollectionForm(c, async (data) => {
        if (!(await dbSafe(() => updateCollection(data), 'Не удалось сохранить подборку'))) return false;
        await refreshData(); showToast('✅ Сохранено', 'success');
        return true;
      }),
    });
  } else {
    renderCollectionsList(mc, S.books, S.collections, {
      onOpen: (id) => { S.openCollection = id; renderCollectionsScreen(); },
      onAdd: () => openCollectionForm(null, async (data) => {
        const ok = await dbSafe(async () => {
          data.order = await getNextCollectionOrder();
          await createCollection(data);
        }, 'Не удалось создать подборку');
        if (!ok) return false;
        await refreshData(); showToast('✅ Подборка создана', 'success');
        return true;
      }),
      onEdit: (c) => openCollectionForm(c, async (data) => {
        if (!(await dbSafe(() => updateCollection(data), 'Не удалось сохранить подборку'))) return false;
        await refreshData(); showToast('✅ Сохранено', 'success');
        return true;
      }),
      onDelete: async (id) => {
        const ok = await showConfirm('Удалить подборку?', { danger: true, okText: 'Удалить' });
        if (ok && (await dbSafe(() => deleteCollection(id), 'Не удалось удалить подборку'))) { await refreshData(); showToast('🗑️ Подборка удалена', 'info'); }
      },
      onMove: async (id, direction) => {
        if (await dbSafe(() => moveCollection(id, direction), 'Не удалось переместить подборку')) await refreshData();
      },
      onAddBook: () => {},
    });
  }
}

function renderChallenges() {
  const mc = DOM.mainContent;
  const ch = S.challenges.find(c => c.id === S.openChallenge);
  if (ch) {
    renderChallengeDetail(mc, ch, S.books, {
      onBack: () => { S.openChallenge = null; renderChallenges(); },
      onEdit: (c) => openChallengeForm(c, S.books, async (data) => {
        if (!(await dbSafe(() => updateChallenge(data), 'Не удалось сохранить челлендж'))) return false;
        await refreshData(); showToast('✅ Сохранено', 'success');
        return true;
      }),
      onDelete: async (id) => {
        const ok = await showConfirm('Удалить челлендж?', { danger: true, okText: 'Удалить' });
        if (ok && (await dbSafe(() => deleteChallengeById(id), 'Не удалось удалить челлендж'))) { S.openChallenge = null; await refreshData(); showToast('🗑️ Челлендж удалён', 'info'); }
      },
      onOpenBook: openBookDetail,
      onAddBook: (chId) => openAddBooksToChallenge(chId, ch, S.books, refreshData),
      onStatusChange: async (chId, status) => {
        try {
          const challenges = await loadChallenges();
          const c = challenges.find(x => x.id === chId);
          if (c) { c.status = status; await updateChallenge(c); }
        } catch (err) {
          console.error('[DB] challenge status error:', err);
          showToast('❌ Не удалось обновить статус челленджа: база данных', 'error');
          return;
        }
        await refreshData();
        if (status === 'completed' && S.settings.confetti) {
          fireConfetti();
          showToast('🏆 Челлендж завершён! 🎉', 'success');
        } else {
          showToast(`Статус: ${status === 'active' ? 'Активен' : 'Завершён'}`, 'success');
        }
      },
      onAddNote: async (chId, text) => { if (await dbSafe(() => addChallengeNote(chId, text), 'Не удалось добавить заметку')) await refreshData(); },
      onDelNote: async (chId, idx) => { if (await dbSafe(() => removeChallengeNote(chId, idx), 'Не удалось удалить заметку')) await refreshData(); },
    });
  } else {
    renderChallengesList(mc, S.challenges, S.books, {
      onOpen: (id) => { S.openChallenge = id; renderChallenges(); },
      onAdd: () => openChallengeForm(null, S.books, async (data) => {
        if (!(await dbSafe(() => createChallenge(data), 'Не удалось создать челлендж'))) return false;
        await refreshData(); showToast('✅ Челлендж создан', 'success');
        return true;
      }),
      onEdit: (c) => openChallengeForm(c, S.books, async (data) => {
        if (!(await dbSafe(() => updateChallenge(data), 'Не удалось сохранить челлендж'))) return false;
        await refreshData();
        return true;
      }),
      onDelete: async (id) => {
        const ok = await showConfirm('Удалить челлендж?', { danger: true, okText: 'Удалить' });
        if (ok && (await dbSafe(() => deleteChallengeById(id), 'Не удалось удалить челлендж'))) { await refreshData(); showToast('🗑️ Удалён', 'info'); }
      },
    });
  }
}

// ═══════════════════════════════════════════════
//  КАЛЕНДАРЬ: день (🆕 контент → read-only карточка)
// ═══════════════════════════════════════════════
function showDayContent(dateStr) {
  const dayContent = [];
  for (const book of S.books) {
    for (const c of (book.contentItems || [])) {
      if (c.plannedDate === dateStr || c.publishedDate === dateStr) {
        dayContent.push({ ...c, bookTitle: book.title, bookId: book.id });
      }
    }
  }
  if (dayContent.length === 0) { showToast(`${dateStr}: нет контента`, 'info'); return; }

  const ov = document.createElement('div');
  ov.className = 'overlay';
  ov.style.zIndex = '1100';
  ov.innerHTML = `
    <div class="overlay-panel" style="max-width:420px">
      <div class="overlay-header">
        <h2>${icon('calendar', 18)} ${esc(dateStr)}</h2>
        <button class="icon-btn day-ov-close">${icon('close', 18)}</button>
      </div>
      <div class="overlay-body">
        ${dayContent.map(c => {
          const t = CONTENT_TYPES[c.type] || { label: c.type };
          const s = CONTENT_STATUSES[c.status] || { label: c.status, class: '' };
          return `
          <div class="content-list-item content-clickable"
               data-book-id="${c.bookId}" data-content-id="${c.id}"
               style="cursor:pointer;margin-bottom:8px">
            <span class="content-list-icon">${icon(CONTENT_TYPE_ICONS[c.type] || 'film', 20)}</span>
            <div class="content-list-info">
              <div class="content-list-title">${esc(c.title || t.label)}</div>
              <div class="content-list-sub">${esc(c.bookTitle)}</div>
            </div>
            <span class="content-list-status ${s.class}">${icon(CONTENT_STATUS_ICONS[c.status] || 'film', 12)} ${s.label}</span>
          </div>`;
        }).join('')}
      </div>
    </div>`;
  document.body.appendChild(ov);
  trackOverlay(ov, { onClose: () => closeDay() });
  const closeDay = () => { untrackOverlay(ov); ov.remove(); };
  ov.querySelector('.day-ov-close').addEventListener('click', closeDay);
  ov.addEventListener('click', (e) => { if (e.target === ov) closeDay(); });
  ov.querySelectorAll('.content-clickable').forEach(el => {
    el.addEventListener('click', () => {
      const bk = S.books.find(b => b.id === el.dataset.bookId);
      const item = (bk?.contentItems || []).find(c => c.id === el.dataset.contentId);
      closeDay();
      if (item) openContentDetail(item, bk, { settings: S.settings });
    });
    // 🆕 P2-18: keyboard-доступность пунктов дня календаря
    makeCardKeyboardAccessible(el);
  });
}

function formatModelContext(ctx) {
  const n = Number(ctx);
  if (!Number.isFinite(n) || n <= 0) return '';
  if (n >= 1_000_000) {
    const m = n / 1_000_000;
    return (Number.isInteger(m) ? String(m) : m.toFixed(1).replace(/\.0$/, '')) + 'M';
  }
  if (n >= 1000) return Math.round(n / 1000) + 'K';
  return String(Math.round(n));
}

function formatModelPricing(pricing, id = '') {
  if (pricing && typeof pricing === 'object') {
    const p = pricing.promptPer1M;
    const c = pricing.completionPer1M;
    if (p === 0 && c === 0) return { label: 'Бесплатно', isFree: true, isBudget: true };
    const fmt = (v) => {
      if (v === null || v === undefined || !Number.isFinite(v)) return '—';
      if (v === 0) return '$0';
      if (v < 0.01) return '$' + v.toFixed(4).replace(/0+$/, '').replace(/\.$/, '');
      if (v < 1) return '$' + v.toFixed(2).replace(/0+$/, '').replace(/\.$/, '');
      return '$' + v.toFixed(2);
    };
    return {
      label: `${fmt(p)} / ${fmt(c)} за 1M`,
      isFree: false,
      isBudget: p !== null && p !== undefined && p <= 0.5,
    };
  }
  if (String(id || '').endsWith(':free')) {
    return { label: 'Бесплатно', isFree: true, isBudget: true };
  }
  return null;
}

/**
 * Окно выбора AI-модели в стиле приложения: поиск, фильтры, контекст и цена за 1M токенов.
 */
function openAiModelPickerModal({ models = [], currentModel = '', title = 'Каталог AI-моделей', onSelect } = {}) {
  const overlay = document.createElement('div');
  overlay.className = 'overlay';
  overlay.setAttribute('role', 'dialog');
  overlay.setAttribute('aria-modal', 'true');
  overlay.setAttribute('aria-label', title);

  let filterMode = 'all';
  let query = '';
  let limit = 80;

  overlay.innerHTML = `
    <div class="overlay-panel ai-mp-panel">
      <div class="overlay-header">
        <h2>${icon('sparkles', 16)} ${esc(title)}</h2>
        <button type="button" class="icon-btn ai-mp-close" aria-label="Закрыть">${icon('close', 16)}</button>
      </div>
      <div class="overlay-body ai-mp-body">
        <div class="ai-mp-toolbar">
          <div class="ai-mp-search-wrap">
            <span class="ai-mp-search-ic">${icon('search', 15)}</span>
            <input type="search" id="ai-mp-search" placeholder="Поиск по названию, ID или описанию..." autocomplete="off" spellcheck="false"/>
          </div>
          <div class="filter-bar no-scrollbar ai-mp-filters">
            <button type="button" class="filter-chip active" data-mp-filter="all">Все (${models.length})</button>
            <button type="button" class="filter-chip" data-mp-filter="free">Бесплатные</button>
            <button type="button" class="filter-chip" data-mp-filter="budget">Бюджетные (≤ $0.50)</button>
            <button type="button" class="filter-chip" data-mp-filter="online">С поиском (:online / sonar)</button>
          </div>
          <div class="text-small text-muted" id="ai-mp-count"></div>
        </div>
        <div id="ai-mp-list" class="ai-mp-list"></div>
      </div>
    </div>
  `;

  document.body.appendChild(overlay);
  const close = () => {
    overlay.remove();
    untrackOverlay(overlay);
  };
  trackOverlay(overlay, { onClose: close });

  overlay.querySelector('.ai-mp-close')?.addEventListener('click', close);
  overlay.addEventListener('click', (e) => { if (e.target === overlay) close(); });

  const searchInput = overlay.querySelector('#ai-mp-search');
  const countEl = overlay.querySelector('#ai-mp-count');
  const listEl = overlay.querySelector('#ai-mp-list');

  const matchesFilter = (m) => {
    const price = formatModelPricing(m.pricing, m.id);
    if (filterMode === 'free') return Boolean(price?.isFree || m.tier === 'free');
    if (filterMode === 'budget') return Boolean(price?.isBudget || m.tier === 'free');
    if (filterMode === 'online') {
      const hay = `${m.id} ${m.name}`.toLowerCase();
      return hay.includes(':online') || hay.includes('sonar') || hay.includes('search');
    }
    return true;
  };

  const renderList = () => {
    const q = query.trim().toLowerCase();
    const filtered = models.filter((m) => {
      if (!matchesFilter(m)) return false;
      if (!q) return true;
      return (m.id || '').toLowerCase().includes(q)
        || (m.name || '').toLowerCase().includes(q)
        || (m.description || '').toLowerCase().includes(q);
    });

    const visible = filtered.slice(0, limit);
    if (countEl) {
      countEl.textContent = filtered.length === 0
        ? 'Ничего не найдено'
        : `Показано ${visible.length} из ${filtered.length} моделей (вход / выход за 1M токенов)`;
    }

    if (visible.length === 0) {
      listEl.innerHTML = '<div class="empty-state" style="padding:28px 12px"><div class="empty-title">Модели не найдены</div><div class="empty-text">Попробуйте изменить поисковый запрос или фильтр.</div></div>';
      return;
    }

    listEl.innerHTML = visible.map((m) => {
      const ctxLabel = formatModelContext(m.contextLength);
      const priceInfo = formatModelPricing(m.pricing, m.id);
      const isSelected = Boolean(currentModel && m.id === currentModel);
      const desc = m.description ? m.description.slice(0, 140) + (m.description.length > 140 ? '…' : '') : '';
      return `
        <div class="ai-model-card ${isSelected ? 'active' : ''}" data-model-id="${escAttr(m.id)}">
          <div class="ai-model-top">
            <div class="ai-model-titles">
              <div class="ai-model-name">${esc(m.name || m.id)}</div>
              <div class="ai-model-id">${esc(m.id)}</div>
            </div>
            ${isSelected ? '<span class="badge ai-model-selected-badge">Выбрана</span>' : ''}
          </div>
          <div class="ai-model-badges">
            ${ctxLabel ? `<span class="ai-model-badge ai-model-badge-ctx">Контекст: ${esc(ctxLabel)}</span>` : ''}
            ${priceInfo ? `<span class="ai-model-badge ${priceInfo.isFree ? 'ai-model-badge-free' : 'ai-model-badge-price'}">${esc(priceInfo.label)}</span>` : ''}
            ${m.tier ? `<span class="ai-model-badge">${esc(m.tier)}</span>` : ''}
          </div>
          ${desc ? `<div class="ai-model-desc">${esc(desc)}</div>` : ''}
        </div>
      `;
    }).join('') + (filtered.length > visible.length
      ? `<button type="button" id="ai-mp-more" class="btn-secondary mt-8">Показать ещё (${filtered.length - visible.length})</button>`
      : '');

    listEl.querySelectorAll('.ai-model-card').forEach((card) => {
      const pick = () => {
        const id = card.dataset.modelId || '';
        close();
        if (typeof onSelect === 'function') onSelect(id);
      };
      card.addEventListener('click', pick);
      makeCardKeyboardAccessible(card, { label: card.querySelector('.ai-model-name')?.textContent || card.dataset.modelId });
    });

    listEl.querySelector('#ai-mp-more')?.addEventListener('click', () => {
      limit += 80;
      renderList();
    });
  };

  overlay.querySelectorAll('[data-mp-filter]').forEach((btn) => {
    btn.addEventListener('click', () => {
      filterMode = btn.dataset.mpFilter || 'all';
      limit = 80;
      overlay.querySelectorAll('[data-mp-filter]').forEach((b) => b.classList.toggle('active', b === btn));
      renderList();
    });
  });

  searchInput?.addEventListener('input', () => {
    query = searchInput.value || '';
    limit = 80;
    renderList();
  });

  renderList();
  setTimeout(() => searchInput?.focus(), 40);
  return overlay;
}

let _tagsDetailsOpen = false;

function renderAiUsagePanelHtml(rawUsage) {
  const usage = normalizeAiUsageStats(rawUsage);
  const fmtInt = (n) => Math.round(Number(n) || 0).toLocaleString('ru-RU');
  const modelEntries = Object.entries(usage.byModel || {})
    .sort((a, b) => (b[1].costUsd - a[1].costUsd) || (b[1].requests - a[1].requests));
  return `
    <div class="ai-usage-card mt-12" id="set-ai-usage-panel">
      <div class="ai-usage-head">
        <span class="ai-usage-title">${icon('coin', 14)} Расход и статистика API</span>
        ${usage.requests > 0 ? `<button type="button" id="set-ai-usage-reset" class="btn-secondary btn-small" style="width:auto;padding:3px 9px;font-size:.74rem">Сбросить</button>` : ''}
      </div>
      <div class="ai-usage-grid">
        <div class="ai-usage-stat">
          <div class="ai-usage-val" id="set-ai-usage-req">${fmtInt(usage.requests)}</div>
          <div class="ai-usage-lbl">Запросов</div>
        </div>
        <div class="ai-usage-stat">
          <div class="ai-usage-val" id="set-ai-usage-tok">${fmtInt(usage.totalTokens)}</div>
          <div class="ai-usage-lbl">Токенов (${fmtInt(usage.promptTokens)} / ${fmtInt(usage.completionTokens)})</div>
        </div>
        <div class="ai-usage-stat">
          <div class="ai-usage-val is-cost" id="set-ai-usage-cost">${esc(formatAiCostUsd(usage.costUsd))}</div>
          <div class="ai-usage-lbl">Расход ($)</div>
        </div>
      </div>
      ${modelEntries.length > 0 ? `
        <details class="ai-usage-models mt-8">
          <summary class="text-small text-muted" style="cursor:pointer">Детализация по моделям (${modelEntries.length})</summary>
          <div class="ai-usage-models-list mt-8">
            ${modelEntries.map(([mId, m]) => `
              <div class="ai-usage-model-row">
                <span class="ai-usage-model-name">${esc(mId)}</span>
                <span class="ai-usage-model-meta">${fmtInt(m.requests)} запр. · ${fmtInt(m.totalTokens)} ток. · <strong>${esc(formatAiCostUsd(m.costUsd))}</strong></span>
              </div>
            `).join('')}
          </div>
        </details>
      ` : '<div class="form-hint mt-4">Счётчик автоматически учитывает все запросы к ИИ, токены и стоимость в $.</div>'}
    </div>
  `;
}

// Подписка на все запросы ИИ для автоматического учёта запросов, токенов и расхода ($)
onAiUsage((event) => {
  S.settings.aiUsage = accumulateAiUsage(S.settings.aiUsage, event);
  saveSettings(S.settings).catch(() => {});
  const host = document.getElementById('set-ai-usage-host');
  if (host) {
    host.innerHTML = renderAiUsagePanelHtml(S.settings.aiUsage);
    host.querySelector('#set-ai-usage-reset')?.addEventListener('click', handleResetAiUsage);
  }
});

async function handleResetAiUsage() {
  const ok = await showConfirm('Сбросить накопленную статистику запросов, токенов и расходов API?', { danger: true, okText: 'Сбросить' });
  if (!ok) return;
  S.settings.aiUsage = normalizeAiUsageStats({});
  await saveAppSettings();
  const host = document.getElementById('set-ai-usage-host');
  if (host) host.innerHTML = renderAiUsagePanelHtml(S.settings.aiUsage);
  showToast('↺ Статистика расходов API сброшена', 'info');
}

// ═══════════════════════════════════════════════
//  НАСТРОЙКИ (🆕 площадка через attachCustomSelect)
// ═══════════════════════════════════════════════
// Кеш списков AI-моделей по профилям (модульный — используется и в настройках, и в очистке кеша)
const _loadedModelsByProfile = new Map();

function renderSettingsTab() {
  const s = S.settings;
  const migratedAi = migrateAiSettings(s);
  const aiProfiles = Array.isArray(migratedAi.ai?.profiles) && migratedAi.ai.profiles.length > 0
    ? migratedAi.ai.profiles
    : [getActiveAiProfile(s)];
  const aiSettings = getActiveAiProfile(s);
  const aiCorsProxy = migratedAi.ai?.corsProxyUrl || '';
  const aiTasks = migratedAi.ai?.tasks || {};
  const customTasksCount = AI_TASK_DEFINITIONS.filter((t) => {
    const cfg = aiTasks[t.id];
    return cfg && (cfg.profileId || cfg.model || cfg.prompt);
  }).length;
  const mc = DOM.mainContent;
  mc.innerHTML = `
    <div class="settings-section">
      <h3>${icon('film', 15)} Режим бук-блогера</h3>
      <div class="toggle-row">
        <span class="toggle-label">Включить блогерские функции</span>
        <div class="toggle ${s.bloggerMode ? 'active' : ''}" id="set-blogger" role="switch" aria-checked="${!!s.bloggerMode}" tabindex="0"></div>
      </div>
    </div>
    <div class="settings-section">
      <h3>${icon('coin', 15)} Цена и валюта</h3>
      <div class="form-group">
        <label>Валюта по умолчанию</label>
        <select id="set-currency">
          ${Object.entries(CURRENCIES).map(([k, c]) => `<option value="${k}" ${s.defaultCurrency === k ? 'selected' : ''}>${c.symbol} ${c.name}</option>`).join('')}
        </select>
      </div>
      <div class="toggle-row"><span class="toggle-label">Показывать цену в карточках</span><div class="toggle ${s.showPriceInCards ? 'active' : ''}" id="set-price-cards" role="switch" tabindex="0"></div></div>
      <div class="toggle-row"><span class="toggle-label">Показывать цену на странице книги</span><div class="toggle ${s.showPriceInDetail ? 'active' : ''}" id="set-price-detail" role="switch" tabindex="0"></div></div>
      <div class="toggle-row"><span class="toggle-label">Показывать цену в статистике</span><div class="toggle ${s.showPriceInStats ? 'active' : ''}" id="set-price-stats" role="switch" tabindex="0"></div></div>
      <div class="hint mt-8" style="border-top:1px dashed var(--bg-input);padding-top:10px">🚀 ${icon('coin', 12)} Видимость цены продажи (статус «Продана»)</div>
      <div class="toggle-row"><span class="toggle-label">Показывать цену продажи в карточках</span><div class="toggle ${s.showSaleInCards ? 'active' : ''}" id="set-sale-cards" role="switch" tabindex="0"></div></div>
      <div class="toggle-row"><span class="toggle-label">Показывать цену продажи на странице книги</span><div class="toggle ${s.showSaleInDetail ? 'active' : ''}" id="set-sale-detail" role="switch" tabindex="0"></div></div>
      <div class="toggle-row"><span class="toggle-label">Показывать цену продажи в статистике</span><div class="toggle ${s.showSaleInStats ? 'active' : ''}" id="set-sale-stats" role="switch" tabindex="0"></div></div>
      <div class="hint mt-8">Курсы валют обновлены: ${s.ratesUpdated || 'никогда'} · 1 USD = ${s.exchangeRates.USD} ₽</div>
      <button id="set-rates-update" class="btn-secondary mt-8">${icon('refresh', 13)} Обновить курсы</button>
    </div>
    <div class="settings-section">
      <h3>${icon('tag', 15)} Теги и цвета</h3>
      <div class="flex gap-8 mb-12">
        <input type="text" id="set-tag-new" placeholder="Новый тег..." style="flex:1"/>
        <input type="color" id="set-tag-new-color" value="#e8a33d" style="width:44px;height:36px;padding:2px;border-radius:8px;cursor:pointer"/>
        <button id="set-tag-add" class="btn-secondary" style="width:auto;flex-shrink:0">＋</button>
      </div>
      <details id="set-tags-details" class="ai-tasks-details tags-saved-details" ${_tagsDetailsOpen ? 'open' : ''}>
        <summary>
          Сохранённые теги и цвета
          <span class="badge">${S.tags.length}</span>
        </summary>
        <div id="set-tags-list" class="mt-12">
          ${S.tags.map(t => `
            <div class="flex items-center gap-8 mb-8">
              <input type="color" data-tag-color="${esc(t.name)}" value="${sanitizeColor(t.color, '#e8a33d').replace('var(--accent)','#e8a33d')}" style="width:44px;height:36px;padding:2px;border-radius:8px;cursor:pointer"/>
              <span class="flex-1 text-small">${esc(t.name)}</span>
              <button data-tag-del="${esc(t.name)}" class="icon-btn" style="width:30px;height:30px;font-size:.8rem" aria-label="Удалить тег">${icon('trash', 13)}</button>
            </div>
          `).join('') || '<div class="text-small text-muted">Нет тегов. Добавьте первый выше или в форме книги.</div>'}
        </div>
      </details>
    </div>
    <div class="settings-section">
      <h3>${icon('link', 15)} Microlink API <span class="badge">превью ссылок</span></h3>
      <p class="hint">Автоматически подтягивает превью для опубликованного контента и извлекает данные книг по ссылкам на ЛитРес / Book24 / Ozon.<br/>Бесплатно: 25 запросов/день. Ключ не требуется.</p>
      <div class="form-group">
        <label>API-ключ (если есть Pro)</label>
        <input type="password" id="set-microlink-key" value="${esc(s.microlinkApiKey || '')}" placeholder="Ваш ключ Microlink Pro"/>
      </div>
      <button id="set-microlink-check" class="btn-secondary">Проверить доступность</button>
      <span id="set-microlink-status" class="status-text"></span>
      <div class="mt-8"><button id="set-microlink-clear" class="btn-secondary">Очистить кеш превью</button></div>
    </div>
    <div class="settings-section">
      <h3>${icon('sparkles', 15)} AI-провайдеры и агенты <span class="badge">OpenRouter · Gemini · Claude · xKiro</span></h3>
      <p class="hint">Можно подключить несколько провайдеров (профилей) и назначить разные модели и промпты для каждой функции ИИ. Ключи хранятся локально в IndexedDB и не попадают в экспорт.</p>
      <div class="form-group">
        <label>Активный профиль</label>
        <div class="flex gap-8" style="flex-wrap:wrap;align-items:center">
          <select id="set-ai-profile-select" style="flex:1;min-width:160px">
            ${aiProfiles.map((p) => `<option value="${escAttr(p.id)}" ${p.id === aiSettings.id ? 'selected' : ''}>${esc(p.name || p.provider || p.id)}</option>`).join('')}
          </select>
          <button type="button" id="set-ai-profile-add" class="btn-secondary" style="width:auto">＋ Профиль</button>
          <button type="button" id="set-ai-profile-del" class="btn-secondary" style="width:auto" ${aiProfiles.length <= 1 ? 'disabled' : ''}>Удалить</button>
        </div>
      </div>
      <div class="form-group">
        <label>Название профиля</label>
        <input type="text" id="set-ai-profile-name" value="${escAttr(aiSettings.name || '')}" placeholder="Например: OpenRouter" autocomplete="off"/>
      </div>
      <div class="form-group">
        <label>Провайдер</label>
        <select id="set-ai-provider">
          <option value="openrouter" ${aiSettings.provider === 'openrouter' ? 'selected' : ''}>OpenRouter</option>
          <option value="xkiro" ${aiSettings.provider === 'xkiro' ? 'selected' : ''}>xKiro</option>
          <option value="openai-compatible" ${aiSettings.provider === 'openai-compatible' ? 'selected' : ''}>OpenAI-compatible</option>
          <option value="anthropic" ${aiSettings.provider === 'anthropic' ? 'selected' : ''}>Anthropic (Claude)</option>
          <option value="gemini" ${aiSettings.provider === 'gemini' ? 'selected' : ''}>Google Gemini</option>
          <option value="ollama" ${aiSettings.provider === 'ollama' ? 'selected' : ''}>Ollama (локально)</option>
        </select>
      </div>
      <div class="form-group">
        <label>API-ключ <span class="badge" id="set-ai-key-badge">не нужен для Ollama</span></label>
        <input type="password" id="set-ai-key" value="${escAttr(aiSettings.apiKey || '')}" placeholder="API-ключ провайдера" autocomplete="off"/>
      </div>
      <div class="form-group">
        <label>Endpoint</label>
        <input type="url" id="set-ai-endpoint" value="${escAttr(aiSettings.endpoint === AI_BASE && aiSettings.provider === 'xkiro' ? '' : aiSettings.endpoint || '')}" placeholder="https://openrouter.ai/api/v1" autocomplete="off" spellcheck="false"/>
        <div class="form-hint" id="set-ai-endpoint-hint">Для OpenRouter используется https://openrouter.ai/api/v1.</div>
      </div>
      <div class="form-group">
        <label>Модель по умолчанию</label>
        <div class="flex gap-8" style="flex-wrap:wrap;align-items:center">
          <input type="text" id="set-ai-model-input" value="${escAttr(aiSettings.model || '')}" placeholder="Введите ID модели вручную" autocomplete="off" spellcheck="false" style="flex:1;min-width:160px"/>
          <button type="button" id="set-ai-browse" class="btn-secondary" style="width:auto">${icon('search', 14)} Каталог моделей</button>
        </div>
        <select id="set-ai-model" disabled><option value="">— загрузите список моделей или введите ID —</option></select>
      </div>
      <div class="form-group">
        <label>URL CORS-прокси (Cloudflare Worker) <span class="badge">для /fetch и /proxy</span></label>
        <input type="url" id="set-ai-cors-proxy" value="${escAttr(aiCorsProxy)}" placeholder="https://ваш-воркер.workers.dev" autocomplete="off" spellcheck="false"/>
        <div class="form-hint">Используется для загрузки страниц книжных сайтов (ЛитРес, Эксмо, АСТ и др.) и для проксирования любых AI-провайдеров без CORS.</div>
      </div>
      <label class="ai-proxy-check">
        <input type="checkbox" id="set-ai-use-proxy" ${aiSettings.useProxy ? 'checked' : ''}/>
        <span>Отправлять запросы этого профиля через CORS-прокси (/proxy)</span>
      </label>
      <div class="flex gap-8 mt-8" style="flex-wrap:wrap">
        <button id="set-ai-load" class="btn-secondary">Загрузить список моделей</button>
        <button id="set-ai-test" class="btn-secondary">Проверить подключение</button>
        <button id="set-ai-clear" class="btn-secondary">Очистить ключ</button>
      </div>
      <span id="set-ai-status" class="status-text"></span>
      <div id="set-ai-usage-host">${renderAiUsagePanelHtml(s.aiUsage)}</div>

      <details id="set-ai-tasks-details" class="ai-tasks-details mt-16">
        <summary>
          Сценарии ИИ: модели и промпты по функциям
          <span class="badge" id="set-ai-tasks-badge">${customTasksCount > 0 ? `настроено: ${customTasksCount}` : 'по умолчанию'}</span>
        </summary>
        <p class="hint mt-8">Для каждой функции можно назначить отдельного провайдера, модель и системный промпт. Пустое поле модели или профиля использует активный профиль по умолчанию.</p>
        <div id="set-ai-tasks-list" class="ai-tasks-list">
          ${AI_TASK_DEFINITIONS.map((task) => {
            const cfg = aiTasks[task.id] || {};
            const hasCustom = Boolean(cfg.profileId || cfg.model || cfg.prompt);
            return `
              <div class="ai-task-card" data-ai-task="${task.id}">
                <div class="ai-task-header">
                  <div>
                    <div class="ai-task-title">${esc(task.title)}</div>
                    <div class="ai-task-desc">${esc(task.desc)}</div>
                  </div>
                  <span class="badge ai-task-badge" data-ai-task-badge="${task.id}">${hasCustom ? 'свои настройки' : 'по умолчанию'}</span>
                </div>
                <div class="form-group mt-8">
                  <label>Профиль провайдера</label>
                  <select data-ai-task-profile="${task.id}">
                    <option value="">— Активный по умолчанию —</option>
                    ${aiProfiles.map((p) => `<option value="${escAttr(p.id)}" ${cfg.profileId === p.id ? 'selected' : ''}>${esc(p.name || p.provider || p.id)}</option>`).join('')}
                  </select>
                </div>
                <div class="form-group">
                  <label>Модель для этой функции</label>
                  <div class="flex gap-8" style="flex-wrap:wrap;align-items:center">
                    <input type="text" data-ai-task-model="${task.id}" value="${escAttr(cfg.model || '')}" placeholder="Модель профиля по умолчанию" autocomplete="off" spellcheck="false" style="flex:1;min-width:150px"/>
                    <button type="button" class="btn-secondary btn-small" data-ai-task-browse="${task.id}" style="width:auto">${icon('search', 13)} Каталог</button>
                  </div>
                  <select data-ai-task-model-select="${task.id}" disabled><option value="">— выберите из загруженных моделей —</option></select>
                </div>
                <div class="form-group">
                  <div class="ai-task-prompt-head">
                    <label>Системный промпт</label>
                    <button type="button" class="btn-secondary btn-small" data-ai-task-reset="${task.id}" style="width:auto;padding:3px 8px;font-size:.75rem">Сбросить</button>
                  </div>
                  <textarea rows="3" class="ai-task-prompt" data-ai-task-prompt="${task.id}">${esc(cfg.prompt || task.defaultPrompt)}</textarea>
                </div>
              </div>
            `;
          }).join('')}
        </div>
      </details>
    </div>
    <div class="settings-section">
      <h3>${icon('bookClosed', 15)} ЛитРес API <span class="badge">опционально</span></h3>
      <p class="hint">Улучшает поиск российских книг. Ключи задаются здесь и хранятся локально.</p>
      <details>
        <summary>Catalit API (поиск по ISBN и названию)</summary>
        <div class="form-group mt-8"><label>App ID</label><input type="text" id="set-lr-appid" value="${esc(s.lrAppId || '')}" placeholder="Ваш App ID"/></div>
        <div class="form-group"><label>Secret Key</label><input type="password" id="set-lr-secret" value="${esc(s.lrSecret || '')}" placeholder="Ваш Secret Key"/></div>
      </details>
      <details>
        <summary>Partner API (расширенные метаданные)</summary>
        <div class="form-group mt-8"><label>Partner ID</label><input type="text" id="set-lr-pid" value="${esc(s.lrPartnerId || '')}"/></div>
        <div class="form-group"><label>Secret Key</label><input type="password" id="set-lr-psecret" value="${esc(s.lrPartnerSecret || '')}"/></div>
      </details>
      <button id="set-lr-test" class="btn-secondary mt-8">Проверить подключение</button>
      <span id="set-lr-status" class="status-text"></span>
    </div>
    <div class="settings-section">
      <h3>${icon('camera', 15)} Распознавание цитат (OCR)</h3>
      <p class="hint">Полный оффлайн. Файлы Tesseract.js должны лежать в корне проекта.</p>
      <button id="set-ocr-check" class="btn-secondary">Проверить файлы OCR</button>
      <button id="set-ocr-prepare" class="btn-secondary">Подготовить OCR офлайн</button>
      <span id="set-ocr-status" class="status-text"></span>
    </div>
    <div class="settings-section">
      <h3>${icon('smartphone', 15)} Площадки</h3>
      <div class="form-group"><label>Площадка по умолчанию</label>
        <select id="set-platform">
          <option value="youtube" ${s.defaultPlatform === 'youtube' ? 'selected' : ''}>YouTube</option>
          <option value="tiktok" ${s.defaultPlatform === 'tiktok' ? 'selected' : ''}>TikTok</option>
          <option value="telegram" ${s.defaultPlatform === 'telegram' ? 'selected' : ''}>Telegram</option>
          <option value="vk" ${s.defaultPlatform === 'vk' ? 'selected' : ''}>VK</option>
          <option value="dzen" ${s.defaultPlatform === 'dzen' ? 'selected' : ''}>Дзен</option>
          <option value="instagram" ${s.defaultPlatform === 'instagram' ? 'selected' : ''}>Instagram</option>
          <option value="pinterest" ${s.defaultPlatform === 'pinterest' ? 'selected' : ''}>Pinterest</option>
          <option value="threads" ${s.defaultPlatform === 'threads' ? 'selected' : ''}>Threads</option>
        </select>
      </div>
    </div>
    ${renderShelvesSettingsMarkup(s)}
    <div class="settings-section">
      <h3>${icon('sparkles', 15)} Эффекты</h3>
      <div class="toggle-row"><span class="toggle-label">Конфетти</span><div class="toggle ${s.confetti ? 'active' : ''}" id="set-confetti" role="switch" tabindex="0"></div></div>
      <div class="toggle-row"><span class="toggle-label">Звуки</span><div class="toggle ${s.sound ? 'active' : ''}" id="set-sound" role="switch" tabindex="0"></div></div>
    </div>
    <div class="settings-section">
      <h3>${icon('download', 15)} Данные</h3>
      <div class="btn-group">
        <button id="set-export" class="btn-secondary">Экспорт</button>
        <button id="set-import" class="btn-secondary">Импорт (синхронизация)</button>
      </div>
      <input type="file" id="set-import-file" accept=".json" class="hidden"/>
      <div class="btn-group mt-8">
        <button id="set-cache-manager" class="btn-secondary">${icon('trash', 14)} Выборочная очистка кеша</button>
      </div>
      <div class="btn-group"><button id="set-clear" class="btn-danger">Очистить всё</button></div>
      <div class="hint mt-8">Размер базы: <span id="set-dbsize">...</span></div>
      <div id="set-storage-status" class="storage-status-box mt-8"></div>
      <div class="hint mt-4" id="set-last-backup"></div>
    </div>
    <div class="settings-section">
      <h3>${icon('gear', 15)} О приложении</h3>
      <p class="hint">Book Tracker Pro v3.9.17 · Трекер книг для бук-блогера · Работает оффлайн</p>
    </div>
  `;

  const bind = (id, fn) => mc.querySelector(id)?.addEventListener('click', fn);
  const bindToggle = (id, key) => {
    const el = mc.querySelector(id);
    if (!el) return;
    const fn = function() {
      this.classList.toggle('active');
      this.setAttribute('aria-checked', this.classList.contains('active'));
      S.settings[key] = this.classList.contains('active');
      saveAppSettings();
    };
    el.addEventListener('click', fn);
    el.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); fn.call(el); }
    });
  };
  bindToggle('#set-blogger', 'bloggerMode');
  bindToggle('#set-price-cards', 'showPriceInCards');
  bindToggle('#set-price-detail', 'showPriceInDetail');
  bindToggle('#set-price-stats', 'showPriceInStats');
  bindToggle('#set-sale-cards', 'showSaleInCards');
  bindToggle('#set-sale-detail', 'showSaleInDetail');
  bindToggle('#set-sale-stats', 'showSaleInStats');
  bindToggle('#set-confetti', 'confetti');
  bindToggle('#set-sound', 'sound');

  mc.querySelector('#set-currency')?.addEventListener('change', function() {
    S.settings.defaultCurrency = this.value; saveAppSettings();
  });

  // 🆕 v3.8.5: площадка через attachCustomSelect с brand-иконками
  const platformSel = mc.querySelector('#set-platform');
  const platformRenderer = (opt) => `<span style="display:flex;align-items:center;gap:8px">${platformIcon(opt.value, 14)} ${esc(opt.textContent)}</span>`;
  attachCustomSelect(platformSel, { renderOption: platformRenderer, renderTrigger: platformRenderer });
  platformSel?.addEventListener('change', function() {
    S.settings.defaultPlatform = this.value; saveAppSettings();
  });

  bind('#set-rates-update', async () => {
    const status = mc.querySelector('#set-rates-update');
    status.textContent = '⏳ Обновляю...';
    try {
      const r = await fetch('https://open.er-api.com/v6/latest/RUB');
      const data = await r.json();
      if (data.rates) {
        S.settings.exchangeRates = {
          USD: +(1 / data.rates.USD).toFixed(2), EUR: +(1 / data.rates.EUR).toFixed(2),
          KZT: +(1 / data.rates.KZT).toFixed(3), UAH: +(1 / data.rates.UAH).toFixed(2),
          GBP: +(1 / data.rates.GBP).toFixed(2),
        };
        S.settings.ratesUpdated = new Date().toLocaleDateString('ru-RU');
        await saveAppSettings();
        showToast('✅ Курсы обновлены', 'success');
        renderSettingsTab();
      }
    } catch {
      status.textContent = 'Обновить курсы';
      showToast('❌ Нет интернета', 'error');
    }
  });

  mc.querySelector('#set-tags-details')?.addEventListener('toggle', function() {
    _tagsDetailsOpen = this.open;
  });
  bind('#set-ai-usage-reset', handleResetAiUsage);

  bind('#set-tag-add', async () => {
    const name = mc.querySelector('#set-tag-new').value.trim();
    const color = mc.querySelector('#set-tag-new-color').value;
    if (!name) { showToast('⚠️ Введите название тега', 'error'); return; }
    if (S.tags.find(t => t.name.toLowerCase() === name.toLowerCase())) { showToast('⚠️ Такой тег уже есть', 'error'); return; }
    // 🆕 P1-5: success toast только после успешной записи
    try {
      await putTag({ name, color });
      S.tags = await loadTags();
    } catch (err) {
      console.error('[DB] add tag error:', err);
      showToast('❌ Не удалось добавить тег: ошибка базы данных', 'error');
      return;
    }
    renderSettingsTab();
    showToast(`✅ Тег «${name}» добавлен`, 'success');
  });
  mc.querySelectorAll('[data-tag-color]').forEach(inp => {
    inp.addEventListener('change', async () => {
      const tag = S.tags.find(t => t.name === inp.dataset.tagColor);
      if (!tag) return;
      tag.color = inp.value;
      try {
        await putTag(tag);
        S.tags = await loadTags();
      } catch (err) {
        console.error('[DB] tag color error:', err);
        showToast('❌ Не удалось сохранить цвет тега: ошибка базы данных', 'error');
      }
    });
  });
  mc.querySelectorAll('[data-tag-del]').forEach(btn => {
    btn.addEventListener('click', async () => {
      const ok = await showConfirm(`Удалить тег «${btn.dataset.tagDel}»?`, { danger: true, okText: 'Удалить' });
      if (ok) {
        try {
          await delTag(btn.dataset.tagDel);
          S.tags = await loadTags();
        } catch (err) {
          console.error('[DB] delete tag error:', err);
          showToast('❌ Не удалось удалить тег: ошибка базы данных', 'error');
          return;
        }
        renderSettingsTab();
      }
    });
  });

  const mlKey = mc.querySelector('#set-microlink-key');
  mlKey?.addEventListener('change', function() {
    S.settings.microlinkApiKey = this.value.trim();
    setMicrolinkApiKey(S.settings.microlinkApiKey);
    saveAppSettings();
  });
  bind('#set-microlink-check', async () => {
    const status = mc.querySelector('#set-microlink-status');
    status.textContent = '⏳ Проверяю...';
    const r = await checkMicrolinkStatus(S.settings.microlinkApiKey);
    status.textContent = r.ok ? `✅ Работает · осталось ~${r.remaining} запросов` : `❌ ${r.error || 'Недоступен'}`;
  });
  bind('#set-microlink-clear', async () => {
    await clearPreviewCache();
    showToast('🗑️ Кеш превью очищен', 'info');
  });

  // ── Provider-agnostic AI settings & per-task routing ──────────────────
  const activeAi = getActiveAiProfile(S.settings);
  const aiProfileSelect = mc.querySelector('#set-ai-profile-select');
  const aiProfileName = mc.querySelector('#set-ai-profile-name');
  const aiProvider = mc.querySelector('#set-ai-provider');
  const aiKey = mc.querySelector('#set-ai-key');
  const aiEndpoint = mc.querySelector('#set-ai-endpoint');
  const aiModelInput = mc.querySelector('#set-ai-model-input');
  const aiModelSelect = mc.querySelector('#set-ai-model');
  const aiCorsProxyInput = mc.querySelector('#set-ai-cors-proxy');
  const aiUseProxyCheck = mc.querySelector('#set-ai-use-proxy');
  const aiStatus = () => mc.querySelector('#set-ai-status');

  if (aiProvider) aiProvider.value = activeAi.provider;
  if (aiKey) aiKey.value = activeAi.apiKey;
  if (aiEndpoint) aiEndpoint.value = activeAi.endpoint === AI_BASE && activeAi.provider === 'xkiro' ? '' : activeAi.endpoint;
  if (aiModelInput) aiModelInput.value = activeAi.model;

  const currentProvider = () => aiProvider?.value || 'openrouter';
  const providerNames = {
    openrouter: 'OpenRouter',
    xkiro: 'xKiro',
    'openai-compatible': 'OpenAI-compatible',
    ollama: 'Ollama',
    anthropic: 'Anthropic',
    gemini: 'Google Gemini',
  };
  const providerDefaultEndpoint = (provider) =>
    AI_PROVIDER_DEFAULT_ENDPOINTS?.[provider] || (provider === 'ollama' ? 'http://localhost:11434' : '');

  const populateTaskModelDropdowns = () => {
    const curProfiles = Array.isArray(S.settings.ai?.profiles) ? S.settings.ai.profiles : [];
    const activeId = S.settings.ai?.activeProfileId || curProfiles[0]?.id || 'default';
    AI_TASK_DEFINITIONS.forEach((task) => {
      const sel = mc.querySelector(`[data-ai-task-model-select="${task.id}"]`);
      const inp = mc.querySelector(`[data-ai-task-model="${task.id}"]`);
      const profSel = mc.querySelector(`[data-ai-task-profile="${task.id}"]`);
      if (!sel || !inp) return;
      const pid = (profSel?.value || '').trim() || activeId;
      const models = _loadedModelsByProfile.get(pid) || [];
      if (models.length === 0) {
        sel.disabled = true;
        sel.innerHTML = '<option value="">— загрузите модели выбранного профиля —</option>';
        return;
      }
      sel.disabled = false;
      sel.innerHTML = '<option value="">— модель профиля по умолчанию —</option>' + models.map((m) =>
        `<option value="${escAttr(m.id)}">${esc(m.id)}${m.tier ? ' · ' + esc(m.tier) : ''}</option>`
      ).join('');
      if (inp.value && models.some((m) => m.id === inp.value)) sel.value = inp.value;
    });
  };

  const setProfile = (changes = {}) => {
    const provider = currentProvider();
    const existing = getActiveAiProfile(S.settings);
    const corsProxyUrl = aiCorsProxyInput?.value.trim().replace(/\/+$/, '') || '';
    const profile = {
      ...existing,
      id: existing.id || 'default',
      name: aiProfileName?.value.trim() || providerNames[provider] || provider || 'AI',
      provider,
      apiKey: aiKey?.value.trim() || '',
      endpoint: aiEndpoint?.value.trim().replace(/\/+$/, '') || undefined,
      model: aiModelInput?.value.trim() || '',
      useProxy: Boolean(aiUseProxyCheck?.checked),
      proxyUrl: corsProxyUrl || undefined,
      ...changes,
    };
    const profiles = Array.isArray(S.settings.ai?.profiles) ? [...S.settings.ai.profiles] : [];
    const index = profiles.findIndex((item) => item?.id === profile.id);
    if (index >= 0) profiles[index] = profile;
    else profiles.push(profile);
    S.settings.ai = {
      ...(S.settings.ai || {}),
      activeProfileId: profile.id,
      corsProxyUrl,
      profiles,
    };
    if (provider === 'xkiro') {
      S.settings.xkiroApiKey = profile.apiKey;
      S.settings.xkiroModel = profile.model;
      S.settings.xkiroBaseUrl = profile.endpoint === AI_BASE ? '' : profile.endpoint;
    }
    return profile;
  };

  const updateAiHints = () => {
    const provider = currentProvider();
    const isOllama = provider === 'ollama';
    if (mc.querySelector('#set-ai-key-badge')) mc.querySelector('#set-ai-key-badge').textContent = isOllama ? 'не нужен для Ollama' : 'хранится локально';
    if (aiKey) { aiKey.disabled = isOllama; aiKey.placeholder = isOllama ? 'Для Ollama ключ не нужен' : 'API-ключ провайдера'; }
    if (aiEndpoint) aiEndpoint.placeholder = provider === 'openrouter' ? 'https://openrouter.ai/api/v1'
      : provider === 'xkiro' ? 'https://api.xkiro.com или URL прокси'
        : provider === 'ollama' ? 'http://localhost:11434'
          : provider === 'anthropic' ? 'https://api.anthropic.com'
            : provider === 'gemini' ? 'https://generativelanguage.googleapis.com'
              : 'https://api.example.com';
    const hint = mc.querySelector('#set-ai-endpoint-hint');
    if (hint) hint.textContent = provider === 'openrouter'
      ? 'OpenRouter работает напрямую или через ваш CORS-прокси. Поддерживает веб-поиск и сотни моделей.'
      : provider === 'xkiro'
        ? 'Для xKiro из браузера обычно нужен CORS-прокси. Пустой endpoint использует api.xkiro.com.'
        : isOllama ? 'Ollama работает локально на этом устройстве. На мобильном устройстве endpoint может быть недоступен.'
          : provider === 'anthropic' ? 'Пустой endpoint использует api.anthropic.com (или включите CORS-прокси).'
            : provider === 'gemini' ? 'Пустой endpoint использует generativelanguage.googleapis.com. Ключ передаётся заголовком.'
              : 'Endpoint должен поддерживать OpenAI-compatible /v1/models и /v1/chat/completions.';
    if (aiUseProxyCheck) aiUseProxyCheck.disabled = isOllama;
  };
  updateAiHints();

  const loadAiModels = async () => {
    const status = aiStatus();
    const provider = currentProvider();
    const profile = setProfile();
    if (!profile.apiKey && provider !== 'ollama') { status.textContent = '⚠️ Сначала введите API-ключ'; return; }
    status.textContent = '⏳ Загружаю модели...';
    aiModelSelect.disabled = true;
    aiModelSelect.innerHTML = '<option value="">— загрузка —</option>';
    try {
      const models = await getAiClient(profile).listModels();
      if (models.length === 0) {
        status.textContent = '⚠️ Провайдер не вернул моделей — введите ID вручную';
        aiModelSelect.innerHTML = '<option value="">— модели не найдены —</option>';
        return;
      }
      _loadedModelsByProfile.set(profile.id, models);
      aiModelSelect.disabled = false;
      aiModelSelect.innerHTML = '<option value="">— выберите модель —</option>' + models.map((m) =>
        `<option value="${escAttr(m.id)}">${esc(m.id)}${m.tier ? ' · ' + esc(m.tier) : ''}${m.description ? ' — ' + esc(m.description.slice(0, 60)) : ''}</option>`
      ).join('');
      if (profile.model && models.some((model) => model.id === profile.model)) aiModelSelect.value = profile.model;
      populateTaskModelDropdowns();
      status.textContent = `✅ Доступно моделей: ${models.length}`;
    } catch (error) {
      aiModelSelect.innerHTML = '<option value="">— список недоступен —</option>';
      status.textContent = `❌ ${error instanceof AiApiError ? error.message : 'Ошибка сети'}`;
    }
  };

  aiProfileSelect?.addEventListener('change', async () => {
    const nextId = aiProfileSelect.value;
    S.settings.ai = { ...(S.settings.ai || {}), activeProfileId: nextId };
    await saveAppSettings();
    renderSettingsTab();
  });
  bind('#set-ai-profile-add', async () => {
    const profiles = Array.isArray(S.settings.ai?.profiles) ? [...S.settings.ai.profiles] : [getActiveAiProfile(S.settings)];
    const newId = 'ai_' + Date.now().toString(36);
    profiles.push({
      id: newId,
      name: `Профиль ${profiles.length + 1}`,
      provider: 'openrouter',
      endpoint: AI_PROVIDER_DEFAULT_ENDPOINTS.openrouter,
      apiKey: '',
      model: '',
      useProxy: false,
    });
    S.settings.ai = { ...(S.settings.ai || {}), activeProfileId: newId, profiles };
    await saveAppSettings();
    renderSettingsTab();
  });
  bind('#set-ai-profile-del', async () => {
    const profiles = Array.isArray(S.settings.ai?.profiles) ? [...S.settings.ai.profiles] : [];
    if (profiles.length <= 1) return;
    const curId = S.settings.ai?.activeProfileId;
    const nextProfiles = profiles.filter((p) => p.id !== curId);
    const nextTasks = { ...(S.settings.ai?.tasks || {}) };
    for (const k of Object.keys(nextTasks)) {
      if (nextTasks[k]?.profileId === curId) nextTasks[k] = { ...nextTasks[k], profileId: '' };
    }
    S.settings.ai = { ...(S.settings.ai || {}), activeProfileId: nextProfiles[0].id, profiles: nextProfiles, tasks: nextTasks };
    await saveAppSettings();
    renderSettingsTab();
  });

  aiProvider?.addEventListener('change', async () => {
    const provider = currentProvider();
    const knownDefaults = new Set([
      '', AI_BASE, 'https://openrouter.ai/api/v1', 'http://localhost:11434',
      'https://api.anthropic.com', 'https://generativelanguage.googleapis.com',
    ]);
    const current = aiEndpoint?.value.trim().replace(/\/+$/, '') || '';
    if (aiEndpoint && knownDefaults.has(current)) {
      const next = providerDefaultEndpoint(provider);
      aiEndpoint.value = next && next !== AI_BASE ? next : '';
    }
    if (aiProfileName && Object.values(providerNames).includes(aiProfileName.value.trim())) {
      aiProfileName.value = providerNames[provider] || provider;
    }
    setProfile();
    updateAiHints();
    await saveAppSettings();
  });
  aiProfileName?.addEventListener('change', async () => { setProfile(); await saveAppSettings(); renderSettingsTab(); });
  aiKey?.addEventListener('change', async () => { setProfile(); await saveAppSettings(); });
  aiEndpoint?.addEventListener('change', async () => { setProfile(); await saveAppSettings(); });
  aiCorsProxyInput?.addEventListener('change', async () => { setProfile(); await saveAppSettings(); });
  aiUseProxyCheck?.addEventListener('change', async () => { setProfile(); await saveAppSettings(); });
  aiModelInput?.addEventListener('change', async () => { setProfile(); await saveAppSettings(); });
  aiModelSelect?.addEventListener('change', async () => {
    if (aiModelSelect.value) aiModelInput.value = aiModelSelect.value;
    setProfile();
    await saveAppSettings();
  });
  const ensureModelsForProfile = async (profileObj) => {
    if (_loadedModelsByProfile.has(profileObj.id)) {
      return _loadedModelsByProfile.get(profileObj.id);
    }
    const models = await getAiClient(profileObj).listModels();
    _loadedModelsByProfile.set(profileObj.id, models);
    return models;
  };

  bind('#set-ai-load', loadAiModels);
  bind('#set-ai-browse', async () => {
    const profile = setProfile();
    const status = aiStatus();
    if (!profile.apiKey && profile.provider !== 'ollama') {
      if (status) status.textContent = '⚠️ Сначала введите API-ключ';
      showToast('⚠️ Сначала введите API-ключ провайдера', 'error');
      return;
    }
    try {
      if (!_loadedModelsByProfile.has(profile.id) && status) status.textContent = '⏳ Загружаю каталог моделей...';
      const models = await ensureModelsForProfile(profile);
      if (models.length === 0) {
        if (status) status.textContent = '⚠️ Провайдер не вернул моделей';
        showToast('⚠️ Провайдер не вернул список моделей', 'error');
        return;
      }
      if (status) status.textContent = `✅ Доступно моделей: ${models.length}`;
      openAiModelPickerModal({
        models,
        currentModel: aiModelInput?.value.trim() || '',
        title: `Модели: ${profile.name || profile.provider}`,
        onSelect: async (modelId) => {
          if (aiModelInput) aiModelInput.value = modelId;
          if (aiModelSelect && models.some((m) => m.id === modelId)) aiModelSelect.value = modelId;
          setProfile({ model: modelId });
          await saveAppSettings();
          showToast(`✅ Выбрана модель: ${modelId}`, 'success');
        },
      });
    } catch (error) {
      if (status) status.textContent = `❌ ${error instanceof AiApiError ? error.message : 'Ошибка загрузки моделей'}`;
      showToast(`❌ ${error instanceof AiApiError ? error.message : 'Ошибка загрузки моделей'}`, 'error');
    }
  });
  bind('#set-ai-test', async () => {
    const status = aiStatus();
    const profile = setProfile();
    status.textContent = '⏳ Проверяю подключение...';
    try {
      const client = getAiClient(profile);
      if (client.capabilities.models) await client.listModels();
      else await client.complete({ messages: [{ role: 'user', content: 'Ответь одним словом: OK' }] });
      status.textContent = '✅ Подключение работает';
    } catch (error) {
      status.textContent = `❌ ${error instanceof AiApiError ? error.message : 'Ошибка подключения'}`;
    }
  });
  bind('#set-ai-clear', async () => {
    aiKey.value = '';
    setProfile({ apiKey: '' });
    await saveAppSettings();
    aiStatus().textContent = '🗑️ Ключ удалён';
    showToast('🗑️ AI-ключ удалён', 'info');
  });

  // ── Per-task AI models & prompts ─────────────────────────────────────
  const updateTaskBadges = () => {
    const tasks = S.settings.ai?.tasks || {};
    let count = 0;
    AI_TASK_DEFINITIONS.forEach((t) => {
      const cfg = tasks[t.id] || {};
      const custom = Boolean(cfg.profileId || cfg.model || cfg.prompt);
      if (custom) count++;
      const badge = mc.querySelector(`[data-ai-task-badge="${t.id}"]`);
      if (badge) badge.textContent = custom ? 'свои настройки' : 'по умолчанию';
    });
    const summaryBadge = mc.querySelector('#set-ai-tasks-badge');
    if (summaryBadge) summaryBadge.textContent = count > 0 ? `настроено: ${count}` : 'по умолчанию';
  };
  const saveTaskField = async (taskId, patch) => {
    const prev = S.settings.ai?.tasks?.[taskId] || {};
    const next = { ...prev, ...patch };
    const nextTasks = { ...(S.settings.ai?.tasks || {}), [taskId]: next };
    S.settings.ai = { ...(S.settings.ai || {}), tasks: nextTasks };
    updateTaskBadges();
    await saveAppSettings();
  };
  AI_TASK_DEFINITIONS.forEach((task) => {
    const profSel = mc.querySelector(`[data-ai-task-profile="${task.id}"]`);
    const modelInp = mc.querySelector(`[data-ai-task-model="${task.id}"]`);
    const modelSel = mc.querySelector(`[data-ai-task-model-select="${task.id}"]`);
    const browseBtn = mc.querySelector(`[data-ai-task-browse="${task.id}"]`);
    const promptEl = mc.querySelector(`[data-ai-task-prompt="${task.id}"]`);
    const resetBtn = mc.querySelector(`[data-ai-task-reset="${task.id}"]`);

    profSel?.addEventListener('change', async () => {
      await saveTaskField(task.id, { profileId: profSel.value });
      populateTaskModelDropdowns();
      const pid = profSel.value || S.settings.ai?.activeProfileId;
      if (pid && !_loadedModelsByProfile.has(pid)) {
        const prof = (S.settings.ai?.profiles || []).find((p) => p.id === pid);
        if (prof && (prof.apiKey || prof.provider === 'ollama')) {
          try {
            const list = await getAiClient(prof).listModels();
            if (list.length) { _loadedModelsByProfile.set(pid, list); populateTaskModelDropdowns(); }
          } catch { /* ignore */ }
        }
      }
    });
    modelInp?.addEventListener('change', async () => {
      await saveTaskField(task.id, { model: modelInp.value.trim() });
    });
    modelSel?.addEventListener('change', async () => {
      if (modelSel.value && modelInp) modelInp.value = modelSel.value;
      await saveTaskField(task.id, { model: modelInp ? modelInp.value.trim() : modelSel.value });
    });
    promptEl?.addEventListener('change', async () => {
      const val = promptEl.value.trim();
      await saveTaskField(task.id, { prompt: val === task.defaultPrompt ? '' : val });
    });
    browseBtn?.addEventListener('click', async () => {
      const pid = profSel?.value || S.settings.ai?.activeProfileId;
      const curProfiles = Array.isArray(S.settings.ai?.profiles) ? S.settings.ai.profiles : [];
      const rawProf = curProfiles.find((p) => p.id === pid) || setProfile();
      const targetProf = { ...rawProf, proxyUrl: rawProf.proxyUrl || S.settings.ai?.corsProxyUrl || '' };
      if (!targetProf.apiKey && targetProf.provider !== 'ollama') {
        showToast('⚠️ У выбранного профиля не задан API-ключ', 'error');
        return;
      }
      browseBtn.disabled = true;
      try {
        const models = await ensureModelsForProfile(targetProf);
        populateTaskModelDropdowns();
        if (models.length === 0) {
          showToast('⚠️ Провайдер не вернул список моделей', 'error');
          return;
        }
        openAiModelPickerModal({
          models,
          currentModel: modelInp?.value.trim() || '',
          title: `Модель: ${task.title}`,
          onSelect: async (modelId) => {
            if (modelInp) modelInp.value = modelId;
            if (modelSel && models.some((m) => m.id === modelId)) modelSel.value = modelId;
            await saveTaskField(task.id, { model: modelId });
            showToast(`✅ Для «${task.title}» выбрана ${modelId}`, 'success');
          },
        });
      } catch (error) {
        showToast(`❌ ${error instanceof AiApiError ? error.message : 'Ошибка загрузки моделей'}`, 'error');
      } finally {
        browseBtn.disabled = false;
      }
    });
    resetBtn?.addEventListener('click', async () => {
      if (promptEl) promptEl.value = task.defaultPrompt;
      await saveTaskField(task.id, { prompt: '' });
      showToast('↺ Промпт сброшен к стандартному', 'info');
    });
  });

  // Автозагрузка моделей для уже настроенного профиля. Ollama может работать без ключа.
  if (activeAi.apiKey || activeAi.provider === 'ollama') loadAiModels();

  bind('#set-lr-test', async () => {
    const appId = mc.querySelector('#set-lr-appid').value.trim();
    const secret = mc.querySelector('#set-lr-secret').value.trim();
    const status = mc.querySelector('#set-lr-status');
    if (!appId || !secret) { status.textContent = '⚠️ Заполните оба поля'; return; }
    status.textContent = '⏳ Проверяю...';
    try {
      const results = await searchBooks('Пушкин', { appId, secretKey: secret });
      status.textContent = results.length > 0 ? `✅ Найдено: «${results[0].title}»` : '⚠️ Нет результатов';
    } catch { status.textContent = '❌ Ошибка'; }
  });

  bindShelvesSettingsEvents(mc, S.books, S.collections, S.settings, {
    onUpdateConfig: async (nextCfg) => {
      S.settings.shelves = ensureShelvesConfig(nextCfg);
      await saveAppSettings();
      renderSettingsTab();
    },
  });

  bind('#set-ocr-check', async () => {
    const status = mc.querySelector('#set-ocr-status');
    status.textContent = '⏳ Проверяю...';
    const r = await checkOcrSupport();
    status.textContent = r.ok ? '✅ Файлы OCR на месте' : '❌ ' + r.error;
  });

  // 🆕 P1-13: преднамеренная подготовка OCR для полного offline.
  // Раньше тяжёлые OCR-ресурсы кешировались SW только после первого
  // онлайн-OCR-запроса → установленная PWA без сети не распознавала текст.
  bind('#set-ocr-prepare', async () => {
    const status = mc.querySelector('#set-ocr-status');
    const fmt = (mb) => mb >= 1024 ? `${(mb / 1024).toFixed(1)} ГБ` : `${mb} МБ`;
    status.textContent = '⏳ Подготавливаю OCR для оффлайна...';
    const r = await prepareOcrOffline({
      onProgress: (p) => {
        status.textContent = `⏳ Подготавливаю OCR для оффлайна… ${p.current}/${p.total} (~${fmt(Math.round((p.sizeBytes || 0) / 1048576))})`;
      },
    });
    if (r.ok) {
      const ready = await isOcrReadyOffline();
      status.textContent = ready.ok
        ? `✅ OCR готов для оффлайна (${fmt(Math.round((r.sizeBytes || 0) / 1048576))})`
        : '❌ Кеш неполный';
    } else {
      status.textContent = '❌ ' + r.error;
    }
  });

  const renderStorageStatus = () => {
    const box = mc.querySelector('#set-storage-status');
    const lastEl = mc.querySelector('#set-last-backup');
    if (lastEl) {
      let lastMs = 0;
      try { lastMs = Number(localStorage.getItem(LS_LAST_EXPORT)) || 0; } catch { /* ignore */ }
      lastEl.textContent = lastMs
        ? `Последняя резервная копия: ${new Date(lastMs).toLocaleDateString('ru-RU')}`
        : 'Резервная копия ещё не сохранялась';
    }
    if (!box) return;
    const st = S.storageStatus;
    if (!st || !st.supported) {
      box.className = 'storage-status-box mt-8 is-warn';
      box.innerHTML = '<span>⚠️ Браузер не поддерживает блокировку автоочистки. Регулярно делайте «Экспорт»!</span>';
      return;
    }
    if (st.persisted) {
      const usageStr = st.quota > 0 ? ` · занято ${formatCacheBytes(st.usage)} из ${formatCacheBytes(st.quota)}` : '';
      box.className = 'storage-status-box mt-8 is-ok';
      box.innerHTML = `<span>🛡️ Хранилище защищено от автоочистки браузером${usageStr}</span>`;
    } else {
      box.className = 'storage-status-box mt-8 is-warn';
      box.innerHTML = `
        <span>⚠️ Хранилище не защищено браузером — при нехватке памяти система может очистить данные. Установите приложение на главный экран и делайте «Экспорт».</span>
        <button type="button" id="set-storage-persist" class="btn-secondary btn-small" style="width:auto;margin-top:6px">Запросить защиту</button>
      `;
      box.querySelector('#set-storage-persist')?.addEventListener('click', async () => {
        S.storageStatus = await requestPersistentStorage();
        renderStorageStatus();
        showToast(S.storageStatus.persisted
          ? '🛡️ Хранилище защищено от автоочистки'
          : '⚠️ Браузер пока не выдал защиту — добавьте PWA на экран «Домой» и делайте резервные копии',
          S.storageStatus.persisted ? 'success' : 'info');
      });
    }
  };
  renderStorageStatus();

  bind('#set-export', async () => {
    if (await runExportBackup()) renderStorageStatus();
  });
  const importFile = mc.querySelector('#set-import-file');
  bind('#set-import', () => importFile.click());
  // 🆕 v3.8.5+: импорт = полная синхронизация (книги, настройки, обложки, фото корешков, фоны/декор/гирлянды полок)
  importFile?.addEventListener('change', async (e) => {
    const file = e.target.files[0];
    if (!file) return;
    try {
      const result = await importAll(JSON.parse(await file.text()));
      clearShelfAssetMemoryCache();
      await refreshData();
      if (result && typeof result === 'object' && ('addedBooks' in result)) {
        const mediaExtra = (result.addedCovers || result.addedShelfAssets)
          ? ` · обложек: ${result.addedCovers || 0}, медиа полок/корешков: ${result.addedShelfAssets || 0}`
          : '';
        showToast(`📥 Добавлено: ${result.addedBooks} книг, ${result.addedCollections} подборок, ${result.addedChallenges} челленджей · пропущено дублей: ${result.skippedBooks}${mediaExtra}${result.appliedSettings ? ` · настроек: ${result.appliedSettings}` : ''}`, 'success');
      } else {
        showToast('📥 Импортировано', 'success');
      }
    } catch { showToast('❌ Ошибка импорта', 'error'); }
  });
  bind('#set-cache-manager', () => {
    openSelectiveCacheModal({
      onCleaned: async () => {
        const dbSizeEl = mc.querySelector('#set-dbsize');
        if (dbSizeEl) dbSizeEl.textContent = await getDBSize();
      },
    });
  });
  bind('#set-clear', async () => {
    const ok = await showConfirm('Удалить ВСЕ данные? Это необратимо!', { danger: true, okText: 'Удалить всё' });
    if (ok) {
      try {
        await clearAllData();
      } catch (err) {
        console.error('[DB] set-clear error:', err);
        showToast('❌ Не удалось очистить данные', 'error');
        return;
      }
      await refreshData();
      showToast('🗑️ Всё удалено', 'info');
    }
  });

  getDBSize().then(size => { const el = mc.querySelector('#set-dbsize'); if (el) el.textContent = size; });
}

// 🆕 P1-5: единая обёртка write-операций на границе UI.
// Ошибка IndexedDB → error toast, НЕ выполняется success-код.
async function dbSafe(op, errorMsg) {
  try {
    await op();
    return true;
  } catch (err) {
    console.error('[DB]', errorMsg, err);
    const isQuota = err?.name === 'QuotaExceededError' || /quota/i.test(String(err?.message || ''));
    showToast('❌ ' + errorMsg + (isQuota ? ' (недостаточно памяти — очистите кеш или освободите место на устройстве)' : ''), 'error');
    return false;
  }
}

// 🆕 P3-1: «Очистить всё» — вынесено из bind('#set-clear') для тестируемости.
// Список stores дополнен pending-sync (миграция v6); единая
// readwrite-транзакция, Promise резолвится только после complete,
// при abort/error/NotFoundException — reject (success-код не выполняется).
export async function clearAllData() {
  const db = await openDB();
  const candidates = ['books','covers','settings','collections','challenges','tags','previews','pending-sync'];
  const stores = candidates.filter(st => db.objectStoreNames.contains(st));
  if (!stores.length) return;
  const tx = db.transaction(stores, 'readwrite');
  // P3-1: без try/catch — исчезнувший store обязан привести к reject,
  // а не к молчаливой «полу-очистке»
  stores.forEach(st => tx.objectStore(st).clear());
  await new Promise((resolve, reject) => {
    tx.addEventListener('complete', () => resolve());
    tx.addEventListener('abort', () => reject(new Error('abort')));
    tx.addEventListener('error', () => reject(new Error('error')));
  });
}

async function saveAppSettings() {
  const g = (id) => document.querySelector(id);
  if (g('#set-lr-appid')) S.settings.lrAppId = g('#set-lr-appid').value.trim();
  if (g('#set-lr-secret')) S.settings.lrSecret = g('#set-lr-secret').value.trim();
  if (g('#set-lr-pid')) S.settings.lrPartnerId = g('#set-lr-pid').value.trim();
  if (g('#set-lr-psecret')) S.settings.lrPartnerSecret = g('#set-lr-psecret').value.trim();
  // 🆕 P1-5: сбой записи настроек не «проглатывается»
  try {
    await saveSettings(S.settings);
  } catch (err) {
    console.error('[DB] saveAppSettings error:', err);
    showToast('❌ Не удалось сохранить настройки: ошибка базы данных', 'error');
  }
}

// ═══════════════════════════════════════════════
//  КОНСТАНТЫ (для других модулей)
// ═══════════════════════════════════════════════
export const CONTENT_LABELS = {
  unboxing: 'Распаковка', read_with_me: 'Начни читать со мной', review: 'Отзыв / Мнение',
  lipsync: 'Липсинг', top: 'Подборка / Топ', quote: 'Цитата', comparison: 'Сравнение', haul: 'Книжный haul'
};
export const CONTENT_STATUS_LABELS = {
  idea: 'Идея', planned: 'Запланировано', filming: 'Снимаю',
  editing: 'Монтаж', published: 'Опубликовано'
};
export const PLATFORM_LABELS = {
  youtube: 'YouTube', tiktok: 'TikTok', telegram: 'Telegram',
  vk: 'VK', dzen: 'Дзен', instagram: 'Instagram',
  pinterest: 'Pinterest', threads: 'Threads'
};

// ═══════════════════════════════════════════════
//  УТИЛИТЫ UI
// ═══════════════════════════════════════════════
function toggleDrawer(open) {
  DOM.drawer.classList.toggle('open', open);
  DOM.backdrop.classList.toggle('active', open);
  if (!open) collapseDrawerAccordions();
}
function openOverlay(el) {
  el.classList.remove('hidden');
  trackOverlay(el, { onClose: () => closeOverlay(el) });
}
function closeOverlay(el) {
  el.classList.add('hidden');
  untrackOverlay(el);
}

let loadingEl = null;
function showLoading(text = 'Загрузка...', onCancel = null) {
  hideLoading();
  loadingEl = document.createElement('div');
  loadingEl.className = 'loading-overlay';
  loadingEl.innerHTML = `<div class="spinner"></div><div class="loading-text">${text}</div>`;
  // 🆕 P2-13: кнопка «Отменить» для длительных операций (ISBN lookup).
  if (typeof onCancel === 'function') {
    const cancelBtn = document.createElement('button');
    cancelBtn.type = 'button';
    cancelBtn.className = 'loading-cancel';
    cancelBtn.textContent = 'Отменить';
    cancelBtn.addEventListener('click', onCancel);
    loadingEl.appendChild(cancelBtn);
  }
  document.body.appendChild(loadingEl);
}
function updateLoading(text) { if (loadingEl) loadingEl.querySelector('.loading-text').textContent = text; }
function hideLoading() { if (loadingEl) { loadingEl.remove(); loadingEl = null; } }

// ═══════════════════════════════════════════════
//  КОНФЕТТИ (🆕 prefers-reduced-motion)
// ═══════════════════════════════════════════════
function fireConfetti() {
  if (!S.settings.confetti) return;
  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const canvas = DOM.confettiCanvas;
  const ctx = canvas.getContext('2d');
  canvas.width = window.innerWidth;
  canvas.height = window.innerHeight;
  const colors = ['#e8a33d','#94b878','#d98aa8','#7fb8b0','#b092d6','#e0955c','#f0e7d8'];
  const particles = [];
  for (let i = 0; i < 140; i++) {
    particles.push({
      x: Math.random() * canvas.width, y: -20 - Math.random() * 220,
      w: 6 + Math.random() * 6, h: 4 + Math.random() * 4,
      color: colors[Math.floor(Math.random() * colors.length)],
      vx: (Math.random() - 0.5) * 4.5, vy: 2 + Math.random() * 4.5,
      rot: Math.random() * 360, vr: (Math.random() - 0.5) * 11, life: 1,
    });
  }
  let frame = 0;
  (function animate() {
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    let alive = false;
    for (const p of particles) {
      if (p.life <= 0) continue;
      alive = true;
      p.x += p.vx; p.y += p.vy; p.vy += 0.05; p.rot += p.vr; p.life -= 0.005;
      ctx.save();
      ctx.translate(p.x, p.y);
      ctx.rotate((p.rot * Math.PI) / 180);
      ctx.globalAlpha = Math.max(0, p.life);
      ctx.fillStyle = p.color;
      ctx.fillRect(-p.w / 2, -p.h / 2, p.w, p.h);
      ctx.restore();
    }
    frame++;
    if (alive && frame < 300) requestAnimationFrame(animate);
    else ctx.clearRect(0, 0, canvas.width, canvas.height);
  })();
}

// ═══════════════════════════════════════════════
//  PWA INSTALL
// ═══════════════════════════════════════════════
// 🆕 P3-3: слушатели регистрируются СИНХРОННО при загрузке модуля,
// а не после await-цепочки init() — иначе beforeinstallprompt (Chrome
// стреляет, как только criteria выполнены, ещё до конца старта) может
// быть пропущен, и возможность «Установить» будет потеряна навсегда.
window.addEventListener('beforeinstallprompt', beforeInstallPromptHandler);
window.addEventListener('appinstalled', onAppInstalled);

function beforeInstallPromptHandler(e) {
  e.preventDefault();
  S.deferredPrompt = e;
  maybeShowInstallBanner();
}

function onAppInstalled() {
  if (DOM.installBanner) DOM.installBanner.classList.add('hidden');
  S.deferredPrompt = null;
  // приложение установлено — iOS-инструкция больше не нужна
  try { localStorage.setItem(IOS_INSTALL_DISMISS_KEY, '1'); } catch { /* ignore */ }
  showToast('✅ Приложение установлено!', 'success');
}

// iOS Safari не имеет beforeinstallprompt: ненавязчивая инструкция
// «Поделиться → На экран Домой» с dismiss persistence (P3-3).
const IOS_INSTALL_DISMISS_KEY = 'btp_install_ios_dismissed';

export function iosInstallDecision({ isIOS, standalone, dismissed }) {
  return Boolean(isIOS && !standalone && !dismissed);
}

export function iosInstallInfo() {
  const isIOS = /iPad|iPhone|iPod/.test(navigator.userAgent)
    || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  const standalone = Boolean(window.matchMedia?.('(display-mode: standalone)').matches)
    || navigator.standalone === true;
  let dismissed = false;
  try { dismissed = localStorage.getItem(IOS_INSTALL_DISMISS_KEY) === '1'; } catch { /* ignore */ }
  return { show: iosInstallDecision({ isIOS, standalone, dismissed }), isIOS, standalone, dismissed };
}

export function dismissIosInstallBanner() {
  try { localStorage.setItem(IOS_INSTALL_DISMISS_KEY, '1'); } catch { /* ignore */ }
  if (DOM.installIosBanner) DOM.installIosBanner.classList.add('hidden');
}

function maybeShowInstallBanner() {
  if (!DOM.installBanner) return;
  if (S.deferredPrompt) { DOM.installBanner.classList.remove('hidden'); return; }
  if (iosInstallInfo().show && DOM.installIosBanner) {
    DOM.installIosBanner.classList.remove('hidden');
  }
}

// ═══════════════════════════════════════════════
//  🆕 v3.8.5: СТИЛИ FAB-МЕНЮ (инжектируются один раз)
// ═══════════════════════════════════════════════
const FAB_STYLES = `
.fab-menu {
  position: fixed;
  right: 16px;
  bottom: calc(20px + env(safe-area-inset-bottom) + 132px);
  display: flex; flex-direction: column; gap: 8px;
  z-index: 95;
  animation: fabIn .18s var(--ease-bounce);
}
.fab-menu-item {
  display:flex; align-items:center; gap:10px;
  padding:10px 16px;
  background:var(--bg-card);
  border:1px solid var(--border);
  border-radius:var(--radius);
  color:var(--text-primary);
  font-size:.88rem; font-weight:600;
  box-shadow:var(--shadow-sm);
  cursor:pointer;
  transition:all .15s var(--ease);
}
.fab-menu-item:hover { border-color:var(--accent); color:var(--accent); transform:translateX(-2px); }
.fab-menu-item .ic { color:var(--accent); }
@keyframes fabIn { from { opacity:0; transform:translateY(8px);} to { opacity:1; transform:translateY(0);} }
@media (prefers-reduced-motion: reduce) {
  .fab-menu { animation: none; }
  .fab-menu-item { transition: none; }
}
`;
if (!document.getElementById('fab-styles')) {
  const style = document.createElement('style');
  style.id = 'fab-styles';
  style.textContent = FAB_STYLES;
  document.head.appendChild(style);
}

// ═══════════════════════════════════════════════
//  🆕 v3.9.17: ВЫБОРОЧНАЯ ОЧИСТКА КЕША И МЕДИА-ХРАНИЛИЩА
//  Окно открывается МГНОВЕННО (счётчики без чтения тел файлов),
//  а размеры тяжёлых Cache Storage считаются в фоне с лимитом времени.
// ═══════════════════════════════════════════════
function formatCacheBytes(bytes) {
  const n = Math.max(0, Number(bytes) || 0);
  if (n < 1024) return `${n} Б`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} КБ`;
  return `${(n / (1024 * 1024)).toFixed(2)} МБ`;
}

async function countCacheStorageEntries(cacheNames) {
  let count = 0;
  if (typeof caches === 'undefined') return count;
  for (const name of cacheNames) {
    try {
      const c = await caches.open(name);
      count += (await c.keys()).length;
    } catch { /* ignore */ }
  }
  return count;
}

// Фоновый подсчёт размера: сначала заголовок content-length, чтение тела — только пока не вышел бюджет времени
export async function measureCacheNamesBytes(cacheNames, { budgetMs = 2500 } = {}) {
  let bytes = 0;
  let partial = false;
  if (typeof caches === 'undefined' || !cacheNames?.length) return { bytes, partial };
  const deadline = Date.now() + budgetMs;
  for (const name of cacheNames) {
    let c;
    try { c = await caches.open(name); } catch { continue; }
    let reqs = [];
    try { reqs = await c.keys(); } catch { continue; }
    for (const req of reqs) {
      try {
        const res = await c.match(req);
        if (!res) continue;
        const cl = Number(res.headers?.get?.('content-length'));
        if (Number.isFinite(cl) && cl > 0) { bytes += cl; continue; }
        if (Date.now() > deadline) { partial = true; continue; }
        const blob = await res.clone().blob();
        bytes += blob?.size || 0;
      } catch { /* opaque / unreadable entry */ }
    }
  }
  return { bytes, partial };
}

export async function inspectAppCaches() {
  let allCacheNames = [];
  if (typeof caches !== 'undefined' && typeof caches.keys === 'function') {
    try {
      allCacheNames = (await caches.keys()).filter((n) => n.startsWith('btp-'));
    } catch { allCacheNames = []; }
  }
  const swCoverNames = allCacheNames.filter((n) => n.startsWith('btp-covers-'));
  const swOcrNames = allCacheNames.filter((n) => n.startsWith('btp-ocr-'));
  const swShellNames = allCacheNames.filter((n) => !n.startsWith('btp-covers-') && !n.startsWith('btp-ocr-'));

  const [coversCount, ocrCount, shellCount, idb] = await Promise.all([
    countCacheStorageEntries(swCoverNames),
    countCacheStorageEntries(swOcrNames),
    countCacheStorageEntries(swShellNames),
    inspectIndexedDbCovers().catch(() => ({
      bookCovers: { keys: [], bytes: 0 },
      spines: { keys: [], bytes: 0 },
      shelfBgAndPlank: { keys: [], bytes: 0 },
      shelfDecorsAndGarlands: { keys: [], bytes: 0 },
    })),
  ]);

  // Временные кеши в localStorage (превью ссылок Microlink и служебные ключи, БЕЗ книг и API-ключей)
  const tempLsKeys = [];
  let tempLsBytes = 0;
  try {
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (!k) continue;
      if (k.startsWith('btp_preview_') || k.startsWith('btp_cache_') || k.startsWith('microlink_')) {
        tempLsKeys.push(k);
        tempLsBytes += (localStorage.getItem(k) || '').length * 2;
      }
    }
  } catch { /* ignore */ }

  return [
    {
      id: 'sw_covers',
      title: 'Сетевой кеш обложек (Service Worker)',
      desc: 'Закешированные обложки, загруженные из интернета (btp-covers-*). Подгрузятся заново при наличии сети.',
      count: coversCount,
      bytes: 0,
      needsMeasure: coversCount > 0,
      cacheNames: swCoverNames,
      defaultChecked: coversCount > 0,
    },
    {
      id: 'temp_previews',
      title: 'Кеш превью ссылок и каталога моделей',
      desc: 'Временный кеш Microlink-превью ссылок и загруженных списков моделей ИИ. API-ключи и настройки не затрагиваются.',
      count: tempLsKeys.length + _loadedModelsByProfile.size,
      bytes: tempLsBytes,
      lsKeys: tempLsKeys,
      defaultChecked: tempLsKeys.length > 0,
    },
    {
      id: 'sw_ocr',
      title: 'Офлайн-кеш OCR / Tesseract',
      desc: 'Тяжёлые файлы распознавания текста (WASM + русская языковая модель). При следующем OCR скачаются заново (нужен интернет).',
      count: ocrCount,
      bytes: 0,
      needsMeasure: ocrCount > 0,
      cacheNames: swOcrNames,
      defaultChecked: false,
    },
    {
      id: 'sw_shell',
      title: 'Кеш файлов интерфейса приложения (PWA)',
      desc: 'HTML, CSS и JS-файлы оболочки приложения (btp-v*). Для следующего запуска потребуется интернет — приложение загрузит файлы заново.',
      count: shellCount,
      bytes: 0,
      needsMeasure: shellCount > 0,
      cacheNames: swShellNames,
      defaultChecked: false,
    },
    {
      id: 'idb_book_covers',
      title: 'Локальные обложки книг в базе (IndexedDB)',
      desc: 'Сохранённые на устройстве изображения обложек книг. Внешние URL-ссылки в карточках останутся.',
      count: idb.bookCovers.keys.length,
      bytes: idb.bookCovers.bytes,
      idbKeys: idb.bookCovers.keys,
      defaultChecked: false,
    },
    {
      id: 'idb_spines',
      title: 'Фотографии корешков книг (IndexedDB)',
      desc: 'Загруженные и обрезанные фото корешков для режима «Полки». Без них корешки будут рисоваться автоматически по цвету обложки.',
      count: idb.spines.keys.length,
      bytes: idb.spines.bytes,
      idbKeys: idb.spines.keys,
      defaultChecked: false,
    },
    {
      id: 'idb_shelf_theme',
      title: 'Свои фоны и текстуры досок полок',
      desc: 'Загруженные портретный/альбомный фоны полок и текстура досок. Предустановленные темы останутся доступными.',
      count: idb.shelfBgAndPlank.keys.length,
      bytes: idb.shelfBgAndPlank.bytes,
      idbKeys: idb.shelfBgAndPlank.keys,
      defaultChecked: false,
    },
    {
      id: 'idb_shelf_decor',
      title: 'Свои изображения декора и гирлянд',
      desc: 'Загруженные пользователем картинки декоративных элементов и собственных фонариков/гирлянд.',
      count: idb.shelfDecorsAndGarlands.keys.length,
      bytes: idb.shelfDecorsAndGarlands.bytes,
      idbKeys: idb.shelfDecorsAndGarlands.keys,
      defaultChecked: false,
    },
  ];
}

export async function clearSelectedCaches(selectedIds, inspectedCategories = null) {
  const cats = inspectedCategories || await inspectAppCaches();
  const chosen = new Set(selectedIds || []);
  let clearedCategories = 0;
  let clearedItems = 0;
  let freedBytes = 0;
  let touchedShelfAssets = false;

  for (const cat of cats) {
    if (!chosen.has(cat.id)) continue;
    clearedCategories++;
    freedBytes += cat.bytes || 0;

    if (Array.isArray(cat.cacheNames) && typeof caches !== 'undefined') {
      for (const name of cat.cacheNames) {
        try {
          await caches.delete(name);
          clearedItems += cat.count || 1;
        } catch { /* ignore */ }
      }
    }
    if (cat.id === 'temp_previews') {
      try { clearPreviewCache(); } catch { /* ignore */ }
      _loadedModelsByProfile.clear();
      for (const k of (cat.lsKeys || [])) {
        try { localStorage.removeItem(k); clearedItems++; } catch { /* ignore */ }
      }
    }
    if (Array.isArray(cat.idbKeys) && cat.idbKeys.length > 0) {
      clearedItems += await deleteCoversByKeys(cat.idbKeys);
      if (cat.id !== 'idb_book_covers') touchedShelfAssets = true;
    }
  }

  if (touchedShelfAssets) {
    clearShelfAssetMemoryCache();
  }
  return { clearedCategories, clearedItems, freedBytes };
}

export async function openSelectiveCacheModal({ onCleaned = null } = {}) {
  const overlay = document.createElement('div');
  overlay.className = 'overlay';
  overlay.setAttribute('role', 'dialog');
  overlay.setAttribute('aria-modal', 'true');
  overlay.innerHTML = `
    <div class="overlay-panel" style="width:min(96vw,540px);max-height:90dvh">
      <div class="overlay-header">
        <h2>${icon('trash', 16)} Выборочная очистка кеша</h2>
        <button type="button" class="icon-btn cm-close" aria-label="Закрыть">${icon('close', 16)}</button>
      </div>
      <div class="overlay-body" id="cm-body">
        <div class="text-small text-muted">⏳ Загружаю список категорий...</div>
      </div>
    </div>
  `;
  document.body.appendChild(overlay);
  const close = () => { overlay.remove(); untrackOverlay(overlay); };
  trackOverlay(overlay, { onClose: close });
  overlay.querySelector('.cm-close')?.addEventListener('click', close);
  const body = overlay.querySelector('#cm-body');

  let cats;
  try {
    cats = await inspectAppCaches();
  } catch (err) {
    console.error('[cache-manager]', err);
    if (body) {
      body.innerHTML = '<div class="text-small">❌ Не удалось получить список кеша. Закройте окно и попробуйте ещё раз.</div>';
    }
    return;
  }
  if (!body || !overlay.isConnected) return;

  const sizeLabel = (c) => {
    if (c.needsMeasure && !c._measured) return `${c.count} шт. · считаю размер…`;
    const approx = c._partial ? '≥ ' : '';
    return `${c.count} шт. · ${approx}${formatCacheBytes(c.bytes)}`;
  };

  body.innerHTML = `
    <div class="text-small text-muted mb-12">
      Отметьте, какие именно данные очистить. <strong>Книги, отзывы, цитаты, серии, подборки, челленджи, теги и настройки НЕ удаляются.</strong>
    </div>
    <div class="cache-cat-list" id="cm-list">
      ${cats.map((c) => {
        const isEmpty = c.count === 0 && c.bytes === 0;
        return `
          <label class="cache-cat-row ${isEmpty ? 'is-empty' : ''}">
            <input type="checkbox" value="${escAttr(c.id)}" ${c.defaultChecked ? 'checked' : ''} ${isEmpty ? 'disabled' : ''}/>
            <div class="cache-cat-info">
              <div class="cache-cat-head">
                <span>${esc(c.title)}</span>
                <span class="cache-cat-size" data-cm-size="${escAttr(c.id)}">${sizeLabel(c)}</span>
              </div>
              <div class="cache-cat-desc">${esc(c.desc)}</div>
            </div>
          </label>
        `;
      }).join('')}
    </div>
    <div class="flex items-center justify-between gap-8 mt-12" style="flex-wrap:wrap">
      <div class="text-small">Будет освобождено: <strong id="cm-total-freed">0 Б</strong></div>
      <div class="flex gap-8">
        <button type="button" id="cm-select-safe" class="btn-secondary btn-small" style="width:auto">Только временный кеш</button>
        <button type="button" id="cm-clear-btn" class="btn-primary btn-small" style="width:auto">${icon('trash', 14)} Очистить выбранное</button>
      </div>
    </div>
  `;

  const byId = new Map(cats.map((c) => [c.id, c]));
  const totalEl = body.querySelector('#cm-total-freed');
  const clearBtn = body.querySelector('#cm-clear-btn');

  const syncSelectedTotal = () => {
    const checked = [...body.querySelectorAll('#cm-list input[type="checkbox"]:checked')].map((cb) => cb.value);
    const bytes = checked.reduce((sum, id) => sum + (byId.get(id)?.bytes || 0), 0);
    const pending = checked.some((id) => byId.get(id)?.needsMeasure && !byId.get(id)?._measured);
    if (totalEl) totalEl.textContent = `${pending ? '≥ ' : ''}${formatCacheBytes(bytes)} (${checked.length} кат.)`;
    if (clearBtn) clearBtn.disabled = checked.length === 0;
    return checked;
  };
  syncSelectedTotal();

  body.querySelector('#cm-list')?.addEventListener('change', syncSelectedTotal);
  body.querySelector('#cm-select-safe')?.addEventListener('click', () => {
    const safeIds = new Set(['sw_covers', 'temp_previews', 'sw_ocr', 'sw_shell']);
    body.querySelectorAll('#cm-list input[type="checkbox"]:not(:disabled)').forEach((cb) => {
      cb.checked = safeIds.has(cb.value);
    });
    syncSelectedTotal();
  });

  clearBtn?.addEventListener('click', async () => {
    const selectedIds = syncSelectedTotal();
    if (selectedIds.length === 0) return;
    clearBtn.disabled = true;
    try {
      const res = await clearSelectedCaches(selectedIds, cats);
      await onCleaned?.(res);
      close();
      showToast(`🧹 Очищено: ${res.clearedCategories} кат. (освобождено ~${formatCacheBytes(res.freedBytes)})`, 'success');
    } catch (err) {
      console.error('[cache-manager] clear', err);
      clearBtn.disabled = false;
      showToast('❌ Не удалось очистить выбранное', 'error');
    }
  });

  // Фоновый подсчёт размеров тяжёлых Cache Storage — окно уже доступно и работает
  (async () => {
    for (const c of cats) {
      if (!c.needsMeasure) continue;
      if (!overlay.isConnected) return;
      const { bytes, partial } = await measureCacheNamesBytes(c.cacheNames, { budgetMs: 2500 });
      c.bytes = bytes;
      c._partial = partial;
      c._measured = true;
      const el = body.querySelector(`[data-cm-size="${c.id}"]`);
      if (el) el.textContent = sizeLabel(c);
      syncSelectedTotal();
    }
  })();
}

// ═══════════════════════════════════════════════
//  ЗАПУСК
// ═══════════════════════════════════════════════
document.addEventListener('DOMContentLoaded', init);
