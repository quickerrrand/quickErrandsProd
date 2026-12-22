"use client";

import Image from "next/image";
import React, { useState } from "react";
import {
  Star,
} from "lucide-react";
import { useAdmin } from "../admin-context";
import { AdminFilterBar } from "../components/admin-filter-bar";
import { AdminStatusBadge } from "../components/admin-status-badge";
import { AdminModal } from "../components/admin-modal";
import { AdminConfirmDialog } from "../components/admin-confirm-dialog";
import { formatNaira } from "@/lib/buyer/format";
import { useBuyerDemo } from "@/features/buyer-state/buyer-demo-provider";
import type { Runner, VerificationStatus } from "../types";

type RunnerDetailTab =
  | "overview"
  | "eligibility"
  | "assignments"
  | "performance"
  | "earnings"
  | "safety";
type RunnerEligibilityService =
  | "food"
  | "groceries"
  | "package"
  | "errand"
  | "gas"
  | "pharmacy";

export function RunnersModule() {
  const {
    runners,
    orders,
    updateRunnerStatus,
    updateRunnerEligibility,
    selectedCampus,
  } = useAdmin();
  const { state: buyerState, dispatch: dispatchBuyer } = useBuyerDemo();
  const runnerApplication = buyerState.profile.runnerApplication;

  const [search, setSearch] = useState("");
  const [activeQueueTab, setActiveQueueTab] = useState<VerificationStatus | "all">("all");
  const [selectedRunner, setSelectedRunner] = useState<Runner | null>(null);
  const [detailTab, setDetailTab] = useState<RunnerDetailTab>("overview");
  const [applicationDocument, setApplicationDocument] = useState<
    "identity" | "transport" | null
  >(null);

  // Editable service eligibility state inside the drawer
  const [tempEligibility, setTempEligibility] = useState<
    RunnerEligibilityService[]
  >([]);

  // Confirmation dialog state
  const [confirmState, setConfirmState] = useState<{
    isOpen: boolean;
    runner: Runner | null;
    actionType: "status" | "eligibility";
    targetStatus?: VerificationStatus;
  }>({
    isOpen: false,
    runner: null,
    actionType: "status",
  });

  const filteredRunners = runners.filter((r) => {
    const matchesSearch =
      r.name.toLowerCase().includes(search.toLowerCase()) ||
      r.matricNumber.toLowerCase().includes(search.toLowerCase()) ||
      r.phone.includes(search) ||
      r.transportMethod.toLowerCase().includes(search.toLowerCase());

    const matchesQueue =
      activeQueueTab === "all" || r.status === activeQueueTab;

    const matchesCampus =
      selectedCampus === "all" || r.campus.includes(selectedCampus);

    return matchesSearch && matchesQueue && matchesCampus;
  });

  const runnerOrders = selectedRunner
    ? orders.filter((o) => o.runner?.id === selectedRunner.id)
    : [];

  const queueCounts = {
    all: runners.length,
    pending: runners.filter((r) => r.status === "pending").length,
    review: runners.filter((r) => r.status === "review").length,
    verified: runners.filter((r) => r.status === "verified").length,
    suspended: runners.filter((r) => r.status === "suspended").length,
    rejected: runners.filter((r) => r.status === "rejected").length,
  };

  const openRunnerDrawer = (runner: Runner) => {
    setSelectedRunner(runner);
    setTempEligibility([...runner.eligibleServices]);
    setDetailTab("overview");
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div>
        <h1 className="text-xl font-semibold text-text sm:text-2xl tracking-tight">
          Runner Fleet Operations & Verification
        </h1>
        <p className="mt-1 text-xs text-text-muted">
          Campus runner onboarding, vehicle verification, service-specific eligibility gates, and performance tracking.
        </p>
      </div>

      {runnerApplication && (
        <section className="rounded-card border border-border bg-surface p-4 sm:p-5">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
            <div>
              <p className="text-xs font-semibold uppercase tracking-[.08em] text-action">Runner applications</p>
              <h2 className="mt-1 text-base font-semibold text-text">{buyerState.profile.firstName} {buyerState.profile.lastName}</h2>
              <p className="mt-1 text-xs text-text-muted">{runnerApplication.transport} · {runnerApplication.services.join(", ")} · {runnerApplication.zones.join(", ")}</p>
            </div>
            <AdminStatusBadge tone={runnerApplication.status === "approved" ? "success" : runnerApplication.status === "rejected" ? "danger" : "warning"}>{runnerApplication.status.replaceAll("_", " ")}</AdminStatusBadge>
          </div>
          <div className="mt-4 grid gap-2 text-xs text-text-muted sm:grid-cols-3"><p>Student ID: <span className="font-medium text-text">{runnerApplication.studentId}</span></p><p>Identity document: <button type="button" onClick={() => setApplicationDocument("identity")} className="font-medium text-action underline underline-offset-2">View restricted document</button></p><p>Gas: <span className="font-medium text-text">{runnerApplication.gasOptIn ? "Specialist review requested" : "Not requested"}</span></p></div>
          {runnerApplication.reviewNote && <p className="mt-3 rounded-lg bg-warning-soft px-3 py-2 text-xs text-text-muted">Last review note: {runnerApplication.reviewNote}</p>}
          <div className="mt-4 flex flex-wrap gap-2">
            {runnerApplication.status === "submitted" && <button type="button" onClick={() => dispatchBuyer({ type: "REVIEW_RUNNER_APPLICATION", status: "under_review" })} className="rounded-lg border border-border px-3 py-2 text-xs font-medium hover:bg-surface-subtle">Start review</button>}
            {!["approved", "rejected"].includes(runnerApplication.status) && <><button type="button" onClick={() => dispatchBuyer({ type: "REVIEW_RUNNER_APPLICATION", status: "changes_requested", reviewNote: "Please provide a clearer identity-document image or the required transport evidence." })} className="rounded-lg border border-border px-3 py-2 text-xs font-medium hover:bg-surface-subtle">Request changes</button><button type="button" onClick={() => dispatchBuyer({ type: "REVIEW_RUNNER_APPLICATION", status: "approved", reviewNote: "Runner access approved. Gas eligibility remains under separate specialist review." })} className="rounded-lg bg-action px-3 py-2 text-xs font-medium text-white hover:bg-action/90">Approve runner</button><button type="button" onClick={() => dispatchBuyer({ type: "REVIEW_RUNNER_APPLICATION", status: "rejected", reviewNote: "The application could not be verified with the submitted evidence." })} className="rounded-lg border border-danger/30 px-3 py-2 text-xs font-medium text-danger hover:bg-danger-soft">Reject</button></>}
          </div>
        </section>
      )}

      {runnerApplication && applicationDocument && (
        <AdminModal
          isOpen
          onClose={() => setApplicationDocument(null)}
          title={applicationDocument === "identity" ? runnerApplication.identityDocument.type : "Transport document"}
          description="Restricted to authorized verification reviewers in this frontend preview."
          size="md"
        >
          {applicationDocument === "identity" || runnerApplication.transportDocument ? (
            <Image
              src={applicationDocument === "identity" ? runnerApplication.identityDocument.preview : runnerApplication.transportDocument!.preview}
              alt="Applicant verification document"
              width={800}
              height={560}
              unoptimized
              className="h-auto w-full rounded-xl border border-border object-contain"
            />
          ) : (
            <p className="text-sm text-text-muted">No transport document was submitted.</p>
          )}
        </AdminModal>
      )}

      {/* Queue Tabs */}
      <div className="flex border-b border-border overflow-x-auto">
        {([
          { id: "all", label: `All Runners (${queueCounts.all})` },
          { id: "review", label: `Under Review (${queueCounts.review})` },
          { id: "verified", label: `Approved Fleet (${queueCounts.verified})` },
          { id: "suspended", label: `Suspended (${queueCounts.suspended})` },
        ] satisfies Array<{ id: VerificationStatus | "all"; label: string }>).map((tab) => (
          <button
            key={tab.id}
            onClick={() => setActiveQueueTab(tab.id)}
            className={`border-b-2 px-3.5 py-2.5 text-xs font-medium whitespace-nowrap transition-colors ${
              activeQueueTab === tab.id
                ? "border-action text-action font-semibold"
                : "border-transparent text-text-muted hover:text-text"
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {/* Filter Bar */}
      <AdminFilterBar
        searchQuery={search}
        onSearchChange={setSearch}
        searchPlaceholder="Search runner name, matriculation number, phone, transport..."
        totalCount={runners.length}
        filteredCount={filteredRunners.length}
        onReset={() => setSearch("")}
      />

      {/* Runners Data Table */}
      <div className="overflow-hidden rounded-card border border-border bg-surface shadow-sm">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-border bg-surface-subtle text-text-muted font-semibold uppercase tracking-wider text-[11px]">
              <tr>
                <th className="px-5 py-3.5">Runner & Matric</th>
                <th className="px-4 py-3.5">Transport</th>
                <th className="px-4 py-3.5">Availability</th>
                <th className="px-4 py-3.5">Approved Services</th>
                <th className="px-4 py-3.5">Jobs / Rating</th>
                <th className="px-4 py-3.5">Available Balance</th>
                <th className="px-4 py-3.5">Status</th>
                <th className="px-5 py-3.5 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {filteredRunners.length === 0 ? (
                <tr>
                  <td colSpan={8} className="py-8 text-center text-text-muted">
                    No runners match the selected filter.
                  </td>
                </tr>
              ) : (
                filteredRunners.map((runner) => (
                  <tr
                    key={runner.id}
                    className="hover:bg-surface-subtle/60 transition-colors"
                  >
                    <td className="px-5 py-3.5">
                      <div className="font-semibold text-text">{runner.name}</div>
                      <div className="text-[11px] text-text-muted">
                        ID: {runner.id} · {runner.matricNumber}
                      </div>
                    </td>
                    <td className="px-4 py-3.5 capitalize text-text-muted font-medium">
                      {runner.transportMethod}
                    </td>
                    <td className="px-4 py-3.5">
                      {runner.status === "verified" ? (
                        <AdminStatusBadge
                          tone={
                            runner.isBusy
                              ? "warning"
                              : runner.isOnline
                                ? "success"
                                : "neutral"
                          }
                        >
                          {runner.isBusy
                            ? "On Job"
                            : runner.isOnline
                              ? "Online"
                              : "Offline"}
                        </AdminStatusBadge>
                      ) : (
                        <span className="text-text-muted">Unavailable</span>
                      )}
                    </td>
                    <td className="px-4 py-3.5">
                      <div className="flex flex-wrap gap-1 max-w-[180px]">
                        {runner.eligibleServices.map((s) => (
                          <span
                            key={s}
                            className="rounded bg-surface-subtle border border-border px-1.5 py-0.5 text-[10px] text-text-muted uppercase"
                          >
                            {s}
                          </span>
                        ))}
                      </div>
                    </td>
                    <td className="px-4 py-3.5">
                      <div className="flex items-center gap-1 font-medium text-text">
                        <Star className="size-3 text-star fill-star" />
                        <span>{runner.rating > 0 ? runner.rating : "New"}</span>
                      </div>
                      <div className="text-[11px] text-text-muted">
                        {runner.completedJobs} completed
                      </div>
                    </td>
                    <td className="px-4 py-3.5 font-medium text-text">
                      {formatNaira(runner.availableEarnings)}
                    </td>
                    <td className="px-4 py-3.5">
                      <AdminStatusBadge
                        tone={
                          runner.status === "verified"
                            ? "success"
                            : runner.status === "review"
                              ? "warning"
                              : "danger"
                        }
                      >
                        {runner.status}
                      </AdminStatusBadge>
                    </td>
                    <td className="px-5 py-3.5 text-right">
                      <button
                        onClick={() => openRunnerDrawer(runner)}
                        className="rounded-lg border border-border px-3 py-1.5 text-xs font-medium text-text hover:bg-surface-subtle"
                      >
                        Manage
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Runner Profile Drawer */}
      {selectedRunner && (
        <AdminModal
          isOpen={Boolean(selectedRunner)}
          onClose={() => setSelectedRunner(null)}
          title={`Runner Profile: ${selectedRunner.name}`}
          description={`ID: ${selectedRunner.id} · Matric: ${selectedRunner.matricNumber} · Transport: ${selectedRunner.transportMethod}`}
          size="drawer"
          footer={
            <div className="flex items-center justify-between w-full">
              <span className="text-xs text-text-muted">
                Status: <span className="font-semibold capitalize text-text">{selectedRunner.status}</span>
              </span>
              <div className="flex items-center gap-2">
                {selectedRunner.status !== "verified" ? (
                  <button
                    onClick={() =>
                      setConfirmState({
                        isOpen: true,
                        runner: selectedRunner,
                        actionType: "status",
                        targetStatus: "verified",
                      })
                    }
                    className="rounded-lg bg-success px-3.5 py-1.5 text-xs font-medium text-white hover:bg-success/90"
                  >
                    Approve Runner
                  </button>
                ) : (
                  <button
                    onClick={() =>
                      setConfirmState({
                        isOpen: true,
                        runner: selectedRunner,
                        actionType: "status",
                        targetStatus: "suspended",
                      })
                    }
                    className="rounded-lg bg-danger px-3 py-1.5 text-xs font-medium text-white hover:bg-danger/90"
                  >
                    Suspend Runner
                  </button>
                )}
              </div>
            </div>
          }
        >
          <div className="space-y-5">
            {/* Drawer Tabs */}
            <div className="flex border-b border-border overflow-x-auto">
              {([
                { id: "overview", label: "Fleet Profile" },
                { id: "eligibility", label: "Service Eligibility" },
                { id: "assignments", label: `Jobs (${runnerOrders.length})` },
                { id: "performance", label: "Performance" },
                { id: "earnings", label: "Earnings & Payouts" },
                { id: "safety", label: "Verification Documents" },
              ] satisfies Array<{ id: RunnerDetailTab; label: string }>).map((t) => (
                <button
                  key={t.id}
                  onClick={() => setDetailTab(t.id)}
                  className={`border-b-2 px-3 py-2 text-xs font-medium whitespace-nowrap transition-colors ${
                    detailTab === t.id
                      ? "border-action text-action font-semibold"
                      : "border-transparent text-text-muted hover:text-text"
                  }`}
                >
                  {t.label}
                </button>
              ))}
            </div>

            {/* Tab: Overview */}
            {detailTab === "overview" && (
              <div className="space-y-4 text-xs">
                <div className="grid grid-cols-2 gap-4 rounded-xl border border-border p-4">
                  <div>
                    <span className="text-text-muted block">Full Name</span>
                    <span className="font-semibold text-text mt-0.5 block">{selectedRunner.name}</span>
                  </div>
                  <div>
                    <span className="text-text-muted block">Student Matric Number</span>
                    <span className="font-semibold text-text mt-0.5 block">{selectedRunner.matricNumber}</span>
                  </div>
                  <div>
                    <span className="text-text-muted block">Campus Zone</span>
                    <span className="font-semibold text-text mt-0.5 block">{selectedRunner.campus}</span>
                  </div>
                  <div>
                    <span className="text-text-muted block">Transport Vehicle</span>
                    <span className="font-semibold text-text mt-0.5 block capitalize">
                      {selectedRunner.transportMethod}
                    </span>
                  </div>
                  <div>
                    <span className="text-text-muted block">Phone</span>
                    <span className="font-semibold text-text mt-0.5 block">{selectedRunner.phone}</span>
                  </div>
                  <div>
                    <span className="text-text-muted block">Email</span>
                    <span className="font-semibold text-text mt-0.5 block">{selectedRunner.email}</span>
                  </div>
                </div>

                {selectedRunner.activeJobId && (
                  <div className="rounded-xl border border-action/30 bg-surface-brand-soft p-3.5 space-y-1">
                    <p className="font-semibold text-action">Currently Assigned Active Job</p>
                    <p className="text-text-muted">
                      Order Reference: <span className="font-semibold text-text">{selectedRunner.activeJobId}</span>
                    </p>
                  </div>
                )}
              </div>
            )}

            {/* Tab: Eligibility */}
            {detailTab === "eligibility" && (
              <div className="space-y-4 text-xs">
                <div className="rounded-xl border border-border bg-surface-subtle p-3.5 space-y-1 text-text-muted">
                  <p className="font-semibold text-text">Eligibility Invariant Notice</p>
                  <p className="leading-relaxed">
                    Runner availability and service eligibility are strictly decoupled. A runner must be explicitly authorized by Super Admin for each service category before receiving dispatch offers. Regulated categories (Cooking Gas and Pharmacy) require separate regulatory qualification.
                  </p>
                </div>

                <div className="space-y-2.5">
                  <p className="font-semibold text-text">Approved Delivery Categories:</p>
                  {([
                    { id: "food", label: "Food & Drinks", desc: "Campus meals and restaurant deliveries" },
                    { id: "groceries", label: "Groceries & Shops", desc: "Packaged retail goods and hostel provisions" },
                    { id: "package", label: "Send Package", desc: "Books, study notes, document parcels" },
                    { id: "errand", label: "Custom Errand", desc: "Campus student tasks and on-site assistance" },
                    {
                      id: "gas",
                      label: "Cooking Gas Refill (Specialist Gate)",
                      desc: "Requires NMDPRA cylinder inspection & dedicated transport rack",
                      restricted: true,
                    },
                    {
                      id: "pharmacy",
                      label: "Pharmacy & Wellness (PCN Gate)",
                      desc: "Requires PCN premises clearance & sealed medicine custody",
                      restricted: true,
                    },
                  ] satisfies Array<{ id: RunnerEligibilityService; label: string; desc: string; restricted?: boolean }>).map((srv) => {
                    const isChecked = tempEligibility.includes(srv.id);
                    return (
                      <label
                        key={srv.id}
                        className={`flex items-start gap-3 rounded-xl border p-3 cursor-pointer transition-colors ${
                          isChecked ? "border-action bg-surface-brand-soft/40" : "border-border hover:bg-surface-subtle"
                        }`}
                      >
                        <input
                          type="checkbox"
                          checked={isChecked}
                          onChange={(e) => {
                            if (e.target.checked) {
                              setTempEligibility([...tempEligibility, srv.id]);
                            } else {
                              setTempEligibility(tempEligibility.filter((x) => x !== srv.id));
                            }
                          }}
                          className="mt-0.5 rounded text-action focus:ring-action"
                        />
                        <div className="flex-1">
                          <div className="flex items-center gap-2">
                            <span className="font-semibold text-text">{srv.label}</span>
                            {srv.restricted && (
                              <span className="rounded bg-danger-soft px-1.5 py-0.5 text-[10px] text-danger font-medium">
                                Specialist Regulated
                              </span>
                            )}
                          </div>
                          <p className="mt-0.5 text-[11px] text-text-muted">{srv.desc}</p>
                        </div>
                      </label>
                    );
                  })}
                </div>

                <button
                  onClick={() =>
                    setConfirmState({
                      isOpen: true,
                      runner: selectedRunner,
                      actionType: "eligibility",
                    })
                  }
                  className="rounded-lg bg-action px-4 py-2 text-xs font-semibold text-white shadow-xs hover:bg-action-hover"
                >
                  Save Approved Categories
                </button>
              </div>
            )}

            {/* Tab: Assignments */}
            {detailTab === "assignments" && (
              <div className="space-y-3 text-xs">
                {runnerOrders.length === 0 ? (
                  <p className="py-6 text-center text-text-muted">
                    No active assignments linked to this runner in current snapshot.
                  </p>
                ) : (
                  runnerOrders.map((ord) => (
                    <div
                      key={ord.id}
                      className="rounded-xl border border-border p-3.5 space-y-1.5"
                    >
                      <div className="flex items-center justify-between">
                        <span className="font-semibold text-text">{ord.id}</span>
                        <AdminStatusBadge tone="info">
                          {ord.status.replace(/_/g, " ")}
                        </AdminStatusBadge>
                      </div>
                      <p className="text-text-muted">{ord.itemsDescription}</p>
                      <div className="text-[11px] text-text-muted pt-1 border-t border-border flex justify-between">
                        <span>Pickup: {ord.pickupAddress}</span>
                        <span className="font-medium text-text">
                          Runner Fee: {formatNaira(ord.financialBreakdown.deliveryFee)}
                        </span>
                      </div>
                    </div>
                  ))
                )}
              </div>
            )}

            {/* Tab: Performance */}
            {detailTab === "performance" && (
              <div className="grid grid-cols-2 gap-3.5 text-xs">
                <div className="rounded-xl border border-border bg-surface-subtle p-3.5">
                  <span className="text-text-muted">Acceptance Rate</span>
                  <p className="mt-1 text-lg font-semibold text-text">
                    {selectedRunner.acceptanceRate}%
                  </p>
                </div>
                <div className="rounded-xl border border-border bg-surface-subtle p-3.5">
                  <span className="text-text-muted">Fulfillment Completion</span>
                  <p className="mt-1 text-lg font-semibold text-success">
                    {selectedRunner.completionRate}%
                  </p>
                </div>
                <div className="rounded-xl border border-border bg-surface-subtle p-3.5">
                  <span className="text-text-muted">Customer Rating</span>
                  <p className="mt-1 text-lg font-semibold text-text">
                    {selectedRunner.rating} / 5.0
                  </p>
                </div>
                <div className="rounded-xl border border-border bg-surface-subtle p-3.5">
                  <span className="text-text-muted">Customer Complaints</span>
                  <p className="mt-1 text-lg font-semibold text-danger">
                    {selectedRunner.complaintsCount}
                  </p>
                </div>
              </div>
            )}

            {/* Tab: Earnings */}
            {detailTab === "earnings" && (
              <div className="space-y-4 text-xs">
                <div className="grid grid-cols-2 gap-3.5">
                  <div className="rounded-xl border border-border bg-surface-subtle p-3.5">
                    <span className="text-text-muted">Available Balance</span>
                    <p className="mt-1 text-lg font-semibold text-text">
                      {formatNaira(selectedRunner.availableEarnings)}
                    </p>
                  </div>
                  <div className="rounded-xl border border-border bg-surface-subtle p-3.5">
                    <span className="text-text-muted">Pending Delivery Pay</span>
                    <p className="mt-1 text-lg font-semibold text-action">
                      {formatNaira(selectedRunner.pendingEarnings)}
                    </p>
                  </div>
                  <div className="rounded-xl border border-border bg-surface-subtle p-3.5">
                    <span className="text-text-muted">Customer Tips Earned</span>
                    <p className="mt-1 text-lg font-semibold text-text">
                      {formatNaira(selectedRunner.tips)}
                    </p>
                  </div>
                  <div className="rounded-xl border border-border bg-surface-subtle p-3.5">
                    <span className="text-text-muted">Total Historic Payouts</span>
                    <p className="mt-1 text-lg font-semibold text-text">
                      {formatNaira(selectedRunner.totalPaidOut)}
                    </p>
                  </div>
                </div>
              </div>
            )}

            {/* Tab: Safety & Documents */}
            {detailTab === "safety" && (
              <div className="space-y-3 text-xs">
                <p className="font-semibold text-text">Submitted Identity & Vehicle Files:</p>
                {selectedRunner.documents.map((d, i) => (
                  <div
                    key={i}
                    className="flex items-center justify-between rounded-xl border border-border p-3"
                  >
                    <div>
                      <p className="font-medium text-text">{d.name}</p>
                      <p className="text-[11px] text-text-muted">Document Type: {d.type}</p>
                    </div>
                    <AdminStatusBadge tone={d.status === "verified" ? "success" : "warning"}>
                      {d.status}
                    </AdminStatusBadge>
                  </div>
                ))}
              </div>
            )}
          </div>
        </AdminModal>
      )}

      {/* Confirmation Dialog */}
      <AdminConfirmDialog
        isOpen={confirmState.isOpen}
        onClose={() => setConfirmState({ isOpen: false, runner: null, actionType: "status" })}
        title={
          confirmState.actionType === "status"
            ? `Confirm Runner ${confirmState.targetStatus}`
            : "Confirm Service Eligibility Update"
        }
        description={
          confirmState.actionType === "status"
            ? `You are setting the status of ${confirmState.runner?.name} to "${confirmState.targetStatus}".`
            : `Updating ${confirmState.runner?.name}'s approved service categories to: [${tempEligibility.join(", ")}]. Ensure credentials have been verified.`
        }
        confirmLabel="Confirm & Record Audit"
        tone={confirmState.targetStatus === "suspended" ? "danger" : "action"}
        onConfirm={async (reason) => {
          if (confirmState.runner) {
            if (confirmState.actionType === "status" && confirmState.targetStatus) {
              const saved = await updateRunnerStatus(confirmState.runner.id, confirmState.targetStatus, reason);
              if (saved && selectedRunner?.id === confirmState.runner.id) {
                setSelectedRunner({ ...selectedRunner, status: confirmState.targetStatus });
              }
            } else if (confirmState.actionType === "eligibility") {
              const saved = await updateRunnerEligibility(confirmState.runner.id, tempEligibility, reason);
              if (saved && selectedRunner?.id === confirmState.runner.id) {
                setSelectedRunner({ ...selectedRunner, eligibleServices: tempEligibility });
              }
            }
          }
        }}
      />
    </div>
  );
}
