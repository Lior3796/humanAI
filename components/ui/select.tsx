import type { ComponentProps } from "react";
import { cn } from "@/lib/utils";

/**
 * A native `<select>` with the `.field` look from design/screens (screens 02,
 * 13 and 14): 1px line border, radius-sm, 15px/400 on surface-raised, padding
 * 0 12. Full width and min-height 44 by default; pass a className to size it.
 */
export function Select({ className, ...props }: ComponentProps<"select">) {
  return (
    <select
      data-slot="select"
      className={cn(
        "box-border min-h-11 w-full cursor-pointer rounded-sm border border-line bg-surface-raised px-3 font-sans text-body text-ink",
        "focus-visible:border-ink focus-visible:outline-none",
        "aria-invalid:border-danger",
        "disabled:cursor-not-allowed disabled:bg-surface disabled:text-muted",
        className,
      )}
      {...props}
    />
  );
}
