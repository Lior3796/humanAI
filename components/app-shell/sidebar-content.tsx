"use client";

import {
  notifyManager,
  useIsMutating,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";
import { usePathname } from "next/navigation";
import {
  Suspense,
  useCallback,
  useEffect,
  useRef,
  useSyncExternalStore,
} from "react";
import type { ApprovalsData } from "@/db/approvals";
import type { SidebarData } from "@/db/sidebar";
import { approvalsQueryKey, decisionMutationKey } from "@/lib/approvals/query";
import { sidebarQuery, sidebarQueryKey } from "@/lib/sidebar/query";
import { ActiveAgents } from "./active-agents";
import { NavList } from "./nav-list";
import { SidebarNav } from "./sidebar-nav";

/**
 * How many requests the cached approvals queue has pending, if it is loaded.
 * Reads the cache without `useQuery`, which would create an empty query before
 * the approvals page delivers its data.
 */
function useCachedQueueLength(): number | undefined {
  const queryClient = useQueryClient();
  return useSyncExternalStore(
    useCallback(
      (onChange) =>
        queryClient
          .getQueryCache()
          .subscribe(notifyManager.batchCalls(onChange)),
      [queryClient],
    ),
    () =>
      queryClient.getQueryData<ApprovalsData>(approvalsQueryKey)?.pending
        .length,
    () => undefined,
  );
}

/**
 * The workspace, navigation, active agents and signed-in user, kept up to date by TanStack Query: it
 * polls, and refetches on every in-app navigation. On /approvals the badge is
 * the length of the queue on screen, so the two always agree.
 */
export function SidebarContent() {
  const queryClient = useQueryClient();
  const pathname = usePathname();
  const deciding = useIsMutating({ mutationKey: decisionMutationKey }) > 0;
  const { data } = useQuery({ ...sidebarQuery, enabled: !deciding });
  const queueLength = useCachedQueueLength();
  const onScreen = pathname === "/approvals" ? queueLength : undefined;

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

/**
 * Without `data` (still loading): no workspace name, approvals badge, agents or
 * user name.
 */
export function SidebarSections({ data }: { data?: SidebarData }) {
  const badges = { approvals: data?.pendingApprovals };
  return (
    <>
      <div className="flex items-center gap-2 px-2 text-small text-chrome-muted">
        Workspace
        <span className="min-w-0 truncate font-medium text-chrome-ink">
          {data?.workspaceName}
        </span>
      </div>
      {/*
        usePathname suspends while prerendering routes with unknown dynamic
        params (cacheComponents), so the fallback is the same list with no
        active item.
      */}
      <Suspense fallback={<NavList pathname={null} badges={badges} />}>
        <SidebarNav badges={badges} />
      </Suspense>
      <ActiveAgents
        agents={data?.activeAgents ?? []}
        userName={data?.userName}
      />
    </>
  );
}
