import { Controller, Get, HttpStatus, Res, UseGuards } from "@nestjs/common";
import { ApiTags, ApiOperation, ApiResponse, ApiSecurity } from "@nestjs/swagger";
import { SkipThrottle } from "@nestjs/throttler";
import type { Response } from "express";
import { HealthService, HealthCheckResult, OpsSummary, ReadinessResult } from "./health.service";
import { OpsAccessGuard } from "./ops-access.guard";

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

  @Get("live")
  @ApiOperation({ summary: "Liveness: the process is up (no dependency checks)" })
  live(): { status: "ok" } {
    return { status: "ok" };
  }

  @Get("ready")
  @ApiOperation({ summary: "Readiness: DB + Redis reachable and no pending migrations" })
  @ApiResponse({ status: 503, description: "Not ready; do not route traffic" })
  async ready(@Res({ passthrough: true }) res: Response): Promise<ReadinessResult> {
    const result = await this.healthService.checkReadiness();
    if (result.status !== "ready") res.status(HttpStatus.SERVICE_UNAVAILABLE);
    return result;
  }

  @Get("ops")
  @UseGuards(OpsAccessGuard)
  @ApiSecurity("X-Ops-Token")
  @ApiOperation({ summary: "Operational alert counters (OPS_TOKEN header or SUPER_ADMIN)" })
  ops(): Promise<OpsSummary> {
    return this.healthService.opsSummary();
  }
}
