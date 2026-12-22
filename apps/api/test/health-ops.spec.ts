import { describe, it, expect, vi } from "vitest";
import { HealthService, shippedMigrationTimestamps } from "../src/modules/health/health.service";
import { countWebhookVerificationFailures, recordWebhookVerificationFailure } from "../src/modules/health/ops-counters";
import { redact, redactString } from "../src/common/logging/redact";
import { scrubEvent } from "../src/common/logging/sentry";

const redisOk = () => ({ ping: vi.fn().mockResolvedValue("PONG"), mget: vi.fn().mockResolvedValue(["2", null]) }) as any;

describe("HealthService.checkReadiness", () => {
  it("is ready only when every shipped migration is applied", async () => {
    const all = shippedMigrationTimestamps().map((timestamp) => ({ timestamp }));
    expect(all.length).toBeGreaterThan(0);
    const ds = { query: vi.fn(async (sql: string) => (sql.includes("migrations") ? all : [{ "?column?": 1 }])) } as any;
    expect((await new HealthService(ds, redisOk()).checkReadiness()).status).toBe("ready");

    const missingOne = { query: vi.fn(async (sql: string) => (sql.includes("migrations") ? all.slice(1) : [])) } as any;
    const r = await new HealthService(missingOne, redisOk()).checkReadiness();
    expect(r).toMatchObject({ status: "not_ready", pendingMigrations: 1 });
  });

  it("is not ready when the database is down", async () => {
    const ds = { query: vi.fn().mockRejectedValue(new Error("down")) } as any;
    expect(await new HealthService(ds, redisOk()).checkReadiness()).toMatchObject({ status: "not_ready", database: "unhealthy", pendingMigrations: null });
  });
});

describe("HealthService.opsSummary", () => {
  it("returns counts and treats a missing reconciliation table as null", async () => {
    const ds = {
      query: vi.fn(async (sql: string) => {
        if (sql.includes("to_regclass")) return [{ exists: false }];
        if (sql.includes("'FAILED'")) return [{ count: "3" }];
        if (sql.includes("'PENDING'")) return [{ count: "1" }];
        return [{ count: "0" }];
      }),
    } as any;
    const s = await new HealthService(ds, redisOk()).opsSummary();
    expect(s).toMatchObject({ outboxFailed: 3, outboxPendingOver5m: 1, jobsSearchingOver10m: 0, reconciliationOpen: null, webhookSignatureFailuresLastHour: 2 });
  });
});

describe("webhook failure counter", () => {
  it("increments an expiring hour bucket and never throws", async () => {
    const exec = vi.fn().mockResolvedValue([]);
    const multi = { incr: vi.fn().mockReturnThis(), expire: vi.fn().mockReturnThis(), exec };
    await recordWebhookVerificationFailure({ multi: () => multi } as any, new Date("2026-12-22T10:30:00Z"));
    expect(multi.incr).toHaveBeenCalledWith("ops:webhook_sig_fail:2026-12-22T10");
    expect(multi.expire).toHaveBeenCalledWith("ops:webhook_sig_fail:2026-12-22T10", 7200);
    await expect(recordWebhookVerificationFailure({ multi: () => { throw new Error("x"); } } as any)).resolves.toBeUndefined();
    const mget = vi.fn().mockResolvedValue(["4", "1"]);
    expect(await countWebhookVerificationFailures({ mget } as any, new Date("2026-12-22T10:30:00Z"))).toBe(5);
    expect(mget).toHaveBeenCalledWith("ops:webhook_sig_fail:2026-12-22T10", "ops:webhook_sig_fail:2026-12-22T09");
  });
});

describe("log redaction", () => {
  it("removes secrets, masks phone/email and coarsens coordinates", () => {
    const out = redact({
      password: "hunter2", pin: "1234", otpCode: "555555", authorization: "Bearer abc", refreshToken: "x",
      phone: "+2348031234567", email: "ada@example.com", lat: 6.524379, lng: 3.379206,
      note: "call 08031234567 or ada@example.com", reasonCode: "FRAUD", earnings: 500, nested: { cookie: "sid=1" },
    }) as any;
    expect(out).toMatchObject({ password: "[REDACTED]", pin: "[REDACTED]", otpCode: "[REDACTED]", authorization: "[REDACTED]", refreshToken: "[REDACTED]", reasonCode: "FRAUD", earnings: 500, lat: 6.52, lng: 3.38 });
    expect(out.nested.cookie).toBe("[REDACTED]");
    expect(out.phone).not.toContain("1234567");
    expect(out.email).toBe("a***@example.com");
    expect(out.note).not.toMatch(/08031234567|ada@/);
    expect(redactString("Authorization: Bearer eyJhbGciOi.eyJzdWIi.sig")).not.toContain("eyJ");
  });

  it("scrubs Sentry events", () => {
    const e = scrubEvent({ type: undefined, message: "otp for 08031234567", user: { id: "u1", email: "a@b.co", ip_address: "1.2.3.4" }, request: { cookies: { a: "b" }, data: "{pin:1}", headers: { authorization: "Bearer t", "user-agent": "x" } } } as any);
    expect(e.request?.cookies).toBeUndefined();
    expect(e.request?.data).toBeUndefined();
    expect(e.request?.headers?.authorization).toBe("[REDACTED]");
    expect(e.user).toEqual({ id: "u1" });
    expect(e.message).not.toContain("08031234567");
  });
});

describe("JsonLogger", () => {
  it("writes one redacted JSON line with context and request id", async () => {
    const { JsonLogger } = await import("../src/common/logging/json-logger");
    const { requestContext } = await import("../src/common/logging/request-context");
    const out = vi.spyOn(process.stdout, "write").mockImplementation(() => true);
    const err = vi.spyOn(process.stderr, "write").mockImplementation(() => true);
    const logger = new JsonLogger("api");
    requestContext.run({ requestId: "req-12345678" }, () => logger.log("OTP sent to 08031234567", "AuthService"));
    logger.error("boom", "Error: boom\n    at x", "PaymentsService");
    logger.debug("hidden");
    const line = JSON.parse(String(out.mock.calls[0][0]));
    expect(line).toMatchObject({ level: "log", service: "api", context: "AuthService", requestId: "req-12345678" });
    expect(line.msg).not.toContain("08031234567");
    expect(JSON.parse(String(err.mock.calls[0][0]))).toMatchObject({ level: "error", context: "PaymentsService", stack: "Error: boom\n    at x" });
    expect(out).toHaveBeenCalledTimes(1);
    out.mockRestore();
    err.mockRestore();
  });
});
