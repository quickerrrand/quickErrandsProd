"use client";

import { useState } from "react";
import { VendorOrderChatModal } from "@/features/vendor/vendor-order-chat-modal";
import { useRunner } from "./runner-context";

export function RunnerMessages() {
  const { assignments } = useRunner();
  const [open, setOpen] = useState<{ orderId: string; orderNumber: string } | null>(null);
  return (
    <section className="space-y-3">
      <p className="text-sm text-text-muted">Chat with buyers on your active jobs. Conversations close when the job ends.</p>
      {assignments.length === 0 && <p className="rounded-card border border-border bg-surface p-6 text-center text-sm text-text-muted">No active jobs, so no conversations.</p>}
      <ul className="space-y-2">
        {assignments.map((a) => {
          const orderNumber = a.job.order?.orderNumber || a.job.orderId.slice(0, 8);
          return (
            <li key={a.id}>
              <button type="button" onClick={() => setOpen({ orderId: a.job.orderId, orderNumber })} className="w-full rounded-xl border border-border bg-surface p-3 text-left hover:bg-surface-subtle">
                <p className="text-sm font-medium">Order #{orderNumber}</p>
                <p className="text-xs text-text-muted">{a.job.order?.buyer?.fullName || "—"}</p>
              </button>
            </li>
          );
        })}
      </ul>
      {open && <VendorOrderChatModal selfRole="runner" orderId={open.orderId} orderNumber={open.orderNumber} onClose={() => setOpen(null)} />}
    </section>
  );
}
