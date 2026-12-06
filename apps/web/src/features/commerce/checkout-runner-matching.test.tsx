import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { initialBuyerDemoState } from "@/lib/buyer/fixtures";
import type { CartItem } from "@/lib/buyer/types";
import { CheckoutScreen } from "@/features/commerce/checkout-screen";

const testHarness = vi.hoisted(() => ({
  buyer: null as null | Record<string, unknown>,
  createOrder: vi.fn(() => "QE-ORDER-123"),
  push: vi.fn(),
}));

vi.mock("next/image", () => ({
  default: (props: Record<string, unknown>) => {
    const imageProps = { ...props };
    delete imageProps.fill;
    delete imageProps.priority;
    // eslint-disable-next-line @next/next/no-img-element
    return <img alt="" {...imageProps} />;
  },
}));

vi.mock("next/link", () => ({
  default: ({
    href,
    children,
    ...props
  }: React.AnchorHTMLAttributes<HTMLAnchorElement> & { href: string }) => (
    <a href={href} {...props}>
      {children}
    </a>
  ),
}));

vi.mock("next/navigation", () => ({
  usePathname: () => "/checkout",
  useRouter: () => ({ push: testHarness.push }),
}));

vi.mock("@/components/layout/buyer-page", () => ({
  BuyerPage: ({
    title,
    children,
  }: {
    title: string;
    children: React.ReactNode;
  }) => (
    <main>
      <h1>{title}</h1>
      {children}
    </main>
  ),
}));

vi.mock("@/features/buyer-state/buyer-demo-provider", () => ({
  useBuyerDemo: () => testHarness.buyer,
}));

function setBuyer(cart: CartItem[] = []) {
  testHarness.buyer = {
    state: {
      ...initialBuyerDemoState,
      cart,
      profile: {
        ...initialBuyerDemoState.profile,
        phone: "08012345678",
        places: [
          {
            id: "place-1",
            label: "Hostel Room",
            address: "Danfodio Hall, Samaru",
            landmark: "Block B",
            instructions: "Call when downstairs",
            isDefault: true,
          },
        ],
      },
    },
    cartCount: cart.reduce((total, item) => total + item.quantity, 0),
    cartSubtotalMinor: cart.reduce(
      (total, item) => total + item.unitPriceMinor * item.quantity,
      0,
    ),
    createOrder: testHarness.createOrder,
    addPlace: vi.fn(),
    updatePlace: vi.fn(),
  };
}

describe("Checkout Runner Matching & Prepared Meals Capacity Fallback", () => {
  const preparedMealCart: CartItem[] = [
    {
      id: "jollof-1",
      productId: "jollof",
      vendorId: "mamat",
      vendorName: "MamaT Kitchen",
      name: "Smoky Jollof Rice",
      image: "/images/catalog/mamat-jollof.webp",
      unitPriceMinor: 250_000,
      quantity: 1,
      options: ["Fried Fish"],
      service: "food",
    },
  ];

  beforeEach(() => {
    vi.clearAllMocks();
    setBuyer(preparedMealCart);
  });

  afterEach(() => {
    cleanup();
  });

  it("shows Delivery as available with active runners by default", () => {
    render(<CheckoutScreen />);

    expect(screen.getByRole("radio", { name: /delivery/i })).toBeInTheDocument();
    expect(screen.getByText("Available")).toBeInTheDocument();
  });

  it("updates capacity indicator and displays alert when runners are simulated offline", async () => {
    const user = userEvent.setup();
    render(<CheckoutScreen />);

    // Click simulation button to set runners offline
    const simulateButton = screen.getByRole("button", {
      name: /simulate 0 runners active/i,
    });
    await user.click(simulateButton);

    // Banner and badge appear
    expect(screen.getByText("No runners active")).toBeInTheDocument();
    expect(
      screen.getByText(
        "No eligible runner capacity is available. Pickup is the only option for this request.",
      ),
    ).toBeInTheDocument();
  });

  it("opens the No Delivery Runners Available modal when attempting delivery without runner capacity", async () => {
    const user = userEvent.setup();
    render(<CheckoutScreen />);

    // Simulate 0 runners
    await user.click(
      screen.getByRole("button", { name: /simulate 0 runners active/i }),
    );

    // Attempt to submit delivery order
    const submitBtn = screen.getByRole("button", { name: /submit order request/i });
    await user.click(submitBtn);

    // Modal pops up
    expect(
      screen.getByRole("heading", { name: "No Delivery Runners Available" }),
    ).toBeInTheDocument();
    expect(
      screen.getAllByText(
        "No eligible runner capacity is available. Pickup is the only option for this request.",
      ).length,
    ).toBeGreaterThan(0);

    // User clicks "Switch to Pickup" in modal
    const switchBtn = screen.getByRole("button", { name: "Switch to Pickup" });
    await user.click(switchBtn);

    // Modal closes and switch notification is shown
    expect(
      screen.queryByRole("heading", { name: "No Delivery Runners Available" }),
    ).not.toBeInTheDocument();
    expect(
      screen.getByText(
        "Fulfillment switched to Pickup. Delivery fee has been removed.",
      ),
    ).toBeInTheDocument();

    // Pickup option is now selected
    const pickupRadio = screen.getByRole("radio", { name: /pickup/i });
    expect(pickupRadio).toBeChecked();
  });

  it("shows matched runner details and allows buyer to proceed or cancel", async () => {
    const user = userEvent.setup();
    render(<CheckoutScreen />);

    const submitBtn = screen.getByRole("button", { name: /pay/i });
    await user.click(submitBtn);

    // 1. Initial scanning radar appears
    expect(
      screen.getByRole("heading", { name: /matching an available runner…/i }),
    ).toBeInTheDocument();

    // 2. Runner Preview Card appears with runner name, vehicle, and location
    await waitFor(
      () => {
        expect(
          screen.getByRole("heading", { name: /runner available!/i }),
        ).toBeInTheDocument();
      },
      { timeout: 2500 },
    );

    expect(screen.getAllByText("Sulaiman A.").length).toBeGreaterThanOrEqual(1);
    expect(screen.getByText("Bicycle")).toBeInTheDocument();
    expect(screen.getByText(/~0.8 km away/i)).toBeInTheDocument();
    expect(screen.getByText(/estimated pickup:/i)).toBeInTheDocument();

    // 3. Buyer clicks "Proceed & Pay"
    const proceedBtn = screen.getByRole("button", { name: /proceed & pay/i });
    await user.click(proceedBtn);

    // 4. Order is placed and buyer is redirected to live order tracking
    await waitFor(
      () => {
        expect(testHarness.push).toHaveBeenCalledWith(
          expect.stringContaining("/orders/"),
        );
      },
      { timeout: 3000 },
    );
  });

  it("closes the matching modal and preserves cart when buyer clicks Cancel on runner card", async () => {
    const user = userEvent.setup();
    render(<CheckoutScreen />);

    const submitBtn = screen.getByRole("button", { name: /pay/i });
    await user.click(submitBtn);

    // Wait for Runner Preview Card to appear
    await waitFor(
      () => {
        expect(
          screen.getByRole("heading", { name: /runner available!/i }),
        ).toBeInTheDocument();
      },
      { timeout: 2500 },
    );

    // Buyer clicks Cancel
    const cancelBtn = screen.getByRole("button", { name: /cancel/i });
    await user.click(cancelBtn);

    // Modal is dismissed and no order was placed
    expect(
      screen.queryByRole("heading", { name: /runner available!/i }),
    ).not.toBeInTheDocument();
    expect(testHarness.push).not.toHaveBeenCalled();
  });
});
