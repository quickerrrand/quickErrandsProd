import Image from "next/image";
import { cn } from "@/lib/cn";
export function BrandLogo({ className }: { className?: string }) {
  return (
    <span className={cn("inline-flex h-10 w-[12.25rem] shrink-0 items-center overflow-hidden", className)}>
      <Image
        src="/brand/quickerrand-logo.png"
        alt="QuickErrand"
        width={420}
        height={140}
        className="h-auto w-[13.1rem] max-w-none origin-left scale-[1.06] object-contain object-left"
        priority
      />
    </span>
  );
}
