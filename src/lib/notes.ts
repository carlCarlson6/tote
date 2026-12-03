import { randomBytes } from "node:crypto"
import {
  access,
  mkdir,
  readdir,
  readFile,
  rename,
  rm,
  stat,
  writeFile,
} from "node:fs/promises"
import { mkdirSync, renameSync, writeFileSync } from "node:fs"
import { basename, dirname, extname, join, resolve } from "node:path"
import { homedir } from "node:os"
import { deriveTitle, slugify } from "./text"

export type Note = {
  /** Stable identifier: the note's path relative to the notes directory. */
  id: string
  filePath: string
  /** Folder path relative to the notes directory; "" is the top level. */
  folder: string
  content: string
  updatedAt: number
  createdAt: number
}

export type Folder = {
  /** Folder path relative to the notes directory. */
  path: string
  name: string
  /** Nesting level; top-level folders have depth 0. */
  depth: number
}

export type NoteDraft = Pick<Note, "filePath" | "content">

export function defaultNotesDir(): string {
  const fromEnv = process.env.TOTE_DIR?.trim()
  if (fromEnv) {
    return resolve(expandHome(fromEnv))
  }

  return join(homedir(), ".tote", "notes")
}

export async function ensureNotesDir(dir: string): Promise<string> {
  await mkdir(dir, { recursive: true })
  return dir
}

/** Load every note and folder under `dir`, recursively. */
export async function loadLibrary(
  dir: string,
): Promise<{ notes: Note[]; folders: Folder[] }> {
  await ensureNotesDir(dir)

  const scanned = await scanTree(dir)
  const notes = await Promise.all(
    scanned.files.map(({ filePath, folder }) => readNoteFile(filePath, folder)),
  )

  return {
    notes: notes
      .filter((note): note is Note => note !== null)
      .sort((a, b) => b.updatedAt - a.updatedAt),
    folders: scanned.folders,
  }
}

/** Load a single note by id; returns null when it does not exist. */
export async function loadNote(dir: string, id: string): Promise<Note | null> {
  const { filePath, folder } = resolveNoteId(dir, id)
  return readNoteFile(filePath, folder)
}

/**
 * Turn a note id (its path relative to the notes directory) into an absolute
 * file path, rejecting ids that would escape the notes directory.
 */
export function resolveNoteId(dir: string, id: string): { filePath: string; folder: string } {
  const normalized = id.trim().replace(/\\/g, "/")
  const slash = normalized.lastIndexOf("/")
  const folder = slash === -1 ? "" : normalized.slice(0, slash)
  const name = slash === -1 ? normalized : normalized.slice(slash + 1)

  if (
    !name ||
    name.startsWith(".") ||
    name.includes("\0") ||
    !name.toLowerCase().endsWith(".md")
  ) {
    throw new Error(`Invalid note id: ${id}`)
  }

  const safeFolder = normalizeFolderPath(folder)
  return { filePath: join(notesPath(dir, safeFolder), name), folder: safeFolder }
}

async function readNoteFile(filePath: string, folder: string): Promise<Note | null> {
  try {
    const [content, stats] = await Promise.all([
      readFile(filePath, "utf8"),
      stat(filePath),
    ])

    return {
      id: folder ? `${folder}/${basename(filePath)}` : basename(filePath),
      filePath,
      folder,
      content,
      updatedAt: stats.mtimeMs,
      createdAt: stats.birthtimeMs || stats.mtimeMs,
    }
  } catch (error) {
    if (isNotFound(error)) {
      return null
    }
    throw error
  }
}

export async function loadNotes(dir: string): Promise<Note[]> {
  return (await loadLibrary(dir)).notes
}

/** List all visible folders under `dir`, sorted by path. */
export async function listFolders(dir: string): Promise<Folder[]> {
  await ensureNotesDir(dir)
  return (await scanTree(dir)).folders
}

