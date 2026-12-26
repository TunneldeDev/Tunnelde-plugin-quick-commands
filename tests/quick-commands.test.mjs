import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { URL } from "node:url";
import {
  FOLLOW_ACTIVE_KEY,
  followedTarget,
  isCommandList,
  initializeFloatingPresentation,
  migrateCommandList,
  normalizeTerminalTabId,
  readTargetSnapshot,
  terminalWriteData,
  terminalTargets,
} from "../ui/index.mjs";

const command = {
  id: "disk-space",
  name: "Check disk space",
  command: "df -h",
  description: "Show mounted filesystem usage",
};

function session(id, title = id) {
  return {
    id,
    hostId: `host-${id}`,
    title,
    address: `${id}.example.test`,
    cols: 120,
    rows: 40,
    connectedAt: 1,
  };
}

test("validates bounded, unique and storage-sized persisted commands", () => {
  assert.equal(isCommandList([]), true);
  assert.equal(isCommandList([command]), true);
  assert.equal(isCommandList([{ ...command, id: "other" }]), true);
  assert.equal(isCommandList([{ ...command, id: "disk-space\0copy" }]), false);
  assert.equal(isCommandList([{ ...command, extra: "unrecognized" }]), false);
  assert.equal(isCommandList([{ ...command, command: " echo unsafe\0" }]), false);
  assert.equal(
    isCommandList([command, { ...command, id: "other", name: "CHECK DISK SPACE" }]),
    false,
  );
  assert.equal(
    isCommandList(Array.from({ length: 129 }, (_, index) => ({ ...command, id: `id-${index}` }))),
    false,
  );
  assert.equal(
    isCommandList(
      Array.from({ length: 32 }, (_, index) => ({
        ...command,
        id: `unicode-${index}`,
        name: `Unicode ${index}`,
        command: "界".repeat(8000),
      })),
    ),
    false,
  );
});

test("migrates saved commands to global scope and permits same names on separate hosts", () => {
  const legacy = [{ ...command }];
  assert.equal(isCommandList(legacy), true);
  assert.deepEqual(migrateCommandList(legacy), [{ ...command, hostId: null }]);
  const scoped = [
    { ...command, hostId: "host-a" },
    { ...command, id: "second", hostId: "host-b" },
    { ...command, id: "global", hostId: null, name: "Deploy" },
  ];
  assert.equal(isCommandList(scoped), true);
  assert.equal(isCommandList([{ ...command, hostId: "" }]), false);
  assert.equal(isCommandList([{ ...command, hostId: "host-a" }, { ...command, id: "duplicate", hostId: "host-a" }]), false);
});

test("normalizes only terminal tab identifiers", () => {
  assert.equal(normalizeTerminalTabId("terminal:ssh-1"), "ssh-1");
  assert.equal(normalizeTerminalTabId("terminal:"), null);
  assert.equal(normalizeTerminalTabId("sftp:ssh-1"), null);
  assert.equal(normalizeTerminalTabId(null), null);
});

test("keeps insert text separate from the Run Enter suffix", () => {
  assert.equal(terminalWriteData("insert", "echo ready"), "echo ready");
  assert.equal(terminalWriteData("run", "echo ready"), "echo ready\r");
  assert.throws(() => terminalWriteData("unknown", "echo ready"), /Unknown terminal action/);
});

