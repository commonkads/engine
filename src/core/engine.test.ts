import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

import { RuntimeContext } from './context.js';
import { RuntimeEngine } from './engine.js';
import {
  TaskExecutionError,
  TaskInputValidationError,
  TaskOutputValidationError,
} from './errors.js';
import type { DelegatingMethod } from './delegating-method.js';
import type { StageTag } from './stage-tag.js';
import type { ICatalog, ModelContent } from '../catalog/i-catalog.js';
import type {
  InferenceProvider,
  InferenceOptions,
  Method,
  Step,
  TaskState,
} from '@commonkads/engine';
import type { TaskConfig } from './task.js';

class FakeCatalog implements ICatalog {
  constructor(private readonly models: Record<string, ModelContent> = {}) {}

  async getTask(_id: string): Promise<TaskConfig> {
    throw new Error('getTask not used in engine tests');
  }

  async getModel(id: string): Promise<ModelContent> {
    const m = this.models[id];
    if (!m) throw new Error(`no such fake model: ${id}`);
    return m;
  }
}

/** Two-step PSM: a deterministic "det" step, then a non-deterministic "llm" step. */
class FakePsm implements Method {
  initializeState(input: unknown): TaskState {
    return { input, completed: [] };
  }

  getNextStep(state: TaskState): Step | null {
    const completed = state.completed as string[];
    if (completed.length === 0) {
      return { name: 'det', deterministic: true, inputRoles: ['a.txt'] };
    }
    if (completed.length === 1) {
      return {
        name: 'llm',
        deterministic: false,
        inputRoles: ['b.txt'],
        knowledgeSearches: ['q1'],
      };
    }
    return null;
  }

  buildPrompt(
    step: Step,
    _state: TaskState,
    knowledgeText: string,
    _explain: boolean,
    _inputs: Record<string, unknown>,
  ): string {
    return `PROMPT[${step.name}]:${knowledgeText}`;
  }

  updateState(state: TaskState, step: string, output: unknown): void {
    (state.completed as string[]).push(step);
    state[`${step}Output`] = output;
  }

  mapOutput(state: TaskState): unknown {
    return state;
  }
}

function buildEngine(infer: InferenceProvider['infer']) {
  const catalog = new FakeCatalog({
    'a.txt': { content: 'A-CONTENT', version: 'va' },
    'b.txt': { content: 'B-CONTENT', version: 'vb' },
  });
  const inference: InferenceProvider = { infer };
  return { engine: new RuntimeEngine(inference), catalog };
}

