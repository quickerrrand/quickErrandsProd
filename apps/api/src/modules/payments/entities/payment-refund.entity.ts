import { Column, CreateDateColumn, Entity, PrimaryGeneratedColumn, UpdateDateColumn } from "typeorm";

export enum RefundStatus {
  PENDING = "PENDING",
  PROCESSED = "PROCESSED",
  FAILED = "FAILED",
}

/** Original-method refund of one captured Paystack reference. PROCESSED only on provider evidence. */
@Entity("payment_refunds")
export class PaymentRefund {
  @PrimaryGeneratedColumn("uuid")
  id!: string;

  @Column({ name: "order_id", type: "uuid" })
  orderId!: string;

  @Column({ name: "payment_reference", type: "varchar", length: 100, unique: true })
  paymentReference!: string;

  @Column({ name: "amount_kobo", type: "bigint", transformer: { to: (v: number) => v, from: (v: string) => Number(v) } })
  amountKobo!: number;

  @Column({ type: "varchar", length: 3, default: "NGN" })
  currency!: string;

  @Column({ type: "varchar", length: 16, default: RefundStatus.PENDING })
  status!: RefundStatus;

  @Column({ type: "text" })
  reason!: string;

  @Column({ name: "provider_refund_id", type: "varchar", length: 64, nullable: true, unique: true })
  providerRefundId?: string | null;

  @Column({ name: "failure_reason", type: "text", nullable: true })
  failureReason?: string | null;

  /** Set before asking Paystack; if set and no provider id is known, look for an existing refund first. */
  @Column({ name: "requested_at", type: "timestamptz", nullable: true })
  requestedAt?: Date | null;

  @Column({ name: "processed_at", type: "timestamptz", nullable: true })
  processedAt?: Date | null;

  @CreateDateColumn({ name: "created_at" })
  createdAt!: Date;

  @UpdateDateColumn({ name: "updated_at" })
  updatedAt!: Date;
}
