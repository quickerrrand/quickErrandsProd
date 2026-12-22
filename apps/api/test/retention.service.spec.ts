import { describe, expect, it, vi } from "vitest";
import { RetentionService, RETENTION_SCHEDULE } from "../src/modules/retention/retention.service";

describe("RetentionService", () => {
  it("prunes session-set members whose refresh family has expired", async () => {
    const sets = new Map([["account_sessions:a1", new Set(["live", "dead"])]]);
    const kv = new Map([["refresh_family:live", "a1"]]);
    const redis = {
      scan: vi.fn(async () => ["0", [...sets.keys()]]),
      smembers: vi.fn(async (k: string) => [...(sets.get(k) ?? [])]),
      get: vi.fn(async (k: string) => kv.get(k) ?? null),
      srem: vi.fn(async (k: string, m: string) => (sets.get(k)!.delete(m) ? 1 : 0)),
    };
    const svc = new RetentionService({} as any, {} as any, redis as any);
    await expect(svc.pruneSessionSets()).resolves.toBe(1);
    expect([...sets.get("account_sessions:a1")!]).toEqual(["live"]);
  });

  it("isolates failing rules and reports them as -1", async () => {
    const ds = { query: vi.fn().mockRejectedValue(new Error("db down")) };
    const result = await new RetentionService(ds as any, {} as any).runOnce();
    expect(result).toMatchObject({ runnerLocations: -1, chatMessages: -1, sessionSetMembers: 0 });
    expect(RETENTION_SCHEDULE).toMatchObject({ runnerLocationDays: 30, chatAfterOrderClosedDays: 180, expiredQuoteDays: 7 });
  });
});
