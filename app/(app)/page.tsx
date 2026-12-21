import { Plus } from "lucide-react";
import Link from "next/link";
import {
  DEMO_TASK_NUMBER,
  DEMO_USER,
  DEMO_WORKSPACE,
} from "@/components/app-shell/placeholder-data";
import { ScreenPlaceholder } from "@/components/app-shell/screen-placeholder";

// Placeholder until the dashboard (design/screens/03-dashboard.html) is built.
export default function DashboardPage() {
  return (
    <ScreenPlaceholder
      breadcrumb={`${DEMO_WORKSPACE} / דשבורד`}
      title={`בוקר טוב, ${DEMO_USER.name}`}
      screen="03-dashboard"
      actions={
        // Switch to components/ui Button (primary) once #2 lands.
        <Link
          href={`/tasks/${DEMO_TASK_NUMBER}`}
          className="inline-flex min-h-10 items-center gap-2 rounded-md border border-ink bg-ink px-4 text-body font-medium text-ground focus-visible:outline-2 focus-visible:outline-offset-2"
        >
          <Plus aria-hidden size={16} strokeWidth={1.5} />
          משימה חדשה
        </Link>
      }
    />
  );
}
