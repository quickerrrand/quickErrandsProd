"use strict";
var __decorate = (this && this.__decorate) || function (decorators, target, key, desc) {
    var c = arguments.length, r = c < 3 ? target : desc === null ? desc = Object.getOwnPropertyDescriptor(target, key) : desc, d;
    if (typeof Reflect === "object" && typeof Reflect.decorate === "function") r = Reflect.decorate(decorators, target, key, desc);
    else for (var i = decorators.length - 1; i >= 0; i--) if (d = decorators[i]) r = (c < 3 ? d(r) : c > 3 ? d(target, key, r) : d(target, key)) || r;
    return c > 3 && r && Object.defineProperty(target, key, r), r;
};
var __metadata = (this && this.__metadata) || function (k, v) {
    if (typeof Reflect === "object" && typeof Reflect.metadata === "function") return Reflect.metadata(k, v);
};
var __param = (this && this.__param) || function (paramIndex, decorator) {
    return function (target, key) { decorator(target, key, paramIndex); }
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.AuthService = void 0;
const common_1 = require("@nestjs/common");
const typeorm_1 = require("@nestjs/typeorm");
const typeorm_2 = require("typeorm");
const jwt_1 = require("@nestjs/jwt");
const config_1 = require("@nestjs/config");
const node_crypto_1 = require("node:crypto");
const ioredis_1 = require("ioredis");
const account_entity_1 = require("./entities/account.entity");
const account_role_entity_1 = require("./entities/account-role.entity");
const password_service_1 = require("./password.service");
let AuthService = class AuthService {
    accountRepo;
    roleRepo;
    passwordService;
    jwtService;
    configService;
    redisClient;
    DEFAULT_REFRESH_TTL = 7 * 24 * 60 * 60;
    ADMIN_REFRESH_TTL = 12 * 60 * 60;
    GRACE_PERIOD_SECONDS = 15;
    constructor(accountRepo, roleRepo, passwordService, jwtService, configService, redisClient) {
        this.accountRepo = accountRepo;
        this.roleRepo = roleRepo;
        this.passwordService = passwordService;
        this.jwtService = jwtService;
        this.configService = configService;
        this.redisClient = redisClient;
    }
    async register(dto) {
        const existingEmail = await this.accountRepo.findOne({
            where: { email: dto.email.toLowerCase().trim() },
        });
        if (existingEmail) {
            throw new common_1.ConflictException("Email address is already registered");
        }
        const existingPhone = await this.accountRepo.findOne({
            where: { phone: dto.phone.trim() },
        });
        if (existingPhone) {
            throw new common_1.ConflictException("Phone number is already registered");
        }
        const passwordHash = await this.passwordService.hash(dto.password);
        const account = this.accountRepo.create({
            email: dto.email.toLowerCase().trim(),
            phone: dto.phone.trim(),
            fullName: dto.fullName.trim(),
            passwordHash,
            isActive: true,
        });
        const savedAccount = await this.accountRepo.save(account);
        const defaultRole = this.roleRepo.create({
            accountId: savedAccount.id,
            role: account_role_entity_1.AccountRoleType.BUYER,
        });
        await this.roleRepo.save(defaultRole);
        return this.generateTokens(savedAccount, [account_role_entity_1.AccountRoleType.BUYER], account_role_entity_1.AccountRoleType.BUYER);
    }
    async login(dto) {
        const identifier = dto.identifier.toLowerCase().trim();
        const account = await this.accountRepo.findOne({
            where: [{ email: identifier }, { phone: identifier }],
            relations: ["roles"],
        });
        if (!account) {
            throw new common_1.UnauthorizedException("Invalid credentials");
        }
        if (!account.isActive) {
            throw new common_1.UnauthorizedException("Account is deactivated");
        }
        const isValid = await this.passwordService.verify(dto.password, account.passwordHash);
        if (!isValid) {
            throw new common_1.UnauthorizedException("Invalid credentials");
        }
        const roles = account.roles && account.roles.length > 0
            ? account.roles.map((r) => r.role)
            : [account_role_entity_1.AccountRoleType.BUYER];
        return this.generateTokens(account, roles, roles[0]);
    }
    async refresh(refreshToken) {
        const redisKey = `refresh_token:${refreshToken}`;
        let accountId = await this.redisClient.get(redisKey);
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
                        const roles = account.roles?.map((r) => r.role) || [account_role_entity_1.AccountRoleType.BUYER];
                        const isAdmin = roles.includes(account_role_entity_1.AccountRoleType.SUPER_ADMIN);
                        const refreshTtl = isAdmin ? this.ADMIN_REFRESH_TTL : this.DEFAULT_REFRESH_TTL;
                        const payload = {
                            sub: account.id,
                            email: account.email,
                            roles,
                            activeRole: roles[0] || account_role_entity_1.AccountRoleType.BUYER,
                        };
                        const accessToken = await this.jwtService.signAsync(payload, {
                            expiresIn: "15m",
                            secret: this.configService.get("JWT_SECRET"),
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
                                activeRole: roles[0] || account_role_entity_1.AccountRoleType.BUYER,
                            },
                        };
                    }
                }
            }
            throw new common_1.UnauthorizedException("Invalid or expired refresh token");
        }
        await this.redisClient.del(redisKey);
        const account = await this.accountRepo.findOne({
            where: { id: accountId },
            relations: ["roles"],
        });
        if (!account || !account.isActive) {
            throw new common_1.UnauthorizedException("User account not found or inactive");
        }
        const roles = account.roles?.map((r) => r.role) || [account_role_entity_1.AccountRoleType.BUYER];
        return this.generateTokens(account, roles, roles[0], refreshToken);
    }
    async logout(refreshToken) {
        const redisKey = `refresh_token:${refreshToken}`;
        const accountId = await this.redisClient.get(redisKey);
        if (accountId) {
            await this.redisClient.srem(`account_sessions:${accountId}`, refreshToken);
        }
        await this.redisClient.del(redisKey);
        await this.redisClient.del(`refresh_token_grace:${refreshToken}`);
        return { success: true };
    }
    async revokeAllSessions(accountId) {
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
    async generateTokens(account, roles, activeRole, previousRefreshToken) {
        const payload = {
            sub: account.id,
            email: account.email,
            roles,
            activeRole,
        };
        const accessToken = await this.jwtService.signAsync(payload, {
            expiresIn: "15m",
            secret: this.configService.get("JWT_SECRET"),
        });
        const isAdmin = roles.includes(account_role_entity_1.AccountRoleType.SUPER_ADMIN);
        const refreshTtl = isAdmin ? this.ADMIN_REFRESH_TTL : this.DEFAULT_REFRESH_TTL;
        const refreshToken = (0, node_crypto_1.randomUUID)();
        const redisKey = `refresh_token:${refreshToken}`;
        await this.redisClient.set(redisKey, account.id, "EX", refreshTtl);
        await this.redisClient.sadd(`account_sessions:${account.id}`, refreshToken);
        await this.redisClient.expire(`account_sessions:${account.id}`, refreshTtl);
        if (previousRefreshToken) {
            await this.redisClient.srem(`account_sessions:${account.id}`, previousRefreshToken);
            await this.redisClient.set(`refresh_token_grace:${previousRefreshToken}`, refreshToken, "EX", this.GRACE_PERIOD_SECONDS);
        }
        return {
            accessToken,
            refreshToken,
            expiresInSeconds: 900,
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
};
exports.AuthService = AuthService;
exports.AuthService = AuthService = __decorate([
    (0, common_1.Injectable)(),
    __param(0, (0, typeorm_1.InjectRepository)(account_entity_1.Account)),
    __param(1, (0, typeorm_1.InjectRepository)(account_role_entity_1.AccountRole)),
    __param(5, (0, common_1.Inject)("REDIS_CLIENT")),
    __metadata("design:paramtypes", [typeorm_2.Repository,
        typeorm_2.Repository,
        password_service_1.PasswordService,
        jwt_1.JwtService,
        config_1.ConfigService,
        ioredis_1.default])
], AuthService);
//# sourceMappingURL=auth.service.js.map