import { parseJsonArray } from '../../utils/index.js';

/**
 * Strictly validates an LLM verdict list: a non-empty JSON array of
 * `{name, <statusKey>, reason?}` objects with unique names, where the status
 * is one of `allowed` (exact, case-sensitive).
 *
 * Verdict builders classify entries by exact status string, so an entry that
 * is silently dropped (misspelled, differently cased, or missing) would be
 * counted as neither passed nor failed. That fails open, so reject instead.
 */
export function validateVerdictEntries<S extends string>(
  output: unknown,
  caller: string,
  statusKey: string,
  allowed: readonly S[],
): Array<{ name: string; reason?: string } & Record<string, unknown>> {
  const entries = parseJsonArray(output);
  if (entries.length === 0) {
    throw new TypeError(`${caller}: expected at least one entry, got an empty array`);
  }

  const seen = new Set<string>();
  return entries.map((entry, index) => {
    const fail = (problem: string): never => {
      throw new TypeError(`${caller}: invalid entry at index ${index}: ${problem}`);
    };
    if (typeof entry !== 'object' || entry === null || Array.isArray(entry)) {
      return fail('expected an object');
    }
    const candidate = entry as Record<string, unknown>;
    if (typeof candidate.name !== 'string') {
      return fail('name must be a string');
    }
    if (!allowed.includes(candidate[statusKey] as S)) {
      return fail(`${statusKey} must be one of ${allowed.map((a) => `"${a}"`).join(', ')}`);
    }
    if (candidate.reason !== undefined && typeof candidate.reason !== 'string') {
      return fail('reason must be a string when present');
    }
    if (seen.has(candidate.name)) {
      return fail(`duplicate name "${candidate.name}"`);
    }
    seen.add(candidate.name);
    return {
      name: candidate.name,
      [statusKey]: candidate[statusKey],
      ...(candidate.reason !== undefined && { reason: candidate.reason }),
    };
  });
}
