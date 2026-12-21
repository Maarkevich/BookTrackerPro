// @vitest-environment jsdom
import 'fake-indexeddb/auto';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  openDB, putBook, putCollection, loadCollections,
  repairDanglingRefs, requestPersistentStorage,
} from '../db.js';
import {
  inspectAppCaches, openSelectiveCacheModal, shouldShowBackupReminder,
} from '../app.js';

afterEach(() => {
  document.body.innerHTML = '';
  vi.restoreAllMocks();
});

describe('Выборочная очистка кеша и защита хранилища (v3.9.17)', () => {
  it('inspectAppCaches и openSelectiveCacheModal не падают с ReferenceError и мгновенно показывают 8 категорий без зависания', async () => {
    // Эмулируем Cache Storage с 2 кешами (shell + covers)
    const mockCacheStore = new Map([
      ['btp-v3.9.17', [
        { req: '/BookTrackerPro/app.js', headers: { get: (k) => k === 'content-length' ? '4096' : null } },
      ]],
      ['btp-covers-v1', [
        { req: 'https://example.com/c1.jpg', headers: { get: (k) => k === 'content-length' ? '2048' : null } },
      ]],
    ]);
    const origCaches = globalThis.caches;
    globalThis.caches = {
      keys: async () => [...mockCacheStore.keys()],
      open: async (name) => ({
        keys: async () => (mockCacheStore.get(name) || []).map((x) => x.req),
        match: async (req) => {
          const item = (mockCacheStore.get(name) || []).find((x) => x.req === req);
          return item ? { headers: item.headers, clone: () => ({ blob: async () => ({ size: 512 }) }) } : null;
        },
      }),
      delete: async (name) => mockCacheStore.delete(name),
    };

    try {
      const cats = await inspectAppCaches();
      expect(cats).toHaveLength(8);
      expect(cats.find((c) => c.id === 'sw_shell')?.count).toBe(1);
      expect(cats.find((c) => c.id === 'sw_covers')?.count).toBe(1);

      openSelectiveCacheModal();
      // Даём промисам inspectAppCaches и фонового замера завершиться
      await new Promise((r) => setTimeout(r, 60));

      const body = document.querySelector('#cm-body');
      expect(body).not.toBeNull();
      // Не должно зависнуть на «Загружаю список категорий...»
      expect(body.textContent).not.toContain('Загружаю список категорий');
      const checkboxes = body.querySelectorAll('#cm-list input[type="checkbox"]');
      expect(checkboxes.length).toBe(8);
      // Проверяем, что фоновый замер обновил размер для sw_shell (4.0 КБ)
      const shellSize = body.querySelector('[data-cm-size="sw_shell"]')?.textContent || '';
      expect(shellSize).toContain('4.0 КБ');
    } finally {
      globalThis.caches = origCaches;
    }
  });

  it('requestPersistentStorage запрашивает navigator.storage.persist() и возвращает статус + estimate', async () => {
    const origStorage = navigator.storage;
    Object.defineProperty(navigator, 'storage', {
      configurable: true,
      value: {
        persisted: vi.fn().mockResolvedValueOnce(false),
        persist: vi.fn().mockResolvedValueOnce(true),
        estimate: vi.fn().mockResolvedValueOnce({ usage: 102400, quota: 104857600 }),
      },
    });
    try {
      const res = await requestPersistentStorage();
      expect(res).toEqual({ supported: true, persisted: true, requested: true, usage: 102400, quota: 104857600 });
    } finally {
      Object.defineProperty(navigator, 'storage', { configurable: true, value: origStorage });
    }
  });

  it('shouldShowBackupReminder срабатывает при >= 5 книг и отсутствии копии > 7 дней, уважает snooze', () => {
    const now = 1_700_000_000_000;
    expect(shouldShowBackupReminder(4, 0, 0, now)).toBe(false);
    expect(shouldShowBackupReminder(5, 0, 0, now)).toBe(true);
    expect(shouldShowBackupReminder(5, now - 2 * 86400000, 0, now)).toBe(false);
    expect(shouldShowBackupReminder(5, now - 8 * 86400000, 0, now)).toBe(true);
    expect(shouldShowBackupReminder(5, 0, now + 86400000, now)).toBe(false);
  });

  it('repairDanglingRefs не стирает подборки, если чтение store books завершилось ошибкой', async () => {
    await putBook({ id: 'keep-b1', title: 'Книга 1', author: 'Автор' });
    await putCollection({ id: 'keep-col1', name: 'Подборка', bookIds: ['keep-b1'] });

    const db = await openDB();
    const origTx = db.transaction.bind(db);
    vi.spyOn(db, 'transaction').mockImplementation((stores, mode) => {
      const tx = origTx(stores, mode);
      if (stores === 'books' && mode === 'readonly') {
        const origStore = tx.objectStore.bind(tx);
        tx.objectStore = (name) => {
          const st = origStore(name);
          st.getAll = () => {
            const fakeReq = { onsuccess: null, onerror: null, error: new Error('IDB read failed') };
            setTimeout(() => fakeReq.onerror?.(), 0);
            return fakeReq;
          };
          return st;
        };
      }
      return tx;
    });

    const cleaned = await repairDanglingRefs();
    expect(cleaned).toBe(0);
    vi.restoreAllMocks();

    const cols = await loadCollections();
    const col = cols.find((c) => c.id === 'keep-col1');
    expect(col?.bookIds).toEqual(['keep-b1']);
  });
});
