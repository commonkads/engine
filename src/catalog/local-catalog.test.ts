import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

import { KnowledgeCatalogError, KnowledgeModelError } from './knowledge-model.js';
import { CatalogError } from './catalog-error.js';
import { LocalCatalog } from './local-catalog.js';
import type { FileContent } from '../core/file-content.js';
import type { IStorageBackend } from './i-storage-backend.js';

class FakeBackend implements IStorageBackend {
  constructor(private readonly files: Record<string, string> = {}) {}

  async read(path: string): Promise<string> {
    return (await this.readWithVersion(path)).content;
  }

  async readWithVersion(path: string): Promise<FileContent> {
    const content = this.files[path];
    if (content === undefined) throw new Error(`no such file: ${path}`);
    return { content, version: 'v1' };
  }

  async list(prefix = ''): Promise<string[]> {
    return Object.keys(this.files)
      .filter((p) => p.startsWith(prefix))
      .sort();
  }
}

const validCatalog = 'domains:\n  - id: vital-signs\n    name: Vital Signs\n    path: vital-signs/';

const validKnowledgeModel = `
name: vital-signs
`.trim();

const validTaskDefinition = `
name: vital-signs-assessment
goal: "Test assessment."
roles:
  input: [case-data]
  output: [assessment-result]
template: assessment-with-abstraction
role-mappings:
  ontology: domain/schema.yml
  norms: inference/norms.yml
  abstraction: inference/abstraction.md
  evaluation: inference/evaluation.md
  selection: inference/selection.md
`.trim();

const validModelFiles = {
  'catalog.yml': validCatalog,
  'vital-signs/knowledge-model.yml': validKnowledgeModel,
  'vital-signs/task/vital-signs-assessment.yml': validTaskDefinition,
};

describe('LocalCatalog.load', () => {
  it('parses a valid catalog.yml and exposes taskIds', async () => {
    const catalog = await LocalCatalog.load(new FakeBackend(validModelFiles));
    assert.deepStrictEqual(catalog.taskIds, ['vital-signs-assessment']);
  });

  it('throws KnowledgeCatalogError when catalog.yml is missing', async () => {
    await assert.rejects(() => LocalCatalog.load(new FakeBackend({})), KnowledgeCatalogError);
  });

  it('throws KnowledgeCatalogError when catalog.yml is invalid YAML', async () => {
    const backend = new FakeBackend({ 'catalog.yml': 'not: valid: yaml: [' });
    await assert.rejects(() => LocalCatalog.load(backend), KnowledgeCatalogError);
  });

  it('throws KnowledgeCatalogError when domains is not an array', async () => {
    const backend = new FakeBackend({ 'catalog.yml': 'domains: null' });
    await assert.rejects(() => LocalCatalog.load(backend), KnowledgeCatalogError);
  });
});

describe('LocalCatalog.load validation', () => {
  for (const [label, catalogYml] of [
    ['an empty catalog.yml', ''],
    ['a scalar catalog.yml', 'just text'],
    ['a list catalog.yml', '- a\n- b'],
    ['a null domain entry', 'domains:\n  - null'],
    ['a scalar domain entry', 'domains:\n  - text'],
    ['a domain missing its path', 'domains:\n  - id: a\n    name: A'],
  ] as const) {
    it(`rejects ${label} with KnowledgeCatalogError, not a raw TypeError`, async () => {
      await assert.rejects(
        () => LocalCatalog.load(new FakeBackend({ 'catalog.yml': catalogYml })),
        KnowledgeCatalogError,
      );
    });
  }

  it('rejects a malformed imports or layers section in a knowledge model', async () => {
    for (const model of [
      'name: x\nimports: [a, b]',
      'name: x\nimports:\n  shared: 3',
      'name: x\nlayers: oops',
      'name: x\nlayers:\n  task: 5',
      'name: x\nlayers:\n  task: [a.yml, 2]',
    ]) {
      await assert.rejects(
        () =>
          LocalCatalog.load(
            new FakeBackend({ ...validModelFiles, 'vital-signs/knowledge-model.yml': model }),
          ),
        KnowledgeModelError,
        model,
      );
    }
  });
});

