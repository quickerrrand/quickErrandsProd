import { afterAll, beforeAll, describe, expect, it } from "vitest";
import Redis from "ioredis";
import { RedisThrottlerStorage } from "../src/common/throttler/redis-throttler.storage";

const redis = new Redis({ host: process.env.REDIS_HOST, port: Number(process.env.REDIS_PORT), password: process.env.REDIS_PASSWORD || undefined, lazyConnect: true, maxRetriesPerRequest: 1 });
let reachable = false;

describe("RedisThrottlerStorage (real Redis)", () => {
  beforeAll(async () => {
    reachable = await redis.connect().then(() => true, () => false);
  });
  afterAll(async () => {
    if (reachable) await redis.quit();
  });

  it("counts hits in a shared window and blocks past the limit", async (ctx) => {
    if (!reachable) return ctx.skip();
    const storage = new RedisThrottlerStorage(redis);
    const key = `test-${Date.now()}-${Math.random()}`;
    const results = [];
    for (let i = 0; i < 4; i++) results.push(await storage.increment(key, 60_000, 3, 30_000, "login"));
    expect(results.map((r) => r.totalHits)).toEqual([1, 2, 3, 4]);
    expect(results.slice(0, 3).every((r) => !r.isBlocked)).toBe(true);
    expect(results[3].isBlocked).toBe(true);
    expect(results[3].timeToBlockExpire).toBeGreaterThan(0);
    expect(results[0].timeToExpire).toBeLessThanOrEqual(60);
  });
});
