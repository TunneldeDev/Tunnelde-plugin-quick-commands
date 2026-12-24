import assert from 'node:assert/strict';
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { RUNTIMES, runtimeTemplate } from './runtime-templates.mjs';

function parseArguments(values) {
  const args = [...values];
  let runtime = 'node';
  for (let index = 0; index < args.length; index += 1) {
    if (args[index] === '--runtime') {
      runtime = args[index + 1] ?? '';
      args.splice(index, 2);
      index -= 1;
    } else if (args[index]?.startsWith('--runtime=')) {
      runtime = args[index].slice('--runtime='.length);
      args.splice(index, 1);
      index -= 1;
    }
  }
  return { args, runtime };
}

const { args, runtime } = parseArguments(process.argv.slice(2));
const [id, name, owner, repository, author = owner] = args;
assert.ok(
  RUNTIMES.includes(runtime),
  'Usage: npm run init -- [--runtime node|frontend|theme|declarative] my-plugin "My Plugin" owner repository [author]',
);
assert.match(
  id ?? '',
  /^[a-z0-9][a-z0-9_-]{0,63}$/,
  'Usage: npm run init -- [--runtime node|frontend|theme|declarative] my-plugin "My Plugin" owner repository [author]',
);
assert.ok(name?.trim() && !/[\r\n]/.test(name));
for (const value of [owner, repository]) assert.match(value ?? '', /^[A-Za-z0-9_.-]+$/);
assert.ok(author?.trim() && !/[\r\n]/.test(author));

const manifest = JSON.parse(await readFile('tunnelde-plugin.json', 'utf8'));
assert.equal(manifest.id, 'example-plugin', 'Template already initialized');
const template = runtimeTemplate(runtime, name);
for (const key of ['main', 'frontend', 'engines', 'commands', 'views', 'themes', 'tags'])
  delete manifest[key];
Object.assign(manifest, { id, name, author, ...template.manifest });

const pkg = JSON.parse(await readFile('package.json', 'utf8'));
pkg.name = `tunnelde-plugin-${id}`;
pkg.repository = `https://github.com/${owner}/${repository}`;
pkg.tunnelde = { files: template.packageFiles };

const files = new Map();
files.set('tunnelde-plugin.json', JSON.stringify(manifest, null, 2) + '\n');
files.set('package.json', JSON.stringify(pkg, null, 2) + '\n');
for (const file of ['README.md', 'README.en-us.md', 'README.zh-cn.md']) {
  files.set(
    file,
    (await readFile(file, 'utf8'))
      .replaceAll('YOUR_OWNER', owner)
      .replaceAll('YOUR_REPOSITORY', repository)
      .replaceAll('YOUR_NAME', author)
      .replaceAll('example-plugin', id)
      .replaceAll('Example Plugin', name)
      .replaceAll('{{RUNTIME}}', runtime)
      .replaceAll('{{RUNTIME_SUMMARY}}', template.summary),
  );
}
try {
  const lock = JSON.parse(await readFile('package-lock.json', 'utf8'));
  lock.name = pkg.name;
  lock.packages[''].name = pkg.name;
  files.set('package-lock.json', JSON.stringify(lock, null, 2) + '\n');
} catch (error) {
  if (error.code !== 'ENOENT') throw error;
}

for (const text of files.values())
  assert.ok(
    !/YOUR_OWNER|YOUR_REPOSITORY|YOUR_NAME|\{\{RUNTIME|example-plugin|Example Plugin/.test(text),
    'Remaining template placeholder',
  );

for (const directory of ['src', 'ui', 'dist']) await rm(directory, { recursive: true, force: true });
await rm('view.json', { force: true });
for (const [file, text] of template.files) {
  const target = join(...file.split('/'));
  await mkdir(dirname(target), { recursive: true });
  await writeFile(target, text);
}
for (const [file, text] of files) await writeFile(file, text);
console.log(`Initialized ${id} with the ${runtime} runtime: ${template.summary}.`);
