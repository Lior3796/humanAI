import type { ComponentProps, ReactNode } from "react";
import { Avatar } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";

/**
 * AgentTreeNode from design/screens/10-agent-tree.html
 * (design/components/agent-tree-node.png): a 240px `.card` with padding 14 and
 * gap 8; an agent avatar, the name and a status chip, a subtitle and the cost.
 * `root` is the black card of the main agent.
 */
export function AgentTreeNode({
  name,
  subtitle,
  costUsd,
  chip,
  chipAi = false,
  root = false,
  className,
  ...props
}: Omit<ComponentProps<"div">, "children"> & {
  name: ReactNode;
  subtitle: ReactNode;
  /** e.g. "0.38", shown as "$0.38". */
  costUsd: string;
  chip: ReactNode;
  /** Lime chip, while the agent works. */
  chipAi?: boolean;
  root?: boolean;
}) {
  const secondary = root ? "text-ground/80" : "text-muted";
  return (
    <div
      data-slot="agent-tree-node"
      data-root={root || undefined}
      className={cn(
        "box-border flex w-60 flex-col gap-2 rounded-md border p-3.5",
        root
          ? "border-ink bg-ink text-ground"
          : "border-line bg-surface-raised text-ink",
        className,
      )}
      {...props}
    >
      <div className="flex items-center gap-2">
        <Avatar
          kind="agent"
          name={typeof name === "string" ? name : undefined}
        />
        <b className="flex-1 truncate text-body">{name}</b>
        <Badge variant={chipAi ? "ai" : "default"}>{chip}</Badge>
      </div>
      <div className={cn("truncate text-small", secondary)}>{subtitle}</div>
      <div className={cn("font-mono text-label font-normal", secondary)}>
        ${costUsd}
      </div>
    </div>
  );
}
