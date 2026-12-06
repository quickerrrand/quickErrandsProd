import {
  Injectable,
  ConflictException,
  UnauthorizedException,
  Inject,
} from "@nestjs/common";
import { InjectRepository } from "@nestjs/typeorm";
import { Repository } from "typeorm";
import { JwtService } from "@nestjs/jwt";
import { ConfigService } from "@nestjs/config";
import { randomUUID } from "node:crypto";
import Redis from "ioredis";

import { Account } from "./entities/account.entity";
import { AccountRole, AccountRoleType } from "./entities/account-role.entity";
import { PasswordService } from "./password.service";
import { RegisterDto } from "./dto/register.dto";
import { LoginDto } from "./dto/login.dto";

export interface AuthTokensResult {
  accessToken: string;
  refreshToken: string;
  expiresInSeconds: number;
  refreshTokenExpiresInSeconds: number;
  user: {
    id: string;
    email: string;
    phone: string;
    fullName: string;
    roles: string[];
    activeRole: string;
  };
}

@Injectable()
export class AuthService {
  private readonly DEFAULT_REFRESH_TTL = 7 * 24 * 60 * 60; // 7 days in seconds
  private readonly ADMIN_REFRESH_TTL = 12 * 60 * 60; // 12 hours for admin governance
  private readonly GRACE_PERIOD_SECONDS = 15; // Concurrency grace period for multi-tab races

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
  ) {}

  async register(dto: RegisterDto): Promise<AuthTokensResult> {
    // 1. Check duplicate email
    const existingEmail = await this.accountRepo.findOne({
      where: { email: dto.email.toLowerCase().trim() },
    });
    if (existingEmail) {
      throw new ConflictException("Email address is already registered");
    }

    // 2. Check duplicate phone
    const existingPhone = await this.accountRepo.findOne({
      where: { phone: dto.phone.trim() },
    });
    if (existingPhone) {
      throw new ConflictException("Phone number is already registered");
    }

    // 3. Hash password using Argon2id
    const passwordHash = await this.passwordService.hash(dto.password);

    // 4. Create Account
    const account = this.accountRepo.create({
      email: dto.email.toLowerCase().trim(),
      phone: dto.phone.trim(),
      fullName: dto.fullName.trim(),
      passwordHash,
      isActive: true,
    });
    const savedAccount = await this.accountRepo.save(account);

    // 5. Grant default BUYER role
    const defaultRole = this.roleRepo.create({
      accountId: savedAccount.id,
      role: AccountRoleType.BUYER,
    });
    await this.roleRepo.save(defaultRole);

    return this.generateTokens(savedAccount, [AccountRoleType.BUYER], AccountRoleType.BUYER);
  }

  async login(dto: LoginDto): Promise<AuthTokensResult> {
    const identifier = dto.identifier.toLowerCase().trim();

    // Find by email or phone
    const account = await this.accountRepo.findOne({
      where: [{ email: identifier }, { phone: identifier }],
      relations: ["roles"],
    });

    if (!account) {
      throw new UnauthorizedException("Invalid credentials");
    }

    if (!account.isActive) {
      throw new UnauthorizedException("Account is deactivated");
    }

    // Verify password hash
    const isValid = await this.passwordService.verify(dto.password, account.passwordHash);
    if (!isValid) {
      throw new UnauthorizedException("Invalid credentials");
    }

    // Fetch granted roles
    const roles = account.roles && account.roles.length > 0
      ? account.roles.map((r) => r.role)
      : [AccountRoleType.BUYER];

    return this.generateTokens(account, roles, roles[0]);
  }

  async refresh(refreshToken: string): Promise<AuthTokensResult> {
    const redisKey = `refresh_token:${refreshToken}`;
    let accountId = await this.redisClient.get(redisKey);

    // If primary key not found, check if it was recently rotated within grace window (multi-tab race recovery)
    if (!accountId) {
      const graceKey = `refresh_token_grace:${refreshToken}`;
      const activeRotatedToken = await this.redisClient.get(graceKey);
      if (activeRotatedToken) {
        const activeAccountId = await this.redisClient.get(`refresh_token:${activeRotatedToken}`);
        if (activeAccountId) {
          const account = await this.accountRepo.findOne({
            where: { id: activeAccountId },
            relations: ["roles"],
          });
          if (account && account.isActive) {
            const roles = account.roles?.map((r) => r.role) || [AccountRoleType.BUYER];
            const isAdmin = roles.includes(AccountRoleType.SUPER_ADMIN);
            const refreshTtl = isAdmin ? this.ADMIN_REFRESH_TTL : this.DEFAULT_REFRESH_TTL;
            const payload = {
              sub: account.id,
              email: account.email,
              roles,
              activeRole: roles[0] || AccountRoleType.BUYER,
            };
            const accessToken = await this.jwtService.signAsync(payload, {
              expiresIn: "15m",
              secret: this.configService.get<string>("JWT_SECRET"),
            });
            return {
              accessToken,
              refreshToken: activeRotatedToken,
              expiresInSeconds: 900,
              refreshTokenExpiresInSeconds: refreshTtl,
              user: {
                id: account.id,
                email: account.email,
                phone: account.phone,
                fullName: account.fullName,
                roles,
                activeRole: roles[0] || AccountRoleType.BUYER,
              },
            };
          }
        }
      }

      throw new UnauthorizedException("Invalid or expired refresh token");
    }

    // Invalidate used refresh token (token rotation)
    await this.redisClient.del(redisKey);

    const account = await this.accountRepo.findOne({
      where: { id: accountId },
      relations: ["roles"],
    });

    if (!account || !account.isActive) {
      throw new UnauthorizedException("User account not found or inactive");
    }

    const roles = account.roles?.map((r) => r.role) || [AccountRoleType.BUYER];
    return this.generateTokens(account, roles, roles[0], refreshToken);
  }

  async logout(refreshToken: string): Promise<{ success: boolean }> {
    const redisKey = `refresh_token:${refreshToken}`;
    const accountId = await this.redisClient.get(redisKey);
    if (accountId) {
      await this.redisClient.srem(`account_sessions:${accountId}`, refreshToken);
    }
    await this.redisClient.del(redisKey);
    await this.redisClient.del(`refresh_token_grace:${refreshToken}`);
    return { success: true };
  }

  async revokeAllSessions(accountId: string): Promise<void> {
    const sessionsKey = `account_sessions:${accountId}`;
    const tokens = await this.redisClient.smembers(sessionsKey);
    if (tokens && tokens.length > 0) {
      const pipeline = this.redisClient.pipeline();
      for (const token of tokens) {
        pipeline.del(`refresh_token:${token}`);
        pipeline.del(`refresh_token_grace:${token}`);
      }
      pipeline.del(sessionsKey);
      await pipeline.exec();
    }
  }

  private async generateTokens(
    account: Account,
    roles: string[],
    activeRole: string,
    previousRefreshToken?: string,
  ): Promise<AuthTokensResult> {
    const payload = {
      sub: account.id,
      email: account.email,
      roles,
      activeRole,
    };

    const accessToken = await this.jwtService.signAsync(payload, {
      expiresIn: "15m",
      secret: this.configService.get<string>("JWT_SECRET"),
    });

    // 7-day rolling refresh token for standard campus accounts, 12-hour for Super Admin
    const isAdmin = roles.includes(AccountRoleType.SUPER_ADMIN);
    const refreshTtl = isAdmin ? this.ADMIN_REFRESH_TTL : this.DEFAULT_REFRESH_TTL;

    const refreshToken = randomUUID();
    const redisKey = `refresh_token:${refreshToken}`;

    await this.redisClient.set(redisKey, account.id, "EX", refreshTtl);
    await this.redisClient.sadd(`account_sessions:${account.id}`, refreshToken);
    await this.redisClient.expire(`account_sessions:${account.id}`, refreshTtl);

    // If this was a rotation, store the previous token in grace index for 15s to prevent concurrent tab drops
    if (previousRefreshToken) {
      await this.redisClient.srem(`account_sessions:${account.id}`, previousRefreshToken);
      await this.redisClient.set(
        `refresh_token_grace:${previousRefreshToken}`,
        refreshToken,
        "EX",
        this.GRACE_PERIOD_SECONDS,
      );
    }

    return {
      accessToken,
      refreshToken,
      expiresInSeconds: 900, // 15 mins
      refreshTokenExpiresInSeconds: refreshTtl,
      user: {
        id: account.id,
        email: account.email,
        phone: account.phone,
        fullName: account.fullName,
        roles,
        activeRole,
      },
    };
  }
}
