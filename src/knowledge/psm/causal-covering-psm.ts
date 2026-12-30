import { buildExplainInstruction } from '../../utils/index.js';
import type { InferenceType } from '../../lang/inference-type.js';
import type { TaskState } from '../../lang/task-state.js';
import type { Step } from '../../core/step.js';
import { BasePsm } from './base-psm.js';
import { validateVerdictEntries } from './verdict-validation.js';

export interface Hypothesis {
  name: string;
  status: 'Confirmed' | 'Refuted' | 'Unverified';
  reason?: string;
}

export interface DiagnosisResult {
  verdict: 'Healthy' | 'Fault';
  confirmed: string[];
  refuted: string[];
  unverified: string[];
}

const STEP_NAMES = ['observe', 'hypothesize', 'verify', 'conclude'] as const;

/**
 * CommonKADS Diagnosis PSM template (REQ-4):
 * observe -> hypothesize -> verify -> conclude.
 */
export class CausalCoveringPsm extends BasePsm {
  protected readonly stepNames = STEP_NAMES;

  constructor(roleMappings: Record<string, string>) {
    super(roleMappings);
  }

  initializeState(input: unknown): TaskState {
    return { rawInput: input };
  }

  protected isDeterministic(stepName: string): boolean {
    return stepName !== 'verify';
  }

  protected inputRoles(stepName: string): string[] | undefined {
    switch (stepName) {
      case 'hypothesize':
        return ['norms'];
      case 'verify':
        return ['ontology', 'abstraction', 'fault-model'];
      default:
        return undefined;
    }
  }

  protected operationTypeFor(stepName: string): InferenceType {
    switch (stepName) {
      case 'observe':
        return 'obtain';
      case 'hypothesize':
        return 'specify';
      case 'verify':
        return 'verify';
      case 'conclude':
        return 'select';
      default:
        throw new Error(`CausalCoveringPsm has no operation type for step "${stepName}"`);
    }
  }

  /**
   * Every step's "how do I turn the engine's output into state" decision is
   * an overridable hook (`updateX`), defaulted here to this template's
   * generic behavior. A domain subclass can override any one of them
   * without touching the step sequencing itself.
   */
  protected applyStep(state: TaskState, stepName: string, output: unknown): void {
    switch (stepName) {
      case 'observe':
        state.observations = this.updateObserve(output, state);
        break;
      case 'hypothesize':
        state.hypothesesText = this.updateHypothesize(output, state);
        break;
      case 'verify':
        state.hypotheses = this.updateVerify(output, state);
        break;
      case 'conclude':
        state.result = this.buildResult(state.hypotheses as Hypothesis[], state);
        break;
      default:
        throw new Error(`CausalCoveringPsm has no handler for step "${stepName}"`);
    }
  }

  protected outputRoles(stepName: string, _state: TaskState): string[] | undefined {
    switch (stepName) {
      case 'observe':
        return ['observations'];
      case 'hypothesize':
        return ['hypothesesText'];
      case 'verify':
        return ['hypotheses'];
      case 'conclude':
        return ['result'];
      default:
        return undefined;
    }
  }

  protected dynamicInputRoles(stepName: string, _state: TaskState): string[] | undefined {
    switch (stepName) {
      case 'verify':
        return ['hypothesesText', 'observations'];
      case 'conclude':
        return ['hypotheses'];
      default:
        return undefined;
    }
  }

  /** Binds observations from the task input. Default ignores `observe`'s (empty) knowledge text. */
  protected updateObserve(_output: unknown, state: TaskState): unknown {
    return state.rawInput;
  }

  /** Returns the hypotheses-source text to use for `verify`. Default is a pass-through of the norms file. */
  protected updateHypothesize(output: unknown, _state: TaskState): string {
    if (typeof output !== 'string') {
      throw new TypeError(
        `CausalCoveringPsm.updateHypothesize: expected string, got ${typeof output}`,
      );
    }
    return output;
  }

  /**
   * Turns the `verify` step's LLM output into hypotheses. Default expects a non-empty JSON array of
   * `{name, status: "Confirmed" | "Refuted" | "Unverified", reason?}` with unique names, and
   * rejects anything else so a malformed verdict cannot be mistaken for "Healthy".
   */
  protected updateVerify(output: unknown, _state: TaskState): Hypothesis[] {
    return validateVerdictEntries(output, 'CausalCoveringPsm.updateVerify', 'status', [
      'Confirmed',
      'Refuted',
      'Unverified',
    ]) as unknown as Hypothesis[];
  }

  protected buildResult(hypotheses: Hypothesis[], _state: TaskState): DiagnosisResult {
    const confirmed = hypotheses.filter((h) => h.status === 'Confirmed').map((h) => h.name);
    const refuted = hypotheses.filter((h) => h.status === 'Refuted').map((h) => h.name);
    const unverified = hypotheses.filter((h) => h.status === 'Unverified').map((h) => h.name);
    return {
      verdict: confirmed.length === 0 ? 'Healthy' : 'Fault',
      confirmed,
      refuted,
      unverified,
    };
  }

  buildPrompt(
    step: Step,
    _state: TaskState,
    knowledgeText: string,
    explain: boolean,
    inputs: Record<string, unknown>,
  ): string {
    if (step.name !== 'verify') {
      throw new Error(`CausalCoveringPsm has no prompt for non-deterministic step "${step.name}"`);
    }

    const explainInstruction = buildExplainInstruction(explain);

    return [
      knowledgeText,
      '## Candidate Hypotheses (from norms)',
      String(inputs.hypothesesText),
      '## Case Observations',
      JSON.stringify(inputs.observations, null, 2),
      '## Instructions',
      'Using the ontology, abstraction, and fault-model knowledge above, verify each candidate hypothesis against the observations.' +
        ' Return ONLY a JSON array of objects: {"name": <hypothesis name>, "status": "Confirmed" | "Refuted" | "Unverified", "reason": <short reason>}.' +
        explainInstruction,
    ].join('\n\n');
  }

  mapOutput(state: TaskState): unknown {
    return state.result;
  }
}
