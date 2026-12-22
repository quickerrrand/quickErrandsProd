import Link from "next/link";
import type { ComponentProps } from "react";
import { cn } from "@/lib/cn";
const base =
  "inline-flex min-h-11 items-center justify-center gap-2 rounded-xl px-5 text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50";
const variants = {
  primary: "bg-action text-on-action hover:bg-action-hover",
  secondary:
    "border border-border bg-surface text-text hover:bg-surface-brand-soft",
  ghost: "text-action hover:bg-surface-brand-soft",
};
export function Button({
  variant = "primary",
  className,
  ...props
}: ComponentProps<"button"> & { variant?: keyof typeof variants }) {
  return (
    <button className={cn(base, variants[variant], className)} {...props} />
  );
}
export function ButtonLink({
  variant = "primary",
  className,
  ...props
}: ComponentProps<typeof Link> & { variant?: keyof typeof variants }) {
  return <Link className={cn(base, variants[variant], className)} {...props} />;
}
