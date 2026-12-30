import type { TaskConfig } from '../core/task.js';
import { FileNotFoundError } from '../core/errors.js';
import { loadTaskFromTaskDefinition } from '../knowledge/psm-factory.js';
import { CatalogError } from './catalog-error.js';
import {
  type CatalogEntry,
  type KnowledgeModel,
  loadCatalog,
  loadKnowledgeModelFromStore,
} from './knowledge-model.js';
import type { ICatalog, ModelContent } from './i-catalog.js';
import type { IStorageBackend } from './i-storage-backend.js';
import type { Task } from '../lang/task.js';
import { parseTaskDefinition } from './task-loader.js';
import { explicitTaskFiles, isConventionTaskFile, TASK_LAYER_DIR } from './task-discovery.js';

interface TaskEntry {
  def: Task;
  /** The task definition file this entry was loaded from. */
  sourcePath: string;
  modelPath: string;
  imports: Record<string, string> | undefined;
}

function withTrailingSlash(modelPath: string): string {
  return modelPath.endsWith('/') ? modelPath : `${modelPath}/`;
}

async function discoverTaskFiles(
  backend: IStorageBackend,
  model: KnowledgeModel,
  modelPath: string,
): Promise<string[]> {
  const normalised = withTrailingSlash(modelPath);
  const explicit = explicitTaskFiles(model);
  if (explicit !== undefined) {
    return explicit.map((p) => `${normalised}${p}`);
  }

  const taskPrefix = `${normalised}${TASK_LAYER_DIR}/`;
  const listed = await backend.list(taskPrefix);
  return listed.filter((p) => isConventionTaskFile(p.slice(taskPrefix.length)));
}

async function loadModelTasks(backend: IStorageBackend, entry: CatalogEntry): Promise<TaskEntry[]> {
  const model = await loadKnowledgeModelFromStore(backend, entry.path);
  const taskPaths = await discoverTaskFiles(backend, model, entry.path);
  const tasks: TaskEntry[] = [];
  for (const taskPath of taskPaths) {
    const def = parseTaskDefinition(await backend.read(taskPath), taskPath);
    tasks.push({ def, sourcePath: taskPath, modelPath: entry.path, imports: model.imports });
  }
  return tasks;
}

export class LocalCatalog implements ICatalog {
  readonly taskIds: ReadonlyArray<string>;

  private constructor(
    private readonly backend: IStorageBackend,
    private readonly tasks: ReadonlyMap<string, TaskEntry>,
  ) {
    this.taskIds = Array.from(tasks.keys());
  }

  static async load(backend: IStorageBackend): Promise<LocalCatalog> {
    const { domains } = await loadCatalog(backend);
    const tasks = new Map<string, TaskEntry>();
    for (const entry of domains) {
      for (const task of await loadModelTasks(backend, entry)) {
        const existing = tasks.get(task.def.name);
        if (existing) {
          throw new CatalogError(
            `Duplicate task name "${task.def.name}" in ${existing.sourcePath} and ${task.sourcePath}`,
          );
        }
        tasks.set(task.def.name, task);
      }
    }
    return new LocalCatalog(backend, tasks);
  }

  async getTask(taskName: string): Promise<TaskConfig> {
    const entry = this.tasks.get(taskName);
    if (!entry) {
      throw new CatalogError(`Task not found: ${taskName}`);
    }
    return loadTaskFromTaskDefinition(entry.def, entry.modelPath, entry.imports);
  }

  async getModel(id: string): Promise<ModelContent> {
    // Compatibility shim: id is treated as a file path until #19.
    try {
      const { content, version } = await this.backend.readWithVersion(id);
      return { content, version };
    } catch (error) {
      // Surface a miss as CatalogError so CompositeCatalog falls through to the next child.
      if (error instanceof FileNotFoundError) {
        throw new CatalogError(`Model not found: ${id}`, { cause: error });
      }
      throw error;
    }
  }
}
