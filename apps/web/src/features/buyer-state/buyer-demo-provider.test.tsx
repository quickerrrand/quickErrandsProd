import { act, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { SessionStatus } from "@/features/session/session-provider";
import { BuyerDemoProvider, useBuyerDemo } from "./buyer-demo-provider";

const session: { status: SessionStatus; user: { id: string } | null } = { status: "booting", user: null };
vi.mock("@/features/session/session-provider", () => ({ useOptionalSession: () => session }));

const item = {
  id: "line-1",
  productId: "p1",
  vendorId: "v1",
  vendorName: "Vendor",
  name: "Rice",
  image: "",
  unitPriceMinor: 100,
  quantity: 1,
  options: [],
};

function Probe() {
  const { cartCount, addCartItem } = useBuyerDemo();
  return (
    <button type="button" onClick={() => addCartItem(item)}>
      cart:{cartCount}
    </button>
  );
}

describe("BuyerDemoProvider storage", () => {
  beforeEach(() => {
    localStorage.clear();
    session.status = "booting";
    session.user = null;
  });

  it("persists only the cart under the user id and wipes everything on sign-out", () => {
    localStorage.setItem("quickerrand-buyer-demo-v1", JSON.stringify({ profile: { phone: "+234" } }));
    localStorage.setItem("quickerrand_order_chat_1", "[]");
    session.status = "authenticated";
    session.user = { id: "u1" };
    const { rerender } = render(<BuyerDemoProvider><Probe /></BuyerDemoProvider>);
    expect(localStorage.getItem("quickerrand-buyer-demo-v1")).toBeNull();
    expect(localStorage.getItem("quickerrand_order_chat_1")).toBeNull();

    act(() => screen.getByRole("button").click());
    expect(JSON.parse(localStorage.getItem("quickerrand-cart-v2:u1") ?? "[]")).toHaveLength(1);

    session.status = "guest";
    session.user = null;
    rerender(<BuyerDemoProvider><Probe /></BuyerDemoProvider>);
    expect(screen.getByRole("button").textContent).toBe("cart:0");
    expect(Object.keys({ ...localStorage }).filter((key) => key.startsWith("quickerrand"))).toEqual([]);
  });

  it("does not show one user's cart to the next user", () => {
    localStorage.setItem("quickerrand-cart-v2:u1", JSON.stringify([item]));
    session.status = "authenticated";
    session.user = { id: "u2" };
    render(<BuyerDemoProvider><Probe /></BuyerDemoProvider>);
    expect(screen.getByRole("button").textContent).toBe("cart:0");
  });
});
