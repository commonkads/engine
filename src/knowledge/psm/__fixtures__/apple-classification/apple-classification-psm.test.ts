import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';

import { RuntimeContext } from '../../../../core/context.js';
import { RuntimeEngine } from '../../../../core/engine.js';
import { TaskInputValidationError } from '../../../../core/errors.js';
import type { ICatalog } from '../../../../catalog/i-catalog.js';
import type { InferenceProvider } from '../../../../core/index.js';
import type { TaskState } from '../../../../lang/task-state.js';
import { createAppleClassification } from './wiring.js';
import { AppleClassificationPsm } from './apple-classification-psm.js';
import type { AppleInput } from './types.js';
import type { ClassificationResult, CategoryMatch } from '../../classification-psm.js';

/** Exposes the protected `updateSpecify` hook for direct assertions. */
class SpecifyProbe extends AppleClassificationPsm {
  specify(output: unknown, state: TaskState): string {
    return this.updateSpecify(output, state);
  }
}

function specifyWith(candidatesText: string): () => string {
  const probe = new SpecifyProbe({});
  return () => probe.specify('', { candidatesText, rawInput: { color: 'red' } });
}

/** Typical attribute values of each variety, as in knowledge-examples `inference/varieties.yml`. */
const VARIETIES: Record<string, AppleInput> = {
  'Granny Smith': { color: 'green', taste: 'tart', firmness: 'firm', size: 'medium' },
  Fuji: { color: 'mixed', taste: 'sweet', firmness: 'firm', size: 'large' },
  Gala: { color: 'mixed', taste: 'sweet', firmness: 'medium', size: 'medium' },
  'Red Delicious': { color: 'red', taste: 'sweet', firmness: 'soft', size: 'large' },
};

const OBSERVED_MARKER = '## Observed Feature Values\n\n';
const INSTRUCTIONS_MARKER = '\n\n## Instructions';

function evaluateVariety(name: string, observed: AppleInput): CategoryMatch {
  const typical = VARIETIES[name];
  const keys = Object.keys(observed) as (keyof AppleInput)[];
  if (keys.length === 0) {
    return { category: name, result: 'unknown', reason: 'no attribute was observed' };
  }
  const differing = keys.filter((key) => observed[key] !== typical[key]);
  if (differing.length > 0) {
    return { category: name, result: 'no-match', reason: `differs in ${differing.join(', ')}` };
  }
  return { category: name, result: 'match', reason: 'all observed attributes agree' };
}

/** Stands in for the LLM: computes each variety's verdict from the observed feature values in the prompt. */
function createFakeAppleInference(prompts: string[]): InferenceProvider {
  return {
    async infer(prompt: string) {
      prompts.push(prompt);
      const start = prompt.indexOf(OBSERVED_MARKER) + OBSERVED_MARKER.length;
      const end = prompt.indexOf(INSTRUCTIONS_MARKER, start);
      const observed = JSON.parse(prompt.slice(start, end)) as AppleInput;
      return JSON.stringify(Object.keys(VARIETIES).map((name) => evaluateVariety(name, observed)));
    },
  };
}

async function classify(input: AppleInput, prompts: string[] = []): Promise<ClassificationResult> {
  const require = createRequire(import.meta.url);
  const knowledgeRoot = join(
    dirname(require.resolve('@commonkads/knowledge-examples/package.json')),
    'knowledge/apple-classification',
  );
  const { task, fileStore } = createAppleClassification(knowledgeRoot);
  const engine = new RuntimeEngine(createFakeAppleInference(prompts));
  const catalog: ICatalog = {
    getTask: () => Promise.reject(new Error('getTask not used in PSM tests')),
    getModel: (id) => fileStore.readWithVersion(id),
  };
  const context = new RuntimeContext({ catalog });
  return (await engine.execute(task, input, context)) as ClassificationResult;
}

describe('AppleClassificationPsm', () => {
  it('matches a fully observed Granny Smith and rejects the other varieties', async () => {
    const result = await classify({
      color: 'green',
      taste: 'tart',
      firmness: 'firm',
      size: 'medium',
    });
    assert.strictEqual(result.matches.length, 4);
    const verdicts = Object.fromEntries(result.matches.map((m) => [m.category, m.result]));
    assert.deepStrictEqual(verdicts, {
      'Granny Smith': 'match',
      Fuji: 'no-match',
      Gala: 'no-match',
      'Red Delicious': 'no-match',
    });
  });

  it('returns unknown for every variety when nothing was observed', async () => {
    const result = await classify({});
    assert.strictEqual(result.matches.length, 4);
    assert.ok(result.matches.every((m) => m.result === 'unknown'));
  });

  it('examines only the attributes present in the input', async () => {
    const prompts: string[] = [];
    await classify({ color: 'red' }, prompts);
    const match = prompts.find((p) => p.includes('## Attributes Examined'));
    assert.ok(match, 'match prompt was not sent');
    const start = match.indexOf('## Attributes Examined');
    const end = match.indexOf('## Observed Feature Values');
    const section = match.slice(start, end);
    assert.ok(section.includes('- color'));
    assert.ok(!section.includes('- taste'));
    assert.ok(!section.includes('- firmness'));
    assert.ok(!section.includes('- size'));
  });

  it('rejects a categories knowledge with an empty varieties list', () => {
    assert.throws(
      specifyWith('varieties: []'),
      new Error(
        'AppleClassificationPsm.updateSpecify: no varieties provided in the categories knowledge',
      ),
    );
  });

  it('rejects empty categories knowledge', () => {
    assert.throws(
      specifyWith(''),
      new Error(
        'AppleClassificationPsm.updateSpecify: no varieties provided in the categories knowledge',
      ),
    );
  });

  it('rejects a categories knowledge whose varieties is null', () => {
    assert.throws(
      specifyWith('varieties: null'),
      new Error(
        'AppleClassificationPsm.updateSpecify: no varieties provided in the categories knowledge',
      ),
    );
  });

  it('rejects a variety without typical attributes, naming it', () => {
    assert.throws(
      specifyWith('varieties:\n  - name: Fuji\n'),
      new Error('AppleClassificationPsm.updateSpecify: variety "Fuji" has no typical attributes'),
    );
  });

  it('rejects an input with an unknown key through the engine input validation', async () => {
    await assert.rejects(classify({ flavor: 'sweet' } as AppleInput), TaskInputValidationError);
  });

  it('rejects an input value outside the color enum through the engine input validation', async () => {
    await assert.rejects(classify({ color: 'purple' }), TaskInputValidationError);
  });
});
