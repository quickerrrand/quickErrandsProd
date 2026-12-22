import { Injectable, UnauthorizedException } from "@nestjs/common";
import { PassportStrategy } from "@nestjs/passport";
import { ExtractJwt, Strategy } from "passport-jwt";
import { ConfigService } from "@nestjs/config";
import { InjectRepository } from "@nestjs/typeorm";
import { Repository } from "typeorm";
import { Account } from "./entities/account.entity";
import { AccountRoleType } from "./entities/account-role.entity";

export interface JwtPayload {
  sub: string;
  email: string;
  roles: string[];
  activeRole: string;
}

@Injectable()
export class JwtStrategy extends PassportStrategy(Strategy) {
  constructor(
    configService: ConfigService,
    @InjectRepository(Account)
    private readonly accountRepo: Repository<Account>,
  ) {
    super({
      jwtFromRequest: ExtractJwt.fromAuthHeaderAsBearerToken(),
      ignoreExpiration: false,
      secretOrKey: configService.get<string>("JWT_SECRET", "default_secret_32_characters_min_len"),
    });
  }

  async validate(payload: JwtPayload): Promise<Account & { activeRole: string; roles: string[] }> {
    const account = await this.accountRepo.findOne({
      where: { id: payload.sub },
      relations: ["roles"],
    });

    if (!account || !account.isActive) {
      throw new UnauthorizedException("User session is invalid or deactivated");
    }

    const roles = account.roles?.map((r) => r.role) || [];
    const activeRole = roles.includes(payload.activeRole as AccountRoleType)
      ? payload.activeRole
      : roles[0] || AccountRoleType.BUYER;

    return Object.assign(account, {
      activeRole,
      roles,
    });
  }
}
