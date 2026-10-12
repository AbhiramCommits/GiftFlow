import { sleep } from './time';

export interface RetryOptions {
  attempts?: number;
  timeoutMs?: number;
  backoffMs?: number;
  onAttempt?: (attempt: number, error?: unknown) => void;
}

function timeoutError(ms: number): Error {
  return new Error(`Operation timed out after ${ms}ms`);
}

/**
 * Runs `operation` with a hard per-attempt timeout and bounded retries using
 * exponential backoff. The abort signal is passed through so cooperative
 * callers can cancel in-flight work.
 */
export async function withRetry<T>(
  operation: (signal: AbortSignal) => Promise<T>,
  options: RetryOptions = {},
): Promise<T> {
  const attempts = options.attempts ?? 2;
  const timeoutMs = options.timeoutMs ?? 8_000;
  const backoffMs = options.backoffMs ?? 200;

  let lastError: unknown;
  for (let attempt = 1; attempt <= attempts; attempt += 1) {
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout> | undefined;
    const timeoutPromise = new Promise<never>((_resolve, reject) => {
      timer = setTimeout(() => {
        controller.abort();
        reject(timeoutError(timeoutMs));
      }, timeoutMs);
    });
    try {
      const result = await Promise.race([operation(controller.signal), timeoutPromise]);
      options.onAttempt?.(attempt);
      return result;
    } catch (error) {
      lastError = error;
      options.onAttempt?.(attempt, error);
      if (attempt < attempts) {
        await sleep(backoffMs * 2 ** (attempt - 1));
      }
    } finally {
      if (timer) clearTimeout(timer);
    }
  }
  throw lastError instanceof Error ? lastError : new Error(String(lastError));
}
