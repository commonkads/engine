import type { InferenceType } from './inference-type.js';

export interface Inference {
  name: string;
  operationType?: InferenceType;
  id?: string;
  inputRoles?: string[];
  outputRoles?: string[];
}
