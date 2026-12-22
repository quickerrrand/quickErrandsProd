import { Injectable, BadRequestException, ConflictException, NotFoundException, ForbiddenException } from "@nestjs/common";
import { DataSource, EntityManager, LessThanOrEqual } from "typeorm";
import { PricingPolicy, PricingPolicyStatus } from "./entities/pricing-policy.entity";
import { AuditLog } from "../admin/entities/audit-log.entity";

/** The rate fields a policy carries; also the order's pricing snapshot. */
export type PricingRates = Pick<
  PricingPolicy,
  | "baseDeliveryFeeKobo"
  | "perStepFeeKobo"
  | "stepMeters"
  | "freeDistanceMeters"
  | "serviceFeeBps"
  | "serviceFeeMinKobo"
  | "serviceFeeMaxKobo"
  | "vendorCommissionBps"
  | "platformDeliveryShareBps"
  | "vatBps"
  | "serviceFeeAppliesToPickup"
  | "urgencyFeeKobo"
  | "maxTipKobo"
  | "maxDeclaredItemCostKobo"
>;

export interface PriceInput {
  /** Server-resolved item subtotal (catalog prices or capped errand estimate). */
  subtotalKobo: number;
  packagingFeeKobo: number;
  distanceMeters: number;
  isPickup: boolean;
  urgent: boolean;
  tipKobo: number;
}

export interface PriceBreakdown {
  subtotalKobo: number;
  packagingFeeKobo: number;
  deliveryFeeKobo: number;
  serviceFeeKobo: number;
  urgencyFeeKobo: number;
  vatKobo: number;
  tipKobo: number;
  totalKobo: number;
  currency: "NGN";
}

const bps = (amountKobo: number, rateBps: number) => Math.round((amountKobo * rateBps) / 10000);

/** Platform's share of delivery-related fees (delivery + urgency). The rest of those fees plus the tip go to the runner. */
export function platformDeliveryKobo(
  order: { deliveryFeeKobo: number; urgencyFeeKobo?: number },
  platformDeliveryShareBps: number,
): number {
  return bps(order.deliveryFeeKobo + (order.urgencyFeeKobo ?? 0), platformDeliveryShareBps);
}

/** Runner earnings for an order from its own pricing snapshot (never the live policy). */
export function runnerEarningsKobo(order: {
  deliveryFeeKobo: number;
  urgencyFeeKobo?: number;
  tipKobo: number;
  platformDeliveryShareBps?: number | null;
}): number {
  const share = order.platformDeliveryShareBps ?? 0;
  const delivery = order.deliveryFeeKobo + (order.urgencyFeeKobo ?? 0);
  return delivery - platformDeliveryKobo(order, share) + (order.tipKobo || 0);
}

interface AuditReason {
  reasonCode?: string;
  note?: string;
}

export interface CreatePricingPolicyInput extends Omit<PricingRates, "serviceFeeAppliesToPickup" | "urgencyFeeKobo" | "maxTipKobo" | "maxDeclaredItemCostKobo"> {
  serviceFeeAppliesToPickup?: boolean;
  urgencyFeeKobo?: number;
  maxTipKobo?: number;
  maxDeclaredItemCostKobo?: number;
  effectiveAt: string;
}

@Injectable()
export class PricingService {
  constructor(private readonly dataSource: DataSource) {}

  /** Pure, deterministic price computation from a policy. All amounts are integer kobo. */
  calculate(policy: PricingRates, input: PriceInput): PriceBreakdown {
    for (const [k, v] of Object.entries(input)) {
      if (typeof v === "number" && (!Number.isInteger(v) || v < 0)) {
        throw new BadRequestException(`${k} must be a non-negative integer`);
      }
    }
    if (input.tipKobo > policy.maxTipKobo) {
      throw new BadRequestException(`Tip cannot exceed ${policy.maxTipKobo} kobo`);
    }

    let deliveryFeeKobo = 0;
    let urgencyFeeKobo = 0;
    let tipKobo = 0;
    // Strict pickup isolation: no runner, so no delivery fee, urgency fee or tip.
    if (!input.isPickup) {
      deliveryFeeKobo = policy.baseDeliveryFeeKobo;
      if (input.distanceMeters > policy.freeDistanceMeters) {
        const steps = Math.ceil((input.distanceMeters - policy.freeDistanceMeters) / policy.stepMeters);
        deliveryFeeKobo += steps * policy.perStepFeeKobo;
      }
      urgencyFeeKobo = input.urgent ? policy.urgencyFeeKobo : 0;
      tipKobo = input.tipKobo;
    }

    let serviceFeeKobo = 0;
    if (!input.isPickup || policy.serviceFeeAppliesToPickup) {
      serviceFeeKobo = Math.min(
        policy.serviceFeeMaxKobo,
        Math.max(policy.serviceFeeMinKobo, bps(input.subtotalKobo, policy.serviceFeeBps)),
      );
    }

    // VAT applies to the platform's own fees: service fee + platform share of delivery-related fees.
    const vatKobo = bps(
      serviceFeeKobo + platformDeliveryKobo({ deliveryFeeKobo, urgencyFeeKobo }, policy.platformDeliveryShareBps),
      policy.vatBps,
    );

    const totalKobo =
      input.subtotalKobo + input.packagingFeeKobo + deliveryFeeKobo + serviceFeeKobo + urgencyFeeKobo + vatKobo + tipKobo;

    return {
      subtotalKobo: input.subtotalKobo,
      packagingFeeKobo: input.packagingFeeKobo,
      deliveryFeeKobo,
      serviceFeeKobo,
      urgencyFeeKobo,
      vatKobo,
      tipKobo,
      totalKobo,
      currency: "NGN",
    };
  }

