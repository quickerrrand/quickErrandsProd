import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
  ManyToOne,
  JoinColumn,
  Unique,
} from "typeorm";
import { FulfillmentJob } from "./fulfillment-job.entity";
import { RunnerProfile } from "../../runners/entities/runner-profile.entity";

export enum OfferStatus {
  OFFERED = "OFFERED",
  ACCEPTED = "ACCEPTED",
  REJECTED = "REJECTED",
  EXPIRED = "EXPIRED",
}

@Entity("dispatch_offers")
@Unique("uq_dispatch_offers_job_runner", ["jobId", "runnerId"])
export class DispatchOffer {
  @PrimaryGeneratedColumn("uuid")
  id!: string;

  @Column({ name: "job_id", type: "uuid" })
  jobId!: string;

  @Column({ name: "runner_id", type: "uuid" })
  runnerId!: string;

  @Column({ type: "varchar", length: 32, default: OfferStatus.OFFERED })
  status!: OfferStatus;

  @Column({ type: "int", default: 1 })
  wave!: number;

  @Column({ name: "expires_at", type: "timestamptz" })
  expiresAt!: Date;

  @CreateDateColumn({ name: "created_at" })
  createdAt!: Date;

  @ManyToOne(() => FulfillmentJob, (job) => job.offers, { onDelete: "CASCADE" })
  @JoinColumn({ name: "job_id" })
  job!: FulfillmentJob;

  @ManyToOne(() => RunnerProfile, { onDelete: "CASCADE" })
  @JoinColumn({ name: "runner_id" })
  runner!: RunnerProfile;
}
