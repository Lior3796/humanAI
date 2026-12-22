import {
  Bot,
  Folder,
  House,
  Inbox,
  Kanban,
  Settings,
  type LucideIcon,
} from "lucide-react";

/** Until projects come from the database, the board link opens this demo project. */
export const DEMO_PROJECT_ID = "marketing-q1";

export type NavItemId =
  "dashboard" | "projects" | "board" | "agents" | "approvals" | "settings";

export type NavItem = {
  id: NavItemId;
  label: string;
  href: string;
  icon: LucideIcon;
  /** Pathnames (from the screen map in design/DESIGN.md) that mark this item active. */
  match: RegExp[];
};

// Order, labels and icons follow the sidebar in design/screens/03-dashboard.html.
// Active states follow the `.nav-on` item of every screen in design/screens/.
export const NAV_ITEMS: readonly NavItem[] = [
  {
    id: "dashboard",
    label: "דשבורד",
    href: "/",
    icon: House,
    match: [/^\/$/],
  },
  {
    id: "projects",
    label: "פרויקטים",
    href: "/projects",
    icon: Folder,
    match: [/^\/projects\/?$/],
  },
  {
    id: "board",
    label: "לוח משימות",
    // Redirects to the board of the user's first project.
    href: "/board",
    icon: Kanban,
    match: [
      /^\/board\/?$/,
      /^\/projects\/[^/]+\/(board|list)\/?$/,
      /^\/tasks\/[^/]+\/?$/,
      /^\/tasks\/[^/]+\/agent\/new\/?$/,
    ],
  },
  {
    id: "agents",
    label: "סוכנים",
    href: "/agents",
    icon: Bot,
    match: [
      /^\/agents\/?$/,
      /^\/runs\/[^/]+\/?$/,
      /^\/tasks\/[^/]+\/agents\/?$/,
    ],
  },
  {
    id: "approvals",
    label: "אישורים",
    href: "/approvals",
    icon: Inbox,
    match: [/^\/approvals\/?$/],
  },
  {
    id: "settings",
    label: "הגדרות",
    href: "/settings",
    icon: Settings,
    match: [/^\/settings\/?$/],
  },
];

export function isNavItemActive(item: NavItem, pathname: string): boolean {
  return item.match.some((pattern) => pattern.test(pathname));
}

export function activeNavItemId(pathname: string): NavItemId | null {
  return NAV_ITEMS.find((item) => isNavItemActive(item, pathname))?.id ?? null;
}
