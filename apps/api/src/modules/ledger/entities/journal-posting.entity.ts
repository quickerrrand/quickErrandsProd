import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
  ManyToOne,
  JoinColumn,
  Index,
} from "typeorm";
import { JournalTransaction } from "./journal-transaction.entity";
import { LedgerAccount } from "./ledger-account.entity";

export enum EntryType {
  DEBIT = "DEBIT",
  CREDIT = "CREDIT",
}

@Entity("journal_postings")
export class JournalPosting {
  @PrimaryGeneratedColumn("uuid")
  id!: string;

  @Index("idx_posting_transaction")
  @Column({ name: "transaction_id", type: "uuid" })
  transactionId!: string;

  @Index("idx_posting_account")
  @Column({ name: "account_id", type: "uuid" })
  accountId!: string;

  @Column({
    name: "entry_type",
    type: "varchar",
    length: 16,
  })
  entryType!: EntryType;

  @Column({
    name: "amount_kobo",
    type: "bigint",
    transformer: {
      to: (v: number) => v,
      from: (v: string | number) => Number(v),
    },
  })
  amountKobo!: number;

  @Column({ type: "varchar", length: 3, default: "NGN" })
  currency!: string;

  @ManyToOne(() => JournalTransaction, (tx) => tx.postings, { onDelete: "RESTRICT" })
  @JoinColumn({ name: "transaction_id" })
  transaction!: JournalTransaction;

  @ManyToOne(() => LedgerAccount, { onDelete: "RESTRICT" })
  @JoinColumn({ name: "account_id" })
  account!: LedgerAccount;

  @CreateDateColumn({ name: "created_at" })
  createdAt!: Date;
}
