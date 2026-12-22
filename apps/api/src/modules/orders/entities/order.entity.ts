import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
  UpdateDateColumn,
  OneToMany,
  OneToOne,
  ManyToOne,
  JoinColumn,
  VersionColumn,
} from "typeorm";
import { OrderLineSnapshot } from "./order-line-snapshot.entity";
import { PaymentIntent } from "./payment-intent.entity";
import { Account } from "../../auth/entities/account.entity";
import { Vendor } from "../../vendors/entities/vendor.entity";

export enum OrderStatus {
  DRAFT = "DRAFT",
  SUBMITTED = "SUBMITTED",
  AWAITING_VENDOR_CONFIRMATION = "AWAITING_VENDOR_CONFIRMATION",
  PRICE_REVISION_REQUESTED = "PRICE_REVISION_REQUESTED",
  PAYMENT_REQUIRED = "PAYMENT_REQUIRED",
  AWAITING_PAYMENT = "AWAITING_PAYMENT",
  PAYMENT_CONFIRMED = "PAYMENT_CONFIRMED",
  CONFIRMED = "CONFIRMED",
  PREPARING = "PREPARING",
  PACKING = "PACKING",
  READY_FOR_PICKUP = "READY_FOR_PICKUP",
  RUNNER_ASSIGNED = "RUNNER_ASSIGNED",
  IN_TRANSIT = "IN_TRANSIT",
  DELIVERED = "DELIVERED",
  CANCELLED = "CANCELLED",
  REJECTED = "REJECTED",
  EXPIRED = "EXPIRED",
}

export enum CheckoutMode {
  EXPRESS = "EXPRESS",
  MANUAL = "MANUAL",
}

const money = { to: (v: number) => v, from: (v: string | number) => Number(v) };
const nullableMoney = {
  to: (v: number | null | undefined) => v,
  from: (v: string | number | null) => (v === null || v === undefined ? null : Number(v)),
};

export enum FulfillmentMode {
  DELIVERY = "DELIVERY",
  PICKUP = "PICKUP",
}

@Entity("orders")
export class Order {
  @PrimaryGeneratedColumn("uuid")
  id!: string;

  @Column({ name: "order_number", type: "varchar", length: 32, unique: true })
  orderNumber!: string;

  @Column({ name: "buyer_id", type: "uuid" })
  buyerId!: string;

  @Column({ name: "vendor_id", type: "uuid", nullable: true })
  vendorId?: string;

  @Column({ name: "service_type", type: "varchar", length: 64 })
  serviceType!: string;

  @Column({
    name: "checkout_mode",
    type: "varchar",
    length: 16,
    default: CheckoutMode.MANUAL,
  })
  checkoutMode!: CheckoutMode;

  @Column({
    type: "varchar",
    length: 32,
    default: OrderStatus.SUBMITTED,
  })
  status!: OrderStatus;

  @Column({ name: "fulfillment_mode", type: "varchar", length: 32, default: "DELIVERY" })
  fulfillmentMode!: string;

  @Column({ name: "campus_id", type: "uuid" })
  campusId!: string;

  @Column({ name: "pickup_address_text", type: "text" })
  pickupAddressText!: string;

  @Column({ name: "dropoff_address_text", type: "text" })
  dropoffAddressText!: string;

  @Column({
    name: "pickup_location",
    type: "geometry",
    spatialFeatureType: "Point",
    srid: 4326,
  })
  pickupLocation!: any;

  @Column({
    name: "dropoff_location",
    type: "geometry",
    spatialFeatureType: "Point",
    srid: 4326,
  })
  dropoffLocation!: any;

  @Column({ name: "scheduled_window_start", type: "timestamptz", nullable: true })
  scheduledWindowStart?: Date;

  @Column({ name: "scheduled_window_end", type: "timestamptz", nullable: true })
  scheduledWindowEnd?: Date;

  @Column({
    name: "subtotal_kobo",
    type: "bigint",
    transformer: {
      to: (v: number) => v,
      from: (v: string | number) => Number(v),
    },
  })
  subtotalKobo!: number;

  @Column({
    name: "delivery_fee_kobo",
    type: "bigint",
    transformer: {
      to: (v: number) => v,
      from: (v: string | number) => Number(v),
    },
  })
  deliveryFeeKobo!: number;

  @Column({
    name: "service_fee_kobo",
    type: "bigint",
    transformer: {
      to: (v: number) => v,
      from: (v: string | number) => Number(v),
    },
  })
  serviceFeeKobo!: number;

