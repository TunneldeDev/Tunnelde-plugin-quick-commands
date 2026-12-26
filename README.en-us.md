# Quick Commands

Quick Commands provides a personal library of named shell commands and opens in a floating window by default on first launch. Choose a live SSH terminal explicitly, or turn on **Follow active session** so the target tracks the terminal you activate, then insert a command for review or run it with Enter.

## Requirements and installation

Requires Tunnelde 2.12.0 or later. Open **Plugins → Install plugin** and choose the release ZIP or a local checkout. The plugin uses Tunnelde's trusted frontend runtime and does not require Node.js. Review and approve its permissions before starting it.

## Permissions

| Permission | Use |
| --- | --- |
| `ui.trusted` | Loads the trusted sidebar frontend and host UI components. |
| `sessions.read` | Lists currently authenticated SSH sessions. |
| `workspace.read` | Matches open terminal tabs to live SSH sessions and identifies the active tab. |
| `workspace.write` | Sets the plugin panel to a floating window on first launch. |
| `ssh.exec` | Writes command text to the explicitly selected SSH terminal. |

The plugin does not read passwords, keys, terminal output, files or saved hosts.

## Use the command library

1. Open **Quick Commands**. On first launch it switches to a floating window by default; you can move the panel afterward.
2. Choose a target in **Target terminal**. The list refreshes automatically every two seconds and when the window regains focus. The first available active terminal is selected initially; later refreshes preserve your selection and clear it if that terminal closes. Turn on **Follow active session** to keep the target on the SSH terminal that is active in the focused pane. While follow is on, the selector is locked to the active terminal: switching terminals moves the target with you, and the last followed terminal stays selected when the active tab is not an SSH terminal. The preference is saved in plugin storage. A target appears only when a live session has a matching open terminal tab.
3. Add or edit a command in the dialog. New commands default to the selected host, or you can choose **All hosts** to show them under any host. Host-scoped commands appear only for their host, alongside global commands. Names, command text and descriptions are stored in plugin-scoped persistent storage.
4. Search by name or description. Command text appears only while creating or editing a command; it is omitted from the list and deletion confirmations.

The library accepts up to 128 entries within a 224 KiB encoded storage budget. Names are limited to 120 characters, command text to 8,000 characters, and descriptions to 1,000 characters.

## Insert and run

**Insert** writes the command text without Enter so you can inspect or edit it in the terminal. **Run** writes the command and a carriage return. Before either action, the plugin refreshes workspace and session state. If the selected terminal closed or changed, the write is cancelled and you must choose a target again. It never silently switches to another terminal. With follow mode on, the plugin rechecks which SSH terminal is active: if the active session changed since the last refresh, the target updates to the new active session and the write is cancelled so you can confirm it first.

Commands use the plugin-scoped storage key `commands.v1`, and the follow preference uses `target.follow-active.v1`. Invalid saved data remains untouched and editing is disabled so the data can be recovered through host storage tools. Trusted frontend code is executable code from the installed package; install it only from a source you trust.

## Development

Run `npm ci --ignore-scripts`, `npm run build`, `npm run verify`, and `npm run package`. The template-based CI verifies the frontend entry and exercises persistence, target selection, and command writes. Versioned releases are built from matching immutable `vX.Y.Z` tags.
