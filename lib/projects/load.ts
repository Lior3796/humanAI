import "server-only";
import {
  createProject,
  loadProjects,
  type ProjectSummary,
  type ProjectsData,
} from "@/db/projects";
import { asUser, currentUserId } from "@/lib/db/as-user";
import { isValidProjectName, normalizeProjectName } from "./format";

export type ProjectsResult =
  | { status: "ok"; data: ProjectsData }
  | { status: "signed_out" }
  | { status: "no_workspace" };

/** The projects list for the signed-in user, read under RLS. */
export async function loadProjectsForCurrentUser(): Promise<ProjectsResult> {
  const userId = await currentUserId();
  if (!userId) return { status: "signed_out" };
  const data = await asUser(userId, (tx) => loadProjects(tx, userId));
  return data ? { status: "ok", data } : { status: "no_workspace" };
}

export type CreateResult =
  | { status: "ok"; project: ProjectSummary }
  | { status: "invalid_name" | "signed_out" | "no_workspace" | "forbidden" };

/** Creates a project as the signed-in user, under RLS. */
export async function createProjectForCurrentUser(
  rawName: unknown,
): Promise<CreateResult> {
  const name = normalizeProjectName(rawName);
  if (!isValidProjectName(name)) return { status: "invalid_name" };
  const userId = await currentUserId();
  if (!userId) return { status: "signed_out" };
  return asUser(userId, (tx) => createProject(tx, userId, name));
}
