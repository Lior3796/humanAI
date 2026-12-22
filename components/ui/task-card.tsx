import Link from "next/link";
import type { ComponentProps } from "react";
import { Avatar } from "./avatar";
import { Badge } from "./badge";
import { cn } from "@/lib/utils";

type TaskCardProps = Omit<ComponentProps<typeof Link>, "children" | "title"> & {
  number: number;
  title: string;
  assigneeKind: "human" | "agent" | null;
  assigneeName?: string | null;
  /** Status chip, e.g. "רץ · 3 סוכני משנה". */
  chip?: string | null;
  /** Lime chip: a live agent run. */
  chipAi?: boolean;
  /** AI cost, e.g. "0.84" (shown as $0.84). */
  costUsd?: string | null;
};

/**
 * TaskCard from design/screens/05-board-kanban.html
 * (design/components/task-card.png): a `.card` with padding 12 and gap 10,
 * the task number and assignee, the title, and the agent chip with its cost.
 */
export function TaskCard({
  number,
  title,
  assigneeKind,
  assigneeName,
  chip,
  chipAi,
  costUsd,
  className,
  ...props
}: TaskCardProps) {
  return (
    <Link
      data-slot="task-card"
      className={cn(
        "flex flex-col gap-2.5 rounded-md border border-line bg-surface-raised p-3 text-ink no-underline hover:border-ink/30",
        "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink",
        className,
      )}
      {...props}
    >
      <div className="flex items-center justify-between">
        <span className="font-mono text-label font-normal text-muted">
          #{number}
        </span>
        {assigneeKind ? (
          <Avatar kind={assigneeKind} name={assigneeName ?? undefined} />
        ) : null}
      </div>
      <div className="text-body font-medium">{title}</div>
      {chip || costUsd ? (
        <div className="flex items-center justify-between">
          {chip ? (
            <Badge variant={chipAi ? "ai" : "default"}>{chip}</Badge>
          ) : (
            <span />
          )}
          {costUsd ? (
            <span className="font-mono text-label font-normal text-muted">
              ${costUsd}
            </span>
          ) : null}
        </div>
      ) : null}
    </Link>
  );
}