  /** The latest approved policy whose effectiveAt has passed. */
  async getActivePolicy(em: EntityManager = this.dataSource.manager, at = new Date()): Promise<PricingPolicy> {
    const policy = await em.findOne(PricingPolicy, {
      where: { status: PricingPolicyStatus.APPROVED, effectiveAt: LessThanOrEqual(at) },
      order: { effectiveAt: "DESC", approvedAt: "DESC" },
    });
    if (!policy) throw new ConflictException("No active pricing policy is configured");
    return policy;
  }

  async listPolicies(): Promise<{ data: PricingPolicy[]; total: number }> {
    const [data, total] = await this.dataSource.manager.findAndCount(PricingPolicy, { order: { createdAt: "DESC" }, take: 100 });
    return { data, total };
  }

  async createDraft(adminId: string, input: CreatePricingPolicyInput, reason: AuditReason = {}): Promise<PricingPolicy> {
    const effectiveAt = new Date(input.effectiveAt);
    if (Number.isNaN(effectiveAt.getTime()) || effectiveAt.getTime() <= Date.now()) {
      throw new BadRequestException("effectiveAt must be a valid future instant");
    }
    const ints: Array<keyof CreatePricingPolicyInput> = [
      "baseDeliveryFeeKobo", "perStepFeeKobo", "stepMeters", "freeDistanceMeters", "serviceFeeBps",
      "serviceFeeMinKobo", "serviceFeeMaxKobo", "vendorCommissionBps", "platformDeliveryShareBps", "vatBps",
      "urgencyFeeKobo", "maxTipKobo", "maxDeclaredItemCostKobo",
    ];
    for (const key of ints) {
      const v = input[key];
      if (v === undefined && ["urgencyFeeKobo", "maxTipKobo", "maxDeclaredItemCostKobo"].includes(key)) continue;
      if (typeof v !== "number" || !Number.isInteger(v) || v < 0) {
        throw new BadRequestException(`${key} must be a non-negative integer`);
      }
      if (key.endsWith("Bps") && v > 10000) throw new BadRequestException(`${key} cannot exceed 10000 bps`);
    }
    if (input.stepMeters < 1) throw new BadRequestException("stepMeters must be at least 1");
    if (input.serviceFeeMinKobo > input.serviceFeeMaxKobo) {
      throw new BadRequestException("serviceFeeMinKobo cannot exceed serviceFeeMaxKobo");
    }
    const { effectiveAt: _e, ...rates } = input;
    return this.dataSource.transaction(async (em) => {
      const policy = await em.save(
        PricingPolicy,
        em.create(PricingPolicy, { ...rates, status: PricingPolicyStatus.DRAFT, effectiveAt, createdBy: adminId }),
      );
      await this.audit(em, adminId, "PRICING_POLICY_DRAFTED", policy.id, null, { ...rates, effectiveAt }, reason);
      return policy;
    });
  }

  /** Maker-checker: a different admin approves; the policy must still be scheduled in the future. */
  async approve(adminId: string, policyId: string, reason: AuditReason = {}): Promise<PricingPolicy> {
    return this.dataSource.transaction(async (em) => {
      const policy = await em.findOne(PricingPolicy, { where: { id: policyId }, lock: { mode: "pessimistic_write" } });
      if (!policy) throw new NotFoundException("Pricing policy not found");
      if (policy.status !== PricingPolicyStatus.DRAFT) throw new ConflictException("Only draft policies can be approved");
      if (policy.createdBy === adminId) throw new ForbiddenException("A different administrator must approve this policy");
      if (policy.effectiveAt.getTime() <= Date.now()) {
        throw new BadRequestException("Policy effectiveAt has passed; create a new draft");
      }
      policy.status = PricingPolicyStatus.APPROVED;
      policy.approvedBy = adminId;
      policy.approvedAt = new Date();
      const saved = await em.save(policy);
      await this.audit(em, adminId, "PRICING_POLICY_APPROVED", policy.id, { status: PricingPolicyStatus.DRAFT }, { status: saved.status }, reason);
      return saved;
    });
  }

  private async audit(
    em: EntityManager, adminId: string, action: string, id: string, before: unknown, after: unknown, reason: AuditReason = {},
  ) {
    await em.save(AuditLog, em.create(AuditLog, {
      actorId: adminId, actorRole: "SUPER_ADMIN", action, resourceType: "pricing_policy", resourceId: id,
      beforeState: before, afterState: after, ...reason,
    }));
  }
}
