import Image from "next/image";
import type { CSSProperties } from "react";
import { cn } from "@/lib/cn";

export function OrbitalLogo({
  className,
  compact = false,
  priority = false,
}: {
  className?: string;
  compact?: boolean;
  priority?: boolean;
}) {
  const size = compact
    ? "clamp(7.5rem, 14vh, 9rem)"
    : "clamp(7.5rem, 18vh, 14rem)";

  return (
    <div
      aria-hidden="true"
      className={cn(
        "relative grid size-[var(--orbital-size)] shrink-0 place-items-center overflow-visible",
        className,
      )}
      style={{ "--orbital-size": size } as CSSProperties}
    >
      <span className="absolute inset-0 rounded-full border-2 border-[#b9f1b9]" />
      <span className="absolute inset-4 rounded-full border-2 border-[#91e38d]" />

      <span className="absolute inset-0 z-20 origin-center animate-[orbital-clockwise_12s_linear_infinite] motion-reduce:animate-none">
        <span className="absolute -top-2 right-[18%] size-4 rounded-full bg-[#8bea32] shadow-[0_5px_14px_rgb(139_234_50_/_0.3)]" />
      </span>
      <span className="absolute inset-4 z-20 origin-center animate-[orbital-counterclockwise_10s_linear_infinite] motion-reduce:animate-none">
        <span className="absolute -top-1 left-[4%] size-3.5 rounded-full bg-[#9bea31] shadow-[0_5px_14px_rgb(155_234_49_/_0.3)]" />
      </span>

      <span className="relative z-10 block size-[42%] overflow-hidden rounded-[22%]">
        <Image
          src="/brand/quickerrand-icon.png"
          alt=""
          fill
          sizes="(min-width: 640px) 6rem, 4.5rem"
          priority={priority}
          className="scale-[2] object-cover"
        />
      </span>
    </div>
  );
}
