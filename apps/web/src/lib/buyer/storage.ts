import type { CartItem } from "./types";

const PREFIXES = ["quickerrand", "qe-"];

/** Removes every QuickErrand key from browser storage (legacy demo state, chats, inquiries, avatars, ID images). */
export function wipeBuyerStorage(): void {
  if (typeof window === "undefined") return;
  for (const store of [window.localStorage, window.sessionStorage]) {
    const keys = Array.from({ length: store.length }, (_, index) => store.key(index)).filter(
      (key): key is string => !!key && PREFIXES.some((prefix) => key.startsWith(prefix)),
    );
    keys.forEach((key) => store.removeItem(key));
  }
}

/** Removes keys written by older builds that persisted profile PII, chats and ID images. */
export function purgeLegacyBuyerStorage(): void {
  if (typeof window === "undefined") return;
  const legacy = ["quickerrand-buyer-demo-v1", "quickerrand_shared_inquiries"];
  for (let index = window.localStorage.length - 1; index >= 0; index -= 1) {
    const key = window.localStorage.key(index);
    if (key && (legacy.includes(key) || key.startsWith("quickerrand_order_chat_"))) {
      window.localStorage.removeItem(key);
    }
  }
}

// Only the cart is persisted, scoped to the signed-in account; it holds no personal data.
const cartKey = (userId: string) => `quickerrand-cart-v2:${userId}`;

export function loadCart(userId: string): CartItem[] {
  try {
    const parsed: unknown = JSON.parse(window.localStorage.getItem(cartKey(userId)) ?? "[]");
    return Array.isArray(parsed) ? (parsed as CartItem[]) : [];
  } catch {
    return [];
  }
}

export function saveCart(userId: string, cart: CartItem[]): void {
  window.localStorage.setItem(cartKey(userId), JSON.stringify(cart));
}
