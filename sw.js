// 📦 BookTrackerPro — sw.js
// 🔖 v3.8.8 | 2026-09-25
// 📝 Service Worker: оффлайн-кеш, стратегии, обновления
//
//    ⚠️ НОВОЕ в 3.9.8: бумп CACHE_NAME → btp-v3.9.8
//    OCR → поиск книги (ocr-search.js) + кнопка в форме добавления.
//    Предыстория 3.9.7: Background Sync применяет метаданные только
//    после сверки ISBN (exact match, ISBN-10 ↔ ISBN-13).
//    Сохранено из 3.8.7: CORS-прокси xKiro, OCR runtime-cache,
//    нормализация URL, Background Sync, Periodic Sync, Push-заготовка
// ─────────────────────────────────────────────

const BASE = '/BookTrackerPro';

// Имя кеша — МЕНЯЕТСЯ при каждом обновлении!
// Должно совпадать с полем "cache" в version.json
const CACHE_NAME = 'btp-v3.9.10';

const COVER_CACHE_NAME = 'btp-covers-v1';
// 🔖 3.8.6: btp-ocr-v1 → btp-ocr-v2 — в v1 на устройствах могли
// остаться обрезанные (битые) Tesseract-файлы; новый номер кеша
// заставляет перекачать полный комплект (tesseract.js 5.1.1).
const OCR_CACHE_NAME = 'btp-ocr-v2';

const SHELL_ASSETS = [
  `${BASE}/`,
  `${BASE}/index.html`,
  `${BASE}/manifest.json`,
  `${BASE}/app.css`,
  `${BASE}/style.css`,
  `${BASE}/app.js`,
  `${BASE}/utils.js`,
  `${BASE}/icons.js`,
  `${BASE}/db.js`,
  `${BASE}/uikit.js`,
  `${BASE}/isbn.js`,
  `${BASE}/scanner.js`,
  `${BASE}/microlink.js`,
  `${BASE}/ai.js`,
  `${BASE}/extract.js`,
  `${BASE}/normalize.js`,
  `${BASE}/sources.js`,
  `${BASE}/search-rank.js`,
  `${BASE}/ocr-search.js`,
  `${BASE}/ocr.js`,
  `${BASE}/content.js`,
  `${BASE}/review.js`,
  `${BASE}/stats.js`,
  `${BASE}/collections.js`,
  `${BASE}/challenges.js`,
  `${BASE}/series.js`,
  `${BASE}/shelves.js`,
  `${BASE}/sw-register.js`,
  `${BASE}/icon-192.png`,
  `${BASE}/icon-512.png`,
  // 🆕 P1-14: локальный ZXing-wasm fallback — критичен для оффлайн-сканера
  // в Firefox/Safari (нет нативного BarcodeDetector). Часть app shell.
  `${BASE}/zxing/dist/es/reader/index.js`,
  `${BASE}/zxing/dist/es/core-DnsuMG85.js`,
  `${BASE}/zxing/dist/reader/zxing_reader.wasm`,
];

const OCR_PATTERNS = [
  'tesseract.min.js',
  'worker.min.js',
  'tesseract-core-simd.wasm.js',
  'rus.traineddata.gz',
  'eng.traineddata.gz',
];

// 🆕 P1-14: локальный ZXing-wasm fallback (фиксированная версия 1.2.12).
// Раньше загружался с unpkg/jsDelivr, что блокировалось CSP
// (script-src 'self') и не работало offline. Теперь файлы лежат под
// /BookTrackerPro/zxing/ и precache-ируются вместе с app shell,
// поэтому холодный оффлайн-сканер (Firefox/Safari) работает сразу.
const ZXING_ASSETS = [
  `${BASE}/zxing/dist/es/reader/index.js`,
  `${BASE}/zxing/dist/es/core-DnsuMG85.js`,
  `${BASE}/zxing/dist/reader/zxing_reader.wasm`,
];