  @Column({
    name: "packaging_fee_kobo",
    type: "bigint",
    default: 0,
    transformer: {
      to: (v: number) => v,
      from: (v: string | number) => Number(v),
    },
  })
  packagingFeeKobo!: number;

  @Column({
    name: "tip_kobo",
    type: "bigint",
    default: 0,
    transformer: {
      to: (v: number) => v,
      from: (v: string | number) => Number(v),
    },
  })
  tipKobo!: number;

  @Column({
    name: "total_kobo",
    type: "bigint",
    transformer: {
      to: (v: number) => v,
      from: (v: string | number) => Number(v),
    },
  })
  totalKobo!: number;

  @Column({ type: "varchar", length: 3, default: "NGN" })
  currency!: string;

  @Column({ name: "vat_kobo", type: "bigint", default: 0, transformer: money })
  vatKobo!: number;

  @Column({ name: "urgency_fee_kobo", type: "bigint", default: 0, transformer: money })
  urgencyFeeKobo!: number;

  @Column({ name: "is_urgent", type: "boolean", default: false })
  isUrgent!: boolean;

  /** Custom errands only: buyer-declared, capped ESTIMATE of item cost (not a vendor price). */
  @Column({ name: "estimated_item_cost_kobo", type: "bigint", nullable: true, transformer: nullableMoney })
  estimatedItemCostKobo?: number | null;

  /** Pricing-policy snapshot read by the ledger; never recomputed from the live policy. */
  @Column({ name: "pricing_policy_id", type: "uuid", nullable: true })
  pricingPolicyId?: string | null;

  @Column({ name: "vendor_commission_bps", type: "int", nullable: true })
  vendorCommissionBps?: number | null;

  @Column({ name: "platform_delivery_share_bps", type: "int", nullable: true })
  platformDeliveryShareBps?: number | null;

  @Column({ name: "vat_bps", type: "int", nullable: true })
  vatBps?: number | null;

  @Column({ name: "quote_id", type: "uuid", nullable: true })
  quoteId?: string | null;

  @Column({ name: "idempotency_key", type: "varchar", length: 64, nullable: true })
  idempotencyKey?: string | null;

  @Column({ name: "scheduled_timezone", type: "varchar", length: 64, nullable: true })
  scheduledTimezone?: string | null;

  /** Buyer handover notes; shown to the assigned runner only after acceptance. */
  @Column({ type: "text", nullable: true })
  notes?: string | null;

  /** Send Package: who receives the parcel. Phone (E.164) is shown only to the assigned runner after acceptance. */
  @Column({ name: "recipient_name", type: "varchar", length: 120, nullable: true })
  recipientName?: string | null;

  @Column({ name: "recipient_phone", type: "varchar", length: 20, nullable: true })
  recipientPhone?: string | null;

  @Column({ name: "revision_reason", type: "text", nullable: true })
  revisionReason?: string | null;

  @Column({ name: "cancel_reason", type: "text", nullable: true })
  cancelReason?: string;

  @Column({ name: "cancel_reason_code", type: "varchar", length: 64, nullable: true })
  cancelReasonCode?: string | null;

  /** PICKUP orders: buyer shows a PIN to the vendor. Only the nonce (for display) and hash are stored. */
  @Column({ name: "handover_pin_nonce", type: "varchar", length: 64, nullable: true, select: false })
  handoverPinNonce?: string | null;

  @Column({ name: "handover_pin_hash", type: "varchar", length: 128, nullable: true, select: false })
  handoverPinHash?: string | null;

  @Column({ name: "handover_pin_attempts", type: "int", default: 0 })
  handoverPinAttempts!: number;

  @VersionColumn()
  version!: number;

  @OneToMany(() => OrderLineSnapshot, (line) => line.order, { cascade: true })
  lineSnapshots!: OrderLineSnapshot[];

  @OneToOne(() => PaymentIntent, (pi) => pi.order)
  paymentIntent?: PaymentIntent;

  @ManyToOne(() => Account)
  @JoinColumn({ name: "buyer_id" })
  buyer!: Account;

  @ManyToOne(() => Vendor, { nullable: true })
  @JoinColumn({ name: "vendor_id" })
  vendor?: Vendor;

  @CreateDateColumn({ name: "created_at" })
  createdAt!: Date;

  @UpdateDateColumn({ name: "updated_at" })
  updatedAt!: Date;

}
