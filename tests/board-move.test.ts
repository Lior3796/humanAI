import { describe, expect, it } from "vitest";
import type { BoardCard } from "@/db/board";
import {
  applyMove,
  columnCards,
  columnDropId,
  matchesBoardFilter,
  planMove,
} from "@/lib/board/move";

const card = (
  id: string,
  status: BoardCard["status"],
  position: number,
  extra: Partial<BoardCard> = {},
): BoardCard => ({
  id,
  number: Number(id.replace(/\D/g, "")) || 0,
  title: id,
  status,
  assigneeKind: null,
  assigneeName: null,
  chip: null,
  chipAi: false,
  costUsd: null,
  position,
  mine: false,
  ...extra,
});

const board = [
  card("a1", "todo", 1),
  card("a2", "todo", 2),
  card("a3", "todo", 3),
  card("b1", "in_progress", 1),
  card("b2", "in_progress", 2),
];

describe("planMove", () => {
  it("moves a card down inside its column (after the card it is over)", () => {
    expect(planMove(board, "a1", "a3")).toEqual({
      taskId: "a1",
      status: "todo",
      orderedIds: ["a2", "a3", "a1"],
    });
  });

  it("moves a card up inside its column (before the card it is over)", () => {
    expect(planMove(board, "a3", "a1")?.orderedIds).toEqual(["a3", "a1", "a2"]);
  });

  it("drops on a card in another column: takes its place", () => {
    expect(planMove(board, "a2", "b2")).toEqual({
      taskId: "a2",
      status: "in_progress",
      orderedIds: ["b1", "a2", "b2"],
    });
  });

  it("drops below a card in another column: goes after it", () => {
    expect(planMove(board, "a2", "b2", "after")?.orderedIds).toEqual([
      "b1",
      "b2",
      "a2",
    ]);
    expect(planMove(board, "a2", "b1", "after")?.orderedIds).toEqual([
      "b1",
      "a2",
      "b2",
    ]);
  });

  it("drops above a card in another column: goes before it", () => {
    expect(planMove(board, "a2", "b1", "before")?.orderedIds).toEqual([
      "a2",
      "b1",
      "b2",
    ]);
  });

  it("ignores placement inside a column (dnd-kit's arrayMove order)", () => {
    expect(planMove(board, "a1", "a3", "before")?.orderedIds).toEqual([
      "a2",
      "a3",
      "a1",
    ]);
    expect(planMove(board, "a3", "a1", "after")?.orderedIds).toEqual([
      "a3",
      "a1",
      "a2",
    ]);
  });

  it("drops on a column: goes to its end, also an empty one", () => {
    expect(
      planMove(board, "a1", columnDropId("in_progress"))?.orderedIds,
    ).toEqual(["b1", "b2", "a1"]);
    expect(planMove(board, "a1", columnDropId("done"))).toEqual({
      taskId: "a1",
      status: "done",
      orderedIds: ["a1"],
    });
  });

  it("returns null when nothing changes", () => {
    expect(planMove(board, "a1", "a1")).toBeNull();
    expect(planMove(board, "a3", columnDropId("todo"))).toBeNull();
    expect(planMove(board, "zz", "a1")).toBeNull();
  });
});

describe("applyMove", () => {
  it("sets the status and renumbers the destination column", () => {
    const moved = applyMove(board, planMove(board, "a2", "b1")!);
    expect(columnCards(moved, "in_progress").map((c) => c.id)).toEqual([
      "a2",
      "b1",
      "b2",
    ]);
    expect(columnCards(moved, "todo").map((c) => c.id)).toEqual(["a1", "a3"]);
  });
});

describe("matchesBoardFilter", () => {
  const human = card("h", "todo", 1, { assigneeKind: "human", mine: true });
  const agent = card("g", "todo", 2, { assigneeKind: "agent" });
  it("splits people, agents and mine", () => {
    expect(matchesBoardFilter(human, "humans")).toBe(true);
    expect(matchesBoardFilter(agent, "humans")).toBe(false);
    expect(matchesBoardFilter(agent, "agents")).toBe(true);
    expect(matchesBoardFilter(human, "mine")).toBe(true);
    expect(matchesBoardFilter(agent, "mine")).toBe(false);
    expect(matchesBoardFilter(agent, "all")).toBe(true);
  });
});
