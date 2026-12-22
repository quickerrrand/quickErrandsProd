import { Injectable, Logger } from "@nestjs/common";
import { DataSource } from "typeorm";
import { NotificationService } from "../../notifications/notification.service";
import { PaymentsService, REFUND_REQUEST_EVENT } from "../../payments/payments.service";

type ClaimedMessage = { id: string; event_type: string; payload: Record<string, unknown>; retry_count: number };

export const OUTBOX_MAX_ATTEMPTS = 8;
export const OUTBOX_LEASE_MS = 5 * 60_000;

/**
 * Delivers transactional outbox rows. Rows are claimed with FOR UPDATE SKIP LOCKED so several
 * workers never deliver the same row, and only marked PROCESSED after the handler succeeded.
 */
@Injectable()
export class OutboxProcessorService {
  private readonly logger = new Logger(OutboxProcessorService.name);

  constructor(
    private readonly dataSource: DataSource,
    private readonly notificationService: NotificationService,
    private readonly paymentsService: PaymentsService,
  ) {}

  async processPendingMessages(batchSize = 20): Promise<number> {
    await this.recoverStuckMessages();
    const claimed = await this.claim(batchSize);

    let processed = 0;
    for (const msg of claimed) {
      try {
        await this.deliver(msg);
        await this.dataSource.query(
          `UPDATE outbox_messages SET status = 'PROCESSED', processed_at = NOW(), locked_at = NULL, last_error = NULL
           WHERE id = $1`,
          [msg.id],
        );
        processed++;
      } catch (err: any) {
        const attempts = msg.retry_count + 1;
        const failed = err instanceof UnknownOutboxTypeError || attempts >= OUTBOX_MAX_ATTEMPTS;
        const backoffMs = Math.min(2 ** attempts * 5_000, 3_600_000);
        await this.dataSource.query(
          `UPDATE outbox_messages
           SET status = $2, retry_count = $3, last_error = $4, locked_at = NULL,
               scheduled_for = NOW() + ($5 || ' milliseconds')::interval
           WHERE id = $1`,
          [msg.id, failed ? "FAILED" : "PENDING", attempts, String(err?.message ?? err).slice(0, 2000), String(backoffMs)],
        );
        this.logger.error(`Outbox ${msg.event_type} ${msg.id} attempt ${attempts} failed: ${err?.message}`);
      }
    }
    if (processed > 0) this.logger.log(`Processed ${processed} outbox messages`);
    return processed;
  }

  private async claim(batchSize: number): Promise<ClaimedMessage[]> {
    const [rows] = await this.dataSource.query(
      `UPDATE outbox_messages SET status = 'PROCESSING', locked_at = NOW()
       WHERE id IN (
         SELECT id FROM outbox_messages
         WHERE status = 'PENDING' AND scheduled_for <= NOW()
         ORDER BY scheduled_for
         LIMIT $1
         FOR UPDATE SKIP LOCKED
       )
       RETURNING id, event_type, payload, retry_count`,
      [batchSize],
    );
    return rows;
  }

  /** A worker that died mid-delivery leaves PROCESSING rows; return them to the queue after the lease. */
  private async recoverStuckMessages(): Promise<void> {
    await this.dataSource.query(
      `UPDATE outbox_messages SET status = 'PENDING', locked_at = NULL
       WHERE status = 'PROCESSING' AND locked_at < NOW() - ($1 || ' milliseconds')::interval`,
      [String(OUTBOX_LEASE_MS)],
    );
  }

  private async deliver(msg: ClaimedMessage): Promise<void> {
    if (msg.event_type.startsWith("notification.")) {
      return this.notificationService.deliverOutboxMessage(msg.event_type, msg.payload);
    }
    if (msg.event_type === REFUND_REQUEST_EVENT) {
      return this.paymentsService.executeRefund(String(msg.payload.refundId));
    }
    throw new UnknownOutboxTypeError(msg.event_type);
  }
}

export class UnknownOutboxTypeError extends Error {
  constructor(type: string) {
    super(`No outbox handler for event type ${type}`);
  }
}
