import type { ComponentProps, ReactNode } from "react";
import { cn } from "@/lib/utils";

export type RunLogEntry = {
  id: string;
  /** "09:14:02". */
  time: string;
  kind: "thought" | "tool" | "result";
  /** The line itself, e.g. `create_subtask("…")` for a tool call. */
  content: string;
};

type RunLogProps = Omit<ComponentProps<"section">, "title"> & {
  entries: RunLogEntry[];
  /** "יומן חי". */
  title?: ReactNode;
  /** Text at the end of the title row, e.g. "14 צעדים · מתעדכן בזמן אמת". */
  caption?: ReactNode;
  /** Lime dot before the title while the run is live. */
  live?: boolean;
  /** Shown when there are no entries yet. */
  empty?: ReactNode;
};

/**
 * RunLog from design/screens/09-agent-run.html (design/components/run-log.png):
 * the black card with the agent's steps in IBM Plex Mono, one row per step:
 * time, kind (tool in lime) and the line. Tool calls read left to right.
 */
export function RunLog({
  entries,
  title = "יומן חי",
  caption,
  live = false,
  empty = "עוד אין צעדים.",
  className,
  ...props
}: RunLogProps) {
  return (
    <section
      data-slot="run-log"
      className={cn(
        "flex flex-col gap-2 rounded-md bg-chrome px-5 py-4 text-chrome-ink",
        className,
      )}
      {...props}
    >
      <div className="flex items-center gap-2.5">
        <span
          aria-hidden
          className={cn(
            "size-2 rounded-pill",
            live ? "bg-signal" : "bg-chrome-muted",
          )}
        />
        <h2 className="font-sans text-body font-bold">{title}</h2>
        {caption ? (
          <span className="ms-auto text-small text-chrome-muted">
            {caption}
          </span>
        ) : null}
      </div>
      {entries.length === 0 ? (
        <p className="py-2 font-mono text-mono text-chrome-muted">{empty}</p>
      ) : (
        <ol
          aria-live="polite"
          aria-label="צעדי הריצה"
          className="font-mono text-mono"
        >
          {entries.map((e) => (
            <li
              key={e.id}
              className="flex gap-3 border-b border-chrome-ink/12 py-2"
            >
              <span className="w-16 flex-none text-chrome-muted">{e.time}</span>
              <span
                className={cn(
                  "w-16 flex-none",
                  e.kind === "tool" ? "text-signal" : "text-chrome-muted",
                )}
              >
                {e.kind}
              </span>
              <span
                dir={e.kind === "tool" ? "ltr" : "rtl"}
                className={cn(
                  "min-w-0 flex-1 break-words",
                  e.kind === "tool" ? "text-end" : "text-start",
                )}
              >
                {e.content}
              </span>
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}
