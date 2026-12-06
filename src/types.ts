export type Mode =
  | "list"
  | "editor"
  | "find"
  | "search"
  | "help"
  | "confirm-delete"
  | "move"
  | "status"
  | "new-folder"

export type SidebarSelection =
  | { kind: "note"; id: string }
  | { kind: "folder"; path: string }

export type CopyState = "idle" | "copied" | "cut" | "pasted" | "failed"

export type JsonFormatState = "idle" | "formatted" | "invalid" | "no-selection"
