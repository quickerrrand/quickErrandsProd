import {
  Controller,
  Get,
  Post,
  Patch,
  Body,
  UseGuards,
  HttpCode,
  HttpStatus,
} from "@nestjs/common";
import { ApiTags, ApiOperation, ApiResponse, ApiBearerAuth } from "@nestjs/swagger";
import { RunnerService } from "./runner.service";
import { RunnerProfile, RunnerStatus } from "./entities/runner-profile.entity";
import {
  OnboardRunnerDto,
  UpdateRunnerLocationDto,
  ToggleOnlineStatusDto,
} from "./dto/runner.dto";
import { JwtAuthGuard } from "../../common/guards/jwt-auth.guard";
import { CurrentUser } from "../../common/decorators/current-user.decorator";

@ApiTags("Runners & Presence")
@Controller("runners")
@UseGuards(JwtAuthGuard)
@ApiBearerAuth()
export class RunnerController {
  constructor(private readonly runnerService: RunnerService) {}

  @Post("onboard")
  @ApiOperation({ summary: "Onboard current user as a runner (requires review before online)" })
  @ApiResponse({ status: 201, description: "Runner profile created successfully" })
  async onboard(
    @CurrentUser("id") accountId: string,
    @Body() dto: OnboardRunnerDto,
  ): Promise<Omit<RunnerProfile, "studentIdUrl" | "nationalIdUrl" | "gasEligibilityEvidenceKey" | "account">> {
    return this.publicProfile(await this.runnerService.onboardRunner(accountId, dto));
  }

  @Get("me/profile")
  @ApiOperation({ summary: "Get current authenticated runner profile and presence status" })
  async getProfile(@CurrentUser("id") accountId: string): Promise<Omit<RunnerProfile, "studentIdUrl" | "nationalIdUrl" | "gasEligibilityEvidenceKey" | "account">> {
    return this.publicProfile(await this.runnerService.getProfile(accountId));
  }

  @Patch("me/status")
  @ApiOperation({ summary: "Toggle runner online/offline shift status" })
  async toggleStatus(
    @CurrentUser("id") accountId: string,
    @Body() dto: ToggleOnlineStatusDto,
  ): Promise<{ isOnline: boolean }> {
    return this.runnerService.setOnlineStatus(accountId, dto.isOnline);
  }

  @Post("me/location")
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: "Post high-frequency runner GPS heartbeat location to PostGIS" })
  async updateLocation(
    @CurrentUser("id") accountId: string,
    @Body() dto: UpdateRunnerLocationDto,
  ): Promise<{ success: boolean }> {
    await this.runnerService.updateLocation(accountId, dto);
    return { success: true };
  }

  private publicProfile(runner: RunnerProfile): Omit<RunnerProfile, "studentIdUrl" | "nationalIdUrl" | "gasEligibilityEvidenceKey" | "account"> {
    const {
      studentIdUrl: _studentIdUrl,
      nationalIdUrl: _nationalIdUrl,
      gasEligibilityEvidenceKey: _gasEvidence,
      account: _account,
      ...publicRunner
    } = runner;
    return publicRunner;
  }
}
