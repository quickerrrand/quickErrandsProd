import { Controller, Get, HttpStatus, Res } from "@nestjs/common";
import { ApiTags, ApiOperation, ApiResponse } from "@nestjs/swagger";
import { SkipThrottle } from "@nestjs/throttler";
import type { Response } from "express";
import { HealthService, HealthCheckResult } from "./health.service";

@ApiTags("System Health")
@Controller("health")
@SkipThrottle()
export class HealthController {
  constructor(private readonly healthService: HealthService) {}

  @Get()
  @ApiOperation({ summary: "Check system health and database/redis connectivity" })
  @ApiResponse({ status: 200, description: "System is healthy" })
  @ApiResponse({ status: 503, description: "Database or Redis is unavailable" })
  async getHealth(@Res({ passthrough: true }) res: Response): Promise<HealthCheckResult> {
    const result = await this.healthService.checkHealth();
    // Load balancers act on the status code, so a degraded dependency must not answer 200.
    if (result.status !== "ok") res.status(HttpStatus.SERVICE_UNAVAILABLE);
    return result;
  }
}
