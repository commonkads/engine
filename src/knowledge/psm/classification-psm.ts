import { buildExplainInstruction, parseJsonArray } from '../../utils/index.js';
import type { InferenceType } from '../../lang/inference-type.js';
import type { TaskState } from '../../lang/task-state.js';
import type { Step } from '../../core/step.js';
import { BasePsm } from './base-psm.js';

/** The verdict for one candidate: it matches, does not match, or cannot be decided. */
export type CategoryResult = 'match' | 'no-match' | 'unknown';

/**
 * One verdict per candidate category. `reason` is optional because the LLM
 * may omit it; when present it must be a string (validated in `updateMatch`).
 */
export interface CategoryMatch {
  category: string;
  result: CategoryResult;
  reason?: string;
}

/** The task output: the verdicts in the order the LLM returned them. */
export interface ClassificationResult {
  matches: CategoryMatch[];
}

const STEP_NAMES = ['generate', 'specify', 'obtain', 'match'] as const;

const CATEGORY_RESULTS: readonly CategoryResult[] = ['match', 'no-match', 'unknown'];

const INSTRUCTIONS =
  'Evaluate every candidate category against the observed feature values.' +
  ' Return ONLY a JSON array with exactly one object per candidate: {"category": <candidate name>, "result": "match" | "no-match" | "unknown", "reason": <short reason>}.' +
  ' Do not omit, rank, or select candidates; use "unknown" when the feature values cannot decide.';

/**
 * CommonKADS Classification PSM template:
 * generate -> specify -> obtain -> match.
 *
 * Matching is the only non-deterministic step. It returns a verdict for every
 * candidate category; nothing is ranked or selected, which is a separate task
 * that can be chained after this one.
 *
 * A task using this template must map the knowledge roles `categories`
 * (generate) and `ontology` and `matching` (match). The steps write these
 * TaskState keys: `candidatesText`, `attributesText`, `featureValues`,
 * `categoryMatches` and `result`.
 *
 * `rawInput` is passed verbatim into the match prompt via `featureValues`, so
 * it is untrusted prompt content. Tasks should constrain it with an input schema.
 */
export class ClassificationPsm extends BasePsm {
  protected readonly stepNames = STEP_NAMES;

  constructor(roleMappings: Record<string, string>) {
    super(roleMappings);
  }

  initializeState(input: unknown): TaskState {
    return { rawInput: input };
  }

  protected isDeterministic(stepName: string): boolean {
    return stepName !== 'match';
  }

  protected inputRoles(stepName: string): string[] | undefined {
    switch (stepName) {
      case 'generate':
        return ['categories'];
      case 'match':
        return ['ontology', 'matching'];
      default:
        return undefined;
    }
  }

  protected operationTypeFor(stepName: string): InferenceType {
    switch (stepName) {
      case 'generate':
        return 'generate';
      case 'specify':
        return 'specify';
      case 'obtain':
        return 'obtain';
      case 'match':
        return 'match';
      default:
        throw new Error(`ClassificationPsm has no operation type for step "${stepName}"`);
    }
  }

  protected outputRoles(stepName: string, _state: TaskState): string[] | undefined {
    switch (stepName) {
      case 'generate':
        return ['candidatesText'];
      case 'specify':
        return ['attributesText'];
      case 'obtain':
        return ['featureValues'];
      case 'match':
        return ['categoryMatches', 'result'];
      default:
        return undefined;
    }
  }

  protected dynamicInputRoles(stepName: string, _state: TaskState): string[] | undefined {
    switch (stepName) {
      case 'specify':
        return ['candidatesText'];
      case 'obtain':
        return ['attributesText'];
      case 'match':
        return ['candidatesText', 'attributesText', 'featureValues'];
      default:
        return undefined;
    }
  }

  protected applyStep(state: TaskState, stepName: string, output: unknown): void {
    switch (stepName) {
      case 'generate':
        state.candidatesText = this.updateGenerate(output, state);
        break;
      case 'specify':
        state.attributesText = this.updateSpecify(output, state);
        break;
      case 'obtain':
        state.featureValues = this.updateObtain(output, state);
        break;
      case 'match':
        state.categoryMatches = this.updateMatch(output, state);
        state.result = this.buildResult(state.categoryMatches as CategoryMatch[], state);
        break;
      default:
        throw new Error(`ClassificationPsm has no handler for step "${stepName}"`);
    }
  }