// 🆕 P1-9: разделение app shell на ОБЯЗАТЕЛЬНЫЕ и ОПЦИОНАЛЬНЫЕ ресурсы.
//   CRITICAL_SHELL_ASSETS — критический офлайн-скелет (html/css/js/manifest):
//     без него приложение не запускается офлайн, поэтому при сбое хотя бы
//     одного ресурса install ОТКЛОНЯЕТСЯ и новый worker не активируется
//     (старый рабочий SW остаётся у руля).
//   OPTIONAL_SHELL_ASSETS — иконки PWA: их отсутствие не ломает запуск,
//     сбой логируется отдельно и НЕ блокирует установку.
const CRITICAL_SHELL_ASSETS = SHELL_ASSETS.filter(url => !url.endsWith('.png'));
const OPTIONAL_SHELL_ASSETS = SHELL_ASSETS.filter(url => url.endsWith('.png'));

const CACHEABLE_ORIGINS = [
  'books.google.com',
  'covers.openlibrary.org',
  'cv0.litres.ru','cv1.litres.ru','cv2.litres.ru','cv3.litres.ru','cv4.litres.ru',
  'cv5.litres.ru','cv6.litres.ru','cv7.litres.ru','cv8.litres.ru','cv9.litres.ru',
];
const API_ORIGINS = [
  'www.googleapis.com',
  'openlibrary.org',
  'api.microlink.io',
  'pro-api.microlink.io',
  'catalit.litres.ru',
  'api.litres.ru',
  'open.er-api.com',
  'corsproxy.io',
];

function normalizeCacheUrl(requestUrl) {
  try {
    const url = new URL(requestUrl);
    url.searchParams.delete('v');
    url.searchParams.delete('_');
    return url.toString();
  } catch { return requestUrl; }
}
function isOcrRequest(url) {
  return OCR_PATTERNS.some(pattern => url.pathname.includes(pattern));
}

self.addEventListener('install', (event) => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE_NAME);
    // 🆕 P1-9: обязательный app shell — fail-fast.
    // Раньше individual errors поглощались `.catch()` + `allSettled`,
    // и `skipWaiting()` вызывался даже при НЕПОЛНОМ кеше — новый worker
    // захватывал управление без офлайн-скелета.
    // Теперь: при сбое ЛЮБОГО обязательного ресурса install отклоняется,
    // worker НЕ активируется, старый рабочий SW остаётся.
    await cache.addAll(CRITICAL_SHELL_ASSETS);
    // Опциональные (иконки): не блокируют install, ошибки логируются отдельно.
    await Promise.allSettled(
      OPTIONAL_SHELL_ASSETS.map(url =>
        cache.add(url).catch(err => console.warn(`[SW] Не закешировалась иконка: ${url}`, err))
      )
    );
    console.log(`[SW] App shell закеширован`);
    // 🆕 P1-10: активация ТОЛЬКО по подтверждению пользователя.
    // Раньше install-time `skipWaiting()` активировал worker сразу →
    // мгновенный controllerchange → reload без согласия пользователя
    // (потеря ввода в открытой форме). Теперь новый worker ждёт в
    // состоянии "waiting", а `skipWaiting()` вызывается только по
    // сообщению SKIP_WAITING из sw-register.js (кнопка «Обновить»).
  })().catch((err) => {
    console.error(`[SW] ❌ Критический app shell неполный — установка прервана:`, err);
    throw err; // отклоняем install → worker не активируется
  }));
});