describe('RuntimeEngine', () => {
  it('runs the deterministic step with knowledge text passed directly, and the LLM step via inference', async () => {
    let capturedPrompt = '';
    const { engine, catalog } = buildEngine(async (prompt) => {
      capturedPrompt = prompt;
      return JSON.stringify({ ok: true });
    });

    const context = new RuntimeContext({ catalog });
    const result = (await engine.execute(
      { name: 'fake', psm: new FakePsm() },
      { x: 1 },
      context,
    )) as TaskState;

    assert.strictEqual(result.detOutput, 'A-CONTENT');
    assert.strictEqual(capturedPrompt, 'PROMPT[llm]:B-CONTENT');
    assert.deepStrictEqual(result.llmOutput, { ok: true });
    assert.deepStrictEqual(result.completed, ['det', 'llm']);
  });

  it('unwraps the explain wrapper and stores the explanation on the context', async () => {
    const { engine, catalog } = buildEngine(async (_prompt, _options?: InferenceOptions) =>
      JSON.stringify({ result: { ok: true }, _explanation: 'because reasons' }),
    );

    const context = new RuntimeContext({ explain: true, catalog });
    const result = (await engine.execute(
      { name: 'fake', psm: new FakePsm() },
      {},
      context,
    )) as TaskState;

    assert.deepStrictEqual(result.llmOutput, { ok: true });
    assert.strictEqual(context.explanations.llm, 'because reasons');
  });

  it('records an audit log entry and a timing entry per step when enabled', async () => {
    const { engine, catalog } = buildEngine(async () => JSON.stringify({ ok: true }));
    const context = new RuntimeContext({ enableAuditLog: true, enableTimings: true, catalog });

    await engine.execute({ name: 'fake', psm: new FakePsm() }, {}, context);

    assert.deepStrictEqual(context.auditLog, [
      { step: 'det', deterministic: true, knowledgeRefs: [{ id: 'a.txt', version: 'va' }] },
      {
        step: 'llm',
        deterministic: false,
        knowledgeRefs: [
          { id: 'b.txt', version: 'vb' },
          { id: 'q1', version: '' },
        ],
      },
    ]);
    assert.strictEqual(context.timings?.length, 2);
    for (const timing of context.timings!) {
      assert.strictEqual(typeof timing.startedAt, 'number');
      assert.ok(timing.durationMs >= 0);
    }
  });

  it('leaves auditLog and timings undefined when not enabled', async () => {
    const { engine, catalog } = buildEngine(async () => JSON.stringify({ ok: true }));
    const context = new RuntimeContext({ catalog });

    await engine.execute({ name: 'fake', psm: new FakePsm() }, {}, context);

    assert.strictEqual(context.auditLog, undefined);
    assert.strictEqual(context.timings, undefined);
  });

  it('wraps a thrown inference error in a TaskExecutionError naming the failing step', async () => {
    const { engine, catalog } = buildEngine(async () => {
      throw new Error('boom');
    });
    const context = new RuntimeContext({ catalog });

    let caught: unknown;
    try {
      await engine.execute({ name: 'fake', psm: new FakePsm() }, {}, context);
    } catch (error) {
      caught = error;
    }

    assert.ok(caught instanceof TaskExecutionError);
    assert.strictEqual((caught as TaskExecutionError).step, 'llm');
    assert.ok((caught as TaskExecutionError).cause instanceof Error);
  });

  it('routes a step with id to the named provider, not the default', async () => {
    let defaultCalled = false;
    let namedCalled = false;

    class SingleStepPsm implements Method {
      initializeState(input: unknown): TaskState {
        return { input, completed: [] };
      }
      getNextStep(state: TaskState): Step | null {
        return (state.completed as string[]).length === 0
          ? { name: 'named', deterministic: false, id: 'fast' }
          : null;
      }
      buildPrompt(
        _step: Step,
        _state: TaskState,
        _knowledgeText: string,
        _explain: boolean,
        _inputs: Record<string, unknown>,
      ): string {
        return 'PROMPT';
      }
      updateState(state: TaskState, step: string): void {
        (state.completed as string[]).push(step);
      }
      mapOutput(state: TaskState): unknown {
        return state;
      }
    }

    const engine = new RuntimeEngine({
      default: {
        infer: async () => {
          defaultCalled = true;
          return JSON.stringify({});
        },
      },
      fast: {
        infer: async () => {
          namedCalled = true;
          return JSON.stringify({});
        },
      },
    });

    await engine.execute({ name: 'test', psm: new SingleStepPsm() }, {}, new RuntimeContext());

    assert.strictEqual(defaultCalled, false);
    assert.strictEqual(namedCalled, true);
  });

  it('throws TaskExecutionError when step id is not registered', async () => {
    class MissingIdPsm implements Method {
      initializeState(input: unknown): TaskState {
        return { input, completed: [] };
      }
      getNextStep(state: TaskState): Step | null {
        return (state.completed as string[]).length === 0
          ? { name: 'bad', deterministic: false, id: 'missing' }
          : null;
      }
      buildPrompt(
        _step: Step,
        _state: TaskState,
        _knowledgeText: string,
        _explain: boolean,
        _inputs: Record<string, unknown>,
      ): string {
        return 'PROMPT';
      }
      updateState(state: TaskState, step: string): void {
        (state.completed as string[]).push(step);
      }
      mapOutput(state: TaskState): unknown {
        return state;
      }
    }

    const engine = new RuntimeEngine({ infer: async () => JSON.stringify({}) });

    let caught: unknown;
    try {
      await engine.execute({ name: 'test', psm: new MissingIdPsm() }, {}, new RuntimeContext());
    } catch (err) {
      caught = err;
    }

    assert.ok(caught instanceof TaskExecutionError);
    assert.ok((caught as TaskExecutionError).cause instanceof Error);
    assert.ok(((caught as TaskExecutionError).cause as Error).message.includes('missing'));
  });
  it('resolves role names to file paths before fetching knowledge', async () => {
    class RoleRefPsm implements Method {
      initializeState(input: unknown): TaskState {
        return { input, completed: [] };
      }
      getNextStep(state: TaskState): Step | null {
        return (state.completed as string[]).length === 0
          ? { name: 'det', deterministic: true, inputRoles: ['norms'] }
          : null;
      }
      buildPrompt(
        _step: Step,
        _state: TaskState,
        _knowledgeText: string,
        _explain: boolean,
        _inputs: Record<string, unknown>,
      ): string {
        return 'PROMPT';
      }
      updateState(state: TaskState, step: string, output: unknown): void {
        (state.completed as string[]).push(step);
        state[`${step}Output`] = output;
      }
      mapOutput(state: TaskState): unknown {
        return state;
      }
    }
    const catalog = new FakeCatalog({
      'actual/norms.txt': { content: 'NORMS-CONTENT', version: 'vn' },
    });
    const engine = new RuntimeEngine({ infer: async () => JSON.stringify({}) });
    const task = {
      name: 'roles',
      psm: new RoleRefPsm(),
      roleMappings: { norms: 'actual/norms.txt' },
    };

    const result = (await engine.execute(task, {}, new RuntimeContext({ catalog }))) as TaskState;

    assert.strictEqual(result.detOutput, 'NORMS-CONTENT');
  });

  it('throws at step execution when inputRoles present but no catalog on context', async () => {
    const { engine } = buildEngine(async () => JSON.stringify({ ok: true }));
    const context = new RuntimeContext();

    let caught: unknown;
    try {
      await engine.execute({ name: 'fake', psm: new FakePsm() }, {}, context);
    } catch (err) {
      caught = err;
    }

    assert.ok(caught instanceof TaskExecutionError);
    assert.strictEqual((caught as TaskExecutionError).step, 'det');
    assert.ok(((caught as TaskExecutionError).cause as Error).message.includes('catalog'));
  });
});

