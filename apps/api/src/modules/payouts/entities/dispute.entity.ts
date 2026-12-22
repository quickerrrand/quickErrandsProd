import { Column, CreateDateColumn, Entity, PrimaryGeneratedColumn, UpdateDateColumn } from "typeorm";

const kobo = { to: (v?: number | null) => v, from: (v: string | null) => (v === null ? null : Number(v)) };

/** OPEN until ops respond; ACCEPTED/CONTESTED = our response; WON/LOST = Paystack's verified outcome. */
export enum DisputeStatus {
  OPEN = "OPEN",
  ACCEPTED = "ACCEPTED",
  CONTESTED = "CONTESTED",
  WON = "WON",
  LOST = "LOST",
}

/** Disputes that still freeze the related runner/vendor payouts. */
export const UNRESOLVED_DISPUTE_STATUSES = [DisputeStatus.OPEN, DisputeStatus.ACCEPTED, DisputeStatus.CONTESTED];

@Entity("disputes")
export class Dispute {
  @PrimaryGeneratedColumn("uuid")
  id!: string;

  @Column({ name: "provider_dispute_id", type: "varchar", length: 64, unique: true })
  providerDisputeId!: string;

  @Column({ name: "order_id", type: "uuid", nullable: true })
  orderId?: string | null;

  @Column({ name: "payment_reference", type: "varchar", length: 100, nullable: true })
  paymentReference?: string | null;

  @Column({ name: "amount_kobo", type: "bigint", transformer: kobo })
  amountKobo!: number;

  @Column({ type: "varchar", length: 3, default: "NGN" })
  currency!: string;

  @Column({ type: "varchar", length: 16, default: DisputeStatus.OPEN })
  status!: DisputeStatus;

  @Column({ name: "provider_status", type: "varchar", length: 48, nullable: true })
  providerStatus?: string | null;

  @Column({ name: "provider_resolution", type: "varchar", length: 48, nullable: true })
  providerResolution?: string | null;

  @Column({ name: "due_at", type: "timestamptz", nullable: true })
  dueAt?: Date | null;

  @Column({ name: "evidence_note", type: "text", nullable: true })
  evidenceNote?: string | null;

  @Column({ name: "resolved_by", type: "uuid", nullable: true })
  resolvedBy?: string | null;

  @Column({ name: "resolved_at", type: "timestamptz", nullable: true })
  resolvedAt?: Date | null;

  @CreateDateColumn({ name: "created_at", type: "timestamptz" })
  createdAt!: Date;

  @UpdateDateColumn({ name: "updated_at", type: "timestamptz" })
  updatedAt!: Date;
}
