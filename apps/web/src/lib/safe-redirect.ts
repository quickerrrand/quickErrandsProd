/**
 * Returns `target` only when it is a same-origin relative path ("/orders?x=1").
 * Rejects absolute URLs, protocol-relative ("//evil"), backslash tricks ("/\\evil") and control characters.
 */
export function safeRedirect(target: string | null | undefined, fallback = "/home"): string {
  if (!target || !target.startsWith("/")) return fallback;
  if (target.startsWith("//") || target.startsWith("/\\")) return fallback;
  if (/[\u0000-\u001f\\]/.test(target)) return fallback;
  try {
    const base = "http://same-origin.invalid";
    const url = new URL(target, base);
    if (url.origin !== base) return fallback;
    return `${url.pathname}${url.search}${url.hash}`;
  } catch {
    return fallback;
  }
}
