import { Column, CreateDateColumn, Entity, PrimaryGeneratedColumn, UpdateDateColumn } from "typeorm";

const kobo = { to: (v?: number | null) => v, from: (v: string | null) => (v === null ? null : Number(v)) };

export enum PaymentAttemptStatus {
  INITIALIZED = "INITIALIZED",
  FAILED = "FAILED",
  SUCCEEDED = "SUCCEEDED",
  /** Provider captured money we cannot apply to the order (cancelled, expired, mismatch, duplicate). */
  CAPTURED_REFUND_REQUIRED = "CAPTURED_REFUND_REQUIRED",
  REFUNDED = "REFUNDED",
}

/** One row per Paystack reference; an order may have many attempts but only one SUCCEEDED. */
@Entity("payment_attempts")
export class PaymentAttempt {
  @PrimaryGeneratedColumn("uuid")
  id!: string;

  @Column({ name: "order_id", type: "uuid" })
  orderId!: string;

  @Column({ type: "varchar", length: 100, unique: true })
  reference!: string;

  @Column({ type: "varchar", length: 32, default: "PAYSTACK" })
  provider!: string;

  @Column({ name: "amount_kobo", type: "bigint", transformer: kobo })
  amountKobo!: number;

  @Column({ type: "varchar", length: 3, default: "NGN" })
  currency!: string;

  @Column({ type: "varchar", length: 32, default: PaymentAttemptStatus.INITIALIZED })
  status!: PaymentAttemptStatus;

  @Column({ name: "captured_amount_kobo", type: "bigint", nullable: true, transformer: kobo })
  capturedAmountKobo?: number | null;

  @Column({ name: "failure_reason", type: "text", nullable: true })
  failureReason?: string | null;

  @CreateDateColumn({ name: "created_at" })
  createdAt!: Date;

  @UpdateDateColumn({ name: "updated_at" })
  updatedAt!: Date;
}
