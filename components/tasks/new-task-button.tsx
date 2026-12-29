"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Plus } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useId, useState, type FormEvent } from "react";
import { Button, buttonVariants } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { Label } from "@/components/ui/label";
import { Modal } from "@/components/ui/modal";
import { Select } from "@/components/ui/select";
import { boardQueryKey, postTask } from "@/lib/board/query";
import { dashboardQueryKey } from "@/lib/dashboard/query";
import { projectsQuery, projectsQueryKey } from "@/lib/projects/query";

/**
 * The ink "new task" button of the dashboard and the list view (screens 03 and
 * 06). It opens a form; the new task goes to "לביצוע" and its page opens.
 */
export function NewTaskButton({
  label,
  projectId,
}: {
  label: string;
  /** The project chosen when the form opens; else the first one. */
  projectId?: string;
}) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button variant="ink" onClick={() => setOpen(true)}>
        <Plus aria-hidden strokeWidth={1.5} />
        {label}
      </Button>
      {open ? (
        <NewTaskDialog projectId={projectId} onClose={() => setOpen(false)} />
      ) : null}
    </>
  );
}

function NewTaskDialog({
  projectId,
  onClose,
}: {
  projectId?: string;
  onClose: () => void;
}) {
  const router = useRouter();
  const queryClient = useQueryClient();
  const id = useId();
  const titleId = `${id}-heading`;
  const formId = `${id}-form`;
  const { data, isError, refetch } = useQuery(projectsQuery);
  const [chosen, setChosen] = useState(projectId);
  const [titleError, setTitleError] = useState<string | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);

  const projects = data?.projects ?? [];
  const project = projects.find((p) => p.id === chosen) ?? projects[0];
  const blocked = data && !data.canCreate;
  const empty = data?.canCreate && projects.length === 0;

  const create = useMutation({
    mutationFn: (input: { projectId: string; title: string }) =>
      postTask(input.projectId, input.title, "todo"),
    onSuccess: ({ number }, input) => {
      for (const queryKey of [
        dashboardQueryKey,
        projectsQueryKey,
        boardQueryKey(input.projectId),
        // All lists: a list's key is the id in its URL, not always the UUID.
        ["task-list"],
      ]) {
        void queryClient.invalidateQueries({ queryKey });
      }
      router.push(`/tasks/${number}`);
    },
    onError: (err) =>
      setSaveError(
        err.message === "forbidden"
          ? "אין לך הרשאה להוסיף משימה."
          : "לא הצלחנו להוסיף את המשימה.",
      ),
  });
  // Stays busy after saving, until the task's page replaces this one.
  const saving = create.isPending || create.isSuccess;

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const title = String(new FormData(event.currentTarget).get("title") ?? "")
      .trim()
      .replace(/\s+/g, " ");
    setSaveError(null);
    setTitleError(title ? null : "צריך כותרת למשימה.");
    if (title && project) create.mutate({ projectId: project.id, title });
  }

  return (
    <Modal
      labelledBy={titleId}
      onClose={onClose}
      className="max-w-120"
      header={
        <h1 id={titleId} className="text-h2 font-black">
          משימה חדשה
        </h1>
      }
      footer={
        <>
          <Button onClick={onClose}>ביטול</Button>
          {blocked || empty ? null : (
            <Button
              type="submit"
              form={formId}
              variant="ink"
              disabled={!project || saving}
            >
              יצירת משימה
            </Button>
          )}
        </>
      }
    >
      <div className="flex flex-col gap-4 px-6 py-5">
        {blocked ? (
          <p className="text-body">אין לך הרשאה להוסיף משימה.</p>
        ) : empty ? (
          <>
            <p className="text-body">כדי להוסיף משימה צריך קודם פרויקט.</p>
            <Link href="/projects" className={buttonVariants()}>
              לפרויקטים
            </Link>
          </>
        ) : (
          <form
            id={formId}
            noValidate
            onSubmit={submit}
            className="flex flex-col gap-4"
          >
            <Field
              id={`${id}-title`}
              name="title"
              label="כותרת המשימה"
              maxLength={200}
              autoFocus
              autoComplete="off"
              error={titleError}
            />
            <div>
              <Label htmlFor={`${id}-project`}>פרויקט</Label>
              <Select
                id={`${id}-project`}
                value={project?.id ?? ""}
                disabled={!project}
                onChange={(e) => setChosen(e.target.value)}
              >
                {projects.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </Select>
            </div>
          </form>
        )}
        {isError && !data ? (
          <div role="alert" className="flex items-center gap-3">
            <span className="flex-1 text-small text-danger">
              לא הצלחנו לטעון את הפרויקטים.
            </span>
            <Button onClick={() => refetch()}>נסה שוב</Button>
          </div>
        ) : null}
        {saveError ? (
          <p role="alert" className="text-small text-danger">
            {saveError}
          </p>
        ) : null}
      </div>
    </Modal>
  );
}
