# Docs

Markdown documents stored as files in Drive. A Mailflare (cowork) app plugin.

Docs adds one menu entry, "Docs" (`/docs`), where every document is a plain-text file
(`.md`, `.markdown`, `.txt`, `.rtf`, or any `text/*` type) inside a "Docs" folder in the
user's Drive. All reads, writes, sharing, trash, backups and the storage quota go
through the Drive app's own API: Docs owns no tables, no routes and no storage of its
own, and it needs the Drive app to be on (with Drive off it shows a notice instead).

## What it does

- Lists the docs in the Drive "Docs" folder, with search across Drive; row times are relative ("2 hours ago").
- Creates a doc (the folder is created on first use), opens it in a markdown editor.
- Write/Preview toggle: the preview renders the markdown (HTML in the doc is escaped, so it shows as text).
- Autosave: two seconds of quiet typing saves; Ctrl/Cmd+S saves at once. A dirty dot and a "Saved ..." time sit under the title, and leaving with unsaved changes is guarded.
- Word and character count under the editor; toasts on rename and trash; empty state offers a "New doc" button.
- Renames, moves to trash, links through to Drive.

## The one constraint to know

Drive files are write-once: Drive has no in-place content write. A save therefore
uploads the new version as a fresh file and moves the previous one to the Drive trash
(Drive's trash retention removes it later). The Drive item id changes on every save, so
a public link or a share on the old version does not follow the document, and an editing
session leaves one trashed version per autosave pause until Drive's retention purges them.

## Install

1. Add the plugin to `mailflare.config.json`:

	```json
	"app-docs": "0.2.0"
	```

2. Rebuild and restart Mailflare (`npm run db:bundle && npm run dev`, or your deploy flow).

## Tests

```bash
node --test extensions/plugin-app-docs/tests/*.test.mjs
```

The screens were exercised manually on a live installation (0.1.0 and the 0.2.0 UX pass);
the build checks (resolver, tsc, lint) and the unit tests are run on every change.