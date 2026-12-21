import { DEMO_TASK_NUMBER } from "@/components/app-shell/placeholder-data";
import { ScreenPlaceholder } from "@/components/app-shell/screen-placeholder";

export default function CreateAgentPage() {
  return (
    <ScreenPlaceholder
      breadcrumb={`משימה #${DEMO_TASK_NUMBER}`}
      title={`סוכן חדש למשימה #${DEMO_TASK_NUMBER}`}
      screen="08-create-agent"
    />
  );
}
