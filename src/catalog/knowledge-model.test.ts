import { afterEach, beforeEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import {
  discoverTaskPaths,
  type KnowledgeModel,
  KnowledgeModelError,
  loadKnowledgeModel,
} from './knowledge-model.js';

function writeModelFile(root: string, relPath: string, content: string): void {
  const abs = join(root, relPath);
  mkdirSync(join(abs, '..'), { recursive: true });
  writeFileSync(abs, content, 'utf-8');
}

describe('loadKnowledgeModel', () => {
  let root: string;

  beforeEach(() => {
    root = mkdtempSync(join(tmpdir(), 'km-test-'));
  });

  afterEach(() => {
    rmSync(root, { recursive: true, force: true });
  });

  it('returns a model with only a name when name is the sole field', () => {
    writeModelFile(root, 'knowledge-model.yml', 'name: test-model\n');

    assert.deepStrictEqual(loadKnowledgeModel(root), { name: 'test-model' });
  });

  it('returns imports and layers when they are declared', () => {
    writeModelFile(
      root,
      'knowledge-model.yml',
      [
        'name: full-model',
        'imports:',
        '  shared: ../shared',
        'layers:',
        '  domain: domain/schema.yml',
        '  inference: inference',
        '  task: task/a.yml',
        '',
      ].join('\n'),
    );

    assert.deepStrictEqual(loadKnowledgeModel(root), {
      name: 'full-model',
      imports: { shared: '../shared' },
      layers: { domain: 'domain/schema.yml', inference: 'inference', task: 'task/a.yml' },
    });
  });

  it('throws KnowledgeModelError when knowledge-model.yml is missing', () => {
    assert.throws(() => loadKnowledgeModel(root), KnowledgeModelError);
  });

  it('throws KnowledgeModelError when name is missing', () => {
    writeModelFile(root, 'knowledge-model.yml', 'layers:\n  task: task/a.yml\n');

    assert.throws(() => loadKnowledgeModel(root), KnowledgeModelError);
  });

  it('throws KnowledgeModelError when name is not a string', () => {
    writeModelFile(root, 'knowledge-model.yml', 'name: 42\n');

    assert.throws(() => loadKnowledgeModel(root), KnowledgeModelError);
  });
});

describe('discoverTaskPaths', () => {
  let root: string;

  beforeEach(() => {
    root = mkdtempSync(join(tmpdir(), 'km-test-'));
  });

  afterEach(() => {
    rmSync(root, { recursive: true, force: true });
  });

  it('returns the explicit path when layers.task is a string', () => {
    const manifest: KnowledgeModel = { name: 'm', layers: { task: 'custom/my.yml' } };

    assert.deepStrictEqual(discoverTaskPaths(manifest, root), [join(root, 'custom/my.yml')]);
  });

  it('returns every explicit path when layers.task is an array', () => {
    const manifest: KnowledgeModel = { name: 'm', layers: { task: ['a.yml', 'b.yml'] } };

    assert.deepStrictEqual(discoverTaskPaths(manifest, root), [
      join(root, 'a.yml'),
      join(root, 'b.yml'),
    ]);
  });

  it('discovers every yml file under task/ when no layers.task is declared', () => {
    writeModelFile(root, 'task/a.yml', '');
    writeModelFile(root, 'task/b.yml', '');

    const paths = discoverTaskPaths({ name: 'm' }, root).sort();

    assert.deepStrictEqual(paths, [join(root, 'task/a.yml'), join(root, 'task/b.yml')]);
  });

  it('returns an empty list when there is no task/ directory and no layers.task', () => {
    assert.deepStrictEqual(discoverTaskPaths({ name: 'm' }, root), []);
  });
});
