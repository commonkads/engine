import path from 'node:path';

import type { Task } from '../lang/task.js';
import type { TaskConfig } from '../core/task.js';
import { KnowledgeModelError } from '../catalog/knowledge-model.js';
import { TaskDefinitionError } from '../catalog/task-loader.js';
import {
  AssessmentWithAbstractionPsm,
  CausalCoveringPsm,
  ClassificationPsm,
  DataDrivenMonitoringPsm,
} from './psm/index.js';

export type BuiltInTemplateName =
  'assessment-with-abstraction' | 'causal-covering' | 'classification' | 'data-driven-monitoring';

type TemplateBuilder = (roleMappings: Record<string, string>) => TaskConfig['psm'];

const BUILT_IN_TEMPLATES: Record<BuiltInTemplateName, TemplateBuilder> = {
  'assessment-with-abstraction': (rm) => new AssessmentWithAbstractionPsm(rm),
  'causal-covering': (rm) => new CausalCoveringPsm(rm),
  classification: (rm) => new ClassificationPsm(rm),
  'data-driven-monitoring': (rm) => new DataDrivenMonitoringPsm(rm),
};

function isBuiltInTemplateName(name: string): name is BuiltInTemplateName {
  return Object.hasOwn(BUILT_IN_TEMPLATES, name);
}

function resolveRef(
  value: string,
  imports: Record<string, string> | undefined,
  modelRoot: string | undefined,
): string {
  if (!value.includes('::')) return modelRoot ? path.join(modelRoot, value) : value;
  const sepIdx = value.indexOf('::');
  const alias = value.slice(0, sepIdx);
  const rest = value.slice(sepIdx + 2);
  if (!imports || !(alias in imports)) {
    throw new TaskDefinitionError(`Unknown import alias: ${alias}`);
  }
  const importedRoot = imports[alias];
  if (!modelRoot) return path.join(importedRoot, rest);
  // Join without resolving: modelRoot is relative to the storage backend, and resolve() would
  // anchor it to the process working directory.
  const joined = path.join(modelRoot, importedRoot, rest);
  if (!path.isAbsolute(joined) && (joined === '..' || joined.startsWith(`..${path.sep}`))) {
    throw new TaskDefinitionError(`Import '${value}' escapes the storage root`);
  }
  return joined;
}

function resolveRoleMappings(
  roleMappings: Record<string, string>,
  imports: Record<string, string> | undefined,
  modelRoot: string | undefined,
): Record<string, string> {
  return Object.fromEntries(
    Object.entries(roleMappings).map(([role, ref]) => [role, resolveRef(ref, imports, modelRoot)]),
  );
}

function resolveTemplate(
  templateName: string,
  imports: Record<string, string> | undefined,
  modelRoot: string | undefined,
): string {
  if (!templateName.includes('::')) return templateName;
  const [alias, name] = templateName.split('::', 2);
  if (!imports || !(alias in imports)) {
    throw new TaskDefinitionError(`Unknown import alias in template: ${alias}`);
  }
  const importedRoot = imports[alias];
  const absImportedRoot = modelRoot ? path.resolve(modelRoot, importedRoot) : importedRoot;
  return path.join(absImportedRoot, 'templates', `${name}.yml`);
}

function detectCircularImport(imports: Record<string, string>, modelRoot: string): void {
  const resolvedModelRoot = path.resolve(modelRoot);
  for (const [alias, importedPath] of Object.entries(imports)) {
    if (path.resolve(modelRoot, importedPath) === resolvedModelRoot) {
      throw new KnowledgeModelError(
        `Circular import: alias '${alias}' resolves to current model root`,
      );
    }
  }
}

/**
 * Builds a TaskConfig from a Task. `modelRoot` and `imports` come from the
 * owning knowledge model; when omitted, role mappings and templates are used as written.
 */
export function loadTaskFromTaskDefinition(
  def: Task,
  modelRoot?: string,
  imports?: Record<string, string>,
): TaskConfig {
  if (modelRoot && imports) detectCircularImport(imports, modelRoot);
  const resolvedRoleMappings = resolveRoleMappings(def.roleMappings, imports, modelRoot);
  const resolvedTemplate = resolveTemplate(def.template, imports, modelRoot);
  if (!isBuiltInTemplateName(resolvedTemplate)) {
    throw new TaskDefinitionError(`Unknown template: ${resolvedTemplate}`);
  }
  return {
    name: def.name,
    psm: BUILT_IN_TEMPLATES[resolvedTemplate](resolvedRoleMappings),
    roleMappings: resolvedRoleMappings,
    ...(def.input !== undefined && { inputSchema: def.input }),
    ...(def.output !== undefined && { outputSchema: def.output }),
  };
}
