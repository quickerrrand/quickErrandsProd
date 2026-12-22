import { Column, CreateDateColumn, Entity, PrimaryGeneratedColumn } from "typeorm";

/** One row per message: appends never race the way a shared JSON array did. */
@Entity("vendor_inquiry_messages")
export class VendorInquiryMessage {
  @PrimaryGeneratedColumn("uuid")
  id!: string;

  @Column({ name: "inquiry_id", type: "uuid" })
  inquiryId!: string;

  @Column({ name: "author_role", type: "varchar", length: 16 })
  authorRole!: "buyer" | "vendor" | "system";

  @Column({ name: "author_id", type: "uuid", nullable: true })
  authorId!: string | null;

  @Column({ type: "text" })
  body!: string;

  @CreateDateColumn({ name: "created_at", type: "timestamptz" })
  createdAt!: Date;
}
