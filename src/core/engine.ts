import type { ModelContent } from '../catalog/i-catalog.js';
import { parseJsonValue, unwrapExplanation } from '../utils/index.js';
import type { RuntimeContext } from './context.js';
import {
  TaskExecutionError,
  TaskInputValidationError,
  TaskOutputValidationError,
} from './errors.js';
import { validateAgainstSchema } from './schema-validation.js';
import { isDelegatingMethod } from './delegating-method.js';
import type { InferenceProvider } from './inference-provider.js';
import type { Method } from '../lang/method.js';
import type { KnowledgeRef } from './knowledge-ref.js';
import type { Step } from './step.js';
import type { StageTag } from './stage-tag.js';
import type { TaskState } from '../lang/task-state.js';
import type { TaskConfig } from './task.js';

interface FetchedKnowledge {
  knowledgeText: string;
  knowledgeRefs: KnowledgeRef[];
}

/** Options for `RuntimeEngine.execute`; set by callers such as `TaskChain` that run a task as part of a larger flow. */
export interface ExecuteOptions {
  /** Tags audit and timing entries, and prefixes explanation keys, with the stage's path. */
  stage?: StageTag;
}

/** Runs the Task Execution Loop described in REQ-2. */
export class RuntimeEngine {
  private readonly inferences: Record<string, InferenceProvider>;

  constructor(inference: InferenceProvider | Record<string, InferenceProvider>) {
    this.inferences = isInferenceProvider(inference) ? { default: inference } : inference;
  }

  async execute<TInput = unknown, TOutput = unknown>(
    task: TaskConfig,
    input: TInput,
    context: RuntimeContext,
    options: ExecuteOptions = {},
  ): Promise<TOutput> {
    if (task.inputSchema !== undefined) {
      const errors = validateAgainstSchema(task.inputSchema, input);
      if (errors.length > 0) {
        throw new TaskInputValidationError(errors);
      }
    }

    let output: unknown;
    if (isDelegatingMethod(task.psm)) {
      output = await task.psm.runDelegated(input, context, this, options.stage);
    } else {
      const state = task.psm.initializeState(input);
      let step = task.psm.getNextStep(state);
      while (step !== null) {
        await this.executeStep(task, state, step, context, options.stage);
        step = task.psm.getNextStep(state);
      }
      output = task.psm.mapOutput(state);
    }

    if (task.outputSchema !== undefined) {
      const errors = validateAgainstSchema(task.outputSchema, output);
      if (errors.length > 0) {
        throw new TaskOutputValidationError(errors);
      }
    }
    return output as TOutput;
  }

  private async executeStep(
    task: TaskConfig,
    state: TaskState,
    step: Step,
    context: RuntimeContext,
    stage: StageTag | undefined,
  ): Promise<void> {
    const startedAt = Date.now();
    context.logger?.info(`Executing step: ${step.name}`);
    const stageTag = stage ? { stage } : {};
    let knowledgeRefs: KnowledgeRef[] = [];

    try {
      const inputs = this.resolveDynamicInputs(step, state);
      const fetched = await this.fetchKnowledge(step, context, task);
      const { knowledgeText } = fetched;
      knowledgeRefs = fetched.knowledgeRefs;

      const output = step.deterministic
        ? knowledgeText
        : await this.infer(task.psm, state, step, knowledgeText, inputs, context, stage);

      task.psm.updateState(state, step.name, output);
      this.validateOutputs(step, state);

      context.auditLog?.push({
        step: step.name,
        deterministic: step.deterministic,
        knowledgeRefs,
        ...stageTag,
      });
      context.timings?.push({
        step: step.name,
        startedAt,
        durationMs: Date.now() - startedAt,
        ...stageTag,
      });
    } catch (error) {
      // Record the failed step too, so the audit trail shows where a run stopped and why.
      const message = error instanceof Error ? error.message : String(error);
      context.auditLog?.push({
        step: step.name,
        deterministic: step.deterministic,
        knowledgeRefs,
        error: message,
        ...stageTag,
      });
      context.timings?.push({
        step: step.name,
        startedAt,
        durationMs: Date.now() - startedAt,
        error: message,
        ...stageTag,
      });
      throw new TaskExecutionError(step.name, error);
    }
  }

  private resolveDynamicInputs(step: Step, state: TaskState): Record<string, unknown> {
    const inputs: Record<string, unknown> = {};
    for (const role of step.dynamicInputRoles ?? []) {
      const value = Object.hasOwn(state, role) ? state[role] : undefined;
      if (value === undefined) {
        throw new Error(
          `Step '${step.name}' requires dynamic input role '${role}' but TaskState has no value for it`,
        );
      }
      inputs[role] = value;
    }
    return inputs;
  }

