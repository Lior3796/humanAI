import { cva, type VariantProps } from "class-variance-authority";
import type { ComponentProps, ReactNode } from "react";
import { cn } from "@/lib/utils";

/**
 * StatCard from design/screens/03-dashboard.html (design/components/stat-card.png):
 * a `.card` with padding 16 and gap 6, a muted label, a big number and a hint.
 * `ink` is the black card that marks what needs attention.
 * `progress` (0 to 100) adds the 6px budget bar under the hint.
 */
export const statCardVariants = cva(
  "flex flex-col gap-1.5 rounded-md border p-4",
  {
    variants: {
      tone: {
        default: "border-line bg-surface-raised text-ink",
        ink: "border-ink bg-ink text-ground",
      },
    },
    defaultVariants: { tone: "default" },
  },
);

type StatCardProps = Omit<ComponentProps<"div">, "children"> &
  VariantProps<typeof statCardVariants> & {
    label: ReactNode;
    value: ReactNode;
    hint?: ReactNode;
    /** Share filled in the bar under the hint, 0 to 100. */
    progress?: number;
    /** Accessible name of the bar, e.g. "37% מהתקציב". */
    progressLabel?: string;
  };

export function StatCard({
  className,
  tone,
  label,
  value,
  hint,
  progress,
  progressLabel,
  ...props
}: StatCardProps) {
  const ink = tone === "ink";
  const secondary = ink ? "text-ground/80" : "text-muted";
  const pct =
    progress === undefined ? undefined : Math.min(100, Math.max(0, progress));
  return (
    <div
      data-slot="stat-card"
      data-tone={tone ?? "default"}
      className={cn(statCardVariants({ tone }), className)}
      {...props}
    >
      <span className={cn("text-small", secondary)}>{label}</span>
      <span className="font-sans text-h1 font-extrabold">{value}</span>
      {hint ? (
        <span className={cn("text-label font-normal", secondary)}>{hint}</span>
      ) : null}
      {pct !== undefined ? (
        <div
          role="progressbar"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={Math.round(pct)}
          aria-label={progressLabel}
          className="h-1.5 rounded-pill bg-surface"
        >
          <div
            className="h-1.5 rounded-pill bg-ink"
            style={{ width: `${pct}%` }}
          />
        </div>
      ) : null}
    </div>
  );
}
