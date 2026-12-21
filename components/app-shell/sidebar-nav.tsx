"use client";

import { usePathname } from "next/navigation";
import { NavList, type NavBadges } from "./nav-list";

/** NavList with the active item taken from the current URL. */
export function SidebarNav({ badges }: { badges?: NavBadges }) {
  const pathname = usePathname();
  return <NavList pathname={pathname} badges={badges} />;
}
