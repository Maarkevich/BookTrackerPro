// ═══════════════════════════════════════════════════════════════════
// 🔖 3.9.6 — Search Orchestrator: интеграция и PWA-контракт.
//
// Что доказывают тесты:
//   — app.js реально использует rankSearchResults() в обоих поисках
//     (интернет-поиск searchBooks и AI-поиск searchXkiro);
//   — AI-поиск ранжируется ПОСЛЕ фильтрации источников (иначе
//     отброшенные дубликаты вернулись бы в выдачу);
//   — search-rank.js добавлен в app shell Service Worker, значит модуль
//     доступен при холодном оффлайн-старте;
//   — ни один статический импорт app.js не отсутствует в SHELL_ASSETS
//     (защита от «добавили модуль — забыли прекеш → оффлайн не стартует»).
// ═══════════════════════════════════════════════════════════════════
// @vitest-environment node
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const read = (rel) => readFileSync(fileURLToPath(new URL(`../${rel}`, import.meta.url)), 'utf8');

const APP = read('app.js');
const SW = read('sw.js');

/** SHELL_ASSETS из исходника sw.js с интерполяцией ${BASE}. */
function shellAssets() {
  const base = (SW.match(/const\s+BASE\s*=\s*'([^']+)'/) || [])[1] || '';
  const block = SW.match(/const\s+SHELL_ASSETS\s*=\s*\[\s*([\s\S]*?)\s*\];/);
  if (!block) throw new Error('SHELL_ASSETS не найден в sw.js');
  return [...block[1].matchAll(/`([^`]+)`|'([^']+)'|"([^"]+)"/g)]
    .map((m) => m[1] || m[2] || m[3])
    .map((u) => u.replace(/\$\{BASE\}/g, base));
}

/** Статические импорты локальных модулей: from './x.js'. */
function staticImports(source) {
  return [...source.matchAll(/from\s+'\.\/([\w.\-]+\.js)'/g)].map((m) => m[1]);
}

describe('3.9.6: Search Orchestrator подключён к поиску', () => {
  it('app.js импортирует rankSearchResults из search-rank.js', () => {
    expect(APP).toMatch(/import\s*\{\s*rankSearchResults\s*\}\s*from\s*'\.\/search-rank\.js'/);
  });

  it('интернет-поиск (handleWebSearch) ранжирует результаты searchBooks', () => {
    const fn = APP.slice(APP.indexOf('async function handleWebSearch()'));
    const body = fn.slice(0, fn.indexOf('\n}\n'));
    expect(body).toMatch(/rankSearchResults\(await searchBooks\(/);
  });

  it('AI-поиск ранжирует после filterSourceResults и до проверки длины', () => {
    const fn = APP.slice(APP.indexOf('async function handleAiBookSearch('));
    const body = fn.slice(0, fn.indexOf('\n}\n'));
    const filterAt = body.indexOf('filterSourceResults(results)');
    const rankAt = body.indexOf('rankSearchResults(results,');
    const emptyAt = body.indexOf('results.length === 0');
    expect(filterAt).toBeGreaterThan(-1);
    expect(rankAt).toBeGreaterThan(-1);
    expect(rankAt).toBeGreaterThan(filterAt);
    expect(emptyAt).toBeGreaterThan(-1);
    expect(rankAt).toBeLessThan(emptyAt);
  });

  it('ISBN-запрос AI-поиска передаётся в ranking как queryIsbn', () => {
    const fn = APP.slice(APP.indexOf('async function handleAiBookSearch('));
    const body = fn.slice(0, fn.indexOf('\n}\n'));
    expect(body).toMatch(/isIsbnQuery \? cleanISBN\(query\) : ''/);
    expect(body).toMatch(/queryIsbn: isIsbnQuery \? cleanISBN\(query\) : ''/);
  });
});

describe('3.9.6: PWA/offline-контракт модуля search-rank.js', () => {
  it('search-rank.js входит в app shell (критический ресурс, не .png)', () => {
    const assets = shellAssets();
    expect(assets).toContain('/BookTrackerPro/search-rank.js');
    const entry = assets.find((u) => u.endsWith('/search-rank.js'));
    expect(entry.endsWith('.png')).toBe(false);
  });

  it('все статические импорты app.js присутствуют в app shell', () => {
    const assets = shellAssets();
    const cached = new Set(assets.map((u) => u.split('/').pop()));
    const missing = [...new Set(staticImports(APP))].filter((m) => !cached.has(m));
    expect(missing, `не прекешены: ${missing.join(', ')}`).toEqual([]);
  });

  it('CACHE_NAME обновлён и синхронизирован с version.json/package.json', () => {
    const cache = (SW.match(/const\s+CACHE_NAME\s*=\s*'([^']+)'/) || [])[1];
    const meta = JSON.parse(read('version.json'));
    const pkg = JSON.parse(read('package.json'));
    expect(cache).toBe(meta.cache);
    // version.json и package.json обязаны совпадать; кеш выводится из версии
    expect(meta.version).toBe(pkg.version);
    expect(cache).toBe(`btp-v${meta.version}`);
  });

  it('search-rank.js — чистый модуль: без сети, DOM и IndexedDB', () => {
    const src = read('search-rank.js');
    expect(src).not.toMatch(/\bfetch\s*\(/);
    expect(src).not.toMatch(/\bdocument\b|\bwindow\b/);
    expect(src).not.toMatch(/indexedDB|openDB/);
  });
});
