import { describe, expect, test } from "bun:test"
import type { Folder, Note } from "../src/lib/notes"
import {
  buildTreeRows,
  countNotesInFolder,
  folderNoteCounts,
  folderRowKey,
  noteRowKey,
  rowKey,
} from "../src/lib/tree"

function note(id: string, folder = ""): Note {
  return {
    id: folder ? `${folder}/${id}` : id,
    filePath: `/notes/${folder ? `${folder}/` : ""}${id}`,
    folder,
    content: `# ${id}`,
    updatedAt: 1,
    createdAt: 1,
  }
}

function folder(path: string, depth = path.split("/").length - 1): Folder {
  return { path, name: path.split("/").at(-1)!, depth }
}

describe("tree rows", () => {
  test("lists folders before notes and counts notes recursively", () => {
    const notes = [
      note("root.md"),
      note("plan.md", "work"),
      note("idea.md", "work/projects"),
    ]
    const folders = [folder("work"), folder("work/projects")]

    const rows = buildTreeRows(notes, folders)

    expect(rows.map((row) => (row.kind === "folder" ? row.path : row.note.id))).toEqual([
      "work",
      "work/projects",
      "work/projects/idea.md",
      "work/plan.md",
      "root.md",
    ])
    expect(rows[0]).toMatchObject({ kind: "folder", noteCount: 2, expanded: true })
    expect(rows[1]).toMatchObject({ kind: "folder", noteCount: 1, depth: 1 })
    expect(rows[3]).toMatchObject({ kind: "note", depth: 1 })
    expect(rows[4]).toMatchObject({ kind: "note", depth: 0 })
  })

  test("hides a collapsed folder's contents", () => {
    const notes = [note("root.md"), note("plan.md", "work")]
    const folders = [folder("work")]

    const rows = buildTreeRows(notes, folders, new Set(["work"]))

    expect(rows.map(rowKey)).toEqual([folderRowKey("work"), noteRowKey("root.md")])
    expect(rows[0]).toMatchObject({ kind: "folder", expanded: false })
  })

  test("creates rows for folders implied by note paths", () => {
    const rows = buildTreeRows([note("deep.md", "misc/deep")], [])

    expect(rows.map((row) => (row.kind === "folder" ? row.path : row.note.id))).toEqual([
      "misc",
      "misc/deep",
      "misc/deep/deep.md",
    ])
  })

  test("counts folder notes and exposes stable row keys", () => {
    const notes = [note("a.md", "work"), note("b.md", "work/deep"), note("root.md")]

    expect(countNotesInFolder(notes, "work")).toBe(2)
    expect(countNotesInFolder(notes, "work/deep")).toBe(1)
    expect(countNotesInFolder(notes, "")).toBe(3)
    expect(folderNoteCounts(notes).get("work")).toBe(2)
    expect(noteRowKey("work/a.md")).toBe("note:work/a.md")
    expect(folderRowKey("work")).toBe("folder:work")
  })
})