  private validateOutputs(step: Step, state: TaskState): void {
    const missing = (step.outputRoles ?? []).filter(
      (role) => !Object.hasOwn(state, role) || state[role] === undefined,
    );
    if (missing.length > 0) {
      throw new Error(
        `Step '${step.name}' did not produce declared output role(s): ${missing.join(', ')}`,
      );
    }
  }

  private async fetchKnowledge(
    step: Step,
    context: RuntimeContext,
    task: TaskConfig,
  ): Promise<FetchedKnowledge> {
    const refs = step.inputRoles ?? [];
    const queries = step.knowledgeSearches ?? [];
    const catalog = context.catalog;

    let refResults: ModelContent[] = [];
    if (refs.length > 0) {
      if (!catalog) {
        throw new Error(
          `Step '${step.name}' requires knowledge refs but no catalog is configured in RuntimeContext`,
        );
      }
      const resolvedPaths = refs.map((role) => resolveRolePath(role, step, task));
      refResults = await Promise.all(resolvedPaths.map((path) => catalog.getModel(path)));
    }

    // Semantic search deferred to #18 — return empty stubs matching prior behavior.
    const searchResults = queries.map(() => ({ content: '', version: '' }));

    const knowledgeRefs: KnowledgeRef[] = [
      ...refs.map((role, i) => ({ id: role, version: refResults[i].version })),
      ...queries.map((query, i) => ({ id: query, version: searchResults[i].version })),
    ];

    const knowledgeText = [...refResults, ...searchResults]
      .map((r) => r.content)
      .filter((text) => text.length > 0)
      .join('\n\n---\n\n');

    return { knowledgeText, knowledgeRefs };
  }

  private async infer(
    psm: Method,
    state: TaskState,
    step: Step,
    knowledgeText: string,
    inputs: Record<string, unknown>,
    context: RuntimeContext,
    stage: StageTag | undefined,
  ): Promise<unknown> {
    const prompt = psm.buildPrompt(step, state, knowledgeText, context.explain, inputs);
    const id = step.id ?? 'default';
    const provider = this.inferences[id];
    if (!provider) {
      throw new Error(`No inference provider registered for id '${id}'.`);
    }
    const raw = await provider.infer(prompt, { explain: context.explain });
    const parsed = parseJsonValue(raw);

    if (!context.explain) {
      return parsed;
    }

    const { result, explanation } = unwrapExplanation(parsed);
    if (explanation !== undefined) {
      const key = uniqueExplanationKey(
        context.explanations,
        explanationKey(step.name, stage),
        stage,
      );
      context.explanations[key] = explanation;
      context.logger?.info(`[${key}] ${explanation}`);
    }
    return result;
  }
}

/**
 * Maps a step's knowledge role to the catalog id it is read from. A task that declares
 * `roleMappings` must map every role its steps use; only a task with no mapping table at all falls
 * back to using the role name itself as the id.
 */
function resolveRolePath(role: string, step: Step, task: TaskConfig): string {
  if (task.roleMappings === undefined) {
    return role;
  }
  if (!Object.hasOwn(task.roleMappings, role)) {
    throw new Error(
      `Step '${step.name}' needs role '${role}' but task '${task.name}' does not map it in role-mappings`,
    );
  }
  return task.roleMappings[role];
}

/** Keys explanations by the stage path (root first) so same-named steps in different stages do not collide. */
function explanationKey(stepName: string, stage: StageTag | undefined): string {
  if (!stage) {
    return stepName;
  }
  const path: string[] = [];
  for (let current: StageTag | undefined = stage; current; current = current.parent) {
    path.unshift(current.name);
  }
  return [...path, stepName].join('/');
}

/**
 * Inside a chain, stages may share a name (e.g. the same task used twice). Rather than overwrite an
 * earlier explanation, later ones get a `#2`, `#3`, ... suffix. Outside a chain the key is unchanged.
 */
function uniqueExplanationKey(
  explanations: Record<string, string>,
  key: string,
  stage: StageTag | undefined,
): string {
  if (!stage || !Object.hasOwn(explanations, key)) {
    return key;
  }
  let n = 2;
  while (Object.hasOwn(explanations, `${key}#${n}`)) {
    n += 1;
  }
  return `${key}#${n}`;
}

function isInferenceProvider(
  v: InferenceProvider | Record<string, InferenceProvider>,
): v is InferenceProvider {
  return typeof (v as InferenceProvider).infer === 'function';
}
