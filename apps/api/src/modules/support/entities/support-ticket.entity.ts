import { Column, CreateDateColumn, Entity, Index, PrimaryGeneratedColumn, UpdateDateColumn } from "typeorm";

export enum SupportTicketStatus {
  OPEN = "OPEN",
  IN_PROGRESS = "IN_PROGRESS",
  RESOLVED = "RESOLVED",
  CLOSED = "CLOSED",
}

@Entity("support_tickets")
@Index(["creatorId", "createdAt"])
@Index(["status", "createdAt"])
export class SupportTicket {
  @PrimaryGeneratedColumn("uuid")
  id!: string;

  // Nullable: tickets outlive a removed account (FK ON DELETE SET NULL).
  @Column({ name: "creator_id", type: "uuid", nullable: true })
  creatorId!: string | null;

  @Column({ name: "order_id", type: "uuid", nullable: true })
  orderId?: string;

  @Column({ type: "varchar", length: 48 })
  category!: string;

  @Column({ type: "varchar", length: 160 })
  subject!: string;

  @Column({ type: "text" })
  description!: string;

  @Column({ type: "varchar", length: 24, default: SupportTicketStatus.OPEN })
  status!: SupportTicketStatus;

  @Column({ name: "assigned_to", type: "uuid", nullable: true })
  assignedTo?: string;

  @Column({ name: "resolution_note", type: "text", nullable: true })
  resolutionNote?: string;

  @CreateDateColumn({ name: "created_at", type: "timestamptz" })
  createdAt!: Date;

  @UpdateDateColumn({ name: "updated_at", type: "timestamptz" })
  updatedAt!: Date;
}