describe('RuntimeEngine — schema validation', () => {
  it('skips validation and runs normally when task has no inputSchema', async () => {
    const { engine, catalog } = buildEngine(async () => JSON.stringify({ ok: true }));
    const context = new RuntimeContext({ catalog });
    // No inputSchema on task — should not throw
    const result = await engine.execute({ name: 'fake', psm: new FakePsm() }, { x: 1 }, context);
    assert.ok(result !== undefined);
  });

  it('runs normally when input satisfies the inputSchema', async () => {
    const { engine, catalog } = buildEngine(async () => JSON.stringify({ ok: true }));
    const context = new RuntimeContext({ catalog });
    const task = {
      name: 'fake',
      psm: new FakePsm(),
      inputSchema: { type: 'object', properties: { x: { type: 'number' } } },
    };
    const result = await engine.execute(task, { x: 1 }, context);
    assert.ok(result !== undefined);
  });

  it('throws TaskInputValidationError when input violates the inputSchema', async () => {
    const { engine, catalog } = buildEngine(async () => JSON.stringify({ ok: true }));
    const context = new RuntimeContext({ catalog });
    const task = {
      name: 'fake',
      psm: new FakePsm(),
      inputSchema: { type: 'object', required: ['x'], properties: { x: { type: 'number' } } },
    };

    let caught: unknown;
    try {
      await engine.execute(task, { y: 'wrong' }, context);
    } catch (err) {
      caught = err;
    }

    assert.ok(caught instanceof TaskInputValidationError);
    assert.ok(Array.isArray((caught as TaskInputValidationError).errors));
    assert.ok((caught as TaskInputValidationError).errors.length > 0);
  });

  it('does not throw TaskExecutionError for a schema failure (schema is validated before the loop)', async () => {
    const { engine, catalog } = buildEngine(async () => {
      throw new Error('should not reach inference');
    });
    const context = new RuntimeContext({ catalog });
    const task = {
      name: 'fake',
      psm: new FakePsm(),
      inputSchema: { type: 'object', required: ['required_field'] },
    };

    let caught: unknown;
    try {
      await engine.execute(task, {}, context);
    } catch (err) {
      caught = err;
    }

    assert.ok(caught instanceof TaskInputValidationError);
  });
});

