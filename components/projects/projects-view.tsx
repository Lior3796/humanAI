"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Plus } from "lucide-react";
import Link from "next/link";
import { useId, useRef, useState, type FormEvent } from "react";
import { PageBody, PageHeader } from "@/components/app-shell/page-header";
import { Avatar } from "@/components/ui/avatar";
import { Badge, badgeVariants } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Field } from "@/components/ui/field";
import type { ProjectSummary, ProjectsData } from "@/db/projects";
import {
  isValidProjectName,
  matchesFilter,
  normalizeProjectName,
  PROJECT_FILTERS,
  PROJECT_NAME_MAX,
  projectMeta,
  projectProgress,
  type ProjectFilter,
} from "@/lib/projects/format";
import {
  postProject,
  projectsQuery,
  projectsQueryKey,
} from "@/lib/projects/query";
import { cn } from "@/lib/utils";

/** Human avatars on a card before the agent avatar. */
const MAX_PEOPLE = 4;

const cardBase =
  "rounded-md border border-line bg-surface-raised p-5 text-ink no-underline";

/** Screen 04: the projects list, from design/screens/04-projects.html. */
export function ProjectsView() {
  const { data, isPending, isError, refetch } = useQuery(projectsQuery);

  if (isPending) return <ProjectsSkeleton />;
  if (isError) {
    return (
      <>
        <PageHeader breadcrumb="פרויקטים" title="פרויקטים" />
        <PageBody>
          <Card role="alert" className="flex items-center gap-3 p-4">
            <span className="flex-1 text-body">
              לא הצלחנו לטעון את הפרויקטים.
            </span>
            <Button onClick={() => refetch()}>נסה שוב</Button>
          </Card>
        </PageBody>
      </>
    );
  }
  return <Projects data={data} />;
}

/** The top bar and empty cards, while the data loads. */
export function ProjectsSkeleton() {
  return (
    <>
      <PageHeader breadcrumb="פרויקטים" title="פרויקטים" />
      <PageBody>
        <div aria-busy="true" className="grid grid-cols-3 gap-4">
          {Array.from({ length: 3 }, (_, i) => (
            <Card key={i} className="min-h-45" />
          ))}
        </div>
      </PageBody>
    </>
  );
}

export function Projects({ data }: { data: ProjectsData }) {
  const [filter, setFilter] = useState<ProjectFilter>("all");
  const [creating, setCreating] = useState(false);
  const shown = data.projects.filter((p) => matchesFilter(p, filter));

  return (
    <>
      <PageHeader
        breadcrumb={data.workspace.name}
        title="פרויקטים"
        actions={
          data.canCreate ? (
            <Button variant="ink" onClick={() => setCreating(true)}>
              <Plus aria-hidden strokeWidth={1.5} />
              פרויקט חדש
            </Button>
          ) : null
        }
      />
      <PageBody>
        <div
          role="group"
          aria-label="סינון פרויקטים"
          className="flex flex-wrap gap-2"
        >
          {PROJECT_FILTERS.map((f) => {
            const count = data.projects.filter((p) =>
              matchesFilter(p, f.id),
            ).length;
            const on = f.id === filter;
            return (
              <button
                key={f.id}
                type="button"
                aria-pressed={on}
                onClick={() => setFilter(f.id)}
                className={cn(
                  badgeVariants({ variant: on ? "ink" : "default" }),
                  "cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2",
                )}
              >
                {f.label} · {count}
              </button>
            );
          })}
        </div>

        <ul className="grid grid-cols-3 gap-4" aria-label="פרויקטים">
          {shown.map((p) => (
            <li key={p.id} className="flex">
              <ProjectCard project={p} />
            </li>
          ))}
          {data.canCreate ? (
            <li className="flex">
              {creating ? (
                <NewProjectForm onDone={() => setCreating(false)} />
              ) : (
                <button
                  type="button"
                  onClick={() => setCreating(true)}
                  className={cn(
                    cardBase,
                    "flex min-h-55 w-full cursor-pointer flex-col items-center justify-center gap-2 border-dashed text-muted hover:bg-surface focus-visible:outline-2 focus-visible:outline-offset-2",
                  )}
                >
                  <Plus aria-hidden size={24} strokeWidth={1.5} />
                  <span className="text-body">פרויקט חדש מתבנית</span>
                </button>
              )}
            </li>
          ) : null}
        </ul>
        {shown.length === 0 && !data.canCreate ? (
          <p className="text-small text-muted">אין פרויקטים להצגה.</p>
        ) : null}
      </PageBody>
    </>
  );
}

