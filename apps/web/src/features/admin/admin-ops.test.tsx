import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import React from "react";

vi.mock("@/lib/api/api-client", async (orig) => ({
  ...(await orig<typeof import("@/lib/api/api-client")>()),
  getStoredUser: () => ({ id: "admin-1", email: "a@x.test", phone: "", fullName: "Ada", roles: ["SUPER_ADMIN"], activeRole: "SUPER_ADMIN" }),
}));
vi.mock("@/lib/api/admin.api", async (orig) => ({
  ...(await orig<typeof import("@/lib/api/admin.api")>()),
  adminApi: { listPendingRunners: vi.fn() },
}));
vi.mock("@/lib/api/admin-ops.api", () => ({
  adminOpsApi: {
    getOverview: vi.fn(),
    listDispatchJobs: vi.fn(),
    retryDispatchJob: vi.fn(),
    reassignDispatchJob: vi.fn(),
    getFinanceSummary: vi.fn(),
    listReconciliation: vi.fn(),
    resolveReconciliation: vi.fn(),
    listPayouts: vi.fn(),
    holdPayout: vi.fn(),
    releasePayout: vi.fn(),
    listPayoutBatches: vi.fn(),
    createPayoutBatch: vi.fn(),
    approvePayoutBatch: vi.fn(),
    listDisputes: vi.fn(),
    resolveDispute: vi.fn(),
  },
}));

import { adminApi } from "@/lib/api/admin.api";
import { adminOpsApi } from "@/lib/api/admin-ops.api";
import { AdminProvider } from "./admin-context";
import { OverviewModule } from "./modules/overview-module";
import { DispatchModule, availableRunners } from "./modules/dispatch-module";
import { FinanceModule, canApproveBatch } from "./modules/finance-module";

const ops = vi.mocked(adminOpsApi);
const wrap = (node: React.ReactNode) => render(<AdminProvider>{node}</AdminProvider>);

async function fillReason(user: ReturnType<typeof userEvent.setup>) {
  const dialog = screen.getByRole("dialog");
  await user.selectOptions(within(dialog).getByLabelText(/Reason/), within(dialog).getAllByRole("option").filter((o) => (o as HTMLOptionElement).value && o.closest("#admin-reason-code"))[0]);
  await user.type(within(dialog).getByLabelText(/^Note/), "Checked with the runner by phone");
}

const summary = { capturedKobo: 500000, refundedKobo: 0, runnerPayableKobo: 100000, vendorPayableKobo: 300000, platformRevenueKobo: 100000, taxPayableKobo: 7500, unreconciledCount: 1, openDisputes: 0, payoutsEnabled: true };
const empty = { data: [], total: 0 };

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(adminApi.listPendingRunners).mockResolvedValue([
    { id: "r1", status: "APPROVED", vehicleType: "BICYCLE", presence: { isOnline: true }, account: { id: "a", email: "", fullName: "Musa Runner" } },
    { id: "r2", status: "APPROVED", vehicleType: "BICYCLE", presence: { isOnline: false }, account: { id: "b", email: "", fullName: "Offline Olu" } },
  ] as never);
  ops.listReconciliation.mockResolvedValue(empty);
  ops.listPayouts.mockResolvedValue(empty);
  ops.listPayoutBatches.mockResolvedValue(empty);
  ops.listDisputes.mockResolvedValue(empty);
});
afterEach(() => cleanup());

describe("Admin overview", () => {
  it("renders today's KPIs from the server and links stuck jobs to the dispatch centre", async () => {
    ops.getOverview.mockResolvedValue({ ordersToday: 42, gmvTodayKobo: 1234500, deliveredToday: 30, cancelledToday: 2, onlineRunners: 7, activeJobs: 5, searchingJobs: 3, stuckJobs: 2, openTickets: 4, pendingVendors: 1, pendingRunners: 6, failedOutbox: 0 });
    wrap(<OverviewModule />);
    expect(await screen.findByText("42")).toBeInTheDocument();
    expect(screen.getByText("Stuck jobs").closest("a")).toHaveAttribute("href", "/admin/dispatch?stuck=1");
  });

  it("shows the error instead of numbers when the server fails", async () => {
    ops.getOverview.mockRejectedValue(new Error("Forbidden"));
    wrap(<OverviewModule />);
    expect(await screen.findByRole("alert")).toHaveTextContent("Forbidden");
  });
});

