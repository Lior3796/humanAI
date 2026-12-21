import type { ReactNode } from "react";
import { PageBody, PageHeader } from "./page-header";

/** A screen that is not built yet: its top bar and a pointer to its design file. */
export function ScreenPlaceholder({
  breadcrumb,
  title,
  screen,
  actions,
}: {
  breadcrumb: ReactNode;
  title: ReactNode;
  /** File name in design/screens/, without `.html`. */
  screen: string;
  actions?: ReactNode;
}) {
  return (
    <>
      <PageHeader breadcrumb={breadcrumb} title={title} actions={actions} />
      <PageBody>
        <p className="text-body text-muted">
          המסך ייבנה לפי{" "}
          <span className="font-mono text-mono">
            design/screens/{screen}.html
          </span>
        </p>
      </PageBody>
    </>
  );
}
