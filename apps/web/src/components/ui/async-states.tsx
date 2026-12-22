import { AlertCircle, Inbox } from "lucide-react";
import { Button } from "./button";

export function Skeleton({ className = "" }: { className?: string }) {
  return (
    <span
      aria-hidden="true"
      className={`block animate-pulse rounded-xl bg-surface-subtle ${className}`}
    />
  );
}

export function LoadingState({ label = "Loading" }: { label?: string }) {
  return (
    <div
      className="mx-auto flex max-w-sm items-center justify-center gap-3 p-8 text-sm text-text-muted"
      role="status"
    >
      <span
        className="size-3 animate-pulse rounded-full bg-action"
        aria-hidden="true"
      />
      {label}…
    </div>
  );
}
export function EmptyState({
  title,
  description,
}: {
  title: string;
  description: string;
}) {
  return (
    <div className="mx-auto grid max-w-md justify-items-center gap-2 rounded-card border border-border bg-surface p-8 text-center">
      <Inbox className="text-action" aria-hidden="true" />
      <h2 className="font-medium">{title}</h2>
      <p className="text-sm text-text-muted">{description}</p>
    </div>
  );
}
export function ErrorState({
  retry,
  title = "We couldn’t load this page",
  message = "Check your connection and try again.",
}: {
  retry?: () => void;
  title?: string;
  message?: string;
}) {
  return (
    <div
      className="mx-auto grid max-w-md justify-items-center gap-3 rounded-card border border-border bg-surface p-8 text-center"
      role="alert"
    >
      <AlertCircle className="text-danger" aria-hidden="true" />
      <h2 className="font-medium">{title}</h2>
      <p className="text-sm text-text-muted">{message}</p>
      {retry && <Button onClick={retry}>Try again</Button>}
    </div>
  );
}
