import assert from "node:assert/strict";
import test from "node:test";
import { JSDOM } from "jsdom";
import { createQuickCommands } from "../ui/QuickCommands.mjs";

const sessions = [
  {
    id: "ssh-a",
    hostId: "host-a",
    title: "QA shell",
    address: "qa.example.test",
    cols: 100,
    rows: 30,
    connectedAt: 1,
  },
  {
    id: "ssh-b",
    hostId: "host-b",
    title: "Prod shell",
    address: "prod.example.test",
    cols: 100,
    rows: 30,
    connectedAt: 2,
  },
];

function workspace(tabIds = ["ssh-a", "ssh-b"], activeId = "ssh-b") {
  return {
    tabs: tabIds.map((id) => ({
      id: `terminal:${id}`,
      kind: "terminal",
      title: id === "ssh-a" ? "QA" : "Production",
      hostId: id === "ssh-a" ? "host-a" : "host-b",
      pinned: false,
    })),
    panes: [{ id: "pane-1", tabIds: tabIds.map((id) => `terminal:${id}`), activeId: `terminal:${activeId}` }],
    activeId: `terminal:${activeId}`,
    activePaneId: "pane-1",
    layout: { kind: "pane", paneId: "pane-1" },
  };
}

function hostComponents(React) {
  function Button({ children, ...props }) {
    const attributes = { ...props };
    delete attributes.size;
    delete attributes.variant;
    return React.createElement("button", attributes, children);
  }
  function IconButton({ children, label, ...props }) {
    const attributes = { ...props };
    delete attributes.size;
    delete attributes.danger;
    return React.createElement("button", { ...attributes, "aria-label": label }, children);
  }
  function Field({ children, label, htmlFor }) {
    return React.createElement("div", null, React.createElement("label", { htmlFor }, label), children);
  }
  function EmptyState({ title, body }) {
    return React.createElement("div", null, title, body ? React.createElement("p", null, body) : null);
  }
  function Switch({ checked, onChange, label, className, ...props }) {
    return React.createElement(
      "button",
      {
        ...props,
        type: "button",
        role: "switch",
        "aria-checked": checked,
        "aria-label": label,
        className: ["td-switch", checked && "is-on", className].filter(Boolean).join(" "),
        onClick: () => onChange(!checked),
      },
      React.createElement("span", { className: "td-switch__thumb", "aria-hidden": true }),
    );
  }
  return { Button, IconButton, Field, EmptyState, Input: "input", Textarea: "textarea", Switch };
}

