import { useCallback, useEffect, useMemo, useRef, useState } from "react"
import { useKeyboard, useRenderer, useTerminalDimensions } from "@opentui/react"
import { ConfirmDialog } from "./components/confirm-dialog"
import { Editor, type EditorFindHandle } from "./components/editor"
import type { FindResult } from "./components/find-bar"
import { GitView } from "./components/git-view"
import { Header } from "./components/header"
import { HelpOverlay } from "./components/help-overlay"
import { MoveDialog, type MoveDestination } from "./components/move-dialog"
import { NoteList } from "./components/note-list"
import { PathPromptDialog } from "./components/path-prompt-dialog"
import { PromptDialog } from "./components/prompt-dialog"
import { StatusBar } from "./components/status-bar"
import { gitRowKey, useGit } from "./hooks/use-git"
import { useNotes } from "./hooks/use-notes"
import { createAppClipboard, type ClipboardWriter } from "./lib/clipboard"
import {
  contractHome,
  expandHome,
  listPathCompletions,
  type PathCompletion,
} from "./lib/path-completion"
import { filterNotes, noteTitle, parentFolder, type Note } from "./lib/notes"
import {
  buildTreeRows,
  countNotesInFolder,
  folderRowKey,
  noteRowKey,
  rowKey,
  type TreeRow,
} from "./lib/tree"
import {
  closeOpencodeSplit,
  sendOpencodePrompt,
  type AppleScriptRunner,
  type OpencodeSplit,
} from "./lib/opencode"
import { countWords } from "./lib/text"
import { theme } from "./theme"
import type {
  AppMode,
  CopyState,
  Mode,
  OpencodeState,
  SidebarSelection,
} from "./types"

type AppProps = {
  notesDir: string
  /** Injection point for tests; defaults to the system clipboard. */
  copyText?: ClipboardWriter
  /** Optional Ghostty split running OpenCode; closed on quit. */
  opencodeSplit?: OpencodeSplit | null
  /** Injection point for tests; defaults to AppleScript. */
  opencodeRunner?: AppleScriptRunner
}

type MoveSource =
  | { kind: "note"; id: string; folder: string; label: string }
  | { kind: "folder"; path: string; label: string }

type ResizeMouseEvent = { x: number }

const MIN_WIDTH = 56
const MIN_HEIGHT = 16
const SIDEBAR_MIN_WIDTH = 26
const SIDEBAR_MAX_WIDTH = 60
const SIDEBAR_DEFAULT_WIDTH = 34
const SIDEBAR_RESIZE_STEP = 4
const EMPTY_FIND_RESULT: FindResult = { index: -1, total: 0 }