test("lists only live SSH terminals and orders active targets first", () => {
  const workspace = {
    tabs: [
      { id: "terminal:second", kind: "terminal" },
      { id: "files:second", kind: "files" },
      { id: "terminal:missing", kind: "terminal" },
      { id: "terminal:first", kind: "terminal" },
      { id: "terminal:second", kind: "terminal" },
    ],
    panes: [{ id: "pane-1", tabIds: ["terminal:second"], activeId: "terminal:second" }],
    activeId: null,
    activePaneId: "pane-1",
    layout: { kind: "pane", paneId: "pane-1" },
  };

  assert.deepEqual(
    terminalTargets(workspace, [
      session("first", "First"),
      session("second", "Second"),
      session("unused"),
    ]),
    [
      {
        id: "second",
        tabId: "terminal:second",
        hostId: "host-second",
        title: "Second",
        address: "second.example.test",
        isActive: true,
        isCurrent: false,
      },
      {
        id: "first",
        tabId: "terminal:first",
        hostId: "host-first",
        title: "First",
        address: "first.example.test",
        isActive: false,
        isCurrent: false,
      },
    ],
  );
});

test("uses the global active tab when panes do not identify it", () => {
  const workspace = {
    tabs: [
      { id: "terminal:first", kind: "terminal" },
      { id: "terminal:second", kind: "terminal" },
    ],
    panes: [{ id: "pane-1", tabIds: ["terminal:first", "terminal:second"], activeId: null }],
    activeId: "terminal:second",
  };
  const targets = terminalTargets(workspace, [session("first"), session("second")]);
  assert.equal(targets.find((item) => item.id === "second")?.isActive, true);
  assert.equal(targets.find((item) => item.id === "first")?.isActive, false);
});

test("follows the focused pane's active terminal when several panes have active terminals", () => {
  const workspace = {
    tabs: [
      { id: "terminal:first", kind: "terminal" },
      { id: "terminal:second", kind: "terminal" },
    ],
    panes: [
      { id: "pane-1", tabIds: ["terminal:first"], activeId: "terminal:first" },
      { id: "pane-2", tabIds: ["terminal:second"], activeId: "terminal:second" },
    ],
    activeId: "terminal:second",
    activePaneId: "pane-2",
    layout: { kind: "pane", paneId: "pane-2" },
  };
  const targets = terminalTargets(workspace, [session("first"), session("second")]);
  assert.deepEqual(
    targets.map(({ id, isActive, isCurrent }) => ({ id, isActive, isCurrent })),
    [
      { id: "second", isActive: true, isCurrent: true },
      { id: "first", isActive: true, isCurrent: false },
    ],
  );
  assert.equal(followedTarget(targets)?.id, "second");

  const unfocusedTerminal = {
    ...workspace,
    tabs: [...workspace.tabs, { id: "editor:notes", kind: "editor" }],
    panes: [
      workspace.panes[0],
      { id: "pane-2", tabIds: ["terminal:second", "editor:notes"], activeId: "editor:notes" },
    ],
    activeId: "editor:notes",
  };
  const fallback = terminalTargets(unfocusedTerminal, [session("first"), session("second")]);
  assert.equal(fallback.some((item) => item.isCurrent), false);
  assert.equal(followedTarget(fallback)?.id, "first", "another pane's active terminal remains the target");
});

test("finds no followed target when no SSH terminal is active", () => {
  assert.equal(followedTarget([]), null);
  const workspace = {
    tabs: [
      { id: "terminal:first", kind: "terminal" },
      { id: "editor:notes", kind: "editor" },
    ],
    panes: [{ id: "pane-1", tabIds: ["terminal:first", "editor:notes"], activeId: "editor:notes" }],
    activeId: "editor:notes",
  };
  const targets = terminalTargets(workspace, [session("first")]);
  assert.equal(targets[0]?.isActive, false);
  assert.equal(targets[0]?.isCurrent, false);
  assert.equal(followedTarget(targets), null);
  assert.equal(FOLLOW_ACTIVE_KEY, "target.follow-active.v1");
});

test("rejects malformed host result shapes", () => {
  assert.throws(() => terminalTargets({ tabs: [], panes: [] }, null), /valid SSH session list/);
  assert.throws(() => terminalTargets({ tabs: [] }, []), /valid workspace snapshot/);
});

