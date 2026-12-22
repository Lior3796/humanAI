import { io } from "next/cache";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { firstProjectIdForCurrentUser } from "@/lib/board/load";

// The sidebar's "לוח משימות" opens the board of the user's first project.
export default function BoardRedirectPage() {
  return (
    <Suspense fallback={null}>
      <BoardRedirect />
    </Suspense>
  );
}

async function BoardRedirect(): Promise<null> {
  await io();
  const projectId = await firstProjectIdForCurrentUser();
  if (projectId === "signed_out") redirect("/login");
  redirect(projectId ? `/projects/${projectId}/board` : "/projects");
}
