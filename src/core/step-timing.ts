import type { StageTag } from './stage-tag.js';

/** One entry per executed step (including a step that failed), recording how long it took. */
export interface StepTiming {
  step: string;
  startedAt: number;
  durationMs: number;
  /** Set when the step failed: the error message. Absent on success. */
  error?: string;
  /** Set when the step ran as a stage of a TaskChain. */
  stage?: StageTag;
}
