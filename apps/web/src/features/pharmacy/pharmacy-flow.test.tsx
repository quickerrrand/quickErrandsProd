import { cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { initialBuyerDemoState } from "@/lib/buyer/fixtures";
import type { CartItem } from "@/lib/buyer/types";
import { CheckoutScreen } from "@/features/commerce/checkout-screen";
import { pharmacies } from "./catalog";
import { PharmacyDirectory } from "./pharmacy-directory";
import { PharmacyStorefront } from "./pharmacy-storefront";

const testHarness = vi.hoisted(() => ({
  buyer: null as null | Record<string, unknown>,
  addCartItem: vi.fn(),
  createOrder: vi.fn(() => "QE-PHARMACY"),
  push: vi.fn(),
}));

vi.mock("next/image", () => ({
  default: (props: Record<string, unknown>) => {
    const imageProps = { ...props };
    delete imageProps.fill;
    delete imageProps.priority;
    return (
      // The native image preserves accessible names without Next's image runtime.
      // eslint-disable-next-line @next/next/no-img-element
      <img alt="" {...imageProps} />
    );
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
  usePathname: () => "/services/pharmacy",
  useRouter: () => ({ push: testHarness.push }),
}));

vi.mock("@/components/layout/buyer-page", () => ({
  BuyerPage: ({
    title,
    description,
    children,
  }: {
    title: string;
    description?: string;
    children: React.ReactNode;
  }) => (
    <main>
      <h1>{title}</h1>
      {description && <p>{description}</p>}
      {children}
    </main>
  ),
}));

vi.mock("@/features/buyer-state/buyer-demo-provider", () => ({
  useBuyerDemo: () => testHarness.buyer,
}));

function setBuyer(cart: CartItem[] = []) {
  testHarness.buyer = {
    state: { ...initialBuyerDemoState, cart },
    cartCount: cart.reduce((total, item) => total + item.quantity, 0),
    cartSubtotalMinor: cart.reduce(
      (total, item) => total + item.unitPriceMinor * item.quantity,
      0,
    ),
    addCartItem: testHarness.addCartItem,
    addPlace: vi.fn(),
    updatePlace: vi.fn(),
    createOrder: testHarness.createOrder,
  };
}

function pharmacyCartItem(overrides: Partial<CartItem> = {}): CartItem {
  return {
    id: "wellcare-campus-pharmacy-paracetamol-500",
    productId: "paracetamol-500",
    vendorId: "wellcare-campus-pharmacy",
    vendorName: "WellCare Campus Pharmacy",
    name: "Paracetamol 500 mg",
    image: "/images/pharmacy/paracetamol.svg",
    unitPriceMinor: 80_000,
    quantity: 1,
    options: [],
    service: "pharmacy",
    regulated: false,
    deliveryEligible: true,
    ...overrides,
  };
}

beforeEach(() => {
  testHarness.addCartItem.mockReset();
  testHarness.createOrder.mockClear();
  testHarness.push.mockReset();
  setBuyer();
});

afterEach(cleanup);

describe("pharmacy directory", () => {
  it("shows verified pharmacy availability and location, then searches and filters the results", async () => {
    const user = userEvent.setup();
    render(<PharmacyDirectory />);

    expect(screen.getAllByText("Verified pharmacy")).toHaveLength(3);
    expect(screen.getByText(/North Gate · 0.7 km away/)).toBeInTheDocument();
    expect(
      screen.getByRole("link", { name: /Unity Care Pharmacy/ }),
    ).toHaveTextContent("Closed");

    await user.type(
      screen.getByRole("textbox", { name: "Search pharmacies or products" }),
      "Green Cross",
    );
    expect(
      screen.getByRole("link", { name: /Green Cross Health/ }),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole("link", { name: /WellCare Campus Pharmacy/ }),
    ).not.toBeInTheDocument();

    await user.clear(
      screen.getByRole("textbox", { name: "Search pharmacies or products" }),
    );
    await user.selectOptions(
      screen.getByRole("combobox", { name: "Filter by location" }),
      "Main Campus",
    );
    expect(
      screen.getByRole("link", { name: /Unity Care Pharmacy/ }),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole("link", { name: /WellCare Campus Pharmacy/ }),
    ).not.toBeInTheDocument();

    await user.selectOptions(
      screen.getByRole("combobox", { name: "Filter by location" }),
      "All locations",
    );
    await user.click(screen.getByRole("button", { name: "Open" }));
    expect(
      screen.queryByRole("link", { name: /Unity Care Pharmacy/ }),
    ).not.toBeInTheDocument();
    expect(screen.getAllByText("Verified pharmacy")).toHaveLength(2);
  });
});

describe("pharmacy storefront", () => {
  it("lists the required categories, prices and stock states", () => {
    render(<PharmacyStorefront pharmacy={pharmacies[0]} />);

    for (const category of [
      "Permitted OTC medicines",
      "Personal care",
      "First aid",
      "Wellness",
    ]) {
      expect(
        screen.getByRole("heading", { name: category }),
      ).toBeInTheDocument();
    }
    expect(screen.getByText("₦800")).toBeInTheDocument();
    expect(screen.getAllByText("In stock").length).toBeGreaterThan(0);
    expect(screen.getAllByText("Unavailable").length).toBeGreaterThan(0);
    expect(screen.getByText("Restricted")).toBeInTheDocument();
  });

  it("adds a permitted item through the shared cart contract with pharmacy restrictions", async () => {
    const user = userEvent.setup();
    render(<PharmacyStorefront pharmacy={pharmacies[0]} />);
    const product = screen
      .getByRole("heading", { name: "Paracetamol 500 mg" })
      .closest("article");

    await user.click(within(product!).getByRole("button", { name: "Add" }));

    expect(testHarness.addCartItem).toHaveBeenCalledWith(
      expect.objectContaining({
        productId: "paracetamol-500",
        service: "pharmacy",
        regulated: false,
        deliveryEligible: true,
      }),
    );
    expect(screen.getByRole("status")).toHaveTextContent(
      "added to cart with eligible runner delivery",
    );
  });

  it("does not expose an ordering action for regulated medicine", () => {
    render(<PharmacyStorefront pharmacy={pharmacies[0]} />);
    const product = screen
      .getByRole("heading", { name: "Prescription medicine" })
      .closest("article");
    const disabledAction = within(product!).getByRole("button", {
      name: "Ordering disabled",
    });

    expect(disabledAction).toBeDisabled();
    expect(
      within(product!).queryByRole("button", { name: "Add" }),
    ).not.toBeInTheDocument();
    expect(within(product!).getByText("Not for sale")).toBeInTheDocument();
  });

  it("opens Ask Pharmacy and submits inquiry to the pharmacy", async () => {
    const user = userEvent.setup();
    render(<PharmacyStorefront pharmacy={pharmacies[0]} />);

    await user.click(screen.getByRole("button", { name: "Ask Pharmacy" }));
    await user.type(
      screen.getByRole("textbox", { name: /Question for WellCare/ }),
      "Is the first aid kit in stock?",
    );
    await user.click(screen.getByRole("button", { name: "Send" }));

    expect(
      screen.getByText(/Is the first aid kit in stock/),
    ).toBeInTheDocument();
    expect(screen.getByText(/Message delivered to WellCare/)).toBeInTheDocument();
  });

  it("keeps prescription selection local and leaves regulated ordering disabled", async () => {
    const user = userEvent.setup();
    render(<PharmacyStorefront pharmacy={pharmacies[0]} />);
    const prescription = new File(["preview"], "prescription.pdf", {
      type: "application/pdf",
    });

    await user.upload(
      screen.getByLabelText("Choose prescription"),
      prescription,
    );
    expect(
      screen.getByText("Selected locally: prescription.pdf"),
    ).toBeInTheDocument();
    await user.click(
      screen.getByRole("button", { name: "Prepare for review" }),
    );

    expect(
      screen.getByText(/Ready for future pharmacist review/),
    ).toHaveTextContent("No data was sent and ordering remains disabled");
    expect(
      screen.getByRole("button", { name: "Ordering disabled" }),
    ).toBeDisabled();
    expect(testHarness.addCartItem).not.toHaveBeenCalled();
  });
});

describe("pharmacy checkout fulfillment", () => {
  it("hides delivery for an ineligible product while preserving pickup", () => {
    setBuyer([pharmacyCartItem({ deliveryEligible: false })]);
    render(<CheckoutScreen />);

    expect(
      screen.queryByRole("radio", { name: /Delivery/ }),
    ).not.toBeInTheDocument();
    expect(screen.getByRole("radio", { name: /Pickup/ })).toBeInTheDocument();
    expect(screen.getByText(/Pickup remains available/)).toBeInTheDocument();
  });

  it("shows delivery only while both the product and assigned runner are eligible", async () => {
    const user = userEvent.setup();
    setBuyer([pharmacyCartItem()]);
    render(<CheckoutScreen />);

    expect(screen.getByRole("radio", { name: /Delivery/ })).toBeInTheDocument();
    expect(screen.getByRole("radio", { name: /Pickup/ })).toBeInTheDocument();

    await user.click(screen.getByRole("radio", { name: /Choose my runner/ }));
    expect(
      screen.queryByRole("radio", { name: /Delivery/ }),
    ).not.toBeInTheDocument();
    expect(screen.getByRole("radio", { name: /Pickup/ })).toBeInTheDocument();
    expect(
      screen.getByText(/No eligible runner capacity is available/),
    ).toBeInTheDocument();
  });

  it("persists a pickup fulfillment snapshot through the shared order flow", async () => {
    const user = userEvent.setup();
    setBuyer([pharmacyCartItem()]);
    render(<CheckoutScreen />);

    await user.click(screen.getByRole("radio", { name: /Pickup/ }));
    await user.click(
      screen.getByRole("button", { name: "Submit order request" }),
    );

    expect(testHarness.createOrder).toHaveBeenCalledWith(
      expect.objectContaining({
        service: "pharmacy",
        fulfillment: "pickup",
        deliveryAddress: undefined,
        runnerPreference: undefined,
        items: [
          expect.objectContaining({
            name: "Paracetamol 500 mg",
            quantity: 1,
            unitPriceMinor: 80_000,
          }),
        ],
      }),
      true,
    );
  });
});
