import { Column, CreateDateColumn, Entity, PrimaryGeneratedColumn, Unique, UpdateDateColumn } from "typeorm";

export type PayeeType = "RUNNER" | "VENDOR";

/** Verified bank account for payouts. Only last 4 digits are stored; Paystack holds the full number. */
@Entity("payout_accounts")
@Unique("uq_payout_accounts_owner", ["ownerType", "ownerId"])
export class PayoutAccount {
  @PrimaryGeneratedColumn("uuid")
  id!: string;

  @Column({ name: "owner_type", type: "varchar", length: 16 })
  ownerType!: PayeeType;

  /** RunnerProfile.id or Vendor.id (the payable ledger account owner). */
  @Column({ name: "owner_id", type: "uuid" })
  ownerId!: string;

  @Column({ name: "bank_code", type: "varchar", length: 16 })
  bankCode!: string;

  @Column({ name: "account_last4", type: "varchar", length: 4 })
  accountLast4!: string;

  /** Name returned by the bank via Paystack resolve. */
  @Column({ name: "account_name", type: "varchar", length: 128 })
  accountName!: string;

  @Column({ name: "recipient_code", type: "varchar", length: 64 })
  recipientCode!: string;

  /** False when the bank name shares no word with the profile name; payouts are held for manual review. */
  @Column({ name: "name_matches", type: "boolean", default: true })
  nameMatches!: boolean;

  /** Payouts are held for 48h after this (hijacked-session protection). */
  @Column({ name: "changed_at", type: "timestamptz" })
  changedAt!: Date;

  @CreateDateColumn({ name: "created_at", type: "timestamptz" })
  createdAt!: Date;

  @UpdateDateColumn({ name: "updated_at", type: "timestamptz" })
  updatedAt!: Date;
}
