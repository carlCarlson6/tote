import { watch, type FSWatcher } from "node:fs"
import { mkdir } from "node:fs/promises"
import { basename, dirname, join } from "node:path"
import { useCallback, useEffect, useRef, useState } from "react"
import {
  createFolder as createFolderOnDisk,
  createNote,
  deleteFolder as deleteFolderOnDisk,
  deleteNote,
  listFolders,
  loadLibrary,
  moveFolder as moveFolderOnDisk,
  moveNote as moveNoteOnDisk,
  saveNote,
  saveNoteSync,
  type Folder,
  type Note,
} from "../lib/notes"
import {
  dropStatus,
  dropStatusFolder,
  loadStatuses,
  moveStatus,
  moveStatusFolder,
  saveStatusesSync,
  setNoteStatus,
  statusesPath,
  type NoteStatus,
  type StatusMap,
} from "../lib/statuses"

export type SaveState = "saved" | "unsaved" | "saving" | "error"

const AUTOSAVE_DELAY_MS = 450
const RELOAD_DEBOUNCE_MS = 150

export type NotesStore = {
  notes: Note[]
  folders: Folder[]
  statuses: StatusMap
  selectedId: string | null
  selectedNote: Note | null
  loading: boolean
  loadError: string | null
  saveState: SaveState
  saveError: string | null
  lastSavedAt: number | null
  selectNote: (id: string) => void
  create: (folder?: string) => Promise<Note | null>
  update: (id: string, content: string) => void
  setStatus: (id: string, status: NoteStatus | null) => void
  remove: (id: string) => Promise<boolean>
  createFolder: (path: string) => Promise<Folder | null>
  removeFolder: (path: string) => Promise<boolean>
  moveNote: (id: string, targetFolder: string) => Promise<Note | null>
  moveFolder: (path: string, targetFolder: string) => Promise<string | null>
  saveNow: () => Promise<boolean>
  saveAllSync: () => void
}

