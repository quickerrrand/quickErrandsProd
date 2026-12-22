import Link from "next/link";
import type { ReactNode } from "react";
import { routes } from "@/lib/routes";

export function LegalPage({ title, updated, children }: { title: string; updated: string; children: ReactNode }) {
  return (
    <main className="min-h-dvh bg-canvas text-text">
      <p role="note" className="bg-warning-soft px-4 py-3 text-center text-sm font-medium text-warning">
        Draft – pending legal review. This text is not yet a binding agreement.
      </p>
      <article className="mx-auto max-w-3xl px-4 py-10 sm:px-6">
        <Link href={routes.welcome} className="text-sm text-action hover:underline">← QuickErrand</Link>
        <h1 className="mt-4 text-3xl font-semibold">{title}</h1>
        <p className="mt-1 text-sm text-text-muted">Version {updated}</p>
        <div className="mt-8 grid gap-6 text-sm leading-6 [&_h2]:text-lg [&_h2]:font-semibold [&_ul]:list-disc [&_ul]:pl-5 [&_ul]:grid [&_ul]:gap-1">
          {children}
        </div>
      </article>
    </main>
  );
}