describe("Dispatch centre", () => {
  const job = { id: "j1", orderId: "o1", orderNumber: "QE-1001", status: "SEARCHING_RUNNER", wave: 3, stuck: true, createdAt: "2026-12-22T10:00:00Z" };

  it("loads stuck jobs and keeps the dialog open with the error when retry fails", async () => {
    const user = userEvent.setup();
    ops.listDispatchJobs.mockResolvedValue({ data: [job], total: 1 });
    ops.retryDispatchJob.mockRejectedValue(new Error("Job is not retryable"));
    wrap(<DispatchModule initialFilter="stuck" />);
    expect(ops.listDispatchJobs).toHaveBeenCalledWith({ stuck: true });
    await user.click(await screen.findByRole("button", { name: "Retry" }));
    await fillReason(user);
    await user.click(screen.getByRole("button", { name: "Retry matching" }));
    expect(await within(screen.getByRole("dialog")).findByText("Job is not retryable")).toBeInTheDocument();
    expect(ops.listDispatchJobs).toHaveBeenCalledTimes(1);
  });

  it("reassigns to an online approved runner picked from the list", async () => {
    const user = userEvent.setup();
    ops.listDispatchJobs.mockResolvedValue({ data: [job], total: 1 });
    ops.reassignDispatchJob.mockResolvedValue(job);
    wrap(<DispatchModule />);
    await user.click(await screen.findByRole("button", { name: "Reassign" }));
    const picker = screen.getByLabelText("Runner");
    expect(within(picker).queryByText(/Offline Olu/)).not.toBeInTheDocument();
    await user.selectOptions(picker, "r1");
    await fillReason(user);
    await user.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Reassign" }));
    await waitFor(() => expect(ops.reassignDispatchJob).toHaveBeenCalledWith("j1", "r1", expect.objectContaining({ note: "Checked with the runner by phone" })));
    await waitFor(() => expect(ops.listDispatchJobs).toHaveBeenCalledTimes(2));
  });

  it("only offers approved runners who are online", () => {
    expect(availableRunners([{ id: "x", status: "PENDING_REVIEW", presence: { isOnline: true } } as never])).toEqual([]);
  });
});

describe("Finance", () => {
  it("disables batch creation and approval when payouts are disabled", async () => {
    ops.getFinanceSummary.mockResolvedValue({ ...summary, payoutsEnabled: false });
    ops.listPayoutBatches.mockResolvedValue({ data: [{ id: "b1", status: "PENDING_APPROVAL", createdBy: "admin-2", createdAt: "2026-12-22T10:00:00Z", payoutCount: 2, totalKobo: 200000 }], total: 1 });
    wrap(<FinanceModule />);
    expect(await screen.findByText(/Payouts disabled\. Payout batches/)).toBeInTheDocument();
    for (const b of await screen.findAllByRole("button", { name: "Payouts disabled" })) expect(b).toBeDisabled();
  });

  it("blocks the creator from approving their own batch and lets another admin approve", async () => {
    const user = userEvent.setup();
    ops.getFinanceSummary.mockResolvedValue(summary);
    ops.listPayoutBatches.mockResolvedValue({
      data: [
        { id: "mine", status: "PENDING_APPROVAL", createdBy: "admin-1", createdAt: "2026-12-22T10:00:00Z" },
        { id: "theirs", status: "PENDING_APPROVAL", createdBy: "admin-2", createdAt: "2026-12-22T10:00:00Z" },
      ],
      total: 2,
    });
    ops.approvePayoutBatch.mockResolvedValue({ id: "theirs", status: "APPROVED", createdBy: "admin-2", approvedBy: "admin-1", createdAt: "2026-12-22T10:00:00Z" });
    wrap(<FinanceModule />);
    expect(await screen.findByRole("button", { name: "Needs another admin" })).toBeDisabled();
    await user.click(screen.getByRole("button", { name: "Approve" }));
    await fillReason(user);
    await user.click(screen.getByRole("button", { name: "Approve and pay" }));
    await waitFor(() => expect(ops.approvePayoutBatch).toHaveBeenCalledWith("theirs", expect.any(Object)));
    await waitFor(() => expect(screen.queryByRole("button", { name: "Approve" })).not.toBeInTheDocument());
  });

  it("keeps a payout PENDING and shows the error when hold fails", async () => {
    const user = userEvent.setup();
    ops.getFinanceSummary.mockResolvedValue(summary);
    ops.listPayouts.mockResolvedValue({ data: [{ id: "p1", amountKobo: 50000, status: "PENDING", beneficiaryName: "Musa" }], total: 1 });
    ops.holdPayout.mockRejectedValue(new Error("Payout already processing"));
    wrap(<FinanceModule />);
    await user.click(await screen.findByRole("button", { name: "Hold" }));
    await fillReason(user);
    await user.click(screen.getByRole("button", { name: "Hold payout" }));
    expect(await within(screen.getByRole("dialog")).findByText("Payout already processing")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Hold" })).toBeInTheDocument();
  });

  it("resolves a reconciliation item only after the server confirms", async () => {
    const user = userEvent.setup();
    ops.getFinanceSummary.mockResolvedValue(summary);
    ops.listReconciliation.mockResolvedValue({ data: [{ id: "rc1", description: "Charge without order", reference: "ps_123", status: "OPEN", createdAt: "2026-12-22T10:00:00Z" }], total: 1 });
    ops.resolveReconciliation.mockResolvedValue({ id: "rc1", status: "RESOLVED", createdAt: "" });
    wrap(<FinanceModule />);
    await user.click(await screen.findByRole("button", { name: "Resolve" }));
    await fillReason(user);
    await user.click(screen.getByRole("button", { name: "Mark resolved" }));
    await waitFor(() => expect(screen.queryByText("Charge without order")).not.toBeInTheDocument());
    expect(ops.resolveReconciliation).toHaveBeenCalledWith("rc1", expect.objectContaining({ reasonCode: "PROVIDER_CONFIRMED" }));
  });

  it("maker-checker helper", () => {
    const b = { id: "b", status: "PENDING_APPROVAL", createdBy: "a1", createdAt: "" };
    expect(canApproveBatch(b, "a1", true)).toBe(false);
    expect(canApproveBatch(b, "a2", true)).toBe(true);
    expect(canApproveBatch(b, "a2", false)).toBe(false);
    expect(canApproveBatch({ ...b, approvedBy: "a3" }, "a2", true)).toBe(false);
  });
});