/** Single-step PSM whose step declaration, prompt inputs, and state writes are set per test. */
class ConfigurableStepPsm implements Method {
  capturedInputs: Record<string, unknown> | undefined;

  constructor(
    private readonly step: Step,
    private readonly writes: Record<string, unknown> = {},
  ) {}

  initializeState(input: unknown): TaskState {
    return { ...(input as Record<string, unknown>), completed: [] };
  }

  getNextStep(state: TaskState): Step | null {
    return (state.completed as string[]).length === 0 ? this.step : null;
  }

  buildPrompt(
    _step: Step,
    _state: TaskState,
    _knowledgeText: string,
    _explain: boolean,
    inputs: Record<string, unknown>,
  ): string {
    this.capturedInputs = inputs;
    return 'PROMPT';
  }

  updateState(state: TaskState, step: string): void {
    (state.completed as string[]).push(step);
    Object.assign(state, this.writes);
  }

  mapOutput(state: TaskState): unknown {
    return state;
  }
}

async function captureError(promise: Promise<unknown>): Promise<unknown> {
  try {
    await promise;
  } catch (err) {
    return err;
  }
  return undefined;
}

describe('RuntimeEngine — dynamic input routing', () => {
  it('passes the TaskState value of a dynamic input role to buildPrompt as inputs', async () => {
    const psm = new ConfigurableStepPsm({
      name: 'llm',
      deterministic: false,
      dynamicInputRoles: ['x'],
    });
    const engine = new RuntimeEngine({ infer: async () => JSON.stringify({}) });

    await engine.execute({ name: 'test', psm }, { x: 5 }, new RuntimeContext());

    assert.deepStrictEqual(psm.capturedInputs, { x: 5 });
  });

  it('throws TaskExecutionError naming the step and role when a dynamic input is missing', async () => {
    const psm = new ConfigurableStepPsm({
      name: 'llm',
      deterministic: false,
      dynamicInputRoles: ['missingRole'],
    });
    const engine = new RuntimeEngine({ infer: async () => JSON.stringify({}) });

    const caught = await captureError(
      engine.execute({ name: 'test', psm }, {}, new RuntimeContext()),
    );

    assert.ok(caught instanceof TaskExecutionError);
    assert.strictEqual((caught as TaskExecutionError).step, 'llm');
    assert.strictEqual(
      ((caught as TaskExecutionError).cause as Error).message,
      "Step 'llm' requires dynamic input role 'missingRole' but TaskState has no value for it",
    );
  });

  it('treats an inherited property name as a missing dynamic input', async () => {
    const psm = new ConfigurableStepPsm({
      name: 'llm',
      deterministic: false,
      dynamicInputRoles: ['constructor'],
    });
    const engine = new RuntimeEngine({ infer: async () => JSON.stringify({}) });

    const caught = await captureError(
      engine.execute({ name: 'test', psm }, {}, new RuntimeContext()),
    );

    assert.ok(caught instanceof TaskExecutionError);
    assert.strictEqual(
      ((caught as TaskExecutionError).cause as Error).message,
      "Step 'llm' requires dynamic input role 'constructor' but TaskState has no value for it",
    );
  });

  it('does not call inference or the catalog when a dynamic input is missing', async () => {
    let inferCalls = 0;
    let catalogCalls = 0;
    const psm = new ConfigurableStepPsm({
      name: 'llm',
      deterministic: false,
      inputRoles: ['a.txt'],
      dynamicInputRoles: ['missingRole'],
    });
    const catalog = {
      getTask: async (): Promise<TaskConfig> => {
        throw new Error('unused');
      },
      getModel: async (): Promise<ModelContent> => {
        catalogCalls++;
        return { content: '', version: '' };
      },
    };
    const engine = new RuntimeEngine({
      infer: async () => {
        inferCalls++;
        return JSON.stringify({});
      },
    });

    await captureError(engine.execute({ name: 'test', psm }, {}, new RuntimeContext({ catalog })));

    assert.strictEqual(inferCalls, 0);
    assert.strictEqual(catalogCalls, 0);
  });

  it('passes an empty inputs object to buildPrompt when the step declares no dynamic inputs', async () => {
    const psm = new ConfigurableStepPsm({ name: 'llm', deterministic: false });
    const engine = new RuntimeEngine({ infer: async () => JSON.stringify({}) });

    await engine.execute({ name: 'test', psm }, { x: 1 }, new RuntimeContext());

    assert.deepStrictEqual(psm.capturedInputs, {});
  });
});

