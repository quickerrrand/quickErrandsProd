import { Repository, DataSource } from "typeorm";
import { Order, OrderStatus } from "./entities/order.entity";
import { OrderLineSnapshot } from "./entities/order-line-snapshot.entity";
import { PaymentIntent } from "./entities/payment-intent.entity";
import { InventoryReservation } from "./entities/inventory-reservation.entity";
import { PricingService } from "./pricing.service";
import { Vendor } from "../vendors/entities/vendor.entity";
import { CatalogItem } from "../catalog/entities/catalog-item.entity";
import { Campus } from "../campus/entities/campus.entity";
import { DispatchService } from "../dispatch/dispatch.service";
import { CreateOrderDto, OrderQuoteRequestDto, OrderQuoteResponseDto, RevisePriceDto, ConfirmPriceRevisionDto } from "./dto/order.dto";
export declare class OrderService {
    private readonly orderRepo;
    private readonly lineRepo;
    private readonly paymentRepo;
    private readonly reservationRepo;
    private readonly vendorRepo;
    private readonly itemRepo;
    private readonly campusRepo;
    private readonly pricingService;
    private readonly dataSource;
    private readonly dispatchService;
    constructor(orderRepo: Repository<Order>, lineRepo: Repository<OrderLineSnapshot>, paymentRepo: Repository<PaymentIntent>, reservationRepo: Repository<InventoryReservation>, vendorRepo: Repository<Vendor>, itemRepo: Repository<CatalogItem>, campusRepo: Repository<Campus>, pricingService: PricingService, dataSource: DataSource, dispatchService: DispatchService);
    calculateOrderQuote(buyerId: string, dto: OrderQuoteRequestDto): Promise<OrderQuoteResponseDto>;
    createOrder(buyerId: string, dto: CreateOrderDto): Promise<Order>;
    reviseOrderPrice(vendorOwnerId: string, vendorId: string, orderId: string, dto: RevisePriceDto): Promise<Order>;
    confirmPriceRevision(buyerId: string, orderId: string, dto: ConfirmPriceRevisionDto): Promise<Order>;
    simulatePayment(orderId: string): Promise<{
        order: Order;
        paymentIntent: PaymentIntent;
    }>;
    getOrderById(orderId: string, actorId: string, actorRole?: string): Promise<Order>;
    listBuyerOrders(buyerId: string): Promise<Order[]>;
    listVendorOrders(vendorIdOrSlug: string): Promise<Order[]>;
    updateOrderStatus(orderId: string, newStatus: OrderStatus, cancelReason?: string): Promise<Order>;
    private estimateDistanceMeters;
}
