import {
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
  Logger,
  UnauthorizedException,
  NotFoundException,
} from "@nestjs/common";
import { ModuleRef } from "@nestjs/core";
import { InjectRepository } from "@nestjs/typeorm";
import { In, Not, QueryFailedError, Repository } from "typeorm";
import { JwtService } from "@nestjs/jwt";
import { ConfigService } from "@nestjs/config";
import { createHash, randomBytes, randomUUID } from "node:crypto";
import Redis from "ioredis";

import { Account } from "./entities/account.entity";
import { AccountRole, AccountRoleType } from "./entities/account-role.entity";
import { PasswordService } from "./password.service";
import { OtpService } from "./otp.service";
import { RegisterDto } from "./dto/register.dto";
import { LoginDto } from "./dto/login.dto";
import { normalizeNigerianPhone } from "../../common/phone";
import { isOwnedUploadKey } from "../../common/storage/storage.service";
import { parseDurationSeconds } from "../../config/duration";
import { SmsService } from "../notifications/services/sms.service";
import { PushSubscription } from "../notifications/entities/push-subscription.entity";
import { AuditLog } from "../admin/entities/audit-log.entity";
import { SavedLocation } from "../campus/entities/saved-location.entity";
import { Notification } from "../notifications/entities/notification.entity";
import { SupportTicket } from "../support/entities/support-ticket.entity";
import { ChatMessage } from "../chat/entities/chat-message.entity";
import { VendorInquiry } from "../inquiries/entities/vendor-inquiry.entity";
import { Order } from "../orders/entities/order.entity";
import { TERMINAL_STATUSES } from "../orders/order-state";
import { Vendor } from "../vendors/entities/vendor.entity";
import { TrackingGateway } from "../dispatch/tracking.gateway";
import { EmailService } from "../notifications/services/email.service";
import { enqueueEmailIntent } from "../notifications/notification-intents";

export interface AuthUserView {
  id: string;
  email: string;
  phone: string;
  fullName: string;
  phoneVerified: boolean;
  emailVerified: boolean;
  avatarUrl: string | null;
  roles: string[];
  activeRole: string;
}

/** Returned to the controller; the refresh token is only ever placed in the HttpOnly cookie. */
export interface AuthTokensResult {
  accessToken: string;
  refreshToken: string;
  expiresInSeconds: number;
  refreshTokenExpiresInSeconds: number;
  user: AuthUserView;
}

export type AuthResponseBody = Omit<AuthTokensResult, "refreshToken">;

/** Public CDN URL for an AVATAR upload key (public bucket), or null. */
export function avatarPublicUrl(key: string | null | undefined, domain = process.env.R2_PUBLIC_DOMAIN): string | null {
  if (!key) return null;
  return `${(domain || "https://cdn.quickerrand.app").replace(/\/$/, "")}/${key}`;
}

/** Deterministic fallback when no stored default role applies. */
const ROLE_PRIORITY: AccountRoleType[] = [
  AccountRoleType.BUYER,
  AccountRoleType.RUNNER,
  AccountRoleType.VENDOR_OWNER,
  AccountRoleType.VENDOR_STAFF,
  AccountRoleType.SUPER_ADMIN,
];

/** How long a just-rotated refresh token may be resent once (aborted-response race) before it counts as theft. */
const REFRESH_REUSE_GRACE_SECONDS = 30;
const GENERIC_LOGIN_ERROR = "Invalid credentials";
const MIN_AGE_YEARS = 18;
const ADMIN_REFRESH_TTL_SECONDS = 12 * 60 * 60;

interface RefreshRecord {
  accountId: string;
  familyId: string;
}

/**
 * Session model (Redis):
 *  refresh:<sha256(token)>      -> {accountId, familyId}     live token, consumed atomically with GETDEL
 *  refresh_used:<sha256(token)> -> familyId                   rotated token marker (reuse detection)
 *  refresh_family:<familyId>    -> accountId                  session; access tokens carry it as `sid`
 *  refresh_grace:<sha256(token)> -> {accountId, familyId}  one resend allowed for REFRESH_REUSE_GRACE_SECONDS
 *  account_sessions:<accountId> -> set of familyIds           for revoke-all
 */
@Injectable()
export class AuthService {
  private readonly logger = new Logger(AuthService.name);
  private dummyHash?: Promise<string>;

