import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ApiError } from "@/lib/api/api-client";
import { orderApi } from "@/lib/api/order.api";
import { paymentApi } from "@/lib/api/payment.api";
import { PackageRequestScreen } from "./package-request-screen";

const harness = vi.hoisted(() => ({ push: vi.fn() }));

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: harness.push }) }));
vi.mock("@/features/session/session-provider", () => ({
  useSession: () => ({ user: { fullName: "Amina Yusuf", phone: "08031234567" } }),
}));
vi.mock("@/components/maps/interactive-campus-map", () => ({ InteractiveCampusMap: () => null }));
vi.mock("@/components/layout/buyer-page", () => ({
  BuyerPage: ({ children }: { children: React.ReactNode }) => <main>{children}</main>,
}));

const quote = {
  quoteId: "q1",
  expiresAt: new Date(Date.now() + 600_000).toISOString(),
  lines: [],
  subtotalKobo: 0,
  deliveryFeeKobo: 120_000,
  serviceFeeKobo: 15_000,
  urgencyFeeKobo: 0,
  vatKobo: 10_125,
  tipKobo: 0,
  totalKobo: 145_125,
  currency: "NGN",
};

async function fillAndReview(user: ReturnType<typeof userEvent.setup>) {
  fireEvent.change(screen.getByRole("textbox", { name: "Package description" }), { target: { value: "Sealed notes" } });
  fireEvent.change(screen.getByRole("combobox", { name: "Pickup landmark" }), { target: { value: "Suleiman Hall" } });
  fireEvent.change(screen.getByRole("combobox", { name: "Drop-off landmark" }), { target: { value: "Faculty of Science" } });
  fireEvent.change(screen.getByRole("textbox", { name: "Recipient name" }), { target: { value: "Tunde Bello" } });
  fireEvent.change(screen.getByRole("textbox", { name: "Recipient phone" }), { target: { value: "08035550199" } });
  await user.click(screen.getByRole("checkbox", { name: /package is sealed, accurately described/i }));
  await user.click(screen.getByRole("button", { name: "Review and get price" }));
}

describe("PackageRequestScreen", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    harness.push.mockClear();
  });

  it("asks the buyer to pick an unknown landmark instead of defaulting", async () => {
    render(<PackageRequestScreen />);
    fireEvent.change(screen.getByRole("combobox", { name: "Pickup landmark" }), { target: { value: "behind the tree" } });
    expect(screen.getByText(/don’t recognise that landmark/i)).toBeInTheDocument();
  });

  it("shows the server price and pays through Paystack with an idempotency key", async () => {
    const user = userEvent.setup();
    const getQuote = vi.spyOn(orderApi, "getOrderQuote").mockResolvedValue(quote);
    const create = vi.spyOn(orderApi, "createOrder").mockResolvedValue({ id: "o1", status: "AWAITING_PAYMENT" } as never);
    const init = vi.spyOn(paymentApi, "initializePayment").mockResolvedValue({
      authorizationUrl: "https://checkout.paystack.com/x",
      reference: "r",
      accessCode: "a",
      amountKobo: 145_125,
      currency: "NGN",
    });
    const assign = vi.fn();
    vi.stubGlobal("location", { ...window.location, assign });
    render(<PackageRequestScreen />);
    await fillAndReview(user);

    await waitFor(() => expect(screen.getByText("₦1,451.25")).toBeInTheDocument());
    expect(getQuote.mock.calls[0][0]).toMatchObject({ serviceType: "SEND_PACKAGE", dropoff: { landmark: "Faculty of Science" } });
    expect(JSON.stringify(getQuote.mock.calls[0][0])).not.toMatch(/Kobo":\s*[1-9]/); // no client prices besides tip 0

    await user.click(screen.getByRole("button", { name: "Submit and pay" }));
    await waitFor(() => expect(assign).toHaveBeenCalledWith("https://checkout.paystack.com/x"));
    expect(create).toHaveBeenCalledWith({ quoteId: "q1" }, expect.stringMatching(/^[0-9a-f-]{36}$/));
    expect(init).toHaveBeenCalledWith("o1", "/orders/o1");
    vi.unstubAllGlobals();
  });

  it("shows the error and reuses the same idempotency key on retry", async () => {
    const user = userEvent.setup();
    vi.spyOn(orderApi, "getOrderQuote").mockResolvedValue(quote);
    const create = vi
      .spyOn(orderApi, "createOrder")
      .mockRejectedValueOnce(new ApiError(503, "UNAVAILABLE", "down"))
      .mockResolvedValueOnce({ id: "o2", status: "AWAITING_VENDOR_CONFIRMATION" } as never);
    render(<PackageRequestScreen />);
    await fillAndReview(user);
    await waitFor(() => expect(screen.getByRole("button", { name: "Submit and pay" })).toBeEnabled());

    await user.click(screen.getByRole("button", { name: "Submit and pay" }));
    expect(await screen.findByRole("alert")).toHaveTextContent(/couldn’t submit/i);
    expect(harness.push).not.toHaveBeenCalled();

    await user.click(screen.getByRole("button", { name: "Retry" }));
    await waitFor(() => expect(harness.push).toHaveBeenCalledWith("/orders/o2"));
    expect(create.mock.calls[0][1]).toBe(create.mock.calls[1][1]);
  });
});