self.addEventListener('activate', (event) => {
  // 🆕 P1-11: удаляем только кеши BookTrackerPro (префикс btp-).
  // Раньше фильтр был «не входит в allowlist» — на общем origin
  // (GitHub Pages / custom domain) SW затирал кеши ДРУГИХ приложений:
  // other-app-cache и пр. Теперь — namespace-ownership: чужие кеши
  // без префикса btp- не трогаем; удаляем только устаревшие кеши
  // приложения (не входящие в текущую карту CACHE_NAME/cover/OCR).
  const APP_CACHE_PREFIX = 'btp-';
  const validCaches = [CACHE_NAME, COVER_CACHE_NAME, OCR_CACHE_NAME];
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(
        keys.filter((key) => key.startsWith(APP_CACHE_PREFIX) && !validCaches.includes(key))
            .map((key) => { console.log(`[SW] Удаляю старый кеш приложения: ${key}`); return caches.delete(key); })
      ))
      .then(() => { console.log(`[SW] Активирован: ${CACHE_NAME}`); return self.clients.claim(); })
  );
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);

  if (url.origin !== self.location.origin) { handleExternalRequest(event, url); return; }
  if (request.mode === 'navigate') { handleNavigation(event, request); return; }
  if (url.pathname.endsWith('version.json')) { handleVersionCheck(event, request); return; }
  if (isOcrRequest(url)) { handleOcrAsset(event, request); return; }
  handleAsset(event, request);
});

function handleNavigation(event, request) {
  event.respondWith(
    fetch(request)
      .then((response) => {
        if (response.ok) {
          const clone = response.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(request, clone));
        }
        return response;
      })
      .catch(() => caches.match(request).then((cached) => cached || caches.match(`${BASE}/index.html`)))
  );
}

function handleAsset(event, request) {
  const cacheKey = normalizeCacheUrl(request.url);
  event.respondWith(
    caches.open(CACHE_NAME).then((cache) =>
      cache.match(cacheKey).then((cached) => {
        const networkFetch = fetch(request)
          .then((response) => { if (response.ok) cache.put(cacheKey, response.clone()); return response; })
          .catch(() => cached);
        return cached || networkFetch;
      })
    )
  );
}

function handleOcrAsset(event, request) {
  const cacheKey = normalizeCacheUrl(request.url);
  event.respondWith(
    caches.open(OCR_CACHE_NAME).then((cache) =>
      cache.match(cacheKey).then((cached) => {
        if (cached) return cached;
        return fetch(request).then((response) => {
          if (response.ok) { cache.put(cacheKey, response.clone()); console.log(`[SW] OCR закеширован: ${request.url}`); }
          return response;
        });
      })
    )
  );
}

function handleVersionCheck(event, request) {
  event.respondWith(
    fetch(request, { cache: 'no-store' })
      .then((response) => {
        if (response.ok) {
          const clone = response.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(request, clone));
        }
        return response;
      })
      .catch(() => caches.match(request).then((cached) =>
        cached || new Response(JSON.stringify({ version: 'unknown', cache: CACHE_NAME }),
          { status: 200, headers: { 'Content-Type': 'application/json' } })))
  );
}

function handleExternalRequest(event, url) {
  const hostname = url.hostname;
  if (API_ORIGINS.some((o) => hostname.includes(o))) {
    event.respondWith(
      fetch(event.request).catch(() =>
        new Response(JSON.stringify({ error: 'offline', message: 'Нет подключения' }),
          { status: 503, headers: { 'Content-Type': 'application/json' } }))
    );
    return;
  }
  if (CACHEABLE_ORIGINS.some((o) => hostname.includes(o))) {
    event.respondWith(
      caches.open(COVER_CACHE_NAME).then((cache) =>
        cache.match(event.request).then((cached) => {
          if (cached) return cached;
          return fetch(event.request).then((response) => {
            if (response.ok) { cache.put(event.request, response.clone()); trimCoverCacheThrottled(cache); }
            return response;
          });
        })
      )
    );
    return;
  }
  event.respondWith(fetch(event.request).catch(() => new Response('', { status: 503 })));
}

