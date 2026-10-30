export type FindMatch = {
  start: number
  end: number
}

export type FindOptions = {
  caseSensitive?: boolean
}

/**
 * Find every non-overlapping occurrence of `query` in `text`.
 *
 * Matching is case-insensitive by default, mirroring the editor's find bar.
 */
export function findMatches(
  text: string,
  query: string,
  options: FindOptions = {},
): FindMatch[] {
  if (query.length === 0) {
    return []
  }

  const pattern = new RegExp(
    query.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"),
    options.caseSensitive ? "g" : "gi",
  )
  const matches: FindMatch[] = []
  let match: RegExpExecArray | null

  while ((match = pattern.exec(text)) !== null) {
    matches.push({ start: match.index, end: match.index + match[0].length })
  }

  return matches
}

/** Index of the first match at or after `offset`, wrapping to the start. */
export function matchIndexFromOffset(matches: FindMatch[], offset: number): number {
  if (matches.length === 0) {
    return -1
  }

  const index = matches.findIndex((match) => match.start >= offset)
  return index === -1 ? 0 : index
}

/** Index of the match before `offset`, wrapping to the end. */
export function previousMatchIndexFromOffset(
  matches: FindMatch[],
  offset: number,
): number {
  if (matches.length === 0) {
    return -1
  }

  for (let index = matches.length - 1; index >= 0; index -= 1) {
    if (matches[index]!.start < offset) {
      return index
    }
  }

  return matches.length - 1
}

export function indexOfMatch(
  matches: FindMatch[],
  target: FindMatch | null,
): number {
  if (!target) {
    return -1
  }

  return matches.findIndex(
    (match) => match.start === target.start && match.end === target.end,
  )
}

/** Replace the given matches in one pass, preserving all other text. */
export function replaceMatches(
  text: string,
  matches: FindMatch[],
  replacement: string,
): string {
  if (matches.length === 0) {
    return text
  }

  let result = ""
  let cursor = 0

  for (const match of matches) {
    result += text.slice(cursor, match.start)
    result += replacement
    cursor = match.end
  }

  return result + text.slice(cursor)
}
