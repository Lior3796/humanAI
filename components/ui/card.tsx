import type { ComponentProps } from "react";
import { cn } from "@/lib/utils";

/**
 * `.card` from design/screens: surface-raised, 1px line border, radius-md.
 * Borders, not shadows.
 */
export function Card({ className, ...props }: ComponentProps<"div">) {
  return (
    <div
      data-slot="card"
      className={cn(
        "rounded-md border border-line bg-surface-raised text-ink",
        className,
      )}
      {...props}
    />
  );
}