export function useNotes(notesDir: string): NotesStore {
  const [notes, setNotes] = useState<Note[]>([])
  const [folders, setFolders] = useState<Folder[]>([])
  const [statuses, setStatuses] = useState<StatusMap>({})
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [saveState, setSaveState] = useState<SaveState>("saved")
  const [saveError, setSaveError] = useState<string | null>(null)
  const [lastSavedAt, setLastSavedAt] = useState<number | null>(null)

  const notesRef = useRef(notes)
  notesRef.current = notes

  const statusesRef = useRef(statuses)
  statusesRef.current = statuses

  const pendingRef = useRef(new Map<string, string>())
  const timersRef = useRef(new Map<string, ReturnType<typeof setTimeout>>())

  /**
   * Apply and persist a status change. The status file is tiny, so writing it
   * synchronously keeps the sidebar and the config in lockstep.
   */
  const commitStatuses = useCallback((next: StatusMap) => {
    if (next === statusesRef.current) {
      return
    }

    statusesRef.current = next
    setStatuses(next)

    try {
      saveStatusesSync(next)
      setSaveError(null)
    } catch (error) {
      setSaveError(formatError(error))
      setSaveState("error")
    }
  }, [])

  useEffect(() => {
    let cancelled = false

    setLoading(true)
    setLoadError(null)

    Promise.all([loadLibrary(notesDir), loadStatuses()])
      .then(([{ notes: loaded, folders: loadedFolders }, loadedStatuses]) => {
        if (cancelled) {
          return
        }

        setNotes(loaded)
        setFolders(loadedFolders)
        statusesRef.current = loadedStatuses
        setStatuses(loadedStatuses)
        setSelectedId(loaded[0]?.id ?? null)
        setSaveState("saved")
        setLastSavedAt(loaded[0]?.updatedAt ?? null)
        setLoading(false)
      })
      .catch((error: unknown) => {
        if (cancelled) {
          return
        }

        setLoadError(formatError(error))
        setLoading(false)
      })

    return () => {
      cancelled = true
    }
  }, [notesDir])

  /** Forget a note's pending content and cancel its autosave timer. */
  const discardPending = useCallback((id: string) => {
    pendingRef.current.delete(id)
    const timer = timersRef.current.get(id)
    if (timer) {
      clearTimeout(timer)
      timersRef.current.delete(id)
    }
  }, [])

  const reloadRef = useRef<() => Promise<void>>(async () => {})
  reloadRef.current = async () => {
    const statusesBefore = statusesRef.current

    let loadedNotes: Note[]
    let loadedFolders: Folder[]
    let loadedStatuses: StatusMap

    try {
      ;[{ notes: loadedNotes, folders: loadedFolders }, loadedStatuses] = await Promise.all([
        loadLibrary(notesDir),
        loadStatuses(),
      ])
    } catch {
      // A file may vanish mid-read; the next change event triggers another scan.
      return
    }

    const loadedIds = new Set(loadedNotes.map((note) => note.id))

    // Notes deleted elsewhere are gone, along with their pending edits.
    for (const id of [...pendingRef.current.keys()]) {
      if (!loadedIds.has(id)) {
        discardPending(id)
      }
    }

    setNotes((current) => {
      const byId = new Map(current.map((note) => [note.id, note]))
      return loadedNotes.map((disk) => {
        const local = byId.get(disk.id)
        // Unsaved edits win, and so does a save that landed after the scan read the file.
        if (local && (pendingRef.current.has(disk.id) || local.updatedAt > disk.updatedAt)) {
          return local
        }
        return disk
      })
    })
    setFolders(loadedFolders)

    // A status committed while the file was being read would be overwritten by
    // this stale copy; its own write triggers another reload instead.
    if (statusesRef.current === statusesBefore) {
      statusesRef.current = loadedStatuses
      setStatuses(loadedStatuses)
    }

    setSaveState(pendingRef.current.size === 0 ? "saved" : "unsaved")
  }

  // Live refresh: pick up notes and statuses changed by other tools, including
  // the `tote mcp` server. Writing here also fires the watcher, but the reload
  // keeps the in-memory copy whenever it already matches disk.
  useEffect(() => {
    if (loading) {
      return
    }

    let disposed = false
    let timer: ReturnType<typeof setTimeout> | null = null
    const watchers: FSWatcher[] = []

    const schedule = () => {
      if (timer) {
        clearTimeout(timer)
      }
      timer = setTimeout(() => {
        timer = null
        void reloadRef.current()
      }, RELOAD_DEBOUNCE_MS)
    }

    const watchDirectory = (dir: string, options: { recursive?: boolean }, filter?: (filename: string) => boolean) => {
      if (disposed) {
        return
      }

      try {
        const watcher = watch(dir, options, (_event, filename) => {
          if (!filter || filter(String(filename))) {
            schedule()
          }
        })
        // A removed directory surfaces here; there is nothing to watch until restart.
        watcher.on("error", () => {})
        watchers.push(watcher)
      } catch {
        // Notes and statuses still work without live refresh.
      }
    }

    watchDirectory(notesDir, { recursive: true })

    const statusDir = dirname(statusesPath())
    void mkdir(statusDir, { recursive: true }).then(() => {
      watchDirectory(statusDir, {}, (filename) => filename === basename(statusesPath()))
    })

    return () => {
      disposed = true
      if (timer) {
        clearTimeout(timer)
      }
      for (const watcher of watchers) {
        watcher.close()
      }
    }
  }, [notesDir, loading])

  const persist = useCallback(
    async (id: string): Promise<boolean> => {
      const content = pendingRef.current.get(id)
      if (content === undefined) {
        return true
      }

      const note = notesRef.current.find((candidate) => candidate.id === id)
      if (!note) {
        pendingRef.current.delete(id)
        return true
      }

      setSaveState("saving")

      try {
        const timestamps = await saveNote(notesDir, { filePath: note.filePath, content })

        // Keep newer keystrokes pending; only clear the exact content we wrote.
        if (pendingRef.current.get(id) === content) {
          pendingRef.current.delete(id)
        }

        setNotes((current) =>
          current.map((candidate) =>
            candidate.id === id
              ? {
                  ...candidate,
                  updatedAt: timestamps.updatedAt,
                  createdAt: timestamps.createdAt,
                }
              : candidate,
          ),
        )
        setLastSavedAt(Date.now())
        setSaveError(null)
        setSaveState(pendingRef.current.size === 0 ? "saved" : "unsaved")
        return true
      } catch (error) {
        setSaveError(formatError(error))
        setSaveState("error")
        return false
      }
    },
    [notesDir],
  )

  const persistRef = useRef(persist)
  persistRef.current = persist

  const scheduleSave = useCallback((id: string, content: string) => {
    pendingRef.current.set(id, content)
    setSaveState("unsaved")

    const existing = timersRef.current.get(id)
    if (existing) {
      clearTimeout(existing)
    }

    const timer = setTimeout(() => {
      timersRef.current.delete(id)
      void persistRef.current(id)
    }, AUTOSAVE_DELAY_MS)

    timersRef.current.set(id, timer)
  }, [])

  const update = useCallback(
    (id: string, content: string) => {
      setNotes((current) =>
        current.map((note) => (note.id === id ? { ...note, content } : note)),
      )
      scheduleSave(id, content)
    },
    [scheduleSave],
  )

  const setStatus = useCallback(
    (id: string, status: NoteStatus | null) => {
      commitStatuses(setNoteStatus(statusesRef.current, id, status))
    },
    [commitStatuses],
  )

  const selectNote = useCallback((id: string) => {
    setSelectedId(id)
  }, [])

  const create = useCallback(
    async (folder = ""): Promise<Note | null> => {
      try {
        const note = await createNote(notesDir, "", folder)
        setNotes((current) => [note, ...current])
        setSelectedId(note.id)
        setSaveState("saved")
        setSaveError(null)
        return note
      } catch (error) {
        setSaveError(formatError(error))
        setSaveState("error")
        return null
      }
    },
    [notesDir],
  )

  const remove = useCallback(
    async (id: string): Promise<boolean> => {
      const note = notesRef.current.find((candidate) => candidate.id === id)
      if (!note) {
        return true
      }

      try {
        await deleteNote(note)
      } catch (error) {
        setSaveError(formatError(error))
        setSaveState("error")
        return false
      }

      discardPending(id)
      commitStatuses(dropStatus(statusesRef.current, id))

      const index = notesRef.current.findIndex((candidate) => candidate.id === id)
      const remaining = notesRef.current.filter((candidate) => candidate.id !== id)

      setNotes(remaining)
      setSaveState(pendingRef.current.size === 0 ? "saved" : "unsaved")

      if (selectedId === id) {
        setSelectedId(remaining[Math.min(index, remaining.length - 1)]?.id ?? null)
      }

      return true
    },
    [selectedId, commitStatuses, discardPending],
  )

  const createFolder = useCallback(
    async (path: string): Promise<Folder | null> => {
      try {
        const folder = await createFolderOnDisk(notesDir, path)
        const updated = await listFolders(notesDir)
        setFolders(updated)
        setSaveError(null)
        setSaveState(pendingRef.current.size === 0 ? "saved" : "unsaved")
        return updated.find((candidate) => candidate.path === folder.path) ?? folder
      } catch (error) {
        setSaveError(formatError(error))
        setSaveState("error")
        return null
      }
    },
    [notesDir],
  )

  const removeFolder = useCallback(
    async (path: string): Promise<boolean> => {
      const prefix = `${path}/`
      const inside = (folder: string) => folder === path || folder.startsWith(prefix)

      try {
        await deleteFolderOnDisk(notesDir, path)
      } catch (error) {
        setSaveError(formatError(error))
        setSaveState("error")
        return false
      }

      for (const note of notesRef.current) {
        if (inside(note.folder)) {
          discardPending(note.id)
        }
      }

      commitStatuses(dropStatusFolder(statusesRef.current, path))

      const remaining = notesRef.current.filter((note) => !inside(note.folder))
      setNotes(remaining)
      setFolders((current) => current.filter((folder) => !inside(folder.path)))
      setSaveState(pendingRef.current.size === 0 ? "saved" : "unsaved")

      if (selectedId && inside(selectedId)) {
        setSelectedId(remaining[0]?.id ?? null)
      }

      return true
    },
    [notesDir, selectedId, commitStatuses, discardPending],
  )

  const moveNote = useCallback(
    async (id: string, targetFolder: string): Promise<Note | null> => {
      const note = notesRef.current.find((candidate) => candidate.id === id)
      if (!note) {
        return null
      }

      if (note.folder === targetFolder) {
        return note
      }

      const timer = timersRef.current.get(id)
      if (timer) {
        clearTimeout(timer)
        timersRef.current.delete(id)
      }

      if (!(await persistRef.current(id))) {
        return null
      }

      try {
        const moved = await moveNoteOnDisk(notesDir, note, targetFolder)
        commitStatuses(moveStatus(statusesRef.current, id, moved.id))
        setNotes((current) =>
          current.map((candidate) =>
            candidate.id === id
              ? {
                  ...candidate,
                  id: moved.id,
                  filePath: moved.filePath,
                  folder: moved.folder,
                }
              : candidate,
          ),
        )

        if (selectedId === id) {
          setSelectedId(moved.id)
        }

        setSaveError(null)
        setSaveState(pendingRef.current.size === 0 ? "saved" : "unsaved")
        return moved
      } catch (error) {
        setSaveError(formatError(error))
        setSaveState("error")
        return null
      }
    },
    [notesDir, selectedId, commitStatuses],
  )

  const moveFolder = useCallback(
    async (path: string, targetFolder: string): Promise<string | null> => {
      const prefix = `${path}/`
      const affected = notesRef.current.filter(
        (note) => note.folder === path || note.folder.startsWith(prefix),
      )

      for (const note of affected) {
        const timer = timersRef.current.get(note.id)
        if (timer) {
          clearTimeout(timer)
          timersRef.current.delete(note.id)
        }
      }

      const saved = await Promise.all(affected.map((note) => persistRef.current(note.id)))
      if (!saved.every(Boolean)) {
        return null
      }

      try {
        const newPath = await moveFolderOnDisk(notesDir, path, targetFolder)

        if (newPath !== path) {
          commitStatuses(moveStatusFolder(statusesRef.current, path, newPath))

          setNotes((current) =>
            current.map((note) => {
              if (note.folder !== path && !note.folder.startsWith(prefix)) {
                return note
              }

              const id = `${newPath}${note.id.slice(path.length)}`
              const folder = `${newPath}${note.folder.slice(path.length)}`
              return {
                ...note,
                id,
                folder,
                filePath: join(notesDir, ...id.split("/")),
              }
            }),
          )

          setFolders((current) =>
            current
              .map((folder) => {
                if (folder.path !== path && !folder.path.startsWith(prefix)) {
                  return folder
                }

                const folderPath = `${newPath}${folder.path.slice(path.length)}`
                return {
                  ...folder,
                  path: folderPath,
                  depth: folderPath.split("/").length - 1,
                }
              })
              .sort((a, b) => a.path.localeCompare(b.path)),
          )

          if (selectedId && (selectedId === path || selectedId.startsWith(prefix))) {
            setSelectedId(`${newPath}${selectedId.slice(path.length)}`)
          }
        }

        setSaveError(null)
        setSaveState(pendingRef.current.size === 0 ? "saved" : "unsaved")
        return newPath
      } catch (error) {
        setSaveError(formatError(error))
        setSaveState("error")
        return null
      }
    },
    [notesDir, selectedId, commitStatuses],
  )

  const saveNow = useCallback(async (): Promise<boolean> => {
    for (const timer of timersRef.current.values()) {
      clearTimeout(timer)
    }
    timersRef.current.clear()

    for (let pass = 0; pass < 5 && pendingRef.current.size > 0; pass++) {
      const ids = [...pendingRef.current.keys()]
      const results = await Promise.all(ids.map((id) => persistRef.current(id)))
      if (!results.every(Boolean)) {
        return false
      }
    }

    return pendingRef.current.size === 0
  }, [])

  const saveAllSync = useCallback(() => {
    for (const timer of timersRef.current.values()) {
      clearTimeout(timer)
    }
    timersRef.current.clear()

    for (const [id, content] of [...pendingRef.current]) {
      const note = notesRef.current.find((candidate) => candidate.id === id)
      if (!note) {
        pendingRef.current.delete(id)
        continue
      }

      try {
        saveNoteSync({ filePath: note.filePath, content })
        pendingRef.current.delete(id)
      } catch {
        // Best effort on exit; the pending content stays in the in-memory copy.
      }
    }
  }, [])

  // Flush pending edits if the React tree unmounts outside the normal quit path.
  useEffect(() => saveAllSync, [saveAllSync])

  const selectedNote = notes.find((note) => note.id === selectedId) ?? null

  return {
    notes,
    folders,
    statuses,
    selectedId,
    selectedNote,
    loading,
    loadError,
    saveState,
    saveError,
    lastSavedAt,
    selectNote,
    create,
    update,
    setStatus,
    remove,
    createFolder,
    removeFolder,
    moveNote,
    moveFolder,
    saveNow,
    saveAllSync,
  }
}

function formatError(error: unknown): string {
  if (error instanceof Error) {
    return error.message
  }

  return String(error)
}
