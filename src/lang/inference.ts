import type { InferenceType } from './inference-type.js';

export interface Inference {
  name: string;
  operationType?: InferenceType;
  id?: string;
  /**
   * Static knowledge roles. Each role is resolved through `roleMappings` and the catalog
   * before the step runs, and its content is passed to the step as knowledge text.
   */
  inputRoles?: string[];
  /**
   * Dynamic input roles. Each role names a `TaskState` key whose current value is read
   * before the step runs and passed to `buildPrompt` as `inputs[role]`. A missing value
   * fails the step. Contrast with `inputRoles`, which resolves static knowledge from the catalog.
   */
  dynamicInputRoles?: string[];
  /**
   * Output roles. Each role names a `TaskState` key the step must write. After the step's
   * state update, the engine fails the step if any declared key is missing or `undefined`.
   */
  outputRoles?: string[];
}
