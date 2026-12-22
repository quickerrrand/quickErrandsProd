import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
  UpdateDateColumn,
  OneToMany,
} from "typeorm";
import { AccountRole, type AccountRoleType } from "./account-role.entity";

export type AccountStatus = "ACTIVE" | "SUSPENDED" | "DELETED";

@Entity("accounts")
export class Account {
  @PrimaryGeneratedColumn("uuid")
  id!: string;

  @Column({ type: "varchar", length: 255, unique: true })
  email!: string;

  @Column({ type: "varchar", length: 32, unique: true })
  phone!: string;

  // Never loaded implicitly; credential checks select it explicitly.
  @Column({ name: "password_hash", type: "varchar", length: 255, select: false })
  passwordHash!: string;

  @Column({ name: "full_name", type: "varchar", length: 255 })
  fullName!: string;

  // Kept in sync with status: isActive === (status === "ACTIVE").
  @Column({ name: "is_active", type: "boolean", default: true })
  isActive!: boolean;

  @Column({ type: "varchar", length: 16, default: "ACTIVE" })
  status!: AccountStatus;

  @Column({ name: "phone_verified_at", type: "timestamptz", nullable: true })
  phoneVerifiedAt!: Date | null;

  @Column({ name: "date_of_birth", type: "date", nullable: true })
  dateOfBirth!: string | null;

  @Column({ name: "accepted_terms_version", type: "varchar", length: 32, nullable: true })
  acceptedTermsVersion!: string | null;

  @Column({ name: "accepted_terms_at", type: "timestamptz", nullable: true })
  acceptedTermsAt!: Date | null;

  // Literal values: importing the AccountRoleType enum value here would be circular at decoration time.
  @Column({
    name: "default_role",
    type: "enum",
    enum: ["BUYER", "RUNNER", "VENDOR_OWNER", "VENDOR_STAFF", "SUPER_ADMIN"],
    enumName: "account_role_enum",
    nullable: true,
  })
  defaultRole!: AccountRoleType | null;

  /** Public AVATAR upload key from POST /uploads/presign. */
  @Column({ name: "avatar_key", type: "text", nullable: true })
  avatarKey!: string | null;

  @Column({ name: "deleted_at", type: "timestamptz", nullable: true })
  deletedAt!: Date | null;

  @Column({ name: "is_phone_verified", type: "boolean", default: false })
  isPhoneVerified!: boolean;

  @Column({ name: "is_email_verified", type: "boolean", default: false })
  isEmailVerified!: boolean;

  @CreateDateColumn({ name: "created_at", type: "timestamptz" })
  createdAt!: Date;

  @UpdateDateColumn({ name: "updated_at", type: "timestamptz" })
  updatedAt!: Date;

  @OneToMany(() => AccountRole, (role) => role.account)
  roles!: AccountRole[];
}
