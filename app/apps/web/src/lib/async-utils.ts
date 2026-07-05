import { ApiError } from "@/lib/api/client";

/** Run async workers over items with a fixed concurrency cap. */
export async function runWithConcurrency<T, R>(
  items: readonly T[],
  limit: number,
  worker: (item: T, index: number) => Promise<R>,
): Promise<R[]> {
  if (items.length === 0) return [];

  const results = new Array<R>(items.length);
  let nextIndex = 0;

  async function runWorker(): Promise<void> {
    for (;;) {
      const index = nextIndex;
      nextIndex += 1;
      if (index >= items.length) return;
      results[index] = await worker(items[index], index);
    }
  }

  await Promise.all(
    Array.from({ length: Math.min(Math.max(1, limit), items.length) }, () => runWorker()),
  );
  return results;
}

/** Retry when the API returns HTTP 429 (rate limit). */
export async function retryOnRateLimit<T>(
  fn: () => Promise<T>,
  options?: { maxAttempts?: number; baseDelayMs?: number },
): Promise<T> {
  const maxAttempts = options?.maxAttempts ?? 4;
  const baseDelayMs = options?.baseDelayMs ?? 800;
  let lastError: unknown;

  for (let attempt = 0; attempt < maxAttempts; attempt += 1) {
    try {
      return await fn();
    } catch (err) {
      lastError = err;
      if (
        attempt < maxAttempts - 1 &&
        err instanceof ApiError &&
        err.status === 429
      ) {
        await new Promise((resolve) => {
          setTimeout(resolve, baseDelayMs * 2 ** attempt + Math.random() * 250);
        });
        continue;
      }
      throw err;
    }
  }

  throw lastError;
}
