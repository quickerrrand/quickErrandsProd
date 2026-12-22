import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
  ManyToOne,
  JoinColumn,
} from "typeorm";
import { Order } from "../../orders/entities/order.entity";
import { Account } from "../../auth/entities/account.entity";

@Entity("chat_messages")
export class ChatMessage {
  @PrimaryGeneratedColumn("uuid")
  id!: string;

  @Column({ name: "order_id", type: "uuid" })
  orderId!: string;

  @Column({ name: "sender_id", type: "uuid" })
  senderId!: string;

  @Column({ name: "message_text", type: "text" })
  messageText!: string;

  // Legacy free-form URL column; no longer written.
  @Column({ name: "attachment_url", type: "text", nullable: true })
  attachmentUrl?: string;

  /** Private storage key from the CHAT_ATTACHMENT presign flow, owned by the sender. */
  @Column({ name: "attachment_key", type: "text", nullable: true })
  attachmentKey?: string | null;

  @Column({ name: "is_read", type: "boolean", default: false })
  isRead!: boolean;

  @CreateDateColumn({ name: "created_at" })
  createdAt!: Date;

  @ManyToOne(() => Order, { onDelete: "CASCADE" })
  @JoinColumn({ name: "order_id" })
  order!: Order;

  @ManyToOne(() => Account, { onDelete: "RESTRICT" })
  @JoinColumn({ name: "sender_id" })
  sender!: Account;
}
