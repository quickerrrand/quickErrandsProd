"use client";

import React, { useState } from "react";
import { ShieldAlert } from "lucide-react";
import { AdminModal } from "./admin-modal";
import { Button } from "@/components/ui/button";
import type { AdminReason } from "@/lib/api/admin.api";
import { errorMessage } from "../admin-context";

export interface ReasonOption {
  value: string;
  label: string;
}

interface AdminConfirmDialogProps {
  isOpen: boolean;
  onClose: () => void;
  /** Must resolve only after the server confirms; a rejection keeps the dialog open with the error. */
  onConfirm: (reason: AdminReason) => Promise<void>;
  title: string;
  description: string;
  reasonCodes: ReasonOption[];
  confirmLabel?: string;
  tone?: "danger" | "warning" | "action";
  children?: React.ReactNode;
}

export const MIN_NOTE_LENGTH = 10;

export function AdminConfirmDialog({
  isOpen,
  onClose,
  onConfirm,
  title,
  description,
  reasonCodes,
  confirmLabel = "Confirm",
  tone = "action",
  children,
}: AdminConfirmDialogProps) {
  const [reasonCode, setReasonCode] = useState("");
  const [note, setNote] = useState("");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const reset = () => {
    setReasonCode("");
    setNote("");
    setError(null);
  };
  const close = () => {
    if (pending) return;
    reset();
    onClose();
  };

  const valid = reasonCode !== "" && note.trim().length >= MIN_NOTE_LENGTH;

  const handleConfirm = async () => {
    if (!valid || pending) return;
    setPending(true);
    setError(null);
    try {
      await onConfirm({ reasonCode, note: note.trim() });
      reset();
      onClose();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setPending(false);
    }
  };

  return (
    <AdminModal
      isOpen={isOpen}
      onClose={close}
      title={title}
      size="md"
      footer={
        <>
          <Button variant="secondary" onClick={close} disabled={pending}>
            Cancel
          </Button>
          <Button
            onClick={handleConfirm}
            disabled={!valid || pending}
            aria-busy={pending}
            className={tone === "danger" ? "bg-danger text-white hover:bg-danger/90" : tone === "warning" ? "bg-warning text-white hover:bg-warning/90" : ""}
          >
            {pending ? "Saving…" : confirmLabel}
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        <div className="flex items-start gap-3 rounded-xl border border-border bg-surface-subtle p-3.5 text-xs text-text-muted">
          <ShieldAlert className="mt-0.5 size-4 shrink-0 text-action" aria-hidden="true" />
          <p>The server records this action in the audit log with your account, the reason and the time.</p>
        </div>
        <p className="text-sm leading-relaxed text-text-muted">{description}</p>
        {children}
        <div className="space-y-1.5">
          <label htmlFor="admin-reason-code" className="text-xs font-medium text-text">
            Reason <span className="text-danger">*</span>
          </label>
          <select
            id="admin-reason-code"
            value={reasonCode}
            onChange={(e) => setReasonCode(e.target.value)}
            className="h-10 w-full rounded-lg border border-border bg-surface px-2.5 text-sm text-text focus:border-action focus:outline-none"
          >
            <option value="">Select a reason…</option>
            {reasonCodes.map((r) => (
              <option key={r.value} value={r.value}>
                {r.label}
              </option>
            ))}
          </select>
        </div>
        <div className="space-y-1.5">
          <label htmlFor="admin-reason-note" className="text-xs font-medium text-text">
            Note <span className="text-danger">*</span>
          </label>
          <textarea
            id="admin-reason-note"
            rows={3}
            value={note}
            onChange={(e) => setNote(e.target.value)}
            aria-describedby="admin-reason-note-hint"
            className="w-full rounded-lg border border-border bg-surface p-2.5 text-sm text-text focus:border-action focus:outline-none focus:ring-1 focus:ring-action"
          />
          <p id="admin-reason-note-hint" className="text-[11px] text-text-muted">
            At least {MIN_NOTE_LENGTH} characters ({note.trim().length}/{MIN_NOTE_LENGTH}).
          </p>
        </div>
        {error && (
          <p role="alert" className="rounded-lg bg-danger-soft p-2.5 text-xs text-danger">
            {error}
          </p>
        )}
      </div>
    </AdminModal>
  );
}

export interface ConfirmRequest {
  title: string;
  description: string;
  reasonCodes: ReasonOption[];
  confirmLabel?: string;
  tone?: "danger" | "warning" | "action";
  extra?: React.ReactNode;
  run: (reason: AdminReason) => Promise<void>;
}

/** Hook wrapper: `const [dialog, confirm] = useConfirmDialog(); confirm({...})`. */
export function useConfirmDialog(): [React.ReactNode, (req: ConfirmRequest) => void] {
  const [req, setReq] = useState<ConfirmRequest | null>(null);
  const dialog = (
    <AdminConfirmDialog
      isOpen={req !== null}
      onClose={() => setReq(null)}
      onConfirm={(reason) => (req ? req.run(reason) : Promise.resolve())}
      title={req?.title ?? ""}
      description={req?.description ?? ""}
      reasonCodes={req?.reasonCodes ?? []}
      confirmLabel={req?.confirmLabel}
      tone={req?.tone}
    >
      {req?.extra}
    </AdminConfirmDialog>
  );
  return [dialog, setReq];
}

const rc = (...pairs: [string, string][]): ReasonOption[] => pairs.map(([value, label]) => ({ value, label }));

/** Reason-code enums per action type; values are sent to the server as `reasonCode`. */
export const REASON_CODES = {
  approve: rc(["DOCUMENTS_VERIFIED", "Documents verified"], ["COMPLIANCE_CLEARED", "Compliance check cleared"]),
  reject: rc(["DOCUMENTS_INVALID", "Documents invalid or unreadable"], ["INELIGIBLE", "Does not meet eligibility rules"], ["DUPLICATE", "Duplicate application"], ["OTHER", "Other"]),
  suspend: rc(["POLICY_VIOLATION", "Policy violation"], ["SAFETY_CONCERN", "Safety concern"], ["FRAUD_SUSPECTED", "Suspected fraud"], ["COMPLIANCE_LAPSED", "Compliance lapsed"], ["OTHER", "Other"]),
  reactivate: rc(["APPEAL_ACCEPTED", "Appeal accepted"], ["ISSUE_RESOLVED", "Issue resolved"], ["ERROR_CORRECTION", "Correcting an earlier error"]),
  eligibility: rc(["TRAINING_COMPLETED", "Training / evidence verified"], ["ELIGIBILITY_REVOKED", "Eligibility revoked"], ["EVIDENCE_EXPIRED", "Evidence expired"]),
  cancelOrder: rc(["BUYER_REQUEST", "Buyer request"], ["VENDOR_UNAVAILABLE", "Vendor unavailable"], ["NO_RUNNER", "No runner available"], ["FRAUD_SUSPECTED", "Suspected fraud"], ["SAFETY_CONCERN", "Safety concern"], ["OTHER", "Other"]),
  pricing: rc(["SCHEDULED_REVIEW", "Scheduled pricing review"], ["COST_CHANGE", "Operating cost change"], ["CORRECTION", "Correction"]),
  pricingApprove: rc(["REVIEWED_AND_APPROVED", "Reviewed and approved"]),
} as const;
