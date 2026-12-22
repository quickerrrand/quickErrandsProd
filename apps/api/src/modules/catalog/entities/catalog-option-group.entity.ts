import {
  AfterLoad,
  Entity,
  PrimaryGeneratedColumn,
  Column,
  ManyToOne,
  OneToMany,
  JoinColumn,
} from "typeorm";
import { CatalogItem } from "./catalog-item.entity";
import { CatalogOption } from "./catalog-option.entity";

@Entity("catalog_option_groups")
export class CatalogOptionGroup {
  @PrimaryGeneratedColumn("uuid")
  id!: string;

  @Column({ name: "catalog_item_id", type: "uuid" })
  catalogItemId!: string;

  @Column({ type: "varchar", length: 128 })
  name!: string;

  @Column({ name: "min_selectable", type: "int", default: 0 })
  minSelectable!: number;

  @Column({ name: "max_selectable", type: "int", default: 1 })
  maxSelectable!: number;

  @Column({ name: "sort_order", type: "int", default: 0 })
  sortOrder!: number;

  /** Derived, never stored: a group is required exactly when it needs at least one choice. */
  isRequired?: boolean;
  /** Contract-name mirrors of minSelectable/maxSelectable for API responses. */
  minSelections?: number;
  maxSelections?: number;

  @AfterLoad()
  deriveRequired(): void {
    this.isRequired = this.minSelectable > 0;
    this.minSelections = this.minSelectable;
    this.maxSelections = this.maxSelectable;
  }

  @OneToMany(() => CatalogOption, (option) => option.group, { cascade: true })
  options!: CatalogOption[];

  @ManyToOne(() => CatalogItem, (item) => item.optionGroups, { onDelete: "CASCADE" })
  @JoinColumn({ name: "catalog_item_id" })
  catalogItem!: CatalogItem;
}
