import { useEffect, useRef } from "react"
import type { ScrollBoxRenderable } from "@opentui/core"
import { rowKey, type TreeRow } from "../lib/tree"
import { noteTitle } from "../lib/notes"
import type { StatusMap } from "../lib/statuses"
import { theme } from "../theme"
import { StatusBadge } from "./status-badge"

type NoteListProps = {
  rows: TreeRow[]
  statuses: StatusMap
  totalCount: number
  selectedKey: string | null
  focused: boolean
  searching: boolean
  query: string
  onQueryChange: (value: string) => void
  width?: number
  visible?: boolean
}

export function NoteList({
  rows,
  statuses,
  totalCount,
  selectedKey,
  focused,
  searching,
  query,
  onQueryChange,
  width = 34,
  visible = true,
}: NoteListProps) {
  const scrollRef = useRef<ScrollBoxRenderable>(null)

  useEffect(() => {
    if (selectedKey) {
      scrollRef.current?.scrollChildIntoView(selectedKey)
    }
  }, [selectedKey, rows.length])

  if (!visible) {
    return null
  }

  const countLabel = searching ? `${rows.length}/${totalCount}` : String(totalCount)

  return (
    <box
      id="note-list"
      width={width}
      style={{
        minWidth: 26,
        height: "100%",
        flexDirection: "column",
        border: true,
        borderStyle: "rounded",
        borderColor: focused ? theme.borderFocus : theme.border,
        backgroundColor: theme.panel,
      }}
    >
      <box
        style={{
          height: 1,
          flexDirection: "row",
          justifyContent: "space-between",
          paddingX: 1,
          gap: 1,
        }}
      >
        <text fg={theme.textBright}>
          <strong>Notes</strong>
        </text>
        <text fg={theme.dim}>{countLabel}</text>
      </box>

      {searching ? (
        <box style={{ height: 1, paddingX: 1, flexDirection: "row", gap: 1 }}>
          <text fg={theme.accent}>/</text>
          <input
            focused
            placeholder="search notes…"
            flexGrow={1}
            backgroundColor={theme.panel}
            focusedBackgroundColor={theme.accentSoft}
            textColor={theme.text}
            cursorColor={theme.accent}
            onInput={onQueryChange}
          />
        </box>
      ) : (
        <box style={{ height: 1 }} />
      )}

      <scrollbox
        ref={scrollRef}
        style={{ flexGrow: 1, width: "100%" }}
        scrollbarOptions={{
          showArrows: false,
          trackOptions: {
            foregroundColor: theme.border,
            backgroundColor: theme.panel,
          },
        }}
      >
        {rows.length === 0 ? (
          <box style={{ flexDirection: "column", paddingX: 1, paddingTop: 1, gap: 1 }}>
            <text fg={theme.muted}>
              {searching && query.trim() ? "No matches" : "No notes yet"}
            </text>
            <text fg={theme.dim}>
              {searching ? "Try a different search." : "Press n to create one."}
            </text>
          </box>
        ) : (
          rows.map((row) => {
            const key = rowKey(row)
            const selected = key === selectedKey
            const indent = "  ".repeat(row.depth)
            const status = row.kind === "note" ? statuses[row.note.id] : undefined

            if (row.kind === "folder") {
              return (
                <box
                  key={key}
                  id={key}
                  style={{
                    height: 1,
                    flexDirection: "row",
                    paddingX: 1,
                    backgroundColor: selected ? theme.selectionBg : undefined,
                    overflow: "hidden",
                  }}
                >
                  <text fg={selected ? theme.accent : theme.dim}>
                    {indent}
                    {row.expanded ? "▾ " : "▸ "}
                  </text>
                  <text
                    flexGrow={1}
                    fg={selected ? theme.textBright : theme.accent}
                    wrapMode="none"
                    truncate
                  >
                    <strong>{row.name}</strong>
                  </text>
                  <text fg={theme.dim}>{row.noteCount || ""}</text>
                </box>
              )
            }

            return (
              <box
                key={key}
                id={key}
                style={{
                  height: 1,
                  flexDirection: "row",
                  paddingX: 1,
                  backgroundColor: selected ? theme.selectionBg : undefined,
                  overflow: "hidden",
                }}
              >
                <text fg={selected ? theme.accent : theme.dim}>
                  {indent}
                  {selected ? "▸ " : "  "}
                </text>
                <text
                  flexGrow={1}
                  fg={selected ? theme.textBright : theme.text}
                  wrapMode="none"
                  truncate
                >
                  {noteTitle(row.note)}
                </text>
                {status ? <StatusBadge status={status} /> : null}
              </box>
            )
          })
        )}
      </scrollbox>
    </box>
  )
}
