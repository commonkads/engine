import { parse as parseYaml } from 'yaml';

import type { TaskState } from '../../../../lang/task-state.js';
import { ClassificationPsm } from '../../index.js';
import type { AppleInput } from './types.js';

/** Attributes in the order they are listed in the `specify` output. */
const ATTRIBUTE_NAMES = ['color', 'taste', 'firmness', 'size'] as const;

interface Variety {
  name?: unknown;
  typical: Record<string, unknown>;
}

const NO_VARIETIES_MESSAGE =
  'AppleClassificationPsm.updateSpecify: no varieties provided in the categories knowledge';

/**
 * Apple variety Classification PSM. Uses the illustrative knowledge base in
 * `knowledge-examples/knowledge/apple-classification`. Only `specify` is
 * overridden: it restricts the attributes examined to those the varieties
 * describe and the case actually supplies.
 *
 * The categories knowledge is trusted: `updateSpecify` checks its shape, not
 * its content. Case input is validated by the task input schema (see wiring.ts).
 */
export class AppleClassificationPsm extends ClassificationPsm {
  protected override updateSpecify(_output: unknown, state: TaskState): string {
    const varieties = parseVarieties(state.candidatesText);
    const input = (state.rawInput ?? {}) as AppleInput;

    const names = ATTRIBUTE_NAMES.filter((name) => {
      const inVarieties = varieties.some((variety) => name in variety.typical);
      const observed = input[name];
      return inVarieties && typeof observed === 'string' && observed !== '';
    });

    return names.map((name) => `- ${name}`).join('\n');
  }
}

function parseVarieties(candidatesText: unknown): Variety[] {
  const parsed: unknown = parseYaml(String(candidatesText));
  if (typeof parsed !== 'object' || parsed === null) {
    throw new Error(NO_VARIETIES_MESSAGE);
  }
  const { varieties } = parsed as { varieties?: unknown };
  if (!Array.isArray(varieties) || varieties.length === 0) {
    throw new Error(NO_VARIETIES_MESSAGE);
  }
  varieties.forEach(assertHasTypicalAttributes);
  return varieties as Variety[];
}

function assertHasTypicalAttributes(variety: unknown, index: number): void {
  const typical =
    typeof variety === 'object' && variety !== null ? (variety as Variety).typical : undefined;
  if (typeof typical === 'object' && typical !== null) {
    return;
  }
  const name = (variety as Variety | null)?.name;
  const label = typeof name === 'string' ? name : String(index);
  throw new Error(
    `AppleClassificationPsm.updateSpecify: variety "${label}" has no typical attributes`,
  );
}
