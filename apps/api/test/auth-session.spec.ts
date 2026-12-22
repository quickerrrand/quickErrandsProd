import { UnauthorizedException } from "@nestjs/common";
import { describe, expect, it, vi } from "vitest";
import { AuthController } from "../src/modules/auth/auth.controller";
import { AccountRoleType } from "../src/modules/auth/entities/account-role.entity";
import { JwtStrategy } from "../src/modules/auth/jwt.strategy";

const configService = {
  get: vi.fn((_: string, fallback?: string) => fallback),
};

function accountWithRoles(
  roles: AccountRoleType[],
  isActive = true,
) {
  return {
    id: "account-1",
    email: "buyer@quickerrand.app",
    phone: "+2348012345678",
    fullName: "Amina Yusuf",
    passwordHash: "never-return-this",
    isActive,
    roles: roles.map((role) => ({ role })),
  };
}

describe("canonical auth session identity", () => {
  it("derives roles and active role from the current account record", async () => {
    const accountRepo = {
      findOne: vi
        .fn()
        .mockResolvedValue(
          accountWithRoles([AccountRoleType.BUYER, AccountRoleType.RUNNER]),
        ),
    };
    const strategy = new JwtStrategy(configService as never, accountRepo as never);

    const user = await strategy.validate({
      sub: "account-1",
      email: "buyer@quickerrand.app",
      roles: [AccountRoleType.SUPER_ADMIN],
      activeRole: AccountRoleType.RUNNER,
    });

    expect(user.roles).toEqual([AccountRoleType.BUYER, AccountRoleType.RUNNER]);
    expect(user.activeRole).toBe(AccountRoleType.RUNNER);
  });

  it("falls back when a token's active role is no longer granted", async () => {
    const accountRepo = {
      findOne: vi
        .fn()
        .mockResolvedValue(accountWithRoles([AccountRoleType.BUYER])),
    };
    const strategy = new JwtStrategy(configService as never, accountRepo as never);

    const user = await strategy.validate({
      sub: "account-1",
      email: "buyer@quickerrand.app",
      roles: [AccountRoleType.RUNNER],
      activeRole: AccountRoleType.RUNNER,
    });

    expect(user.roles).toEqual([AccountRoleType.BUYER]);
    expect(user.activeRole).toBe(AccountRoleType.BUYER);
  });

  it("rejects a deactivated account even when the JWT is otherwise valid", async () => {
    const accountRepo = {
      findOne: vi
        .fn()
        .mockResolvedValue(accountWithRoles([AccountRoleType.BUYER], false)),
    };
    const strategy = new JwtStrategy(configService as never, accountRepo as never);

    await expect(
      strategy.validate({
        sub: "account-1",
        email: "buyer@quickerrand.app",
        roles: [AccountRoleType.BUYER],
        activeRole: AccountRoleType.BUYER,
      }),
    ).rejects.toThrow(UnauthorizedException);
  });

  it("returns only the stable minimal identity from the current user", () => {
    const controller = new AuthController({} as never);
    const profile = controller.getProfile({
      id: "account-1",
      email: "buyer@quickerrand.app",
      phone: "+2348012345678",
      fullName: "Amina Yusuf",
      passwordHash: "never-return-this",
      isActive: true,
      roles: [AccountRoleType.BUYER],
      activeRole: AccountRoleType.BUYER,
    });

    expect(profile).toEqual({
      id: "account-1",
      email: "buyer@quickerrand.app",
      phone: "+2348012345678",
      fullName: "Amina Yusuf",
      roles: [AccountRoleType.BUYER],
      activeRole: AccountRoleType.BUYER,
    });
  });
});
