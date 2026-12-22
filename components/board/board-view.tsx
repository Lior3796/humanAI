"use client";

import {
  closestCorners,
  DndContext,
  DragOverlay,
  KeyboardSensor,
  PointerSensor,
  useDroppable,
  useSensor,
  useSensors,
  type Announcements,
  type DragEndEvent,
  type DragStartEvent,
  type UniqueIdentifier,
} from "@dnd-kit/core";
import {
  SortableContext,
  useSortable,
  verticalListSortingStrategy,
} from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { List, Plus } from "lucide-react";
import Link from "next/link";
import { useEffect, useId, useState, type FormEvent } from "react";
import { PageBody, PageHeader } from "@/components/app-shell/page-header";
import { badgeVariants } from "@/components/ui/badge";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { KanbanColumn } from "@/components/ui/kanban-column";
import { TaskCard } from "@/components/ui/task-card";
import { BOARD_COLUMNS, type BoardCard, type BoardData } from "@/db/board";
import {
  applyMove,
  BOARD_FILTERS,
  columnCards,
  columnDropId,
  matchesBoardFilter,
  planMove,
  statusFromDropId,
  type BoardFilter,
  type Move,
  type TaskStatus,
} from "@/lib/board/move";
import { boardKeyboardCoordinates } from "@/lib/board/keyboard";
import {
  boardQuery,
  boardQueryKey,
  postMove,
  postTask,
} from "@/lib/board/query";
import { createClient } from "@/lib/supabase/client";
import { cn } from "@/lib/utils";

/** Screen 05: the Kanban board, from design/screens/05-board-kanban.html. */
export function BoardView({ projectId }: { projectId: string }) {
  const { data, isPending, isError, refetch } = useQuery(boardQuery(projectId));
  useBoardRealtime(projectId);

  if (isPending) return <BoardSkeleton />;
  if (isError) {
    return (
      <>
        <PageHeader breadcrumb="פרויקטים" title="לוח משימות" />
        <PageBody>
          <Card role="alert" className="flex items-center gap-3 p-4">
            <span className="flex-1 text-body">לא הצלחנו לטעון את הלוח.</span>
            <Button onClick={() => refetch()}>נסה שוב</Button>
          </Card>
        </PageBody>
      </>
    );
  }
  return <Board data={data} />;
}

/** The top bar and empty columns, while the data loads. */
export function BoardSkeleton() {
  return (
    <>
      <PageHeader breadcrumb="פרויקטים" title="לוח משימות" />
      <PageBody>
        <div aria-busy="true" className="grid grid-cols-4 gap-4">
          {BOARD_COLUMNS.map((c) => (
            <KanbanColumn key={c.status} title={c.label} count={0} />
          ))}
        </div>
      </PageBody>
    </>
  );
}

/**
 * Supabase Realtime: any change to the project's tasks (another tab, another
 * person, an agent) refetches the board.
 */
function useBoardRealtime(projectId: string) {
  const queryClient = useQueryClient();
  useEffect(() => {
    let supabase: ReturnType<typeof createClient>;
    try {
      supabase = createClient();
    } catch {
      return; // Supabase is not configured (tests, previews).
    }
    let timer: ReturnType<typeof setTimeout> | undefined;
    let cancelled = false;
    let channel: ReturnType<typeof supabase.channel> | undefined;

    void (async () => {
      // Realtime applies RLS with the token it joins with: load the session
      // (from cookies) first, or the channel joins as anon and gets nothing.
      const { data } = await supabase.auth.getSession();
      if (cancelled) return;
      if (data.session)
        await supabase.realtime.setAuth(data.session.access_token);
      if (cancelled) return;
      channel = supabase
        .channel(`board:${projectId}`)
        .on(
          "postgres_changes",
          {
            event: "*",
            schema: "public",
            table: "tasks",
            filter: `project_id=eq.${projectId}`,
          },
          () => {
            // One refetch for a burst of changes (a move renumbers a column).
            clearTimeout(timer);
            timer = setTimeout(() => {
              if (queryClient.isMutating({ mutationKey: ["board-move"] }) > 0) {
                return; // onSettled refetches after our own move.
              }
              void queryClient.invalidateQueries({
                queryKey: boardQueryKey(projectId),
              });
            }, 150);
          },
        )
        .subscribe();
    })();

    return () => {
      cancelled = true;
      clearTimeout(timer);
      if (channel) void supabase.removeChannel(channel);
    };
  }, [projectId, queryClient]);
}

