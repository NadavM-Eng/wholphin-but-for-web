// Pure list helpers of the form kit: toggling a value, moving an item up or down, splitting typed tags.

/** The values with `value` added when `on`, removed otherwise (order kept, no duplicates). */
export function toggleValue<T>(values: readonly T[], value: T, on: boolean): T[] {
  const without = values.filter((v) => v !== value)
  return on ? [...without, value] : without
}

/** A copy of `list` with the item at `index` moved by `delta` places; an unchanged copy when it cannot move. */
export function moveItem<T>(list: readonly T[], index: number, delta: number): T[] {
  const to = index + delta
  if (index < 0 || index >= list.length || to < 0 || to >= list.length || delta === 0) return [...list]
  const next = [...list]
  const [item] = next.splice(index, 1)
  next.splice(to, 0, item)
  return next
}

/** Splits typed text at commas, semicolons and line breaks into trimmed, non-empty tags. */
export function splitTags(raw: string): string[] {
  return raw
    .split(/[,;\n]/)
    .map((s) => s.trim())
    .filter((s) => s !== '')
}

/**
 * The tag list after adding what was typed: new tags go last, a tag already present (any letter case) is skipped,
 * and a tag `validate` refuses is dropped and returned in `rejected`.
 */
export function addTags(
  existing: readonly string[],
  raw: string,
  validate?: (tag: string) => boolean,
): { tags: string[]; rejected: string[] } {
  const tags = [...existing]
  const rejected: string[] = []
  for (const tag of splitTags(raw)) {
    if (validate && !validate(tag)) {
      rejected.push(tag)
      continue
    }
    if (!tags.some((t) => t.toLowerCase() === tag.toLowerCase())) tags.push(tag)
  }
  return { tags, rejected }
}