async function mountPlugin(storage, onCall = () => {}, initialWorkspace = workspace()) {
  const dom = new JSDOM("<!doctype html><html><body><div id='root'></div></body></html>", {
    url: "http://localhost",
  });
  const { window } = dom;
  const globalKeys = ["window", "document", "navigator", "HTMLElement", "MouseEvent", "Event"];
  const previousGlobals = new Map(globalKeys.map((key) => [key, Object.getOwnPropertyDescriptor(globalThis, key)]));
  for (const key of globalKeys) {
    Object.defineProperty(globalThis, key, {
      configurable: true,
      value:
        key === "window" || key === "document"
          ? window[key]
          : key === "navigator"
            ? window.navigator
            : window[key],
    });
  }
  const priorActEnvironment = Object.getOwnPropertyDescriptor(globalThis, "IS_REACT_ACT_ENVIRONMENT");
  globalThis.IS_REACT_ACT_ENVIRONMENT = true;
  window.HTMLElement.prototype.scrollIntoView = () => {};

  // ReactDOM must load after the DOM globals so it selects the standard input-event path.
  const React = (await import("react")).default;
  const { act } = await import("react");
  const { createRoot } = await import("react-dom/client");
  const calls = [];
  let currentWorkspace = initialWorkspace;
  let currentSessions = sessions;
  const lifecycle = new window.AbortController();
  const context = {
    signal: lifecycle.signal,
    sdk: { react: React, components: hostComponents(React) },
    views: { register() {} },
    resources: { run: (work) => work(new window.AbortController().signal) },
    api: {
      async call(method, params) {
        calls.push({ method, params });
        await onCall(method, params, { setWorkspace: (next) => (currentWorkspace = next) });
        if (method === "storage.get") {
          if (params.key === "commands.v1") return storage.value;
          return storage.settings?.get(params.key) ?? null;
        }
        if (method === "storage.set") {
          if (params.key === "commands.v1") storage.value = params.value;
          else (storage.settings ??= new Map()).set(params.key, params.value);
          return null;
        }
        if (method === "workspace.snapshot") return currentWorkspace;
        if (method === "sessions.list") return currentSessions;
        if (method === "ui.confirm") return true;
        if (method === "terminal.write") return null;
        throw new Error(`Unexpected API call ${method}`);
      },
    },
  };
  const root = createRoot(window.document.querySelector("#root"));
  await act(async () => {
    root.render(React.createElement(createQuickCommands(context)));
    await new Promise((resolve) => window.setTimeout(resolve, 0));
  });

  const container = window.document.querySelector("#root");
  return {
    act,
    calls,
    container,
    window,
    setWorkspace: (next) => (currentWorkspace = next),
    setSessions: (next) => (currentSessions = next),
    abort: () => lifecycle.abort(),
    async focus() {
      await act(async () => {
        window.dispatchEvent(new window.Event("focus"));
        await new Promise((resolve) => window.setTimeout(resolve, 0));
      });
    },
    async click(label) {
      const button = [...container.querySelectorAll("button")].find(
        (candidate) => candidate.textContent.trim() === label || candidate.getAttribute("aria-label") === label,
      );
      assert.ok(button, `Expected a button labelled ${label}`);
      await act(async () => {
        button.dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
        await new Promise((resolve) => window.setTimeout(resolve, 0));
      });
    },
    async changeValue(selector, value) {
      const element = container.querySelector(selector);
      assert.ok(element, `Expected an element matching ${selector}`);
      const prototype = element instanceof window.HTMLTextAreaElement
        ? window.HTMLTextAreaElement.prototype
        : window.HTMLInputElement.prototype;
      Object.getOwnPropertyDescriptor(prototype, "value").set.call(element, value);
      await act(async () => {
        element.dispatchEvent(new window.Event("input", { bubbles: true }));
      });
    },
    async chooseScope(value) {
      const target = container.querySelector("#qc-command-scope");
      assert.ok(target, "Expected command scope selector");
      target.value = value;
      await act(async () => target.dispatchEvent(new window.Event("change", { bubbles: true })));
    },
    async chooseTarget(value) {
      const target = container.querySelector("select");
      target.value = value;
      await act(async () => {
        target.dispatchEvent(new window.Event("change", { bubbles: true }));
      });
    },
    async toggleFollow() {
      const control = container.querySelector("[role=switch]");
      assert.ok(control, "Expected the follow active session switch");
      await act(async () => {
        control.dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
        await new Promise((resolve) => window.setTimeout(resolve, 0));
      });
    },
    followSwitch() {
      return container.querySelector("[role=switch]");
    },
    async cleanup() {
      await act(async () => root.unmount());
      window.close();
      for (const [key, descriptor] of previousGlobals) {
        if (descriptor) Object.defineProperty(globalThis, key, descriptor);
        else delete globalThis[key];
      }
      if (priorActEnvironment) {
        Object.defineProperty(globalThis, "IS_REACT_ACT_ENVIRONMENT", priorActEnvironment);
      } else {
        delete globalThis.IS_REACT_ACT_ENVIRONMENT;
      }
    },
  };
}

