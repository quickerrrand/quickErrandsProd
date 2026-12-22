import { Entity, PrimaryGeneratedColumn, Column, CreateDateColumn } from "typeorm";

/** A server-computed price lock. Orders are created only from a buyer's own unexpired quote. */
@Entity("order_quotes")
export class OrderQuote {
  @PrimaryGeneratedColumn("uuid")
  id!: string;

  @Column({ name: "buyer_id", type: "uuid" })
  buyerId!: string;

  /** Normalised request + computed breakdown (see OrderService.buildQuote). */
  @Column({ type: "jsonb" })
  payload!: any;

  @Column({ name: "total_kobo", type: "bigint", transformer: { to: (v: number) => v, from: (v: string | number) => Number(v) } })
  totalKobo!: number;

  @Column({ name: "expires_at", type: "timestamptz" })
  expiresAt!: Date;

  @CreateDateColumn({ name: "created_at" })
  createdAt!: Date;
}
