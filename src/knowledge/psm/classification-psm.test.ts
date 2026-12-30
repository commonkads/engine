import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

import { RuntimeContext } from '../../core/context.js';
import { TaskExecutionError } from '../../core/errors.js';
import { RuntimeEngine } from '../../core/engine.js';
import type { FileContent } from '@commonkads/engine';
import type { ICatalog } from '../../catalog/i-catalog.js';
import type { IStorageBackend } from '../../catalog/i-storage-backend.js';
import type { Step } from '../../core/step.js';
import type { TaskState } from '../../lang/task-state.js';
import { loadTaskFromTaskDefinition } from '../psm-factory.js';
import { ClassificationPsm, type CategoryMatch } from './classification-psm.js';

class FakeFileStore implements IStorageBackend {
  async read(path: string): Promise<string> {
    return (await this.readWithVersion(path)).content;
  }

  async readWithVersion(path: string): Promise<FileContent> {
    return { content: `CONTENT:${path}`, version: `v:${path}` };
  }

  async list(_prefix?: string): Promise<string[]> {
    return [];
  }
}

const catalog: ICatalog = {
  getTask: () => Promise.reject(new Error('getTask not used in PSM tests')),
  getModel: (id) => new FakeFileStore().readWithVersion(id),
};

const roleMappings = {
  categories: 'categories.txt',
  ontology: 'ontology.txt',
  matching: 'matching.txt',
};

const VERDICTS = [
  { category: 'A', result: 'match' },
  { category: 'B', result: 'no-match' },
  { category: 'C', result: 'unknown' },
];

const CANDIDATE_OUTPUT_BY_STEP: Record<string, unknown> = {
  generate: 'CANDIDATES',
  specify: '',
  obtain: '',
  match: JSON.stringify(VERDICTS),
};

const CLASSIFICATION_STEPS = ['generate', 'specify', 'obtain', 'match'];

function buildEngine(verdicts: unknown[]): RuntimeEngine {
  return new RuntimeEngine({ infer: async () => JSON.stringify(verdicts) });
}

/** Drives the PSM's state machine by hand, returning the steps it produced and the final state. */
function walkSteps(
  psm: ClassificationPsm,
  outputs: Record<string, unknown>,
): { steps: Step[]; state: TaskState } {
  const state = psm.initializeState({});
  const steps: Step[] = [];
  let step = psm.getNextStep(state);
  while (step !== null) {
    steps.push(step);
    psm.updateState(state, step.name, outputs[step.name]);
    step = psm.getNextStep(state);
  }
  return { steps, state };
}

/** Test double that exposes the protected hooks for direct assertions. */
class HookProbe extends ClassificationPsm {
  generate(output: unknown, state: TaskState): string {
    return this.updateGenerate(output, state);
  }

  specify(output: unknown, state: TaskState): string {
    return this.updateSpecify(output, state);
  }

  obtain(output: unknown, state: TaskState): unknown {
    return this.updateObtain(output, state);
  }

  match(output: unknown, state: TaskState): CategoryMatch[] {
    return this.updateMatch(output, state);
  }

  result(matches: CategoryMatch[], state: TaskState): unknown {
    return this.buildResult(matches, state);
  }
}

class ObtainReturnsNothingPsm extends ClassificationPsm {
  protected updateObtain(_output: unknown, _state: TaskState): unknown {
    return undefined;
  }
}

describe('ClassificationPsm full run', () => {
  it('returns one verdict per candidate in the order the LLM returned them', async () => {
    const engine = buildEngine(VERDICTS);

    const result = await engine.execute(
      { name: 'classify', psm: new ClassificationPsm(roleMappings) },
      {},
      new RuntimeContext({ catalog }),
    );

    assert.deepStrictEqual(result, { matches: VERDICTS });
  });

  it('runs generate, specify, obtain and match in that order', async () => {
    const engine = buildEngine(VERDICTS);
    const context = new RuntimeContext({ catalog, enableTimings: true });

    await engine.execute(
      { name: 'classify', psm: new ClassificationPsm(roleMappings) },
      {},
      context,
    );

    assert.deepStrictEqual(
      context.timings?.map((timing) => timing.step),
      CLASSIFICATION_STEPS,
    );
  });

  it('has no next step once every step has completed', () => {
    const psm = new ClassificationPsm(roleMappings);

    const { state } = walkSteps(psm, CANDIDATE_OUTPUT_BY_STEP);

    assert.strictEqual(psm.getNextStep(state), null);
  });
});

