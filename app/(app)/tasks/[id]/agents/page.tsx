import { DEMO_TASK_NUMBER } from "@/components/app-shell/placeholder-data";
import { ScreenPlaceholder } from "@/components/app-shell/screen-placeholder";

export default function AgentTreePage() {
  return (
    <ScreenPlaceholder
      breadcrumb="סוכנים / מחקר מתחרים בשוק"
      title={`עץ סוכנים · משימה #${DEMO_TASK_NUMBER}`}
      screen="10-agent-tree"
    />
  );
}
