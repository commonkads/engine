import type { KnowledgeRef } from './knowledge-ref.js';
import type { StageTag } from './stage-tag.js';

/** One entry per executed step (including a step that failed), recording which knowledge versions were used. */
export interface AuditLogEntry {
  step: string;
  deterministic: boolean;
  knowledgeRefs: KnowledgeRef[];
  /** Set when the step failed: the error message. Absent on success. */
  error?: string;
  /** Set when the step ran as a stage of a TaskChain. */
  stage?: StageTag;
}
