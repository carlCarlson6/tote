import { afterEach, beforeEach, describe, expect, test } from "bun:test"
import { mkdtemp, readFile, readdir, rm, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { Client } from "@modelcontextprotocol/sdk/client/index.js"
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js"
import { buildMcpServer } from "../src/mcp"

const tempDirs: string[] = []
let originalConfigDir: string | undefined

async function tempDir(): Promise<string> {
  const dir = await mkdtemp(join(tmpdir(), "tote-mcp-"))
  tempDirs.push(dir)
  return dir
}

beforeEach(async () => {
  originalConfigDir = process.env.TOTE_CONFIG_DIR
  process.env.TOTE_CONFIG_DIR = await tempDir()
})

afterEach(async () => {
  process.env.TOTE_CONFIG_DIR = originalConfigDir
  await Promise.all(tempDirs.splice(0).map((dir) => rm(dir, { recursive: true, force: true })))
})

/** Connect a real MCP client to a server bound to a temporary notes directory. */
async function connect(notesDir: string) {
  const server = buildMcpServer({ notesDir })
  const client = new Client({ name: "test-client", version: "0.0.0" })
  const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair()

  await Promise.all([server.connect(serverTransport), client.connect(clientTransport)])
  return client
}

type CallOptions = { isError?: boolean }

/** Call a tool and return its parsed result, asserting success unless `isError` is set. */
async function call(
  client: Client,
  name: string,
  args: Record<string, unknown> = {},
  options: CallOptions = {},
): Promise<any> {
  const result: any = await client.callTool({ name, arguments: args })

  if (options.isError) {
    expect(result.isError).toBe(true)
    return result.content[0].text
  }

  expect(result.isError).toBeUndefined()
  expect(result.structuredContent).toEqual(JSON.parse(result.content[0].text))
  return result.structuredContent
}

/** Create a note directly on disk and return its id. */
async function seedNote(dir: string, name: string, content: string, folder = ""): Promise<string> {
  const id = folder ? `${folder}/${name}` : name
  const file = join(dir, ...id.split("/"))
  await Bun.write(file, content)
  return id
}

describe("tote mcp server", () => {
  test("lists tools with the expected schemas", async () => {
    const client = await connect(await tempDir())
    const { tools } = await client.listTools()
    const names = tools.map((tool) => tool.name)

    expect(names.sort()).toEqual(
      [
        "create_folder",
        "create_note",
        "delete_folder",
        "delete_note",
        "list_folders",
        "list_notes",
        "move_folder",
        "move_note",
        "read_note",
        "set_status",
        "update_note",
      ].sort(),
    )

    const deleteNote = tools.find((tool) => tool.name === "delete_note")!
    expect((deleteNote.inputSchema as any).required).toEqual(["id", "confirm"])
  })

  test("lists notes with titles, folders, and statuses", async () => {
    const dir = await tempDir()
    await seedNote(dir, "a.md", "# Alpha\n\nfirst body")
    await seedNote(dir, "b.md", "# Beta\n\nsecond body", "work")

    const client = await connect(dir)
    await call(client, "set_status", { id: "work/b.md", status: "doing" })

    const { notes } = await call(client, "list_notes")
    expect(notes.map((note: any) => note.id).sort()).toEqual(["a.md", "work/b.md"])
    expect(notes.find((note: any) => note.id === "work/b.md")).toMatchObject({
      title: "Beta",
      folder: "work",
      status: "doing",
    })

    const filtered = await call(client, "list_notes", { query: "second" })
    expect(filtered.notes.map((note: any) => note.id)).toEqual(["work/b.md"])

    const scoped = await call(client, "list_notes", { folder: "work" })
    expect(scoped.notes.map((note: any) => note.id)).toEqual(["work/b.md"])

    const { folders } = await call(client, "list_folders")
    expect(folders).toEqual([{ path: "work", name: "work", depth: 0 }])
  })

  test("creates a note whose filename comes from its title", async () => {
    const dir = await tempDir()
    const client = await connect(dir)

    const { note } = await call(client, "create_note", {
      content: "# Meeting notes\n\nAgenda",
      folder: "work",
    })

    expect(note.title).toBe("Meeting notes")
    expect(note.folder).toBe("work")
    expect(note.id).toMatch(/^work\/\d{4}-\d{2}-\d{2}-meeting-notes-[0-9a-f]{6}\.md$/)
    expect(await readFile(join(dir, ...note.id.split("/")), "utf8")).toBe(
      "# Meeting notes\n\nAgenda",
    )
  })

  test("reads, replaces, and appends to a note", async () => {
    const dir = await tempDir()
    await seedNote(dir, "a.md", "# Alpha\n\noriginal")

    const client = await connect(dir)

    const read = await call(client, "read_note", { id: "a.md" })
    expect(read.note).toMatchObject({ id: "a.md", title: "Alpha", content: "# Alpha\n\noriginal" })

    await call(client, "update_note", { id: "a.md", content: "# Alpha\n\nreplaced" })
    expect(await readFile(join(dir, "a.md"), "utf8")).toBe("# Alpha\n\nreplaced")

    await call(client, "update_note", { id: "a.md", content: "appended", append: true })
    expect(await readFile(join(dir, "a.md"), "utf8")).toBe("# Alpha\n\nreplaced\nappended")
  })

  test("rejects updating a missing note", async () => {
    const client = await connect(await tempDir())

    const message = await call(
      client,
      "update_note",
      { id: "missing.md", content: "x" },
      { isError: true },
    )
    expect(message).toContain("Note not found")
  })

  test("deletes a note only when confirmed and drops its status", async () => {
    const dir = await tempDir()
    await seedNote(dir, "a.md", "# Alpha")
    await seedNote(dir, "b.md", "# Beta")

    const client = await connect(dir)
    await call(client, "set_status", { id: "a.md", status: "done" })

    const message = await call(client, "delete_note", { id: "a.md" }, { isError: true })
    expect(message).toBeTruthy()

    expect((await readdir(dir)).sort()).toEqual(["a.md", "b.md"])

    const { deleted } = await call(client, "delete_note", { id: "a.md", confirm: true })
    expect(deleted).toBe(true)
    expect(await readdir(dir)).toEqual(["b.md"])

    const { notes } = await call(client, "list_notes")
    expect(notes).toHaveLength(1)
    expect(notes[0].status).toBeNull()
  })

  test("sets and clears a status", async () => {
    const dir = await tempDir()
    await seedNote(dir, "a.md", "# Alpha")
    const client = await connect(dir)

    await call(client, "set_status", { id: "a.md", status: "doing" })
    expect(JSON.parse(await readFile(statusesPath(), "utf8"))).toEqual({ "a.md": "doing" })

    await call(client, "set_status", { id: "a.md", status: "none" })
    expect(JSON.parse(await readFile(statusesPath(), "utf8"))).toEqual({})

    await call(client, "set_status", { id: "missing.md", status: "todo" }, { isError: true })
  })

  test("moves a note and keeps its status", async () => {
    const dir = await tempDir()
    await seedNote(dir, "a.md", "# Alpha")
    const client = await connect(dir)
    await call(client, "set_status", { id: "a.md", status: "todo" })

    const { note } = await call(client, "move_note", { id: "a.md", target_folder: "work" })
    expect(note.id).toBe("work/a.md")
    expect(note.status).toBe("todo")

    expect(JSON.parse(await readFile(statusesPath(), "utf8"))).toEqual({ "work/a.md": "todo" })
    expect(await readdir(join(dir, "work"))).toEqual(["a.md"])
  })

  test("moves a note back to the top level", async () => {
    const dir = await tempDir()
    await seedNote(dir, "a.md", "# Alpha", "work")
    const client = await connect(dir)

    const { note } = await call(client, "move_note", { id: "work/a.md", target_folder: "" })
    expect(note.id).toBe("a.md")
    expect((await readdir(dir)).sort()).toEqual(["a.md", "work"])
  })

  test("creates nested folders", async () => {
    const dir = await tempDir()
    const client = await connect(dir)

    const { folder } = await call(client, "create_folder", { path: "work/projects" })
    expect(folder).toEqual({ path: "work/projects", name: "projects", depth: 1 })

    const { folders } = await call(client, "list_folders")
    expect(folders.map((f: any) => f.path)).toEqual(["work", "work/projects"])
  })

  test("moves a folder and the statuses of the notes inside", async () => {
    const dir = await tempDir()
    await seedNote(dir, "a.md", "# Alpha", "work")
    const client = await connect(dir)
    await call(client, "set_status", { id: "work/a.md", status: "done" })

    const { path } = await call(client, "move_folder", { path: "work", target_folder: "archive" })
    expect(path).toBe("archive/work")
    expect(JSON.parse(await readFile(statusesPath(), "utf8"))).toEqual({
      "archive/work/a.md": "done",
    })

    const message = await call(
      client,
      "move_folder",
      { path: "archive", target_folder: "archive/work" },
      { isError: true },
    )
    expect(message).toContain("into itself")
  })

  test("deletes a folder, its notes, and their statuses only when confirmed", async () => {
    const dir = await tempDir()
    await seedNote(dir, "a.md", "# Alpha", "work")
    await seedNote(dir, "b.md", "# Beta", "work/deep")
    const client = await connect(dir)
    await call(client, "set_status", { id: "work/a.md", status: "todo" })
    await call(client, "set_status", { id: "work/deep/b.md", status: "closed" })

    await call(client, "delete_folder", { path: "work" }, { isError: true })
    expect(await readdir(dir)).toEqual(["work"])

    const { deleted } = await call(client, "delete_folder", { path: "work", confirm: true })
    expect(deleted).toBe(true)
    expect(await readdir(dir)).toEqual([])
    expect(JSON.parse(await readFile(statusesPath(), "utf8"))).toEqual({})
  })

  test("refuses to delete the notes root", async () => {
    const dir = await tempDir()
    await seedNote(dir, "a.md", "# Alpha")
    const client = await connect(dir)

    await call(client, "delete_folder", { path: "", confirm: true }, { isError: true })
    expect(await readdir(dir)).toEqual(["a.md"])
  })

  test("rejects ids that escape the notes directory", async () => {
    const dir = await tempDir()
    const outside = await tempDir()
    await Bun.write(join(outside, "secret.md"), "# Secret")

    const client = await connect(dir)

    for (const id of ["../secret.md", "../../" + outside.split("/").pop() + "/secret.md", ".hidden.md"]) {
      await call(client, "read_note", { id }, { isError: true })
    }

    expect(await readFile(join(outside, "secret.md"), "utf8")).toBe("# Secret")
  })

  test("rejects invalid status values", async () => {
    const dir = await tempDir()
    await seedNote(dir, "a.md", "# Alpha")
    const client = await connect(dir)

    const result = await client.callTool({ name: "set_status", arguments: { id: "a.md", status: "someday" } })
    expect(result.isError).toBe(true)
  })
})

function statusesPath(): string {
  return join(process.env.TOTE_CONFIG_DIR!, "statuses.json")
}
