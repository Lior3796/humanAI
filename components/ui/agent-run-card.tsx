import type { ComponentProps, ReactNode } from "react";
import { cn } from "@/lib/utils";
import { Avatar } from "./avatar";
import { Badge } from "./badge";
import { buttonVariants } from "./button";

/**
 * AgentRunCard from design/screens/07-task-detail.html
 * (design/components/agent-run-card.png): the black card of an agent at work.
 * Always on `chrome` (black in both themes), radius-md, padding 16, gap 12,
 * with a lime progress bar for the share of the budget spent.
 */
export function AgentRunCard({
  className,
  name,
  description,
  status,
  live = false,
  progress,
  progressLabel,
  stats,
  cost,
  actions,
  ...props
}: Omit<ComponentProps<"section">, "children"> & {
  name: string;
  /** e.g. "Claude דרך OpenRouter · תקציב $3.00 · אישור לפני סיום" */
  description: ReactNode;
  /** Status chip text, e.g. "רץ". */
  status: string;
  /** A live run: the chip is lime. */
  live?: boolean;
  /** 0 to 100. */
  progress: number;
  progressLabel: string;
  /** e.g. "3 סוכני משנה · 14 צעדים" */
  stats: ReactNode;
  /** e.g. "$0.84 / $3.00" */
  cost: ReactNode;
  /** Buttons; use `chromeButton` for the outlined ones. */
  actions?: ReactNode;
}) {
  const pct = Math.min(100, Math.max(0, progress));
  return (
    <section
      data-slot="agent-run-card"
      aria-label={name}
      className={cn(
        "flex flex-col gap-3 rounded-md bg-chrome p-4 text-chrome-ink",
        className,
      )}
      {...props}
    >
      <div className="flex items-center gap-2.5">
        <Avatar kind="agent" name={name} />
        <div className="flex-1">
          <div className="font-bold">{name}</div>
          <div className="text-small text-chrome-ink/80">{description}</div>
        </div>
        <Badge variant={live ? "ai" : "default"}>{status}</Badge>
      </div>
      <div
        role="progressbar"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={Math.round(pct)}
        aria-label={progressLabel}
        className="h-1.5 rounded-pill bg-chrome-ink/15"
      >
        <div
          className="h-1.5 rounded-pill bg-signal"
          style={{ width: `${pct}%` }}
        />
      </div>
      <div className="flex justify-between text-small text-chrome-ink/80">
        <span>{stats}</span>
        <span className="font-mono">{cost}</span>
      </div>
      {actions ? <div className="flex flex-wrap gap-2">{actions}</div> : null}
    </section>
  );
}

/** The outlined white-on-black buttons of the card ("עץ סוכנים", "עצירה"). */
export const chromeButton = cn(
  buttonVariants(),
  "border-chrome-ink/20 bg-transparent text-chrome-ink hover:bg-chrome-ink/10 focus-visible:outline-chrome-ink",
);
