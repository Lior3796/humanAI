import Link from "next/link";
import { NAV_ITEMS, isNavItemActive, type NavItemId } from "./nav-items";

export type NavBadges = Partial<Record<NavItemId, number>>;

const itemBase =
  "flex h-9 items-center gap-2.5 rounded-sm px-3 text-body hover:text-chrome-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-chrome-ink";

/**
 * The sidebar's main navigation (`.nav` / `.nav-on` in the design).
 * Pure markup: `pathname` is null while the current URL is not known yet.
 */
export function NavList({
  pathname,
  badges,
}: {
  pathname: string | null;
  badges?: NavBadges;
}) {
  return (
    <nav aria-label="ניווט ראשי" className="flex flex-col gap-0.5">
      {NAV_ITEMS.map((item) => {
        const active = pathname !== null && isNavItemActive(item, pathname);
        const badge = badges?.[item.id];
        const Icon = item.icon;
        return (
          <Link
            key={item.id}
            href={item.href}
            aria-current={active ? "page" : undefined}
            className={`${itemBase} ${active ? "bg-chrome-ink/8 text-chrome-ink" : "text-chrome-ink/80"}`}
          >
            <Icon
              aria-hidden
              size={18}
              strokeWidth={1.5}
              className="shrink-0"
            />
            <span className="flex-1">{item.label}</span>
            {badge ? (
              <span className="inline-flex h-5 items-center rounded-sm bg-signal px-2 text-label font-bold text-on-signal">
                {badge}
              </span>
            ) : null}
          </Link>
        );
      })}
    </nav>
  );
}
