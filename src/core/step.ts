import type { Inference } from '../lang/inference.js';

export interface Step extends Inference {
  deterministic: boolean;
  knowledgeSearches?: string[];
}