describe('ClassificationPsm sequencing and determinism', () => {
  it('marks generate as deterministic on a fresh state', () => {
    const psm = new ClassificationPsm(roleMappings);

    const step = psm.getNextStep(psm.initializeState({}));

    assert.strictEqual(step?.deterministic, true);
  });

  it('marks specify and obtain as deterministic', () => {
    const { steps } = walkSteps(new ClassificationPsm(roleMappings), CANDIDATE_OUTPUT_BY_STEP);

    assert.deepStrictEqual(
      steps
        .filter((step) => step.name === 'specify' || step.name === 'obtain')
        .map((step) => step.deterministic),
      [true, true],
    );
  });

  it('marks match as non-deterministic', () => {
    const { steps } = walkSteps(new ClassificationPsm(roleMappings), CANDIDATE_OUTPUT_BY_STEP);

    assert.strictEqual(steps.find((step) => step.name === 'match')?.deterministic, false);
  });

  it('reports the same-named operation type for each step', () => {
    const { steps } = walkSteps(new ClassificationPsm(roleMappings), CANDIDATE_OUTPUT_BY_STEP);

    assert.deepStrictEqual(
      steps.map((step) => step.operationType),
      CLASSIFICATION_STEPS,
    );
  });
});

describe('ClassificationPsm default hooks', () => {
  it('updateGenerate returns the knowledge text unchanged', () => {
    const probe = new HookProbe(roleMappings);

    assert.strictEqual(probe.generate('text', probe.initializeState({})), 'text');
  });

  it('updateGenerate throws TypeError for a non-string output', () => {
    const probe = new HookProbe(roleMappings);

    assert.throws(
      () => probe.generate(5, probe.initializeState({})),
      new TypeError('ClassificationPsm.updateGenerate: expected string, got number'),
    );
  });

  it('updateSpecify returns the candidates text from state', () => {
    const probe = new HookProbe(roleMappings);
    const state = probe.initializeState({});
    state.candidatesText = 'A\nB';

    assert.strictEqual(probe.specify('', state), 'A\nB');
  });

  it('updateObtain returns the raw task input', () => {
    const probe = new HookProbe(roleMappings);

    assert.deepStrictEqual(probe.obtain('', probe.initializeState({ color: 'red' })), {
      color: 'red',
    });
  });
});

describe('ClassificationPsm.updateMatch', () => {
  it('accepts a valid array of verdicts', () => {
    const probe = new HookProbe(roleMappings);

    assert.deepStrictEqual(probe.match(VERDICTS, probe.initializeState({})), VERDICTS);
  });

  it('accepts verdicts wrapped in a JSON code fence', () => {
    const probe = new HookProbe(roleMappings);
    const fenced = '```json\n' + JSON.stringify(VERDICTS) + '\n```';

    assert.deepStrictEqual(probe.match(fenced, probe.initializeState({})), VERDICTS);
  });

  it('rejects a JSON object that is not an array', () => {
    const probe = new HookProbe(roleMappings);

    assert.throws(() => probe.match('{}', probe.initializeState({})), /Expected a JSON array/);
  });

  it('rejects an entry whose result is not a known verdict, naming its index', () => {
    const probe = new HookProbe(roleMappings);
    const invalid = [VERDICTS[0], { category: 'B', result: 'matched' }];

    assert.throws(
      () => probe.match(invalid, probe.initializeState({})),
      /invalid entry at index 1: result must be one of/,
    );
  });

  it('rejects an entry without a string category, naming its index', () => {
    const probe = new HookProbe(roleMappings);
    const invalid = [VERDICTS[0], { result: 'match' }];

    assert.throws(
      () => probe.match(invalid, probe.initializeState({})),
      /invalid entry at index 1: category must be a string/,
    );
  });

  it('rejects an entry whose reason is not a string, naming its index', () => {
    const probe = new HookProbe(roleMappings);
    const invalid = [VERDICTS[0], { category: 'B', result: 'no-match', reason: 42 }];

    assert.throws(
      () => probe.match(invalid, probe.initializeState({})),
      /invalid entry at index 1: reason must be a string/,
    );
  });

  it('rejects a non-object entry, naming its index', () => {
    const probe = new HookProbe(roleMappings);
    const invalid = [VERDICTS[0], 'B'];

    assert.throws(
      () => probe.match(invalid, probe.initializeState({})),
      /invalid entry at index 1: expected an object/,
    );
  });

  it('rejects an empty array of verdicts', () => {
    const probe = new HookProbe(roleMappings);

    assert.throws(
      () => probe.match([], probe.initializeState({})),
      new TypeError(
        'ClassificationPsm.updateMatch: expected at least one match, got an empty array',
      ),
    );
  });

  it('rejects a repeated category name, naming the category and its index', () => {
    const probe = new HookProbe(roleMappings);
    const duplicated = [...VERDICTS, { category: 'A', result: 'no-match' }];

    assert.throws(
      () => probe.match(duplicated, probe.initializeState({})),
      new TypeError('ClassificationPsm.updateMatch: duplicate category "A" at index 3'),
    );
  });
});

