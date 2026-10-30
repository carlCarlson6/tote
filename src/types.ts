export type Mode =
  | "list"
  | "editor"
  | "search"
  | "help"
  | "confirm-delete"
  | "move"
  | "new-folder"

export type SidebarSelection =
  | { kind: "note"; id: string }
  | { kind: "folder"; path: string }

export type CopyState = "idle" | "copied" | "failed"
