import { describe, it, expect, beforeEach, vi } from "vitest";
import { BadRequestException, ConflictException, UnauthorizedException, ValidationPipe } from "@nestjs/common";
import { QueryFailedError } from "typeorm";
import { AuthService } from "../src/modules/auth/auth.service";
import { AccountRoleType } from "../src/modules/auth/entities/account-role.entity";
import { UpdateProfileDto } from "../src/modules/auth/dto/login.dto";

/** Minimal in-memory Redis covering the commands AuthService uses. */
function fakeRedis() {
  const kv = new Map<string, string>();
  const sets = new Map<string, Set<string>>();
  const api: any = {
    kv,
    sets,
    async get(k: string) { return kv.get(k) ?? null; },
    async getdel(k: string) { const v = kv.get(k) ?? null; kv.delete(k); return v; },
    async set(k: string, v: string) { kv.set(k, v); return "OK"; },
    async del(...keys: string[]) { let n = 0; for (const k of keys) { if (kv.delete(k) || sets.delete(k)) n++; } return n; },
    async srem(k: string, m: string) { return sets.get(k)?.delete(m) ? 1 : 0; },
    async smembers(k: string) { return [...(sets.get(k) ?? [])]; },
  };
  const chain = () => {
    const ops: Array<() => unknown> = [];
    const c: any = {
      set: (k: string, v: string) => { ops.push(() => kv.set(k, v)); return c; },
      sadd: (k: string, m: string) => { ops.push(() => { if (!sets.has(k)) sets.set(k, new Set()); sets.get(k)!.add(m); }); return c; },
      expire: () => c,
      del: (k: string) => { ops.push(() => { kv.delete(k); sets.delete(k); }); return c; },
      srem: (k: string, ...m: string[]) => { ops.push(() => m.forEach((x) => sets.get(k)?.delete(x))); return c; },
      exec: async () => { ops.forEach((op) => op()); return []; },
    };
    return c;
  };
  api.multi = chain;
  api.pipeline = chain;
  return api;
}

