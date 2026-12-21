import type { ComponentProps } from "react";
import { cn } from "@/lib/utils";

/**
 * `.field` from design/screens: full width, min-height 44, padding 0 12,
 * 1px line border, radius-sm, 15px/400 on surface-raised.
 */
export function Input({ className, ...props }: ComponentProps<"input">) {
  return (
    <input
      data-slot="input"
      className={cn(
        "box-border min-h-11 w-full rounded-sm border border-line bg-surface-raised px-3 font-sans text-body text-ink placeholder:text-muted",
        "focus-visible:border-ink focus-visible:outline-none",
        "aria-invalid:border-danger",
        "disabled:cursor-not-allowed disabled:bg-surface disabled:text-muted",
        className,
      )}
      {...props}
    />
  );
}
