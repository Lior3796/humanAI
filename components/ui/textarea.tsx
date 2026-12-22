import type { ComponentProps } from "react";
import { cn } from "@/lib/utils";

/**
 * A multi-line `.field` from design/screens/11-approvals.html: full width,
 * min-height 72, padding 10 12, 1px line border, radius-sm, 15px/400.
 */
export function Textarea({ className, ...props }: ComponentProps<"textarea">) {
  return (
    <textarea
      data-slot="textarea"
      className={cn(
        "box-border min-h-18 w-full rounded-sm border border-line bg-surface-raised px-3 py-2.5 font-sans text-body text-ink placeholder:text-muted",
        "focus-visible:border-ink focus-visible:outline-none",
        "aria-invalid:border-danger",
        "disabled:cursor-not-allowed disabled:bg-surface disabled:text-muted",
        className,
      )}
      {...props}
    />
  );
}