  constructor(
    @InjectRepository(Account)
    private readonly accountRepo: Repository<Account>,
    @InjectRepository(AccountRole)
    private readonly roleRepo: Repository<AccountRole>,
    private readonly passwordService: PasswordService,
    private readonly jwtService: JwtService,
    private readonly configService: ConfigService,
    @Inject("REDIS_CLIENT")
    private readonly redisClient: Redis,
    private readonly otpService: OtpService,
    private readonly smsService: SmsService,
    private readonly moduleRef: ModuleRef,
    private readonly emailService?: EmailService,
  ) {}

  // ---------------------------------------------------------------- registration & login

  async register(dto: RegisterDto): Promise<AuthTokensResult> {
    const phone = this.requirePhone(dto.phone);
    this.assertAdult(dto.dateOfBirth);
    const passwordHash = await this.passwordService.hash(dto.password);

    let saved: Account;
    try {
      saved = await this.accountRepo.manager.transaction(async (em) => {
        const account = await em.save(
          Account,
          em.create(Account, {
            email: dto.email.toLowerCase().trim(),
            phone,
            fullName: dto.fullName.trim(),
            passwordHash,
            isActive: true,
            status: "ACTIVE",
            dateOfBirth: dto.dateOfBirth,
            acceptedTermsVersion: dto.acceptedTermsVersion.trim(),
            acceptedTermsAt: new Date(),
          }),
        );
        await em.save(AccountRole, em.create(AccountRole, { accountId: account.id, role: AccountRoleType.BUYER }));
        return account;
      });
    } catch (err) {
      if (err instanceof QueryFailedError && (err.driverError as { code?: string })?.code === "23505") {
        // Generic on purpose: do not reveal which identifier is registered.
        throw new ConflictException("An account with these details already exists");
      }
      throw err;
    }

    return this.issueSession(saved, [AccountRoleType.BUYER]);
  }

  async login(dto: LoginDto): Promise<AuthTokensResult> {
    const raw = dto.identifier.trim();
    const where = raw.includes("@")
      ? { email: raw.toLowerCase() }
      : { phone: normalizeNigerianPhone(raw) ?? raw };

    const account = await this.findWithPasswordHash(where);

    // Always run one argon2 verify so unknown accounts take as long as wrong passwords.
    const hash = account?.passwordHash ?? (await this.getDummyHash());
    const isValid = await this.passwordService.verify(dto.password, hash);
    if (!account || !isValid || !this.isUsable(account)) {
      throw new UnauthorizedException(GENERIC_LOGIN_ERROR);
    }

    return this.issueSession(account, this.rolesOf(account));
  }

  // ---------------------------------------------------------------- refresh rotation

  async refresh(refreshToken: string): Promise<AuthTokensResult> {
    const tokenHash = this.hashToken(refreshToken);
    const raw = await this.redisClient.getdel(`refresh:${tokenHash}`);

    if (!raw) {
      // A navigation can abort the response that carried the rotated cookie, so the browser resends the old token
      // seconds later. Allow that once within the grace window (as Auth0's reuse interval does) instead of logging out.
      const grace = await this.redisClient.getdel(`refresh_grace:${tokenHash}`);
      if (grace) {
        const { accountId, familyId } = JSON.parse(grace) as RefreshRecord;
        const account =
          (await this.redisClient.get(`refresh_family:${familyId}`)) === accountId
            ? await this.accountRepo.findOne({ where: { id: accountId }, relations: ["roles"] })
            : null;
        if (account && this.isUsable(account)) return this.issueSession(account, this.rolesOf(account), familyId);
      }
      const reusedFamily = await this.redisClient.get(`refresh_used:${tokenHash}`);
      if (reusedFamily) {
        // A rotated token came back: assume theft and end the whole session family.
        const accountId = await this.redisClient.get(`refresh_family:${reusedFamily}`);
        await this.revokeFamily(reusedFamily, accountId ?? undefined);
        this.logger.warn(`Refresh token reuse detected; session family revoked`);
      }
      throw new UnauthorizedException("Invalid or expired refresh token");
    }

    const record = JSON.parse(raw) as RefreshRecord;
    const familyOwner = await this.redisClient.get(`refresh_family:${record.familyId}`);
    if (familyOwner !== record.accountId) {
      throw new UnauthorizedException("Invalid or expired refresh token");
    }

    const account = await this.accountRepo.findOne({ where: { id: record.accountId }, relations: ["roles"] });
    if (!account || !this.isUsable(account)) {
      await this.revokeFamily(record.familyId, record.accountId);
      throw new UnauthorizedException("Invalid or expired refresh token");
    }

    const ttl = this.refreshTtlFor(this.rolesOf(account));
    await this.redisClient.set(`refresh_used:${tokenHash}`, record.familyId, "EX", ttl);
    await this.redisClient.set(`refresh_grace:${tokenHash}`, raw, "EX", REFRESH_REUSE_GRACE_SECONDS);
    return this.issueSession(account, this.rolesOf(account), record.familyId);
  }

