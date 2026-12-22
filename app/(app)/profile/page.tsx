import {
  dehydrate,
  HydrationBoundary,
  QueryClient,
} from "@tanstack/react-query";
import { io } from "next/cache";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import {
  ProfileSkeleton,
  ProfileView,
} from "@/components/profile/profile-view";
import { loadProfileForCurrentUser } from "@/lib/profile/load";
import { profileQueryKey } from "@/lib/profile/query";

// Screen 14 (design/screens/14-profile.html). The data is read on the server
// and handed to TanStack Query, which refetches it from /api/profile.
export default function ProfilePage() {
  return (
    <Suspense fallback={<ProfileSkeleton />}>
      <PrefetchedProfile />
    </Suspense>
  );
}

async function PrefetchedProfile() {
  await io();
  const result = await loadProfileForCurrentUser();
  if (result.status === "signed_out") redirect("/login");
  if (result.status === "no_workspace") redirect("/onboarding");

  const queryClient = new QueryClient();
  queryClient.setQueryData(profileQueryKey, result.data);

  return (
    <HydrationBoundary state={dehydrate(queryClient)}>
      <ProfileView />
    </HydrationBoundary>
  );
}
