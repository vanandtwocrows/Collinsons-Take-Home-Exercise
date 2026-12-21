/**
 * Minimal HTTP client for Open-Meteo with retry support.
 *
 * Policy:
 *  - Up to `maxAttempts` total attempts per call (default 3, configurable).
 *  - 4xx responses are NOT retried (the request is bad; retrying won't help).
 *  - 5xx responses and network errors ARE retried with linear backoff.
 *  - After the final attempt the error is rethrown — we deliberately do NOT
 *    fall back to stale data (per the design decision in docs/implementation-plan.md).
 */

export type FetchJson = (url: string) => Promise<unknown>;

export class UpstreamError extends Error {
  constructor(
    message: string,
    readonly status?: number,
    readonly reason?: string,
    readonly retryable: boolean = true,
  ) {
    super(message);
    this.name = 'UpstreamError';
  }
}

export interface FetcherOptions {
  maxAttempts: number;
  timeoutMs: number;
  backoffMs: number;
}

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

export function createFetcher(opts: FetcherOptions): FetchJson {
  return async (url: string): Promise<unknown> => {
    let lastError: unknown;

    for (let attempt = 1; attempt <= opts.maxAttempts; attempt++) {
      try {
        const res = await fetch(url, { signal: AbortSignal.timeout(opts.timeoutMs) });

        let body: any = null;
        try {
          body = await res.json();
        } catch {
          /* non-JSON body — handled by the !res.ok branch below */
        }

        if (body?.error === true) {
          throw new UpstreamError(
            `Open-Meteo error: ${body.reason ?? res.statusText}`,
            res.status,
            body.reason,
            res.status >= 500,
          );
        }
        if (!res.ok) {
          throw new UpstreamError(
            `HTTP ${res.status} ${res.statusText}`,
            res.status,
            undefined,
            res.status >= 500,
          );
        }
        return body;
      } catch (err) {
        if (err instanceof UpstreamError && !err.retryable) throw err;
        lastError = err;
        if (attempt < opts.maxAttempts) {
          await sleep(opts.backoffMs * attempt);
        }
      }
    }

    throw lastError instanceof Error
      ? new UpstreamError(`Failed after ${opts.maxAttempts} attempts: ${lastError.message}`, undefined, undefined, false)
      : lastError;
  };
}
