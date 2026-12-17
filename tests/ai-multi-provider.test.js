// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import worker, { validateProxyUrl } from '../worker/worker.js';
import {
  getAiClient,
  getAiClientForTask,
  resolveAiTaskConfig,
  sanitizeAiSettingsForExport,
  mergeAiSettings,
  isAiConfigured,
  isAiModelConfigured,
  onAiUsage,
  accumulateAiUsage,
  formatAiCostUsd,
  AI_TASK_IDS,
  AI_PROVIDER_DEFAULT_ENDPOINTS,
} from '../ai.js';

afterEach(() => {
  vi.unstubAllGlobals();
});

function jsonResp(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

describe('worker /proxy universal CORS proxy', () => {
  it('validateProxyUrl allows public https and rejects http / private / local hosts', () => {
    expect(validateProxyUrl('https://openrouter.ai/api/v1/chat/completions').ok).toBe(true);
    expect(validateProxyUrl('http://openrouter.ai/api/v1').ok).toBe(false);
    expect(validateProxyUrl('https://localhost/v1').ok).toBe(false);
    expect(validateProxyUrl('https://127.0.0.1/v1').ok).toBe(false);
    expect(validateProxyUrl('https://192.168.0.10/v1').ok).toBe(false);
    expect(validateProxyUrl('https://10.0.0.1/v1').ok).toBe(false);
    expect(validateProxyUrl('https://172.16.5.4/v1').ok).toBe(false);
  });

  it('POST /proxy forwards to X-Target-Url with provider headers and returns CORS headers', async () => {
    const fn = vi.fn(() => jsonResp({ choices: [{ message: { content: 'hi' } }] }, 200));
    vi.stubGlobal('fetch', fn);

    const req = new Request('https://worker.example.com/proxy', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': 'Bearer or-key-123',
        'X-Target-Url': 'https://openrouter.ai/api/v1/chat/completions',
        'HTTP-Referer': 'https://maarkevich.github.io',
        'X-Title': 'BookTrackerPro',
      },
      body: JSON.stringify({ model: 'openai/gpt-4o-mini', messages: [] }),
    });
    const res = await worker.fetch(req, {}, {});
    expect(res.status).toBe(200);
    expect(res.headers.get('Access-Control-Allow-Origin')).toBe('*');
    expect(await res.json()).toEqual({ choices: [{ message: { content: 'hi' } }] });

    const [targetUrl, init] = fn.mock.calls[0];
    expect(targetUrl).toBe('https://openrouter.ai/api/v1/chat/completions');
    expect(init.headers.get('authorization')).toBe('Bearer or-key-123');
    expect(init.headers.get('http-referer')).toBe('https://maarkevich.github.io');
    expect(init.headers.get('x-title')).toBe('BookTrackerPro');
  });

  it('POST /proxy rejects SSRF target without calling upstream fetch', async () => {
    const fn = vi.fn();
    vi.stubGlobal('fetch', fn);
    const req = new Request('https://worker.example.com/proxy', {
      method: 'POST',
      headers: { 'X-Target-Url': 'https://127.0.0.1/secret' },
      body: '{}',
    });
    const res = await worker.fetch(req, {}, {});
    expect(res.status).toBe(400);
    expect(fn).not.toHaveBeenCalled();
  });
});

