import { queryOptions } from "@tanstack/react-query";
import type { SidebarData } from "@/db/sidebar";

export const sidebarQueryKey = ["sidebar"] as const;

async function fetchSidebar(): Promise<SidebarData> {
  const res = await fetch("/api/sidebar", { cache: "no-store" });
  if (!res.ok) throw new Error(`Sidebar request failed: ${res.status}`);
  return (await res.json()) as SidebarData;
}

/** Shared by the server prefetch and the client sidebar. */
export const sidebarQuery = queryOptions({
  queryKey: sidebarQueryKey,
  queryFn: fetchSidebar,
  staleTime: 30_000,
});
