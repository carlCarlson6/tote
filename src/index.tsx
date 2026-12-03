#!/usr/bin/env bun

import { defaultNotesDir } from "./lib/notes"
import { VERSION } from "./lib/version"

const args = process.argv.slice(2)

if (args.includes("--help") || args.includes("-h")) {
  console.log(`tote ${VERSION} — a tiny terminal notebook

Usage:
  tote            open the notes app
  tote mcp        run the MCP server (stdio) so AI agents can read and write notes
  tote --help     show this message
  tote --version  print the version

Notes are stored in ~/.tote/notes by default.
Set TOTE_DIR to use a different directory.

Press ? inside the app for keyboard shortcuts.`)
  process.exit(0)
}

if (args.includes("--version") || args.includes("-v")) {
  console.log(`tote ${VERSION}`)
  process.exit(0)
}

try {
  if (args[0] === "mcp") {
    // Loaded lazily so the MCP server never imports OpenTUI or touches the terminal.
    const { runMcpServer } = await import("./mcp")
    await runMcpServer({ notesDir: defaultNotesDir() })
  } else {
    const { startApp } = await import("./tui")
    await startApp(defaultNotesDir())
  }
} catch (error) {
  console.error("tote failed to start:", error)
  process.exit(1)
}