describe('OpenRouter provider & universal proxy client', () => {
  it('OpenRouter complete sends request to openrouter.ai/api/v1/chat/completions with referer headers', async () => {
    const fn = vi.fn(() => jsonResp({ choices: [{ message: { content: 'Готово' } }] }));
    vi.stubGlobal('fetch', fn);

    const client = getAiClient({
      provider: 'openrouter',
      apiKey: 'or-test-key',
      model: 'openai/gpt-4o-mini',
    });
    const text = await client.complete({ messages: [{ role: 'user', content: 'Привет' }] });
    expect(text).toBe('Готово');
    expect(AI_PROVIDER_DEFAULT_ENDPOINTS.openrouter).toBe('https://openrouter.ai/api/v1');
    const [url, init] = fn.mock.calls[0];
    expect(url).toBe('https://openrouter.ai/api/v1/chat/completions');
    expect(init.headers.Authorization).toBe('Bearer or-test-key');
    expect(init.headers['X-Title']).toBe('BookTrackerPro');
  });

  it('OpenRouter search uses plugins: [{ id: "web" }] and parses url_citation annotations', async () => {
    const fn = vi.fn(() => jsonResp({
      choices: [{
        message: {
          content: 'Найдены книги.',
          annotations: [
            {
              type: 'url_citation',
              url_citation: {
                url: 'https://www.litres.ru/book/master-i-margarita/',
                title: 'Мастер и Маргарита — ЛитРес',
                content: 'Роман Михаила Булгакова.',
              },
            },
          ],
        },
      }],
    }));
    vi.stubGlobal('fetch', fn);

    const client = getAiClient({
      provider: 'openrouter',
      apiKey: 'or-test-key',
      model: 'openai/gpt-4o-mini',
    });
    const results = await client.search({ query: 'Мастер и Маргарита', maxResults: 5 });
    expect(results).toHaveLength(1);
    expect(results[0]).toMatchObject({
      title: 'Мастер и Маргарита — ЛитРес',
      url: 'https://www.litres.ru/book/master-i-margarita/',
      snippet: 'Роман Михаила Булгакова.',
      source: 'litres.ru',
    });
    const body = JSON.parse(fn.mock.calls[0][1].body);
    expect(body.plugins).toEqual([{ id: 'web', max_results: 5 }]);
  });

  it('useProxy routes provider requests through Worker /proxy with X-Target-Url', async () => {
    const fn = vi.fn(() => jsonResp({ choices: [{ message: { content: 'ok' } }] }));
    vi.stubGlobal('fetch', fn);

    const client = getAiClient({
      provider: 'openrouter',
      apiKey: 'or-key',
      model: 'anthropic/claude-3.5-sonnet',
      useProxy: true,
      proxyUrl: 'https://my-worker.workers.dev/',
    });
    await client.complete({ messages: [{ role: 'user', content: 'test' }] });
    const [fetchUrl, init] = fn.mock.calls[0];
    expect(fetchUrl).toBe('https://my-worker.workers.dev/proxy');
    expect(init.headers['X-Target-Url']).toBe('https://openrouter.ai/api/v1/chat/completions');
  });

  it('fetchPage uses corsProxyUrl for non-xKiro providers (OpenRouter / Gemini / Anthropic)', async () => {
    const fn = vi.fn(() => jsonResp({
      ok: true, url: 'https://eksmo.ru/book/1', finalUrl: 'https://eksmo.ru/book/1',
      domain: 'eksmo.ru', status: 200, contentType: 'text/html', html: '<html></html>',
      truncated: false, redirected: false, warnings: [],
    }));
    vi.stubGlobal('fetch', fn);

    const client = getAiClient({
      provider: 'openrouter',
      apiKey: 'or-key',
      model: 'openai/gpt-4o-mini',
      proxyUrl: 'https://my-worker.workers.dev',
    });
    const page = await client.fetchPage({ url: 'https://eksmo.ru/book/1' });
    expect(page.domain).toBe('eksmo.ru');
    expect(fn.mock.calls[0][0]).toBe('https://my-worker.workers.dev/fetch');
  });
});

