/** PII/secret scrubbing shared by the JSON logger and Sentry beforeSend. Pure functions, no I/O. */

const SECRET_KEY = /(pass(word)?|secret|token|authorization|cookie|api[-_]?key|signature|^pin$|pin(hash|nonce)?$|^otp|^code$|otpcode|cvv|card(number)?$|accountnumber|^bvn$|^nin$)/i;
const PHONE_KEY = /phone|msisdn/i;
const EMAIL_KEY = /email/i;
const COORD_KEY = /^(lat|lng|lon|latitude|longitude)$/i;

const EMAIL_RE = /([A-Za-z0-9._%+-])[A-Za-z0-9._%+-]*@([A-Za-z0-9.-]+\.[A-Za-z]{2,})/g;
// Nigerian mobile numbers in local (080…) or international (+234…/234…) form.
const PHONE_RE = /(?:\+?234|0)[789][01]\d{8}\b/g;
const BEARER_RE = /(Bearer\s+)[A-Za-z0-9._~+/=-]+/gi;
const JWT_RE = /\beyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+/g;

export function maskPhone(value: string): string {
  return value.replace(PHONE_RE, (m) => `${m.slice(0, 4)}****${m.slice(-2)}`);
}

export function redactString(value: string): string {
  return maskPhone(value.replace(EMAIL_RE, "$1***@$2").replace(BEARER_RE, "$1[REDACTED]").replace(JWT_RE, "[REDACTED_JWT]"));
}

/** Deep copy with secrets removed, phones/emails masked and coordinates reduced to ~1 km (2 dp). */
export function redact(value: unknown, depth = 0): unknown {
  if (depth > 8) return "[TRUNCATED]";
  if (typeof value === "string") return redactString(value);
  if (value === null || typeof value !== "object") return value;
  if (value instanceof Error) return { name: value.name, message: redactString(value.message), stack: value.stack && redactString(value.stack) };
  if (Array.isArray(value)) return value.map((v) => redact(v, depth + 1));
  const out: Record<string, unknown> = {};
  for (const [key, v] of Object.entries(value as Record<string, unknown>)) {
    if (SECRET_KEY.test(key)) out[key] = v == null ? v : "[REDACTED]";
    else if (COORD_KEY.test(key) && typeof v === "number") out[key] = Math.round(v * 100) / 100;
    else if (COORD_KEY.test(key) && typeof v === "string" && v.trim() !== "" && !Number.isNaN(Number(v))) out[key] = String(Math.round(Number(v) * 100) / 100);
    else if ((PHONE_KEY.test(key) || EMAIL_KEY.test(key)) && typeof v === "string") out[key] = EMAIL_KEY.test(key) ? redactString(v) : maskPhone(v) === v ? "[REDACTED]" : maskPhone(v);
    else out[key] = redact(v, depth + 1);
  }
  return out;
}
