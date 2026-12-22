import { createHash, createHmac, randomBytes, timingSafeEqual } from "node:crypto";

/**
 * Handover PINs are never stored in plaintext. Each job/order gets a random nonce; the 4-digit PIN is
 * HMAC(server secret, orderId:purpose:nonce) so it can be shown again to the party allowed to see it,
 * and only an HMAC hash of it is stored for verification. A database leak alone reveals neither.
 */
export type PinPurpose = "pickup" | "delivery" | "handover";

export const MAX_PIN_ATTEMPTS = 5;

function secret(): string {
  const s = process.env.PIN_SECRET || process.env.JWT_SECRET;
  if (!s) throw new Error("PIN_SECRET or JWT_SECRET must be configured");
  return s;
}

export function newPinNonce(): string {
  return randomBytes(16).toString("hex");
}

export function derivePin(orderId: string, purpose: PinPurpose, nonce: string): string {
  const mac = createHmac("sha256", secret()).update(`${orderId}:${purpose}:${nonce}`).digest();
  return String(mac.readUInt32BE(0) % 10000).padStart(4, "0");
}

export function hashPin(orderId: string, pin: string): string {
  return createHmac("sha256", secret()).update(`${orderId}:${pin}`).digest("hex");
}

/** Hashes backfilled by migration 0010 from old plaintext PINs used plain sha256 (jobs without a nonce). */
function legacyHashPin(orderId: string, pin: string): string {
  return createHash("sha256").update(`${orderId}:${pin}`).digest("hex");
}

export function pinMatches(orderId: string, pin: string, storedHash: string | null | undefined, legacy = false): boolean {
  if (!storedHash || !/^\d{4}$/.test(pin)) return false;
  const actual = Buffer.from(legacy ? legacyHashPin(orderId, pin) : hashPin(orderId, pin), "hex");
  const expected = Buffer.from(storedHash, "hex");
  return actual.length === expected.length && timingSafeEqual(actual, expected);
}
