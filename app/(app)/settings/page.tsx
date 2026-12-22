import {
  dehydrate,
  HydrationBoundary,
  QueryClient,
} from "@tanstack/react-query";
import { io } from "next/cache";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import {
  SettingsSkeleton,
  SettingsView,
} from "@/components/settings/settings-view";
import { loadSettingsForCurrentUser } from "@/lib/settings/load";
import { settingsQueryKey } from "@/lib/settings/query";

// Screen 13 (design/screens/13-settings.html). The data is read on the server
// and handed to TanStack Query, which refetches it from /api/settings.
export default function SettingsPage() {
  return (
    <Suspense fallback={<SettingsSkeleton />}>
      <PrefetchedSettings />
    </Suspense>
  );
}

async function PrefetchedSettings() {
  await io();
  const result = await loadSettingsForCurrentUser();
  if (result.status === "signed_out") redirect("/login");
  if (result.status === "no_workspace") redirect("/onboarding");

  const queryClient = new QueryClient();
  queryClient.setQueryData(settingsQueryKey, result.data);

  return (
    <HydrationBoundary state={dehydrate(queryClient)}>
      <SettingsView />
    </HydrationBoundary>
  );
}