  /** Ends the session the refresh token belongs to and returns its account id, if any. */
  async logout(refreshToken: string): Promise<string | undefined> {
    const raw = await this.redisClient.getdel(`refresh:${this.hashToken(refreshToken)}`);
    if (!raw) return undefined;
    const record = JSON.parse(raw) as RefreshRecord;
    await this.revokeFamily(record.familyId, record.accountId);
    return record.accountId;
  }

  /** Deactivates push subscriptions so a logged-out device stops receiving alerts. */
  async deactivatePushSubscriptions(accountId: string, endpoint?: string): Promise<void> {
    await this.accountRepo.manager.update(
      PushSubscription,
      endpoint ? { userId: accountId, endpoint } : { userId: accountId },
      { isActive: false },
    );
  }

  /** Revokes every refresh session and live socket for the account. Access tokens die with their session id. */
  async revokeAllSessions(accountId: string): Promise<void> {
    const sessionsKey = `account_sessions:${accountId}`;
    const families = await this.redisClient.smembers(sessionsKey);
    const pipeline = this.redisClient.pipeline();
    for (const familyId of families) pipeline.del(`refresh_family:${familyId}`);
    pipeline.del(sessionsKey);
    await pipeline.exec();
    this.disconnectSockets(accountId);
  }

  /** Revokes every refresh session except `keepSessionId` (the caller's own). */
  async revokeOtherSessions(accountId: string, keepSessionId?: string): Promise<void> {
    const sessionsKey = `account_sessions:${accountId}`;
    const families = (await this.redisClient.smembers(sessionsKey)).filter((f) => f !== keepSessionId);
    if (families.length === 0) return;
    const pipeline = this.redisClient.pipeline();
    for (const familyId of families) pipeline.del(`refresh_family:${familyId}`);
    pipeline.srem(sessionsKey, ...families);
    await pipeline.exec();
    // Live sockets re-authenticate on reconnect; revoked sessions then fail.
    this.disconnectSockets(accountId);
  }

  async isSessionActive(sessionId: string, accountId: string): Promise<boolean> {
    return (await this.redisClient.get(`refresh_family:${sessionId}`)) === accountId;
  }

  // ---------------------------------------------------------------- roles

  async switchRole(accountId: string, sessionId: string, role: string): Promise<AuthResponseBody> {
    const account = await this.accountRepo.findOne({ where: { id: accountId }, relations: ["roles"] });
    if (!account || !this.isUsable(account)) throw new UnauthorizedException("Session is no longer valid");
    const roles = this.rolesOf(account);
    if (!roles.includes(role as AccountRoleType)) {
      throw new BadRequestException("You do not hold that role");
    }
    await this.accountRepo.update({ id: accountId }, { defaultRole: role as AccountRoleType });
    account.defaultRole = role as AccountRoleType;
    const { accessToken, expiresInSeconds } = await this.signAccessToken(account, roles, sessionId);
    return {
      accessToken,
      expiresInSeconds,
      refreshTokenExpiresInSeconds: this.refreshTtlFor(roles),
      user: this.userView(account, roles),
    };
  }

  // ---------------------------------------------------------------- phone OTP & password reset

  async sendPhoneOtp(accountId: string, phoneInput: string): Promise<void> {
    const phone = this.requirePhone(phoneInput);
    const account = await this.accountRepo.findOne({ where: { id: accountId } });
    if (!account || account.phone !== phone) {
      throw new BadRequestException("Phone number does not match your account");
    }
    if (account.phoneVerifiedAt) return;
    const code = await this.otpService.issue("verify_phone", phone);
    await this.smsService.sendSms(phone, `Your QuickErrand verification code is ${code}. It expires in 10 minutes.`);
  }

