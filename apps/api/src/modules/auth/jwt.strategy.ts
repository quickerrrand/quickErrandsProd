import { Inject, Injectable, Optional, UnauthorizedException } from "@nestjs/common";
import { PassportStrategy } from "@nestjs/passport";
import { ExtractJwt, Strategy } from "passport-jwt";
import { ConfigService } from "@nestjs/config";
import { InjectRepository } from "@nestjs/typeorm";
import { Repository } from "typeorm";
import type Redis from "ioredis";
import { Account } from "./entities/account.entity";
import { AccountRoleType } from "./entities/account-role.entity";

export interface JwtPayload {
  sub: string;
  /** Session (refresh family) id; revoking the session invalidates its access tokens immediately. */
  sid?: string;
  email?: string;
  roles: string[];
  activeRole: string;
  iat?: number;
  exp?: number;
}

@Injectable()
export class JwtStrategy extends PassportStrategy(Strategy) {
  constructor(
    configService: ConfigService,
    @InjectRepository(Account)
    private readonly accountRepo: Repository<Account>,
    @Optional() @Inject("REDIS_CLIENT")
    private readonly redis?: Redis,
  ) {
    const secret = configService.get<string>("JWT_SECRET");
    super({
      jwtFromRequest: ExtractJwt.fromAuthHeaderAsBearerToken(),
      ignoreExpiration: false,
      // validateConfig guarantees JWT_SECRET (>= 32 chars) at boot; no fallback secret.
      secretOrKey: secret as string,
    });
  }

  async validate(payload: JwtPayload): Promise<Account & { activeRole: string; roles: string[]; sessionId?: string }> {
    if (this.redis) {
      const owner = payload.sid ? await this.redis.get(`refresh_family:${payload.sid}`) : null;
      if (owner !== payload.sub) {
        throw new UnauthorizedException("User session is invalid or deactivated");
      }
    }

    const account = await this.accountRepo.findOne({
      where: { id: payload.sub },
      relations: ["roles"],
    });

    if (!account || !account.isActive || (account.status ?? "ACTIVE") !== "ACTIVE") {
      throw new UnauthorizedException("User session is invalid or deactivated");
    }

    const roles = account.roles?.map((r) => r.role) || [];
    const activeRole = roles.includes(payload.activeRole as AccountRoleType)
      ? payload.activeRole
      : roles[0] || AccountRoleType.BUYER;

    return Object.assign(account, {
      activeRole,
      roles,
      sessionId: payload.sid,
    });
  }
}
