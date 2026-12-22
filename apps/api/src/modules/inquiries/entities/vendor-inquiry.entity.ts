import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
  UpdateDateColumn,
  ManyToOne,
  JoinColumn,
} from "typeorm";
import { Vendor } from "../../vendors/entities/vendor.entity";

export interface InquiryQuote {
  item: string;
  quantity: number;
  status: "pending" | "approved";
}

export type InquiryStatus = "Awaiting quote" | "Quoted" | "Answered" | "Approved";

@Entity("vendor_inquiries")
export class VendorInquiry {
  @PrimaryGeneratedColumn("uuid")
  id!: string;

  @Column({ name: "conversation_id", type: "varchar", length: 255, unique: true })
  conversationId!: string;

  @Column({ name: "vendor_id", type: "uuid" })
  vendorId!: string;

  @ManyToOne(() => Vendor, { onDelete: "CASCADE" })
  @JoinColumn({ name: "vendor_id" })
  vendor?: Vendor;

  // Display snapshot; the authoritative link is vendorId.
  @Column({ name: "vendor_name", type: "varchar", length: 255 })
  vendorName!: string;

  @Column({ name: "buyer_id", type: "uuid", nullable: true })
  buyerId!: string | null;

  @Column({ name: "buyer_name", type: "varchar", length: 255 })
  buyerName!: string;

  // Legacy column; no longer written or returned.
  @Column({ name: "buyer_email", type: "varchar", length: 255, nullable: true, select: false })
  buyerEmail?: string | null;

  /** Latest buyer message, for list previews. */
  @Column({ type: "text" })
  body!: string;

  @Column({ type: "varchar", length: 64, default: "Awaiting quote" })
  status!: InquiryStatus;

  @Column({ type: "jsonb", nullable: true })
  quote?: InquiryQuote | null;

  @Column({ name: "quote_price_kobo", type: "integer", nullable: true })
  quotePriceKobo!: number | null;

  @Column({ name: "quote_currency", type: "char", length: 3, default: "NGN" })
  quoteCurrency!: string;

  @Column({ name: "quote_expires_at", type: "timestamptz", nullable: true })
  quoteExpiresAt!: Date | null;

  /** Set when an order is created from this approved quote; a quote backs at most one order. */
  @Column({ name: "consumed_order_id", type: "uuid", nullable: true })
  consumedOrderId!: string | null;

  @Column({ type: "boolean", default: true })
  unread!: boolean;

  @CreateDateColumn({ name: "created_at" })
  createdAt!: Date;

  @UpdateDateColumn({ name: "updated_at" })
  updatedAt!: Date;
}
