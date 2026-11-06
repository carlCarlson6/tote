import {
  STATUS_CHOICES,
  statusGlyph,
  statusLabel,
  type NoteStatus,
} from "../lib/statuses"
import { theme } from "../theme"
import { statusColor } from "./status-badge"

type StatusDialogProps = {
  noteTitle: string
  current: NoteStatus | null
  selectedIndex: number
  width: number
  height: number
}

export function StatusDialog({
  noteTitle,
  current,
  selectedIndex,
  width,
  height,
}: StatusDialogProps) {
  const dialogWidth = Math.min(54, Math.max(32, width - 4))
  const dialogHeight = Math.min(
    Math.max(STATUS_CHOICES.length + 6, 11),
    Math.max(9, height - 2),
  )

  return (
    <box
      style={{
        position: "absolute",
        top: 0,
        left: 0,
        width: "100%",
        height: "100%",
        zIndex: 10,
        alignItems: "center",
        justifyContent: "center",
        backgroundColor: "#000000aa",
      }}
    >
      <box
        title="note status"
        titleColor={theme.accent}
        bottomTitle="j/k choose · enter set · esc cancel"
        bottomTitleAlignment="center"
        style={{
          width: dialogWidth,
          height: dialogHeight,
          flexDirection: "column",
          gap: 1,
          border: true,
          borderStyle: "rounded",
          borderColor: theme.accent,
          backgroundColor: theme.panelAlt,
          paddingX: 1,
          paddingY: 1,
        }}
      >
        <text fg={theme.textBright} wrapMode="none" truncate>
          Status for “{noteTitle}”:
        </text>

        <box style={{ flexDirection: "column", flexGrow: 1 }}>
          {STATUS_CHOICES.map((status, index) => {
            const selected = index === selectedIndex
            const isCurrent = status === current

            return (
              <box
                key={status ?? "none"}
                style={{
                  height: 1,
                  flexDirection: "row",
                  paddingX: 1,
                  backgroundColor: selected ? theme.selectionBg : undefined,
                }}
              >
                <text fg={selected ? theme.accent : theme.dim}>
                  {selected ? "▸ " : "  "}
                </text>
                <text
                  flexGrow={1}
                  fg={
                    status
                      ? statusColor(status)
                      : selected
                        ? theme.textBright
                        : theme.muted
                  }
                  wrapMode="none"
                  truncate
                >
                  {status ? `${statusGlyph(status)} ${statusLabel(status)}` : "none"}
                </text>
                {isCurrent ? <text fg={theme.accent}>current</text> : null}
              </box>
            )
          })}
        </box>
      </box>
    </box>
  )
}
