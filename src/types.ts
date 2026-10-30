export type AppMode = "notes" | "git"

export type Mode =
  | "list"
  | "editor"
  | "find"
  | "search"
  | "help"
  | "confirm-delete"
  | "move"
  | "new-folder"
  | "git-prompt-workspace"
  | "git-confirm-remove-workspace"

export type SidebarSelection =
  | { kind: "note"; id: string }
  | { kind: "folder"; path: string }

export type CopyState = "idle" | "copied" | "failed"

export type OpencodeState =
  | "idle"
  | "sending"
  | "sent"
  | "failed"
  | "unavailable"
  | "empty"

export type Workspace = {
  id: string
  name: string
  path: string
}

export type Project = {
  id: string
  name: string
  path: string
  workspaceId: string
}

export type Branch = {
  name: string
  current: boolean
}

export type GitRow =
  | {
      kind: "workspace"
      id: string
      name: string
      path: string
      depth: number
      expanded: boolean
    }
  | {
      kind: "project"
      id: string
      name: string
      path: string
      workspaceId: string
      depth: number
      expanded: boolean
    }
  | {
      kind: "branch"
      name: string
      projectPath: string
      current: boolean
      depth: number
    }
