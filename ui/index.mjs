import { createQuickCommands } from "./QuickCommands.mjs";
import {
  FOLLOW_ACTIVE_KEY,
  followedTarget,
  isCommandList,
  migrateCommandList,
  normalizeTerminalTabId,
  readTargetSnapshot,
  terminalTargets,
  terminalWriteData,
} from "./model.mjs";

export function activate(context) {
  context.views.register("main", createQuickCommands(context));
  void initializeFloatingPresentation(context);
}

const FLOATING_PRESENTATION_RETRIES = [0, 100, 300, 700];

function waitForPresentationRetry(signal, delay) {
  if (delay === 0) return Promise.resolve();
  return new Promise((resolve, reject) => {
    const finish = (callback) => {
      globalThis.clearTimeout(timer);
      signal.removeEventListener?.("abort", abort);
      callback();
    };
    const timer = globalThis.setTimeout(() => finish(resolve), delay);
    const abort = () => {
      const error = new Error("The floating presentation setup was cancelled.");
      error.name = "AbortError";
      finish(() => reject(error));
    };
    signal.addEventListener("abort", abort, { once: true });
  });
}

export async function initializeFloatingPresentation(context) {
  const key = "presentation.floating-default.v1";
  try {
    await context.resources.run(async (signal) => {
      const options = { signal, timeoutMs: 12000 };
      if (await context.api.call("storage.get", { key }, options)) return;
      let lastError;
      for (const delay of FLOATING_PRESENTATION_RETRIES) {
        await waitForPresentationRetry(signal, delay);
        try {
          await context.api.call(
            "workspace.panels.setPresentation",
            { panelId: `plugin:${context.pluginId}:main`, presentation: "floating" },
            options,
          );
          await context.api.call("storage.set", { key, value: true }, options);
          return;
        } catch (error) {
          lastError = error;
        }
      }
      throw lastError ?? new Error("The floating presentation could not be applied.");
    }, { signal: context.signal, timeoutMs: 30000 });
  } catch {
    // Older hosts can still use the plugin from its regular sidebar location.
  }
}

export {
  FOLLOW_ACTIVE_KEY,
  followedTarget,
  isCommandList,
  migrateCommandList,
  normalizeTerminalTabId,
  readTargetSnapshot,
  terminalTargets,
  terminalWriteData,
};