export async function createNote(
  dir: string,
  content = "",
  folder = "",
): Promise<Note> {
  const targetFolder = normalizeFolderPath(folder)
  const now = new Date()
  const filename = `${dateStamp(now)}-${slugify(deriveTitle(content))}-${randomBytes(3).toString("hex")}.md`
  const filePath = join(notesPath(dir, targetFolder), filename)
  const note: Note = {
    id: targetFolder ? `${targetFolder}/${filename}` : filename,
    filePath,
    folder: targetFolder,
    content,
    updatedAt: now.getTime(),
    createdAt: now.getTime(),
  }

  return { ...note, ...(await writeNote(note)) }
}

/** Create a folder (including any missing parents) and return it. */
export async function createFolder(dir: string, folderPath: string): Promise<Folder> {
  const path = normalizeFolderPath(folderPath)

  if (!path) {
    throw new Error("Folder name is required")
  }

  await mkdir(notesPath(dir, path), { recursive: true })

  return {
    path,
    name: basename(path),
    depth: path.split("/").length - 1,
  }
}

/** Atomically persist a note and return its fresh timestamps. */
export async function saveNote(
  dir: string,
  note: NoteDraft,
): Promise<Pick<Note, "updatedAt" | "createdAt">> {
  await ensureNotesDir(dir)
  return writeNote(note)
}

/** Best-effort synchronous save used on process exit. */
export function saveNoteSync(note: NoteDraft): void {
  mkdirSync(dirname(note.filePath), { recursive: true })

  const tempPath = join(
    dirname(note.filePath),
    `.${basename(note.filePath)}.${randomBytes(4).toString("hex")}.tmp`,
  )
  writeFileSync(tempPath, note.content, "utf8")
  renameSync(tempPath, note.filePath)
}

export async function deleteNote(note: Pick<Note, "filePath">): Promise<void> {
  await rm(note.filePath, { force: true })
}

/** Delete a folder and everything inside it. */
export async function deleteFolder(dir: string, folderPath: string): Promise<void> {
  const path = normalizeFolderPath(folderPath)

  if (!path) {
    throw new Error("Cannot delete the notes root")
  }

  await rm(notesPath(dir, path), { recursive: true, force: true })
}

/** Move a note into `targetFolder`, returning its updated identity. */
export async function moveNote(
  dir: string,
  note: Note,
  targetFolder: string,
): Promise<Note> {
  const target = normalizeFolderPath(targetFolder)

  if (target === note.folder) {
    return note
  }

  const targetDir = notesPath(dir, target)
  await mkdir(targetDir, { recursive: true })

  const targetPath = await uniqueFilePath(targetDir, basename(note.filePath))
  await rename(note.filePath, targetPath)

  return {
    ...note,
    id: target ? `${target}/${basename(targetPath)}` : basename(targetPath),
    filePath: targetPath,
    folder: target,
  }
}

/**
 * Move a folder into `targetFolder`, returning its new relative path.
 * The folder keeps its name unless a sibling with that name already exists.
 */
export async function moveFolder(
  dir: string,
  folderPath: string,
  targetFolder: string,
): Promise<string> {
  const source = normalizeFolderPath(folderPath)
  const target = normalizeFolderPath(targetFolder)

  if (!source) {
    throw new Error("Cannot move the notes root")
  }

  if (target === source || target.startsWith(`${source}/`)) {
    throw new Error("Cannot move a folder into itself")
  }

  if (parentFolder(source) === target) {
    return source
  }

  const targetDir = notesPath(dir, target)
  await mkdir(targetDir, { recursive: true })

  const destination = await uniqueDirPath(targetDir, basename(source))
  await rename(notesPath(dir, source), destination)

  return target ? `${target}/${basename(destination)}` : basename(destination)
}

export function filterNotes(notes: Note[], query: string): Note[] {
  const needle = query.trim().toLowerCase()
  if (!needle) {
    return notes
  }

  return notes.filter((note) => {
    const title = deriveTitle(note.content).toLowerCase()
    return title.includes(needle) || note.content.toLowerCase().includes(needle)
  })
}

export function noteTitle(note: Pick<Note, "content">): string {
  return deriveTitle(note.content)
}

