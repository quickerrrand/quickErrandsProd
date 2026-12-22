import { render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { orderApi } from "@/lib/api/order.api";
import { axeViolations } from "@/test/axe";
import { OrderDetailScreen } from "./order-detail-screen";

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), replace: vi.fn() }) }));
vi.mock("@/components/layout/buyer-page", () => ({
  BuyerPage: ({ title, children }: { title: string; children: React.ReactNode }) => <main><h1>{title}</h1>{children}</main>,
}));
vi.mock("@/lib/api/tracking-socket", () => ({ subscribeToOrderTracking: () => () => undefined, emitRunnerLocation: vi.fn() }));
vi.mock("@/features/buyer-state/buyer-demo-provider", () => ({
  useBuyerDemo: () => ({ state: { orders: [], cart: [] }, cancelOrder: vi.fn(), approveOrderPrice: vi.fn() }),
}));

beforeEach(() => vi.restoreAllMocks());

describe("order tracking accessibility", () => {
  it("an in-delivery order with an assigned runner has no axe violations and shows the runner photo", async () => {
    vi.spyOn(orderApi, "getOrder").mockResolvedValue({
      id: "o1",
      orderNumber: "QE-1",
      buyerId: "u1",
      vendorId: "v1",
      serviceType: "FOOD_AND_DRINKS",
      checkoutMode: "EXPRESS",
      status: "IN_TRANSIT",
      fulfillmentMode: "DELIVERY",
      campusId: "c1",
      pickupAddressText: "Mama T",
      dropoffAddressText: "Suleiman Hall",
      subtotalKobo: 200000,
      deliveryFeeKobo: 30000,
      serviceFeeKobo: 10000,
      packagingFeeKobo: 0,
      tipKobo: 0,
      totalKobo: 240000,
      currency: "NGN",
      lineSnapshots: [{ id: "l1", name: "Rice combo", quantity: 1, unitPriceKobo: 200000, totalPriceKobo: 200000, optionsSnapshot: [{ name: "Chicken", priceDeltaKobo: 50000 }] }],
      vendor: { id: "v1", name: "Mama T" },
      runner: { id: "r1", name: "Musa I.", status: "ACCEPTED", avatarUrl: "https://cdn.example.test/a.jpg" },
      createdAt: "2026-12-22T10:00:00Z",
      updatedAt: "2026-12-22T10:10:00Z",
    } as never);
    const { container } = render(<OrderDetailScreen id="o1" />);
    expect(await screen.findByAltText("Photo of Musa I.")).toBeInTheDocument();
    expect(await axeViolations(container)).toEqual([]);
  });
});
