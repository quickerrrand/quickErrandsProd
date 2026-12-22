import type { EntityManager } from "typeorm";
import { OutboxMessage } from "../../common/outbox/entities/outbox-message.entity";

/**
 * Outbox intent writers with no service dependencies, so payments/vendors/payouts/auth can import them
 * without pulling NotificationService (and its gateway import chain) into a circular module load.
 */
export const NOTIFICATION_OUTBOX_PREFIX = "notification.";

export type EmailKind = "receipt" | "refund" | "password_changed" | "payout_account_changed";

/**
 * Security alert when a payout bank account changes (runner or vendor). Written in the caller's transaction
 * as a `notification.payout_account_changed` outbox row; delivered by SMS, push and (verified) email.
 * payload: {userId, accountLast4, payoutsHeldUntil (ISO)}.
 */
export async function enqueuePayoutAccountChanged(
  em: EntityManager,
  userId: string,
  data: { accountLast4: string; payoutsHeldUntil: string; vendorId?: string },
): Promise<void> {
  await em.save(
    OutboxMessage,
    em.create(OutboxMessage, {
      eventType: `${NOTIFICATION_OUTBOX_PREFIX}payout_account_changed`,
      aggregateType: "ACCOUNT",
      aggregateId: userId,
      payload: { userId, ...data },
      status: "PENDING",
    }),
  );
}

/**
 * Writes a PENDING `notification.email.<kind>` outbox row in the caller's transaction. The recipient
 * address is looked up at delivery time, so deleted or unverified accounts are never mailed.
 * receipt data: {orderNumber, totalKobo, currency}; refund data: {orderNumber, amountKobo, currency}.
 */
export async function enqueueEmailIntent(
  em: EntityManager,
  kind: EmailKind,
  accountId: string,
  data: Record<string, unknown> = {},
): Promise<void> {
  await em.save(
    OutboxMessage,
    em.create(OutboxMessage, {
      eventType: `${NOTIFICATION_OUTBOX_PREFIX}email.${kind}`,
      aggregateType: "ACCOUNT",
      aggregateId: accountId,
      payload: { accountId, ...data },
      status: "PENDING",
    }),
  );
}