/** Normalize a user-supplied folder path and reject unsafe segments. */
export function normalizeFolderPath(input: string): string {
  const segments = input
    .trim()
    .replace(/\\/g, "/")
    .split("/")
    .map((segment) => segment.trim())
    .filter((segment) => segment.length > 0)

  if (
    segments.some(
      (segment) =>
        segment === "." ||
        segment === ".." ||
        segment.startsWith(".") ||
        segment.includes("\0"),
    )
  ) {
    throw new Error("Folder names cannot start with a dot or contain “..”")
  }

  return segments.join("/")
}

export function parentFolder(path: string): string {
  const index = path.lastIndexOf("/")
  return index === -1 ? "" : path.slice(0, index)
}

async function writeNote(
  note: NoteDraft,
): Promise<Pick<Note, "updatedAt" | "createdAt">> {
  const directory = dirname(note.filePath)
  await ensureNotesDir(directory)

  const tempPath = join(
    directory,
    `.${basename(note.filePath)}.${randomBytes(4).toString("hex")}.tmp`,
  )

  try {
    await writeFile(tempPath, note.content, "utf8")
    await rename(tempPath, note.filePath)
  } catch (error) {
    await rm(tempPath, { force: true })
    throw error
  }

  const stats = await stat(note.filePath)
  return {
    updatedAt: stats.mtimeMs,
    createdAt: stats.birthtimeMs || stats.mtimeMs,
  }
}

type TreeScan = {
  folders: Folder[]
  files: Array<{ filePath: string; folder: string }>
}

async function scanTree(
  dir: string,
  relative = "",
  depth = 0,
  result: TreeScan = { folders: [], files: [] },
): Promise<TreeScan> {
  const entries = await readdir(dir, { withFileTypes: true })

  for (const entry of entries) {
    if (entry.name.startsWith(".")) {
      continue
    }

    const filePath = join(dir, entry.name)
    const folder = relative ? `${relative}/${entry.name}` : entry.name

    if (entry.isDirectory()) {
      result.folders.push({ path: folder, name: entry.name, depth })
      await scanTree(filePath, folder, depth + 1, result)
      continue
    }

    if (entry.isFile() && entry.name.toLowerCase().endsWith(".md")) {
      result.files.push({ filePath, folder: relative })
    }
  }

  result.folders.sort((a, b) => a.path.localeCompare(b.path))
  return result
}

function notesPath(dir: string, folder: string): string {
  return folder ? join(dir, ...folder.split("/")) : dir
}

async function uniqueFilePath(directory: string, filename: string): Promise<string> {
  const candidate = join(directory, filename)
  if (!(await pathExists(candidate))) {
    return candidate
  }

  const extension = extname(filename)
  const stem = basename(filename, extension)

  for (let suffix = 2; ; suffix++) {
    const next = join(directory, `${stem}-${suffix}${extension}`)
    if (!(await pathExists(next))) {
      return next
    }
  }
}

async function uniqueDirPath(directory: string, name: string): Promise<string> {
  const candidate = join(directory, name)
  if (!(await pathExists(candidate))) {
    return candidate
  }

  for (let suffix = 2; ; suffix++) {
    const next = join(directory, `${name}-${suffix}`)
    if (!(await pathExists(next))) {
      return next
    }
  }
}

async function pathExists(path: string): Promise<boolean> {
  try {
    await access(path)
    return true
  } catch (error) {
    if (isNotFound(error)) {
      return false
    }
    throw error
  }
}

function dateStamp(date: Date): string {
  const year = date.getFullYear()
  const month = String(date.getMonth() + 1).padStart(2, "0")
  const day = String(date.getDate()).padStart(2, "0")
  return `${year}-${month}-${day}`
}

function expandHome(input: string): string {
  if (input === "~") {
    return homedir()
  }
  if (input.startsWith("~/")) {
    return join(homedir(), input.slice(2))
  }
  return input
}

function isNotFound(error: unknown): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    "code" in error &&
    (error as { code?: string }).code === "ENOENT"
  )
}
