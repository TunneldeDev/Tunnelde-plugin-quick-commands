# Quick Commands · 快捷命令

[English](https://github.com/TunneldeDev/Tunnelde-plugin-quick-commands/blob/main/README.en-us.md) · [简体中文](https://github.com/TunneldeDev/Tunnelde-plugin-quick-commands/blob/main/README.zh-cn.md)

Save named shell commands in a Tunnelde floating window, choose a live SSH terminal explicitly or turn on **Follow active session** so the target tracks the terminal you activate, then insert the text or run it with Enter. Commands can be scoped to one host or shown for all hosts. Terminal targets refresh automatically, and command text stays hidden in the command list. The plugin stores commands and the follow preference in isolated plugin storage and never reads credentials, files or terminal output.

Requires Tunnelde 2.12.0 or later. The trusted frontend, floating window, and terminal write permissions require approval before the plugin can run. It does not need Node.js.

Run `npm ci --ignore-scripts`, `npm run build`, `npm run verify`, and `npm run package` to validate and package the plugin. Release ZIPs and SHA-256 metadata are published from immutable version tags.

Permissions: `ui.trusted` loads the plugin UI; `sessions.read` lists active SSH sessions; `workspace.read` matches them to open terminal tabs; `workspace.write` sets the panel to a floating window on first launch; and `ssh.exec` writes the selected command text to the chosen terminal. The plugin never reads passwords, keys, files or terminal output.