describe('RuntimeEngine — output role validation', () => {
  it('throws TaskExecutionError listing every output role missing from state', async () => {
    const psm = new ConfigurableStepPsm(
      { name: 'conclude', deterministic: true, outputRoles: ['a', 'b'] },
      {},
    );
    const engine = new RuntimeEngine({ infer: async () => JSON.stringify({}) });

    const caught = await captureError(
      engine.execute({ name: 'test', psm }, {}, new RuntimeContext()),
    );

    assert.ok(caught instanceof TaskExecutionError);
    assert.strictEqual((caught as TaskExecutionError).step, 'conclude');
    assert.strictEqual(
      ((caught as TaskExecutionError).cause as Error).message,
      "Step 'conclude' did not produce declared output role(s): a, b",
    );
  });

  it('treats an inherited property name as a missing output role', async () => {
    const psm = new ConfigurableStepPsm({
      name: 'llm',
      deterministic: false,
      outputRoles: ['toString'],
    });
    const engine = new RuntimeEngine({ infer: async () => JSON.stringify({}) });

    const caught = await captureError(
      engine.execute({ name: 'test', psm }, {}, new RuntimeContext()),
    );

    assert.ok(caught instanceof TaskExecutionError);
    assert.strictEqual(
      ((caught as TaskExecutionError).cause as Error).message,
      "Step 'llm' did not produce declared output role(s): toString",
    );
  });

  it('accepts output roles whose values are null, false, 0, empty string, or empty array', async () => {
    const psm = new ConfigurableStepPsm(
      { name: 'llm', deterministic: false, outputRoles: ['n', 'f', 'z', 's', 'arr'] },
      { n: null, f: false, z: 0, s: '', arr: [] },
    );
    const engine = new RuntimeEngine({ infer: async () => JSON.stringify({}) });

    const caught = await captureError(
      engine.execute({ name: 'test', psm }, {}, new RuntimeContext()),
    );

    assert.strictEqual(caught, undefined);
  });

  it('validates outputs of deterministic steps', async () => {
    const psm = new ConfigurableStepPsm({
      name: 'det',
      deterministic: true,
      outputRoles: ['never'],
    });
    const engine = new RuntimeEngine({ infer: async () => JSON.stringify({}) });

    const caught = await captureError(
      engine.execute({ name: 'test', psm }, {}, new RuntimeContext()),
    );

    assert.ok(caught instanceof TaskExecutionError);
    assert.strictEqual(
      ((caught as TaskExecutionError).cause as Error).message,
      "Step 'det' did not produce declared output role(s): never",
    );
  });

  it('runs a step with neither dynamic inputs nor output roles without validation errors', async () => {
    const psm = new ConfigurableStepPsm({ name: 'llm', deterministic: false });
    const engine = new RuntimeEngine({ infer: async () => JSON.stringify({ ok: true }) });

    const caught = await captureError(
      engine.execute({ name: 'test', psm }, {}, new RuntimeContext()),
    );

    assert.strictEqual(caught, undefined);
  });
});

