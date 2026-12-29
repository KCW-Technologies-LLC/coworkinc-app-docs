# Docs

Markdown documents stored as files in Drive. A Mailflare (cowork) app plugin.

Docs adds one menu entry, "Docs" (`/docs`), where every document is a plain-text file
(`.md`, `.markdown`, `.txt`, `.rtf`, or any `text/*` type) inside a "Docs" folder in the
user's Drive. All reads, writes, sharing, trash, backups and the storage quota go
through the Drive app's own API: Docs owns no tables, no routes and no storage of its
own, and it needs the Drive app to be on (with Drive off it shows a notice instead).

## What it does

- Lists the docs in the Drive "Docs" folder, with search across Drive.
- Creates a doc (the folder is created on first use), opens it in a markdown textarea editor.
- Renames, moves to trash, links through to Drive.
- Ctrl/Cmd+S saves.

## The one constraint to know

Drive files are write-once: Drive has no in-place content write. A save therefore
uploads the new version as a fresh file and moves the previous one to the Drive trash
(Drive's trash retention removes it later). The Drive item id changes on every save, so
a public link or a share on the old version does not follow the document.

## Install

1. Add the plugin to `mailflare.config.json`:

	```json
	"app-docs": "0.1.0"
	```

2. Rebuild and restart Mailflare (`npm run db:bundle && npm run dev`, or your deploy flow).

## Tests

```bash
node --test extensions/plugin-app-docs/tests/*.test.mjs
```

The screens were not exercised in a running installation; only the build checks
(resolver, tsc, lint) and the unit tests were run.