export function App({ notesDir, copyText, opencodeSplit, opencodeRunner }: AppProps) {
  const renderer = useRenderer()
  const { width, height } = useTerminalDimensions()
  const clipboard = useMemo(() => createAppClipboard(renderer), [renderer])
  const writeClipboard = copyText ?? clipboard.writeText
  const {
    notes,
    folders,
    selectedId,
    loading,
    loadError,
    saveState,
    saveError,
    lastSavedAt,
    selectNote,
    create,
    update,
    remove,
    createFolder,
    removeFolder,
    moveNote,
    moveFolder,
    saveNow,
    saveAllSync,
  } = useNotes(notesDir)

  const {
    rows: gitRows,
    selectedKey: gitSelectedKey,
    loading: gitLoading,
    loadError: gitLoadError,
    statusMessage: gitStatusMessage,
    expandedKeys: gitExpandedKeys,
    workspaces: gitWorkspaces,
    projects: gitProjects,
    addWorkspace,
    removeWorkspace,
    refreshWorkspace,
    refreshProject,
    checkoutBranch,
    toggleExpand: toggleGitExpand,
    expand: expandGit,
    selectKey: selectGitKey,
    moveSelection: moveGitSelection,
    setStatusMessage: setGitStatusMessage,
  } = useGit()

  const [appMode, setAppMode] = useState<AppMode>("notes")
  const [mode, setMode] = useState<Mode>("list")
  const [query, setQuery] = useState("")
  const [findQuery, setFindQuery] = useState("")
  const [findReplacement, setFindReplacement] = useState("")
  const [findReplaceOpen, setFindReplaceOpen] = useState(false)
  const [findFocus, setFindFocus] = useState<"query" | "replace">("query")
  const [findCaseSensitive, setFindCaseSensitive] = useState(false)
  const [findResult, setFindResult] = useState<FindResult>(EMPTY_FIND_RESULT)
  const [selection, setSelection] = useState<SidebarSelection | null>(null)
  const [collapsedFolders, setCollapsedFolders] = useState<Set<string>>(new Set())
  const [pendingDelete, setPendingDelete] = useState<SidebarSelection | null>(null)
  const [moveSource, setMoveSource] = useState<MoveSource | null>(null)
  const [moveIndex, setMoveIndex] = useState(0)
  const [copyState, setCopyState] = useState<CopyState>("idle")
  const [opencodeState, setOpencodeState] = useState<OpencodeState>("idle")
  const [sidebarOpen, setSidebarOpen] = useState(true)
  const [sidebarWidth, setSidebarWidth] = useState(SIDEBAR_DEFAULT_WIDTH)
  const folderDraftRef = useRef("")
  const [pendingWorkspaceRemove, setPendingWorkspaceRemove] = useState<string | null>(null)
  const [workspaceDraft, setWorkspaceDraft] = useState("")
  const [workspaceCompletions, setWorkspaceCompletions] = useState<PathCompletion[]>([])
  const [workspaceCompletionIndex, setWorkspaceCompletionIndex] = useState(0)
  const completionRequestRef = useRef(0)
  const movingRef = useRef(false)
  const quittingRef = useRef(false)
  const copyTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const opencodeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const getEditorCopyTextRef = useRef<(() => string) | null>(null)
  const editorFindRef = useRef<EditorFindHandle | null>(null)
  const sidebarDragRef = useRef<{ startX: number; startWidth: number } | null>(null)

  const visibleNotes = useMemo(() => filterNotes(notes, query), [notes, query])
  const rows = useMemo<TreeRow[]>(() => {
    if (mode === "search") {
      return visibleNotes.map((note) => ({ kind: "note", note, depth: 0 }))
    }

    return buildTreeRows(notes, folders, collapsedFolders)
  }, [mode, visibleNotes, notes, folders, collapsedFolders])

  const selectedKey = selection
    ? selection.kind === "note"
      ? noteRowKey(selection.id)
      : folderRowKey(selection.path)
    : null
  const selectedIndex = rows.findIndex((row) => rowKey(row) === selectedKey)

  const editorNote =
    selection?.kind === "note"
      ? (notes.find((note) => note.id === selection.id) ?? null)
      : null
  const selectedFolder =
    selection?.kind === "folder"
      ? (folders.find((folder) => folder.path === selection.path) ?? null)
      : null
  const wordCount = editorNote ? countWords(editorNote.content) : 0
  const pendingNote =
    pendingDelete?.kind === "note"
      ? (notes.find((note) => note.id === pendingDelete.id) ?? null)
      : null
  const pendingFolder =
    pendingDelete?.kind === "folder"
      ? (folders.find((folder) => folder.path === pendingDelete.path) ?? null)
      : null
  const pendingFolderNoteCount =
    pendingDelete?.kind === "folder"
      ? countNotesInFolder(notes, pendingDelete.path)
      : 0

  useEffect(() => {
    return () => {
      if (copyTimerRef.current) {
        clearTimeout(copyTimerRef.current)
      }
      if (opencodeTimerRef.current) {
        clearTimeout(opencodeTimerRef.current)
      }
      void clipboard.dispose()
    }
  }, [clipboard])

  const flashCopyState = useCallback((state: CopyState) => {
    if (copyTimerRef.current) {
      clearTimeout(copyTimerRef.current)
    }
    if (opencodeTimerRef.current) {
      clearTimeout(opencodeTimerRef.current)
      opencodeTimerRef.current = null
    }

    setOpencodeState("idle")
    setCopyState(state)
    copyTimerRef.current = setTimeout(() => {
      setCopyState("idle")
    }, 1_800)
  }, [])

  const flashOpencodeState = useCallback((state: OpencodeState) => {
    if (opencodeTimerRef.current) {
      clearTimeout(opencodeTimerRef.current)
    }
    if (copyTimerRef.current) {
      clearTimeout(copyTimerRef.current)
      copyTimerRef.current = null
    }

    setCopyState("idle")
    setOpencodeState(state)
    opencodeTimerRef.current = setTimeout(() => {
      setOpencodeState("idle")
    }, 1_800)
  }, [])

  const copyTextToClipboard = useCallback(
    async (text: string) => {
      if (!text) {
        flashCopyState("failed")
        return false
      }

      try {
        const copied = await writeClipboard(text)
        flashCopyState(copied ? "copied" : "failed")
        return copied
      } catch {
        flashCopyState("failed")
        return false
      }
    },
    [writeClipboard, flashCopyState],
  )

  const copySelectedNote = useCallback(() => {
    if (selection?.kind !== "note") {
      return
    }

    const note = notes.find((candidate) => candidate.id === selection.id)
    if (note) {
      void copyTextToClipboard(note.content)
    }
  }, [selection, notes, copyTextToClipboard])

  const sendNoteToOpencode = useCallback(
    async (note: Note | null, newSession: boolean) => {
      if (!note) {
        return
      }

      if (!note.content.trim()) {
        flashOpencodeState("empty")
        return
      }

      if (!opencodeSplit) {
        flashOpencodeState("unavailable")
        return
      }

      flashOpencodeState("sending")
      const sent = await sendOpencodePrompt(opencodeSplit, note.content, {
        target: newSession ? "new" : "current",
        runner: opencodeRunner,
      })
      flashOpencodeState(sent ? "sent" : "failed")
    },
    [opencodeSplit, opencodeRunner, flashOpencodeState],
  )

  const selectRow = useCallback(
    (row: TreeRow) => {
      if (row.kind === "note") {
        setSelection({ kind: "note", id: row.note.id })
        selectNote(row.note.id)
      } else {
        setSelection({ kind: "folder", path: row.path })
      }
    },
    [selectNote],
  )

  // Keep a valid cursor in the visible list.
  useEffect(() => {
    if (rows.length === 0) {
      if (selection) {
        setSelection(null)
      }
      return
    }

    if (selectedKey !== null && rows.some((row) => rowKey(row) === selectedKey)) {
      return
    }

    const preferred =
      selectedId === null
        ? undefined
        : rows.find((row) => row.kind === "note" && row.note.id === selectedId)
    const firstNote = rows.find((row) => row.kind === "note")
    const next = preferred ?? firstNote ?? rows[0]!
    selectRow(next)
  }, [rows, selectedKey, selection, selectedId, selectRow])

  const moveSelection = useCallback(
    (delta: number) => {
      if (rows.length === 0) {
        return
      }

      const current = selectedIndex
      const next = Math.min(
        rows.length - 1,
        Math.max(0, (current === -1 ? 0 : current) + delta),
      )
      selectRow(rows[next]!)
    },
    [rows, selectedIndex, selectRow],
  )

  const toggleFolder = useCallback((path: string) => {
    setCollapsedFolders((current) => {
      const next = new Set(current)
      if (next.has(path)) {
        next.delete(path)
      } else {
        next.add(path)
      }
      return next
    })
  }, [])

  const expandFolder = useCallback((path: string) => {
    if (!path) {
      return
    }

    setCollapsedFolders((current) => {
      const next = new Set(current)
      let changed = false
      let cursor = path

      while (cursor) {
        if (next.delete(cursor)) {
          changed = true
        }
        cursor = parentFolder(cursor)
      }

      return changed ? next : current
    })
  }, [])

  const openNote = useCallback(
    (id: string) => {
      const note = notes.find((candidate) => candidate.id === id)
      if (note) {
        expandFolder(note.folder)
      }

      selectNote(id)
      setSelection({ kind: "note", id })
      setQuery("")
      setMode("editor")
    },
    [notes, expandFolder, selectNote],
  )

  const openEditor = useCallback(() => {
    if (selection?.kind === "note") {
      openNote(selection.id)
    }
  }, [openNote, selection])

  const createAndEdit = useCallback(async () => {
    let folder = ""

    if (selection?.kind === "folder") {
      folder = selection.path
    } else if (selection?.kind === "note") {
      folder = notes.find((note) => note.id === selection.id)?.folder ?? ""
    }

    const note = await create(folder)
    if (!note) {
      return
    }

    expandFolder(folder)
    setQuery("")
    setSelection({ kind: "note", id: note.id })
    setMode("editor")
  }, [create, selection, notes, expandFolder])

  const openSearch = useCallback(() => {
    setQuery("")
    setMode("search")
  }, [])

  const openFind = useCallback(() => {
    if (!editorNote) {
      return
    }

    editorFindRef.current?.begin()
    setFindFocus("query")
    setMode("find")
  }, [editorNote])

  const openReplace = useCallback(() => {
    if (!editorNote) {
      return
    }

    editorFindRef.current?.begin()
    setFindReplaceOpen(true)
    setFindFocus("query")
    setMode("find")
  }, [editorNote])

  const closeFind = useCallback(() => {
    editorFindRef.current?.close()
    setMode("editor")
  }, [])

  const stepFind = useCallback(
    (direction: 1 | -1) => {
      const handle = editorFindRef.current
      if (!handle) {
        return
      }

      setFindResult(
        direction === 1
          ? handle.next(findQuery, findCaseSensitive)
          : handle.previous(findQuery, findCaseSensitive),
      )
    },
    [findQuery, findCaseSensitive],
  )

  const replaceFindMatch = useCallback(() => {
    const handle = editorFindRef.current
    if (!handle) {
      return
    }

    setFindResult(handle.replace(findQuery, findReplacement, findCaseSensitive))
  }, [findQuery, findReplacement, findCaseSensitive])

  const replaceAllFindMatches = useCallback(() => {
    const handle = editorFindRef.current
    if (!handle) {
      return
    }

    setFindResult(handle.replaceAll(findQuery, findReplacement, findCaseSensitive))
  }, [findQuery, findReplacement, findCaseSensitive])

  const toggleFindCase = useCallback(() => {
    setFindCaseSensitive((current) => !current)
  }, [])

  useEffect(() => {
    if (mode !== "find") {
      return
    }

    if (!editorNote) {
      setMode("editor")
      return
    }

    setFindResult(
      editorFindRef.current?.search(findQuery, findCaseSensitive) ?? EMPTY_FIND_RESULT,
    )
  }, [mode, findQuery, findCaseSensitive, editorNote?.id])

  const openNewFolder = useCallback(() => {
    folderDraftRef.current = ""
    setMode("new-folder")
  }, [])

  const confirmNewFolder = useCallback(async () => {
    const path = folderDraftRef.current.trim()
    if (!path) {
      return
    }

    const folder = await createFolder(path)
    if (!folder) {
      return
    }

    expandFolder(parentFolder(folder.path))
    setSelection({ kind: "folder", path: folder.path })
    folderDraftRef.current = ""
    setMode("list")
  }, [createFolder, expandFolder])

  const askDelete = useCallback(() => {
    if (!selection) {
      return
    }

    setPendingDelete(selection)
    setMode("confirm-delete")
  }, [selection])

  const confirmDelete = useCallback(async () => {
    const target = pendingDelete
    if (!target) {
      setMode("list")
      return
    }

    const preview = rows
    const pivot = selectedIndex >= 0 ? selectedIndex : preview.length
    const deletedRow = (row: TreeRow): boolean => {
      if (target.kind === "note") {
        return row.kind === "note" && row.note.id === target.id
      }

      const prefix = `${target.path}/`
      if (row.kind === "folder") {
        return row.path === target.path || row.path.startsWith(prefix)
      }
      return row.note.folder === target.path || row.note.folder.startsWith(prefix)
    }
    const after = preview.slice(pivot + 1).filter((row) => !deletedRow(row))
    const before = preview.slice(0, pivot).filter((row) => !deletedRow(row))
    const next = after[0] ?? before[before.length - 1] ?? null

    const removed =
      target.kind === "folder"
        ? await removeFolder(target.path)
        : await remove(target.id)

    setPendingDelete(null)
    setMode("list")

    if (!removed) {
      return
    }

    if (next) {
      selectRow(next)
    } else {
      setSelection(null)
    }
  }, [pendingDelete, rows, selectedIndex, remove, removeFolder, selectRow])

  const startMove = useCallback(() => {
    if (!selection) {
      return
    }

    movingRef.current = false

    if (selection.kind === "note") {
      const note = notes.find((candidate) => candidate.id === selection.id)
      if (!note) {
        return
      }

      setMoveSource({
        kind: "note",
        id: note.id,
        folder: note.folder,
        label: noteTitle(note),
      })
    } else {
      setMoveSource({
        kind: "folder",
        path: selection.path,
        label: selection.path,
      })
    }

    setMoveIndex(0)
    setMode("move")
  }, [selection, notes])

  const moveDestinations = useMemo<MoveDestination[]>(() => {
    if (!moveSource) {
      return []
    }

    const excluded = (path: string): boolean => {
      if (moveSource.kind === "note") {
        return path === moveSource.folder
      }

      return (
        path === parentFolder(moveSource.path) ||
        path === moveSource.path ||
        path.startsWith(`${moveSource.path}/`)
      )
    }

    const destinations: MoveDestination[] = []
    if (!excluded("")) {
      destinations.push({ path: "", label: "Top level" })
    }

    for (const folder of folders) {
      if (!excluded(folder.path)) {
        destinations.push({ path: folder.path, label: folder.path })
      }
    }

    return destinations
  }, [moveSource, folders])

  const closeMove = useCallback(() => {
    setMoveSource(null)
    setMode("list")
  }, [])

  const selectedGitRow = useMemo(() => {
    return gitRows.find((row) => gitRowKey(row) === gitSelectedKey) ?? null
  }, [gitRows, gitSelectedKey])

  const openGitWorkspacePrompt = useCallback(() => {
    setWorkspaceDraft("")
    setWorkspaceCompletions([])
    setWorkspaceCompletionIndex(0)
    setMode("git-prompt-workspace")
  }, [])

  const updateWorkspaceDraft = useCallback((value: string) => {
    setWorkspaceDraft(value)
    setWorkspaceCompletionIndex(0)

    const requestId = ++completionRequestRef.current
    void listPathCompletions(value).then((completions) => {
      if (requestId === completionRequestRef.current) {
        setWorkspaceCompletions(completions)
      }
    })
  }, [])

  const applyWorkspaceCompletion = useCallback(() => {
    const completion = workspaceCompletions[workspaceCompletionIndex]
    if (!completion) {
      return
    }

    updateWorkspaceDraft(contractHome(completion.path))
  }, [workspaceCompletions, workspaceCompletionIndex, updateWorkspaceDraft])

  const confirmGitWorkspace = useCallback(async () => {
    const path = workspaceDraft.trim()
    if (!path) {
      setMode("list")
      return
    }

    const added = await addWorkspace(path)
    if (added) {
      setWorkspaceDraft("")
      setWorkspaceCompletions([])
      setWorkspaceCompletionIndex(0)
      setMode("list")
    }
  }, [addWorkspace, workspaceDraft])

  const askRemoveGitWorkspace = useCallback(() => {
    if (selectedGitRow?.kind === "workspace") {
      setPendingWorkspaceRemove(selectedGitRow.id)
      setMode("git-confirm-remove-workspace" as Mode)
    }
  }, [selectedGitRow])

  const confirmRemoveGitWorkspace = useCallback(async () => {
    const id = pendingWorkspaceRemove
    setPendingWorkspaceRemove(null)
    setMode("list")

    if (!id) {
      return
    }

    await removeWorkspace(id)
  }, [pendingWorkspaceRemove, removeWorkspace])

  const refreshGitSelection = useCallback(async () => {
    if (!selectedGitRow) {
      return
    }

    if (selectedGitRow.kind === "workspace") {
      await refreshWorkspace(selectedGitRow.id)
    } else if (selectedGitRow.kind === "project") {
      await refreshProject(selectedGitRow.path)
    }
  }, [selectedGitRow, refreshWorkspace, refreshProject])

  const checkoutGitBranch = useCallback(async () => {
    if (selectedGitRow?.kind !== "branch") {
      return
    }

    await checkoutBranch(selectedGitRow.projectPath, selectedGitRow.name)
  }, [selectedGitRow, checkoutBranch])

  const toggleGitSelection = useCallback(() => {
    if (!selectedGitRow) {
      return
    }

    if (selectedGitRow.kind === "workspace") {
      toggleGitExpand(gitRowKey(selectedGitRow))
    } else if (selectedGitRow.kind === "project") {
      toggleGitExpand(gitRowKey(selectedGitRow))
    }
  }, [selectedGitRow, toggleGitExpand])

  const expandGitSelection = useCallback(() => {
    if (selectedGitRow?.kind === "workspace" || selectedGitRow?.kind === "project") {
      expandGit(gitRowKey(selectedGitRow))
    }
  }, [selectedGitRow, expandGit])

  const confirmMove = useCallback(async () => {
    const source = moveSource
    const destination = moveDestinations[moveIndex]
    if (!source || !destination || movingRef.current) {
      return
    }

    movingRef.current = true

    if (source.kind === "note") {
      const moved = await moveNote(source.id, destination.path)
      if (!moved) {
        movingRef.current = false
        return
      }

      expandFolder(destination.path)
      setSelection({ kind: "note", id: moved.id })
      selectNote(moved.id)
    } else {
      const newPath = await moveFolder(source.path, destination.path)
      if (!newPath) {
        movingRef.current = false
        return
      }

      expandFolder(destination.path)
      if (newPath !== source.path) {
        setCollapsedFolders((current) => {
          const next = new Set<string>()
          const prefix = `${source.path}/`

          for (const path of current) {
            if (path === source.path || path.startsWith(prefix)) {
              next.add(`${newPath}${path.slice(source.path.length)}`)
            } else {
              next.add(path)
            }
          }

          return next
        })
      }

      setSelection({ kind: "folder", path: newPath })
    }

    closeMove()
  }, [
    moveSource,
    moveDestinations,
    moveIndex,
    moveNote,
    moveFolder,
    expandFolder,
    selectNote,
    closeMove,
  ])

  const backToList = useCallback(async () => {
    await saveNow()
    setMode("list")
  }, [saveNow])

  const quit = useCallback(async () => {
    if (quittingRef.current) {
      return
    }

    quittingRef.current = true
    const saved = await saveNow()

    if (!saved) {
      quittingRef.current = false
      return
    }

    closeOpencodeSplit(opencodeSplit)
    renderer.destroy()
  }, [renderer, saveNow, opencodeSplit])

  const handleEditorChange = useCallback(
    (id: string, content: string) => {
      update(id, content)
    },
    [update],
  )

  const maxSidebarWidth = useMemo(
    () => Math.min(SIDEBAR_MAX_WIDTH, Math.max(SIDEBAR_MIN_WIDTH, width - 30)),
    [width],
  )
  const editorWidth = width - (sidebarOpen ? sidebarWidth + 1 : 0)
  const findBarWidth = editorWidth >= 64 ? 52 : undefined
  const findBarCompact = editorWidth < 48

  useEffect(() => {
    setSidebarWidth((current) =>
      Math.min(maxSidebarWidth, Math.max(SIDEBAR_MIN_WIDTH, current)),
    )
  }, [maxSidebarWidth])

  const toggleSidebar = useCallback(() => {
    setSidebarOpen((open) => !open)
  }, [])

  const adjustSidebarWidth = useCallback(
    (delta: number) => {
      if (!sidebarOpen) return
      setSidebarWidth((current) =>
        Math.min(
          maxSidebarWidth,
          Math.max(SIDEBAR_MIN_WIDTH, current + delta),
        ),
      )
    },
    [sidebarOpen, maxSidebarWidth],
  )

  const handleResizerMouseDown = useCallback(
    (event: ResizeMouseEvent) => {
      sidebarDragRef.current = {
        startX: event.x,
        startWidth: sidebarWidth,
      }
    },
    [sidebarWidth],
  )

  const handleResizerDrag = useCallback(
    (event: ResizeMouseEvent) => {
      const drag = sidebarDragRef.current
      if (!drag) return
      const next = drag.startWidth + (event.x - drag.startX)
      setSidebarWidth(Math.min(maxSidebarWidth, Math.max(SIDEBAR_MIN_WIDTH, next)))
    },
    [maxSidebarWidth],
  )

  const handleResizerDragEnd = useCallback(() => {
    sidebarDragRef.current = null
  }, [])

  useEffect(() => {
    const handleSignal = () => {
      saveAllSync()
      closeOpencodeSplit(opencodeSplit)
      renderer.destroy()
      process.exit(0)
    }

    process.on("SIGINT", handleSignal)
    process.on("SIGTERM", handleSignal)

    return () => {
      process.off("SIGINT", handleSignal)
      process.off("SIGTERM", handleSignal)
    }
  }, [renderer, saveAllSync, opencodeSplit])

  useKeyboard((key) => {
    const commandKey = key.super === true || key.ctrl === true
    const optionKey = key.option === true || key.meta === true

    if (key.ctrl && key.name === "c" && !key.shift) {
      key.preventDefault()
      void quit()
      return
    }

    if (key.ctrl && key.name === "s") {
      key.preventDefault()
      void saveNow()
      return
    }

    if (mode === "find") {
      if (key.name === "return" && commandKey) {
        key.preventDefault()
        if (!key.repeated) {
          replaceAllFindMatches()
        }
        return
      }

      if (key.name === "f" && commandKey && optionKey) {
        key.preventDefault()
        setFindReplaceOpen(true)
        setFindFocus("replace")
        return
      }

      if (key.name === "f" && commandKey) {
        key.preventDefault()
        setFindFocus("query")
        return
      }

      if (key.name === "c" && commandKey && optionKey) {
        key.preventDefault()
        toggleFindCase()
        return
      }

      if (key.name === "escape") {
        key.preventDefault()
        closeFind()
        return
      }

      if (key.name === "tab") {
        key.preventDefault()
        if (!findReplaceOpen) {
          setFindReplaceOpen(true)
          setFindFocus("replace")
        } else {
          setFindFocus((current) => (current === "query" ? "replace" : "query"))
        }
        return
      }

      if (key.name === "return") {
        key.preventDefault()
        if (!key.repeated) {
          if (findFocus === "replace") {
            replaceFindMatch()
          } else {
            stepFind(key.shift ? -1 : 1)
          }
        }
        return
      }

      return
    }

    if (mode === "editor" && key.name === "f" && commandKey) {
      key.preventDefault()
      if (!key.repeated) {
        if (optionKey) {
          openReplace()
        } else {
          openFind()
        }
      }
      return
    }

    const copyChord =
      key.name === "c" &&
      (key.super === true || (key.ctrl && key.shift)) &&
      !optionKey

    if (copyChord) {
      if (mode === "editor") {
        key.preventDefault()
        const text = getEditorCopyTextRef.current?.() ?? editorNote?.content ?? ""
        void copyTextToClipboard(text)
      } else if (mode === "list" || mode === "search") {
        key.preventDefault()
        copySelectedNote()
      }
      return
    }

    const opencodeChord =
      key.name === "o" && (key.super === true || (key.ctrl && key.shift))

    if (opencodeChord) {
      if (
        appMode === "notes" &&
        (mode === "list" || mode === "search" || mode === "editor")
      ) {
        key.preventDefault()
        void sendNoteToOpencode(editorNote, false)
      }
      return
    }


    if (appMode === "git") {
      if (mode === "help") {
        if (
          key.name === "escape" ||
          key.name === "?" ||
          (key.name === "/" && key.shift) ||
          key.name === "q"
        ) {
          key.preventDefault()
          setMode("list")
        }
        return
      }

      if (mode === "git-prompt-workspace") {
        if (key.name === "escape") {
          key.preventDefault()
          setWorkspaceDraft("")
          setWorkspaceCompletions([])
          setWorkspaceCompletionIndex(0)
          setMode("list")
          return
        }

        if (key.name === "return") {
          key.preventDefault()
          if (!key.repeated) {
            void confirmGitWorkspace()
          }
          return
        }

        if (key.name === "tab") {
          key.preventDefault()
          applyWorkspaceCompletion()
          return
        }

        if (key.name === "up") {
          key.preventDefault()
          setWorkspaceCompletionIndex((current) =>
            workspaceCompletions.length === 0 ? 0 : (current - 1 + workspaceCompletions.length) % workspaceCompletions.length,
          )
          return
        }

        if (key.name === "down") {
          key.preventDefault()
          setWorkspaceCompletionIndex((current) =>
            workspaceCompletions.length === 0 ? 0 : (current + 1) % workspaceCompletions.length,
          )
        }
        return
      }

      if (mode === "git-confirm-remove-workspace") {
        if (key.name === "y") {
          key.preventDefault()
          if (!key.repeated) {
            void confirmRemoveGitWorkspace()
          }
          return
        }

        if (key.name === "n" || key.name === "escape") {
          key.preventDefault()
          setPendingWorkspaceRemove(null)
          setMode("list")
        }
        return
      }

      if (key.repeated) {
        if (key.name === "j" || key.name === "down") {
          key.preventDefault()
          moveGitSelection(1)
        } else if (key.name === "k" || key.name === "up") {
          key.preventDefault()
          moveGitSelection(-1)
        }
        return
      }

      if (key.ctrl || key.meta || key.super) {
        return
      }

      switch (key.name) {
        case "q":
          key.preventDefault()
          void quit()
          break
        case "g":
        case "escape":
          key.preventDefault()
          setGitStatusMessage(null)
          setAppMode("notes")
          setMode("list")
          break
        case "j":
        case "down":
          key.preventDefault()
          moveGitSelection(1)
          break
        case "k":
        case "up":
          key.preventDefault()
          moveGitSelection(-1)
          break
        case "left":
        case "h":
          key.preventDefault()
          if (selectedGitRow?.kind === "workspace" || selectedGitRow?.kind === "project") {
            toggleGitExpand(gitRowKey(selectedGitRow))
          }
          break
        case "right":
        case "l":
          key.preventDefault()
          expandGitSelection()
          break
        case "home":
          key.preventDefault()
          if (gitRows.length > 0) {
            selectGitKey(gitRowKey(gitRows[0]!))
          }
          break
        case "end":
          key.preventDefault()
          if (gitRows.length > 0) {
            selectGitKey(gitRowKey(gitRows[gitRows.length - 1]!))
          }
          break
        case "a":
          key.preventDefault()
          openGitWorkspacePrompt()
          break
        case "d":
          key.preventDefault()
          askRemoveGitWorkspace()
          break
        case "r":
          key.preventDefault()
          void refreshGitSelection()
          break
        case "?":
          key.preventDefault()
          setMode("help")
          break
        case "return":
        case "e":
          key.preventDefault()
          if (selectedGitRow?.kind === "branch") {
            void checkoutGitBranch()
          } else {
            toggleGitSelection()
          }
          break
        default:
          break
      }
      return
    }

    if (mode === "help") {
      if (
        key.name === "escape" ||
        key.name === "?" ||
        (key.name === "/" && key.shift) ||
        key.name === "q"
      ) {
        key.preventDefault()
        setMode("list")
      }
      return
    }

    if (mode === "confirm-delete") {
      if (key.name === "y") {
        key.preventDefault()
        if (!key.repeated) {
          void confirmDelete()
        }
        return
      }

      if (key.name === "n" || key.name === "escape") {
        key.preventDefault()
        setPendingDelete(null)
        setMode("list")
      }
      return
    }

    if (mode === "new-folder") {
      if (key.name === "escape") {
        key.preventDefault()
        folderDraftRef.current = ""
        setMode("list")
        return
      }

      if (key.name === "return") {
        key.preventDefault()
        if (!key.repeated) {
          void confirmNewFolder()
        }
      }
      return
    }

    if (mode === "move") {
      if (key.name === "escape") {
        key.preventDefault()
        closeMove()
        return
      }

      if (key.name === "return") {
        key.preventDefault()
        if (!key.repeated) {
          void confirmMove()
        }
        return
      }

      if (key.name === "j" || key.name === "down") {
        key.preventDefault()
        if (moveDestinations.length > 0) {
          setMoveIndex((current) =>
            Math.min(moveDestinations.length - 1, current + 1),
          )
        }
        return
      }

      if (key.name === "k" || key.name === "up") {
        key.preventDefault()
        setMoveIndex((current) => Math.max(0, current - 1))
        return
      }

      if (key.name === "g") {
        key.preventDefault()
        setMoveIndex(key.shift ? Math.max(0, moveDestinations.length - 1) : 0)
      }
      return
    }

    if (mode === "search") {
      if (key.name === "escape") {
        key.preventDefault()
        setQuery("")
        setMode("list")
        return
      }

      if (key.name === "return") {
        key.preventDefault()
        const targetRow = rows.find((row) => rowKey(row) === selectedKey)
        const target =
          targetRow?.kind === "note"
            ? targetRow.note
            : (visibleNotes.find((note) => note.id === selectedId) ?? visibleNotes[0])
        if (target) {
          openNote(target.id)
        }
        return
      }

      if (key.name === "down") {
        key.preventDefault()
        moveSelection(1)
        return
      }

      if (key.name === "up") {
        key.preventDefault()
        moveSelection(-1)
        return
      }

      return
    }

    if (mode === "editor") {
      if (key.name === "escape" || key.name === "tab") {
        key.preventDefault()
        void backToList()
      }
      return
    }

    // List mode: repeated presses may keep navigating but must not fire actions.
    if (key.repeated) {
      if (key.name === "j" || key.name === "down") {
        key.preventDefault()
        moveSelection(1)
      } else if (key.name === "k" || key.name === "up") {
        key.preventDefault()
        moveSelection(-1)
      }
      return
    }

    if (key.ctrl || key.meta || key.super) {
      return
    }

    switch (key.name) {
      case "q":
        key.preventDefault()
        void quit()
        break
      case "b":
        key.preventDefault()
        toggleSidebar()
        break
      case "+":
      case "=":
        key.preventDefault()
        adjustSidebarWidth(SIDEBAR_RESIZE_STEP)
        break
      case "-":
      case "_":
        key.preventDefault()
        adjustSidebarWidth(-SIDEBAR_RESIZE_STEP)
        break
      case "tab":
        key.preventDefault()
        openEditor()
        break
      case "n":
        key.preventDefault()
        void createAndEdit()
        break
      case "f":
        key.preventDefault()
        openNewFolder()
        break
      case "m":
        key.preventDefault()
        startMove()
        break
      case "c":
        key.preventDefault()
        copySelectedNote()
        break
      case "o":
        key.preventDefault()
        void sendNoteToOpencode(editorNote, true)
        break
      case "d":
      case "x":
        key.preventDefault()
        askDelete()
        break
      case "/":
        key.preventDefault()
        if (key.shift) {
          setMode("help")
        } else {
          openSearch()
        }
        break
      case "?":
        key.preventDefault()
        setMode("help")
        break
      case "j":
      case "down":
        key.preventDefault()
        moveSelection(1)
        break
      case "k":
      case "up":
        key.preventDefault()
        moveSelection(-1)
        break
      case "left":
        key.preventDefault()
        if (selection?.kind === "folder" && !collapsedFolders.has(selection.path)) {
          toggleFolder(selection.path)
        } else if (selection?.kind === "note") {
          const note = notes.find((candidate) => candidate.id === selection.id)
          const parent = note ? note.folder : ""
          if (parent) {
            setSelection({ kind: "folder", path: parent })
          }
        }
        break
      case "right":
        key.preventDefault()
        if (selection?.kind === "folder" && collapsedFolders.has(selection.path)) {
          toggleFolder(selection.path)
        }
        break
      case "g":
        key.preventDefault()
        setAppMode("git")
        setMode("list")
        break
      case "home":
        key.preventDefault()
        if (rows.length > 0) {
          selectRow(rows[0]!)
        }
        break
      case "end":
        key.preventDefault()
        if (rows.length > 0) {
          selectRow(rows[rows.length - 1]!)
        }
        break
      case "return":
      case "e":
        key.preventDefault()
        if (selection?.kind === "folder") {
          toggleFolder(selection.path)
        } else {
          openEditor()
        }
        break
      default:
        break
    }
  })

  if (width < MIN_WIDTH || height < MIN_HEIGHT) {
    return (
      <MessageScreen
        title="Terminal too small"
        detail={`${width}×${height} — tote needs at least ${MIN_WIDTH}×${MIN_HEIGHT}.`}
      />
    )
  }

  if (appMode === "notes" && loading) {
    return <MessageScreen title="Loading notes…" detail={notesDir} />
  }

  if (appMode === "notes" && loadError) {
    return (
      <MessageScreen
        title="Could not open your notes"
        detail={loadError}
        hint={notesDir}
        danger
      />
    )
  }

  if (appMode === "git" && gitLoading) {
    return <MessageScreen title="Loading git workspaces…" detail={notesDir} />
  }

  if (appMode === "git" && gitLoadError) {
    return (
      <MessageScreen
        title="Could not load git workspaces"
        detail={gitLoadError}
        hint={notesDir}
        danger
      />
    )
  }

  return (
    <box
      style={{
        width: "100%",
        height: "100%",
        flexDirection: "column",
        backgroundColor: theme.bg,
      }}
    >
      <Header noteCount={notes.length} folderCount={folders.length} />

      <box style={{ flexGrow: 1, flexDirection: "row", gap: 0, minHeight: 0 }}>
        {appMode === "notes" ? (
          <>
            <NoteList
              rows={rows}
              totalCount={notes.length}
              selectedKey={selectedKey}
              focused={mode === "list" || mode === "search"}
              searching={mode === "search"}
              query={query}
              onQueryChange={setQuery}
              width={sidebarWidth}
              visible={sidebarOpen}
            />
            {sidebarOpen ? (
              <box
                style={{
                  width: 1,
                  height: "100%",
                  backgroundColor: theme.border,
                }}
                onMouseDown={handleResizerMouseDown}
                onMouseDrag={handleResizerDrag}
                onMouseDragEnd={handleResizerDragEnd}
              />
            ) : null}
            <Editor
              note={editorNote}
              folder={selectedFolder}
              folderNoteCount={
                selectedFolder ? countNotesInFolder(notes, selectedFolder.path) : 0
              }
              focused={mode === "editor"}
              hasNotes={notes.length > 0}
              onChange={handleEditorChange}
              getCopyTextRef={getEditorCopyTextRef}
              find={
                mode === "find"
                  ? {
                      query: findQuery,
                      replacement: findReplacement,
                      replaceOpen: findReplaceOpen,
                      focus: findFocus,
                      caseSensitive: findCaseSensitive,
                      result: findResult,
                    }
                  : undefined
              }
              findBarWidth={findBarWidth}
              findBarCompact={findBarCompact}
              findRef={editorFindRef}
              onFindQueryChange={setFindQuery}
              onFindReplacementChange={setFindReplacement}
              onToggleFindCase={toggleFindCase}
            />
          </>
        ) : (
          <GitView
            rows={gitRows}
            selectedKey={gitSelectedKey}
            statusMessage={gitStatusMessage}
            workspaceCount={gitWorkspaces.length}
            projectCount={gitProjects.length}
          />
        )}
      </box>

      <StatusBar
        appMode={appMode}
        mode={mode}
        saveState={saveState}
        saveError={saveError}
        lastSavedAt={lastSavedAt}
        wordCount={wordCount}
        copyState={copyState}
        opencodeState={opencodeState}
        gitStatusMessage={gitStatusMessage}
      />

      {mode === "help" ? (
        <HelpOverlay appMode={appMode} width={width} height={height} />
      ) : null}

      {mode === "confirm-delete" && pendingDelete ? (
        <ConfirmDialog
          heading={pendingDelete.kind === "folder" ? "delete folder" : "delete note"}
          message={
            pendingDelete.kind === "folder"
              ? `Delete folder “${pendingFolder?.name ?? pendingDelete.path}”?`
              : `Delete “${pendingNote ? noteTitle(pendingNote) : "this note"}”?`
          }
          detail={
            pendingDelete.kind === "folder"
              ? `${pendingFolderNoteCount} ${
                  pendingFolderNoteCount === 1 ? "note" : "notes"
                } and all subfolders will be removed.`
              : "This removes the Markdown file permanently."
          }
          width={width}
          height={height}
        />
      ) : null}

      {mode === "move" && moveSource ? (
        <MoveDialog
          kind={moveSource.kind}
          sourceLabel={moveSource.label}
          destinations={moveDestinations}
          selectedIndex={moveIndex}
          width={width}
          height={height}
        />
      ) : null}

      {mode === "new-folder" ? (
        <PromptDialog
          title="new folder"
          message="New folder at the top level. Use a/b to nest."
          placeholder="folder name"
          width={width}
          height={height}
          onInput={(value) => {
            folderDraftRef.current = value
          }}
        />
      ) : null}

      {mode === "git-prompt-workspace" ? (
        <PathPromptDialog
          title="add workspace"
          message="Path to a directory containing git repositories. Starts from ~."
          placeholder="~/path/to/workspace"
          value={workspaceDraft}
          expandedValue={workspaceDraft ? expandHome(workspaceDraft) : "~"}
          completions={workspaceCompletions}
          selectedIndex={workspaceCompletionIndex}
          width={width}
          height={height}
          onInput={updateWorkspaceDraft}
        />
      ) : null}

      {mode === "git-confirm-remove-workspace" && pendingWorkspaceRemove ? (
        <ConfirmDialog
          heading="remove workspace"
          message="Remove this workspace from tote?"
          detail="Projects will not be deleted from disk."
          width={width}
          height={height}
        />
      ) : null}
    </box>
  )
}

type MessageScreenProps = {
  title: string
  detail: string
  hint?: string
  danger?: boolean
}

function MessageScreen({ title, detail, hint, danger }: MessageScreenProps) {
  return (
    <box
      style={{
        width: "100%",
        height: "100%",
        flexDirection: "column",
        alignItems: "center",
        justifyContent: "center",
        gap: 1,
        paddingX: 2,
        backgroundColor: theme.bg,
      }}
    >
      <text>
        <strong fg={theme.accent}>tote</strong>
        <span fg={theme.dim}>{"  ·  a tiny terminal notebook"}</span>
      </text>
      <text fg={danger ? theme.danger : theme.textBright}>
        <strong>{title}</strong>
      </text>
      <text fg={theme.muted} wrapMode="word">
        {detail}
      </text>
      {hint ? <text fg={theme.dim}>{hint}</text> : null}
      <text fg={theme.dim}>ctrl+c to quit</text>
    </box>
  )
}
