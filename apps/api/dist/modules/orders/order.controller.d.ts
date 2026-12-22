import { OrderService } from "./order.service";
import { Order } from "./entities/order.entity";
import { PaymentIntent } from "./entities/payment-intent.entity";
import { CreateOrderDto, UpdateOrderStatusDto, CancelOrderDto, OrderQuoteRequestDto, OrderQuoteResponseDto, RevisePriceDto, ConfirmPriceRevisionDto } from "./dto/order.dto";
export declare class OrderController {
    private readonly orderService;
    constructor(orderService: OrderService);
    getOrderQuote(buyerId: string, dto: OrderQuoteRequestDto): Promise<OrderQuoteResponseDto>;
    createOrder(buyerId: string, dto: CreateOrderDto): Promise<Order>;
    listMyOrders(buyerId: string): Promise<Order[]>;
    getOrder(orderId: string, actorId: string, role: string): Promise<Order>;
    cancelOrder(orderId: string, buyerId: string, dto: CancelOrderDto): Promise<Order>;
    confirmPriceRevision(orderId: string, buyerId: string, dto: ConfirmPriceRevisionDto): Promise<Order>;
    simulatePayment(orderId: string): Promise<{
        order: Order;
        paymentIntent: PaymentIntent;
    }>;
}
export declare class VendorOrderController {
    private readonly orderService;
    constructor(orderService: OrderService);
    listVendorOrders(vendorId: string): Promise<Order[]>;
    reviseOrderPrice(vendorId: string, orderId: string, vendorOwnerId: string, dto: RevisePriceDto): Promise<Order>;
    updateVendorOrderStatus(vendorId: string, orderId: string, vendorOwnerId: string, dto: UpdateOrderStatusDto): Promise<Order>;
}