const label = (card: BoardCard) => `#${card.number} ${card.title}`;
const columnLabel = (status: TaskStatus) =>
  BOARD_COLUMNS.find((c) => c.status === status)?.label ?? status;

export function Board({ data }: { data: BoardData }) {
  const projectId = data.project.id;
  const queryClient = useQueryClient();
  const [filter, setFilter] = useState<BoardFilter>("all");
  const [activeId, setActiveId] = useState<string | null>(null);
  const [adding, setAdding] = useState<TaskStatus | null>(null);
  const [error, setError] = useState<string | null>(null);
  // A stable id keeps dnd-kit's aria-describedby the same on server and client.
  const dndId = useId();

  const sensors = useSensors(
    // A small distance keeps a plain click on a card a link click.
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
    useSensor(KeyboardSensor, {
      coordinateGetter: boardKeyboardCoordinates,
      // Enter follows the card's link; Space picks it up and drops it.
      keyboardCodes: {
        start: ["Space"],
        cancel: ["Escape"],
        end: ["Space", "Enter"],
      },
    }),
  );

  const move = useMutation({
    mutationKey: ["board-move"],
    mutationFn: ({ move }: { move: Move; previous?: BoardData }) =>
      postMove(move),
    onError: (_err, { previous }) => {
      if (previous) {
        queryClient.setQueryData(boardQueryKey(projectId), previous);
      }
      setError("לא הצלחנו להזיז את המשימה. נסה שוב.");
    },
    onSettled: () =>
      queryClient.invalidateQueries({ queryKey: boardQueryKey(projectId) }),
  });

  /**
   * Moves the card in the cache in the same frame as the drop, so it is
   * already in its new column when the overlay goes away (an onMutate update
   * comes a tick later and the card flashes back in the old column).
   */
  function commitMove(m: Move) {
    const key = boardQueryKey(projectId);
    const previous = queryClient.getQueryData<BoardData>(key);
    if (previous) {
      queryClient.setQueryData<BoardData>(key, {
        ...previous,
        cards: applyMove(previous.cards, m),
      });
    }
    // A refetch already on its way would bring the old board back. Without
    // `revert: false`, cancelling it would also restore the old board.
    void queryClient.cancelQueries({ queryKey: key }, { revert: false });
    setError(null);
    move.mutate({ move: m, previous });
  }

  const byId = new Map(data.cards.map((c) => [c.id, c]));
  const nameOf = (id: UniqueIdentifier) => {
    const s = String(id);
    const status = statusFromDropId(s);
    if (status) return `עמודת ${columnLabel(status)}`;
    const card = byId.get(s);
    return card ? `${label(card)} (${columnLabel(card.status)})` : s;
  };
  const announcements: Announcements = {
    onDragStart: ({ active }) => `הרמת את ${nameOf(active.id)}.`,
    onDragOver: ({ active, over }) =>
      over
        ? `${nameOf(active.id)} מעל ${nameOf(over.id)}.`
        : `${nameOf(active.id)} מחוץ ללוח.`,
    onDragEnd: ({ active, over }) =>
      over
        ? `${nameOf(active.id)} הונחה ליד ${nameOf(over.id)}.`
        : `${nameOf(active.id)} חזרה למקומה.`,
    onDragCancel: ({ active }) =>
      `הגרירה בוטלה. ${nameOf(active.id)} חזרה למקומה.`,
  };

  function onDragStart(event: DragStartEvent) {
    setActiveId(String(event.active.id));
  }

  function onDragEnd(event: DragEndEvent) {
    setActiveId(null);
    if (!event.over) return;
    const planned = planMove(
      data.cards,
      String(event.active.id),
      String(event.over.id),
      dropPlacement(event),
    );
    if (planned) commitMove(planned);
  }

  const active = activeId ? byId.get(activeId) : undefined;

  return (
    <>
      <PageHeader
        breadcrumb={`פרויקטים / ${data.project.name}`}
        title={data.project.name}
        actions={
          <>
            <Link
              href={`/projects/${projectId}/list`}
              className={buttonVariants()}
            >
              <List aria-hidden strokeWidth={1.5} />
              רשימה
            </Link>
            {data.canEdit ? (
              <Button variant="ink" onClick={() => setAdding("todo")}>
                <Plus aria-hidden strokeWidth={1.5} />
                משימה
              </Button>
            ) : null}
          </>
        }
      />
      <PageBody>
        <div className="flex flex-wrap items-center gap-2">
          <div
            role="group"
            aria-label="סינון משימות"
            className="flex flex-wrap gap-2"
          >
            {BOARD_FILTERS.map((f) => {
              const on = f.id === filter;
              return (
                <button
                  key={f.id}
                  type="button"
                  aria-pressed={on}
                  onClick={() => setFilter(f.id)}
                  className={cn(
                    badgeVariants({
                      variant: on
                        ? "ink"
                        : f.id === "agents"
                          ? "ai"
                          : "default",
                    }),
                    "cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2",
                  )}
                >
                  {f.label}
                </button>
              );
            })}
          </div>
          <span className="ms-auto text-small text-muted">
            עיגול = אדם · ריבוע ירוק = סוכן AI
          </span>
        </div>

        {error ? (
          <p role="alert" className="text-small text-danger">
            {error}
          </p>
        ) : null}

        <DndContext
          id={dndId}
          sensors={sensors}
          collisionDetection={closestCorners}
          onDragStart={onDragStart}
          onDragEnd={onDragEnd}
          onDragCancel={() => setActiveId(null)}
          accessibility={{
            announcements,
            screenReaderInstructions: {
              draggable:
                "כדי להזיז משימה, לחץ רווח. העבר בין עמודות ומקומות עם החצים, לחץ רווח כדי להניח או Escape כדי לבטל. Enter פותח את המשימה.",
            },
          }}
        >
          <div className="overflow-x-auto">
            <div className="flex items-start gap-4">
              {BOARD_COLUMNS.map((column) => {
                const cards = columnCards(data.cards, column.status).filter(
                  (c) => matchesBoardFilter(c, filter),
                );
                return (
                  <BoardColumn
                    key={column.status}
                    status={column.status}
                    title={column.label}
                    cards={cards}
                    canEdit={data.canEdit}
                    onAdd={() => setAdding(column.status)}
                  >
                    {adding === column.status ? (
                      <AddTaskForm
                        projectId={projectId}
                        status={column.status}
                        onDone={() => setAdding(null)}
                      />
                    ) : null}
                  </BoardColumn>
                );
              })}
            </div>
          </div>
          {/*
            No drop animation: dnd-kit's default flies the card back to where
            the drag started, which is the old column for a move between
            columns. The card is already in place (commitMove).
          */}
          <DragOverlay dropAnimation={null}>
            {active ? (
              <CardContent card={active} className="shadow-lg" />
            ) : null}
          </DragOverlay>
        </DndContext>
      </PageBody>
    </>
  );
}

