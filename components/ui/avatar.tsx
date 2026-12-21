import { cva, type VariantProps } from "class-variance-authority";
import type { ComponentProps } from "react";
import { cn } from "@/lib/utils";

/**
 * `.av` / `.av-ai` from design/screens. 28px, 12px/700; `sm` is the 22px
 * size of the sidebar's "active agents" list.
 * Humans are circles (radius-pill), black or light.
 * Agents are rounded squares (radius-sm) on signal, labelled "AI".
 */
export const avatarVariants = cva(
  "inline-flex flex-none items-center justify-center text-label font-bold select-none",
  {
    variants: {
      kind: {
        human: "rounded-pill",
        agent: "rounded-sm bg-signal text-on-signal",
      },
      size: {
        default: "size-7",
        sm: "size-5.5",
      },
      tone: {
        ink: "",
        light: "",
      },
    },
    compoundVariants: [
      { kind: "human", tone: "ink", className: "bg-ink text-ground" },
      { kind: "human", tone: "light", className: "bg-surface-raised text-ink" },
    ],
    defaultVariants: {
      kind: "human",
      size: "default",
      tone: "ink",
    },
  },
);

type AvatarProps = Omit<ComponentProps<"span">, "children"> &
  VariantProps<typeof avatarVariants> & {
    /** Person's name; the avatar shows its first letter. Ignored for agents. */
    name?: string;
  };

export function Avatar({
  className,
  kind = "human",
  size,
  tone,
  name,
  ...props
}: AvatarProps) {
  const isAgent = kind === "agent";
  const label = isAgent ? "AI" : (name?.trim().charAt(0) ?? "");
  return (
    <span
      data-slot="avatar"
      data-kind={kind}
      role="img"
      aria-label={isAgent ? (name ?? "סוכן AI") : name}
      className={cn(avatarVariants({ kind, size, tone }), className)}
      {...props}
    >
      <span aria-hidden="true">{label}</span>
    </span>
  );
}
