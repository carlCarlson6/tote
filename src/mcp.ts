import { basename } from "node:path"
import { McpServer, type ToolCallback } from "@modelcontextprotocol/sdk/server/mcp.js"
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js"
import type { CallToolResult } from "@modelcontextprotocol/sdk/types.js"
import { z } from "zod"
import {
  createFolder,
  createNote,
  defaultNotesDir,
  deleteFolder,
  deleteNote,
  filterNotes,
  loadLibrary,
  loadNote,
  moveFolder,
  moveNote,
  normalizeFolderPath,
  noteTitle,
  resolveNoteId,
  saveNote,
  type Note,
} from "./lib/notes"
import {
  dropStatus,
  dropStatusFolder,
  loadStatuses,
  moveStatus,
  moveStatusFolder,
  saveStatuses,
  setNoteStatus,
  type NoteStatus,
  type StatusMap,
} from "./lib/statuses"
import { VERSION } from "./lib/version"

export type McpOptions = {
  notesDir: string
}

type ToolOutput = Record<string, unknown>

const INSTRUCTIONS = `Notes are Markdown files. The first non-empty line of a note is its title.
A note id is its path relative to the notes directory (for example "work/2026-10-30-ideas-abc123.md").
A folder path is relative to the notes directory too; "" means the top level.
Notes created, edited, or deleted here appear live in a running tote app.`

/** Build the tote MCP server without binding it to a transport. */
export function buildMcpServer({ notesDir }: McpOptions): McpServer {
  const server = new McpServer(
    { name: "tote", version: VERSION },
    { instructions: INSTRUCTIONS },
  )

  const idSchema = z.string().describe("Note id, as returned by list_notes or create_note.")
  const folderSchema = z
    .string()
    .describe('Folder path relative to the notes directory; "" is the top level.')
  const confirmSchema = z
    .literal(true)
    .describe("Must be true; guards against accidental deletion.")

  defineTool(
    server,
    "list_notes",
    "List notes, newest first.",
    {
      folder: folderSchema.optional().describe("Only notes directly inside this folder."),
      query: z
        .string()
        .optional()
        .describe("Case-insensitive filter on note titles and contents."),
    },
    async ({ folder, query }) => {
      const [{ notes }, statuses] = await Promise.all([
        loadLibrary(notesDir),
        loadStatuses(),
      ])

      const scoped =
        folder === undefined
          ? notes
          : notes.filter((note) => note.folder === normalizeFolderPath(folder))

      return {
        notes: filterNotes(scoped, query ?? "").map((note) => summarize(note, statuses)),
      }
    },
  )

  defineTool(server, "list_folders", "List every folder, by path.", {}, async () => {
    const { folders } = await loadLibrary(notesDir)
    return { folders }
  })

  defineTool(
    server,
    "read_note",
    "Read one note's full content.",
    { id: idSchema },
    async ({ id }) => {
      const note = await requireNote(id)
      return {
        note: { ...note, title: noteTitle(note), status: await statusOf(note.id) },
      }
    },
  )

  defineTool(
    server,
    "create_note",
    "Create a note. The first line of `content` becomes the title and shapes the filename.",
    {
      content: z.string().describe("Markdown body; the first non-empty line is the title."),
      folder: folderSchema.optional().describe("Folder to create the note in, if any."),
    },
    async ({ content, folder }) => {
      const note = await createNote(notesDir, content, folder ?? "")
      return { note: summarize(note, await loadStatuses()) }
    },
  )

  defineTool(
    server,
    "update_note",
    "Write an existing note. Replaces its content unless `append` is true, which adds `content` on a new line.",
    {
      id: idSchema,
      content: z.string().describe("The new Markdown content, or the text to append."),
      append: z.boolean().optional().describe("Append instead of replacing. Default false."),
    },
    async ({ id, content, append }) => {
      const note = await requireNote(id)
      const next = append
        ? note.content === "" || note.content.endsWith("\n")
          ? note.content + content
          : `${note.content}\n${content}`
        : content

      await saveNote(notesDir, { filePath: note.filePath, content: next })
      return { note: summarize(await requireNote(id), await loadStatuses()) }
    },
  )

  defineTool(
    server,
    "delete_note",
    "Permanently delete a note and its status. There is no undo.",
    { id: idSchema, confirm: confirmSchema },
    async ({ id }) => {
      const note = await requireNote(id)
      await deleteNote(note)
      await updateStatuses((statuses) => dropStatus(statuses, note.id))
      return { deleted: true, id: note.id }
    },
  )

  defineTool(
    server,
    "move_note",
    "Move a note into another folder, keeping its status.",
    { id: idSchema, target_folder: folderSchema },
    async ({ id, target_folder }) => {
      const note = await requireNote(id)
      const moved = await moveNote(notesDir, note, target_folder)
      await updateStatuses((statuses) => moveStatus(statuses, note.id, moved.id))
      return { note: summarize(moved, await loadStatuses()) }
    },
  )

  defineTool(
    server,
    "set_status",
    "Set or clear a note's status.",
    { id: idSchema, status: z.enum(["todo", "doing", "done", "closed", "none"]) },
    async ({ id, status }) => {
      const note = await requireNote(id)
      const next = status === "none" ? null : (status as NoteStatus)
      await updateStatuses((statuses) => setNoteStatus(statuses, note.id, next))
      return { id: note.id, status }
    },
  )

  defineTool(
    server,
    "create_folder",
    "Create a folder. Use a/b to nest; missing parents are created.",
    { path: folderSchema.describe("Folder path to create, e.g. work/projects.") },
    async ({ path }) => {
      return { folder: await createFolder(notesDir, path) }
    },
  )

  defineTool(
    server,
    "move_folder",
    "Move a folder, with everything inside it, into another folder.",
    {
      path: folderSchema.describe("Folder to move."),
      target_folder: folderSchema.describe('Destination folder; "" is the top level.'),
    },
    async ({ path, target_folder }) => {
      const source = normalizeFolderPath(path)
      const newPath = await moveFolder(notesDir, source, target_folder)
      await updateStatuses((statuses) => moveStatusFolder(statuses, source, newPath))
      return { path: newPath }
    },
  )

  defineTool(
    server,
    "delete_folder",
    "Permanently delete a folder and every note and subfolder in it. There is no undo.",
    { path: folderSchema.describe("Folder to delete."), confirm: confirmSchema },
    async ({ path }) => {
      const source = normalizeFolderPath(path)
      await deleteFolder(notesDir, source)
      await updateStatuses((statuses) => dropStatusFolder(statuses, source))
      return { deleted: true, path: source }
    },
  )

  return server

  async function requireNote(id: string): Promise<Note> {
    const note = await loadNote(notesDir, id)
    if (!note) {
      throw new Error(`Note not found: ${id}`)
    }
    return note
  }

  async function statusOf(id: string): Promise<NoteStatus | null> {
    return (await loadStatuses())[id] ?? null
  }
}

