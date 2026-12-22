import { Plus } from "lucide-react";
import type { ComponentProps, ReactNode } from "react";
import { Button } from "./button";
import { cn } from "@/lib/utils";

type KanbanColumnProps = Omit<ComponentProps<"section">, "title"> & {
  title: ReactNode;
  count: number;
  /** The "+" in the header; omitted when the user may not add cards. */
  onAdd?: () => void;
};

/**
 * KanbanColumn from design/screens/05-board-kanban.html
 * (design/components/kanban-column.png): a `surface` panel, radius-md,
 * padding 12 and gap 10, with the column name, its count and a "+" button.
 */
export function KanbanColumn({
  title,
  count,
  onAdd,
  className,
  children,
  ...props
}: KanbanColumnProps) {
  return (
    <section
      data-slot="kanban-column"
      className={cn(
        "flex min-w-0 flex-col gap-2.5 rounded-md bg-surface p-3",
        className,
      )}
      {...props}
    >
      <div className="flex min-h-7 items-center justify-between px-1">
        <h2 className="text-body font-black">
          {title} <span className="font-normal text-muted">{count}</span>
        </h2>
        {onAdd ? (
          <Button
            variant="ghost"
            size="icon-sm"
            aria-label="הוספת משימה"
            onClick={onAdd}
          >
            <Plus aria-hidden strokeWidth={1.5} />
          </Button>
        ) : null}
      </div>
      {children}
    </section>
  );
}