describe('RuntimeEngine — stage tagging', () => {
  const diagStage: StageTag = { index: 1, name: 'diag' };

  it('puts the stage on every audit and timing entry when a stage is given', async () => {
    const { engine, catalog } = buildEngine(async () => JSON.stringify({ ok: true }));
    const context = new RuntimeContext({ enableAuditLog: true, enableTimings: true, catalog });

    await engine.execute({ name: 'fake', psm: new FakePsm() }, {}, context, { stage: diagStage });

    assert.deepStrictEqual(
      context.auditLog?.map((entry) => entry.stage),
      [diagStage, diagStage],
    );
    assert.deepStrictEqual(
      context.timings?.map((timing) => timing.stage),
      [diagStage, diagStage],
    );
  });

  it('keys explanations by the stage name and step name', async () => {
    const { engine, catalog } = buildEngine(async () =>
      JSON.stringify({ result: { ok: true }, _explanation: 'because' }),
    );
    const context = new RuntimeContext({ explain: true, catalog });

    await engine.execute({ name: 'fake', psm: new FakePsm() }, {}, context, { stage: diagStage });

    assert.strictEqual(context.explanations['diag/llm'], 'because');
  });

  it('keys explanations by the full stage path from the root parent', async () => {
    const { engine, catalog } = buildEngine(async () =>
      JSON.stringify({ result: { ok: true }, _explanation: 'because' }),
    );
    const context = new RuntimeContext({ explain: true, catalog });
    const nestedStage: StageTag = { ...diagStage, parent: { index: 0, name: 'outer' } };

    await engine.execute({ name: 'fake', psm: new FakePsm() }, {}, context, {
      stage: nestedStage,
    });

    assert.strictEqual(context.explanations['outer/diag/llm'], 'because');
  });

  it('leaves entries without a stage property and keeps explanation keys unchanged when no options are given', async () => {
    const { engine, catalog } = buildEngine(async () =>
      JSON.stringify({ result: { ok: true }, _explanation: 'because' }),
    );
    const context = new RuntimeContext({
      explain: true,
      enableAuditLog: true,
      enableTimings: true,
      catalog,
    });

    await engine.execute({ name: 'fake', psm: new FakePsm() }, {}, context);

    assert.ok(context.auditLog?.every((entry) => !('stage' in entry)));
    assert.ok(context.timings?.every((timing) => !('stage' in timing)));
    assert.strictEqual(context.explanations.llm, 'because');
  });
});

/** Delegating PSM whose runDelegated behavior is supplied per test. */
class FakeDelegatingPsm implements DelegatingMethod {
  readonly calls: unknown[][] = [];

  constructor(private readonly run: () => Promise<unknown>) {}

  runDelegated(
    input: unknown,
    context: RuntimeContext,
    engine: RuntimeEngine,
    stage?: StageTag,
  ): Promise<unknown> {
    this.calls.push([input, context, engine, stage]);
    return this.run();
  }

  initializeState(): TaskState {
    throw new Error('not used when delegating');
  }

  getNextStep(): Step | null {
    throw new Error('not used when delegating');
  }

  buildPrompt(): string {
    throw new Error('not used when delegating');
  }

  updateState(): void {
    throw new Error('not used when delegating');
  }

  mapOutput(): unknown {
    throw new Error('not used when delegating');
  }
}

