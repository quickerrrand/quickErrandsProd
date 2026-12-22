import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { orderApi } from "@/lib/api/order.api";
import { axeViolations } from "@/test/axe";
import { CheckoutScreen } from "./checkout-screen";
import { Storefront } from "./storefront";

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }) }));
vi.mock("@/components/layout/buyer-page", () => ({
  BuyerPage: ({ title, children }: { title: string; children: React.ReactNode }) => <main><h1>{title}</h1>{children}</main>,
}));
vi.mock("@/components/maps/location-picker", () => ({ LocationPicker: () => <p>picker</p> }));
vi.mock("@/hooks/use-saved-addresses", () => ({
  useSavedAddresses: () => ({
    addresses: [{ id: "a1", label: "Hostel", addressText: "Room 4", landmark: "Suleiman Hall", latitude: 1, longitude: 1, isDefault: true }],
    defaultAddress: { id: "a1" },
    error: null,
    reload: vi.fn(),
  }),
}));
const addCartItem = vi.fn();
vi.mock("@/features/buyer-state/buyer-demo-provider", () => ({
  useBuyerDemo: () => ({
    state: { cart: [{ id: "c1", productId: "i1", vendorId: "v1", vendorName: "Mama T", name: "Rice combo", image: "", unitPriceMinor: 200000, quantity: 1, options: ["Chicken"], optionIds: ["o1"], service: "food" }] },
    dispatch: vi.fn(),
    addCartItem,
    setCartQuantity: vi.fn(),
    cartSubtotalMinor: 200000,
    cartCount: 1,
  }),
}));

beforeEach(() => {
  vi.restoreAllMocks();
  addCartItem.mockClear();
  // jsdom has no <dialog> modal support.
  HTMLDialogElement.prototype.showModal = function () {
    this.setAttribute("open", "");
  };
  HTMLDialogElement.prototype.close = function () {
    this.removeAttribute("open");
  };
});

describe("checkout accessibility", () => {
  it("has no axe violations with a priced quote, and the quote shows option lines", async () => {
    vi.spyOn(orderApi, "getOrderQuote").mockResolvedValue({
      quoteId: "q1",
      expiresAt: new Date(Date.now() + 600_000).toISOString(),
      lines: [{ catalogItemId: "i1", name: "Rice combo", quantity: 1, unitPriceKobo: 200000, totalPriceKobo: 200000, options: [{ id: "o1", name: "Chicken", priceDeltaKobo: 50000 }] }],
      subtotalKobo: 200000,
      packagingFeeKobo: 10000,
      deliveryFeeKobo: 30000,
      serviceFeeKobo: 10000,
      urgencyFeeKobo: 0,
      vatKobo: 0,
      tipKobo: 0,
      totalKobo: 250000,
      currency: "NGN",
    });
    const { container } = render(<CheckoutScreen />);
    expect(await screen.findByText(/Chicken \+₦500/)).toBeInTheDocument();
    expect(screen.getByText("Packaging")).toBeInTheDocument();
    expect(await axeViolations(container)).toEqual([]);
  });

  it("is operable by keyboard: tip buttons and timing radios are reachable and toggle", async () => {
    vi.spyOn(orderApi, "getOrderQuote").mockReturnValue(new Promise(() => undefined));
    const user = userEvent.setup();
    render(<CheckoutScreen />);
    const tip = screen.getByRole("button", { name: "₦200" });
    tip.focus();
    await user.keyboard("{Enter}");
    expect(tip).toHaveAttribute("aria-pressed", "true");
    screen.getByRole("radio", { name: "Schedule a window" }).focus();
    await user.keyboard(" ");
    expect(screen.getByLabelText("Date")).toBeInTheDocument();
  });
});

describe("storefront item options", () => {
  const vendor = {
    id: "v1",
    slug: "mama-t",
    kind: "food" as const,
    name: "Mama T",
    category: "Food & Drinks",
    image: "",
    status: "Open" as const,
    description: "Rice and stew",
    products: [
      {
        id: "i1",
        name: "Rice combo",
        description: "",
        category: "Meals",
        image: "",
        priceMinor: 150000,
        optionGroups: [
          { id: "g1", name: "Protein", min: 1, max: 1, options: [{ id: "o1", name: "Chicken", priceMinor: 50000 }, { id: "o2", name: "Beef", priceMinor: 0 }] },
          { id: "g2", name: "Extras", min: 0, max: 2, options: [{ id: "o3", name: "Plantain", priceMinor: 30000 }, { id: "o4", name: "Egg", priceMinor: 20000 }, { id: "o5", name: "Coleslaw", priceMinor: 10000 }] },
        ],
      },
    ],
  };

  it("renders every group with its rules, blocks invalid picks, and sends optionIds", async () => {
    const user = userEvent.setup();
    const { container } = render(<Storefront vendor={vendor} />);
    await user.click(screen.getByRole("button", { name: "Add Rice combo" }));
    expect(screen.getByRole("group", { name: /Protein Required · choose 1/ })).toBeInTheDocument();
    expect(screen.getByRole("group", { name: /Extras Optional · choose up to 2/ })).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: /Add to cart/ }));
    expect(screen.getByRole("alert")).toHaveTextContent("Choose an option for Protein.");
    expect(addCartItem).not.toHaveBeenCalled();
    expect(screen.getByRole("group", { name: /Protein/ })).toHaveFocus();

    await user.click(screen.getByRole("radio", { name: /Chicken/ }));
    await user.click(screen.getByRole("checkbox", { name: /Plantain/ }));
    await user.click(screen.getByRole("checkbox", { name: /Egg/ }));
    expect(screen.getByRole("checkbox", { name: /Coleslaw/ })).toBeDisabled();
    expect(await axeViolations(container)).toEqual([]);
    await user.click(screen.getByRole("button", { name: /Add to cart · ₦2,500/ }));
    await waitFor(() => expect(addCartItem).toHaveBeenCalled());
    expect(addCartItem.mock.calls[0][0]).toMatchObject({ optionIds: ["o1", "o3", "o4"], unitPriceMinor: 250000, options: ["Chicken", "Plantain", "Egg"] });
  });
});
