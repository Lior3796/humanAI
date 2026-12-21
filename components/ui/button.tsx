import { cva, type VariantProps } from "class-variance-authority";
import type { ComponentProps } from "react";
import { cn } from "@/lib/utils";

/**
 * `.btn` / `.btn-ink` / `.btn-signal` from design/screens.
 * min-height 40, padding 0 16, gap 8, radius-md, 1px line border.
 * `signal` (lime) is for AI actions only, at most one per screen.
 */
export const buttonVariants = cva(
  [
    "inline-flex shrink-0 cursor-pointer items-center gap-2 rounded-md border font-sans text-body font-medium whitespace-nowrap no-underline transition-colors select-none",
    "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink",
    "disabled:pointer-events-none disabled:opacity-50 aria-disabled:pointer-events-none aria-disabled:opacity-50",
    "[&_svg]:pointer-events-none [&_svg]:size-4 [&_svg]:shrink-0",
  ],
  {
    variants: {
      variant: {
        default: "border-line bg-surface-raised text-ink hover:bg-surface",
        ink: "border-ink bg-ink text-ground hover:border-ink/85 hover:bg-ink/85",
        signal:
          "border-signal bg-signal font-bold text-on-signal hover:border-signal/85 hover:bg-signal/85",
        ghost: "border-transparent bg-transparent text-ink hover:bg-surface",
      },
      size: {
        default: "min-h-10 px-4",
        lg: "min-h-11 justify-center px-4",
        icon: "min-h-10 px-2.5",
        "icon-sm": "min-h-7 px-1.5",
      },
    },
    defaultVariants: {
      variant: "default",
      size: "default",
    },
  },
);

export type ButtonProps = ComponentProps<"button"> &
  VariantProps<typeof buttonVariants>;

export function Button({
  className,
  variant,
  size,
  type = "button",
  ...props
}: ButtonProps) {
  return (
    <button
      type={type}
      data-slot="button"
      data-variant={variant ?? "default"}
      className={cn(buttonVariants({ variant, size }), className)}
      {...props}
    />
  );
}
