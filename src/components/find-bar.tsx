import { theme } from "../theme"

export type FindResult = {
  /** Zero-based index of the selected match, or -1 when there is no match. */
  index: number
  total: number
  /** Matches replaced by the last replace action. */
  replaced?: number
}

type FindBarProps = {
  query: string
  replacement: string
  replaceOpen: boolean
  focus: "query" | "replace"
  caseSensitive: boolean
  result: FindResult
  /** Fixed width when there is room; otherwise the bar fills the editor. */
  width?: number
  /** Trim labels when the editor panel is narrow. */
  compact?: boolean
  onQueryChange: (value: string) => void
  onReplacementChange: (value: string) => void
  onToggleCase: () => void
}

export function FindBar({
  query,
  replacement,
  replaceOpen,
  focus,
  caseSensitive,
  result,
  width,
  compact = false,
  onQueryChange,
  onReplacementChange,
  onToggleCase,
}: FindBarProps) {
  const countLabel =
    query.length === 0
      ? ""
      : result.total > 0
        ? compact
          ? `${result.index + 1}/${result.total}`
          : `${result.index + 1} of ${result.total}`
        : result.replaced
          ? compact
            ? `${result.replaced} ×`
            : `${result.replaced} replaced`
          : compact
            ? "none"
            : "no results"

  return (
    <box
      style={{
        position: "absolute",
        top: 1,
        left: width === undefined ? 1 : undefined,
        right: 1,
        width,
        zIndex: 10,
        flexDirection: "column",
        border: true,
        borderStyle: "rounded",
        borderColor: theme.accent,
        backgroundColor: theme.panelAlt,
      }}
    >
      <box
        style={{
          height: 1,
          flexDirection: "row",
          alignItems: "center",
          gap: 1,
          paddingX: 1,
        }}
      >
        <text width={compact ? 5 : 7} fg={theme.dim}>
          find
        </text>
        <input
          id="find-query-input"
          focused={focus === "query"}
          value={query}
          placeholder="find in note…"
          flexGrow={1}
          backgroundColor={theme.panelAlt}
          focusedBackgroundColor={theme.accentSoft}
          textColor={theme.text}
          focusedTextColor={theme.text}
          placeholderColor={theme.dim}
          cursorColor={theme.accent}
          onInput={onQueryChange}
        />
        <text
          width={compact ? 6 : 11}
          fg={result.total === 0 ? theme.warning : theme.muted}
          wrapMode="none"
          truncate
        >
          {countLabel}
        </text>
        {compact ? null : (
          <text
            width={2}
            fg={caseSensitive ? theme.accent : theme.dim}
            onMouseDown={onToggleCase}
          >
            Aa
          </text>
        )}
      </box>

      {replaceOpen ? (
        <box
          style={{
            height: 1,
            flexDirection: "row",
            alignItems: "center",
            gap: 1,
            paddingX: 1,
          }}
        >
          <text width={compact ? 5 : 7} fg={theme.dim}>
            {compact ? "repl" : "replace"}
          </text>
          <input
            id="find-replace-input"
            focused={focus === "replace"}
            value={replacement}
            placeholder="replace with…"
            flexGrow={1}
            backgroundColor={theme.panelAlt}
            focusedBackgroundColor={theme.accentSoft}
            textColor={theme.text}
            focusedTextColor={theme.text}
            placeholderColor={theme.dim}
            cursorColor={theme.accent}
            onInput={onReplacementChange}
          />
          {compact ? null : (
            <text width={10} fg={theme.dim} wrapMode="none" truncate>
              ⌘↵ all
            </text>
          )}
        </box>
      ) : null}
    </box>
  )
}
