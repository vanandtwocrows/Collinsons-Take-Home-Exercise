import { afterEach, describe, expect, it, vi } from 'vitest';
import { createFetcher } from '../src/utils/http';

const opts = { maxAttempts: 3, timeoutMs: 1000, backoffMs: 1 };

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('fetch retry policy', () => {
  it('retries 5xx and succeeds on a later attempt', async () => {
    let n = 0;
    const mock = vi.fn(async () => {
      n++;
      if (n < 3) return new Response('{"error":true,"reason":"upstream hiccup"}', { status: 500 });
      return new Response('{"ok":true}', { status: 200 });
    });
    vi.stubGlobal('fetch', mock);

    const fetchJson = createFetcher(opts);
    const body = (await fetchJson('https://x.test/v1/forecast')) as { ok: boolean };
    expect(body.ok).toBe(true);
    expect(mock).toHaveBeenCalledTimes(3);
  });

  it('does NOT retry 4xx (the request is bad, retrying will not help)', async () => {
    const mock = vi.fn(
      async () => new Response('{"error":true,"reason":"Cannot initialize WeatherVariable"}', { status: 400 }),
    );
    vi.stubGlobal('fetch', mock);

    const fetchJson = createFetcher(opts);
    await expect(fetchJson('https://x.test/v1/forecast')).rejects.toThrow(/Cannot initialize/);
    expect(mock).toHaveBeenCalledTimes(1);
  });

  it('gives up after maxAttempts total attempts', async () => {
    const mock = vi.fn(async () => {
      throw new TypeError('network down');
    });
    vi.stubGlobal('fetch', mock);

    const fetchJson = createFetcher(opts);
    await expect(fetchJson('https://x.test/v1/forecast')).rejects.toThrow(/Failed after 3 attempts/);
    expect(mock).toHaveBeenCalledTimes(3);
  });
});
