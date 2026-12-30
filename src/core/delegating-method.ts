import type { Method } from '../lang/method.js';
import type { RuntimeContext } from './context.js';
import type { RuntimeEngine } from './engine.js';
import type { StageTag } from './stage-tag.js';

/**
 * A Method that runs its own execution rather than yielding steps to the
 * engine's step loop. The engine calls `runDelegated` instead of looping.
 */
export interface DelegatingMethod extends Method {
  runDelegated(
    input: unknown,
    context: RuntimeContext,
    engine: RuntimeEngine,
    stage?: StageTag,
  ): Promise<unknown>;
}

export function isDelegatingMethod(m: unknown): m is DelegatingMethod {
  return (
    typeof m === 'object' &&
    m !== null &&
    typeof (m as { runDelegated?: unknown }).runDelegated === 'function'
  );
}
