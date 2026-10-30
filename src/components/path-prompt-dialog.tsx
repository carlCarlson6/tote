import { theme } from "../theme"
import type { PathCompletion } from "../lib/path-completion"

type PathPromptDialogProps = {
  title: string
  message: string
  placeholder: string
  value: string
  expandedValue: string
  completions: PathCompletion[]
  selectedIndex: number
  width: number
  height: number
  onInput: (value: string) => void
}

export function PathPromptDialog({
  title,
  message,
  placeholder,
  value,
  expandedValue,
  completions,
  selectedIndex,
  width,
  height,
  onInput,
}: PathPromptDialogProps) {
  const dialogWidth = Math.min(60, Math.max(36, width - 4))
  const dialogHeight = Math.min(14, Math.max(9, height - 2))
  const listHeight = Math.max(3, dialogHeight - 6)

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
        title={title}
        titleColor={theme.accent}
        bottomTitle="tab complete · ↑/↓ choose · enter confirm · esc cancel"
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
        <text fg={theme.muted} wrapMode="none" truncate>
          {message}
        </text>
        <input
          focused
          flexGrow={1}
          value={value}
          placeholder={placeholder}
          backgroundColor={theme.panelAlt}
          focusedBackgroundColor={theme.accentSoft}
          textColor={theme.text}
          focusedTextColor={theme.text}
          placeholderColor={theme.dim}
          cursorColor={theme.accent}
          onInput={onInput}
        />
        <text fg={theme.dim} wrapMode="none" truncate>
          {expandedValue}
        </text>
        <box style={{ flexDirection: "column", height: listHeight }}>
          {completions.length === 0 ? (
            <text fg={theme.muted}>no matches</text>
          ) : (
            completions.slice(0, listHeight).map((completion, index) => {
              const selected = index === selectedIndex
              const prefix = completion.isDirectory ? "▸ " : "  "
              return (
                <box
                  key={completion.path}
                  style={{
                    height: 1,
                    flexDirection: "row",
                    backgroundColor: selected ? theme.selectionBg : undefined,
                  }}
                >
                  <text fg={selected ? theme.accent : theme.dim}>{prefix}</text>
                  <text
                    flexGrow={1}
                    fg={selected ? theme.textBright : theme.text}
                    wrapMode="none"
                    truncate
                  >
                    {completion.display}
                  </text>
                </box>
              )
            })
          )}
        </box>
      </box>
    </box>
  )
}
