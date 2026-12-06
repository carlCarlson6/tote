import type { SaveState } from "../hooks/use-notes"
import { formatClock } from "../lib/text"
import { theme } from "../theme"
import type { CopyState, JsonFormatState, Mode } from "../types"

type StatusBarProps = {
  mode: Mode
  saveState: SaveState
  saveError: string | null
  lastSavedAt: number | null
  wordCount: number
  copyState: CopyState
  jsonFormatState: JsonFormatState
}

const hints: Record<Mode, string> = {
  list: "j/k enter · n new · f folder · m move · s status · / find · ? help",
  editor: "esc back · tab list · ⌘f find · ⌘j json · ctrl+s save · ctrl+c quit",
  find: "enter next · shift+enter prev · tab replace · ⌘↵ all · esc close",
  search: "↑/↓ results · enter open · esc cancel",
  help: "esc close",
  "confirm-delete": "y delete · n cancel",
  move: "j/k choose · enter move · esc cancel",
  status: "j/k choose · enter set · esc cancel",
  "new-folder": "enter create · esc cancel",
}

export function StatusBar({
  mode,
  saveState,
  saveError,
  lastSavedAt,
  wordCount,
  copyState,
  jsonFormatState,
}: StatusBarProps) {
  const hint = hints[mode] ?? ""
  const indicator = getIndicator(
    saveState,
    saveError,
    lastSavedAt,
    wordCount,
    copyState,
    jsonFormatState,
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
        {hint}
      </text>
      <text
        flexShrink={0}
        maxWidth="60%"
        fg={indicator.color}
        wrapMode="none"
        truncate
      >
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
  jsonFormatState: JsonFormatState,
): { label: string; color: string } {
  if (copyState === "copied") {
    return { label: "✓ copied", color: theme.success }
  }

  if (copyState === "cut") {
    return { label: "✓ cut", color: theme.success }
  }

  if (copyState === "pasted") {
    return { label: "✓ pasted", color: theme.success }
  }

  if (copyState === "failed") {
    return { label: "● clipboard failed", color: theme.danger }
  }

  switch (jsonFormatState) {
    case "formatted":
      return { label: "✓ formatted JSON", color: theme.success }
    case "invalid":
      return { label: "● selection is not valid JSON", color: theme.danger }
    case "no-selection":
      return { label: "● select JSON to format", color: theme.warning }
    case "idle":
    default:
      break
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
