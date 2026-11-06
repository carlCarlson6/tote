import { afterEach, beforeEach, describe, expect, test } from "bun:test"
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import {
  dropStatus,
  dropStatusFolder,
  loadStatuses,
  moveStatus,
  moveStatusFolder,
  saveStatuses,
  saveStatusesSync,
  setNoteStatus,
  statusesPath,
} from "../src/lib/statuses"

const tempDirs: string[] = []
let originalConfigDir: string | undefined

async function tempDir(): Promise<string> {
  const dir = await mkdtemp(join(tmpdir(), "tote-statuses-"))
  tempDirs.push(dir)
  return dir
}

beforeEach(async () => {
  originalConfigDir = process.env.TOTE_CONFIG_DIR
  process.env.TOTE_CONFIG_DIR = await tempDir()
})

afterEach(async () => {
  if (originalConfigDir === undefined) {
    delete process.env.TOTE_CONFIG_DIR
  } else {
    process.env.TOTE_CONFIG_DIR = originalConfigDir
  }
  await Promise.all(tempDirs.splice(0).map((dir) => rm(dir, { recursive: true, force: true })))
})

describe("status store", () => {
  test("returns an empty map when no config exists", async () => {
    expect(await loadStatuses()).toEqual({})
  })

  test("saves and loads statuses, ignoring unknown values", async () => {
    await saveStatuses({ "note.md": "done", "work/plan.md": "closed" })
    expect(await loadStatuses()).toEqual({
      "note.md": "done",
      "work/plan.md": "closed",
    })

    await writeFile(
      statusesPath(),
      JSON.stringify({ "note.md": "done", "bad.md": "archived", other: 4 }),
    )
    expect(await loadStatuses()).toEqual({ "note.md": "done" })
  })

  test("writes statuses synchronously", async () => {
    saveStatusesSync({ "note.md": "todo" })
    expect(JSON.parse(await readFile(statusesPath(), "utf8"))).toEqual({
      "note.md": "todo",
    })
  })

  test("sets, changes, and clears a status", () => {
    const initial = {}

    const todo = setNoteStatus(initial, "note.md", "todo")
    expect(todo).toEqual({ "note.md": "todo" })

    const done = setNoteStatus(todo, "note.md", "done")
    expect(done).toEqual({ "note.md": "done" })

    expect(setNoteStatus(done, "note.md", "done")).toBe(done)
    expect(setNoteStatus(done, "note.md", null)).toEqual({})
    expect(dropStatus(initial, "missing.md")).toBe(initial)
  })

  test("moves a status when its note moves", () => {
    const statuses = { "note.md": "doing" as const, "other.md": "done" as const }

    expect(moveStatus(statuses, "note.md", "work/note.md")).toEqual({
      "other.md": "done",
      "work/note.md": "doing",
    })
    expect(moveStatus(statuses, "missing.md", "work/missing.md")).toBe(statuses)
    expect(moveStatus(statuses, "note.md", "note.md")).toBe(statuses)
  })

  test("moves and drops statuses when a folder moves or is deleted", () => {
    const statuses = {
      "work/plan.md": "todo" as const,
      "work/deep/idea.md": "done" as const,
      "work.md": "closed" as const,
      "personal/list.md": "doing" as const,
    }

    expect(moveStatusFolder(statuses, "work", "archive/work")).toEqual({
      "archive/work/plan.md": "todo",
      "archive/work/deep/idea.md": "done",
      "work.md": "closed",
      "personal/list.md": "doing",
    })

    expect(dropStatusFolder(statuses, "work")).toEqual({
      "work.md": "closed",
      "personal/list.md": "doing",
    })
    expect(dropStatusFolder(statuses, "missing")).toBe(statuses)
  })
})