  async verifyPhoneOtp(accountId: string, phoneInput: string, code: string): Promise<void> {
    const phone = this.requirePhone(phoneInput);
    const account = await this.accountRepo.findOne({ where: { id: accountId } });
    if (!account || account.phone !== phone) {
      throw new BadRequestException("Phone number does not match your account");
    }
    if (!(await this.otpService.verify("verify_phone", phone, code))) {
      throw new BadRequestException("Invalid or expired code");
    }
    await this.accountRepo.update({ id: accountId }, { phoneVerifiedAt: new Date(), isPhoneVerified: true });
  }

  /** Always resolves (204) so the endpoint cannot be used to discover registered numbers. */
  async forgotPassword(phoneInput: string): Promise<void> {
    const phone = normalizeNigerianPhone(phoneInput);
    if (!phone) return;
    const account = await this.accountRepo.findOne({ where: { phone } });
    if (!account || !this.isUsable(account)) return;
    try {
      const code = await this.otpService.issue("reset_password", phone);
      await this.smsService.sendSms(phone, `Your QuickErrand password reset code is ${code}. It expires in 10 minutes.`);
    } catch {
      // Cooldown or SMS failure: stay silent to keep the response uniform.
    }
  }

  async resetPassword(phoneInput: string, code: string, newPassword: string): Promise<void> {
    const phone = normalizeNigerianPhone(phoneInput);
    const invalid = new BadRequestException("Invalid or expired code");
    if (!phone) throw invalid;
    if (!(await this.otpService.verify("reset_password", phone, code))) throw invalid;
    const account = await this.accountRepo.findOne({ where: { phone } });
    if (!account || !this.isUsable(account)) throw invalid;
    const passwordHash = await this.passwordService.hash(newPassword);
    // Receiving the SMS code also proves possession of the phone.
    await this.accountRepo.update(
      { id: account.id },
      { passwordHash, phoneVerifiedAt: account.phoneVerifiedAt ?? new Date(), isPhoneVerified: true },
    );
    await this.revokeAllSessions(account.id);
    // Delivered only if the account has a verified email (checked at delivery).
    await enqueueEmailIntent(this.accountRepo.manager, "password_changed", account.id).catch((err) =>
      this.logger.warn(`Could not queue password-changed email: ${(err as Error).message}`),
    );
  }

  // ---------------------------------------------------------------- phone & email change

  /** Sends a code to the NEW number. The code is bound to this account and that number. */
  async sendPhoneChangeOtp(accountId: string, newPhoneInput: string): Promise<void> {
    const newPhone = this.requirePhone(newPhoneInput);
    const account = await this.accountRepo.findOne({ where: { id: accountId } });
    if (!account || !this.isUsable(account)) throw new UnauthorizedException("Session is no longer valid");
    if (account.phone === newPhone) throw new BadRequestException("That is already your phone number");
    if (await this.accountRepo.findOne({ where: { phone: newPhone } })) {
      throw new ConflictException("That phone number is already in use");
    }
    const code = await this.otpService.issue("change_phone", `${accountId}:${newPhone}`);
    const res = await this.smsService.sendSms(newPhone, `Your QuickErrand code to change your phone number is ${code}. It expires in 10 minutes.`);
    if (!res.success) throw new BadRequestException("We could not send a code to that number");
  }

  /** Password re-check, then code; on success the number changes and every other session is signed out. */
  async verifyPhoneChange(
    accountId: string,
    sessionId: string | undefined,
    input: { newPhone: string; code: string; password: string },
    meta: { ip?: string; userAgent?: string } = {},
  ): Promise<void> {
    const newPhone = this.requirePhone(input.newPhone);
    const account = await this.findWithPasswordHash({ id: accountId });
    if (!account || !this.isUsable(account) || !(await this.passwordService.verify(input.password, account.passwordHash))) {
      throw new UnauthorizedException("Password is incorrect");
    }
    if (!(await this.otpService.verify("change_phone", `${accountId}:${newPhone}`, input.code))) {
      throw new BadRequestException("Invalid or expired code");
    }
    const oldPhone = account.phone;
    try {
      await this.accountRepo.manager.transaction(async (em) => {
        await em.update(Account, { id: accountId }, { phone: newPhone, phoneVerifiedAt: new Date(), isPhoneVerified: true });
        await em.save(AuditLog, em.create(AuditLog, {
          actorId: accountId,
          actorRole: "SELF",
          action: "PHONE_CHANGED",
          resourceType: "ACCOUNT",
          resourceId: accountId,
          // Last digits only: audit rows must not become a phone-number history.
          beforeState: { phoneLast4: oldPhone.slice(-4) },
          afterState: { phoneLast4: newPhone.slice(-4) },
          ipAddress: meta.ip,
          userAgent: meta.userAgent,
        }));
      });
    } catch (err) {
      if (err instanceof QueryFailedError && (err.driverError as { code?: string })?.code === "23505") {
        throw new ConflictException("That phone number is already in use");
      }
      throw err;
    }
    await this.revokeOtherSessions(accountId, sessionId);
    // Best effort heads-up to the old number in case the change was not the owner's doing.
    await this.smsService
      .sendSms(oldPhone, "Your QuickErrand phone number was just changed. If this was not you, contact support immediately.")
      .catch(() => undefined);
  }

