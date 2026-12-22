import {
  Body,
  Controller,
  Delete,
  Get,
  Patch,
  HttpCode,
  HttpStatus,
  Post,
  Req,
  Res,
  UnauthorizedException,
  UseGuards,
} from "@nestjs/common";
import { ApiBearerAuth, ApiOperation, ApiResponse, ApiTags } from "@nestjs/swagger";
import { Throttle } from "@nestjs/throttler";
import type { Request, Response } from "express";

import { AuthResponseBody, AuthService, AuthTokensResult } from "./auth.service";
import { RegisterDto } from "./dto/register.dto";
import {
  CodeDto,
  DeleteAccountDto,
  PhoneChangeOtpDto,
  PhoneChangeVerifyDto,
  LoginDto,
  LogoutDto,
  PasswordResetDto,
  PhoneDto,
  PhoneVerifyDto,
  SetAvatarDto,
  SwitchRoleDto,
  UpdateProfileDto,
} from "./dto/login.dto";
import { JwtAuthGuard } from "../../common/guards/jwt-auth.guard";
import { CurrentUser } from "../../common/decorators/current-user.decorator";
import { Public } from "../../common/decorators/public.decorator";

export const REFRESH_COOKIE_NAME = "quickerrand_refresh_token";
// The refresh cookie is only needed by /auth/refresh and /auth/logout.
const REFRESH_COOKIE_PATH = "/api/v1/auth";

/** Strict per-IP limits for credential and OTP routes (requests per minute). */
const STRICT = { default: { limit: 5, ttl: 60_000 } };
const OTP = { default: { limit: 3, ttl: 60_000 } };

function refreshCookieOptions() {
  return {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax" as const,
    path: REFRESH_COOKIE_PATH,
  };
}

function setRefreshTokenCookie(res: Response, refreshToken: string, maxAgeSeconds: number) {
  res.cookie(REFRESH_COOKIE_NAME, refreshToken, { ...refreshCookieOptions(), maxAge: maxAgeSeconds * 1000 });
}

function clearRefreshTokenCookie(res: Response) {
  res.clearCookie(REFRESH_COOKIE_NAME, refreshCookieOptions());
}

/** Sets the refresh cookie and strips the refresh token from the JSON body. */
function respondWithSession(res: Response, result: AuthTokensResult): AuthResponseBody {
  const { refreshToken, ...body } = result;
  setRefreshTokenCookie(res, refreshToken, result.refreshTokenExpiresInSeconds);
  return body;
}

@ApiTags("Authentication & Identity")
@Controller("auth")
export class AuthController {
  constructor(private readonly authService: AuthService) {}

  @Public()
  @Throttle(STRICT)
  @Post("register")
  @ApiOperation({ summary: "Register a new user account" })
  @ApiResponse({ status: 201, description: "Account created; refresh token set as HttpOnly cookie" })
  async register(@Body() dto: RegisterDto, @Res({ passthrough: true }) res: Response): Promise<AuthResponseBody> {
    return respondWithSession(res, await this.authService.register(dto));
  }

