import {
  dehydrate,
  HydrationBoundary,
  QueryClient,
} from "@tanstack/react-query";
import { io } from "next/cache";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import {
  DashboardSkeleton,
  DashboardView,
} from "@/components/dashboard/dashboard-view";
import { loadDashboardForCurrentUser } from "@/lib/dashboard/load";
import { dashboardQueryKey } from "@/lib/dashboard/query";

// Screen 03 (design/screens/03-dashboard.html). The data is read on the server
// and handed to TanStack Query, which refetches it from /api/dashboard.
export default function DashboardPage() {
  return (
    <Suspense fallback={<DashboardSkeleton />}>
      <PrefetchedDashboard />
    </Suspense>
  );
}

async function PrefetchedDashboard() {
  // Per-request data (session, clock): render at request time.
  await io();
  const result = await loadDashboardForCurrentUser();
  if (result.status === "signed_out") redirect("/login");
  if (result.status === "no_workspace") redirect("/onboarding");

  const queryClient = new QueryClient();
  queryClient.setQueryData(dashboardQueryKey, result.data);

  return (
    <HydrationBoundary state={dehydrate(queryClient)}>
      <DashboardView />
    </HydrationBoundary>
  );
}
