import { Type } from "class-transformer";
import { IsIn, IsInt, IsOptional, IsString, IsUUID, Matches, Max, MaxLength, Min, MinLength } from "class-validator";
import { ApiProperty, ApiPropertyOptional } from "@nestjs/swagger";
import { PageQueryDto } from "../../admin/dto/admin.dto";
import { PayoutBatchStatus, PayoutStatus } from "../entities/payout.entity";
import { DisputeStatus } from "../entities/dispute.entity";

export class PayoutAccountDto {
  @ApiProperty({ example: "058", description: "CBN bank code from GET /banks" })
  @IsString()
  @Matches(/^\d{3,6}$/)
  bankCode!: string;

  @ApiProperty({ example: "0123456789", description: "10-digit NUBAN; only the last 4 digits are stored" })
  @IsString()
  @Matches(/^\d{10}$/)
  accountNumber!: string;
}

export class MyPayoutsQueryDto {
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

  @ApiPropertyOptional({ description: "List a vendor's payouts instead of the caller's runner payouts (owner only)" })
  @IsOptional()
  @IsUUID()
  vendorId?: string;
}

export class AdminPayoutsQueryDto extends PageQueryDto {
  @IsOptional()
  @IsIn(Object.values(PayoutStatus))
  status?: PayoutStatus;
}

export class ReconciliationQueryDto extends PageQueryDto {
  @IsOptional()
  @IsIn(["OPEN", "RESOLVED"])
  status?: "OPEN" | "RESOLVED";
}

export class DisputesQueryDto extends PageQueryDto {
  @IsOptional()
  @IsIn(Object.values(DisputeStatus))
  status?: DisputeStatus;
}

export class ResolveDisputeDto {
  @ApiProperty({ enum: ["ACCEPTED", "CONTESTED"] })
  @IsIn(["ACCEPTED", "CONTESTED"])
  outcome!: "ACCEPTED" | "CONTESTED";

  @ApiProperty({ minLength: 10, description: "What was decided and what evidence was (or will be) submitted on Paystack" })
  @IsString()
  @MinLength(10)
  @MaxLength(2000)
  evidenceNote!: string;
}

export class BatchesQueryDto extends PageQueryDto {
  @IsOptional()
  @IsIn(Object.values(PayoutBatchStatus))
  status?: PayoutBatchStatus;
}

export class ResolveBankQueryDto extends PayoutAccountDto {}
