import { Bell, Search } from "lucide-react";
import type { ReactNode } from "react";

/**
 * The top bar of every in-app screen: breadcrumb, title, search, bell and the
 * screen's main action (`actions`).
 */
export function PageHeader({
  breadcrumb,
  title,
  actions,
}: {
  breadcrumb: ReactNode;
  title: ReactNode;
  actions?: ReactNode;
}) {
  return (
    <header className="flex flex-wrap items-center gap-4 border-b border-line px-8 py-4">
      <div className="min-w-0 grow basis-80">
        <div className="text-label font-normal text-muted">{breadcrumb}</div>
        <h1 className="text-h1">{title}</h1>
      </div>
      <label className="flex h-10 w-60 items-center gap-2 rounded-sm border border-line bg-surface px-3 text-muted focus-within:outline-2 focus-within:outline-offset-2">
        <Search aria-hidden size={16} strokeWidth={1.5} className="shrink-0" />
        <input
          type="search"
          aria-label="חיפוש"
          placeholder="חיפוש או ⌘K"
          className="w-full border-0 bg-transparent text-body text-ink outline-none placeholder:text-muted"
        />
      </label>
      {/* Switch to components/ui Button once #2 lands. */}
      <button
        type="button"
        aria-label="התראות"
        className="inline-flex min-h-10 items-center rounded-md border border-line bg-surface-raised px-2.5 text-ink focus-visible:outline-2 focus-visible:outline-offset-2"
      >
        <Bell aria-hidden size={18} strokeWidth={1.5} />
      </button>
      {actions}
    </header>
  );
}

/** The padded content area under the top bar. */
export function PageBody({ children }: { children: ReactNode }) {
  return (
    <div className="flex min-w-0 flex-1 flex-col gap-6 px-8 py-6">
      {children}
    </div>
  );
}
