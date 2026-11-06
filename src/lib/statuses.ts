import { mkdirSync, writeFileSync } from "node:fs"
import { mkdir, readFile, writeFile } from "node:fs/promises"
import { dirname } from "node:path"
import { configFilePath } from "./config"

export const NOTE_STATUSES = ["todo", "doing", "done", "closed"] as const

export type NoteStatus = (typeof NOTE_STATUSES)[number]

/** Note ids (paths relative to the notes directory) mapped to their status. */
export type StatusMap = Record<string, NoteStatus>

/** Choices shown in the status picker; `null` clears the status. */
export const STATUS_CHOICES: ReadonlyArray<NoteStatus | null> = [
  null,
  ...NOTE_STATUSES,
]

const STATUS_FILE = "statuses.json"

export function statusesPath(): string {
  return configFilePath(STATUS_FILE)
}

export function isNoteStatus(value: unknown): value is NoteStatus {
  return (
    typeof value === "string" &&
    (NOTE_STATUSES as readonly string[]).includes(value)
  )
}

export function statusLabel(status: NoteStatus): string {
  switch (status) {
    case "todo":
      return "todo"
    case "doing":
      return "doing"
    case "done":
      return "done"
    case "closed":
      return "closed"
  }
}

export function statusGlyph(status: NoteStatus): string {
  switch (status) {
    case "todo":
      return "○"
    case "doing":
      return "◐"
    case "done":
      return "✓"
    case "closed":
      return "✕"
  }
}

export function statusBadge(status: NoteStatus): string {
  return `${statusGlyph(status)} ${statusLabel(status)}`
}

export async function loadStatuses(): Promise<StatusMap> {
  try {
    const raw = await readFile(statusesPath(), "utf8")
    return parseStatuses(raw)
  } catch (error) {
    if (isNotFound(error)) {
      return {}
    }

    // A corrupt or unreadable config should not keep the notes app from opening.
    return {}
  }
}

export async function saveStatuses(statuses: StatusMap): Promise<void> {
  const path = statusesPath()
  await mkdir(dirname(path), { recursive: true })
  await writeFile(path, serializeStatuses(statuses), "utf8")
}

/** Best-effort synchronous save used on the UI thread and process exit. */
export function saveStatusesSync(statuses: StatusMap): void {
  const path = statusesPath()
  mkdirSync(dirname(path), { recursive: true })
  writeFileSync(path, serializeStatuses(statuses), "utf8")
}

export function setNoteStatus(
  statuses: StatusMap,
  id: string,
  status: NoteStatus | null,
): StatusMap {
  if (status === null) {
    return dropStatus(statuses, id)
  }

  if (statuses[id] === status) {
    return statuses
  }

  return { ...statuses, [id]: status }
}

export function dropStatus(statuses: StatusMap, id: string): StatusMap {
  if (!(id in statuses)) {
    return statuses
  }

  const next = { ...statuses }
  delete next[id]
  return next
}

/** Move a note's status when the note itself moves. */
export function moveStatus(
  statuses: StatusMap,
  fromId: string,
  toId: string,
): StatusMap {
  if (fromId === toId || !(fromId in statuses)) {
    return statuses
  }

  const next = { ...statuses }
  next[toId] = next[fromId]!
  delete next[fromId]
  return next
}

/** Move every status inside a folder when the folder moves. */
export function moveStatusFolder(
  statuses: StatusMap,
  fromPath: string,
  toPath: string,
): StatusMap {
  if (fromPath === toPath) {
    return statuses
  }

  const prefix = `${fromPath}/`
  let changed = false
  const next: StatusMap = {}

  for (const [id, status] of Object.entries(statuses)) {
    if (id.startsWith(prefix)) {
      next[`${toPath}/${id.slice(prefix.length)}`] = status
      changed = true
    } else {
      next[id] = status
    }
  }

  return changed ? next : statuses
}

/** Drop every status inside a deleted folder. */
export function dropStatusFolder(statuses: StatusMap, path: string): StatusMap {
  const prefix = `${path}/`
  let changed = false
  const next: StatusMap = {}

  for (const [id, status] of Object.entries(statuses)) {
    if (id === path || id.startsWith(prefix)) {
      changed = true
    } else {
      next[id] = status
    }
  }

  return changed ? next : statuses
}

function parseStatuses(raw: string): StatusMap {
  const parsed: unknown = JSON.parse(raw)
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    return {}
  }

  const statuses: StatusMap = {}
  for (const [id, status] of Object.entries(parsed)) {
    if (isNoteStatus(status)) {
      statuses[id] = status
    }
  }

  return statuses
}

function serializeStatuses(statuses: StatusMap): string {
  const sorted: StatusMap = {}
  for (const id of Object.keys(statuses).sort((a, b) => a.localeCompare(b))) {
    sorted[id] = statuses[id]!
  }

  return `${JSON.stringify(sorted, null, 2)}\n`
}

function isNotFound(error: unknown): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    "code" in error &&
    (error as { code?: string }).code === "ENOENT"
  )
}
