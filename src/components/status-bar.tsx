import type { SaveState } from "../hooks/use-notes"
import { formatClock } from "../lib/text"
import { theme } from "../theme"
import type { CopyState, Mode } from "../types"

type StatusBarProps = {
  mode: Mode
  saveState: SaveState
  saveError: string | null
  lastSavedAt: number | null
  wordCount: number
  copyState: CopyState
}

const hints: Record<Mode, string> = {
  list: "j/k enter · n new · f folder · m move · / find · b sidebar · ? help",
  editor: "esc back · tab list · ctrl+s save · ctrl+c quit",
  search: "↑/↓ results · enter open · esc cancel",
  help: "esc close",
  "confirm-delete": "y delete · n cancel",
  move: "j/k choose · enter move · esc cancel",
  "new-folder": "enter create · esc cancel",
}

export function StatusBar({
  mode,
  saveState,
  saveError,
  lastSavedAt,
  wordCount,
  copyState,
}: StatusBarProps) {
  const indicator = getIndicator(
    saveState,
    saveError,
    lastSavedAt,
    wordCount,
    copyState,
  )

  return (
    <box
      style={{
        height: 1,
        flexDirection: "row",
        justifyContent: "space-between",
        gap: 2,
        backgroundColor: theme.header,
        paddingX: 1,
      }}
    >
      <text flexShrink={1} fg={theme.muted} wrapMode="none" truncate>
        {hints[mode]}
      </text>
      <text flexShrink={1} fg={indicator.color} wrapMode="none" truncate>
        {indicator.label}
      </text>
    </box>
  )
}

function getIndicator(
  saveState: SaveState,
  saveError: string | null,
  lastSavedAt: number | null,
  wordCount: number,
  copyState: CopyState,
): { label: string; color: string } {
  if (copyState === "copied") {
    return { label: "✓ copied", color: theme.success }
  }

  if (copyState === "failed") {
    return { label: "● copy failed", color: theme.danger }
  }

  switch (saveState) {
    case "saving":
      return { label: "◌ saving…", color: theme.warning }
    case "unsaved":
      return { label: "● unsaved", color: theme.warning }
    case "error":
      return {
        label: `● ${saveError ? `save failed: ${saveError}` : "save failed"}`,
        color: theme.danger,
      }
    case "saved":
    default: {
      const words = `${wordCount} ${wordCount === 1 ? "word" : "words"}`
      return {
        label:
          lastSavedAt === null
            ? `${words} · saved`
            : `${words} · saved ${formatClock(lastSavedAt)}`,
        color: theme.success,
      }
    }
  }
}