describe('ClassificationPsm step role declarations', () => {
  it('declares only a static categories input and a candidatesText output for generate', () => {
    const generate = walkSteps(new ClassificationPsm(roleMappings), CANDIDATE_OUTPUT_BY_STEP)
      .steps[0];

    assert.deepStrictEqual(
      [
        generate.inputRoles,
        generate.dynamicInputRoles,
        generate.outputRoles,
        generate.operationType,
      ],
      [['categories'], undefined, ['candidatesText'], 'generate'],
    );
  });

  it('declares candidatesText as dynamic input and attributesText as output for specify', () => {
    const specify = walkSteps(new ClassificationPsm(roleMappings), CANDIDATE_OUTPUT_BY_STEP)
      .steps[1];

    assert.deepStrictEqual(
      [specify.dynamicInputRoles, specify.outputRoles, specify.operationType],
      [['candidatesText'], ['attributesText'], 'specify'],
    );
  });

  it('declares attributesText as dynamic input and featureValues as output for obtain', () => {
    const obtain = walkSteps(new ClassificationPsm(roleMappings), CANDIDATE_OUTPUT_BY_STEP)
      .steps[2];

    assert.deepStrictEqual(
      [obtain.dynamicInputRoles, obtain.outputRoles, obtain.operationType],
      [['attributesText'], ['featureValues'], 'obtain'],
    );
  });

  it('declares ontology and matching inputs, three dynamic inputs and two outputs for match', () => {
    const match = walkSteps(new ClassificationPsm(roleMappings), CANDIDATE_OUTPUT_BY_STEP).steps[3];

    assert.deepStrictEqual(
      [match.inputRoles, match.dynamicInputRoles, match.outputRoles, match.operationType],
      [
        ['ontology', 'matching'],
        ['candidatesText', 'attributesText', 'featureValues'],
        ['categoryMatches', 'result'],
        'match',
      ],
    );
  });
});

describe('ClassificationPsm explain mode', () => {
  it('returns the unwrapped matches and records the explanation for match', async () => {
    const engine = new RuntimeEngine({
      infer: async () => JSON.stringify({ result: VERDICTS, _explanation: 'why' }),
    });
    const context = new RuntimeContext({ catalog, explain: true });

    const result = await engine.execute(
      { name: 'classify', psm: new ClassificationPsm(roleMappings) },
      {},
      context,
    );

    assert.deepStrictEqual(
      { result, explanation: context.explanations.match },
      { result: { matches: VERDICTS }, explanation: 'why' },
    );
  });

  it('accepts a bare array in explain mode and records no explanation', async () => {
    const engine = buildEngine(VERDICTS);
    const context = new RuntimeContext({ catalog, explain: true });

    const result = await engine.execute(
      { name: 'classify', psm: new ClassificationPsm(roleMappings) },
      {},
      context,
    );

    assert.deepStrictEqual(
      { result, explanations: context.explanations },
      { result: { matches: VERDICTS }, explanations: {} },
    );
  });
});

/** Overrides only `updateSpecify`, leaving every other hook at its default. */
class SpecifyOverridePsm extends ClassificationPsm {
  protected override updateSpecify(_output: unknown, _state: TaskState): string {
    return 'OVERRIDE';
  }
}

/** Runs the engine with a capturing inference stub and returns the match prompt's sections. */
async function runWithSpecifyOverride(): Promise<{ result: unknown; prompt: string }> {
  const prompts: string[] = [];
  const engine = new RuntimeEngine({
    infer: async (prompt: string) => {
      prompts.push(prompt);
      return JSON.stringify(VERDICTS);
    },
  });
  const result = await engine.execute(
    { name: 'classify', psm: new SpecifyOverridePsm(roleMappings) },
    { color: 'red' },
    new RuntimeContext({ catalog }),
  );
  return { result, prompt: prompts[0] };
}

