export const DIFFICULTIES = ['Beginner', 'Intermediate', 'Advanced'];

/** Copy of the list with the item at index moved by delta; unchanged when it would leave the list. */
export function moveItem(list, index, delta) {
  const target = index + delta;
  if (!Array.isArray(list) || index < 0 || index >= list.length || target < 0 || target >= list.length) {
    return list;
  }
  const next = [...list];
  const [item] = next.splice(index, 1);
  next.splice(target, 0, item);
  return next;
}
