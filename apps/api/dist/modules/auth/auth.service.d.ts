import { Repository } from "typeorm";
import { JwtService } from "@nestjs/jwt";
import { ConfigService } from "@nestjs/config";
import Redis from "ioredis";
import { Account } from "./entities/account.entity";
import { AccountRole } from "./entities/account-role.entity";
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
export declare class AuthService {
    private readonly accountRepo;
    private readonly roleRepo;
    private readonly passwordService;
    private readonly jwtService;
    private readonly configService;
    private readonly redisClient;
    private readonly DEFAULT_REFRESH_TTL;
    private readonly ADMIN_REFRESH_TTL;
    private readonly GRACE_PERIOD_SECONDS;
    constructor(accountRepo: Repository<Account>, roleRepo: Repository<AccountRole>, passwordService: PasswordService, jwtService: JwtService, configService: ConfigService, redisClient: Redis);
    register(dto: RegisterDto): Promise<AuthTokensResult>;
    login(dto: LoginDto): Promise<AuthTokensResult>;
    refresh(refreshToken: string): Promise<AuthTokensResult>;
    logout(refreshToken: string): Promise<{
        success: boolean;
    }>;
    revokeAllSessions(accountId: string): Promise<void>;
    private generateTokens;
}
