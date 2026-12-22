"use client";

import { cloneElement, isValidElement, useId, type ComponentProps, type ReactElement, type ReactNode } from "react";
import { cn } from "@/lib/cn";

export function FormField({
  label,
  htmlFor,
  hint,
  error,
  children,
}: {
  label: string;
  htmlFor?: string;
  hint?: string;
  error?: string;
  children: ReactNode;
}) {
  const messageId = useId();
  const message = error ?? hint;
  // Link the error/hint to a single input child so assistive tech announces it with the field.
  const control =
    message && isValidElement(children)
      ? cloneElement(children as ReactElement<Record<string, unknown>>, {
          "aria-describedby": messageId,
          ...(error ? { "aria-invalid": true } : {}),
        })
      : children;
  return (
    <label
      htmlFor={htmlFor}
      className="grid gap-1.5 text-sm font-medium text-text"
    >
      <span>{label}</span>
      {control}
      {error ? (
        <span id={messageId} className="text-xs font-normal text-danger" role="alert">
          {error}
        </span>
      ) : hint ? (
        <span id={messageId} className="text-xs font-normal text-text-muted">{hint}</span>
      ) : null}
    </label>
  );
}

export function TextInput({ className, ...props }: ComponentProps<"input">) {
  return (
    <input
      className={cn(
        "min-h-11 rounded-xl border border-border bg-surface px-3 text-sm font-normal outline-none placeholder:text-text-muted focus:border-action focus-visible:ring-2 focus-visible:ring-focus focus-visible:ring-offset-1 aria-[invalid=true]:border-danger disabled:cursor-not-allowed disabled:bg-surface-subtle",
        className,
      )}
      {...props}
    />
  );
}

export function TextArea({ className, ...props }: ComponentProps<"textarea">) {
  return (
    <textarea
      className={cn(
        "min-h-28 rounded-xl border border-border bg-surface px-3 py-2.5 text-sm font-normal outline-none placeholder:text-text-muted focus:border-action focus-visible:ring-2 focus-visible:ring-focus focus-visible:ring-offset-1 aria-[invalid=true]:border-danger",
        className,
      )}
      {...props}
    />
  );
}

export function SelectInput({ className, ...props }: ComponentProps<"select">) {
  return (
    <select
      className={cn(
        "min-h-11 rounded-xl border border-border bg-surface px-3 text-sm font-normal outline-none focus:border-action focus-visible:ring-2 focus-visible:ring-focus focus-visible:ring-offset-1 aria-[invalid=true]:border-danger",
        className,
      )}
      {...props}
    />
  );
}