describe('Per-task AI model, profile, and prompt routing', () => {
  const multiSettings = {
    ai: {
      activeProfileId: 'or-main',
      corsProxyUrl: 'https://my-worker.workers.dev',
      profiles: [
        { id: 'or-main', name: 'OpenRouter', provider: 'openrouter', apiKey: 'or-key', model: 'openai/gpt-4o-mini' },
        { id: 'gem-alt', name: 'Gemini', provider: 'gemini', apiKey: 'gem-key', model: 'gemini-2.5-flash' },
      ],
      tasks: {
        search: { profileId: 'or-main', model: 'perplexity/sonar', prompt: 'Custom search prompt' },
        parse: { profileId: 'gem-alt', model: 'gemini-2.5-pro', prompt: '' },
        recommendations: { profileId: '', model: 'anthropic/claude-3.7-sonnet', prompt: 'Custom rec prompt' },
      },
    },
  };

  it('resolves distinct profiles, models, and prompts per task with fallback to defaults', () => {
    expect(AI_TASK_IDS).toEqual(['search', 'parse', 'fill', 'recommendations', 'review', 'reviewFix']);

    const searchCfg = resolveAiTaskConfig(multiSettings, 'search', 'Default search');
    expect(searchCfg.profile.provider).toBe('openrouter');
    expect(searchCfg.profile.model).toBe('perplexity/sonar');
    expect(searchCfg.profile.proxyUrl).toBe('https://my-worker.workers.dev');
    expect(searchCfg.prompt).toBe('Custom search prompt');

    const parseCfg = resolveAiTaskConfig(multiSettings, 'parse', 'Default parse');
    expect(parseCfg.profile.provider).toBe('gemini');
    expect(parseCfg.profile.model).toBe('gemini-2.5-pro');
    expect(parseCfg.prompt).toBe('Default parse');

    const recCfg = resolveAiTaskConfig(multiSettings, 'recommendations', 'Default rec');
    expect(recCfg.profile.provider).toBe('openrouter');
    expect(recCfg.profile.model).toBe('anthropic/claude-3.7-sonnet');
    expect(recCfg.prompt).toBe('Custom rec prompt');

    const fillCfg = resolveAiTaskConfig(multiSettings, 'fill', 'Default fill');
    expect(fillCfg.profile.provider).toBe('openrouter');
    expect(fillCfg.profile.model).toBe('openai/gpt-4o-mini');
    expect(fillCfg.prompt).toBe('Default fill');
  });

  it('getAiClientForTask routes requests using the task-specific model & provider', async () => {
    const fn = vi.fn(() => jsonResp({ candidates: [{ content: { parts: [{ text: '{}' }] } }] }));
    vi.stubGlobal('fetch', fn);

    const client = getAiClientForTask(multiSettings, 'parse');
    expect(client.provider).toBe('gemini');
    await client.complete({ messages: [{ role: 'user', content: 'parse me' }] });
    expect(fn.mock.calls[0][0]).toContain('models/gemini-2.5-pro:generateContent');
  });

  it('isAiConfigured & isAiModelConfigured recognize task-specific configuration', () => {
    const onlyTaskModel = {
      ai: {
        activeProfileId: 'or',
        profiles: [{ id: 'or', provider: 'openrouter', apiKey: 'k', model: '' }],
        tasks: { review: { model: 'openai/gpt-4o' } },
      },
    };
    expect(isAiConfigured(onlyTaskModel, 'review')).toBe(true);
    expect(isAiModelConfigured(onlyTaskModel, 'review')).toBe(true);
    expect(isAiModelConfigured(onlyTaskModel, 'fill')).toBe(false);
  });

  it('sanitizeAiSettingsForExport preserves tasks & corsProxyUrl without secrets, mergeAiSettings keeps local keys', () => {
    const exported = sanitizeAiSettingsForExport(multiSettings);
    expect(exported.corsProxyUrl).toBe('https://my-worker.workers.dev');
    expect(exported.tasks.search).toEqual({ profileId: 'or-main', model: 'perplexity/sonar', prompt: 'Custom search prompt' });
    expect(exported.profiles[0]).not.toHaveProperty('apiKey');
    expect(exported.profiles[1]).not.toHaveProperty('apiKey');

    const merged = mergeAiSettings(multiSettings, exported);
    expect(merged.ai.profiles[0].apiKey).toBe('or-key');
    expect(merged.ai.profiles[1].apiKey).toBe('gem-key');
    expect(merged.ai.tasks.search.model).toBe('perplexity/sonar');
  });
});

import { openAiModelPickerModal, formatModelContext, formatModelPricing, renderAiUsagePanelHtml } from '../app.js';

