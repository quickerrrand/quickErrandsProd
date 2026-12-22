import Image from "next/image";
import { cn } from "@/lib/cn";
export function BrandLogo({ className }: { className?: string }) {
  return (
    <span className={cn("relative inline-flex h-9 w-40 shrink-0 overflow-hidden", className)}>
      <Image
        src="/brand/quickerrand-logo2.png"
        alt="QuickErrand"
        fill
        sizes="(min-width: 640px) 12rem, 10rem"
        className="object-cover object-center"
        priority
      />
    </span>
  );
}