test("persists and edits named commands and sends one-click actions to the selected terminal", async () => {
  const storage = { value: null };
  let mounted = await mountPlugin(storage);
  try {
    const { container } = mounted;
    assert.equal(container.querySelector("select").value, "ssh-b", "the active terminal is selected initially");

    await mounted.click("+ Add command");
    assert.equal(mounted.container.querySelector("[role=dialog]") !== null, true);
    await mounted.changeValue("#qc-command-name", "Check disk");
    await mounted.changeValue("#qc-command-text", "df -h");
    await mounted.click("Save command");
    assert.deepEqual(storage.value, [
      { id: storage.value[0].id, name: "Check disk", command: "df -h", description: "", hostId: "host-b" },
    ]);

    await mounted.cleanup();
    mounted = await mountPlugin(storage);
    const { calls } = mounted;
    assert.match(mounted.container.textContent, /Check disk/, "saved commands are restored after a runtime restart");
    assert.doesNotMatch(mounted.container.innerHTML, /df -h/, "command text stays out of the list DOM");
    await mounted.click("Edit");
    assert.equal(mounted.container.querySelector("#qc-command-text").value, "df -h");
    await mounted.changeValue("#qc-command-name", "Disk usage");
    await mounted.changeValue("#qc-command-text", "df -h --human-readable");
    await mounted.chooseScope("");
    await mounted.click("Save command");
    assert.equal(storage.value[0].name, "Disk usage");
    assert.equal(storage.value[0].command, "df -h --human-readable");
    assert.equal(storage.value[0].hostId, null);

    await mounted.chooseTarget("ssh-a");
    await mounted.click("Insert");
    assert.equal(calls.some((call) => call.method === "ui.confirm"), false);
    assert.deepEqual(calls.find((call) => call.method === "terminal.write").params, {
      sessionId: "ssh-a",
      data: "df -h --human-readable",
    });

    await mounted.click("Run");
    const writes = calls.filter((call) => call.method === "terminal.write");
    assert.deepEqual(writes[1].params, {
      sessionId: "ssh-a",
      data: "df -h --human-readable\r",
    });
    assert.equal(calls.some((call) => call.method === "ui.confirm"), false);
  } finally {
    await mounted.cleanup();
  }
});
test("cancels a write when its selected terminal disappears before sending", async () => {
  const storage = {
    value: [{ id: "disk", name: "Check disk", command: "df -h", description: "" }],
  };
  let snapshots = 0;
  const mounted = await mountPlugin(storage, async (method, _params, control) => {
    if (method === "workspace.snapshot" && ++snapshots > 1) {
      control.setWorkspace(workspace(["ssh-b"], "ssh-b"));
    }
  });
  try {
    await mounted.chooseTarget("ssh-a");
    await mounted.click("Insert");
    assert.equal(mounted.calls.some((call) => call.method === "terminal.write"), false);
    assert.match(mounted.container.textContent, /selected SSH terminal changed/i);
    assert.equal(mounted.container.querySelector("select").value, "");
  } finally {
    await mounted.cleanup();
  }
});

test("automatically discovers terminals opened after the sidebar and stops polling on abort", async (t) => {
  t.mock.timers.enable({ apis: ["setInterval"] });
  const mounted = await mountPlugin({ value: [] }, undefined, workspace([], ""));
  try {
    assert.equal(mounted.container.querySelector("select").disabled, true);
    mounted.setWorkspace(workspace());
    await mounted.act(async () => t.mock.timers.tick(2000));
    assert.equal(mounted.container.querySelector("select").value, "ssh-b");
    assert.equal(mounted.container.querySelectorAll("select option").length, 3);
    assert.equal(mounted.container.querySelector("select").disabled, false);

    await mounted.act(async () => mounted.abort());
    const calls = mounted.calls.length;
    await mounted.act(async () => t.mock.timers.tick(6000));
    await mounted.focus();
    assert.equal(mounted.calls.length, calls, "abort removes the timer and focus listener");
  } finally {
    await mounted.cleanup();
  }
});

test("refreshes on focus while preserving choices and never retargets a closed terminal", async () => {
  const mounted = await mountPlugin({ value: [] });
  try {
    await mounted.chooseTarget("ssh-a");
    await mounted.focus();
    assert.equal(mounted.container.querySelector("select").value, "ssh-a");

    mounted.setWorkspace(workspace(["ssh-b"], "ssh-b"));
    await mounted.focus();
    assert.equal(mounted.container.querySelector("select").value, "");
    await mounted.focus();
    assert.equal(mounted.container.querySelector("select").value, "", "later refreshes cannot switch to ssh-b");

    await mounted.chooseTarget("ssh-b");
    mounted.setSessions([]);
    await mounted.focus();
    assert.equal(mounted.container.querySelectorAll("select option").length, 1);
    assert.equal(mounted.container.querySelector("select").value, "");
  } finally {
    await mounted.cleanup();
  }
});

