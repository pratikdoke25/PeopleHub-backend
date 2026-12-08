import { Inject, Injectable } from '@nestjs/common';
import Redis from 'ioredis';
import { appConfig, type AppConfig } from '../../config/app.config';
import { logger } from '../../common/logger/logger';

/**
 * Short-lived key/value store for values that may be used only once (SSO login state, SSO
 * exchange codes). Uses Redis so every API instance sees the same values, and falls back to
 * process memory when Redis is unavailable (tests, local runs without Docker).
 */
@Injectable()
export class OneTimeStore {
  private redis: Redis | null = null;
  private readonly memory = new Map<string, { value: string; expiresAt: number }>();

  constructor(@Inject(appConfig.KEY) private readonly config: AppConfig) {
    if (this.config.NODE_ENV === 'test') {
      return;
    }
    this.redis = new Redis(this.config.REDIS_URL, { lazyConnect: true, maxRetriesPerRequest: 1 });
    this.redis.on('error', () => undefined); // Failures are handled per call (memory fallback).
    this.redis.connect().catch((error: unknown) => {
      logger.warn('⚠️  Redis unavailable for the one-time store; using process memory:', error);
    });
  }

  public async set(key: string, value: string, ttlSeconds: number): Promise<void> {
    if (this.redis?.status === 'ready') {
      await this.redis.set(key, value, 'EX', ttlSeconds);
      return;
    }
    const now = Date.now();
    // Drop expired values (e.g. abandoned sign-ins); otherwise memory would grow without limit.
    for (const [storedKey, entry] of this.memory) {
      if (entry.expiresAt <= now) {
        this.memory.delete(storedKey);
      }
    }
    this.memory.set(key, { value, expiresAt: now + ttlSeconds * 1000 });
  }

  /** Returns the value and deletes it in one step, so a second call gets null. */
  public async take(key: string): Promise<string | null> {
    if (this.redis?.status === 'ready') {
      return this.redis.getdel(key);
    }
    const entry = this.memory.get(key);
    this.memory.delete(key);
    return entry && entry.expiresAt > Date.now() ? entry.value : null;
  }
}
