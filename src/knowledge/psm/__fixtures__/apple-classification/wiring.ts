import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { parse as parseYaml } from 'yaml';

import { LocalFileStore } from '../../../../catalog/local-file-store.js';
import type { TaskConfig } from '../../../../core/task.js';
import { AppleClassificationPsm } from './apple-classification-psm.js';

export interface AppleClassificationSetup {
  task: TaskConfig;
  fileStore: LocalFileStore;
}

const TASK_FILE = 'task/apple-classification.yml';

/** Wires up the Apple Classification task against the local knowledge base. */
export function createAppleClassification(knowledgeRoot: string): AppleClassificationSetup {
  const roleMappings = {
    categories: 'inference/varieties.yml',
    ontology: 'domain/schema.yml',
    matching: 'inference/matching.md',
  };
  const psm = new AppleClassificationPsm(roleMappings);
  const inputSchema = readInputSchema(join(knowledgeRoot, TASK_FILE));
  const task: TaskConfig = { name: 'apple-classification', psm, roleMappings, inputSchema };
  const fileStore = new LocalFileStore(knowledgeRoot);
  return { task, fileStore };
}

/** Reads the task YAML's `input` object so the task file stays the single source of the schema. */
function readInputSchema(taskFilePath: string): object {
  const taskDefinition = parseYaml(readFileSync(taskFilePath, 'utf8')) as { input?: object };
  if (taskDefinition.input === undefined || taskDefinition.input === null) {
    throw new Error(`Task file ${taskFilePath} has no "input" schema`);
  }
  return taskDefinition.input;
}
