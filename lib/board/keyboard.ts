import { KeyboardCode, type KeyboardCoordinateGetter } from "@dnd-kit/core";
import { sortableKeyboardCoordinates } from "@dnd-kit/sortable";
import { statusFromDropId } from "./move";

/**
 * Keyboard moves on the board. Up and down move inside a column (dnd-kit's
 * sortable behaviour). Left and right jump to the next column in that
 * direction: dnd-kit's own getter also counts the card's current column as a
 * target (its edge is past the card's), so the card would never leave it.
 * Works in RTL too, since it uses the columns' positions on screen.
 */
export const boardKeyboardCoordinates: KeyboardCoordinateGetter = (
  event,
  args,
) => {
  const { collisionRect, droppableRects, droppableContainers } = args.context;
  const left = event.code === KeyboardCode.Left;
  const right = event.code === KeyboardCode.Right;
  if (!(left || right) || !collisionRect) {
    return sortableKeyboardCoordinates(event, args);
  }
  event.preventDefault();

  const center = collisionRect.left + collisionRect.width / 2;
  let target: { left: number; top: number; width: number } | undefined;
  for (const container of droppableContainers.getEnabled()) {
    if (!statusFromDropId(String(container.id))) continue;
    const rect = droppableRects.get(container.id);
    if (!rect) continue;
    const beyond = left ? rect.left + rect.width < center : rect.left > center;
    if (!beyond) continue;
    const nearer =
      !target || (left ? rect.left > target.left : rect.left < target.left);
    if (nearer) target = rect;
  }
  if (!target) return undefined;
  // Just under the column's header, centred: over its first card, or over
  // the empty column.
  return {
    x: target.left + (target.width - collisionRect.width) / 2,
    y: target.top + collisionRect.height / 2,
  };
};
