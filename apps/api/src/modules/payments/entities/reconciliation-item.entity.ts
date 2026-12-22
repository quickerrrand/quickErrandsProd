import { Column, CreateDateColumn, Entity, EntityManager, PrimaryGeneratedColumn } from "typeorm";

const kobo = { to: (v?: number | null) => v, from: (v: string | null) => (v === null ? null : Number(v)) };

export type ReconciliationKind =
  | "CAPTURE_MISSING_LOCALLY"
  | "CAPTURE_UNMATCHED"
  | "CAPTURE_STATUS_MISMATCH"
  | "CAPTURE_AMOUNT_MISMATCH"
  | "CAPTURE_MISSING_AT_PROVIDER"
  | "REFUND_MISSING_LOCALLY"
  | "REFUND_STATUS_MISMATCH"
  | "REFUND_AMOUNT_MISMATCH"
  | "REFUND_MISSING_AT_PROVIDER"
  | "REFUND_UNKNOWN_WEBHOOK"
  | "DISPUTE_UNMATCHED"
  | "PAYOUT_AMOUNT_MISMATCH";

/** A difference between Paystack and our records that Finance Ops must look at. */
@Entity("reconciliation_items")
export class ReconciliationItem {
  @PrimaryGeneratedColumn("uuid")
  id!: string;

  @Column({ type: "varchar", length: 48 })
  kind!: ReconciliationKind;

  /** Paystack transaction reference, refund id or dispute id; unique with kind. */
  @Column({ type: "varchar", length: 128 })
  reference!: string;

  @Column({ name: "order_id", type: "uuid", nullable: true })
  orderId?: string | null;

  @Column({ name: "local_amount_kobo", type: "bigint", nullable: true, transformer: kobo })
  localAmountKobo?: number | null;

  @Column({ name: "provider_amount_kobo", type: "bigint", nullable: true, transformer: kobo })
  providerAmountKobo?: number | null;

  @Column({ type: "text" })
  detail!: string;

  @Column({ type: "varchar", length: 16, default: "OPEN" })
  status!: "OPEN" | "RESOLVED";

  @Column({ name: "resolved_by", type: "uuid", nullable: true })
  resolvedBy?: string | null;

  @Column({ name: "resolution_note", type: "text", nullable: true })
  resolutionNote?: string | null;

  @Column({ name: "resolved_at", type: "timestamptz", nullable: true })
  resolvedAt?: Date | null;

  @CreateDateColumn({ name: "created_at", type: "timestamptz" })
  createdAt!: Date;
}

/** Records a mismatch once per (kind, reference); repeated detection is a no-op. Returns true if new. */
export async function recordReconciliationItem(
  em: EntityManager,
  item: Pick<ReconciliationItem, "kind" | "reference" | "detail"> &
    Partial<Pick<ReconciliationItem, "orderId" | "localAmountKobo" | "providerAmountKobo">>,
): Promise<boolean> {
  const rows: unknown[] = await em.query(
    `INSERT INTO reconciliation_items (kind, reference, order_id, local_amount_kobo, provider_amount_kobo, detail)
     VALUES ($1, $2, $3, $4, $5, $6) ON CONFLICT (kind, reference) DO NOTHING RETURNING id`,
    [item.kind, item.reference, item.orderId ?? null, item.localAmountKobo ?? null, item.providerAmountKobo ?? null, item.detail.slice(0, 2000)],
  );
  return rows.length > 0;
}
