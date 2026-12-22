import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
  UpdateDateColumn,
  OneToOne,
  JoinColumn,
} from "typeorm";
import { Account } from "../../auth/entities/account.entity";
import { RunnerPresence } from "./runner-presence.entity";

export enum VehicleType {
  BICYCLE = "BICYCLE",
  MOTORCYCLE = "MOTORCYCLE",
  CAR = "CAR",
  WALKER = "WALKER",
}

export enum RunnerStatus {
  PENDING_REVIEW = "PENDING_REVIEW",
  APPROVED = "APPROVED",
  SUSPENDED = "SUSPENDED",
  REJECTED = "REJECTED",
}

/** Services a runner can be approved for (order service types map onto these; see eligibilityServiceFor). */
export const RUNNER_SERVICES = ["FOOD_AND_DRINKS", "GROCERIES", "SEND_PACKAGE", "CUSTOM_ERRAND", "COOKING_GAS"] as const;
export type RunnerService = (typeof RUNNER_SERVICES)[number];

/** Order serviceType -> runner eligibility service. */
export function eligibilityServiceFor(serviceType: string): RunnerService | null {
  const map: Record<string, RunnerService> = {
    FOOD_AND_DRINKS: "FOOD_AND_DRINKS",
    GROCERIES_AND_SHOPS: "GROCERIES",
    GROCERIES: "GROCERIES",
    SEND_PACKAGE: "SEND_PACKAGE",
    CUSTOM_ERRAND: "CUSTOM_ERRAND",
    COOKING_GAS: "COOKING_GAS",
    COOKING_GAS_REFILL: "COOKING_GAS",
  };
  return map[serviceType] ?? null;
}

/** Gas needs the explicit grant AND an unexpired approval; a NULL expiry (legacy grant) is not eligible. */
export function hasCurrentGasEligibility(
  runner: Pick<RunnerProfile, "isGasEligible" | "gasEligibilityExpiresAt" | "eligibleServices">,
  now = new Date(),
): boolean {
  return (
    runner.isGasEligible &&
    (runner.eligibleServices ?? []).includes("COOKING_GAS") &&
    !!runner.gasEligibilityExpiresAt &&
    new Date(runner.gasEligibilityExpiresAt).getTime() > now.getTime()
  );
}

/** Whether a runner may currently take a job of this order serviceType. */
export function isRunnerEligibleFor(
  runner: Pick<RunnerProfile, "isGasEligible" | "gasEligibilityExpiresAt" | "eligibleServices">,
  serviceType: string,
  now = new Date(),
): boolean {
  const service = eligibilityServiceFor(serviceType);
  if (!service) return false;
  if (service === "COOKING_GAS") return hasCurrentGasEligibility(runner, now);
  return (runner.eligibleServices ?? []).includes(service);
}

@Entity("runner_profiles")
export class RunnerProfile {
  @PrimaryGeneratedColumn("uuid")
  id!: string;

  @Column({ name: "account_id", type: "uuid", unique: true })
  accountId!: string;

  @Column({ name: "campus_id", type: "uuid" })
  campusId!: string;

  @Column({ name: "vehicle_type", type: "varchar", length: 32 })
  vehicleType!: VehicleType;

  @Column({ name: "is_verified", type: "boolean", default: false })
  isVerified!: boolean;

  // SAFETY INVARIANT: Cooking Gas Refill is gated.
  // Standard onboarding NEVER sets this to TRUE.
  // Requires explicit audited Super Admin action.
  @Column({ name: "is_gas_eligible", type: "boolean", default: false })
  isGasEligible!: boolean;

  @Column({ name: "gas_eligibility_approved_by", type: "uuid", nullable: true })
  gasEligibilityApprovedBy?: string | null;

  @Column({ name: "gas_eligibility_approved_at", type: "timestamptz", nullable: true })
  gasEligibilityApprovedAt?: Date;

  @Column({ name: "eligible_services", type: "text", array: true, default: () => "'{}'" })
  eligibleServices!: string[];

  @Column({ name: "gas_eligibility_expires_at", type: "timestamptz", nullable: true })
  gasEligibilityExpiresAt?: Date | null;

  @Column({ name: "gas_eligibility_evidence_key", type: "text", nullable: true })
  gasEligibilityEvidenceKey?: string | null;

  @Column({ name: "student_id_url", type: "text" })
  studentIdUrl!: string;

  @Column({ name: "national_id_url", type: "text", nullable: true })
  nationalIdUrl?: string;

  @Column({ type: "varchar", length: 32, default: RunnerStatus.PENDING_REVIEW })
  status!: RunnerStatus;

  @OneToOne(() => RunnerPresence, (presence) => presence.runner, { cascade: true })
  presence?: RunnerPresence;

  @OneToOne(() => Account)
  @JoinColumn({ name: "account_id" })
  account!: Account;

  @CreateDateColumn({ name: "created_at" })
  createdAt!: Date;

  @UpdateDateColumn({ name: "updated_at" })
  updatedAt!: Date;
}
