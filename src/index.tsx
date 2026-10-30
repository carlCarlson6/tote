#!/usr/bin/env bun

import { createCliRenderer } from "@opentui/core"
import { createRoot } from "@opentui/react"
import { App } from "./app"
import { closeOpencodeSplit, createOpencodeSplit } from "./lib/opencode"
import { defaultNotesDir } from "./lib/notes"
import { theme } from "./theme"

const VERSION = "0.1.0"
const args = new Set(process.argv.slice(2))

if (args.has("--help") || args.has("-h")) {
  console.log(`tote ${VERSION} — a tiny terminal notebook

Usage:
  tote            open the notes app
  tote --help     show this message
  tote --version  print the version
  tote --no-opencode  do not open an OpenCode split

Notes are stored in ~/.tote/notes by default.
Set TOTE_DIR to use a different directory.
Set TOTE_OPENCODE=0 to disable the OpenCode split.

Press ? inside the app for keyboard shortcuts.`)
  process.exit(0)
}

if (args.has("--version") || args.has("-v")) {
  console.log(`tote ${VERSION}`)
  process.exit(0)
}

try {
  const opencodeSplit = await createOpencodeSplit(process.cwd())

  const renderer = await createCliRenderer({
    exitOnCtrlC: false,
    useMouse: true,
    autoFocus: false,
    backgroundColor: theme.bg,
    onDestroy: () => {
      closeOpencodeSplit(opencodeSplit)
    },
  })

  createRoot(renderer).render(
    <App notesDir={defaultNotesDir()} opencodeSplit={opencodeSplit} />,
  )
} catch (error) {
  console.error("tote failed to start:", error)
  process.exit(1)
}
