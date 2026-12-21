import { DEMO_TASK_NUMBER } from "@/components/app-shell/placeholder-data";
import { ScreenPlaceholder } from "@/components/app-shell/screen-placeholder";

export default function RunPage() {
  return (
    <ScreenPlaceholder
      breadcrumb={`משימה #${DEMO_TASK_NUMBER} / מחקר מתחרים בשוק`}
      title="ריצה #3 · סוכן מחקר"
      screen="09-agent-run"
    />
  );
}