  /** Stores the new address as pending and emails it a 6-digit code; the account email changes on verify. */
  async requestEmailChange(accountId: string, emailInput: string): Promise<void> {
    const email = emailInput.toLowerCase().trim();
    const account = await this.accountRepo.findOne({ where: { id: accountId } });
    if (!account || !this.isUsable(account)) throw new UnauthorizedException("Session is no longer valid");
    if (account.email === email && account.isEmailVerified) return;
    const owner = await this.accountRepo.findOne({ where: { email } });
    if (owner && owner.id !== accountId) throw new ConflictException("That email is already in use");
    if (!this.emailService) throw new BadRequestException("Email is not available right now");
    const code = await this.otpService.issue("verify_email", accountId);
    await this.redisClient.set(`email_pending:${accountId}`, email, "EX", 600);
    // Sent inline, not via the outbox, so the code is never persisted in the database.
    await this.emailService.send({
      to: email,
      subject: "Confirm your QuickErrand email",
      text: `Your QuickErrand email confirmation code is ${code}. It expires in 10 minutes.`,
    });
  }

  async verifyEmailChange(accountId: string, code: string): Promise<AuthUserView> {
    const email = await this.redisClient.get(`email_pending:${accountId}`);
    if (!email || !(await this.otpService.verify("verify_email", accountId, code))) {
      throw new BadRequestException("Invalid or expired code");
    }
    try {
      await this.accountRepo.update({ id: accountId }, { email, isEmailVerified: true });
    } catch (err) {
      if (err instanceof QueryFailedError && (err.driverError as { code?: string })?.code === "23505") {
        throw new ConflictException("That email is already in use");
      }
      throw err;
    }
    await this.redisClient.del(`email_pending:${accountId}`);
    const account = await this.accountRepo.findOne({ where: { id: accountId }, relations: ["roles"] });
    if (!account) throw new NotFoundException("Account not found");
    return this.userView(account, this.rolesOf(account));
  }

  // ---------------------------------------------------------------- data rights (NDPA)

  async exportMyData(accountId: string): Promise<Record<string, unknown>> {
    const em = this.accountRepo.manager;
    const account = await this.accountRepo.findOne({ where: { id: accountId }, relations: ["roles"] });
    if (!account) throw new UnauthorizedException("Session is no longer valid");
    const [savedLocations, orders, supportTickets, notifications, chatMessages, inquiries, pushSubscriptions] =
      await Promise.all([
        em.find(SavedLocation, { where: { accountId } }),
        em.find(Order, { where: { buyerId: accountId }, relations: ["lineSnapshots"], order: { createdAt: "DESC" } }),
        em.find(SupportTicket, { where: { creatorId: accountId } }),
        em.find(Notification, { where: { userId: accountId } }),
        em.find(ChatMessage, { where: { senderId: accountId } }),
        em.find(VendorInquiry, { where: { buyerId: accountId } }),
        em.find(PushSubscription, { where: { userId: accountId }, select: ["id", "platform", "isActive", "createdAt"] }),
      ]);
    return {
      exportedAt: new Date().toISOString(),
      account: {
        id: account.id,
        email: account.email,
        phone: account.phone,
        fullName: account.fullName,
        status: account.status,
        dateOfBirth: account.dateOfBirth,
        phoneVerifiedAt: account.phoneVerifiedAt,
        acceptedTermsVersion: account.acceptedTermsVersion,
        acceptedTermsAt: account.acceptedTermsAt,
        roles: this.rolesOf(account),
        createdAt: account.createdAt,
      },
      savedLocations,
      orders,
      supportTickets,
      notifications,
      chatMessages,
      inquiries,
      pushSubscriptions,
    };
  }

