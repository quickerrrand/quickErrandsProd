import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
  UpdateDateColumn,
  Index,
} from "typeorm";

export enum LedgerAccountType {
  CASH_GATEWAY_RECEIVABLE = "CASH_GATEWAY_RECEIVABLE",
  VENDOR_PAYABLE = "VENDOR_PAYABLE",
  RUNNER_PAYABLE = "RUNNER_PAYABLE",
  PLATFORM_REVENUE = "PLATFORM_REVENUE",
  BUYER_ESCROW = "BUYER_ESCROW",
  /** Runner share captured before a runner is assigned; moved to RUNNER_PAYABLE on delivery. */
  RUNNER_CLEARING = "RUNNER_CLEARING",
  /** Custom-errand / package purchase money held for the goods bought on the buyer's behalf. */
  ERRAND_PURCHASE_CLEARING = "ERRAND_PURCHASE_CLEARING",
  /** Captured money owed back to buyers (duplicate, late or mismatched captures). */
  REFUND_PAYABLE = "REFUND_PAYABLE",
  TAX_PAYABLE = "TAX_PAYABLE",
  /** Suspense for capture totals that do not match the order's fee breakdown; Finance Ops must reconcile. */
  UNRECONCILED_DIFFERENCE = "UNRECONCILED_DIFFERENCE",
}

@Entity("ledger_accounts")
export class LedgerAccount {
  @PrimaryGeneratedColumn("uuid")
  id!: string;

  @Index("idx_ledger_account_type")
  @Column({
    name: "account_type",
    type: "varchar",
    length: 64,
  })
  accountType!: LedgerAccountType;

  @Column({ name: "owner_id", type: "uuid", nullable: true })
  ownerId?: string;

  @Column({ type: "varchar", length: 3, default: "NGN" })
  currency!: string;

  /** Deprecated cache, never written: balances are computed from postings (LedgerService.getAccountBalance). */
  @Column({
    name: "balance_kobo",
    type: "bigint",
    default: 0,
    transformer: {
      to: (v: number) => v,
      from: (v: string | number) => Number(v),
    },
  })
  balanceKobo!: number;

  @CreateDateColumn({ name: "created_at" })
  createdAt!: Date;

  @UpdateDateColumn({ name: "updated_at" })
  updatedAt!: Date;
}
