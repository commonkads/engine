/**
 * Parsing helpers for free-form LLM text output (REQ-13). Models reliably
 * wrap JSON in markdown fences and/or surround it with commentary, so
 * extraction has to tolerate both before `JSON.parse` can run.
 */

const FENCE_PATTERN = /^```[^\n]*\n([\s\S]*?)\n?```$/;

/** Removes a surrounding ```lang\n...\n``` markdown fence, if present. */
export function stripFences(text: string): string {
  const trimmed = text.trim();
  const match = FENCE_PATTERN.exec(trimmed);
  return match ? match[1].trim() : trimmed;
}

/**
 * Locates and returns the first JSON object or array substring in `text` that parses, ignoring any
 * surrounding prose. String-literal aware, so braces inside quoted values don't throw off the
 * balance count.
 *
 * A balanced candidate that is not valid JSON (e.g. "{name}" or "[see note]" in the prose before the
 * answer) is skipped, whole, and the search continues after it; nested fragments of a malformed
 * value are never returned. An unbalanced candidate stops the search, since that usually means the
 * output was truncated. If no candidate parses, the first parse error is thrown.
 */
export function extractJson(text: string): string {
  let firstError: SyntaxError | undefined;
  let start = findJsonStart(text, 0);

  while (start !== -1) {
    const end = findBalancedEnd(text, start);
    if (end === -1) {
      throw new SyntaxError('Unbalanced JSON value in text');
    }
    const candidate = text.slice(start, end + 1);
    try {
      JSON.parse(candidate);
      return candidate;
    } catch (error) {
      firstError ??= error as SyntaxError;
    }
    start = findJsonStart(text, end + 1);
  }

  throw firstError ?? new SyntaxError('No JSON value found in text');
}

/** Index of the closing bracket matching the one at `start`, or -1 when the value is unbalanced. */
function findBalancedEnd(text: string, start: number): number {
  const open = text[start];
  const close = open === '{' ? '}' : ']';
  let depth = 0;
  let inString = false;
  let escaped = false;

  for (let i = start; i < text.length; i++) {
    const char = text[i];

    if (inString) {
      if (escaped) {
        escaped = false;
      } else if (char === '\\') {
        escaped = true;
      } else if (char === '"') {
        inString = false;
      }
      continue;
    }

    if (char === '"') {
      inString = true;
    } else if (char === open) {
      depth++;
    } else if (char === close) {
      depth--;
      if (depth === 0) {
        return i;
      }
    }
  }
  return -1;
}

function findJsonStart(text: string, from: number): number {
  const braceIndex = text.indexOf('{', from);
  const bracketIndex = text.indexOf('[', from);
  if (braceIndex === -1) {
    return bracketIndex;
  }
  if (bracketIndex === -1) {
    return braceIndex;
  }
  return Math.min(braceIndex, bracketIndex);
}

/** Strips fences, extracts the JSON substring, and parses it. */
export function parseJsonValue(text: string): unknown {
  return JSON.parse(extractJson(stripFences(text)));
}

/**
 * Parses `input` (raw LLM text, or an already-parsed value) and asserts the
 * result is a JSON array.
 */
export function parseJsonArray(input: unknown): unknown[] {
  const value = typeof input === 'string' ? parseJsonValue(input) : input;
  if (!Array.isArray(value)) {
    throw new SyntaxError('Expected a JSON array');
  }
  return value;
}

/**
 * Parses `input` (raw LLM text, or an already-parsed value) and asserts the
 * result is a JSON object.
 */
export function parseJsonObject(input: unknown): Record<string, unknown> {
  const value = typeof input === 'string' ? parseJsonValue(input) : input;
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    throw new SyntaxError('Expected a JSON object');
  }
  return value as Record<string, unknown>;
}

/**
 * Returns the sentence appended to a PSM prompt when explain mode is active.
 * Centralised here so all PSMs produce a consistent instruction.
 */
export function buildExplainInstruction(explain: boolean): string {
  return explain
    ? ' Return it as JSON: {"result": <value described above>, "_explanation": "<plain-English reasoning>"}.'
    : '';
}

/** A parsed `{result, _explanation}` wrapper requested when explain mode is active (REQ-11). */
export interface ExplainWrapper {
  result: unknown;
  explanation?: string;
}

/**
 * Unwraps a parsed LLM value that may be a `{result, _explanation}` wrapper.
 *
 * Only an object whose keys are limited to `result` and `_explanation` counts as a wrapper. Any
 * other object that merely contains a `result` key (e.g. derived values such as
 * `{result: 5, unit: "bpm"}`) is returned as-is, so real data is never discarded.
 * Values that aren't wrapper-shaped are returned with no explanation.
 */
export function unwrapExplanation(value: unknown): ExplainWrapper {
  if (isExplainWrapper(value)) {
    return {
      result: value.result,
      explanation: typeof value._explanation === 'string' ? value._explanation : undefined,
    };
  }
  return { result: value };
}

function isExplainWrapper(value: unknown): value is { result: unknown; _explanation?: unknown } {
  return (
    typeof value === 'object' &&
    value !== null &&
    !Array.isArray(value) &&
    Object.hasOwn(value, 'result') &&
    Object.keys(value).every((key) => key === 'result' || key === '_explanation')
  );
}
