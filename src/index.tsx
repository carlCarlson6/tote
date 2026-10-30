#!/usr/bin/env bun

import { createCliRenderer } from "@opentui/core"
import { createRoot } from "@opentui/react"
import { App } from "./app"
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

Notes are stored in ~/.tote/notes by default.
Set TOTE_DIR to use a different directory.

Press ? inside the app for keyboard shortcuts.`)
  process.exit(0)
}

if (args.has("--version") || args.has("-v")) {
  console.log(`tote ${VERSION}`)
  process.exit(0)
}

try {
  const renderer = await createCliRenderer({
    exitOnCtrlC: false,
    useMouse: true,
    autoFocus: false,
    backgroundColor: theme.bg,
  })

  createRoot(renderer).render(<App notesDir={defaultNotesDir()} />)
} catch (error) {
  console.error("tote failed to start:", error)
  process.exit(1)
}
