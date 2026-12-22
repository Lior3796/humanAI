"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Play, X } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useId, useState, type FormEvent } from "react";
import { Avatar } from "@/components/ui/avatar";
import { badgeVariants } from "@/components/ui/badge";
import { Button, buttonVariants } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Modal } from "@/components/ui/modal";
import { Select } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { ToolOption } from "@/components/ui/tool-option";
import type { AgentFormData } from "@/db/create-agent";
import { AGENT_TEMPLATES, type AgentTemplate } from "@/lib/agents/templates";
import {
  AGENT_MODELS,
  AGENT_TOOLS,
  APPROVAL_POLICIES,
  createAgentSchema,
  DEFAULT_MODEL,
  defaultLimits,
  depthLabel,
  formatBudget,
  INSTRUCTIONS_MAX,
  limitError,
  parseBudget,
  TEMPLATE_DEFAULTS,
  type AgentToolName,
  type CreateAgentInput,
} from "@/lib/agents/wizard";
import { taskQueryKey } from "@/lib/tasks/query";
import { cn } from "@/lib/utils";

type Created = {
  agentId: string;
  runId: string;
  runNumber: number;
  enqueued: boolean;
};

async function postAgent(
  number: number,
  input: CreateAgentInput,
): Promise<Created> {
  const res = await fetch(`/api/tasks/${number}/agent`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(input),
  });
  const body = (await res.json().catch(() => ({}))) as Partial<Created> & {
    error?: string;
    field?: string;
  };
  if (!res.ok || !body.runId) {
    throw new Error(body.field ? `${body.error}:${body.field}` : body.error);
  }
  return body as Created;
}

const SERVER_ERRORS: Record<string, string> = {
  forbidden: "אין לך הרשאה להוסיף סוכן למשימה הזו.",
  has_agent: "כבר יש סוכן במשימה הזו.",
  not_found: "המשימה לא נמצאה.",
  invalid: "יש שדות לא תקינים בטופס.",
  "over_limit:budget": "התקציב גבוה מהמותר לריצה ב-workspace.",
  "over_limit:depth": "העומק גבוה מהמותר ב-workspace.",
};

const lbl = "mb-1.5 block text-label text-ink";

