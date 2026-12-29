import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

import type { Step } from '../../core/step.js';
import { AssessmentWithAbstractionPsm } from './assessment-with-abstraction-psm.js';

const STEP_OUTPUTS: Record<string, unknown> = {
  obtain: '',
  specify: 'NORMS',
  abstract: '{"Dv": 1}',
  evaluate: '[{"name": "N", "result": "Pass"}]',
};

/** Runs the template to completion, recording each step's declared roles in execution order. */
function collectDeclaredRoles(): Record<string, unknown> {
  const psm = new AssessmentWithAbstractionPsm({});
  const state = psm.initializeState({ PatientType: 'Adult' });
  const declared: Record<string, unknown> = {};

  let step = psm.getNextStep(state);
  while (step !== null) {
    declared[step.name] = {
      outputRoles: step.outputRoles,
      dynamicInputRoles: step.dynamicInputRoles,
    };
    psm.updateState(state, step.name, STEP_OUTPUTS[step.name]);
    step = psm.getNextStep(state);
  }
  return declared;
}

describe('AssessmentWithAbstractionPsm role declarations', () => {
  it('declares input and output roles for every step', () => {
    const declared = collectDeclaredRoles();

    assert.deepStrictEqual(declared, {
      obtain: { outputRoles: ['caseData'], dynamicInputRoles: undefined },
      specify: { outputRoles: ['normsText'], dynamicInputRoles: undefined },
      abstract: { outputRoles: ['derivedValues'], dynamicInputRoles: ['caseData'] },
      evaluate: {
        outputRoles: ['normAssessments'],
        dynamicInputRoles: ['normsText', 'caseData', 'derivedValues'],
      },
      conclude: { outputRoles: ['result'], dynamicInputRoles: ['normAssessments'] },
    });
  });
});

describe('AssessmentWithAbstractionPsm.buildPrompt', () => {
  it('builds the abstract prompt from inputs.caseData', () => {
    const psm = new AssessmentWithAbstractionPsm({});
    const step: Step = { name: 'abstract', deterministic: false };

    const prompt = psm.buildPrompt(step, {}, 'KNOW', false, { caseData: { A: 1 } });

    assert.strictEqual(
      prompt,
      [
        'KNOW',
        '## Case Data',
        '{\n  "A": 1\n}',
        '## Instructions',
        'Using the abstraction knowledge above, compute every derived value it defines from the case data.' +
          ' Return ONLY a JSON object mapping each derived value name to its computed value.',
      ].join('\n\n'),
    );
  });

  it('builds the evaluate prompt from inputs.normsText, caseData, and derivedValues', () => {
    const psm = new AssessmentWithAbstractionPsm({});
    const step: Step = { name: 'evaluate', deterministic: false };

    const prompt = psm.buildPrompt(step, {}, 'KNOW', false, {
      normsText: 'NORMS',
      caseData: { A: 1 },
      derivedValues: { Dv: 1 },
    });

    assert.strictEqual(
      prompt,
      [
        'KNOW',
        '## Norms',
        'NORMS',
        '## Case Data',
        '{\n  "A": 1\n}',
        '## Derived Values',
        '{\n  "Dv": 1\n}',
        '## Instructions',
        'Evaluate the case data and derived values above against every applicable norm.' +
          ' Return ONLY a JSON array of objects: {"name": <norm name>, "result": "Pass" | "Fail", "reason": <short reason>}.',
      ].join('\n\n'),
    );
  });
});