  /** Anonymises personal data and closes the account; orders, payments and ledger history are retained. */
  async deleteMyAccount(accountId: string, password: string, meta: { ip?: string; userAgent?: string }): Promise<void> {
    const account = await this.findWithPasswordHash({ id: accountId });
    if (!account || !(await this.passwordService.verify(password, account.passwordHash))) {
      throw new UnauthorizedException("Password is incorrect");
    }

    await this.accountRepo.manager.transaction(async (em) => {
      const activeOrders = await em.count(Order, {
        where: { buyerId: accountId, status: Not(In([...TERMINAL_STATUSES])) },
      });
      if (activeOrders > 0) {
        throw new ConflictException("Finish or cancel your active orders before deleting your account");
      }
      if ((await em.count(Vendor, { where: { ownerId: accountId } })) > 0) {
        throw new ConflictException("Vendor owners must contact support to close their store before deleting the account");
      }
      const tag = accountId.replace(/-/g, "");
      await em.update(Account, { id: accountId }, {
        email: `deleted+${tag}@deleted.invalid`,
        phone: `del-${tag.slice(0, 28)}`,
        fullName: "Deleted user",
        passwordHash: `!deleted:${randomBytes(16).toString("hex")}`,
        isActive: false,
        status: "DELETED",
        dateOfBirth: null,
        phoneVerifiedAt: null,
        isPhoneVerified: false,
        isEmailVerified: false,
        defaultRole: null,
        avatarKey: null,
        deletedAt: new Date(),
      });
      await em.delete(SavedLocation, { accountId });
      // Third-party PII the buyer entered (package recipient, handover notes); amounts stay for financial records.
      await em.update(Order, { buyerId: accountId }, { recipientName: null, recipientPhone: null, notes: null });
      await em.delete(PushSubscription, { userId: accountId });
      await em.delete(Notification, { userId: accountId });
      await em.update(VendorInquiry, { buyerId: accountId }, { buyerName: "Deleted user", buyerEmail: null as never });
      await em.save(AuditLog, em.create(AuditLog, {
        actorId: accountId,
        actorRole: "SELF",
        action: "ACCOUNT_DELETED",
        resourceType: "ACCOUNT",
        resourceId: accountId,
        ipAddress: meta.ip,
        userAgent: meta.userAgent,
      }));
    });
    await this.revokeAllSessions(accountId);
  }

  // ---------------------------------------------------------------- helpers

  private async issueSession(account: Account, roles: AccountRoleType[], familyId?: string): Promise<AuthTokensResult> {
    const refreshTtl = this.refreshTtlFor(roles);
    const sessionId = familyId ?? randomUUID();
    const refreshToken = randomBytes(32).toString("base64url");

    await this.redisClient
      .multi()
      .set(`refresh:${this.hashToken(refreshToken)}`, JSON.stringify({ accountId: account.id, familyId: sessionId }), "EX", refreshTtl)
      .set(`refresh_family:${sessionId}`, account.id, "EX", refreshTtl)
      .sadd(`account_sessions:${account.id}`, sessionId)
      .expire(`account_sessions:${account.id}`, refreshTtl)
      .exec();

    const { accessToken, expiresInSeconds } = await this.signAccessToken(account, roles, sessionId);
    return {
      accessToken,
      refreshToken,
      expiresInSeconds,
      refreshTokenExpiresInSeconds: refreshTtl,
      user: this.userView(account, roles),
    };
  }

  private async signAccessToken(account: Account, roles: AccountRoleType[], sessionId: string) {
    const expiresInSeconds = parseDurationSeconds(this.configService.get<string>("JWT_EXPIRES_IN") || "15m");
    const accessToken = await this.jwtService.signAsync(
      { sub: account.id, sid: sessionId, roles, activeRole: this.resolveActiveRole(account, roles) },
      { expiresIn: expiresInSeconds, secret: this.configService.get<string>("JWT_SECRET") },
    );
    return { accessToken, expiresInSeconds };
  }

  private userView(account: Account, roles: AccountRoleType[]): AuthUserView {
    return {
      id: account.id,
      email: account.email,
      phone: account.phone,
      fullName: account.fullName,
      phoneVerified: Boolean(account.phoneVerifiedAt),
      emailVerified: Boolean(account.isEmailVerified),
      avatarUrl: this.avatarUrl(account.avatarKey),
      roles,
      activeRole: this.resolveActiveRole(account, roles),
    };
  }

