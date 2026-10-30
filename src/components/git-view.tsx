import { useEffect, useRef } from "react"
import type { ScrollBoxRenderable } from "@opentui/core"
import { gitRowKey, type GitTreeRow } from "../hooks/use-git"
import { theme } from "../theme"

type GitViewProps = {
  rows: GitTreeRow[]
  selectedKey: string | null
  statusMessage: string | null
  workspaceCount: number
  projectCount: number
}

export function GitView({
  rows,
  selectedKey,
  statusMessage,
  workspaceCount,
  projectCount,
}: GitViewProps) {
  const scrollRef = useRef<ScrollBoxRenderable>(null)

  useEffect(() => {
    if (selectedKey) {
      scrollRef.current?.scrollChildIntoView(selectedKey)
    }
  }, [selectedKey, rows.length])

  const header = `${workspaceCount} ${workspaceCount === 1 ? "workspace" : "workspaces"} · ${projectCount} ${projectCount === 1 ? "project" : "projects"}`

  return (
    <box
      style={{
        width: "100%",
        height: "100%",
        flexDirection: "column",
        border: true,
        borderStyle: "rounded",
        borderColor: theme.borderFocus,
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
          <strong>Git</strong>
        </text>
        <text fg={theme.dim}>{header}</text>
      </box>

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
          <box
            style={{
              flexDirection: "column",
              paddingX: 1,
              paddingTop: 1,
              gap: 1,
            }}
          >
            <text fg={theme.muted}>No workspaces yet</text>
            <text fg={theme.dim}>Press a to add a workspace.</text>
          </box>
        ) : (
          rows.map((row) => {
            const key = gitRowKey(row)
            const selected = key === selectedKey
            const indent = "  ".repeat(row.depth)

            if (row.kind === "workspace") {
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
                  <text fg={theme.dim}>{row.path}</text>
                </box>
              )
            }

            if (row.kind === "project") {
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
                    fg={selected ? theme.textBright : theme.text}
                    wrapMode="none"
                    truncate
                  >
                    {row.name}
                  </text>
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
                  {row.current ? "* " : "  "}
                </text>
                <text
                  flexGrow={1}
                  fg={selected ? theme.textBright : theme.text}
                  wrapMode="none"
                  truncate
                >
                  {row.name}
                </text>
              </box>
            )
          })
        )}
      </scrollbox>

      {statusMessage ? (
        <box
          style={{
            height: 1,
            flexDirection: "row",
            paddingX: 1,
            backgroundColor: theme.header,
          }}
        >
          <text fg={theme.warning} wrapMode="none" truncate>
            {statusMessage}
          </text>
        </box>
      ) : null}
    </box>
  )
}