describe('Model catalog metadata & picker modal', () => {
  it('OpenRouter listModels extracts contextLength and pricing per 1M tokens', async () => {
    vi.stubGlobal('fetch', vi.fn(() => jsonResp({
      data: [
        {
          id: 'google/gemini-2.5-flash',
          name: 'Gemini 2.5 Flash',
          context_length: 1048576,
          pricing: { prompt: '0.00000015', completion: '0.0000006' },
        },
        {
          id: 'deepseek/deepseek-chat-v3-0324:free',
          name: 'DeepSeek V3 (free)',
          context_length: 131072,
          pricing: { prompt: '0', completion: '0' },
        },
      ],
    })));

    const client = getAiClient({ provider: 'openrouter', apiKey: 'or-key' });
    const models = await client.listModels();
    expect(models[0].contextLength).toBe(1048576);
    expect(models[0].pricing).toEqual({ promptPer1M: 0.15, completionPer1M: 0.6 });
    expect(models[1].contextLength).toBe(131072);
    expect(models[1].pricing).toEqual({ promptPer1M: 0, completionPer1M: 0 });
  });

  it('formatModelContext and formatModelPricing format K/M and prices cleanly', () => {
    expect(formatModelContext(128000)).toBe('128K');
    expect(formatModelContext(1048576)).toBe('1M');
    expect(formatModelPricing({ promptPer1M: 0, completionPer1M: 0 })).toMatchObject({ label: 'Бесплатно', isFree: true });
    expect(formatModelPricing({ promptPer1M: 0.15, completionPer1M: 0.6 })).toMatchObject({ label: '$0.15 / $0.6 за 1M', isFree: false, isBudget: true });
  });

  it('openAiModelPickerModal filters by search/chips, displays context/price, and selects model', () => {
    const models = [
      { id: 'deepseek/deepseek-chat:free', name: 'DeepSeek Free', contextLength: 128000, pricing: { promptPer1M: 0, completionPer1M: 0 }, description: 'Free chat model' },
      { id: 'anthropic/claude-3.7-sonnet', name: 'Claude 3.7 Sonnet', contextLength: 200000, pricing: { promptPer1M: 3, completionPer1M: 15 }, description: 'Premium model' },
    ];
    let picked = '';
    const overlay = openAiModelPickerModal({
      models,
      currentModel: 'anthropic/claude-3.7-sonnet',
      title: 'Тест каталога',
      onSelect: (id) => { picked = id; },
    });

    expect(overlay.textContent).toContain('Контекст: 128K');
    expect(overlay.textContent).toContain('Бесплатно');
    expect(overlay.textContent).toContain('$3.00 / $15.00 за 1M');

    const search = overlay.querySelector('#ai-mp-search');
    search.value = 'deepseek';
    search.dispatchEvent(new Event('input'));
    const cards = overlay.querySelectorAll('.ai-model-card');
    expect(cards).toHaveLength(1);
    cards[0].click();
    expect(picked).toBe('deepseek/deepseek-chat:free');
    expect(document.body.contains(overlay)).toBe(false);
  });
});

describe('AI API usage & USD cost accounting', () => {
  it('tracks requests, prompt/completion tokens, and USD cost across providers and renders Settings usage panel', async () => {
    const events = [];
    const unsub = onAiUsage((ev) => events.push(ev));
    try {
      // 1) OpenRouter response returning explicit usage.cost
      vi.stubGlobal('fetch', vi.fn(() => jsonResp({
        choices: [{ message: { content: 'Ответ OpenRouter' } }],
        usage: { prompt_tokens: 1200, completion_tokens: 300, total_tokens: 1500, cost: 0.00425 },
      })));
      const orClient = getAiClient({ provider: 'openrouter', apiKey: 'or-k', model: 'openai/gpt-4o-mini' });
      await orClient.complete({ messages: [{ role: 'user', content: 'Тест' }] });

      // 2) Gemini response with usageMetadata (cost calculated from model pricing)
      vi.stubGlobal('fetch', vi.fn(() => jsonResp({
        candidates: [{ content: { parts: [{ text: 'Ответ Gemini' }] } }],
        usageMetadata: { promptTokenCount: 2000, candidatesTokenCount: 1000, totalTokenCount: 3000 },
      })));
      const gemClient = getAiClient({ provider: 'gemini', apiKey: 'g-k', model: 'gemini-2.5-flash' });
      await gemClient.complete({ messages: [{ role: 'user', content: 'Тест 2' }] });

      expect(events).toHaveLength(2);
      expect(events[0]).toMatchObject({ provider: 'openrouter', promptTokens: 1200, completionTokens: 300, totalTokens: 1500, costUsd: 0.00425 });
      expect(events[1].totalTokens).toBe(3000);
      expect(events[1].costUsd).toBeGreaterThan(0);

      let stats = {};
      for (const ev of events) stats = accumulateAiUsage(stats, ev);

      expect(stats.requests).toBe(2);
      expect(stats.totalTokens).toBe(4500);
      expect(stats.costUsd).toBeCloseTo(0.00425 + (2000 * 0.15 + 1000 * 0.6) / 1e6, 7);
      expect(formatAiCostUsd(0)).toBe('$0.00');
      expect(formatAiCostUsd(stats.costUsd)).toMatch(/^\$0\.005/);

      const html = renderAiUsagePanelHtml(stats);
      expect(html).toContain('Расход и статистика API');
      expect(html).toContain('4');
      expect(html).toContain('openai/gpt-4o-mini');
      expect(html).toContain('gemini-2.5-flash');
    } finally {
      unsub();
    }
  });
});