function ProjectCard({ project: p }: { project: ProjectSummary }) {
  const pct = projectProgress(p);
  const people = p.people.slice(0, MAX_PEOPLE);
  const pending = p.id.startsWith("pending:");
  return (
    <Link
      href={`/projects/${p.id}/board`}
      aria-disabled={pending || undefined}
      className={cn(
        cardBase,
        "flex w-full flex-col gap-3.5 hover:bg-surface",
        pending && "pointer-events-none opacity-60",
      )}
    >
      <div className="flex items-start justify-between">
        <h2 className="font-display text-h2 font-black">{p.name}</h2>
        {p.activeAgents > 0 ? <Badge variant="ai">AI</Badge> : null}
      </div>
      <div className="text-small text-muted">{projectMeta(p)}</div>
      <div
        role="progressbar"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={pct}
        aria-label={`${p.name}: ${pct}% הושלם`}
        className="h-1.5 rounded-pill bg-surface"
      >
        <div
          className="h-1.5 rounded-pill bg-ink"
          style={{ width: `${pct}%` }}
        />
      </div>
      <div className="flex items-center justify-between">
        <div className="flex gap-1">
          {people.map((name) => (
            <Avatar key={name} name={name} />
          ))}
          {p.agentCount > 0 ? <Avatar kind="agent" /> : null}
        </div>
        <span className="text-label font-normal text-muted">{pct}% הושלם</span>
      </div>
    </Link>
  );
}

const CREATE_ERRORS: Record<string, string> = {
  invalid_name: "צריך שם לפרויקט.",
  forbidden: "אין לך הרשאה ליצור פרויקט.",
};

/** Inline card that creates a project; it shows in the grid right away. */
function NewProjectForm({ onDone }: { onDone: () => void }) {
  const queryClient = useQueryClient();
  const inputId = useId();
  const inputRef = useRef<HTMLInputElement>(null);
  const [error, setError] = useState<string | null>(null);

  const mutation = useMutation({
    mutationFn: postProject,
    onMutate: async (name) => {
      await queryClient.cancelQueries({ queryKey: projectsQueryKey });
      const previous = queryClient.getQueryData<ProjectsData>(projectsQueryKey);
      const tempId = `pending:${Date.now()}`;
      if (previous) {
        queryClient.setQueryData<ProjectsData>(projectsQueryKey, {
          ...previous,
          projects: [
            ...previous.projects,
            {
              id: tempId,
              name,
              taskCount: 0,
              doneCount: 0,
              activeAgents: 0,
              agentCount: 0,
              people: [],
              mine: true,
            },
          ],
        });
      }
      return { previous, tempId };
    },
    onSuccess: (project, _name, ctx) => {
      queryClient.setQueryData<ProjectsData>(projectsQueryKey, (old) =>
        old
          ? {
              ...old,
              projects: old.projects.map((p) =>
                p.id === ctx?.tempId ? project : p,
              ),
            }
          : old,
      );
      onDone();
    },
    onError: (err, _name, ctx) => {
      if (ctx?.previous) {
        queryClient.setQueryData(projectsQueryKey, ctx.previous);
      }
      setError(CREATE_ERRORS[err.message] ?? "לא הצלחנו ליצור את הפרויקט.");
    },
    onSettled: () =>
      queryClient.invalidateQueries({ queryKey: projectsQueryKey }),
  });

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const name = normalizeProjectName(
      new FormData(event.currentTarget).get("name"),
    );
    if (!isValidProjectName(name)) {
      setError(CREATE_ERRORS.invalid_name!);
      inputRef.current?.focus();
      return;
    }
    setError(null);
    mutation.mutate(name);
  }

  return (
    <form
      aria-label="פרויקט חדש"
      onSubmit={submit}
      className={cn(cardBase, "flex min-h-55 w-full flex-col gap-3.5")}
    >
      <Field
        ref={inputRef}
        id={inputId}
        name="name"
        label="שם הפרויקט"
        placeholder="למשל: השקת מוצר"
        maxLength={PROJECT_NAME_MAX}
        autoFocus
        autoComplete="off"
        error={error}
        onKeyDown={(e) => {
          if (e.key === "Escape") onDone();
        }}
      />
      <div className="mt-auto flex gap-2">
        <Button type="submit" variant="ink" disabled={mutation.isPending}>
          צור פרויקט
        </Button>
        <Button onClick={onDone}>ביטול</Button>
      </div>
    </form>
  );
}
