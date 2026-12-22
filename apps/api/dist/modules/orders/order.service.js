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
var __param = (this && this.__param) || function (paramIndex, decorator) {
    return function (target, key) { decorator(target, key, paramIndex); }
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.OrderService = void 0;
const common_1 = require("@nestjs/common");
const typeorm_1 = require("@nestjs/typeorm");
const typeorm_2 = require("typeorm");
const order_entity_1 = require("./entities/order.entity");
const order_line_snapshot_entity_1 = require("./entities/order-line-snapshot.entity");
const payment_intent_entity_1 = require("./entities/payment-intent.entity");
const inventory_reservation_entity_1 = require("./entities/inventory-reservation.entity");
const pricing_service_1 = require("./pricing.service");
const vendor_entity_1 = require("../vendors/entities/vendor.entity");
const catalog_item_entity_1 = require("../catalog/entities/catalog-item.entity");
const campus_entity_1 = require("../campus/entities/campus.entity");
const dispatch_service_1 = require("../dispatch/dispatch.service");
let OrderService = class OrderService {
    orderRepo;
    lineRepo;
    paymentRepo;
    reservationRepo;
    vendorRepo;
    itemRepo;
    campusRepo;
    pricingService;
    dataSource;
    dispatchService;
    constructor(orderRepo, lineRepo, paymentRepo, reservationRepo, vendorRepo, itemRepo, campusRepo, pricingService, dataSource, dispatchService) {
        this.orderRepo = orderRepo;
        this.lineRepo = lineRepo;
        this.paymentRepo = paymentRepo;
        this.reservationRepo = reservationRepo;
        this.vendorRepo = vendorRepo;
        this.itemRepo = itemRepo;
        this.campusRepo = campusRepo;
        this.pricingService = pricingService;
        this.dataSource = dataSource;
        this.dispatchService = dispatchService;
    }
    async calculateOrderQuote(buyerId, dto) {
        const campus = await this.campusRepo.findOne({
            where: { id: dto.campusId, isActive: true },
        });
        if (!campus) {
            throw new common_1.NotFoundException(`Campus ${dto.campusId} not found or inactive`);
        }
        if (!dto.items || dto.items.length === 0) {
            throw new common_1.BadRequestException("Quote must contain at least one item");
        }
        const itemIds = dto.items
            .map((i) => i.catalogItemId)
            .filter((id) => Boolean(id));
        let dbItems = [];
        if (itemIds.length > 0) {
            dbItems = await this.itemRepo.find({
                where: { id: (0, typeorm_2.In)(itemIds) },
                relations: ["optionGroups", "optionGroups.options"],
            });
        }
        let checkoutMode = order_entity_1.CheckoutMode.MANUAL;
        let isExpressEligible = false;
        let eligibilityReason = "Manual confirmation required by default";
        if (dto.vendorId) {
            const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(dto.vendorId);
            let normalizedSlug = dto.vendorId;
            if (dto.vendorId === "mamat-kitchen" || dto.vendorId === "mamat")
                normalizedSlug = "mama-iya-delicacies";
            if (dto.vendorId === "samaru-provisions" || dto.vendorId === "samaru")
                normalizedSlug = "samaru-fresh-mart";
            if (dto.vendorId === "wellcare")
                normalizedSlug = "wellcare-campus-pharmacy";
            if (dto.vendorId === "green-cross")
                normalizedSlug = "green-cross-health";
            if (dto.vendorId === "unity")
                normalizedSlug = "unity-care-pharmacy";
            if (dto.vendorId === "samaru-gas" ||
                dto.vendorId === "abu-gas-depot-samaru" ||
                dto.vendorId === "kongo-gas-depot" ||
                dto.vendorId === "safe-gas" ||
                dto.vendorId === "VD-404") {
                normalizedSlug = "samaru-gas";
            }
            const vendor = isUuid
                ? await this.vendorRepo.findOne({ where: { id: dto.vendorId } })
                : await this.vendorRepo.findOne({
                    where: [{ slug: dto.vendorId }, { slug: normalizedSlug }],
                });
            if (!vendor) {
                throw new common_1.NotFoundException(`Vendor ${dto.vendorId} not found`);
            }
            this.assertVendorOrderingIsAllowed(vendor);
            if (!vendor.isOpen) {
                checkoutMode = order_entity_1.CheckoutMode.MANUAL;
                isExpressEligible = false;
                eligibilityReason = "Vendor is currently closed";
            }
            else if (vendor.category !== "FOOD_AND_DRINKS") {
                checkoutMode = order_entity_1.CheckoutMode.MANUAL;
                isExpressEligible = false;
                eligibilityReason = "Service category requires merchant availability confirmation";
            }
            else if (!vendor.autoAcceptOrders) {
                checkoutMode = order_entity_1.CheckoutMode.MANUAL;
                isExpressEligible = false;
                eligibilityReason = "Kitchen requires manual order and availability acceptance";
            }
            else {
                let allAvailable = true;
                for (const reqItem of dto.items) {
                    if (reqItem.catalogItemId) {
                        const found = dbItems.find((i) => i.id === reqItem.catalogItemId);
                        if (!found || !found.isAvailable || found.priceKobo <= 0) {
                            allAvailable = false;
                            break;
                        }
                    }
                }
                if (allAvailable) {
                    checkoutMode = order_entity_1.CheckoutMode.EXPRESS;
                    isExpressEligible = true;
                    eligibilityReason = "Kitchen is open and has automatic acceptance enabled";
                }
                else {
                    checkoutMode = order_entity_1.CheckoutMode.MANUAL;
                    isExpressEligible = false;
                    eligibilityReason = "One or more items require merchant availability confirmation";
                }
            }
        }
        const quoteItems = [];
        for (const itemDto of dto.items) {
            let unitPriceKobo = itemDto.unitPriceKobo || 0;
            let itemName = itemDto.name || "Custom Item";
            if (itemDto.catalogItemId) {
                const dbItem = dbItems.find((i) => i.id === itemDto.catalogItemId);
                if (dbItem) {
                    unitPriceKobo = dbItem.priceKobo;
                    itemName = dbItem.name;
                }
            }
            quoteItems.push({
                catalogItemId: itemDto.catalogItemId,
                name: itemName,
                unitPriceKobo,
                quantity: itemDto.quantity,
                options: itemDto.options || [],
            });
        }
        const distanceMeters = this.estimateDistanceMeters(dto.pickupLatitude, dto.pickupLongitude, dto.dropoffLatitude, dto.dropoffLongitude);
        const pricing = this.pricingService.calculateQuote({
            items: quoteItems,
            distanceMeters,
            packagingFeeKobo: dto.packagingFeeKobo,
            fulfillmentMode: dto.fulfillmentMode,
            tipKobo: dto.tipKobo,
        });
        const quoteId = `quote_${Date.now()}_${Math.random().toString(36).substring(2, 8)}`;
        const expiresAt = new Date(Date.now() + 15 * 60 * 1000).toISOString();
        return {
            quoteId,
            checkoutMode,
            isExpressEligible,
            eligibilityReason,
            subtotalKobo: pricing.subtotalKobo,
            deliveryFeeKobo: pricing.deliveryFeeKobo,
            serviceFeeKobo: pricing.serviceFeeKobo,
            packagingFeeKobo: pricing.packagingFeeKobo,
            tipKobo: pricing.tipKobo,
            totalKobo: pricing.totalKobo,
            currency: pricing.currency,
            expiresAt,
        };
    }
    async createOrder(buyerId, dto) {
        const campus = await this.campusRepo.findOne({
            where: { id: dto.campusId, isActive: true },
        });
        if (!campus) {
            throw new common_1.NotFoundException(`Campus ${dto.campusId} not found or inactive`);
        }
        if (!dto.items || dto.items.length === 0) {
            throw new common_1.BadRequestException("An order must contain at least one item");
        }
        const fulfillmentMode = dto.fulfillmentMode?.toUpperCase() === "PICKUP" ? "PICKUP" : "DELIVERY";
        const tipKobo = fulfillmentMode === "PICKUP" ? 0 : Math.max(0, dto.tipKobo || 0);
        if (fulfillmentMode === "DELIVERY") {
            const pickupLat = dto.pickupLatitude || 11.152;
            const pickupLng = dto.pickupLongitude || 7.649;
            const capacity = await this.dispatchService.checkCapacity(dto.campusId, pickupLat, pickupLng, dto.serviceType);
            if (!capacity.available) {
                throw new common_1.ConflictException("No eligible runner capacity is available. Pickup is the only option for this request.");
            }
        }
        const quoteItems = [];
        const itemIds = dto.items
            .map((i) => i.catalogItemId)
            .filter((id) => Boolean(id));
        let dbItems = [];
        if (itemIds.length > 0) {
            dbItems = await this.itemRepo.find({
                where: { id: (0, typeorm_2.In)(itemIds) },
                relations: ["optionGroups", "optionGroups.options"],
            });
        }
        for (const itemDto of dto.items) {
            let unitPriceKobo = itemDto.unitPriceKobo || 0;
            let itemName = itemDto.name || "Custom Item";
            let options = itemDto.options || [];
            if (itemDto.catalogItemId) {
                const dbItem = dbItems.find((i) => i.id === itemDto.catalogItemId);
                if (!dbItem) {
                    throw new common_1.NotFoundException(`Catalog item ${itemDto.catalogItemId} not found`);
                }
                if (!dbItem.isAvailable) {
                    throw new common_1.BadRequestException(`Item "${dbItem.name}" is currently unavailable`);
                }
                unitPriceKobo = dbItem.priceKobo;
                itemName = dbItem.name;
                if (dbItem.optionGroups && dbItem.optionGroups.length > 0) {
                    const allDbOptions = dbItem.optionGroups.flatMap((g) => g.options || []);
                    options = (itemDto.options || []).map((clientOpt) => {
                        const matchedDbOpt = allDbOptions.find((o) => o.name.toLowerCase() === clientOpt.name.toLowerCase());
                        return {
                            name: matchedDbOpt ? matchedDbOpt.name : clientOpt.name,
                            priceDeltaKobo: matchedDbOpt
                                ? matchedDbOpt.priceDeltaKobo
                                : (clientOpt.priceDeltaKobo || 0),
                        };
                    });
                }
            }
            quoteItems.push({
                catalogItemId: itemDto.catalogItemId,
                name: itemName,
                unitPriceKobo,
                quantity: itemDto.quantity,
                options,
            });
        }
        let checkoutMode = order_entity_1.CheckoutMode.MANUAL;
        let initialStatus = order_entity_1.OrderStatus.AWAITING_VENDOR_CONFIRMATION;
        let resolvedVendorId = undefined;
        if (dto.vendorId) {
            const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(dto.vendorId);
            let normalizedSlug = dto.vendorId;
            if (dto.vendorId === "mamat-kitchen" || dto.vendorId === "mamat")
                normalizedSlug = "mama-iya-delicacies";
            if (dto.vendorId === "samaru-provisions" || dto.vendorId === "samaru")
                normalizedSlug = "samaru-fresh-mart";
            if (dto.vendorId === "wellcare")
                normalizedSlug = "wellcare-campus-pharmacy";
            if (dto.vendorId === "green-cross")
                normalizedSlug = "green-cross-health";
            if (dto.vendorId === "unity")
                normalizedSlug = "unity-care-pharmacy";
            if (dto.vendorId === "samaru-gas" ||
                dto.vendorId === "abu-gas-depot-samaru" ||
                dto.vendorId === "kongo-gas-depot" ||
                dto.vendorId === "safe-gas" ||
                dto.vendorId === "VD-404") {
                normalizedSlug = "samaru-gas";
            }
            const vendor = isUuid
                ? await this.vendorRepo.findOne({ where: { id: dto.vendorId } })
                : await this.vendorRepo.findOne({
                    where: [{ slug: dto.vendorId }, { slug: normalizedSlug }],
                });
            if (!vendor) {
                throw new common_1.NotFoundException(`Vendor ${dto.vendorId} not found`);
            }
            this.assertVendorOrderingIsAllowed(vendor);
            resolvedVendorId = vendor.id;
            const isEligibleForExpress = vendor.category === "FOOD_AND_DRINKS" &&
                vendor.isOpen &&
                vendor.autoAcceptOrders;
            if (dto.checkoutMode === order_entity_1.CheckoutMode.EXPRESS && isEligibleForExpress) {
                checkoutMode = order_entity_1.CheckoutMode.EXPRESS;
                initialStatus = order_entity_1.OrderStatus.AWAITING_PAYMENT;
            }
            else {
                checkoutMode = order_entity_1.CheckoutMode.MANUAL;
                initialStatus = order_entity_1.OrderStatus.AWAITING_VENDOR_CONFIRMATION;
            }
        }
        else {
            initialStatus = order_entity_1.OrderStatus.AWAITING_PAYMENT;
        }
        const distanceMeters = this.estimateDistanceMeters(dto.pickupLatitude, dto.pickupLongitude, dto.dropoffLatitude, dto.dropoffLongitude);
        const quote = this.pricingService.calculateQuote({
            items: quoteItems,
            distanceMeters,
            packagingFeeKobo: dto.packagingFeeKobo,
            fulfillmentMode,
            tipKobo,
        });
        const todayStr = new Date().toISOString().slice(2, 10).replace(/-/g, "");
        const randomSuffix = Math.floor(1000 + Math.random() * 9000);
        const orderNumber = `QE-${todayStr}-${randomSuffix}`;
        return this.dataSource.transaction(async (em) => {
            const order = em.create(order_entity_1.Order, {
                orderNumber,
                buyerId,
                vendorId: resolvedVendorId,
                serviceType: dto.serviceType,
                checkoutMode,
                status: initialStatus,
                fulfillmentMode,
                campusId: dto.campusId,
                pickupAddressText: dto.pickupAddressText,
                dropoffAddressText: dto.dropoffAddressText,
                pickupLocation: {
                    type: "Point",
                    coordinates: [dto.pickupLongitude, dto.pickupLatitude],
                },
                dropoffLocation: {
                    type: "Point",
                    coordinates: [dto.dropoffLongitude, dto.dropoffLatitude],
                },
                scheduledWindowStart: dto.scheduledWindowStart ? new Date(dto.scheduledWindowStart) : undefined,
                scheduledWindowEnd: dto.scheduledWindowEnd ? new Date(dto.scheduledWindowEnd) : undefined,
                subtotalKobo: quote.subtotalKobo,
                deliveryFeeKobo: quote.deliveryFeeKobo,
                serviceFeeKobo: quote.serviceFeeKobo,
                packagingFeeKobo: quote.packagingFeeKobo,
                tipKobo: quote.tipKobo,
                totalKobo: quote.totalKobo,
                currency: "NGN",
            });
            const savedOrder = await em.save(order);
            for (const qi of quoteItems) {
                const lineTotal = (qi.unitPriceKobo + (qi.options || []).reduce((s, o) => s + o.priceDeltaKobo, 0)) *
                    qi.quantity;
                const line = em.create(order_line_snapshot_entity_1.OrderLineSnapshot, {
                    orderId: savedOrder.id,
                    catalogItemId: qi.catalogItemId,
                    name: qi.name,
                    unitPriceKobo: qi.unitPriceKobo,
                    quantity: qi.quantity,
                    totalPriceKobo: lineTotal,
                    optionsSnapshot: qi.options || [],
                });
                await em.save(line);
            }
            for (const itemDto of dto.items) {
                if (itemDto.catalogItemId) {
                    const item = await em.findOne(catalog_item_entity_1.CatalogItem, {
                        where: { id: itemDto.catalogItemId },
                        lock: { mode: "pessimistic_write" },
                    });
                    if (item && item.stock !== undefined && item.stock !== null) {
                        const available = item.stock - (item.reservedStock || 0);
                        if (available < itemDto.quantity) {
                            throw new common_1.ConflictException(`Item "${item.name}" has insufficient stock (${available} available, ${itemDto.quantity} requested)`);
                        }
                        item.reservedStock = (item.reservedStock || 0) + itemDto.quantity;
                        await em.save(item);
                        const reservation = em.create(inventory_reservation_entity_1.InventoryReservation, {
                            orderId: savedOrder.id,
                            catalogItemId: item.id,
                            quantity: itemDto.quantity,
                            status: inventory_reservation_entity_1.ReservationStatus.ACTIVE,
                            reservedUntil: new Date(Date.now() + 15 * 60 * 1000),
                        });
                        await em.save(reservation);
                    }
                }
            }
            const paymentIntent = em.create(payment_intent_entity_1.PaymentIntent, {
                orderId: savedOrder.id,
                amountKobo: quote.totalKobo,
                currency: "NGN",
                status: payment_intent_entity_1.PaymentStatus.PENDING,
                provider: "SIMULATED",
                simulationMode: false,
                idempotencyKey: `pi_${savedOrder.id}_${Date.now()}`,
            });
            await em.save(paymentIntent);
            return savedOrder;
        });
    }
    assertVendorOrderingIsAllowed(vendor) {
        if (vendor.category === vendor_entity_1.VendorCategory.PHARMACY) {
            throw new common_1.ForbiddenException("Pharmacy ordering is unavailable while compliance approval is pending");
        }
    }
    async reviseOrderPrice(vendorOwnerId, vendorId, orderId, dto) {
        return this.dataSource.transaction(async (em) => {
            const order = await em.findOne(order_entity_1.Order, {
                where: { id: orderId },
                lock: { mode: "pessimistic_write" },
            });
            if (!order)
                throw new common_1.NotFoundException(`Order ${orderId} not found`);
            const vendor = order.vendorId
                ? await em.findOne(vendor_entity_1.Vendor, { where: { id: order.vendorId } })
                : null;
            const isOwner = vendor?.ownerId === vendorOwnerId;
            const isVendorMatch = order.vendorId === vendorId || vendor?.slug === vendorId;
            if (!isOwner || !isVendorMatch) {
                throw new common_1.ForbiddenException("You are not authorized to revise the price for this order");
            }
            if (order.status !== order_entity_1.OrderStatus.AWAITING_VENDOR_CONFIRMATION &&
                order.status !== order_entity_1.OrderStatus.SUBMITTED) {
                throw new common_1.BadRequestException(`Cannot revise price for order in status ${order.status}. Must be in awaiting vendor confirmation.`);
            }
            if (dto.revisedSubtotalKobo !== undefined && dto.revisedSubtotalKobo >= 0) {
                order.subtotalKobo = dto.revisedSubtotalKobo;
                order.serviceFeeKobo = Math.max(10000, Math.min(50000, Math.round(order.subtotalKobo * 0.05)));
                order.totalKobo =
                    order.subtotalKobo +
                        order.deliveryFeeKobo +
                        order.packagingFeeKobo +
                        order.serviceFeeKobo +
                        order.tipKobo;
            }
            else if (dto.revisedTotalKobo !== undefined && dto.revisedTotalKobo >= 0) {
                order.totalKobo = dto.revisedTotalKobo;
            }
            order.status = order_entity_1.OrderStatus.PRICE_REVISION_REQUESTED;
            order.cancelReason = dto.reason;
            const paymentIntent = await em.findOne(payment_intent_entity_1.PaymentIntent, {
                where: { orderId },
                lock: { mode: "pessimistic_write" },
            });
            if (paymentIntent) {
                paymentIntent.amountKobo = order.totalKobo;
                await em.save(paymentIntent);
            }
            return em.save(order);
        });
    }
    async confirmPriceRevision(buyerId, orderId, dto) {
        return this.dataSource.transaction(async (em) => {
            const order = await em.findOne(order_entity_1.Order, {
                where: { id: orderId },
                lock: { mode: "pessimistic_write" },
            });
            if (!order)
                throw new common_1.NotFoundException(`Order ${orderId} not found`);
            if (order.buyerId !== buyerId) {
                throw new common_1.ForbiddenException("You are not authorized to respond to this price revision");
            }
            if (order.status !== order_entity_1.OrderStatus.PRICE_REVISION_REQUESTED) {
                throw new common_1.BadRequestException(`Order is not awaiting price revision confirmation (current status: ${order.status})`);
            }
            if (dto.approved) {
                order.status = order_entity_1.OrderStatus.AWAITING_PAYMENT;
            }
            else {
                order.status = order_entity_1.OrderStatus.CANCELLED;
                order.cancelReason = dto.buyerNote || "Buyer rejected proposed price revision";
                const reservations = await em.find(inventory_reservation_entity_1.InventoryReservation, {
                    where: { orderId: order.id, status: inventory_reservation_entity_1.ReservationStatus.ACTIVE },
                    lock: { mode: "pessimistic_write" },
                });
                for (const res of reservations) {
                    const item = await em.findOne(catalog_item_entity_1.CatalogItem, {
                        where: { id: res.catalogItemId },
                        lock: { mode: "pessimistic_write" },
                    });
                    if (item) {
                        item.reservedStock = Math.max(0, (item.reservedStock || 0) - res.quantity);
                        await em.save(item);
                    }
                    res.status = inventory_reservation_entity_1.ReservationStatus.RELEASED;
                    await em.save(res);
                }
            }
            return em.save(order);
        });
    }
    async simulatePayment(orderId) {
        if (process.env.NODE_ENV === "production") {
            throw new common_1.ForbiddenException("Payment simulation is strictly forbidden in production");
        }
        return this.dataSource.transaction(async (em) => {
            const order = await em.findOne(order_entity_1.Order, {
                where: { id: orderId },
                lock: { mode: "pessimistic_write" },
            });
            if (!order)
                throw new common_1.NotFoundException(`Order ${orderId} not found`);
            let paymentIntent = await em.findOne(payment_intent_entity_1.PaymentIntent, {
                where: { orderId },
                lock: { mode: "pessimistic_write" },
            });
            const payableStatuses = [order_entity_1.OrderStatus.AWAITING_PAYMENT, order_entity_1.OrderStatus.PAYMENT_REQUIRED];
            if (!payableStatuses.includes(order.status)) {
                const confirmedStatuses = [
                    order_entity_1.OrderStatus.CONFIRMED,
                    order_entity_1.OrderStatus.PAYMENT_CONFIRMED,
                    order_entity_1.OrderStatus.PREPARING,
                    order_entity_1.OrderStatus.PACKING,
                    order_entity_1.OrderStatus.READY_FOR_PICKUP,
                ];
                if (confirmedStatuses.includes(order.status) &&
                    paymentIntent &&
                    paymentIntent.status === payment_intent_entity_1.PaymentStatus.PAID) {
                    return { order, paymentIntent };
                }
                throw new common_1.BadRequestException(`Order cannot be paid from current status: ${order.status}`);
            }
            if (!paymentIntent) {
                paymentIntent = em.create(payment_intent_entity_1.PaymentIntent, {
                    orderId,
                    amountKobo: order.totalKobo,
                    currency: "NGN",
                    idempotencyKey: `pi_${orderId}_${Date.now()}`,
                });
            }
            paymentIntent.status = payment_intent_entity_1.PaymentStatus.PAID;
            paymentIntent.simulationMode = true;
            paymentIntent.providerReference = `sim_${Date.now()}_${Math.random().toString(36).substring(2, 8)}`;
            await em.save(paymentIntent);
            const reservations = await em.find(inventory_reservation_entity_1.InventoryReservation, {
                where: { orderId, status: inventory_reservation_entity_1.ReservationStatus.ACTIVE },
                lock: { mode: "pessimistic_write" },
            });
            for (const res of reservations) {
                const item = await em.findOne(catalog_item_entity_1.CatalogItem, {
                    where: { id: res.catalogItemId },
                    lock: { mode: "pessimistic_write" },
                });
                if (item) {
                    if (item.stock !== undefined && item.stock !== null) {
                        item.stock = Math.max(0, item.stock - res.quantity);
                    }
                    item.reservedStock = Math.max(0, (item.reservedStock || 0) - res.quantity);
                    await em.save(item);
                }
                res.status = inventory_reservation_entity_1.ReservationStatus.CONFIRMED;
                await em.save(res);
            }
            if (order.checkoutMode === order_entity_1.CheckoutMode.EXPRESS) {
                order.status = order_entity_1.OrderStatus.CONFIRMED;
            }
            else {
                order.status = order_entity_1.OrderStatus.CONFIRMED;
            }
            const isNonVendorDelivery = !order.vendorId && order.fulfillmentMode?.toUpperCase() === "DELIVERY";
            if (isNonVendorDelivery) {
                order.status = order_entity_1.OrderStatus.READY_FOR_PICKUP;
            }
            const savedOrder = await em.save(order_entity_1.Order, order);
            if (isNonVendorDelivery) {
                try {
                    await this.dispatchService.initiateDispatch(savedOrder.id, undefined, em);
                }
                catch (dispatchErr) {
                    console.warn(`[OrderService] Auto-dispatch initiation for non-vendor order ${savedOrder.id}:`, dispatchErr);
                }
            }
            return {
                order: savedOrder,
                paymentIntent,
            };
        });
    }
    async getOrderById(orderId, actorId, actorRole) {
        const order = await this.orderRepo.findOne({
            where: { id: orderId },
            relations: ["lineSnapshots", "paymentIntent", "vendor"],
        });
        if (!order) {
            throw new common_1.NotFoundException(`Order ${orderId} not found`);
        }
        const isBuyer = order.buyerId === actorId;
        const isVendorOwner = order.vendor?.ownerId === actorId;
        const isSuperAdmin = actorRole === "SUPER_ADMIN";
        if (!isBuyer && !isVendorOwner && !isSuperAdmin) {
            throw new common_1.ForbiddenException("You are not authorized to view this order");
        }
        if (order.fulfillmentMode?.toUpperCase() === "DELIVERY") {
            try {
                const assignedRunner = await this.dispatchService.getAssignedRunnerForOrder(order.id);
                if (assignedRunner) {
                    order.runner = assignedRunner;
                }
                const job = await this.dispatchService.getJobForOrder(order.id);
                if (job) {
                    if (isVendorOwner || isSuperAdmin || (!order.vendorId && isBuyer)) {
                        order.pickupPin = job.pickupPin || "1234";
                    }
                    if (isBuyer || isSuperAdmin) {
                        order.deliveryPin = job.deliveryPin || "1234";
                    }
                }
            }
            catch (err) {
            }
        }
        return order;
    }
    async listBuyerOrders(buyerId) {
        const orders = await this.orderRepo.find({
            where: { buyerId },
            relations: ["lineSnapshots", "paymentIntent", "vendor"],
            order: { createdAt: "DESC" },
        });
        for (const order of orders) {
            if (order.fulfillmentMode?.toUpperCase() === "DELIVERY") {
                try {
                    const assignedRunner = await this.dispatchService.getAssignedRunnerForOrder(order.id);
                    if (assignedRunner) {
                        order.runner = assignedRunner;
                    }
                    const job = await this.dispatchService.getJobForOrder(order.id);
                    if (job) {
                        order.deliveryPin = job.deliveryPin || "1234";
                    }
                }
                catch {
                }
            }
        }
        return orders;
    }
    async listVendorOrders(vendorIdOrSlug) {
        const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(vendorIdOrSlug);
        let resolvedVendorId = vendorIdOrSlug;
        if (!isUuid) {
            const vendor = await this.vendorRepo.findOne({ where: { slug: vendorIdOrSlug } });
            if (!vendor)
                return [];
            resolvedVendorId = vendor.id;
        }
        const orders = await this.orderRepo.find({
            where: { vendorId: resolvedVendorId },
            relations: ["lineSnapshots", "paymentIntent", "vendor", "buyer"],
            order: { createdAt: "DESC" },
        });
        for (const order of orders) {
            if (order.fulfillmentMode?.toUpperCase() === "DELIVERY") {
                try {
                    const assignedRunner = await this.dispatchService.getAssignedRunnerForOrder(order.id);
                    if (assignedRunner) {
                        order.runner = assignedRunner;
                    }
                    const job = await this.dispatchService.getJobForOrder(order.id);
                    if (job) {
                        order.pickupPin = job.pickupPin || "1234";
                    }
                }
                catch {
                }
            }
        }
        return orders;
    }
    async updateOrderStatus(orderId, newStatus, cancelReason) {
        const transition = await this.dataSource.transaction(async (em) => {
            const order = await em.findOne(order_entity_1.Order, {
                where: { id: orderId },
                lock: { mode: "pessimistic_write" },
            });
            if (!order) {
                throw new common_1.NotFoundException(`Order ${orderId} not found`);
            }
            if (order.status === newStatus) {
                return { order, changed: false };
            }
            const allowedTransitions = {
                [order_entity_1.OrderStatus.DRAFT]: [order_entity_1.OrderStatus.SUBMITTED, order_entity_1.OrderStatus.CANCELLED],
                [order_entity_1.OrderStatus.SUBMITTED]: [
                    order_entity_1.OrderStatus.AWAITING_VENDOR_CONFIRMATION,
                    order_entity_1.OrderStatus.AWAITING_PAYMENT,
                    order_entity_1.OrderStatus.CANCELLED,
                ],
                [order_entity_1.OrderStatus.AWAITING_VENDOR_CONFIRMATION]: [
                    order_entity_1.OrderStatus.PRICE_REVISION_REQUESTED,
                    order_entity_1.OrderStatus.PAYMENT_REQUIRED,
                    order_entity_1.OrderStatus.AWAITING_PAYMENT,
                    order_entity_1.OrderStatus.CANCELLED,
                    order_entity_1.OrderStatus.REJECTED,
                ],
                [order_entity_1.OrderStatus.PRICE_REVISION_REQUESTED]: [
                    order_entity_1.OrderStatus.AWAITING_PAYMENT,
                    order_entity_1.OrderStatus.PAYMENT_REQUIRED,
                    order_entity_1.OrderStatus.CANCELLED,
                    order_entity_1.OrderStatus.REJECTED,
                ],
                [order_entity_1.OrderStatus.PAYMENT_REQUIRED]: [
                    order_entity_1.OrderStatus.AWAITING_PAYMENT,
                    order_entity_1.OrderStatus.CONFIRMED,
                    order_entity_1.OrderStatus.CANCELLED,
                    order_entity_1.OrderStatus.EXPIRED,
                ],
                [order_entity_1.OrderStatus.AWAITING_PAYMENT]: [
                    order_entity_1.OrderStatus.CONFIRMED,
                    order_entity_1.OrderStatus.PREPARING,
                    order_entity_1.OrderStatus.CANCELLED,
                    order_entity_1.OrderStatus.EXPIRED,
                ],
                [order_entity_1.OrderStatus.PAYMENT_CONFIRMED]: [
                    order_entity_1.OrderStatus.CONFIRMED,
                    order_entity_1.OrderStatus.PREPARING,
                    order_entity_1.OrderStatus.CANCELLED,
                ],
                [order_entity_1.OrderStatus.CONFIRMED]: [
                    order_entity_1.OrderStatus.PREPARING,
                    order_entity_1.OrderStatus.PACKING,
                    order_entity_1.OrderStatus.READY_FOR_PICKUP,
                    order_entity_1.OrderStatus.CANCELLED,
                ],
                [order_entity_1.OrderStatus.PREPARING]: [
                    order_entity_1.OrderStatus.PACKING,
                    order_entity_1.OrderStatus.READY_FOR_PICKUP,
                    order_entity_1.OrderStatus.CANCELLED,
                ],
                [order_entity_1.OrderStatus.PACKING]: [
                    order_entity_1.OrderStatus.READY_FOR_PICKUP,
                    order_entity_1.OrderStatus.CANCELLED,
                ],
                [order_entity_1.OrderStatus.READY_FOR_PICKUP]: [
                    order_entity_1.OrderStatus.RUNNER_ASSIGNED,
                    order_entity_1.OrderStatus.IN_TRANSIT,
                    order_entity_1.OrderStatus.DELIVERED,
                    order_entity_1.OrderStatus.CANCELLED,
                ],
                [order_entity_1.OrderStatus.RUNNER_ASSIGNED]: [order_entity_1.OrderStatus.IN_TRANSIT, order_entity_1.OrderStatus.CANCELLED],
                [order_entity_1.OrderStatus.IN_TRANSIT]: [order_entity_1.OrderStatus.DELIVERED, order_entity_1.OrderStatus.CANCELLED],
                [order_entity_1.OrderStatus.DELIVERED]: [],
                [order_entity_1.OrderStatus.CANCELLED]: [],
                [order_entity_1.OrderStatus.REJECTED]: [],
                [order_entity_1.OrderStatus.EXPIRED]: [],
            };
            if (!allowedTransitions[order.status]?.includes(newStatus)) {
                throw new common_1.BadRequestException(`Invalid status transition from ${order.status} to ${newStatus}`);
            }
            if (newStatus === order_entity_1.OrderStatus.CANCELLED ||
                newStatus === order_entity_1.OrderStatus.REJECTED ||
                newStatus === order_entity_1.OrderStatus.EXPIRED) {
                const reservations = await em.find(inventory_reservation_entity_1.InventoryReservation, {
                    where: { orderId: order.id, status: inventory_reservation_entity_1.ReservationStatus.ACTIVE },
                    lock: { mode: "pessimistic_write" },
                });
                for (const res of reservations) {
                    const item = await em.findOne(catalog_item_entity_1.CatalogItem, {
                        where: { id: res.catalogItemId },
                        lock: { mode: "pessimistic_write" },
                    });
                    if (item) {
                        item.reservedStock = Math.max(0, (item.reservedStock || 0) - res.quantity);
                        await em.save(item);
                    }
                    res.status = inventory_reservation_entity_1.ReservationStatus.RELEASED;
                    await em.save(res);
                }
            }
            order.status = newStatus;
            if ((newStatus === order_entity_1.OrderStatus.CANCELLED || newStatus === order_entity_1.OrderStatus.REJECTED) && cancelReason) {
                order.cancelReason = cancelReason;
            }
            return { order: await em.save(order), changed: true };
        });
        const savedOrder = transition.order;
        if (transition.changed && newStatus === order_entity_1.OrderStatus.READY_FOR_PICKUP && savedOrder.fulfillmentMode?.toUpperCase() === "DELIVERY") {
            try {
                await this.dispatchService.initiateDispatch(savedOrder.id);
            }
            catch (dispatchErr) {
                console.warn(`[OrderService] Dispatch initiation notice for order ${savedOrder.id}:`, dispatchErr);
            }
        }
        return savedOrder;
    }
    async cancelOrderByBuyer(buyerId, orderId, cancelReason) {
        return this.dataSource.transaction(async (em) => {
            const order = await em.findOne(order_entity_1.Order, {
                where: { id: orderId },
                lock: { mode: "pessimistic_write" },
            });
            if (!order) {
                throw new common_1.NotFoundException(`Order ${orderId} not found`);
            }
            if (order.buyerId !== buyerId) {
                throw new common_1.ForbiddenException("You are not authorized to cancel this order");
            }
            const buyerCancellableStatuses = [
                order_entity_1.OrderStatus.AWAITING_VENDOR_CONFIRMATION,
                order_entity_1.OrderStatus.PRICE_REVISION_REQUESTED,
                order_entity_1.OrderStatus.PAYMENT_REQUIRED,
                order_entity_1.OrderStatus.AWAITING_PAYMENT,
            ];
            if (!buyerCancellableStatuses.includes(order.status)) {
                throw new common_1.ConflictException(`Order cannot be cancelled by the buyer from status ${order.status}`);
            }
            const reservations = await em.find(inventory_reservation_entity_1.InventoryReservation, {
                where: { orderId: order.id, status: inventory_reservation_entity_1.ReservationStatus.ACTIVE },
                lock: { mode: "pessimistic_write" },
            });
            for (const reservation of reservations) {
                const item = await em.findOne(catalog_item_entity_1.CatalogItem, {
                    where: { id: reservation.catalogItemId },
                    lock: { mode: "pessimistic_write" },
                });
                if (item) {
                    item.reservedStock = Math.max(0, (item.reservedStock || 0) - reservation.quantity);
                    await em.save(item);
                }
                reservation.status = inventory_reservation_entity_1.ReservationStatus.RELEASED;
                await em.save(reservation);
            }
            order.status = order_entity_1.OrderStatus.CANCELLED;
            if (cancelReason)
                order.cancelReason = cancelReason;
            return em.save(order);
        });
    }
    async updateVendorOrderStatus(vendorOwnerId, vendorId, orderId, newStatus, cancelReason) {
        const order = await this.orderRepo.findOne({
            where: { id: orderId },
            relations: ["vendor"],
        });
        if (!order) {
            throw new common_1.NotFoundException(`Order ${orderId} not found`);
        }
        const isVendorMatch = order.vendorId === vendorId || order.vendor?.slug === vendorId;
        if (!isVendorMatch || order.vendor?.ownerId !== vendorOwnerId) {
            throw new common_1.ForbiddenException("You are not authorized to update this order");
        }
        if (order.status === order_entity_1.OrderStatus.AWAITING_VENDOR_CONFIRMATION &&
            newStatus !== order_entity_1.OrderStatus.PAYMENT_REQUIRED &&
            newStatus !== order_entity_1.OrderStatus.REJECTED) {
            throw new common_1.BadRequestException("Vendor confirmation must transition to PAYMENT_REQUIRED or REJECTED");
        }
        return this.updateOrderStatus(orderId, newStatus, cancelReason);
    }
    estimateDistanceMeters(lat1, lon1, lat2, lon2) {
        const R = 6371e3;
        const phi1 = (lat1 * Math.PI) / 180;
        const phi2 = (lat2 * Math.PI) / 180;
        const deltaPhi = ((lat2 - lat1) * Math.PI) / 180;
        const deltaLambda = ((lon2 - lon1) * Math.PI) / 180;
        const a = Math.sin(deltaPhi / 2) * Math.sin(deltaPhi / 2) +
            Math.cos(phi1) * Math.cos(phi2) * Math.sin(deltaLambda / 2) * Math.sin(deltaLambda / 2);
        const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
        return Math.round(R * c);
    }
};
exports.OrderService = OrderService;
exports.OrderService = OrderService = __decorate([
    (0, common_1.Injectable)(),
    __param(0, (0, typeorm_1.InjectRepository)(order_entity_1.Order)),
    __param(1, (0, typeorm_1.InjectRepository)(order_line_snapshot_entity_1.OrderLineSnapshot)),
    __param(2, (0, typeorm_1.InjectRepository)(payment_intent_entity_1.PaymentIntent)),
    __param(3, (0, typeorm_1.InjectRepository)(inventory_reservation_entity_1.InventoryReservation)),
    __param(4, (0, typeorm_1.InjectRepository)(vendor_entity_1.Vendor)),
    __param(5, (0, typeorm_1.InjectRepository)(catalog_item_entity_1.CatalogItem)),
    __param(6, (0, typeorm_1.InjectRepository)(campus_entity_1.Campus)),
    __param(9, (0, common_1.Inject)((0, common_1.forwardRef)(() => dispatch_service_1.DispatchService))),
    __metadata("design:paramtypes", [typeorm_2.Repository,
        typeorm_2.Repository,
        typeorm_2.Repository,
        typeorm_2.Repository,
        typeorm_2.Repository,
        typeorm_2.Repository,
        typeorm_2.Repository,
        pricing_service_1.PricingService,
        typeorm_2.DataSource,
        dispatch_service_1.DispatchService])
], OrderService);
//# sourceMappingURL=order.service.js.map