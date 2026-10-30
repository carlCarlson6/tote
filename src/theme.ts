export const theme = {
  bg: "#0b0f14",
  panel: "#10161f",
  panelAlt: "#0d131b",
  header: "#111a26",
  border: "#1f2a37",
  borderFocus: "#4f8cff",
  text: "#d7e0ea",
  textBright: "#f1f5f9",
  muted: "#7b8ca3",
  dim: "#4b5b70",
  accent: "#5b9dff",
  accentSoft: "#17304f",
  selectionBg: "#1b3552",
  danger: "#f87171",
  success: "#4ade80",
  warning: "#fbbf24",
} as const

export type Theme = typeof theme
