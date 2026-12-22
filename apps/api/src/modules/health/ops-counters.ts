import type Redis from "ioredis";

/** Hour-bucketed counter key; buckets expire after 2h so only the last hour is ever summed. */
const webhookFailureKey = (date: Date) => `ops:webhook_sig_fail:${date.toISOString().slice(0, 13)}`;

/** Call when a provider webhook fails signature verification. Never throws: monitoring must not break the webhook path. */
export async function recordWebhookVerificationFailure(redis: Redis | undefined, now = new Date()): Promise<void> {
  if (!redis) return;
  try {
    const key = webhookFailureKey(now);
    await redis.multi().incr(key).expire(key, 7200).exec();
  } catch {
    // best effort
  }
}

/** Failures in the current and previous hour bucket (an approximation of "last 60 minutes"). */
export async function countWebhookVerificationFailures(redis: Redis, now = new Date()): Promise<number> {
  const values = await redis.mget(webhookFailureKey(now), webhookFailureKey(new Date(now.getTime() - 3_600_000)));
  return values.reduce((sum, v) => sum + (Number(v) || 0), 0);
}
