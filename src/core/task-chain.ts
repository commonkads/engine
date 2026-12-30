import type { RuntimeContext } from './context.js';
import { ChainExecutionError, TaskExecutionError } from './errors.js';
import type { DelegatingMethod } from './delegating-method.js';
import type { RuntimeEngine } from './engine.js';
import type { TaskState } from '../lang/task-state.js';
import type { Step } from './step.js';
import type { StageTag } from './stage-tag.js';
import type { TaskConfig } from './task.js';

/** One stage of a TaskChain. `mapOutput` converts this stage's output into the next stage's input. */
export interface ChainStage {
  taskConfig: TaskConfig;
  /** Labels audit and timing entries and error messages. Defaults to `taskConfig.name`. */
  name?: string;
  mapOutput?: (output: unknown) => unknown;
}

/**
 * Runs several tasks in sequence, passing each stage's output to the next as
 * input. Each stage runs through `RuntimeEngine.execute`, so the shared
 * RuntimeContext collects audit, timing, and explanation data for every stage.
 */
export class TaskChain implements DelegatingMethod {
  private readonly stages: readonly ChainStage[];

  constructor(stages: readonly ChainStage[]) {
    if (stages.length === 0) {
      throw new Error('TaskChain requires at least one stage');
    }
    this.stages = [...stages];
  }

  /** Runs the chain without an enclosing engine call; `engine` supplies the inference providers. */
  async execute<TOutput = unknown>(
    input: unknown,
    context: RuntimeContext,
    engine: RuntimeEngine,
  ): Promise<TOutput> {
    return (await this.runDelegated(input, context, engine)) as TOutput;
  }

  async runDelegated(
    input: unknown,
    context: RuntimeContext,
    engine: RuntimeEngine,
    stage?: StageTag,
  ): Promise<unknown> {
    const lastIndex = this.stages.length - 1;
    let current = input;
    let output: unknown;
    for (const [index, chainStage] of this.stages.entries()) {
      const tag = stageTag(index, chainStage, stage);
      output = await this.runStage(chainStage, tag, current, context, engine);
      if (index < lastIndex) {
        current = this.mapForNextStage(chainStage, tag, output);
      }
    }
    return output;
  }

  private async runStage(
    chainStage: ChainStage,
    tag: StageTag,
    input: unknown,
    context: RuntimeContext,
    engine: RuntimeEngine,
  ): Promise<unknown> {
    try {
      return await engine.execute(chainStage.taskConfig, input, context, { stage: tag });
    } catch (error) {
      const step = error instanceof TaskExecutionError ? error.step : '';
      throw new ChainExecutionError(tag.index, tag.name, error, step);
    }
  }

  private mapForNextStage(chainStage: ChainStage, tag: StageTag, output: unknown): unknown {
    if (!chainStage.mapOutput) {
      return output;
    }
    try {
      return chainStage.mapOutput(output);
    } catch (error) {
      throw new ChainExecutionError(tag.index, tag.name, error);
    }
  }

  /** Returns a new TaskConfig that runs this chain as a single task, for use as a stage of another chain. */
  toTaskConfig(name: string): TaskConfig {
    return { name, psm: this };
  }

  initializeState(): TaskState {
    return directCallError();
  }

  getNextStep(): Step | null {
    return directCallError();
  }

  buildPrompt(): string {
    return directCallError();
  }

  updateState(): void {
    directCallError();
  }

  mapOutput(): unknown {
    return directCallError();
  }
}

function stageTag(index: number, chainStage: ChainStage, parent: StageTag | undefined): StageTag {
  return {
    index,
    name: chainStage.name ?? chainStage.taskConfig.name,
    ...(parent ? { parent } : {}),
  };
}

function directCallError(): never {
  throw new Error('TaskChain must be run via RuntimeEngine.execute or TaskChain.execute');
}