let _lastTrimTime = 0;
const TRIM_INTERVAL = 60 * 1000;
function trimCoverCacheThrottled(cache) {
  const now = Date.now();
  if (now - _lastTrimTime < TRIM_INTERVAL) return;
  _lastTrimTime = now;
  trimCoverCache(cache);
}
async function trimCoverCache(cache) {
  try {
    const keys = await cache.keys();
    if (keys.length < 100) return;
    const toDelete = keys.slice(0, keys.length - 80);
    await Promise.all(toDelete.map((key) => cache.delete(key)));
  } catch { /* не критично */ }
}

self.addEventListener('message', (event) => {
  const { data } = event;
  if (data === 'SKIP_WAITING') { self.skipWaiting(); return; }
  if (data === 'GET_CACHE_VERSION') {
    const port = event.ports?.[0];
    if (port) port.postMessage({ type: 'CACHE_VERSION', version: CACHE_NAME });
    return;
  }
  if (data === 'CLEAR_COVER_CACHE') {
    const port = event.ports?.[0];
    caches.delete(COVER_CACHE_NAME).then(() => { if (port) port.postMessage({ type: 'COVER_CACHE_CLEARED' }); });
    return;
  }
});

self.addEventListener('sync', (event) => {
  if (event.tag === 'sync-book-metadata') event.waitUntil(syncBookMetadata());
});

// 🔖 3.9.7: единый контракт ISBN-сверки для background sync.
// Метаданные применяются ТОЛЬКО к тому volume, чей industryIdentifier
// эквивалентен запрошенному ISBN (ISBN-10 ↔ ISBN-13, дефисы, X) — та же
// защита, что в isbn.js (P2-12) и search-rank.js. Раньше брался
// data.items[0], и досинхронизация могла записать в книгу данные ДРУГОЙ
// книги. sw.js — классический worker-скрипт (без import), поэтому
// минимальная копия нормализатора живёт здесь; синхронность контракта
// проверяется тестами tests/background-sync.test.js и search-rank.
function swNormalizeIsbn(value) {
  const s = String(value || '').replace(/[\s\-–—]/g, '').toUpperCase();
  if (/^\d{13}$/.test(s) && (s.startsWith('978') || s.startsWith('979'))) {
    let sum = 0;
    for (let i = 0; i < 12; i++) sum += Number(s[i]) * (i % 2 === 0 ? 1 : 3);
    return (10 - (sum % 10)) % 10 === Number(s[12]) ? s : '';
  }
  if (/^\d{9}[\dX]$/.test(s)) {
    let sum = 0;
    for (let i = 0; i < 9; i++) sum += Number(s[i]) * (10 - i);
    sum += s[9] === 'X' ? 10 : Number(s[9]);
    if (sum % 11 !== 0) return '';
    const base = '978' + s.slice(0, 9);
    let csum = 0;
    for (let i = 0; i < 12; i++) csum += Number(base[i]) * (i % 2 === 0 ? 1 : 3);
    return base + String((10 - (csum % 10)) % 10);
  }
  return '';
}

function swIsbnEquivalent(a, b) {
  const left = swNormalizeIsbn(a);
  const right = swNormalizeIsbn(b);
  return Boolean(left && right && left === right);
}

/** Первый volume с подтверждённым совпадением ISBN (или null). */
function swVerifiedVolume(data, isbn) {
  const wanted = swNormalizeIsbn(isbn);
  if (!wanted) return null;
  const items = Array.isArray(data && data.items) ? data.items : [];
  for (const item of items) {
    const volume = item && item.volumeInfo;
    if (!volume || !volume.title) continue;
    const ids = Array.isArray(volume.industryIdentifiers) ? volume.industryIdentifiers : [];
    if (ids.some((entry) => swIsbnEquivalent(wanted, entry && entry.identifier))) return volume;
  }
  return null;
}