/** Screen 08: the "new agent" wizard, from design/screens/08-create-agent.html. */
export function CreateAgentWizard({ data }: { data: AgentFormData }) {
  const router = useRouter();
  const queryClient = useQueryClient();
  const ids = useId();
  const { task, limits } = data;
  const start = defaultLimits(limits);
  const taskHref = `/tasks/${task.number}`;

  const [template, setTemplate] = useState<AgentTemplate>("research");
  const [instructions, setInstructions] = useState(
    TEMPLATE_DEFAULTS.research.instructions,
  );
  const [tools, setTools] = useState<AgentToolName[]>(
    TEMPLATE_DEFAULTS.research.tools,
  );
  const [model, setModel] = useState<string>(DEFAULT_MODEL);
  const [budgetText, setBudgetText] = useState(formatBudget(start.budgetUsd));
  const [policy, setPolicy] =
    useState<CreateAgentInput["approvalPolicy"]>("before_finish");
  const [maxDepth, setMaxDepth] = useState(start.maxDepth);
  const [budgetError, setBudgetError] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const create = useMutation({
    mutationFn: (input: CreateAgentInput) => postAgent(task.number, input),
    onSuccess: async (created) => {
      await queryClient.invalidateQueries({
        queryKey: taskQueryKey(task.number),
      });
      router.push(`/runs/${created.runId}`);
    },
    onError: (err) =>
      setError(SERVER_ERRORS[err.message] ?? "לא הצלחנו ליצור את הסוכן."),
  });

  function pickTemplate(next: AgentTemplate) {
    // Keep instructions the person wrote; replace the previous template's text.
    if (
      instructions.trim() === "" ||
      instructions === TEMPLATE_DEFAULTS[template].instructions
    ) {
      setInstructions(TEMPLATE_DEFAULTS[next].instructions);
    }
    setTools(TEMPLATE_DEFAULTS[next].tools);
    setTemplate(next);
  }

  function toggleTool(name: AgentToolName, on: boolean) {
    setTools((prev) =>
      on
        ? AGENT_TOOLS.map((t) => t.name).filter(
            (t) => t === name || prev.includes(t),
          )
        : prev.filter((t) => t !== name),
    );
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    const budgetUsd = parseBudget(budgetText);
    if (budgetUsd === null) {
      setBudgetError("סכום בדולרים, למשל $3.00");
      return;
    }
    const input = {
      template,
      instructions,
      model,
      budgetUsd,
      approvalPolicy: policy,
      maxDepth,
      tools,
    };
    if (limitError(input, limits) === "budget") {
      setBudgetError(
        `עד ${formatBudget(limits.maxRunBudgetUsd)} לריצה (הגדרות ה-workspace)`,
      );
      return;
    }
    setBudgetError(null);
    const parsed = createAgentSchema.safeParse(input);
    if (!parsed.success) {
      setError(SERVER_ERRORS.invalid!);
      return;
    }
    create.mutate(parsed.data);
  }

  const titleId = `${ids}-title`;
  const formId = `${ids}-form`;

  return (
    <Modal
      labelledBy={titleId}
      onClose={() => router.push(taskHref)}
      header={
        <>
          <Avatar kind="agent" />
          <div className="min-w-0 flex-1">
            <h1 id={titleId} className="text-h2 font-black">
              סוכן חדש למשימה #{task.number}
            </h1>
            <div className="text-small text-muted">
              {task.title} · הסוכן יקבל את כל ההקשר של המשימה
            </div>
          </div>
          <Link
            href={taskHref}
            aria-label="סגירה"
            className={buttonVariants({ size: "icon" })}
          >
            <X aria-hidden strokeWidth={1.5} />
          </Link>
        </>
      }
      footer={
        <>
          {error ? (
            <span role="alert" className="text-small text-danger">
              {error}
            </span>
          ) : (
            <span className="text-small text-muted">
              הסוכן ירוץ עם ההרשאות שלך, ולא יותר.
            </span>
          )}
          <div className="flex gap-2.5">
            <Link href={taskHref} className={buttonVariants()}>
              ביטול
            </Link>
            <Button
              type="submit"
              form={formId}
              variant="signal"
              disabled={create.isPending}
            >
              <Play aria-hidden strokeWidth={1.5} />
              צור והפעל סוכן
            </Button>
          </div>
        </>
      }
    >
      <form
        id={formId}
        onSubmit={submit}
        noValidate
        className="flex flex-wrap gap-6 p-6"
      >
        <div className="flex min-w-0 grow basis-100 flex-col gap-4.5">
          <div>
            <span id={`${ids}-tpl`} className={lbl}>
              תבנית
            </span>
            <div
              role="group"
              aria-labelledby={`${ids}-tpl`}
              className="flex flex-wrap gap-2"
            >
              {AGENT_TEMPLATES.map((t) => {
                const on = t.id === template;
                return (
                  <button
                    key={t.id}
                    type="button"
                    aria-pressed={on}
                    onClick={() => pickTemplate(t.id)}
                    className={cn(
                      badgeVariants({ variant: on ? "ink" : "default" }),
                      "h-8 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2",
                    )}
                  >
                    {t.label}
                  </button>
                );
              })}
            </div>
          </div>

          <div>
            <Label htmlFor={`${ids}-ins`}>הנחיות לסוכן</Label>
            <Textarea
              id={`${ids}-ins`}
              value={instructions}
              maxLength={INSTRUCTIONS_MAX}
              onChange={(e) => setInstructions(e.target.value)}
              className="min-h-30 resize-y"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <Label htmlFor={`${ids}-mdl`}>מודל (דרך OpenRouter)</Label>
              <Select
                id={`${ids}-mdl`}
                value={model}
                onChange={(e) => setModel(e.target.value)}
              >
                {AGENT_MODELS.map((m) => (
                  <option key={m} value={m}>
                    {m}
                  </option>
                ))}
              </Select>
            </div>
            <div>
              <Label htmlFor={`${ids}-bud`}>תקציב לריצה</Label>
              <Input
                id={`${ids}-bud`}
                dir="ltr"
                inputMode="decimal"
                value={budgetText}
                onChange={(e) => setBudgetText(e.target.value)}
                aria-invalid={budgetError ? true : undefined}
                aria-describedby={budgetError ? `${ids}-bud-err` : undefined}
                className="font-mono"
              />
              {budgetError ? (
                <p
                  id={`${ids}-bud-err`}
                  className="mt-1.5 text-label text-danger"
                >
                  {budgetError}
                </p>
              ) : null}
            </div>
          </div>

          <fieldset className="m-0 border-0 p-0">
            <legend className={lbl}>מדיניות אישור</legend>
            <div className="flex flex-col gap-2 text-body">
              {APPROVAL_POLICIES.map((p) => (
                <label key={p.id} className="flex items-center gap-2">
                  <input
                    type="radio"
                    name="approvalPolicy"
                    value={p.id}
                    checked={policy === p.id}
                    onChange={() => setPolicy(p.id)}
                    className="size-4 cursor-pointer accent-ink"
                  />
                  {p.label}
                </label>
              ))}
            </div>
          </fieldset>

          <div>
            <Label htmlFor={`${ids}-dep`}>עומק סוכני משנה</Label>
            <Select
              id={`${ids}-dep`}
              value={maxDepth}
              onChange={(e) => setMaxDepth(Number(e.target.value))}
              className="w-40"
            >
              {Array.from({ length: limits.maxAgentDepth + 1 }, (_, d) => (
                <option key={d} value={d}>
                  {depthLabel(d)}
                </option>
              ))}
            </Select>
          </div>
        </div>

        <div
          role="group"
          aria-labelledby={`${ids}-tools`}
          className="flex min-w-0 grow basis-100 flex-col gap-2.5"
        >
          <div className="flex items-baseline justify-between">
            <span id={`${ids}-tools`} className="text-label text-ink">
              כלים מותרים
            </span>
            <span className="text-label font-normal text-muted">
              {tools.length} מתוך {AGENT_TOOLS.length}
            </span>
          </div>
          {AGENT_TOOLS.map((t) => (
            <ToolOption
              key={t.name}
              name={t.name}
              label={t.label}
              external={t.external}
              checked={tools.includes(t.name)}
              onChange={(e) => toggleTool(t.name, e.target.checked)}
            />
          ))}
        </div>
      </form>
    </Modal>
  );
}
