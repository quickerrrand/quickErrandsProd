import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
  UpdateDateColumn,
  OneToMany,
} from "typeorm";
import { VendorHours } from "./vendor-hours.entity";
import { CatalogItem } from "../../catalog/entities/catalog-item.entity";

export enum VendorCategory {
  FOOD_AND_DRINKS = "FOOD_AND_DRINKS",
  GROCERIES_AND_SHOPS = "GROCERIES_AND_SHOPS",
  PHARMACY = "PHARMACY",
  COOKING_GAS = "COOKING_GAS",
}

export enum VendorStatus {
  PENDING = "PENDING",
  APPROVED = "APPROVED",
  REJECTED = "REJECTED",
  SUSPENDED = "SUSPENDED",
}

@Entity("vendors")
export class Vendor {
  @PrimaryGeneratedColumn("uuid")
  id!: string;

  @Column({ name: "owner_id", type: "uuid" })
  ownerId!: string;

  @Column({ name: "campus_id", type: "uuid" })
  campusId!: string;

  @Column({ type: "varchar", length: 255 })
  name!: string;

  @Column({ type: "varchar", length: 255, unique: true })
  slug!: string;

  @Column({ type: "varchar", length: 64 })
  category!: VendorCategory;

  @Column({ type: "text", nullable: true })
  description?: string;

  @Column({ name: "logo_url", type: "text", nullable: true })
  logoUrl?: string;

  @Column({ name: "banner_url", type: "text", nullable: true })
  bannerUrl?: string;

  @Column({
    type: "geometry",
    spatialFeatureType: "Point",
    srid: 4326,
  })
  location!: any;

  @Column({ name: "address_text", type: "text" })
  addressText!: string;

  @Column({ type: "varchar", length: 32 })
  phone!: string;

  /** Kept in sync with status: isVerified === (status === APPROVED). */
  @Column({ name: "is_verified", type: "boolean", default: false })
  isVerified!: boolean;

  /** Only APPROVED vendors can sell. New vendors start PENDING. */
  @Column({ type: "varchar", length: 16, default: VendorStatus.PENDING })
  status!: VendorStatus;

  /** Manual "accepting orders" toggle; real availability also requires opening hours (Africa/Lagos). */
  @Column({ name: "is_open", type: "boolean", default: false })
  isOpen!: boolean;

  @Column({ name: "packaging_fee_kobo", type: "bigint", default: 0, transformer: { to: (v: number) => v, from: (v: string | number) => Number(v) } })
  packagingFeeKobo!: number;

  @Column({ name: "bank_code", type: "varchar", length: 16, nullable: true })
  bankCode?: string | null;

  @Column({ name: "bank_account_last4", type: "varchar", length: 4, nullable: true })
  bankAccountLast4?: string | null;

  /** Payouts are held for 48h after a bank-account change (see isPayoutHeld). */
  @Column({ name: "bank_account_changed_at", type: "timestamptz", nullable: true })
  bankAccountChangedAt?: Date | null;

  @Column({ name: "auto_accept_orders", type: "boolean", default: false })
  autoAcceptOrders!: boolean;

  /** Private compliance uploads (CAC / NAFDAC / food permit) reviewed before approval. */
  @Column({ type: "jsonb", default: () => "'[]'" })
  documents!: Array<{ type: "CAC" | "NAFDAC" | "FOOD_PERMIT"; key: string }>;

  @Column({ name: "accepted_terms_version", type: "varchar", length: 32, nullable: true })
  acceptedTermsVersion?: string | null;

  @OneToMany(() => VendorHours, (hours) => hours.vendor, { cascade: true })
  hours!: VendorHours[];

  @OneToMany(() => CatalogItem, (item) => item.vendor)
  catalogItems!: CatalogItem[];

  @CreateDateColumn({ name: "created_at" })
  createdAt!: Date;

  @UpdateDateColumn({ name: "updated_at" })
  updatedAt!: Date;
}
