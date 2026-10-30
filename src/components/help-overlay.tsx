import { theme } from "../theme"
import type { AppMode } from "../types"

type HelpOverlayProps = {
  appMode: AppMode
  width: number
  height: number
}

const notesShortcuts: Array<[string, string]> = [
  ["j / k", "move through the list"],
  ["← / →", "collapse / expand folder"],
  ["home / end", "first / last item"],
  ["enter", "open note / toggle folder"],
  ["n", "new note"],
  ["f", "new folder"],
  ["m", "move note or folder"],
  ["cmd+c / c", "copy note / selection"],
  ["o", "send note to a new OpenCode session"],
  ["cmd+o", "send note to the current OpenCode session"],
  ["cmd+f", "find & replace in note"],
  ["/", "search notes"],
  ["d / x", "delete note or folder"],
  ["b", "toggle sidebar"],
  ["+ / -", "resize sidebar"],
  ["g", "open git mode"],
  ["tab", "switch list / editor"],
  ["esc", "back / cancel"],
  ["ctrl+s", "save now"],
  ["q", "save and quit"],
]

const gitShortcuts: Array<[string, string]> = [
  ["j / k", "move through the tree"],
  ["h / l", "collapse / expand workspace or project"],
  ["home / end", "first / last item"],
  ["enter", "toggle folder / checkout branch"],
  ["a", "add workspace"],
  ["d", "remove workspace"],
  ["r", "refresh workspace or project"],
  ["g / esc", "back to notes"],
  ["?", "show this help"],
  ["q", "quit"],
]

export function HelpOverlay({ appMode, width, height }: HelpOverlayProps) {
  const shortcuts = appMode === "git" ? gitShortcuts : notesShortcuts
  const dialogWidth = Math.min(58, Math.max(32, width - 4))
  const dialogHeight = Math.min(shortcuts.length + 2, Math.max(8, height))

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
        title="keyboard shortcuts"
        titleColor={theme.accent}
        bottomTitle="esc or ? to close"
        bottomTitleAlignment="center"
        style={{
          width: dialogWidth,
          height: dialogHeight,
          flexDirection: "column",
          border: true,
          borderStyle: "rounded",
          borderColor: theme.accent,
          backgroundColor: theme.panelAlt,
          paddingX: 1,
        }}
      >
        {shortcuts.map(([key, description]) => (
          <box key={key} style={{ height: 1, flexDirection: "row" }}>
            <text width={10} fg={theme.accent}>
              {key}
            </text>
            <text fg={theme.text} wrapMode="none" truncate>
              {description}
            </text>
          </box>
        ))}
      </box>
    </box>
  )
}
