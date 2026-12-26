import {
  MAX_COMMANDS,
  MAX_COMMAND_LENGTH,
  MAX_DESCRIPTION_LENGTH,
  MAX_NAME_LENGTH,
} from "./model.mjs";

export function renderQuickCommands(props) {
  const {
    React, components, t, commands, loading, storageLocked, storageError,
    terminals, targetsLoading, targetError, selectedId, query, editingId,
    formOpen, name, commandText, description, scopeHostId, formError, notice, busy,
    followActive, settingsError, setFollowActive,
    setSelectedId, setTargetError, setQuery, setName, setCommandText,
    setDescription, setScopeHostId, setNotice, hostChoices, startEditing,
    closeEditor, saveCommand, removeCommand, sendCommand,
  } = props;
  const { Button, IconButton, Input, Switch, Textarea } = components;
  const h = React.createElement;
  const selected = terminals.find((item) => item.id === selectedId);
  const hostName = (id) => hostChoices.find((host) => host.hostId === id)?.title ?? t.disconnectedHost;
  const visible = commands.filter((item) =>
    (item.hostId === null || item.hostId === selected?.hostId) &&
    [item.name, item.description].join(" ").toLocaleLowerCase().includes(query.trim().toLocaleLowerCase()),
  );
  const inputId = React.useId();
  const followId = React.useId();
  const searchId = React.useId();
  const editorHeadingId = React.useId();
  const icon = (paths) => h(
    "svg",
    { width: 14, height: 14, viewBox: "0 0 24 24", fill: "none", stroke: "currentColor",
      strokeWidth: 1.6, strokeLinecap: "round", strokeLinejoin: "round", "aria-hidden": true },
    ...paths.map((d, key) => h("path", { d, key })),
  );

  return h(
    "main",
    { className: "qc", "aria-label": "Quick Commands" },
    h(
      "section",
      { className: "qc__target", "aria-label": t.target },
      h("label", { className: "qc__label", htmlFor: inputId }, t.target),
      h(
        "select",
        {
          id: inputId, className: "qc__select", value: selectedId,
          disabled: busy || terminals.length === 0 || followActive,
          "aria-busy": targetsLoading,
          onChange: (event) => {
            setSelectedId(event.target.value);
            setTargetError("");
          },
        },
        h("option", { value: "" }, targetsLoading && !terminals.length ? t.loading : t.chooseTarget),
        ...terminals.map((terminal) => h(
          "option",
          { key: terminal.id, value: terminal.id },
          [terminal.title, terminal.address, ...(terminal.isActive ? [t.active] : [])].join(" · "),
        )),
      ),
      h(
        "div",
        { className: "qc__follow" },
        h("label", { className: "qc__follow-label", htmlFor: followId }, t.followActive),
        h(Switch, {
          id: followId, className: "qc__switch", checked: followActive,
          onChange: (checked) => void setFollowActive(checked),
          label: t.followActive, disabled: busy,
        }),
      ),
      settingsError ? h("p", { className: "qc__alert", role: "alert" }, settingsError) : null,
      !targetsLoading && !terminals.length && !targetError
        ? h("p", { className: "qc__hint", role: "status" }, t.unavailable)
        : null,
      targetError ? h("p", { className: "qc__alert", role: "alert" }, targetError) : null,
    ),
    storageError ? h("p", { className: "qc__alert", role: "alert" }, storageError) : null,
    h(
      "div",
      { className: "qc__library-head" },
      h("h2", { className: "qc__section-title" }, t.commands),
      h(Button, {
        type: "button", size: "sm", variant: "ghost", className: "qc__button",
        onClick: () => startEditing(),
        disabled: loading || storageLocked || busy || commands.length >= MAX_COMMANDS,
      }, "+ " + t.addSuffix),
    ),
    h(Input, {
      id: searchId, className: "qc__search", type: "search", value: query,
      onChange: (event) => setQuery(event.target.value),
      placeholder: t.search, "aria-label": t.search,
    }),
    loading
      ? h("p", { className: "qc__empty", role: "status" }, t.loading)
      : visible.length === 0
        ? h("p", { className: "qc__empty" }, commands.length === 0 ? t.empty : t.noResults)
        : h(
            "div",
            { className: "qc__list", role: "list", "aria-label": t.commands },
            ...visible.map((item) => h(
              "article",
              { className: "qc__command", role: "listitem", key: item.id },
              h(
                "div",
                { className: "qc__command-top" },
                h(
                  "div",
                  { className: "qc__command-main" },
                  h("div", { className: "qc__name-line" },
                    h("h3", { className: "qc__command-name" }, item.name),
                    h("span", { className: "qc__scope-chip" }, item.hostId === null ? t.global : hostName(item.hostId)),
                  ),
                  item.description ? h("p", { className: "qc__command-description" }, item.description) : null,
                ),
                h(
                  "div",
                  { className: "qc__icon-actions" },
                  h(IconButton, {
                    type: "button", label: t.edit, variant: "ghost", size: "sm",
                    "aria-label": t.edit, className: "qc__icon-button",
                    onClick: () => startEditing(item), disabled: busy || storageLocked,
                  }, icon(["M14 5l5 5M4 20l4-1 12-12a2.1 2.1 0 0 0-5-5L3 14l-1 6z"])),
                  h(IconButton, {
                    type: "button", label: t.remove, variant: "ghost", size: "sm", danger: true,
                    "aria-label": t.remove, className: "qc__icon-button qc__icon-button--danger",
                    onClick: () => void removeCommand(item), disabled: busy || storageLocked,
                  }, icon(["M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13M10 10v7M14 10v7"])),
                ),
              ),
              h(
                "div",
                { className: "qc__command-actions" },
                h(Button, {
                  type: "button", size: "sm", variant: "ghost", className: "qc__button",
                  onClick: () => void sendCommand(item, "insert"), disabled: busy || loading || !selected,
                }, t.insert),
                h(Button, {
                  type: "button", size: "sm", variant: "secondary", className: "qc__button qc__button--outlined",
                  onClick: () => void sendCommand(item, "run"), disabled: busy || loading || !selected,
                }, t.run),
              ),
            )),
          ),
    formOpen ? h(
      "div",
      {
        className: "qc__modal-layer", role: "dialog", "aria-modal": "true",
        "aria-labelledby": editorHeadingId,
        onClick: (event) => { if (event.target === event.currentTarget) closeEditor(); },
        onKeyDown: (event) => { if (event.key === "Escape") closeEditor(); },
      },
      h(
        "form",
        { className: "qc__editor", onSubmit: (event) => void saveCommand(event) },
        h(
          "div", { className: "qc__editor-head" },
          h("h2", { id: editorHeadingId, className: "qc__section-title" }, editingId ? t.edit : t.add),
          h(IconButton, {
            type: "button", label: t.cancel, variant: "ghost", size: "sm", className: "qc__icon-button",
            "aria-label": t.cancel, onClick: closeEditor,
          }, "×"),
        ),
        h(
          "div", { className: "qc__field" },
          h("label", { htmlFor: "qc-command-name" }, t.name),
          h(Input, {
            id: "qc-command-name", autoFocus: true, maxLength: MAX_NAME_LENGTH, value: name,
            onChange: (event) => setName(event.target.value), placeholder: t.namePlaceholder, required: true,
          }),
        ),
        h(
          "div", { className: "qc__field" },
          h("label", { htmlFor: "qc-command-scope" }, t.scope),
          h(
            "select",
            { id: "qc-command-scope", className: "qc__select", value: scopeHostId ?? "",
              onChange: (event) => setScopeHostId(event.target.value || null) },
            h("option", { value: "" }, t.global),
            ...(hostChoices.some((host) => host.hostId === scopeHostId) || scopeHostId === null
              ? []
              : [h("option", { key: scopeHostId, value: scopeHostId }, hostName(scopeHostId))]),
            ...hostChoices.map((host) => h("option", { key: host.hostId, value: host.hostId }, host.title)),
          ),
        ),
        h(
          "div", { className: "qc__field" },
          h("label", { htmlFor: "qc-command-text" }, t.command),
          h(Textarea, {
            id: "qc-command-text", value: commandText, maxLength: MAX_COMMAND_LENGTH,
            onChange: (event) => setCommandText(event.target.value),
            placeholder: t.commandPlaceholder, required: true, rows: 4, spellCheck: false,
            autoComplete: "off", autoCapitalize: "off",
          }),
        ),
        h(
          "div", { className: "qc__field" },
          h("div", { className: "qc__field-heading" },
            h("label", { htmlFor: "qc-command-description" }, t.description),
            h("span", { className: "qc__optional" }, t.optional),
          ),
          h(Input, {
            id: "qc-command-description", maxLength: MAX_DESCRIPTION_LENGTH, value: description,
            onChange: (event) => setDescription(event.target.value), placeholder: t.descriptionPlaceholder,
          }),
        ),
        formError ? h("p", { className: "qc__alert", role: "alert" }, formError) : null,
        h(
          "div",
          { className: "qc__form-actions" },
          h(Button, {
            type: "button", size: "sm", variant: "ghost", className: "qc__button", disabled: busy,
            onClick: closeEditor,
          }, t.cancel),
          h(Button, {
            type: "submit", size: "sm", variant: "primary", className: "qc__button qc__button--primary",
            disabled: busy || storageLocked,
          }, busy ? t.saving : t.save),
        ),
      ),
    ) : null,
    notice ? h("p", { className: "qc__notice", role: "status" }, notice) : null,
  );
}
