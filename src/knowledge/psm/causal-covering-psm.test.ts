import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

import { RuntimeContext } from '../../core/context.js';
import { RuntimeEngine } from '../../core/engine.js';
import type { FileContent } from '@commonkads/engine';
import type { ICatalog } from '../../catalog/i-catalog.js';
import type { IStorageBackend } from '../../catalog/i-storage-backend.js';
import type { Step } from '../../core/step.js';
import { CausalCoveringPsm } from './causal-covering-psm.js';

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

function buildEngine(hypotheses: Array<{ name: string; status: string; reason: string }>) {
  const inference = { infer: async () => JSON.stringify(hypotheses) };
  return new RuntimeEngine(inference);
}

const roleMappings = {
  ontology: 'ontology.txt',
  norms: 'norms.txt',
  abstraction: 'abstraction.txt',
  'fault-model': 'fault-model.txt',
};

describe('CausalCoveringPsm', () => {
  it('sequences observe -> hypothesize -> verify -> conclude and produces a Healthy verdict', async () => {
    const engine = buildEngine([
      { name: 'H1', status: 'Refuted', reason: 'no evidence' },
      { name: 'H2', status: 'Unverified', reason: 'insufficient data' },
    ]);

    const result = (await engine.execute(
      { name: 'diagnosis', psm: new CausalCoveringPsm(roleMappings) },
      {},
      new RuntimeContext({ catalog }),
    )) as {
      verdict: string;
      confirmed: string[];
      refuted: string[];
      unverified: string[];
    };

    assert.strictEqual(result.verdict, 'Healthy');
    assert.deepStrictEqual(result.confirmed, []);
    assert.deepStrictEqual(result.refuted, ['H1']);
    assert.deepStrictEqual(result.unverified, ['H2']);
  });

  it('throws TaskExecutionError when LLM returns an object instead of an array', async () => {
    const inference = { infer: async () => JSON.stringify({ name: 'H1', status: 'Confirmed' }) };
    const engine = new RuntimeEngine(inference);

    await assert.rejects(
      engine.execute(
        { name: 'diagnosis', psm: new CausalCoveringPsm(roleMappings) },
        {},
        new RuntimeContext({ catalog }),
      ),
      /Expected a JSON array/,
    );
  });

  it('produces a Fault verdict when a hypothesis is confirmed', async () => {
    const engine = buildEngine([
      { name: 'H1', status: 'Confirmed', reason: 'matches symptoms' },
      { name: 'H2', status: 'Refuted', reason: 'no evidence' },
    ]);

    const result = (await engine.execute(
      { name: 'diagnosis', psm: new CausalCoveringPsm(roleMappings) },
      {},
      new RuntimeContext({ catalog }),
    )) as {
      verdict: string;
      confirmed: string[];
    };

    assert.strictEqual(result.verdict, 'Fault');
    assert.deepStrictEqual(result.confirmed, ['H1']);
  });
});

describe('CausalCoveringPsm role declarations', () => {
  it('declares input and output roles for every step', () => {
    const psm = new CausalCoveringPsm({});
    const state = psm.initializeState({ Symptom: 'fever' });
    const stepOutputs: Record<string, unknown> = {
      observe: '',
      hypothesize: 'HYPOTHESES',
      verify: '[{"name": "H1", "status": "Confirmed"}]',
    };
    const declared: Record<string, unknown> = {};

    let step = psm.getNextStep(state);
    while (step !== null) {
      declared[step.name] = {
        outputRoles: step.outputRoles,
        dynamicInputRoles: step.dynamicInputRoles,
      };
      psm.updateState(state, step.name, stepOutputs[step.name]);
      step = psm.getNextStep(state);
    }

    assert.deepStrictEqual(declared, {
      observe: { outputRoles: ['observations'], dynamicInputRoles: undefined },
      hypothesize: { outputRoles: ['hypothesesText'], dynamicInputRoles: undefined },
      verify: {
        outputRoles: ['hypotheses'],
        dynamicInputRoles: ['hypothesesText', 'observations'],
      },
      conclude: { outputRoles: ['result'], dynamicInputRoles: ['hypotheses'] },
    });
  });
});

describe('CausalCoveringPsm.buildPrompt', () => {
  it('builds the verify prompt from inputs.hypothesesText and inputs.observations', () => {
    const psm = new CausalCoveringPsm({});
    const step: Step = { name: 'verify', deterministic: false };

    const prompt = psm.buildPrompt(step, {}, 'KNOW', false, {
      hypothesesText: 'HYPOTHESES',
      observations: { Symptom: 'fever' },
    });

    assert.strictEqual(
      prompt,
      [
        'KNOW',
        '## Candidate Hypotheses (from norms)',
        'HYPOTHESES',
        '## Case Observations',
        '{\n  "Symptom": "fever"\n}',
        '## Instructions',
        'Using the ontology, abstraction, and fault-model knowledge above, verify each candidate hypothesis against the observations.' +
          ' Return ONLY a JSON array of objects: {"name": <hypothesis name>, "status": "Confirmed" | "Refuted" | "Unverified", "reason": <short reason>}.',
      ].join('\n\n'),
    );
  });
});

describe('CausalCoveringPsm verify validation (fail-closed)', () => {
  class Exposed extends CausalCoveringPsm {
    verify(output: unknown) {
      return this.updateVerify(output, {});
    }
  }
  const psm = new Exposed({});

  it('accepts well-formed hypotheses', () => {
    assert.deepStrictEqual(psm.verify('[{"name":"H1","status":"Confirmed","reason":"r"}]'), [
      { name: 'H1', status: 'Confirmed', reason: 'r' },
    ]);
  });

  for (const [label, payload] of [
    ['an empty array', '[]'],
    ['a differently cased status', '[{"name":"H1","status":"confirmed"}]'],
    ['an unknown status', '[{"name":"H1","status":"Maybe"}]'],
    ['a missing name', '[{"status":"Refuted"}]'],
    ['a null entry', '[null]'],
    ['duplicate names', '[{"name":"H1","status":"Refuted"},{"name":"H1","status":"Confirmed"}]'],
  ] as const) {
    it(`rejects ${label} instead of yielding a Healthy verdict`, () => {
      assert.throws(() => psm.verify(payload), TypeError);
    });
  }

  it('fails the run at the verify step on a malformed verdict', async () => {
    const engine = buildEngine([{ name: 'H1', status: 'confirmed', reason: 'typo' }]);
    await assert.rejects(
      () =>
        engine.execute(
          { name: 'diagnosis', psm: new CausalCoveringPsm(roleMappings) },
          {},
          new RuntimeContext({ catalog }),
        ),
      (error: unknown) => error instanceof Error && /verify/.test(error.message),
    );
  });
});
