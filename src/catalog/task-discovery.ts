import type { KnowledgeModel } from '../lang/knowledge-model.js';

/** Directory under a model root that holds task definitions when `layers.task` is not set. */
export const TASK_LAYER_DIR = 'task';
export const TASK_FILE_EXTENSION = '.yml';

/**
 * The single rule for finding a model's task files, shared by the filesystem loader
 * (`discoverTaskPaths`) and the storage-backend loader (`LocalCatalog`): an explicit `layers.task`
 * wins, otherwise every `*.yml` directly inside `task/` is a task definition.
 *
 * Returns the explicit entries (relative to the model root), or `undefined` when the convention applies.
 */
export function explicitTaskFiles(model: KnowledgeModel): string[] | undefined {
  const explicit = model.layers?.task;
  if (explicit === undefined) {
    return undefined;
  }
  return Array.isArray(explicit) ? explicit : [explicit];
}

/** True when `fileName` (relative to `task/`) is a task definition by convention: a `.yml` file, not in a subdirectory. */
export function isConventionTaskFile(fileName: string): boolean {
  return fileName.endsWith(TASK_FILE_EXTENSION) && !fileName.includes('/');
}