describe('RuntimeEngine — delegating methods', () => {
  it('calls runDelegated with the input, context, engine, and stage', async () => {
    const engine = new RuntimeEngine({ infer: async () => JSON.stringify({}) });
    const psm = new FakeDelegatingPsm(async () => 'done');
    const context = new RuntimeContext();
    const stage: StageTag = { index: 0, name: 'first' };

    await engine.execute({ name: 'delegated', psm }, { x: 1 }, context, { stage });

    assert.deepStrictEqual(psm.calls, [[{ x: 1 }, context, engine, stage]]);
  });

  it('returns the value produced by runDelegated', async () => {
    const engine = new RuntimeEngine({ infer: async () => JSON.stringify({}) });
    const psm = new FakeDelegatingPsm(async () => ({ answer: 42 }));

    const result = await engine.execute({ name: 'delegated', psm }, {}, new RuntimeContext());

    assert.deepStrictEqual(result, { answer: 42 });
  });

  it('propagates a rejection from runDelegated without wrapping it in TaskExecutionError', async () => {
    const engine = new RuntimeEngine({ infer: async () => JSON.stringify({}) });
    const failure = new Error('delegate failed');
    const psm = new FakeDelegatingPsm(async () => {
      throw failure;
    });

    const caught = await captureError(
      engine.execute({ name: 'delegated', psm }, {}, new RuntimeContext()),
    );

    assert.strictEqual(caught, failure);
  });
});

describe('RuntimeEngine — output schema enforcement', () => {
  const outputSchema = {
    type: 'object',
    required: ['llmOutput'],
    properties: { llmOutput: { type: 'object', required: ['ok'] } },
  };

  it('returns the result when it satisfies the outputSchema', async () => {
    const { engine, catalog } = buildEngine(async () => JSON.stringify({ ok: true }));
    const result = (await engine.execute(
      { name: 'fake', psm: new FakePsm(), outputSchema },
      {},
      new RuntimeContext({ catalog }),
    )) as TaskState;
    assert.deepStrictEqual(result.llmOutput, { ok: true });
  });

  it('throws TaskOutputValidationError when the result violates the outputSchema', async () => {
    const { engine, catalog } = buildEngine(async () => JSON.stringify({ unexpected: 1 }));
    let caught: unknown;
    try {
      await engine.execute(
        { name: 'fake', psm: new FakePsm(), outputSchema },
        {},
        new RuntimeContext({ catalog }),
      );
    } catch (err) {
      caught = err;
    }
    assert.ok(caught instanceof TaskOutputValidationError);
    assert.ok((caught as TaskOutputValidationError).errors.length > 0);
  });

  it('does not enforce anything when no outputSchema is declared', async () => {
    const { engine, catalog } = buildEngine(async () => JSON.stringify({ unexpected: 1 }));
    await engine.execute({ name: 'fake', psm: new FakePsm() }, {}, new RuntimeContext({ catalog }));
  });

  it('enforces the outputSchema on delegating methods too', async () => {
    const delegating: DelegatingMethod = {
      initializeState: () => ({}),
      getNextStep: () => null,
      buildPrompt: () => '',
      updateState: () => undefined,
      mapOutput: () => undefined,
      runDelegated: async () => ({ wrong: true }),
    };
    const { engine, catalog } = buildEngine(async () => '{}');
    await assert.rejects(
      () =>
        engine.execute(
          { name: 'chain', psm: delegating, outputSchema: { type: 'object', required: ['right'] } },
          {},
          new RuntimeContext({ catalog }),
        ),
      TaskOutputValidationError,
    );
  });

  it('reuses one compiled validator across runs of the same task', async () => {
    const { engine, catalog } = buildEngine(async () => JSON.stringify({ ok: true }));
    const task = {
      name: 'fake',
      psm: new FakePsm(),
      outputSchema,
      inputSchema: { type: 'object' },
    };
    for (let i = 0; i < 3; i++) {
      await engine.execute(task, {}, new RuntimeContext({ catalog }));
    }
  });

  it('keeps an object with a "result" data key intact when explain is on', async () => {
    const { engine, catalog } = buildEngine(async () => JSON.stringify({ result: 5, unit: 'bpm' }));
    const result = (await engine.execute(
      { name: 'fake', psm: new FakePsm() },
      {},
      new RuntimeContext({ explain: true, catalog }),
    )) as TaskState;
    assert.deepStrictEqual(result.llmOutput, { result: 5, unit: 'bpm' });
  });
});

