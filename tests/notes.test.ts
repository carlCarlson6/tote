import { afterEach, describe, expect, test } from "bun:test"
import {
  mkdir,
  mkdtemp,
  readdir,
  readFile,
  rm,
  stat,
  utimes,
  writeFile,
} from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import {
  createFolder,
  createNote,
  defaultNotesDir,
  deleteFolder,
  deleteNote,
  ensureNotesDir,
  filterNotes,
  listFolders,
  loadLibrary,
  loadNote,
  loadNotes,
  moveFolder,
  moveNote,
  normalizeFolderPath,
  noteTitle,
  parentFolder,
  resolveNoteId,
  saveNote,
  saveNoteSync,
} from "../src/lib/notes"

const tempDirs: string[] = []

async function tempDir(): Promise<string> {
  const dir = await mkdtemp(join(tmpdir(), "tote-notes-"))
  tempDirs.push(dir)
  return dir
}

afterEach(async () => {
  await Promise.all(tempDirs.splice(0).map((dir) => rm(dir, { recursive: true, force: true })))
})

describe("notes store", () => {
  test("creates the notes directory", async () => {
    const dir = join(await tempDir(), "nested", "notes")
    await ensureNotesDir(dir)

    expect((await stat(dir)).isDirectory()).toBe(true)
  })

  test("creates an untitled note and loads it back", async () => {
    const dir = await tempDir()
    const note = await createNote(dir)

    expect(note.content).toBe("")
    expect(noteTitle(note)).toBe("Untitled")
    expect(note.id).toMatch(/^\d{4}-\d{2}-\d{2}-untitled-[0-9a-f]{6}\.md$/)

    const loaded = await loadNotes(dir)
    expect(loaded).toHaveLength(1)
    expect(loaded[0]?.id).toBe(note.id)
    expect(loaded[0]?.content).toBe("")
  })

  test("names files from the first line of content", async () => {
    const dir = await tempDir()
    const note = await createNote(dir, "# Café plans\n\nVisit the coast.")

    expect(note.id).toMatch(/^\d{4}-\d{2}-\d{2}-cafe-plans-[0-9a-f]{6}\.md$/)
    expect(noteTitle(note)).toBe("Café plans")
  })

  test("saves content atomically and refreshes the timestamp", async () => {
    const dir = await tempDir()
    const note = await createNote(dir, "# First")

    await utimes(note.filePath, new Date(1_000), new Date(1_000))
    const saved = await saveNote(dir, { ...note, content: "# Updated\n\nBody" })
    const onDisk = await readFile(note.filePath, "utf8")
    const names = await readdir(dir)

    expect(onDisk).toBe("# Updated\n\nBody")
    expect(saved.updatedAt).toBeGreaterThan(1_000)
    expect(names.some((name) => name.endsWith(".tmp"))).toBe(false)
  })

  test("saveNoteSync writes immediately", async () => {
    const dir = await tempDir()
    const note = await createNote(dir, "# Sync")

    saveNoteSync({ filePath: note.filePath, content: "# Synced" })

    expect(await readFile(note.filePath, "utf8")).toBe("# Synced")
  })

  test("sorts notes by most recently updated", async () => {
    const dir = await tempDir()
    const first = await createNote(dir, "# First")
    await Bun.sleep(15)
    const second = await createNote(dir, "# Second")
    await Bun.sleep(15)

    await saveNote(dir, { ...first, content: "# First, edited" })
    const notes = await loadNotes(dir)

    expect(notes.map((note) => note.id)).toEqual([first.id, second.id])
  })

  test("ignores non-markdown and hidden files", async () => {
    const dir = await tempDir()
    await ensureNotesDir(dir)
    await writeFile(join(dir, "notes.txt"), "not a note")
    await writeFile(join(dir, ".draft.md"), "hidden")
    await writeFile(join(dir, "LOUD.MD"), "# Loud")

    const notes = await loadNotes(dir)

    expect(notes).toHaveLength(1)
    expect(noteTitle(notes[0]!)).toBe("Loud")
  })

  test("deletes a note", async () => {
    const dir = await tempDir()
    const note = await createNote(dir, "# Delete me")

    await deleteNote(note)

    expect(await loadNotes(dir)).toEqual([])
    expect(await Bun.file(note.filePath).exists()).toBe(false)
  })

  test("filters by title and body, ignoring case", async () => {
    const dir = await tempDir()
    const coffee = await createNote(dir, "# Coffee\n\nBuy beans")
    const code = await createNote(dir, "# Code\n\ntote in TypeScript")
    const notes = await loadNotes(dir)

    expect(filterNotes(notes, "COFFEE").map((note) => note.id)).toEqual([coffee.id])
    expect(filterNotes(notes, "typescript").map((note) => note.id)).toEqual([code.id])
    expect(filterNotes(notes, "  ").map((note) => note.id)).toEqual(notes.map((note) => note.id))
  })

  test("uses TOTE_DIR when set", () => {
    const previous = process.env.TOTE_DIR
    process.env.TOTE_DIR = "/tmp/tote-custom"

    try {
      expect(defaultNotesDir()).toBe("/tmp/tote-custom")
    } finally {
      if (previous === undefined) {
        delete process.env.TOTE_DIR
      } else {
        process.env.TOTE_DIR = previous
      }
    }
  })
})