/**
 * A card dropped below the middle of the card it is over goes after it, so a
 * drop under a column's last card lands at the end. Keyboard moves keep going
 * before the card they are over (they arrive at a column's first card).
 */
function dropPlacement({ active, over, activatorEvent }: DragEndEvent) {
  const dropped = active.rect.current.translated;
  if (!over || !dropped || activatorEvent instanceof KeyboardEvent) {
    return "before";
  }
  const middle = (r: { top: number; height: number }) => r.top + r.height / 2;
  return middle(dropped) > middle(over.rect) ? "after" : "before";
}

function BoardColumn({
  status,
  title,
  cards,
  canEdit,
  onAdd,
  children,
}: {
  status: TaskStatus;
  title: string;
  cards: BoardCard[];
  canEdit: boolean;
  onAdd: () => void;
  children?: React.ReactNode;
}) {
  const { setNodeRef, isOver } = useDroppable({
    id: columnDropId(status),
    disabled: !canEdit,
  });
  return (
    <KanbanColumn
      ref={setNodeRef}
      aria-label={title}
      title={title}
      count={cards.length}
      onAdd={canEdit ? onAdd : undefined}
      className={cn(
        "min-w-60 flex-1 basis-0",
        isOver && "outline-2 outline-ink/30",
      )}
    >
      <SortableContext
        items={cards.map((c) => c.id)}
        strategy={verticalListSortingStrategy}
        disabled={!canEdit}
      >
        <ul className="flex flex-col gap-2.5">
          {cards.map((card) => (
            <SortableCard key={card.id} card={card} />
          ))}
        </ul>
      </SortableContext>
      {children}
    </KanbanColumn>
  );
}

