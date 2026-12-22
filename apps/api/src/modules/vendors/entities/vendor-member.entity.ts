import { Entity, PrimaryGeneratedColumn, Column, CreateDateColumn, ManyToOne, JoinColumn, Unique } from "typeorm";
import { Vendor } from "./vendor.entity";

export type VendorMemberRole = "OWNER" | "MANAGER" | "STAFF";

export const VENDOR_ROLE_PERMISSIONS: Record<VendorMemberRole, string[]> = {
  OWNER: ["orders:read", "orders:update", "orders:revise", "catalog:write", "settings:write", "payouts:write", "staff:manage"],
  MANAGER: ["orders:read", "orders:update", "orders:revise", "catalog:write"],
  STAFF: ["orders:read", "orders:update"],
};

@Entity("vendor_members")
@Unique("uq_vendor_member", ["vendorId", "accountId"])
export class VendorMember {
  @PrimaryGeneratedColumn("uuid")
  id!: string;

  @Column({ name: "vendor_id", type: "uuid" })
  vendorId!: string;

  @Column({ name: "account_id", type: "uuid" })
  accountId!: string;

  @Column({ type: "varchar", length: 16 })
  role!: VendorMemberRole;

  @CreateDateColumn({ name: "created_at" })
  createdAt!: Date;

  @ManyToOne(() => Vendor, { onDelete: "CASCADE" })
  @JoinColumn({ name: "vendor_id" })
  vendor!: Vendor;
}
