import type { ComponentProps, ReactNode } from "react";
import { cn } from "@/lib/utils";
import { Avatar } from "./avatar";

type ApprovalItemProps = Omit<ComponentProps<"article">, "title"> & {
  /** The task number and title, e.g. "כתיבת דף נחיתה" with its number. */
  taskLine: ReactNode;
  /** "סוכן תוכן: מבקש לסמן את המשימה כהושלמה" */
  title: ReactNode;
  /** "landing-page.md · 1,240 מילים" */
  details?: ReactNode;
  /** Name of the asking agent, for the avatar's label. */
  agentName?: string;
  /** "$1.92": every agent action shows its cost. */
  cost: ReactNode;
  /** "לפני שעה" */
  time: ReactNode;
  /** Buttons at the end: צפייה, דחייה, אישור. */
  actions?: ReactNode;
};

/**
 * ApprovalItem from design/screens/11-approvals.html
 * (design/components/approval-item.png): a card with padding 20 and gap 16,
 * the agent avatar and three lines, the cost and age, then the actions.
 */
export function ApprovalItem({
  className,
  taskLine,
  title,
  details,
  agentName,
  cost,
  time,
  actions,
  ...props
}: ApprovalItemProps) {
  return (
    <article
      data-slot="approval-item"
      className={cn(
        "flex flex-wrap items-center gap-4 rounded-md border border-line bg-surface-raised p-5 text-ink",
        className,
      )}
      {...props}
    >
      <div className="flex min-w-0 grow basis-105 gap-3">
        <Avatar kind="agent" name={agentName} />
        <div className="flex min-w-0 flex-col gap-1">
          <div className="text-small text-muted">{taskLine}</div>
          <div className="text-body font-bold">{title}</div>
          {details ? (
            <div className="text-small text-muted">{details}</div>
          ) : null}
        </div>
      </div>
      <div className="flex flex-col items-end gap-0.5">
        <span className="font-mono text-mono">{cost}</span>
        <span className="text-label font-normal text-muted">{time}</span>
      </div>
      {actions ? <div className="flex gap-2">{actions}</div> : null}
    </article>
  );
}
