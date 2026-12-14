import { afterEach, beforeEach, describe, expect, test } from "bun:test"
import {
  mkdir,
  mkdtemp,
  readFile,
  readdir,
  rm,
  stat,
  writeFile,
} from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { act } from "react"
import type { TestRendererSetup } from "@opentui/core/testing"
import { testRender } from "@opentui/react/test-utils"
import { App } from "../src/app"

// Live reloads are driven by real filesystem events, which land outside act().
const originalConsoleError = console.error
console.error = (...args: unknown[]) => {
  if (String(args[0]).includes("wrap-tests-with-act")) {
    return
  }
  originalConsoleError(...args)
}

const tempDirs: string[] = []
let originalConfigDir: string | undefined

async function tempDir(): Promise<string> {
  const dir = await mkdtemp(join(tmpdir(), "tote-app-"))
  tempDirs.push(dir)
  return dir
}

beforeEach(async () => {
  originalConfigDir = process.env.TOTE_CONFIG_DIR
  const configDir = await tempDir()
  process.env.TOTE_CONFIG_DIR = configDir
})

afterEach(async () => {
  process.env.TOTE_CONFIG_DIR = originalConfigDir
  await Promise.all(tempDirs.splice(0).map((dir) => rm(dir, { recursive: true, force: true })))
})

async function eventually(
  predicate: () => boolean | Promise<boolean>,
  timeoutMs = 4_000,
): Promise<void> {
  const started = Date.now()

  while (Date.now() - started < timeoutMs) {
    if (await predicate()) {
      return
    }
    await Bun.sleep(25)
  }

  throw new Error(`Condition not met within ${timeoutMs}ms`)
}

/** Pump frames until the rendered output satisfies the predicate. */
async function pump(
  setup: TestRendererSetup,
  predicate: (frame: string) => boolean,
  timeoutMs = 4_000,
): Promise<string> {
  const started = Date.now()
  let frame = setup.captureCharFrame()

  while (Date.now() - started < timeoutMs) {
    if (predicate(frame)) {
      return frame
    }

    await act(async () => {
      await Bun.sleep(20)
      await setup.renderOnce()
    })
    frame = setup.captureCharFrame()
  }

  throw new Error(`Frame condition not met within ${timeoutMs}ms. Last frame:\n${frame}`)
}

