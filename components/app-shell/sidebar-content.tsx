"use client";

import { useIsMutating, useQuery, useQueryClient } from "@tanstack/react-query";
import { usePathname } from "next/navigation";
import { Suspense, useEffect, useRef } from "react";
import type { SidebarData } from "@/db/sidebar";
import { approvalsQuery, decisionMutationKey } from "@/lib/approvals/query";
import { sidebarQuery, sidebarQueryKey } from "@/lib/sidebar/query";
import { ActiveAgents } from "./active-agents";
import { NavList } from "./nav-list";
import { DEMO_ACTIVE_AGENTS } from "./placeholder-data";
import { SidebarNav } from "./sidebar-nav";

/**
 * The navigation and signed-in user, kept up to date by TanStack Query: it
 * polls, and refetches on every in-app navigation. On /approvals the badge is
 * the length of the queue on screen, so the two always agree.
 */
export function SidebarContent() {
  const queryClient = useQueryClient();
  const pathname = usePathname();
  const deciding = useIsMutating({ mutationKey: decisionMutationKey }) > 0;
  const { data } = useQuery({ ...sidebarQuery, enabled: !deciding });
  // Only reads the cache; the approvals screen does the fetching.
  const { data: queue } = useQuery({ ...approvalsQuery, enabled: false });
  const onScreen =
    pathname === "/approvals" ? queue?.pending.length : undefined;

  // Keep the screen's count when leaving it, until the refetch below is back.
  useEffect(() => {
    if (onScreen === undefined) return;
    queryClient.setQueryData<SidebarData>(
      sidebarQueryKey,
      (old) => old && { ...old, pendingApprovals: onScreen },
    );
  }, [queryClient, onScreen]);

  const lastPathname = useRef(pathname);
  useEffect(() => {
    if (lastPathname.current === pathname) return;
    lastPathname.current = pathname;
    void queryClient.invalidateQueries({ queryKey: sidebarQueryKey });
  }, [queryClient, pathname]);

  return (
    <SidebarSections
      data={
        data && { ...data, pendingApprovals: onScreen ?? data.pendingApprovals }
      }
    />
  );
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
