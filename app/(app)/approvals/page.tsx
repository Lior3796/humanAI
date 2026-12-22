import {
  dehydrate,
  HydrationBoundary,
  QueryClient,
} from "@tanstack/react-query";
import { io } from "next/cache";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import {
  ApprovalsSkeleton,
  ApprovalsView,
} from "@/components/approvals/approvals-view";
import { loadApprovalsForCurrentUser } from "@/lib/approvals/load";
import { approvalsQueryKey } from "@/lib/approvals/query";

// Screen 11 (design/screens/11-approvals.html). The data is read on the server
// and handed to TanStack Query, which refetches it from /api/approvals.
export default function ApprovalsPage() {
  return (
    <Suspense fallback={<ApprovalsSkeleton />}>
      <PrefetchedApprovals />
    </Suspense>
  );
}

async function PrefetchedApprovals() {
  await io();
  const result = await loadApprovalsForCurrentUser();
  if (result.status === "signed_out") redirect("/login");
  if (result.status === "no_workspace") redirect("/onboarding");

  const queryClient = new QueryClient();
  queryClient.setQueryData(approvalsQueryKey, result.data);

  return (
    <HydrationBoundary state={dehydrate(queryClient)}>
      <ApprovalsView />
    </HydrationBoundary>
  );
}
