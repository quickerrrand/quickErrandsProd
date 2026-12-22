import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import React from "react";

vi.mock("@/lib/api/admin.api", async (orig) => {
  const actual = await orig<typeof import("@/lib/api/admin.api")>();
  return {
    ...actual,
    adminApi: {
      getDashboardStats: vi.fn(),
      listPendingVendors: vi.fn(),
      listPendingRunners: vi.fn(),
      setVendorStatus: vi.fn(),
      getAuditLogs: vi.fn(),
      getServiceAvailability: vi.fn(),
    },
  };
});

import { adminApi } from "@/lib/api/admin.api";
import { AdminProvider } from "./admin-context";
import { AdminWorkspace } from "./admin-workspace";
import { AdminConfirmDialog } from "./components/admin-confirm-dialog";
import { validatePricingDraft, type PricingDraft } from "./modules/pricing-module";
import { validateGasEligibility } from "./modules/runners-module";
import { isOrderPaid } from "./modules/orders-module";

const api = vi.mocked(adminApi);
const renderView = (view: Parameters<typeof AdminWorkspace>[0]["view"]) =>
  render(
    <AdminProvider>
      <AdminWorkspace view={view} />
    </AdminProvider>,
  );

beforeEach(() => vi.clearAllMocks());
afterEach(() => cleanup());

async function fillReason(user: ReturnType<typeof userEvent.setup>) {
  await user.selectOptions(screen.getByLabelText(/Reason/), screen.getAllByRole("option")[1]);
  await user.type(screen.getByLabelText(/Note/), "Checked documents in person");
}

describe("AdminConfirmDialog", () => {
  it("requires a reason code and a 10+ character note, awaits onConfirm and stays open with the error on failure", async () => {
    const user = userEvent.setup();
    let reject!: (e: Error) => void;
    const onConfirm = vi.fn(() => new Promise<void>((_, r) => (reject = r)));
    const onClose = vi.fn();
    render(
      <AdminConfirmDialog isOpen onClose={onClose} onConfirm={onConfirm} title="Do it" description="d" reasonCodes={[{ value: "A", label: "Reason A" }]} confirmLabel="Go" />,
    );
    const go = screen.getByRole("button", { name: "Go" });
    expect(go).toBeDisabled();
    await user.selectOptions(screen.getByLabelText(/Reason/), "A");
    await user.type(screen.getByLabelText(/Note/), "short");
    expect(go).toBeDisabled();
    await user.type(screen.getByLabelText(/Note/), " but now long");
    await user.click(go);
    expect(screen.getByRole("button", { name: "Saving…" })).toBeDisabled();
    await user.click(screen.getByRole("button", { name: "Saving…" }));
    expect(onConfirm).toHaveBeenCalledTimes(1);
    expect(onConfirm).toHaveBeenCalledWith({ reasonCode: "A", note: "short but now long" });
    reject(new Error("Server said no"));
    expect(await screen.findByRole("alert")).toHaveTextContent("Server said no");
    expect(onClose).not.toHaveBeenCalled();
  });
});

describe("Admin vendors", () => {
  it("keeps the vendor pending and shows the error when approval fails", async () => {
    const user = userEvent.setup();
    api.listPendingVendors.mockResolvedValue([{ id: "v1", name: "Mama T", category: "FOOD_AND_DRINKS", isVerified: false } as never]);
    api.setVendorStatus.mockRejectedValue(new Error("Vendor not found"));
    renderView("vendors");
    await user.click(await screen.findByRole("button", { name: "Approve" }));
    await fillReason(user);
    await user.click(screen.getAllByRole("button", { name: "Approve" }).at(-1)!);
    expect(await screen.findByText("Vendor not found")).toBeInTheDocument();
    expect(screen.getByText("Mama T")).toBeInTheDocument();
  });

  it("removes the vendor from the queue only after the server confirms", async () => {
    const user = userEvent.setup();
    api.listPendingVendors.mockResolvedValue([{ id: "v1", name: "Mama T", category: "FOOD_AND_DRINKS", isVerified: false } as never]);
    api.setVendorStatus.mockResolvedValue({} as never);
    renderView("vendors");
    await user.click(await screen.findByRole("button", { name: "Reject" }));
    await fillReason(user);
    await user.click(screen.getAllByRole("button", { name: "Reject" }).at(-1)!);
    await waitFor(() => expect(screen.queryByText("Mama T")).not.toBeInTheDocument());
    expect(api.setVendorStatus).toHaveBeenCalledWith("v1", "REJECTED", { reasonCode: "DOCUMENTS_INVALID", note: "Checked documents in person" });
  });
});

describe("Admin read-only views", () => {
  it("renders the audit log from the server only", async () => {
    api.getAuditLogs.mockResolvedValue({ total: 1, data: [{ id: "a1", actorName: "Ada Admin", actorRole: "SUPER_ADMIN", action: "VENDOR_APPROVED", resourceType: "Vendor", resourceId: "v1", reason: "Docs verified ok", ipAddress: "10.0.0.1", createdAt: "2026-12-01T10:00:00Z" }] });
    renderView("audit");
    expect(await screen.findByText("Ada Admin")).toBeInTheDocument();
    expect(screen.getByText("10.0.0.1")).toBeInTheDocument();
  });

  it("shows services from server availability without Pharmacy", async () => {
    api.getServiceAvailability.mockResolvedValue([{ serviceType: "COOKING_GAS", enabled: false, reason: "Safety approval pending" }]);
    renderView("services");
    expect(await screen.findByText("Safety approval pending")).toBeInTheDocument();
    expect(screen.queryByText(/Pharmacy/)).not.toBeInTheDocument();
  });

  it("keeps out-of-scope modules visibly unavailable", () => {
    renderView("campuses");
    expect(screen.getByRole("button", { name: /Toggle campus/ })).toBeDisabled();
  });
});

describe("Admin validation helpers", () => {
  const draft: PricingDraft = {
    baseDeliveryFeeKobo: "30000", perStepFeeKobo: "5000", stepMeters: "500", freeDistanceMeters: "300", serviceFeeBps: "500",
    serviceFeeMinKobo: "5000", serviceFeeMaxKobo: "50000", vendorCommissionBps: "1000", platformDeliveryShareBps: "2000", vatBps: "750",
    effectiveAt: "2027-01-01T09:00",
  };
  const now = new Date("2026-12-22T00:00:00Z");

  it("accepts integer kobo/bps with a future effective date", () => {
    const { errors, input } = validatePricingDraft(draft, now);
    expect(errors).toEqual([]);
    expect(input?.effectiveAt).toBe("2027-01-01T08:00:00.000Z");
  });

  it("rejects decimals, bps over 10000, min > max and past dates", () => {
    const { errors } = validatePricingDraft({ ...draft, baseDeliveryFeeKobo: "300.5", vatBps: "10001", serviceFeeMinKobo: "60000", effectiveAt: "2026-01-01T09:00" }, now);
    expect(errors).toHaveLength(4);
  });

  it("requires gas evidence and a future expiry", () => {
    const file = new File(["x"], "e.pdf");
    expect(validateGasEligibility(false, null, "", now)).toBeNull();
    expect(validateGasEligibility(true, null, "2027-01-01", now)).toMatch(/evidence/);
    expect(validateGasEligibility(true, file, "2026-01-01", now)).toMatch(/future/);
    expect(validateGasEligibility(true, file, "2027-01-01", now)).toBeNull();
  });

  it("treats only post-payment statuses as paid", () => {
    expect(isOrderPaid("AWAITING_PAYMENT")).toBe(false);
    expect(isOrderPaid("PREPARING")).toBe(true);
  });
});