test("follows the active session when enabled and remembers the preference", async () => {
  const storage = { value: [] };
  let mounted = await mountPlugin(storage);
  try {
    const { container } = mounted;
    assert.equal(mounted.followSwitch().getAttribute("aria-checked"), "false");
    assert.equal(mounted.followSwitch().getAttribute("aria-label"), "Follow active session");
    assert.equal(container.querySelector("select").value, "ssh-b", "the active terminal is selected initially");
    assert.equal(container.querySelector("select").disabled, false);

    await mounted.chooseTarget("ssh-a");
    await mounted.focus();
    assert.equal(container.querySelector("select").value, "ssh-a", "manual selection is preserved while follow is off");

    const snapshots = mounted.calls.filter((call) => call.method === "workspace.snapshot").length;
    await mounted.toggleFollow();
    assert.equal(mounted.followSwitch().getAttribute("aria-checked"), "true");
    assert.ok(
      mounted.calls.filter((call) => call.method === "workspace.snapshot").length > snapshots,
      "enabling follow refreshes the active session immediately",
    );
    assert.equal(container.querySelector("select").value, "ssh-b", "enabling follow selects the active terminal");
    assert.equal(container.querySelector("select").disabled, true, "manual choice is locked while following");
    assert.equal(storage.settings.get("target.follow-active.v1"), true);

    mounted.setWorkspace(workspace(["ssh-a", "ssh-b"], "ssh-a"));
    await mounted.focus();
    assert.equal(container.querySelector("select").value, "ssh-a", "follows a newly active session");

    const editing = workspace(["ssh-a", "ssh-b"], "ssh-a");
    editing.tabs.push({ id: "editor:notes", kind: "editor", title: "Notes", hostId: null, pinned: false });
    editing.panes[0].tabIds.push("editor:notes");
    editing.panes[0].activeId = "editor:notes";
    editing.activeId = "editor:notes";
    mounted.setWorkspace(editing);
    await mounted.focus();
    assert.equal(
      container.querySelector("select").value,
      "ssh-a",
      "keeps the last followed terminal while no SSH terminal is active",
    );

    mounted.setWorkspace(workspace(["ssh-a", "ssh-b"], "ssh-b"));
    await mounted.focus();
    assert.equal(container.querySelector("select").value, "ssh-b");

    await mounted.cleanup();
    mounted = null;
    mounted = await mountPlugin(storage, undefined, workspace(["ssh-a", "ssh-b"], "ssh-a"));
    assert.equal(mounted.followSwitch().getAttribute("aria-checked"), "true", "the preference is restored");
    assert.equal(mounted.container.querySelector("select").value, "ssh-a");
    assert.equal(mounted.container.querySelector("select").disabled, true);

    await mounted.toggleFollow();
    assert.equal(mounted.followSwitch().getAttribute("aria-checked"), "false");
    assert.equal(mounted.container.querySelector("select").disabled, false);
    assert.equal(storage.settings.get("target.follow-active.v1"), false);
    await mounted.chooseTarget("ssh-b");
    mounted.setWorkspace(workspace(["ssh-a", "ssh-b"], "ssh-a"));
    await mounted.focus();
    assert.equal(mounted.container.querySelector("select").value, "ssh-b", "turning follow off keeps the chosen target");
  } finally {
    await mounted?.cleanup();
  }
});

test("cancels a send when the active session changes before sending while following", async () => {
  const storage = {
    value: [{ id: "disk", name: "Check disk", command: "df -h", description: "", hostId: null }],
    settings: new Map([["target.follow-active.v1", true]]),
  };
  const mounted = await mountPlugin(storage);
  try {
    assert.equal(mounted.container.querySelector("select").value, "ssh-b");
    mounted.setWorkspace(workspace(["ssh-a", "ssh-b"], "ssh-a"));
    await mounted.click("Run");
    assert.equal(mounted.calls.some((call) => call.method === "terminal.write"), false);
    assert.equal(mounted.container.querySelector("select").value, "ssh-a");
    assert.match(mounted.container.textContent, /active session changed before sending/i);

    await mounted.click("Run");
    const writes = mounted.calls.filter((call) => call.method === "terminal.write");
    assert.equal(writes.length, 1);
    assert.deepEqual(writes[0].params, { sessionId: "ssh-a", data: "df -h\r" });
  } finally {
    await mounted.cleanup();
  }
});