describe("folders", () => {
  test("loads notes and folders recursively", async () => {
    const dir = await tempDir()
    await mkdir(join(dir, "work", "archive"), { recursive: true })
    await mkdir(join(dir, "empty"), { recursive: true })
    await writeFile(join(dir, "work", "plan.md"), "# Plan")
    await writeFile(join(dir, "work", "archive", "old.md"), "# Old")
    await writeFile(join(dir, "root.md"), "# Root")

    const { notes, folders } = await loadLibrary(dir)

    expect(folders.map((folder) => folder.path)).toEqual([
      "empty",
      "work",
      "work/archive",
    ])
    expect(folders.find((folder) => folder.path === "work/archive")?.depth).toBe(1)
    expect(
      notes.map((note) => note.id).sort((a, b) => a.localeCompare(b)),
    ).toEqual(["root.md", "work/archive/old.md", "work/plan.md"])
    expect(notes.find((note) => note.id === "work/plan.md")?.folder).toBe("work")
  })

  test("ignores hidden folders", async () => {
    const dir = await tempDir()
    await mkdir(join(dir, ".private"), { recursive: true })
    await writeFile(join(dir, ".private", "secret.md"), "# Secret")

    expect(await loadLibrary(dir)).toEqual({ notes: [], folders: [] })
  })

  test("creates nested folders and notes inside them", async () => {
    const dir = await tempDir()
    const folder = await createFolder(dir, "projects/2026")
    const note = await createNote(dir, "# Plan", folder.path)

    expect(folder).toEqual({ path: "projects/2026", name: "2026", depth: 1 })
    expect(note.folder).toBe("projects/2026")
    expect(note.id).toBe(`projects/2026/${note.filePath.split("/").at(-1)}`)
    expect(await Bun.file(note.filePath).exists()).toBe(true)

    const folders = await listFolders(dir)
    expect(folders.map((candidate) => candidate.path)).toEqual([
      "projects",
      "projects/2026",
    ])
  })

  test("rejects unsafe folder paths", async () => {
    const dir = await tempDir()

    expect(normalizeFolderPath(" Work/Ideas ")).toBe("Work/Ideas")
    expect(normalizeFolderPath("/a//b/")).toBe("a/b")
    expect(() => normalizeFolderPath("../outside")).toThrow()
    expect(() => normalizeFolderPath(".hidden")).toThrow()
    expect(() => normalizeFolderPath("work/../outside")).toThrow()
    await expect(createFolder(dir, "")).rejects.toThrow("required")
  })

  test("moves a note to another folder", async () => {
    const dir = await tempDir()
    const work = await createFolder(dir, "work")
    const note = await createNote(dir, "# Move me")

    const moved = await moveNote(dir, note, work.path)

    expect(moved.folder).toBe("work")
    expect(moved.id).toBe(`work/${note.filePath.split("/").at(-1)}`)
    expect(await Bun.file(note.filePath).exists()).toBe(false)
    expect(await Bun.file(moved.filePath).exists()).toBe(true)
    expect((await loadNotes(dir))[0]?.folder).toBe("work")
  })

  test("renames on a file-name collision when moving a note", async () => {
    const dir = await tempDir()
    const work = await createFolder(dir, "work")
    const note = await createNote(dir, "# Collision")
    const filename = note.filePath.split("/").at(-1)!
    await writeFile(join(dir, "work", filename), "# Existing")

    const moved = await moveNote(dir, note, work.path)

    expect(moved.filePath.endsWith(".md")).toBe(true)
    expect(moved.filePath).not.toBe(join(dir, "work", filename))
    expect(await readFile(moved.filePath, "utf8")).toBe("# Collision")
  })

  test("moves a folder and all of its notes", async () => {
    const dir = await tempDir()
    await createFolder(dir, "archive")
    const note = await createNote(dir, "# Nested", "work/deep")

    const newPath = await moveFolder(dir, "work", "archive")

    expect(newPath).toBe("archive/work")
    expect(parentFolder("archive/work/deep")).toBe("archive/work")
    expect((await listFolders(dir)).map((folder) => folder.path)).toEqual([
      "archive",
      "archive/work",
      "archive/work/deep",
    ])

    const notes = await loadNotes(dir)
    expect(notes).toHaveLength(1)
    expect(notes[0]?.folder).toBe("archive/work/deep")
    expect(notes[0]?.id).toBe(`archive/work/deep/${note.filePath.split("/").at(-1)}`)
  })

  test("renames on a folder-name collision when moving a folder", async () => {
    const dir = await tempDir()
    await createFolder(dir, "one/work")
    await createFolder(dir, "two/work")

    const newPath = await moveFolder(dir, "one/work", "two")

    expect(newPath).toBe("two/work-2")
    expect((await listFolders(dir)).map((folder) => folder.path)).toContain(
      "two/work-2",
    )
  })

  test("refuses to move a folder into itself", async () => {
    const dir = await tempDir()
    await createFolder(dir, "work/inside")

    await expect(moveFolder(dir, "work", "work/inside")).rejects.toThrow(
      "into itself",
    )
  })

  test("deletes a folder and its contents", async () => {
    const dir = await tempDir()
    await createNote(dir, "# Nested", "work/deep")
    await createNote(dir, "# Kept")

    await deleteFolder(dir, "work")

    expect((await listFolders(dir)).map((folder) => folder.path)).toEqual([])
    expect((await loadNotes(dir)).map((note) => noteTitle(note))).toEqual(["Kept"])
  })

  test("loads a single note by id", async () => {
    const dir = await tempDir()
    await createNote(dir, "# Single", "work")

    const created = (await loadNotes(dir))[0]!

    expect((await loadNote(dir, ` ${created.id} `))?.content).toBe("# Single")
    expect((await loadNote(dir, "work/missing.md"))).toBeNull()
    expect(created.folder).toBe("work")
  })

  test("resolves note ids inside the notes directory", async () => {
    const dir = await tempDir()

    expect(resolveNoteId(dir, "a.md")).toEqual({ filePath: join(dir, "a.md"), folder: "" })
    expect(resolveNoteId(dir, " work/sub/note.md ")).toEqual({
      filePath: join(dir, "work", "sub", "note.md"),
      folder: "work/sub",
    })

    for (const id of ["../a.md", "work/../../a.md", ".hidden.md", "work/.cache.md", "notes.txt", ""]) {
      expect(() => resolveNoteId(dir, id)).toThrow()
    }
  })
})
