import { queryOptions } from "@tanstack/react-query";
import type { DashboardData } from "@/db/dashboard";

export const dashboardQueryKey = ["dashboard"] as const;

async function fetchDashboard(): Promise<DashboardData> {
  const res = await fetch("/api/dashboard", { cache: "no-store" });
  if (!res.ok) throw new Error(`Dashboard request failed: ${res.status}`);
  return (await res.json()) as DashboardData;
}

/** Shared by the server prefetch and the client view. */
export const dashboardQuery = queryOptions({
  queryKey: dashboardQueryKey,
  queryFn: fetchDashboard,
  staleTime: 30_000,
});
