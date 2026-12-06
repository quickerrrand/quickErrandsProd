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

  @Column({ name: "is_verified", type: "boolean", default: false })
  isVerified!: boolean;

  @Column({ name: "is_open", type: "boolean", default: true })
  isOpen!: boolean;

  @Column({ name: "auto_accept_orders", type: "boolean", default: false })
  autoAcceptOrders!: boolean;

  @OneToMany(() => VendorHours, (hours) => hours.vendor, { cascade: true })
  hours!: VendorHours[];

  @OneToMany(() => CatalogItem, (item) => item.vendor)
  catalogItems!: CatalogItem[];

  @CreateDateColumn({ name: "created_at" })
  createdAt!: Date;

  @UpdateDateColumn({ name: "updated_at" })
  updatedAt!: Date;
}
