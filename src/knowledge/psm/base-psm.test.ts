import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

import { BasePsm } from './base-psm.js';
import type { Step } from '../../core/step.js';
import type { InferenceType } from '../../lang/inference-type.js';
import type { TaskState } from '../../lang/task-state.js';

/** Minimal concrete template with one step; subclasses opt into the role hooks per test. */
abstract class SingleStepPsm extends BasePsm {
  protected readonly stepNames = ['only'] as const;

  initializeState(input: unknown): TaskState {
    return { input };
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

  mapOutput(state: TaskState): unknown {
    return state;
  }

  protected isDeterministic(_stepName: string): boolean {
    return false;
  }

  protected inputRoles(_stepName: string, _state: TaskState): string[] | undefined {
    return undefined;
  }

  protected operationTypeFor(_stepName: string): InferenceType {
    return 'match';
  }

  protected applyStep(_state: TaskState, _stepName: string, _output: unknown): void {}
}

class DeclaringPsm extends SingleStepPsm {
  protected override outputRoles(_stepName: string, _state: TaskState): string[] | undefined {
    return ['result'];
  }

  protected override dynamicInputRoles(_stepName: string, _state: TaskState): string[] | undefined {
    return ['caseData'];
  }
}

class NonDeclaringPsm extends SingleStepPsm {}

describe('BasePsm.getNextStep', () => {
  it('includes the outputRoles and dynamicInputRoles declared by the subclass hooks', () => {
    const psm = new DeclaringPsm({});
    const state = psm.initializeState({});

    const step = psm.getNextStep(state);

    assert.deepStrictEqual(step?.outputRoles, ['result']);
    assert.deepStrictEqual(step?.dynamicInputRoles, ['caseData']);
  });

  it('leaves outputRoles and dynamicInputRoles undefined when the subclass overrides neither hook', () => {
    const psm = new NonDeclaringPsm({});
    const state = psm.initializeState({});

    const step = psm.getNextStep(state);

    assert.strictEqual(step?.outputRoles, undefined);
    assert.strictEqual(step?.dynamicInputRoles, undefined);
  });
});
