import Image from "next/image";
import { cn } from "@/lib/cn";

/** Profile photo, or initials when there is none. Remote storage URLs are served as-is (no Next image domains configured). */
export function Avatar({ name, src, size = 48, className }: { name: string; src?: string | null; size?: number; className?: string }) {
  const initials = name.split(/\s+/).filter(Boolean).slice(0, 2).map((part) => part[0]?.toUpperCase()).join("") || "?";
  return src ? (
    <Image src={src} alt={`Photo of ${name}`} width={size} height={size} unoptimized className={cn("shrink-0 rounded-full object-cover", className)} style={{ width: size, height: size }} />
  ) : (
    <span aria-hidden="true" className={cn("grid shrink-0 place-items-center rounded-full bg-surface-brand-soft font-semibold text-action", className)} style={{ width: size, height: size, fontSize: size / 2.6 }}>
      {initials}
    </span>
  );
}
