import type { SaveState } from "../hooks/use-notes"
import { formatClock } from "../lib/text"
import { theme } from "../theme"
import type { AppMode, CopyState, Mode, OpencodeState } from "../types"

type StatusBarProps = {
  appMode: AppMode
  mode: Mode
  saveState: SaveState
  saveError: string | null
  lastSavedAt: number | null
  wordCount: number
  copyState: CopyState
  opencodeState: OpencodeState
  gitStatusMessage: string | null
}

const notesHints: Record<Mode, string> = {
  list: "j/k enter · n new · f folder · m move · o new · ⌘o current · / find · ? help",
  editor: "esc back · tab list · ⌘f find · ctrl+s save · ctrl+c quit",
  find: "enter next · shift+enter prev · tab replace · ⌘↵ all · esc close",
  search: "↑/↓ results · enter open · esc cancel",
  help: "esc close",
  "confirm-delete": "y delete · n cancel",
  move: "j/k choose · enter move · esc cancel",
  "new-folder": "enter create · esc cancel",
  "git-prompt-workspace": "enter confirm · esc cancel",
  "git-confirm-remove-workspace": "y remove · n cancel",
}

const gitHints: Record<
  "list" | "help" | "git-prompt-workspace" | "git-confirm-remove-workspace",
  string
> = {
  list: "j/k enter · h/l expand · a add · d remove · r refresh · g notes · ? help",
  help: "esc close",
  "git-prompt-workspace": "enter confirm · esc cancel",
  "git-confirm-remove-workspace": "y remove · n cancel",
}

export function StatusBar({
  appMode,
  mode,
  saveState,
  saveError,
  lastSavedAt,
  wordCount,
  copyState,
  opencodeState,
  gitStatusMessage,
}: StatusBarProps) {
  const hint =
    appMode === "git"
      ? (gitHints as Record<string, string>)[mode] ?? ""
      : (notesHints as Record<string, string>)[mode] ?? ""
  const indicator = getIndicator(
    appMode,
    saveState,
    saveError,
    lastSavedAt,
    wordCount,
    copyState,
    opencodeState,
    gitStatusMessage,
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
      <text flexShrink={1} fg={indicator.color} wrapMode="none" truncate>
        {indicator.label}
      </text>
    </box>
  )
}

function getIndicator(
  appMode: AppMode,
  saveState: SaveState,
  saveError: string | null,
  lastSavedAt: number | null,
  wordCount: number,
  copyState: CopyState,
  opencodeState: OpencodeState,
  gitStatusMessage: string | null,
): { label: string; color: string } {
  if (copyState === "copied") {
    return { label: "✓ copied", color: theme.success }
  }

  if (copyState === "failed") {
    return { label: "● copy failed", color: theme.danger }
  }

  switch (opencodeState) {
    case "sending":
      return { label: "◌ sending to OpenCode…", color: theme.warning }
    case "sent":
      return { label: "✓ sent to OpenCode", color: theme.success }
    case "unavailable":
      return { label: "● no OpenCode split", color: theme.warning }
    case "empty":
      return { label: "● note is empty", color: theme.warning }
    case "failed":
      return { label: "● OpenCode failed", color: theme.danger }
    case "idle":
    default:
      break
  }

  if (appMode === "git") {
    if (gitStatusMessage) {
      return { label: gitStatusMessage, color: theme.warning }
    }

    return { label: "git mode", color: theme.success }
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
