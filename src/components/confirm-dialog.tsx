import { theme } from "../theme"

type ConfirmDialogProps = {
  heading: string
  message: string
  detail: string
  width: number
  height: number
}

export function ConfirmDialog({
  heading,
  message,
  detail,
  width,
  height,
}: ConfirmDialogProps) {
  const dialogWidth = Math.min(54, Math.max(32, width - 4))
  const dialogHeight = Math.min(9, Math.max(7, height - 2))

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
        title={heading}
        titleColor={theme.danger}
        style={{
          width: dialogWidth,
          height: dialogHeight,
          flexDirection: "column",
          gap: 1,
          border: true,
          borderStyle: "rounded",
          borderColor: theme.danger,
          backgroundColor: theme.panelAlt,
          paddingX: 1,
          paddingY: 1,
        }}
      >
        <text fg={theme.textBright} wrapMode="none" truncate>
          {message}
        </text>
        <text fg={theme.muted} wrapMode="word">
          {detail}
        </text>
        <box style={{ flexDirection: "row", gap: 3 }}>
          <text>
            <strong fg={theme.danger}>y</strong>
            <span fg={theme.text}>{"  delete"}</span>
          </text>
          <text>
            <strong fg={theme.muted}>n</strong>
            <span fg={theme.text}>{"  cancel"}</span>
          </text>
        </box>
      </box>
    </box>
  )
}
