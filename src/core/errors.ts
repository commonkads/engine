/**
 * Thrown by the engine when a step throws; wraps the original error with
 * the name of the step that failed (REQ-2).
 */
export class TaskExecutionError extends Error {
  readonly step: string;

  constructor(step: string, cause: unknown) {
    const causeMessage = describeChainCause(cause);
    super(`Task execution failed at step "${step}": ${causeMessage}`, { cause });
    this.name = 'TaskExecutionError';
    this.step = step;
  }
}

/**
 * Thrown by a `TaskChain` when a stage fails. Extends `TaskExecutionError` so
 * callers catching task failures also catch chain failures; `step` is empty
 * when the failure came from a stage's `mapOutput` rather than a step.
 */
export class ChainExecutionError extends TaskExecutionError {
  readonly stageIndex: number;
  readonly stageName: string;

  constructor(stageIndex: number, stageName: string, cause: unknown, step = '') {
    super(step, cause);
    const causeMessage = describeChainCause(cause);
    const stepSuffix = step ? ` at step "${step}"` : '';
    this.message = `Chain stage ${stageIndex} "${stageName}" failed${stepSuffix}: ${causeMessage}`;
    this.name = 'ChainExecutionError';
    this.stageIndex = stageIndex;
    this.stageName = stageName;
  }
}

/**
 * Message for a chain failure. A plain `TaskExecutionError` is unwrapped to its own cause so the
 * step is not named twice; a nested `ChainExecutionError` keeps its full message so the stage path shows.
 */
function describeChainCause(cause: unknown): string {
  const inner =
    cause instanceof TaskExecutionError && !(cause instanceof ChainExecutionError)
      ? cause.cause
      : cause;
  return typeof inner === 'object' &&
    inner !== null &&
    typeof (inner as { message?: unknown }).message === 'string'
    ? (inner as { message: string }).message
    : String(inner);
}

/** Thrown by an `IStorageBackend` when the requested path does not exist. */
export class FileNotFoundError extends Error {
  constructor(public readonly path: string) {
    super(`File not found: ${path}`);
    this.name = 'FileNotFoundError';
  }
}

/** Thrown when a store is constructed with invalid or unusable configuration. */
export class InvalidStoreConfigError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'InvalidStoreConfigError';
  }
}

/** Thrown by the engine when the task input fails JSON Schema validation. */
export class TaskInputValidationError extends Error {
  readonly errors: object[];

  constructor(errors: object[]) {
    super('Task input failed schema validation');
    this.name = 'TaskInputValidationError';
    this.errors = errors;
  }
}

/**
 * Thrown by the engine when a task's result fails its `outputSchema`. Inside a
 * `TaskChain` it is wrapped in a `ChainExecutionError` naming the stage.
 */
export class TaskOutputValidationError extends Error {
  readonly errors: object[];

  constructor(errors: object[]) {
    super('Task output failed schema validation');
    this.name = 'TaskOutputValidationError';
    this.errors = errors;
  }
}