/** Read-modify-write statuses.json, skipping the write when nothing changed. */
async function updateStatuses(transform: (statuses: StatusMap) => StatusMap): Promise<void> {
  const current = await loadStatuses()
  const next = transform(current)
  if (next !== current) {
    await saveStatuses(next)
  }
}

function summarize(note: Note, statuses: StatusMap): ToolOutput {
  return {
    id: note.id,
    title: noteTitle(note),
    folder: note.folder,
    status: statuses[note.id] ?? null,
    updatedAt: new Date(note.updatedAt).toISOString(),
  }
}

type ToolArgs<Shape extends z.ZodRawShape> = {
  [Key in keyof Shape]: z.output<Shape[Key]>
}

function defineTool<Input extends z.ZodRawShape>(
  server: McpServer,
  name: string,
  description: string,
  inputSchema: Input,
  run: (args: ToolArgs<Input>) => Promise<ToolOutput>,
): void {
  // The SDK's callback type is a deferred conditional on `Input`, which only
  // resolves for the caller, so the cast is confined to this one spot.
  const handler = (async (args: ToolArgs<Input>): Promise<CallToolResult> => {
    try {
      const result = await run(args)
      return {
        content: [{ type: "text", text: JSON.stringify(result, null, 2) }],
        structuredContent: result,
      }
    } catch (error) {
      return {
        isError: true,
        content: [
          { type: "text", text: error instanceof Error ? error.message : String(error) },
        ],
      }
    }
  }) as unknown as ToolCallback<Input>

  server.registerTool(name, { description, inputSchema }, handler)
}

/** Run the MCP server over stdin/stdout. Returns when the client disconnects. */
export async function runMcpServer(
  options: McpOptions = { notesDir: defaultNotesDir() },
): Promise<void> {
  const server = buildMcpServer(options)
  await server.connect(new StdioServerTransport())
}
