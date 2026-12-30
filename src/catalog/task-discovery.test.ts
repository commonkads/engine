import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { discoverTaskPaths } from './knowledge-model.js';
import { LocalCatalog } from './local-catalog.js';
import { LocalFileStore } from './local-file-store.js';
import { explicitTaskFiles, isConventionTaskFile } from './task-discovery.js';

const TASK = (name: string) =>
  `name: ${name}\ngoal: g\nroles:\n  input: []\n  output: []\ntemplate: classification\nrole-mappings: {}\n`;

describe('task discovery rule', () => {
  it('treats a string layers.task as a single explicit file and a list as many', () => {
    assert.deepStrictEqual(explicitTaskFiles({ name: 'm', layers: { task: 'x.yml' } }), ['x.yml']);
    assert.deepStrictEqual(explicitTaskFiles({ name: 'm', layers: { task: ['a.yml', 'b.yml'] } }), [
      'a.yml',
      'b.yml',
    ]);
    assert.strictEqual(explicitTaskFiles({ name: 'm' }), undefined);
  });

  it('accepts only .yml files directly inside task/', () => {
    assert.ok(isConventionTaskFile('a.yml'));
    assert.ok(!isConventionTaskFile('a.md'));
    assert.ok(!isConventionTaskFile('sub/a.yml'));
  });

  it('gives the filesystem loader and the catalog loader the same task set', async () => {
    const root = mkdtempSync(join(tmpdir(), 'ck-discovery-'));
    try {
      mkdirSync(join(root, 'm/task/sub'), { recursive: true });
      writeFileSync(join(root, 'catalog.yml'), 'domains:\n  - id: m\n    name: M\n    path: m/\n');
      writeFileSync(join(root, 'm/knowledge-model.yml'), 'name: m\n');
      writeFileSync(join(root, 'm/task/one.yml'), TASK('one'));
      writeFileSync(join(root, 'm/task/two.yml'), TASK('two'));
      writeFileSync(join(root, 'm/task/notes.md'), 'ignored');
      writeFileSync(join(root, 'm/task/sub/three.yml'), TASK('three'));

      const fsPaths = discoverTaskPaths({ name: 'm' }, join(root, 'm')).sort();
      const catalog = await LocalCatalog.load(new LocalFileStore(root));

      assert.deepStrictEqual(fsPaths, [join(root, 'm/task/one.yml'), join(root, 'm/task/two.yml')]);
      assert.deepStrictEqual([...catalog.taskIds].sort(), ['one', 'two']);
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });
});
