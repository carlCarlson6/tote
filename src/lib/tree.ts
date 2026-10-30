import type { Folder, Note } from "./notes"

export type TreeRow =
  | {
      kind: "folder"
      path: string
      name: string
      depth: number
      noteCount: number
      expanded: boolean
    }
  | {
      kind: "note"
      note: Note
      depth: number
    }

export function noteRowKey(id: string): string {
  return `note:${id}`
}

export function folderRowKey(path: string): string {
  return `folder:${path}`
}

export function rowKey(row: TreeRow): string {
  return row.kind === "folder" ? folderRowKey(row.path) : noteRowKey(row.note.id)
}

/**
 * Flatten notes and folders into sidebar rows. Folders come first at each
 * level, followed by their notes; collapsed folders hide their contents.
 */
export function buildTreeRows(
  notes: Note[],
  folders: Folder[],
  collapsed: ReadonlySet<string> = new Set(),
): TreeRow[] {
  const notesByFolder = new Map<string, Note[]>()
  for (const note of notes) {
    const siblings = notesByFolder.get(note.folder)
    if (siblings) {
      siblings.push(note)
    } else {
      notesByFolder.set(note.folder, [note])
    }
  }

  // Include any folders implied by note paths, even if the folder list is stale.
  const allFolders = new Map(folders.map((folder) => [folder.path, folder]))
  for (const note of notes) {
    if (!note.folder) {
      continue
    }

    const segments = note.folder.split("/")
    for (let index = 1; index <= segments.length; index++) {
      const path = segments.slice(0, index).join("/")
      if (!allFolders.has(path)) {
        allFolders.set(path, {
          path,
          name: segments[index - 1]!,
          depth: index - 1,
        })
      }
    }
  }

  const childrenByFolder = new Map<string, Folder[]>()
  for (const folder of allFolders.values()) {
    const parent = folder.path.includes("/")
      ? folder.path.slice(0, folder.path.lastIndexOf("/"))
      : ""
    const siblings = childrenByFolder.get(parent)
    if (siblings) {
      siblings.push(folder)
    } else {
      childrenByFolder.set(parent, [folder])
    }
  }

  for (const children of childrenByFolder.values()) {
    children.sort((a, b) => a.name.localeCompare(b.name))
  }

  const counts = folderNoteCounts(notes)
  const rows: TreeRow[] = []

  const addFolder = (folder: Folder) => {
    rows.push({
      kind: "folder",
      path: folder.path,
      name: folder.name,
      depth: folder.depth,
      noteCount: counts.get(folder.path) ?? 0,
      expanded: !collapsed.has(folder.path),
    })

    if (collapsed.has(folder.path)) {
      return
    }

    for (const child of childrenByFolder.get(folder.path) ?? []) {
      addFolder(child)
    }
    for (const note of notesByFolder.get(folder.path) ?? []) {
      rows.push({ kind: "note", note, depth: folder.depth + 1 })
    }
  }

  for (const folder of childrenByFolder.get("") ?? []) {
    addFolder(folder)
  }
  for (const note of notesByFolder.get("") ?? []) {
    rows.push({ kind: "note", note, depth: 0 })
  }

  return rows
}

/** Total notes inside a folder, including its subfolders. */
export function countNotesInFolder(notes: Note[], folderPath: string): number {
  if (!folderPath) {
    return notes.length
  }

  const prefix = `${folderPath}/`
  return notes.filter(
    (note) => note.folder === folderPath || note.folder.startsWith(prefix),
  ).length
}

/** Map every folder path to its total note count, including subfolders. */
export function folderNoteCounts(notes: Note[]): Map<string, number> {
  const counts = new Map<string, number>()

  for (const note of notes) {
    if (!note.folder) {
      continue
    }

    const segments = note.folder.split("/")
    for (let index = 1; index <= segments.length; index++) {
      const path = segments.slice(0, index).join("/")
      counts.set(path, (counts.get(path) ?? 0) + 1)
    }
  }

  return counts
}
