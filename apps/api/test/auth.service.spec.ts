import { describe, it, expect, beforeEach, vi } from "vitest";
import { Test, TestingModule } from "@nestjs/testing";
import { JwtService } from "@nestjs/jwt";
import { ConfigService } from "@nestjs/config";
import { UnauthorizedException, ConflictException } from "@nestjs/common";
import { AuthService } from "../src/modules/auth/auth.service";
import { PasswordService } from "../src/modules/auth/password.service";

describe("AuthService", () => {
  let authService: AuthService;
  let passwordService: PasswordService;
  let jwtService: JwtService;

  const mockAccount = {
    id: "018f2d5e-8b1a-7b29-b68e-9c2b4c1a7d8e",
    email: "student@abu.edu.ng",
    phone: "+2348012345678",
    fullName: "Ibrahim Musa",
    passwordHash: "$argon2id$v=19$m=65536,t=3,p=4$...",
    isActive: true,
  };

  const mockAccountRepo = {
    findOne: vi.fn(),
    save: vi.fn(),
    create: vi.fn(),
  };

  const mockRoleRepo = {
    find: vi.fn().mockResolvedValue([
      { role: "BUYER" },
      { role: "RUNNER" },
    ]),
    create: vi.fn().mockImplementation((val) => val),
    save: vi.fn(),
  };

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        AuthService,
        {
          provide: PasswordService,
          useValue: {
            hash: vi.fn().mockResolvedValue("hashed_password_123"),
            verify: vi.fn(),
          },
        },
        {
          provide: JwtService,
          useValue: {
            signAsync: vi.fn().mockResolvedValue("jwt_access_token_xyz"),
            verifyAsync: vi.fn(),
          },
        },
        {
          provide: ConfigService,
          useValue: {
            get: vi.fn((key: string, defaultVal: string) => defaultVal || "32char_secret_key_123456789012"),
          },
        },
        {
          provide: "AccountRepository",
          useValue: mockAccountRepo,
        },
        {
          provide: "AccountRoleRepository",
          useValue: mockRoleRepo,
        },
        {
          provide: "REDIS_CLIENT",
          useValue: {
            set: vi.fn().mockResolvedValue("OK"),
            get: vi.fn().mockResolvedValue("018f2d5e-8b1a-7b29-b68e-9c2b4c1a7d8e"),
            del: vi.fn().mockResolvedValue(1),
            sadd: vi.fn().mockResolvedValue(1),
            srem: vi.fn().mockResolvedValue(1),
            expire: vi.fn().mockResolvedValue(1),
            smembers: vi.fn().mockResolvedValue(["sample-token-1"]),
            pipeline: vi.fn().mockReturnValue({
              del: vi.fn().mockReturnThis(),
              exec: vi.fn().mockResolvedValue([]),
            }),
          },
        },
      ],
    }).compile();

    authService = module.get<AuthService>(AuthService);
    passwordService = module.get<PasswordService>(PasswordService);
    jwtService = module.get<JwtService>(JwtService);
  });

  it("registers a new user and grants BUYER role by default", async () => {
    mockAccountRepo.findOne.mockResolvedValue(null);
    mockAccountRepo.create.mockReturnValue({
      ...mockAccount,
      passwordHash: "hashed_password_123",
    });
    mockAccountRepo.save.mockResolvedValue({
      ...mockAccount,
      passwordHash: "hashed_password_123",
    });

    const result = await authService.register({
      email: "newstudent@abu.edu.ng",
      phone: "+2348099887766",
      fullName: "Fatima Aliyu",
      password: "Password123!",
    });

    expect(result).toHaveProperty("accessToken");
    expect(result).toHaveProperty("refreshToken");
    expect(result.user.email).toBe(mockAccount.email);
    expect(mockRoleRepo.save).toHaveBeenCalled();
  });

  it("throws ConflictException if email or phone is already registered", async () => {
    mockAccountRepo.findOne.mockResolvedValue(mockAccount);

    await expect(
      authService.register({
        email: "student@abu.edu.ng",
        phone: "+2348012345678",
        fullName: "Duplicate User",
        password: "Password123!",
      }),
    ).rejects.toThrow(ConflictException);
  });

  it("authenticates valid credentials and returns tokens and roles", async () => {
    mockAccountRepo.findOne.mockResolvedValue(mockAccount);
    vi.mocked(passwordService.verify).mockResolvedValue(true);

    const result = await authService.login({
      identifier: "student@abu.edu.ng",
      password: "Password123!",
    });

    expect(result.accessToken).toBe("jwt_access_token_xyz");
    expect(result.user.roles).toContain("BUYER");
  });

  it("throws UnauthorizedException on invalid password", async () => {
    mockAccountRepo.findOne.mockResolvedValue(mockAccount);
    vi.mocked(passwordService.verify).mockResolvedValue(false);

    await expect(
      authService.login({
        identifier: "student@abu.edu.ng",
        password: "WrongPassword!",
      }),
    ).rejects.toThrow(UnauthorizedException);
  });
});
