import { statusBadge, type NoteStatus } from "../lib/statuses"
import { theme } from "../theme"

export function statusColor(status: NoteStatus): string {
  switch (status) {
    case "todo":
      return theme.muted
    case "doing":
      return theme.warning
    case "done":
      return theme.success
    case "closed":
      return theme.dim
  }
}

type StatusBadgeProps = {
  status: NoteStatus
}

export function StatusBadge({ status }: StatusBadgeProps) {
  return (
    <text flexShrink={0} fg={statusColor(status)}>
      {" "}
      {statusBadge(status)}
    </text>
  )
}