describe("tote app", () => {
  test("renders notes from disk", async () => {
    const dir = await tempDir()
    await writeFile(join(dir, "2026-10-30-hello.md"), "# Hello from test\n\nSome body text.")

    const setup = await testRender(<App notesDir={dir} />, { width: 100, height: 30 })

    try {
      const frame = await pump(setup, (text) => text.includes("Hello from test"))

      expect(frame).toContain("tote")
      expect(frame).toContain("Notes")
      expect(frame).toContain("Some body text.")
    } finally {
      await act(async () => {
        setup.renderer.destroy()
      })
    }
  })

  test("creates a note with n and autosaves typed text", async () => {
    const dir = await tempDir()
    const setup = await testRender(<App notesDir={dir} />, { width: 100, height: 30 })

    try {
      await pump(setup, (frame) => frame.includes("No notes yet"))

      await act(async () => {
        setup.mockInput.pressKey("n")
        await eventually(async () => (await readdir(dir)).some((name) => name.endsWith(".md")))
      })

      await pump(setup, (frame) => frame.includes("Start writing"))

      await act(async () => {
        await setup.mockInput.typeText("Hello world")
      })

      await pump(setup, (frame) => frame.includes("Hello world"))

      await act(async () => {
        await Bun.sleep(700)
      })
      await setup.renderOnce()

      const files = (await readdir(dir)).filter((name) => name.endsWith(".md"))
      expect(files).toHaveLength(1)

      const content = await readFile(join(dir, files[0]!), "utf8")
      expect(content).toContain("Hello world")
    } finally {
      await act(async () => {
        setup.renderer.destroy()
      })
    }
  })

  test("deletes the selected note after confirmation", async () => {
    const dir = await tempDir()
    await writeFile(join(dir, "note.md"), "# Delete me")

    const setup = await testRender(<App notesDir={dir} />, { width: 100, height: 30 })

    try {
      await pump(setup, (frame) => frame.includes("Delete me"))

      await act(async () => {
        setup.mockInput.pressKey("d")
        await Bun.sleep(20)
      })
      await pump(setup, (frame) => frame.includes("delete note"))
      expect(setup.captureCharFrame()).toContain("Delete me")

      await act(async () => {
        setup.mockInput.pressKey("y")
        await eventually(async () => (await readdir(dir)).length === 0)
      })

      expect(await readdir(dir)).toEqual([])
    } finally {
      await act(async () => {
        setup.renderer.destroy()
      })
    }
  })

  test("opens a note with enter, accepts edits, and saves on escape", async () => {
    const dir = await tempDir()
    const file = join(dir, "note.md")
    await writeFile(file, "# Editable\n\nOriginal body.")

    const setup = await testRender(<App notesDir={dir} />, { width: 100, height: 30 })

    try {
      await pump(setup, (frame) => frame.includes("Editable"))

      await act(async () => {
        setup.mockInput.pressKey("RETURN")
        await Bun.sleep(30)
        await setup.renderOnce()
      })
      await pump(setup, (frame) => frame.includes("esc back"))

      await act(async () => {
        await setup.mockInput.typeText("X")
      })

      await act(async () => {
        setup.mockInput.pressKey("ESCAPE")
        await eventually(async () => (await readFile(file, "utf8")).includes("X"))
      })

      expect(await readFile(file, "utf8")).toContain("X")
      await pump(setup, (frame) => frame.includes("n new"))
    } finally {
      await act(async () => {
        setup.renderer.destroy()
      })
    }
  })

  test("creates a folder with f and a note inside it", async () => {
    const dir = await tempDir()
    const setup = await testRender(<App notesDir={dir} />, { width: 100, height: 30 })

    try {
      await pump(setup, (frame) => frame.includes("No notes yet"))

      await act(async () => {
        setup.mockInput.pressKey("f")
        await Bun.sleep(20)
      })
      await pump(setup, (frame) => frame.includes("new folder"))

      await act(async () => {
        await setup.mockInput.typeText("work/2026")
        await Bun.sleep(20)
        await setup.renderOnce()
      })

      await act(async () => {
        setup.mockInput.pressKey("RETURN")
        await eventually(async () => {
          try {
            return (await stat(join(dir, "work", "2026"))).isDirectory()
          } catch {
            return false
          }
        })
      })

      const tree = await pump(setup, (frame) => frame.includes("f folder"))
      expect(tree).toContain("2026")
      expect(tree).toContain("work")
      expect(tree).toContain("folders")

      await act(async () => {
        setup.mockInput.pressKey("n")
        await eventually(async () => {
          try {
            return (await readdir(join(dir, "work", "2026"))).some((name) =>
              name.endsWith(".md"),
            )
          } catch {
            return false
          }
        })
      })

      await pump(setup, (frame) => frame.includes("Start writing"))
      expect((await readdir(join(dir, "work", "2026"))).some((name) => name.endsWith(".md"))).toBe(
        true,
      )
    } finally {
      await act(async () => {
        setup.renderer.destroy()
      })
    }
  })

  test("moves the selected note into a folder with m", async () => {
    const dir = await tempDir()
    await mkdir(join(dir, "work"), { recursive: true })
    await writeFile(join(dir, "move.md"), "# Move me")

    const setup = await testRender(<App notesDir={dir} />, { width: 100, height: 30 })

    try {
      await pump(setup, (frame) => frame.includes("Move me") && frame.includes("work"))

      await act(async () => {
        setup.mockInput.pressKey("m")
        await Bun.sleep(20)
      })
      await pump(setup, (frame) => frame.includes("move note"))

      await act(async () => {
        setup.mockInput.pressKey("RETURN")
        await eventually(async () => {
          try {
            return (await readdir(join(dir, "work"))).includes("move.md")
          } catch {
            return false
          }
        })
      })

      expect(await readdir(join(dir, "work"))).toContain("move.md")
      expect((await readdir(dir)).filter((name) => name.endsWith(".md"))).toEqual([])

      await act(async () => {
        await Bun.sleep(50)
        await setup.renderOnce()
      })
      expect(setup.captureCharFrame()).toContain("Move me")
    } finally {
      await act(async () => {
        setup.renderer.destroy()
      })
    }
  })

  test("moves a nested note back to the top level", async () => {
    const dir = await tempDir()
    await mkdir(join(dir, "work"), { recursive: true })
    await writeFile(join(dir, "work", "note.md"), "# Nested note")

    const setup = await testRender(<App notesDir={dir} />, { width: 100, height: 30 })

    try {
      await pump(setup, (frame) => frame.includes("Nested note"))

      await act(async () => {
        setup.mockInput.pressKey("m")
        await Bun.sleep(20)
      })
      await pump(setup, (frame) => frame.includes("Top level"))

      await act(async () => {
        setup.mockInput.pressKey("RETURN")
        await eventually(async () => {
          try {
            return (await stat(join(dir, "note.md"))).isFile()
          } catch {
            return false
          }
        })
      })

      expect(await Bun.file(join(dir, "note.md")).exists()).toBe(true)
      expect(await Bun.file(join(dir, "work", "note.md")).exists()).toBe(false)
    } finally {
      await act(async () => {
        setup.renderer.destroy()
      })
    }
  })

  test("moves the selected folder into another folder with m", async () => {
    const dir = await tempDir()
    await mkdir(join(dir, "alpha"), { recursive: true })
    await mkdir(join(dir, "beta"), { recursive: true })
    await writeFile(join(dir, "alpha", "note.md"), "# Alpha note")

    const setup = await testRender(<App notesDir={dir} />, { width: 100, height: 30 })

    try {
      await pump(setup, (frame) => frame.includes("Alpha note") && frame.includes("beta"))

      await act(async () => {
        setup.mockInput.pressKey("k")
        await Bun.sleep(20)
        await setup.renderOnce()
      })
      await pump(setup, (frame) => frame.includes("enter collapse"))

      await act(async () => {
        setup.mockInput.pressKey("m")
        await Bun.sleep(20)
      })
      await pump(setup, (frame) => frame.includes("move folder"))

      await act(async () => {
        setup.mockInput.pressKey("RETURN")
        await eventually(async () => {
          try {
            return (await stat(join(dir, "beta", "alpha", "note.md"))).isFile()
          } catch {
            return false
          }
        })
      })

      expect(await Bun.file(join(dir, "alpha", "note.md")).exists()).toBe(false)
      expect(await Bun.file(join(dir, "beta", "alpha", "note.md")).exists()).toBe(true)
      await pump(setup, (frame) => frame.includes("Alpha note"))
    } finally {
      await act(async () => {
        setup.renderer.destroy()
      })
    }
  })

  test("deletes a folder and its notes after confirmation", async () => {
    const dir = await tempDir()
    await mkdir(join(dir, "work"), { recursive: true })
    await writeFile(join(dir, "work", "note.md"), "# Work note")

    const setup = await testRender(<App notesDir={dir} />, { width: 100, height: 30 })

    try {
      await pump(setup, (frame) => frame.includes("Work note"))

      await act(async () => {
        setup.mockInput.pressKey("k")
        await Bun.sleep(20)
        await setup.renderOnce()
      })
      await pump(setup, (frame) => frame.includes("enter collapse"))

      await act(async () => {
        setup.mockInput.pressKey("d")
        await Bun.sleep(20)
      })
      await pump(setup, (frame) => frame.includes("delete folder"))

      await act(async () => {
        setup.mockInput.pressKey("y")
        await eventually(async () => {
          try {
            await stat(join(dir, "work"))
            return false
          } catch {
            return true
          }
        })
      })

      expect(await Bun.file(join(dir, "work", "note.md")).exists()).toBe(false)
    } finally {
      await act(async () => {
        setup.renderer.destroy()
      })
    }
  })

  test("copies the selected note with cmd+c and c", async () => {
    const dir = await tempDir()
    const content = "# Copy me\n\nCopyable body."
    await writeFile(join(dir, "copy.md"), content)
    const copies: string[] = []

    const setup = await testRender(
      <App
        notesDir={dir}
        copyText={async (text) => {
          copies.push(text)
          return true
        }}
      />,
      { width: 100, height: 30, kittyKeyboard: true },
    )

    try {
      await pump(setup, (frame) => frame.includes("Copy me"))

      await act(async () => {
        setup.mockInput.pressKey("c", { super: true })
        await eventually(() => copies.length === 1)
      })

      expect(copies[0]).toBe(content)
      await pump(setup, (frame) => frame.includes("copied"))

      await act(async () => {
        setup.mockInput.pressKey("c")
        await eventually(() => copies.length === 2)
      })

      expect(copies[1]).toBe(content)
    } finally {
      await act(async () => {
        setup.renderer.destroy()
      })
    }
  })

  test("copies the open note with cmd+c in the editor", async () => {
    const dir = await tempDir()
    const content = "# Editor copy\n\nBody from the editor."
    await writeFile(join(dir, "copy.md"), content)
    const copies: string[] = []

    const setup = await testRender(
      <App
        notesDir={dir}
        copyText={async (text) => {
          copies.push(text)
          return true
        }}
      />,
      { width: 100, height: 30, kittyKeyboard: true },
    )

    try {
      await pump(setup, (frame) => frame.includes("Editor copy"))

      await act(async () => {
        setup.mockInput.pressKey("RETURN")
        await Bun.sleep(30)
        await setup.renderOnce()
      })
      await pump(setup, (frame) => frame.includes("esc back"))

      await act(async () => {
        setup.mockInput.pressKey("c", { super: true })
        await eventually(() => copies.length === 1)
      })

      expect(copies[0]).toBe(content)
    } finally {
      await act(async () => {
        setup.renderer.destroy()
      })
    }
  })

  test("cuts the editor selection with cmd+x", async () => {
    const dir = await tempDir()
    const file = join(dir, "cut.md")
    const content = "# Cut me\n\nCut this body."
    await writeFile(file, content)
    const copies: string[] = []

    const setup = await testRender(
      <App
        notesDir={dir}
        copyText={async (text) => {
          copies.push(text)
          return true
        }}
      />,
      { width: 100, height: 30, kittyKeyboard: true },
    )

    try {
      await pump(setup, (frame) => frame.includes("Cut me"))

      await act(async () => {
        setup.mockInput.pressKey("RETURN")
        await Bun.sleep(30)
        await setup.renderOnce()
      })
      await pump(setup, (frame) => frame.includes("esc back"))

      await act(async () => {
        setup.mockInput.pressKey("a", { super: true })
        await Bun.sleep(20)
        await setup.renderOnce()
      })

      await act(async () => {
        setup.mockInput.pressKey("x", { super: true })
        await eventually(() => copies.length === 1)
      })

      expect(copies[0]).toBe(content)
      await pump(setup, (frame) => frame.includes("✓ cut"))

      await act(async () => {
        await eventually(async () => (await readFile(file, "utf8")) === "")
      })
    } finally {
      await act(async () => {
        setup.renderer.destroy()
      })
    }
  })

  test("pastes the clipboard into the editor with cmd+v", async () => {
    const dir = await tempDir()
    const file = join(dir, "paste.md")
    const pasted = "# Pasted\n\nNew body."
    await writeFile(file, "# Paste here\n\nOriginal body.")

    const setup = await testRender(
      <App notesDir={dir} readClipboard={async () => pasted} />,
      { width: 100, height: 30, kittyKeyboard: true },
    )

    try {
      await pump(setup, (frame) => frame.includes("Paste here"))

      await act(async () => {
        setup.mockInput.pressKey("RETURN")
        await Bun.sleep(30)
        await setup.renderOnce()
      })
      await pump(setup, (frame) => frame.includes("esc back"))

      await act(async () => {
        setup.mockInput.pressKey("a", { super: true })
        await Bun.sleep(20)
        await setup.renderOnce()
      })

      await act(async () => {
        setup.mockInput.pressKey("v", { super: true })
        await Bun.sleep(30)
        await setup.renderOnce()
      })

      await pump(setup, (frame) => frame.includes("Pasted"))
      await pump(setup, (frame) => frame.includes("✓ pasted"))

      await act(async () => {
        await eventually(async () => (await readFile(file, "utf8")) === pasted)
      })
    } finally {
      await act(async () => {
        setup.renderer.destroy()
      })
    }
  })

  test("formats selected JSON with cmd+j", async () => {
    const dir = await tempDir()
    const file = join(dir, "data.md")
    const compact = '{"name":"tote","tags":["json","format"],"nested":{"ok":true}}'
    await writeFile(file, compact)

    const setup = await testRender(<App notesDir={dir} />, {
      width: 100,
      height: 30,
      kittyKeyboard: true,
    })

    try {
      await pump(setup, (frame) => frame.includes("tote"))

      await act(async () => {
        setup.mockInput.pressKey("RETURN")
        await Bun.sleep(30)
        await setup.renderOnce()
      })
      await pump(setup, (frame) => frame.includes("esc back"))

      await act(async () => {
        setup.mockInput.pressKey("a", { super: true })
        await Bun.sleep(20)
        await setup.renderOnce()
      })

      await act(async () => {
        setup.mockInput.pressKey("j", { super: true })
        await setup.renderOnce()
      })

      await pump(setup, (frame) => frame.includes("formatted JSON"))

      await act(async () => {
        await eventually(async () => {
          const saved = await readFile(file, "utf8")
          return saved.includes('"name": "tote"')
        })
      })

      expect(await readFile(file, "utf8")).toBe(JSON.stringify(JSON.parse(compact), null, 2))
    } finally {
      await act(async () => {
        setup.renderer.destroy()
      })
    }
  })

  test("leaves the note unchanged when the selection is not JSON", async () => {
    const dir = await tempDir()
    const file = join(dir, "plain.md")
    const content = "# Not JSON\n\nplain body"
    await writeFile(file, content)

    const setup = await testRender(<App notesDir={dir} />, {
      width: 100,
      height: 30,
      kittyKeyboard: true,
    })

    try {
      await pump(setup, (frame) => frame.includes("Not JSON"))

      await act(async () => {
        setup.mockInput.pressKey("RETURN")
        await Bun.sleep(30)
        await setup.renderOnce()
      })
      await pump(setup, (frame) => frame.includes("esc back"))

      await act(async () => {
        setup.mockInput.pressKey("a", { super: true })
        await Bun.sleep(20)
        await setup.renderOnce()
      })

      await act(async () => {
        setup.mockInput.pressKey("j", { super: true })
        await setup.renderOnce()
      })

      await pump(setup, (frame) => frame.includes("not valid JSON"))

      await act(async () => {
        await Bun.sleep(600)
        await setup.renderOnce()
      })

      expect(await readFile(file, "utf8")).toBe(content)
    } finally {
      await act(async () => {
        setup.renderer.destroy()
      })
    }
  })

  test("sets a note status with s and shows it in the sidebar", async () => {
    const dir = await tempDir()
    await writeFile(join(dir, "note.md"), "# Status me")

    const setup = await testRender(<App notesDir={dir} />, { width: 100, height: 30 })

    try {
      await pump(setup, (frame) => frame.includes("Status me"))

      await act(async () => {
        setup.mockInput.pressKey("s")
        await Bun.sleep(20)
        await setup.renderOnce()
      })
      await pump(
        setup,
        (frame) =>
          frame.includes("note status") &&
          frame.includes("○ todo") &&
          frame.includes("✕ closed"),
      )

      await act(async () => {
        setup.mockInput.pressKey("j")
        setup.mockInput.pressKey("j")
        setup.mockInput.pressKey("j")
        await Bun.sleep(20)
        await setup.renderOnce()
      })
      await pump(setup, (frame) => frame.includes("▸ ✓ done"))

      await act(async () => {
        setup.mockInput.pressKey("RETURN")
        await Bun.sleep(20)
      })

      const frame = await pump(
        setup,
        (text) => text.includes("✓ done") && !text.includes("note status"),
      )
      expect(frame).toContain("✓ done")

      const saved = JSON.parse(
        await readFile(join(process.env.TOTE_CONFIG_DIR!, "statuses.json"), "utf8"),
      )
      expect(saved).toEqual({ "note.md": "done" })
    } finally {
      await act(async () => {
        setup.renderer.destroy()
      })
    }
  })

  test("keeps a note status when the note moves", async () => {
    const dir = await tempDir()
    await mkdir(join(dir, "work"), { recursive: true })
    await writeFile(join(dir, "note.md"), "# Move with status")
    await writeFile(
      join(process.env.TOTE_CONFIG_DIR!, "statuses.json"),
      JSON.stringify({ "note.md": "done" }),
    )

    const setup = await testRender(<App notesDir={dir} />, { width: 100, height: 30 })

    try {
      await pump(setup, (frame) => frame.includes("✓ done"))

      await act(async () => {
        setup.mockInput.pressKey("m")
        await Bun.sleep(20)
        await setup.renderOnce()
      })
      await pump(setup, (frame) => frame.includes("move note"))

      await act(async () => {
        setup.mockInput.pressKey("RETURN")
        await eventually(async () => {
          try {
            return (await readdir(join(dir, "work"))).includes("note.md")
          } catch {
            return false
          }
        })
      })

      await pump(
        setup,
        (frame) => frame.includes("Move with status") && frame.includes("✓ done"),
      )

      const saved = JSON.parse(
        await readFile(join(process.env.TOTE_CONFIG_DIR!, "statuses.json"), "utf8"),
      )
      expect(saved).toEqual({ "work/note.md": "done" })
    } finally {
      await act(async () => {
        setup.renderer.destroy()
      })
    }
  })


  test("filters notes with / and opens a result", async () => {
    const dir = await tempDir()
    await writeFile(join(dir, "alpha.md"), "# Alpha\n\napple")
    await writeFile(join(dir, "beta.md"), "# Beta\n\nbanana")

    const setup = await testRender(<App notesDir={dir} />, { width: 100, height: 30 })

    try {
      await pump(setup, (frame) => frame.includes("Alpha") && frame.includes("Beta"))

      await act(async () => {
        setup.mockInput.pressKey("/")
        await Bun.sleep(20)
      })
      await pump(setup, (frame) => frame.includes("search notes…"))

      await act(async () => {
        await setup.mockInput.typeText("beta")
      })

      const filtered = await pump(setup, (frame) => frame.includes("1/2"))
      expect(filtered).toContain("Beta")

      await act(async () => {
        setup.mockInput.pressKey("RETURN")
        await Bun.sleep(30)
        await setup.renderOnce()
      })
      const editor = await pump(setup, (frame) => frame.includes("esc back"))
      expect(editor).toContain("Beta")
    } finally {
      await act(async () => {
        setup.renderer.destroy()
      })
    }
  })


  test("toggles the sidebar with b", async () => {
    const dir = await tempDir()
    await writeFile(join(dir, "note.md"), "# Toggle me")

    const setup = await testRender(<App notesDir={dir} />, { width: 100, height: 30 })

    try {
      await pump(setup, (frame) => frame.includes("Toggle me"))
      expect(setup.renderer.root.findDescendantById("note-list")).toBeDefined()

      await act(async () => {
        setup.mockInput.pressKey("b")
        await Bun.sleep(20)
        await setup.renderOnce()
      })
      expect(setup.renderer.root.findDescendantById("note-list")).toBeUndefined()

      await act(async () => {
        setup.mockInput.pressKey("b")
        await Bun.sleep(20)
        await setup.renderOnce()
      })
      expect(setup.renderer.root.findDescendantById("note-list")).toBeDefined()
    } finally {
      await act(async () => {
        setup.renderer.destroy()
      })
    }
  })

  test("resizes the sidebar with +/-", async () => {
    const dir = await tempDir()
    await writeFile(join(dir, "note.md"), "# Resize me")

    const setup = await testRender(<App notesDir={dir} />, { width: 100, height: 30 })

    try {
      await pump(setup, (frame) => frame.includes("Resize me"))
      const initialWidth = setup.renderer.root.findDescendantById("note-list")?.width
      expect(initialWidth).toBe(34)

      await act(async () => {
        setup.mockInput.pressKey("+")
      })
      await setup.waitFor(
        () => setup.renderer.root.findDescendantById("note-list")?.width === 38,
      )
      expect(setup.renderer.root.findDescendantById("note-list")?.width).toBe(38)

      await act(async () => {
        setup.mockInput.pressKey("-")
      })
      await setup.waitFor(
        () => setup.renderer.root.findDescendantById("note-list")?.width === 34,
      )
      expect(setup.renderer.root.findDescendantById("note-list")?.width).toBe(34)
    } finally {
      await act(async () => {
        setup.renderer.destroy()
      })
    }
  })

  test("resizes the sidebar by dragging the resizer", async () => {
    const dir = await tempDir()
    await writeFile(join(dir, "note.md"), "# Drag me")

    const setup = await testRender(<App notesDir={dir} />, {
      width: 100,
      height: 30,
      useMouse: true,
    })

    try {
      await pump(setup, (frame) => frame.includes("Drag me"))
      const list = setup.renderer.root.findDescendantById("note-list")
      expect(list).toBeDefined()
      const startWidth = list!.width

      // The grab zone is 3 columns wide (gutter, line, gutter); dragging
      // must work when the press lands on either edge of it.
      await act(async () => {
        await setup.mockMouse.drag(startWidth, 2, startWidth + 8, 2)
      })
      await setup.waitFor(
        () =>
          setup.renderer.root.findDescendantById("note-list")?.width === startWidth + 8,
      )

      expect(setup.renderer.root.findDescendantById("note-list")?.width).toBe(startWidth + 8)

      // Drag from the divider line itself (middle column of the grab zone).
      const middle = startWidth + 9
      await act(async () => {
        await setup.mockMouse.drag(middle, 2, middle - 4, 2)
      })
      await setup.waitFor(
        () =>
          setup.renderer.root.findDescendantById("note-list")?.width === startWidth + 4,
      )

      expect(setup.renderer.root.findDescendantById("note-list")?.width).toBe(startWidth + 4)
    } finally {
      await act(async () => {
        setup.renderer.destroy()
      })
    }
  })

  test("finds matches with cmd+f and restores the editor on escape", async () => {
    const dir = await tempDir()
    const file = join(dir, "find.md")
    await writeFile(file, "# Find me\n\nbody one body two body three")

    const setup = await testRender(<App notesDir={dir} />, {
      width: 100,
      height: 30,
      kittyKeyboard: true,
    })

    try {
      await pump(setup, (frame) => frame.includes("Find me"))

      await act(async () => {
        setup.mockInput.pressKey("RETURN")
        await Bun.sleep(30)
        await setup.renderOnce()
      })
      await pump(setup, (frame) => frame.includes("esc back"))

      await act(async () => {
        setup.mockInput.pressKey("f", { super: true })
        await Bun.sleep(30)
        await setup.renderOnce()
      })
      await pump(setup, (frame) => frame.includes("find in note"))

      await act(async () => {
        await setup.mockInput.typeText("body")
      })

      await pump(setup, (frame) => frame.includes("1 of 3"))

      await act(async () => {
        setup.mockInput.pressKey("RETURN")
        await Bun.sleep(20)
        await setup.renderOnce()
      })
      await pump(setup, (frame) => frame.includes("2 of 3"))

      await act(async () => {
        setup.mockInput.pressKey("RETURN", { shift: true })
        await Bun.sleep(20)
        await setup.renderOnce()
      })
      await pump(setup, (frame) => frame.includes("1 of 3"))

      await act(async () => {
        setup.mockInput.pressKey("ESCAPE")
        await Bun.sleep(30)
        await setup.renderOnce()
      })
      const closed = await pump(
        setup,
        (frame) => frame.includes("esc back") && !frame.includes("find in note"),
      )
      expect(closed).not.toContain("find in note")

      await act(async () => {
        await setup.mockInput.typeText("X")
        await eventually(async () => (await readFile(file, "utf8")).includes("X"))
      })
      expect(await readFile(file, "utf8")).toContain("X")
    } finally {
      await act(async () => {
        setup.renderer.destroy()
      })
    }
  })

  test("replaces the current match and all remaining matches", async () => {
    const dir = await tempDir()
    const file = join(dir, "replace.md")
    await writeFile(file, "# Replace me\n\ncat cat cat")

    const setup = await testRender(<App notesDir={dir} />, {
      width: 100,
      height: 30,
      kittyKeyboard: true,
    })

    try {
      await pump(setup, (frame) => frame.includes("Replace me"))

      await act(async () => {
        setup.mockInput.pressKey("RETURN")
        await Bun.sleep(30)
        await setup.renderOnce()
      })
      await pump(setup, (frame) => frame.includes("esc back"))

      await act(async () => {
        setup.mockInput.pressKey("f", { super: true, meta: true })
        await Bun.sleep(30)
        await setup.renderOnce()
      })
      await pump(
        setup,
        (frame) => frame.includes("find in note") && frame.includes("replace with"),
      )

      await act(async () => {
        await setup.mockInput.typeText("cat")
      })
      await pump(setup, (frame) => frame.includes("1 of 3"))

      await act(async () => {
        setup.mockInput.pressKey("TAB")
        await Bun.sleep(20)
        await setup.renderOnce()
      })
      await pump(setup, (frame) => frame.includes("replace with"))

      await act(async () => {
        await setup.mockInput.typeText("dog")
        await Bun.sleep(20)
        await setup.renderOnce()
      })

      await act(async () => {
        setup.mockInput.pressKey("RETURN")
        await Bun.sleep(20)
        await setup.renderOnce()
      })

      await act(async () => {
        setup.mockInput.pressKey("RETURN", { super: true })
        await Bun.sleep(20)
        await setup.renderOnce()
      })

      await act(async () => {
        setup.mockInput.pressKey("ESCAPE")
        await eventually(async () => (await readFile(file, "utf8")).includes("dog dog dog"))
      })

      expect(await readFile(file, "utf8")).toBe("# Replace me\n\ndog dog dog")
    } finally {
      await act(async () => {
        setup.renderer.destroy()
      })
    }
  })

  test("toggles case-sensitive finding with cmd+alt+c", async () => {
    const dir = await tempDir()
    await writeFile(join(dir, "case.md"), "# Case test\n\nBody body")

    const setup = await testRender(<App notesDir={dir} />, {
      width: 100,
      height: 30,
      kittyKeyboard: true,
    })

    try {
      await pump(setup, (frame) => frame.includes("Case test"))

      await act(async () => {
        setup.mockInput.pressKey("RETURN")
        await Bun.sleep(30)
        await setup.renderOnce()
      })
      await pump(setup, (frame) => frame.includes("esc back"))

      await act(async () => {
        setup.mockInput.pressKey("f", { super: true })
        await Bun.sleep(30)
        await setup.renderOnce()
      })
      await pump(setup, (frame) => frame.includes("find in note"))

      await act(async () => {
        await setup.mockInput.typeText("Body")
      })
      await pump(setup, (frame) => frame.includes("1 of 2"))

      await act(async () => {
        setup.mockInput.pressKey("c", { super: true, meta: true })
        await Bun.sleep(30)
        await setup.renderOnce()
      })
      await pump(setup, (frame) => frame.includes("1 of 1"))

      await act(async () => {
        setup.mockInput.pressKey("c", { super: true, meta: true })
        await Bun.sleep(30)
        await setup.renderOnce()
      })
      await pump(setup, (frame) => frame.includes("1 of 2"))
    } finally {
      await act(async () => {
        setup.renderer.destroy()
      })
    }
  })

  test("shows a note created on disk while running", async () => {
    const dir = await tempDir()
    await writeFile(join(dir, "a.md"), "# First note")

    const setup = await testRender(<App notesDir={dir} />, { width: 100, height: 30 })

    try {
      await pump(setup, (frame) => frame.includes("First note"))

      await writeFile(join(dir, "b.md"), "# Second note")
      await pump(setup, (frame) => frame.includes("Second note"))

      await mkdir(join(dir, "work"))
      await writeFile(join(dir, "work", "c.md"), "# Third note")
      await pump(setup, (frame) => frame.includes("Third note"))

      await rm(join(dir, "b.md"))
      await pump(setup, (frame) => !frame.includes("Second note"))
    } finally {
      await act(async () => {
        setup.renderer.destroy()
      })
    }
  })

  test("updates the open note when its file changes on disk", async () => {
    const dir = await tempDir()
    const file = join(dir, "note.md")
    await writeFile(file, "# Live\n\nOriginal body.")

    const setup = await testRender(<App notesDir={dir} />, { width: 100, height: 30 })

    try {
      await pump(setup, (frame) => frame.includes("Original body."))

      await act(async () => {
        setup.mockInput.pressKey("RETURN")
        await Bun.sleep(30)
        await setup.renderOnce()
      })
      await pump(setup, (frame) => frame.includes("esc back"))

      await writeFile(file, "# Live\n\nWritten by an agent.")
      await pump(setup, (frame) => frame.includes("Written by an agent."))
      expect(setup.captureCharFrame()).not.toContain("Original body.")

      // The buffer follows disk, not the other way round.
      expect(await readFile(file, "utf8")).toBe("# Live\n\nWritten by an agent.")

      // Typing still works after the external update.
      await act(async () => {
        setup.mockInput.pressKey("ESCAPE")
        await Bun.sleep(30)
      })
      await pump(setup, (frame) => frame.includes("n new"))
    } finally {
      await act(async () => {
        setup.renderer.destroy()
      })
    }
  })

  test("keeps unsaved edits when the open note changes on disk", async () => {
    const dir = await tempDir()
    const file = join(dir, "note.md")
    await writeFile(file, "# Live\n\nOriginal body.")

    const setup = await testRender(<App notesDir={dir} />, { width: 100, height: 30 })

    try {
      await pump(setup, (frame) => frame.includes("Original body."))

      await act(async () => {
        setup.mockInput.pressKey("RETURN")
        await Bun.sleep(30)
        await setup.renderOnce()
      })
      await pump(setup, (frame) => frame.includes("esc back"))

      await act(async () => {
        setup.mockInput.typeText("X")
        // An external write lands before the autosave fires.
        await writeFile(file, "# Live\n\nAgent version.")
      })

      await pump(setup, (frame) => frame.includes("X# Live"))
      expect(setup.captureCharFrame()).not.toContain("Agent version.")

      await eventually(async () => (await readFile(file, "utf8")).includes("X# Live"))
      expect(await readFile(file, "utf8")).not.toContain("Agent version.")
    } finally {
      await act(async () => {
        setup.renderer.destroy()
      })
    }
  })

  test("shows a status written to statuses.json while running", async () => {
    const dir = await tempDir()
    await writeFile(join(dir, "note.md"), "# Badged note")

    const setup = await testRender(<App notesDir={dir} />, { width: 100, height: 30 })

    try {
      await pump(setup, (frame) => frame.includes("Badged note"))

      await writeFile(join(process.env.TOTE_CONFIG_DIR!, "statuses.json"), '{"note.md": "doing"}')
      await pump(setup, (frame) => frame.includes("doing"))
    } finally {
      await act(async () => {
        setup.renderer.destroy()
      })
    }
  })
})
