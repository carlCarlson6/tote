import { useCallback, useEffect, useMemo, useRef } from "react"
import type { TextareaRenderable } from "@opentui/core"
import { FindBar, type FindResult } from "./find-bar"
import {
  findMatches,
  indexOfMatch,
  matchIndexFromOffset,
  previousMatchIndexFromOffset,
  replaceMatches,
  type FindMatch,
} from "../lib/find"
import { formatJson } from "../lib/json"
import type { Folder, Note } from "../lib/notes"
import { noteTitle } from "../lib/notes"
import type { NoteStatus } from "../lib/statuses"
import { formatRelativeTime } from "../lib/text"
import { theme } from "../theme"
import { StatusBadge } from "./status-badge"

type FindFocus = "query" | "replace"

export type JsonFormatResult = "formatted" | "invalid" | "no-selection"

export type EditorHandle = {
  /** Remember where the cursor was before the find bar opened. */
  begin: () => void
  /** Select the first match at or after the cursor. */
  search: (query: string, caseSensitive: boolean) => FindResult
  next: (query: string, caseSensitive: boolean) => FindResult
  previous: (query: string, caseSensitive: boolean) => FindResult
  replace: (query: string, replacement: string, caseSensitive: boolean) => FindResult
  replaceAll: (query: string, replacement: string, caseSensitive: boolean) => FindResult
  /** Clear the find highlight and restore the cursor. */
  close: () => void
  /** Pretty-print the selected text if it is valid JSON. */
  formatJsonSelection: () => JsonFormatResult
  /** Text selected in the editor, or an empty string when nothing is selected. */
  selectedText: () => string
  /** Delete the selection if it still matches `expected`; true when removed. */
  removeSelection: (expected: string) => boolean
  /** Insert text at the cursor, replacing any selection. */
  insertText: (text: string) => boolean
}

type FindBarState = {
  query: string
  replacement: string
  replaceOpen: boolean
  focus: FindFocus
  caseSensitive: boolean
  result: FindResult
}

type EditorProps = {
  note: Note | null
  status: NoteStatus | null
  folder: Folder | null
  folderNoteCount: number
  focused: boolean
  hasNotes: boolean
  onChange: (id: string, content: string) => void
  getCopyTextRef?: { current: (() => string) | null }
  find?: FindBarState
  findBarWidth?: number
  findBarCompact?: boolean
  handleRef?: { current: EditorHandle | null }
  onFindQueryChange?: (value: string) => void
  onFindReplacementChange?: (value: string) => void
  onToggleFindCase?: () => void
}

const EMPTY_FIND_RESULT: FindResult = { index: -1, total: 0 }

