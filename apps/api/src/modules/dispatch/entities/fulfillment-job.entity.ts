import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
  UpdateDateColumn,
  OneToOne,
  OneToMany,
  JoinColumn,
  VersionColumn,
} from "typeorm";
import { Order } from "../../orders/entities/order.entity";
import { DispatchOffer } from "./dispatch-offer.entity";
import { RunnerAssignment } from "./runner-assignment.entity";

export enum JobStatus {
  DISPATCH_PENDING = "DISPATCH_PENDING",
  SEARCHING_RUNNER = "SEARCHING_RUNNER",
  RUNNER_ASSIGNED = "RUNNER_ASSIGNED",
  ARRIVED_AT_PICKUP = "ARRIVED_AT_PICKUP",
  PICKED_UP = "PICKED_UP",
  ARRIVED_AT_DROPOFF = "ARRIVED_AT_DROPOFF",
  DELIVERED = "DELIVERED",
  FAILED = "FAILED",
}

@Entity("fulfillment_jobs")
export class FulfillmentJob {
  @PrimaryGeneratedColumn("uuid")
  id!: string;

  @Column({ name: "order_id", type: "uuid", unique: true })
  orderId!: string;

  @Column({ type: "varchar", length: 32, default: JobStatus.DISPATCH_PENDING })
  status!: JobStatus;

  @Column({ name: "requires_gas_capability", type: "boolean", default: false })
  requiresGasCapability!: boolean;

  @Column({ name: "pickup_pin_hash", type: "varchar", length: 255, nullable: true })
  pickupPinHash?: string;

  @Column({ name: "delivery_pin_hash", type: "varchar", length: 255, nullable: true })
  deliveryPinHash?: string;

  /** Random per-job nonce from which PINs are derived (see handover-pin.ts). NULL for legacy migrated jobs. */
  @Column({ name: "pin_nonce", type: "varchar", length: 64, nullable: true })
  pinNonce?: string | null;

  /** Wrong PIN attempts across pickup + delivery; locked at MAX_PIN_ATTEMPTS. */
  @Column({ name: "pin_attempts", type: "int", default: 0 })
  pinAttempts!: number;

  @Column({ name: "pin_locked_at", type: "timestamptz", nullable: true })
  pinLockedAt?: Date | null;

  @Column({ name: "needs_support", type: "boolean", default: false })
  needsSupport!: boolean;

  /** Number of offer waves sent so far. */
  @Column({ type: "int", default: 0 })
  wave!: number;

  @VersionColumn()
  version!: number;

  @OneToOne(() => Order, { onDelete: "CASCADE" })
  @JoinColumn({ name: "order_id" })
  order!: Order;

  @OneToMany(() => DispatchOffer, (offer) => offer.job)
  offers!: DispatchOffer[];

  @OneToMany(() => RunnerAssignment, (assignment) => assignment.job)
  assignments!: RunnerAssignment[];

  @CreateDateColumn({ name: "created_at" })
  createdAt!: Date;

  @UpdateDateColumn({ name: "updated_at" })
  updatedAt!: Date;
}