test("reads workspace and sessions together before deriving targets", async () => {
  const signal = { aborted: false };
  const calls = [];
  const targets = await readTargetSnapshot(
    {
      call(method, params, options) {
        calls.push({ method, params, signal: options.signal });
        return Promise.resolve(
          method === "workspace.snapshot"
            ? {
                tabs: [{ id: "terminal:ssh-1", kind: "terminal" }],
                panes: [{ activeId: "terminal:ssh-1" }],
                activeId: "terminal:ssh-1",
              }
            : [session("ssh-1", "Production")],
        );
      },
    },
    signal,
  );
  assert.deepEqual(calls.map(({ method }) => method).sort(), [
    "sessions.list",
    "workspace.snapshot",
  ]);
  assert.equal(
    calls.every(({ signal: callSignal }) => callSignal === signal),
    true,
  );
  assert.equal(targets[0]?.id, "ssh-1");
  assert.equal(targets[0]?.isActive, true);
});

test("ships an installable sidebar manifest with its entry assets", async () => {
  const manifest = JSON.parse(
    await readFile(new URL("../tunnelde-plugin.json", import.meta.url), "utf8"),
  );
  assert.equal(manifest.id, "quick-commands");
  assert.equal(manifest.runtime, "frontend");
  assert.equal(manifest.engines.tunnelde, ">=2.12.0");
  assert.equal(manifest.frontend.entry, "ui/index.mjs");
  assert.equal(manifest.views[0].location, "sidebar");
  assert.deepEqual(manifest.permissions, [
    "ui.trusted",
    "sessions.read",
    "workspace.read",
    "workspace.write",
    "ssh.exec",
  ]);
  assert.equal(manifest.views[0].icon, "terminal");
  assert.equal(manifest.views[0].allowFloating, true);
  await readFile(new URL("../ui/index.mjs", import.meta.url));
  await readFile(new URL("../ui/index.css", import.meta.url));
  await readFile(new URL("../ui/model.mjs", import.meta.url));
  await readFile(new URL("../ui/QuickCommands.mjs", import.meta.url));
  await readFile(new URL("../ui/render.mjs", import.meta.url));
  await readFile(new URL("../ui/translations.mjs", import.meta.url));
});

test("defaults the panel to a floating window once and leaves later user choices alone", async () => {
  const stored = new Map();
  const calls = [];
  const context = {
    pluginId: "quick-commands",
    signal: { aborted: false },
    resources: { run: (work) => work(context.signal) },
    api: {
      async call(method, params) {
        calls.push({ method, params });
        if (method === "storage.get") return stored.get(params.key) ?? null;
        if (method === "storage.set") stored.set(params.key, params.value);
        return null;
      },
    },
  };
  await initializeFloatingPresentation(context);
  await initializeFloatingPresentation(context);
  assert.equal(calls.filter((call) => call.method === "workspace.panels.setPresentation").length, 1);
  assert.deepEqual(calls.find((call) => call.method === "workspace.panels.setPresentation").params, {
    panelId: "plugin:quick-commands:main",
    presentation: "floating",
  });
});

test("retries the floating presentation until the host panel is mounted", async () => {
  const stored = new Map();
  const calls = [];
  let attempts = 0;
  const context = {
    pluginId: "quick-commands",
    signal: { aborted: false, addEventListener() {} },
    resources: { run: (work) => work(context.signal) },
    api: {
      async call(method, params) {
        calls.push({ method, params });
        if (method === "storage.get") return stored.get(params.key) ?? null;
        if (method === "workspace.panels.setPresentation" && ++attempts < 3) {
          throw new Error("panel is still mounting");
        }
        if (method === "storage.set") stored.set(params.key, params.value);
        return null;
      },
    },
  };
  await initializeFloatingPresentation(context);
  assert.equal(attempts, 3);
  assert.equal(stored.get("presentation.floating-default.v1"), true);
  assert.equal(calls.filter((call) => call.method === "workspace.panels.setPresentation").length, 3);
});
