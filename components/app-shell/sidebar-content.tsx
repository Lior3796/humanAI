"use client";

import { useQuery } from "@tanstack/react-query";
import { Suspense } from "react";
import type { SidebarData } from "@/db/sidebar";
import { sidebarQuery } from "@/lib/sidebar/query";
import { ActiveAgents } from "./active-agents";
import { NavList } from "./nav-list";
import { DEMO_ACTIVE_AGENTS } from "./placeholder-data";
import { SidebarNav } from "./sidebar-nav";

/** The navigation and signed-in user, kept up to date by TanStack Query. */
export function SidebarContent() {
  const { data } = useQuery(sidebarQuery);
  return <SidebarSections data={data} />;
}

/** Without `data` (still loading): no approvals badge and no user name. */
export function SidebarSections({ data }: { data?: SidebarData }) {
  const badges = { approvals: data?.pendingApprovals };
  return (
    <>
      {/*
        usePathname suspends while prerendering routes with unknown dynamic
        params (cacheComponents), so the fallback is the same list with no
        active item.
      */}
      <Suspense fallback={<NavList pathname={null} badges={badges} />}>
        <SidebarNav badges={badges} />
      </Suspense>
      <ActiveAgents agents={DEMO_ACTIVE_AGENTS} userName={data?.userName} />
    </>
  );
}
