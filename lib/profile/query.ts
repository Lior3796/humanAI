import { queryOptions } from "@tanstack/react-query";
import type { ProfileData, ProfileUpdate } from "@/db/profile";

export const profileQueryKey = ["profile"] as const;

async function fetchProfile(): Promise<ProfileData> {
  const res = await fetch("/api/profile", { cache: "no-store" });
  if (!res.ok) throw new Error(`Profile request failed: ${res.status}`);
  return (await res.json()) as ProfileData;
}

/** Shared by the server prefetch and the client view. */
export const profileQuery = queryOptions({
  queryKey: profileQueryKey,
  queryFn: fetchProfile,
  staleTime: 30_000,
});

/** PUT /api/profile. Throws with the server's error code on failure. */
export async function putProfile(update: ProfileUpdate): Promise<ProfileData> {
  const res = await fetch("/api/profile", {
    method: "PUT",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(update),
  });
  const body = (await res.json().catch(() => ({}))) as ProfileData & {
    error?: string;
  };
  if (!res.ok) throw new Error(body.error ?? "unknown");
  return body;
}