describe("AuthService", () => {
  let service: AuthService;
  let redis: ReturnType<typeof fakeRedis>;
  let passwordService: { hash: any; verify: any };
  let accountRepo: any;
  let em: any;
  let gateway: { disconnectAccount: any };

  const account = {
    id: "018f2d5e-8b1a-7b29-b68e-9c2b4c1a7d8e",
    email: "student@abu.edu.ng",
    phone: "+2348012345678",
    fullName: "Ibrahim Musa",
    passwordHash: "$argon2id$stored",
    isActive: true,
    status: "ACTIVE",
    defaultRole: null,
    phoneVerifiedAt: null,
    roles: [{ role: AccountRoleType.RUNNER }, { role: AccountRoleType.BUYER }],
  };

  const qb = (result: unknown) => ({
    addSelect: vi.fn().mockReturnThis(),
    leftJoinAndSelect: vi.fn().mockReturnThis(),
    where: vi.fn().mockReturnThis(),
    getOne: vi.fn().mockResolvedValue(result),
  });

  beforeEach(() => {
    redis = fakeRedis();
    passwordService = { hash: vi.fn().mockResolvedValue("new-hash"), verify: vi.fn() };
    em = {
      create: vi.fn((_e, v) => v),
      save: vi.fn(async (_e, v) => ({ id: account.id, ...v })),
      update: vi.fn(),
    };
    accountRepo = {
      findOne: vi.fn().mockResolvedValue(account),
      update: vi.fn(),
      createQueryBuilder: vi.fn(() => qb(account)),
      manager: { transaction: vi.fn(async (cb: any) => cb(em)), update: vi.fn() },
    };
    gateway = { disconnectAccount: vi.fn() };
    service = new AuthService(
      accountRepo,
      {} as any,
      passwordService as any,
      { signAsync: vi.fn().mockResolvedValue("jwt_access_token") } as any,
      { get: vi.fn((key: string) => (key === "JWT_SECRET" ? "x".repeat(32) : undefined)) } as any,
      redis,
      { issue: vi.fn().mockResolvedValue("123456"), verify: vi.fn() } as any,
      { sendSms: vi.fn().mockResolvedValue({ success: true }) } as any,
      { get: vi.fn(() => gateway) } as any,
      { send: vi.fn() } as any,
    );
  });

  const registerDto = {
    email: "NewStudent@ABU.edu.ng ",
    phone: "0809 988 7766",
    fullName: "Fatima Aliyu",
    password: "Password123!",
    acceptedTermsVersion: "2026-01",
    dateOfBirth: "2000-01-01",
  };

  it("registers in one transaction with normalised phone/email and the BUYER role", async () => {
    const result = await service.register(registerDto);
    expect(em.save).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({
      email: "newstudent@abu.edu.ng",
      phone: "+2348099887766",
      acceptedTermsVersion: "2026-01",
      dateOfBirth: "2000-01-01",
    }));
    expect(em.save).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({ role: AccountRoleType.BUYER }));
    expect(result.accessToken).toBe("jwt_access_token");
    expect(result.user.activeRole).toBe(AccountRoleType.BUYER);
  });

  it("rejects under-18 and invalid phone numbers", async () => {
    const recent = new Date();
    recent.setUTCFullYear(recent.getUTCFullYear() - 17);
    await expect(service.register({ ...registerDto, dateOfBirth: recent.toISOString().slice(0, 10) })).rejects.toThrow("18 or older");
    await expect(service.register({ ...registerDto, phone: "12345" })).rejects.toThrow(BadRequestException);
  });

  it("maps a unique violation to a generic 409", async () => {
    accountRepo.manager.transaction.mockRejectedValue(
      new QueryFailedError("insert", [], Object.assign(new Error("dup"), { code: "23505" })),
    );
    await expect(service.register(registerDto)).rejects.toThrow(new ConflictException("An account with these details already exists"));
  });

  it("logs in with a deterministic active role (BUYER before RUNNER)", async () => {
    passwordService.verify.mockResolvedValue(true);
    const result = await service.login({ identifier: "08012345678", password: "Password123!" });
    expect(result.user.roles).toEqual([AccountRoleType.BUYER, AccountRoleType.RUNNER]);
    expect(result.user.activeRole).toBe(AccountRoleType.BUYER);
  });

  it("uses one generic error and still runs argon2 for unknown accounts", async () => {
    accountRepo.createQueryBuilder.mockReturnValue(qb(null));
    passwordService.verify.mockResolvedValue(false);
    await expect(service.login({ identifier: "ghost@abu.edu.ng", password: "x" })).rejects.toThrow(new UnauthorizedException("Invalid credentials"));
    expect(passwordService.verify).toHaveBeenCalledTimes(1);

    accountRepo.createQueryBuilder.mockReturnValue(qb({ ...account, isActive: false, status: "SUSPENDED" }));
    passwordService.verify.mockResolvedValue(true);
    await expect(service.login({ identifier: "student@abu.edu.ng", password: "x" })).rejects.toThrow(new UnauthorizedException("Invalid credentials"));
  });

  it("rotates refresh tokens and revokes the whole family when a rotated token is reused", async () => {
    passwordService.verify.mockResolvedValue(true);
    const first = await service.login({ identifier: "student@abu.edu.ng", password: "p" });
    const second = await service.refresh(first.refreshToken);
    expect(second.refreshToken).not.toBe(first.refreshToken);

    // Outside the grace window, replaying the first token is treated as theft: 401 and the session family is gone.
    for (const key of [...redis.kv.keys()]) if (String(key).startsWith("refresh_grace:")) redis.kv.delete(key);
    await expect(service.refresh(first.refreshToken)).rejects.toThrow(UnauthorizedException);
    await expect(service.refresh(second.refreshToken)).rejects.toThrow(UnauthorizedException);
  });

  it("allows one resend of a just-rotated token (aborted response), then treats further reuse as theft", async () => {
    passwordService.verify.mockResolvedValue(true);
    const first = await service.login({ identifier: "student@abu.edu.ng", password: "p" });
    const second = await service.refresh(first.refreshToken);

    const resent = await service.refresh(first.refreshToken);
    expect(resent.refreshToken).not.toBe(second.refreshToken);

    await expect(service.refresh(first.refreshToken)).rejects.toThrow(UnauthorizedException);
    await expect(service.refresh(resent.refreshToken)).rejects.toThrow(UnauthorizedException);
  });

  it("never stores raw refresh tokens in Redis", async () => {
    passwordService.verify.mockResolvedValue(true);
    const { refreshToken } = await service.login({ identifier: "student@abu.edu.ng", password: "p" });
    expect([...redis.kv.keys()].some((k: string) => k.includes(refreshToken))).toBe(false);
  });

  it("revokeAllSessions kills every refresh family and disconnects sockets", async () => {
    passwordService.verify.mockResolvedValue(true);
    const a = await service.login({ identifier: "student@abu.edu.ng", password: "p" });
    const b = await service.login({ identifier: "student@abu.edu.ng", password: "p" });
    await service.revokeAllSessions(account.id);
    await expect(service.refresh(a.refreshToken)).rejects.toThrow(UnauthorizedException);
    await expect(service.refresh(b.refreshToken)).rejects.toThrow(UnauthorizedException);
    expect(gateway.disconnectAccount).toHaveBeenCalledWith(account.id);
  });

  it("switch-role only allows granted roles and stores the choice", async () => {
    await expect(service.switchRole(account.id, "sid", AccountRoleType.SUPER_ADMIN)).rejects.toThrow(BadRequestException);
    const res = await service.switchRole(account.id, "sid", AccountRoleType.RUNNER);
    expect(res.user.activeRole).toBe(AccountRoleType.RUNNER);
    expect(accountRepo.update).toHaveBeenCalledWith({ id: account.id }, { defaultRole: AccountRoleType.RUNNER });
  });

  it("password reset requires a valid code and revokes all sessions", async () => {
    const otp = (service as any).otpService;
    otp.verify.mockResolvedValue(false);
    await expect(service.resetPassword("08012345678", "000000", "NewPassword1!")).rejects.toThrow(BadRequestException);

    otp.verify.mockResolvedValue(true);
    const revoke = vi.spyOn(service, "revokeAllSessions");
    await service.resetPassword("08012345678", "123456", "NewPassword1!");
    expect(accountRepo.update).toHaveBeenCalledWith({ id: account.id }, expect.objectContaining({ passwordHash: "new-hash" }));
    expect(revoke).toHaveBeenCalledWith(account.id);
  });

  it("forgot-password is silent for unknown numbers", async () => {
    accountRepo.findOne.mockResolvedValue(null);
    await expect(service.forgotPassword("08000000000")).resolves.toBeUndefined();
    expect((service as any).smsService.sendSms).not.toHaveBeenCalled();
  });

  it("only accepts the caller's own AVATAR upload key", async () => {
    await expect(service.setAvatar(account.id, `AVATAR/someone-else/0b5c2f1e-1d2c-4f7a-9a52-7c1f0e2d3b4a.png`)).rejects.toThrow(BadRequestException);
    const key = `AVATAR/${account.id}/0b5c2f1e-1d2c-4f7a-9a52-7c1f0e2d3b4a.png`;
    await expect(service.setAvatar(account.id, key)).resolves.toEqual({ avatarUrl: `https://cdn.quickerrand.app/${key}` });
    expect(accountRepo.update).toHaveBeenCalledWith({ id: account.id }, { avatarKey: key });
  });
  describe("PATCH /auth/me profile update", () => {
    // Same options as the global APP_PIPE in app.module.ts.
    const pipe = new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true });
    const validate = (body: unknown) => pipe.transform(body, { type: "body", metatype: UpdateProfileDto });

    it("updates only the trimmed full name and returns the fresh profile", async () => {
      accountRepo.findOne.mockResolvedValueOnce({ ...account, fullName: "Amina Yusuf" });
      const dto = await validate({ fullName: "  Amina Yusuf " });
      const view = await service.updateProfile(account.id, dto.fullName);
      expect(accountRepo.update).toHaveBeenCalledWith({ id: account.id }, { fullName: "Amina Yusuf" });
      expect(view.fullName).toBe("Amina Yusuf");
      expect(view.phone).toBe(account.phone);
    });

    it("rejects a blank name", async () => {
      await expect(service.updateProfile(account.id, "   ")).rejects.toThrow(BadRequestException);
      expect(accountRepo.update).not.toHaveBeenCalled();
    });

    it("rejects a phone change in the body (phone changes need OTP)", async () => {
      await expect(validate({ fullName: "Amina Yusuf", phone: "+2348099999999" })).rejects.toThrow(BadRequestException);
      await expect(validate({ fullName: "" })).rejects.toThrow(BadRequestException);
    });
  });

  describe("phone change", () => {
    const NEW = "+2348099999999";

    it("sends the code to the NEW number, bound to the account, and refuses numbers in use", async () => {
      accountRepo.findOne.mockImplementation(async ({ where }: any) => (where.id ? account : null));
      await service.sendPhoneChangeOtp(account.id, "08099999999");
      const otp = (service as any).otpService;
      expect(otp.issue).toHaveBeenCalledWith("change_phone", `${account.id}:${NEW}`);
      expect((service as any).smsService.sendSms).toHaveBeenCalledWith(NEW, expect.stringContaining("123456"));

      accountRepo.findOne.mockImplementation(async ({ where }: any) => (where.id ? account : { id: "someone-else" }));
      await expect(service.sendPhoneChangeOtp(account.id, NEW)).rejects.toThrow(ConflictException);
      await expect(service.sendPhoneChangeOtp(account.id, account.phone)).rejects.toThrow(BadRequestException);
    });

    it("re-checks the password before spending the code", async () => {
      passwordService.verify.mockResolvedValue(false);
      const otp = (service as any).otpService;
      await expect(service.verifyPhoneChange(account.id, "sid-1", { newPhone: NEW, code: "123456", password: "bad" })).rejects.toThrow(UnauthorizedException);
      expect(otp.verify).not.toHaveBeenCalled();
    });

    it("changes the number, audits last digits only and revokes other sessions but not the current one", async () => {
      passwordService.verify.mockResolvedValue(true);
      (service as any).otpService.verify.mockResolvedValue(true);
      redis.sets.set(`account_sessions:${account.id}`, new Set(["sid-1", "sid-2"]));
      redis.kv.set("refresh_family:sid-1", account.id);
      redis.kv.set("refresh_family:sid-2", account.id);

      await service.verifyPhoneChange(account.id, "sid-1", { newPhone: NEW, code: "123456", password: "ok" });

      expect(em.update).toHaveBeenCalledWith(expect.anything(), { id: account.id }, expect.objectContaining({ phone: NEW }));
      const audit = em.save.mock.calls.find(([, v]: any) => v.action === "PHONE_CHANGED")[1];
      expect(audit.afterState).toEqual({ phoneLast4: "9999" });
      expect(JSON.stringify(audit)).not.toContain(account.phone);
      expect(redis.kv.has("refresh_family:sid-1")).toBe(true);
      expect(redis.kv.has("refresh_family:sid-2")).toBe(false);
      expect(gateway.disconnectAccount).toHaveBeenCalledWith(account.id);
    });

    it("maps a unique race to 409", async () => {
      passwordService.verify.mockResolvedValue(true);
      (service as any).otpService.verify.mockResolvedValue(true);
      const dup = new QueryFailedError("update", [], Object.assign(new Error("dup"), { code: "23505" }));
      em.update.mockRejectedValueOnce(dup);
      await expect(service.verifyPhoneChange(account.id, "sid-1", { newPhone: NEW, code: "123456", password: "ok" })).rejects.toThrow(ConflictException);
    });
  });

  describe("email change", () => {
    it("emails a code to the pending address and only switches after verification", async () => {
      accountRepo.findOne.mockImplementation(async ({ where }: any) => (where.id ? account : null));
      await service.requestEmailChange(account.id, " New@Example.com ");
      const email = (service as any).emailService;
      expect(email.send).toHaveBeenCalledWith(expect.objectContaining({ to: "new@example.com", text: expect.stringContaining("123456") }));
      expect(accountRepo.update).not.toHaveBeenCalled();
      expect(redis.kv.get(`email_pending:${account.id}`)).toBe("new@example.com");

      const otp = (service as any).otpService;
      otp.verify.mockResolvedValue(false);
      await expect(service.verifyEmailChange(account.id, "000000")).rejects.toThrow(BadRequestException);
      otp.verify.mockResolvedValue(true);
      await service.verifyEmailChange(account.id, "123456");
      expect(accountRepo.update).toHaveBeenCalledWith({ id: account.id }, { email: "new@example.com", isEmailVerified: true });
      expect(redis.kv.has(`email_pending:${account.id}`)).toBe(false);
    });

    it("refuses an email owned by another account", async () => {
      accountRepo.findOne.mockImplementation(async ({ where }: any) => (where.id ? account : { id: "other" }));
      await expect(service.requestEmailChange(account.id, "taken@example.com")).rejects.toThrow(ConflictException);
    });
  });

  it("password reset queues a password-changed email intent", async () => {
    (service as any).otpService.verify.mockResolvedValue(true);
    accountRepo.manager.save = vi.fn();
    accountRepo.manager.create = vi.fn((_e: any, v: any) => v);
    await service.resetPassword("08012345678", "123456", "NewPassword1!");
    expect(accountRepo.manager.save).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({ eventType: "notification.email.password_changed", aggregateId: account.id }));
  });
});
