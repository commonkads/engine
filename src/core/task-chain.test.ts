import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

import { RuntimeContext } from './context.js';
import { RuntimeEngine } from './engine.js';
import { ChainExecutionError, TaskExecutionError, TaskInputValidationError } from './errors.js';
import type { InferenceOptions } from './inference-options.js';
import type { InferenceProvider } from './inference-provider.js';
import type { Method } from '../lang/method.js';
import type { Step } from './step.js';
import { TaskChain } from './task-chain.js';
import type { TaskConfig } from './task.js';
import type { TaskState } from '../lang/task-state.js';

/**
 * One non-deterministic step whose prompt is the JSON-encoded state input.
 * The fake provider echoes that prompt back, so a stage's output records
 * exactly what it received.
 */
class EchoPsm implements Method {
  constructor(private readonly stepName: string = 'llm') {}

  initializeState(input: unknown): TaskState {
    return { input, completed: [] };
  }

  getNextStep(state: TaskState): Step | null {
    return (state.completed as string[]).length === 0
      ? { name: this.stepName, deterministic: false }
      : null;
  }

  buildPrompt(_step: Step, state: TaskState): string {
    return JSON.stringify(state.input);
  }

  updateState(state: TaskState, step: string, output: unknown): void {
    (state.completed as string[]).push(step);
    state.output = output;
  }

  mapOutput(state: TaskState): unknown {
    return state.output;
  }
}

function echoTask(
  name: string,
  options: { stepName?: string; inputSchema?: object } = {},
): TaskConfig {
  return { name, psm: new EchoPsm(options.stepName), inputSchema: options.inputSchema };
}

/** Provider that echoes the prompt; wraps the result with an explanation when explain is requested. */
function echoProvider(failOnCall?: number): InferenceProvider {
  let calls = 0;
  return {
    async infer(prompt: string, options?: InferenceOptions): Promise<string> {
      calls++;
      if (calls === failOnCall) {
        throw new Error('inference boom');
      }
      const echoed = JSON.parse(prompt);
      return JSON.stringify(
        options?.explain ? { result: { echoed }, _explanation: 'because' } : { echoed },
      );
    },
  };
}

function enginesFor(provider: InferenceProvider): RuntimeEngine {
  return new RuntimeEngine(provider);
}

async function captureError(promise: Promise<unknown>): Promise<unknown> {
  try {
    await promise;
  } catch (err) {
    return err;
  }
  return undefined;
}

describe('TaskChain — sequencing', () => {
  it('passes each stage output to the next stage and returns the last output', async () => {
    const chain = new TaskChain([
      { taskConfig: echoTask('first') },
      { taskConfig: echoTask('second') },
    ]);

    const result = await chain.execute({ x: 1 }, new RuntimeContext(), enginesFor(echoProvider()));

    assert.deepStrictEqual(result, { echoed: { echoed: { x: 1 } } });
  });

  it('applies mapOutput on every stage except the last', async () => {
    let lastMapCalls = 0;
    const wrap = (output: unknown): unknown => ({ wrapped: output });
    const chain = new TaskChain([
      { taskConfig: echoTask('first'), mapOutput: wrap },
      { taskConfig: echoTask('second'), mapOutput: wrap },
      {
        taskConfig: echoTask('third'),
        mapOutput: (output) => {
          lastMapCalls++;
          return output;
        },
      },
    ]);

    const result = await chain.execute({ x: 1 }, new RuntimeContext(), enginesFor(echoProvider()));

    assert.deepStrictEqual(result, {
      echoed: { wrapped: { echoed: { wrapped: { echoed: { x: 1 } } } } },
    });
    assert.strictEqual(lastMapCalls, 0);
  });

  it('runs a chain through RuntimeEngine.execute via toTaskConfig', async () => {
    const chain = new TaskChain([{ taskConfig: echoTask('first') }]);
    const engine = enginesFor(echoProvider());

    const result = await engine.execute(
      chain.toTaskConfig('outer'),
      { x: 1 },
      new RuntimeContext(),
    );

    assert.deepStrictEqual(result, { echoed: { x: 1 } });
  });

  it('rejects an empty stage list in the constructor', () => {
    assert.throws(() => new TaskChain([]), { message: 'TaskChain requires at least one stage' });
  });

  it('throws when a Method member is called directly on the chain', () => {
    const chain = new TaskChain([{ taskConfig: echoTask('first') }]);

    assert.throws(() => chain.initializeState(), {
      message: 'TaskChain must be run via RuntimeEngine.execute or TaskChain.execute',
    });
  });
});

