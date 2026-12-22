import { ArrowDown, ArrowUp } from "lucide-react";
import type { ComponentProps } from "react";
import { cn } from "@/lib/utils";

/**
 * `DataTable` from design/DESIGN.md: a `.card` that scrolls sideways around a
 * full-width table. `Th` / `Td` are the `.th` / `.td` cells:
 * head 12px/500 muted on surface, padding 10 12; body 14px, padding 12;
 * both with a 1px line under them, aligned to the start.
 */
export function DataTable({
  className,
  tableClassName,
  label,
  children,
  ...props
}: ComponentProps<"div"> & {
  tableClassName?: string;
  /** Accessible name of the table. */
  label?: string;
}) {
  return (
    <div
      data-slot="data-table"
      className={cn(
        "overflow-x-auto rounded-md border border-line bg-surface-raised text-ink",
        className,
      )}
      {...props}
    >
      <table
        aria-label={label}
        className={cn("w-full border-collapse", tableClassName)}
      >
        {children}
      </table>
    </div>
  );
}

export function Th({ className, ...props }: ComponentProps<"th">) {
  return (
    <th
      scope="col"
      className={cn(
        "border-b border-line bg-surface px-3 py-2.5 text-start text-label text-muted",
        className,
      )}
      {...props}
    />
  );
}

export function Td({ className, ...props }: ComponentProps<"td">) {
  return (
    <td
      className={cn(
        "border-b border-line p-3 text-start align-middle text-body",
        className,
      )}
      {...props}
    />
  );
}

/**
 * A `Th` whose label is a button that sorts by the column. `direction` is set
 * on the column the table is sorted by; it fills `aria-sort` and shows a small
 * arrow.
 */
export function SortTh({
  children,
  direction,
  onSort,
  ...props
}: Omit<ComponentProps<"th">, "onClick"> & {
  direction?: "asc" | "desc";
  onSort: () => void;
}) {
  const Arrow = direction === "desc" ? ArrowDown : ArrowUp;
  return (
    <Th
      aria-sort={
        direction === "asc"
          ? "ascending"
          : direction === "desc"
            ? "descending"
            : undefined
      }
      {...props}
    >
      <button
        type="button"
        onClick={onSort}
        className={cn(
          "inline-flex cursor-pointer items-center gap-1 rounded-sm text-label hover:text-ink focus-visible:outline-2 focus-visible:outline-offset-2",
          direction && "text-ink",
        )}
      >
        {children}
        {direction ? <Arrow aria-hidden size={12} strokeWidth={1.5} /> : null}
      </button>
    </Th>
  );
}
