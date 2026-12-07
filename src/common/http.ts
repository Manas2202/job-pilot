export class HttpError extends Error {
  constructor(
    public readonly status: number,
    public readonly url: string,
  ) {
    super(`HTTP ${status} for ${url}`);
  }
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export interface RetryOptions {
  retries?: number;
  baseDelayMs?: number;
  timeoutMs?: number;
}

/** fetch with timeout + exponential backoff on network errors, 429 and 5xx. 4xx fails fast. */
export async function fetchWithRetry(url: string, init: RequestInit = {}, opts: RetryOptions = {}): Promise<Response> {
  const { retries = 3, baseDelayMs = 500, timeoutMs = 20_000 } = opts;
  let lastErr: unknown;
  for (let attempt = 0; attempt <= retries; attempt++) {
    try {
      const res = await fetch(url, {
        ...init,
        headers: { 'user-agent': 'job-pilot/0.1 (personal job search)', ...(init.headers ?? {}) },
        signal: AbortSignal.timeout(timeoutMs),
      });
      if (res.status === 429 || res.status >= 500) throw new HttpError(res.status, url);
      if (!res.ok) {
        // Non-retryable client error.
        const err = new HttpError(res.status, url);
        (err as HttpError & { fatal?: boolean }).fatal = true;
        throw err;
      }
      return res;
    } catch (e) {
      lastErr = e;
      if ((e as { fatal?: boolean }).fatal) throw e;
      if (attempt < retries) await sleep(baseDelayMs * 2 ** attempt + Math.random() * 250);
    }
  }
  throw lastErr;
}

/** Like fetchWithRetry, but the body is read inside the same timeout and retry loop. */
export async function fetchJson<T>(url: string, init: RequestInit = {}, opts: RetryOptions = {}): Promise<T> {
  const { retries = 3, baseDelayMs = 500 } = opts;
  let lastErr: unknown;
  for (let attempt = 0; attempt <= retries; attempt++) {
    try {
      const res = await fetchWithRetry(url, init, { ...opts, retries: 0 });
      return (await res.json()) as T;
    } catch (e) {
      lastErr = e;
      if ((e as { fatal?: boolean }).fatal) throw e;
      if (attempt < retries) await sleep(baseDelayMs * 2 ** attempt + Math.random() * 250);
    }
  }
  throw lastErr;
}