describe('RuntimeEngine — role mapping', () => {
  it('fails a step whose role is not in the task roleMappings, naming the role', async () => {
    const { engine, catalog } = buildEngine(async () => JSON.stringify({ ok: true }));
    const task = { name: 'fake', psm: new FakePsm(), roleMappings: { 'a.txt': 'a.txt' } };

    const caught = await engine
      .execute(task, {}, new RuntimeContext({ catalog }))
      .catch((error: unknown) => error);

    assert.ok(caught instanceof TaskExecutionError);
    assert.strictEqual((caught as TaskExecutionError).step, 'llm');
    assert.match((caught as Error).message, /role 'b\.txt'.*does not map it/);
  });

  it('resolves mapped roles through roleMappings', async () => {
    const { engine, catalog } = buildEngine(async () => JSON.stringify({ ok: true }));
    const task = {
      name: 'fake',
      psm: new FakePsm(),
      roleMappings: { 'a.txt': 'a.txt', 'b.txt': 'b.txt' },
    };
    const result = (await engine.execute(task, {}, new RuntimeContext({ catalog }))) as TaskState;
    assert.deepStrictEqual(result.llmOutput, { ok: true });
  });

  it('does not treat inherited object keys as mapped roles', async () => {
    const { engine, catalog } = buildEngine(async () => JSON.stringify({ ok: true }));
    const task = { name: 'fake', psm: new FakePsm(), roleMappings: {} };
    await assert.rejects(
      () => engine.execute(task, {}, new RuntimeContext({ catalog })),
      TaskExecutionError,
    );
  });
});

describe('RuntimeEngine — failed steps are audited', () => {
  it('records the failing step with its error in the audit log and timings', async () => {
    const { engine, catalog } = buildEngine(async () => {
      throw new Error('provider down');
    });
    const context = new RuntimeContext({ enableAuditLog: true, enableTimings: true, catalog });

    await assert.rejects(
      () => engine.execute({ name: 'fake', psm: new FakePsm() }, {}, context),
      TaskExecutionError,
    );

    assert.deepStrictEqual(context.auditLog, [
      { step: 'det', deterministic: true, knowledgeRefs: [{ id: 'a.txt', version: 'va' }] },
      {
        step: 'llm',
        deterministic: false,
        knowledgeRefs: [
          { id: 'b.txt', version: 'vb' },
          { id: 'q1', version: '' },
        ],
        error: 'provider down',
      },
    ]);
    assert.deepStrictEqual(
      context.timings?.map((t) => [t.step, t.error]),
      [
        ['det', undefined],
        ['llm', 'provider down'],
      ],
    );
    assert.ok(!('error' in context.timings![0]));
  });

  it('records a failure that happens before knowledge is fetched, with no refs', async () => {
    const { engine } = buildEngine(async () => '{}');
    const context = new RuntimeContext({ enableAuditLog: true });

    await assert.rejects(() => engine.execute({ name: 'fake', psm: new FakePsm() }, {}, context));

    assert.strictEqual(context.auditLog?.length, 1);
    assert.deepStrictEqual(context.auditLog?.[0].knowledgeRefs, []);
    assert.match(context.auditLog![0].error ?? '', /no catalog is configured/);
  });

  it('tags the failed entry with its stage', async () => {
    const { engine, catalog } = buildEngine(async () => {
      throw new Error('boom');
    });
    const context = new RuntimeContext({ enableAuditLog: true, catalog });
    const stage = { index: 2, name: 'third' };

    await assert.rejects(() =>
      engine.execute({ name: 'fake', psm: new FakePsm() }, {}, context, { stage }),
    );

    assert.deepStrictEqual(context.auditLog?.at(-1)?.stage, stage);
  });
});
