"use strict";
var __decorate = (this && this.__decorate) || function (decorators, target, key, desc) {
    var c = arguments.length, r = c < 3 ? target : desc === null ? desc = Object.getOwnPropertyDescriptor(target, key) : desc, d;
    if (typeof Reflect === "object" && typeof Reflect.decorate === "function") r = Reflect.decorate(decorators, target, key, desc);
    else for (var i = decorators.length - 1; i >= 0; i--) if (d = decorators[i]) r = (c < 3 ? d(r) : c > 3 ? d(target, key, r) : d(target, key)) || r;
    return c > 3 && r && Object.defineProperty(target, key, r), r;
};
var __metadata = (this && this.__metadata) || function (k, v) {
    if (typeof Reflect === "object" && typeof Reflect.metadata === "function") return Reflect.metadata(k, v);
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.Vendor = exports.VendorCategory = void 0;
const typeorm_1 = require("typeorm");
const vendor_hours_entity_1 = require("./vendor-hours.entity");
const catalog_item_entity_1 = require("../../catalog/entities/catalog-item.entity");
var VendorCategory;
(function (VendorCategory) {
    VendorCategory["FOOD_AND_DRINKS"] = "FOOD_AND_DRINKS";
    VendorCategory["GROCERIES_AND_SHOPS"] = "GROCERIES_AND_SHOPS";
    VendorCategory["PHARMACY"] = "PHARMACY";
    VendorCategory["COOKING_GAS"] = "COOKING_GAS";
})(VendorCategory || (exports.VendorCategory = VendorCategory = {}));
let Vendor = class Vendor {
    id;
    ownerId;
    campusId;
    name;
    slug;
    category;
    description;
    logoUrl;
    bannerUrl;
    location;
    addressText;
    phone;
    isVerified;
    isOpen;
    autoAcceptOrders;
    hours;
    catalogItems;
    createdAt;
    updatedAt;
};
exports.Vendor = Vendor;
__decorate([
    (0, typeorm_1.PrimaryGeneratedColumn)("uuid"),
    __metadata("design:type", String)
], Vendor.prototype, "id", void 0);
__decorate([
    (0, typeorm_1.Column)({ name: "owner_id", type: "uuid" }),
    __metadata("design:type", String)
], Vendor.prototype, "ownerId", void 0);
__decorate([
    (0, typeorm_1.Column)({ name: "campus_id", type: "uuid" }),
    __metadata("design:type", String)
], Vendor.prototype, "campusId", void 0);
__decorate([
    (0, typeorm_1.Column)({ type: "varchar", length: 255 }),
    __metadata("design:type", String)
], Vendor.prototype, "name", void 0);
__decorate([
    (0, typeorm_1.Column)({ type: "varchar", length: 255, unique: true }),
    __metadata("design:type", String)
], Vendor.prototype, "slug", void 0);
__decorate([
    (0, typeorm_1.Column)({ type: "varchar", length: 64 }),
    __metadata("design:type", String)
], Vendor.prototype, "category", void 0);
__decorate([
    (0, typeorm_1.Column)({ type: "text", nullable: true }),
    __metadata("design:type", String)
], Vendor.prototype, "description", void 0);
__decorate([
    (0, typeorm_1.Column)({ name: "logo_url", type: "text", nullable: true }),
    __metadata("design:type", String)
], Vendor.prototype, "logoUrl", void 0);
__decorate([
    (0, typeorm_1.Column)({ name: "banner_url", type: "text", nullable: true }),
    __metadata("design:type", String)
], Vendor.prototype, "bannerUrl", void 0);
__decorate([
    (0, typeorm_1.Column)({
        type: "geometry",
        spatialFeatureType: "Point",
        srid: 4326,
    }),
    __metadata("design:type", Object)
], Vendor.prototype, "location", void 0);
__decorate([
    (0, typeorm_1.Column)({ name: "address_text", type: "text" }),
    __metadata("design:type", String)
], Vendor.prototype, "addressText", void 0);
__decorate([
    (0, typeorm_1.Column)({ type: "varchar", length: 32 }),
    __metadata("design:type", String)
], Vendor.prototype, "phone", void 0);
__decorate([
    (0, typeorm_1.Column)({ name: "is_verified", type: "boolean", default: false }),
    __metadata("design:type", Boolean)
], Vendor.prototype, "isVerified", void 0);
__decorate([
    (0, typeorm_1.Column)({ name: "is_open", type: "boolean", default: true }),
    __metadata("design:type", Boolean)
], Vendor.prototype, "isOpen", void 0);
__decorate([
    (0, typeorm_1.Column)({ name: "auto_accept_orders", type: "boolean", default: false }),
    __metadata("design:type", Boolean)
], Vendor.prototype, "autoAcceptOrders", void 0);
__decorate([
    (0, typeorm_1.OneToMany)(() => vendor_hours_entity_1.VendorHours, (hours) => hours.vendor, { cascade: true }),
    __metadata("design:type", Array)
], Vendor.prototype, "hours", void 0);
__decorate([
    (0, typeorm_1.OneToMany)(() => catalog_item_entity_1.CatalogItem, (item) => item.vendor),
    __metadata("design:type", Array)
], Vendor.prototype, "catalogItems", void 0);
__decorate([
    (0, typeorm_1.CreateDateColumn)({ name: "created_at" }),
    __metadata("design:type", Date)
], Vendor.prototype, "createdAt", void 0);
__decorate([
    (0, typeorm_1.UpdateDateColumn)({ name: "updated_at" }),
    __metadata("design:type", Date)
], Vendor.prototype, "updatedAt", void 0);
exports.Vendor = Vendor = __decorate([
    (0, typeorm_1.Entity)("vendors")
], Vendor);
//# sourceMappingURL=vendor.entity.js.map