describe('LocalCatalog duplicate task names', () => {
  const twoDomains = `domains:
  - id: a
    name: A
    path: a/
  - id: b
    name: B
    path: b/`;

  it('throws CatalogError naming both definition files when two models define the same task', async () => {
    const backend = new FakeBackend({
      'catalog.yml': twoDomains,
      'a/knowledge-model.yml': 'name: a',
      'b/knowledge-model.yml': 'name: b',
      'a/task/t.yml': validTaskDefinition,
      'b/task/t.yml': validTaskDefinition,
    });
    await assert.rejects(
      () => LocalCatalog.load(backend),
      (err: unknown) =>
        err instanceof CatalogError &&
        err.message.includes('vital-signs-assessment') &&
        err.message.includes('a/task/t.yml') &&
        err.message.includes('b/task/t.yml'),
    );
  });

  it('throws when two files in one model share a task name', async () => {
    const backend = new FakeBackend({
      ...validModelFiles,
      'vital-signs/task/copy.yml': validTaskDefinition,
    });
    await assert.rejects(() => LocalCatalog.load(backend), CatalogError);
  });

  it('loads distinct task names across models', async () => {
    const backend = new FakeBackend({
      'catalog.yml': twoDomains,
      'a/knowledge-model.yml': 'name: a',
      'b/knowledge-model.yml': 'name: b',
      'a/task/t.yml': validTaskDefinition,
      'b/task/t.yml': validTaskDefinition.replace('vital-signs-assessment', 'other-task'),
    });
    const catalog = await LocalCatalog.load(backend);
    assert.deepStrictEqual([...catalog.taskIds].sort(), ['other-task', 'vital-signs-assessment']);
  });
});

describe('LocalCatalog.getTask', () => {
  it('returns a Task for a known task name', async () => {
    const backend = new FakeBackend({
      'catalog.yml': validCatalog,
      'vital-signs/knowledge-model.yml': validKnowledgeModel,
      'vital-signs/task/vital-signs-assessment.yml': validTaskDefinition,
    });
    const catalog = await LocalCatalog.load(backend);
    const task = await catalog.getTask('vital-signs-assessment');
    assert.strictEqual(task.name, 'vital-signs-assessment');
  });

  it('exposes the role mappings from the task definition on the returned Task', async () => {
    const backend = new FakeBackend({
      'catalog.yml': validCatalog,
      'vital-signs/knowledge-model.yml': validKnowledgeModel,
      'vital-signs/task/vital-signs-assessment.yml': validTaskDefinition,
    });
    const catalog = await LocalCatalog.load(backend);
    const task = await catalog.getTask('vital-signs-assessment');
    assert.deepStrictEqual(task.roleMappings, {
      ontology: 'vital-signs/domain/schema.yml',
      norms: 'vital-signs/inference/norms.yml',
      abstraction: 'vital-signs/inference/abstraction.md',
      evaluation: 'vital-signs/inference/evaluation.md',
      selection: 'vital-signs/inference/selection.md',
    });
  });

  it('throws CatalogError for an unknown ID', async () => {
    const catalog = await LocalCatalog.load(new FakeBackend(validModelFiles));
    await assert.rejects(() => catalog.getTask('nonexistent'), CatalogError);
  });
});

describe('LocalCatalog.getModel', () => {
  it('returns ModelContent for an existing path', async () => {
    const backend = new FakeBackend({
      ...validModelFiles,
      'vital-signs/ontology.yml': 'ONTOLOGY',
    });
    const catalog = await LocalCatalog.load(backend);
    const model = await catalog.getModel('vital-signs/ontology.yml');
    assert.deepStrictEqual(model, { content: 'ONTOLOGY', version: 'v1' });
  });

  it('propagates backend errors for a missing path', async () => {
    const catalog = await LocalCatalog.load(new FakeBackend(validModelFiles));
    await assert.rejects(() => catalog.getModel('missing.yml'), /no such file: missing.yml/);
  });
});

describe('LocalCatalog.getModel with a missing file in a real store', () => {
  it('throws CatalogError so CompositeCatalog can fall through to the next child', async () => {
    const { FileNotFoundError } = await import('../core/errors.js');
    const catalog = await LocalCatalog.load(
      new (class extends FakeBackend {
        async readWithVersion(path: string): Promise<FileContent> {
          if (path.endsWith('only-in-b.md')) throw new FileNotFoundError(path);
          return super.readWithVersion(path);
        }
      })(validModelFiles),
    );
    await assert.rejects(() => catalog.getModel('only-in-b.md'), CatalogError);
  });

  it('lets CompositeCatalog resolve a model that exists only in the second child', async () => {
    const { FileNotFoundError } = await import('../core/errors.js');
    const { CompositeCatalog } = await import('./composite-catalog.js');
    const first = await LocalCatalog.load(
      new (class extends FakeBackend {
        async readWithVersion(path: string): Promise<FileContent> {
          if (path === 'shared.md') throw new FileNotFoundError(path);
          return super.readWithVersion(path);
        }
      })(validModelFiles),
    );
    const secondFiles = {
      'catalog.yml': 'domains:\n  - id: other\n    name: Other\n    path: other/',
      'other/knowledge-model.yml': 'name: other',
      'shared.md': 'SHARED',
    };
    const second = await LocalCatalog.load(new FakeBackend(secondFiles));
    const composite = new CompositeCatalog([first, second]);
    assert.deepStrictEqual(await composite.getModel('shared.md'), {
      content: 'SHARED',
      version: 'v1',
    });
  });
});