test("reverts the follow switch and reports an error when the preference cannot be saved", async () => {
  const mounted = await mountPlugin({ value: [] }, async (method, params) => {
    if (method === "storage.set" && params.key === "target.follow-active.v1") {
      throw new Error("Storage is read-only");
    }
  });
  try {
    await mounted.toggleFollow();
    assert.equal(mounted.followSwitch().getAttribute("aria-checked"), "false");
    assert.match(mounted.container.textContent, /Storage is read-only/);
    assert.equal(mounted.container.querySelector("select").disabled, false);
  } finally {
    await mounted.cleanup();
  }
});

test("keeps the selector usable and avoids overlapping background refreshes", async (t) => {
  t.mock.timers.enable({ apis: ["setInterval"] });
  let release;
  let blockRefresh = false;
  const mounted = await mountPlugin({ value: [] }, async (method) => {
    if (method === "workspace.snapshot" && blockRefresh) {
      await new Promise((resolve) => (release = resolve));
    }
  });
  try {
    blockRefresh = true;
    await mounted.focus();
    assert.equal(mounted.container.querySelector("select").disabled, false);
    assert.equal(mounted.container.querySelector("select").getAttribute("aria-busy"), "false", "background refreshes do not switch the selector into loading state");
    const snapshots = () => mounted.calls.filter((call) => call.method === "workspace.snapshot").length;
    assert.equal(snapshots(), 2);
    await mounted.focus();
    await mounted.act(async () => t.mock.timers.tick(6000));
    assert.equal(snapshots(), 2);
    await mounted.act(async () => release());
    assert.equal(mounted.container.querySelector("select").getAttribute("aria-busy"), "false");
  } finally {
    release?.();
    await mounted.cleanup();
  }
});

test("automatically recovers from an initial target read failure", async (t) => {
  t.mock.timers.enable({ apis: ["setInterval"] });
  let fail = true;
  const mounted = await mountPlugin({ value: [] }, async (method) => {
    if (method === "workspace.snapshot" && fail) throw new Error("Temporary workspace failure");
  });
  try {
    assert.match(mounted.container.textContent, /Temporary workspace failure/);
    fail = false;
    await mounted.act(async () => t.mock.timers.tick(2000));
    assert.equal(mounted.container.querySelector("select").value, "ssh-b");
    assert.doesNotMatch(mounted.container.textContent, /Temporary workspace failure/);
  } finally {
    await mounted.cleanup();
  }
});

test("keeps command bodies out of lists, searches and deletion confirmations", async () => {
  const secret = "TOKEN=example-test-secret deploy --private-key=/example/key";
  const mounted = await mountPlugin({ value: [
    { id: "deploy", name: "Deploy service", command: secret, description: "Release the application" },
  ] });
  try {
    assert.doesNotMatch(mounted.container.innerHTML, /example-test-secret/);
    await mounted.changeValue("input[type=search]", "example-test-secret");
    assert.equal(mounted.container.querySelectorAll("[role=listitem]").length, 0);
    await mounted.changeValue("input[type=search]", "application");
    assert.equal(mounted.container.querySelectorAll("[role=listitem]").length, 1);
    await mounted.click("Edit");
    assert.equal(mounted.container.querySelector("textarea").value, secret);
    await mounted.click("Cancel");
    assert.doesNotMatch(mounted.container.innerHTML, /example-test-secret/);
    await mounted.click("Delete");
    const confirmation = mounted.calls.find((call) => call.method === "ui.confirm").params.message;
    assert.match(confirmation, /Deploy service/);
    assert.equal(confirmation.includes(secret), false);
  } finally {
    await mounted.cleanup();
  }
});

test("shows host-scoped commands only for their host and keeps global commands visible", async () => {
  const mounted = await mountPlugin({ value: [
    { id: "qa", name: "QA deploy", command: "deploy-qa", description: "", hostId: "host-a" },
    { id: "prod", name: "Production deploy", command: "deploy-prod", description: "", hostId: "host-b" },
    { id: "shared", name: "Check status", command: "status", description: "", hostId: null },
  ] });
  try {
    const names = () => [...mounted.container.querySelectorAll(".qc__command-name")].map((node) => node.textContent);
    assert.deepEqual(names(), ["Production deploy", "Check status"]);
    await mounted.chooseTarget("ssh-a");
    assert.deepEqual(names(), ["QA deploy", "Check status"]);
  } finally {
    await mounted.cleanup();
  }
});
