import {
  IsBoolean,
  IsEnum,
  IsNotEmpty,
  IsNumber,
  IsOptional,
  IsString,
} from "class-validator";
import { ApiProperty, ApiPropertyOptional } from "@nestjs/swagger";
import { RunnerStatus, VehicleType } from "../entities/runner-profile.entity";

export class OnboardRunnerDto {
  @ApiProperty({ example: "018f2d5e-8b1a-7b29-b68e-9c2b4c1a7d01" })
  @IsString()
  @IsNotEmpty()
  campusId!: string;

  @ApiProperty({ enum: VehicleType, example: VehicleType.BICYCLE })
  @IsEnum(VehicleType)
  vehicleType!: VehicleType;

  @ApiPropertyOptional({ example: "runners/student_id_123.pdf", description: "Private object key; provide exactly one identity document" })
  @IsString()
  @IsOptional()
  studentIdUrl?: string;

  @ApiPropertyOptional({ example: "runners/nin_slip_123.pdf", description: "Private object key; provide exactly one identity document" })
  @IsString()
  @IsOptional()
  nationalIdUrl?: string;
}

export class UpdateRunnerLocationDto {
  @ApiProperty({ example: 11.15234 })
  @IsNumber()
  latitude!: number;

  @ApiProperty({ example: 7.64891 })
  @IsNumber()
  longitude!: number;

  @ApiPropertyOptional({ example: 4.5, description: "GPS accuracy in meters" })
  @IsNumber()
  @IsOptional()
  accuracyMeters?: number;
}

export class ToggleOnlineStatusDto {
  @ApiProperty({ example: true })
  @IsBoolean()
  isOnline!: boolean;
}

export class SetGasEligibilityDto {
  @ApiProperty({ example: true, description: "Super Admin explicit grant/revocation of Cooking Gas safety certification" })
  @IsBoolean()
  isEligible!: boolean;

  @ApiProperty({ example: "Certified safety equipment verified" })
  @IsString()
  @IsNotEmpty()
  reason!: string;
}

export class UpdateRunnerStatusDto {
  @ApiProperty({ enum: RunnerStatus, example: RunnerStatus.APPROVED })
  @IsEnum(RunnerStatus)
  @IsNotEmpty()
  status!: RunnerStatus;

  @ApiPropertyOptional({ example: "Onboarding documents verified; required when rejecting or suspending" })
  @IsString()
  @IsOptional()
  reason?: string;
}