function SortableCard({ card }: { card: BoardCard }) {
  const {
    attributes,
    listeners,
    setNodeRef,
    transform,
    transition,
    isDragging,
  } = useSortable({ id: card.id });
  return (
    <li
      ref={setNodeRef}
      style={{ transform: CSS.Translate.toString(transform), transition }}
      className={cn(isDragging && "opacity-40")}
    >
      <CardContent
        card={card}
        {...attributes}
        {...listeners}
        // dnd-kit's role="button" would hide that the card is a link.
        role={undefined}
        aria-roledescription="משימה ניתנת לגרירה"
      />
    </li>
  );
}

function CardContent({
  card,
  className,
  ...props
}: { card: BoardCard; className?: string } & Record<string, unknown>) {
  return (
    <TaskCard
      href={`/tasks/${card.number}`}
      number={card.number}
      title={card.title}
      assigneeKind={card.assigneeKind}
      assigneeName={card.assigneeName}
      chip={card.chip}
      chipAi={card.chipAi}
      costUsd={card.costUsd}
      className={cn("touch-none", className)}
      {...props}
    />
  );
}

/** Inline form at the bottom of a column: a title, and the card is added. */
function AddTaskForm({
  projectId,
  status,
  onDone,
}: {
  projectId: string;
  status: TaskStatus;
  onDone: () => void;
}) {
  const queryClient = useQueryClient();
  const inputId = useId();
  const [error, setError] = useState<string | null>(null);
  const create = useMutation({
    mutationFn: (title: string) => postTask(projectId, title, status),
    onSuccess: async () => {
      await queryClient.invalidateQueries({
        queryKey: boardQueryKey(projectId),
      });
      onDone();
    },
    onError: (err) =>
      setError(
        err.message === "forbidden"
          ? "אין לך הרשאה להוסיף משימה."
          : "לא הצלחנו להוסיף את המשימה.",
      ),
  });

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const title = String(new FormData(event.currentTarget).get("title") ?? "")
      .trim()
      .replace(/\s+/g, " ");
    if (!title) {
      setError("צריך כותרת למשימה.");
      return;
    }
    setError(null);
    create.mutate(title);
  }

  return (
    <form
      aria-label={`משימה חדשה ב${columnLabel(status)}`}
      onSubmit={submit}
      className="flex flex-col gap-2.5 rounded-md border border-line bg-surface-raised p-3"
    >
      <label htmlFor={inputId} className="sr-only">
        כותרת המשימה
      </label>
      <Input
        id={inputId}
        name="title"
        placeholder="כותרת המשימה"
        maxLength={200}
        autoFocus
        autoComplete="off"
        aria-invalid={error ? true : undefined}
        onKeyDown={(e) => {
          if (e.key === "Escape") onDone();
        }}
      />
      {error ? <p className="text-label text-danger">{error}</p> : null}
      <div className="flex gap-2">
        <Button type="submit" variant="ink" disabled={create.isPending}>
          הוסף
        </Button>
        <Button onClick={onDone}>ביטול</Button>
      </div>
    </form>
  );
}
