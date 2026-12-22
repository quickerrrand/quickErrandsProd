import { Body, Controller, Get, HttpCode, Param, ParseUUIDPipe, Post, Query, Req, UseGuards } from "@nestjs/common";
import { ApiBearerAuth, ApiOperation, ApiTags } from "@nestjs/swagger";
import type { Request } from "express";
import { JwtAuthGuard } from "../../common/guards/jwt-auth.guard";
import { RolesGuard } from "../../common/guards/roles.guard";
import { Roles } from "../../common/decorators/roles.decorator";
import { CurrentUser } from "../../common/decorators/current-user.decorator";
import { AccountRoleType } from "../auth/entities/account-role.entity";
import { AdminReasonDto } from "../admin/dto/admin.dto";
import { ReconciliationService } from "../payments/reconciliation.service";
import { PayoutsService } from "./payouts.service";
import { DisputesService } from "./disputes.service";
import { AdminActionContext, auditFinanceAction } from "./audit";
import { AdminPayoutsQueryDto, BatchesQueryDto, DisputesQueryDto, ReconciliationQueryDto, ResolveDisputeDto } from "./dto/payout.dto";

function ctx(adminId: string, req: Request, reason: { reasonCode?: string; note: string }): AdminActionContext {
  return { adminId, reasonCode: reason.reasonCode, note: reason.note, ip: req.ip, userAgent: req.get("user-agent") };
}

@ApiTags("Super Admin Finance")
@ApiBearerAuth()
@Controller("admin")
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles(AccountRoleType.SUPER_ADMIN)
export class AdminFinanceController {
  constructor(
    private readonly payouts: PayoutsService,
    private readonly disputes: DisputesService,
    private readonly reconciliation: ReconciliationService,
  ) {}

  @Get("finance/summary")
  @ApiOperation({ summary: "Money totals from the ledger, open reconciliation items and disputes" })
  summary() {
    return this.payouts.financeSummary();
  }

  @Get("finance/reconciliation")
  async listReconciliation(@Query() q: ReconciliationQueryDto) {
    const { data, total } = await this.reconciliation.list(q.status, q.page, q.limit);
    return {
      data: data.map((i) => ({
        id: i.id,
        kind: i.kind,
        reference: i.reference,
        orderId: i.orderId ?? null,
        expectedKobo: i.localAmountKobo ?? null, // our records
        actualKobo: i.providerAmountKobo ?? null, // Paystack
        status: i.status,
        detail: i.detail,
        resolutionNote: i.resolutionNote ?? null,
        createdAt: i.createdAt,
      })),
      total,
    };
  }

  @Post("finance/reconciliation/:id/resolve")
  @HttpCode(200)
  resolveReconciliation(
    @CurrentUser("id") adminId: string,
    @Param("id", ParseUUIDPipe) id: string,
    @Body() dto: AdminReasonDto,
    @Req() req: Request,
  ) {
    const c = ctx(adminId, req, dto);
    return this.reconciliation.resolve(id, adminId, dto.note, (em, before) =>
      auditFinanceAction(em, c, "RECONCILIATION_RESOLVE", "reconciliation_item", id, before, { status: "RESOLVED" }),
    );
  }

  @Get("payouts")
  listPayouts(@Query() q: AdminPayoutsQueryDto) {
    return this.payouts.listPayouts(q.status, q.page, q.limit);
  }

  @Get("payouts/batches")
  listBatches(@Query() q: BatchesQueryDto) {
    return this.payouts.listBatches(q.status, q.page, q.limit);
  }

  @Post("payouts/batches")
  @ApiOperation({ summary: "Create a payout batch from available payable balances (needs a second admin's approval)" })
  createBatch(@CurrentUser("id") adminId: string, @Body() dto: AdminReasonDto, @Req() req: Request) {
    return this.payouts.createBatch(ctx(adminId, req, dto));
  }

  @Post("payouts/batches/:id/approve")
  @HttpCode(200)
  @ApiOperation({ summary: "Approve a batch created by another admin; transfers run only if ENABLE_PAYOUTS=true" })
  approveBatch(
    @CurrentUser("id") adminId: string,
    @Param("id", ParseUUIDPipe) id: string,
    @Body() dto: AdminReasonDto,
    @Req() req: Request,
  ) {
    return this.payouts.approveBatch(ctx(adminId, req, dto), id);
  }

  @Post("payouts/:id/hold")
  @HttpCode(200)
  holdPayout(@CurrentUser("id") adminId: string, @Param("id", ParseUUIDPipe) id: string, @Body() dto: AdminReasonDto, @Req() req: Request) {
    return this.payouts.holdPayout(ctx(adminId, req, dto), id);
  }

  @Post("payouts/:id/release")
  @HttpCode(200)
  releasePayout(@CurrentUser("id") adminId: string, @Param("id", ParseUUIDPipe) id: string, @Body() dto: AdminReasonDto, @Req() req: Request) {
    return this.payouts.releasePayout(ctx(adminId, req, dto), id);
  }

  @Get("disputes")
  async listDisputes(@Query() q: DisputesQueryDto) {
    const { data, total } = await this.disputes.list(q.status, q.page, q.limit);
    return {
      data: data.map((d) => ({
        id: d.id,
        orderId: d.orderId ?? null,
        reference: d.paymentReference ?? null,
        providerDisputeId: d.providerDisputeId,
        amountKobo: d.amountKobo,
        currency: d.currency,
        status: d.status,
        reason: d.evidenceNote ?? (d.providerStatus ? `Paystack: ${d.providerStatus}` : null),
        providerStatus: d.providerStatus ?? null,
        providerResolution: d.providerResolution ?? null,
        dueAt: d.dueAt ?? null,
        createdAt: d.createdAt,
      })),
      total,
    };
  }

  @Post("disputes/:id/resolve")
  @HttpCode(200)
  @ApiOperation({ summary: "Record ops' response to a chargeback; the final outcome comes from Paystack" })
  resolveDispute(
    @CurrentUser("id") adminId: string,
    @Param("id", ParseUUIDPipe) id: string,
    @Body() dto: ResolveDisputeDto,
    @Req() req: Request,
  ) {
    return this.disputes.resolve(ctx(adminId, req, { reasonCode: `DISPUTE_${dto.outcome}`, note: dto.evidenceNote }), id, dto.outcome);
  }
}