describe('ClassificationPsm single hook override', () => {
  it('passes the override as the attributes examined', async () => {
    const { prompt } = await runWithSpecifyOverride();

    assert.ok(prompt.includes('## Attributes Examined\n\nOVERRIDE\n\n## Observed Feature Values'));
  });

  it('keeps the default candidatesText from the generate step', async () => {
    const { prompt } = await runWithSpecifyOverride();

    assert.ok(prompt.includes('## Candidate Categories\n\nCONTENT:categories\n\n## Attributes'));
  });

  it('keeps the default featureValues from the raw input', async () => {
    const { prompt } = await runWithSpecifyOverride();

    assert.ok(prompt.includes('## Observed Feature Values\n\n{\n  "color": "red"\n}'));
  });

  it('returns the default final result', async () => {
    const { result } = await runWithSpecifyOverride();

    assert.deepStrictEqual(result, { matches: VERDICTS });
  });
});

describe('ClassificationPsm.buildResult', () => {
  it('keeps match, no-match and unknown entries in their original order', () => {
    const probe = new HookProbe(roleMappings);

    assert.deepStrictEqual(probe.result(VERDICTS as CategoryMatch[], probe.initializeState({})), {
      matches: VERDICTS,
    });
  });
});

describe('ClassificationPsm.buildPrompt', () => {
  it('builds the match prompt with the three input sections and the explain wrapper', () => {
    const psm = new ClassificationPsm(roleMappings);
    const step: Step = { name: 'match', deterministic: false };

    const prompt = psm.buildPrompt(step, {}, 'KNOW', true, {
      candidatesText: 'A\nB',
      attributesText: '- color',
      featureValues: { color: 'red' },
    });

    assert.strictEqual(
      prompt,
      [
        'KNOW',
        '## Candidate Categories',
        'A\nB',
        '## Attributes Examined',
        '- color',
        '## Observed Feature Values',
        '{\n  "color": "red"\n}',
        '## Instructions',
        'Evaluate every candidate category against the observed feature values.' +
          ' Return ONLY a JSON array with exactly one object per candidate: {"category": <candidate name>, "result": "match" | "no-match" | "unknown", "reason": <short reason>}.' +
          ' Do not omit, rank, or select candidates; use "unknown" when the feature values cannot decide.' +
          ' Return it as JSON: {"result": <value described above>, "_explanation": "<plain-English reasoning>"}.',
      ].join('\n\n'),
    );
  });

  it('throws when asked for the prompt of a deterministic step', () => {
    const psm = new ClassificationPsm(roleMappings);
    const step: Step = { name: 'generate', deterministic: true };

    assert.throws(
      () => psm.buildPrompt(step, {}, '', false, {}),
      new Error('ClassificationPsm has no prompt for non-deterministic step "generate"'),
    );
  });
});

describe('ClassificationPsm output roles', () => {
  it('rejects the run with TaskExecutionError naming obtain when updateObtain returns undefined', async () => {
    const engine = buildEngine(VERDICTS);

    await assert.rejects(
      engine.execute(
        { name: 'classify', psm: new ObtainReturnsNothingPsm(roleMappings) },
        {},
        new RuntimeContext({ catalog }),
      ),
      (error: unknown) => error instanceof TaskExecutionError && error.step === 'obtain',
    );
  });
});

describe('loadTaskFromTaskDefinition with the classification template', () => {
  it('returns a TaskConfig whose psm is a ClassificationPsm', () => {
    const config = loadTaskFromTaskDefinition({
      name: 'classify',
      goal: 'classify a case',
      roles: { input: ['case-data'], output: ['classification'] },
      template: 'classification',
      roleMappings,
    });

    assert.ok(config.psm instanceof ClassificationPsm);
  });
});

describe('loadTaskFromTaskDefinition import resolution', () => {
  const def = {
    name: 'classify',
    goal: 'classify a case',
    roles: { input: [], output: [] },
    template: 'classification',
    roleMappings: { ontology: 'shared::ont.md', categories: 'cats.md' },
  };

  it('keeps imported role mappings relative to the storage root, independent of cwd', () => {
    const config = loadTaskFromTaskDefinition(def, 'domains/a', { shared: '../shared' });
    assert.strictEqual(config.roleMappings?.ontology, 'domains/shared/ont.md');
    assert.strictEqual(config.roleMappings?.categories, 'domains/a/cats.md');
  });

  it('rejects an import that escapes the storage root', () => {
    assert.throws(
      () => loadTaskFromTaskDefinition(def, 'a', { shared: '../../outside' }),
      /escapes the storage root/,
    );
  });

  it('leaves absolute model roots absolute', () => {
    const config = loadTaskFromTaskDefinition(def, '/abs/domains/a', { shared: '../shared' });
    assert.strictEqual(config.roleMappings?.ontology, '/abs/domains/shared/ont.md');
  });
});
