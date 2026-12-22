import { io } from "next/cache";
import { notFound, redirect } from "next/navigation";
import { Suspense } from "react";
import { CreateAgentWizard } from "@/components/agents/create-agent-wizard";
import { loadAgentFormForCurrentUser } from "@/lib/agents/create";
import { parseTaskNumber } from "@/lib/tasks/format";

// Screen 08 (design/screens/08-create-agent.html): the "new agent" wizard for
// a task, as a modal. `id` is the task number, e.g. /tasks/142/agent/new.
export default function CreateAgentPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  return (
    <Suspense fallback={null}>
      <Wizard params={params} />
    </Suspense>
  );
}

async function Wizard({ params }: { params: Promise<{ id: string }> }) {
  await io();
  const number = parseTaskNumber((await params).id);
  if (number === null) notFound();
  const result = await loadAgentFormForCurrentUser(number);
  if (result.status === "signed_out") redirect("/login");
  if (result.status === "not_found") notFound();
  // Viewers, and tasks that already have an agent, go back to the task.
  if (!result.data.canEdit || result.data.hasAgent)
    redirect(`/tasks/${number}`);

  return <CreateAgentWizard data={result.data} />;
}
