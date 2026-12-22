import { Column, CreateDateColumn, Entity, PrimaryGeneratedColumn, UpdateDateColumn } from "typeorm";
import type { PayeeType } from "./payout-account.entity";

const kobo = { to: (v?: number | null) => v, from: (v: string | null) => (v === null ? null : Number(v)) };

export enum PayoutStatus {
  PENDING = "PENDING",
  HELD = "HELD",
  PROCESSING = "PROCESSING",
  PAID = "PAID",
  FAILED = "FAILED",
  REVERSED = "REVERSED",
}

export const OPEN_PAYOUT_STATUSES = [PayoutStatus.PENDING, PayoutStatus.HELD, PayoutStatus.PROCESSING];

export enum PayoutBatchStatus {
  PENDING_APPROVAL = "PENDING_APPROVAL",
  APPROVED = "APPROVED",
  EXECUTED = "EXECUTED",
}

/** Maker-checker group of payouts: created by one SUPER_ADMIN, approved by a different one. */
@Entity("payout_batches")
export class PayoutBatch {
  @PrimaryGeneratedColumn("uuid")
  id!: string;

  @Column({ type: "varchar", length: 24, default: PayoutBatchStatus.PENDING_APPROVAL })
  status!: PayoutBatchStatus;

  @Column({ name: "created_by", type: "uuid" })
  createdBy!: string;

  @Column({ name: "approved_by", type: "uuid", nullable: true })
  approvedBy?: string | null;

  @Column({ name: "approved_at", type: "timestamptz", nullable: true })
  approvedAt?: Date | null;

  @Column({ name: "executed_at", type: "timestamptz", nullable: true })
  executedAt?: Date | null;

  @Column({ name: "total_kobo", type: "bigint", default: 0, transformer: kobo })
  totalKobo!: number;

  @Column({ name: "payout_count", type: "int", default: 0 })
  payoutCount!: number;

  @CreateDateColumn({ name: "created_at", type: "timestamptz" })
  createdAt!: Date;

  @UpdateDateColumn({ name: "updated_at", type: "timestamptz" })
  updatedAt!: Date;
}

/** One transfer of a payee's available payable balance. PAID only on transfer webhook/verify evidence. */
@Entity("payouts")
export class Payout {
  @PrimaryGeneratedColumn("uuid")
  id!: string;

  @Column({ name: "batch_id", type: "uuid" })
  batchId!: string;

  @Column({ name: "owner_type", type: "varchar", length: 16 })
  ownerType!: PayeeType;

  @Column({ name: "owner_id", type: "uuid" })
  ownerId!: string;

  @Column({ name: "amount_kobo", type: "bigint", transformer: kobo })
  amountKobo!: number;

  @Column({ type: "varchar", length: 3, default: "NGN" })
  currency!: string;

  @Column({ type: "varchar", length: 16, default: PayoutStatus.PENDING })
  status!: PayoutStatus;

  @Column({ name: "hold_reason", type: "text", nullable: true })
  holdReason?: string | null;

  @Column({ name: "recipient_code", type: "varchar", length: 64 })
  recipientCode!: string;

  /** Deterministic Paystack transfer reference: retries can never create a second transfer. */
  @Column({ name: "transfer_reference", type: "varchar", length: 64, unique: true })
  transferReference!: string;

  @Column({ name: "transfer_code", type: "varchar", length: 64, nullable: true })
  transferCode?: string | null;

  @Column({ name: "scheduled_for", type: "timestamptz" })
  scheduledFor!: Date;

  @Column({ name: "processing_started_at", type: "timestamptz", nullable: true })
  processingStartedAt?: Date | null;

  @Column({ name: "paid_at", type: "timestamptz", nullable: true })
  paidAt?: Date | null;

  @Column({ name: "failure_reason", type: "text", nullable: true })
  failureReason?: string | null;

  @CreateDateColumn({ name: "created_at", type: "timestamptz" })
  createdAt!: Date;

  @UpdateDateColumn({ name: "updated_at", type: "timestamptz" })
  updatedAt!: Date;
}