async function syncBookMetadata() {
  try {
    const db = await openDbFromSW();
    if (!db || !db.objectStoreNames.contains('pending-sync')) return;
    const pending = await getAllFromStore(db, 'pending-sync');
    if (!pending || pending.length === 0) return;
    for (const item of pending) {
      if (!navigator.onLine) break;
      let handled = false;
      try {
        const response = await fetch(`https://www.googleapis.com/books/v1/volumes?q=isbn:${encodeURIComponent(item.isbn)}&maxResults=10`);
        // 🆕 P3-2: элемент удаляется из очереди ТОЛЬКО при успешном ответе —
        // метаданные применены или их просто нет (manual-запись).
        // При сбое сети / не-ok элемент ОСТАЁТСЯ для повторной попытки.
        if (response.ok) {
          handled = true;
          const data = await response.json();
          // 🔖 3.9.7: берём только volume, чей ISBN совпал с запрошенным.
          const volume = swVerifiedVolume(data, item.isbn);
          const book = await getFromStore(db, 'books', item.bookId);
          if (book) {
            if (volume) {
              book.title = volume.title || book.title;
              book.author = (volume.authors || []).join(', ') || book.author;
              book.pageCount = volume.pageCount || book.pageCount;
              book.publishedDate = volume.publishedDate || book.publishedDate;
              book.publisher = volume.publisher || book.publisher;
              book.description = volume.description || book.description;
            }
            // Попытка завершена: данные применены либо их нет в API.
            // Флаг снимаем всегда, иначе книга вечно «ждёт синхронизации».
            book.pendingSync = false;
            await putToStore(db, 'books', book);
          }
        }
      } catch { break; }
      if (handled) await deleteFromStore(db, 'pending-sync', item.id);
    }
  } catch (err) { console.warn('[SW] Background sync error:', err.message); }
}

function openDbFromSW() {
  return new Promise((resolve) => {
    const req = indexedDB.open('book-tracker-pro', 6);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => resolve(null);
    req.onblocked = () => resolve(null);
  });
}
function getAllFromStore(db, storeName) {
  return new Promise((resolve) => {
    try {
      const req = db.transaction(storeName, 'readonly').objectStore(storeName).getAll();
      req.onsuccess = () => resolve(req.result || []);
      req.onerror = () => resolve([]);
    } catch { resolve([]); }
  });
}
function getFromStore(db, storeName, key) {
  return new Promise((resolve) => {
    try {
      const req = db.transaction(storeName, 'readonly').objectStore(storeName).get(key);
      req.onsuccess = () => resolve(req.result || null);
      req.onerror = () => resolve(null);
    } catch { resolve(null); }
  });
}
function putToStore(db, storeName, value) {
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(storeName, 'readwrite');
      tx.objectStore(storeName).put(value);
      tx.oncomplete = () => resolve(true);
      tx.onerror = () => resolve(false);
    } catch { resolve(false); }
  });
}
function deleteFromStore(db, storeName, key) {
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(storeName, 'readwrite');
      tx.objectStore(storeName).delete(key);
      tx.oncomplete = () => resolve(true);
      tx.onerror = () => resolve(false);
    } catch { resolve(false); }
  });
}

self.addEventListener('periodicsync', (event) => {
  if (event.tag === 'btp-update-check') event.waitUntil(self.registration.update().catch(() => {}));
});

self.addEventListener('push', (event) => {
  let data = {};
  try { data = event.data?.json() || {}; } catch { /* ignore */ }
  const options = {
    body: data.body || 'Новое уведомление от BookTrackerPro',
    icon: `${BASE}/icon-192.png`,
    badge: `${BASE}/icon-192.png`,
    vibrate: [200, 100, 200],
    tag: data.tag || 'btp-notification',
    data: { url: data.url || `${BASE}/` },
    actions: data.actions || [],
  };
  event.waitUntil(self.registration.showNotification(data.title || 'BookTrackerPro', options));
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const targetUrl = event.notification.data?.url || `${BASE}/`;
  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true })
      .then((clients) => {
        for (const client of clients) {
          if (client.url.startsWith(targetUrl) && 'focus' in client) return client.focus();
        }
        if (self.clients.openWindow) return self.clients.openWindow(targetUrl);
      })
  );
});