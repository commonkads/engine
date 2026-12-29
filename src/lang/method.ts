import type { Inference } from './inference.js';
import type { TaskState } from './task-state.js';

/** CML problem-solving method. Drives the engine's Task Execution Loop by yielding one Inference at a time. */
export interface Method {
  initializeState(input: unknown): TaskState;
  getNextStep(state: TaskState): Inference | null;
  /**
   * `inputs` holds the values routed from `TaskState` for the step's `dynamicInputRoles`,
   * keyed by role name. It is empty when the step declares none.
   */
  buildPrompt(
    step: Inference,
    state: TaskState,
    knowledgeText: string,
    explain: boolean,
    inputs: Record<string, unknown>,
  ): string;
  updateState(state: TaskState, step: string, output: unknown): void;
  mapOutput(state: TaskState): unknown;
}
