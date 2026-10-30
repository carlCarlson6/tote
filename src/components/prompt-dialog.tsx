import { theme } from "../theme"

type PromptDialogProps = {
  title: string
  message: string
  placeholder: string
  width: number
  height: number
  onInput: (value: string) => void
}

export function PromptDialog({
  title,
  message,
  placeholder,
  width,
  height,
  onInput,
}: PromptDialogProps) {
  const dialogWidth = Math.min(54, Math.max(32, width - 4))
  const dialogHeight = Math.min(8, Math.max(7, height - 2))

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
        bottomTitle="enter confirm · esc cancel"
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
          placeholder={placeholder}
          backgroundColor={theme.panelAlt}
          focusedBackgroundColor={theme.accentSoft}
          textColor={theme.text}
          focusedTextColor={theme.text}
          placeholderColor={theme.dim}
          cursorColor={theme.accent}
          onInput={onInput}
        />
      </box>
    </box>
  )
}
