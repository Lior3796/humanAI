"use client";

import { useEffect, useRef, type ReactNode } from "react";
import { cn } from "@/lib/utils";

/**
 * A modal dialog from design/screens/08-create-agent.html: an ink backdrop at
 * 55%, and a `.card` panel (max 980px, radius-lg, the modal shadow) with a
 * header, a body and a footer. Only modals and drawers get a shadow.
 *
 * It covers the whole viewport, sidebar included. Escape calls `onClose`;
 * focus moves into the panel when it opens, unless a field in it has autoFocus.
 */
export function Modal({
  labelledBy,
  onClose,
  header,
  footer,
  children,
  className,
}: {
  /** Id of the element (usually the h1) that names the dialog. */
  labelledBy: string;
  onClose: () => void;
  header: ReactNode;
  footer?: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  const panel = useRef<HTMLDivElement>(null);
  const close = useRef(onClose);
  useEffect(() => {
    close.current = onClose;
  }, [onClose]);

  useEffect(() => {
    // A field with autoFocus already has it.
    if (!panel.current?.contains(document.activeElement)) {
      panel.current?.focus();
    }
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") close.current();
    };
    document.addEventListener("keydown", onKey);
    const overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = overflow;
    };
  }, []);

  return (
    <div
      data-slot="modal-backdrop"
      className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-ink/55 px-6 py-8"
    >
      <div
        ref={panel}
        role="dialog"
        aria-modal="true"
        aria-labelledby={labelledBy}
        tabIndex={-1}
        className={cn(
          "flex w-full max-w-245 flex-col rounded-lg border border-line bg-surface-raised text-ink shadow-modal outline-none",
          className,
        )}
      >
        <div className="flex items-center gap-3 border-b border-line px-6 py-5">
          {header}
        </div>
        {children}
        {footer ? (
          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-line px-6 py-4">
            {footer}
          </div>
        ) : null}
      </div>
    </div>
  );
}
