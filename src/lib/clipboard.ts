import {
  createClipboard as createClipboardService,
  createHostClipboard,
  createRendererClipboardAdapter,
  type CliRenderer,
  type ClipboardService,
} from "@opentui/core"

export type ClipboardWriter = (text: string) => Promise<boolean>
export type ClipboardReader = () => Promise<string | null>

export type AppClipboard = {
  writeText: ClipboardWriter
  readText: ClipboardReader
  dispose: () => Promise<void>
}

/**
 * Read from and write to the local system clipboard, falling back to OSC 52
 * for terminal writes. The native clipboard service is created lazily so tests
 * and headless runs never touch it unless a clipboard operation is requested.
 */
export function createAppClipboard(renderer: CliRenderer): AppClipboard {
  let service: ClipboardService | null = null
  let serviceUnavailable = false
  let disposed = false

  const getService = (): ClipboardService | null => {
    if (service || serviceUnavailable || disposed) {
      return service
    }

    try {
      service = createClipboardService({
        host: createHostClipboard(),
        terminal: createRendererClipboardAdapter(renderer),
      })
    } catch {
      serviceUnavailable = true
    }

    return service
  }

  return {
    async readText() {
      if (disposed || serviceUnavailable) {
        return null
      }

      const clipboard = getService()
      if (!clipboard) {
        return null
      }

      try {
        const result = await clipboard.read({
          preferredTypes: ["text/plain"],
          selection: "clipboard",
        })

        if (result.status !== "read") {
          return null
        }

        return new TextDecoder().decode(result.representation.bytes)
      } catch {
        return null
      }
    },

    async writeText(text) {
      if (disposed || text.length === 0) {
        return false
      }

      const clipboard = getService()
      if (clipboard) {
        try {
          const result = await clipboard.writeText(text, {
            destination: "best-available",
          })

          if (
            result.host.status === "written" ||
            result.terminal.status === "attempted"
          ) {
            return true
          }
        } catch {
          // Fall through to the terminal escape sequence below.
        }
      }

      try {
        return renderer.copyToClipboardOSC52(text)
      } catch {
        return false
      }
    },

    async dispose() {
      if (disposed) {
        return
      }

      disposed = true
      const current = service
      service = null

      if (!current) {
        return
      }

      try {
        await current.dispose()
      } catch {
        // The process is exiting; there is nothing useful to do here.
      }
    },
  }
}
