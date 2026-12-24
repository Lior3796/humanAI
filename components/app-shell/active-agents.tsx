import { LogOut } from "lucide-react";
import Link from "next/link";
import { signOut } from "@/app/auth/actions";
import type { ActiveAgent } from "./placeholder-data";

/** Bottom of the sidebar: agents running now, then the signed-in user. */
export function ActiveAgents({
  agents,
  userName,
}: {
  agents: readonly ActiveAgent[];
  /** Undefined while loading. */
  userName?: string;
}) {
  return (
    <div className="mt-auto flex flex-col gap-2.5 border-t border-chrome-ink/12 px-2 pt-4">
      <div
        id="active-agents-title"
        className="text-label font-normal text-chrome-muted"
      >
        סוכנים פעילים עכשיו
      </div>
      <ul
        aria-labelledby="active-agents-title"
        className="flex flex-col gap-2.5"
      >
        {agents.map((agent) => (
          <li
            key={agent.id}
            className="flex items-center gap-2 text-small text-chrome-ink"
          >
            {/* Agent avatar: switch to components/ui Avatar (kind="agent") once #2 lands. */}
            <span className="inline-flex size-5.5 shrink-0 items-center justify-center rounded-sm bg-signal text-label font-bold text-on-signal">
              AI
            </span>
            {agent.name} · #{agent.taskNumber}
          </li>
        ))}
      </ul>
      <div className="mt-2 flex items-center gap-2.5">
        {/* Human avatar: switch to components/ui Avatar (kind="human") once #2 lands. */}
        <span
          aria-hidden
          className="inline-flex size-7 shrink-0 items-center justify-center rounded-pill bg-chrome-ink text-label font-bold text-chrome"
        >
          {userName?.trim().charAt(0)}
        </span>
        {userName ? (
          <Link
            href="/profile"
            className="min-w-0 truncate rounded-sm text-body text-chrome-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-chrome-ink"
          >
            {userName}
          </Link>
        ) : null}
        <form action={signOut} className="ms-auto">
          <button
            type="submit"
            aria-label="יציאה"
            title="יציאה"
            className="inline-flex size-7 cursor-pointer items-center justify-center rounded-sm text-chrome-muted hover:text-chrome-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-chrome-ink"
          >
            <LogOut aria-hidden size={16} strokeWidth={1.5} />
          </button>
        </form>
      </div>
    </div>
  );
}
