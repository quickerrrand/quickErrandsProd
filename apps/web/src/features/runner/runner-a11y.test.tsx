import { createElement } from "react";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { axeViolations } from "@/test/axe";

vi.mock("next/navigation", () => ({ usePathname: () => "/runner/jobs", useRouter: () => ({ push: vi.fn() }) }));
vi.mock("@/components/layout/workspace-shell", () => ({
  WorkspaceShell: ({ children }: { children: React.ReactNode }) => createElement("main", null, children),
}));
vi.mock("@/lib/api/tracking-socket", () => ({
  subscribeToRunnerAlerts: () => () => undefined,
  subscribeToOrderChat: () => () => undefined,
  emitRunnerLocation: vi.fn(),
}));
vi.mock("@/lib/notifications/alert-sound", () => ({ playDispatchAlertChime: vi.fn() }));
vi.mock("@/lib/api/chat.api", () => ({ chatApi: { getMessages: vi.fn().mockResolvedValue([]), sendMessage: vi.fn() } }));
vi.mock("@/lib/api/runner.api", () => ({
  runnerApi: {
    getMyProfile: vi.fn(),
    getMyOffers: vi.fn().mockResolvedValue([]),
    getMyActiveAssignments: vi.fn(),
    verifyPickupPin: vi.fn(),
  },
}));

import { runnerApi } from "@/lib/api/runner.api";
import { IncomingOfferModal } from "./components/incoming-offer-modal";
import { RunnerWorkspace } from "./runner-workspace";

const api = vi.mocked(runnerApi);

beforeEach(() => {
  vi.clearAllMocks();
  Object.defineProperty(navigator, "geolocation", {
    configurable: true,
    value: { getCurrentPosition: vi.fn(), watchPosition: () => 1, clearWatch: () => undefined },
  });
  api.getMyProfile.mockResolvedValue({ id: "r1", accountId: "a1", campusId: "c1", vehicleType: "BICYCLE", isGasEligible: false, status: "APPROVED", createdAt: "", updatedAt: "" } as never);
  api.getMyActiveAssignments.mockResolvedValue([
    {
      id: "as1",
      jobId: "j1",
      runnerId: "r1",
      status: "ACCEPTED",
      job: { id: "j1", orderId: "ord-1", status: "RUNNER_ASSIGNED", order: { orderNumber: "QE-9", vendor: { name: "Mama T" }, dropoffAddressText: "Room 4", buyer: { fullName: "Amina Y." } } },
    },
  ] as never);
});

describe("runner job screens accessibility", () => {
  it("active job screen has no axe violations and shows the keep-screen-open banner", async () => {
    const { container } = render(createElement(RunnerWorkspace, { view: "jobs" }));
    expect(await screen.findByText("Order #QE-9")).toBeInTheDocument();
    expect(screen.getByText(/Keep this screen open while delivering/)).toBeInTheDocument();
    expect(await axeViolations(container)).toEqual([]);
  });

  it("PIN entry and chat work from the keyboard; the chat dialog takes and returns focus", async () => {
    const user = userEvent.setup();
    api.verifyPickupPin.mockRejectedValue(new Error("bad"));
    render(createElement(RunnerWorkspace, { view: "jobs" }));
    const pin = await screen.findByRole("textbox", { name: /pickup pin/i });
    await user.click(pin);
    await user.keyboard("1234{Enter}");
    await waitFor(() => expect(api.verifyPickupPin).toHaveBeenCalledWith("j1", "1234"));
    expect(await screen.findByRole("alert")).toHaveTextContent(/PIN not accepted/);
    expect(pin).toHaveAttribute("aria-invalid", "true");

    const open = screen.getByRole("button", { name: "Message buyer" });
    open.focus();
    await user.keyboard("{Enter}");
    const dialog = await screen.findByRole("dialog", { name: /Order #QE-9/ });
    expect(screen.getByRole("textbox", { name: "Message" })).toHaveFocus();
    expect(await axeViolations(dialog)).toEqual([]);
    await user.keyboard("{Escape}");
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(open).toHaveFocus();
  });

  it("incoming offer dialog focuses Accept and has no axe violations", async () => {
    const { container } = render(
      createElement(IncomingOfferModal, {
        offer: { offerId: "of1", jobId: "j1", orderNumber: "QE-1", serviceType: "FOOD_AND_DRINKS", pickupAddress: "Main Gate", dropoffAddress: "", estimatedEarningsKobo: 60000, expiresAt: new Date(Date.now() + 40_000).toISOString(), timestamp: "" },
        onAccept: vi.fn(),
        onDecline: vi.fn(),
      }),
    );
    expect(screen.getByRole("button", { name: /Accept Job/ })).toHaveFocus();
    expect(await axeViolations(container)).toEqual([]);
  });
});
