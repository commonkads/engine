import type { TaskConfig } from '../core/task.js';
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

const TASK_LAYER_DIR = 'task';
const TASK_FILE_EXTENSION = '.yml';

interface TaskEntry {
  def: Task;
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
  const explicitTask = model.layers?.task;
  if (explicitTask !== undefined) {
    const explicitPaths = Array.isArray(explicitTask) ? explicitTask : [explicitTask];
    return explicitPaths.map((p) => `${normalised}${p}`);
  }

  const taskPrefix = `${normalised}${TASK_LAYER_DIR}/`;
  const listed = await backend.list(taskPrefix);
  return listed.filter(
    (p) => p.endsWith(TASK_FILE_EXTENSION) && !p.slice(taskPrefix.length).includes('/'),
  );
}

async function loadModelTasks(backend: IStorageBackend, entry: CatalogEntry): Promise<TaskEntry[]> {
  const model = await loadKnowledgeModelFromStore(backend, entry.path);
  const taskPaths = await discoverTaskFiles(backend, model, entry.path);
  const tasks: TaskEntry[] = [];
  for (const taskPath of taskPaths) {
    const def = parseTaskDefinition(await backend.read(taskPath), taskPath);
    tasks.push({ def, modelPath: entry.path, imports: model.imports });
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
    const { content, version } = await this.backend.readWithVersion(id);
    return { content, version };
  }
}
