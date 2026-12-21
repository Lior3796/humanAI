import type { ReactNode } from "react";
import { Sidebar } from "@/components/app-shell/sidebar";

// AppShell: the black sidebar sits first, so in RTL it is on the right.
export default function AppLayout({ children }: { children: ReactNode }) {
  return (
    <div className="flex min-h-dvh">
      <Sidebar />
      <main className="flex min-w-0 flex-1 flex-col">{children}</main>
    </div>
  );
}
