import {
  dehydrate,
  HydrationBoundary,
  QueryClient,
} from "@tanstack/react-query";
import { Bot } from "lucide-react";
import { io } from "next/cache";
import { Suspense } from "react";
import { loadSidebarForCurrentUser } from "@/lib/sidebar/load";
import { sidebarQueryKey } from "@/lib/sidebar/query";
import { DEMO_WORKSPACE } from "./placeholder-data";
import { SidebarContent, SidebarSections } from "./sidebar-content";

/** The black sidebar (`chrome`) from design/components/app-shell-sidebar.png. */
export function Sidebar() {
  return (
    <aside className="sticky top-0 flex h-dvh w-58 shrink-0 flex-col gap-5 self-start overflow-y-auto bg-chrome px-3 py-5 text-chrome-ink">
      <div className="px-2">
        <div className="flex items-center gap-2.5">
          <span className="inline-flex size-7 items-center justify-center rounded-sm bg-signal text-on-signal">
            <Bot aria-hidden size={18} strokeWidth={1.5} />
          </span>
          <span className="font-sans text-h2 font-extrabold">HumanAI</span>
        </div>
      </div>
      <div className="flex items-center gap-2 px-2 text-small text-chrome-muted">
        Workspace
        <span className="font-medium text-chrome-ink">{DEMO_WORKSPACE}</span>
      </div>
      <Suspense fallback={<SidebarSections />}>
        <PrefetchedSidebar />
      </Suspense>
    </aside>
  );
}

async function PrefetchedSidebar() {
  await io();
  const data = await loadSidebarForCurrentUser();
  // Signed out: the page itself redirects to /login.
  if (!data) return <SidebarSections />;

  const queryClient = new QueryClient();
  queryClient.setQueryData(sidebarQueryKey, data);

  return (
    <HydrationBoundary state={dehydrate(queryClient)}>
      <SidebarContent />
    </HydrationBoundary>
  );
}
