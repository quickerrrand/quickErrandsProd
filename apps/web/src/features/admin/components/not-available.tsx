import React from "react";

export const NOT_AVAILABLE = "Not available yet";

/** A visibly disabled control for actions that have no server endpoint yet. Never fakes success. */
export function NotAvailableButton({ label }: { label: string }) {
  return (
    <button
      type="button"
      disabled
      title={NOT_AVAILABLE}
      className="inline-flex min-h-9 cursor-not-allowed items-center gap-1.5 rounded-lg border border-border bg-surface-subtle px-3 text-xs font-medium text-text-muted opacity-70"
    >
      {label} <span className="text-[10px]">· {NOT_AVAILABLE}</span>
    </button>
  );
}

/** Page for admin areas that have no backing endpoints yet. Lists the disabled actions so nothing looks live. */
export function UnavailableModule({ title, description, actions }: { title: string; description: string; actions: string[] }) {
  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-xl font-semibold tracking-tight text-text">{title}</h1>
        <p className="mt-1 text-sm text-text-muted">{description}</p>
      </div>
      <div className="rounded-card border border-border bg-surface p-5 shadow-card">
        <p className="text-sm font-medium text-text">{NOT_AVAILABLE}</p>
        <p className="mt-1 text-xs text-text-muted">
          There is no server endpoint for these actions, so they are disabled. Nothing on this page changes platform data.
        </p>
        <div className="mt-4 flex flex-wrap gap-2">
          {actions.map((a) => (
            <NotAvailableButton key={a} label={a} />
          ))}
        </div>
      </div>
    </div>
  );
}

/** Generic loading/error wrapper for live admin lists. */
export function QueryStatus({ loading, error, onRetry }: { loading: boolean; error?: string; onRetry: () => void }) {
  if (error)
    return (
      <div role="alert" className="flex items-center justify-between rounded-lg border border-danger/25 bg-danger-soft p-3 text-xs text-danger">
        <span>{error}</span>
        <button type="button" onClick={onRetry} className="font-semibold underline">
          Retry
        </button>
      </div>
    );
  if (loading) return <p role="status" className="p-3 text-xs text-text-muted">Loading live data…</p>;
  return null;
}
