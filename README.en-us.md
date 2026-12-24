# Quick Commands

Quick Commands adds a Tunnelde sidebar for a personal library of named shell commands. Choose a live SSH terminal explicitly, then insert a command for review or run it with Enter.

## Requirements and installation

Requires Tunnelde 2.12.0 or later. Open **Plugins → Install plugin** and choose the release ZIP or a local checkout. The plugin uses Tunnelde's trusted frontend runtime and does not require Node.js. Review and approve its permissions before starting it.

## Permissions

| Permission | Use |
| --- | --- |
| `ui.trusted` | Loads the trusted sidebar frontend and host UI components. |
| `sessions.read` | Lists currently authenticated SSH sessions. |
| `workspace.read` | Matches open terminal tabs to live SSH sessions and identifies the active tab. |
| `ssh.exec` | Writes command text to the explicitly selected SSH terminal. |

The plugin does not read passwords, keys, terminal output, files or saved hosts.

## Use the command library

1. Open the **Quick Commands** sidebar.
2. Choose a target in **Target terminal**. The active terminal is selected on the first refresh when available. A target appears only when a live session has a matching open terminal tab.
3. Add or edit a command. Names, command text and descriptions are stored in plugin-scoped persistent storage.
4. Search by name, command text or description.

The library accepts up to 128 entries within a 224 KiB encoded storage budget. Names are limited to 120 characters, command text to 8,000 characters, and descriptions to 1,000 characters.

## Insert and run

**Insert** writes the command text without Enter so you can inspect or edit it in the terminal. **Run** writes the command and a carriage return. Before either action, the plugin refreshes workspace and session state. If the selected terminal closed or changed, the write is cancelled and you must choose a target again. It never silently switches to another terminal.

Commands use the plugin-scoped storage key `commands.v1`. Invalid saved data remains untouched and editing is disabled so the data can be recovered through host storage tools. Trusted frontend code is executable code from the installed package; install it only from a source you trust.

## Development

Run `npm ci --ignore-scripts`, `npm run build`, `npm run verify`, and `npm run package`. The template-based CI verifies the frontend entry and exercises persistence, target selection, and command writes. Versioned releases are built from matching immutable `vX.Y.Z` tags.
