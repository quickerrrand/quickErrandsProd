import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
  UpdateDateColumn,
} from "typeorm";

export interface InquiryMessage {
  id: string;
  author: "buyer" | "vendor";
  body: string;
  createdAt: string;
}

export interface InquiryQuote {
  item: string;
  quantity: number;
  priceMinor: number;
  expiresAt: string;
  status?: "pending" | "approved";
}

@Entity("vendor_inquiries")
export class VendorInquiry {
  @PrimaryGeneratedColumn("uuid")
  id!: string;

  @Column({ name: "conversation_id", type: "varchar", length: 255, unique: true })
  conversationId!: string;

  @Column({ name: "vendor_id", type: "varchar", length: 255 })
  vendorId!: string;

  @Column({ name: "vendor_name", type: "varchar", length: 255 })
  vendorName!: string;

  @Column({ name: "buyer_id", type: "uuid", nullable: true })
  buyerId?: string;

  @Column({ name: "buyer_name", type: "varchar", length: 255 })
  buyerName!: string;

  @Column({ name: "buyer_email", type: "varchar", length: 255, nullable: true })
  buyerEmail?: string;

  @Column({ type: "text" })
  body!: string;

  @Column({ type: "varchar", length: 64, default: "Awaiting quote" })
  status!: "Awaiting quote" | "Quoted" | "Answered";

  @Column({ type: "jsonb", nullable: true })
  quote?: InquiryQuote;

  @Column({ type: "jsonb", default: () => "'[]'" })
  messages!: InquiryMessage[];

  @Column({ type: "boolean", default: true })
  unread!: boolean;

  @CreateDateColumn({ name: "created_at" })
  createdAt!: Date;

  @UpdateDateColumn({ name: "updated_at" })
  updatedAt!: Date;
}
