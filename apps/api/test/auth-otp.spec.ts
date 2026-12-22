import { afterAll, beforeAll, describe, expect, it } from "vitest";
import Redis from "ioredis";
import { OtpService } from "../src/modules/auth/otp.service";

const redis = new Redis({ host: process.env.REDIS_HOST, port: Number(process.env.REDIS_PORT), password: process.env.REDIS_PASSWORD || undefined, lazyConnect: true, maxRetriesPerRequest: 1 });
let reachable = false;
const config = { get: () => "super-secret-key-that-is-at-least-32-chars-long" } as any;

describe("OtpService (real Redis)", () => {
  beforeAll(async () => {
    reachable = await redis.connect().then(() => true, () => false);
  });
  afterAll(async () => {
    if (reachable) await redis.quit();
  });
  const phone = () => `+23480${Math.floor(10_000_000 + Math.random() * 89_999_999)}`;

  it("verifies once, stores only a hash, and enforces resend cooldown", async (ctx) => {
    if (!reachable) return ctx.skip();
    const otp = new OtpService(redis, config);
    const p = phone();
    const code = await otp.issue("verify_phone", p);
    expect(code).toMatch(/^\d{6}$/);
    expect(JSON.stringify(await redis.hgetall(`otp:verify_phone:${p}`))).not.toContain(code);
    await expect(otp.issue("verify_phone", p)).rejects.toThrow("wait");
    expect(await otp.verify("reset_password", p, code)).toBe(false); // purpose-bound
    expect(await otp.verify("verify_phone", p, code)).toBe(true);
    expect(await otp.verify("verify_phone", p, code)).toBe(false); // single use
  });

  it("burns the code after 5 wrong attempts", async (ctx) => {
    if (!reachable) return ctx.skip();
    const otp = new OtpService(redis, config);
    const p = phone();
    const code = await otp.issue("reset_password", p);
    const wrong = code === "000000" ? "111111" : "000000";
    for (let i = 0; i < 5; i++) expect(await otp.verify("reset_password", p, wrong)).toBe(false);
    expect(await otp.verify("reset_password", p, code)).toBe(false);
  });
});
