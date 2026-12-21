import { ArrowDown, ArrowUp } from "lucide-react";
import type { ComponentProps } from "react";
import { cn } from "@/lib/utils";

/**
 * DataTable from design/screens/06-board-list.html: a `.card` that scrolls
 * sideways, holding a full-width table with `.th` head cells and `.td` cells.
 */
export function DataTable({
  className,
  containerClassName,
  ...props
}: ComponentProps<"table"> & { containerClassName?: string }) {
  return (
    <div
      data-slot="data-table"
      className={cn(
        "overflow-x-auto rounded-md border border-line bg-surface-raised text-ink",
        containerClassName,
      )}
    >
      <table className={cn("w-full border-collapse", className)} {...props} />
    </div>
  );
}

/** `.th`: 12px/500 muted on surface, padding 10 12, bottom line. */
export const dataTableHeadClass =
  "border-b border-line bg-surface px-3 py-2.5 text-start text-label text-muted";

/** `.td`: padding 12, bottom line, vertically centred. */
export const dataTableCellClass =
  "border-b border-line p-3 text-start align-middle text-body";

export function DataTableHead({ className, ...props }: ComponentProps<"th">) {
  return (
    <th
      data-slot="data-table-head"
      scope="col"
      className={cn(dataTableHeadClass, className)}
      {...props}
    />
  );
}

/**
 * A head cell whose label is a button that sorts by the column. `direction`
 * is set on the column the table is sorted by; it fills `aria-sort` and shows
 * a small arrow.
 */
export function DataTableSortHead({
  className,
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
    <th
      data-slot="data-table-head"
      scope="col"
      aria-sort={
        direction === "asc"
          ? "ascending"
          : direction === "desc"
            ? "descending"
            : undefined
      }
      className={cn(dataTableHeadClass, className)}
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
    </th>
  );
}

export function DataTableCell({ className, ...props }: ComponentProps<"td">) {
  return (
    <td
      data-slot="data-table-cell"
      className={cn(dataTableCellClass, className)}
      {...props}
    />
  );
}
