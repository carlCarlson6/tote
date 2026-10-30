import { useEffect, useMemo, useRef } from "react"
import type { TextareaRenderable } from "@opentui/core"
import type { Folder, Note } from "../lib/notes"
import { noteTitle } from "../lib/notes"
import { formatRelativeTime } from "../lib/text"
import { theme } from "../theme"

type EditorProps = {
  note: Note | null
  folder: Folder | null
  folderNoteCount: number
  focused: boolean
  hasNotes: boolean
  onChange: (id: string, content: string) => void
  getCopyTextRef?: { current: (() => string) | null }
}

export function Editor({
  note,
  folder,
  folderNoteCount,
  focused,
  hasNotes,
  onChange,
  getCopyTextRef,
}: EditorProps) {
  const editorRef = useRef<TextareaRenderable>(null)
  const noteRef = useRef(note)
  noteRef.current = note

  // Capture the content only when the note changes. The textarea is keyed by id,
  // and re-applying initialValue after an autosave would reset the editor buffer.
  const initialValue = useMemo(() => note?.content ?? "", [note?.id])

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

  return (
    <box
      style={{
        flexGrow: 1,
        height: "100%",
        flexDirection: "column",
        border: true,
        borderStyle: "rounded",
        borderColor: focused ? theme.borderFocus : theme.border,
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
                onChange(note.id, next)
              }
            }}
          />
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