describe('TaskChain — stage tags and naming', () => {
  it('tags audit log entries with the index and name of every stage in order', async () => {
    const chain = new TaskChain([
      { taskConfig: echoTask('a'), name: 'first' },
      { taskConfig: echoTask('b'), name: 'second' },
      { taskConfig: echoTask('c'), name: 'third' },
    ]);
    const context = new RuntimeContext({ enableAuditLog: true });

    await chain.execute({ x: 1 }, context, enginesFor(echoProvider()));

    assert.deepStrictEqual(
      context.auditLog?.map((entry) => [entry.stage?.index, entry.stage?.name]),
      [
        [0, 'first'],
        [1, 'second'],
        [2, 'third'],
      ],
    );
  });

  it('tags timing entries with the stage of every step', async () => {
    const chain = new TaskChain([{ taskConfig: echoTask('a') }, { taskConfig: echoTask('b') }]);
    const context = new RuntimeContext({ enableTimings: true });

    await chain.execute({ x: 1 }, context, enginesFor(echoProvider()));

    assert.deepStrictEqual(
      context.timings?.map((timing) => timing.stage?.index),
      [0, 1],
    );
  });

  it('defaults a stage name to its taskConfig name', async () => {
    const chain = new TaskChain([{ taskConfig: echoTask('diagnose') }]);
    const context = new RuntimeContext({ enableAuditLog: true });

    await chain.execute({ x: 1 }, context, enginesFor(echoProvider()));

    assert.strictEqual(context.auditLog?.[0].stage?.name, 'diagnose');
  });

  it('uses an explicit stage name in place of the taskConfig name', async () => {
    const chain = new TaskChain([{ taskConfig: echoTask('diagnose'), name: 'triage' }]);
    const context = new RuntimeContext({ enableAuditLog: true });

    await chain.execute({ x: 1 }, context, enginesFor(echoProvider()));

    assert.strictEqual(context.auditLog?.[0].stage?.name, 'triage');
  });

  it('keys explanations by stage and step so same-named steps in different stages do not collide', async () => {
    const chain = new TaskChain([
      { taskConfig: echoTask('a'), name: 'first' },
      { taskConfig: echoTask('b'), name: 'second' },
    ]);
    const context = new RuntimeContext({ explain: true });

    await chain.execute({ x: 1 }, context, enginesFor(echoProvider()));

    assert.deepStrictEqual(Object.keys(context.explanations).sort(), ['first/llm', 'second/llm']);
  });
  it('keeps every explanation when stages share a name, suffixing later keys', async () => {
    const chain = new TaskChain([
      { taskConfig: echoTask('a'), name: 'same' },
      { taskConfig: echoTask('b'), name: 'same' },
      { taskConfig: echoTask('c'), name: 'same' },
    ]);
    const context = new RuntimeContext({ explain: true });

    await chain.execute({ x: 1 }, context, enginesFor(echoProvider()));

    assert.deepStrictEqual(Object.keys(context.explanations).sort(), [
      'same/llm',
      'same/llm#2',
      'same/llm#3',
    ]);
  });
});

