import {
  Controller,
  Get,
  Post,
  Param,
  Body,
  Query,
  UseGuards,
  HttpCode,
  HttpStatus,
  ParseUUIDPipe,
} from "@nestjs/common";
import { ApiTags, ApiOperation, ApiResponse, ApiBearerAuth } from "@nestjs/swagger";
import { DispatchService } from "./dispatch.service";
import { CheckCapacityDto, VerifyPinDto } from "./dto/dispatch.dto";
import { JwtAuthGuard } from "../../common/guards/jwt-auth.guard";
import { CurrentUser } from "../../common/decorators/current-user.decorator";
import { Public } from "../../common/decorators/public.decorator";
import { RunnerService } from "../runners/runner.service";

@ApiTags("Dispatch & Fulfillment")
@Controller("dispatch")
@UseGuards(JwtAuthGuard)
@ApiBearerAuth()
export class DispatchController {
  constructor(
    private readonly dispatchService: DispatchService,
    private readonly runnerService: RunnerService,
  ) {}

  @Get("capacity")
  @Public()
  @ApiOperation({ summary: "Check live runner availability and delivery capacity" })
  @ApiResponse({ status: 200, description: "Runner capacity details" })
  async checkCapacity(@Query() query: CheckCapacityDto) {
    return this.dispatchService.checkCapacity(query.campusId, query.latitude, query.longitude, query.serviceType);
  }

  @Post("orders/:orderId/initiate")
  @ApiOperation({ summary: "Initiate dispatch matching for a confirmed order" })
  @ApiResponse({ status: 201, description: "Dispatch initiated and offers broadcasted" })
  async initiateDispatch(
    @CurrentUser() actor: { id: string; roles?: string[] },
    @Param("orderId", ParseUUIDPipe) orderId: string,
  ) {
    const { job, offers } = await this.dispatchService.initiateDispatch(orderId, actor);
    // PIN hashes and the PIN nonce stay server-side.
    const { pickupPinHash: _p, deliveryPinHash: _d, pinNonce: _n, ...publicJob } = job;
    return { job: publicJob, offers };
  }

  @Post("offers/:offerId/claim")
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: "Atomic single-winner offer claim by runner" })
  @ApiResponse({ status: 200, description: "Offer successfully claimed" })
  async claimOffer(
    @CurrentUser("id") accountId: string,
    @Param("offerId", ParseUUIDPipe) offerId: string,
  ) {
    const runner = await this.runnerService.getProfile(accountId);
    return this.dispatchService.claimOffer(runner.id, offerId);
  }

  @Post("offers/:offerId/decline")
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: "Runner declines an offer; the next wave of runners is offered the job" })
  async declineOffer(@CurrentUser("id") accountId: string, @Param("offerId", ParseUUIDPipe) offerId: string) {
    const runner = await this.runnerService.getProfile(accountId);
    return this.dispatchService.declineOffer(runner.id, offerId);
  }

  @Post("jobs/:jobId/verify-pickup")
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: "Task orders only: verify the sender's 4-digit pickup PIN and advance to IN_TRANSIT" })
  async verifyPickup(
    @CurrentUser("id") accountId: string,
    @Param("jobId", ParseUUIDPipe) jobId: string,
    @Body() dto: VerifyPinDto,
  ): Promise<{ success: boolean }> {
    const runner = await this.runnerService.getProfile(accountId);
    return this.dispatchService.verifyPickupPin(runner.id, jobId, dto.pin);
  }

  @Post("jobs/:jobId/verify-delivery")
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: "Verify 4-digit customer delivery PIN and complete order" })
  async verifyDelivery(
    @CurrentUser("id") accountId: string,
    @Param("jobId", ParseUUIDPipe) jobId: string,
    @Body() dto: VerifyPinDto,
  ): Promise<{ success: boolean }> {
    const runner = await this.runnerService.getProfile(accountId);
    return this.dispatchService.verifyDeliveryPin(runner.id, jobId, dto.pin);
  }

  @Get("offers/me")
  @ApiOperation({ summary: "Get current pending dispatch offers for the logged in runner" })
  async getMyOffers(@CurrentUser("id") accountId: string) {
    const runner = await this.runnerService.getProfile(accountId);
    return this.dispatchService.listOffersForRunner(runner.id);
  }

  @Get("assignments/me")
  @ApiOperation({ summary: "All active deliveries assigned to the logged in runner" })
  async getMyActiveAssignments(@CurrentUser("id") accountId: string) {
    const runner = await this.runnerService.getProfile(accountId);
    return this.dispatchService.getActiveAssignmentsForRunner(runner.id);
  }

  @Get("orders/:orderId/job")
  @ApiOperation({ summary: "Get fulfillment job and assigned runner details" })
  async getJob(
    @CurrentUser() actor: { id: string; roles?: string[] },
    @Param("orderId", ParseUUIDPipe) orderId: string,
  ) {
    return this.dispatchService.getJobForActor(orderId, actor);
  }
}
