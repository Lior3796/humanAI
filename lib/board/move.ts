import type { BoardCard } from "@/db/board";
import type { Task } from "@/db/schema";

export type TaskStatus = Task["status"];

/** Droppable id of a column (cards use their task id). */
export const columnDropId = (status: TaskStatus) => `column:${status}`;

export function statusFromDropId(id: string): TaskStatus | null {
  return id.startsWith("column:") ? (id.slice(7) as TaskStatus) : null;
}

export type Move = {
  taskId: string;
  status: TaskStatus;
  /** Ids of the destination column in their new order. */
  orderedIds: string[];
};

/** Which side of the card it is over a dropped card goes to. */
export type Placement = "before" | "after";

/**
 * Where a card lands when it is dropped on `overId`: another card or a column
 * (go to the end). From another column, `placement` says which side of the
 * card it goes to (before when not given). Works on the full board, so cards
 * hidden by a filter keep their places. Returns null when nothing changes.
 */
export function planMove(
  cards: BoardCard[],
  activeId: string,
  overId: string,
  placement: Placement = "before",
): Move | null {
  const active = cards.find((c) => c.id === activeId);
  if (!active || activeId === overId) return null;

  const overColumn = statusFromDropId(overId);
  const overCard = overColumn ? null : cards.find((c) => c.id === overId);
  const status = overColumn ?? overCard?.status;
  if (!status) return null;

  const column = cards
    .filter((c) => c.status === status)
    .sort((a, b) => a.position - b.position || a.number - b.number)
    .map((c) => c.id);
  const from = column.indexOf(activeId);
  const rest = column.filter((id) => id !== activeId);

  let at: number;
  if (!overCard) {
    at = rest.length;
  } else {
    const overIndex = rest.indexOf(overCard.id);
    // Moving down inside a column puts the card after the one it is over,
    // like dnd-kit's arrayMove; from another column `placement` decides.
    const after = from === -1 ? placement === "after" : from <= overIndex;
    at = after ? overIndex + 1 : overIndex;
  }
  const orderedIds = [...rest.slice(0, at), activeId, ...rest.slice(at)];
  if (from !== -1 && orderedIds.every((id, i) => id === column[i])) {
    return null;
  }
  return { taskId: activeId, status, orderedIds };
}

/** The board after `move`, for the optimistic update. */
export function applyMove(cards: BoardCard[], move: Move): BoardCard[] {
  const order = new Map(move.orderedIds.map((id, i) => [id, i + 1]));
  return cards.map((c) => {
    if (c.id === move.taskId) {
      return { ...c, status: move.status, position: order.get(c.id)! };
    }
    const position = order.get(c.id);
    return position === undefined ? c : { ...c, position };
  });
}

export type BoardFilter = "all" | "humans" | "agents" | "mine";

export const BOARD_FILTERS: { id: BoardFilter; label: string }[] = [
  { id: "all", label: "כולם" },
  { id: "humans", label: "רק אנשים" },
  { id: "agents", label: "רק סוכנים" },
  { id: "mine", label: "שלי" },
];

export function matchesBoardFilter(card: BoardCard, filter: BoardFilter) {
  if (filter === "humans") return card.assigneeKind === "human";
  if (filter === "agents") return card.assigneeKind === "agent";
  if (filter === "mine") return card.mine;
  return true;
}

/** A column's cards in display order. */
export function columnCards(cards: BoardCard[], status: TaskStatus) {
  return cards
    .filter((c) => c.status === status)
    .sort((a, b) => a.position - b.position || a.number - b.number);
}
