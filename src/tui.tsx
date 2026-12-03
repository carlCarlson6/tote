import { createCliRenderer } from "@opentui/core"
import { createRoot } from "@opentui/react"
import { App } from "./app"
import { theme } from "./theme"

/** Boot the terminal renderer and render the app until the user quits. */
export async function startApp(notesDir: string): Promise<void> {
  const renderer = await createCliRenderer({
    exitOnCtrlC: false,
    useMouse: true,
    autoFocus: false,
    backgroundColor: theme.bg,
  })

  createRoot(renderer).render(<App notesDir={notesDir} />)
}
