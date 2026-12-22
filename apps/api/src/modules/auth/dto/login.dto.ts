import { IsEmail, IsNotEmpty, IsOptional, IsString, IsUrl, Matches, MaxLength, MinLength } from "class-validator";
import { ApiProperty, ApiPropertyOptional } from "@nestjs/swagger";

export class LoginDto {
  @ApiProperty({ example: "student@abu.edu.ng" })
  @IsString()
  @IsNotEmpty()
  @MaxLength(255)
  identifier!: string; // email or phone

  @ApiProperty({ example: "Password123!" })
  @IsString()
  @IsNotEmpty()
  @MaxLength(128)
  password!: string;
}

export class LogoutDto {
  @ApiPropertyOptional({ description: "This device's Web Push endpoint to deactivate; all are deactivated when omitted" })
  @IsOptional()
  @IsUrl({ protocols: ["https"], require_protocol: true })
  @MaxLength(2048)
  pushEndpoint?: string;
}

export class SwitchRoleDto {
  @ApiProperty({ enum: ["BUYER", "RUNNER", "VENDOR_OWNER", "VENDOR_STAFF", "SUPER_ADMIN"] })
  @IsString()
  @IsNotEmpty()
  role!: string;
}

export class PhoneDto {
  @ApiProperty({ example: "08012345678" })
  @IsString()
  @IsNotEmpty()
  @MaxLength(20)
  phone!: string;
}

export class PhoneVerifyDto extends PhoneDto {
  @ApiProperty({ example: "123456" })
  @Matches(/^\d{6}$/, { message: "code must be 6 digits" })
  code!: string;
}

export class PasswordResetDto extends PhoneVerifyDto {
  @ApiProperty()
  @IsString()
  @MinLength(8, { message: "Password must be at least 8 characters long" })
  @MaxLength(128)
  newPassword!: string;
}

export class DeleteAccountDto {
  @ApiProperty()
  @IsString()
  @IsNotEmpty()
  @MaxLength(128)
  password!: string;
}

/**
 * Profile edit: name and/or email. A new email only takes effect after the emailed code is confirmed
 * (POST /auth/email/verify). Phone changes go through the OTP flow, so `phone` here is rejected by the whitelist.
 */
export class UpdateProfileDto {
  @ApiPropertyOptional({ example: "Ibrahim Musa" })
  @IsOptional()
  @IsString()
  @IsNotEmpty()
  @MaxLength(120)
  fullName?: string;

  @ApiPropertyOptional({ example: "ibrahim@example.com" })
  @IsOptional()
  @IsEmail()
  @MaxLength(255)
  email?: string;
}

export class CodeDto {
  @ApiProperty({ example: "123456" })
  @Matches(/^\d{6}$/, { message: "code must be 6 digits" })
  code!: string;
}

export class PhoneChangeOtpDto {
  @ApiProperty({ example: "08012345678" })
  @IsString()
  @IsNotEmpty()
  @MaxLength(20)
  newPhone!: string;
}

export class PhoneChangeVerifyDto extends PhoneChangeOtpDto {
  @ApiProperty({ example: "123456" })
  @Matches(/^\d{6}$/, { message: "code must be 6 digits" })
  code!: string;

  @ApiProperty({ description: "Current password, re-checked before the number changes" })
  @IsString()
  @IsNotEmpty()
  @MaxLength(128)
  password!: string;
}

export class SetAvatarDto {
  @ApiProperty({ description: "Key returned by POST /uploads/presign with purpose AVATAR" })
  @IsString()
  @IsNotEmpty()
  @MaxLength(255)
  key!: string;
}
