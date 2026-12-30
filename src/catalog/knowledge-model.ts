import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

import { parse as parseYaml, YAMLParseError } from 'yaml';

import type { CatalogEntry, KnowledgeCatalog, KnowledgeModel } from '../lang/knowledge-model.js';

import type { IStorageBackend } from './i-storage-backend.js';
import { explicitTaskFiles, isConventionTaskFile, TASK_LAYER_DIR } from './task-discovery.js';

export type { CatalogEntry, KnowledgeCatalog, KnowledgeModel };

const MODEL_FILE_NAME = 'knowledge-model.yml';
const CATALOG_FILE_NAME = 'catalog.yml';

export class KnowledgeModelError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'KnowledgeModelError';
  }
}

export class KnowledgeCatalogError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'KnowledgeCatalogError';
  }
}

function errorMessage(err: unknown): string {
  return err instanceof Error ? err.message : String(err);
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/** Reads and parses catalog.yml from the root of a storage backend. */
export async function loadCatalog(backend: IStorageBackend): Promise<KnowledgeCatalog> {
  let raw: string;
  try {
    raw = await backend.read(CATALOG_FILE_NAME);
  } catch (err) {
    throw new KnowledgeCatalogError(`Failed to read ${CATALOG_FILE_NAME}: ${errorMessage(err)}`);
  }

  let parsed: unknown;
  try {
    parsed = parseYaml(raw);
  } catch (err) {
    if (err instanceof YAMLParseError) {
      throw new KnowledgeCatalogError(`Failed to parse ${CATALOG_FILE_NAME}: ${err.message}`);
    }
    throw err;
  }

  if (!isPlainObject(parsed) || !Array.isArray(parsed['domains'])) {
    throw new KnowledgeCatalogError(`${CATALOG_FILE_NAME} must have a "domains" array`);
  }

  const domains: CatalogEntry[] = (parsed['domains'] as unknown[]).map((entry, i) => {
    if (
      !isPlainObject(entry) ||
      typeof entry['id'] !== 'string' ||
      typeof entry['name'] !== 'string' ||
      typeof entry['path'] !== 'string'
    ) {
      throw new KnowledgeCatalogError(
        `${CATALOG_FILE_NAME} domains[${i}] must have string fields: id, name, path`,
      );
    }
    return { id: entry['id'], name: entry['name'], path: entry['path'] };
  });

  return { domains };
}

function parseKnowledgeModel(raw: string, sourcePath: string): KnowledgeModel {
  let parsed: unknown;
  try {
    parsed = parseYaml(raw);
  } catch (err) {
    if (err instanceof YAMLParseError) {
      throw new KnowledgeModelError(`Failed to parse ${sourcePath}: ${err.message}`);
    }
    throw err;
  }

  const obj = isPlainObject(parsed) ? parsed : {};
  const name = obj['name'];
  if (typeof name !== 'string' || name.trim() === '') {
    throw new KnowledgeModelError(
      `${sourcePath} is missing required field "name" (must be a non-empty string)`,
    );
  }

  return {
    name,
    ...(obj['imports'] !== undefined && { imports: parseImports(obj['imports'], sourcePath) }),
    ...(obj['layers'] !== undefined && { layers: parseLayers(obj['layers'], sourcePath) }),
  };
}

function parseImports(value: unknown, sourcePath: string): Record<string, string> {
  if (!isPlainObject(value) || !Object.values(value).every((v) => typeof v === 'string')) {
    throw new KnowledgeModelError(
      `${sourcePath}: "imports" must be a mapping of alias to path (strings)`,
    );
  }
  return value as Record<string, string>;
}

const LAYER_NAMES = ['domain', 'inference', 'task'] as const;

function parseLayers(value: unknown, sourcePath: string): NonNullable<KnowledgeModel['layers']> {
  if (!isPlainObject(value)) {
    throw new KnowledgeModelError(`${sourcePath}: "layers" must be a mapping`);
  }
  for (const layer of LAYER_NAMES) {
    const entry = value[layer];
    const valid =
      entry === undefined ||
      typeof entry === 'string' ||
      (Array.isArray(entry) && entry.every((p) => typeof p === 'string'));
    if (!valid) {
      throw new KnowledgeModelError(
        `${sourcePath}: "layers.${layer}" must be a path or a list of paths (strings)`,
      );
    }
  }
  return value as NonNullable<KnowledgeModel['layers']>;
}

/** Reads and validates knowledge-model.yml from a model root on the local filesystem. */
export function loadKnowledgeModel(modelRoot: string): KnowledgeModel {
  const modelPath = join(modelRoot, MODEL_FILE_NAME);

  let raw: string;
  try {
    raw = readFileSync(modelPath, 'utf-8');
  } catch (err) {
    throw new KnowledgeModelError(`Failed to load ${MODEL_FILE_NAME}: ${errorMessage(err)}`);
  }

  return parseKnowledgeModel(raw, modelPath);
}

/** Reads and validates knowledge-model.yml from a model path within a storage backend. */
export async function loadKnowledgeModelFromStore(
  backend: IStorageBackend,
  modelPath: string,
): Promise<KnowledgeModel> {
  const normalised = modelPath.endsWith('/') ? modelPath : `${modelPath}/`;
  const manifestPath = `${normalised}${MODEL_FILE_NAME}`;

  let raw: string;
  try {
    raw = await backend.read(manifestPath);
  } catch (err) {
    throw new KnowledgeModelError(`Failed to read ${manifestPath}: ${errorMessage(err)}`);
  }

  return parseKnowledgeModel(raw, manifestPath);
}

/**
 * Resolves the task definition files for a model. Explicit `layers.task`
 * wins; otherwise every `*.yml` directly inside `task/` is a task definition.
 */
export function discoverTaskPaths(manifest: KnowledgeModel, modelRoot: string): string[] {
  const explicit = explicitTaskFiles(manifest);
  if (explicit !== undefined) {
    return explicit.map((p) => join(modelRoot, p));
  }

  const taskDir = join(modelRoot, TASK_LAYER_DIR);
  if (!existsSync(taskDir)) {
    return [];
  }
  return readdirSync(taskDir)
    .filter(isConventionTaskFile)
    .map((f) => join(taskDir, f));
}
