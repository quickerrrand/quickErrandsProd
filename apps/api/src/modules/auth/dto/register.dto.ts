import { IsEmail, IsNotEmpty, IsString, Matches, MaxLength, MinLength } from "class-validator";
import { ApiProperty } from "@nestjs/swagger";

export class RegisterDto {
  @ApiProperty({ example: "student@abu.edu.ng" })
  @IsEmail({}, { message: "Invalid email format" })
  @MaxLength(255)
  email!: string;

  @ApiProperty({ example: "08012345678", description: "Nigerian mobile number; stored as E.164 (+234...)" })
  @IsString()
  @IsNotEmpty()
  @MaxLength(20)
  phone!: string;

  @ApiProperty({ example: "Ibrahim Musa" })
  @IsString()
  @IsNotEmpty()
  @MaxLength(120)
  fullName!: string;

  @ApiProperty({ example: "Password123!" })
  @IsString()
  @MinLength(8, { message: "Password must be at least 8 characters long" })
  @MaxLength(128)
  password!: string;

  @ApiProperty({ example: "2026-01-15", description: "Version of the Terms of Service the user accepted" })
  @IsString()
  @IsNotEmpty()
  @MaxLength(32)
  acceptedTermsVersion!: string;

  @ApiProperty({ example: "2004-05-17", description: "YYYY-MM-DD; users must be 18 or older" })
  @Matches(/^\d{4}-\d{2}-\d{2}$/, { message: "dateOfBirth must be YYYY-MM-DD" })
  dateOfBirth!: string;
}
