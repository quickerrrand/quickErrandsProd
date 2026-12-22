import { IsEnum, IsLatitude, IsLongitude, IsNotEmpty, IsOptional, IsString, Matches } from "class-validator";
import { Type } from "class-transformer";
import { ApiProperty, ApiPropertyOptional } from "@nestjs/swagger";
import { JobStatus } from "../entities/fulfillment-job.entity";

export class VerifyPinDto {
  @ApiProperty({ example: "4821", description: "4-digit verification PIN provided by customer or vendor" })
  @IsString()
  @IsNotEmpty()
  @Matches(/^\d{4}$/, { message: "PIN must be exactly 4 numeric digits" })
  pin!: string;
}

export class UpdateJobStatusDto {
  @ApiProperty({ enum: JobStatus, example: JobStatus.ARRIVED_AT_PICKUP })
  @IsEnum(JobStatus)
  status!: JobStatus;
}

export class CheckCapacityDto {
  @ApiProperty({ example: "018f2d5e-8b1a-7b29-b68e-9c2b4c1a7d01", description: "Campus ID" })
  @IsString()
  @IsNotEmpty()
  campusId!: string;

  @ApiProperty({ example: 11.152, description: "Pickup location latitude" })
  @Type(() => Number)
  @IsLatitude()
  latitude!: number;

  @ApiProperty({ example: 7.649, description: "Pickup location longitude" })
  @Type(() => Number)
  @IsLongitude()
  longitude!: number;

  @ApiPropertyOptional({ example: "FOOD_AND_DRINKS", description: "Service type" })
  @IsOptional()
  @IsString()
  serviceType?: string;
}
