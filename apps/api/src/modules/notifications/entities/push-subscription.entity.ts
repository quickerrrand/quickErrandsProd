import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
  UpdateDateColumn,
  ManyToOne,
  JoinColumn,
  Index,
} from "typeorm";
import { Account } from "../../auth/entities/account.entity";

@Entity("push_subscriptions")
@Index(["userId", "endpoint"], { unique: true })
export class PushSubscription {
  @PrimaryGeneratedColumn("uuid")
  id!: string;

  @Column({ name: "user_id", type: "uuid" })
  userId!: string;

  @Column({ type: "text" })
  endpoint!: string;

  @Column({ name: "p256dh_key", type: "text" })
  p256dhKey!: string;

  @Column({ name: "auth_secret", type: "text" })
  authSecret!: string;

  @Column({ type: "varchar", length: 32, default: "web" })
  platform!: string;

  @Column({ name: "is_active", type: "boolean", default: true })
  isActive!: boolean;

  @CreateDateColumn({ name: "created_at" })
  createdAt!: Date;

  @UpdateDateColumn({ name: "updated_at" })
  updatedAt!: Date;

  @ManyToOne(() => Account, { onDelete: "CASCADE" })
  @JoinColumn({ name: "user_id" })
  user!: Account;
}
