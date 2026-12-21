import { queryOptions } from "@tanstack/react-query";
import type { ProjectSummary, ProjectsData } from "@/db/projects";

export const projectsQueryKey = ["projects"] as const;

async function fetchProjects(): Promise<ProjectsData> {
  const res = await fetch("/api/projects", { cache: "no-store" });
  if (!res.ok) throw new Error(`Projects request failed: ${res.status}`);
  return (await res.json()) as ProjectsData;
}

/** Shared by the server prefetch and the client view. */
export const projectsQuery = queryOptions({
  queryKey: projectsQueryKey,
  queryFn: fetchProjects,
  staleTime: 30_000,
});

/** POST /api/projects. Throws with the server's error code on failure. */
export async function postProject(name: string): Promise<ProjectSummary> {
  const res = await fetch("/api/projects", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ name }),
  });
  const body = (await res.json().catch(() => ({}))) as {
    project?: ProjectSummary;
    error?: string;
  };
  if (!res.ok || !body.project) throw new Error(body.error ?? "unknown");
  return body.project;
}
