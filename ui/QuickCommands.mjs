import { languageCode, translations } from "./translations.mjs";
import {
  FOLLOW_ACTIVE_KEY,
  MAX_COMMANDS,
  MAX_COMMAND_LENGTH,
  MAX_DESCRIPTION_LENGTH,
  MAX_NAME_LENGTH,
  STORAGE_KEY,
  followedTarget,
  isCommandList,
  migrateCommandList,
  readTargetSnapshot,
  terminalWriteData,
  uniqueId,
} from "./model.mjs";
import { renderQuickCommands } from "./render.mjs";

function sameTerminals(left, right) {
  return left.length === right.length && left.every((item, index) => {
    const next = right[index];
    return item.id === next.id && item.tabId === next.tabId && item.hostId === next.hostId &&
      item.title === next.title && item.address === next.address && item.isActive === next.isActive &&
      item.isCurrent === next.isCurrent;
  });
}

export function createQuickCommands(context) {
  const React = context.sdk.react;
  const components = context.sdk.components;
  const t = translations[languageCode()];

  function QuickCommands() {
    const [commands, setCommands] = React.useState([]);
    const [loading, setLoading] = React.useState(true);
    const [storageLocked, setStorageLocked] = React.useState(true);
    const [storageError, setStorageError] = React.useState("");
    const [terminals, setTerminals] = React.useState([]);
    const [targetsLoading, setTargetsLoading] = React.useState(true);
    const [targetError, setTargetError] = React.useState("");
    const [targetLoadError, setTargetLoadError] = React.useState("");
    const [selectedId, setSelectedId] = React.useState("");
    const [query, setQuery] = React.useState("");
    const [editingId, setEditingId] = React.useState(null);
    const [formOpen, setFormOpen] = React.useState(false);
    const [name, setName] = React.useState("");
    const [commandText, setCommandText] = React.useState("");
    const [description, setDescription] = React.useState("");
    const [scopeHostId, setScopeHostId] = React.useState(null);
    const [formError, setFormError] = React.useState("");
    const [notice, setNotice] = React.useState("");
    const [busy, setBusy] = React.useState(false);
    const [followActive, setFollowActive] = React.useState(false);
    const [settingsError, setSettingsError] = React.useState("");
    const request = React.useRef(0);
    const selectionEstablished = React.useRef(false);
    const sending = React.useRef(false);
    const targetSnapshotLoaded = React.useRef(false);
    const followActiveRef = React.useRef(false);
    const followSave = React.useRef(0);
    const terminalsRef = React.useRef([]);
    const refreshRef = React.useRef(null);

    React.useEffect(() => {
      terminalsRef.current = terminals;
    }, [terminals]);

    React.useEffect(() => {
      let current = true;
      context.resources
        .run(
          (signal) =>
            context.api.call("storage.get", { key: STORAGE_KEY }, { signal, timeoutMs: 10000 }),
          { signal: context.signal, timeoutMs: 12000 },
        )
        .then((saved) => {
          if (!current) return;
          if (saved === null) {
            setCommands([]);
            setStorageLocked(false);
          } else if (isCommandList(saved)) {
            setCommands(migrateCommandList(saved));
            setStorageLocked(false);
          } else {
            setStorageError(t.invalidStorage);
          }
          setLoading(false);
        })
        .catch((error) => {
          if (!current || error?.name === "AbortError") return;
          setStorageError(error instanceof Error ? error.message : t.saveFailed);
          setLoading(false);
        });
      return () => {
        current = false;
      };
    }, []);

    React.useEffect(() => {
      let current = true;
      context.resources
        .run(
          (signal) =>
            context.api.call(
              "storage.get",
              { key: FOLLOW_ACTIVE_KEY },
              { signal, timeoutMs: 10000 },
            ),
          { signal: context.signal, timeoutMs: 12000 },
        )
        .then((saved) => {
          if (!current || saved !== true || followSave.current !== 0) return;
          followActiveRef.current = true;
          setFollowActive(true);
          selectionEstablished.current = true;
          const active = followedTarget(terminalsRef.current);
          if (active) setSelectedId(active.id);
        })
        .catch(() => {
          // Keep following off when the saved preference cannot be read.
        });
      return () => {
        current = false;
      };
    }, []);

    const refreshTargets = React.useCallback(async (signal) => {
      if (sending.current || signal.aborted || context.signal.aborted) return;
      const operation = ++request.current;
      if (!targetSnapshotLoaded.current) setTargetsLoading(true);
      try {
        const next = await context.resources.run(
          (signal) => readTargetSnapshot(context.api, signal),
          {
            signal,
            timeoutMs: 12000,
          },
        );
        if (operation !== request.current || signal.aborted || context.signal.aborted) return;
        targetSnapshotLoaded.current = true;
        setTerminals((current) => sameTerminals(current, next) ? current : next);
        setTargetLoadError("");
        const follow = followActiveRef.current;
        const followed = follow ? followedTarget(next) : null;
        const initialActive = !follow && !selectionEstablished.current ? followedTarget(next) : null;
        if (followed || initialActive) selectionEstablished.current = true;
        setSelectedId((current) => {
          if (followed) return followed.id;
          if (next.some((item) => item.id === current)) return current;
          return initialActive?.id ?? "";
        });
      } catch (error) {
        if (operation === request.current && !signal.aborted && !context.signal.aborted && error?.name !== "AbortError") {
          if (!targetSnapshotLoaded.current) {
            setTerminals([]);
            setSelectedId("");
            targetSnapshotLoaded.current = true;
          }
          setTargetLoadError(error instanceof Error ? error.message : t.unavailable);
        }
      } finally {
        if (operation === request.current && !signal.aborted && !context.signal.aborted) {
          setTargetsLoading(false);
        }
      }
    }, []);

    React.useEffect(() => {
      const controller = new AbortController();
      let pending = false;
      let interval;
      const refresh = async () => {
        if (pending || controller.signal.aborted) return;
        pending = true;
        try {
          await refreshTargets(controller.signal);
        } finally {
          pending = false;
        }
      };
      const onVisible = () => {
        if (document.visibilityState === "visible") void refresh();
      };
      const stop = () => {
        controller.abort();
        if (refreshRef.current === refresh) refreshRef.current = null;
        globalThis.clearInterval(interval);
        globalThis.window?.removeEventListener("focus", refresh);
        globalThis.document?.removeEventListener("visibilitychange", onVisible);
      };
      if (context.signal.aborted) return;
      refreshRef.current = refresh;
      context.signal.addEventListener("abort", stop, { once: true });
      interval = globalThis.setInterval(() => void refresh(), 2000);
      globalThis.window?.addEventListener("focus", refresh);
      globalThis.document?.addEventListener("visibilitychange", onVisible);
      void refresh();
      return () => {
        stop();
        context.signal.removeEventListener("abort", stop);
      };
    }, [refreshTargets]);

    function selectTarget(id) {
      selectionEstablished.current = true;
      setSelectedId(id);
      setTargetError("");
    }

    async function changeFollowActive(next) {
      if (busy || followActiveRef.current === next) return;
      const operation = ++followSave.current;
      followActiveRef.current = next;
      setFollowActive(next);
      setTargetError("");
      setSettingsError("");
      selectionEstablished.current = true;
      if (next) {
        const active = followedTarget(terminalsRef.current);
        if (active) setSelectedId(active.id);
        void refreshRef.current?.();
      }
      try {
        await context.resources.run(
          (signal) =>
            context.api.call(
              "storage.set",
              { key: FOLLOW_ACTIVE_KEY, value: next },
              { signal, timeoutMs: 10000 },
            ),
          { signal: context.signal, timeoutMs: 12000 },
        );
      } catch (error) {
        if (operation !== followSave.current) return;
        followActiveRef.current = !next;
        setFollowActive(!next);
        setSettingsError(error instanceof Error ? error.message : t.settingSaveFailed);
      }
    }

    async function persist(next, message) {
      if (storageLocked) return false;
      if (!isCommandList(next)) {
        setFormError(t.tooLong);
        return false;
      }
      setBusy(true);
      setFormError("");
      try {
        await context.resources.run(
          (signal) =>
            context.api.call(
              "storage.set",
              { key: STORAGE_KEY, value: next },
              { signal, timeoutMs: 10000 },
            ),
          { signal: context.signal, timeoutMs: 12000 },
        );
        setCommands(next);
        setStorageError("");
        setNotice(message);
        return true;
      } catch (error) {
        const message = error instanceof Error ? error.message : t.saveFailed;
        setFormError(message);
        setStorageError(message);
        return false;
      } finally {
        setBusy(false);
      }
    }

    function startEditing(item = null) {
      setFormOpen(true);
      setEditingId(item?.id ?? null);
      setName(item?.name ?? "");
      setCommandText(item?.command ?? "");
      setDescription(item?.description ?? "");
      setScopeHostId(item ? item.hostId : (terminals.find((terminal) => terminal.id === selectedId)?.hostId ?? null));
      setFormError("");
      setNotice("");
    }

    function closeEditor() {
      setFormOpen(false);
      setEditingId(null);
      setName("");
      setCommandText("");
      setDescription("");
      setScopeHostId(null);
      setFormError("");
    }

    async function saveCommand(event) {
      event.preventDefault();
      const cleanName = name.trim();
      if (!cleanName) return setFormError(t.noName);
      if (!commandText.trim()) return setFormError(t.noCommand);
      if (cleanName.includes("\0") || commandText.includes("\0") || description.includes("\0")) {
        return setFormError(t.invalidText);
      }
      if (
        cleanName.length > MAX_NAME_LENGTH ||
        commandText.length > MAX_COMMAND_LENGTH ||
        description.length > MAX_DESCRIPTION_LENGTH
      ) {
        return setFormError(t.tooLong);
      }
      if (!editingId && commands.length >= MAX_COMMANDS) return setFormError(t.tooMany);
      if (
        commands.some(
          (item) =>
            item.id !== editingId &&
            item.hostId === scopeHostId &&
            item.name.localeCompare(cleanName, undefined, { sensitivity: "accent" }) === 0,
        )
      ) {
        return setFormError(t.duplicate);
      }
      const item = {
        id: editingId ?? uniqueId(),
        name: cleanName,
        command: commandText,
        description: description.trim(),
        hostId: scopeHostId,
      };
      const next = editingId
        ? commands.map((existing) => (existing.id === editingId ? item : existing))
        : [...commands, item];
      if (await persist(next, t.saved)) {
        closeEditor();
      }
    }

    async function removeCommand(item) {
      if (busy || storageLocked) return;
      setBusy(true);
      const confirmed = await context.resources
        .run(
          (signal) =>
            context.api.call(
              "ui.confirm",
              { message: `${t.deleteConfirm}\n\n${item.name}` },
              { signal, timeoutMs: 55000 },
            ),
          { signal: context.signal, timeoutMs: 57000 },
        )
        .catch(() => false);
      setBusy(false);
      if (!confirmed) return;
      const next = commands.filter((existing) => existing.id !== item.id);
      await persist(next, t.deleted);
    }

    async function sendCommand(item, action) {
      if (busy) return;
      setNotice("");
      setTargetError("");
      const selected = terminals.find((terminal) => terminal.id === selectedId);
      if (!selected) {
        setTargetError(t.unavailable);
        return;
      }
      setBusy(true);
      sending.current = true;
      ++request.current;
      setTargetsLoading(false);
      setTargetError("");
      try {
        const latest = await context.resources.run(
          (signal) => readTargetSnapshot(context.api, signal),
          {
            signal: context.signal,
            timeoutMs: 12000,
          },
        );
        const follow = followActiveRef.current;
        const followed = follow ? followedTarget(latest) : null;
        if (followed && (followed.id !== selected.id || followed.tabId !== selected.tabId)) {
          setTerminals(latest);
          selectionEstablished.current = true;
          setSelectedId(followed.id);
          setTargetError(t.followChanged);
          return;
        }
        const currentTarget = latest.find((terminal) => terminal.id === selected.id);
        if (!currentTarget || currentTarget.tabId !== selected.tabId) {
          setTerminals(latest);
          setSelectedId("");
          setTargetError(t.targetChanged);
          return;
        }
        const sending = terminalWriteData(action, item.command);
        await context.resources.run(
          (signal) =>
            context.api.call(
              "terminal.write",
              { sessionId: currentTarget.id, data: sending },
              { signal, timeoutMs: 10000 },
            ),
          { signal: context.signal, timeoutMs: 12000 },
        );
        setTerminals(latest);
        setTargetLoadError("");
        setNotice(action === "run" ? t.ran : t.inserted);
      } catch (error) {
        setTargetError(error instanceof Error ? error.message : t.targetChanged);
      } finally {
        sending.current = false;
        setBusy(false);
      }
    }

    return renderQuickCommands({
      React,
      components,
      t,
      commands,
      loading,
      storageLocked,
      storageError,
      terminals,
      targetsLoading,
      targetError: targetError || targetLoadError,
      selectedId,
      query,
      editingId,
      formOpen,
      name,
      commandText,
      description,
      scopeHostId,
      formError,
      notice,
      busy,
      followActive,
      settingsError,
      setSelectedId: selectTarget,
      setTargetError,
      setFollowActive: changeFollowActive,
      setQuery,
      setName,
      setCommandText,
      setDescription,
      setScopeHostId,
      hostChoices: [...new Map(terminals.map((terminal) => [terminal.hostId, terminal])).values()],
      setNotice,
      startEditing,
      closeEditor,
      saveCommand,
      removeCommand,
      sendCommand,
    });
  }

  return QuickCommands;
}
