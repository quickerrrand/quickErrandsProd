import { Entity, PrimaryGeneratedColumn, Column, CreateDateColumn } from "typeorm";

const int = { to: (v: number) => v, from: (v: string | number) => Number(v) };

export enum PricingPolicyStatus {
  DRAFT = "DRAFT",
  APPROVED = "APPROVED",
}

/** Versioned, maker-checker approved pricing. The active policy is the latest APPROVED one already effective. */
@Entity("pricing_policies")
export class PricingPolicy {
  @PrimaryGeneratedColumn("uuid")
  id!: string;

  @Column({ type: "varchar", length: 16, default: PricingPolicyStatus.DRAFT })
  status!: PricingPolicyStatus;

  @Column({ name: "base_delivery_fee_kobo", type: "bigint", transformer: int })
  baseDeliveryFeeKobo!: number;

  @Column({ name: "per_step_fee_kobo", type: "bigint", transformer: int })
  perStepFeeKobo!: number;

  @Column({ name: "step_meters", type: "int" })
  stepMeters!: number;

  @Column({ name: "free_distance_meters", type: "int" })
  freeDistanceMeters!: number;

  @Column({ name: "service_fee_bps", type: "int" })
  serviceFeeBps!: number;

  @Column({ name: "service_fee_min_kobo", type: "bigint", transformer: int })
  serviceFeeMinKobo!: number;

  @Column({ name: "service_fee_max_kobo", type: "bigint", transformer: int })
  serviceFeeMaxKobo!: number;

  @Column({ name: "vendor_commission_bps", type: "int" })
  vendorCommissionBps!: number;

  @Column({ name: "platform_delivery_share_bps", type: "int" })
  platformDeliveryShareBps!: number;

  @Column({ name: "vat_bps", type: "int" })
  vatBps!: number;

  @Column({ name: "service_fee_applies_to_pickup", type: "boolean", default: false })
  serviceFeeAppliesToPickup!: boolean;

  @Column({ name: "urgency_fee_kobo", type: "bigint", default: 20000, transformer: int })
  urgencyFeeKobo!: number;

  @Column({ name: "max_tip_kobo", type: "bigint", default: 2000000, transformer: int })
  maxTipKobo!: number;

  @Column({ name: "max_declared_item_cost_kobo", type: "bigint", default: 2000000, transformer: int })
  maxDeclaredItemCostKobo!: number;

  @Column({ name: "effective_at", type: "timestamptz" })
  effectiveAt!: Date;

  @Column({ name: "created_by", type: "uuid", nullable: true })
  createdBy?: string | null;

  @Column({ name: "approved_by", type: "uuid", nullable: true })
  approvedBy?: string | null;

  @Column({ name: "approved_at", type: "timestamptz", nullable: true })
  approvedAt?: Date | null;

  @CreateDateColumn({ name: "created_at" })
  createdAt!: Date;
}