describe('TaskChain — errors', () => {
  it('throws a ChainExecutionError that is also a TaskExecutionError when stage 2 inference fails', async () => {
    const chain = new TaskChain([
      { taskConfig: echoTask('a'), name: 'first' },
      { taskConfig: echoTask('b'), name: 'second' },
    ]);

    const caught = await captureError(
      chain.execute({ x: 1 }, new RuntimeContext(), enginesFor(echoProvider(2))),
    );

    assert.ok(caught instanceof ChainExecutionError);
    assert.ok(caught instanceof TaskExecutionError);
  });

  it('reports the failing stage index, stage name, and step', async () => {
    const chain = new TaskChain([
      { taskConfig: echoTask('a'), name: 'first' },
      { taskConfig: echoTask('b'), name: 'second' },
    ]);

    const caught = (await captureError(
      chain.execute({ x: 1 }, new RuntimeContext(), enginesFor(echoProvider(2))),
    )) as ChainExecutionError;

    assert.strictEqual(caught.stageIndex, 1);
    assert.strictEqual(caught.stageName, 'second');
    assert.strictEqual(caught.step, 'llm');
  });

  it('names the stage and the step in the error message', async () => {
    const chain = new TaskChain([
      { taskConfig: echoTask('a'), name: 'first' },
      { taskConfig: echoTask('b'), name: 'second' },
    ]);

    const caught = await captureError(
      chain.execute({ x: 1 }, new RuntimeContext(), enginesFor(echoProvider(2))),
    );

    assert.match(
      (caught as Error).message,
      /Chain stage 1 "second" failed at step "llm": .*inference boom/,
    );
  });

  it('throws a ChainExecutionError with an empty step when mapOutput throws on stage 1', async () => {
    const chain = new TaskChain([
      {
        taskConfig: echoTask('a'),
        mapOutput: () => {
          throw new Error('bad mapping');
        },
      },
      { taskConfig: echoTask('b') },
    ]);

    const caught = (await captureError(
      chain.execute({ x: 1 }, new RuntimeContext(), enginesFor(echoProvider())),
    )) as ChainExecutionError;

    assert.ok(caught instanceof ChainExecutionError);
    assert.strictEqual(caught.stageIndex, 0);
    assert.strictEqual(caught.step, '');
  });

  it('throws a ChainExecutionError whose cause is TaskInputValidationError when stage 2 input is invalid', async () => {
    const chain = new TaskChain([
      { taskConfig: echoTask('a') },
      {
        taskConfig: echoTask('b', { inputSchema: { type: 'object', required: ['x'] } }),
      },
    ]);

    const caught = (await captureError(
      chain.execute({ x: 1 }, new RuntimeContext(), enginesFor(echoProvider())),
    )) as ChainExecutionError;

    assert.ok(caught instanceof ChainExecutionError);
    assert.ok(caught.cause instanceof TaskInputValidationError);
  });
});

describe('TaskChain — nesting', () => {
  function buildNestedChains(): { outer: TaskChain; innerStepName: string } {
    const innerStepName = 'inner-llm';
    const inner = new TaskChain([
      { taskConfig: echoTask('inner-task', { stepName: innerStepName }), name: 'inner-stage' },
    ]);
    const outer = new TaskChain([
      { taskConfig: inner.toTaskConfig('inner'), name: 'inner' },
      { taskConfig: echoTask('after') },
    ]);
    return { outer, innerStepName };
  }

  it('tags nested stages with the enclosing stage as parent', async () => {
    const { outer } = buildNestedChains();
    const context = new RuntimeContext({ enableAuditLog: true });
    const engine = enginesFor(echoProvider());

    await engine.execute(outer.toTaskConfig('outer'), { x: 1 }, context);

    assert.deepStrictEqual(context.auditLog?.[0].stage?.parent, { index: 0, name: 'inner' });
  });

  it('surfaces an inner failure as an outer ChainExecutionError whose cause is the inner error', async () => {
    const { outer } = buildNestedChains();
    const engine = enginesFor(echoProvider(1));

    const caught = (await captureError(
      engine.execute(outer.toTaskConfig('outer'), { x: 1 }, new RuntimeContext()),
    )) as ChainExecutionError;

    assert.ok(caught.cause instanceof ChainExecutionError);
  });

  it('reports the inner step name as the outer error step', async () => {
    const { outer, innerStepName } = buildNestedChains();
    const engine = enginesFor(echoProvider(1));

    const caught = (await captureError(
      engine.execute(outer.toTaskConfig('outer'), { x: 1 }, new RuntimeContext()),
    )) as ChainExecutionError;

    assert.strictEqual(caught.step, innerStepName);
  });
});

describe('TaskChain — output schema', () => {
  it('wraps a stage outputSchema violation in a ChainExecutionError naming the stage', async () => {
    const chain = new TaskChain([
      {
        taskConfig: { ...echoTask('a'), outputSchema: { type: 'object', required: ['nope'] } },
        name: 'first',
      },
      { taskConfig: echoTask('b'), name: 'second' },
    ]);

    const caught = await captureError(
      chain.execute({ x: 1 }, new RuntimeContext(), enginesFor(echoProvider())),
    );

    assert.ok(caught instanceof ChainExecutionError);
    assert.strictEqual((caught as ChainExecutionError).stageIndex, 0);
    assert.strictEqual((caught as ChainExecutionError).stageName, 'first');
    assert.match((caught as ChainExecutionError).message, /output failed schema validation/);
  });
});
