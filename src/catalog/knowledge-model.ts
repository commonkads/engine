import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

import { parse as parseYaml, YAMLParseError } from 'yaml';

import type { IStorageBackend } from './i-storage-backend.js';

const MODEL_FILE_NAME = 'knowledge-model.yml';
const CATALOG_FILE_NAME = 'catalog.yml';
const TASK_LAYER_DIR = 'task';
const TASK_FILE_EXTENSION = '.yml';

export interface KnowledgeModel {
  name: string;
  imports?: Record<string, string>;
  layers?: {
    domain?: string | string[];
    inference?: string | string[];
    task?: string | string[];
  };
}

export class KnowledgeModelError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'KnowledgeModelError';
  }
}

export interface CatalogEntry {
  id: string;
  name: string;
  /** Path relative to the storage backend root where the model's files live. */
  path: string;
}

export interface KnowledgeCatalog {
  domains: CatalogEntry[];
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

  const obj = parsed as Record<string, unknown>;
  if (!Array.isArray(obj['domains'])) {
    throw new KnowledgeCatalogError(`${CATALOG_FILE_NAME} must have a "domains" array`);
  }

  const domains: CatalogEntry[] = (obj['domains'] as unknown[]).map((d, i) => {
    const entry = d as Record<string, unknown>;
    if (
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

  const obj = (parsed ?? {}) as Record<string, unknown>;
  const name = obj['name'];
  if (typeof name !== 'string' || name.trim() === '') {
    throw new KnowledgeModelError(
      `${sourcePath} is missing required field "name" (must be a non-empty string)`,
    );
  }

  return {
    name,
    ...(obj['imports'] !== undefined && { imports: obj['imports'] as Record<string, string> }),
    ...(obj['layers'] !== undefined && { layers: obj['layers'] as KnowledgeModel['layers'] }),
  };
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
  const explicitTask = manifest.layers?.task;
  if (typeof explicitTask === 'string') {
    return [join(modelRoot, explicitTask)];
  }
  if (Array.isArray(explicitTask)) {
    return explicitTask.map((p) => join(modelRoot, p));
  }

  const taskDir = join(modelRoot, TASK_LAYER_DIR);
  if (!existsSync(taskDir)) {
    return [];
  }
  return readdirSync(taskDir)
    .filter((f) => f.endsWith(TASK_FILE_EXTENSION))
    .map((f) => join(taskDir, f));
}
