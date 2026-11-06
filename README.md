# tote

A tiny, keyboard-first terminal notebook built with [OpenTUI](https://opentui.com).

Notes are plain Markdown files, and folders are plain directories. The first
non-empty line is the note title, so editing the first line renames the note in
the sidebar.

```
┌ tote ───────────────────────────────────────────────┐
│ Notes  12          │                                 │
│ ──────────────     │  # My note                      │
│ ▾ work           3 │                                 │
│     My note        │  Body text...                   │
│     Meeting notes  │                                 │
│ ▸ personal         │                                 │
│   Grocery list     │                                 │
├────────────────────┴─────────────────────────────────┤
│ j/k enter · n new · f folder · m move · / find      │
└──────────────────────────────────────────────────────┘
```

## Requirements

- [Bun](https://bun.sh) 1.3.14 or newer
- A terminal with truecolor support (most modern terminals)

## Run

```sh
bun install
bun start
```

tote needs a terminal of at least 56×16; below that it shows a resize notice.

Once installed, `tote --help` lists the options and `tote --version` prints the
version.

For development with automatic restarts:

```sh
bun run dev
```

## Install globally

### Standalone binary (recommended)

Build a self-contained executable and put it on your `PATH`:

```sh
bun run install:local
```

This builds `dist/tote` (about 100 MB, including OpenTUI's native library) and
installs it as `~/.local/bin/tote`. Make sure `~/.local/bin` is on your `PATH`,
then run `tote` from anywhere.

Re-run `bun run install:local` after changing the source. The command is
equivalent to:

```sh
bun run build
install -m 755 dist/tote ~/.local/bin/tote
```

### Link the source (development)

To have edits take effect without rebuilding:

```sh
bun link
```

Bun links `tote` into its global bin directory (`bun pm bin -g`, usually
`~/.bun/bin`). Add that directory to your `PATH` if needed. This option requires
Bun, the checkout, and installed `node_modules`.

## Keys

| Key | Context | Action |
| --- | --- | --- |
| `j` / `k`, `↓` / `↑` | Notes list | Move selection |
| `←` / `→` | Notes list | Collapse / expand a folder |
| `Home` / `End` | Notes list | Jump to first / last item |
| `Enter` / `e` | Notes list | Open note, or collapse / expand folder |
| `n` | Notes list | Create a note (inside the selected folder, if any) |
| `f` | Notes list | Create a top-level folder (use `a/b` to nest) |
| `m` | Notes list | Move the selected note or folder |
| `s` | Notes list | Set the selected note's status |
| `Cmd+C` / `Ctrl+Shift+C` | Notes list / editor | Copy note contents, or the editor selection |
| `c` | Notes list | Copy the selected note's contents |
| `d` / `x` | Notes list | Delete note or folder (asks for confirmation) |
| `b` | Notes list | Toggle the note list sidebar |
| `+` / `-` | Notes list | Widen / narrow the sidebar |
| `/` | Notes list | Search titles and contents |
| `?` | Notes list | Show keyboard shortcuts |
| `Tab` | List / editor | Switch focus |
| `Cmd+F` / `Ctrl+F` | Editor | Find in the note |
| `Cmd+J` / `Ctrl+Shift+J` | Editor | Format the selected text as JSON |
| `Enter` / `Shift+Enter` | Find | Next / previous match |
| `Tab` | Find | Switch between Find and Replace |
| `Cmd+Alt+F` | Editor | Open Find with the Replace field |
| `Enter` | Replace | Replace the current match |
| `Cmd+Enter` / `Cmd+Alt+Enter` | Find | Replace all matches |
| `Cmd+Alt+C` | Find | Toggle case-sensitive matching |
| `Esc` | Find | Close Find and return to the editor |
| `Esc` | Editor | Save and return to the list |
| `Esc` | Search / dialog | Cancel |
| `Ctrl+S` | Anywhere | Save immediately |
| `q` | Notes list | Save and quit |
| `Ctrl+C` | Anywhere | Save and quit |

## Note statuses

Press `s` on a note to give it a status: `todo`, `doing`, `done`, or `closed`.
Choose `none` to clear it. The status appears as a colored badge on the right of
the note in the sidebar and next to the title in the editor.

Statuses are stored separately from the Markdown files, in
`~/.tote/config/statuses.json`. Moving or deleting notes and folders keeps this
file up to date; editing, moving, or deleting note files outside tote leaves
their status behind. Set `TOTE_CONFIG_DIR` to use a different config directory.

Select a folder with `j` / `k`, then press `m` to move the whole folder (and
everything inside it) into another folder. Pressing `n` while a folder is
selected creates the new note inside that folder.

Edits autosave after a short pause. Switching notes, leaving the editor, and
quitting flush pending changes.

## Storage

By default notes live in `~/.tote/notes`:

```text
~/.tote/notes/
  2026-10-30-groceries-a1b2c3.md
  work/
    2026-10-30-meeting-notes-d4e5f6.md
    projects/
      2026-10-29-ideas-789abc.md
  personal/
```

Each note is a regular Markdown file and each folder is a regular directory. You
can edit, move, or delete files and folders with any other tool; tote reads the
notes directory recursively on startup.

Set `TOTE_DIR` to use a different directory:

```sh
TOTE_DIR=~/Documents/notes bun start
```

Filenames are assigned when the note is created. Renaming a note in the app
changes its title (the first line), not the filename on disk. Moving a note or
folder in the app moves the Markdown file or directory on disk.

## Scripts

```sh
bun test               # storage and UI tests
bun run typecheck      # TypeScript only
bun run build          # standalone binary in dist/tote
bun run install:local  # build and install to ~/.local/bin/tote
```

The UI tests use OpenTUI's in-memory test renderer, so they do not need a real
terminal.

## Project layout

```text
src/
  index.tsx          # renderer + app bootstrap
  app.tsx            # layout, modes, keyboard routing
  theme.ts
  components/        # header, list, editor, find bar, status bar, dialogs
  hooks/use-notes.ts # loading, folders, moves, and autosave state
  lib/notes.ts       # Markdown file and folder store
  lib/statuses.ts    # note status config
  lib/config.ts      # config directory helpers
  lib/find.ts        # in-note find and replace helpers
  lib/json.ts        # selected-text JSON formatting
  lib/tree.ts        # folder tree rows and note counts
  lib/text.ts        # titles, slugs, formatting
tests/
  notes.test.ts
  tree.test.ts
  text.test.ts
  statuses.test.ts
  find.test.ts
  json.test.ts
  app.test.tsx
```

## Not included in this version

Markdown preview, tags, backlinks, sync, and external-editor integration.
