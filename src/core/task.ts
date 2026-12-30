import type { Method } from '../lang/method.js';
import type { TaskState } from '../lang/task-state.js';
import type { DelegatingMethod } from './delegating-method.js';
import type { Step } from './step.js';

interface EngineMethod extends Method {
  getNextStep(state: TaskState): Step | null;
}

export interface TaskConfig {
  name: string;
  psm: EngineMethod | DelegatingMethod;
  inputSchema?: object;
  /** JSON Schema (draft-07) for the task output. Declared for documentation; not enforced at runtime. */
  outputSchema?: object;
  roleMappings?: Record<string, string>;
}