  avatarUrl(key: string | null | undefined): string | null {
    return avatarPublicUrl(key, this.configService.get<string>("R2_PUBLIC_DOMAIN"));
  }

  async updateProfile(accountId: string, fullName?: string): Promise<AuthUserView> {
    if (fullName !== undefined) {
      const name = fullName.trim();
      if (!name) throw new BadRequestException("Full name is required");
      await this.accountRepo.update({ id: accountId }, { fullName: name });
    }
    const account = await this.accountRepo.findOne({ where: { id: accountId }, relations: ["roles"] });
    if (!account) throw new NotFoundException("Account not found");
    return this.userView(account, this.rolesOf(account));
  }

  /** Sets the avatar to an AVATAR upload made by this account (presign key format enforced). */
  async setAvatar(accountId: string, key: string): Promise<{ avatarUrl: string | null }> {
    if (!isOwnedUploadKey(key, "AVATAR", accountId)) {
      throw new BadRequestException("Avatar must be an AVATAR upload you made");
    }
    await this.accountRepo.update({ id: accountId }, { avatarKey: key });
    return { avatarUrl: this.avatarUrl(key) };
  }

  /** Stored default if still granted, else the highest-priority granted role (BUYER first). */
  resolveActiveRole(account: Pick<Account, "defaultRole">, roles: AccountRoleType[]): AccountRoleType {
    if (account.defaultRole && roles.includes(account.defaultRole)) return account.defaultRole;
    return ROLE_PRIORITY.find((role) => roles.includes(role)) ?? AccountRoleType.BUYER;
  }

  private rolesOf(account: Account): AccountRoleType[] {
    const roles = (account.roles ?? []).map((r) => r.role);
    return roles.length > 0 ? ROLE_PRIORITY.filter((role) => roles.includes(role)) : [AccountRoleType.BUYER];
  }

  private refreshTtlFor(roles: AccountRoleType[]): number {
    if (roles.includes(AccountRoleType.SUPER_ADMIN)) return ADMIN_REFRESH_TTL_SECONDS;
    return parseDurationSeconds(this.configService.get<string>("REFRESH_TOKEN_EXPIRES_IN") || "7d");
  }

  private async revokeFamily(familyId: string, accountId?: string): Promise<void> {
    await this.redisClient.del(`refresh_family:${familyId}`);
    if (accountId) await this.redisClient.srem(`account_sessions:${accountId}`, familyId);
  }

  private isUsable(account: Account): boolean {
    return account.isActive && (account.status ?? "ACTIVE") === "ACTIVE";
  }

  private hashToken(token: string): string {
    return createHash("sha256").update(token).digest("hex");
  }

  private requirePhone(input: string): string {
    const phone = normalizeNigerianPhone(input);
    if (!phone) throw new BadRequestException("Enter a valid Nigerian mobile number");
    return phone;
  }

  private assertAdult(dateOfBirth: string): void {
    const dob = new Date(`${dateOfBirth}T00:00:00Z`);
    if (Number.isNaN(dob.getTime()) || dob.toISOString().slice(0, 10) !== dateOfBirth) {
      throw new BadRequestException("dateOfBirth must be a valid YYYY-MM-DD date");
    }
    const now = new Date();
    const eighteenth = new Date(Date.UTC(dob.getUTCFullYear() + MIN_AGE_YEARS, dob.getUTCMonth(), dob.getUTCDate()));
    if (eighteenth > now) {
      throw new BadRequestException("You must be 18 or older");
    }
  }

  /** passwordHash is select:false on the entity; only credential checks load it. */
  private findWithPasswordHash(where: { id?: string; email?: string; phone?: string }): Promise<Account | null> {
    const [column, value] = Object.entries(where)[0];
    return this.accountRepo
      .createQueryBuilder("account")
      .addSelect("account.passwordHash")
      .leftJoinAndSelect("account.roles", "role")
      .where(`account.${column} = :value`, { value })
      .getOne();
  }

  private getDummyHash(): Promise<string> {
    this.dummyHash ??= this.passwordService.hash(randomBytes(16).toString("hex"));
    return this.dummyHash;
  }

  disconnectSockets(accountId: string): void {
    try {
      // Looked up at call time: DispatchModule imports AuthModule, so constructor injection would be circular.
      this.moduleRef.get(TrackingGateway, { strict: false }).disconnectAccount(accountId);
    } catch {
      // Gateway not available (worker process / unit tests); sockets re-check sessions on their own timer.
    }
  }
}
