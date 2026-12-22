/**
 * Normalises a Nigerian mobile number to E.164 (+234XXXXXXXXXX).
 * Accepts 0803..., 803..., 234803..., +234 803 ... ; returns null when it is not a valid NG mobile number.
 */
export function normalizeNigerianPhone(input: string): string | null {
  const digits = (input || "").replace(/[\s()-]/g, "").replace(/^\+/, "");
  if (!/^\d+$/.test(digits)) return null;
  let national: string;
  if (digits.startsWith("234") && digits.length === 13) national = digits.slice(3);
  else if (digits.startsWith("0") && digits.length === 11) national = digits.slice(1);
  else if (digits.length === 10) national = digits;
  else return null;
  return /^[789][01]\d{8}$/.test(national) ? `+234${national}` : null;
}
