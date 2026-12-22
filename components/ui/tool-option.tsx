import type { ComponentProps } from "react";
import { cn } from "@/lib/utils";
import { Badge } from "./badge";

/**
 * One row of the "כלים מותרים" list (design/components/agent-form.png, screen
 * 08): a bordered checkbox row with the tool's mono name, what it does, and a
 * "חיצוני" chip for tools that reach outside HumanAI.
 */
export function ToolOption({
  name,
  label,
  external = false,
  className,
  ...input
}: Omit<ComponentProps<"input">, "type" | "name"> & {
  /** The tool's id, e.g. "web_search"; also the checkbox's value. */
  name: string;
  label: string;
  external?: boolean;
}) {
  return (
    <label
      data-slot="tool-option"
      className={cn(
        "flex cursor-pointer items-center gap-2.5 rounded-sm border border-line px-2.5 py-2 text-body has-focus-visible:outline-2 has-focus-visible:outline-offset-2",
        className,
      )}
    >
      <input
        type="checkbox"
        value={name}
        className="size-4 shrink-0 cursor-pointer accent-ink focus-visible:outline-none"
        {...input}
      />
      <span dir="ltr" className="font-mono text-label font-normal">
        {name}
      </span>
      <span className="flex-1 text-small text-muted">{label}</span>
      {external ? <Badge className="h-5">חיצוני</Badge> : null}
    </label>
  );
}
