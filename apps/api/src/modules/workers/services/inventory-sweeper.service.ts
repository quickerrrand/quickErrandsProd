import { Injectable, Logger } from "@nestjs/common";
import { DataSource, LessThan } from "typeorm";
import {
  InventoryReservation,
  ReservationStatus,
} from "../../orders/entities/inventory-reservation.entity";
import { CatalogItem } from "../../catalog/entities/catalog-item.entity";
import { Order, OrderStatus } from "../../orders/entities/order.entity";
import { assertTransition, PAYABLE_STATUSES, TERMINAL_STATUSES } from "../../orders/order-state";

@Injectable()
export class InventorySweeperService {
  private readonly logger = new Logger(InventorySweeperService.name);

  constructor(private readonly dataSource: DataSource) {}

  /**
   * Releases stock held by orders whose payment window lapsed. Orders still waiting on the vendor
   * (or already paid) keep their reservations; unpaid orders are moved to EXPIRED by SYSTEM.
   * Locks the order before its reservations, the same order payment settlement uses.
   */
  async sweepExpiredReservations(batchSize = 100): Promise<number> {
    const rows: Array<{ order_id: string }> = await this.dataSource.query(
      `SELECT DISTINCT r.order_id FROM inventory_reservations r JOIN orders o ON o.id = r.order_id
       WHERE r.status = $1 AND r.reserved_until < NOW() AND o.status::text = ANY($2)
       LIMIT $3`,
      [ReservationStatus.ACTIVE, [...PAYABLE_STATUSES, ...TERMINAL_STATUSES], batchSize],
    );
    const orderIds = rows.map((r) => r.order_id);

    let released = 0;
    for (const orderId of orderIds) {
      released += await this.dataSource.transaction(async (em) => {
        const order = await em.findOne(Order, { where: { id: orderId }, lock: { mode: "pessimistic_write" } });
        if (!order) return 0;
        const payable = PAYABLE_STATUSES.includes(order.status);
        if (!payable && !TERMINAL_STATUSES.includes(order.status)) return 0;

        const reservations = await em.find(InventoryReservation, {
          where: { orderId, status: ReservationStatus.ACTIVE, reservedUntil: LessThan(new Date()) },
          lock: { mode: "pessimistic_write" },
        });
        if (reservations.length === 0) return 0;

        if (payable) {
          assertTransition("SYSTEM", order.status, OrderStatus.EXPIRED);
          await em.update(Order, { id: orderId }, { status: OrderStatus.EXPIRED });
        }
        for (const res of reservations) {
          const item = await em.findOne(CatalogItem, {
            where: { id: res.catalogItemId },
            lock: { mode: "pessimistic_write" },
          });
          if (item) {
            item.reservedStock = Math.max(0, (item.reservedStock || 0) - res.quantity);
            await em.save(CatalogItem, item);
          }
          await em.update(InventoryReservation, { id: res.id }, { status: ReservationStatus.RELEASED });
        }
        return reservations.length;
      });
    }

    if (released > 0) this.logger.log(`Released ${released} expired inventory reservations`);
    return released;
  }
}