  /**
   * Turns the `generate` step's knowledge text into the candidate list.
   * Default requires a string and passes it through. Override when the
   * candidate source needs parsing or filtering before `specify` runs.
   */
  protected updateGenerate(output: unknown, _state: TaskState): string {
    if (typeof output !== 'string') {
      throw new TypeError(
        `ClassificationPsm.updateGenerate: expected string, got ${typeof output}`,
      );
    }
    return output;
  }

  /**
   * Chooses the attributes to examine. Default returns the candidate text
   * unchanged. Override to restrict attributes to what the case can supply.
   * It receives no knowledge text, so `output` is empty and must be ignored.
   */
  protected updateSpecify(_output: unknown, state: TaskState): string {
    return String(state.candidatesText);
  }

  /**
   * Binds the observed feature values for `match`. Default returns the raw
   * task input. Override to normalize or validate input before matching.
   * An undefined result fails the run at `obtain` with TaskExecutionError,
   * because the `featureValues` output role is then missing.
   */
  protected updateObtain(_output: unknown, state: TaskState): unknown {
    return state.rawInput;
  }

  /**
   * Validates the `match` step's LLM output as one entry per candidate.
   * Entries are checked strictly because the verdict is the whole result; a
   * misspelled value such as "matched" should fail here, not reach the caller.
   * An empty array and a repeated category name (exact, case-sensitive) are
   * rejected. Completeness against the candidates is not checked: candidates
   * are opaque text at this level. A subclass that parses candidates can
   * override this to enforce it.
   */
  protected updateMatch(output: unknown, _state: TaskState): CategoryMatch[] {
    const entries = parseJsonArray(output);
    if (entries.length === 0) {
      throw new TypeError(
        'ClassificationPsm.updateMatch: expected at least one match, got an empty array',
      );
    }
    const matches = entries.map((entry, index) => validateCategoryMatch(entry, index));
    rejectDuplicateCategories(matches);
    return matches;
  }

  /**
   * Builds the task result from the verdicts. Default keeps every entry, in
   * the order the LLM returned them. Override to filter or group verdicts.
   */
  protected buildResult(matches: CategoryMatch[], _state: TaskState): ClassificationResult {
    return { matches };
  }

  buildPrompt(
    step: Step,
    _state: TaskState,
    knowledgeText: string,
    explain: boolean,
    inputs: Record<string, unknown>,
  ): string {
    if (step.name !== 'match') {
      throw new Error(`ClassificationPsm has no prompt for non-deterministic step "${step.name}"`);
    }

    return [
      knowledgeText,
      '## Candidate Categories',
      String(inputs.candidatesText),
      '## Attributes Examined',
      String(inputs.attributesText),
      '## Observed Feature Values',
      JSON.stringify(inputs.featureValues, null, 2),
      '## Instructions',
      INSTRUCTIONS + buildExplainInstruction(explain),
    ].join('\n\n');
  }

  mapOutput(state: TaskState): unknown {
    return state.result;
  }
}

function rejectDuplicateCategories(matches: CategoryMatch[]): void {
  const seen = new Set<string>();
  matches.forEach((match, index) => {
    if (seen.has(match.category)) {
      throw new TypeError(
        `ClassificationPsm.updateMatch: duplicate category "${match.category}" at index ${index}`,
      );
    }
    seen.add(match.category);
  });
}

function validateCategoryMatch(entry: unknown, index: number): CategoryMatch {
  const fail = (problem: string): never => {
    throw new TypeError(
      `ClassificationPsm.updateMatch: invalid entry at index ${index}: ${problem}`,
    );
  };

  if (typeof entry !== 'object' || entry === null || Array.isArray(entry)) {
    return fail('expected an object');
  }
  const candidate = entry as Record<string, unknown>;
  if (typeof candidate.category !== 'string') {
    return fail('category must be a string');
  }
  if (!CATEGORY_RESULTS.includes(candidate.result as CategoryResult)) {
    return fail('result must be one of "match", "no-match", "unknown"');
  }
  if (candidate.reason !== undefined && typeof candidate.reason !== 'string') {
    return fail('reason must be a string when present');
  }

  return {
    category: candidate.category,
    result: candidate.result as CategoryResult,
    ...(candidate.reason !== undefined && { reason: candidate.reason }),
  };
}
