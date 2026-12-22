import { createElement } from "react";
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("next/navigation", () => ({ usePathname: () => "/runner/dashboard", useRouter: () => ({ push: vi.fn() }) }));
vi.mock("@/components/layout/workspace-shell", () => ({
  WorkspaceShell: ({ children }: { children: React.ReactNode }) => createElement("div", null, children),
}));
vi.mock("@/lib/api/tracking-socket", () => ({ subscribeToRunnerAlerts: () => () => undefined, emitRunnerLocation: vi.fn() }));
vi.mock("@/lib/notifications/alert-sound", () => ({ playDispatchAlertChime: vi.fn() }));
vi.mock("@/lib/api/auth.api", () => ({
  authApi: { getMe: vi.fn().mockResolvedValue({ id: "a1" }), setAvatar: vi.fn(), logout: vi.fn() },
}));
vi.mock("@/lib/api/uploads.api", () => ({ uploadsApi: { upload: vi.fn() } }));
vi.mock("@/lib/api/payout.api", async (original) => ({
  ...(await original<typeof import("@/lib/api/payout.api")>()),
  payoutApi: {
    listMyPayouts: vi.fn().mockResolvedValue({ data: [{ id: "p1", amountKobo: 90000, status: "HELD", scheduledFor: "2026-12-24T09:00:00Z" }], total: 1 }),
    getMyPayoutAccount: vi.fn().mockResolvedValue(null),
    listBanks: vi.fn().mockResolvedValue([{ name: "Zenith Bank", code: "057" }, { name: "Access Bank", code: "044" }]),
    resolveAccountName: vi.fn().mockResolvedValue("AMINA YUSUF"),
    setMyPayoutAccount: vi.fn(),
  },
}));
vi.mock("@/lib/api/finance.api", () => ({ financeApi: { getRunnerLedger: vi.fn().mockResolvedValue({ currency: "NGN", balanceKobo: 150000, entries: [] }) } }));
vi.mock("@/lib/api/runner.api", () => ({
  runnerApi: {
    getMyProfile: vi.fn(),
    getMyOffers: vi.fn(),
    getMyActiveAssignments: vi.fn(),
    toggleShiftStatus: vi.fn(),
    updateLocation: vi.fn(),
    declineOffer: vi.fn(),
    claimOffer: vi.fn(),
  },
}));

import { authApi } from "@/lib/api/auth.api";
import { payoutApi } from "@/lib/api/payout.api";
import { uploadsApi } from "@/lib/api/uploads.api";
import { runnerApi, type RunnerDispatchOfferDto } from "@/lib/api/runner.api";
import { RunnerWorkspace } from "./runner-workspace";
import { toOfferView } from "./runner-offers";
import { isGasEligibleNow } from "./runner-profile";

const api = vi.mocked(runnerApi);
const approved = { id: "r1", accountId: "a1", campusId: "c1", vehicleType: "BICYCLE", isGasEligible: false, status: "APPROVED", createdAt: "", updatedAt: "" } as const;
const offer = (over: Partial<RunnerDispatchOfferDto> = {}): RunnerDispatchOfferDto => ({
  id: "o1", jobId: "j1", status: "OFFERED", estimatedEarningsKobo: 60000, pickupLandmark: "Main Gate",
  job: { id: "j1", orderId: "ord-1", status: "SEARCHING_RUNNER", order: { orderNumber: "QE-1", serviceType: "FOOD_AND_DRINKS", dropoffAddressText: "Room 4" } },
  ...over,
});

function setGeolocation(result: "grant" | "deny") {
  Object.defineProperty(navigator, "geolocation", {
    configurable: true,
    value: {
      getCurrentPosition: (ok: PositionCallback, fail: PositionErrorCallback) =>
        result === "grant" ? ok({ coords: { latitude: 11.15, longitude: 7.65, accuracy: 10 } } as GeolocationPosition) : fail({ code: 1, PERMISSION_DENIED: 1 } as GeolocationPositionError),
      watchPosition: () => 1,
      clearWatch: () => undefined,
    },
  });
}

beforeEach(() => {
  vi.clearAllMocks();
  api.getMyProfile.mockResolvedValue({ ...approved });
  api.getMyOffers.mockResolvedValue([]);
  api.getMyActiveAssignments.mockResolvedValue([]);
});
afterEach(() => cleanup());

describe("runner offer mapping", () => {
  it("uses server pay and hides offers without pay or pickup", () => {
    expect(toOfferView(offer())).toMatchObject({ payKobo: 60000, pickup: "Main Gate", orderNumber: "QE-1" });
    expect(toOfferView(offer({ estimatedEarningsKobo: undefined }))).toBeNull();
    expect(toOfferView(offer({ pickupLandmark: undefined }))).toBeNull();
    expect(toOfferView(offer({ status: "EXPIRED" }))).toBeNull();
    expect(JSON.stringify(toOfferView(offer()))).not.toContain("Room 4");
  });

  it("gas eligibility requires an unexpired approval", () => {
    const now = new Date("2026-12-22T00:00:00Z");
    expect(isGasEligibleNow({ isGasEligible: true, gasEligibilityExpiresAt: "2027-01-01T00:00:00Z" }, now)).toBe(true);
    expect(isGasEligibleNow({ isGasEligible: true, gasEligibilityExpiresAt: "2026-01-01T00:00:00Z" }, now)).toBe(false);
    expect(isGasEligibleNow({ isGasEligible: true, gasEligibilityExpiresAt: null }, now)).toBe(false);
  });
});

