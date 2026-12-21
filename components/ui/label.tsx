import type { ComponentProps } from "react";
import { cn } from "@/lib/utils";

/** `.lbl` from design/screens: block, 12px/500, 6px above the field. */
export function Label({ className, ...props }: ComponentProps<"label">) {
  return (
    <label
      data-slot="label"
      className={cn("mb-1.5 block text-label text-ink", className)}
      {...props}
    />
  );
}
