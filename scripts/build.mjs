import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { access, readFile, readdir } from 'node:fs/promises';
import { join } from 'node:path';

const manifest = JSON.parse(await readFile('tunnelde-plugin.json', 'utf8'));

async function checkModules(directory) {
  const entries = await readdir(directory, { withFileTypes: true });
  for (const entry of entries) {
    const path = join(directory, entry.name);
    if (entry.isDirectory()) await checkModules(path);
    else if (entry.isFile() && path.endsWith('.mjs'))
      execFileSync(process.execPath, ['--check', path], { stdio: 'inherit' });
  }
}

if ((manifest.runtime ?? 'node') === 'node') {
  assert.equal(manifest.main, 'dist/index.mjs');
  const { build } = await import('esbuild');
  await build({
    entryPoints: ['src/index.mjs'],
    outfile: 'dist/index.mjs',
    bundle: true,
    platform: 'node',
    format: 'esm',
    target: 'node22',
  });
} else if (manifest.runtime === 'frontend') {
  assert.equal(manifest.frontend?.entry, 'ui/index.mjs');
  await access(manifest.frontend.entry);
  await checkModules('ui');
} else if (manifest.runtime === 'declarative') {
  assert.equal(manifest.main, 'view.json');
  const view = JSON.parse(await readFile(manifest.main, 'utf8'));
  assert.ok(view.views?.main?.blocks?.length, 'The demo declarative view needs blocks');
} else if (manifest.runtime === 'theme') {
  assert.ok(manifest.themes?.length, 'The demo theme needs a theme definition');
} else {
  throw new Error(`Unsupported runtime: ${manifest.runtime}`);
}

console.log(`${manifest.id}: built ${manifest.runtime ?? 'node'} demo`);