export function Editor({
  note,
  status,
  folder,
  folderNoteCount,
  focused,
  hasNotes,
  onChange,
  getCopyTextRef,
  find,
  findBarWidth,
  findBarCompact,
  handleRef,
  onFindQueryChange,
  onFindReplacementChange,
  onToggleFindCase,
}: EditorProps) {
  const editorRef = useRef<TextareaRenderable>(null)
  const noteRef = useRef(note)
  noteRef.current = note
  const onChangeRef = useRef(onChange)
  onChangeRef.current = onChange
  const currentMatchRef = useRef<FindMatch | null>(null)
  const preFindCursorRef = useRef<number | null>(null)
  /** The last content the textarea reported that the note prop has not caught up with. */
  const unacknowledgedRef = useRef<string | null>(null)

  // Capture the content only when the note changes. The textarea is keyed by id,
  // and re-applying initialValue after an autosave would reset the editor buffer.
  const initialValue = useMemo(() => note?.content ?? "", [note?.id])

  const revealMatch = useCallback((instance: TextareaRenderable) => {
    const viewport = instance.editorView.getViewport()
    if (viewport.height <= 0) {
      return
    }

    const row = instance.visualCursor.visualRow
    if (row >= 0 && row < viewport.height) {
      return
    }

    const maxOffsetY = Math.max(
      0,
      instance.editorView.getTotalVirtualLineCount() - viewport.height,
    )
    const target = Math.max(
      0,
      viewport.offsetY + row - Math.floor(viewport.height / 2),
    )

    instance.editorView.setViewport(
      viewport.offsetX,
      Math.min(target, maxOffsetY),
      viewport.width,
      viewport.height,
      false,
    )
    instance.requestRender()
  }, [])

  const selectMatch = useCallback(
    (match: FindMatch | null) => {
      const instance = editorRef.current
      if (!instance) {
        return
      }

      if (!match) {
        instance.clearSelection()
        currentMatchRef.current = null
        return
      }

      // cursorOffset clears any previous selection, so move the cursor first.
      instance.cursorOffset = match.start
      instance.setSelection(match.start, match.end)
      currentMatchRef.current = match
      revealMatch(instance)
    },
    [revealMatch],
  )

  const beginFind = useCallback(() => {
    const instance = editorRef.current
    if (!instance) {
      return
    }

    if (preFindCursorRef.current === null) {
      preFindCursorRef.current = instance.cursorOffset
    }
    currentMatchRef.current = null
  }, [])

  const closeFind = useCallback(() => {
    const instance = editorRef.current
    if (!instance) {
      return
    }

    instance.clearSelection()
    if (preFindCursorRef.current !== null) {
      instance.cursorOffset = Math.min(preFindCursorRef.current, instance.plainText.length)
    }
    preFindCursorRef.current = null
    currentMatchRef.current = null
  }, [])

  const search = useCallback(
    (query: string, caseSensitive: boolean): FindResult => {
      const instance = editorRef.current
      if (!instance) {
        return EMPTY_FIND_RESULT
      }

      if (preFindCursorRef.current === null) {
        preFindCursorRef.current = instance.cursorOffset
      }

      const matches = findMatches(instance.plainText, query, { caseSensitive })
      if (matches.length === 0) {
        selectMatch(null)
        return EMPTY_FIND_RESULT
      }

      const index = matchIndexFromOffset(matches, instance.cursorOffset)
      selectMatch(matches[index]!)
      return { index, total: matches.length }
    },
    [selectMatch],
  )

  const next = useCallback(
    (query: string, caseSensitive: boolean): FindResult => {
      const instance = editorRef.current
      if (!instance) {
        return EMPTY_FIND_RESULT
      }

      const matches = findMatches(instance.plainText, query, { caseSensitive })
      if (matches.length === 0) {
        selectMatch(null)
        return EMPTY_FIND_RESULT
      }

      const current = indexOfMatch(matches, currentMatchRef.current)
      const index =
        current === -1
          ? matchIndexFromOffset(matches, instance.cursorOffset)
          : (current + 1) % matches.length
      selectMatch(matches[index]!)
      return { index, total: matches.length }
    },
    [selectMatch],
  )

  const previous = useCallback(
    (query: string, caseSensitive: boolean): FindResult => {
      const instance = editorRef.current
      if (!instance) {
        return EMPTY_FIND_RESULT
      }

      const matches = findMatches(instance.plainText, query, { caseSensitive })
      if (matches.length === 0) {
        selectMatch(null)
        return EMPTY_FIND_RESULT
      }

      const current = indexOfMatch(matches, currentMatchRef.current)
      const index =
        current === -1
          ? previousMatchIndexFromOffset(matches, instance.cursorOffset)
          : (current - 1 + matches.length) % matches.length
      selectMatch(matches[index]!)
      return { index, total: matches.length }
    },
    [selectMatch],
  )

  const replace = useCallback(
    (query: string, replacement: string, caseSensitive: boolean): FindResult => {
      const instance = editorRef.current
      if (!instance) {
        return EMPTY_FIND_RESULT
      }

      const text = instance.plainText
      const matches = findMatches(text, query, { caseSensitive })
      if (matches.length === 0) {
        selectMatch(null)
        return EMPTY_FIND_RESULT
      }

      const active = indexOfMatch(matches, currentMatchRef.current)
      const current =
        active === -1 ? matchIndexFromOffset(matches, instance.cursorOffset) : active
      const match = matches[current]!
      selectMatch(match)
      instance.insertText(replacement)

      const updated = instance.plainText
      const note = noteRef.current
      if (note && updated !== note.content) {
        onChangeRef.current(note.id, updated)
      }

      const remaining = findMatches(updated, query, { caseSensitive })
      if (remaining.length === 0) {
        selectMatch(null)
        return { index: -1, total: 0, replaced: 1 }
      }

      // Continue after the replacement, wrapping around to the first match.
      const nextOffset = match.start + replacement.length
      const index = matchIndexFromOffset(remaining, nextOffset)
      selectMatch(remaining[index]!)
      return { index, total: remaining.length, replaced: 1 }
    },
    [selectMatch],
  )

  const replaceAll = useCallback(
    (query: string, replacement: string, caseSensitive: boolean): FindResult => {
      const instance = editorRef.current
      if (!instance) {
        return EMPTY_FIND_RESULT
      }

      const text = instance.plainText
      const matches = findMatches(text, query, { caseSensitive })
      if (matches.length === 0) {
        selectMatch(null)
        return EMPTY_FIND_RESULT
      }

      const updated = replaceMatches(text, matches, replacement)
      instance.replaceText(updated)
      const note = noteRef.current
      if (note && updated !== note.content) {
        onChangeRef.current(note.id, updated)
      }

      const remaining = findMatches(updated, query, { caseSensitive })
      if (remaining.length === 0) {
        selectMatch(null)
        return { index: -1, total: 0, replaced: matches.length }
      }

      const index = matchIndexFromOffset(remaining, instance.cursorOffset)
      selectMatch(remaining[index]!)
      return { index, total: remaining.length, replaced: matches.length }
    },
    [selectMatch],
  )

  const selectedText = useCallback((): string => {
    return editorRef.current?.getSelectedText() ?? ""
  }, [])

  const removeSelection = useCallback((expected: string): boolean => {
    const instance = editorRef.current
    if (!instance || expected !== instance.getSelectedText()) {
      return false
    }

    if (!instance.deleteSelection()) {
      return false
    }

    const updated = instance.plainText
    const note = noteRef.current
    if (note && updated !== note.content) {
      onChangeRef.current(note.id, updated)
    }

    return true
  }, [])

  const insertText = useCallback((text: string): boolean => {
    const instance = editorRef.current
    if (!instance || text.length === 0) {
      return false
    }

    instance.insertText(text)

    const updated = instance.plainText
    const note = noteRef.current
    if (note && updated !== note.content) {
      onChangeRef.current(note.id, updated)
    }

    return true
  }, [])

  const formatJsonSelection = useCallback((): JsonFormatResult => {
    const instance = editorRef.current
    if (!instance) {
      return "no-selection"
    }

    const selected = instance.getSelectedText()
    if (selected.length === 0) {
      return "no-selection"
    }

    const formatted = formatJson(selected)
    if (formatted === null) {
      return "invalid"
    }

    if (formatted !== selected) {
      const selection = instance.getSelection()
      const start = selection ? Math.min(selection.start, selection.end) : null

      instance.insertText(formatted)

      if (start !== null) {
        instance.setSelection(start, start + formatted.length)
      }

      const updated = instance.plainText
      const note = noteRef.current
      if (note && updated !== note.content) {
        onChangeRef.current(note.id, updated)
      }
    }

    return "formatted"
  }, [])

  useEffect(() => {
    if (!handleRef) {
      return
    }

    handleRef.current = {
      begin: beginFind,
      search,
      next,
      previous,
      replace,
      replaceAll,
      close: closeFind,
      formatJsonSelection,
      selectedText,
      removeSelection,
      insertText,
    }

    return () => {
      handleRef.current = null
    }
  }, [
    handleRef,
    beginFind,
    search,
    next,
    previous,
    replace,
    replaceAll,
    closeFind,
    formatJsonSelection,
    selectedText,
    removeSelection,
    insertText,
  ])

  useEffect(() => {
    const instance = editorRef.current
    if (!instance) {
      return
    }

    instance.focusable = focused

    if (focused && note) {
      instance.focus()
    }
  }, [focused, note?.id])

  useEffect(() => {
    if (!getCopyTextRef) {
      return
    }

    getCopyTextRef.current = () => {
      const instance = editorRef.current
      const selected = instance?.getSelectedText() ?? ""
      return selected.length > 0
        ? selected
        : (instance?.plainText ?? noteRef.current?.content ?? "")
    }

    return () => {
      getCopyTextRef.current = null
    }
  }, [getCopyTextRef])

  useEffect(() => {
    currentMatchRef.current = null
    preFindCursorRef.current = null
    unacknowledgedRef.current = null
  }, [note?.id])

  // Pick up content changed elsewhere (another tool or the `tote mcp` server)
  // while this note is open. Local typing is never overwritten: when the prop
  // catches up with what the textarea last reported, there is nothing to do.
  useEffect(() => {
    const instance = editorRef.current
    const content = note?.content
    if (!instance || content === undefined || instance.plainText === content) {
      return
    }

    if (unacknowledgedRef.current !== null) {
      if (unacknowledgedRef.current === content) {
        unacknowledgedRef.current = null
      }
      return
    }

    const cursor = instance.cursorOffset
    instance.replaceText(content)
    instance.cursorOffset = Math.min(cursor, instance.plainText.length)
  }, [note?.content])

  const findOpen = find !== undefined
  const showFindBar =
    findOpen &&
    note !== null &&
    onFindQueryChange !== undefined &&
    onFindReplacementChange !== undefined &&
    onToggleFindCase !== undefined

  return (
    <box
      style={{
        flexGrow: 1,
        height: "100%",
        flexDirection: "column",
        border: true,
        borderStyle: "rounded",
        borderColor: focused || showFindBar ? theme.borderFocus : theme.border,
        backgroundColor: theme.panelAlt,
      }}
    >
      {note ? (
        <>
          <box
            style={{
              height: 1,
              flexDirection: "row",
              justifyContent: "space-between",
              paddingX: 1,
              gap: 1,
            }}
          >
            <text flexGrow={1} fg={theme.textBright} wrapMode="none" truncate>
              {noteTitle(note)}
            </text>
            {status ? <StatusBadge status={status} /> : null}
            <text fg={theme.dim}>{formatRelativeTime(note.updatedAt)}</text>
          </box>
          <box style={{ height: 1, border: ["bottom"], borderColor: theme.border }} />
          <textarea
            key={note.id}
            ref={editorRef}
            focused={focused}
            initialValue={initialValue}
            placeholder="Start writing. The first line becomes the title."
            flexGrow={1}
            paddingX={1}
            backgroundColor={theme.panelAlt}
            focusedBackgroundColor={theme.panelAlt}
            textColor={theme.text}
            focusedTextColor={theme.text}
            placeholderColor={theme.dim}
            cursorColor={theme.accent}
            selectionBg={theme.selectionBg}
            selectionFg={theme.textBright}
            wrapMode="word"
            onContentChange={() => {
              // initialValue emits once during construction, before the ref exists.
              const instance = editorRef.current
              if (!instance) {
                return
              }

              const next = instance.plainText
              if (next !== note.content) {
                unacknowledgedRef.current = next
                onChange(note.id, next)
              }
            }}
          />
          {showFindBar ? (
            <FindBar
              query={find.query}
              replacement={find.replacement}
              replaceOpen={find.replaceOpen}
              focus={find.focus}
              caseSensitive={find.caseSensitive}
              result={find.result}
              width={findBarWidth}
              compact={findBarCompact}
              onQueryChange={onFindQueryChange}
              onReplacementChange={onFindReplacementChange}
              onToggleCase={onToggleFindCase}
            />
          ) : null}
        </>
      ) : folder ? (
        <FolderPanel folder={folder} noteCount={folderNoteCount} />
      ) : (
        <box
          style={{
            flexGrow: 1,
            flexDirection: "column",
            alignItems: "center",
            justifyContent: "center",
            gap: 1,
            paddingX: 2,
          }}
        >
          <text fg={theme.textBright}>
            <strong>{hasNotes ? "No note selected" : "No notes yet"}</strong>
          </text>
          <text fg={theme.muted}>
            {hasNotes ? "Pick a note with j/k, then press enter." : "Press n to write your first note."}
          </text>
          {!hasNotes ? <text fg={theme.dim}>Notes are stored as Markdown files.</text> : null}
        </box>
      )}
    </box>
  )
}

type FolderPanelProps = {
  folder: Folder
  noteCount: number
}

function FolderPanel({ folder, noteCount }: FolderPanelProps) {
  return (
    <box style={{ flexGrow: 1, flexDirection: "column", paddingX: 2, paddingY: 1, gap: 1 }}>
      <text fg={theme.textBright}>
        <strong>{folder.name}</strong>
      </text>
      <text fg={theme.dim}>{folder.path}</text>
      <text fg={theme.muted}>
        {noteCount} {noteCount === 1 ? "note" : "notes"}
      </text>
      <box style={{ height: 1 }} />
      <text fg={theme.dim}>enter collapse / expand · n new note · m move folder</text>
      <text fg={theme.dim}>d delete folder</text>
    </box>
  )
}
