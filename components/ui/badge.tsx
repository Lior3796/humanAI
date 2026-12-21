import { cva, type VariantProps } from "class-variance-authority";
import type { ComponentProps } from "react";
import { cn } from "@/lib/utils";

/**
 * `.chip` / `.chip-ink` / `.chip-ai` from design/screens.
 * height 24, padding 0 8, gap 4, radius-sm, 12px/500.
 * `ai` (lime) is for agent things only.
 */
export const badgeVariants = cva(
  "inline-flex h-6 shrink-0 items-center gap-1 rounded-sm border px-2 text-label whitespace-nowrap [&_svg]:size-3 [&_svg]:shrink-0",
  {
    variants: {
      variant: {
        default: "border-line bg-surface text-ink",
        ink: "border-ink bg-ink text-ground",
        ai: "border-signal bg-signal font-bold text-on-signal",
      },
    },
    defaultVariants: {
      variant: "default",
    },
  },
);

export type BadgeProps = ComponentProps<"span"> &
  VariantProps<typeof badgeVariants>;

export function Badge({ className, variant, ...props }: BadgeProps) {
  return (
    <span
      data-slot="badge"
      data-variant={variant ?? "default"}
      className={cn(badgeVariants({ variant }), className)}
      {...props}
    />
  );
}