  @Public()
  @Throttle(STRICT)
  @Post("login")
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: "Authenticate with email or phone and password" })
  async login(@Body() dto: LoginDto, @Res({ passthrough: true }) res: Response): Promise<AuthResponseBody> {
    return respondWithSession(res, await this.authService.login(dto));
  }

  @Public()
  @Throttle({ default: { limit: 30, ttl: 60_000 } })
  @Post("refresh")
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: "Rotate the HttpOnly refresh cookie and issue a new access token" })
  async refresh(@Req() req: Request, @Res({ passthrough: true }) res: Response): Promise<AuthResponseBody> {
    const token = req.cookies?.[REFRESH_COOKIE_NAME];
    if (!token) throw new UnauthorizedException("Refresh session cookie is missing");
    try {
      return respondWithSession(res, await this.authService.refresh(token));
    } catch (err) {
      clearRefreshTokenCookie(res);
      throw err;
    }
  }

  @Public()
  @Post("logout")
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: "Revoke the current session and this device's push subscription" })
  async logout(
    @Body() dto: LogoutDto,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ): Promise<{ success: boolean }> {
    const token = req.cookies?.[REFRESH_COOKIE_NAME];
    if (token) {
      const accountId = await this.authService.logout(token);
      if (accountId) await this.authService.deactivatePushSubscriptions(accountId, dto?.pushEndpoint);
    }
    clearRefreshTokenCookie(res);
    return { success: true };
  }

  @Get("me")
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: "Get current authenticated user profile" })
  getProfile(@CurrentUser() user: any) {
    return {
      ...this.profileExtras(user),
      id: user.id,
      email: user.email,
      phone: user.phone,
      fullName: user.fullName,
      phoneVerified: Boolean(user.phoneVerifiedAt),
      emailVerified: Boolean(user.isEmailVerified),
      roles: user.roles,
      activeRole: user.activeRole,
    };
  }

  private profileExtras(user: { avatarKey?: string | null }) {
    return user.avatarKey ? { avatarUrl: this.authService.avatarUrl(user.avatarKey) } : {};
  }

  @Patch("me")
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @Throttle(OTP)
  @ApiOperation({ summary: "Edit own profile (name; a new email is pending until POST /auth/email/verify; phone via OTP)" })
  async updateProfile(@CurrentUser("id") accountId: string, @Body() dto: UpdateProfileDto) {
    const view = await this.authService.updateProfile(accountId, dto.fullName);
    if (dto.email !== undefined) await this.authService.requestEmailChange(accountId, dto.email);
    return view;
  }

  @Post("email/verify")
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @Throttle(STRICT)
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: "Confirm a pending email change with the emailed 6-digit code" })
  verifyEmail(@CurrentUser("id") accountId: string, @Body() dto: CodeDto) {
    return this.authService.verifyEmailChange(accountId, dto.code);
  }

  @Post("phone/change/otp")
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @Throttle(OTP)
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: "Send a code to the NEW phone number" })
  async sendPhoneChangeOtp(@CurrentUser("id") accountId: string, @Body() dto: PhoneChangeOtpDto): Promise<void> {
    await this.authService.sendPhoneChangeOtp(accountId, dto.newPhone);
  }

  @Post("phone/change/verify")
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @Throttle(STRICT)
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: "Change the phone number (code + current password); signs out other sessions" })
  async verifyPhoneChange(
    @CurrentUser() user: { id: string; sessionId?: string },
    @Body() dto: PhoneChangeVerifyDto,
    @Req() req: Request,
  ): Promise<void> {
    await this.authService.verifyPhoneChange(user.id, user.sessionId, dto, { ip: req.ip, userAgent: req.get("user-agent") });
  }

  @Patch("me/avatar")
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: "Set the profile photo to an AVATAR upload key from POST /uploads/presign" })
  setAvatar(@CurrentUser("id") accountId: string, @Body() dto: SetAvatarDto): Promise<{ avatarUrl: string | null }> {
    return this.authService.setAvatar(accountId, dto.key);
  }

  @Post("switch-role")
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: "Switch the active role to another role the account already holds" })
  switchRole(@CurrentUser() user: { id: string; sessionId: string }, @Body() dto: SwitchRoleDto): Promise<AuthResponseBody> {
    return this.authService.switchRole(user.id, user.sessionId, dto.role);
  }

  @Post("phone/otp")
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @Throttle(OTP)
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: "Send a phone verification code by SMS" })
  async sendPhoneOtp(@CurrentUser("id") accountId: string, @Body() dto: PhoneDto): Promise<void> {
    await this.authService.sendPhoneOtp(accountId, dto.phone);
  }

  @Post("phone/verify")
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @Throttle(STRICT)
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: "Verify the phone number with the SMS code" })
  async verifyPhone(@CurrentUser("id") accountId: string, @Body() dto: PhoneVerifyDto): Promise<void> {
    await this.authService.verifyPhoneOtp(accountId, dto.phone, dto.code);
  }

  @Public()
  @Throttle(OTP)
  @Post("password/forgot")
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: "Send a password reset code by SMS (always 204)" })
  async forgotPassword(@Body() dto: PhoneDto): Promise<void> {
    await this.authService.forgotPassword(dto.phone);
  }

  @Public()
  @Throttle(STRICT)
  @Post("password/reset")
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: "Reset the password with the SMS code; signs out every session" })
  async resetPassword(@Body() dto: PasswordResetDto): Promise<void> {
    await this.authService.resetPassword(dto.phone, dto.code, dto.newPassword);
  }

  @Get("me/export")
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @Throttle({ default: { limit: 3, ttl: 60_000 } })
  @ApiOperation({ summary: "Download a JSON copy of your personal data" })
  exportMyData(@CurrentUser("id") accountId: string): Promise<Record<string, unknown>> {
    return this.authService.exportMyData(accountId);
  }

  @Delete("me")
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @Throttle(STRICT)
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: "Delete your account: anonymises personal data, keeps financial records" })
  async deleteMe(
    @CurrentUser("id") accountId: string,
    @Body() dto: DeleteAccountDto,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ): Promise<void> {
    await this.authService.deleteMyAccount(accountId, dto.password, { ip: req.ip, userAgent: req.get("user-agent") });
    clearRefreshTokenCookie(res);
  }
}
