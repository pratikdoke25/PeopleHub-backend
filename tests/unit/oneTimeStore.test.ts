import { afterEach, describe, expect, it, vi } from 'vitest';
import { env } from '../../src/config/env';
import { OneTimeStore } from '../../src/modules/sso/one-time-store.service';

/** In tests the store uses process memory (the fallback when Redis is unavailable). */
describe('OneTimeStore (memory fallback)', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it('should return a value only once', async () => {
    const store = new OneTimeStore(env);
    await store.set('key', 'value', 60);

    expect(await store.take('key')).toBe('value');
    expect(await store.take('key')).toBeNull();
  });

  it('should not return a value after it expires', async () => {
    vi.useFakeTimers();
    const store = new OneTimeStore(env);
    await store.set('key', 'value', 60);

    vi.advanceTimersByTime(60_000);

    expect(await store.take('key')).toBeNull();
  });

  it('should drop expired values that were never taken, so memory does not grow forever', async () => {
    vi.useFakeTimers();
    const store = new OneTimeStore(env);
    for (let i = 0; i < 100; i += 1) {
      await store.set(`abandoned-${i}`, 'value', 60);
    }

    vi.advanceTimersByTime(61_000);
    await store.set('new', 'value', 60);

    const memory = (store as unknown as { memory: Map<string, unknown> }).memory;
    expect([...memory.keys()]).toEqual(['new']);
  });
});
