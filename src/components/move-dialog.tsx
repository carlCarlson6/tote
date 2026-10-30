import { useEffect, useRef } from "react"
import type { ScrollBoxRenderable } from "@opentui/core"
import { theme } from "../theme"

export type MoveDestination = {
  path: string
  label: string
}

type MoveDialogProps = {
  kind: "note" | "folder"
  sourceLabel: string
  destinations: MoveDestination[]
  selectedIndex: number
  width: number
  height: number
}

export function MoveDialog({
  kind,
  sourceLabel,
  destinations,
  selectedIndex,
  width,
  height,
}: MoveDialogProps) {
  const scrollRef = useRef<ScrollBoxRenderable>(null)
  const dialogWidth = Math.min(56, Math.max(32, width - 4))
  const dialogHeight = Math.min(
    Math.max(destinations.length + 5, 9),
    Math.max(9, height - 2),
  )

  useEffect(() => {
    const selected = destinations[selectedIndex]
    if (selected) {
      scrollRef.current?.scrollChildIntoView(`destination:${selected.path}`)
    }
  }, [selectedIndex, destinations])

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
        title={`move ${kind}`}
        titleColor={theme.accent}
        bottomTitle="j/k choose · enter move · esc cancel"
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
        <text fg={theme.textBright} wrapMode="none" truncate>
          Move “{sourceLabel}” to:
        </text>

        {destinations.length === 0 ? (
          <text fg={theme.muted} wrapMode="word">
            No other folders yet. Press esc, then f to create one.
          </text>
        ) : (
          <scrollbox
            ref={scrollRef}
            style={{ flexGrow: 1, width: "100%" }}
            scrollbarOptions={{
              showArrows: false,
              trackOptions: {
                foregroundColor: theme.border,
                backgroundColor: theme.panelAlt,
              },
            }}
          >
            {destinations.map((destination, index) => {
              const selected = index === selectedIndex
              return (
                <box
                  key={destination.path || "root"}
                  id={`destination:${destination.path}`}
                  style={{
                    height: 1,
                    flexDirection: "row",
                    paddingX: 1,
                    backgroundColor: selected ? theme.selectionBg : undefined,
                    overflow: "hidden",
                  }}
                >
                  <text fg={selected ? theme.accent : theme.dim}>
                    {selected ? "▸ " : "  "}
                  </text>
                  <text
                    flexGrow={1}
                    fg={selected ? theme.textBright : theme.text}
                    wrapMode="none"
                    truncate
                  >
                    {destination.label}
                  </text>
                </box>
              )
            })}
          </scrollbox>
        )}
      </box>
    </box>
  )
}
