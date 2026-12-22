import { Type } from "class-transformer";
import {
  ArrayUnique,
  IsArray,
  IsIn,
  IsInt,
  IsISO8601,
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUUID,
  Max,
  MaxLength,
  Min,
  MinLength,
  ValidateNested,
} from "class-validator";
import { ApiProperty, ApiPropertyOptional } from "@nestjs/swagger";
import { RUNNER_SERVICES, RunnerService, RunnerStatus } from "../../runners/entities/runner-profile.entity";

export const ADMIN_REASON_CODES = [
  "VERIFICATION_PASSED",
  "VERIFICATION_FAILED",
  "DOCUMENTS_INVALID",
  "POLICY_VIOLATION",
  "FRAUD_SUSPECTED",
  "SAFETY_CONCERN",
  "CUSTOMER_COMPLAINTS",
  "USER_REQUEST",
  "REINSTATED_AFTER_REVIEW",
  "RUNNER_UNRESPONSIVE",
  "NO_RUNNER_FOUND",
  "RUNNER_REQUEST",
  // Finance (payouts, reconciliation)
  "PROVIDER_CONFIRMED",
  "LEDGER_CORRECTED",
  "DUPLICATE",
  "BANK_DETAILS_CHANGED",
  "DISPUTE_OPEN",
  "CHECKS_PASSED",
  "ISSUE_RESOLVED",
  "SCHEDULED_PAYOUT_RUN",
  "MANUAL_PAYOUT_RUN",
  "REVIEWED_AND_APPROVED",
  "OTHER",
] as const;
export type AdminReasonCode = (typeof ADMIN_REASON_CODES)[number];

/** Every governance change carries a structured reason and a human note for the audit trail. */
export class AdminReasonDto {
  @ApiProperty({ enum: ADMIN_REASON_CODES })
  @IsIn(ADMIN_REASON_CODES)
  reasonCode!: AdminReasonCode;

  @ApiProperty({ minLength: 10 })
  @IsString()
  @MinLength(10)
  @MaxLength(2000)
  note!: string;
}

export class PageQueryDto {
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(10_000)
  page = 1;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  limit = 20;
}

export class AuditLogQueryDto extends PageQueryDto {
  @IsOptional()
  @IsString()
  @MaxLength(64)
  resourceType?: string;
}

export class UserListQueryDto extends PageQueryDto {
  @IsOptional()
  @IsString()
  @MaxLength(100)
  search?: string;
}

export class UpdateUserStatusDto extends AdminReasonDto {
  @ApiProperty({ enum: ["ACTIVE", "SUSPENDED"] })
  @IsIn(["ACTIVE", "SUSPENDED"])
  status!: "ACTIVE" | "SUSPENDED";
}

export class UpdateVendorStatusDto extends AdminReasonDto {
  @ApiProperty({ enum: ["APPROVED", "REJECTED", "SUSPENDED"] })
  @IsIn(["APPROVED", "REJECTED", "SUSPENDED"])
  status!: "APPROVED" | "REJECTED" | "SUSPENDED";
}

export class AdminUpdateRunnerStatusDto extends AdminReasonDto {
  @ApiProperty({ enum: [RunnerStatus.APPROVED, RunnerStatus.REJECTED, RunnerStatus.SUSPENDED] })
  @IsIn([RunnerStatus.APPROVED, RunnerStatus.REJECTED, RunnerStatus.SUSPENDED])
  status!: RunnerStatus;
}

export class GasEligibilityDto {
  @ApiProperty({ description: "GAS_EVIDENCE upload key (safety training / certification evidence)" })
  @IsString()
  @IsNotEmpty()
  @MaxLength(255)
  evidenceKey!: string;

  @ApiProperty({ description: "ISO-8601 expiry of the gas safety approval (future)" })
  @IsISO8601({ strict: true })
  expiresAt!: string;
}

export class RunnerEligibilityDto extends AdminReasonDto {
  @ApiProperty({ enum: RUNNER_SERVICES, isArray: true })
  @IsArray()
  @ArrayUnique()
  @IsIn(RUNNER_SERVICES.filter((s) => s !== "COOKING_GAS"), { each: true, message: "Use the gas field to grant COOKING_GAS" })
  services!: Exclude<RunnerService, "COOKING_GAS">[];

  @ApiPropertyOptional({ type: GasEligibilityDto, description: "Omit to revoke gas eligibility" })
  @IsOptional()
  @ValidateNested()
  @Type(() => GasEligibilityDto)
  gas?: GasEligibilityDto;
}

export class IdentityDocumentQueryDto {
  @IsOptional()
  @IsIn(["studentId", "nationalId"])
  type?: "studentId" | "nationalId";
}

export class DispatchJobsQueryDto extends PageQueryDto {
  @IsOptional()
  @IsIn(["DISPATCH_PENDING", "SEARCHING_RUNNER", "RUNNER_ASSIGNED", "ARRIVED_AT_PICKUP", "PICKED_UP", "ARRIVED_AT_DROPOFF", "DELIVERED", "FAILED"])
  status?: string;

  @IsOptional()
  @IsIn(["true", "false"])
  stuck?: "true" | "false";
}

export class ReassignJobDto extends AdminReasonDto {
  @ApiPropertyOptional({ description: "Offer directly to this runner profile id; omit to send a new wave" })
  @IsOptional()
  @IsUUID()
  runnerId?: string;
}

export class AdminRunnersQueryDto extends PageQueryDto {
  @IsOptional()
  @IsIn(Object.values(RunnerStatus))
  status?: RunnerStatus;

  @IsOptional()
  @IsIn(["true", "false"])
  online?: "true" | "false";
}
