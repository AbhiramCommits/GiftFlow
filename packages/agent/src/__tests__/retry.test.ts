import { describe, expect, it } from 'vitest';
import { withRetry } from '../utils/retry';

describe('withRetry', () => {
  it('returns the first successful result without retrying', async () => {
    let calls = 0;
    const value = await withRetry(async () => {
      calls += 1;
      return 42;
    });
    expect(value).toBe(42);
    expect(calls).toBe(1);
  });

  it('retries a transient failure with exponential backoff', async () => {
    let calls = 0;
    const attempts: number[] = [];
    const value = await withRetry(
      async () => {
        calls += 1;
        if (calls < 3) throw new Error('flaky');
        return 'ok';
      },
      { attempts: 3, backoffMs: 1, onAttempt: (n) => attempts.push(n) },
    );
    expect(value).toBe('ok');
    expect(calls).toBe(3);
    expect(attempts).toEqual([1, 2, 3]);
  });

  it('throws after exhausting attempts', async () => {
    let calls = 0;
    await expect(
      withRetry(
        async () => {
          calls += 1;
          throw new Error('always');
        },
        { attempts: 2, backoffMs: 1 },
      ),
    ).rejects.toThrow('always');
    expect(calls).toBe(2);
  });

  it('aborts and rejects an operation that exceeds the timeout', async () => {
    let aborted = false;
    await expect(
      withRetry(
        (signal) =>
          new Promise((_resolve, reject) => {
            signal.addEventListener('abort', () => {
              aborted = true;
              reject(new Error('aborted'));
            });
          }),
        { attempts: 1, timeoutMs: 20 },
      ),
    ).rejects.toThrow();
    expect(aborted).toBe(true);
  });
});
