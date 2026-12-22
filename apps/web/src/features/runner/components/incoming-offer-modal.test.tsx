import React from "react";
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, act, fireEvent, cleanup } from "@testing-library/react";
import { IncomingOfferModal } from "./incoming-offer-modal";
import type { IncomingRunnerOfferAlert } from "@/lib/api/tracking-socket";

// Mock audio chime
vi.mock("@/lib/notifications/alert-sound", () => ({
  playDispatchAlertChime: vi.fn(),
}));

describe("IncomingOfferModal", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    cleanup();
    vi.useRealTimers();
    vi.clearAllMocks();
  });

  const mockOffer: IncomingRunnerOfferAlert = {
    offerId: "offer-test-123",
    jobId: "job-test-456",
    orderNumber: "QE-9988",
    serviceType: "FOOD_AND_DRINKS",
    pickupAddress: "Main Campus Cafeteria, North Wing",
    dropoffAddress: "Ribadu Hall, Block B Room 14",
    estimatedEarningsKobo: 85000,
    expiresAt: "", // will default to DEFAULT_TIMEOUT_SECONDS (45)
    timestamp: new Date().toISOString(),
  };

  it("renders offer details with formatted net earnings and corridors", () => {
    render(
      <IncomingOfferModal
        offer={mockOffer}
        onAccept={vi.fn()}
        onDecline={vi.fn()}
      />
    );

    expect(screen.getByRole("alertdialog")).toBeInTheDocument();
    expect(screen.getByText(/Order #QE-9988/i)).toBeInTheDocument();
    expect(screen.getByText(/₦850/i)).toBeInTheDocument();
    expect(screen.getByText("Main Campus Cafeteria, North Wing")).toBeInTheDocument();
    // Drop-off stays hidden until the runner accepts.
    expect(screen.queryByText("Ribadu Hall, Block B Room 14")).not.toBeInTheDocument();
    expect(screen.getAllByText(/45s/i).length).toBeGreaterThan(0);
  });

  it("counts down every second and automatically dismisses on timeout", () => {
    const onDecline = vi.fn();
    const onTimeout = vi.fn();

    render(
      <IncomingOfferModal
        offer={mockOffer}
        onAccept={vi.fn()}
        onDecline={onDecline}
        onTimeout={onTimeout}
      />
    );

    expect(screen.getAllByText(/45s/i).length).toBeGreaterThan(0);

    // Advance 10 seconds
    act(() => {
      vi.advanceTimersByTime(10000);
    });
    expect(screen.getAllByText(/35s/i).length).toBeGreaterThan(0);

    // Advance remaining 35 seconds to reach 0
    act(() => {
      vi.advanceTimersByTime(35000);
    });

    expect(onTimeout).toHaveBeenCalledWith("offer-test-123");
    // Expiry is not a decline (no decline API call).
    expect(onDecline).not.toHaveBeenCalled();
  });

  it("triggers onAccept when the accept button is clicked", () => {
    const onAccept = vi.fn();
    const onDecline = vi.fn();

    render(
      <IncomingOfferModal
        offer={mockOffer}
        onAccept={onAccept}
        onDecline={onDecline}
      />
    );

    const acceptBtn = screen.getByRole("button", { name: /Accept Job/i });
    fireEvent.click(acceptBtn);

    expect(onAccept).toHaveBeenCalledWith(mockOffer);
    expect(onDecline).not.toHaveBeenCalled();
  });

  it("triggers onDecline when the decline button is clicked", () => {
    const onAccept = vi.fn();
    const onDecline = vi.fn();

    render(
      <IncomingOfferModal
        offer={mockOffer}
        onAccept={onAccept}
        onDecline={onDecline}
      />
    );

    const declineBtn = screen.getByRole("button", { name: /^Decline$/i });
    fireEvent.click(declineBtn);

    expect(onDecline).toHaveBeenCalledWith("offer-test-123");
    expect(onAccept).not.toHaveBeenCalled();
  });

  it("displays compliance badge for cooking gas refill errand", () => {
    const gasOffer: IncomingRunnerOfferAlert = {
      ...mockOffer,
      serviceType: "COOKING_GAS_REFILL",
    };

    render(
      <IncomingOfferModal
        offer={gasOffer}
        onAccept={vi.fn()}
        onDecline={vi.fn()}
      />
    );

    expect(screen.getByText(/Specialist Gas Offer/i)).toBeInTheDocument();
    expect(screen.getByText(/approved gas safety eligibility/i)).toBeInTheDocument();
  });
});
