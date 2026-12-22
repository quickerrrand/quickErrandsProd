import { render, screen, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { servicesApi } from "@/lib/api/services.api";
import { GatedServicePage } from "./gated-service-page";

vi.mock("@/components/layout/buyer-page", () => ({
  BuyerPage: ({ children }: { children: React.ReactNode }) => <main>{children}</main>,
}));

describe("Gas refill page", () => {
  it("shows Not available yet with no order path when the server disables gas", async () => {
    vi.spyOn(servicesApi, "availability").mockResolvedValue([{ serviceType: "COOKING_GAS", enabled: false }]);
    render(<GatedServicePage service="gas" />);
    await waitFor(() => expect(screen.getByRole("heading", { name: "Not available yet" })).toBeTruthy());
    expect(screen.queryByRole("button", { name: /add to cart|checkout|order/i })).toBeNull();
    expect(screen.queryByText(/certified|verified depository|50 ?kg/i)).toBeNull();
  });

  it("fails closed when availability cannot be loaded", async () => {
    vi.spyOn(servicesApi, "availability").mockRejectedValue(new Error("offline"));
    render(<GatedServicePage service="gas" />);
    await waitFor(() => expect(screen.getByRole("heading", { name: "Not available yet" })).toBeTruthy());
  });
});
