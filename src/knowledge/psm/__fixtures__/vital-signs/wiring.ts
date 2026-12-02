import { LocalFileStore } from '../../../../catalog/local-file-store.js';
import type { TaskConfig } from '../../../../core/task.js';
import { VitalSignsAssessmentPsm } from './vital-signs-assessment-psm.js';

export interface VitalSignsAssessmentSetup {
  task: TaskConfig;
  fileStore: LocalFileStore;
}

/** Wires up the Vital Signs Assessment task against the local knowledge base. */
export function createVitalSignsAssessment(knowledgeRoot: string): VitalSignsAssessmentSetup {
  const roleMappings = {
    ontology: 'domain/schema.yml',
    norms: 'inference/norms.yml',
    abstraction: 'inference/abstraction.md',
    evaluation: 'inference/evaluation.md',
    selection: 'inference/selection.md',
  };
  const psm = new VitalSignsAssessmentPsm(roleMappings);
  const task: TaskConfig = { name: 'vital-signs-assessment', psm, roleMappings };
  const fileStore = new LocalFileStore(knowledgeRoot);
  return { task, fileStore };
}
