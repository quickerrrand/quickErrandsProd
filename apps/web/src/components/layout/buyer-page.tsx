import { ArrowLeft } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";
import { routes } from "@/lib/routes";
import { BuyerShell } from "./buyer-shell";

export function BuyerPage({
  eyebrow,
  title,
  description,
  actions,
  backHref = routes.home,
  backLabel = "Home",
  children,
}: {
  eyebrow?: string;
  title: string;
  description?: string;
  actions?: ReactNode;
  backHref?: string;
  backLabel?: string;
  children: ReactNode;
}) {
  return (
    <BuyerShell>
      <div className="mx-auto w-full max-w-330 px-4 py-6 sm:px-6 sm:py-8 lg:px-8">
        <Link
          href={backHref}
          className="mb-4 inline-flex min-h-9 items-center gap-1.5 rounded-lg px-2 text-sm font-medium text-text-muted hover:bg-surface-subtle hover:text-text"
        >
          <ArrowLeft className="size-4" aria-hidden="true" />
          {backLabel}
        </Link>
        <header className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
          <div className="max-w-3xl">
            {eyebrow && (
              <p className="text-xs font-semibold tracking-[0.08em] text-action uppercase">
                {eyebrow}
              </p>
            )}
            <h1 className="mt-1 text-xl font-semibold tracking-tight sm:text-2xl">
              {title}
            </h1>
            {description && (
              <p className="mt-2 text-sm leading-6 text-text-muted sm:text-base">
                {description}
              </p>
            )}
          </div>
          {actions}
        </header>
        <div className="mt-6">{children}</div>
      </div>
    </BuyerShell>
  );
}
