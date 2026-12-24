import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { cp, mkdtemp, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { inspectArchive, verifyArchive } from '@tunnelde/plugin-sdk/tools';

const root = fileURLToPath(new URL('../', import.meta.url));
const identity = JSON.parse(await readFile(join(root, 'tunnelde-plugin.json'), 'utf8'));
if (identity.id !== 'example-plugin') {
  console.log('Template initialization acceptance skipped for an already initialized plugin.');
  process.exit(0);
}

const runtimes = ['node', 'frontend', 'theme', 'declarative'];
const temporary = await mkdtemp(join(tmpdir(), 'tunnelde-template-acceptance-'));
const npm = process.env.npm_execpath ? process.execPath : process.platform === 'win32' ? 'npm.cmd' : 'npm';
const npmPrefix = process.env.npm_execpath ? [process.env.npm_execpath] : [];
const run = (cwd, args) =>
  execFileSync(npm, [...npmPrefix, ...args], { cwd, stdio: 'inherit', timeout: 180000 });

try {
  for (const runtime of runtimes) {
    const source = join(temporary, runtime);
    const installed = join(temporary, `${runtime}-installed`);
    await cp(root, source, {
      recursive: true,
      filter: (path) =>
        !['.git', 'node_modules', 'artifacts', 'dist'].includes(
          path.slice(root.length).split(/[\\/]/)[0],
        ),
    });
    run(source, ['ci', '--ignore-scripts']);
    run(source, [
      'run',
      'init',
      '--',
      '--runtime',
      runtime,
      'template-acceptance',
      `Template ${runtime}`,
      'TunneldeDev',
      `template-${runtime}`,
    ]);
    const manifest = JSON.parse(await readFile(join(source, 'tunnelde-plugin.json')));
    assert.equal(manifest.id, 'template-acceptance');
    assert.equal(manifest.runtime, runtime);
    run(source, ['run', 'build']);
    run(source, ['run', 'verify']);
    run(source, ['run', 'package']);

    const artifact = join(source, 'artifacts', `template-acceptance-${manifest.version}.zip`);
    const bytes = await readFile(artifact);
    const entry = JSON.parse(await readFile(join(source, 'artifacts', 'marketplace.json')));
    verifyArchive(bytes, entry);
    const files = inspectArchive(bytes);
    assert.ok(files.has('tunnelde-plugin.json'));
    assert.ok(files.has('README.md'));
    if (runtime === 'node') assert.ok(files.has('dist/index.mjs'));
    if (runtime === 'frontend') assert.ok(files.has('ui/index.mjs'));
    if (runtime === 'declarative') assert.ok(files.has('view.json'));
    if (runtime === 'theme') assert.equal(files.has('dist/index.mjs'), false);

    const checksums = await readFile(join(source, 'artifacts', 'SHA256SUMS'), 'utf8');
    assert.equal(checksums, `${entry.sha256}  template-acceptance-${manifest.version}.zip\n`);
    run(source, ['run', 'package']);
    assert.ok(bytes.equals(await readFile(artifact)), `${runtime}: packaging must be reproducible`);

    if (runtime === 'node') {
      for (const [name, content] of files) {
        const target = join(installed, name);
        await mkdir(dirname(target), { recursive: true });
        await writeFile(target, content);
      }
      const requests = [
        { jsonrpc: '2.0', id: 1, method: 'initialize', params: { apiVersion: 1 } },
        { jsonrpc: '2.0', id: 2, method: 'command.run', params: { command: 'hello' } },
      ];
      const output = execFileSync(process.execPath, [resolve(installed, manifest.main)], {
        cwd: temporary,
        encoding: 'utf8',
        timeout: 10000,
        input: requests.map((request) => JSON.stringify(request)).join('\n') + '\n',
      });
      const responses = output.trim().split('\n').map((line) => JSON.parse(line));
      assert.equal(responses[0].result.ok, true);
      assert.equal(responses[1].result.text, 'Hello, Tunnelde!');
    }
    console.log(`Initialized, packaged and verified ${runtime} template.`);
  }
} finally {
  await rm(temporary, { recursive: true, force: true });
}
