import { theme } from "../theme"

type HeaderProps = {
  noteCount: number
  folderCount: number
}

export function Header({ noteCount, folderCount }: HeaderProps) {
  const notes = `${noteCount} ${noteCount === 1 ? "note" : "notes"}`
  const folders =
    folderCount > 0
      ? ` · ${folderCount} ${folderCount === 1 ? "folder" : "folders"}`
      : ""

  return (
    <box
      style={{
        height: 1,
        flexDirection: "row",
        justifyContent: "space-between",
        backgroundColor: theme.header,
        paddingX: 1,
      }}
    >
      <text>
        <strong fg={theme.accent}>tote</strong>
        <span fg={theme.dim}>{"  ·  a tiny terminal notebook"}</span>
      </text>
      <text fg={theme.muted}>
        {notes}
        {folders}
      </text>
    </box>
  )
}
