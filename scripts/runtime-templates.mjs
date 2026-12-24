import assert from "node:assert/strict";

export const RUNTIMES = Object.freeze(["node", "frontend", "theme", "declarative"]);

const nodeSource = (name) => `import { createPlugin } from '@tunnelde/plugin-sdk/tunnelde-plugin.mjs';

createPlugin({
  render() {
    return {
      title: ${JSON.stringify(name)},
      blocks: [{ type: 'text', text: 'Hello from your independent Tunnelde plugin.' }],
    };
  },
  run(command) {
    if (command !== 'hello') throw new Error('Unknown command');
    return { text: 'Hello, Tunnelde!' };
  },
});
`;

const frontendSource = (name) => `export function activate(context) {
  const React = context.sdk.react;
  const { Button } = context.sdk.components;

  function View() {
    return React.createElement(
      'div',
      { style: { display: 'grid', gap: '12px', padding: '16px' } },
      React.createElement('strong', null, ${JSON.stringify(name)}),
      React.createElement('p', null, 'This is a trusted frontend plugin view.'),
      React.createElement(
        Button,
        {
          variant: 'primary',
          onClick: () =>
            void context.api.call('ui.showMessage', {
              message: 'Hello from the frontend plugin.',
              kind: 'success',
            }),
        },
        'Show greeting',
      ),
    );
  }

  context.views.register('main', View);
}
`;

const declarativeView = (name) => JSON.stringify(
  {
    views: {
      main: {
        title: name,
        blocks: [
          { type: "heading", text: name },
          { type: "text", text: "This view is rendered by Tunnelde from bounded JSON." },
        ],
      },
    },
  },
  null,
  2,
) + "\n";

export function runtimeTemplate(runtime, name) {
  assert.ok(RUNTIMES.includes(runtime), `Unknown runtime: ${runtime}`);

  if (runtime === "node") {
    return {
      manifest: {
        runtime: "node",
        main: "dist/index.mjs",
        permissions: [],
        engines: { node: ">=22" },
        commands: [{ id: "hello", title: "Say hello" }],
        views: [{ id: "main", title: name }],
      },
      files: new Map([["src/index.mjs", nodeSource(name)]]),
      packageFiles: ["dist", "LICENSE"],
      summary: "a Node plugin with a JSON-RPC command and view",
    };
  }

  if (runtime === "frontend") {
    return {
      manifest: {
        runtime: "frontend",
        frontend: { entry: "ui/index.mjs", sdk: "^0.1.0" },
        permissions: ["ui.trusted"],
        views: [{ id: "main", title: name, kind: "component", location: "sidebar" }],
      },
      files: new Map([["ui/index.mjs", frontendSource(name)]]),
      packageFiles: ["ui", "LICENSE"],
      summary: "a trusted frontend sidebar with a host-rendered button",
    };
  }

  if (runtime === "theme") {
    return {
      manifest: {
        runtime: "theme",
        permissions: [],
        tags: ["themes"],
        themes: [
          {
            id: "demo",
            name: `${name} Demo`,
            appearance: "dark",
            accent: "#5eead4",
            colors: {
              background: "#101820",
              sidebar: "#17202a",
              editor: "#0f1419",
              terminalBackground: "#0b0f14",
              terminalForeground: "#d7e3f4",
              terminalCursor: "#5eead4",
            },
          },
        ],
      },
      files: new Map(),
      packageFiles: ["LICENSE"],
      summary: "a no-runtime theme pack",
    };
  }

  return {
    manifest: {
      runtime: "declarative",
      main: "view.json",
      permissions: [],
      views: [{ id: "main", title: name, kind: "blocks", location: "sidebar" }],
    },
    files: new Map([["view.json", declarativeView(name)]]),
    packageFiles: ["view.json", "LICENSE"],
    summary: "a no-runtime JSON view rendered by Tunnelde",
  };
}
