import { Bot } from "lucide-react";
import { Suspense } from "react";
import { ActiveAgents } from "./active-agents";
import { NavList } from "./nav-list";
import {
  DEMO_ACTIVE_AGENTS,
  DEMO_PENDING_APPROVALS,
  DEMO_USER,
  DEMO_WORKSPACE,
} from "./placeholder-data";
import { SidebarNav } from "./sidebar-nav";

const badges = { approvals: DEMO_PENDING_APPROVALS };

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
      {/*
        usePathname suspends while prerendering routes with unknown dynamic
        params (cacheComponents), so the fallback is the same list with no
        active item.
      */}
      <Suspense fallback={<NavList pathname={null} badges={badges} />}>
        <SidebarNav badges={badges} />
      </Suspense>
      <ActiveAgents agents={DEMO_ACTIVE_AGENTS} user={DEMO_USER} />
    </aside>
  );
}