describe("runner workspace", () => {
  it("gates on the server approval status", async () => {
    api.getMyProfile.mockResolvedValue({ ...approved, status: "PENDING_REVIEW" });
    render(createElement(RunnerWorkspace, { view: "dashboard" }));
    expect(await screen.findByText(/awaiting verification/i)).toBeInTheDocument();
  });

  it("cannot go online when location is denied", async () => {
    setGeolocation("deny");
    const user = userEvent.setup();
    render(createElement(RunnerWorkspace, { view: "jobs" }));
    await user.click(await screen.findByRole("switch"));
    await user.click(screen.getByRole("button", { name: /Share location and go online/ }));
    expect(await screen.findByRole("alert")).toHaveTextContent(/Location permission is required/);
    expect(api.toggleShiftStatus).not.toHaveBeenCalled();
    expect(screen.getByRole("switch")).toHaveAttribute("aria-checked", "false");
  });

  it("stays offline when the server rejects going online", async () => {
    setGeolocation("grant");
    api.toggleShiftStatus.mockRejectedValue(new Error("nope"));
    const user = userEvent.setup();
    render(createElement(RunnerWorkspace, { view: "jobs" }));
    await user.click(await screen.findByRole("switch"));
    await user.click(screen.getByRole("button", { name: /Share location and go online/ }));
    expect(await screen.findByRole("alert")).toHaveTextContent(/still offline/);
    expect(screen.getByRole("switch")).toHaveAttribute("aria-checked", "false");
  });

  it("goes online, shows server offers and declines through the API", async () => {
    setGeolocation("grant");
    api.toggleShiftStatus.mockResolvedValue({ isOnline: true });
    api.updateLocation.mockResolvedValue({ success: true });
    api.getMyOffers.mockResolvedValue([offer(), offer({ id: "o2", estimatedEarningsKobo: undefined })]);
    api.declineOffer.mockResolvedValue(undefined);
    const user = userEvent.setup();
    render(createElement(RunnerWorkspace, { view: "jobs" }));
    await user.click(await screen.findByRole("switch"));
    await user.click(screen.getByRole("button", { name: /Share location and go online/ }));
    expect(await screen.findByText("Order #QE-1")).toBeInTheDocument();
    expect(screen.getAllByRole("article")).toHaveLength(1);
    await user.click(screen.getByRole("button", { name: "Decline" }));
    await waitFor(() => expect(api.declineOffer).toHaveBeenCalledWith("o1"));
    await waitFor(() => expect(screen.queryByText("Order #QE-1")).not.toBeInTheDocument());
  });

  it("shows ledger earnings and payouts, with no withdraw button while payouts are paused", async () => {
    render(createElement(RunnerWorkspace, { view: "wallet" }));
    expect(await screen.findByText("₦1,500")).toBeInTheDocument();
    expect(await screen.findByText("On hold")).toBeInTheDocument();
    expect(screen.getByText("₦900")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /cash out|withdraw/i })).not.toBeInTheDocument();
    expect(screen.getByText(/Payouts are paused until launch approval/)).toBeInTheDocument();
  });

  it("shows the bank's account name before saving the payout account", async () => {
    const user = userEvent.setup();
    const saved = { bankCode: "057", bankName: "Zenith Bank", accountLast4: "6789", accountName: "AMINA YUSUF", changedAt: new Date().toISOString() };
    vi.mocked(payoutApi.setMyPayoutAccount).mockResolvedValue(saved);
    render(createElement(RunnerWorkspace, { view: "wallet" }));
    await screen.findByRole("option", { name: "Zenith Bank" });
    await user.selectOptions(screen.getByRole("combobox", { name: "Bank" }), "057");
    await user.type(screen.getByRole("textbox", { name: /account number/i }), "0123456789");
    await user.click(screen.getByRole("button", { name: "Check account" }));
    expect(await screen.findByText("AMINA YUSUF")).toBeInTheDocument();
    expect(payoutApi.setMyPayoutAccount).not.toHaveBeenCalled();
    await user.click(screen.getByRole("button", { name: "Yes, save this account" }));
    await waitFor(() => expect(payoutApi.setMyPayoutAccount).toHaveBeenCalledWith("057", "0123456789"));
    expect(await screen.findByText(/48-hour hold after a change/)).toBeInTheDocument();
  });

  it("uploads a runner photo as an AVATAR and saves only its key", async () => {
    const user = userEvent.setup({ applyAccept: false });
    vi.mocked(uploadsApi.upload).mockResolvedValue("avatar/a1/xyz");
    vi.mocked(authApi.setAvatar).mockResolvedValue({ avatarUrl: "https://cdn.example.test/avatar/a1/xyz" });
    const { container } = render(createElement(RunnerWorkspace, { view: "profile" }));
    await screen.findByRole("button", { name: "Add photo" });
    const input = container.querySelector<HTMLInputElement>("#runner-avatar")!;
    await user.upload(input, new File(["x"], "big.gif", { type: "image/gif" }));
    expect(await screen.findByRole("alert")).toHaveTextContent(/JPG, PNG or WebP/);
    await user.upload(input, new File(["x"], "me.jpg", { type: "image/jpeg" }));
    await waitFor(() => expect(authApi.setAvatar).toHaveBeenCalledWith("avatar/a1/xyz"));
    expect(vi.mocked(uploadsApi.upload).mock.calls[0][1]).toBe("AVATAR");
    expect(await screen.findByAltText(/Photo of/)).toHaveAttribute("src", "https://cdn.example.test/avatar/a1/xyz");
  });
});
