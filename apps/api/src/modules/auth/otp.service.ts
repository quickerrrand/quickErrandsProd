import { HttpException, HttpStatus, Inject, Injectable } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { createHmac, randomInt, timingSafeEqual } from "node:crypto";
import Redis from "ioredis";

export type OtpPurpose = "verify_phone" | "reset_password" | "change_phone" | "verify_email";

const OTP_TTL_SECONDS = 600;
const OTP_MAX_ATTEMPTS = 5;
const OTP_RESEND_COOLDOWN_SECONDS = 60;

/** 6-digit one-time codes, stored only as HMACs in Redis with a TTL and an attempt budget. */
@Injectable()
export class OtpService {
  constructor(
    @Inject("REDIS_CLIENT") private readonly redis: Redis,
    private readonly config: ConfigService,
  ) {}

  /** Issues a new code, or throws 429 while the resend cooldown is active. */
  async issue(purpose: OtpPurpose, phone: string): Promise<string> {
    const cooldown = await this.redis.set(`otp_cooldown:${purpose}:${phone}`, "1", "EX", OTP_RESEND_COOLDOWN_SECONDS, "NX");
    if (cooldown !== "OK") {
      throw new HttpException("Please wait before requesting another code", HttpStatus.TOO_MANY_REQUESTS);
    }
    const code = randomInt(0, 1_000_000).toString().padStart(6, "0");
    const key = this.key(purpose, phone);
    await this.redis
      .multi()
      .del(key)
      .hset(key, "hash", this.hash(purpose, phone, code), "attempts", "0")
      .expire(key, OTP_TTL_SECONDS)
      .exec();
    return code;
  }

  /** Consumes the code on success. Every check spends an attempt first, so parallel guesses share the budget. */
  async verify(purpose: OtpPurpose, phone: string, code: string): Promise<boolean> {
    const key = this.key(purpose, phone);
    const attempts = await this.redis.hincrby(key, "attempts", 1);
    const stored = await this.redis.hget(key, "hash");
    if (!stored) {
      await this.redis.del(key); // hincrby on a missing key created an orphan
      return false;
    }
    if (attempts > OTP_MAX_ATTEMPTS) {
      await this.redis.del(key);
      return false;
    }
    const expected = Buffer.from(stored, "hex");
    const actual = Buffer.from(this.hash(purpose, phone, code), "hex");
    if (expected.length !== actual.length || !timingSafeEqual(expected, actual)) return false;
    // Only one concurrent verifier may consume the code.
    return (await this.redis.del(key)) === 1;
  }

  private key(purpose: OtpPurpose, phone: string): string {
    return `otp:${purpose}:${phone}`;
  }

  private hash(purpose: OtpPurpose, phone: string, code: string): string {
    return createHmac("sha256", this.config.get<string>("JWT_SECRET") as string)
      .update(`${purpose}:${phone}:${code}`)
      .digest("hex");
  }
}
