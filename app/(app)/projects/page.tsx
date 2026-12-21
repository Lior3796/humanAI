import {
  dehydrate,
  HydrationBoundary,
  QueryClient,
} from "@tanstack/react-query";
import { io } from "next/cache";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import {
  ProjectsSkeleton,
  ProjectsView,
} from "@/components/projects/projects-view";
import { loadProjectsForCurrentUser } from "@/lib/projects/load";
import { projectsQueryKey } from "@/lib/projects/query";

// Screen 04 (design/screens/04-projects.html). The data is read on the server
// and handed to TanStack Query, which refetches it from /api/projects.
export default function ProjectsPage() {
  return (
    <Suspense fallback={<ProjectsSkeleton />}>
      <PrefetchedProjects />
    </Suspense>
  );
}

async function PrefetchedProjects() {
  await io();
  const result = await loadProjectsForCurrentUser();
  if (result.status === "signed_out") redirect("/login");
  if (result.status === "no_workspace") redirect("/onboarding");

  const queryClient = new QueryClient();
  queryClient.setQueryData(projectsQueryKey, result.data);

  return (
    <HydrationBoundary state={dehydrate(queryClient)}>
      <ProjectsView />
    </HydrationBoundary>
  );
}
