import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { spawnSync } from 'node:child_process';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

test('the selected runtime has a runnable or declarative demo', async () => {
  const manifest = JSON.parse(await readFile('tunnelde-plugin.json', 'utf8'));
  const runtime = manifest.runtime ?? 'node';

  if (runtime === 'node') {
    const lines = [
      { id: 1, method: 'initialize', params: { apiVersion: 1 } },
      { id: 2, method: 'command.run', params: { command: 'hello' } },
    ];
    const child = spawnSync(process.execPath, [resolve('dist/index.mjs')], {
      cwd: process.cwd(),
      encoding: 'utf8',
      input: lines.map((value) => JSON.stringify({ jsonrpc: '2.0', ...value })).join('\n') + '\n',
      timeout: 5000,
    });
    assert.equal(child.status, 0, child.stderr);
    const rows = child.stdout.trim().split('\n').map(JSON.parse);
    assert.equal(rows[0].result.ok, true);
    assert.equal(rows[1].result.text, 'Hello, Tunnelde!');
    return;
  }

  if (runtime === 'frontend') {
    assert.equal(manifest.frontend?.entry, 'ui/index.mjs');
    const module = await import(pathToFileURL(resolve(manifest.frontend.entry)).href);
    assert.equal(typeof module.activate, 'function');
    return;
  }

  if (runtime === 'declarative') {
    const view = JSON.parse(await readFile(manifest.main, 'utf8'));
    assert.ok(view.views?.main?.blocks?.length);
    return;
  }

  assert.equal(runtime, 'theme');
  assert.ok(manifest.themes?.length);
});
