import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { mkdir, mkdtemp, rm, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { promisify } from 'node:util';

const run = promisify(execFile);
const HELPER = new URL('../../src/local/is-main-module.mjs', import.meta.url).href;

test('a script knows it is the main module when started through a symlinked release path, and not when imported', async (t) => {
  const root = await mkdtemp(path.join(tmpdir(), 'tsa-is-main-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const release = path.join(root, 'releases', 'r1');
  await mkdir(path.join(release, 'scripts'), { recursive: true });
  await writeFile(path.join(release, 'scripts', 'tool.mjs'), `import { isMainModule } from '${HELPER}';
export const loaded = true;
if (isMainModule(import.meta.url)) console.log('main');
`);
  await writeFile(path.join(release, 'scripts', 'importer.mjs'), "import './tool.mjs';\nconsole.log('imported');\n");
  await symlink(release, path.join(root, 'current'));

  for (const entry of [path.join(release, 'scripts', 'tool.mjs'), path.join(root, 'current', 'scripts', 'tool.mjs')]) {
    assert.equal((await run(process.execPath, [entry])).stdout.trim(), 'main', entry);
  }
  assert.equal((await run(process.execPath, ['scripts/tool.mjs'], { cwd: path.join(root, 'current') })).stdout.trim(), 'main');
  assert.equal((await run(process.execPath, [path.join(root, 'current', 'scripts', 'importer.mjs')])).stdout.trim(), 'imported');
});
